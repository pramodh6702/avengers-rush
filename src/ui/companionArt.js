import { FLOOR_Y } from '../core/constants.js';
import { actionMeta } from '../utils/ui.js';
import {
  drawGroundShadow,
  drawHexagon,
  fillCircle,
  fillEllipse,
  fillRR,
  glowCircle,
  roundedRectPath,
} from './drawUtils.js';

/**
 * A.R.C. (Autonomous Response Construct) — the original floating companion
 * drone that appears only for the Doctor Doom encounter. Its colour halo and
 * glyph reflect the latest model action so the AI's choice is visible on the
 * battlefield as well as in the HUD.
 */
export function drawCompanion(ctx, companion, ai, time, { reduceMotion = false } = {}) {
  if (!companion) return;
  const { x, y } = companion;
  const meta = ai?.lastDecision ? actionMeta(ai.lastDecision.action) : actionMeta('STANDBY');
  const action = companion.action;
  const activeMeta = action ? actionMeta(action) : meta;
  const defending = ai?.isDefending?.() ?? false;
  const evading = ai?.isEvading?.() ?? false;
  const comboArmed = ai?.isComboArmed?.() ?? false;

  drawGroundShadow(ctx, x, FLOOR_Y, 20, 5, 0.2);

  // Evade afterimages.
  if (evading) {
    for (let i = 2; i >= 1; i -= 1) {
      ctx.save();
      ctx.globalAlpha = 0.14 / i;
      ctx.fillStyle = '#b58cff';
      ctx.beginPath();
      ctx.arc(x - companion.facing * i * 20, y, 23, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // Golden co-op tether when TEAM_COMBO is armed.
  if (comboArmed) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = 'rgba(255, 208, 100, 0.42)';
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 8]);
    ctx.lineDashOffset = -time * 48;
    ctx.beginPath();
    ctx.moveTo(x, y + 20);
    ctx.quadraticCurveTo(x + companion.facing * 22, y + 100, x + companion.facing * 4, FLOOR_Y - 52);
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.sin(time * 1.8) * 0.05);

  // Hover halo and thruster glow.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const halo = ctx.createRadialGradient(0, 2, 8, 0, 2, 46);
  halo.addColorStop(0, `${activeMeta.tone}55`);
  halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 2, 46, 0, Math.PI * 2);
  ctx.fill();
  // Thruster plume.
  const flame = 12 + Math.sin(time * 24) * 3;
  const plume = ctx.createLinearGradient(0, 24, 0, 24 + flame);
  plume.addColorStop(0, 'rgba(180, 248, 255, 0.9)');
  plume.addColorStop(0.5, 'rgba(95, 230, 255, 0.45)');
  plume.addColorStop(1, 'rgba(95, 230, 255, 0)');
  ctx.fillStyle = plume;
  ctx.beginPath();
  ctx.moveTo(-7, 23);
  ctx.lineTo(7, 23);
  ctx.lineTo(2.5, 27 + flame);
  ctx.lineTo(-2.5, 27 + flame);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Orbiting rings.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = comboArmed ? 'rgba(255, 208, 100, 0.85)' : 'rgba(95, 230, 255, 0.38)';
  ctx.lineWidth = comboArmed ? 2.6 : 1.8;
  ctx.setLineDash(comboArmed ? [12, 6] : [6, 9]);
  ctx.lineDashOffset = -time * 40;
  ctx.beginPath();
  ctx.ellipse(0, 1, 36, 13, -0.32 + Math.sin(time * 1.4) * 0.12, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = comboArmed ? 'rgba(255, 222, 140, 0.6)' : 'rgba(255, 201, 74, 0.34)';
  ctx.beginPath();
  ctx.ellipse(0, 1, 33, 11, 0.42 - Math.sin(time * 1.2) * 0.12, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Side wing plates.
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    ctx.beginPath();
    ctx.moveTo(19, -9);
    ctx.lineTo(35, -16);
    ctx.lineTo(39, -7);
    ctx.lineTo(31, 3);
    ctx.lineTo(21, 9);
    ctx.closePath();
    const wing = ctx.createLinearGradient(18, -14, 38, 6);
    wing.addColorStop(0, '#f5fbff');
    wing.addColorStop(0.55, '#9bb4ca');
    wing.addColorStop(1, '#435a72');
    ctx.fillStyle = wing;
    ctx.fill();
    ctx.strokeStyle = '#122235';
    ctx.lineWidth = 1.7;
    ctx.stroke();
    // Gold chevron accent.
    ctx.strokeStyle = '#ffc94a';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(25, -7);
    ctx.lineTo(32, -3);
    ctx.lineTo(26, 2);
    ctx.stroke();
    ctx.restore();
  }

  // Top antenna.
  ctx.strokeStyle = '#b9c9da';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -24);
  ctx.lineTo(0, -35);
  ctx.stroke();
  glowCircle(ctx, 0, -37, 9, activeMeta.tone, 0.8);
  fillCircle(ctx, 0, -37, 3, '#ffffff');

  // Main core body — rounded diamond/hex hybrid.
  ctx.beginPath();
  ctx.moveTo(0, -28);
  ctx.lineTo(21, -15);
  ctx.lineTo(24, 7);
  ctx.lineTo(12, 23);
  ctx.lineTo(-12, 23);
  ctx.lineTo(-24, 7);
  ctx.lineTo(-21, -15);
  ctx.closePath();
  const body = ctx.createLinearGradient(-22, -26, 18, 24);
  body.addColorStop(0, '#ffffff');
  body.addColorStop(0.32, '#c7d7e8');
  body.addColorStop(0.66, '#5e7992');
  body.addColorStop(1, '#1d3147');
  ctx.fillStyle = body;
  ctx.fill();
  ctx.strokeStyle = '#0b1929';
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // Inner face plate.
  ctx.save();
  roundedRectPath(ctx, -17, -17, 34, 31, 12);
  ctx.fillStyle = '#0a1a2c';
  ctx.fill();
  ctx.strokeStyle = 'rgba(175, 230, 255, 0.55)';
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.clip();
  // Glossy highlight.
  const gloss = ctx.createLinearGradient(0, -18, 0, 0);
  gloss.addColorStop(0, 'rgba(160, 225, 255, 0.34)');
  gloss.addColorStop(1, 'rgba(160, 225, 255, 0)');
  ctx.fillStyle = gloss;
  ctx.fillRect(-18, -18, 36, 20);
  // Eye follows facing direction.
  const lookX = companion.facing * 4.5;
  const blink = Math.sin(time * 0.8 + 1.3) > 0.985 ? 0.25 : 1;
  glowCircle(ctx, lookX, -2, 10, activeMeta.tone, 0.75);
  fillEllipse(ctx, lookX, -2, 8.5, 6.2 * blink, '#5fe6ff');
  fillEllipse(ctx, lookX, -2, 5.2 * blink, 3.8 * blink, '#f8ffff');
  fillCircle(ctx, lookX + 1.8, -2, 1.8 * blink, '#0c2a40');
  ctx.restore();

  // Small status LEDs on lower chin.
  fillCircle(ctx, -8, 18, 1.8, '#ffc94a');
  fillCircle(ctx, 0, 18, 1.8, '#59e37b');
  fillCircle(ctx, 8, 18, 1.8, '#ff7a6b');

  // Action glyph rotates inside a ring badge above the companion.
  if (action) {
    ctx.save();
    ctx.translate(0, -56);
    ctx.globalAlpha = 0.95;
    ctx.fillStyle = 'rgba(7, 13, 25, 0.82)';
    ctx.strokeStyle = activeMeta.tone;
    ctx.lineWidth = 2.4;
    roundedRectPath(ctx, -30, -12, 60, 22, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = activeMeta.tone;
    ctx.font = '900 10px "Arial Black", "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label = action === 'TEAM_COMBO' ? 'COMBO' : action;
    ctx.fillText(label, 0, -0.5);
    ctx.restore();
  } else if (meta.label !== 'STANDBY') {
    // Lingering glyph shows the latest read even after the action animation.
    ctx.save();
    ctx.translate(0, -50);
    ctx.globalAlpha = 0.75;
    ctx.fillStyle = 'rgba(7, 13, 25, 0.72)';
    ctx.strokeStyle = meta.tone;
    ctx.lineWidth = 1.8;
    drawHexagon(ctx, 0, 0, 13, 0);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = meta.tone;
    ctx.font = '900 11px "Arial Black", "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(meta.label[0], 0, 0.5);
    ctx.restore();
  }

  // Defend bubble.
  if (defending) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const pulse = 0.85 + 0.15 * Math.sin(time * 8);
    const bubble = ctx.createRadialGradient(-10, -10, 4, 0, 0, 48);
    bubble.addColorStop(0, 'rgba(95, 230, 255, 0.04)');
    bubble.addColorStop(0.72, 'rgba(95, 230, 255, 0.14)');
    bubble.addColorStop(1, 'rgba(95, 230, 255, 0.45)');
    ctx.fillStyle = bubble;
    ctx.beginPath();
    ctx.arc(0, 0, 48, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(160, 240, 255, ${0.8 * pulse})`;
    ctx.lineWidth = 2.6;
    ctx.shadowColor = '#5fe6ff';
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.arc(0, 0, 48, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Evade streaks.
  if (evading && !reduceMotion) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = 'rgba(181, 140, 255, 0.55)';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    for (let i = 0; i < 4; i += 1) {
      ctx.beginPath();
      ctx.moveTo(-companion.facing * (30 + i * 8), -16 + i * 11);
      ctx.lineTo(-companion.facing * (70 + i * 13), -16 + i * 11);
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.restore();

  // A.R.C. nameplate.
  ctx.save();
  ctx.font = '800 11px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(6, 12, 24, 0.72)';
  roundedRectPath(ctx, x - 25, y + 32, 50, 17, 8);
  ctx.fill();
  ctx.fillStyle = '#c9f3ff';
  ctx.fillText('A.R.C.', x, y + 44);
  ctx.restore();
}
