import { Enemy } from './Enemy.js';
import { aimAt } from './helpers.js';

export class Ultron extends Enemy {
  constructor({ x = 1080 } = {}) {
    super({
      kind: 'ultron',
      name: 'Ultron',
      x,
      width: 86,
      height: 138,
      maxHp: 250,
      speed: 175,
      preferredRange: 220,
      boss: true,
      initialCooldown: 1.35,
    });
    this.defensiveMode = false;
    this.defensiveTimer = 0;
  }

  idleUpdate(dt, context) {
    // Enter defensive mode when low on health
    if (!this.defensiveMode && this.hp < this.maxHp * 0.4) {
      this.defensiveMode = true;
      this.defensiveTimer = 8;
      this.speed = this.speed * 0.7;
      this.preferredRange = this.preferredRange * 1.4;
    }
    if (this.defensiveMode) {
      this.defensiveTimer = Math.max(0, this.defensiveTimer - dt);
      if (this.defensiveTimer <= 0) {
        this.defensiveMode = false;
        this.speed = 175;
        this.preferredRange = 220;
      }
    }
    super.idleUpdate(dt, context);
  }

  chooseAttack(context) {
    const dist = Math.abs(context.player.x - this.x);

    // Defensive mode: deploy barrier drones and ranged plasma
    if (this.defensiveMode && dist > 180) {
      this.beginAttack(
        {
          name: 'barrage',
          telegraph: 'volley',
          windup: 0.5,
          active: 0.06,
          recover: 0.5,
          cooldown: 0.9,
          onActive: (ctx, _attack, enemy) => {
            const origin = { x: enemy.x + enemy.facing * 42, y: enemy.y - 94 };
            for (const spread of [-0.12, 0, 0.12]) {
              const velocity = aimAt(origin, ctx.player, 480, spread);
              ctx.spawnProjectile({
                owner: enemy,
                x: origin.x,
                y: origin.y,
                vx: velocity.vx,
                vy: velocity.vy,
                radius: 14,
                damage: 10,
                range: 960,
                life: 2.5,
                style: 'ultron-plasma',
                color: '#ff5b5b',
                glow: '#ffb86b',
                knockback: 200,
                hitstun: 0.16,
                sourceName: 'ultron barrier',
              });
            }
            ctx.onEnemyEvent?.('enemy:cast', { enemy, style: 'ultron-plasma' });
          },
        },
        context,
      );
      return;
    }

    if (dist <= 250 && (this.lastAttackName !== 'rush' || context.rng() < 0.35)) {
      this.beginAttack(
        {
          name: 'rush',
          telegraph: 'charge',
          windup: 0.45,
          active: 0.3,
          recover: 0.55,
          cooldown: 0.86,
          damage: 16,
          knockback: 330,
          hitstun: 0.25,
          hitbox: { type: 'front', range: 118, height: 108, offsetX: 36, offsetY: 60 },
          onActive: (ctx, attack, enemy) => {
            attack.data.dashDir = ctx.player.x >= enemy.x ? 1 : -1;
            enemy.facing = attack.data.dashDir;
            ctx.onEnemyEvent?.('enemy:dash', { enemy, color: '#ff5b5b' });
          },
          onUpdate: (dt, _ctx, attack, enemy) => {
            enemy.x += (attack.data.dashDir || enemy.facing) * 700 * dt;
            enemy.clampToArena();
          },
        },
        context,
      );
      return;
    }

    this.beginAttack(
      {
        name: 'plasma',
        telegraph: 'volley',
        windup: 0.45,
        active: 0.05,
        recover: 0.42,
        cooldown: 0.74,
        onActive: (ctx, _attack, enemy) => {
          const origin = { x: enemy.x + enemy.facing * 42, y: enemy.y - 94 };
          for (const spread of [-0.075, 0.075]) {
            const velocity = aimAt(origin, ctx.player, 500, spread);
            ctx.spawnProjectile({
              owner: enemy,
              x: origin.x,
              y: origin.y,
              vx: velocity.vx,
              vy: velocity.vy,
              radius: 14,
              damage: 11,
              range: 960,
              life: 2.5,
              style: 'ultron-plasma',
              color: '#ff5b5b',
              glow: '#ffb86b',
              knockback: 220,
              hitstun: 0.18,
              sourceName: 'ultron plasma',
            });
          }
          ctx.onEnemyEvent?.('enemy:cast', { enemy, style: 'ultron-plasma' });
        },
      },
      context,
    );
  }
}
