import { FLOOR_Y } from '../core/constants.js';
import {
  drawGroundShadow,
  drawStar,
  easeOutCubic,
  fillCircle,
  fillEllipse,
  fillRR,
  getAttackPose,
  glowCircle,
  limb,
  strokeCapsule,
} from './drawUtils.js';

/**
 * Original procedural hero artwork. Four armored archetypes are drawn from
 * simple geometry and animated from read-only player state: walk cycles, jump
 * poses, attack phases, guards, dodges and hit flashes.
 */

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

function drawArm(ctx, sx, sy, hx, hy, color, thick, { bend = 8, cuff = null, cuffColor = null, edge = null } = {}) {
  const ex = sx + (hx - sx) * 0.5 + (hx - sx) * 0.08;
  const ey = sy + (hy - sy) * 0.5 + bend;
  if (edge) {
    strokeCapsule(ctx, sx, sy, ex, ey, thick + 4, edge);
    strokeCapsule(ctx, ex, ey, hx, hy, thick + 3, edge);
  }
  strokeCapsule(ctx, sx, sy, ex, ey, thick, color);
  strokeCapsule(ctx, ex, ey, hx, hy, thick * 0.9, color);
  if (cuff) fillCircle(ctx, hx, hy, cuff, cuffColor ?? color);
  return [ex, ey];
}

function drawLeg(ctx, hipX, hipY, angle, length, thighColor, shinColor, bootColor, thick, bootForward = 1) {
  const kneeX = hipX + Math.sin(angle) * length * 0.52;
  const kneeY = hipY + Math.cos(angle) * length * 0.52;
  const lowerAngle = angle * 0.45;
  const footX = kneeX + Math.sin(lowerAngle) * length * 0.48;
  const footY = Math.min(1, kneeY + Math.cos(lowerAngle) * length * 0.48);
  strokeCapsule(ctx, hipX, hipY, kneeX, kneeY, thick, thighColor);
  strokeCapsule(ctx, kneeX, kneeY, footX, footY - 3, thick * 0.9, shinColor);
  ctx.save();
  ctx.translate(footX, footY - 3);
  fillRR(ctx, -thick * 0.55, -4, thick * 1.35, 8, 3, bootColor);
  fillRR(ctx, bootForward * thick * 0.15, -2, thick * 0.85, 7, 3, bootColor);
  ctx.restore();
  return [footX, footY];
}

function drawEnergyGuard(ctx, { x = 22, y = -70, radius = 36, color = '#7de9ff', time = 0, blocking = true } = {}) {
  if (!blocking) return;
  const pulse = 0.88 + 0.12 * Math.sin(time * 16);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  ctx.strokeStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = 14;
  ctx.globalAlpha = 0.86;
  ctx.lineWidth = 5 * pulse;
  ctx.beginPath();
  ctx.arc(x, y, radius, -1.12, 1.08);
  ctx.stroke();
  ctx.globalAlpha = 0.38;
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.arc(x, y, radius - 3, -0.98, 0.94);
  ctx.stroke();
  ctx.globalAlpha = 0.6;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, radius - 11, -0.88, 0.84);
  ctx.stroke();
  // Forward chevrons reinforce the direction of the guard.
  ctx.globalAlpha = 0.75;
  ctx.lineWidth = 3;
  for (let i = 0; i < 2; i += 1) {
    ctx.beginPath();
    ctx.moveTo(x + radius + 5 + i * 7, y - 8);
    ctx.lineTo(x + radius + 13 + i * 7, y);
    ctx.lineTo(x + radius + 5 + i * 7, y + 8);
    ctx.stroke();
  }
  ctx.restore();
}

function getCommonPose(player) {
  const speed = Math.abs(player.vx);
  const grounded = player.grounded;
  const walking = grounded && speed > 24;
  const walkPhase = player.clock * 13.5;
  const walk = walking ? Math.sin(walkPhase) * clamp(speed / 210, 0.35, 1) : 0;
  const bob = walking ? -Math.abs(Math.sin(walkPhase)) * 2.1 : Math.sin(player.clock * 2.4) * 0.9;
  const blocking = player.isBlocking();
  return {
    walk,
    bob: blocking ? bob + 4 : bob,
    walking,
    grounded,
    blocking,
    airborne: !grounded,
    attack: getAttackPose(player),
    crouch: blocking ? 4 : 0,
  };
}

function attackArmTarget(pose, idle, windup, strike, rest, fallback = idle) {
  if (!pose.attack) return fallback;
  const { phase, phaseT, name } = pose.attack;
  if (name === pose.specialName) {
    return phase === 'startup' ? [idle[0] + (windup[0] - idle[0]) * easeOutCubic(phaseT), idle[1] + (windup[1] - idle[1]) * easeOutCubic(phaseT)]
      : phase === 'active' || (phase === 'recovery' && phaseT < 0.45) ? strike : rest;
  }
  if (phase === 'startup') {
    const t = easeOutCubic(phaseT);
    return [idle[0] + (windup[0] - idle[0]) * t, idle[1] + (windup[1] - idle[1]) * t];
  }
  if (phase === 'active') return strike;
  const t = easeOutCubic(phaseT);
  return [strike[0] + (rest[0] - strike[0]) * t, strike[1] + (rest[1] - strike[1]) * t];
}

// ---------------------------------------------------------------------------
// IRON MAN — red/gold powered armor with a cyan arc reactor and repulsors.
// ---------------------------------------------------------------------------
function drawIronMan(ctx, player, p, time) {
  const red = '#d43a3f';
  const redDark = '#8e2229';
  const redLight = '#f05a58';
  const gold = '#f2bf4d';
  const goldDark = '#b68125';
  const cyan = '#7de9ff';
  const edge = '#3d1519';
  const pose = p.attack;
  const legAngle = p.walk * 0.58;
  const jumpA = p.airborne ? 0.46 : 0;
  const jumpB = p.airborne ? -0.36 : 0;

  // Rear leg, then front leg.
  drawLeg(ctx, -7, -52 + p.crouch, -legAngle + jumpB, 52 - p.crouch, redDark, red, goldDark, 11);
  drawLeg(ctx, 7, -52 + p.crouch, legAngle + jumpA, 52 - p.crouch, red, redLight, gold, 11.5);

  ctx.save();
  ctx.translate(0, p.bob);

  // Rear arm.
  const idleRear = [-19 - p.walk * 8, -62];
  const rearHand = pose?.isSpecial
    ? [-25, -82]
    : [idleRear[0] + (p.blocking ? 2 : 0), idleRear[1]];
  drawArm(ctx, -16, -92, rearHand[0], rearHand[1], redDark, 8.5, { bend: 5, cuff: 4, cuffColor: goldDark, edge });

  // Torso silhouette.
  ctx.beginPath();
  ctx.moveTo(-19, -99);
  ctx.quadraticCurveTo(-22, -80, -15, -58);
  ctx.lineTo(-11, -46);
  ctx.lineTo(11, -46);
  ctx.lineTo(15, -58);
  ctx.quadraticCurveTo(22, -80, 19, -99);
  ctx.quadraticCurveTo(0, -107, -19, -99);
  ctx.closePath();
  const torsoGrad = ctx.createLinearGradient(-20, -100, 20, -48);
  torsoGrad.addColorStop(0, redLight);
  torsoGrad.addColorStop(0.5, red);
  torsoGrad.addColorStop(1, redDark);
  ctx.fillStyle = torsoGrad;
  ctx.fill();
  ctx.strokeStyle = edge;
  ctx.lineWidth = 2.2;
  ctx.stroke();
  // Gold rib plates and belt.
  fillRR(ctx, -13, -65, 26, 15, 5, gold, goldDark, 1.5);
  ctx.strokeStyle = 'rgba(90, 50, 12, 0.55)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 3; i += 1) {
    ctx.beginPath();
    ctx.moveTo(-10, -60 + i * 4);
    ctx.lineTo(10, -60 + i * 4);
    ctx.stroke();
  }
  fillRR(ctx, -12, -51, 24, 7, 3, goldDark, edge, 1.5);
  // Shoulder pauldrons.
  fillEllipse(ctx, -18, -95, 10, 10, gold, goldDark, 1.8);
  fillEllipse(ctx, 18, -95, 10.5, 10.5, redLight, edge, 1.8);
  fillCircle(ctx, 18, -95, 5.5, gold);

  // Arc reactor.
  const reactorPulse = 0.84 + 0.16 * Math.sin(time * 5.2);
  let reactorGlow = 12 + reactorPulse * 3;
  if (pose?.isSpecial) {
    const charge = pose.phase === 'startup' ? pose.phaseT : 1;
    reactorGlow += charge * 18 + (pose.phase === 'active' ? 14 : 0);
  }
  glowCircle(ctx, 0, -84, reactorGlow, 'rgba(125, 233, 255, 0.75)', pose?.isSpecial ? 1 : 0.7);
  fillCircle(ctx, 0, -84, 8.2, '#102634', cyan, 1.8);
  fillCircle(ctx, 0, -84, 4.3 + Math.sin(time * 5.2) * 0.6, '#ffffff');

  // Head / helmet.
  ctx.save();
  ctx.translate(0, -103);
  fillRR(ctx, -10.5, -23, 21, 25, 8, red, edge, 2.2);
  // Gold faceplate.
  ctx.beginPath();
  ctx.moveTo(-2, -20);
  ctx.lineTo(9, -18);
  ctx.lineTo(12, -9);
  ctx.lineTo(8, 0);
  ctx.lineTo(-1, 1);
  ctx.lineTo(-5, -8);
  ctx.closePath();
  ctx.fillStyle = gold;
  ctx.fill();
  ctx.strokeStyle = goldDark;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  // Eye slit.
  fillRR(ctx, 2.2, -13.5, 6.5, 3.2, 1.5, '#f4ffff');
  fillRR(ctx, 1.8, -14.2, 7.4, 1.5, 1, 'rgba(125, 233, 255, 0.85)');
  // Brow and mouth lines.
  ctx.strokeStyle = '#6f1e20';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, -5.5);
  ctx.lineTo(8.5, -5.5);
  ctx.moveTo(-9, -15);
  ctx.lineTo(-3.5, -15);
  ctx.stroke();
  // Helmet crest ridges.
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.26)';
  ctx.beginPath();
  ctx.moveTo(-7, -21);
  ctx.quadraticCurveTo(0, -24.5, 7, -21);
  ctx.stroke();
  ctx.restore();

  // Front arm pose.
  const idle = [21 + p.walk * 7, -63 + Math.abs(p.walk) * 2];
  let hand = idle;
  if (p.blocking) {
    hand = [12, -79];
  } else {
    hand = attackArmTarget(
      { ...pose, specialName: 'Unibeam' },
      idle,
      [11, -80],
      [42, -80],
      idle,
    );
  }
  if (pose?.isSpecial && pose.phase !== 'startup') hand = [25, -86];
  drawArm(ctx, 17, -92, hand[0], hand[1], red, 9, { bend: 6, cuff: 5, cuffColor: gold, edge });
  fillCircle(ctx, hand[0] + (pose ? 1.5 : 0), hand[1], 4.5, cyan, '#e8fdff', 1.3);

  // Repulsor charge/fire glow at the palm.
  if (pose && !pose.isSpecial) {
    if (pose.phase === 'startup') {
      glowCircle(ctx, hand[0], hand[1], 6 + pose.phaseT * 12, 'rgba(125, 233, 255, 0.75)');
    } else if (pose.phase === 'active' || (pose.phase === 'recovery' && pose.phaseT < 0.3)) {
      const strength = pose.phase === 'active' ? 1 : 1 - pose.phaseT / 0.3;
      glowCircle(ctx, hand[0] + 3, hand[1], 20 * strength, 'rgba(125, 233, 255, 0.85)');
      fillCircle(ctx, hand[0] + 2, hand[1], 7.5 * strength, '#ffffff');
    }
  }
  // Chest unibeam flare.
  if (pose?.isSpecial) {
    const scale = pose.phase === 'startup' ? pose.phaseT : pose.phase === 'active' ? 1 : 1 - pose.phaseT * 0.5;
    if (scale > 0.05) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.85;
      const beam = ctx.createLinearGradient(0, -84, 0, -84 + (pose.phase === 'startup' ? 0 : 0));
      void beam;
      ctx.fillStyle = 'rgba(125, 240, 255, 0.8)';
      ctx.shadowColor = '#7de9ff';
      ctx.shadowBlur = 22;
      ctx.beginPath();
      ctx.arc(0, -84, 10 + scale * 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, -84, 5 + scale * 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  drawEnergyGuard(ctx, { time, blocking: p.blocking, color: '#7de9ff', radius: 34, y: -72 });
  ctx.restore();
}

// ---------------------------------------------------------------------------
// THOR — blue Asgardian armor, crimson cape, winged helm and Mjolnir.
// ---------------------------------------------------------------------------
function drawMjolnir(ctx, hx, hy, angle, glow = 0) {
  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(angle);
  // Leather grip + pommel.
  fillRR(ctx, -3.5, -2, 7, 31, 3, '#6d4324', '#2a170a', 1.5);
  ctx.strokeStyle = '#b78a50';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 4; i += 1) {
    ctx.beginPath();
    ctx.moveTo(-3.5, 2 + i * 6);
    ctx.lineTo(3.5, 4 + i * 6);
    ctx.stroke();
  }
  ctx.fillStyle = '#f2bf4d';
  ctx.fillRect(-5, 27, 10, 4);
  // Hammer head: forged steel block with bevels and runes.
  const grad = ctx.createLinearGradient(-22, 0, 22, 0);
  grad.addColorStop(0, '#7f8da6');
  grad.addColorStop(0.45, '#eef5ff');
  grad.addColorStop(1, '#8793ad');
  fillRR(ctx, -21, -20, 42, 24, 5, grad, '#2f384a', 2.2);
  fillRR(ctx, -21, -20, 8, 24, 3, '#aab7cc');
  fillRR(ctx, 13, -20, 8, 24, 3, '#66738b');
  ctx.strokeStyle = 'rgba(80, 210, 255, 0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-8, -13);
  ctx.lineTo(-2, -8);
  ctx.lineTo(-8, -3);
  ctx.moveTo(8, -13);
  ctx.lineTo(2, -8);
  ctx.lineTo(8, -3);
  ctx.stroke();
  if (glow > 0.02) {
    glowCircle(ctx, 0, -8, 22 + glow * 24, 'rgba(155, 220, 255, 0.8)', glow);
  }
  ctx.restore();
}

function drawThor(ctx, player, p, time) {
  const blue = '#2f5cc4';
  const blueDark = '#1d3781';
  const blueLight = '#5b89e8';
  const steel = '#c7d2e4';
  const steelDark = '#6c7891';
  const cape = '#b32632';
  const capeDark = '#6f141d';
  const gold = '#e7b84d';
  const skin = '#efb68f';
  const edge = '#101a37';
  const pose = p.attack;
  const legAngle = p.walk * 0.6;
  const jumpA = p.airborne ? 0.42 : 0;
  const jumpB = p.airborne ? -0.38 : 0;

  // Flowing cape behind everything.
  ctx.save();
  const capeSway = Math.sin(time * 3 + player.clock * 7) * 5 + p.walk * 9 - (p.airborne ? 16 : 0) - (player.vx < 0 ? 0 : 4);
  ctx.beginPath();
  ctx.moveTo(-14, -97 + p.bob);
  ctx.quadraticCurveTo(-42 + capeSway, -80, -38 + capeSway, -34);
  ctx.quadraticCurveTo(-30 + capeSway, -15, -20 + capeSway * 0.4, -19);
  ctx.quadraticCurveTo(-18 + capeSway * 0.6, -39, -9, -47 + p.bob);
  ctx.closePath();
  const capeGrad = ctx.createLinearGradient(-42, -95, -8, -20);
  capeGrad.addColorStop(0, cape);
  capeGrad.addColorStop(1, capeDark);
  ctx.fillStyle = capeGrad;
  ctx.fill();
  ctx.strokeStyle = '#4a0c13';
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.restore();

  // Legs with steel greaves.
  drawLeg(ctx, -7, -52 + p.crouch, -legAngle + jumpB, 52 - p.crouch, '#26355f', steelDark, '#3a2a23', 11.5);
  drawLeg(ctx, 7, -52 + p.crouch, legAngle + jumpA, 52 - p.crouch, '#31477e', steel, '#5a3c2a', 12);

  ctx.save();
  ctx.translate(0, p.bob);

  // Rear arm.
  const rearHand = pose?.isSpecial ? [-23, -100] : [-20 - p.walk * 7, -63];
  drawArm(ctx, -17, -93, rearHand[0], rearHand[1], blueDark, 9, { bend: 5, cuff: 4.5, cuffColor: steelDark, edge });

  // Torso armor.
  ctx.beginPath();
  ctx.moveTo(-20, -100);
  ctx.quadraticCurveTo(-21, -78, -14, -56);
  ctx.lineTo(-11, -47);
  ctx.lineTo(11, -47);
  ctx.lineTo(14, -56);
  ctx.quadraticCurveTo(21, -78, 20, -100);
  ctx.quadraticCurveTo(0, -107, -20, -100);
  ctx.closePath();
  const torso = ctx.createLinearGradient(-20, -100, 20, -48);
  torso.addColorStop(0, blueLight);
  torso.addColorStop(0.5, blue);
  torso.addColorStop(1, blueDark);
  ctx.fillStyle = torso;
  ctx.fill();
  ctx.strokeStyle = edge;
  ctx.lineWidth = 2.2;
  ctx.stroke();
  // Scale-mail texture lines.
  ctx.strokeStyle = 'rgba(210, 228, 255, 0.22)';
  ctx.lineWidth = 1;
  for (let row = 0; row < 4; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      const cx = -9 + col * 9 + (row % 2) * 4;
      ctx.beginPath();
      ctx.arc(cx, -74 + row * 6, 3.2, 0, Math.PI);
      ctx.stroke();
    }
  }
  // Iconic silver chest discs.
  for (const [cx, cy, r] of [[-9, -90, 7], [9, -90, 7], [-9, -76, 6], [9, -76, 6]]) {
    fillCircle(ctx, cx, cy, r, steel, steelDark, 1.8);
    fillCircle(ctx, cx, cy, r * 0.42, '#edf4ff');
  }
  // Gold belt.
  fillRR(ctx, -13, -54, 26, 8, 3, gold, '#72531b', 1.6);
  fillCircle(ctx, 0, -50, 4.2, '#fff0b8', '#72531b', 1.3);
  // Pauldrons.
  fillEllipse(ctx, -19, -96, 11, 10, blueDark, edge, 2);
  fillEllipse(ctx, 19, -96, 11.5, 10.5, blueLight, edge, 2);
  ctx.strokeStyle = 'rgba(235, 242, 255, 0.55)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(19, -96, 7, Math.PI * 1.05, Math.PI * 1.85);
  ctx.stroke();

  // Head: skin, beard, winged helm.
  ctx.save();
  ctx.translate(0, -102);
  fillRR(ctx, -6, -4, 12, 10, 3, '#c98a66', edge, 1.5);
  fillCircle(ctx, 0, -14, 11.5, skin, '#6e4630', 1.8);
  // Golden beard/hair.
  ctx.beginPath();
  ctx.moveTo(-8, -10);
  ctx.quadraticCurveTo(-5, 1, 1, 4);
  ctx.quadraticCurveTo(8, 2, 10, -9);
  ctx.quadraticCurveTo(5, -5, 2, -7);
  ctx.quadraticCurveTo(-3, -4, -8, -10);
  ctx.closePath();
  ctx.fillStyle = '#e8bb55';
  ctx.fill();
  ctx.strokeStyle = '#9a7124';
  ctx.lineWidth = 1.3;
  ctx.stroke();
  // Eyes and brow.
  ctx.strokeStyle = '#4a2a1b';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(-5.5, -15.5);
  ctx.lineTo(-1, -14);
  ctx.moveTo(2, -14);
  ctx.lineTo(7, -15.5);
  ctx.stroke();
  fillCircle(ctx, 4, -12.2, 1.1, '#27374a');
  fillCircle(ctx, -2.4, -12.2, 1, '#27374a');
  // Silver winged helmet.
  ctx.beginPath();
  ctx.moveTo(-11, -19);
  ctx.quadraticCurveTo(0, -31, 12, -19);
  ctx.lineTo(10, -22);
  ctx.lineTo(4, -20);
  ctx.lineTo(0, -21);
  ctx.lineTo(-5, -20);
  ctx.lineTo(-9, -22);
  ctx.closePath();
  ctx.fillStyle = steel;
  ctx.fill();
  ctx.strokeStyle = steelDark;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // Wing fins (kept small and stylized).
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    ctx.beginPath();
    ctx.moveTo(9, -23);
    ctx.quadraticCurveTo(20, -32, 23, -42);
    ctx.quadraticCurveTo(17, -35, 11, -34);
    ctx.lineTo(14, -39);
    ctx.quadraticCurveTo(8, -30, 8, -25);
    ctx.closePath();
    ctx.fillStyle = '#eef4ff';
    ctx.fill();
    ctx.strokeStyle = steelDark;
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  // Front arm + Mjolnir pose.
  const idle = [22 + p.walk * 7, -61 + Math.abs(p.walk) * 2];
  let hand = idle;
  let hammerAngle = 0.35;
  let hammerGlow = 0;
  if (p.blocking) {
    hand = [18, -76];
    hammerAngle = -0.15;
  } else if (pose) {
    if (pose.isSpecial) {
      if (pose.phase === 'startup') {
        const t = easeOutCubic(pose.phaseT);
        hand = [idle[0] + (8 - idle[0]) * t, idle[1] + (-135 - idle[1]) * t];
        hammerAngle = 0.3 - 0.45 * t;
        hammerGlow = t * 0.7;
      } else if (pose.phase === 'active') {
        hand = [28, -78];
        hammerAngle = 1.25;
        hammerGlow = 1;
      } else {
        const t = easeOutCubic(pose.phaseT);
        hand = [28 + (idle[0] - 28) * t, -78 + (idle[1] + 78) * t];
        hammerAngle = 1.25 + (0.3 - 1.25) * t;
        hammerGlow = (1 - t) * 0.6;
      }
    } else if (pose.phase === 'startup') {
      const t = easeOutCubic(pose.phaseT);
      hand = [idle[0] + (4 - idle[0]) * t, idle[1] + (-118 - idle[1]) * t];
      hammerAngle = 0.35 - 2.1 * t;
    } else if (pose.phase === 'active') {
      hand = [42, -78];
      hammerAngle = 1.2;
    } else {
      const t = easeOutCubic(pose.phaseT);
      hand = [42 + (idle[0] - 42) * t, -78 + (idle[1] + 78) * t];
      hammerAngle = 1.2 + (0.35 - 1.2) * t;
    }
  }
  if (p.airborne && !pose && !p.blocking) {
    hand = [20, -78];
    hammerAngle = 0.6;
  }
  drawArm(ctx, 18, -93, hand[0], hand[1], blue, 9.5, { bend: 6, cuff: 5, cuffColor: steel, edge });
  drawMjolnir(ctx, hand[0] + 2, hand[1] + 2, hammerAngle, hammerGlow);
  if (hammerGlow > 0.05 && pose?.isSpecial) {
    glowCircle(ctx, hand[0] + 2, hand[1] - 6, 30 + hammerGlow * 24, 'rgba(155, 220, 255, 0.75)', hammerGlow);
  }

  drawEnergyGuard(ctx, { time, blocking: p.blocking, color: '#9bdcff', radius: 35, y: -72 });
  ctx.restore();
}

// ---------------------------------------------------------------------------
// CAPTAIN AMERICA — blue scale suit, stars and stripes, vibranium shield.
// ---------------------------------------------------------------------------
function drawCapShield(ctx, x, y, radius, rotation = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  fillCircle(ctx, 0, 0, radius + 2.5, '#26324c');
  fillCircle(ctx, 0, 0, radius, '#c92f38');
  fillCircle(ctx, 0, 0, radius * 0.82, '#f3f4f1');
  fillCircle(ctx, 0, 0, radius * 0.64, '#c92f38');
  fillCircle(ctx, 0, 0, radius * 0.46, '#2c58b8', '#e8edf5', 1.5);
  drawStar(ctx, 0, 0, radius * 0.35, radius * 0.15, 5, '#ffffff');
  // Specular highlight arc.
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.9, -2.45, -1.3);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.72, 0.35, 1.25);
  ctx.stroke();
  ctx.restore();
}

function drawCaptainAmerica(ctx, player, p, time) {
  const blue = '#2b59bd';
  const blueDark = '#183574';
  const blueLight = '#5f89e6';
  const red = '#cf343c';
  const white = '#f1f1e8';
  const brown = '#7c4a2c';
  const brownDark = '#4d2b17';
  const skin = '#efb48b';
  const edge = '#0e1d3d';
  const pose = p.attack;
  const legAngle = p.walk * 0.6;
  const jumpA = p.airborne ? 0.46 : 0;
  const jumpB = p.airborne ? -0.38 : 0;

  // Legs: blue trousers with red boot tops.
  drawLeg(ctx, -7, -52 + p.crouch, -legAngle + jumpB, 52 - p.crouch, blueDark, blue, brownDark, 11);
  drawLeg(ctx, 7, -52 + p.crouch, legAngle + jumpA, 52 - p.crouch, blue, blueLight, brown, 11.5);
  // Red boot cuffs.
  fillRR(ctx, 4, -13 + p.crouch, 13, 5, 2, red);

  ctx.save();
  ctx.translate(0, p.bob);

  // Rear arm, holding shield when not blocking or throwing.
  const shieldThrown = pose && pose.isSpecial && pose.spawned;
  const idleRear = [-19 - p.walk * 7, -62];
  const rearHand = pose?.isSpecial && !pose.spawned && pose.phase !== 'recovery'
    ? [-23, -83]
    : idleRear;
  drawArm(ctx, -16, -92, rearHand[0], rearHand[1], blueDark, 8.5, { bend: 5, cuff: 4.5, cuffColor: brownDark, edge });
  let shieldX = -22;
  let shieldY = -68;
  let shieldRadius = 28;
  let shieldRotation = -0.25;
  if (!shieldThrown) {
    drawCapShield(ctx, shieldX, shieldY, shieldRadius, shieldRotation);
  }

  // Torso.
  ctx.beginPath();
  ctx.moveTo(-19, -99);
  ctx.quadraticCurveTo(-21, -79, -14, -57);
  ctx.lineTo(-11, -46);
  ctx.lineTo(11, -46);
  ctx.lineTo(14, -57);
  ctx.quadraticCurveTo(21, -79, 19, -99);
  ctx.quadraticCurveTo(0, -106, -19, -99);
  ctx.closePath();
  const torso = ctx.createLinearGradient(-20, -100, 20, -48);
  torso.addColorStop(0, blueLight);
  torso.addColorStop(0.5, blue);
  torso.addColorStop(1, blueDark);
  ctx.fillStyle = torso;
  ctx.fill();
  ctx.strokeStyle = edge;
  ctx.lineWidth = 2.2;
  ctx.stroke();
  // Red and white vertical abdomen stripes.
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-13, -64);
  ctx.lineTo(13, -64);
  ctx.lineTo(10, -47);
  ctx.lineTo(-10, -47);
  ctx.closePath();
  ctx.clip();
  fillRR(ctx, -14, -65, 28, 20, 0, '#e9e9df');
  for (let i = 0; i < 3; i += 1) fillRR(ctx, -11 + i * 9, -65, 4.5, 20, 0, red);
  ctx.restore();
  // White chest star.
  drawStar(ctx, 0, -84, 10.5, 4.4, 5, '#f5f5ee', 'rgba(15, 30, 66, 0.5)', 1);
  // Utility belt + pouches.
  fillRR(ctx, -13, -53, 26, 7, 2.5, brown, brownDark, 1.5);
  fillRR(ctx, -10, -52, 6, 6, 1.5, '#a26a43');
  fillRR(ctx, 4, -52, 6, 6, 1.5, '#a26a43');
  fillCircle(ctx, 0, -49.5, 3.6, '#f2bf4d', brownDark, 1.1);
  // Shoulders.
  fillEllipse(ctx, -18, -95, 10.5, 10, blueDark, edge, 2);
  fillEllipse(ctx, 18, -95, 10.5, 10, blueLight, edge, 2);
  // Small white rank chevron on shoulder.
  ctx.strokeStyle = '#eef1f8';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(14, -97);
  ctx.lineTo(19, -94);
  ctx.lineTo(14, -91);
  ctx.stroke();

  // Head: cowl + exposed jaw.
  ctx.save();
  ctx.translate(0, -102);
  fillRR(ctx, -5.5, -4, 11, 9, 3, '#c88b67', edge, 1.4);
  fillCircle(ctx, 0, -14, 11.2, skin, '#6e4630', 1.7);
  // Blue cowl covering top and back.
  ctx.beginPath();
  ctx.moveTo(-11.5, -12);
  ctx.quadraticCurveTo(-12.5, -26, 0, -26);
  ctx.quadraticCurveTo(12.5, -26, 11.5, -12);
  ctx.lineTo(8.5, -17.5);
  ctx.lineTo(3.5, -19.5);
  ctx.lineTo(0, -17);
  ctx.lineTo(-4.5, -19.5);
  ctx.lineTo(-9, -16.5);
  ctx.closePath();
  ctx.fillStyle = blue;
  ctx.fill();
  ctx.strokeStyle = edge;
  ctx.lineWidth = 1.7;
  ctx.stroke();
  // Cowl wing accent.
  ctx.fillStyle = '#eef2fa';
  ctx.beginPath();
  ctx.moveTo(6, -23);
  ctx.lineTo(14, -28);
  ctx.lineTo(10, -21);
  ctx.closePath();
  ctx.fill();
  // Eyes, nose and determined mouth.
  fillCircle(ctx, 4, -13.2, 1.15, '#27374a');
  fillCircle(ctx, -2.8, -13.2, 1.05, '#27374a');
  ctx.strokeStyle = '#7d4c33';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, -13);
  ctx.lineTo(1.8, -8.8);
  ctx.moveTo(-2, -5.6);
  ctx.lineTo(5.4, -5.6);
  ctx.stroke();
  ctx.fillStyle = '#b97957';
  ctx.fillRect(2.2, -7.2, 5.5, 2.2);
  ctx.restore();

  // Front arm and physical shield action pose.
  const idle = [21 + p.walk * 7, -62];
  let hand = idle;
  if (p.blocking) {
    hand = [27, -71];
  } else if (pose) {
    if (pose.isSpecial) {
      if (!pose.spawned) {
        if (pose.phase === 'startup') {
          const t = easeOutCubic(pose.phaseT);
          hand = [idle[0] + (5 - idle[0]) * t, idle[1] + (-82 - idle[1]) * t];
        } else {
          hand = [5, -82];
        }
      } else if (pose.phase === 'active' || pose.phaseT < 0.55) {
        hand = [40, -80];
      } else {
        const t = easeOutCubic(clamp((pose.phaseT - 0.55) / 0.45, 0, 1));
        hand = [40 + (idle[0] - 40) * t, -80 + (idle[1] + 80) * t];
      }
    } else {
      hand = attackArmTarget(pose, idle, [8, -82], [42, -78], idle);
    }
  }
  if (p.airborne && !pose && !p.blocking) hand = [24, -82];
  drawArm(ctx, 17, -92, hand[0], hand[1], blue, 9, { bend: 5, cuff: 5, cuffColor: brown, edge });

  // Physical shield placements.
  if (!shieldThrown) {
    if (p.blocking) {
      drawCapShield(ctx, 31, -72, 32, 0.05);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.34 + 0.1 * Math.sin(time * 14);
      ctx.strokeStyle = '#d9ecff';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(31, -72, 40, -1.0, 1.0);
      ctx.stroke();
      ctx.restore();
    } else if (pose && !pose.isSpecial) {
      const extend = pose.phase === 'startup' ? pose.phaseT * 0.4 : pose.phase === 'active' ? 1 : 1 - pose.phaseT * 0.8;
      drawCapShield(ctx, 22 + extend * 16, -73, 28, 0.08 + extend * 0.25);
    } else if (pose && pose.isSpecial && !pose.spawned) {
      drawCapShield(ctx, -4, -82, 28, 0.3);
    }
  }
  // Wind-up glint at hand when throwing.
  if (pose?.isSpecial && !pose.spawned) {
    glowCircle(ctx, 4, -82, 18, 'rgba(255, 255, 255, 0.4)', 0.7);
  }

  drawEnergyGuard(ctx, { time, blocking: p.blocking, color: '#d9ecff', radius: 38, y: -72 });
  ctx.restore();
}

// ---------------------------------------------------------------------------
// HULK — massive green brawler in torn purple trousers.
// ---------------------------------------------------------------------------
function drawHulk(ctx, player, p, time) {
  const green = '#54bd53';
  const greenDark = '#2f873b';
  const greenLight = '#8ee06c';
  const purple = '#6f43b9';
  const purpleDark = '#412475';
  const hair = '#16251d';
  const edge = '#173018';
  const pose = p.attack;
  const legAngle = p.walk * 0.5;
  const jumpA = p.airborne ? 0.4 : 0;
  const jumpB = p.airborne ? -0.3 : 0;
  const breathe = 1 + Math.sin(player.clock * 2.8) * 0.015;

  // Legs: bare green shins with huge feet, purple ripped trousers on thighs.
  drawLeg(ctx, -11, -60 + p.crouch, -legAngle + jumpB, 58 - p.crouch, purple, greenDark, green, 19, 1.4);
  drawLeg(ctx, 11, -60 + p.crouch, legAngle + jumpA, 58 - p.crouch, purpleDark, green, greenLight, 19.5, 1.4);
  // Torn trouser cuffs.
  ctx.fillStyle = purple;
  for (const fx of [-12, 11]) {
    ctx.beginPath();
    ctx.moveTo(fx - 10, -31 + p.crouch);
    ctx.lineTo(fx - 5, -25 + p.crouch);
    ctx.lineTo(fx, -31 + p.crouch);
    ctx.lineTo(fx + 6, -24 + p.crouch);
    ctx.lineTo(fx + 10, -31 + p.crouch);
    ctx.closePath();
    ctx.fill();
  }

  ctx.save();
  ctx.translate(0, p.bob);
  ctx.scale(1, breathe);
  ctx.translate(0, (1 - breathe) * -40);

  // Rear arm (huge).
  const idleRear = [-31 - p.walk * 9, -55];
  let rearHand = idleRear;
  let rearBend = 10;
  if (pose?.isSpecial) {
    if (pose.phase === 'startup') {
      const t = easeOutCubic(pose.phaseT);
      rearHand = [idleRear[0] + (-44 - idleRear[0]) * t, idleRear[1] + (-88 - idleRear[1]) * t];
      rearBend = 5;
    } else if (pose.phase === 'active' || (pose.phase === 'recovery' && pose.phaseT < 0.35)) {
      rearHand = [28, -80];
      rearBend = 9;
    }
  } else if (pose) {
    if (pose.phase === 'startup') {
      const t = easeOutCubic(pose.phaseT);
      rearHand = [idleRear[0] + (-34 - idleRear[0]) * t, idleRear[1] + (-72 - idleRear[1]) * t];
    } else {
      rearHand = [-26, -70];
    }
  } else if (p.blocking) {
    rearHand = [10, -80];
    rearBend = 10;
  }
  drawArm(ctx, -26, -94, rearHand[0], rearHand[1], greenDark, 17, { bend: rearBend, cuff: 11, cuffColor: green, edge });

  // Massive torso.
  ctx.beginPath();
  ctx.moveTo(-30, -104);
  ctx.quadraticCurveTo(-35, -82, -24, -56);
  ctx.lineTo(-20, -46);
  ctx.lineTo(20, -46);
  ctx.lineTo(24, -56);
  ctx.quadraticCurveTo(35, -82, 30, -104);
  ctx.quadraticCurveTo(0, -113, -30, -104);
  ctx.closePath();
  const torso = ctx.createLinearGradient(-32, -106, 28, -46);
  torso.addColorStop(0, greenLight);
  torso.addColorStop(0.45, green);
  torso.addColorStop(1, greenDark);
  ctx.fillStyle = torso;
  ctx.fill();
  ctx.strokeStyle = edge;
  ctx.lineWidth = 2.8;
  ctx.stroke();
  // Purple torn waistband / pants top.
  ctx.beginPath();
  ctx.moveTo(-26, -59);
  ctx.lineTo(26, -59);
  ctx.lineTo(21, -43);
  ctx.lineTo(10, -48);
  ctx.lineTo(2, -42);
  ctx.lineTo(-8, -48);
  ctx.lineTo(-19, -42);
  ctx.closePath();
  ctx.fillStyle = purple;
  ctx.fill();
  ctx.strokeStyle = purpleDark;
  ctx.lineWidth = 2;
  ctx.stroke();
  // Pectoral/ab shading.
  ctx.strokeStyle = 'rgba(22, 66, 28, 0.55)';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-19, -88);
  ctx.quadraticCurveTo(-8, -82, -2, -88);
  ctx.moveTo(4, -88);
  ctx.quadraticCurveTo(12, -82, 21, -88);
  ctx.moveTo(0, -80);
  ctx.lineTo(0, -64);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.beginPath();
  ctx.ellipse(-14, -97, 11, 6, -0.4, 0, Math.PI * 2);
  ctx.fill();
  // Shoulders.
  fillEllipse(ctx, -28, -100, 16, 14, greenLight, edge, 2.6);
  fillEllipse(ctx, 28, -100, 16.5, 15, green, edge, 2.6);

  // Head, hunched forward.
  ctx.save();
  ctx.translate(5, -108);
  fillCircle(ctx, 0, -8, 14.5, green, edge, 2.4);
  // Hair.
  ctx.beginPath();
  ctx.moveTo(-14, -12);
  ctx.quadraticCurveTo(-13, -27, 2, -25);
  ctx.quadraticCurveTo(7, -32, 12, -24);
  ctx.quadraticCurveTo(17, -22, 14, -12);
  ctx.lineTo(9, -18);
  ctx.lineTo(3, -16);
  ctx.lineTo(-3, -20);
  ctx.lineTo(-9, -15);
  ctx.closePath();
  ctx.fillStyle = hair;
  ctx.fill();
  // Heavy brow, eyes, grimace.
  ctx.strokeStyle = '#16251d';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(-9, -10);
  ctx.lineTo(-2, -6.5);
  ctx.moveTo(3, -6.5);
  ctx.lineTo(10, -10);
  ctx.stroke();
  fillCircle(ctx, 4.2, -5, 1.5, '#d9ffb5');
  fillCircle(ctx, -2.2, -5, 1.3, '#d9ffb5');
  ctx.strokeStyle = '#173018';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-5, 3.5);
  ctx.quadraticCurveTo(2, 0.8, 9, 3.2);
  ctx.stroke();
  ctx.strokeStyle = '#e9eedc';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-2, 2.4);
  ctx.lineTo(-2, 4.6);
  ctx.moveTo(2.5, 1.9);
  ctx.lineTo(2.5, 4.2);
  ctx.moveTo(6.2, 2.2);
  ctx.lineTo(6.2, 4.4);
  ctx.stroke();
  ctx.restore();

  // Front arm: huge fist, attack extension.
  const idleFront = [32 + p.walk * 9, -54 + Math.abs(p.walk) * 2];
  let frontHand = idleFront;
  let frontBend = 11;
  if (p.blocking) {
    frontHand = [18, -78];
    frontBend = 10;
  } else if (pose) {
    if (pose.isSpecial) {
      if (pose.phase === 'startup') {
        const t = easeOutCubic(pose.phaseT);
        frontHand = [idleFront[0] + (44 - idleFront[0]) * t, idleFront[1] + (-88 - idleFront[1]) * t];
        frontBend = 7;
      } else if (pose.phase === 'active' || (pose.phase === 'recovery' && pose.phaseT < 0.3)) {
        frontHand = [38, -78];
        frontBend = 8;
      } else {
        const t = easeOutCubic(pose.phaseT);
        frontHand = [38 + (idleFront[0] - 38) * t, -78 + (idleFront[1] + 78) * t];
      }
    } else if (pose.phase === 'startup') {
      const t = easeOutCubic(pose.phaseT);
      frontHand = [idleFront[0] + (14 - idleFront[0]) * t, idleFront[1] + (-72 - idleFront[1]) * t];
      frontBend = 8;
    } else if (pose.phase === 'active') {
      frontHand = [52, -72];
      frontBend = 4;
    } else {
      const t = easeOutCubic(pose.phaseT);
      frontHand = [52 + (idleFront[0] - 52) * t, -72 + (idleFront[1] + 72) * t];
      frontBend = 4 + 7 * t;
    }
  } else if (p.airborne) {
    frontHand = [32, -80];
  }
  drawArm(ctx, 26, -94, frontHand[0], frontHand[1], green, 18, { bend: frontBend, cuff: 12.5, cuffColor: greenLight, edge });
  // Knuckle lines.
  ctx.strokeStyle = 'rgba(20, 65, 26, 0.45)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(frontHand[0] - 3, frontHand[1] - 5);
  ctx.lineTo(frontHand[0] - 3, frontHand[1] + 4);
  ctx.moveTo(frontHand[0] + 3, frontHand[1] - 5);
  ctx.lineTo(frontHand[0] + 3, frontHand[1] + 4);
  ctx.stroke();

  // Thunderclap impact flash.
  if (pose?.isSpecial && (pose.phase === 'active' || (pose.phase === 'recovery' && pose.phaseT < 0.3))) {
    const pulse = pose.phase === 'active' ? 1 : 1 - pose.phaseT / 0.3;
    glowCircle(ctx, 32, -80, 34 * pulse, 'rgba(183, 255, 122, 0.8)', 0.85);
    glowCircle(ctx, 32, -80, 16 * pulse, 'rgba(255, 255, 255, 0.9)', 0.85);
  }

  drawEnergyGuard(ctx, { time, blocking: p.blocking, color: '#b7ff7a', radius: 42, y: -72 });
  ctx.restore();
}

export function drawHeroFigure(ctx, characterId, player, time) {
  const pose = getCommonPose(player);
  switch (characterId) {
    case 'iron-man':
      drawIronMan(ctx, player, pose, time);
      break;
    case 'thor':
      drawThor(ctx, player, pose, time);
      break;
    case 'captain-america':
      drawCaptainAmerica(ctx, player, pose, time);
      break;
    case 'hulk':
      drawHulk(ctx, player, pose, time);
      break;
    default:
      drawIronMan(ctx, player, pose, time);
  }
}

export function drawPlayer(ctx, player, time, { reduceMotion = false } = {}) {
  if (!player) return;
  const characterId = player.characterId;
  const facing = player.attack?.facing ?? player.facing;
  const shadowWidth = characterId === 'hulk' ? 42 : player.isBlocking() ? 34 : 29;
  const shadowHeight = characterId === 'hulk' ? 12 : 9;
  drawGroundShadow(
    ctx,
    player.x,
    FLOOR_Y,
    shadowWidth,
    shadowHeight,
    player.grounded ? (characterId === 'hulk' ? 0.4 : 0.36) : 0.18,
  );

  // Dodge afterimages.
  if (player.isDodging()) {
    const dir = player.dodgeDirection;
    const ghosts = reduceMotion ? 1 : 2;
    for (let i = ghosts; i >= 1; i -= 1) {
      ctx.save();
      ctx.globalAlpha = 0.16 / i + 0.06;
      ctx.translate(player.x - dir * i * 26, player.y);
      ctx.scale(facing, 1);
      drawHeroFigure(ctx, characterId, player, time);
      ctx.restore();
    }
    // Speed streaks.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = 'rgba(190, 235, 255, 0.5)';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    for (let i = 0; i < 5; i += 1) {
      const sy = player.y - 22 - i * 18;
      ctx.globalAlpha = 0.44 - i * 0.06;
      ctx.beginPath();
      ctx.moveTo(player.x - dir * (28 + i * 9), sy);
      ctx.lineTo(player.x - dir * (78 + i * 15), sy);
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.save();
  const spawning = player.invulnTimer > 0.15;
  if (spawning) ctx.globalAlpha = 0.62 + 0.32 * Math.sin(time * 24);
  if (player.hitFlash > 0.025) ctx.filter = 'brightness(2.4) saturate(0.55)';
  ctx.translate(player.x, player.y);
  ctx.scale(facing, 1);
  drawHeroFigure(ctx, characterId, player, time);
  ctx.restore();

  // Spawn protection bubble.
  if (player.invulnTimer > 0.15) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = 'rgba(160, 225, 255, 0.45)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([7, 7]);
    ctx.lineDashOffset = -time * 32;
    ctx.beginPath();
    ctx.ellipse(player.x, player.y - player.height * 0.5, player.width * 0.85, player.height * 0.68, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}
