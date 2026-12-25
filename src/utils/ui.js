import { ACTIONS } from '../ai/features.js';

/** Pure formatting/UI helpers shared by the HUD, Canvas renderer and tests. */

export function clamp01(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

export function toPercent(value, max) {
  if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0) return 0;
  return clamp01(value / max) * 100;
}

export function formatTime(seconds) {
  const safe = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  // Countdown display rounds up so 05:00 is visible until a full second elapses.
  const whole = Math.ceil(safe - 1e-9);
  const minutes = Math.floor(whole / 60);
  const secs = whole % 60;
  return `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatDuration(seconds) {
  const safe = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  const minutes = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  return minutes > 0 ? `${minutes}m ${secs}s` : `${secs}s`;
}

export function actionMeta(action) {
  switch (action) {
    case 'ATTACK':
      return { label: 'ATTACK', tone: '#ff7a6b', description: 'Suppresses Doom’s wind-up' };
    case 'DEFEND':
      return { label: 'DEFEND', tone: '#5fe6ff', description: 'Halves incoming damage briefly' };
    case 'INTERRUPT':
      return { label: 'INTERRUPT', tone: '#ffc247', description: 'Breaks the shield, opening a window' };
    case 'EVADE':
      return { label: 'EVADE', tone: '#b58cff', description: 'Intercepts incoming projectiles' };
    case 'TEAM_COMBO':
      return { label: 'TEAM COMBO', tone: '#59e37b', description: 'Arms a bonus strike window' };
    default:
      return { label: 'STANDBY', tone: '#aab4c8', description: 'Awaiting next model read' };
  }
}

export const ACTION_META = Object.freeze(
  Object.fromEntries(ACTIONS.map((action) => [action, Object.freeze(actionMeta(action))])),
);

/** Camera keeps the player and the nearest living target framed together. */
export function computeCameraTarget(player, enemies, viewportWidth = 1280, worldWidth = 2400) {
  const maxCamera = Math.max(0, worldWidth - viewportWidth);
  if (!player) return 0;
  let focusX = player.x + player.facing * 70;
  const living = enemies?.filter((enemy) => enemy.alive) ?? [];
  if (living.length > 0) {
    let nearest = living[0];
    let best = Math.abs(nearest.x - player.x);
    for (let i = 1; i < living.length; i += 1) {
      const distance = Math.abs(living[i].x - player.x);
      if (distance < best) {
        best = distance;
        nearest = living[i];
      }
    }
    const midpoint = (player.x + nearest.x) * 0.5;
    // Blend toward the player when the target is far, toward the midpoint when close.
    const targetWeight = best < 760 ? 0.62 : 0.4;
    focusX = player.x * (1 - targetWeight) + midpoint * targetWeight + player.facing * 50;
  }
  return Math.min(maxCamera, Math.max(0, focusX - viewportWidth * 0.5));
}

export function pluralize(count, singular, plural = `${singular}s`) {
  return `${count} ${count === 1 ? singular : plural}`;
}
