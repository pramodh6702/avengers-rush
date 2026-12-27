export const ACTION_KEYS = Object.freeze({
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  jump: ['ArrowUp', 'KeyW', 'Space'],
  attack: ['KeyJ'],
  special: ['KeyK'],
  special2: ['KeyU'],
  special3: ['KeyI'],
  dodge: ['KeyL', 'ShiftLeft', 'ShiftRight'],
  block: ['KeyS', 'ArrowDown'],
  pause: ['Escape', 'KeyP'],
});

export const KEY_TO_ACTION = (() => {
  const map = new Map();
  for (const [action, codes] of Object.entries(ACTION_KEYS)) {
    for (const code of codes) map.set(code, action);
  }
  return map;
})();

export const GAMEPLAY_ACTIONS = Object.freeze([
  'left',
  'right',
  'jump',
  'attack',
  'special',
  'special2',
  'special3',
  'dodge',
  'block',
  'pause',
]);

function isTypingTarget(target) {
  if (!target || typeof target !== 'object') return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable === true;
}

/**
 * Keyboard and virtual input state. Gameplay code only reads semantic actions,
 * which keeps gameplay logic decoupled from the DOM and easy to test.
 */
export class Input {
  constructor({ target = null } = {}) {
    this.target = target;
    this.active = true;
    this.down = new Set();
    this.pressed = new Set();
    this.handleKeyDown = this.handleKeyDown.bind(this);
    this.handleKeyUp = this.handleKeyUp.bind(this);
    this.handleBlur = this.handleBlur.bind(this);

    if (target) {
      target.addEventListener('keydown', this.handleKeyDown);
      target.addEventListener('keyup', this.handleKeyUp);
      target.addEventListener('blur', this.handleBlur);
    }
  }

  setActive(active) {
    this.active = Boolean(active);
    if (!this.active) {
      this.down.clear();
      this.pressed.clear();
    }
  }

  setAction(action, isDown) {
    if (!this.active) return;
    if (isDown) {
      if (!this.down.has(action)) this.pressed.add(action);
      this.down.add(action);
    } else {
      this.down.delete(action);
    }
  }

  isDown(action) {
    return this.down.has(action);
  }

  wasPressed(action) {
    return this.pressed.has(action);
  }

  /** Clear one-frame edge state; call once at the end of each game step. */
  endFrame() {
    this.pressed.clear();
  }

  handleKeyDown(event) {
    if (!this.active || isTypingTarget(event.target)) return;
    const action = KEY_TO_ACTION.get(event.code);
    if (!action) return;
    event.preventDefault();
    if (event.repeat) return;
    this.setAction(action, true);
  }

  handleKeyUp(event) {
    if (isTypingTarget(event.target)) return;
    const action = KEY_TO_ACTION.get(event.code);
    if (!action) return;
    if (this.active) event.preventDefault();
    this.down.delete(action);
  }

  handleBlur() {
    this.down.clear();
    this.pressed.clear();
  }

  destroy() {
    if (!this.target) return;
    this.target.removeEventListener('keydown', this.handleKeyDown);
    this.target.removeEventListener('keyup', this.handleKeyUp);
    this.target.removeEventListener('blur', this.handleBlur);
  }
}
