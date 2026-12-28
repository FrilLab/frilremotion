import {layerPosition} from './layers';
import type {PreparedProject} from './project';
import {secondsToFrames} from './timeline';

export type QualityWarning = {
  code: string; severity: 'warning'; sceneId?: string; layerId?: string; frame: number; message: string;
};

/** Conservative preflight. Box and glyph estimates cannot establish actual browser clipping. */
export function inspectQuality(project: PreparedProject): QualityWarning[] {
  const {width, height, fps} = project.output;
  const warnings: QualityWarning[] = [];
  for (const [i, scene] of project.scenes.entries()) {
    const warn = (code: string, message: string, offset = 0, layerId?: string) =>
      warnings.push({severity: 'warning', code, sceneId: scene.id, layerId, frame: scene.startFrame + offset, message});
    if (i && scene.transition && scene.transition.type !== 'cut' &&
        secondsToFrames(scene.transition.durationSeconds ?? 0.35, fps) > (scene.transitionOverlapFrames ?? 0)) {
      warn('TRANSITION_CLAMPED', `Overlap limited to ${scene.transitionOverlapFrames ?? 0} frames`);
    }
    const next = project.scenes[i + 1];
    if (scene.narration && next && scene.startFrame + (scene.narration.startOffsetFrames ?? 0) + scene.narration.durationInFrames > next.startFrame) {
      warn('VOICE_DURING_TRANSITION', 'Narration continues into the next transition', next.startFrame - scene.startFrame);
    }
    const checkMotion = (motion: typeof scene.motion, length: number, offset: number, id?: string) => {
      if (!motion || ['none', 'image-zoom', 'image-pan'].includes(motion.preset)) return;
      const delay = motion.preset.endsWith('-out') ? 0 : Math.round((motion.delaySeconds ?? 0) * fps);
      if (delay + (motion.durationSeconds ? secondsToFrames(motion.durationSeconds, fps) : 24) > length) {
        warn('MOTION_TRUNCATED', 'Motion extends beyond the visible window', offset, id);
      }
    };
    if (scene.layout !== 'canvas') checkMotion(scene.motion, scene.durationInFrames, 0);
    for (const layer of scene.layers ?? []) {
      checkMotion(layer.motion, layer.durationFrames, layer.startFrame, layer.id);
      const {left, top} = layerPosition(layer, width, height);
      const edge = Math.min(left / width, top / height, (width - left - layer.width) / width, (height - top - layer.height) / height);
      if (edge < 0) warn('BOX_OUTSIDE_CANVAS', 'Base box crosses the canvas boundary', layer.startFrame, layer.id);
      else if (layer.kind === 'text' && edge < 0.05) warn('SAFE_AREA', 'Text box enters the outer 5%', layer.startFrame, layer.id);
      if (layer.kind !== 'text') continue;
      const lines = layer.text.split('\n').reduce((total, line) => {
        const units = Array.from(line).reduce((n, c) => n + (c === ' ' ? 0.3 : c.codePointAt(0)! > 255 ? 1 : 0.55), 0);
        return total + Math.max(1, Math.ceil(units * layer.fontSize / layer.width));
      }, 0);
      if (lines * layer.fontSize * 1.15 > layer.height) warn('TEXT_OVERFLOW_RISK', 'Estimated line height exceeds box. Inspect a still', layer.startFrame, layer.id);
    }
  }
  return warnings;
}
