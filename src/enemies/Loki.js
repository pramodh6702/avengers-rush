import { Enemy } from './Enemy.js';
import { aimAt } from './helpers.js';
import { ARENA_LEFT, ARENA_RIGHT } from '../core/constants.js';

export class Loki extends Enemy {
  constructor({ x = 1120 } = {}) {
    super({
      kind: 'loki',
      name: 'Loki',
      displayName: 'Loki',
      x,
      width: 72,
      height: 128,
      maxHp: 260,
      speed: 170,
      preferredRange: 155,
      boss: true,
      initialCooldown: 1.25,
    });
    this.blinkCooldown = 4.5;
  }

  idleUpdate(dt, context) {
    this.blinkCooldown = Math.max(0, this.blinkCooldown - dt);
    super.idleUpdate(dt, context);
  }

  chooseAttack(context) {
    const dist = Math.abs(context.player.x - this.x);

    if (this.blinkCooldown <= 0 && dist > 300) {
      this.blinkCooldown = 6;
      this.beginAttack(
        {
          name: 'blink',
          telegraph: 'blink',
          windup: 0.32,
          active: 0.02,
          recover: 0.28,
          cooldown: 0.8,
          onActive: (ctx, _attack, enemy) => {
            const side = enemy.x >= ctx.player.x ? -1 : 1;
            let targetX = ctx.player.x + side * 340;
            const minX = ARENA_LEFT + enemy.width * 0.5 + 60;
            const maxX = ARENA_RIGHT - enemy.width * 0.5 - 60;
            if (targetX < minX || targetX > maxX) targetX = ctx.player.x - side * 340;
            enemy.x = Math.min(maxX, Math.max(minX, targetX));
            enemy.facePlayer(ctx.player);
            ctx.onEnemyEvent?.('enemy:blink', { enemy, color: '#7dffa8' });
          },
        },
        context,
      );
      return;
    }

    // Illusion attack: creates a phantom slash that confuses the player
    if (this.blinkCooldown <= 0 && dist <= 220 && context.rng() < 0.25) {
      this.blinkCooldown = 5;
      this.beginAttack(
        {
          name: 'illusion_slash',
          telegraph: 'slash',
          windup: 0.25,
          active: 0.1,
          recover: 0.4,
          cooldown: 0.7,
          damage: 10,
          knockback: 200,
          hitstun: 0.18,
          hitbox: { type: 'front', range: 140, height: 100, offsetX: 66, offsetY: 55 },
          onStart: (ctx, _attack, enemy) => {
            ctx.onEnemyEvent?.('enemy:cast', { enemy, style: 'loki-illusion' });
          },
        },
        context,
      );
      return;
    }

    if (dist <= 185 && !(this.lastAttackName === 'slash' && context.rng() < 0.38)) {
      this.beginAttack(
        {
          name: 'slash',
          telegraph: 'slash',
          windup: 0.42,
          active: 0.16,
          recover: 0.5,
          cooldown: 0.72,
          damage: 13,
          knockback: 260,
          hitstun: 0.22,
          hitbox: { type: 'front', range: 158, height: 116, offsetX: 74, offsetY: 62 },
        },
        context,
      );
      return;
    }

    this.beginAttack(
      {
        name: 'bolt',
        telegraph: 'bolt',
        windup: 0.5,
        active: 0.05,
        recover: 0.45,
        cooldown: 0.82,
        onActive: (ctx, _attack, enemy) => {
          const origin = { x: enemy.x + enemy.facing * 42, y: enemy.y - 94 };
          const velocity = aimAt(origin, ctx.player, 440);
          ctx.spawnProjectile({
            owner: enemy,
            x: origin.x,
            y: origin.y,
            vx: velocity.vx,
            vy: velocity.vy,
            radius: 14,
            damage: 11,
            range: 960,
            life: 2.3,
            style: 'loki-bolt',
            color: '#8dff9f',
            glow: '#dcff7a',
            knockback: 220,
            hitstun: 0.2,
            sourceName: 'scepter bolt',
          });
          ctx.onEnemyEvent?.('enemy:cast', { enemy, style: 'loki-bolt' });
        },
      },
      context,
    );
  }
}
