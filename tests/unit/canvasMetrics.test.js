import { describe, expect, it } from 'vitest';
import { MAX_DEVICE_PIXEL_RATIO, computeCanvasMetrics } from '../../src/render/canvas.js';

describe('computeCanvasMetrics', () => {
  it('maps a 1280x720 CSS canvas at 1x directly to a 1280x720 backing store', () => {
    const metrics = computeCanvasMetrics(1280, 720, 1);
    expect(metrics).toEqual({
      width: 1280,
      height: 720,
      pixelRatio: 1,
      scaleX: 1,
      scaleY: 1,
    });
  });

  it('uses devicePixelRatio for sharp rendering at a fixed logical size', () => {
    const metrics = computeCanvasMetrics(640, 360, 2);
    expect(metrics.width).toBe(1280);
    expect(metrics.height).toBe(720);
    expect(metrics.pixelRatio).toBe(2);
    expect(metrics.scaleX).toBe(1);
    expect(metrics.scaleY).toBe(1);
  });

  it('handles fractional device pixel ratios', () => {
    const metrics = computeCanvasMetrics(800, 450, 1.5);
    expect(metrics.width).toBe(1200);
    expect(metrics.height).toBe(675);
    expect(metrics.scaleX).toBeCloseTo(1200 / 1280, 12);
    expect(metrics.scaleY).toBeCloseTo(675 / 720, 12);
    expect(metrics.scaleX).toBeCloseTo(metrics.scaleY, 12);
  });

  it('caps high pixel ratios to protect performance', () => {
    const metrics = computeCanvasMetrics(800, 450, 4);
    expect(metrics.pixelRatio).toBe(MAX_DEVICE_PIXEL_RATIO);
    expect(metrics.width).toBe(1600);
    expect(metrics.height).toBe(900);
  });

  it('keeps backing dimensions valid when CSS size or pixel ratio is unusable', () => {
    const metrics = computeCanvasMetrics(0, -20, Number.NaN);
    expect(metrics.width).toBeGreaterThanOrEqual(1);
    expect(metrics.height).toBeGreaterThanOrEqual(1);
    expect(metrics.pixelRatio).toBe(1);
    expect(Number.isFinite(metrics.scaleX)).toBe(true);
    expect(Number.isFinite(metrics.scaleY)).toBe(true);
  });

  it('supports custom logical dimensions', () => {
    const metrics = computeCanvasMetrics(400, 200, 2, 800, 400);
    expect(metrics.width).toBe(800);
    expect(metrics.height).toBe(400);
    expect(metrics.scaleX).toBe(1);
    expect(metrics.scaleY).toBe(1);
  });
});
