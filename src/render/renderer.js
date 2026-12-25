import { computeGameCamera } from './camera.js';
import { drawBackground, drawFloor, drawForeground } from '../ui/backgrounds.js';
import { drawPlayer } from '../ui/heroArt.js';
import { drawProjectile } from '../ui/projectileArt.js';

const THEME = 'asgard';

/**
 * Canvas presentation layer. Menus show the animated arena backdrop; the game
 * screen also draws the selected hero, projectiles and optional particles in
 * world space. The CanvasSurface prepares the logical-space transform first.
 */
export function createRenderer(surface) {
  if (!surface || !surface.context) {
    throw new TypeError('createRenderer requires a CanvasSurface');
  }

  return {
    render({
      screen = 'title',
      time = 0,
      session = null,
      particles = null,
      reduceMotion = false,
    } = {}) {
      surface.prepareContext();
      const ctx = surface.context;
      const safeTime = Number.isFinite(time) && time > 0 ? time : 0;

      if (screen !== 'game' || !session) {
        // A gentle camera drift keeps the backdrop alive behind menus.
        const cameraX = screen === 'select'
          ? 300 + Math.sin(safeTime * 0.14) * 46
          : 190 + Math.sin(safeTime * 0.16) * 24;

        drawBackground(ctx, THEME, cameraX, safeTime);
        drawFloor(ctx, THEME, cameraX, safeTime);
        drawForeground(ctx, THEME, cameraX, safeTime, { reduceMotion });
        return;
      }

      const cameraX = computeGameCamera(session.player);

      drawBackground(ctx, THEME, cameraX, safeTime);
      drawFloor(ctx, THEME, cameraX, safeTime);

      ctx.save();
      ctx.translate(-cameraX, 0);
      for (const projectile of session.projectiles) {
        drawProjectile(ctx, projectile, safeTime);
      }
      if (session.player) {
        drawPlayer(ctx, session.player, safeTime, { reduceMotion });
      }
      ctx.restore();

      // ParticleSystem translates into world space internally.
      if (particles) {
        particles.draw(ctx, cameraX, { reduceMotion });
      }

      drawForeground(ctx, THEME, cameraX, safeTime, { reduceMotion });
    },
  };
}
