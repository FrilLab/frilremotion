import {validateLayers, type SceneLayer, type TimedLayer} from './layers';
import type {Caption} from '@remotion/captions';
import {framesToMilliseconds, secondsToFrames} from './timeline';

export {framesToMilliseconds, secondsToFrames};

export const PROJECT_SCHEMA_VERSION = 1 as const;

export const SCENE_LAYOUTS = [
  'canvas',
  'title',
  'headline',
  'text',
  'plain',
  'highlight',
  'card',
  'warning',
  'code',
  'comparison',
  'image',
  'image-with-text',
  'quote',
  'outro',
  'chart',
  'notification-spotlight',
  'step-flow',
  'trigger-sequence',
  'route-comparison',
  'shield-summary',
] as const;

export type SceneLayout = (typeof SCENE_LAYOUTS)[number];

export const MOTION_PRESETS = [
  'fade',
  'fade-in',
  'fade-out',
  'fade-up',
  'slide-left',
  'slide-in',
  'slide-out',
  'scale-in',
  'reveal',
  'stagger',
  'text-reveal',
  'image-pan',
  'image-zoom',
  'card-enter',
  'progress-reveal',
  'counter',
  'none',
] as const;

export type MotionPreset = (typeof MOTION_PRESETS)[number];

export type MotionDirection = 'left' | 'right' | 'up' | 'down';

export type MotionConfig = {
  preset: MotionPreset;
  durationSeconds?: number;
  delaySeconds?: number;
  easing?: string;
  direction?: MotionDirection;
  intensity?: number;
  distance?: number;
};

export type SceneTransitionType = 'cut' | 'fade' | 'slide-left' | 'slide-up';

export type SceneTransition = {
  type: SceneTransitionType;
  durationSeconds?: number;
  /** Optional relative local audio path or `asset:<id>` played at scene transition onset. */
  sound?: string;
  soundGain?: number;
  soundLicense?: string;
};

export type SourceAttribution = {
  title?: string;
  url?: string;
  creator?: string;
  license?: string;
};

export type SoundCueDefinition = {
  audio: string;
  offsetSeconds?: number;
  gain?: number;
  variations?: string[];
  license?: string;
  source?: SourceAttribution;
};

export type AssetSoundBinding = {
  schemaVersion: 1;
  assetId: string;
  enabled?: boolean;
  cues: Record<string, SoundCueDefinition>;
};

export type SceneSoundTrigger = {
  id?: string;
  assetId?: string;
  binding?: AssetSoundBinding;
  cue: string;
  atSeconds?: number;
  atFrame?: number;
  playbackRate?: number;
  repeat?: number;
  repeatIntervalSeconds?: number;
  volume?: number;
  enabled?: boolean;
  overrideAudio?: string;
  license?: string;
  source?: SourceAttribution;
};

export type ProjectAssetEntry = {
  src: string;
  type: 'image' | 'svg' | 'audio' | 'video' | 'font';
  alt?: string;
  license?: string;
  source?: SourceAttribution;
  soundBinding?: AssetSoundBinding;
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
  enabled?: boolean;
  fadeInSeconds?: number;
  fadeOutSeconds?: number;
  startOffsetSeconds?: number;
  endTrimSeconds?: number;
  variations?: string[];
  license?: string;
  source?: SourceAttribution;
};

export type ChartDataItem = {
  label: string;
  value: number;
  secondaryValue?: number;
  color?: string;
};

export type SceneChartData = {
  kind: 'bar' | 'line' | 'counter' | 'comparison';
  title?: string;
  unit?: string;
  xLabel?: string;
  yLabel?: string;
  sourceLabel?: string;
  demoData?: boolean;
  items?: ChartDataItem[];
  value?: number;
  fromValue?: number;
  prefix?: string;
  suffix?: string;
  decimals?: number;
  legend?: [string, string];
};

export type CharacterPose = 'neutral' | 'pointing' | 'explaining' | 'celebrating';
export type CharacterExpression = 'neutral' | 'happy' | 'alert' | 'thinking';

export type SceneCharacter = {
  asset?: string;
  builtin?: 'vector-presenter';
  name?: string;
  position?: 'left' | 'right' | 'center' | {x: number; y: number};
  scale?: number;
  pose?: CharacterPose;
  expression?: CharacterExpression;
  enter?: MotionPreset;
  exit?: MotionPreset;
  alt?: string;
  license?: string;
  source?: SourceAttribution;
};

export type SceneVisualIcon = 'message' | 'package' | 'browser' | 'warning' | 'lock' | 'shield' | 'app' | 'phone';

/**
 * Data for the opt-in illustrated layouts. Labels are drawn only when provided, and `colors`
 * (6-digit hex) lets a scene choose its own status colours.
 */
export type SceneVisual = {colors?: {danger?: string; safe?: string}} & (
  | {
      kind: 'notification-spotlight';
      deviceTime?: string;
      statusText?: string;
      icon?: SceneVisualIcon;
      lockLabel?: string;
      appName: string;
      sender: string;
      timestamp?: string;
      messageBody: string;
      highlightText: string;
      linkPreview?: string;
      linkTag?: string;
      /** Replaces `linkTag` once the emphasis starts. */
      linkAlertTag?: string;
      warningLabel?: string;
      emphasisAtSeconds?: number;
    }
  | {
      kind: 'step-flow';
      summarySteps?: string[];
      steps: Array<{
        id: string;
        tag: string;
        title: string;
        subtitle?: string;
        icon: SceneVisualIcon;
        tone?: 'neutral' | 'warning' | 'danger' | 'safe';
        activateAtSeconds?: number;
        urlBar?: string;
        urlTag?: string;
        maskedFields?: string[];
      }>;
    }
  | {
      kind: 'trigger-sequence';
      cards: Array<{
        tag: string;
        title: string;
        subtitle?: string;
        badge?: string;
        tone: 'calm' | 'urgent' | 'safe';
        appearAtSeconds: number;
        emphasizeAtSeconds?: number;
        examplePill?: string;
        progressLabel?: string;
        progressTag?: string;
        icon?: SceneVisualIcon;
      }>;
      takeaway?: string;
    }
  | {
      kind: 'route-comparison';
      switchLabel?: string;
      unsafeRoute: {
        icon?: SceneVisualIcon;
        tag: string;
        title: string;
        subtitle?: string;
        strikeAtSeconds?: number;
      };
      safeRoute: {
        icon?: SceneVisualIcon;
        tag: string;
        title: string;
        items?: string[];
        activateAtSeconds?: number;
      };
      extraTip?: {
        icon?: SceneVisualIcon;
        label: string;
        text: string;
        appearAtSeconds?: number;
      };
    }
  | {
      kind: 'shield-summary';
      badge?: string;
      lines: Array<{
        text: string;
        accent?: boolean;
        appearAtSeconds: number;
      }>;
      checklist?: string[];
      checklistStartSeconds?: number;
    }
);

export type ProjectScene = {
  layers?: SceneLayer[];
  id: string;
  layout: SceneLayout;
  text: string;
  body?: string;
  subtitle?: string;
  label?: string;
  left?: string;
  right?: string;
  leftLabel?: string;
  rightLabel?: string;
  code?: string;
  quoteAuthor?: string;
  quoteRole?: string;
  cta?: string;
  bullets?: string[];
  chart?: SceneChartData;
  visual?: SceneVisual;
  character?: SceneCharacter;
  durationSeconds?: number;
  transition?: SceneTransition;
  narration?: {
    text: string;
    audio?: string;
    voice?: string;
    language?: string;
    rate?: number;
    gain?: number;
    license?: string;
    source?: SourceAttribution;
  };
  media?: ProjectMedia;
  sounds?: ProjectSound[];
  soundTriggers?: SceneSoundTrigger[];
  animation?: MotionPreset;
  motion?: MotionConfig;
  sources?: string[];
  attribution?: string[];
};

export type ProjectCaption = {
  text: string;
  startSeconds: number;
  endSeconds: number;
  sceneId?: string;
};

export type CaptionsConfig = {
  enabled?: boolean;
  position?: 'bottom' | 'top' | 'center';
  maxCharsPerLine?: number;
  fontSizeScale?: number;
  backgroundColor?: string;
  textColor?: string;
  safeMarginRatio?: number;
};

export type AudioControls = {
  narrationVolume?: number;
  narrationMuted?: boolean;
  backgroundVolume?: number;
  backgroundMuted?: boolean;
  sfxVolume?: number;
  sfxMuted?: boolean;
  sfxEnabled?: boolean;
  masterGain?: number;
  clipGuard?: boolean;
};

export type ProjectMetadata = {
  description?: string;
  author?: string;
  tags?: string[];
  createdAt?: string;
  aspectRatio?: '9:16' | '16:9' | '1:1' | '4:5' | 'custom';
  custom?: Record<string, string | number | boolean>;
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
    secondaryAccent?: string;
    fontFamily?: string;
    font?: {family: string; src: string; license: string; source?: SourceAttribution};
  };
  assets?: Record<string, ProjectAssetEntry>;
  assetManifests?: string[];
  scenes: ProjectScene[];
  captions?: ProjectCaption[];
  captionsConfig?: CaptionsConfig;
  audio?: AudioControls;
  music?: {
    audio: string;
    gain?: number;
    duckGain?: number;
    attackSeconds?: number;
    releaseSeconds?: number;
    fadeInSeconds?: number;
    fadeOutSeconds?: number;
    startOffsetSeconds?: number;
    endTrimSeconds?: number;
    muted?: boolean;
    loop?: boolean;
    license: string;
    source?: SourceAttribution;
  };
  metadata?: ProjectMetadata;
  sources?: SourceAttribution[];
  attribution?: string[];
};

export type PreparedSound = ProjectSound & {
  startFrame: number;
  durationInFrames?: number;
  resolvedVariation?: string;
};

export type PreparedScene = Omit<ProjectScene, 'layers' | 'narration' | 'sounds' | 'character'> & {
  startFrame: number;
  durationInFrames: number;
  transitionOverlapFrames?: number;
  layers?: TimedLayer[];
  sounds?: PreparedSound[];
  character?: SceneCharacter & {asset?: string};
  narration?: NonNullable<ProjectScene['narration']> & {
    audio: string;
    startOffsetFrames?: number;
    durationInFrames: number;
  };
};

export type CaptionTimingSource = 'provider' | 'explicit' | 'measured-scene' | 'estimated';

export type PreparedProject = Omit<VideoProject, 'scenes' | 'captions'> & {
  durationInFrames: number;
  scenes: PreparedScene[];
  captions: Caption[];
  captionTimingSource?: CaptionTimingSource;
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

/**
 * Validate a local asset reference or logical `asset:<id>` / `manifest:<id>` reference.
 * Rejects URLs, absolute paths, drive paths, null bytes, and `..` path traversal segments.
 */
export const isSafeAssetReference = (value: unknown): value is string => {
  if (!isText(value)) return false;
  if (/[\0\r\n]/.test(value)) return false;
  if (/^(?:asset|manifest):[a-zA-Z0-9._/-]{1,120}$/.test(value)) {
    return !value.split('/').includes('..');
  }
  if (/^(?:[a-z]+:|\/|\\|[a-z]:[\\/])/i.test(value)) return false;
  const normalizedSegments = value.replaceAll('\\', '/').split('/');
  if (normalizedSegments.some((segment) => segment === '..')) return false;
  return true;
};

const isAssetReference = isSafeAssetReference;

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

const validateSoundBinding = (value: unknown, path: string, issues: string[]): void => {
  if (!isRecord(value)) {
    issues.push(`${path} must be an object`);
    return;
  }
  if (value.schemaVersion !== 1) issues.push(`${path}.schemaVersion must be 1`);
  if (!isText(value.assetId) || !/^[a-zA-Z0-9._-]{1,80}$/.test(value.assetId)) {
    issues.push(`${path}.assetId must be a valid identifier`);
  }
  if (value.enabled !== undefined && typeof value.enabled !== 'boolean') {
    issues.push(`${path}.enabled must be a boolean`);
  }
  if (!isRecord(value.cues) || Object.keys(value.cues).length === 0) {
    issues.push(`${path}.cues must be a non-empty object`);
    return;
  }
  for (const [cueId, rawCue] of Object.entries(value.cues)) {
    const cuePath = `${path}.cues.${cueId}`;
    if (!isRecord(rawCue) || !isAssetReference(rawCue.audio)) {
      issues.push(`${cuePath}.audio must be a relative local asset path`);
      continue;
    }
    if (rawCue.offsetSeconds !== undefined && (!isFiniteNumber(rawCue.offsetSeconds) || rawCue.offsetSeconds < 0)) {
      issues.push(`${cuePath}.offsetSeconds must be non-negative`);
    }
    if (rawCue.gain !== undefined && (!isFiniteNumber(rawCue.gain) || rawCue.gain < 0 || rawCue.gain > 2)) {
      issues.push(`${cuePath}.gain must be from 0 to 2`);
    }
    if (rawCue.variations !== undefined) {
      if (!Array.isArray(rawCue.variations) || rawCue.variations.some((v) => !isAssetReference(v))) {
        issues.push(`${cuePath}.variations must be an array of safe local asset paths`);
      }
    }
    if (rawCue.license !== undefined && !isText(rawCue.license)) issues.push(`${cuePath}.license must be a non-empty string`);
    if (rawCue.source !== undefined) validateSource(rawCue.source, `${cuePath}.source`, issues);
  }
};

const validateChart = (chart: unknown, path: string, issues: string[]): void => {
  if (!isRecord(chart)) {
    issues.push(`${path} must be an object`);
    return;
  }
  if (!['bar', 'line', 'counter', 'comparison'].includes(String(chart.kind))) {
    issues.push(`${path}.kind must be bar, line, counter, or comparison`);
    return;
  }
  if (chart.kind === 'counter') {
    if (!isFiniteNumber(chart.value)) issues.push(`${path}.value must be a finite number for counter charts`);
    if (chart.fromValue !== undefined && !isFiniteNumber(chart.fromValue)) issues.push(`${path}.fromValue must be a finite number`);
    if (chart.decimals !== undefined && (!Number.isInteger(chart.decimals) || (chart.decimals as number) < 0 || (chart.decimals as number) > 6)) {
      issues.push(`${path}.decimals must be an integer from 0 to 6`);
    }
  } else {
    if (!Array.isArray(chart.items) || chart.items.length === 0 || chart.items.length > 24) {
      issues.push(`${path}.items must be an array of 1–24 data points`);
    } else {
      chart.items.forEach((item, idx) => {
        if (!isRecord(item) || !isText(item.label) || !isFiniteNumber(item.value)) {
          issues.push(`${path}.items[${idx}] must have non-empty label and finite numeric value`);
        } else if (chart.kind === 'comparison' && !isFiniteNumber(item.secondaryValue)) {
          issues.push(`${path}.items[${idx}].secondaryValue must be a finite number for comparison charts`);
        }
      });
    }
  }
};

const validateCharacter = (character: unknown, path: string, issues: string[]): void => {
  if (!isRecord(character)) {
    issues.push(`${path} must be an object`);
    return;
  }
  if (character.asset === undefined && character.builtin === undefined) {
    issues.push(`${path} requires either asset or builtin`);
  }
  if (character.asset !== undefined && !isAssetReference(character.asset)) {
    issues.push(`${path}.asset must be a safe local asset path or asset:<id>`);
  }
  if (character.builtin !== undefined && character.builtin !== 'vector-presenter') {
    issues.push(`${path}.builtin must be vector-presenter`);
  }
  if (character.scale !== undefined && (!isFiniteNumber(character.scale) || character.scale <= 0 || character.scale > 3)) {
    issues.push(`${path}.scale must be greater than 0 and at most 3`);
  }
  if (character.position !== undefined) {
    if (typeof character.position === 'string') {
      if (!['left', 'right', 'center'].includes(character.position)) {
        issues.push(`${path}.position must be left, right, center, or {x, y}`);
      }
    } else if (isRecord(character.position)) {
      if (!isFiniteNumber(character.position.x) || !isFiniteNumber(character.position.y)) {
        issues.push(`${path}.position.{x, y} must be finite numbers`);
      }
    } else {
      issues.push(`${path}.position must be left, right, center, or {x, y}`);
    }
  }
  if (character.pose !== undefined && !['neutral', 'pointing', 'explaining', 'celebrating'].includes(String(character.pose))) {
    issues.push(`${path}.pose is unsupported`);
  }
  if (character.expression !== undefined && !['neutral', 'happy', 'alert', 'thinking'].includes(String(character.expression))) {
    issues.push(`${path}.expression is unsupported`);
  }
  if (character.enter !== undefined && !(MOTION_PRESETS as readonly string[]).includes(String(character.enter))) {
    issues.push(`${path}.enter is an unsupported motion preset`);
  }
  if (character.exit !== undefined && !(MOTION_PRESETS as readonly string[]).includes(String(character.exit))) {
    issues.push(`${path}.exit is an unsupported motion preset`);
  }
  if (character.source !== undefined) validateSource(character.source, `${path}.source`, issues);
};

/** Validate untrusted JSON before it is used as renderer props or a filesystem reference. */
type FieldCheck = readonly [accepts: (value: unknown) => boolean, expected: string];
const REQUIRED_TEXT: FieldCheck = [isText, 'a non-empty string'];
const REQUIRED_SECONDS: FieldCheck = [(value) => isFiniteNumber(value) && value >= 0, 'a non-negative number'];
const oneOf = (...values: string[]): FieldCheck => [(value) => values.includes(String(value)), `one of ${values.join(', ')}`];

/** Required fields per illustrated layout: on the visual itself, on nested records, and on every list item. */
const VISUAL_REQUIREMENTS: Record<SceneVisual['kind'], {
  fields?: Record<string, FieldCheck>;
  records?: Record<string, Record<string, FieldCheck>>;
  lists?: Record<string, Record<string, FieldCheck>>;
}> = {
  'notification-spotlight': {
    fields: {appName: REQUIRED_TEXT, sender: REQUIRED_TEXT, messageBody: REQUIRED_TEXT, highlightText: REQUIRED_TEXT},
  },
  'step-flow': {
    lists: {steps: {
      id: REQUIRED_TEXT, tag: REQUIRED_TEXT, title: REQUIRED_TEXT,
      icon: oneOf('message', 'package', 'browser', 'warning', 'lock', 'shield', 'app', 'phone'),
    }},
  },
  'trigger-sequence': {
    lists: {cards: {tag: REQUIRED_TEXT, title: REQUIRED_TEXT, tone: oneOf('calm', 'urgent', 'safe'), appearAtSeconds: REQUIRED_SECONDS}},
  },
  'route-comparison': {
    records: {unsafeRoute: {tag: REQUIRED_TEXT, title: REQUIRED_TEXT}, safeRoute: {tag: REQUIRED_TEXT, title: REQUIRED_TEXT}},
  },
  'shield-summary': {lists: {lines: {text: REQUIRED_TEXT, appearAtSeconds: REQUIRED_SECONDS}}},
};

/** Describe the same illustrated fields checked by validateVisual. */
export function visualRequirements(layout: string) {
  if (!Object.hasOwn(VISUAL_REQUIREMENTS,layout)) return undefined;
  const {fields, records, lists} = VISUAL_REQUIREMENTS[layout as SceneVisual['kind']];
  const describe = (checks: Record<string, FieldCheck>) =>
    Object.fromEntries(Object.entries(checks).map(([key, [,expected]]) => [key,expected]));
  const nested = (group: typeof records) => group && Object.fromEntries(Object.entries(group).map(([k,v]) => [k,describe(v)]));
  return {kind: layout, fields: fields && describe(fields), records: nested(records), lists: nested(lists)};
}

const validateVisual = (visual: Record<string, unknown>, path: string, issues: string[]): void => {
  const {fields = {}, records = {}, lists = {}} = VISUAL_REQUIREMENTS[visual.kind as SceneVisual['kind']];
  const checkFields = (value: unknown, checks: Record<string, FieldCheck>, at: string): void => {
    if (!isRecord(value)) {
      issues.push(`${at} must be an object`);
      return;
    }
    for (const [key, [accepts, expected]] of Object.entries(checks)) {
      if (!accepts(value[key])) issues.push(`${at}.${key} must be ${expected}`);
    }
  };
  checkFields(visual, fields, path);
  for (const [key, checks] of Object.entries(records)) checkFields(visual[key], checks, `${path}.${key}`);
  for (const [key, checks] of Object.entries(lists)) {
    const list = visual[key];
    if (!Array.isArray(list) || list.length === 0) issues.push(`${path}.${key} must be a non-empty array`);
    else list.forEach((item, index) => checkFields(item, checks, `${path}.${key}[${index}]`));
  }
  if (visual.colors !== undefined) {
    const valid = isRecord(visual.colors) && Object.entries(visual.colors).every(([key, color]) =>
      ['danger', 'safe'].includes(key) && typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color));
    if (!valid) issues.push(`${path}.colors accepts danger and safe as 6-digit hex colours`);
  }
};

function validateMotion(motion: unknown, path: string, issues: string[]) {
  if (isRecord(motion)) {
    for (const key of Object.keys(motion)) {
      if (!['preset','durationSeconds','delaySeconds','easing','direction','intensity','distance'].includes(key)) issues.push(`${path}.motion.${key} is unsupported`);
    }
  }
  if (isRecord(motion) && motion.easing !== undefined && !isText(motion.easing)) issues.push(`${path}.motion.easing must be a string`);
  if (motion !== undefined) {
    if (!isRecord(motion) || !(MOTION_PRESETS as readonly string[]).includes(String(motion.preset))) {
      issues.push(`${path}.motion.preset is unsupported`);
    } else {
      if (motion.durationSeconds !== undefined && (!isFiniteNumber(motion.durationSeconds) || motion.durationSeconds <= 0 || motion.durationSeconds > 60)) {
        issues.push(`${path}.motion.durationSeconds must be > 0 and <= 60`);
      }
      if (motion.delaySeconds !== undefined && (!isFiniteNumber(motion.delaySeconds) || motion.delaySeconds < 0 || motion.delaySeconds > 60)) {
        issues.push(`${path}.motion.delaySeconds must be from 0 to 60`);
      }
      if (motion.direction !== undefined && !['left', 'right', 'up', 'down'].includes(String(motion.direction))) {
        issues.push(`${path}.motion.direction must be left, right, up, or down`);
      }
      if (motion.intensity !== undefined && (!isFiniteNumber(motion.intensity) || motion.intensity < 0 || motion.intensity > 5)) {
        issues.push(`${path}.motion.intensity must be from 0 to 5`);
      }
      if (motion.distance !== undefined && (!isFiniteNumber(motion.distance) || motion.distance < 0 || motion.distance > 1000)) {
        issues.push(`${path}.motion.distance must be from 0 to 1000`);
      }
    }
  }
}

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

  const declaredAssetIds = new Set<string>();
  if (value.assets !== undefined) {
    if (!isRecord(value.assets)) {
      issues.push('assets must be an object map');
    } else {
      for (const [assetId, entry] of Object.entries(value.assets)) {
        const assetPath = `assets.${assetId}`;
        if (!/^[a-zA-Z0-9._-]{1,80}$/.test(assetId)) {
          issues.push(`${assetPath} has an invalid asset ID`);
        } else {
          declaredAssetIds.add(assetId);
        }
        if (!isRecord(entry) || !isAssetReference(entry.src)) {
          issues.push(`${assetPath}.src must be a safe relative local asset path`);
          continue;
        }
        if (!['image', 'svg', 'audio', 'video', 'font'].includes(String(entry.type))) {
          issues.push(`${assetPath}.type must be image, svg, audio, video, or font`);
        }
        if (entry.license !== undefined && !isText(entry.license)) issues.push(`${assetPath}.license must be a non-empty string`);
        if (entry.source !== undefined) validateSource(entry.source, `${assetPath}.source`, issues);
        if (entry.soundBinding !== undefined) validateSoundBinding(entry.soundBinding, `${assetPath}.soundBinding`, issues);
      }
    }
  }

  if (value.assetManifests !== undefined) {
    if (!Array.isArray(value.assetManifests) || value.assetManifests.some((entry) => !isAssetReference(entry))) {
      issues.push('assetManifests must be an array of safe relative local paths');
    }
  }

  const hasManifests = Array.isArray(value.assetManifests) && value.assetManifests.length > 0;
  const checkAssetRef = (ref: string, path: string): void => {
    if (ref.startsWith('asset:')) {
      const id = ref.slice('asset:'.length);
      if (value.assets !== undefined && !declaredAssetIds.has(id) && !hasManifests) {
        issues.push(`${path} references unknown asset "${id}"`);
      }
    }
  };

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
      if (!(SCENE_LAYOUTS as readonly string[]).includes(String(rawScene.layout))) {
        issues.push(`${path}.layout is unsupported (${String(rawScene.layout)})`);
      }
      if (!isText(rawScene.text)) issues.push(`${path}.text must be a non-empty string`);
      if (rawScene.durationSeconds !== undefined && (!isFiniteNumber(rawScene.durationSeconds) || rawScene.durationSeconds <= 0 || rawScene.durationSeconds > 600)) {
        issues.push(`${path}.durationSeconds must be greater than 0 and at most 600`);
      }
      if (!rawScene.narration && rawScene.durationSeconds === undefined) {
        issues.push(`${path} needs durationSeconds when it has no narration audio`);
      }
      if (rawScene.layout === 'chart') {
        if (!rawScene.chart) issues.push(`${path}.chart is required when layout is chart`);
        else validateChart(rawScene.chart, `${path}.chart`, issues);
      } else if (rawScene.chart !== undefined) {
        validateChart(rawScene.chart, `${path}.chart`, issues);
      }
      if (Object.hasOwn(VISUAL_REQUIREMENTS, String(rawScene.layout))) {
        if (!isRecord(rawScene.visual) || rawScene.visual.kind !== rawScene.layout) {
          issues.push(`${path}.visual with matching kind "${String(rawScene.layout)}" is required`);
        } else {
          validateVisual(rawScene.visual, `${path}.visual`, issues);
        }
      } else if (rawScene.visual !== undefined && (!isRecord(rawScene.visual) || !isText(rawScene.visual.kind))) {
        issues.push(`${path}.visual must be an object with a valid kind`);
      }
      if (rawScene.character !== undefined) {
        validateCharacter(rawScene.character, `${path}.character`, issues);
        if (isRecord(rawScene.character) && typeof rawScene.character.asset === 'string') {
          checkAssetRef(rawScene.character.asset, `${path}.character.asset`);
        }
      }
      if (rawScene.bullets !== undefined) {
        if (!Array.isArray(rawScene.bullets) || rawScene.bullets.some((item) => !isText(item))) {
          issues.push(`${path}.bullets must be an array of non-empty strings`);
        }
      }
      if (rawScene.transition !== undefined) {
        if (!isRecord(rawScene.transition) || !['cut', 'fade', 'slide-left', 'slide-up'].includes(String(rawScene.transition.type))) {
          issues.push(`${path}.transition.type must be cut, fade, slide-left, or slide-up`);
        } else {
          if (
            rawScene.transition.durationSeconds !== undefined
            && (!isFiniteNumber(rawScene.transition.durationSeconds) || rawScene.transition.durationSeconds < 0 || rawScene.transition.durationSeconds > 5)
          ) {
            issues.push(`${path}.transition.durationSeconds must be from 0 to 5`);
          }
          if (rawScene.transition.sound !== undefined) {
            if (!isAssetReference(rawScene.transition.sound)) {
              issues.push(`${path}.transition.sound must be a safe relative local audio path`);
            } else {
              checkAssetRef(rawScene.transition.sound, `${path}.transition.sound`);
            }
          }
          if (
            rawScene.transition.soundGain !== undefined
            && (!isFiniteNumber(rawScene.transition.soundGain) || rawScene.transition.soundGain < 0 || rawScene.transition.soundGain > 2)
          ) {
            issues.push(`${path}.transition.soundGain must be from 0 to 2`);
          }
          if (rawScene.transition.soundLicense !== undefined && !isText(rawScene.transition.soundLicense)) {
            issues.push(`${path}.transition.soundLicense must be a non-empty string`);
          }
        }
      }
      if (rawScene.narration !== undefined) {
        if (!isRecord(rawScene.narration) || !isText(rawScene.narration.text)) {
          issues.push(`${path}.narration must contain non-empty text`);
        } else {
          if (rawScene.narration.audio !== undefined) {
            if (!isAssetReference(rawScene.narration.audio)) {
              issues.push(`${path}.narration.audio must be a relative local asset path`);
            } else {
              checkAssetRef(rawScene.narration.audio, `${path}.narration.audio`);
            }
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
          if (rawScene.narration.gain !== undefined && (!isFiniteNumber(rawScene.narration.gain) || rawScene.narration.gain < 0 || rawScene.narration.gain > 2)) {
            issues.push(`${path}.narration.gain must be from 0 to 2`);
          }
          if (rawScene.narration.source !== undefined) validateSource(rawScene.narration.source, `${path}.narration.source`, issues);
        }
      }
      if (rawScene.media !== undefined) {
        if (!isRecord(rawScene.media) || !isAssetReference(rawScene.media.src)) {
          issues.push(`${path}.media.src must be a relative local asset path`);
        } else {
          checkAssetRef(rawScene.media.src, `${path}.media.src`);
          if (!['image', 'video'].includes(String(rawScene.media.type))) issues.push(`${path}.media.type must be image or video`);
          if (!isText(rawScene.media.alt)) issues.push(`${path}.media.alt is required`);
          if (rawScene.media.fit !== undefined && !['cover', 'contain'].includes(String(rawScene.media.fit))) issues.push(`${path}.media.fit must be cover or contain`);
          if (rawScene.media.license !== undefined && !isText(rawScene.media.license)) issues.push(`${path}.media.license must be a non-empty string`);
          if (rawScene.media.source !== undefined) validateSource(rawScene.media.source, `${path}.media.source`, issues);
        }
      }
      if (rawScene.animation !== undefined && !(MOTION_PRESETS as readonly string[]).includes(String(rawScene.animation))) {
        issues.push(`${path}.animation is unsupported`);
      }
      validateMotion(rawScene.motion, path, issues);
      if (rawScene.layout === 'canvas' && (!Array.isArray(rawScene.layers) || !rawScene.layers.length)) issues.push(`${path}.layers requires at least one layer for canvas`);
      if (rawScene.layers !== undefined) {
        validateLayers(rawScene.layers, path + '.layers', issues,
          (motion, at) => validateMotion(motion, at, issues),
          (src, at) => {
            if (!isAssetReference(src)) issues.push(`${at} must be a safe local image reference`);
            else checkAssetRef(src, at);
          });
      }
      for (const key of ['body', 'subtitle', 'label', 'left', 'right', 'leftLabel', 'rightLabel', 'code', 'quoteAuthor', 'quoteRole', 'cta']) {
        if (rawScene[key] !== undefined && typeof rawScene[key] !== 'string') issues.push(`${path}.${key} must be a string`);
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
            checkAssetRef(sound.audio, `${path}.sounds[${soundIndex}].audio`);
            if (soundIds.has(sound.id)) issues.push(`${path}.sounds[${soundIndex}].id duplicates ${sound.id}`);
            soundIds.add(sound.id);
            if (sound.offsetSeconds !== undefined && (!isFiniteNumber(sound.offsetSeconds) || sound.offsetSeconds < 0)) issues.push(`${path}.sounds[${soundIndex}].offsetSeconds must be non-negative`);
            if (sound.gain !== undefined && (!isFiniteNumber(sound.gain) || sound.gain < 0 || sound.gain > 2)) issues.push(`${path}.sounds[${soundIndex}].gain must be from 0 to 2`);
            if (sound.enabled !== undefined && typeof sound.enabled !== 'boolean') issues.push(`${path}.sounds[${soundIndex}].enabled must be a boolean`);
            if (sound.fadeInSeconds !== undefined && (!isFiniteNumber(sound.fadeInSeconds) || sound.fadeInSeconds < 0)) issues.push(`${path}.sounds[${soundIndex}].fadeInSeconds must be non-negative`);
            if (sound.fadeOutSeconds !== undefined && (!isFiniteNumber(sound.fadeOutSeconds) || sound.fadeOutSeconds < 0)) issues.push(`${path}.sounds[${soundIndex}].fadeOutSeconds must be non-negative`);
            if (sound.startOffsetSeconds !== undefined && (!isFiniteNumber(sound.startOffsetSeconds) || sound.startOffsetSeconds < 0)) issues.push(`${path}.sounds[${soundIndex}].startOffsetSeconds must be non-negative`);
            if (sound.endTrimSeconds !== undefined && (!isFiniteNumber(sound.endTrimSeconds) || sound.endTrimSeconds < 0)) issues.push(`${path}.sounds[${soundIndex}].endTrimSeconds must be non-negative`);
            if (sound.variations !== undefined && (!Array.isArray(sound.variations) || sound.variations.some((v) => !isAssetReference(v)))) {
              issues.push(`${path}.sounds[${soundIndex}].variations must be safe local asset paths`);
            }
            if (sound.license !== undefined && !isText(sound.license)) issues.push(`${path}.sounds[${soundIndex}].license must be a non-empty string`);
            if (sound.source !== undefined) validateSource(sound.source, `${path}.sounds[${soundIndex}].source`, issues);
          });
        }
      }
      if (rawScene.soundTriggers !== undefined) {
        if (!Array.isArray(rawScene.soundTriggers)) {
          issues.push(`${path}.soundTriggers must be an array`);
        } else {
          rawScene.soundTriggers.forEach((trigger, triggerIndex) => {
            const tPath = `${path}.soundTriggers[${triggerIndex}]`;
            if (!isRecord(trigger) || !isText(trigger.cue)) {
              issues.push(`${tPath} must be an object with a non-empty cue`);
              return;
            }
            if (!trigger.assetId && !trigger.binding && !trigger.overrideAudio) {
              issues.push(`${tPath} needs assetId, binding, or overrideAudio`);
            }
            if (trigger.binding !== undefined) validateSoundBinding(trigger.binding, `${tPath}.binding`, issues);
            if (trigger.overrideAudio !== undefined && !isAssetReference(trigger.overrideAudio)) {
              issues.push(`${tPath}.overrideAudio must be a safe relative local audio path`);
            }
            if (trigger.atSeconds !== undefined && (!isFiniteNumber(trigger.atSeconds) || trigger.atSeconds < 0)) {
              issues.push(`${tPath}.atSeconds must be non-negative`);
            }
            if (trigger.atFrame !== undefined && (!Number.isInteger(trigger.atFrame) || (trigger.atFrame as number) < 0)) {
              issues.push(`${tPath}.atFrame must be a non-negative integer`);
            }
            if (trigger.playbackRate !== undefined && (!isFiniteNumber(trigger.playbackRate) || trigger.playbackRate <= 0 || trigger.playbackRate > 8)) {
              issues.push(`${tPath}.playbackRate must be > 0 and <= 8`);
            }
            if (trigger.repeat !== undefined && (!Number.isInteger(trigger.repeat) || (trigger.repeat as number) < 1 || (trigger.repeat as number) > 50)) {
              issues.push(`${tPath}.repeat must be an integer from 1 to 50`);
            }
            if (trigger.repeatIntervalSeconds !== undefined && (!isFiniteNumber(trigger.repeatIntervalSeconds) || trigger.repeatIntervalSeconds <= 0)) {
              issues.push(`${tPath}.repeatIntervalSeconds must be positive`);
            }
            if (trigger.volume !== undefined && (!isFiniteNumber(trigger.volume) || trigger.volume < 0 || trigger.volume > 2)) {
              issues.push(`${tPath}.volume must be from 0 to 2`);
            }
            if (trigger.enabled !== undefined && typeof trigger.enabled !== 'boolean') {
              issues.push(`${tPath}.enabled must be a boolean`);
            }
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

  if (value.captionsConfig !== undefined) {
    if (!isRecord(value.captionsConfig)) {
      issues.push('captionsConfig must be an object');
    } else {
      const cfg = value.captionsConfig;
      if (cfg.enabled !== undefined && typeof cfg.enabled !== 'boolean') issues.push('captionsConfig.enabled must be a boolean');
      if (cfg.position !== undefined && !['bottom', 'top', 'center'].includes(String(cfg.position))) {
        issues.push('captionsConfig.position must be bottom, top, or center');
      }
      if (cfg.maxCharsPerLine !== undefined && (!Number.isInteger(cfg.maxCharsPerLine) || (cfg.maxCharsPerLine as number) < 8 || (cfg.maxCharsPerLine as number) > 80)) {
        issues.push('captionsConfig.maxCharsPerLine must be an integer from 8 to 80');
      }
      if (cfg.fontSizeScale !== undefined && (!isFiniteNumber(cfg.fontSizeScale) || cfg.fontSizeScale < 0.5 || cfg.fontSizeScale > 2)) {
        issues.push('captionsConfig.fontSizeScale must be from 0.5 to 2');
      }
      if (cfg.safeMarginRatio !== undefined && (!isFiniteNumber(cfg.safeMarginRatio) || cfg.safeMarginRatio < 0.02 || cfg.safeMarginRatio > 0.25)) {
        issues.push('captionsConfig.safeMarginRatio must be from 0.02 to 0.25');
      }
    }
  }

  if (value.audio !== undefined) {
    if (!isRecord(value.audio)) {
      issues.push('audio must be an object');
    } else {
      for (const field of ['narrationVolume', 'backgroundVolume', 'sfxVolume', 'masterGain'] as const) {
        const v = value.audio[field];
        if (v !== undefined && (!isFiniteNumber(v) || v < 0 || v > 2)) issues.push(`audio.${field} must be from 0 to 2`);
      }
      for (const field of ['narrationMuted', 'backgroundMuted', 'sfxMuted', 'sfxEnabled', 'clipGuard'] as const) {
        if (value.audio[field] !== undefined && typeof value.audio[field] !== 'boolean') {
          issues.push(`audio.${field} must be a boolean`);
        }
      }
    }
  }

  if (value.music !== undefined) {
    if (!isRecord(value.music) || !isAssetReference(value.music.audio)) {
      issues.push('music.audio must be a relative local asset path');
    } else {
      checkAssetRef(value.music.audio, 'music.audio');
      for (const field of ['gain', 'duckGain'] as const) {
        const v = value.music[field];
        if (v !== undefined && (!isFiniteNumber(v) || v < 0 || v > 1)) issues.push(`music.${field} must be from 0 to 1`);
      }
      for (const field of ['attackSeconds', 'releaseSeconds', 'fadeInSeconds', 'fadeOutSeconds', 'startOffsetSeconds', 'endTrimSeconds'] as const) {
        const v = value.music[field];
        if (v !== undefined && (!isFiniteNumber(v) || v < 0 || v > 600)) issues.push(`music.${field} must be from 0 to 600 seconds`);
      }
      if (value.music.loop !== undefined && typeof value.music.loop !== 'boolean') issues.push('music.loop must be a boolean');
      if (value.music.muted !== undefined && typeof value.music.muted !== 'boolean') issues.push('music.muted must be a boolean');
      if (!isText(value.music.license)) issues.push('music.license is required');
      if (value.music.source !== undefined) validateSource(value.music.source, 'music.source', issues);
    }
  }
  if (value.theme !== undefined && !isRecord(value.theme)) issues.push('theme must be an object');
  if (isRecord(value.theme)) {
    for (const field of ['background', 'foreground', 'accent', 'secondaryAccent', 'fontFamily'] as const) {
      if (value.theme[field] !== undefined && !isText(value.theme[field])) issues.push(`theme.${field} must be a non-empty string`);
    }
  }
  if (isRecord(value.theme) && value.theme.font !== undefined) {
    const font = value.theme.font;
    if (!isRecord(font) || !isText(font.family) || !isAssetReference(font.src) || !isText(font.license)) {
      issues.push('theme.font must have family, relative local src and license');
    } else if (!font.src.startsWith('asset:') && !/\.(?:woff2?|ttf|otf)$/i.test(font.src)) {
      issues.push('theme.font.src must be a WOFF, WOFF2, TTF or OTF file');
    } else if (!/^[\w .-]{1,100}$/.test(font.family)) {
      issues.push('theme.font.family contains unsupported characters');
    }
  }

  if (value.metadata !== undefined) {
    if (!isRecord(value.metadata)) {
      issues.push('metadata must be an object');
    } else {
      if (value.metadata.tags !== undefined && (!Array.isArray(value.metadata.tags) || value.metadata.tags.some((t) => !isText(t)))) {
        issues.push('metadata.tags must be an array of non-empty strings');
      }
      if (value.metadata.aspectRatio !== undefined && !['9:16', '16:9', '1:1', '4:5', 'custom'].includes(String(value.metadata.aspectRatio))) {
        issues.push('metadata.aspectRatio must be 9:16, 16:9, 1:1, 4:5, or custom');
      }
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
