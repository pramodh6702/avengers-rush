import { Entity } from './Entity.js';
import {
  ARENA_LEFT,
  ARENA_RIGHT,
  DODGE_COOLDOWN,
  DODGE_DURATION,
  DODGE_ENERGY_COST,
  DODGE_IFRAME_END,
  DODGE_IFRAME_START,
  DODGE_SPEED,
  FLOOR_Y,
  GRAVITY,
  MAX_ENERGY,
  HIT_INVULNERABILITY,
} from '../core/constants.js';
import {
  attackMultiplier,
  defenseMultiplier,
  energyRegenMultiplier,
} from '../systems/AdaptationSystem.js';
import { approach, clamp, rectsOverlap } from '../utils/math.js';

const MOVE_ACCELERATION = 3600;
const GROUND_FRICTION = 3200;
const AIR_CONTROL_FACTOR = 0.78;
const INPUT_BUFFER_TIME = 0.2;

export class Player extends Entity {
  constructor(character) {
    super({
      kind: 'player',
      name: character.name,
      team: 'player',
      x: 420,
      y: FLOOR_Y,
      width: character.id === 'hulk' ? 76 : 62,
      height: character.id === 'hulk' ? 130 : 116,
      maxHp: character.maxHp,
    });
    this.character = character;
    this.characterId = character.id;

    this.hp = character.maxHp;
    this.energy = 55;
    this.adaptationPoints = 0;
    this.clock = 0;
    this.grounded = true;
    this.attack = null;
    this.attackSequence = 0;
    this.attackCooldown = 0;
    this.basicBuffer = 0;
    this.specialBuffer = 0;
    this.special2Buffer = 0;
    this.special3Buffer = 0;
    this.lastAttackActivityClock = -99;
    this.dodgeElapsed = -1;
    this.dodgeDirection = 1;
    this.dodgeCooldown = 0;
    this.blocking = false;
    this.blockTimer = 0;
    this.stunTimer = 0;
    this.hurtInvuln = 0;
    this.noEnergyNoticeCooldown = 0;
    this.lastCounterKind = null;

    this.stats = {
      basicsUsed: 0,
      specialsUsed: 0,
      damageDealt: 0,
      hitsLanded: 0,
      blocks: 0,
      dodges: 0,
      jumps: 0,
      damageTaken: 0,
    };
    this.counterStats = {
      perfectBlocks: 0,
      perfectDodges: 0,
    };
  }

  get attackMultiplier() {
    return attackMultiplier(this.adaptationPoints);
  }

  get defenseMultiplier() {
    return defenseMultiplier(this.adaptationPoints);
  }

  get energyRegenMultiplier() {
    return energyRegenMultiplier(this.adaptationPoints);
  }

  get currentEnergyRegen() {
    return this.character.energyRegen * this.energyRegenMultiplier;
  }

  isDodging() {
    return this.dodgeElapsed >= 0;
  }

  isDodgeInvulnerable() {
    return (
      this.dodgeElapsed >= DODGE_IFRAME_START && this.dodgeElapsed <= DODGE_IFRAME_END
    );
  }

  isInvulnerable() {
    return this.invulnTimer > 0 || this.hurtInvuln > 0 || this.isDodgeInvulnerable();
  }

  isBlocking() {
    return this.blocking && this.alive && this.attack === null;
  }

  isAttackingRecently() {
    return this.attack !== null || this.clock - this.lastAttackActivityClock <= 0.35;
  }

  isInRecoveryCancelWindow() {
    if (!this.attack) return true;
    const spec = this.attack.spec;
    return this.attack.timer >= spec.startup + spec.active + spec.recovery * 0.55;
  }

  heal(amount) {
    if (!this.alive) return 0;
    const before = this.hp;
    this.hp = Math.min(this.maxHp, this.hp + amount);
    return this.hp - before;
  }

  gainEnergy(amount) {
    this.energy = clamp(this.energy + amount, 0, MAX_ENERGY);
  }

  resetForStage({ x = 420 } = {}) {
    this.x = x;
    this.y = FLOOR_Y;
    this.vx = 0;
    this.vy = 0;
    this.grounded = true;
    this.attack = null;
    this.blocking = false;
    this.blockTimer = 0;
    this.dodgeElapsed = -1;
    this.dodgeCooldown = 0;
    this.dodgeDirection = 1;
    this.stunTimer = 0;
    this.hurtInvuln = 0;
    this.basicBuffer = 0;
    this.specialBuffer = 0;
    this.special2Buffer = 0;
    this.special3Buffer = 0;
    this.invulnTimer = 1.1;
    this.facing = 1;
  }

  startAttack(spec, isSpecial, context) {
    let facing = this.facing;
    if (context.nearestEnemy && Math.abs(context.nearestEnemy.x - this.x) <= 560) {
      facing = context.nearestEnemy.x >= this.x ? 1 : -1;
    }
    this.facing = facing;
    this.attackSequence += 1;
    this.lastAttackActivityClock = this.clock;
    this.attack = {
      id: `p-atk-${this.attackSequence}`,
      spec,
      isSpecial,
      timer: 0,
      spawned: false,
      hitTargets: new Set(),
      facing,
    };
    this.blocking = false;
    if (isSpecial) {
      this.energy = Math.max(0, this.energy - spec.energyCost);
      this.stats.specialsUsed += 1;
    } else {
      this.stats.basicsUsed += 1;
      this.attackCooldown = 0.05;
    }
    context.onPlayerEvent?.('attack', {
      spec,
      isSpecial,
      attackId: this.attack.id,
      characterId: this.characterId,
    });
  }

  startDodge(direction, context) {
    const dir = direction !== 0 ? direction : this.facing;
    this.dodgeDirection = dir;
    this.facing = dir;
    this.dodgeElapsed = 0;
    this.dodgeCooldown = DODGE_COOLDOWN;
    this.energy = Math.max(0, this.energy - DODGE_ENERGY_COST);
    this.blocking = false;
    this.blockTimer = 0;
    this.attack = null;
    this.basicBuffer = 0;
    this.specialBuffer = 0;
    this.stats.dodges += 1;
    context.onPlayerEvent?.('dodge', { direction: dir });
  }

  notifyNoEnergy(context) {
    if (this.noEnergyNoticeCooldown > 0) return;
    this.noEnergyNoticeCooldown = 0.45;
    context.onPlayerEvent?.('no-energy', {});
  }

  advanceAttackAnimation(dt, context) {
    if (!this.attack) return;
    this.lastAttackActivityClock = this.clock;
    const attack = this.attack;
    const { spec } = attack;
    const previousTimer = attack.timer;
    attack.timer += dt;

    if (
      spec.kind === 'projectile' &&
      !attack.spawned &&
      previousTimer < spec.startup &&
      attack.timer >= spec.startup
    ) {
      attack.spawned = true;
      const projectileSpec = spec.projectile;
      context.spawnPlayerProjectile?.(this, spec, attack);
    }

    const total = spec.startup + spec.active + spec.recovery;
    if (attack.timer >= total) {
      this.attack = null;
    }
  }

  update(dt, input, context = {}) {
    this.clock += dt;
    this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    this.hurtInvuln = Math.max(0, this.hurtInvuln - dt);
    this.hitFlash = Math.max(0, this.hitFlash - dt);
    this.dodgeCooldown = Math.max(0, this.dodgeCooldown - dt);
    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    this.noEnergyNoticeCooldown = Math.max(0, this.noEnergyNoticeCooldown - dt);
    this.basicBuffer = Math.max(0, this.basicBuffer - dt);
    this.specialBuffer = Math.max(0, this.specialBuffer - dt);
    this.special2Buffer = Math.max(0, this.special2Buffer - dt);
    this.special3Buffer = Math.max(0, this.special3Buffer - dt);

    if (!this.alive) return;

    this.energy = clamp(this.energy + this.currentEnergyRegen * dt, 0, MAX_ENERGY);

    if (this.stunTimer > 0) {
      this.stunTimer = Math.max(0, this.stunTimer - dt);
      this.vx = approach(this.vx, 0, GROUND_FRICTION * dt);
      this.blocking = false;
      this.blockTimer = 0;
      this.integratePhysics(dt);
      return;
    }

    if (this.dodgeElapsed >= 0) {
      this.dodgeElapsed += dt;
      this.vx = this.dodgeDirection * DODGE_SPEED;
      this.advanceAttackAnimation(dt, context);
      this.integratePhysics(dt);
      if (this.dodgeElapsed >= DODGE_DURATION) {
        this.dodgeElapsed = -1;
        this.vx = this.dodgeDirection * this.character.moveSpeed * 0.35;
      }
      return;
    }

    const moveDirection =
      (input.isDown('right') ? 1 : 0) - (input.isDown('left') ? 1 : 0);

    // Dodge can cancel blocking, attack recovery and startup for responsive defense.
    if (
      input.wasPressed('dodge') &&
      this.dodgeCooldown <= 0 &&
      this.energy >= DODGE_ENERGY_COST
    ) {
      this.startDodge(moveDirection, context);
      this.integratePhysics(dt);
      return;
    }

    if (input.wasPressed('attack')) this.basicBuffer = INPUT_BUFFER_TIME;
    if (input.wasPressed('special')) this.specialBuffer = INPUT_BUFFER_TIME;
    if (input.wasPressed('special2')) this.special2Buffer = INPUT_BUFFER_TIME;
    if (input.wasPressed('special3')) this.special3Buffer = INPUT_BUFFER_TIME;

    // Advance any ongoing attack before deciding whether a buffered action starts.
    this.advanceAttackAnimation(dt, context);

    // Raising the guard cancels attack recovery once the startup and active
    // frames are done. This keeps defence responsive without letting blocking
    // interrupt a strike that is already coming out.
    const guardHeld = input.isDown('block') && this.grounded;
    if (
      guardHeld &&
      this.attack &&
      this.attack.timer >= this.attack.spec.startup + this.attack.spec.active
    ) {
      this.attack = null;
    }

    const canStartAttack =
      !this.blocking &&
      (this.attack === null || this.isInRecoveryCancelWindow());

    if (this.specialBuffer > 0 && !this.blocking) {
      if (canStartAttack) {
        const spec = this.character.special;
        if (this.energy >= spec.energyCost) {
          this.startAttack(spec, true, context);
          this.specialBuffer = 0;
          this.basicBuffer = 0;
        } else {
          this.specialBuffer = 0;
          this.notifyNoEnergy(context);
        }
      }
    }

    if (this.special2Buffer > 0 && !this.blocking) {
      if (canStartAttack) {
        const spec = this.character.specialAttacks?.[0];
        if (spec) {
          if (this.energy >= spec.energyCost) {
            this.startAttack(spec, true, context);
            this.special2Buffer = 0;
            this.basicBuffer = 0;
          } else {
            this.special2Buffer = 0;
            this.notifyNoEnergy(context);
          }
        }
      }
    }

    if (this.special3Buffer > 0 && !this.blocking) {
      if (canStartAttack) {
        const spec = this.character.specialAttacks?.[1];
        if (spec) {
          if (this.energy >= spec.energyCost) {
            this.startAttack(spec, true, context);
            this.special3Buffer = 0;
            this.basicBuffer = 0;
          } else {
            this.special3Buffer = 0;
            this.notifyNoEnergy(context);
          }
        }
      }
    }

    if (this.basicBuffer > 0 && !this.blocking && this.attack === null) {
      this.startAttack(this.character.basics, false, context);
      this.basicBuffer = 0;
    }

    // Blocking requires feet on the ground and no active attack.
    const wantsBlock = input.isDown('block') && this.grounded && this.attack === null;
    if (wantsBlock) {
      if (!this.blocking) this.blockTimer = 0;
      else this.blockTimer += dt;
      this.blocking = true;
    } else {
      this.blocking = false;
      this.blockTimer = 0;
    }

    if (moveDirection !== 0) {
      this.facing = moveDirection;
      const speedFactor = this.blocking ? 0.42 : this.attack ? 0.48 : 1;
      const targetVx = moveDirection * this.character.moveSpeed * speedFactor;
      const accel = MOVE_ACCELERATION * (this.grounded ? 1 : AIR_CONTROL_FACTOR);
      this.vx = approach(this.vx, targetVx, accel * dt);
    } else {
      const friction = this.grounded ? GROUND_FRICTION : GROUND_FRICTION * 0.25;
      this.vx = approach(this.vx, 0, friction * dt);
    }

    if (
      input.wasPressed('jump') &&
      this.grounded &&
      !this.blocking &&
      this.attack === null
    ) {
      this.vy = this.character.jumpVelocity;
      this.grounded = false;
      this.stats.jumps += 1;
      context.onPlayerEvent?.('jump', {});
    }

    this.integratePhysics(dt);
  }

  integratePhysics(dt) {
    if (!this.grounded) {
      this.vy += GRAVITY * dt;
      this.y += this.vy * dt;
      if (this.y >= FLOOR_Y) {
        this.y = FLOOR_Y;
        this.vy = 0;
        this.grounded = true;
      }
    } else {
      this.y = FLOOR_Y;
      this.vy = 0;
    }

    this.x += this.vx * dt;
    this.x = clamp(this.x, ARENA_LEFT + this.width * 0.5, ARENA_RIGHT - this.width * 0.5);
  }

  /**
   * Active melee/AOE hitbox for the current attack, or null. Coordinates use
   * the same top-left rect convention as Entity.bounds.
   */
  getAttackHitbox() {
    if (!this.attack || !this.alive) return null;
    const { spec, timer, facing, id } = this.attack;
    if (spec.kind !== 'melee' && spec.kind !== 'aoe') return null;
    if (timer < spec.startup || timer > spec.startup + spec.active) return null;

    const centerX = this.x + facing * (spec.offsetX ?? 0);
    const centerY = this.y - (spec.offsetY ?? 64);
    return {
      id,
      owner: this,
      x: centerX - spec.range * 0.5,
      y: centerY - spec.height * 0.5,
      w: spec.range,
      h: spec.height,
      damage: spec.damage,
      spec,
      facing,
      isSpecial: this.attack.isSpecial,
    };
  }

  /** 0..1 progress through the current attack, used for poses and effects. */
  getAttackProgress() {
    if (!this.attack) return 0;
    const { spec, timer } = this.attack;
    return clamp(timer / (spec.startup + spec.active + spec.recovery), 0, 1);
  }

  /** Apply damage from an enemy attack, adapting by adaptation points. */
  takeDamage(amount, { attacker, isCounter = false, hitboxId } = {}) {
    if (!this.alive) return 0;
    const defenseMult = this.defenseMultiplier;
    const effectiveDamage = Math.max(0, amount * defenseMult);
    this.hp = Math.max(0, this.hp - effectiveDamage);
    this.damageTaken += effectiveDamage;
    // Trigger hurt invulnerability
    this.hurtInvuln = HIT_INVULNERABILITY;
    // Emit adaptation counter event if this was a counter hit
    if (isCounter && attacker && typeof attacker.registerCounter === 'function') {
      const counterKind = this.isDodgeInvulnerable() ? 'dodge' : this.blocking ? 'block' : 'damage';
      attacker.registerCounter(this, { kind: counterKind, attackId: hitboxId });
    }
    if (this.hp <= 0) {
      this.alive = false;
      this.emit('player:defeated', { reason: 'hp' });
    }
    return effectiveDamage;
  }

  /** Check if an enemy attack hitbox overlaps the player. Returns true if hit. */
  checkEnemyAttack(hitbox, { adapter } = {}) {
    if (!this.alive) return false;
    if (this.isInvulnerable()) return false;
    const playerBounds = {
      x: this.x - this.width / 2,
      y: this.y - this.height / 2,
      w: this.width,
      h: this.height,
    };
    if (rectsOverlap(playerBounds, hitbox)) {
      // Determine if this was a successful counter (dodge iframe or block at perfect timing)
      const isCounter = this.isDodgeInvulnerable() || this.blocking;
      const damage = this.takeDamage(hitbox.damage ?? 20, {
        attacker: adapter?.enemy ?? null,
        isCounter,
      });
      if (isCounter) {
        // Award adaptation point for successful counter
        adapter?.registerCounter(this, {
          kind: isCounter === 'dodge' ? 'dodge' : 'block',
          attackId: hitbox.id,
        });
      }
      return true;
    }
    return false;
  }

  /** 0..1 progress through the current attack, used for poses and effects. */
  getAttackProgress() {
    if (!this.attack) return 0;
    const { spec, timer } = this.attack;
    return clamp(timer / (spec.startup + spec.active + spec.recovery), 0, 1);
  }
}
