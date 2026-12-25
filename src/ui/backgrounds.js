import { ARENA_LEFT, ARENA_RIGHT, FLOOR_Y, VIEW_HEIGHT, VIEW_WIDTH, WORLD_WIDTH } from '../core/constants.js';

/**
 * Original, fully procedural Canvas backdrop art for each encounter. All
 * geometry is drawn from code — there are no external images, fonts or sprites.
 */

const W = VIEW_WIDTH;
const H = VIEW_HEIGHT;

function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rng = seededRandom(0xa71e45);
const STARS = Array.from({ length: 110 }, () => ({
  x: rng() * (W + 160),
  y: rng() * 430,
  r: 0.6 + rng() * 1.9,
  depth: 0.025 + rng() * 0.09,
  twinkle: rng() * Math.PI * 2,
  tint: rng(),
}));
const MOTES = Array.from({ length: 46 }, () => ({
  x: rng() * (W + 260),
  y: 80 + rng() * 520,
  r: 1 + rng() * 2.6,
  depth: 0.15 + rng() * 0.35,
  speed: 8 + rng() * 26,
  phase: rng() * Math.PI * 2,
  drift: 8 + rng() * 22,
}));
const FLOATING_ROCKS = Array.from({ length: 10 }, (_, i) => ({
  x: 80 + i * 142 + rng() * 60,
  y: 110 + rng() * 280,
  size: 18 + rng() * 46,
  depth: 0.18 + rng() * 0.22,
  phase: rng() * Math.PI * 2,
  tilt: (rng() - 0.5) * 0.7,
}));

function wrapX(x, span = W + 160) {
  return ((x % span) + span) % span;
}

function drawStars(ctx, cameraX, time, { maxY = 440, colors = ['#ffffff', '#cfe4ff', '#ffe8bd'] } = {}) {
  for (const star of STARS) {
    const x = wrapX(star.x - cameraX * star.depth) - 80;
    if (star.y > maxY) continue;
    const twinkle = 0.55 + 0.45 * Math.sin(time * 1.7 + star.twinkle);
    ctx.globalAlpha = 0.35 + twinkle * 0.6;
    ctx.fillStyle = colors[Math.floor(star.tint * colors.length)];
    ctx.beginPath();
    ctx.arc(x, star.y, star.r, 0, Math.PI * 2);
    ctx.fill();
    if (star.r > 2.1) {
      ctx.globalAlpha *= 0.5;
      ctx.fillRect(x - star.r * 3.2, star.y - 0.5, star.r * 6.4, 1);
      ctx.fillRect(x - 0.5, star.y - star.r * 3.2, 1, star.r * 6.4);
    }
  }
  ctx.globalAlpha = 1;
}

function fillSky(ctx, stops) {
  const gradient = ctx.createLinearGradient(0, 0, 0, FLOOR_Y);
  stops.forEach(([offset, color]) => gradient.addColorStop(offset, color));
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, W, H);
}

function drawMountainRange(ctx, cameraX, depth, baseY, height, color, seed = 1) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-40, baseY + 80);
  const offset = -cameraX * depth;
  const span = 1700;
  for (let i = 0; i <= 18; i += 1) {
    const x = offset + (i / 18) * span - 180;
    const peak = baseY - height * (0.35 + 0.65 * Math.abs(Math.sin(i * 1.73 + seed)));
    ctx.lineTo(x, peak);
    ctx.lineTo(x + span / 36, baseY - height * 0.18);
  }
  ctx.lineTo(span, baseY + 80);
  ctx.closePath();
  ctx.fill();
}

function drawPillar(ctx, x, y, width, height, topColor, bodyColor, capColor) {
  const g = ctx.createLinearGradient(x - width / 2, 0, x + width / 2, 0);
  g.addColorStop(0, bodyColor);
  g.addColorStop(0.45, topColor);
  g.addColorStop(1, bodyColor);
  ctx.fillStyle = g;
  ctx.fillRect(x - width / 2, y - height, width, height);
  ctx.fillStyle = capColor;
  ctx.fillRect(x - width * 0.62, y - height - 10, width * 1.24, 12);
  ctx.fillRect(x - width * 0.62, y - 10, width * 1.24, 12);
  ctx.globalAlpha = 0.4;
  ctx.fillStyle = '#000000';
  for (let i = 1; i < 4; i += 1) {
    ctx.fillRect(x - width * 0.36 + i * width * 0.22, y - height + 8, 2, height - 16);
  }
  ctx.globalAlpha = 1;
}

function drawAsgard(ctx, cameraX, time) {
  fillSky(ctx, [
    [0, '#06081c'],
    [0.38, '#1b1745'],
    [0.68, '#6c2f63'],
    [0.86, '#df7a58'],
    [1, '#f7bd72'],
  ]);
  drawStars(ctx, cameraX, time, { maxY: 360, colors: ['#ffffff', '#ffe9bd', '#c7d8ff'] });

  // Distant golden realm glow.
  const horizon = ctx.createRadialGradient(W * 0.68 - cameraX * 0.04, 500, 20, W * 0.68 - cameraX * 0.04, 500, 460);
  horizon.addColorStop(0, 'rgba(255, 210, 122, 0.5)');
  horizon.addColorStop(0.5, 'rgba(240, 130, 100, 0.16)');
  horizon.addColorStop(1, 'rgba(240, 130, 100, 0)');
  ctx.fillStyle = horizon;
  ctx.fillRect(0, 120, W, 520);

  // Great moon.
  const moonX = 1000 - cameraX * 0.045;
  const moonY = 146;
  const moonGlow = ctx.createRadialGradient(moonX, moonY, 20, moonX, moonY, 165);
  moonGlow.addColorStop(0, 'rgba(255, 240, 205, 0.3)');
  moonGlow.addColorStop(1, 'rgba(255, 240, 205, 0)');
  ctx.fillStyle = moonGlow;
  ctx.beginPath();
  ctx.arc(moonX, moonY, 165, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffeccb';
  ctx.beginPath();
  ctx.arc(moonX, moonY, 76, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(203, 158, 124, 0.25)';
  ctx.beginPath();
  ctx.arc(moonX - 22, moonY - 16, 18, 0, Math.PI * 2);
  ctx.arc(moonX + 30, moonY + 13, 25, 0, Math.PI * 2);
  ctx.arc(moonX + 3, moonY - 36, 11, 0, Math.PI * 2);
  ctx.fill();

  // Aurora ribbons.
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let ribbon = 0; ribbon < 3; ribbon += 1) {
    const shift = time * (10 + ribbon * 4) + ribbon * 2;
    const gradient = ctx.createLinearGradient(0, 80, 0, 390);
    gradient.addColorStop(0, 'rgba(140, 255, 226, 0)');
    gradient.addColorStop(0.45, ribbon === 1 ? 'rgba(185, 146, 255, 0.2)' : 'rgba(121, 255, 218, 0.18)');
    gradient.addColorStop(1, 'rgba(121, 255, 218, 0)');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.moveTo(-100 - cameraX * 0.05, 170 + ribbon * 36);
    for (let x = -100; x <= W + 140; x += 90) {
      ctx.lineTo(
        x - cameraX * 0.05,
        168 + ribbon * 34 + Math.sin(x * 0.0045 + shift) * 58 + Math.sin(x * 0.011 + ribbon) * 18,
      );
    }
    ctx.lineTo(W + 140, 420);
    ctx.lineTo(-100, 420);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Mountain ranges.
  drawMountainRange(ctx, cameraX, 0.11, 548, 185, '#211b49', 0.4);
  drawMountainRange(ctx, cameraX + 260, 0.2, 570, 150, '#171638', 2.1);

  // Asgardian palace silhouette with golden lit spires.
  const palaceX = 870 - cameraX * 0.27;
  ctx.save();
  ctx.translate(palaceX, 0);
  ctx.fillStyle = '#12112c';
  ctx.beginPath();
  ctx.moveTo(-310, 590);
  ctx.lineTo(-270, 500);
  ctx.lineTo(-235, 500);
  ctx.lineTo(-235, 410);
  ctx.lineTo(-205, 410);
  ctx.lineTo(-190, 345);
  ctx.lineTo(-172, 410);
  ctx.lineTo(-132, 410);
  ctx.lineTo(-132, 480);
  ctx.lineTo(-95, 480);
  ctx.lineTo(-80, 305);
  ctx.lineTo(-62, 370);
  ctx.lineTo(-38, 370);
  ctx.lineTo(-24, 250);
  ctx.lineTo(-8, 315);
  ctx.lineTo(18, 315);
  ctx.lineTo(36, 205);
  ctx.lineTo(54, 315);
  ctx.lineTo(80, 315);
  ctx.lineTo(96, 250);
  ctx.lineTo(110, 370);
  ctx.lineTo(136, 370);
  ctx.lineTo(152, 305);
  ctx.lineTo(167, 480);
  ctx.lineTo(204, 480);
  ctx.lineTo(204, 410);
  ctx.lineTo(244, 410);
  ctx.lineTo(259, 345);
  ctx.lineTo(274, 410);
  ctx.lineTo(304, 410);
  ctx.lineTo(304, 500);
  ctx.lineTo(340, 500);
  ctx.lineTo(385, 590);
  ctx.closePath();
  ctx.fill();
  // Lit windows.
  ctx.fillStyle = 'rgba(255, 208, 110, 0.86)';
  for (let i = 0; i < 15; i += 1) {
    const wx = -230 + i * 38 + Math.sin(i * 2.2) * 7;
    const wy = 430 + (i % 3) * 28;
    ctx.globalAlpha = 0.5 + 0.4 * Math.sin(time * 2 + i);
    ctx.fillRect(wx, wy, 4, 15);
    ctx.fillRect(wx - 2, wy + 3, 8, 9);
  }
  ctx.globalAlpha = 1;
  // Golden spires.
  ctx.strokeStyle = '#efc36a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(36, 205);
  ctx.lineTo(36, 160);
  ctx.moveTo(-24, 250);
  ctx.lineTo(-24, 214);
  ctx.moveTo(152, 305);
  ctx.lineTo(152, 272);
  ctx.stroke();
  for (const [sx, sy] of [[36, 154], [-24, 208], [152, 266]]) {
    const glow = ctx.createRadialGradient(sx, sy, 1, sx, sy, 28);
    glow.addColorStop(0, 'rgba(255, 227, 152, 0.95)');
    glow.addColorStop(0.3, 'rgba(255, 202, 94, 0.42)');
    glow.addColorStop(1, 'rgba(255, 202, 94, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(sx, sy, 28, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Rainbow bridge glow near the floor.
  const bridge = ctx.createLinearGradient(0, 520, W, 590);
  bridge.addColorStop(0, 'rgba(255, 101, 132, 0)');
  bridge.addColorStop(0.25, 'rgba(255, 170, 110, 0.24)');
  bridge.addColorStop(0.5, 'rgba(255, 230, 140, 0.3)');
  bridge.addColorStop(0.75, 'rgba(130, 210, 255, 0.22)');
  bridge.addColorStop(1, 'rgba(170, 130, 255, 0)');
  ctx.fillStyle = bridge;
  ctx.beginPath();
  ctx.moveTo(0, 555);
  ctx.quadraticCurveTo(W * 0.5, 505, W, 555);
  ctx.lineTo(W, 602);
  ctx.lineTo(0, 602);
  ctx.closePath();
  ctx.fill();
}

function drawUltron(ctx, cameraX, time) {
  fillSky(ctx, [
    [0, '#03050b'],
    [0.42, '#0a1426'],
    [0.78, '#1b1c35'],
    [1, '#3b1825'],
  ]);
  drawStars(ctx, cameraX, time, { maxY: 260, colors: ['#bcd6ff', '#ffffff'] });

  // Red machine haze.
  const haze = ctx.createRadialGradient(W * 0.5 - cameraX * 0.05, 520, 30, W * 0.5 - cameraX * 0.05, 520, 620);
  haze.addColorStop(0, 'rgba(255, 80, 64, 0.22)');
  haze.addColorStop(0.6, 'rgba(255, 90, 50, 0.06)');
  haze.addColorStop(1, 'rgba(255, 90, 50, 0)');
  ctx.fillStyle = haze;
  ctx.fillRect(0, 0, W, H);

  // Distant city silhouettes.
  const farOffset = -cameraX * 0.1;
  for (let layer = 0; layer < 2; layer += 1) {
    const depth = layer === 0 ? 0.1 : 0.19;
    const alpha = layer === 0 ? 1 : 0.9;
    ctx.globalAlpha = alpha;
    for (let i = 0; i < 18; i += 1) {
      const seed = i * 7.3 + layer * 19;
      const bw = 46 + (Math.sin(seed) * 0.5 + 0.5) * 68;
      const bh = 110 + (Math.cos(seed * 1.7) * 0.5 + 0.5) * 260;
      const bx = wrapX(i * 126 + layer * 61 - cameraX * depth, 2200) - 260;
      const by = FLOOR_Y - bh;
      ctx.fillStyle = layer === 0 ? '#09101f' : '#0d1528';
      ctx.fillRect(bx, by, bw, bh + 40);
      if (Math.sin(seed * 2.1) > 0.25) ctx.fillRect(bx + bw * 0.38, by - 32, bw * 0.24, 32);
      if (Math.sin(seed * 3.2) > 0.4) ctx.fillRect(bx + bw * 0.46, by - 62, 4, 32);
      // Lit windows.
      for (let row = 0; row < Math.floor(bh / 34); row += 1) {
        for (let col = 0; col < Math.floor(bw / 18); col += 1) {
          const lit = Math.sin(seed + row * 1.3 + col * 2.6) > 0.62;
          if (!lit) continue;
          ctx.fillStyle = Math.sin(seed + row + col) > 0.2 ? 'rgba(255, 109, 80, 0.72)' : 'rgba(255, 188, 95, 0.58)';
          ctx.fillRect(bx + 8 + col * 17, by + 16 + row * 30, 6, 10);
        }
      }
    }
  }
  ctx.globalAlpha = 1;

  // Mid-ground Ultron foundry: giant gear silhouettes and skeletal towers.
  const mid = -cameraX * 0.3;
  ctx.save();
  ctx.translate(mid, 0);
  for (let i = 0; i < 5; i += 1) {
    const gx = 170 + i * 330;
    const gy = 440 + Math.sin(i * 1.4) * 40;
    const radius = 84 + (i % 2) * 24;
    ctx.save();
    ctx.translate(gx, gy);
    ctx.rotate(time * (i % 2 === 0 ? 0.14 : -0.1));
    ctx.fillStyle = 'rgba(9, 17, 31, 0.92)';
    ctx.strokeStyle = 'rgba(76, 106, 150, 0.38)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let tooth = 0; tooth < 28; tooth += 1) {
      const angle = (tooth / 28) * Math.PI * 2;
      const r = tooth % 2 === 0 ? radius : radius - 14;
      const px = Math.cos(angle) * r;
      const py = Math.sin(angle) * r;
      if (tooth === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.34, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255, 83, 66, 0.45)';
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // Support gantry.
    ctx.strokeStyle = 'rgba(12, 22, 39, 0.95)';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(gx - radius - 16, 600);
    ctx.lineTo(gx - 14, gy + radius * 0.7);
    ctx.moveTo(gx + radius + 16, 600);
    ctx.lineTo(gx + 14, gy + radius * 0.7);
    ctx.stroke();
  }
  ctx.restore();

  // Horizontal laser security beams.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 4; i += 1) {
    const y = 150 + i * 96;
    const alpha = 0.05 + 0.05 * Math.sin(time * 2 + i);
    ctx.strokeStyle = `rgba(255, 86, 72, ${alpha})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y + Math.sin(time + i) * 12);
    ctx.stroke();
  }
  ctx.restore();

  // Circuit traces on the horizon.
  ctx.strokeStyle = 'rgba(95, 230, 255, 0.16)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < 7; i += 1) {
    const x = wrapX(i * 210 - cameraX * 0.18, 1500) - 80;
    const y = 520 + (i % 3) * 18;
    ctx.moveTo(x, y);
    ctx.lineTo(x + 70, y);
    ctx.lineTo(x + 92, y - 22);
    ctx.lineTo(x + 160, y - 22);
  }
  ctx.stroke();
  void farOffset;
}

function drawMaw(ctx, cameraX, time) {
  fillSky(ctx, [
    [0, '#05030f'],
    [0.35, '#160a34'],
    [0.7, '#3b1768'],
    [1, '#6d2a81'],
  ]);
  drawStars(ctx, cameraX, time, { maxY: 560, colors: ['#ffffff', '#e3c8ff', '#a9d7ff'] });

  // Nebula clouds.
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const clouds = [
    [310, 230, 380, 'rgba(140, 82, 255, 0.22)'],
    [980, 180, 330, 'rgba(255, 90, 190, 0.16)'],
    [700, 360, 420, 'rgba(70, 160, 255, 0.15)'],
  ];
  for (const [cx, cy, radius, color] of clouds) {
    const x = cx - cameraX * 0.05 + Math.sin(time * 0.22 + cx) * 20;
    const g = ctx.createRadialGradient(x, cy, 10, x, cy, radius);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - radius, cy - radius, radius * 2, radius * 2);
  }
  ctx.restore();

  // Shattered ringed moon.
  const planetX = 960 - cameraX * 0.08;
  const planetY = 196;
  ctx.save();
  ctx.translate(planetX, planetY);
  ctx.rotate(-0.28);
  const ringGlow = ctx.createLinearGradient(-220, 0, 220, 0);
  ringGlow.addColorStop(0, 'rgba(190, 145, 255, 0)');
  ringGlow.addColorStop(0.5, 'rgba(219, 185, 255, 0.52)');
  ringGlow.addColorStop(1, 'rgba(190, 145, 255, 0)');
  ctx.strokeStyle = ringGlow;
  ctx.lineWidth = 15;
  ctx.beginPath();
  ctx.ellipse(0, 0, 212, 42, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 222, 255, 0.3)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(0, 0, 178, 31, 0, 0, Math.PI * 2);
  ctx.stroke();

  const planet = ctx.createRadialGradient(-26, -24, 10, 0, 0, 98);
  planet.addColorStop(0, '#dcc5ff');
  planet.addColorStop(0.5, '#8c68c8');
  planet.addColorStop(1, '#2d1655');
  ctx.fillStyle = planet;
  ctx.beginPath();
  ctx.arc(0, 0, 88, -1.25, 1.25);
  ctx.lineTo(-14, 24);
  ctx.lineTo(-40, 6);
  ctx.lineTo(-2, -22);
  ctx.lineTo(-30, -48);
  ctx.closePath();
  ctx.fill();
  // Floating fragments.
  ctx.fillStyle = '#6e4fa6';
  for (let i = 0; i < 9; i += 1) {
    const a = i * 0.74 + 0.4;
    const dist = 102 + (i % 3) * 17 + Math.sin(time * 0.6 + i) * 4;
    const fx = Math.cos(a) * dist;
    const fy = Math.sin(a) * dist * 0.8;
    ctx.save();
    ctx.translate(fx, fy);
    ctx.rotate(a + time * 0.05);
    ctx.fillRect(-7 - (i % 3) * 3, -5, 16 + (i % 4) * 4, 11);
    ctx.restore();
  }
  ctx.restore();

  // Alien temple silhouettes.
  const templeX = 235 - cameraX * 0.24;
  ctx.save();
  ctx.translate(templeX, 0);
  ctx.fillStyle = '#12092b';
  ctx.beginPath();
  ctx.moveTo(-190, 600);
  ctx.lineTo(-140, 485);
  ctx.lineTo(-90, 455);
  ctx.lineTo(-84, 350);
  ctx.lineTo(-58, 310);
  ctx.lineTo(-34, 350);
  ctx.lineTo(-30, 455);
  ctx.lineTo(8, 470);
  ctx.lineTo(26, 225);
  ctx.lineTo(44, 470);
  ctx.lineTo(80, 455);
  ctx.lineTo(86, 342);
  ctx.lineTo(112, 290);
  ctx.lineTo(136, 342);
  ctx.lineTo(140, 455);
  ctx.lineTo(188, 490);
  ctx.lineTo(236, 600);
  ctx.closePath();
  ctx.fill();
  // Violet energy slits.
  ctx.fillStyle = 'rgba(197, 146, 255, 0.78)';
  for (let i = 0; i < 6; i += 1) {
    const sx = -58 + i * 38;
    const sy = 390 + (i % 2) * 30;
    ctx.globalAlpha = 0.45 + 0.35 * Math.sin(time * 2.4 + i * 1.3);
    ctx.beginPath();
    ctx.ellipse(sx, sy, 4, 17, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  // Floating rocks with parallax.
  for (const rock of FLOATING_ROCKS) {
    const x = wrapX(rock.x - cameraX * rock.depth, WORLD_WIDTH) - 160;
    if (x < -100 || x > W + 100) continue;
    const y = rock.y + Math.sin(time * 0.8 + rock.phase) * 12;
    drawRock(ctx, x, y, rock.size, rock.tilt, '#241342', '#4d2a7a', 'rgba(187, 137, 255, 0.25)');
  }

  drawMountainRange(ctx, cameraX, 0.24, 610, 170, '#160b32', 1.7);
}

function drawRock(ctx, x, y, size, tilt, dark, light, edge) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  const gradient = ctx.createLinearGradient(-size, -size, size, size);
  gradient.addColorStop(0, light);
  gradient.addColorStop(1, dark);
  ctx.fillStyle = gradient;
  ctx.strokeStyle = edge;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-size, 0.2 * size);
  ctx.lineTo(-size * 0.45, -size * 0.72);
  ctx.lineTo(size * 0.24, -size * 0.9);
  ctx.lineTo(size, -size * 0.12);
  ctx.lineTo(size * 0.55, size * 0.62);
  ctx.lineTo(-size * 0.18, size * 0.86);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawThanos(ctx, cameraX, time) {
  fillSky(ctx, [
    [0, '#110819'],
    [0.35, '#351032'],
    [0.65, '#7a2342'],
    [0.86, '#d8603c'],
    [1, '#f5a65b'],
  ]);
  drawStars(ctx, cameraX, time, { maxY: 250, colors: ['#ffe9d2', '#ffd2b0'] });

  // Low sun.
  const sunX = 320 - cameraX * 0.045;
  const sunY = 458;
  const sunGlow = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 290);
  sunGlow.addColorStop(0, 'rgba(255, 224, 162, 0.8)');
  sunGlow.addColorStop(0.25, 'rgba(255, 166, 86, 0.38)');
  sunGlow.addColorStop(1, 'rgba(255, 120, 60, 0)');
  ctx.fillStyle = sunGlow;
  ctx.fillRect(0, 150, W, 500);
  ctx.fillStyle = '#ffd38b';
  ctx.beginPath();
  ctx.arc(sunX, sunY, 108, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 157, 83, 0.55)';
  ctx.beginPath();
  ctx.arc(sunX + 18, sunY + 16, 108, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffd38b';
  ctx.beginPath();
  ctx.arc(sunX, sunY, 92, 0, Math.PI * 2);
  ctx.fill();

  // Ringed planet.
  const ringX = 1000 - cameraX * 0.06;
  const ringY = 145;
  ctx.save();
  ctx.translate(ringX, ringY);
  ctx.rotate(0.32);
  ctx.strokeStyle = 'rgba(255, 185, 133, 0.34)';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.ellipse(0, 0, 138, 26, 0, 0, Math.PI * 2);
  ctx.stroke();
  const planet = ctx.createRadialGradient(-22, -24, 8, 0, 0, 58);
  planet.addColorStop(0, '#ffbd8d');
  planet.addColorStop(0.55, '#a94a67');
  planet.addColorStop(1, '#3e1d4a');
  ctx.fillStyle = planet;
  ctx.beginPath();
  ctx.arc(0, 0, 54, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Jagged alien ruins skyline.
  drawMountainRange(ctx, cameraX, 0.14, 590, 185, '#2b1236', 2.7);
  drawMountainRange(ctx, cameraX + 300, 0.24, 600, 130, '#1c0b2a', 0.9);

  // Ruined titan archway on the right.
  const archX = 880 - cameraX * 0.3;
  ctx.save();
  ctx.translate(archX, 0);
  ctx.fillStyle = '#160a25';
  ctx.beginPath();
  ctx.moveTo(-170, 600);
  ctx.lineTo(-150, 390);
  ctx.lineTo(-132, 330);
  ctx.quadraticCurveTo(0, 130, 132, 330);
  ctx.lineTo(150, 390);
  ctx.lineTo(170, 600);
  ctx.lineTo(88, 600);
  ctx.lineTo(76, 430);
  ctx.quadraticCurveTo(0, 250, -76, 430);
  ctx.lineTo(-88, 600);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 166, 98, 0.23)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-150, 390);
  ctx.lineTo(-132, 330);
  ctx.quadraticCurveTo(0, 130, 132, 330);
  ctx.lineTo(150, 390);
  ctx.stroke();
  // Broken upper spikes.
  ctx.fillStyle = '#160a25';
  for (const [sx, sy, sw, sh] of [[-126, 320, 18, 110], [102, 310, 20, 95], [-44, 225, 14, 75]]) {
    ctx.beginPath();
    ctx.moveTo(sx, sy + 80);
    ctx.lineTo(sx + sw * 0.5, sy - sh);
    ctx.lineTo(sx + sw, sy + 80);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Broken floating monoliths.
  const floatX = 480 - cameraX * 0.22;
  for (let i = 0; i < 4; i += 1) {
    const x = floatX + i * 74;
    const y = 280 + Math.sin(time * 0.7 + i * 1.4) * 14 + i * 26;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.18 + i * 0.12);
    ctx.fillStyle = '#1c0c2b';
    ctx.fillRect(-11, -38, 22, 74);
    ctx.fillStyle = 'rgba(255, 171, 104, 0.5)';
    ctx.fillRect(-3, -16, 5, 26);
    ctx.restore();
  }

  // Embers.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 28; i += 1) {
    const seed = i * 9.71;
    const x = wrapX(seed * 137 - cameraX * (0.2 + (i % 4) * 0.06), W + 80) - 40;
    const y = 560 - ((time * (18 + (i % 5) * 9) + seed * 90) % 520);
    const alpha = 0.3 + 0.35 * Math.abs(Math.sin(time * 2 + i));
    ctx.fillStyle = `rgba(255, 154, 82, ${alpha})`;
    ctx.beginPath();
    ctx.arc(x, y, 1.5 + (i % 3), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawDoom(ctx, cameraX, time) {
  fillSky(ctx, [
    [0, '#020906'],
    [0.42, '#071a13'],
    [0.8, '#0c2a1d'],
    [1, '#143a27'],
  ]);

  // Lightning-lit gothic windows.
  const windowPositions = [235, 640, 1045];
  for (let i = 0; i < windowPositions.length; i += 1) {
    const wx = windowPositions[i] - cameraX * 0.13;
    const wy = 330;
    const ww = 164;
    const wh = 360;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(wx - ww / 2, wy + wh);
    ctx.lineTo(wx - ww / 2, wy - 118);
    ctx.quadraticCurveTo(wx - ww / 2, wy - 206, wx, wy - 236);
    ctx.quadraticCurveTo(wx + ww / 2, wy - 206, wx + ww / 2, wy - 118);
    ctx.lineTo(wx + ww / 2, wy + wh);
    ctx.closePath();
    const glass = ctx.createLinearGradient(0, wy - 236, 0, wy + wh);
    const flicker = 0.82 + 0.18 * Math.sin(time * 1.7 + i * 2);
    glass.addColorStop(0, `rgba(118, 255, 178, ${0.22 * flicker})`);
    glass.addColorStop(0.5, `rgba(46, 155, 110, ${0.2 * flicker})`);
    glass.addColorStop(1, 'rgba(5, 22, 16, 0.09)');
    ctx.fillStyle = glass;
    ctx.fill();
    ctx.clip();
    // Storm cloud texture + lightning flash inside glass.
    ctx.strokeStyle = 'rgba(176, 255, 208, 0.2)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(wx, wy - 216);
    ctx.lineTo(wx, wy + wh);
    ctx.moveTo(wx - ww / 2, wy - 40);
    ctx.quadraticCurveTo(wx, wy - 128, wx + ww / 2, wy - 40);
    ctx.moveTo(wx - ww / 2, wy + 132);
    ctx.quadraticCurveTo(wx, wy + 44, wx + ww / 2, wy + 132);
    ctx.stroke();
    const flash = Math.pow(Math.max(0, Math.sin(time * 1.1 + i * 2.3)), 16);
    if (flash > 0.05) {
      ctx.strokeStyle = `rgba(215, 255, 231, ${flash * 0.9})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      let lx = wx + 18;
      let ly = wy - 218;
      ctx.moveTo(lx, ly);
      for (let seg = 0; seg < 6; seg += 1) {
        lx += (seg % 2 === 0 ? -1 : 1) * (18 + (seg * 13) % 20);
        ly += 48;
        ctx.lineTo(lx, ly);
      }
      ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(141, 205, 166, 0.26)';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(wx - ww / 2, wy + wh);
    ctx.lineTo(wx - ww / 2, wy - 118);
    ctx.quadraticCurveTo(wx - ww / 2, wy - 206, wx, wy - 236);
    ctx.quadraticCurveTo(wx + ww / 2, wy - 206, wx + ww / 2, wy - 118);
    ctx.lineTo(wx + ww / 2, wy + wh);
    ctx.stroke();
  }

  // Stone columns / arches.
  for (let i = 0; i < 4; i += 1) {
    const px = wrapX(i * 340 + 58 - cameraX * 0.3, 1360) - 130;
    drawPillar(ctx, px, 602, 58, 620, '#244234', '#0a1c15', '#2d4d3b');
    // Hanging emerald brazier.
    const glow = ctx.createRadialGradient(px, 268, 2, px, 268, 62);
    glow.addColorStop(0, 'rgba(150, 255, 190, 0.85)');
    glow.addColorStop(0.3, 'rgba(70, 226, 138, 0.3)');
    glow.addColorStop(1, 'rgba(70, 226, 138, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(px, 268, 62, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#b9ffd1';
    ctx.beginPath();
    ctx.ellipse(px, 266 + Math.sin(time * 8 + i) * 2, 7, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 242, 188, 0.9)';
    ctx.beginPath();
    ctx.ellipse(px, 270, 3.5, 7, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Giant throne silhouette in the center background.
  const tx = 660 - cameraX * 0.2;
  ctx.save();
  ctx.translate(tx, 0);
  ctx.fillStyle = 'rgba(4, 15, 11, 0.88)';
  ctx.beginPath();
  ctx.moveTo(-220, 600);
  ctx.lineTo(-190, 420);
  ctx.lineTo(-150, 385);
  ctx.lineTo(-150, 290);
  ctx.lineTo(-112, 250);
  ctx.lineTo(-104, 165);
  ctx.lineTo(-72, 205);
  ctx.lineTo(-58, 128);
  ctx.lineTo(-20, 188);
  ctx.lineTo(0, 84);
  ctx.lineTo(20, 188);
  ctx.lineTo(58, 128);
  ctx.lineTo(72, 205);
  ctx.lineTo(104, 165);
  ctx.lineTo(112, 250);
  ctx.lineTo(150, 290);
  ctx.lineTo(150, 385);
  ctx.lineTo(190, 420);
  ctx.lineTo(220, 600);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 197, 83, 0.22)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-220, 600);
  ctx.lineTo(-190, 420);
  ctx.lineTo(-150, 385);
  ctx.lineTo(-150, 290);
  ctx.lineTo(-112, 250);
  ctx.lineTo(-104, 165);
  ctx.lineTo(-72, 205);
  ctx.lineTo(-58, 128);
  ctx.lineTo(-20, 188);
  ctx.lineTo(0, 84);
  ctx.lineTo(20, 188);
  ctx.lineTo(58, 128);
  ctx.lineTo(72, 205);
  ctx.lineTo(104, 165);
  ctx.lineTo(112, 250);
  ctx.lineTo(150, 290);
  ctx.lineTo(150, 385);
  ctx.lineTo(190, 420);
  ctx.lineTo(220, 600);
  ctx.stroke();
  ctx.restore();

  // Floating emerald motes.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 24; i += 1) {
    const seed = i * 8.37;
    const x = wrapX(seed * 127 - cameraX * 0.2, W + 80) - 40;
    const y = 580 - ((time * (12 + (i % 4) * 7) + seed * 74) % 520);
    ctx.fillStyle = `rgba(115, 255, 174, ${0.22 + 0.3 * Math.abs(Math.sin(time * 1.6 + i))})`;
    ctx.beginPath();
    ctx.arc(x, y, 1.4 + (i % 3), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

const THEMES = Object.freeze({
  asgard: { draw: drawAsgard, floor: ['#3a2c55', '#171128', '#f0bf68'], accent: '#f2c66d', mote: 'rgba(255, 214, 140,' },
  ultron: { draw: drawUltron, floor: ['#1c2739', '#080d17', '#ff6a56'], accent: '#ff7a5c', mote: 'rgba(255, 150, 110,' },
  maw: { draw: drawMaw, floor: ['#2c1a52', '#0e0722', '#bd8dff'], accent: '#c59aff', mote: 'rgba(197, 154, 255,' },
  thanos: { draw: drawThanos, floor: ['#3a1e36', '#160a18', '#ff9f5a'], accent: '#ffb06b', mote: 'rgba(255, 160, 95,' },
  doom: { draw: drawDoom, floor: ['#17382a', '#07110d', '#70e39e'], accent: '#70e39e', mote: 'rgba(120, 255, 178,' },
});

export function getThemeAccent(theme) {
  return (THEMES[theme] ?? THEMES.asgard).accent;
}

/** Draws the parallax sky, far, and mid layers for the active encounter. */
export function drawBackground(ctx, theme, cameraX, time) {
  const entry = THEMES[theme] ?? THEMES.asgard;
  ctx.save();
  entry.draw(ctx, cameraX, time);

  // Soft atmospheric depth fade near horizon.
  const fade = ctx.createLinearGradient(0, 420, 0, FLOOR_Y);
  fade.addColorStop(0, 'rgba(3, 5, 12, 0)');
  fade.addColorStop(1, 'rgba(3, 5, 12, 0.46)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 420, W, FLOOR_Y - 420);
  ctx.restore();
}

/** Draws the arena floor plane and glowing world-space boundary pylons. */
export function drawFloor(ctx, theme, cameraX, time) {
  const entry = THEMES[theme] ?? THEMES.asgard;
  const [top, bottom, accent] = entry.floor;

  // Floor slab.
  const floor = ctx.createLinearGradient(0, FLOOR_Y, 0, H);
  floor.addColorStop(0, top);
  floor.addColorStop(1, bottom);
  ctx.fillStyle = floor;
  ctx.fillRect(-120, FLOOR_Y, W + 240, H - FLOOR_Y + 4);

  // Upper lip highlight.
  ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.fillRect(-120, FLOOR_Y, W + 240, 3);
  ctx.fillStyle = accent;
  ctx.globalAlpha = 0.72;
  ctx.fillRect(-120, FLOOR_Y - 2, W + 240, 2);
  ctx.globalAlpha = 1;

  // Perspective deck lines moving with the camera.
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, FLOOR_Y + 2, W, H - FLOOR_Y);
  ctx.clip();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
  ctx.lineWidth = 2;
  const tile = 156;
  const startX = -((cameraX % tile) + tile) % tile;
  for (let x = startX - tile; x < W + tile; x += tile) {
    ctx.beginPath();
    ctx.moveTo(x, FLOOR_Y + 2);
    ctx.lineTo(x - 70, H);
    ctx.stroke();
  }
  for (let i = 0; i < 4; i += 1) {
    const y = FLOOR_Y + 24 + i * i * 9 + i * 16;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.globalAlpha = 0.42 + i * 0.16;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // World-space runes / hazard dashes.
  ctx.translate(-cameraX, 0);
  const worldTile = 320;
  const firstTile = Math.floor(Math.max(0, cameraX - 80) / worldTile) * worldTile;
  for (let x = firstTile; x < cameraX + W + 100; x += worldTile) {
    ctx.save();
    ctx.translate(x + 90, FLOOR_Y + 52);
    ctx.globalAlpha = 0.32 + 0.16 * Math.sin(time * 2 + x * 0.01);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3;
    if (theme === 'doom' || theme === 'maw') {
      ctx.beginPath();
      ctx.arc(0, 0, 20, 0, Math.PI * 2);
      ctx.moveTo(-13, 10);
      ctx.lineTo(0, -14);
      ctx.lineTo(13, 10);
      ctx.moveTo(-20, 0);
      ctx.lineTo(20, 0);
      ctx.stroke();
    } else if (theme === 'ultron') {
      ctx.fillStyle = accent;
      for (let i = 0; i < 5; i += 1) ctx.fillRect(i * 22, -4, 13, 8);
    } else {
      ctx.beginPath();
      ctx.moveTo(-26, 8);
      ctx.lineTo(0, -12);
      ctx.lineTo(26, 8);
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();

  // Soft shadow band under actors' feet.
  const shadow = ctx.createLinearGradient(0, FLOOR_Y - 8, 0, FLOOR_Y + 34);
  shadow.addColorStop(0, 'rgba(0, 0, 0, 0)');
  shadow.addColorStop(0.35, 'rgba(0, 0, 0, 0.34)');
  shadow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = shadow;
  ctx.fillRect(0, FLOOR_Y - 10, W, 50);

  // Arena boundary pylons, drawn in world space.
  ctx.save();
  ctx.translate(-cameraX, 0);
  for (const [boundary, dir] of [[ARENA_LEFT - 34, 1], [ARENA_RIGHT + 34, -1]]) {
    const x = boundary;
    if (x < cameraX - 80 || x > cameraX + W + 80) continue;
    const glow = ctx.createRadialGradient(x, FLOOR_Y - 86, 6, x, FLOOR_Y - 86, 104);
    glow.addColorStop(0, theme === 'ultron' || theme === 'thanos' ? 'rgba(255, 118, 84, 0.4)' : theme === 'maw' ? 'rgba(190, 130, 255, 0.4)' : 'rgba(255, 216, 134, 0.38)');
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x - 104, FLOOR_Y - 190, 208, 208);
    const post = ctx.createLinearGradient(x - 12, 0, x + 12, 0);
    post.addColorStop(0, '#141827');
    post.addColorStop(0.5, '#57627b');
    post.addColorStop(1, '#0c101b');
    ctx.fillStyle = post;
    ctx.fillRect(x - 12, FLOOR_Y - 152, 24, 154);
    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.82;
    for (let i = 0; i < 4; i += 1) ctx.fillRect(x - 6, FLOOR_Y - 132 + i * 28, 12, 9);
    ctx.beginPath();
    ctx.moveTo(x - 18, FLOOR_Y - 152);
    ctx.lineTo(x, FLOOR_Y - 184);
    ctx.lineTo(x + 18, FLOOR_Y - 152);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
    void dir;
  }
  ctx.restore();
}

/** Ambient motes, soft spotlights, and a cinematic vignette over the scene. */
export function drawForeground(ctx, theme, cameraX, time, { reduceMotion = false } = {}) {
  const entry = THEMES[theme] ?? THEMES.asgard;

  if (!reduceMotion) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const mote of MOTES) {
      const x = wrapX(mote.x - cameraX * mote.depth + Math.sin(time * 0.6 + mote.phase) * mote.drift, W + 260) - 130;
      const y = wrapX(mote.y - time * mote.speed, 640) + 40;
      ctx.fillStyle = `${entry.mote} ${0.12 + 0.16 * Math.abs(Math.sin(time + mote.phase))})`;
      ctx.beginPath();
      ctx.arc(x, y, mote.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Floor-level atmospheric wash tinted by theme.
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const wash = ctx.createLinearGradient(0, FLOOR_Y - 60, 0, FLOOR_Y + 40);
  wash.addColorStop(0, 'rgba(0,0,0,0)');
  wash.addColorStop(0.5, `${entry.mote} 0.045)`);
  wash.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = wash;
  ctx.fillRect(0, FLOOR_Y - 60, W, 100);
  ctx.restore();

  // Vignette.
  const vignette = ctx.createRadialGradient(W * 0.5, H * 0.48, H * 0.32, W * 0.5, H * 0.48, H * 0.95);
  vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vignette.addColorStop(0.72, 'rgba(2, 4, 10, 0.16)');
  vignette.addColorStop(1, 'rgba(2, 4, 10, 0.7)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, W, H);
}
