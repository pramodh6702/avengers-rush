import { FLOOR_Y } from '../core/constants.js';
import { ParticleSystem } from '../systems/ParticleSystem.js';

/**
 * Presentation-only feedback for the solo Phase 2 session. It listens to
 * TrainingSession player events and triggers the same procedural particles and
 * synthesized sounds the full game uses, without owning any gameplay state.
 */
export class PlayerFeedback {
  constructor({ session, audio = null, particles = new ParticleSystem() } = {}) {
    if (!session || !session.player) {
      throw new TypeError('PlayerFeedback requires an active TrainingSession');
    }
    this.session = session;
    this.audio = audio;
    this.particles = particles;
    this.delayed = [];
    this.lastNoEnergyAt = -10;
  }

  reset() {
    this.particles.clear();
    this.delayed.length = 0;
    this.lastNoEnergyAt = -10;
  }

  schedule(delay, callback) {
    this.delayed.push({ delay: Math.max(0, delay), callback });
  }

  handleEvent(type, payload = {}) {
    switch (type) {
      case 'player:attack':
        this.onAttack(payload);
        break;
      case 'player:projectile-fired':
        this.onProjectileFired(payload);
        break;
      case 'player:dodge':
        this.onDodge();
        break;
      case 'player:jump':
        this.onJump();
        break;
      case 'player:no-energy':
        this.onNoEnergy();
        break;
      default:
        break;
    }
  }

  update(dt) {
    const step = Math.min(Math.max(Number(dt) || 0, 0), 0.05);
    for (let i = this.delayed.length - 1; i >= 0; i -= 1) {
      const task = this.delayed[i];
      task.delay -= step;
      if (task.delay <= 0) {
        this.delayed.splice(i, 1);
        try {
          task.callback();
        } catch (error) {
          console.error('[PlayerFeedback] delayed effect failed', error);
        }
      }
    }
    this.particles.update(step);
  }

  draw(ctx, cameraX, { reduceMotion = false } = {}) {
    this.particles.draw(ctx, cameraX, { reduceMotion });
  }

  onAttack({ spec, isSpecial, attackId, characterId }) {
    const player = this.session.player;
    if (!player) return;
    const facing = player.attack?.facing ?? player.facing;
    const startup = spec.startup ?? 0.1;

    if (isSpecial) {
      // Projectile specials play their sound/burst when the projectile fires.
      if (spec.kind !== 'projectile') {
        this.schedule(startup * 0.78, () => {
          if (this.session.player?.attack?.id !== attackId) return;
          this.emitSpecialImpact(characterId, facing, spec);
        });
      }
      return;
    }

    if (spec.kind === 'melee' || spec.kind === 'aoe') {
      this.audio?.play('playerAttack');
      this.schedule(startup * 0.72, () => {
        if (this.session.player?.attack?.id !== attackId) return;
        const x = player.x + facing * (spec.offsetX ?? 56) * 0.9;
        const y = player.y - (spec.offsetY ?? 62);
        const palette = characterId === 'thor' ? '#9bdcff' : characterId === 'hulk' ? '#b7ff7a' : '#e8f2ff';
        this.particles.slash(x, y, {
          facing,
          radius: (spec.range ?? 120) * 0.66,
          startAngle: -1.15,
          endAngle: 0.9,
          color: palette,
          width: characterId === 'hulk' ? 18 : 12,
          life: 0.2,
        });
      });
    }
  }

  emitSpecialImpact(characterId, facing, spec) {
    const player = this.session.player;
    if (!player) return;
    if (characterId === 'thor') {
      this.audio?.play('thunder');
      const cx = player.x + facing * (spec.offsetX ?? 112);
      const groundY = FLOOR_Y;
      for (let i = 0; i < 3; i += 1) {
        const startX = cx + (i - 1) * 38 + (Math.random() - 0.5) * 24;
        this.particles.lightning(startX, 40, cx + (i - 1) * 24, groundY - 6, {
          color: i === 1 ? '#ffffff' : '#9bdcff',
          width: i === 1 ? 8 : 5,
          life: 0.28,
          jaggedness: 32,
        });
      }
      this.particles.ring(cx, groundY, { radius: 18, endRadius: 180, color: '#9bdcff', width: 8, life: 0.48 });
      this.particles.ring(cx, groundY, { radius: 8, endRadius: 120, color: '#ffffff', width: 4, life: 0.34, delay: 0.05 });
      this.particles.burst(cx, groundY - 70, {
        count: 26,
        colors: ['#9bdcff', '#ffffff', '#fff2a8'],
        speed: [160, 560],
        angle: [-Math.PI * 0.85, -Math.PI * 0.15],
        glow: true,
        size: [2, 5],
        life: [0.3, 0.7],
      });
    } else if (characterId === 'hulk') {
      this.audio?.play('gammaClap');
      const cx = player.x + facing * (spec.offsetX ?? 0) * 0.4;
      const cy = player.y - (spec.offsetY ?? 80);
      this.particles.ring(cx, cy + 20, { radius: 24, endRadius: 230, color: '#b7ff7a', width: 11, life: 0.5 });
      this.particles.ring(cx, cy + 20, { radius: 12, endRadius: 150, color: '#ffffff', width: 5, life: 0.35, delay: 0.04 });
      this.particles.burst(cx, cy, {
        count: 32,
        colors: ['#b7ff7a', '#54bd53', '#ffffff', '#e6ffd0'],
        speed: [180, 620],
        size: [3, 7],
        life: [0.35, 0.8],
        glow: true,
      });
    }
  }

  onProjectileFired({ projectile, isSpecial }) {
    const x = projectile.x;
    const y = projectile.y;
    const colors = projectile.style === 'shield'
      ? ['#ef3f3f', '#ffffff', '#e8f2ff']
      : ['#7de9ff', '#ffffff'];
    this.audio?.play(
      projectile.style === 'unibeam' ? 'unibeam' : projectile.style === 'shield' ? 'shieldThrow' : 'repulsor',
    );
    this.particles.burst(x, y, {
      count: isSpecial ? 18 : 7,
      colors,
      speed: isSpecial ? [140, 520] : [80, 260],
      angle: projectile.vx >= 0 ? [-0.52, 0.52] : [Math.PI - 0.52, Math.PI + 0.52],
      size: [2, isSpecial ? 6 : 4],
      life: [0.18, 0.42],
      glow: true,
      gravity: 60,
    });
  }

  onDodge() {
    const player = this.session.player;
    if (!player) return;
    this.audio?.play('dodge');
    this.particles.dust(player.x, FLOOR_Y, { count: 6, color: '#d7c8ae', direction: -player.dodgeDirection });
    this.particles.ring(player.x, player.y - 56, { radius: 26, endRadius: 66, color: '#c8ecff', width: 3, life: 0.24 });
  }

  onJump() {
    const player = this.session.player;
    if (!player) return;
    this.audio?.play('jump');
    this.particles.dust(player.x, FLOOR_Y, { count: 5, color: '#d7c8ae' });
  }

  onNoEnergy() {
    const now = this.session.elapsed;
    if (now - this.lastNoEnergyAt < 0.8) return;
    this.lastNoEnergyAt = now;
    this.audio?.play('deny');
  }
}
