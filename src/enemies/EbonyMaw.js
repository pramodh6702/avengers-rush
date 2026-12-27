import { Enemy } from './Enemy.js';
import { aimAt } from './helpers.js';
import { ARENA_LEFT, ARENA_RIGHT, FLOOR_Y } from '../core/constants.js';

export class EbonyMaw extends Enemy {
  constructor({ x = 1120 } = {}) {
    super({
      kind: 'ebony-maw',
      name: 'Ebony Maw',
      x,
      y: FLOOR_Y,
      width: 74,
      height: 146,
      maxHp: 300,
      speed: 150,
      preferredRange: 300,
      boss: true,
      flying: true,
      hoverHeight: 38,
      initialCooldown: 1.45,
    });
    this.teleportCooldown = 0;
    this.attackIndex = 0;
    this.obstacles = [];
  }

  idleUpdate(dt, context) {
    this.teleportCooldown = Math.max(0, this.teleportCooldown - dt);
    const player = context.player;
    const dx = player.x - this.x;
    const dist = Math.abs(dx);
    this.facePlayer(player);

    // Update floating obstacles
    for (let i = this.obstacles.length - 1; i >= 0; i -= 1) {
      const obs = this.obstacles[i];
      obs.life -= dt;
      if (obs.life <= 0) {
        this.obstacles.splice(i, 1);
      }
    }

    if (dist < 190) {
      const away = dx >= 0 ? -1 : 1;
      this.x += away * this.speed * 1.2 * dt;
      this.clampToArena();
    } else if (dist > 360) {
      this.moveToward(player, dt, 320, this.speed);
    }

    this.cooldown = Math.max(0, this.cooldown - dt);
    if (this.cooldown <= 0) this.chooseAttack(context);
  }

  chooseAttack(context) {
    const dist = Math.abs(context.player.x - this.x);

    if (dist < 170 && this.teleportCooldown <= 0) {
      this.teleportCooldown = 4.5;
      this.beginAttack(
        {
          name: 'warp',
          telegraph: 'blink',
          windup: 0.3,
          active: 0.02,
          recover: 0.3,
          cooldown: 0.72,
          onActive: (ctx, _attack, enemy) => {
            const minX = ARENA_LEFT + enemy.width * 0.5 + 60;
            const maxX = ARENA_RIGHT - enemy.width * 0.5 - 60;
            let targetX = ctx.player.x + (enemy.x >= ctx.player.x ? -390 : 390);
            if (targetX < minX || targetX > maxX) targetX = ctx.player.x + (enemy.x >= ctx.player.x ? 390 : -390);
            enemy.x = Math.min(maxX, Math.max(minX, targetX));
            ctx.onEnemyEvent?.('enemy:blink', { enemy, color: '#b58cff' });
          },
        },
        context,
      );
      return;
    }

    // Floating obstacles: lingering telekinetic debris that damages on contact
    if (this.obstacles.length < 2 && this.cooldown <= 0 && context.rng() < 0.3) {
      this.beginAttack(
        {
          name: 'floating_debris',
          telegraph: 'orb',
          windup: 0.5,
          active: 0.05,
          recover: 0.4,
          cooldown: 1.0,
          onActive: (ctx, _attack, enemy) => {
            const obsX = ctx.player.x + (Math.random() - 0.5) * 200;
            const obsY = FLOOR_Y - 80 + Math.random() * 120;
            this.obstacles.push({
              x: obsX,
              y: obsY,
              life: 6,
              radius: 24,
              damage: 8,
              knockback: 240,
            });
            ctx.onEnemyEvent?.('enemy:cast', { enemy, style: 'maw-debris' });
          },
        },
        context,
      );
      return;
    }

    const cycle = this.attackIndex % 3;
    this.attackIndex += 1;

    if (cycle === 1) {
      this.beginAttack(
        {
          name: 'orb',
          telegraph: 'orb',
          windup: 0.68,
          active: 0.05,
          recover: 0.55,
          cooldown: 1.05,
          onActive: (ctx, _attack, enemy) => {
            const origin = { x: enemy.x + enemy.facing * 26, y: enemy.y - 96 };
            const velocity = aimAt(origin, ctx.player, 285);
            ctx.spawnProjectile({
              owner: enemy,
              x: origin.x,
              y: origin.y,
              vx: velocity.vx,
              vy: velocity.vy,
              radius: 18,
              damage: 15,
              range: 1100,
              life: 3.4,
              homing: 2.3,
              target: ctx.player,
              style: 'maw-orb',
              color: '#8e5cff',
              glow: '#dcc8ff',
              knockback: 260,
              hitstun: 0.25,
              sourceName: 'telekinesis orb',
            });
            ctx.onEnemyEvent?.('enemy:cast', { enemy, style: 'maw-orb' });
          },
        },
        context,
      );
      return;
    }

    this.beginAttack(
      {
        name: 'shard_volley',
        telegraph: 'volley',
        windup: 0.55,
        active: 0.05,
        recover: 0.5,
        cooldown: 0.84,
        onActive: (ctx, _attack, enemy) => {
          const origin = { x: enemy.x + enemy.facing * 26, y: enemy.y - 96 };
          for (const spread of [-0.16, 0, 0.16]) {
            const velocity = aimAt(origin, ctx.player, 410, spread);
            ctx.spawnProjectile({
              owner: enemy,
              x: origin.x,
              y: origin.y,
              vx: velocity.vx,
              vy: velocity.vy,
              radius: 12,
              damage: 10,
              range: 1050,
              life: 2.7,
              style: 'maw-shard',
              color: '#b58cff',
              glow: '#f0dcff',
              knockback: 180,
              hitstun: 0.16,
              sourceName: 'telekinetic shard',
            });
          }
          ctx.onEnemyEvent?.('enemy:cast', { enemy, style: 'maw-shard' });
        },
      },
      context,
    );
  }
}
