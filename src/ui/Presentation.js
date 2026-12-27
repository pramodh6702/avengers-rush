import { FLOOR_Y } from '../core/constants.js';
import { actionMeta, clamp01 } from '../utils/ui.js';

const ENEMY_COLORS = Object.freeze({
  loki: ['#7dffa6', '#f2d27a', '#ffffff'],
  ultron: ['#ff5b55', '#ffb86b', '#dfe8f5'],
  drone: ['#ff8a5c', '#ffe08a', '#ffffff'],
  'ebony-maw': ['#b58cff', '#f0dcff', '#6f46d8'],
  thanos: ['#c084fc', '#ffd166', '#f2e8ff'],
  'doctor-doom': ['#7dff8a', '#d8ffb8', '#ffffff'],
});

const CAST_COLORS = Object.freeze({
  'loki-bolt': '#8dffa8',
  'ultron-plasma': '#ff6a5c',
  'drone-bolt': '#ffb066',
  'maw-orb': '#b58cff',
  'maw-shard': '#d0b0ff',
  'doom-bolt': '#7dff8a',
});

function enemyCenter(enemy) {
  return { x: enemy.x, y: enemy.y - enemy.height * 0.55 };
}

/**
 * Sound-and-particle choreography for gameplay events. Presentation listens to
 * Game's event stream, never mutates gameplay state, and owns all timed visual
 * flourishes.
 */
export class Presentation {
  constructor({ game, events, particles, audio, renderer, toast = null }) {
    this.game = game;
    this.events = events;
    this.particles = particles;
    this.audio = audio;
    this.renderer = renderer;
    this.toast = toast ?? (() => {});
    this.delayed = [];
    this.bindings = [];
    this.lastNoEnergyToast = -10;
    this.lastHitSoundTime = 0;
  }

  bind() {
    const handlers = {
      'run:started': () => this.clear(),
      'encounter:spawned': (payload) => this.onEncounterSpawned(payload),
      'encounter:recovery': (payload) => this.onRecovery(payload),
      'stage:transition': (payload) => this.onStageTransition(payload),
      'player:attack': (payload) => this.onPlayerAttack(payload),
      'player:projectile-fired': (payload) => this.onPlayerProjectile(payload),
      'player:dodge': () => this.onPlayerDodge(),
      'player:jump': () => this.onPlayerJump(),
      'player:no-energy': () => this.onNoEnergy(),
      'player:blocked': (payload) => this.onPlayerBlocked(payload),
      'player:perfect-block': (payload) => this.onPerfectBlock(payload),
      'player:dodged': (payload) => this.onPlayerDodged(payload),
      'player:damaged': (payload) => this.onPlayerDamaged(payload),
      'adaptation:point': (payload) => this.onAdaptationPoint(payload),
      'enemy:damaged': (payload) => this.onEnemyDamaged(payload),
      'team:combo': (payload) => this.onTeamCombo(payload),
      'enemy:defeated': (payload) => this.onEnemyDefeated(payload),
      'enemy:cast': (payload) => this.onEnemyCast(payload),
      'enemy:blink': (payload) => this.onEnemyBlink(payload),
      'enemy:dash': (payload) => this.onEnemyDash(payload),
      'enemy:slam': (payload) => this.onEnemySlam(payload),
      'doom:beam-charge': (payload) => this.onDoomBeamCharge(payload),
      'doom:beam-fire': (payload) => this.onDoomBeamFire(payload),
      'doom:shield-hit': (payload) => this.onDoomShieldHit(payload),
      'doom:shield-restored': (payload) => this.onDoomShieldRestored(payload),
      'ai:attack': (payload) => this.onAiAttack(payload),
      'ai:defend': (payload) => this.onAiDefend(payload),
      'ai:interrupt': () => this.onAiInterrupt(),
      'ai:evade': () => this.onAiEvade(),
      'ai:intercept': (payload) => this.onAiIntercept(payload),
      'ai:combo-armed': () => this.onAiComboArmed(),
      'ai:combo-expired': () => this.onAiComboExpired(),
    };

    for (const [type, handler] of Object.entries(handlers)) {
      this.events.on(type, handler);
      this.bindings.push([type, handler]);
    }
  }

  unbind() {
    for (const [type, handler] of this.bindings) this.events.off(type, handler);
    this.bindings.length = 0;
  }

  clear() {
    this.particles.clear();
    this.delayed.length = 0;
  }

  schedule(delay, callback) {
    this.delayed.push({ delay: Math.max(0, delay), callback });
  }

  update(dt) {
    if (this.delayed.length === 0) return;
    for (let i = this.delayed.length - 1; i >= 0; i -= 1) {
      const task = this.delayed[i];
      task.delay -= dt;
      if (task.delay <= 0) {
        this.delayed.splice(i, 1);
        try {
          task.callback();
        } catch (error) {
          console.error('[Presentation] delayed effect failed', error);
        }
      }
    }
  }

  findDoom() {
    return this.game.enemies.find((enemy) => enemy.kind === 'doctor-doom' && enemy.alive) ?? null;
  }

  get colors() {
    return ENEMY_COLORS;
  }

  // -------------------------------------------------------------------------
  // Encounter lifecycle
  // -------------------------------------------------------------------------
  onEncounterSpawned({ encounter }) {
    this.clear();
    this.audio.setTheme(encounter?.theme ?? 'doom');
    const player = this.game.player;
    if (player) {
      this.particles.ring(player.x, player.y - 60, {
        radius: 12, endRadius: 92, color: encounter?.isDoom ? '#7dff8a' : '#ffd166', width: 4, life: 0.55,
      });
      for (let i = 0; i < 4; i += 1) {
        this.particles.ring(player.x, FLOOR_Y + 4, {
          radius: 10 + i * 12, endRadius: 90 + i * 22, color: encounter?.isDoom ? '#7dff8a' : '#ffd166',
          width: 2.5, life: 0.6, delay: i * 0.08,
        });
      }
    }
  }

  onRecovery({ healed, energy, encounter, fullRegeneration = false }) {
    const player = this.game.player;
    if (!player) return;
    if (fullRegeneration) {
      // Full regeneration visuals (Feature 1)
      this.particles.ring(player.x, player.y - 58, {
        radius: 20, endRadius: 140, color: '#59e37b', width: 8, life: 1.2,
      });
      this.particles.burst(player.x, player.y - 66, {
        count: 32, colors: ['#59e37b', '#b7ff7a', '#8dffa8', '#ffffff'],
        speed: [100, 400], size: [3, 7], life: [0.6, 1.2], glow: true,
      });
      this.particles.text(player.x, player.y - 140, 'FULL REGENERATION', {
        color: '#59e37b', size: 32, life: 1.5, vy: -50,
      });
      this.particles.text(player.x, player.y - 100, `+${healed} HP`, {
        color: '#8dffa8', size: 28, life: 1.2, vy: -40,
      });
      this.particles.text(player.x, player.y - 64, `+${energy} ENERGY`, {
        color: '#ffd166', size: 22, life: 1.1, vy: -62,
      });
      this.toast('Hero restored to full health', { tone: 'success', duration: 2500 });
    } else {
      this.particles.ring(player.x, player.y - 58, { radius: 16, endRadius: 100, color: '#59e37b', width: 5, life: 0.7 });
      this.particles.burst(player.x, player.y - 66, {
        count: 18, colors: ['#59e37b', '#b7ff7a', '#ffffff'], speed: [60, 230], size: [2, 5], life: [0.4, 0.9], glow: true,
      });
      if (healed > 0) this.particles.text(player.x, player.y - 132, `+${healed} HP`, { color: '#8dffa8', size: 24, life: 1.1 });
      this.particles.text(player.x, player.y - 102, `+${energy} ENERGY`, { color: '#ffd166', size: 20, life: 1.1, vy: -62 });
    }
    void encounter;
  }

  onStageTransition({ nextEncounter, regenerationDuration = 0 }) {
    this.audio.play('stageClear');
    const player = this.game.player;
    if (player) {
      this.particles.burst(player.x, player.y - 64, {
        count: 28, colors: ['#ffd166', '#ffffff', '#7de9ff', '#59e37b'],
        speed: [100, 380], size: [2, 6], life: [0.5, 1.0], glow: true, gravity: 260,
      });
      if (regenerationDuration > 0) {
        this.particles.text(player.x, player.y - 120, 'PREPARING FOR NEXT BATTLE', {
          color: '#ffd166', size: 24, life: regenerationDuration, vy: -30,
        });
      }
    }
    void nextEncounter;
  }

  // -------------------------------------------------------------------------
  // Player events
  // -------------------------------------------------------------------------
  onPlayerAttack({ spec, isSpecial, attackId, characterId }) {
    const player = this.game.player;
    if (!player) return;
    const facing = player.attack?.facing ?? player.facing;
    const startup = spec.startup ?? 0.1;

    if (isSpecial) {
      // Projectile specials (Unibeam, Vibranium Ricochet) play their own sound
      // when the projectile actually fires. Melee/AOE specials (Thunder Strike,
      // Thunderclap) play and burst at the moment the active frames begin.
      if (spec.kind === 'projectile') {
        if (characterId === 'iron-man') {
          this.schedule(startup * 0.85, () => {
            if (this.game.player?.attack?.id !== attackId) return;
            const px = this.game.player.x + facing * 46;
            const py = this.game.player.y - 78;
            this.particles.ring(px, py, { radius: 10, endRadius: 90, color: '#7de9ff', width: 6, life: 0.36 });
            this.particles.burst(px, py, {
              count: 14,
              colors: ['#7de9ff', '#ffffff'],
              speed: [120, 420],
              angle: facing > 0 ? [-0.5, 0.5] : [Math.PI - 0.5, Math.PI + 0.5],
              glow: true,
            });
          });
        } else if (characterId === 'captain-america') {
          this.schedule(startup * 0.85, () => {
            if (this.game.player?.attack?.id !== attackId) return;
            const px = this.game.player.x + facing * 46;
            const py = this.game.player.y - 78;
            this.particles.ring(px, py, { radius: 10, endRadius: 90, color: '#e8f2ff', width: 6, life: 0.36 });
            this.particles.burst(px, py, {
              count: 14,
              colors: ['#e8f2ff', '#ef3f3f'],
              speed: [120, 420],
              angle: facing > 0 ? [-0.5, 0.5] : [Math.PI - 0.5, Math.PI + 0.5],
              glow: true,
            });
          });
        }
      } else {
        this.schedule(startup * 0.78, () => {
          if (this.game.player?.attack?.id !== attackId) return;
          this.emitSpecialImpact(characterId, facing, spec);
        });
      }
      return;
    }

    // Basic strikes are immediately audible; projectiles (Repulsor Blast) play
    // when fired instead so the sound lines up with the visible bolt.
    if (spec.kind === 'melee' || spec.kind === 'aoe') {
      this.audio.play('playerAttack');
      this.schedule(startup * 0.72, () => {
        if (this.game.player?.attack?.id !== attackId) return;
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
        if (characterId === 'hulk') this.renderer.shake(2.5, 0.12);
      });
    }
  }

  emitSpecialImpact(characterId, facing, spec) {
    const player = this.game.player;
    if (!player) return;
    const attackName = spec.name ?? '';
    if (characterId === 'thor') {
      if (attackName === 'Thunder Strike') {
        this.audio.play('thunder');
        const cx = player.x + facing * (spec.offsetX ?? 112);
        const groundY = FLOOR_Y;
        for (let i = 0; i < 3; i += 1) {
          const startX = cx + (i - 1) * 38 + (Math.random() - 0.5) * 24;
          this.particles.lightning(startX, 40, cx + (i - 1) * 24, groundY - 6, {
            color: i === 1 ? '#ffffff' : '#9bdcff', width: i === 1 ? 8 : 5, life: 0.28, jaggedness: 32,
          });
        }
        this.particles.ring(cx, groundY, { radius: 18, endRadius: 180, color: '#9bdcff', width: 8, life: 0.48 });
        this.particles.ring(cx, groundY, { radius: 8, endRadius: 120, color: '#ffffff', width: 4, life: 0.34, delay: 0.05 });
        this.particles.burst(cx, groundY - 70, {
          count: 26, colors: ['#9bdcff', '#ffffff', '#fff2a8'], speed: [160, 560], angle: [-Math.PI * 0.85, -Math.PI * 0.15], glow: true, size: [2, 5], life: [0.3, 0.7],
        });
        this.renderer.shake(9, 0.3);
      } else if (attackName === 'Lightning Storm') {
        this.audio.play('thunder');
        const cx = player.x + facing * (spec.offsetX ?? 0);
        const groundY = FLOOR_Y;
        for (let i = 0; i < 5; i += 1) {
          const strikeX = cx + (i - 2) * 80 + (Math.random() - 0.5) * 40;
          this.particles.lightning(strikeX, 40, strikeX, groundY - 6, {
            color: '#9bdcff', width: 6, life: 0.3, jaggedness: 32,
          });
        }
        this.particles.ring(cx, groundY, { radius: 20, endRadius: 320, color: '#9bdcff', width: 10, life: 0.6 });
        this.particles.burst(cx, groundY - 60, {
          count: 40, colors: ['#9bdcff', '#ffffff', '#fff2a8'], speed: [200, 700], size: [3, 8], life: [0.4, 0.9], glow: true,
        });
        this.renderer.shake(12, 0.4);
      } else if (attackName === 'Hammer Throw') {
        this.audio.play('playerSpecial');
        const cx = player.x + facing * (spec.offsetX ?? 80);
        const cy = player.y - (spec.offsetY ?? 60);
        this.particles.ring(cx, cy, { radius: 12, endRadius: 100, color: '#ffd166', width: 6, life: 0.3 });
        this.particles.burst(cx, cy, {
          count: 20, colors: ['#ffd166', '#ffffff', '#9bdcff'], speed: [150, 500], size: [2, 6], life: [0.3, 0.7], glow: true,
        });
        this.renderer.shake(6, 0.2);
      }
    } else if (characterId === 'hulk') {
      if (attackName === 'Thunderclap') {
        this.audio.play('gammaClap');
        const cx = player.x + facing * (spec.offsetX ?? 0) * 0.4;
        const cy = player.y - (spec.offsetY ?? 80);
        this.particles.ring(cx, cy + 20, { radius: 24, endRadius: 230, color: '#b7ff7a', width: 11, life: 0.5 });
        this.particles.ring(cx, cy + 20, { radius: 12, endRadius: 150, color: '#ffffff', width: 5, life: 0.35, delay: 0.04 });
        this.particles.burst(cx, cy, {
          count: 32, colors: ['#b7ff7a', '#54bd53', '#ffffff', '#e6ffd0'], speed: [180, 620], size: [3, 7], life: [0.35, 0.8], glow: true,
        });
        this.renderer.shake(11, 0.34);
      } else if (attackName === 'Heavy Punch') {
        this.audio.play('heavyHit');
        const cx = player.x + facing * (spec.offsetX ?? 70);
        const cy = player.y - (spec.offsetY ?? 75);
        this.particles.ring(cx, cy, { radius: 16, endRadius: 140, color: '#b7ff7a', width: 12, life: 0.4 });
        this.particles.burst(cx, cy, {
          count: 24, colors: ['#b7ff7a', '#54bd53', '#ffffff'], speed: [160, 580], size: [3, 7], life: [0.35, 0.8], glow: true,
        });
        this.renderer.shake(10, 0.3);
      } else if (attackName === 'Hulk Ultimate') {
        this.audio.play('gammaClap');
        const cx = player.x + facing * (spec.offsetX ?? 0);
        const cy = player.y - (spec.offsetY ?? 85);
        this.particles.ring(cx, cy, { radius: 28, endRadius: 340, color: '#b7ff7a', width: 14, life: 0.7 });
        this.particles.burst(cx, cy, {
          count: 48, colors: ['#b7ff7a', '#54bd53', '#ffffff', '#e6ffd0'], speed: [220, 750], size: [4, 9], life: [0.45, 1.0], glow: true,
        });
        this.renderer.shake(14, 0.45);
      }
    } else if (characterId === 'captain-america') {
      if (attackName === 'Shield Bash') {
        this.audio.play('shieldThrow');
        const cx = player.x + facing * (spec.offsetX ?? 55);
        const cy = player.y - (spec.offsetY ?? 60);
        this.particles.ring(cx, cy, { radius: 14, endRadius: 120, color: '#e8f2ff', width: 8, life: 0.35 });
        this.particles.burst(cx, cy, {
          count: 20, colors: ['#e8f2ff', '#ef3f3f', '#ffffff'], speed: [140, 520], size: [3, 7], life: [0.35, 0.8], glow: true,
        });
        this.renderer.shake(8, 0.25);
      } else if (attackName === 'Shield Ultimate') {
        this.audio.play('shieldThrow');
        const cx = player.x + facing * (spec.offsetX ?? 0);
        const cy = player.y - (spec.offsetY ?? 70);
        this.particles.ring(cx, cy, { radius: 20, endRadius: 280, color: '#ef3f3f', width: 10, life: 0.55 });
        this.particles.burst(cx, cy, {
          count: 36, colors: ['#ef3f3f', '#e8f2ff', '#ffffff'], speed: [180, 650], size: [3, 8], life: [0.4, 0.9], glow: true,
        });
        this.renderer.shake(11, 0.35);
      }
    } else if (characterId === 'iron-man') {
      if (attackName === 'Missile Barrage') {
        this.audio.play('playerSpecial');
        const px = player.x + facing * 46;
        const py = player.y - 78;
        this.particles.ring(px, py, { radius: 10, endRadius: 100, color: '#ff6b6b', width: 6, life: 0.4 });
        this.particles.burst(px, py, {
          count: 20, colors: ['#ff6b6b', '#ff9ff3', '#ffffff'], speed: [140, 480], size: [3, 7], life: [0.35, 0.8], glow: true,
        });
        this.renderer.shake(6, 0.2);
      } else if (attackName === 'Aerial Attack') {
        this.audio.play('playerSpecial');
        const cx = player.x + facing * (spec.offsetX ?? 60);
        const cy = player.y - (spec.offsetY ?? 70);
        this.particles.ring(cx, cy, { radius: 16, endRadius: 130, color: '#7de9ff', width: 10, life: 0.4 });
        this.particles.burst(cx, cy, {
          count: 24, colors: ['#7de9ff', '#ffffff', '#ffc94a'], speed: [160, 560], size: [3, 8], life: [0.35, 0.85], glow: true,
        });
        this.renderer.shake(9, 0.3);
      }
    }
  }

  onPlayerProjectile({ projectile, characterId, isSpecial }) {
    const x = projectile.x;
    const y = projectile.y;
    const colors = projectile.style === 'repulsor'
      ? ['#7de9ff', '#ffffff']
      : projectile.style === 'shield'
        ? ['#ef3f3f', '#ffffff', '#e8f2ff']
        : projectile.style === 'missile'
          ? ['#ff6b6b', '#ff9ff3']
          : projectile.style === 'mjolnir'
            ? ['#ffd166', '#ffffff']
            : ['#7de9ff', '#ffffff'];
    const sound = projectile.style === 'unibeam' ? 'unibeam'
      : projectile.style === 'shield' ? 'shieldThrow'
      : projectile.style === 'missile' ? 'playerSpecial'
      : projectile.style === 'mjolnir' ? 'playerSpecial'
      : 'repulsor';
    this.audio.play(sound);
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
    if (isSpecial) this.renderer.shake(projectile.style === 'unibeam' ? 6 : projectile.style === 'missile' ? 5 : projectile.style === 'mjolnir' ? 5 : 3, 0.2);
    void characterId;
  }

  onPlayerDodge() {
    const player = this.game.player;
    if (!player) return;
    this.audio.play('dodge');
    this.particles.dust(player.x, FLOOR_Y, { count: 6, color: '#d7c8ae', direction: -player.dodgeDirection });
    this.particles.ring(player.x, player.y - 56, { radius: 26, endRadius: 66, color: '#c8ecff', width: 3, life: 0.24 });
  }

  onPlayerJump() {
    const player = this.game.player;
    if (!player) return;
    this.audio.play('jump');
    this.particles.dust(player.x, FLOOR_Y, { count: 5, color: '#d7c8ae' });
  }

  onNoEnergy() {
    const now = this.game.elapsed;
    if (now - this.lastNoEnergyToast < 0.8) return;
    this.lastNoEnergyToast = now;
    this.audio.play('deny');
    const player = this.game.player;
    if (player) {
      this.particles.text(player.x, player.y - player.height - 16, 'NO ENERGY', { color: '#ff9b8f', size: 17, life: 0.65, vy: -44 });
    }
  }

  onPlayerBlocked({ damage, x, y }) {
    this.audio.play('block');
    this.particles.ring(x, y, { radius: 8, endRadius: 52, color: '#bde9ff', width: 4, life: 0.24 });
    this.particles.burst(x, y, {
      count: 9, colors: ['#bde9ff', '#ffffff', '#ffd166'], speed: [80, 300], size: [2, 4], life: [0.2, 0.4], glow: true, gravity: 280,
    });
    if (damage > 0) this.particles.text(x, y - 28, `GUARD -${damage}`, { color: '#bde9ff', size: 17, life: 0.7, vy: -56 });
    this.renderer.shake(2.6, 0.12);
  }

  onPerfectBlock({ x, y, awarded }) {
    this.audio.play('perfectBlock');
    this.particles.ring(x, y, { radius: 10, endRadius: 116, color: '#ffe07a', width: 7, life: 0.42 });
    this.particles.ring(x, y, { radius: 6, endRadius: 72, color: '#ffffff', width: 3.5, life: 0.3, delay: 0.03 });
    this.particles.burst(x, y, {
      count: 22, colors: ['#ffe07a', '#ffffff', '#bde9ff'], speed: [120, 480], size: [2, 5], life: [0.3, 0.65], glow: true,
    });
    this.particles.text(x, y - 44, awarded ? 'PERFECT BLOCK!' : 'PERFECT BLOCK', { color: '#ffe07a', size: 22, life: 0.95, vy: -68 });
    this.renderer.shake(4.5, 0.18);
  }

  onPlayerDodged({ awarded, player, sourceX }) {
    this.audio.play(awarded ? 'perfectDodge' : 'dodge');
    if (!player) return;
    const dir = sourceX !== undefined && sourceX < player.x ? 1 : -1;
    this.particles.ring(player.x, player.y - 56, { radius: 22, endRadius: 84, color: awarded ? '#ffe07a' : '#c8ecff', width: 4, life: 0.32 });
    for (let i = 0; i < 4; i += 1) {
      this.particles.burst(player.x + dir * 20, player.y - 30 - i * 22, {
        count: 2, colors: ['#d6f2ff', '#ffffff'], speed: [60, 180], angle: [Math.PI / 2 - 0.45, Math.PI / 2 + 0.45], size: [1.5, 3], life: [0.18, 0.34], gravity: 60, glow: true,
      });
    }
    if (awarded) this.particles.text(player.x, player.y - player.height - 22, 'PERFECT DODGE!', { color: '#ffe07a', size: 21, life: 0.95, vy: -66 });
  }

  onPlayerDamaged({ damage, x, y, hp, player }) {
    this.audio.play('playerHurt');
    this.particles.burst(x, y, {
      count: 16, colors: ['#ff6b6b', '#ffd166', '#ffffff'], speed: [120, 430], size: [2, 6], life: [0.25, 0.55], gravity: 420, glow: true,
    });
    this.particles.ring(x, y, { radius: 12, endRadius: 66, color: '#ff6b6b', width: 5, life: 0.28 });
    this.particles.text(x, y - 46, `-${damage}`, { color: '#ff8b82', size: 26, life: 0.85, vy: -80 });
    this.renderer.shake(hp <= 0 ? 12 : 6, 0.22);
    void player;
  }

  onAdaptationPoint({ player, kind, points }) {
    if (!player) return;
    const label = kind === 'block' ? 'ADAPTATION +1' : 'ADAPTATION +1';
    this.particles.text(player.x, player.y - player.height - 58, label, {
      color: '#ffe07a', size: 20, life: 1.15, vy: -52,
    });
    this.particles.text(player.x, player.y - player.height - 36, 'Attack · Defense · Energy Up', {
      color: '#fff4cc', size: 13, life: 1.15, vy: -40, weight: 700,
    });
    this.particles.ring(player.x, player.y - 62, { radius: 20, endRadius: 110, color: '#ffe07a', width: 4, life: 0.6 });
    this.audio.play('adaptation');
    this.toast(`ADAPTATION POINT ${points} — attack, defense and energy recovery increased`, { tone: 'gold', duration: 2800 });
  }

  // -------------------------------------------------------------------------
  // Enemy & combat events
  // -------------------------------------------------------------------------
  onEnemyDamaged({ enemy, amount, isSpecial, combo, sourceName }) {
    if (combo) return;
    const colors = ENEMY_COLORS[enemy.kind] ?? ['#ffffff', '#ffd166'];
    const heavy = isSpecial || amount >= 28;
    this.audio.play(heavy ? 'heavyHit' : 'hit');
    const center = enemyCenter(enemy);
    this.particles.burst(center.x, center.y, {
      count: heavy ? 20 : 10,
      colors,
      speed: heavy ? [140, 500] : [90, 320],
      size: [2, heavy ? 6 : 4],
      life: [0.2, 0.5],
      glow: true,
      gravity: 320,
    });
    if (heavy) {
      this.particles.ring(center.x, center.y, { radius: 14, endRadius: 80, color: colors[0], width: 5, life: 0.3 });
      this.renderer.shake(4.5, 0.16);
    }
    this.particles.text(enemy.x + (Math.random() - 0.5) * 26, center.y - 26, `${amount}`, {
      color: heavy ? '#ffe07a' : '#ffffff',
      size: heavy ? 28 : 21,
      life: 0.8,
      vy: -74,
    });
    void sourceName;
  }

  onTeamCombo({ enemy, bonus, applied, killed }) {
    this.audio.play('teamCombo');
    const center = enemyCenter(enemy);
    this.particles.ring(center.x, center.y, { radius: 18, endRadius: 190, color: '#ffe07a', width: 10, life: 0.55 });
    this.particles.ring(center.x, center.y, { radius: 10, endRadius: 120, color: '#ffffff', width: 5, life: 0.38, delay: 0.04 });
    this.particles.ring(center.x, center.y, { radius: 6, endRadius: 76, color: '#5fe6ff', width: 4, life: 0.36, delay: 0.09 });
    this.particles.burst(center.x, center.y, {
      count: 34, colors: ['#ffe07a', '#5fe6ff', '#ffffff', '#59e37b'], speed: [180, 640], size: [2, 7], life: [0.35, 0.85], glow: true, gravity: 240,
    });
    this.particles.lightning(center.x - 60, center.y - 110, center.x, center.y, { color: '#ffe07a', width: 5, life: 0.25 });
    this.particles.lightning(center.x + 64, center.y - 98, center.x, center.y, { color: '#5fe6ff', width: 5, life: 0.25 });
    this.particles.text(center.x, center.y - 66, `TEAM COMBO +${bonus}`, { color: '#ffe07a', size: 29, life: 1.2, vy: -64 });
    this.particles.text(center.x, center.y - 28, `${applied} DAMAGE${killed ? ' — FINISH!' : ''}`, { color: '#ffffff', size: 20, life: 1.15, vy: -52 });
    this.renderer.shake(10, 0.32);
    this.toast(`TEAM COMBO! +${bonus} bonus damage`, { tone: 'gold', duration: 2500 });
  }

  onEnemyDefeated({ enemy }) {
    this.audio.play('enemyDefeat');
    const colors = ENEMY_COLORS[enemy.kind] ?? ['#ffffff', '#ffd166', '#ff7a6b'];
    const center = enemyCenter(enemy);
    this.particles.ring(center.x, center.y, {
      radius: 24, endRadius: enemy.boss ? 230 : 120, color: colors[0], width: enemy.boss ? 10 : 6, life: 0.55,
    });
    this.particles.ring(center.x, FLOOR_Y, {
      radius: 16, endRadius: enemy.boss ? 250 : 110, color: '#ffffff', width: 4, life: 0.5, delay: 0.06,
    });
    this.particles.burst(center.x, center.y, {
      count: enemy.boss ? 46 : 22,
      colors,
      speed: enemy.boss ? [180, 680] : [120, 420],
      size: [2, enemy.boss ? 8 : 5],
      life: [0.4, 1.0],
      glow: true,
      gravity: 300,
    });
    this.renderer.shake(enemy.boss ? 12 : 5, enemy.boss ? 0.36 : 0.2);
    if (enemy.boss) {
      this.particles.text(center.x, center.y - 54, `${enemy.name.toUpperCase()} DEFEATED`, {
        color: '#ffe07a', size: 28, life: 1.4, vy: -42,
      });
    }
  }

  onEnemyCast({ enemy, style }) {
    this.audio.play('enemyCast');
    const color = CAST_COLORS[style] ?? '#ff9b6b';
    const origin = this.getCastOrigin(enemy);
    this.particles.ring(origin.x, origin.y, { radius: 8, endRadius: 44, color, width: 4, life: 0.26 });
    this.particles.burst(origin.x, origin.y, {
      count: 8, colors: [color, '#ffffff'], speed: [80, 260], size: [2, 4], life: [0.18, 0.38], glow: true, gravity: 40,
    });
  }

  getCastOrigin(enemy) {
    if (enemy.kind === 'drone') return { x: enemy.x, y: enemy.y - 27 };
    if (enemy.kind === 'ebony-maw') return { x: enemy.x + enemy.facing * 26, y: enemy.y - 96 };
    return { x: enemy.x + enemy.facing * 42, y: enemy.y - 94 };
  }

  onEnemyBlink({ enemy, color }) {
    const x = enemy.x;
    const y = enemy.y - enemy.height * 0.55;
    this.particles.ring(x, y, { radius: 20, endRadius: 104, color: color ?? '#b58cff', width: 6, life: 0.38 });
    this.particles.ring(x, y, { radius: 8, endRadius: 64, color: '#ffffff', width: 3, life: 0.3, delay: 0.03 });
    this.particles.burst(x, y, {
      count: 16, colors: [color ?? '#b58cff', '#ffffff'], speed: [100, 380], size: [2, 5], life: [0.25, 0.55], glow: true, gravity: 40,
    });
    this.audio.play('dodge');
  }

  onEnemyDash({ enemy, color }) {
    this.audio.play('enemyDash');
    this.particles.dust(enemy.x, FLOOR_Y, { count: 10, color: '#d7c8ae', direction: -enemy.facing });
    this.particles.ring(enemy.x, FLOOR_Y, { radius: 20, endRadius: 92, color: color ?? '#ff7566', width: 4, life: 0.3 });
    this.renderer.shake(5, 0.2);
  }

  onEnemySlam({ x, color }) {
    this.audio.play('enemySlam');
    const cx = x ?? this.game.player?.x ?? 640;
    this.particles.ring(cx, FLOOR_Y, { radius: 16, endRadius: 150, color: color ?? '#ffac6b', width: 8, life: 0.46 });
    this.particles.ring(cx, FLOOR_Y, { radius: 8, endRadius: 96, color: '#ffffff', width: 3.5, life: 0.34, delay: 0.04 });
    this.particles.dust(cx, FLOOR_Y, { count: 16, color: '#d9c8a5' });
    this.particles.burst(cx, FLOOR_Y - 8, {
      count: 16, colors: [color ?? '#ffac6b', '#ffffff', '#d9c8a5'], speed: [140, 460], angle: [-Math.PI * 0.9, -Math.PI * 0.1], size: [2, 6], life: [0.28, 0.62], gravity: 620,
    });
    this.renderer.shake(8, 0.28);
  }

  onDoomBeamCharge({ enemy }) {
    this.audio.play('enemyCast');
    const origin = { x: enemy.x + enemy.facing * 40, y: enemy.y - 96 };
    this.particles.ring(origin.x, origin.y, { radius: 8, endRadius: 74, color: '#7dff8a', width: 5, life: 0.6 });
    this.particles.text(enemy.x, enemy.y - enemy.height - 40, 'BEAM CHARGING', { color: '#9bff9b', size: 17, life: 0.8, vy: -32 });
    this.toast('DOCTOR DOOM IS CHARGING HIS BEAM — guard, dodge, or jump clear!', { tone: 'danger', duration: 2200 });
  }

  onDoomBeamFire({ enemy }) {
    this.audio.play('heavyHit');
    const origin = { x: enemy.x + enemy.facing * 42, y: enemy.y - 96 };
    this.particles.burst(origin.x, origin.y, {
      count: 20, colors: ['#7dff8a', '#ffffff', '#d8ffb8'], speed: [160, 560], angle: enemy.facing > 0 ? [-0.55, 0.55] : [Math.PI - 0.55, Math.PI + 0.55], glow: true, size: [2, 6], life: [0.25, 0.55],
    });
    this.renderer.shake(8, 0.3);
  }

  onDoomShieldHit({ x, y }) {
    this.audio.play('shieldPing');
    this.particles.ring(x, y, { radius: 10, endRadius: 48, color: '#8dffc0', width: 3.5, life: 0.24 });
    this.particles.burst(x, y, {
      count: 7, colors: ['#8dffc0', '#e0fff0', '#ffffff'], speed: [80, 260], size: [1.5, 3.5], life: [0.2, 0.4], glow: true, gravity: 120,
    });
    this.particles.text(x, y - 26, 'SHIELDED', { color: '#a9ffd2', size: 15, life: 0.55, vy: -46 });
  }

  onDoomShieldRestored({ enemy }) {
    this.audio.play('shieldRestore');
    const cx = enemy.x;
    const cy = enemy.y - 84;
    this.particles.ring(cx, cy, { radius: 84, endRadius: 24, color: '#8dffc0', width: 7, life: 0.45 });
    this.particles.ring(cx, cy, { radius: 96, endRadius: 40, color: '#ffffff', width: 3, life: 0.35, delay: 0.04 });
    this.particles.text(cx, enemy.y - enemy.height - 34, 'SHIELD RESTORED', { color: '#a9ffd2', size: 22, life: 1.1, vy: -46 });
    this.toast('SHIELD RESTORED — A.R.C. must interrupt Doctor Doom again', { tone: 'warning', duration: 2800 });
  }

  // -------------------------------------------------------------------------
  // A.R.C. companion events
  // -------------------------------------------------------------------------
  companionPos() {
    const companion = this.game.companion;
    if (companion) return { x: companion.x, y: companion.y };
    const player = this.game.player;
    return { x: (player?.x ?? 400) - 80, y: FLOOR_Y - 138 };
  }

  onAiAttack({ suppressed }) {
    const companion = this.companionPos();
    const doom = this.findDoom();
    this.audio.play('aiPulse');
    if (!doom) return;
    const target = { x: doom.x, y: doom.centerY - 12 };
    this.particles.ring(companion.x, companion.y, { radius: 10, endRadius: 46, color: '#5fe6ff', width: 4, life: 0.26 });
    for (let i = 0; i < 2; i += 1) {
      this.particles.lightning(
        companion.x + (i === 0 ? -8 : 8), companion.y - 6, target.x + (i === 0 ? -14 : 14), target.y,
        { color: i === 0 ? '#5fe6ff' : '#bff6ff', width: 4, life: 0.24, jaggedness: 22 },
      );
    }
    this.particles.burst(target.x, target.y, {
      count: 12, colors: ['#5fe6ff', '#ffffff', '#ffd166'], speed: [80, 300], size: [2, 4], life: [0.2, 0.45], glow: true, gravity: 200,
    });
    if (suppressed) {
      this.particles.text(doom.x, doom.centerY - 62, 'WIND-UP SUPPRESSED', { color: '#8fefff', size: 18, life: 0.9, vy: -52 });
    }
    this.renderer.shake(2, 0.12);
  }

  onAiDefend() {
    const companion = this.companionPos();
    const player = this.game.player;
    this.audio.play('aiPulse');
    this.particles.ring(companion.x, companion.y, { radius: 30, endRadius: 96, color: '#5fe6ff', width: 5, life: 0.5 });
    if (player) {
      this.particles.ring(player.x, player.y - 62, { radius: 24, endRadius: 110, color: '#5fe6ff', width: 4, life: 0.55 });
      this.particles.burst(player.x, player.y - 62, {
        count: 14, colors: ['#5fe6ff', '#c9f6ff', '#ffffff'], speed: [40, 190], size: [2, 4], life: [0.35, 0.75], glow: true, gravity: 20,
      });
      this.particles.text(player.x, player.y - player.height - 20, 'A.R.C. DEFEND', { color: '#a9efff', size: 18, life: 1.0, vy: -48 });
    }
    this.toast('A.R.C. chose DEFEND — incoming damage is reduced for a moment', { tone: 'cyan', duration: 2200 });
  }

  onAiInterrupt() {
    const doom = this.findDoom();
    const companion = this.companionPos();
    this.audio.play('shieldBreak');
    if (doom) {
      const cx = doom.x;
      const cy = doom.y - 84;
      this.particles.ring(cx, cy, { radius: 18, endRadius: 250, color: '#ffe07a', width: 12, life: 0.62 });
      this.particles.ring(cx, cy, { radius: 26, endRadius: 190, color: '#5fe6ff', width: 7, life: 0.52, delay: 0.04 });
      this.particles.ring(cx, cy, { radius: 12, endRadius: 140, color: '#ffffff', width: 4, life: 0.4, delay: 0.08 });
      for (let i = 0; i < 6; i += 1) {
        const a = (i / 6) * Math.PI * 2 + Math.random() * 0.4;
        const sx = cx + Math.cos(a) * 84;
        const sy = cy + Math.sin(a) * 84;
        this.particles.burst(sx, sy, {
          count: 10, colors: ['#8dffc0', '#ffe07a', '#ffffff', '#5fe6ff'], speed: [160, 520], size: [2, 6], life: [0.35, 0.8], glow: true, gravity: 360,
        });
      }
      this.particles.lightning(companion.x, companion.y, cx, cy, { color: '#ffe07a', width: 7, life: 0.3, jaggedness: 30 });
      this.particles.lightning(companion.x + 12, companion.y - 10, cx + 20, cy - 10, { color: '#ffffff', width: 3.5, life: 0.3, jaggedness: 26 });
      this.particles.text(cx, cy - 96, 'SHIELD INTERRUPTED!', { color: '#ffe07a', size: 32, life: 1.5, vy: -44 });
      this.particles.text(cx, cy - 62, 'STRIKE DOOM NOW', { color: '#ffffff', size: 23, life: 1.5, vy: -38 });
      this.renderer.shake(14, 0.42);
    }
    this.toast('A.R.C. independently chose INTERRUPT — the shield is down! Attack Doctor Doom now!', { tone: 'gold', duration: 3600, priority: true });
  }

  onAiEvade() {
    const companion = this.companionPos();
    this.audio.play('dodge');
    this.particles.ring(companion.x, companion.y, { radius: 14, endRadius: 82, color: '#b58cff', width: 4.5, life: 0.38 });
    this.particles.burst(companion.x, companion.y, {
      count: 12, colors: ['#b58cff', '#e6d6ff', '#ffffff'], speed: [80, 280], size: [2, 4], life: [0.22, 0.5], glow: true, gravity: 40,
    });
    this.toast('A.R.C. chose EVADE — projectiles near the team will be intercepted', { tone: 'violet', duration: 2000 });
  }

  onAiIntercept({ x, y, color }) {
    this.audio.play('aiIntercept');
    this.particles.ring(x, y, { radius: 8, endRadius: 54, color: color ?? '#b58cff', width: 4, life: 0.28 });
    this.particles.burst(x, y, {
      count: 10, colors: [color ?? '#b58cff', '#ffffff'], speed: [90, 320], size: [2, 4], life: [0.2, 0.42], glow: true, gravity: 120,
    });
    this.particles.text(x, y - 22, 'INTERCEPTED', { color: '#c8b0ff', size: 15, life: 0.65, vy: -46 });
  }

  onAiComboArmed() {
    const companion = this.companionPos();
    const doom = this.findDoom();
    this.audio.play('comboReady');
    this.particles.ring(companion.x, companion.y, { radius: 16, endRadius: 74, color: '#ffe07a', width: 5, life: 0.42 });
    if (doom) {
      this.particles.ring(doom.x, doom.centerY, { radius: 20, endRadius: 128, color: '#ffe07a', width: 5, life: 0.5, delay: 0.05 });
      this.particles.lightning(companion.x, companion.y, doom.x, doom.centerY, { color: '#ffe07a', width: 3.5, life: 0.3, jaggedness: 22 });
      this.particles.text(doom.x, doom.y - doom.height - 48, 'COMBO ARMED', { color: '#ffe07a', size: 20, life: 1.0, vy: -38 });
    }
    this.toast('A.R.C. chose TEAM_COMBO — land a hit on vulnerable Doctor Doom for bonus damage!', { tone: 'gold', duration: 2600 });
  }

  onAiComboExpired() {
    const companion = this.companionPos();
    this.particles.text(companion.x, companion.y - 38, 'COMBO EXPIRED', { color: '#aab4c8', size: 14, life: 0.8, vy: -36 });
  }
}

export { clamp01, actionMeta };
