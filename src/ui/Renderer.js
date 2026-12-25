import { VIEW_HEIGHT, VIEW_WIDTH, WORLD_WIDTH } from '../core/constants.js';
import { clamp, lerp } from '../utils/math.js';
import { computeCameraTarget } from '../utils/ui.js';
import { drawBackground, drawFloor, drawForeground } from './backgrounds.js';
import { drawEnemy } from './enemyArt.js';
import { drawPlayer } from './heroArt.js';
import { drawCompanion } from './companionArt.js';
import { drawProjectile } from './projectileArt.js';
import { drawEnemyAttackFx, drawEnemyTelegraph, drawWorldStatus } from './telegraphArt.js';

/**
 * Canvas presentation layer. It only reads the public Game state snapshot and
 * particle system; it never mutates gameplay data. Logical resolution is fixed
 * at 1280x720 while the backing store accounts for CSS size and devicePixelRatio.
 */
export class Renderer {
  constructor(canvas, { reduceMotion = false } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    if (!this.ctx) throw new Error('Canvas 2D context is unavailable in this browser');
    this.reduceMotion = reduceMotion;
    this.time = 0;
    this.cameraX = 0;
    this.cameraInitialized = false;
    this.theme = 'doom';
    this.pixelScale = 1;
    this.shakeMagnitude = 0;
    this.shakeTimer = 0;
    this.shakeDuration = 0.2;
    this.lastGame = null;

    this.resize = this.resize.bind(this);
    globalThis.addEventListener?.('resize', this.resize);
    this.resize();
  }

  destroy() {
    globalThis.removeEventListener?.('resize', this.resize);
  }

  resize() {
    const dpr = Math.min(3, Math.max(1, globalThis.devicePixelRatio || 1));
    let cssScale = 1;
    try {
      const rect = this.canvas.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const displayedWidth = Math.min(rect.width, rect.height * (VIEW_WIDTH / VIEW_HEIGHT));
        cssScale = displayedWidth / VIEW_WIDTH;
      }
    } catch {
      cssScale = 1;
    }
    const scale = clamp(Math.max(1, cssScale * dpr), 1, 3);
    const width = Math.round(VIEW_WIDTH * scale);
    const height = Math.round(VIEW_HEIGHT * scale);
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    this.pixelScale = scale;
    this.ctx.setTransform(scale, 0, 0, scale, 0, 0);
    this.ctx.imageSmoothingEnabled = true;
  }

  resetCamera() {
    this.cameraInitialized = false;
    this.cameraX = 0;
  }

  shake(magnitude = 7, duration = 0.2) {
    if (this.reduceMotion) return;
    if (magnitude >= this.shakeMagnitude * (this.shakeTimer > 0 ? 1 : 0)) {
      this.shakeMagnitude = magnitude;
      this.shakeTimer = duration;
      this.shakeDuration = duration;
    }
  }

  /** Ambient background renderer for menus and character select. */
  renderAttract(theme = 'doom', dt = 1 / 60) {
    const ctx = this.ctx;
    this.time += this.reduceMotion ? 0 : Math.min(dt, 0.05);
    this.theme = theme;
    const cameraX = 350 + Math.sin(this.time * 0.085) * 190;
    ctx.save();
    ctx.setTransform(this.pixelScale, 0, 0, this.pixelScale, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.filter = 'none';
    ctx.fillStyle = '#04060d';
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    drawBackground(ctx, theme, cameraX, this.time);
    drawFloor(ctx, theme, cameraX, this.time);
    drawForeground(ctx, theme, cameraX, this.time, { reduceMotion: this.reduceMotion });
    ctx.restore();
  }

  /** Renders the active or most recent match scene. */
  render(game, particles = null, dt = 1 / 60) {
    if (!game) return;
    this.lastGame = game;
    const step = Math.min(Math.max(dt, 0), 0.05);
    const advance = game.state === 'playing';
    if (advance) this.time += this.reduceMotion ? step * 0.35 : step;
    const theme = game.currentEncounter?.theme ?? 'doom';
    this.theme = theme;

    // Camera follows the player and the closest target.
    const target = computeCameraTarget(game.player, game.enemies, VIEW_WIDTH, WORLD_WIDTH);
    if (!this.cameraInitialized) {
      this.cameraX = target;
      this.cameraInitialized = true;
    } else if (advance) {
      const blend = this.reduceMotion ? 1 : 1 - Math.exp(-5.2 * step);
      this.cameraX = lerp(this.cameraX, target, blend);
    }
    this.cameraX = clamp(this.cameraX, 0, WORLD_WIDTH - VIEW_WIDTH);

    // Decay screen shake.
    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeTimer > 0) {
      if (advance) this.shakeTimer = Math.max(0, this.shakeTimer - step);
      const ratio = this.shakeDuration > 0 ? this.shakeTimer / this.shakeDuration : 0;
      const amp = this.shakeMagnitude * ratio;
      shakeX = Math.sin(this.time * 113) * amp;
      shakeY = Math.cos(this.time * 97) * amp * 0.7;
      if (this.shakeTimer === 0) this.shakeMagnitude = 0;
    }

    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(this.pixelScale, 0, 0, this.pixelScale, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.filter = 'none';
    ctx.fillStyle = '#04060d';
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);

    ctx.save();
    ctx.translate(shakeX, shakeY);
    drawBackground(ctx, theme, this.cameraX, this.time);
    drawFloor(ctx, theme, this.cameraX, this.time);

    ctx.save();
    ctx.translate(-this.cameraX, 0);

    // Ground telegraphs first so characters stand above them.
    if (game.player) {
      for (const enemy of game.enemies) {
        drawEnemyTelegraph(ctx, enemy, game.player, this.time);
      }
    }

    // Actors. Companion is only ever non-null during the Doom fight.
    for (const enemy of game.enemies) {
      drawEnemy(ctx, enemy, this.time, { reduceMotion: this.reduceMotion });
    }
    if (game.companion) {
      drawCompanion(ctx, game.companion, game.ai, this.time, { reduceMotion: this.reduceMotion });
    }
    if (game.player) {
      drawPlayer(ctx, game.player, this.time, { reduceMotion: this.reduceMotion });
    }

    // Projectiles above actors.
    for (const projectile of game.projectiles) {
      drawProjectile(ctx, projectile, this.time);
    }

    // Active attack effects (Doom's beam, slashes) and world-space status.
    for (const enemy of game.enemies) {
      drawEnemyAttackFx(ctx, enemy, this.time);
    }
    drawWorldStatus(ctx, game, this.time);

    ctx.restore();

    if (particles) particles.draw(ctx, this.cameraX, { reduceMotion: this.reduceMotion });
    drawForeground(ctx, theme, this.cameraX, this.time, { reduceMotion: this.reduceMotion });
    ctx.restore();
    ctx.restore();
  }
}
