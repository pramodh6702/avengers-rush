import { describe, expect, it } from 'vitest';
import { VIEW_WIDTH, WORLD_WIDTH } from '../../src/core/constants.js';
import { CAMERA_ANCHOR, MAX_CAMERA_X, computeGameCamera } from '../../src/render/camera.js';

describe('computeGameCamera', () => {
  it('centres the view partway across the hero once past the left edge', () => {
    expect(computeGameCamera(null)).toBe(0);
    expect(computeGameCamera({ x: 420 })).toBe(0);
    expect(computeGameCamera({ x: 537.6 })).toBe(0);
    const expected = 900 - VIEW_WIDTH * CAMERA_ANCHOR;
    expect(computeGameCamera({ x: 900 })).toBeCloseTo(expected, 10);
    expect(CAMERA_ANCHOR).toBeGreaterThan(0);
    expect(CAMERA_ANCHOR).toBeLessThan(0.5);
  });

  it('clamps at both level boundaries and handles bad input', () => {
    expect(MAX_CAMERA_X).toBe(WORLD_WIDTH - VIEW_WIDTH);
    expect(computeGameCamera({ x: 5000 })).toBe(MAX_CAMERA_X);
    expect(computeGameCamera({ x: -200 })).toBe(0);
    expect(computeGameCamera({ x: Number.NaN })).toBe(0);
  });
});
