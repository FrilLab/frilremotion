import type {MotionConfig, PreparedScene} from './project';
import type {Caption} from '@remotion/captions';
import {TimelineError} from './timeline';

export const ANCHORS = ['center', 'top', 'bottom', 'left', 'right', 'top-left', 'top-right', 'bottom-left', 'bottom-right'] as const;
export type LayerKeyframe = {frame: number; x?: number; y?: number; rotation?: number; opacity?: number; scale?: number};
export type SceneLayer = {
  id: string;
  width: number;
  height: number;
  anchor?: typeof ANCHORS[number];
  inset?: number;
  x?: number;
  y?: number;
  zIndex?: number;
  radius?: number;
  startFrame?: number;
  startAfter?: string;
  sync?: 'narration';
  captionIndex?: number;
  delayFrames?: number;
  durationFrames?: number;
  motion?: MotionConfig;
  keyframes?: LayerKeyframe[];
} & (
  | {kind: 'text'; text: string; fontSize: number; color?: string}
  | {kind: 'rect'; color: string}
  | {kind: 'image'; src: string; alt: string; license?: string; fit?: 'cover' | 'contain'}
);

const ranges = {
  width: [1, 16384], height: [1, 16384], inset: [0, 4096], x: [-16384, 16384], y: [-16384, 16384],
  zIndex: [0, 9999], radius: [0, 8192], startFrame: [0, 36000], durationFrames: [1, 36000],
  delayFrames: [0, 36000], captionIndex: [0, 36000],
};
const transformRanges = {frame: [0, 36000], x: ranges.x, y: ranges.y, scale: [0, 100], rotation: [-36000, 36000], opacity: [0, 1]};
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown) => typeof v === 'string' && !!v.trim();

export function validateLayers(input: unknown, path: string, issues: string[], checkMotion: (v: unknown, path: string) => void, checkImage: (v: unknown, path: string) => void) {
  if (!Array.isArray(input) || input.length > 100) {
    issues.push(`${path} must be an array of at most 100 layers`);
    return;
  }
  const ids = new Set<string>();
  function checkNumbers(obj: Record<string, unknown>, at: string, bounds: Record<string, number[]>, extra: string[] = []) {
    for (const [key, v] of Object.entries(obj)) {
      if (!Object.hasOwn(bounds, key)) {
        if (!extra.includes(key)) issues.push(`${at}.${key} is unsupported`);
        continue;
      }
      const [min, max] = bounds[key];
      const integer = key.endsWith('Frame') || key.endsWith('Frames') || ['frame','captionIndex','zIndex'].includes(key);
      if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max || (integer && !Number.isInteger(v))) {
        issues.push(`${at}.${key} must be ${integer ? 'an integer' : 'a number'} from ${min} to ${max}`);
      }
    }
  }
  input.forEach((layer: unknown, i) => {
    const at = `${path}[${i}]`;
    if (!record(layer)) return void issues.push(`${at} must be an object`);
    if (typeof layer.id !== 'string' || !/^[a-zA-Z0-9._-]{1,80}$/.test(layer.id) || ids.has(layer.id)) issues.push(`${at}.id must be valid and unique`);
    else ids.add(layer.id);
    if (layer.width === undefined || layer.height === undefined) issues.push(`${at} requires width and height`);
    const extra = ['id','kind','anchor','startAfter','sync','motion','keyframes'];
    if (layer.kind === 'text') {
      extra.push('text','color','fontSize');
      if (!text(layer.text) || typeof layer.fontSize !== 'number' || !(layer.fontSize >= 1 && layer.fontSize <= 2048)) issues.push(`${at} requires text and fontSize from 1 to 2048`);
    } else if (layer.kind === 'rect') {
      extra.push('color');
      if (!text(layer.color)) issues.push(`${at}.color is required`);
    } else if (layer.kind === 'image') {
      extra.push('src','alt','license','fit');
      checkImage(layer.src, at + '.src');
      if (!text(layer.alt)) issues.push(`${at}.alt is required`);
      if (layer.license !== undefined && !text(layer.license)) issues.push(`${at}.license must be a string`);
      if (layer.fit !== undefined && layer.fit !== 'cover' && layer.fit !== 'contain') issues.push(`${at}.fit must be cover or contain`);
    } else issues.push(`${at}.kind must be text, rect or image`);
    checkNumbers(layer, at, ranges, extra);
    if (layer.color !== undefined && (typeof layer.color !== 'string' || !/^#[a-f\d]{6}([a-f\d]{2})?$/i.test(layer.color))) issues.push(`${at}.color must be #RRGGBB or #RRGGBBAA`);
    if (layer.anchor !== undefined && !ANCHORS.some(a => a === layer.anchor)) issues.push(`${at}.anchor is unsupported`);
    if (layer.sync !== undefined && layer.sync !== 'narration') issues.push(`${at}.sync must be narration`);
    if (layer.startAfter !== undefined && !text(layer.startAfter)) issues.push(`${at}.startAfter requires a layer ID`);
    if (['startFrame','startAfter','sync','captionIndex'].filter(k => layer[k] !== undefined).length > 1) issues.push(`${at} has conflicting start references`);
    if (layer.motion !== undefined) checkMotion(layer.motion, at);
    if (layer.keyframes !== undefined) {
      if (!Array.isArray(layer.keyframes) || layer.keyframes.length > 500) return void issues.push(`${at}.keyframes must be an array of at most 500 points`);
      let previous = -1;
      layer.keyframes.forEach((point: unknown, index) => {
        const p = `${at}.keyframes[${index}]`;
        if (!record(point) || typeof point.frame !== 'number' || point.frame <= previous) return void issues.push(`${p}.frame must be strictly increasing`);
        checkNumbers(point, p, transformRanges);
        previous = point.frame;
      });
    }
  });
}

export type TimedLayer = SceneLayer & {startFrame: number; durationFrames: number};

/** Resolve scene-local, half-open windows after narration, overlap and caption measurement. */
export function resolveLayers(scene: Omit<PreparedScene, 'layers'> & {layers?: SceneLayer[]}, captions: Caption[], fps: number, sceneIndex?: number): TimedLayer[] {
  const layers = scene.layers ?? [];
  const byId = new Map(layers.map(layer => [layer.id, layer]));
  const resolved = new Map<string, TimedLayer>();
  const visiting = new Set<string>();
  function visit(layer: SceneLayer): TimedLayer {
    const hit = resolved.get(layer.id);
    if (hit) return hit;
    const fail = (code: string, reason: string, actual?: number, max?: number): never => {
      throw new TimelineError(code, `Scene ${scene.id} layer ${layer.id}: ${reason}`, {
        sceneId: scene.id, layerId: layer.id,
        path: sceneIndex === undefined ? undefined : `scenes[${sceneIndex}].layers[${layers.indexOf(layer)}]`,
        actual, expected: max === undefined ? undefined : {max},
      });
    };
    if (visiting.has(layer.id)) fail('LAYER_CYCLE', 'remove the cyclic startAfter reference');
    visiting.add(layer.id);
    let start = layer.startFrame ?? 0;
    let end = scene.durationInFrames;
    if (layer.startAfter) {
      const target = byId.get(layer.startAfter) ?? fail('UNKNOWN_LAYER', `unknown startAfter ${layer.startAfter}`);
      const previous = visit(target);
      start = previous.startFrame + previous.durationFrames;
    } else if (layer.sync) {
      const voice = scene.narration ?? fail('UNKNOWN_NARRATION', 'add narration or remove sync');
      start = voice.startOffsetFrames ?? 0;
    } else if (layer.captionIndex !== undefined) {
      const cue = captions[layer.captionIndex] ?? fail('UNKNOWN_CAPTION', `unknown caption index ${layer.captionIndex}`);
      start = Math.round(cue.startMs * fps / 1000) - scene.startFrame;
      end = Math.round(cue.endMs * fps / 1000) - scene.startFrame;
    }
    start += layer.delayFrames ?? 0;
    const duration = layer.durationFrames ?? end - start;
    if (start < 0 || duration <= 0 || start + duration > scene.durationInFrames) {
      fail('LAYER_OUT_OF_BOUNDS', `window [${start}, ${start + duration}) must fit [0, ${scene.durationInFrames})`);
    }
    if ((layer.keyframes?.at(-1)?.frame ?? 0) >= duration) fail('KEYFRAME_OUT_OF_BOUNDS', `keyframe must be before local frame ${duration}`, layer.keyframes?.at(-1)?.frame, duration - 1);
    const result = {...layer, startFrame: start, durationFrames: duration};
    visiting.delete(layer.id);
    resolved.set(layer.id, result);
    return result;
  }
  return layers.map(visit);
}

export function layerPosition(layer: SceneLayer, width: number, height: number) {
  const {anchor = 'center', inset = 0, x = 0, y = 0} = layer;
  const dx = width - layer.width;
  const dy = height - layer.height;
  return {
    left: x + (anchor.includes('left') ? inset : anchor.includes('right') ? dx - inset : dx / 2),
    top: y + (anchor.includes('top') ? inset : anchor.includes('bottom') ? dy - inset : dy / 2),
  };
}

/** Sparse channels interpolate independently from the identity at local frame zero. */
export function layerTransform(points: LayerKeyframe[], frame: number) {
  const result = {x: 0, y: 0, rotation: 0, opacity: 1, scale: 1};
  for (const key of Object.keys(result) as (keyof typeof result)[]) {
    let previous = 0;
    for (const point of points) {
      const value = point[key];
      if (value === undefined) continue;
      if (frame < point.frame) {
        result[key] += (value - result[key]) * (frame - previous) / (point.frame - previous);
        break;
      }
      result[key] = value;
      previous = point.frame;
    }
  }
  return result;
}
