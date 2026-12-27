export const SCREENS = Object.freeze({
  LOADING: 'loading',
  TITLE: 'title',
  SELECT: 'select',
  INTRODUCTION: 'introduction',
  GAME: 'game',
  INSTRUCTIONS: 'instructions',
  RESULT: 'result',
});

const VALID_SCREENS = new Set(Object.values(SCREENS));

/**
 * Top-level UI flow state: loading → title → select → game → result. The
 * in-match phases (playing, paused, victory, defeat) belong to Game itself.
 */
export class ScreenState {
  constructor(initial = SCREENS.TITLE) {
    if (!VALID_SCREENS.has(initial)) {
      throw new RangeError(`Unknown screen: ${String(initial)}`);
    }
    this._current = initial;
    this._listeners = new Set();
  }

  get current() {
    return this._current;
  }

  subscribe(listener) {
    if (typeof listener !== 'function') {
      throw new TypeError('ScreenState listener must be a function');
    }
    this._listeners.add(listener);
    return () => {
      this._listeners.delete(listener);
    };
  }

  set(next) {
    if (!VALID_SCREENS.has(next)) {
      throw new RangeError(`Unknown screen: ${String(next)}`);
    }
    if (next === this._current) return false;

    const previous = this._current;
    this._current = next;
    for (const listener of [...this._listeners]) {
      listener(next, previous);
    }
    return true;
  }

  enterSelect() {
    return this.set(SCREENS.SELECT);
  }

  enterGame() {
    return this.set(SCREENS.GAME);
  }

  returnToTitle() {
    return this.set(SCREENS.TITLE);
  }
}
