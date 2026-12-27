import { Enemy } from './Enemy.js';
import { FLOOR_Y } from '../core/constants.js';

export class Thanos extends Enemy {
  constructor({ x = 1140 } = {}) {
    super({
      kind: 'thanos',
      name: 'Thanos',
      x,
      width: 110,
      height: 164,
      maxHp: 400,
      speed: 168,
      preferredRange: 160,
      boss: true,
      initialCooldown: 1.5,
    });
    this.patternIndex = 0;
    this.defensiveStance = false;
    this.defensiveTimer = 0;
  }

  takeDamage(amount, context = {}) {
    if (!this.alive) return { applied: 0, killed: false, blocked: false };
    // Defensive stance reduces damage
    if (this.defensiveStance) {
      amount = Math.floor(amount * 0.6);
      this.defensiveTimer = Math.max(this.defensiveTimer, 0.5);
    }
    return super.takeDamage(amount, context);
  }

  idleUpdate(dt, context) {
    // Enter defensive stance periodically
    if (!this.defensiveStance && this.cooldown <= 0 && context.rng() < 0.15) {
      this.defensiveStance = true;
      this.defensiveTimer = 4;
      this.speed = this.speed * 0.6;
    }
    if (this.defensiveStance) {
      this.defensiveTimer = Math.max(0, this.defensiveTimer - dt);
      if (this.defensiveTimer <= 0) {
        this.defensiveStance = false;
        this.speed = 168;
      }
    }
    const player = context.player;
    if (player) {
      this.facePlayer(player);
      this.moveToward(player, dt, this.preferredRange, this.speed);
    }
    this.cooldown = Math.max(0, this.cooldown - dt);
    if (this.cooldown <= 0 && this.state === 'idle') this.chooseAttack(context);
  }

  chooseAttack(context) {
    const dist = Math.abs(context.player.x - this.x);
    const order = ['slam', 'shockwave', 'charge'];
    let pick = order[this.patternIndex % order.length];
    this.patternIndex += 1;

    if (pick === 'slam' && dist > 240) pick = 'shockwave';
    if (pick === 'charge' && dist < 190) pick = 'slam';
    if (pick === 'charge' && dist > 790) pick = 'shockwave';

    // Defensive stance: only slam, no charging
    if (this.defensiveStance && pick === 'charge') pick = 'slam';

    if (pick === 'slam') {
      this.beginAttack(
        {
          name: 'slam',
          telegraph: 'slam',
          windup: 0.65,
          active: 0.18,
          recover: 0.6,
          cooldown: 0.84,
          damage: 22,
          knockback: 420,
          hitstun: 0.35,
          hitbox: { type: 'front', range: 184, height: 150, offsetX: 84, offsetY: 78 },
          onActive: (ctx, _attack, enemy) => {
            ctx.onEnemyEvent?.('enemy:slam', { enemy, x: enemy.x + enemy.facing * 96, color: '#c084fc' });
          },
        },
        context,
      );
      return;
    }

    if (pick === 'charge') {
      this.beginAttack(
        {
          name: 'charge',
          telegraph: 'charge',
          windup: 0.55,
          active: 0.34,
          recover: 0.65,
          cooldown: 0.96,
          damage: 20,
          knockback: 460,
          hitstun: 0.3,
          hitbox: { type: 'front', range: 132, height: 110, offsetX: 42, offsetY: 58 },
          onActive: (ctx, attack, enemy) => {
            attack.data.dashDir = ctx.player.x >= enemy.x ? 1 : -1;
            enemy.facing = attack.data.dashDir;
            ctx.onEnemyEvent?.('enemy:dash', { enemy, color: '#c084fc' });
          },
          onUpdate: (dt, _ctx, attack, enemy) => {
            enemy.x += (attack.data.dashDir || enemy.facing) * 760 * dt;
            enemy.clampToArena();
          },
        },
        context,
      );
      return;
    }

    this.beginAttack(
      {
        name: 'shockwave',
        telegraph: 'shockwave',
        windup: 0.6,
        active: 0.05,
        recover: 0.55,
        cooldown: 0.88,
        onActive: (ctx, _attack, enemy) => {
          ctx.spawnProjectile({
            owner: enemy,
            x: enemy.x + enemy.facing * 82,
            y: FLOOR_Y - 28,
            vx: enemy.facing * 430,
            vy: 0,
            radius: 24,
            hitWidth: 76,
            hitHeight: 64,
            damage: 16,
            range: 840,
            life: 2.2,
            style: 'shockwave',
            color: '#c084fc',
            glow: '#ffd166',
            knockback: 340,
            hitstun: 0.28,
            sourceName: 'infinity shockwave',
          });
          ctx.onEnemyEvent?.('enemy:slam', { enemy, x: enemy.x + enemy.facing * 82, color: '#c084fc' });
        },
      },
      context,
    );
  }
}
