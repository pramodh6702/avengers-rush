import { clamp, normalizeVector } from '../utils/math.js';

let projectileSequence = 0;

/**
 * Projectile model shared by player specials, enemy attacks and effects.
 * Coordinates are the projectile center. `x`/`y` are not feet coordinates.
 */
export class Projectile {
  constructor({
    ownerId,
    ownerTeam,
    owner = null,
    x,
    y,
    vx,
    vy = 0,
    radius = 12,
    hitWidth = null,
    hitHeight = null,
    damage = 0,
    energyGain = 0,
    range = 600,
    life = 3,
    color = '#ffffff',
    glow = '#ffffff',
    style = 'bolt',
    sprite = null,
    pierce = false,
    maxHits = 1,
    spin = false,
    homing = 0,
    target = null,
    knockback = 140,
    hitstun = 0.12,
    sourceName = 'projectile',
    special = false,
    suppressible = true,
  }) {
    projectileSequence += 1;
    this.id = `proj-${projectileSequence}`;
    this.ownerId = ownerId;
    this.ownerTeam = ownerTeam;
    this.owner = owner;
    this.x = x;
    this.y = y;
    this.prevX = x;
    this.prevY = y;
    this.vx = vx;
    this.vy = vy;
    this.radius = radius;
    this.hitWidth = hitWidth;
    this.hitHeight = hitHeight;
    this.damage = damage;
    this.energyGain = energyGain;
    this.range = range;
    this.life = life;
    this.maxLife = life;
    this.color = color;
    this.glow = glow;
    this.style = style;
    this.sprite = sprite;
    this.pierce = pierce;
    this.maxHits = maxHits;
    this.hitsRemaining = pierce ? maxHits : 1;
    this.hitTargets = new Set();
    this.spin = spin;
    this.homing = homing;
    this.target = target;
    this.knockback = knockback;
    this.hitstun = hitstun;
    this.sourceName = sourceName;
    this.special = special;
    this.suppressible = suppressible;
    this.traveled = 0;
    this.alive = true;
    this.age = 0;
    this.rotation = 0;
    this.trail = [];
  }

  get centerY() {
    return this.y;
  }

  get bounds() {
    const w = this.hitWidth ?? this.radius * 2;
    const h = this.hitHeight ?? this.radius * 2;
    return { x: this.x - w * 0.5, y: this.y - h * 0.5, w, h };
  }

  update(dt) {
    if (!this.alive) return;
    this.age += dt;
    this.life -= dt;
    if (this.life <= 0) {
      this.alive = false;
      return;
    }

    if (this.homing > 0 && this.target && this.target.alive !== false) {
      const desired = normalizeVector(this.target.x - this.x, this.target.centerY - this.y);
      const speed = Math.hypot(this.vx, this.vy) || 1;
      const current = normalizeVector(this.vx, this.vy);
      const turn = clamp(this.homing * dt, 0, 1);
      const nx = current.x + (desired.x - current.x) * turn;
      const ny = current.y + (desired.y - current.y) * turn;
      const blended = normalizeVector(nx, ny);
      this.vx = blended.x * speed;
      this.vy = blended.y * speed;
    }

    this.trail.push({ x: this.x, y: this.y });
    if (this.trail.length > 10) this.trail.shift();

    this.prevX = this.x;
    this.prevY = this.y;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.traveled += Math.hypot(this.vx, this.vy) * dt;
    this.rotation += dt * 9;

    if (this.traveled >= this.range) {
      this.alive = false;
      return;
    }
    if (this.x < -120 || this.x > 2520 || this.y < -180 || this.y > 820) {
      this.alive = false;
    }
  }
}
