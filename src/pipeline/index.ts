export {
  AssetResolutionError,
  AssetResolver,
  ALLOWED_EXTENSIONS,
  assertPathWithinRoot,
  createProjectAssetResolver,
  DEFAULT_EXTERNAL_URL_POLICY,
  validateAssetManifest,
  validateExternalAssetUrl,
} from './assets';
export type {
  AssetIndexEntry,
  AssetKind,
  AssetManifest,
  AssetManifestEntry,
  ExternalUrlPolicy,
  ResolvedAsset,
} from './assets';
export {
  deterministicHash32,
  musicGainAtFrame,
  resolveEffectiveTrackGain,
  selectDeterministicVariation,
  trackGainAtFrame,
} from './audio';
export type {MusicEnvelope, SpeechInterval, TrackCategory, TrackEnvelope} from './audio';
export {runBatch} from './batch';
export type {BatchItemResult, BatchItemStatus, BatchSummary, RunBatchOptions} from './batch';
export {
  assertCaptionBounds,
  createEditableCaptionDocument,
  createSttAlignmentProvider,
  estimateSceneCaptions,
  exportSrt,
  exportVtt,
  importSrt,
  importVtt,
  wrapCaptionText,
} from './captions';
export type {
  AlignedCaptionResult,
  CaptionAlignmentProvider,
  CaptionAlignmentRequest,
  EditableCaptionDocument,
} from './captions';
export {prepareProject, readProjectFile, runFfprobe} from './prepare';
export type {PrepareOptions, PreparedResult} from './prepare';
export {
  framesToMilliseconds,
  isSafeAssetReference,
  MOTION_PRESETS,
  PROJECT_SCHEMA_VERSION,
  ProjectValidationError,
  SCENE_LAYOUTS,
  secondsToFrames,
  validateProject,
} from './project';
export type {
  AssetSoundBinding,
  AudioControls,
  CaptionsConfig,
  CaptionTimingSource,
  CharacterExpression,
  CharacterPose,
  ChartDataItem,
  MotionConfig,
  MotionDirection,
  MotionPreset,
  PreparedProject,
  PreparedScene,
  PreparedSound,
  ProjectAssetEntry,
  ProjectCaption,
  ProjectMedia,
  ProjectMetadata,
  ProjectScene,
  ProjectSound,
  SceneCharacter,
  SceneChartData,
  SceneLayout,
  SceneSoundTrigger,
  SceneTransition,
  SceneTransitionType,
  SceneVisual,
  SceneVisualIcon,
  SoundCueDefinition,
  SourceAttribution,
  VideoProject,
} from './project';
export {compileSceneSoundTriggers, SoundBindingError} from './sound-binding';
export type {CompiledBoundSound, CompileSoundBindingsOptions} from './sound-binding';
export {
  createDeterministicSineWav,
  GoogleCloudTtsProvider,
  MacOsSaySpeechProvider,
  MockSpeechProvider,
  normalizeSpeechText,
  synthesizeCached,
} from './speech';
export type {CachedSpeech, SpeechProvider, SpeechRequest, SpeechResult, SynthesizeCachedOptions} from './speech';
export {
  LocalWhisperCliSttProvider,
  OpenAiWhisperSttProvider,
  parseSttTranscriptFile,
  transcribeCached,
  TranscriptFileSttProvider,
} from './stt';
export type {CachedSttResult, SttProvider, SttRequest, SttResult, SttSegment, SttWord} from './stt';
export {applyPronunciationRules, SupertonicSpeechProvider} from './supertonic';
export type {PronunciationRules, SupertonicOptions} from './supertonic';
export {withTemporaryWorkspace} from './temp';
export {
  compileTimeline,
  framesToSeconds,
  millisecondsToFrames,
  TimelineError,
} from './timeline';
export type {
  CompiledAudioPlacement,
  CompiledCaptionWindow,
  CompiledMotionWindow,
  CompiledTimeline,
  CompiledTimelineScene,
  CompileTimelineInput,
  RoundingMode,
  TimelineCaptionInput,
  TimelineSceneInput,
  TimelineTransitionType,
} from './timeline';
export {layerPosition, layerTransform, resolveLayers, type LayerKeyframe, type SceneLayer, type TimedLayer} from './layers';
export {inspectQuality, type QualityWarning} from './quality';
export {placeCaption, type CaptionBox, type CaptionInterval, type ReservedArea} from './caption-placement';
