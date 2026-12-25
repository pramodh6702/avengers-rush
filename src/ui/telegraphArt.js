import { FLOOR_Y } from '../core/constants.js';
import { clamp01 } from '../utils/ui.js';
import { clamp } from '../utils/math.js';
import { drawStar, fillCircle, fillEllipse, fillRR, glowCircle } from './drawUtils.js';

/**
 * Clear, colour-plus-shape telegraphs for every enemy pattern, active attack
 * effects (beams/slashes), and world-space status indicators (Doom's shield
 * window, combo marker and drone health bars).
 */

function attackColor(enemy) {
  if (enemy.kind === 'doctor-doom') return '#7dff8a';
  if (enemy.kind === 'ebony-maw') return '#c59aff';
  if (enemy.kind === 'loki') return '#8dffa8';
  if (enemy.kind === 'thanos') return '#ffac6b';
  return '#ff7566';
}

function drawDangerEllipse(ctx, x, y, rx, ry, color, alpha, dash = [10, 8], time = 0) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = Math.min(1, alpha + 0.25);
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.setLineDash(dash);
  ctx.lineDashOffset = -time * 34;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawConvergingSparks(ctx, x, y, progress, color, count = 8, radius = 42) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < count; i += 1) {
    const a = (i / count) * Math.PI * 2 + progress * 3.2;
    const r = radius * (1.15 - progress * 0.82) + (i % 2) * 4;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r * 0.62;
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.55 + progress * 0.4;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + Math.cos(a) * (10 + progress * 12), py + Math.sin(a) * (7 + progress * 8));
    ctx.stroke();
  }
  ctx.restore();
}

/** Draws the wind-up warning for an enemy. Call before drawing actors. */
export function drawEnemyTelegraph(ctx, enemy, player, time) {
  if (!enemy.alive || enemy.state !== 'windup' || !enemy.currentAttack) return;
  const attack = enemy.currentAttack;
  const telegraph = attack.telegraph ?? 'volley';
  const progress = clamp01(enemy.stateTimer / Math.max(0.05, attack.windup));
  const color = attackColor(enemy);
  const pulse = 0.62 + 0.38 * Math.sin(time * 26);
  const name = attack.name;

  ctx.save();
  ctx.translate(enemy.x, enemy.y);
  ctx.scale(enemy.facing, 1);

  if (telegraph === 'slash' && attack.hitbox) {
    const hb = attack.hitbox;
    const cx = hb.offsetX ?? 70;
    const cy = -(hb.offsetY ?? 60);
    const r = (hb.range ?? 140) * 0.78;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.globalAlpha = 0.12 + progress * 0.2;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, r + 18, -1.05, 0.95);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 0.58 + 0.35 * pulse;
    ctx.strokeStyle = color;
    ctx.lineWidth = 4 + progress * 5;
    ctx.lineCap = 'round';
    ctx.shadowColor = color;
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.arc(0, 0, r + 14, -1.05, -1.05 + 2.0 * (0.35 + progress * 0.65));
    ctx.stroke();
    // Blades of the warning arc.
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 3; i += 1) {
      const a = -0.85 + i * 0.75;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * (r + 6), Math.sin(a) * (r + 6));
      ctx.lineTo(Math.cos(a) * (r + 28), Math.sin(a) * (r + 28));
      ctx.stroke();
    }
    ctx.restore();
  } else if (telegraph === 'slam') {
    const hb = attack.hitbox ?? { range: 170, offsetX: 80 };
    const rx = (hb.range ?? 170) * 0.72 + progress * 14;
    const cx = (hb.offsetX ?? 80) + 18;
    // Warning lane rising from the floor.
    const lane = ctx.createLinearGradient(cx, -150, cx, 4);
    lane.addColorStop(0, 'rgba(0,0,0,0)');
    lane.addColorStop(1, color);
    ctx.save();
    ctx.globalAlpha = 0.12 + progress * 0.22;
    ctx.fillStyle = lane;
    ctx.fillRect(cx - rx * 0.55, -160, rx * 1.1, 164);
    ctx.restore();
    drawDangerEllipse(ctx, cx, 2, rx, 24, color, 0.14 + progress * 0.26, [12, 8], time);
    // Falling impact chevrons.
    const drop = 58 - progress * 48;
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.6 + 0.35 * pulse;
    ctx.lineWidth = 4;
    ctx.lineJoin = 'miter';
    ctx.beginPath();
    ctx.moveTo(cx - 24, -130 + drop);
    ctx.lineTo(cx, -104 + drop);
    ctx.lineTo(cx + 24, -130 + drop);
    ctx.stroke();
  } else if (telegraph === 'beam') {
    const hb = attack.hitbox;
    const startX = 32;
    const endX = (hb.offsetX ?? 320) + (hb.range ?? 580) * 0.5;
    const beamY = -(hb.offsetY ?? 78);
    const halfH = (hb.height ?? 48) * 0.5;
    ctx.save();
    ctx.globalAlpha = 0.08 + progress * 0.26;
    ctx.fillStyle = color;
    ctx.fillRect(startX, beamY - halfH, endX - startX, halfH * 2);
    ctx.globalAlpha = 0.55 + 0.35 * pulse;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.setLineDash([26, 14]);
    ctx.lineDashOffset = -time * 90;
    ctx.beginPath();
    ctx.moveTo(startX, beamY - halfH);
    ctx.lineTo(endX, beamY - halfH);
    ctx.moveTo(startX, beamY + halfH);
    ctx.lineTo(endX, beamY + halfH);
    ctx.stroke();
    ctx.setLineDash([]);
    // Growing central warning line.
    ctx.lineWidth = 2 + progress * 14;
    ctx.globalAlpha = 0.34 + progress * 0.4;
    ctx.shadowColor = color;
    ctx.shadowBlur = 18;
    ctx.beginPath();
    ctx.moveTo(startX, beamY);
    ctx.lineTo(startX + (endX - startX) * Math.min(1, 0.15 + progress), beamY);
    ctx.stroke();
    ctx.restore();
    const originX = 42;
    const originY = -96;
    drawConvergingSparks(ctx, originX, originY, progress, color, 10, 50 - progress * 14);
    glowCircle(ctx, originX, originY, 14 + progress * 24, color, 0.55 + progress * 0.4);
  } else if (telegraph === 'volley') {
    let ox = 42;
    let oy = -94;
    let sparkCount = 8;
    if (enemy.kind === 'ebony-maw') {
      ox = 36;
      oy = -96;
    } else if (enemy.kind === 'drone') {
      ox = 6;
      oy = -27;
      sparkCount = 5;
    } else if (enemy.kind === 'doctor-doom') {
      ox = 42;
      oy = -96;
      sparkCount = 10;
    }
    // Faint aim fan.
    ctx.save();
    ctx.globalAlpha = 0.16 + progress * 0.2;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.lineTo(ox + 370, oy - 92);
    ctx.lineTo(ox + 370, oy + 92);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    drawConvergingSparks(ctx, ox, oy, progress, color, sparkCount, 36 - progress * 12);
    glowCircle(ctx, ox, oy, 12 + progress * 20, color, 0.5 + progress * 0.5);
    fillCircle(ctx, ox, oy, 4 + progress * 5, '#ffffff');
  } else if (telegraph === 'charge') {
    const laneEnd = enemy.kind === 'thanos' ? 380 : 300;
    ctx.save();
    const lane = ctx.createLinearGradient(10, 0, laneEnd, 0);
    lane.addColorStop(0, color);
    lane.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.14 + progress * 0.22;
    ctx.fillStyle = lane;
    ctx.beginPath();
    ctx.moveTo(4, 2);
    ctx.lineTo(laneEnd, 2);
    ctx.lineTo(laneEnd, -84);
    ctx.lineTo(4, -86);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 0.65 + 0.3 * pulse;
    ctx.strokeStyle = color;
    ctx.lineWidth = 3.5;
    ctx.setLineDash([22, 16]);
    ctx.lineDashOffset = -time * 150;
    ctx.beginPath();
    ctx.moveTo(10, 4);
    ctx.lineTo(laneEnd, 4);
    ctx.stroke();
    ctx.setLineDash([]);
    // Forward chevrons.
    for (let i = 0; i < 4; i += 1) {
      const cx = 78 + i * 62;
      ctx.globalAlpha = (0.3 + 0.55 * progress) * (1 - i * 0.16);
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(cx - 13, -70);
      ctx.lineTo(cx + 6, -58);
      ctx.lineTo(cx - 13, -46);
      ctx.stroke();
    }
    ctx.restore();
    // Dust kicked up around the feet.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = color;
    for (let i = 0; i < 5; i += 1) {
      const px = -20 - i * 12;
      const ph = 12 + ((time * 130 + i * 27) % 40);
      ctx.globalAlpha = 0.2 + progress * 0.3;
      ctx.beginPath();
      ctx.arc(px, -ph * 0.5, 8 + progress * 8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (telegraph === 'orb') {
    const ox = 44;
    const oy = -105;
    drawConvergingSparks(ctx, ox, oy, progress, color, 9, 46);
    glowCircle(ctx, ox, oy, 18 + progress * 30, color, 0.55 + progress * 0.4);
    fillCircle(ctx, ox, oy, 6 + progress * 13, '#a66eff', '#f0e2ff', 2.5);
    fillCircle(ctx, ox - 3, oy - 4, 2 + progress * 5, '#ffffff');
  } else if (telegraph === 'blink') {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = color;
    for (let i = 0; i < 3; i += 1) {
      const r = 42 + i * 26 - progress * 34 + (i % 2) * 7;
      ctx.globalAlpha = 0.22 + 0.3 * (1 - progress) + 0.2 * pulse;
      ctx.lineWidth = 2.6;
      ctx.setLineDash(i % 2 === 0 ? [12, 9] : [5, 8]);
      ctx.beginPath();
      ctx.ellipse(0, -64, Math.max(8, r), Math.max(16, r * 1.85), 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Vertical glitch streaks.
    ctx.setLineDash([]);
    ctx.lineWidth = 2;
    for (let i = 0; i < 6; i += 1) {
      const sx = -34 + i * 14;
      const sy = -132 + ((time * 190 + i * 37) % 122);
      ctx.globalAlpha = 0.22 + 0.3 * progress;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx, sy + 22);
      ctx.stroke();
    }
    ctx.restore();
  } else if (telegraph === 'shockwave') {
    const laneEnd = 650;
    ctx.save();
    ctx.globalAlpha = 0.12 + progress * 0.2;
    const lane = ctx.createLinearGradient(30, 0, laneEnd, 0);
    lane.addColorStop(0, color);
    lane.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = lane;
    ctx.beginPath();
    ctx.moveTo(38, 2);
    ctx.lineTo(laneEnd, 2);
    ctx.lineTo(laneEnd, -36);
    ctx.lineTo(38, -52);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 0.6 + 0.3 * pulse;
    ctx.strokeStyle = color;
    ctx.lineWidth = 3.5;
    ctx.setLineDash([16, 12]);
    ctx.lineDashOffset = -time * 130;
    ctx.beginPath();
    ctx.moveTo(42, 2);
    ctx.lineTo(laneEnd, 2);
    ctx.stroke();
    // Rising warning crests.
    for (let i = 0; i < 4; i += 1) {
      const wx = 86 + i * 92;
      ctx.globalAlpha = (0.25 + progress * 0.5) * (1 - i * 0.18);
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(wx, 2, 22 + progress * 8, Math.PI, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    drawDangerEllipse(ctx, 76, 2, 46 + progress * 14, 13, color, 0.2 + progress * 0.28, [9, 7], time);
  }

  ctx.restore();

  // Warning diamond with an exclamation mark above the attacker.
  const wx = enemy.x;
  const wy = enemy.y - enemy.height - (enemy.kind === 'drone' ? 18 : 22);
  const scale = 0.9 + 0.12 * Math.sin(time * 20);
  ctx.save();
  ctx.translate(wx, wy);
  ctx.scale(scale, scale);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = 'rgba(10, 12, 20, 0.86)';
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.4;
  ctx.fillRect(-10, -10, 20, 20);
  ctx.strokeRect(-10, -10, 20, 20);
  ctx.rotate(-Math.PI / 4);
  ctx.fillStyle = color;
  ctx.font = '900 17px "Arial Black", "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('!', 0, -0.5);
  ctx.restore();
  void name;
  void player;
}

/** Draws active attack effects such as Doom's beam. Call after actors. */
export function drawEnemyAttackFx(ctx, enemy, time) {
  if (!enemy.alive || enemy.state !== 'active' || !enemy.currentAttack) return;
  const attack = enemy.currentAttack;
  const name = attack.name;
  const color = attackColor(enemy);
  const flicker = 0.82 + 0.18 * Math.sin(time * 58);

  ctx.save();
  ctx.translate(enemy.x, enemy.y);
  ctx.scale(enemy.facing, 1);

  if (name === 'beam' && attack.hitbox) {
    const hb = attack.hitbox;
    const startX = 32;
    const endX = (hb.offsetX ?? 320) + (hb.range ?? 580) * 0.5;
    const y = -(hb.offsetY ?? 78);
    const half = (hb.height ?? 48) * 0.5;
    ctx.globalCompositeOperation = 'lighter';
    glowCircle(ctx, 42, y - 10, 62, color, 0.85);
    // Outer glow slab.
    const outer = ctx.createLinearGradient(0, y - half, 0, y + half);
    outer.addColorStop(0, 'rgba(70, 255, 110, 0)');
    outer.addColorStop(0.25, `rgba(94, 255, 112, ${0.62 * flicker})`);
    outer.addColorStop(0.5, 'rgba(240, 255, 235, 0.98)');
    outer.addColorStop(0.75, `rgba(94, 255, 112, ${0.62 * flicker})`);
    outer.addColorStop(1, 'rgba(70, 255, 110, 0)');
    ctx.fillStyle = outer;
    ctx.fillRect(startX, y - half, endX - startX, half * 2);
    // White core.
    const core = ctx.createLinearGradient(startX, 0, endX, 0);
    core.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
    core.addColorStop(0.7, 'rgba(240, 255, 230, 0.9)');
    core.addColorStop(1, 'rgba(200, 255, 190, 0)');
    ctx.fillStyle = core;
    ctx.fillRect(startX, y - 5 * flicker, endX - startX, 10 * flicker);
    // Edge lightning filaments.
    ctx.strokeStyle = 'rgba(196, 255, 178, 0.85)';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    for (let strand = 0; strand < 3; strand += 1) {
      ctx.beginPath();
      for (let x = startX + 20; x < endX - 20; x += 36) {
        const jitter = Math.sin(x * 0.07 + time * 44 + strand * 2.1) * (half - 4);
        const py = y + (strand - 1) * half * 0.62 + jitter * 0.4;
        if (x === startX + 20) ctx.moveTo(x, py);
        else ctx.lineTo(x, py);
      }
      ctx.stroke();
    }
    // Muzzle flare.
    const flare = ctx.createRadialGradient(startX, y, 2, startX, y, 46);
    flare.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
    flare.addColorStop(0.35, 'rgba(115, 255, 136, 0.7)');
    flare.addColorStop(1, 'rgba(115, 255, 136, 0)');
    ctx.fillStyle = flare;
    ctx.beginPath();
    ctx.arc(startX, y, 46, 0, Math.PI * 2);
    ctx.fill();
  } else if (name === 'slash' && attack.hitbox) {
    const hb = attack.hitbox;
    const cx = (hb.offsetX ?? 70) * 1.1;
    const cy = -(hb.offsetY ?? 60);
    const r = (hb.range ?? 150) * 0.86;
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 20;
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.9;
    ctx.lineWidth = 15;
    ctx.beginPath();
    ctx.arc(cx, cy, r, -1.35, 1.05);
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(cx, cy, r, -1.2, 0.95);
    ctx.stroke();
    glowCircle(ctx, cx + Math.cos(0.4) * r, cy + Math.sin(0.4) * r, 36, color, 0.85);
  } else if (name === 'slam' && attack.hitbox) {
    const hb = attack.hitbox;
    const cx = (hb.offsetX ?? 80) * 1.25;
    ctx.globalCompositeOperation = 'lighter';
    glowCircle(ctx, cx, -18, 74, color, 0.75);
    fillEllipse(ctx, cx, 2, (hb.range ?? 170) * 0.9, 20, 'rgba(255, 255, 255, 0.45)');
  } else if (name === 'rush' || name === 'charge') {
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = color;
    ctx.lineCap = 'round';
    for (let i = 0; i < 5; i += 1) {
      ctx.globalAlpha = 0.28 + (i % 2) * 0.14;
      ctx.lineWidth = 3;
      const ly = -18 - i * 17;
      ctx.beginPath();
      ctx.moveTo(-24 - i * 8, ly);
      ctx.lineTo(-84 - i * 16, ly);
      ctx.stroke();
    }
  }
  ctx.restore();
  void name;
}

/** Draws world-space health bars and Doom/combo indicators. */
export function drawWorldStatus(ctx, game, time) {
  if (!game || !game.player) return;
  const { enemies, ai, companion } = game;

  // Small health bars for minions; bosses are shown in the HUD roster.
  for (const enemy of enemies) {
    if (!enemy.alive || enemy.boss) continue;
    const w = 50;
    const x = enemy.x - w / 2;
    const y = enemy.y - enemy.height - 14;
    ctx.save();
    ctx.fillStyle = 'rgba(5, 8, 16, 0.82)';
    fillRR(ctx, x - 2, y - 2, w + 4, 9, 3, 'rgba(5, 8, 16, 0.82)', 'rgba(255,255,255,0.25)', 1);
    fillRR(ctx, x, y, w * clamp01(enemy.hp / enemy.maxHp), 5, 2, '#ff7a5c');
    ctx.restore();
  }

  const doom = enemies.find((enemy) => enemy.kind === 'doctor-doom');
  if (!doom || !doom.alive) {
    // If Doom is gone the combo marker has nothing to point at.
    return;
  }

  const markerY = doom.y - doom.height - 46;

  if (doom.vulnerable) {
    const ratio = clamp01(doom.vulnerabilityTimer / doom.vulnerabilityDuration);
    const w = 152;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // Label.
    ctx.font = '900 14px "Arial Black", "Segoe UI", sans-serif';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(4, 8, 14, 0.92)';
    ctx.strokeText('SHIELD DOWN — STRIKE!', doom.x, markerY - 16);
    ctx.fillStyle = '#ffe07a';
    ctx.fillText('SHIELD DOWN — STRIKE!', doom.x, markerY - 16);
    // Timer bar.
    fillRR(ctx, doom.x - w / 2 - 2, markerY - 2, w + 4, 12, 5, 'rgba(5, 8, 16, 0.88)', 'rgba(255, 224, 122, 0.65)', 1.5);
    const bar = ctx.createLinearGradient(doom.x - w / 2, 0, doom.x + w / 2, 0);
    bar.addColorStop(0, '#ff8d5c');
    bar.addColorStop(0.55, '#ffd166');
    bar.addColorStop(1, '#9bffd0');
    fillRR(ctx, doom.x - w / 2, markerY, w * ratio, 8, 3, bar);
    // Countdown readout.
    ctx.font = '800 12px "Segoe UI", Arial, sans-serif';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(4, 8, 14, 0.9)';
    ctx.strokeText(`${doom.vulnerabilityTimer.toFixed(1)}s`, doom.x, markerY + 20);
    ctx.fillStyle = '#eafff4';
    ctx.fillText(`${doom.vulnerabilityTimer.toFixed(1)}s`, doom.x, markerY + 20);
    ctx.restore();
  }

  if (ai?.isComboArmed?.() && doom.vulnerable) {
    const bob = Math.sin(time * 7) * 4;
    const cx = doom.x;
    const cy = doom.centerY - 12 + bob;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(time * 1.4);
    ctx.strokeStyle = '#ffe07a';
    ctx.lineCap = 'round';
    ctx.shadowColor = '#ffc247';
    ctx.shadowBlur = 14;
    ctx.lineWidth = 4;
    for (let i = 0; i < 4; i += 1) {
      ctx.beginPath();
      ctx.arc(0, 0, 68, i * (Math.PI / 2) + 0.22, i * (Math.PI / 2) + 0.92);
      ctx.stroke();
    }
    ctx.rotate(-time * 1.4);
    drawStar(ctx, 0, -74, 11, 4.5, 4, '#ffe07a', '#7a5209', 1.5, 0);
    ctx.restore();
  }

  // Subtle link line between A.R.C. and Doom when it is suppressing/attacking.
  if (companion && ai?.currentAction === 'ATTACK') {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = 'rgba(125, 233, 255, 0.46)';
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 8]);
    ctx.lineDashOffset = -time * 90;
    ctx.beginPath();
    ctx.moveTo(companion.x, companion.y);
    ctx.lineTo(doom.x, doom.centerY);
    ctx.stroke();
    ctx.restore();
  }
  void FLOOR_Y;
  void clamp;
}
