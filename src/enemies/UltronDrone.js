import { Enemy } from './Enemy.js';
import { aimAt } from './helpers.js';
import { ARENA_LEFT, ARENA_RIGHT, FLOOR_Y } from '../core/constants.js';
import { clamp } from '../utils/math.js';

export class UltronDrone extends Enemy {
  constructor({ x = 850, orbitSign = 1, phase = 0 } = {}) {
    super({
      kind: 'drone',
      name: 'Ultron Drone',
      displayName: 'Ultron Drone',
      x,
      y: FLOOR_Y,
      width: 58,
      height: 44,
      maxHp: 55,
      speed: 140,
      preferredRange: 260,
      boss: false,
      superArmor: false,
      flying: true,
      hoverHeight: 112,
      initialCooldown: 1.8 + (phase % 1) * 0.7,
    });
    this.orbitSign = orbitSign;
    this.orbitPhase = phase;
  }

  idleUpdate(dt, context) {
    const player = context.player;
    this.facing = player.x >= this.x ? 1 : -1;

    const targetX = clamp(
      player.x + this.orbitSign * 250 + Math.sin(this.age * 1.15 + this.orbitPhase) * 42,
      ARENA_LEFT + 90,
      ARENA_RIGHT - 90,
    );
    const dx = targetX - this.x;
    if (Math.abs(dx) > 6) {
      this.x += Math.sign(dx) * Math.min(Math.abs(dx), 145 * dt);
      this.x = clamp(this.x, ARENA_LEFT + this.width * 0.5, ARENA_RIGHT - this.width * 0.5);
    }

    this.cooldown = Math.max(0, this.cooldown - dt);
    if (this.cooldown <= 0) this.chooseAttack(context);
  }

  chooseAttack(context) {
    const cooldown = 2.1 + context.rng() * 0.55;
    this.beginAttack(
      {
        name: 'drone_bolt',
        telegraph: 'bolt',
        windup: 0.42,
        active: 0.04,
        recover: 0.35,
        cooldown,
        onActive: (ctx, _attack, enemy) => {
          const origin = { x: enemy.x, y: enemy.y + 4 };
          const velocity = aimAt(origin, ctx.player, 370);
          ctx.spawnProjectile({
            owner: enemy,
            x: origin.x,
            y: origin.y,
            vx: velocity.vx,
            vy: velocity.vy,
            radius: 9,
            damage: 8,
            range: 960,
            life: 2.6,
            style: 'drone-bolt',
            color: '#ff8a5c',
            glow: '#ffe08a',
            knockback: 170,
            hitstun: 0.15,
            sourceName: 'drone blaster',
          });
          ctx.onEnemyEvent?.('enemy:cast', { enemy, style: 'drone-bolt' });
        },
      },
      context,
    );
  }
}
