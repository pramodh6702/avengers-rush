export const FIXED_STEP_SECONDS = 1 / 60;
export const MAX_FRAME_DELTA_SECONDS = 0.1;

function defaultRequestFrame(callback) {
  if (typeof globalThis.requestAnimationFrame !== 'function') {
    throw new Error('requestAnimationFrame is not available in this environment');
  }
  return globalThis.requestAnimationFrame(callback);
}

function defaultCancelFrame(id) {
  if (typeof globalThis.cancelAnimationFrame === 'function') {
    globalThis.cancelAnimationFrame(id);
  }
}

/**
 * requestAnimationFrame loop with a clamped frame delta and fixed simulation
 * steps. Scheduling functions are injectable so the loop can be unit tested
 * in Node without browser globals.
 */
export class GameLoop {
  constructor({
    update = () => {},
    render = () => {},
    step = FIXED_STEP_SECONDS,
    maxFrameDelta = MAX_FRAME_DELTA_SECONDS,
    requestFrame = defaultRequestFrame,
    cancelFrame = defaultCancelFrame,
  } = {}) {
    if (typeof update !== 'function') throw new TypeError('GameLoop update must be a function');
    if (typeof render !== 'function') throw new TypeError('GameLoop render must be a function');
    if (typeof requestFrame !== 'function') throw new TypeError('requestFrame must be a function');
    if (typeof cancelFrame !== 'function') throw new TypeError('cancelFrame must be a function');
    if (!Number.isFinite(step) || step <= 0) throw new RangeError('step must be a positive number');
    if (!Number.isFinite(maxFrameDelta) || maxFrameDelta <= 0) {
      throw new RangeError('maxFrameDelta must be a positive number');
    }

    this.update = update;
    this.render = render;
    this.step = step;
    this.maxFrameDelta = maxFrameDelta;
    this.maxSubSteps = Math.max(1, Math.ceil(maxFrameDelta / step));
    this.requestFrame = requestFrame;
    this.cancelFrame = cancelFrame;

    this.running = false;
    this.frameId = null;
    this.lastTimestamp = null;
    this.accumulator = 0;
    this.elapsed = 0;
    this.tick = this.tick.bind(this);
  }

  get isRunning() {
    return this.running;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.lastTimestamp = null;
    this.accumulator = 0;

    try {
      this.frameId = this.requestFrame(this.tick);
    } catch (error) {
      this.running = false;
      this.frameId = null;
      throw error;
    }
  }

  stop() {
    if (!this.running) return;
    this.running = false;
    if (this.frameId !== null) {
      this.cancelFrame(this.frameId);
      this.frameId = null;
    }
    this.lastTimestamp = null;
    this.accumulator = 0;
  }

  tick(timestamp) {
    if (!this.running) return;
    this.frameId = null;

    const safeTimestamp = Number.isFinite(timestamp)
      ? timestamp
      : (this.lastTimestamp ?? 0);

    if (this.lastTimestamp === null) this.lastTimestamp = safeTimestamp;

    const rawDelta = Math.max(0, (safeTimestamp - this.lastTimestamp) / 1000);
    this.lastTimestamp = safeTimestamp;

    const delta = Math.min(rawDelta, this.maxFrameDelta);
    this.accumulator += delta;
    this.elapsed += delta;

    let steps = 0;
    while (this.running && this.accumulator >= this.step && steps < this.maxSubSteps) {
      this.update(this.step);
      this.accumulator -= this.step;
      steps += 1;
    }

    if (!this.running) return;

    if (this.accumulator >= this.step) {
      this.accumulator %= this.step;
    }

    const alpha = Math.min(1, Math.max(0, this.accumulator / this.step));
    this.render({ delta, elapsed: this.elapsed, alpha });

    // render() may have stopped or restarted the loop; only schedule if needed.
    if (this.running && this.frameId === null) {
      this.frameId = this.requestFrame(this.tick);
    }
  }
}
