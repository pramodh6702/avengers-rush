export function aimAt(from, target, speed, angleOffset = 0) {
  const dx = target.x - from.x;
  const dy = target.centerY - from.y;
  const angle = Math.atan2(dy, dx) + angleOffset;
  return { vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed };
}

export function clampArenaX(x, entity, left, right) {
  const half = entity.width * 0.5;
  return Math.min(right - half, Math.max(left + half, x));
}

export function createAttackCounter(start = 0) {
  const state = { value: start };
  return () => {
    state.value += 1;
    return state.value;
  };
}
