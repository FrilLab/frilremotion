import type {Caption} from '@remotion/captions';

export const PROJECT_SCHEMA_VERSION = 1 as const;

export type SceneLayout = 'headline' | 'highlight' | 'card' | 'warning' | 'code' | 'comparison' | 'image' | 'plain';
export type MotionPreset = 'fade-up' | 'scale-in' | 'slide-left' | 'fade' | 'none';

export type SourceAttribution = {
  title?: string;
  url?: string;
  creator?: string;
  license?: string;
};

export type ProjectMedia = {
  src: string;
  type: 'image' | 'video';
  alt: string;
  fit?: 'cover' | 'contain';
  license?: string;
  source?: SourceAttribution;
};

export type ProjectSound = {
  id: string;
  audio: string;
  offsetSeconds?: number;
  gain?: number;
  license?: string;
  source?: SourceAttribution;
};

export type ProjectScene = {
  id: string;
  layout: SceneLayout;
  text: string;
  body?: string;
  label?: string;
  left?: string;
  right?: string;
  code?: string;
  durationSeconds?: number;
  narration?: {
    text: string;
    audio?: string;
    voice?: string;
    language?: string;
    rate?: number;
    license?: string;
    source?: SourceAttribution;
  };
  media?: ProjectMedia;
  sounds?: ProjectSound[];
  animation?: MotionPreset;
  sources?: string[];
  attribution?: string[];
};

export type ProjectCaption = {
  text: string;
  startSeconds: number;
  endSeconds: number;
  sceneId?: string;
};

export type VideoProject = {
  schemaVersion: typeof PROJECT_SCHEMA_VERSION;
  projectId: string;
  title: string;
  language: string;
  output: {width: number; height: number; fps: number};
  theme?: {
    background?: string;
    foreground?: string;
    accent?: string;
    fontFamily?: string;
    font?: {family: string; src: string; license: string; source?: SourceAttribution};
  };
  scenes: ProjectScene[];
  captions?: ProjectCaption[];
  music?: {
    audio: string;
    gain?: number;
    duckGain?: number;
    attackSeconds?: number;
    releaseSeconds?: number;
    fadeInSeconds?: number;
    fadeOutSeconds?: number;
    loop?: boolean;
    license: string;
    source?: SourceAttribution;
  };
  sources?: SourceAttribution[];
  attribution?: string[];
};

export type PreparedScene = Omit<ProjectScene, 'narration'> & {
  startFrame: number;
  durationInFrames: number;
  narration?: NonNullable<ProjectScene['narration']> & {
    audio: string;
    durationInFrames: number;
  };
};

export type PreparedProject = Omit<VideoProject, 'scenes' | 'captions'> & {
  durationInFrames: number;
  scenes: PreparedScene[];
  captions: Caption[];
  music?: NonNullable<VideoProject['music']> & {audio: string};
};

export class ProjectValidationError extends Error {
  readonly issues: string[];

  constructor(issues: string[]) {
    super(`Invalid video project:\n${issues.map((issue) => `- ${issue}`).join('\n')}`);
    this.name = 'ProjectValidationError';
    this.issues = issues;
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isText = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isAssetReference = (value: unknown): value is string =>
  isText(value) && !/^(?:[a-z]+:|\/|\\|[a-z]:[\\/])/i.test(value);

const validateSource = (value: unknown, path: string, issues: string[]): void => {
  if (!isRecord(value)) {
    issues.push(`${path} must be an object`);
    return;
  }
  for (const field of ['title', 'url', 'creator', 'license'] as const) {
    if (value[field] !== undefined && !isText(value[field])) issues.push(`${path}.${field} must be a non-empty string`);
  }
  if (value.url !== undefined && !/^https?:\/\//i.test(value.url as string)) {
    issues.push(`${path}.url must use http or https`);
  }
};

/** Validate untrusted JSON before it is used as renderer props or a filesystem reference. */
export const validateProject = (value: unknown): VideoProject => {
  const issues: string[] = [];
  if (!isRecord(value)) {
    throw new ProjectValidationError(['the root value must be an object']);
  }

  if (value.schemaVersion !== PROJECT_SCHEMA_VERSION) {
    issues.push(`schemaVersion must be ${PROJECT_SCHEMA_VERSION}`);
  }
  if (!isText(value.projectId) || !/^[a-zA-Z0-9._-]{1,80}$/.test(value.projectId)) {
    issues.push('projectId must be 1–80 letters, numbers, dots, underscores or hyphens');
  }
  if (!isText(value.title)) issues.push('title must be a non-empty string');
  if (!isText(value.language) || !/^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/.test(value.language)) {
    issues.push('language must be a BCP 47 language tag such as en or ko-KR');
  }

  const output = value.output;
  if (!isRecord(output)) {
    issues.push('output must contain width, height and fps');
  } else {
    const {width, height, fps} = output;
    if (!Number.isInteger(width) || (width as number) < 320 || (width as number) > 4096) {
      issues.push('output.width must be an integer from 320 to 4096');
    }
    if (!Number.isInteger(height) || (height as number) < 320 || (height as number) > 4096) {
      issues.push('output.height must be an integer from 320 to 4096');
    }
    if (Number.isInteger(width) && Number.isInteger(height) && (width as number) * (height as number) > 8_294_400) {
      issues.push('output dimensions may not exceed 8,294,400 pixels');
    }
    if (!Number.isInteger(fps) || (fps as number) < 1 || (fps as number) > 60) {
      issues.push('output.fps must be an integer from 1 to 60');
    }
  }

  if (!Array.isArray(value.scenes) || value.scenes.length === 0 || value.scenes.length > 200) {
    issues.push('scenes must be an array with 1–200 entries');
  } else {
    const ids = new Set<string>();
    value.scenes.forEach((rawScene, index) => {
      const path = `scenes[${index}]`;
      if (!isRecord(rawScene)) {
        issues.push(`${path} must be an object`);
        return;
      }
      if (!isText(rawScene.id) || !/^[a-zA-Z0-9._-]{1,80}$/.test(rawScene.id)) {
        issues.push(`${path}.id is invalid`);
      } else if (ids.has(rawScene.id)) {
        issues.push(`${path}.id duplicates ${rawScene.id}`);
      } else {
        ids.add(rawScene.id);
      }
      if (!['headline', 'highlight', 'card', 'warning', 'code', 'comparison', 'image', 'plain'].includes(String(rawScene.layout))) {
        issues.push(`${path}.layout is unsupported`);
      }
      if (!isText(rawScene.text)) issues.push(`${path}.text must be a non-empty string`);
      if (rawScene.durationSeconds !== undefined && (!isFiniteNumber(rawScene.durationSeconds) || rawScene.durationSeconds <= 0 || rawScene.durationSeconds > 600)) {
        issues.push(`${path}.durationSeconds must be greater than 0 and at most 600`);
      }
      if (!rawScene.narration && rawScene.durationSeconds === undefined) {
        issues.push(`${path} needs durationSeconds when it has no narration audio`);
      }
      if (rawScene.narration !== undefined) {
        if (!isRecord(rawScene.narration) || !isText(rawScene.narration.text)) {
          issues.push(`${path}.narration must contain non-empty text`);
        } else {
          if (rawScene.narration.audio !== undefined && !isAssetReference(rawScene.narration.audio)) {
            issues.push(`${path}.narration.audio must be a relative local asset path`);
          }
          for (const field of ['voice', 'language', 'license'] as const) {
            if (rawScene.narration[field] !== undefined && !isText(rawScene.narration[field])) {
              issues.push(`${path}.narration.${field} must be a non-empty string`);
            }
          }
          if (rawScene.narration.language !== undefined && !/^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/.test(rawScene.narration.language as string)) {
            issues.push(`${path}.narration.language must be a BCP 47 language tag`);
          }
          if (rawScene.narration.rate !== undefined && (!isFiniteNumber(rawScene.narration.rate) || rawScene.narration.rate < 0.5 || rawScene.narration.rate > 2)) {
            issues.push(`${path}.narration.rate must be from 0.5 to 2`);
          }
          if (rawScene.narration.source !== undefined) validateSource(rawScene.narration.source, `${path}.narration.source`, issues);
        }
      }
      if (rawScene.media !== undefined) {
        if (!isRecord(rawScene.media) || !isAssetReference(rawScene.media.src)) {
          issues.push(`${path}.media.src must be a relative local asset path`);
        } else {
          if (!['image', 'video'].includes(String(rawScene.media.type))) issues.push(`${path}.media.type must be image or video`);
          if (!isText(rawScene.media.alt)) issues.push(`${path}.media.alt is required`);
          if (rawScene.media.fit !== undefined && !['cover', 'contain'].includes(String(rawScene.media.fit))) issues.push(`${path}.media.fit must be cover or contain`);
          if (rawScene.media.license !== undefined && !isText(rawScene.media.license)) issues.push(`${path}.media.license must be a non-empty string`);
          if (rawScene.media.source !== undefined) validateSource(rawScene.media.source, `${path}.media.source`, issues);
        }
      }
      if (rawScene.animation !== undefined && !['fade-up', 'scale-in', 'slide-left', 'fade', 'none'].includes(String(rawScene.animation))) {
        issues.push(`${path}.animation is unsupported`);
      }
      if (rawScene.sounds !== undefined) {
        if (!Array.isArray(rawScene.sounds)) {
          issues.push(`${path}.sounds must be an array`);
        } else {
          const soundIds = new Set<string>();
          rawScene.sounds.forEach((sound, soundIndex) => {
            if (!isRecord(sound) || !isText(sound.id) || !isAssetReference(sound.audio)) {
              issues.push(`${path}.sounds[${soundIndex}] needs an id and relative local audio path`);
              return;
            }
            if (soundIds.has(sound.id)) issues.push(`${path}.sounds[${soundIndex}].id duplicates ${sound.id}`);
            soundIds.add(sound.id);
            if (sound.offsetSeconds !== undefined && (!isFiniteNumber(sound.offsetSeconds) || sound.offsetSeconds < 0)) issues.push(`${path}.sounds[${soundIndex}].offsetSeconds must be non-negative`);
            if (sound.gain !== undefined && (!isFiniteNumber(sound.gain) || sound.gain < 0 || sound.gain > 1)) issues.push(`${path}.sounds[${soundIndex}].gain must be from 0 to 1`);
            if (sound.license !== undefined && !isText(sound.license)) issues.push(`${path}.sounds[${soundIndex}].license must be a non-empty string`);
            if (sound.source !== undefined) validateSource(sound.source, `${path}.sounds[${soundIndex}].source`, issues);
          });
        }
      }
    });
  }

  if (value.captions !== undefined) {
    if (!Array.isArray(value.captions)) {
      issues.push('captions must be an array');
    } else {
      let previousStart = -1;
      value.captions.forEach((caption, index) => {
        if (!isRecord(caption) || !isText(caption.text) || !isFiniteNumber(caption.startSeconds) || !isFiniteNumber(caption.endSeconds)) {
          issues.push(`captions[${index}] needs text, startSeconds and endSeconds`);
        } else if (caption.startSeconds < 0 || caption.endSeconds <= caption.startSeconds) {
          issues.push(`captions[${index}] must have positive ordered timestamps`);
        } else {
          if (caption.startSeconds < previousStart) issues.push(`captions[${index}] is out of chronological order`);
          previousStart = caption.startSeconds;
          if (caption.sceneId !== undefined && (!isText(caption.sceneId) || !/^[a-zA-Z0-9._-]{1,80}$/.test(caption.sceneId))) {
            issues.push(`captions[${index}].sceneId is invalid`);
          }
        }
      });
    }
  }

  if (value.music !== undefined) {
    if (!isRecord(value.music) || !isAssetReference(value.music.audio)) {
      issues.push('music.audio must be a relative local asset path');
    } else {
      for (const field of ['gain', 'duckGain'] as const) {
        const v = value.music[field];
        if (v !== undefined && (!isFiniteNumber(v) || v < 0 || v > 1)) issues.push(`music.${field} must be from 0 to 1`);
      }
      for (const field of ['attackSeconds', 'releaseSeconds', 'fadeInSeconds', 'fadeOutSeconds'] as const) {
        const v = value.music[field];
        if (v !== undefined && (!isFiniteNumber(v) || v < 0 || v > 600)) issues.push(`music.${field} must be from 0 to 600 seconds`);
      }
      if (value.music.loop !== undefined && typeof value.music.loop !== 'boolean') issues.push('music.loop must be a boolean');
      if (!isText(value.music.license)) issues.push('music.license is required');
      if (value.music.source !== undefined) validateSource(value.music.source, 'music.source', issues);
    }
  }
  if (value.theme !== undefined && !isRecord(value.theme)) issues.push('theme must be an object');
  if (isRecord(value.theme)) {
    for (const field of ['background', 'foreground', 'accent', 'fontFamily'] as const) {
      if (value.theme[field] !== undefined && !isText(value.theme[field])) issues.push(`theme.${field} must be a non-empty string`);
    }
  }
  if (isRecord(value.theme) && value.theme.font !== undefined) {
    const font = value.theme.font;
    if (!isRecord(font) || !isText(font.family) || !isAssetReference(font.src) || !isText(font.license)) {
      issues.push('theme.font must have family, relative local src and license');
    } else if (!/\.(?:woff2?|ttf|otf)$/i.test(font.src)) {
      issues.push('theme.font.src must be a WOFF, WOFF2, TTF or OTF file');
    } else if (!/^[\w .-]{1,100}$/.test(font.family)) {
      issues.push('theme.font.family contains unsupported characters');
    }
  }

  if (value.sources !== undefined) {
    if (!Array.isArray(value.sources)) issues.push('sources must be an array');
    else value.sources.forEach((source, index) => validateSource(source, `sources[${index}]`, issues));
  }
  if (value.attribution !== undefined && (!Array.isArray(value.attribution) || value.attribution.some((line) => !isText(line)))) {
    issues.push('attribution must be an array of non-empty strings');
  }

  if (issues.length > 0) throw new ProjectValidationError(issues);
  return value as unknown as VideoProject;
};

/** Round every positive duration up, so audio never loses its final partial frame. */
export const secondsToFrames = (seconds: number, fps: number): number => {
  if (!Number.isFinite(seconds) || seconds < 0 || !Number.isInteger(fps) || fps <= 0) {
    throw new RangeError('seconds must be non-negative and fps must be a positive integer');
  }
  return Math.ceil(seconds * fps - 1e-9);
};

export const framesToMilliseconds = (frames: number, fps: number): number =>
  Math.round((frames * 1000) / fps);
