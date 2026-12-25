import { clamp } from '../utils/math.js';

const MAX_PARTICLES = 420;

/**
 * Lightweight, pooled-ish particle and floating-text system owned by the
 * presentation layer. All coordinates are world pixels. It never reads or
 * mutates gameplay state.
 */
export class ParticleSystem {
  constructor({ random = Math.random, maxParticles = MAX_PARTICLES } = {}) {
    this.random = random;
    this.maxParticles = maxParticles;
    this.particles = [];
    this.texts = [];
    this.lines = [];
    this.rings = [];
    this.slashes = [];
  }

  clear() {
    this.particles.length = 0;
    this.texts.length = 0;
    this.lines.length = 0;
    this.rings.length = 0;
    this.slashes.length = 0;
  }

  rand(min, max) {
    return min + (max - min) * this.random();
  }

  burst(x, y, {
    count = 12,
    colors = ['#ffffff', '#ffc247'],
    speed = [120, 420],
    angle = [0, Math.PI * 2],
    size = [2, 5],
    life = [0.25, 0.6],
    gravity = 520,
    drag = 1.8,
    glow = false,
    shape = 'spark',
  } = {}) {
    const room = this.maxParticles - this.particles.length;
    const total = Math.max(0, Math.min(count, room));
    for (let i = 0; i < total; i += 1) {
      const a = this.rand(angle[0], angle[1]);
      const v = this.rand(speed[0], speed[1]);
      const ttl = this.rand(life[0], life[1]);
      this.particles.push({
        x: x + this.rand(-5, 5),
        y: y + this.rand(-5, 5),
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        gravity,
        drag,
        size: this.rand(size[0], size[1]),
        life: ttl,
        maxLife: ttl,
        color: colors[Math.floor(this.random() * colors.length)],
        glow,
        shape,
        rotation: this.rand(0, Math.PI * 2),
        spin: this.rand(-9, 9),
      });
    }
  }

  dust(x, y, { count = 6, color = '#d9c8a5', direction = 0 } = {}) {
    this.burst(x, y, {
      count,
      colors: [color, '#ffffff'],
      speed: [40, 190],
      angle: direction === 0
        ? [-Math.PI * 0.9, -Math.PI * 0.1]
        : direction > 0
          ? [-Math.PI * 0.35, Math.PI * 0.12]
          : [Math.PI * 0.88, Math.PI * 1.35],
      size: [3, 8],
      life: [0.3, 0.7],
      gravity: 80,
      drag: 3.2,
      shape: 'circle',
    });
  }

  ring(x, y, {
    radius = 18,
    endRadius = 150,
    color = '#ffffff',
    width = 5,
    life = 0.4,
    fill = false,
    delay = 0,
  } = {}) {
    this.rings.push({
      x, y, radius, endRadius, color, width, life, maxLife: life, fill, delay,
    });
  }

  slash(x, y, {
    facing = 1,
    radius = 95,
    startAngle = -1.2,
    endAngle = 1.0,
    color = '#ffffff',
    width = 14,
    life = 0.22,
    innerRadius = 34,
  } = {}) {
    this.slashes.push({
      x, y, facing, radius, startAngle, endAngle, color, width, life, maxLife: life, innerRadius,
    });
  }

  lightning(x1, y1, x2, y2, {
    color = '#9bdcff',
    width = 5,
    life = 0.22,
    jaggedness = 26,
    glow = true,
  } = {}) {
    const points = [{ x: x1, y: y1 }];
    const segments = 7;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const length = Math.hypot(dx, dy) || 1;
    const nx = -dy / length;
    const ny = dx / length;
    for (let i = 1; i < segments; i += 1) {
      const t = i / segments;
      const jitter = this.rand(-jaggedness, jaggedness) * Math.sin(Math.PI * t);
      points.push({ x: x1 + dx * t + nx * jitter, y: y1 + dy * t + ny * jitter });
    }
    points.push({ x: x2, y: y2 });
    this.lines.push({ points, color, width, life, maxLife: life, glow });
  }

  text(x, y, text, {
    color = '#ffffff',
    size = 24,
    life = 0.9,
    vy = -85,
    vx = 0,
    weight = 900,
    stroke = 'rgba(5, 8, 18, 0.9)',
    scalePop = true,
  } = {}) {
    if (this.texts.length > 36) this.texts.shift();
    this.texts.push({
      x, y, text, color, size, life, maxLife: life, vy, vx, weight, stroke, scalePop,
    });
  }

  update(dt) {
    const step = Math.min(dt, 0.05);
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i];
      p.life -= step;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * step;
      const dragFactor = Math.max(0, 1 - p.drag * step);
      p.vx *= dragFactor;
      p.vy *= dragFactor;
      p.x += p.vx * step;
      p.y += p.vy * step;
      p.rotation += p.spin * step;
    }

    for (let i = this.rings.length - 1; i >= 0; i -= 1) {
      const ring = this.rings[i];
      if (ring.delay > 0) {
        ring.delay -= step;
        continue;
      }
      ring.life -= step;
      if (ring.life <= 0) this.rings.splice(i, 1);
    }

    for (let i = this.slashes.length - 1; i >= 0; i -= 1) {
      this.slashes[i].life -= step;
      if (this.slashes[i].life <= 0) this.slashes.splice(i, 1);
    }

    for (let i = this.lines.length - 1; i >= 0; i -= 1) {
      this.lines[i].life -= step;
      if (this.lines[i].life <= 0) this.lines.splice(i, 1);
    }

    for (let i = this.texts.length - 1; i >= 0; i -= 1) {
      const t = this.texts[i];
      t.life -= step;
      if (t.life <= 0) {
        this.texts.splice(i, 1);
        continue;
      }
      t.y += t.vy * step;
      t.x += t.vx * step;
      t.vy *= Math.max(0, 1 - 2.2 * step);
    }
  }

  draw(ctx, cameraX = 0, { reduceMotion = false } = {}) {
    ctx.save();
    ctx.translate(-cameraX, 0);

    for (const ring of this.rings) {
      if (ring.delay > 0) continue;
      const t = 1 - clamp(ring.life / ring.maxLife, 0, 1);
      const eased = 1 - (1 - t) * (1 - t);
      const radius = ring.radius + (ring.endRadius - ring.radius) * eased;
      const alpha = clamp(ring.life / ring.maxLife, 0, 1);
      ctx.globalAlpha = alpha * 0.85;
      ctx.strokeStyle = ring.color;
      ctx.lineWidth = Math.max(1, ring.width * (1 - t * 0.6));
      ctx.beginPath();
      ctx.ellipse(ring.x, ring.y, radius, radius * 0.52, 0, 0, Math.PI * 2);
      if (ring.fill) {
        ctx.globalAlpha = alpha * 0.16;
        ctx.fillStyle = ring.color;
        ctx.fill();
      }
      ctx.stroke();
    }

    for (const slash of this.slashes) {
      const t = 1 - clamp(slash.life / slash.maxLife, 0, 1);
      ctx.save();
      ctx.translate(slash.x, slash.y);
      ctx.scale(slash.facing, 1);
      ctx.globalAlpha = (1 - t) * 0.9;
      ctx.strokeStyle = slash.color;
      ctx.lineWidth = Math.max(1, slash.width * (1 - t * 0.75));
      ctx.lineCap = 'round';
      ctx.beginPath();
      const spread = (slash.endAngle - slash.startAngle) * Math.min(1, 0.45 + t * 1.3);
      ctx.arc(0, 0, slash.radius, slash.startAngle, slash.startAngle + spread);
      ctx.stroke();
      ctx.globalAlpha = (1 - t) * 0.3;
      ctx.lineWidth = slash.width * 2.2;
      ctx.stroke();
      ctx.restore();
    }

    for (const line of this.lines) {
      const alpha = clamp(line.life / line.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = line.color;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      if (line.glow) {
        ctx.shadowColor = line.color;
        ctx.shadowBlur = 16;
      }
      ctx.lineWidth = line.width;
      ctx.beginPath();
      line.points.forEach((point, index) => {
        if (index === 0) ctx.moveTo(point.x, point.y);
        else ctx.lineTo(point.x, point.y);
      });
      ctx.stroke();
      ctx.restore();
    }

    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.particles) {
      const alpha = clamp(p.life / p.maxLife, 0, 1);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      if (p.glow) {
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 12;
      } else {
        ctx.shadowBlur = 0;
      }
      if (p.shape === 'circle') {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.5 + alpha * 0.5), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.shape === 'diamond') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillRect(-p.size, -p.size * 1.8, p.size * 2, p.size * 3.6);
        ctx.restore();
      } else {
        const speed = Math.hypot(p.vx, p.vy);
        const len = Math.min(18, 4 + speed * 0.03) * p.size * 0.35;
        const angle = Math.atan2(p.vy, p.vx);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(angle);
        ctx.fillRect(-len * 0.5, -p.size * 0.45, len, p.size * 0.9);
        ctx.restore();
      }
    }
    ctx.restore();

    // Floating combat text is kept crisp with a dark outline and no additive blend.
    for (const t of this.texts) {
      const age = 1 - t.life / t.maxLife;
      const alpha = t.life < 0.25 ? clamp(t.life / 0.25, 0, 1) : 1;
      let scale = 1;
      if (t.scalePop && !reduceMotion) {
        scale = age < 0.15 ? 0.72 + (age / 0.15) * 0.42 : 1.14 - Math.min(0.14, (age - 0.15) * 0.45);
      }
      ctx.save();
      ctx.translate(t.x, t.y);
      ctx.scale(scale, scale);
      ctx.globalAlpha = alpha;
      ctx.font = `${t.weight} ${t.size}px "Arial Black", Impact, "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(4, t.size * 0.22);
      ctx.strokeStyle = t.stroke;
      ctx.strokeText(t.text, 0, 0);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, 0, 0);
      ctx.restore();
    }
  }
}
