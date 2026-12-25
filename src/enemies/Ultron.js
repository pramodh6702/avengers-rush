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
  }

  chooseAttack(context) {
    const dist = Math.abs(context.player.x - this.x);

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
