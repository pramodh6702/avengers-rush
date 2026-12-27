import { Enemy } from './Enemy.js';
import { aimAt } from './helpers.js';
import { DOOM_VULNERABILITY_DURATION, FLOOR_Y } from '../core/constants.js';

export class DoctorDoom extends Enemy {
  constructor({ x = 1130 } = {}) {
    super({
      kind: 'doctor-doom',
      name: 'Doctor Doom',
      x,
      y: FLOOR_Y,
      width: 96,
      height: 156,
      maxHp: 420,
      speed: 155,
      preferredRange: 215,
      boss: true,
      superArmor: true,
      initialCooldown: 1.65,
    });

    this.shieldActive = true;
    this.vulnerabilityDuration = DOOM_VULNERABILITY_DURATION;
    this.vulnerabilityTimer = 0;
    this.totalVulnerableTime = 0;
    this.breakCount = 0;
    this.restoredCount = 0;
    this.attackPattern = 0;
    this.shieldFlash = 0;
    this.doomFieldTimer = 0;
    this.doomFieldActive = false;
  }

  get vulnerable() {
    return this.alive && !this.shieldActive && this.vulnerabilityTimer > 0;
  }

  update(dt, context) {
    if (!this.alive) return;
    this.shieldFlash = Math.max(0, this.shieldFlash - dt);

    // Doom Field: damaging aura while shield is down
    if (this.vulnerable && !this.doomFieldActive) {
      this.doomFieldActive = true;
      this.doomFieldTimer = 3;
    }
    if (this.doomFieldActive) {
      this.doomFieldTimer = Math.max(0, this.doomFieldTimer - dt);
      if (this.doomFieldTimer <= 0) {
        this.doomFieldActive = false;
      }
    }

    if (this.vulnerabilityTimer > 0) {
      this.vulnerabilityTimer = Math.max(0, this.vulnerabilityTimer - dt);
      this.totalVulnerableTime += dt;
      if (this.vulnerabilityTimer === 0) {
        this.shieldActive = true;
        this.restoredCount += 1;
        context.onEnemyEvent?.('doom:shield-restored', { enemy: this });
      }
    }

    super.update(dt, context);
  }

  takeDamage(amount, context = null) {
    if (!this.alive) return { applied: 0, killed: false, blocked: false };
    if (this.shieldActive || this.vulnerabilityTimer <= 0) {
      this.shieldFlash = 0.22;
      return { applied: 0, killed: false, blocked: true };
    }
    return super.takeDamage(amount, context);
  }

  /**
   * Called only by A.R.C.'s validated INTERRUPT action. Opens the temporary
   * vulnerability window and interrupts whatever Doom was doing.
   */
  breakShield(source = 'ai') {
    if (!this.alive || !this.shieldActive || this.vulnerabilityTimer > 0) return false;
    this.shieldActive = false;
    this.vulnerabilityTimer = this.vulnerabilityDuration;
    this.breakCount += 1;
    this.stagger(0.85, { force: true });
    this.doomFieldActive = false;
    this.doomFieldTimer = 0;
    this.lastShieldBreakSource = source;
    return true;
  }

  /** A.R.C.'s suppressing ATTACK action can cancel Doom's wind-up. */
  suppressAttack() {
    if (!this.alive) return false;
    return this.cancelAttack({ cooldown: 0.5 });
  }

  idleUpdate(dt, context) {
    // Doom's movement is deliberately a little slower while his shield is
    // down, giving the player a fair window to close distance and strike.
    const speed = this.vulnerable ? this.speed * 0.65 : this.speed;
    this.moveToward(context.player, dt, this.preferredRange, speed);
    this.cooldown = Math.max(0, this.cooldown - dt);
    if (this.cooldown <= 0 && this.state === 'idle') this.chooseAttack(context);
  }

  chooseAttack(context) {
    const dist = Math.abs(context.player.x - this.x);
    const order = ['plasma', 'beam', 'plasma', 'slam'];
    let pick = order[this.attackPattern % order.length];
    this.attackPattern += 1;

    if (pick === 'slam' && dist > 200) pick = 'plasma';
    if (pick === 'beam' && dist < 140) pick = 'slam';

    // Doom Field pulse: short-range energy burst while vulnerable
    if (this.doomFieldActive && dist <= 260 && this.cooldown <= 0) {
      this.beginAttack(
        {
          name: 'doom_field_pulse',
          telegraph: 'slam',
          windup: 0.5,
          active: 0.1,
          recover: 0.6,
          cooldown: 1.0,
          damage: 16,
          knockback: 380,
          hitstun: 0.28,
          hitbox: { type: 'front', range: 260, height: 160, offsetX: 0, offsetY: 80 },
          onActive: (ctx, _attack, enemy) => {
            ctx.onEnemyEvent?.('enemy:slam', { enemy, x: enemy.x, color: '#6cff5c' });
          },
        },
        context,
      );
      return;
    }

    if (pick === 'plasma') {
      this.beginAttack(
        {
          name: 'plasma_volley',
          telegraph: 'volley',
          windup: 0.5,
          active: 0.05,
          recover: 0.45,
          cooldown: 0.84,
          onActive: (ctx, _attack, enemy) => {
            const origin = { x: enemy.x + enemy.facing * 42, y: enemy.y - 96 };
            for (const spread of [-0.085, 0.085]) {
              const velocity = aimAt(origin, ctx.player, 450, spread);
              ctx.spawnProjectile({
                owner: enemy,
                x: origin.x,
                y: origin.y,
                vx: velocity.vx,
                vy: velocity.vy,
                radius: 14,
                damage: 11,
                range: 1050,
                life: 2.7,
                style: 'doom-bolt',
                color: '#6cff5c',
                glow: '#d6ff9f',
                knockback: 220,
                hitstun: 0.18,
                sourceName: 'doom plasma',
              });
            }
            ctx.onEnemyEvent?.('enemy:cast', { enemy, style: 'doom-bolt' });
          },
        },
        context,
      );
      return;
    }

    if (pick === 'beam') {
      this.beginAttack(
        {
          name: 'beam',
          telegraph: 'beam',
          windup: 0.82,
          active: 0.24,
          recover: 0.62,
          cooldown: 1.02,
          damage: 18,
          knockback: 340,
          hitstun: 0.25,
          hitbox: { type: 'front', range: 580, height: 48, offsetX: 320, offsetY: 78 },
          onStart: (ctx, _attack, enemy) => {
            ctx.onEnemyEvent?.('doom:beam-charge', { enemy });
          },
          onActive: (ctx, _attack, enemy) => {
            ctx.onEnemyEvent?.('doom:beam-fire', { enemy });
          },
        },
        context,
      );
      return;
    }

    this.beginAttack(
      {
        name: 'slam',
        telegraph: 'slam',
        windup: 0.6,
        active: 0.17,
        recover: 0.55,
        cooldown: 0.92,
        damage: 20,
        knockback: 380,
        hitstun: 0.3,
        hitbox: { type: 'front', range: 172, height: 140, offsetX: 78, offsetY: 72 },
        onActive: (ctx, _attack, enemy) => {
          ctx.onEnemyEvent?.('enemy:slam', { enemy, x: enemy.x + enemy.facing * 90, color: '#6cff5c' });
        },
      },
      context,
    );
  }
}
