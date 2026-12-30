import {
  validateFrilCraftContract,
  type FrilCraftMotionContract,
} from './frilcraft';

/** Inspect only explicitly imported, trusted module exports. No path or source evaluation. */
export function motionCatalog(module: Record<string, unknown>) {
  const catalog = new Map<string, FrilCraftMotionContract>();
  for (const value of Object.values(module)) {
    if (!value || typeof value !== 'object' || !('contractVersion' in value))
      continue;
    const motion = validateFrilCraftContract(value);
    if (catalog.has(motion.componentId))
      throw new Error('Duplicate motion ' + motion.componentId);
    catalog.set(motion.componentId, motion);
  }
  return catalog;
}
