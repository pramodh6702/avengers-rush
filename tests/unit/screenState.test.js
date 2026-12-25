import { describe, expect, it, vi } from 'vitest';
import { SCREENS, ScreenState } from '../../src/core/screenState.js';

describe('ScreenState', () => {
  it('starts on the title screen', () => {
    const state = new ScreenState();
    expect(state.current).toBe(SCREENS.TITLE);
  });

  it('transitions between title and game and notifies subscribers', () => {
    const state = new ScreenState();
    const listener = vi.fn();
    state.subscribe(listener);

    expect(state.enterGame()).toBe(true);
    expect(state.current).toBe(SCREENS.GAME);

    expect(state.returnToTitle()).toBe(true);
    expect(state.current).toBe(SCREENS.TITLE);

    expect(listener).toHaveBeenNthCalledWith(1, SCREENS.GAME, SCREENS.TITLE);
    expect(listener).toHaveBeenNthCalledWith(2, SCREENS.TITLE, SCREENS.GAME);
  });

  it('moves through the character select screen before starting a run', () => {
    const state = new ScreenState();
    const listener = vi.fn();
    state.subscribe(listener);

    expect(state.enterSelect()).toBe(true);
    expect(state.current).toBe(SCREENS.SELECT);
    expect(state.enterSelect()).toBe(false);

    expect(state.enterGame()).toBe(true);
    expect(state.current).toBe(SCREENS.GAME);

    expect(listener).toHaveBeenNthCalledWith(1, SCREENS.SELECT, SCREENS.TITLE);
    expect(listener).toHaveBeenNthCalledWith(2, SCREENS.GAME, SCREENS.SELECT);
  });

  it('ignores redundant transitions', () => {
    const state = new ScreenState();
    const listener = vi.fn();
    state.subscribe(listener);

    expect(state.returnToTitle()).toBe(false);
    expect(state.enterGame()).toBe(true);
    expect(state.enterGame()).toBe(false);

    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('stops notifying an unsubscribed listener', () => {
    const state = new ScreenState();
    const listener = vi.fn();
    const unsubscribe = state.subscribe(listener);

    unsubscribe();
    state.enterGame();

    expect(listener).not.toHaveBeenCalled();
  });

  it('rejects unknown screens', () => {
    expect(() => new ScreenState('credits')).toThrow(RangeError);

    const state = new ScreenState();
    expect(() => state.set('credits')).toThrow(RangeError);
    expect(() => state.subscribe(null)).toThrow(TypeError);
    expect(state.current).toBe(SCREENS.TITLE);
  });
});
