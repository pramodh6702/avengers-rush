import { VIEW_WIDTH, WORLD_WIDTH } from '../core/constants.js';
import { clamp } from '../utils/math.js';

/** Keeps the hero slightly left of centre so attacks have room to read. */
export const CAMERA_ANCHOR = 0.42;

/** Maximum horizontal camera offset for the fixed logical viewport. */
export const MAX_CAMERA_X = Math.max(0, WORLD_WIDTH - VIEW_WIDTH);

/**
 * Pure horizontal camera follow. Clamped to the arena extents so the viewport
 * never shows space outside the level boundaries.
 */
export function computeGameCamera(player) {
  if (!player || !Number.isFinite(player.x)) return 0;
  return clamp(player.x - VIEW_WIDTH * CAMERA_ANCHOR, 0, MAX_CAMERA_X);
}
