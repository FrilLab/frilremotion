import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {readdir, rm, stat, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {promisify} from 'node:util';
import test from 'node:test';
import {assertCaptionBounds, exportSrt, importSrt} from '../src/pipeline/captions';
import type {CaptionAlignmentProvider} from '../src/pipeline/captions';
import {musicGainAtFrame} from '../src/pipeline/audio';
import {ProjectValidationError, secondsToFrames, validateProject} from '../src/pipeline/project';
import type {VideoProject} from '../src/pipeline/project';
import {prepareProject, readProjectFile} from '../src/pipeline/prepare';
import {GoogleCloudTtsProvider, synthesizeCached} from '../src/pipeline/speech';
import type {SpeechProvider, SpeechRequest} from '../src/pipeline/speech';
import {withTemporaryWorkspace} from '../src/pipeline/temp';

const execFileAsync = promisify(execFile);

const createProject = (overrides: Partial<VideoProject> = {}): VideoProject => ({
  schemaVersion: 1,
  projectId: 'test-project',
  title: 'Test project',
  language: 'en',
  output: {width: 320, height: 320, fps: 30},
  scenes: [{id: 'opening', layout: 'headline', text: 'A test', durationSeconds: 1}],
  ...overrides,
});

test('validates schema versions, dimensions, frame rate and local references', () => {
  assert.equal(validateProject(createProject()).projectId, 'test-project');
  assert.equal(validateProject(createProject({scenes: [{id: 'highlight', layout: 'highlight', text: 'Key fact', durationSeconds: 1}]})).scenes[0].layout, 'highlight');
  assert.throws(() => validateProject({...createProject(), schemaVersion: 2}), ProjectValidationError);
  assert.throws(() => validateProject({...createProject(), output: {width: 0, height: 320, fps: 30}}), ProjectValidationError);
  assert.throws(() => validateProject(createProject({
    scenes: [{id: 'bad', layout: 'image', text: 'x', media: {src: 'https://example.com/image.png', type: 'image', alt: 'remote'}}],
  })), ProjectValidationError);
  assert.equal(secondsToFrames(1.001, 30), 31);
  assert.equal(secondsToFrames(2, 30), 60);
});

test('reads malformed JSON as a validation error', async () => {
  await withTemporaryWorkspace(async (directory) => {
    const projectPath = join(directory, 'project.json');
    await writeFile(projectPath, '{oops', 'utf8');
    await assert.rejects(readProjectFile(projectPath), ProjectValidationError);
  });
});

test('probes prepared narration and derives scene and caption timing from audio duration', async () => {
  await withTemporaryWorkspace(async (directory) => {
    const projectPath = join(directory, 'project.json');
    const audioPath = join(directory, 'voice.wav');
    const publicDir = join(directory, 'public');
    await execFileAsync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1.2', '-c:a', 'pcm_s16le', '-y', audioPath]);
    const project = createProject({scenes: [
      {id: 'voice', layout: 'card', text: 'Speech first', durationSeconds: 1, narration: {text: 'A measured caption.', audio: 'voice.wav', license: 'test fixture'}},
      {id: 'hold', layout: 'plain', text: 'Hold after speech', durationSeconds: 1},
    ]});
    await writeFile(projectPath, JSON.stringify(project), 'utf8');
    const result = await prepareProject(project, projectPath, {publicDir, cacheDirectory: join(directory, 'cache')});
    assert.equal(result.project.scenes[0].durationInFrames, 36);
    assert.equal(result.project.scenes[1].startFrame, 36);
    assert.equal(result.project.durationInFrames, 66);
    assert.equal(result.project.captions.length, 1);
    assert.equal(result.project.captions[0].startMs, 0);
    assert.equal(result.project.captions[0].endMs, 1200);
    assert.ok(result.copiedBytes > 0);
  });
});

test('fails preflight for missing local assets and oversized inputs', async () => {
  await withTemporaryWorkspace(async (directory) => {
    const projectPath = join(directory, 'project.json');
    await writeFile(projectPath, '{}', 'utf8');
    const missing = createProject({scenes: [{
      id: 'missing', layout: 'plain', text: 'No audio', narration: {text: 'Missing audio', audio: 'missing.wav'},
    }]});
    await assert.rejects(
      prepareProject(missing, projectPath, {publicDir: join(directory, 'public-a'), cacheDirectory: join(directory, 'cache')}),
      /Missing local asset: scene missing narration/,
    );

    const assetPath = join(directory, 'large.wav');
    await execFileAsync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', '-c:a', 'pcm_s16le', '-y', assetPath]);
    const oversized = createProject({scenes: [{
      id: 'asset', layout: 'plain', text: 'Audio', narration: {text: 'Audio', audio: 'large.wav'},
    }]});
    await assert.rejects(
      prepareProject(oversized, projectPath, {publicDir: join(directory, 'public-b'), cacheDirectory: join(directory, 'cache'), maxInputBytes: 32}),
      /input limit/,
    );
  });
});

test('uses an explicitly supplied caption aligner for scene-relative word or phrase timing', async () => {
  await withTemporaryWorkspace(async (directory) => {
    const projectPath = join(directory, 'project.json');
    const audioPath = join(directory, 'voice.wav');
    await execFileAsync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1.2', '-c:a', 'pcm_s16le', '-y', audioPath]);
    const project = createProject({scenes: [
      {id: 'first', layout: 'plain', text: 'First line', narration: {text: 'First line', audio: 'voice.wav'}},
      {id: 'second', layout: 'plain', text: 'Second line', narration: {text: 'Second line', audio: 'voice.wav'}},
    ]});
    let calls = 0;
    const aligner: CaptionAlignmentProvider = {
      id: 'fixture-aligner',
      termsUrl: 'https://example.test/terms',
      async align(request) {
        calls++;
        assert.equal(request.transcript, calls === 1 ? 'First line' : 'Second line');
        assert.equal(request.language, 'en');
        assert.ok(request.audioPath.endsWith('.wav'));
        return [{text: 'Timed phrase', startMs: 100, endMs: 900, timestampMs: null, confidence: 1}];
      },
    };
    const result = await prepareProject(project, projectPath, {
      publicDir: join(directory, 'public'),
      cacheDirectory: join(directory, 'cache'),
      alignmentProvider: aligner,
    });
    assert.equal(calls, 2);
    assert.deepEqual(result.project.captions.map((caption) => [caption.startMs, caption.endMs]), [[100, 900], [1300, 2100]]);
  });
});

class MockProvider implements SpeechProvider {
  readonly id = 'test-provider';
  readonly billable = false;
  readonly termsUrl = 'https://example.test/terms';
  calls = 0;
  fail = false;

  async synthesize(_request: SpeechRequest): Promise<{audio: Uint8Array; extension: 'mp3'}> {
    this.calls++;
    if (this.fail) throw new Error('provider unavailable');
    return {audio: Buffer.from('test audio'), extension: 'mp3'};
  }
}

test('caches speech by provider and settings, and preserves no partial file on provider failure', async () => {
  await withTemporaryWorkspace(async (directory) => {
    const provider = new MockProvider();
    const request = {text: 'Hello', language: 'en', voice: 'one'};
    const first = await synthesizeCached(provider, request, {cacheDirectory: directory});
    const hit = await synthesizeCached(provider, request, {cacheDirectory: directory});
    const changed = await synthesizeCached(provider, {...request, voice: 'two'}, {cacheDirectory: directory});
    assert.equal(first.cacheHit, false);
    assert.equal(hit.cacheHit, true);
    assert.notEqual(first.cacheKey, changed.cacheKey);
    assert.equal(provider.calls, 2);

    provider.fail = true;
    await assert.rejects(synthesizeCached(provider, {text: 'new', language: 'en'}, {cacheDirectory: directory}), /provider unavailable/);
    const leftovers = (await readdirRecursive(directory)).filter((path) => path.endsWith('.tmp'));
    assert.deepEqual(leftovers, []);
  });
});

test('requires and enforces a cumulative character budget for billable providers', async () => {
  await withTemporaryWorkspace(async (directory) => {
    const provider = new MockProvider();
    Object.defineProperty(provider, 'billable', {value: true});
    await assert.rejects(synthesizeCached(provider, {text: 'hello', language: 'en'}, {cacheDirectory: directory}), /requires an explicit maxCharacters/);
    await synthesizeCached(provider, {text: 'hello', language: 'en'}, {cacheDirectory: directory, maxCharacters: 5});
    await assert.rejects(synthesizeCached(provider, {text: 'hello!', language: 'en'}, {cacheDirectory: directory, maxCharacters: 5}), /character budget exceeded/);
    assert.equal(provider.calls, 1);
  });
});

test('surfaces provider failure without retrying or exposing credentials', async () => {
  const provider = new GoogleCloudTtsProvider('private-key-for-test', async (input) => {
    assert.equal(new URL(String(input)).searchParams.get('key'), 'private-key-for-test');
    return new Response('private-key-for-test unavailable', {status: 503});
  });
  await assert.rejects(provider.synthesize({text: 'Hello', language: 'en'}), (error: Error) => {
    assert.match(error.message, /503/);
    assert.doesNotMatch(error.message, /private-key-for-test/);
    return true;
  });
});

test('exports and imports timed SRT using Remotion caption utilities', () => {
  const source = [{text: 'Korean 자막', startMs: 100, endMs: 1100, timestampMs: null, confidence: null}];
  const srt = exportSrt(source);
  const parsed = importSrt(srt);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].text, source[0].text);
  assertCaptionBounds(parsed, 1200);
  assert.throws(() => assertCaptionBounds(parsed, 500), /outside the project duration/);
});

test('mixing envelope is frame-pure and applies narration ducking and fades', () => {
  const envelope = {gain: 0.5, duckGain: 0.2, attackFrames: 5, releaseFrames: 4, fadeInFrames: 5, fadeOutFrames: 5, totalFrames: 100};
  const speech = [{startFrame: 20, durationInFrames: 30}];
  const at = (frame: number) => musicGainAtFrame(frame, speech, envelope);
  assert.equal(at(35), at(35));
  // Attack completes smoothly before speech starts and holds at duckGain without surging at speech onset.
  assert.ok(at(15) > at(16));
  assert.ok(at(16) > at(17));
  assert.ok(at(17) > at(18));
  assert.ok(at(18) > at(19));
  assert.ok(at(19) > at(20));
  assert.equal(at(20), envelope.gain * envelope.duckGain);
  assert.equal(at(25), envelope.gain * envelope.duckGain);
  assert.equal(at(49), envelope.gain * envelope.duckGain);
  // Release ramps back up after speech ends.
  assert.equal(at(50), envelope.gain * envelope.duckGain);
  assert.ok(at(50) < at(51));
  assert.ok(at(51) < at(54));
  assert.equal(at(54), envelope.gain);
  assert.equal(at(100), 0);
});

test('removes its owned temporary directory when work is interrupted', async () => {
  let created = '';
  await assert.rejects(withTemporaryWorkspace(async (directory) => {
    created = directory;
    await writeFile(join(directory, 'partial.mp4'), 'partial');
    throw new Error('simulated interruption');
  }), /simulated interruption/);
  await assert.rejects(stat(created), {code: 'ENOENT'});
});

const readdirRecursive = async (directory: string): Promise<string[]> => {
  const paths: string[] = [];
  for (const entry of await readdir(directory, {withFileTypes: true})) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) paths.push(...await readdirRecursive(path));
    else paths.push(path);
  }
  return paths;
};

import {placeCaption} from '../src/pipeline/caption-placement';

test('caption placement accounts for late graphics and adjacent windows', () => {
  const area = {x: 0, y: 0, width: 100, height: 200};
  const base = {...area, y: 160, height: 40};
  const top = {...base, y: 0};
  const cue = {startFrame: 5, endFrame: 10};
  const graphic = {...base, startFrame: 9, endFrame: 14};
  const slots = [base, top];
  assert.deepEqual(placeCaption(cue, area, slots, [graphic]), top);
  assert.deepEqual(placeCaption(cue, area, slots, [{...graphic, startFrame: 10}]), base);
  assert.deepEqual(placeCaption(cue, area, slots, [{...graphic, startFrame: 0, endFrame: 5}]), base);
  assert.equal(placeCaption(cue, area, slots, [graphic, {...graphic, ...top}]), null);
});

test('caption placement respects insets, clearance, and malformed inputs', () => {
  const cue = {startFrame: 0, endFrame: 1};
  const safe = {x: 5, y: 5, width: 90, height: 190};
  const slot = {...safe, height: 45};
  const next = {...slot, y: 50, ...cue};
  assert.deepEqual(placeCaption(cue, safe, [{...slot, x: 4}, slot], [next]), slot);
  assert.equal(placeCaption(cue, safe, [slot], [next], 1), null);
  assert.throws(() => placeCaption(cue, safe, [{...slot, width: NaN}], []), RangeError);
  assert.throws(() => placeCaption(cue, safe, [], [{...next, endFrame: 0}]), RangeError);
  assert.throws(() => placeCaption(cue, safe, [], [], -1), RangeError);
});

import {sceneBeats} from '../src/pipeline/scene-beats';

test('speech beats retain source indices across cuts, holds and reverse seeks', () => {
  const span = (startFrame: number, endFrame: number) => ({startFrame, endFrame});
  const scene = span(10, 21);
  const clip = sceneBeats(scene, [span(0, 10), span(12, 15), span(17, 18), span(20, 36)]);
  assert.equal(clip.beats[2].localEnd, 11);
  assert.equal(clip.sample(20)?.progress, 1);
  assert.deepEqual(clip.sample(13), {ordinal:0,index:1,speaking:true,progress:0.5});
  assert.equal(clip.sample(16)?.speaking, false);
  assert.equal(clip.sample(11), null);
  assert.equal(sceneBeats(scene, [span(3, 14)]).beats[0].localStart, 0);
  assert.equal(sceneBeats(scene, []).sample(11), null);
  assert.throws(() => clip.sample(21), /outside/);
  assert.throws(() => sceneBeats(scene, [span(3, 9),span(7, 10)]), /Overlapping/);
  assert.throws(() => sceneBeats(scene, [span(0, 0)]), /interval/);
});
