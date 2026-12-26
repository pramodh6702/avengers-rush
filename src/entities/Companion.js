import { clamp, lerp } from '../utils/math.js';
import { ARENA_LEFT, ARENA_RIGHT, FLOOR_Y, VIEW_HEIGHT } from '../core/constants.js';
import { AI_INITIAL_ENERGY } from '../ai/features.js';

/**
 * A.R.C. (Autonomous Response Construct): the original AI companion that joins
 * only during the Doctor Doom encounter. Purely a lightweight visual anchor for
 * the AIController; it has no separate health pool.
 */
export class Companion {
  constructor({ x = 420, y = FLOOR_Y - 135 } = {}) {
    this.id = 'companion-arc';
    this.kind = 'companion';
    this.name = 'A.R.C.';
    this.team = 'ally';
    this.x = x;
    this.y = y;
    this.width = 58;
    this.height = 58;
    this.facing = 1;
    this.alive = true;
    this.bob = 0;
    this.dashTimer = 0;
    this.action = null;
    this.actionTimer = 0;
    this.actionDuration = 0;
    this.lastAction = null;
    this.energy = AI_INITIAL_ENERGY;
    this.ready = true;
  }

  get centerY() {
    return this.y;
  }

  /** Normalized 0..1 companion energy, synced by AIController. */
  isReady() {
    return Boolean(this.ready);
  }

  get bounds() {
    return { x: this.x - 29, y: this.y - 29, w: 58, h: 58 };
  }

  setAction(action, duration = 0.5) {
    this.action = action;
    this.lastAction = action;
    this.actionTimer = duration;
    this.actionDuration = duration;
    if (action === 'EVADE') this.dashTimer = 0.4;
  }

  update(dt, player) {
    this.bob += dt;
    this.actionTimer = Math.max(0, this.actionTimer - dt);
    this.dashTimer = Math.max(0, this.dashTimer - dt);
    if (this.actionTimer === 0) this.action = null;

    const anchorX = player.x - player.facing * 88;
    const targetX = clamp(anchorX, ARENA_LEFT + 40, ARENA_RIGHT - 40);
    const targetY = clamp(FLOOR_Y - 138 + Math.sin(this.bob * 2.4) * 9, 140, VIEW_HEIGHT - 150);
    const followRate = this.dashTimer > 0 ? 14 : 5.5;
    this.x = lerp(this.x, targetX, Math.min(1, followRate * dt));
    this.y = lerp(this.y, targetY, Math.min(1, 5 * dt));
    this.facing = player.facing;
  }
}
