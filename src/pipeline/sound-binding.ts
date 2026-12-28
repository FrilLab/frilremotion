import {selectDeterministicVariation} from './audio';
import type {AssetResolver} from './assets';
import type {AssetSoundBinding, ProjectScene, ProjectSound, SceneSoundTrigger, SourceAttribution} from './project';
import {secondsToFrames} from './timeline';

export type CompiledBoundSound = ProjectSound & {
  startFrame: number;
  cueId: string;
  assetId?: string;
  occurrence: number;
  selectedVariation?: string;
};

export type CompileSoundBindingsOptions = {
  projectId: string;
  scene: ProjectScene;
  fps: number;
  sceneDurationInFrames: number;
  resolver?: AssetResolver;
  sfxEnabled?: boolean;
};

export class SoundBindingError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'SoundBindingError';
    this.code = code;
  }
}

const resolveBindingForTrigger = (
  trigger: SceneSoundTrigger,
  resolver?: AssetResolver,
): AssetSoundBinding | undefined => {
  if (trigger.binding) return trigger.binding;
  if (trigger.assetId && resolver) {
    return resolver.getAssetEntry(trigger.assetId)?.soundBinding;
  }
  return undefined;
};

/**
 * Compile declarative asset sound bindings and semantic scene triggers into
 * frame-accurate sound entries without relying on runtime callbacks.
 *
 * When `sfxEnabled` is false (build-time exclusion), returns an empty list so
 * callers skip staging/copying excluded SFX audio files completely.
 */
export const compileSceneSoundTriggers = (options: CompileSoundBindingsOptions): CompiledBoundSound[] => {
  const {projectId, scene, fps, sceneDurationInFrames, resolver, sfxEnabled = true} = options;
  if (!sfxEnabled) return [];

  const triggers = scene.soundTriggers ?? [];
  if (triggers.length === 0) return [];

  const compiled: CompiledBoundSound[] = [];

  for (let triggerIndex = 0; triggerIndex < triggers.length; triggerIndex++) {
    const trigger = triggers[triggerIndex];
    if (trigger.enabled === false) continue;

    const binding = resolveBindingForTrigger(trigger, resolver);
    if (binding && binding.enabled === false) continue;

    const cueDef = binding?.cues[trigger.cue];
    if (!cueDef && !trigger.overrideAudio) {
      const available = binding ? Object.keys(binding.cues).join(', ') : '(none)';
      throw new SoundBindingError(
        'MISSING_SOUND_CUE',
        `Scene ${scene.id} trigger[${triggerIndex}] references unknown cue "${trigger.cue}"`
          + `${trigger.assetId ? ` on asset "${trigger.assetId}"` : ''}. Available cues: ${available}`,
      );
    }

    const playbackRate = trigger.playbackRate ?? 1;
    if (!Number.isFinite(playbackRate) || playbackRate <= 0) {
      throw new SoundBindingError('INVALID_PLAYBACK_RATE', `Scene ${scene.id} trigger "${trigger.cue}" has invalid playbackRate`);
    }

    const cueOffsetSeconds = (cueDef?.offsetSeconds ?? 0) / playbackRate;
    const baseFrame = trigger.atFrame !== undefined
      ? trigger.atFrame
      : secondsToFrames((trigger.atSeconds ?? 0) / playbackRate, fps, 'round');
    const cueOffsetFrames = secondsToFrames(cueOffsetSeconds, fps, 'round');
    const repeatCount = trigger.repeat ?? 1;
    const repeatIntervalSeconds = (trigger.repeatIntervalSeconds ?? 0.5) / playbackRate;
    const repeatIntervalFrames = secondsToFrames(repeatIntervalSeconds, fps, 'round');

    const baseGain = trigger.volume ?? cueDef?.gain ?? 1;
    const license = trigger.license ?? cueDef?.license;
    const source: SourceAttribution | undefined = trigger.source ?? cueDef?.source;

    for (let occurrence = 0; occurrence < repeatCount; occurrence++) {
      const startFrame = baseFrame + cueOffsetFrames + occurrence * repeatIntervalFrames;
      if (startFrame < 0 || startFrame >= sceneDurationInFrames) {
        throw new SoundBindingError(
          'CUE_OUT_OF_SCENE',
          `Sound cue "${trigger.cue}" (occurrence ${occurrence + 1}) in scene ${scene.id} starts at frame ${startFrame}, outside 0..${sceneDurationInFrames - 1}`,
        );
      }

      let selectedAudio: string;
      let selectedVariation: string | undefined;
      if (trigger.overrideAudio) {
        selectedAudio = trigger.overrideAudio;
      } else {
        const candidates = [cueDef!.audio, ...(cueDef!.variations ?? [])];
        const seed = `${projectId}:${scene.id}:${trigger.assetId ?? binding?.assetId ?? 'inline'}:${trigger.cue}:${triggerIndex}:${occurrence}`;
        selectedAudio = selectDeterministicVariation(candidates, seed);
        if (candidates.length > 1) selectedVariation = selectedAudio;
      }

      const idBase = trigger.id ?? `${trigger.assetId ?? binding?.assetId ?? 'cue'}-${trigger.cue}-${triggerIndex}`;
      compiled.push({
        id: repeatCount > 1 ? `${idBase}-${occurrence + 1}` : idBase,
        audio: selectedAudio,
        offsetSeconds: startFrame / fps,
        startFrame,
        gain: baseGain,
        enabled: true,
        cueId: trigger.cue,
        ...(trigger.assetId ?? binding?.assetId ? {assetId: trigger.assetId ?? binding?.assetId} : {}),
        occurrence,
        ...(selectedVariation ? {selectedVariation} : {}),
        ...(license ? {license} : {}),
        ...(source ? {source} : {}),
      });
    }
  }

  return compiled;
};
