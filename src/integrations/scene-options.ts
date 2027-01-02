/** Content terms are supplied by the caller. No model, network or file access. */
export interface SceneOption {
  id: string;
  terms: readonly string[];
  assets: readonly string[];
  motions: readonly string[];
}

const normalized = (value: string) => value.normalize('NFKC').trim().toLowerCase();

/** Match a brief against curated options. Missing dependencies stay visible for authoring. */
export function planSceneOptions(
  brief: string,
  options: readonly SceneOption[],
  available: {assets: readonly string[]; motions: readonly string[]},
  settings: {fps: number; seconds?: number; recent?: readonly string[]; selected?: string},
) {
  const {fps, seconds = 3, recent = [], selected} = settings;
  const durationInFrames = Math.round(fps * seconds);
  if (!(fps > 0 && seconds > 0 && Number.isSafeInteger(durationInFrames) && durationInFrames >= 1))
    throw new RangeError('Invalid preview window');
  const text = normalized(brief);
  const assets = new Set(available.assets);
  const motions = new Set(available.motions);
  const ids = new Set<string>();
  const matches = options.map(option => {
    if (!option.id.trim() || ids.has(option.id)) throw new Error('Invalid or duplicate scene: ' + option.id);
    ids.add(option.id);
    const terms = [...new Set(option.terms.map(normalized))].filter(term => term && text.includes(term));
    const missingAssets = [...new Set(option.assets)].filter(id => !assets.has(id));
    const missingMotions = [...new Set(option.motions)].filter(id => !motions.has(id));
    return {
      id: option.id, terms, missingAssets, missingMotions, durationInFrames,
      score: terms.length * 2 - Number(recent.includes(option.id)),
    };
  }).filter(item => item.terms.length || selected === item.id)
    .sort((a, b) => b.score - a.score);
  const blocked = matches.filter(item => item.missingAssets.length || item.missingMotions.length);
  const ready = matches.filter(item => !blocked.includes(item));
  if (selected !== undefined && !ready.some(item => item.id === selected))
    throw new Error('Selected scene unavailable: ' + selected);
  return {ready, blocked, selected: selected ?? ready[0]?.id ?? null};
}
