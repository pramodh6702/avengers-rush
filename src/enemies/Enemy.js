import { FLOOR_Y, GRAVITY } from '../core/constants.js';

/**
 * Base enemy class with health, hitboxes and basic AI movement.
 * Subclasses (Loki, Ultron, etc.) override attack patterns.
 */
export class Enemy {
  constructor({ x, y = FLOOR_Y, kind, name, maxHp, width, height, team = 'enemy' } = {}) {
    this.kind = kind;
    this.name = name;
    this.team = team;
    this.x = x;
    this.y = y;
    this.width = width || 60;
    this.height = height || 80;
    this.maxHp = maxHp || 100;
    this.hp = this.maxHp;
    this.alive = true;
    this.state = 'idle'; // idle, windup, active, recover, stagger, dead
    this.stateTimer = 0;
    this.currentAttack = null;
    this.shieldActive = false;
    this.vulnerabilityTimer = 0;
    this.breakCount = 0;
    this.vx = 0;
    this.vy = 0;
    this.facing = 1;
  }

  /** Get the enemy's collision rect for hit detection. */
  get bounds() {
    return {
      x: this.x - this.width / 2,
      y: this.y - this.height / 2,
      w: this.width,
      h: this.height,
    };
  }

  /**
   * Reset enemy for a new encounter, preserving kind-specific settings.
   */
  resetForEncounter() {
    this.hp = this.maxHp;
    this.alive = true;
    this.state = 'idle';
    this.stateTimer = 0;
    this.currentAttack = null;
    this.shieldActive = false;
    this.vulnerabilityTimer = 0;
    this.breakCount = 0;
    this.vx = 0;
    this.vy = 0;
    this.facing = 1;
  }

  /** Apply damage. Returns hp change, or 0 if blocked/absorbed. */
  takeDamage(amount, { attacker, isCounter = false } = {}) {
    if (!this.alive) return 0;
    const defenseMult = isCounter ? 0.5 : 1; // counters halve incoming damage
    const damage = Math.max(0, amount * defenseMult);
    this.hp = Math.max(0, this.hp - damage);
    this.breakCount += 1;
    if (this.hp <= 0) {
      this.die();
    }
    return damage;
  }

  die() {
    this.alive = false;
    this.hp = 0;
    this.state = 'dead';
    this.stateTimer = 0;
    this.currentAttack = null;
  }

  /** Update enemy AI each frame. Override in subclasses. */
  update(dt, _context = {}) {
    if (!this.alive) return;
    this.stateTimer -= dt;
    // Basic ground-following AI: move toward player with simple sway
    const context = _context || {};
    const player = context.player;
    if (player && this.state === 'idle') {
      const dx = player.x - this.x;
      if (Math.abs(dx) > 30) {
        this.facing = dx > 0 ? 1 : -1;
        this.vx = this.facing * 30;
      } else {
        this.vx = approach(this.vx, 0, 200 * dt);
      }
    }
    this.x += this.vx * dt;
    this.vx *= 0.95; // friction
    if (this.x < 70) this.x = 70;
    if (this.x > 2330) this.x = 2330;
  }

  /** Get the enemy's collision rect for hit detection. */
  getBounds() {
    return {
      x: this.x - this.width / 2,
      y: this.y - this.height / 2,
      w: this.width,
      h: this.height,
    };
  }

  /** Get an attack hitbox if currently winding up or active. */
  getAttackHitbox() {
    if (!this.currentAttack || this.state !== 'active') return null;
    const { spec, timer } = this.currentAttack;
    if (timer < spec.startup || timer > spec.startup + spec.active) return null;

    const centerX = this.x + this.facing * (spec.offsetX ?? 0);
    const centerY = this.y - (spec.offsetY ?? 64);
    return {
      id: this.currentAttack.id,
      owner: this,
      x: centerX - spec.range * 0.5,
      y: centerY - spec.height * 0.5,
      w: spec.range,
      h: spec.height,
      damage: spec.damage,
      spec,
      isSpecial: this.currentAttack.isSpecial,
    };
  }
}