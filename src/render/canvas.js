import { VIEW_HEIGHT, VIEW_WIDTH } from '../core/constants.js';

export const MAX_DEVICE_PIXEL_RATIO = 2;

function positiveFinite(value, fallback) {
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

/**
 * Converts CSS dimensions and devicePixelRatio into backing-store dimensions
 * and logical-to-device scale factors for a fixed logical canvas.
 */
export function computeCanvasMetrics(
  cssWidth,
  cssHeight,
  devicePixelRatio = 1,
  logicalWidth = VIEW_WIDTH,
  logicalHeight = VIEW_HEIGHT,
) {
  const widthCss = Math.max(1, Number.isFinite(cssWidth) ? cssWidth : 1);
  const heightCss = Math.max(1, Number.isFinite(cssHeight) ? cssHeight : 1);
  const safeLogicalWidth = positiveFinite(logicalWidth, VIEW_WIDTH);
  const safeLogicalHeight = positiveFinite(logicalHeight, VIEW_HEIGHT);
  const pixelRatio = Math.min(
    positiveFinite(devicePixelRatio, 1),
    MAX_DEVICE_PIXEL_RATIO,
  );

  const width = Math.max(1, Math.round(widthCss * pixelRatio));
  const height = Math.max(1, Math.round(heightCss * pixelRatio));

  return Object.freeze({
    width,
    height,
    pixelRatio,
    scaleX: width / safeLogicalWidth,
    scaleY: height / safeLogicalHeight,
  });
}

/**
 * Owns the Canvas 2D context and keeps its backing store in sync with the
 * displayed size and devicePixelRatio. Rendering always works in the fixed
 * logical coordinate space (1280 x 720 by default).
 */
export class CanvasSurface {
  constructor(canvas, { logicalWidth = VIEW_WIDTH, logicalHeight = VIEW_HEIGHT } = {}) {
    if (!canvas || typeof canvas.getContext !== 'function') {
      throw new TypeError('CanvasSurface requires a canvas element');
    }
    if (!positiveFinite(logicalWidth, 0) || !positiveFinite(logicalHeight, 0)) {
      throw new RangeError('Canvas logical dimensions must be positive numbers');
    }

    const context = canvas.getContext('2d', { alpha: false });
    if (!context) {
      throw new Error('2D canvas rendering is not supported in this browser');
    }

    this.canvas = canvas;
    this.context = context;
    this.logicalWidth = logicalWidth;
    this.logicalHeight = logicalHeight;
    this.metrics = computeCanvasMetrics(1, 1, 1, logicalWidth, logicalHeight);
    this.mounted = false;
    this.observer = null;
    this.handleResize = this.resize.bind(this);
  }

  mount() {
    if (this.mounted) return;
    this.mounted = true;
    this.resize();

    globalThis.addEventListener('resize', this.handleResize);
    if (typeof globalThis.ResizeObserver === 'function') {
      this.observer = new globalThis.ResizeObserver(this.handleResize);
      this.observer.observe(this.canvas);
    }
  }

  unmount() {
    if (!this.mounted) return;
    this.mounted = false;
    globalThis.removeEventListener('resize', this.handleResize);
    if (this.observer) {
      this.observer.disconnect();
      this.observer = null;
    }
  }

  resize() {
    const rect = typeof this.canvas.getBoundingClientRect === 'function'
      ? this.canvas.getBoundingClientRect()
      : { width: 0, height: 0 };
    const metrics = computeCanvasMetrics(
      rect.width,
      rect.height,
      globalThis.devicePixelRatio ?? 1,
      this.logicalWidth,
      this.logicalHeight,
    );

    if (this.canvas.width !== metrics.width) this.canvas.width = metrics.width;
    if (this.canvas.height !== metrics.height) this.canvas.height = metrics.height;
    this.metrics = metrics;
    this.prepareContext();
    return metrics;
  }

  /** Resets the transform and paint state before each logical-space frame. */
  prepareContext() {
    const context = this.context;
    context.setTransform(this.metrics.scaleX, 0, 0, this.metrics.scaleY, 0, 0);
    context.globalAlpha = 1;
    context.globalCompositeOperation = 'source-over';
  }
}
