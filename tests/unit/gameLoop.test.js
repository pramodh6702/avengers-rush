import { describe, expect, it, vi } from 'vitest';
import {
  FIXED_STEP_SECONDS,
  GameLoop,
  MAX_FRAME_DELTA_SECONDS,
} from '../../src/core/gameLoop.js';

function createRafScheduler() {
  let nextId = 1;
  const callbacks = new Map();

  return {
    request(callback) {
      const id = nextId;
      nextId += 1;
      callbacks.set(id, callback);
      return id;
    },
    cancel(id) {
      callbacks.delete(id);
    },
    get pending() {
      return callbacks.size;
    },
    frame(timestamp) {
      const queued = [...callbacks.values()];
      callbacks.clear();
      for (const callback of queued) callback(timestamp);
    },
  };
}

describe('GameLoop', () => {
  it('schedules one frame when started and cancels it when stopped', () => {
    const scheduler = createRafScheduler();
    const loop = new GameLoop({
      requestFrame: scheduler.request,
      cancelFrame: scheduler.cancel,
    });

    expect(loop.isRunning).toBe(false);
    expect(scheduler.pending).toBe(0);

    loop.start();
    expect(loop.isRunning).toBe(true);
    expect(scheduler.pending).toBe(1);

    loop.start();
    expect(scheduler.pending).toBe(1);

    loop.stop();
    expect(loop.isRunning).toBe(false);
    expect(scheduler.pending).toBe(0);

    loop.stop();
    expect(scheduler.pending).toBe(0);
  });

  it('uses the first frame as a baseline and runs fixed updates afterwards', () => {
    const scheduler = createRafScheduler();
    const update = vi.fn();
    const render = vi.fn();
    const loop = new GameLoop({
      update,
      render,
      requestFrame: scheduler.request,
      cancelFrame: scheduler.cancel,
    });

    loop.start();
    scheduler.frame(1000);

    expect(update).not.toHaveBeenCalled();
    expect(render).toHaveBeenCalledTimes(1);
    expect(render).toHaveBeenLastCalledWith({ delta: 0, elapsed: 0, alpha: 0 });

    scheduler.frame(1050);

    expect(update).toHaveBeenCalledTimes(3);
    for (const [step] of update.mock.calls) {
      expect(step).toBe(FIXED_STEP_SECONDS);
    }
    const lastRender = render.mock.calls.at(-1)[0];
    expect(lastRender.delta).toBeCloseTo(0.05, 10);
    expect(lastRender.elapsed).toBeCloseTo(0.05, 10);
    expect(lastRender.alpha).toBeGreaterThanOrEqual(0);
    expect(lastRender.alpha).toBeLessThan(1);
    expect(loop.elapsed).toBeCloseTo(0.05, 10);
    expect(scheduler.pending).toBe(1);
  });

  it('clamps large frame gaps so stalled tabs do not spiral', () => {
    const scheduler = createRafScheduler();
    const update = vi.fn();
    const render = vi.fn();
    const loop = new GameLoop({
      update,
      render,
      requestFrame: scheduler.request,
      cancelFrame: scheduler.cancel,
    });

    loop.start();
    scheduler.frame(0);
    scheduler.frame(5000);

    expect(update).toHaveBeenCalledTimes(6);
    expect(loop.elapsed).toBeCloseTo(MAX_FRAME_DELTA_SECONDS, 10);
    expect(render.mock.calls.at(-1)[0].delta).toBeCloseTo(MAX_FRAME_DELTA_SECONDS, 10);
    expect(scheduler.pending).toBe(1);
  });

  it('resets its timing baseline after stop and start', () => {
    const scheduler = createRafScheduler();
    const update = vi.fn();
    const loop = new GameLoop({
      update,
      requestFrame: scheduler.request,
      cancelFrame: scheduler.cancel,
    });

    loop.start();
    scheduler.frame(1000);
    scheduler.frame(1050);
    expect(update).toHaveBeenCalledTimes(3);

    loop.stop();
    scheduler.frame(5000);
    expect(update).toHaveBeenCalledTimes(3);

    loop.start();
    scheduler.frame(20000);
    expect(update).toHaveBeenCalledTimes(3);

    scheduler.frame(20000 + 1000 / 60);
    expect(update).toHaveBeenCalledTimes(4);
  });

  it('validates loop options and dependencies', () => {
    expect(() => new GameLoop({ update: 'nope' })).toThrow(TypeError);
    expect(() => new GameLoop({ render: 'nope' })).toThrow(TypeError);
    expect(() => new GameLoop({ step: 0 })).toThrow(RangeError);
    expect(() => new GameLoop({ maxFrameDelta: -1 })).toThrow(RangeError);
    expect(() => new GameLoop({ requestFrame: null })).toThrow(TypeError);
    expect(() => new GameLoop({ cancelFrame: null })).toThrow(TypeError);
  });
});
