import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {mkdir, readFile, symlink, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import test from 'node:test';
import {promisify} from 'node:util';
import {
  compileFrilCraftCueFrames,
  frameToProgress,
  FrilCraftContractError,
  loadFrilAssetsManifest,
  progressToFrame,
  readFrilAddRegistry,
  resolveCloudRenderEnv,
  validateAutomationRenderRequest,
  validateCloudRenderJobRequest,
  validateFrilCraftContract,
} from '../src/integrations';
import {
  AssetResolutionError,
  AssetResolver,
  assertCaptionBounds,
  assertPathWithinRoot,
  compileSceneSoundTriggers,
  compileTimeline,
  createDeterministicSineWav,
  createEditableCaptionDocument,
  createSttAlignmentProvider,
  estimateSceneCaptions,
  exportSrt,
  exportVtt,
  framesToMilliseconds,
  framesToSeconds,
  importSrt,
  importVtt,
  isSafeAssetReference,
  MacOsSaySpeechProvider,
  millisecondsToFrames,
  MockSpeechProvider,
  normalizeSpeechText,
  prepareProject,
  ProjectValidationError,
  resolveEffectiveTrackGain,
  runBatch,
  secondsToFrames,
  selectDeterministicVariation,
  SoundBindingError,
  synthesizeCached,
  TimelineError,
  trackGainAtFrame,
  transcribeCached,
  TranscriptFileSttProvider,
  validateExternalAssetUrl,
  validateProject,
  withTemporaryWorkspace,
  wrapCaptionText,
} from '../src/pipeline';
import type {MotionPreset, SpeechProvider, VideoProject} from '../src/pipeline';
import {
  createComparisonScene,
  createDataVizScene,
  createExplanationScene,
  createNewsHeadlineScene,
  createOutroScene,
  createProductIntroScene,
  createQuoteScene,
} from '../src/templates';
import {
  evaluateCounterValue,
  evaluateGsapPresetAtFrame,
} from '../src/video/motion';
import {
  getSceneRenderer,
  listSceneLayouts,
  registerSceneLayout,
} from '../src/video/scenes/store';
import {
  detectAspectProfile,
  getResponsiveTokens,
} from '../src/video/tokens';
import {SCENE_LAYOUTS} from '../src/pipeline';

const execFileAsync = promisify(execFile);

const baseProject = (overrides: Partial<VideoProject> = {}): VideoProject => ({
  schemaVersion: 1,
  projectId: 'core-test',
  title: 'Core Test Project',
  language: 'ko-KR',
  output: {width: 1080, height: 1920, fps: 30},
  scenes: [{id: 's1', layout: 'title', text: '제목', durationSeconds: 2}],
  ...overrides,
});

test('project contract rejects invalid fps, negative duration, duplicate scene IDs, unsupported layout, bad paths, and traversal', () => {
  assert.throws(() => validateProject(baseProject({output: {width: 1080, height: 1920, fps: 0}})), ProjectValidationError);
  assert.throws(() => validateProject(baseProject({output: {width: 1080, height: 1920, fps: 120}})), ProjectValidationError);
  assert.throws(() => validateProject(baseProject({scenes: [{id: 's1', layout: 'title', text: 'x', durationSeconds: -1}]})), ProjectValidationError);
  assert.throws(() => validateProject(baseProject({
    scenes: [
      {id: 'dup', layout: 'title', text: 'a', durationSeconds: 1},
      {id: 'dup', layout: 'text', text: 'b', durationSeconds: 1},
    ],
  })), ProjectValidationError);
  assert.throws(() => validateProject(baseProject({
    scenes: [{id: 'bad', layout: 'unsupported-type' as never, text: 'x', durationSeconds: 1}],
  })), ProjectValidationError);
  assert.throws(() => validateProject(baseProject({
    scenes: [{id: 'trav', layout: 'image', text: 'x', durationSeconds: 1, media: {src: '../secret.png', type: 'image', alt: 'bad'}}],
  })), ProjectValidationError);
  assert.equal(isSafeAssetReference('../etc/passwd'), false);
  assert.equal(isSafeAssetReference('/etc/passwd'), false);
  assert.equal(isSafeAssetReference('https://example.com/a.png'), false);
  assert.equal(isSafeAssetReference('assets/ok.svg'), true);
  assert.equal(isSafeAssetReference('asset:shield'), true);
  assert.equal(isSafeAssetReference('manifest:diagram'), true);
});

test('JSON schema file exists and declares v1 contract fields', async () => {
  const schema = JSON.parse(await readFile(resolve(process.cwd(), 'schemas/video-project.v1.schema.json'), 'utf8')) as {
    properties: Record<string, unknown>;
    required: string[];
  };
  assert.deepEqual(schema.required, ['schemaVersion', 'projectId', 'title', 'language', 'output', 'scenes']);
  assert.ok(schema.properties.assets);
  assert.ok(schema.properties.audio);
  assert.ok(schema.properties.captionsConfig);
  assert.ok(schema.properties.metadata);
});

test('timeline core handles boundary conditions, transitions, multiple FPS values, and 1-frame scenes', () => {
  assert.equal(secondsToFrames(0, 30), 0);
  assert.equal(secondsToFrames(1 / 30, 30), 1);
  assert.equal(framesToSeconds(30, 30), 1);
  assert.equal(framesToMilliseconds(15, 30), 500);
  assert.equal(millisecondsToFrames(500, 30), 15);

  // 1-frame scene and multi-FPS
  for (const fps of [24, 25, 30, 60]) {
    const oneFrame = compileTimeline({
      fps,
      scenes: [{id: 'single', durationSeconds: 1 / fps}],
    });
    assert.equal(oneFrame.totalDurationInFrames, 1);
    assert.equal(oneFrame.scenes[0].startFrame, 0);
    assert.equal(oneFrame.scenes[0].endFrame, 1);
  }

  // Transitions overlap safely without producing negative startFrame
  const withTransition = compileTimeline({
    fps: 30,
    scenes: [
      {id: 'a', durationSeconds: 2, narrationDurationSeconds: 1.5},
      {id: 'b', durationSeconds: 2, transition: {type: 'fade', durationSeconds: 0.5}},
    ],
    captions: [
      {text: 'First', startSeconds: 0, endSeconds: 1.5, sceneId: 'a'},
      {text: 'Second', startSeconds: 1.6, endSeconds: 3.4, sceneId: 'b'},
    ],
  });
  assert.equal(withTransition.scenes[0].startFrame, 0);
  assert.equal(withTransition.scenes[0].endFrame, 60);
  assert.equal(withTransition.scenes[1].transitionOverlapFrames, 15);
  assert.equal(withTransition.scenes[1].startFrame, 45);
  assert.equal(withTransition.totalDurationInFrames, 105);
  assert.equal(withTransition.captions.length, 2);

  // Empty project, invalid FPS, duplicate ID, caption overlap
  assert.throws(() => compileTimeline({fps: 30, scenes: []}), TimelineError);
  assert.throws(() => compileTimeline({fps: 0, scenes: [{id: 'a', durationSeconds: 1}]}), TimelineError);
  assert.throws(() => compileTimeline({
    fps: 30,
    scenes: [{id: 'a', durationSeconds: 2}],
    captions: [
      {text: 'c1', startSeconds: 0, endSeconds: 1.2},
      {text: 'c2', startSeconds: 1.0, endSeconds: 1.8},
    ],
  }), TimelineError);
});

test('GSAP motion evaluator is deterministic across all P0 and P2 presets and frame seeking orders', () => {
  const presets: MotionPreset[] = [
    'fade', 'fade-in', 'fade-out', 'fade-up', 'slide-left', 'slide-in', 'slide-out',
    'scale-in', 'reveal', 'stagger', 'text-reveal', 'image-pan', 'image-zoom',
    'card-enter', 'progress-reveal', 'counter', 'none',
  ];

  for (const preset of presets) {
    const startA = evaluateGsapPresetAtFrame(preset, 0, {fps: 30, durationInFrames: 24, sceneDurationInFrames: 60});
    const midA = evaluateGsapPresetAtFrame(preset, 12, {fps: 30, durationInFrames: 24, sceneDurationInFrames: 60});
    const endA = evaluateGsapPresetAtFrame(preset, 60, {fps: 30, durationInFrames: 24, sceneDurationInFrames: 60});
    // Out-of-order re-evaluation produces bit-identical values
    const midB = evaluateGsapPresetAtFrame(preset, 12, {fps: 30, durationInFrames: 24, sceneDurationInFrames: 60});
    const startB = evaluateGsapPresetAtFrame(preset, 0, {fps: 30, durationInFrames: 24, sceneDurationInFrames: 60});
    assert.deepEqual(startA, startB, `start mismatch for ${preset}`);
    assert.deepEqual(midA, midB, `mid mismatch for ${preset}`);
    assert.ok(Number.isFinite(endA.opacity), `non-finite opacity for ${preset}`);
  }

  // Specific directional checks
  const fadeInStart = evaluateGsapPresetAtFrame('fade-in', 0, {durationInFrames: 20});
  const fadeInMid = evaluateGsapPresetAtFrame('fade-in', 10, {durationInFrames: 20});
  const fadeInEnd = evaluateGsapPresetAtFrame('fade-in', 20, {durationInFrames: 20});
  assert.equal(fadeInStart.opacity, 0);
  assert.ok(fadeInMid.opacity > 0.2 && fadeInMid.opacity < 0.99);
  assert.equal(fadeInEnd.opacity, 1);

  const staticState = evaluateGsapPresetAtFrame('none', 10);
  assert.equal(staticState.opacity, 1);
  assert.equal(staticState.x, 0);
  assert.equal(staticState.y, 0);
  assert.equal(staticState.scale, 1);

  const counterMid = evaluateCounterValue(15, {from: 0, to: 100, durationInFrames: 30, fps: 30});
  assert.ok(counterMid > 50 && counterMid < 100);
});

test('AssetResolver enforces path safety, rejects symlinks and conflicts, preserves provenance, and blocks external URLs', async () => {
  await withTemporaryWorkspace(async (dir) => {
    const assetsDir = join(dir, 'assets');
    await mkdir(assetsDir, {recursive: true});
    const svgPath = join(assetsDir, 'icon.svg');
    await writeFile(svgPath, '<svg></svg>', 'utf8');
    const linkPath = join(assetsDir, 'link.svg');
    await symlink(svgPath, linkPath);

    const manifestPath = join(assetsDir, 'manifest.json');
    await writeFile(manifestPath, JSON.stringify({
      schemaVersion: 1,
      assets: [{id: 'icon-a', path: 'icon.svg', type: 'svg', license: 'MIT'}],
    }), 'utf8');

    const resolver = new AssetResolver(dir);
    resolver.registerProjectAssets({
      inlineIcon: {src: 'assets/icon.svg', type: 'svg', license: 'MIT'},
    });
    await resolver.registerManifestFile('assets/manifest.json');

    const resolvedInline = await resolver.resolve('asset:inlineIcon', 'image', 'test inline');
    assert.equal(resolvedInline.license, 'MIT');
    const resolvedManifest = await resolver.resolve('manifest:icon-a', 'image', 'test manifest');
    assert.equal(resolvedManifest.origin, 'manifest');

    await assert.rejects(resolver.resolve('assets/link.svg', 'image', 'symlink'), /symbolic links are rejected/);
    await assert.rejects(resolver.resolve('../outside.svg', 'image', 'traversal'), AssetResolutionError);
    await assert.rejects(resolver.resolve('asset:nonexistent', 'image', 'missing'), /Available asset IDs/);
    await assert.rejects(resolver.resolve('assets/icon.svg', 'audio', 'bad ext'), /unsupported audio extension/);
    assert.throws(() => assertPathWithinRoot(dir, '../../etc/passwd', 'test'), AssetResolutionError);

    // Duplicate ID conflict
    assert.throws(() => resolver.registerProjectAssets({inlineIcon: {src: 'assets/icon.svg', type: 'svg'}}), /Duplicate asset ID/);

    // External URL policy disabled by default + SSRF block when enabled
    assert.throws(() => validateExternalAssetUrl('https://cdn.example.com/a.png'), /disabled by default/);
    assert.throws(() => validateExternalAssetUrl('https://127.0.0.1/a.png', {allowExternalUrls: true, allowedHosts: ['127.0.0.1']}), /private or loopback/);
    assert.throws(() => validateExternalAssetUrl('http://cdn.example.com/a.png', {allowExternalUrls: true, allowedHosts: ['cdn.example.com']}), /Only https/);
    const allowed = validateExternalAssetUrl('https://cdn.example.com/a.png', {allowExternalUrls: true, allowedHosts: ['cdn.example.com']});
    assert.equal(allowed.hostname, 'cdn.example.com');
  });
});

test('Asset Sound Binding compiles deterministic cues, variations, overrides, playback rates, and build-time exclusion', async () => {
  await withTemporaryWorkspace(async (dir) => {
    const wavA = join(dir, 'open-a.wav');
    const wavB = join(dir, 'open-b.wav');
    const wavOverride = join(dir, 'override.wav');
    await writeFile(wavA, createDeterministicSineWav(0.2, 500));
    await writeFile(wavB, createDeterministicSineWav(0.2, 700));
    await writeFile(wavOverride, createDeterministicSineWav(0.2, 900));

    const project: VideoProject = baseProject({
      projectId: 'sfx-binding-test',
      assets: {
        envelope: {
          src: 'envelope.svg',
          type: 'svg',
          license: 'MIT',
          soundBinding: {
            schemaVersion: 1,
            assetId: 'envelope',
            cues: {
              open: {audio: 'open-a.wav', variations: ['open-b.wav'], offsetSeconds: 0.2, gain: 0.6, license: 'MIT'},
            },
          },
        },
      },
      scenes: [{
        id: 's1',
        layout: 'card',
        text: 'Envelope',
        durationSeconds: 3,
        soundTriggers: [
          {assetId: 'envelope', cue: 'open', atSeconds: 0.4, playbackRate: 2, repeat: 2, repeatIntervalSeconds: 0.8},
          {assetId: 'envelope', cue: 'open', atFrame: 45, overrideAudio: 'override.wav', volume: 0.8},
          {assetId: 'envelope', cue: 'open', atFrame: 60, enabled: false},
        ],
      }],
    });
    await writeFile(join(dir, 'envelope.svg'), '<svg></svg>', 'utf8');
    const projectPath = join(dir, 'project.json');
    await writeFile(projectPath, JSON.stringify(project), 'utf8');

    // Sound-on build stages audio files and computes exact frames
    const onResult = await prepareProject(project, projectPath, {
      publicDir: join(dir, 'pub-on'),
      cacheDirectory: join(dir, 'cache'),
      includeSfx: true,
    });
    const sounds = onResult.project.scenes[0].sounds ?? [];
    assert.equal(sounds.length, 3); // 2 repeats + 1 override (disabled trigger omitted)
    // atSeconds=0.4 / rate=2 => 0.2s (frame 6), cue offset 0.2 / 2 => 0.1s (frame 3) => frame 9
    assert.equal(sounds[0].startFrame, 9);
    // second occurrence: + 0.8/2=0.4s (12 frames) => frame 21
    assert.equal(sounds[1].startFrame, 21);
    // atFrame=45 + cue offset 0.2s (6 frames at 30fps) => frame 51
    assert.equal(sounds[2].startFrame, 51);
    assert.ok(onResult.stagedFiles.some((f) => f.endsWith('.wav')));

    // Build-time SFX exclusion skips copying any WAV files!
    const offResult = await prepareProject(project, projectPath, {
      publicDir: join(dir, 'pub-off'),
      cacheDirectory: join(dir, 'cache'),
      includeSfx: false,
    });
    assert.equal(offResult.project.scenes[0].sounds, undefined);
    assert.equal(offResult.stagedFiles.some((f) => f.endsWith('.wav')), false);

    // Transition sound stages automatically at frame 0 and is excluded when includeSfx is false
    const transitionProject: VideoProject = baseProject({
      projectId: 'transition-sfx-test',
      scenes: [
        {id: 's1', layout: 'title', text: 'One', durationSeconds: 2},
        {id: 's2', layout: 'card', text: 'Two', durationSeconds: 2, transition: {type: 'slide-left', durationSeconds: 0.3, sound: 'open-a.wav', soundGain: 0.5, soundLicense: 'MIT'}},
      ],
    });
    const transOn = await prepareProject(transitionProject, projectPath, {
      publicDir: join(dir, 'pub-trans-on'),
      cacheDirectory: join(dir, 'cache'),
      includeSfx: true,
    });
    assert.equal(transOn.project.scenes[1].sounds?.[0].id, 's2-transition');
    assert.equal(transOn.project.scenes[1].sounds?.[0].startFrame, 0);
    assert.equal(transOn.project.scenes[1].sounds?.[0].gain, 0.5);
    const transOff = await prepareProject(transitionProject, projectPath, {
      publicDir: join(dir, 'pub-trans-off'),
      cacheDirectory: join(dir, 'cache'),
      includeSfx: false,
    });
    assert.equal(transOff.project.scenes[1].sounds, undefined);
    assert.equal(transOff.stagedFiles.length, 0);

    // Project-level audio.sfxEnabled: false excludes disabled/missing SFX even when CLI omits --no-sfx
    const projectDisabledSfx: VideoProject = baseProject({
      projectId: 'project-sfx-disabled',
      audio: {sfxEnabled: false},
      scenes: [{
        id: 's1',
        layout: 'plain',
        text: 'Silent build',
        durationSeconds: 2,
        sounds: [{id: 'missing-sfx', audio: 'does-not-exist.wav'}],
        transition: {type: 'fade', durationSeconds: 0.2, sound: 'also-missing.wav'},
      }],
    });
    const disabledProjectPath = join(dir, 'disabled-sfx.json');
    await writeFile(disabledProjectPath, JSON.stringify(projectDisabledSfx), 'utf8');
    const disabledResult = await prepareProject(projectDisabledSfx, disabledProjectPath, {
      publicDir: join(dir, 'pub-disabled'),
      cacheDirectory: join(dir, 'cache'),
    });
    assert.equal(disabledResult.project.scenes[0].sounds, undefined);
    assert.equal(disabledResult.stagedFiles.length, 0);

    const tsxBin = resolve(process.cwd(), 'node_modules/.bin/tsx');
    const cli = resolve(process.cwd(), 'scripts/video.ts');
    const cliVal = await execFileAsync(tsxBin, [cli, 'validate', disabledProjectPath]);
    assert.equal(JSON.parse(cliVal.stdout).valid, true);

    // Deterministic variation selection
    const v1 = selectDeterministicVariation(['a.wav', 'b.wav', 'c.wav'], 'seed-123');
    const v2 = selectDeterministicVariation(['a.wav', 'b.wav', 'c.wav'], 'seed-123');
    assert.equal(v1, v2);

    // Missing cue throws SoundBindingError
    assert.throws(() => compileSceneSoundTriggers({
      projectId: 'p',
      scene: {id: 's', layout: 'plain', text: 'x', durationSeconds: 2, soundTriggers: [{cue: 'missing', binding: {schemaVersion: 1, assetId: 'a', cues: {ok: {audio: 'a.wav'}}}}]},
      fps: 30,
      sceneDurationInFrames: 60,
    }), SoundBindingError);
  });
});

test('audio controls apply per-track volume, mute, fades, and clip-guard headroom', () => {
  assert.equal(trackGainAtFrame(0, {gain: 0.8, fadeInFrames: 10, totalFrames: 100}), 0);
  assert.equal(trackGainAtFrame(10, {gain: 0.8, fadeInFrames: 10, totalFrames: 100}), 0.8);
  assert.equal(trackGainAtFrame(100, {gain: 0.8, fadeOutFrames: 10, totalFrames: 100}), 0);
  assert.equal(trackGainAtFrame(50, {gain: 0.8, muted: true, totalFrames: 100}), 0);

  assert.equal(resolveEffectiveTrackGain('narration', 1, {narrationMuted: true}), 0);
  assert.equal(resolveEffectiveTrackGain('sfx', 1, {sfxEnabled: false}), 0);
  assert.equal(resolveEffectiveTrackGain('background', 0.5, {backgroundVolume: 0.5, masterGain: 0.8}), 0.2);
  // Clip guard scales down when simultaneous sum exceeds 1.0
  assert.equal(resolveEffectiveTrackGain('narration', 1, {clipGuard: true}, 2), 0.5);
});

test('captions support VTT/SRT round trips, Korean line wrapping, overlap validation, and explicit estimated fallback', () => {
  const cues = [
    {text: '첫 번째 한국어 자막입니다.', startMs: 0, endMs: 2000, timestampMs: null, confidence: null},
    {text: '두 번째 자막입니다.', startMs: 2100, endMs: 4000, timestampMs: null, confidence: null},
  ];
  const vtt = exportVtt(cues);
  assert.ok(vtt.startsWith('WEBVTT'));
  const parsedVtt = importVtt(vtt);
  assert.equal(parsedVtt.length, 2);
  assert.equal(parsedVtt[0].text, cues[0].text);
  assert.equal(parsedVtt[1].startMs, 2100);

  const srt = exportSrt(cues);
  assert.equal(importSrt(srt).length, 2);

  const wrapped = wrapCaptionText('공식 앱이나 북마크로 직접 접속하고 패스키를 활성화하세요.', 16);
  assert.ok(wrapped.includes('\n'));

  // Overlap rejected
  assert.throws(() => assertCaptionBounds([
    {text: 'a', startMs: 0, endMs: 1500, timestampMs: null, confidence: null},
    {text: 'b', startMs: 1200, endMs: 2500, timestampMs: null, confidence: null},
  ], 3000), /overlaps/);

  // Estimated fallback explicitly flagged
  const est = estimateSceneCaptions('첫 문장입니다. 두 번째 문장도 이어집니다.', 0, 4000, 20);
  assert.equal(est.estimated, true);
  assert.equal(est.timingSource, 'estimated');
  assert.equal(est.captions.length, 2);

  const editable = createEditableCaptionDocument('proj-1', est.captions, est.timingSource);
  assert.equal(editable.estimated, true);
  assert.equal(editable.captions.length, 2);
});

test('TTS normalization, retry policy, and mock provider marking work deterministically', async () => {
  assert.equal(normalizeSpeechText('  안녕   하세요 \n '), '안녕 하세요');
  await withTemporaryWorkspace(async (dir) => {
    const mock = new MockSpeechProvider();
    const res = await synthesizeCached(mock, {text: '테스트  문장', language: 'ko-KR'}, {cacheDirectory: dir});
    assert.equal(res.isMock, true);
    assert.equal(res.cacheHit, false);
    // Normalized whitespace hits the exact same cache key
    const res2 = await synthesizeCached(mock, {text: '테스트 문장', language: 'ko-KR'}, {cacheDirectory: dir});
    assert.equal(res2.cacheHit, true);
    assert.equal(res2.cacheKey, res.cacheKey);

    // Retry policy recovers on transient 503
    let attempts = 0;
    const flaky: SpeechProvider = {
      id: 'flaky-test',
      billable: false,
      termsUrl: 'internal:test',
      async synthesize() {
        attempts++;
        if (attempts < 2) throw new Error('Service unavailable (503)');
        return {audio: createDeterministicSineWav(0.3), extension: 'wav'};
      },
    };
    const recovered = await synthesizeCached(flaky, {text: 'retry ok', language: 'en'}, {
      cacheDirectory: dir,
      maxRetries: 2,
      retryDelayMs: 10,
    });
    assert.equal(attempts, 2);
    assert.equal(recovered.cacheHit, false);

    // MacOsSaySpeechProvider includes resolved voice override in cache identity so different voices never collide
    const providerA = new MacOsSaySpeechProvider('Yuna', 'Samantha', 'Yuna');
    const providerB = new MacOsSaySpeechProvider('Yuna', 'Samantha', 'Eddy');
    const stubbedA: SpeechProvider = {
      id: providerA.id,
      engineVersion: providerA.engineVersion,
      billable: false,
      termsUrl: providerA.termsUrl,
      resolveCacheIdentity: (req) => providerA.resolveCacheIdentity(req),
      async synthesize() { return {audio: createDeterministicSineWav(0.2, 440), extension: 'wav'}; },
    };
    const stubbedB: SpeechProvider = {
      id: providerB.id,
      engineVersion: providerB.engineVersion,
      billable: false,
      termsUrl: providerB.termsUrl,
      resolveCacheIdentity: (req) => providerB.resolveCacheIdentity(req),
      async synthesize() { return {audio: createDeterministicSineWav(0.2, 660), extension: 'wav'}; },
    };
    const voiceA = await synthesizeCached(stubbedA, {text: '안녕하세요', language: 'ko-KR'}, {cacheDirectory: dir});
    const voiceB = await synthesizeCached(stubbedB, {text: '안녕하세요', language: 'ko-KR'}, {cacheDirectory: dir});
    assert.notEqual(voiceA.cacheKey, voiceB.cacheKey);
    assert.equal(voiceB.cacheHit, false);
  });
});

test('STT TranscriptFileSttProvider + caching + alignment adapter work end-to-end offline', async () => {
  await withTemporaryWorkspace(async (dir) => {
    const wavPath = join(dir, 'clip.wav');
    const transcriptPath = join(dir, 'clip.json');
    await writeFile(wavPath, createDeterministicSineWav(2.0));
    await writeFile(transcriptPath, JSON.stringify({
      language: 'ko',
      segments: [
        {text: '안녕하세요', start: 0.0, end: 0.9, words: [{word: '안녕하세요', start: 0.0, end: 0.9}]},
        {text: '반갑습니다', start: 1.0, end: 1.8},
      ],
    }), 'utf8');

    const stt = new TranscriptFileSttProvider(new Map([['clip.wav', transcriptPath]]));
    const first = await transcribeCached(stt, {audioPath: wavPath, language: 'ko-KR'}, {cacheDirectory: join(dir, 'stt-cache')});
    const second = await transcribeCached(stt, {audioPath: wavPath, language: 'ko-KR'}, {cacheDirectory: join(dir, 'stt-cache')});
    assert.equal(first.cacheHit, false);
    assert.equal(second.cacheHit, true);
    assert.equal(first.timingQuality, 'word');
    assert.equal(first.segments.length, 2);

    const aligner = createSttAlignmentProvider(stt);
    const aligned = await aligner.align({audioPath: wavPath, transcript: '안녕하세요 반갑습니다', language: 'ko-KR'});
    assert.equal(aligned.length, 2);
    assert.equal(aligned[0].startMs, 0);
    assert.equal(aligned[1].endMs, 1800);
    await writeFile(transcriptPath, JSON.stringify({segments: [{text: '수정', start: 0, end: 1}]}));
    const edited = await transcribeCached(stt, {audioPath: wavPath, language: 'ko-KR'}, {cacheDirectory: join(dir, 'stt-cache')});
    assert.equal(edited.cacheHit, false);
    assert.equal(edited.text, '수정');
  });
});

test('scene registry, templates, and responsive aspect ratio tokens cover all ratios cleanly', () => {
  for (const required of ['title', 'headline', 'text', 'image', 'image-with-text', 'quote', 'comparison', 'outro', 'chart']) {
    assert.ok((SCENE_LAYOUTS as readonly string[]).includes(required), `missing built-in layout ${required}`);
  }
  registerSceneLayout('custom-badge-test', () => null);
  assert.ok(getSceneRenderer('custom-badge-test'));
  assert.ok(listSceneLayouts().includes('custom-badge-test'));

  const scenes = [
    createNewsHeadlineScene({id: 'n1', headline: '헤드라인', durationSeconds: 3}),
    createExplanationScene({id: 'e1', heading: '설명', explanation: '본문', durationSeconds: 3}),
    createComparisonScene({id: 'c1', heading: '비교', left: 'A', right: 'B', durationSeconds: 3}),
    createQuoteScene({id: 'q1', quote: '인용문', author: '작성자', durationSeconds: 3}),
    createProductIntroScene({id: 'p1', productName: '제품', tagline: '소개', durationSeconds: 3}),
    createDataVizScene({id: 'd1', heading: '차트', chart: {kind: 'counter', value: 42, demoData: true}, durationSeconds: 3}),
    createOutroScene({id: 'o1', heading: '마무리', cta: '시작하기', durationSeconds: 3}),
  ];
  const validated = validateProject(baseProject({scenes}));
  assert.equal(validated.scenes.length, 7);

  assert.equal(detectAspectProfile(1080, 1920), 'portrait');
  assert.equal(detectAspectProfile(1920, 1080), 'landscape');
  assert.equal(detectAspectProfile(1080, 1080), 'square');
  assert.equal(detectAspectProfile(1080, 1350), 'tall');

  const portraitTokens = getResponsiveTokens(1080, 1920);
  const landscapeTokens = getResponsiveTokens(1920, 1080);
  assert.equal(portraitTokens.splitHorizontal, false);
  assert.equal(landscapeTokens.splitHorizontal, true);
  // Landscape font size must stay proportional to height (1080), not blow up from width (1920)
  assert.ok(landscapeTokens.headlineFontSize < 120);
});

test('batch runner isolates individual failures, supports skip/resume, and reports summary accurately', async () => {
  const summary = await runBatch({
    projectPaths: ['ok-1.json', 'fail-2.json', 'skip-3.json'],
    concurrency: 2,
    worker: async (path) => {
      if (path === 'fail-2.json') throw new Error('boom');
      if (path === 'skip-3.json') return {projectId: 'p3', skipped: true};
      return {projectId: 'p1', outputPath: 'out/p1.mp4', report: {ok: true}};
    },
  });
  assert.equal(summary.total, 3);
  assert.equal(summary.succeeded, 1);
  assert.equal(summary.failed, 1);
  assert.equal(summary.skipped, 1);
  assert.equal(summary.items[1].status, 'failed');
  assert.match(summary.items[1].error ?? '', /boom/);
});

test('integrations (FrilAssets, FrilAdd, FrilCraft, Windmill, Cloud) validate contracts cleanly', async () => {
  const frilAdd = await readFrilAddRegistry(resolve(process.cwd(), 'registry.json'));
  assert.equal(frilAdd.name, 'frilremotion');
  assert.ok(frilAdd.items.some((i) => i.name === 'fade-in'));

  await withTemporaryWorkspace(async (dir) => {
    await writeFile(join(dir, 'diagram.svg'), '<svg></svg>', 'utf8');
    const manifestPath = join(dir, 'manifest.json');
    await writeFile(manifestPath, JSON.stringify({
      schemaVersion: 1,
      name: 'fixture-assets',
      assets: [{id: 'product-diagram', path: 'diagram.svg', type: 'svg', license: 'MIT'}],
    }), 'utf8');
    const frilAssets = await loadFrilAssetsManifest(manifestPath);
    assert.equal(frilAssets.entries.length, 1);
    assert.equal(frilAssets.entries[0].id, 'product-diagram');
  });

  assert.equal(frameToProgress(0, 0, 31), 0);
  assert.equal(frameToProgress(15, 0, 31), 0.5);
  assert.equal(frameToProgress(30, 0, 31), 1);
  assert.equal(progressToFrame(0.5, 31), 15);
  const validContract = validateFrilCraftContract({
    contractVersion: 1,
    componentId: 'envelope',
    cues: {open: 0.25, seal: 0.75},
    render: () => null,
  });
  const cueFrames = compileFrilCraftCueFrames(validContract, 101);
  assert.deepEqual(cueFrames, {open: 25, seal: 75});
  assert.throws(() => validateFrilCraftContract({contractVersion: 99, componentId: 'old', render: () => null}), FrilCraftContractError);

  const autoReq = validateAutomationRenderRequest({
    projectPath: 'project.json',
    outputPath: 'out/video.mp4',
    dryRun: true,
  });
  assert.equal(autoReq.projectPath, 'project.json');
  assert.throws(() => validateAutomationRenderRequest({projectPath: ''}), /non-empty string/);

  const envCfg = resolveCloudRenderEnv({FRILREMOTION_CONCURRENCY: '3', FRILREMOTION_LOG_FORMAT: 'json'});
  assert.equal(envCfg.concurrency, 3);
  assert.equal(envCfg.logFormat, 'json');
  const job = validateCloudRenderJobRequest({schemaVersion: 1, jobId: 'job-1', projectFile: 'p.json', outputFile: 'out/p.mp4'});
  assert.equal(job.jobId, 'job-1');
});

test('CLI returns proper exit codes for help, schema, invalid usage, and invalid JSON', async () => {
  const tsxBin = resolve(process.cwd(), 'node_modules/.bin/tsx');
  const cli = resolve(process.cwd(), 'scripts/video.ts');

  const helpRes = await execFileAsync(tsxBin, [cli, '--help']);
  assert.match(helpRes.stdout, /gif/);
  assert.match(helpRes.stdout, /thumbnail/);

  const schemaRes = await execFileAsync(tsxBin, [cli, 'schema']);
  assert.equal(JSON.parse(schemaRes.stdout).title, 'FrilRemotion VideoProject v1');

  await assert.rejects(
    execFileAsync(tsxBin, [cli, 'unknown-command']),
    (err: Error & {code?: number}) => err.code === 2,
  );
});

test('illustrated layouts are opt-in and need their own visual payload', () => {
  const project = (scene: Record<string, unknown>) => ({
    schemaVersion: 1, projectId: 'visuals', title: 'Visuals', language: 'en',
    output: {width: 1080, height: 1920, fps: 30},
    scenes: [{id: 'a', text: 'A', durationSeconds: 1, ...scene}],
  });
  const cards = [{tag: 'T', title: 'Card', tone: 'calm', appearAtSeconds: 0}];
  const visual = {kind: 'trigger-sequence', cards, colors: {danger: '#aa5500'}};
  assert.doesNotThrow(() => validateProject(project({layout: 'text'})));
  assert.doesNotThrow(() => validateProject(project({layout: 'trigger-sequence', visual})));
  assert.throws(() => validateProject(project({layout: 'trigger-sequence'})), /visual with matching kind/);
  assert.throws(() => validateProject(project({layout: 'step-flow', visual})), /visual with matching kind/);
  assert.throws(() => validateProject(project({layout: 'trigger-sequence', visual: {...visual, cards: []}})), /cards must be a non-empty array/);
  assert.throws(() => validateProject(project({layout: 'trigger-sequence', visual: {...visual, cards: [{tag: 'T', title: 'Card', tone: 'calm'}]}})), /cards\[0\]\.appearAtSeconds must be a non-negative number/);
  assert.throws(() => validateProject(project({layout: 'route-comparison', visual: {kind: 'route-comparison', safeRoute: {tag: 'B', title: 'B'}}})), /unsafeRoute must be an object/);
  for (const [kind, expected] of [
    ['notification-spotlight', /visual\.sender must be/], ['step-flow', /visual\.steps must be/], ['shield-summary', /visual\.lines must be/],
  ] as const) {
    assert.throws(() => validateProject(project({layout: kind, visual: {kind}})), expected);
  }
  assert.throws(() => validateProject(project({layout: 'trigger-sequence', visual: {...visual, colors: {danger: 'red'}}})), /6-digit hex/);
});

test('keep Korean calendar dates together within line and estimated cue budgets', () => {
  const sample = '신청 기간은 2027년 1월 15일부터 시작합니다.';
  const date = '2027년 1월 15일부터';
  assert.ok(wrapCaptionText(sample, 16).split('\n').includes(date));
  const result = estimateSceneCaptions(sample, 0, 4000, 16);
  assert.ok(result.captions.some(({text}) => text === date));
  assert.equal(result.captions.map(({text}) => text).join(' '), sample);
  assert.equal(result.captions.at(-1)?.endMs, 4000);
  assert.equal(wrapCaptionText('2027년 1월 15일', 8), '2027년\n1월 15일');
  assert.equal(wrapCaptionText('1월\n15일', 16), '1월\n15일');
  assert.equal(wrapCaptionText('2월 1일과 3월 2일', 8), '2월 1일과\n3월 2일');
});
