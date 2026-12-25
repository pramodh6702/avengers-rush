import { drawStar, fillCircle, fillEllipse, fillRR, glowCircle } from './drawUtils.js';

function drawTrailDots(ctx, projectile, color) {
  const trail = projectile.trail;
  if (!trail || trail.length < 2) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < trail.length; i += 1) {
    const point = trail[i];
    const t = (i + 1) / trail.length;
    ctx.globalAlpha = t * 0.28;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(point.x, point.y, Math.max(1.5, projectile.radius * t * 0.7), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawRepulsor(ctx, p, time) {
  drawTrailDots(ctx, p, p.color);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(Math.atan2(p.vy, p.vx));
  ctx.globalCompositeOperation = 'lighter';
  // Tail.
  const tail = ctx.createLinearGradient(-58, 0, 8, 0);
  tail.addColorStop(0, 'rgba(125, 233, 255, 0)');
  tail.addColorStop(0.7, 'rgba(125, 233, 255, 0.65)');
  tail.addColorStop(1, 'rgba(255, 255, 255, 0.95)');
  ctx.fillStyle = tail;
  ctx.beginPath();
  ctx.moveTo(-62, 0);
  ctx.quadraticCurveTo(-28, -9, 8, 0);
  ctx.quadraticCurveTo(-28, 9, -62, 0);
  ctx.fill();
  glowCircle(ctx, 2, 0, 26 + Math.sin(time * 30) * 2, 'rgba(125, 233, 255, 0.9)', 0.85);
  fillEllipse(ctx, 2, 0, 13, 7, '#bff6ff');
  fillEllipse(ctx, 4, 0, 9, 4.2, '#ffffff');
  ctx.strokeStyle = 'rgba(170, 245, 255, 0.8)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(-3, 0, 17, 8, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawUnibeam(ctx, p, time) {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(Math.atan2(p.vy, p.vx));
  ctx.globalCompositeOperation = 'lighter';
  // Long flare tail.
  const tail = ctx.createLinearGradient(-220, 0, 0, 0);
  tail.addColorStop(0, 'rgba(125, 233, 255, 0)');
  tail.addColorStop(0.55, 'rgba(125, 233, 255, 0.35)');
  tail.addColorStop(1, 'rgba(220, 252, 255, 0.82)');
  ctx.fillStyle = tail;
  ctx.beginPath();
  ctx.moveTo(-220, 0);
  ctx.quadraticCurveTo(-90, -13, 6, -19);
  ctx.lineTo(30, 0);
  ctx.lineTo(6, 19);
  ctx.quadraticCurveTo(-90, 13, -220, 0);
  ctx.fill();
  // Outer beam sheath.
  const pulse = 0.9 + 0.1 * Math.sin(time * 46);
  glowCircle(ctx, 0, 0, 56, 'rgba(125, 233, 255, 0.75)', 0.9);
  const beam = ctx.createLinearGradient(-74, 0, 30, 0);
  beam.addColorStop(0, 'rgba(125, 233, 255, 0)');
  beam.addColorStop(0.35, 'rgba(125, 233, 255, 0.72)');
  beam.addColorStop(0.8, 'rgba(235, 254, 255, 0.95)');
  beam.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = beam;
  fillRR(ctx, -84, -19 * pulse, 118, 38 * pulse, 19, beam);
  // White hot core.
  const core = ctx.createLinearGradient(-46, 0, 34, 0);
  core.addColorStop(0, 'rgba(255, 255, 255, 0)');
  core.addColorStop(0.45, 'rgba(245, 255, 255, 0.92)');
  core.addColorStop(1, 'rgba(255, 255, 255, 0)');
  fillRR(ctx, -52, -7 * pulse, 92, 14 * pulse, 7, core);
  // Crackling edge arcs.
  ctx.strokeStyle = 'rgba(230, 255, 255, 0.85)';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(-62, dir * 15);
    ctx.lineTo(-34, dir * 27);
    ctx.lineTo(-10, dir * 20);
    ctx.lineTo(14, dir * 29);
    ctx.stroke();
  }
  ctx.restore();
}

function drawShieldProjectile(ctx, p, time) {
  drawTrailDots(ctx, p, p.glow || '#ef3f3f');
  ctx.save();
  ctx.translate(p.x, p.y);
  // Speed arc behind.
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = 'rgba(232, 242, 255, 0.32)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(-12, 0, 24, -1.2, 1.2);
  ctx.stroke();
  ctx.globalCompositeOperation = 'source-over';
  ctx.rotate(p.rotation * 1.5);
  const r = p.radius + 3;
  fillCircle(ctx, 0, 0, r + 2.4, '#1e2e4a');
  fillCircle(ctx, 0, 0, r, '#d43a40');
  fillCircle(ctx, 0, 0, r * 0.8, '#f3f3ec');
  fillCircle(ctx, 0, 0, r * 0.62, '#d43a40');
  fillCircle(ctx, 0, 0, r * 0.45, '#2f5dbd', '#e9eef7', 1.4);
  drawStar(ctx, 0, 0, r * 0.34, r * 0.145, 5, '#ffffff');
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.9, -2.5, -1.25);
  ctx.stroke();
  ctx.restore();
}

function drawLokiBolt(ctx, p, time) {
  drawTrailDots(ctx, p, p.color);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(Math.atan2(p.vy, p.vx));
  ctx.globalCompositeOperation = 'lighter';
  const tail = ctx.createLinearGradient(-54, 0, 4, 0);
  tail.addColorStop(0, 'rgba(125, 255, 159, 0)');
  tail.addColorStop(0.65, 'rgba(125, 255, 159, 0.5)');
  tail.addColorStop(1, 'rgba(238, 255, 191, 0.95)');
  ctx.fillStyle = tail;
  ctx.beginPath();
  ctx.moveTo(-58, 0);
  ctx.quadraticCurveTo(-24, -9, 8, 0);
  ctx.quadraticCurveTo(-24, 9, -58, 0);
  ctx.fill();
  glowCircle(ctx, 0, 0, 28 + Math.sin(time * 26 + p.id.length) * 3, 'rgba(125, 255, 159, 0.9)', 0.85);
  ctx.rotate(Math.PI / 4);
  fillRR(ctx, -9, -9, 18, 18, 4, '#7dffa6', '#f3ffd9', 2.2);
  fillRR(ctx, -4.5, -4.5, 9, 9, 2, '#ffffff');
  ctx.restore();
}

function drawUltronPlasma(ctx, p, time) {
  drawTrailDots(ctx, p, p.color);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(Math.atan2(p.vy, p.vx));
  ctx.globalCompositeOperation = 'lighter';
  const tail = ctx.createLinearGradient(-46, 0, 8, 0);
  tail.addColorStop(0, 'rgba(255, 91, 91, 0)');
  tail.addColorStop(1, 'rgba(255, 170, 120, 0.9)');
  ctx.fillStyle = tail;
  ctx.beginPath();
  ctx.moveTo(-48, 0);
  ctx.quadraticCurveTo(-16, -10, 10, 0);
  ctx.quadraticCurveTo(-16, 10, -48, 0);
  ctx.fill();
  glowCircle(ctx, 0, 0, 30, 'rgba(255, 86, 80, 0.9)', 0.9);
  fillCircle(ctx, 0, 0, 12, '#ff5d55', '#ffe0c8', 2.2);
  fillCircle(ctx, 0, 0, 6, '#fff2df');
  // Containment arcs.
  ctx.strokeStyle = 'rgba(255, 178, 112, 0.85)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(0, 0, 17, time * 7, time * 7 + 2.1);
  ctx.arc(0, 0, 17, time * 7 + Math.PI, time * 7 + Math.PI + 2.1);
  ctx.stroke();
  ctx.restore();
}

function drawDroneBolt(ctx, p, time) {
  drawTrailDots(ctx, p, p.color);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(Math.atan2(p.vy, p.vx));
  ctx.globalCompositeOperation = 'lighter';
  const tail = ctx.createLinearGradient(-34, 0, 6, 0);
  tail.addColorStop(0, 'rgba(255, 138, 92, 0)');
  tail.addColorStop(1, 'rgba(255, 224, 138, 0.9)');
  ctx.fillStyle = tail;
  ctx.beginPath();
  ctx.moveTo(-36, 0);
  ctx.lineTo(6, -6);
  ctx.lineTo(10, 0);
  ctx.lineTo(6, 6);
  ctx.closePath();
  ctx.fill();
  glowCircle(ctx, 2, 0, 18 + Math.sin(time * 32 + p.traveled * 0.1) * 2, 'rgba(255, 150, 90, 0.85)', 0.85);
  fillEllipse(ctx, 2, 0, 10, 5.5, '#ffbd7e');
  fillEllipse(ctx, 4, 0, 5.5, 2.8, '#ffffff');
  ctx.restore();
}

function drawMawOrb(ctx, p, time) {
  drawTrailDots(ctx, p, p.color);
  ctx.save();
  ctx.translate(p.x, p.y);
  const pulse = 1 + 0.08 * Math.sin(time * 7 + p.age * 4);
  ctx.globalCompositeOperation = 'lighter';
  glowCircle(ctx, 0, 0, 46 * pulse, 'rgba(163, 103, 255, 0.8)', 0.9);
  drawTrailDots(ctx, { ...p, trail: p.trail, radius: p.radius * 1.1 }, p.color);
  // Swirling ribbon rings.
  ctx.strokeStyle = 'rgba(213, 182, 255, 0.85)';
  ctx.lineWidth = 2.6;
  for (let i = 0; i < 3; i += 1) {
    ctx.beginPath();
    ctx.ellipse(0, 0, (p.radius + 9) * pulse, (p.radius * 0.45) * pulse, time * 2.5 + i * 1.05, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalCompositeOperation = 'source-over';
  const orb = ctx.createRadialGradient(-6, -6, 2, 0, 0, p.radius + 3);
  orb.addColorStop(0, '#f1e3ff');
  orb.addColorStop(0.32, '#a66eff');
  orb.addColorStop(0.72, '#5827a8');
  orb.addColorStop(1, '#1d0b3d');
  ctx.fillStyle = orb;
  ctx.beginPath();
  ctx.arc(0, 0, (p.radius + 2) * pulse, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(236, 218, 255, 0.7)';
  ctx.lineWidth = 2;
  ctx.stroke();
  fillEllipse(ctx, -6, -7, 4, 2.5, 'rgba(255, 255, 255, 0.72)', null, 1, -0.5);
  ctx.restore();
}

function drawMawShard(ctx, p, time) {
  drawTrailDots(ctx, p, p.color);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(Math.atan2(p.vy, p.vx));
  ctx.globalCompositeOperation = 'lighter';
  glowCircle(ctx, 0, 0, 26, 'rgba(181, 140, 255, 0.75)', 0.8);
  ctx.globalCompositeOperation = 'source-over';
  const shard = ctx.createLinearGradient(-22, 0, 18, 0);
  shard.addColorStop(0, '#5e36b5');
  shard.addColorStop(0.55, '#b58cff');
  shard.addColorStop(1, '#f2e5ff');
  ctx.fillStyle = shard;
  ctx.beginPath();
  ctx.moveTo(22, 0);
  ctx.lineTo(-4, -10);
  ctx.lineTo(-18, -4);
  ctx.lineTo(-8, 0);
  ctx.lineTo(-18, 4);
  ctx.lineTo(-4, 10);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#2c145d';
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-6, -4);
  ctx.lineTo(12, 0);
  ctx.stroke();
  void time;
  ctx.restore();
}

function drawShockwave(ctx, p, time) {
  const dir = Math.sign(p.vx) || 1;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(dir, 1);
  ctx.globalCompositeOperation = 'lighter';
  // Base dust glow.
  glowCircle(ctx, 0, 14, 54, 'rgba(192, 132, 252, 0.65)', 0.75);
  // Layered energy crests.
  for (let layer = 0; layer < 4; layer += 1) {
    const height = 72 - layer * 11 + Math.sin(time * 24 + layer * 1.3) * 6;
    const width = 46 - layer * 6;
    const x = -layer * 9;
    ctx.beginPath();
    ctx.moveTo(x - width, 22);
    ctx.quadraticCurveTo(x - width * 0.55, -height * 0.6, x - width * 0.18, -height * 0.35);
    ctx.quadraticCurveTo(x, -height * 1.15, x + 10, -height * 0.55);
    ctx.quadraticCurveTo(x + width * 0.5, -height * 0.85, x + width, 22);
    ctx.closePath();
    ctx.fillStyle = layer === 0
      ? 'rgba(192, 132, 252, 0.52)'
      : layer === 1
        ? 'rgba(235, 208, 255, 0.58)'
        : layer === 2
          ? 'rgba(255, 209, 102, 0.72)'
          : 'rgba(255, 255, 255, 0.88)';
    ctx.fill();
  }
  // Ground arc.
  ctx.strokeStyle = 'rgba(255, 230, 180, 0.9)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.ellipse(0, 20, 44, 11, 0, Math.PI, Math.PI * 2);
  ctx.stroke();
  // Flying sparks.
  for (let i = 0; i < 5; i += 1) {
    const a = (i / 5) * Math.PI + 0.3;
    const sx = Math.cos(a) * (36 + i * 4);
    const sy = 18 - Math.abs(Math.sin(a)) * (44 + (i % 2) * 18);
    fillCircle(ctx, sx, sy, 2.2, '#ffe7a8');
  }
  ctx.restore();
}

function drawDoomBolt(ctx, p, time) {
  drawTrailDots(ctx, p, p.color);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(Math.atan2(p.vy, p.vx));
  ctx.globalCompositeOperation = 'lighter';
  const tail = ctx.createLinearGradient(-50, 0, 8, 0);
  tail.addColorStop(0, 'rgba(108, 255, 92, 0)');
  tail.addColorStop(0.6, 'rgba(108, 255, 92, 0.55)');
  tail.addColorStop(1, 'rgba(230, 255, 180, 0.95)');
  ctx.fillStyle = tail;
  ctx.beginPath();
  ctx.moveTo(-52, 0);
  ctx.quadraticCurveTo(-20, -9, 10, 0);
  ctx.quadraticCurveTo(-20, 9, -52, 0);
  ctx.fill();
  glowCircle(ctx, 0, 0, 28, 'rgba(108, 255, 92, 0.9)', 0.85);
  ctx.globalCompositeOperation = 'source-over';
  fillCircle(ctx, 0, 0, 11, '#6cff5c', '#e5ffd4', 2);
  fillCircle(ctx, 0, 0, 5.5, '#ffffff');
  ctx.strokeStyle = 'rgba(35, 65, 38, 0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(0, 0, 17, 7, time * 5 + p.age * 3, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

export function drawProjectile(ctx, projectile, time) {
  if (!projectile || !projectile.alive) return;
  switch (projectile.style) {
    case 'repulsor':
      drawRepulsor(ctx, projectile, time);
      break;
    case 'unibeam':
      drawUnibeam(ctx, projectile, time);
      break;
    case 'shield':
      drawShieldProjectile(ctx, projectile, time);
      break;
    case 'loki-bolt':
      drawLokiBolt(ctx, projectile, time);
      break;
    case 'ultron-plasma':
      drawUltronPlasma(ctx, projectile, time);
      break;
    case 'drone-bolt':
      drawDroneBolt(ctx, projectile, time);
      break;
    case 'maw-orb':
      drawMawOrb(ctx, projectile, time);
      break;
    case 'maw-shard':
      drawMawShard(ctx, projectile, time);
      break;
    case 'shockwave':
      drawShockwave(ctx, projectile, time);
      break;
    case 'doom-bolt':
      drawDoomBolt(ctx, projectile, time);
      break;
    default: {
      drawTrailDots(ctx, projectile, projectile.color);
      glowCircle(ctx, projectile.x, projectile.y, projectile.radius * 2.2, projectile.color, 0.85);
      fillCircle(ctx, projectile.x, projectile.y, projectile.radius, projectile.color, '#ffffff', 2);
    }
  }
}
