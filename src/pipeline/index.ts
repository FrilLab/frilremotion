export {musicGainAtFrame} from './audio';
export {assertCaptionBounds, exportSrt, importSrt} from './captions';
export type {CaptionAlignmentProvider, CaptionAlignmentRequest} from './captions';
export {prepareProject, readProjectFile} from './prepare';
export {framesToMilliseconds, PROJECT_SCHEMA_VERSION, ProjectValidationError, secondsToFrames, validateProject} from './project';
export type {
  MotionPreset,
  PreparedProject,
  PreparedScene,
  ProjectCaption,
  ProjectMedia,
  ProjectScene,
  ProjectSound,
  SceneLayout,
  SourceAttribution,
  VideoProject,
} from './project';
export {GoogleCloudTtsProvider, synthesizeCached} from './speech';
export type {CachedSpeech, SpeechProvider, SpeechRequest, SpeechResult} from './speech';
