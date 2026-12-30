import assert from 'node:assert/strict';
import {mkdir, readdir, readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import test from 'node:test';
import {createDeterministicSineWav, synthesizeCached} from '../src/pipeline/speech';
import {listSupertonicVoices, applyPronunciationRules, SupertonicSpeechProvider} from '../src/pipeline/supertonic';
import {withTemporaryWorkspace} from '../src/pipeline/temp';

// Node stands in for Python: both run `<interpreter> <script>` with JSON on stdin.
const fakeEngine = async (dir: string, body: string): Promise<string> => {
  const path = join(dir, 'engine.cjs');
  await writeFile(path, `const fs=require('fs');const request=JSON.parse(fs.readFileSync(0,'utf8'));${body}`);
  return path;
};

test('pronunciation rules prefer the longest match and treat keys literally', () => {
  assert.equal(applyPronunciationRules('AI와 AI칩, 3.5배', {AI: '에이아이', AI칩: '에이아이 칩', '3.5': '삼 점 오'}), '에이아이와 에이아이 칩, 삼 점 오배');
  assert.equal(applyPronunciationRules('3x5', {'3.5': '삼 점 오'}), '3x5');
  assert.equal(applyPronunciationRules('그대로', {}), '그대로');
});

test('Supertonic provider sends spoken text and caches by voice', async () => {
  await withTemporaryWorkspace(async (dir) => {
    const log = join(dir, 'requests.log');
    const wav = Buffer.from(createDeterministicSineWav(0.5)).toString('base64');
    const scriptPath = await fakeEngine(dir, `fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({...request, output: undefined, model_dir: process.env.SUPERTONIC_CACHE_DIR})+'\\n');fs.writeFileSync(request.output, Buffer.from('${wav}','base64'));`);
    const provider = new SupertonicSpeechProvider({
      pythonPath: process.execPath, modelDirectory: '/models/s3', scriptPath, voice: 'F5', seed: 7, pronunciations: {'3D': '쓰리디'},
    });
    const cacheDirectory = join(dir, 'cache');
    const request = {text: '3D 영상', language: 'ko-KR'};
    const first = await synthesizeCached(provider, request, {cacheDirectory});
    const second = await synthesizeCached(provider, request, {cacheDirectory});
    const other = await synthesizeCached(provider, {...request, voice: 'M1'}, {cacheDirectory});
    assert.equal(first.cacheHit, false);
    assert.equal(second.cacheHit, true);
    assert.notEqual(other.cacheKey, first.cacheKey);
    const calls = (await readFile(log, 'utf8')).trim().split('\n').map((line) => JSON.parse(line) as Record<string, unknown>);
    assert.equal(calls.length, 2);
    assert.deepEqual(calls[0], {model: 'supertonic-3', text: '쓰리디 영상', voice: 'F5', language: 'ko', steps: 16, seed: 7, speed: 1, model_dir: '/models/s3'});
  });
});

test('Supertonic failures report the engine error and cache nothing', async () => {
  await withTemporaryWorkspace(async (dir) => {
    const scriptPath = await fakeEngine(dir, `console.error('FileNotFoundError: model missing');process.exit(1);`);
    const provider = new SupertonicSpeechProvider({pythonPath: process.execPath, modelDirectory: '/none', scriptPath, voice: 'F1'});
    const cacheDirectory = join(dir, 'cache');
    await assert.rejects(synthesizeCached(provider, {text: '안녕', language: 'ko'}, {cacheDirectory}), /exit 1.*model missing/);
    assert.deepEqual(await readdir(cacheDirectory), []);
    const missing = new SupertonicSpeechProvider({pythonPath: join(dir, 'nope'), modelDirectory: '/none', scriptPath, voice: 'F1'});
    await assert.rejects(missing.synthesize({text: '안녕', language: 'ko'}), /Could not run Supertonic/);
  });
});

test('Supertonic configuration comes from the environment and is validated', () => {
  assert.throws(() => SupertonicSpeechProvider.fromEnvironment({}), /FRILREMOTION_SUPERTONIC_PYTHON/);
  assert.throws(() => new SupertonicSpeechProvider({pythonPath: 'p', modelDirectory: 'm', voice: 'X9'}), /Unknown Supertonic voice/);
  assert.throws(() => new SupertonicSpeechProvider({pythonPath: 'p', modelDirectory: 'm', steps: 0}), /steps/);
  const provider = SupertonicSpeechProvider.fromEnvironment({FRILREMOTION_SUPERTONIC_PYTHON: 'p', SUPERTONIC_CACHE_DIR: 'm'});
  assert.throws(() => provider.resolveCacheIdentity({text: 'a', language: 'ko'}), /Choose a Supertonic voice/);
  assert.throws(() => provider.resolveCacheIdentity({text: 'a', language: 'ko', voice: 'Yuna'}), /Choose a Supertonic voice/);
  const request = {text: 'a', language: 'ko', voice: 'F3'};
  assert.equal(provider.resolveCacheIdentity(request).resolvedVoice, 'F3');
  const forced = new SupertonicSpeechProvider({pythonPath: 'p', modelDirectory: 'm', forcedVoice: 'F5'});
  assert.equal(forced.resolveCacheIdentity(request).resolvedVoice, 'F5');
  assert.throws(() => new SupertonicSpeechProvider({pythonPath: 'p', modelDirectory: 'm', forcedVoice: 'Yuna'}), /Unknown Supertonic voice/);
});

test('preflight a saved style and an episode override against local files', async () => {
  await withTemporaryWorkspace(async (dir) => {
    const styles = join(dir, 'voice_styles');
    await mkdir(join(styles, 'M1.json'), {recursive: true});
    for (const name of ['M4.json', 'F1.json', 'F9.json', 'M2.txt']) {
      await writeFile(join(styles, name), '{}');
    }
    assert.deepEqual(await listSupertonicVoices(dir), ['F1', 'M4']);
    const provider = new SupertonicSpeechProvider({pythonPath: 'python', modelDirectory: dir, voice: 'F3'});
    const request = {text: 'Sample', language: 'en', speed: 1};
    await assert.rejects(provider.checkVoice(request), /F3 is not installed/);
    assert.equal(await provider.checkVoice({...request, voice: 'M4'}), 'M4');
  });
});
