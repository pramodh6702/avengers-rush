import { ARENA_LEFT, ARENA_RIGHT, FLOOR_Y } from '../core/constants.js';
import { approach, clamp } from '../utils/math.js';
import { createAttackCounter } from './helpers.js';

let enemySequence = 0;

const KNOCKBACK_FRICTION = 2000;
const KNOCKBACK_FRICTION_SUPER_ARMOR = 2800;
const KNOCKBACK_SUPER_ARMOR_SCALE = 0.4;
const MAX_KNOCKBACK_SPEED = 900;

/**
 * Base enemy class with health, hitboxes, physics helpers and the shared
 * attack state machine. Subclasses provide movement flavour and attack specs.
 *
 * `stateTimer` is the elapsed time inside the current phase:
 * - windup: 0 -> attack.windup
 * - active: 0 -> attack.active
 * - recover: 0 -> attack.recover
 * - stagger: 0 -> staggerDuration
 * Rendering uses it directly to grow telegraphs and blend poses.
 */
export class Enemy {
  constructor({
    x = 1120,
    y = FLOOR_Y,
    kind = 'enemy',
    name = 'Enemy',
    displayName = name,
    team = 'enemy',
    width = 60,
    height = 80,
    maxHp = 100,
    speed = 150,
    preferredRange = 160,
    boss = false,
    superArmor = false,
    flying = false,
    hoverHeight = 0,
    initialCooldown = 1.2,
  } = {}) {
    enemySequence += 1;
    this.id = `${kind}-${enemySequence}`;
    this.kind = kind;
    this.name = name;
    this.displayName = displayName;
    this.team = team;

    this.groundY = Number.isFinite(y) ? y : FLOOR_Y;
    this.width = width;
    this.height = height;
    this.flying = Boolean(flying);
    this.hoverHeight = this.flying ? Math.max(0, Number(hoverHeight) || 0) : 0;
    this.x = Number.isFinite(x) ? x : 1120;
    this.y = this.flying ? this.groundY - this.hoverHeight : this.groundY;

    this.maxHp = Math.max(1, Number(maxHp) || 100);
    this.hp = this.maxHp;
    this.alive = true;
    this.boss = Boolean(boss);
    this.superArmor = Boolean(superArmor);
    this.speed = Number.isFinite(speed) ? speed : 150;
    this.preferredRange = Number.isFinite(preferredRange) ? preferredRange : 160;
    this.initialCooldown = Math.max(0, Number(initialCooldown) || 0);

    this.state = 'idle'; // idle | windup | active | recover | stagger | dead
    this.stateTimer = 0;
    this.currentAttack = null;
    this.cooldown = this.initialCooldown;
    this.staggerDuration = 0.7;
    this.attackCounter = createAttackCounter(0);

    this.facing = 1;
    this.vx = 0;
    this.vy = 0;
    this.knockbackVx = 0;
    this.age = 0;
    this.phase = ((Math.abs(this.x) * 0.013) + enemySequence * 0.61) % (Math.PI * 2);
    this.hitFlash = 0;
    this.lastAttackName = null;
    this.lastX = this.x;

    // Doom-style shield fields exist on every enemy so generic systems can
    // inspect them without guards. Only Doctor Doom enables the shield.
    this.shieldActive = false;
    this.vulnerabilityTimer = 0;
    this.vulnerabilityDuration = 0;
    this.breakCount = 0;
  }

  /** Feet-anchored collision rect, matching Player/Entity bounds. */
  get bounds() {
    return {
      x: this.x - this.width * 0.5,
      y: this.y - this.height,
      w: this.width,
      h: this.height,
    };
  }

  get centerY() {
    return this.y - this.height * 0.5;
  }

  getBounds() {
    return this.bounds;
  }

  get isVulnerable() {
    return this.alive && this.hp > 0;
  }

  /** True while winding up or swinging an attack; used by the companion MLP. */
  isChargingAttack() {
    return (
      this.alive &&
      Boolean(this.currentAttack) &&
      (this.state === 'windup' || this.state === 'active')
    );
  }

  resetForEncounter() {
    this.hp = this.maxHp;
    this.alive = true;
    this.state = 'idle';
    this.stateTimer = 0;
    this.currentAttack = null;
    this.cooldown = this.initialCooldown;
    this.staggerDuration = 0.7;
    this.attackCounter = createAttackCounter(0);
    this.lastAttackName = null;
    this.vx = 0;
    this.vy = 0;
    this.knockbackVx = 0;
    this.age = 0;
    this.hitFlash = 0;
    this.facing = 1;
    this.lastX = this.x;
    this.y = this.flying ? this.groundY - this.hoverHeight : this.groundY;
    this.shieldActive = false;
    this.vulnerabilityTimer = 0;
    this.vulnerabilityDuration = 0;
    this.breakCount = 0;
  }

  // ---------------------------------------------------------------------------
  // Movement helpers
  // ---------------------------------------------------------------------------
  facePlayer(player) {
    if (!player) return;
    const dx = player.x - this.x;
    if (Math.abs(dx) > 0.5) this.facing = dx >= 0 ? 1 : -1;
  }

  /** Close the distance until inside `range`, then hold position. */
  moveToward(player, dt, range = this.preferredRange, speed = this.speed) {
    if (!player || !this.alive) return;
    const dx = player.x - this.x;
    const dist = Math.abs(dx);
    this.facePlayer(player);
    if (dist <= range) {
      this.vx = 0;
      return;
    }
    const direction = dx >= 0 ? 1 : -1;
    const step = Math.min(speed * dt, dist - range);
    if (step > 0) {
      this.x += direction * step;
      this.vx = direction * speed;
    }
    this.clampToArena();
  }

  clampToArena() {
    const half = this.width * 0.5;
    this.x = clamp(this.x, ARENA_LEFT + half, ARENA_RIGHT - half);
    return this.x;
  }

  applyKnockback(px) {
    const force = Number(px);
    if (!this.alive || !Number.isFinite(force) || force === 0) return;
    const scale = this.superArmor ? KNOCKBACK_SUPER_ARMOR_SCALE : 1;
    this.knockbackVx = clamp(
      this.knockbackVx + force * scale,
      -MAX_KNOCKBACK_SPEED,
      MAX_KNOCKBACK_SPEED,
    );
  }

  // ---------------------------------------------------------------------------
  // Attack lifecycle
  // ---------------------------------------------------------------------------
  beginAttack(spec, context = {}) {
    if (!this.alive || !spec) return null;
    const windup = Math.max(0.02, Number(spec.windup) || 0.4);
    const active = Math.max(0.02, Number(spec.active) || 0.05);
    const recover = Math.max(0, Number(spec.recover) || 0);
    const cooldown = Math.max(0, Number(spec.cooldown) || 0);
    const specCopy = { ...spec, windup, active, recover, cooldown };
    const attack = {
      id: `e-atk-${this.attackCounter()}`,
      spec: specCopy,
      name: specCopy.name ?? 'attack',
      telegraph: specCopy.telegraph ?? 'volley',
      windup,
      active,
      recover,
      cooldown,
      damage: specCopy.damage ?? 0,
      knockback: specCopy.knockback ?? 220,
      hitstun: specCopy.hitstun ?? 0.2,
      hitbox: specCopy.hitbox ? { ...specCopy.hitbox } : null,
      isSpecial: Boolean(specCopy.isSpecial),
      data: {},
      hasHit: new Set(),
      timer: 0,
    };

    this.currentAttack = attack;
    this.state = 'windup';
    this.stateTimer = 0;
    this.vx = 0;
    this.lastAttackName = attack.name;
    this.facePlayer(context?.player);

    if (typeof specCopy.onStart === 'function') {
      specCopy.onStart(context ?? {}, attack, this);
    }
    return attack;
  }

  /** Transition windup -> active and fire the attack's active callback once. */
  enterActive(context) {
    const attack = this.currentAttack;
    if (!attack) {
      this.state = 'idle';
      this.stateTimer = 0;
      return;
    }
    this.state = 'active';
    this.stateTimer = 0;
    attack.timer = 0;
    attack.hasHit = new Set();
    if (typeof attack.spec.onActive === 'function') {
      attack.spec.onActive(context ?? {}, attack, this);
    }
  }

  finishRecovery() {
    const attack = this.currentAttack;
    this.state = 'idle';
    this.stateTimer = 0;
    this.currentAttack = null;
    this.vx = 0;
    if (attack) this.cooldown = Math.max(this.cooldown, attack.cooldown);
  }

  cancelAttack({ cooldown = 0.35 } = {}) {
    if (!this.alive || (!this.currentAttack && this.state === 'idle')) return false;
    this.currentAttack = null;
    this.state = 'idle';
    this.stateTimer = 0;
    this.vx = 0;
    this.cooldown = Math.max(this.cooldown, Math.max(0, Number(cooldown) || 0));
    return true;
  }

  stagger(duration = 0.7, { force = false } = {}) {
    if (!this.alive) return false;
    if (this.superArmor && !force) return false;
    const safeDuration = Math.max(0.05, Number(duration) || 0.7);
    const remaining = Math.max(0, this.staggerDuration - this.stateTimer);
    if (this.state === 'stagger') {
      this.staggerDuration = Math.max(remaining, safeDuration);
    } else {
      this.staggerDuration = safeDuration;
    }
    this.state = 'stagger';
    this.stateTimer = 0;
    this.currentAttack = null;
    this.vx = 0;
    return true;
  }

  // ---------------------------------------------------------------------------
  // Attacks & hitboxes
  // ---------------------------------------------------------------------------
  chooseAttack() {
    // Subclasses choose concrete patterns. The base class simply waits.
  }

  idleUpdate(dt, context = {}) {
    const player = context?.player;
    if (player) {
      this.facePlayer(player);
      this.moveToward(player, dt, this.preferredRange, this.speed);
    }
    this.cooldown = Math.max(0, this.cooldown - dt);
    if (this.cooldown <= 0 && player) this.chooseAttack(context);
  }

  update(dt, context = {}) {
    if (!this.alive) return;
    const step = Math.max(0, Number(dt) || 0);
    const ctx = context ?? {};
    this.age += step;
    this.hitFlash = Math.max(0, this.hitFlash - step);
    this.lastX = this.x;

    if (Math.abs(this.knockbackVx) > 0.01) {
      this.x += this.knockbackVx * step;
      const friction = this.superArmor ? KNOCKBACK_FRICTION_SUPER_ARMOR : KNOCKBACK_FRICTION;
      this.knockbackVx = approach(this.knockbackVx, 0, friction * step);
      this.clampToArena();
    } else {
      this.knockbackVx = 0;
    }

    switch (this.state) {
      case 'idle':
        this.idleUpdate(step, ctx);
        break;
      case 'windup': {
        if (!this.currentAttack) {
          this.state = 'idle';
          this.stateTimer = 0;
          break;
        }
        this.stateTimer += step;
        if (this.stateTimer >= this.currentAttack.windup) {
          this.enterActive(ctx);
        }
        break;
      }
      case 'active': {
        const attack = this.currentAttack;
        if (!attack) {
          this.state = 'idle';
          this.stateTimer = 0;
          break;
        }
        this.stateTimer += step;
        attack.timer = this.stateTimer;
        if (typeof attack.spec.onUpdate === 'function') {
          attack.spec.onUpdate(step, ctx, attack, this);
        }
        if (this.state === 'active' && this.currentAttack === attack && this.stateTimer >= attack.active) {
          this.state = 'recover';
          this.stateTimer = 0;
        }
        break;
      }
      case 'recover': {
        const attack = this.currentAttack;
        if (!attack) {
          this.state = 'idle';
          this.stateTimer = 0;
          break;
        }
        this.stateTimer += step;
        if (this.stateTimer >= attack.recover) {
          this.finishRecovery();
        }
        break;
      }
      case 'stagger':
        this.stateTimer += step;
        if (this.stateTimer >= this.staggerDuration) {
          this.state = 'idle';
          this.stateTimer = 0;
          this.cooldown = Math.max(this.cooldown, 0.12);
        }
        break;
      default:
        break;
    }

    this.clampToArena();
  }

  /** Active melee/beam hitbox, or null outside the active phase. */
  getHitbox() {
    if (!this.alive || this.state !== 'active' || !this.currentAttack) return null;
    const attack = this.currentAttack;
    const hb = attack.hitbox;
    if (!hb) return null;
    const range = hb.range ?? hb.width ?? 0;
    const height = hb.height ?? 0;
    if (range <= 0 || height <= 0) return null;
    const offsetX = hb.offsetX ?? range * 0.5;
    const offsetY = hb.offsetY ?? height * 0.5;
    const centerX = this.x + this.facing * offsetX;
    const centerY = this.y - offsetY;
    return {
      id: attack.id,
      owner: this,
      x: centerX - range * 0.5,
      y: centerY - height * 0.5,
      w: range,
      h: height,
      range,
      height,
      damage: attack.damage,
      spec: attack.spec,
      isSpecial: attack.isSpecial,
      facing: this.facing,
    };
  }

  getAttackHitbox() {
    return this.getHitbox();
  }

  // ---------------------------------------------------------------------------
  // Damage
  // ---------------------------------------------------------------------------
  takeDamage(amount, _context = {}) {
    if (!this.alive) return { applied: 0, killed: false, blocked: false };
    const damage = Math.max(0, Number(amount) || 0);
    if (damage <= 0) return { applied: 0, killed: false, blocked: false };
    this.hp = Math.max(0, this.hp - damage);
    this.hitFlash = 0.16;
    if (this.hp <= 0) {
      this.die();
      return { applied: damage, killed: true, blocked: false };
    }
    return { applied: damage, killed: false, blocked: false };
  }

  die() {
    this.alive = false;
    this.hp = 0;
    this.state = 'dead';
    this.stateTimer = 0;
    this.currentAttack = null;
    this.vx = 0;
    this.vy = 0;
    this.knockbackVx = 0;
  }
}
