import { FLOOR_Y } from '../core/constants.js';
import {
  drawGroundShadow,
  drawHexagon,
  drawStar,
  easeOutCubic,
  fillCircle,
  fillEllipse,
  fillRR,
  glowCircle,
  strokeCapsule,
} from './drawUtils.js';

/**
 * Original procedural enemy artwork for all five encounters. Every silhouette
 * is built from geometry and animated from read-only enemy state.
 */

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

function drawLeg(ctx, hipX, hipY, angle, length, thighColor, shinColor, bootColor, thick, { kneeColor = null, toeColor = null } = {}) {
  const kneeX = hipX + Math.sin(angle) * length * 0.52;
  const kneeY = hipY + Math.cos(angle) * length * 0.52;
  const lower = angle * 0.45;
  const footX = kneeX + Math.sin(lower) * length * 0.48;
  const footY = Math.min(1, kneeY + Math.cos(lower) * length * 0.48);
  strokeCapsule(ctx, hipX, hipY, kneeX, kneeY, thick, thighColor);
  strokeCapsule(ctx, kneeX, kneeY, footX, footY - 4, thick * 0.9, shinColor);
  if (kneeColor) fillCircle(ctx, kneeX, kneeY, thick * 0.42, kneeColor);
  ctx.save();
  ctx.translate(footX, footY - 4);
  fillRR(ctx, -thick * 0.58, -4, thick * 1.55, 9, 3.5, bootColor);
  if (toeColor) fillRR(ctx, thick * 0.2, -2.5, thick * 0.72, 7, 3, toeColor);
  ctx.restore();
  return [footX, footY];
}

function drawArm(ctx, sx, sy, hx, hy, color, thick, { bend = 7, cuff = 0, cuffColor = null, edge = null, handColor = null } = {}) {
  const ex = sx + (hx - sx) * 0.52;
  const ey = sy + (hy - sy) * 0.5 + bend;
  if (edge) {
    strokeCapsule(ctx, sx, sy, ex, ey, thick + 4, edge);
    strokeCapsule(ctx, ex, ey, hx, hy, thick + 3, edge);
  }
  strokeCapsule(ctx, sx, sy, ex, ey, thick, color);
  strokeCapsule(ctx, ex, ey, hx, hy, thick * 0.9, color);
  if (handColor) fillCircle(ctx, hx, hy, thick * 0.58, handColor);
  if (cuff) fillCircle(ctx, hx, hy, cuff, cuffColor ?? color);
  return [ex, ey];
}

function getPose(enemy) {
  const attack = enemy.currentAttack;
  const state = enemy.state;
  const windupTotal = attack?.windup ?? 0.4;
  const windup = state === 'windup' ? clamp(enemy.stateTimer / windupTotal, 0, 1) : state === 'active' || state === 'recover' ? 1 : 0;
  const recover = state === 'recover' && attack ? clamp(enemy.stateTimer / Math.max(0.05, attack.recover), 0, 1) : 0;
  const stagger = state === 'stagger' ? clamp(enemy.stateTimer / 0.7, 0, 1) : 0;
  return {
    state,
    windup,
    recover,
    stagger,
    attackName: attack?.name ?? null,
    telegraph: attack?.telegraph ?? null,
    active: state === 'active',
    isWinding: state === 'windup',
  };
}

/** 1 -> windup pose, active -> strike pose, recover -> blend back to idle. */
function phaseBlend(pose, idle, windup, strike) {
  if (!pose.attackName || pose.state === 'stagger') return idle;
  if (pose.state === 'windup') {
    const t = easeOutCubic(pose.windup);
    return [idle[0] + (windup[0] - idle[0]) * t, idle[1] + (windup[1] - idle[1]) * t];
  }
  if (pose.state === 'active') return strike;
  if (pose.state === 'recover') {
    const t = easeOutCubic(pose.recover);
    return [strike[0] + (idle[0] - strike[0]) * t, strike[1] + (idle[1] - strike[1]) * t];
  }
  return idle;
}

// ---------------------------------------------------------------------------
// LOKI
// ---------------------------------------------------------------------------
function drawScepter(ctx, hx, hy, angle, glow = 0) {
  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(angle);
  // Shaft.
  const shaft = ctx.createLinearGradient(-3, 0, 3, 0);
  shaft.addColorStop(0, '#7f5c28');
  shaft.addColorStop(0.5, '#f0c873');
  shaft.addColorStop(1, '#7a531e');
  fillRR(ctx, -3, -66, 6, 90, 3, shaft, '#3d2a10', 1.4);
  // Prongs and green gem.
  ctx.strokeStyle = '#e4bd65';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -64);
  ctx.quadraticCurveTo(-15, -72, -11, -86);
  ctx.moveTo(0, -64);
  ctx.quadraticCurveTo(15, -72, 11, -86);
  ctx.stroke();
  glowCircle(ctx, 0, -74, 18 + glow * 22, 'rgba(125, 255, 159, 0.75)', 0.6 + glow * 0.4);
  fillEllipse(ctx, 0, -74, 6.5, 9.5, '#7dffa6', '#f2ffd9', 1.8);
  fillEllipse(ctx, -1.5, -77, 2.2, 3.2, 'rgba(255, 255, 255, 0.86)');
  ctx.restore();
}

function drawLoki(ctx, enemy, time) {
  const pose = getPose(enemy);
  const t = enemy.age;
  const green = '#2d7a50';
  const greenDark = '#163c2c';
  const greenLight = '#59c27d';
  const gold = '#e6b956';
  const goldDark = '#8d6a25';
  const skin = '#e8d7c4';
  const edge = '#09150f';
  const walking = enemy.state === 'idle' && Math.abs(enemy.x - (enemy.lastX ?? enemy.x)) >= 0 && enemy.state === 'idle';
  void walking;
  const stride = Math.sin(t * 9) * 0.25 * (enemy.state === 'idle' ? 1 : 0.3);
  const lean = pose.state === 'stagger' ? -5 * pose.stagger : 0;

  // Cape behind.
  ctx.save();
  const sway = Math.sin(time * 2.6 + enemy.phase) * 6 + (pose.state === 'recover' ? -8 : 0);
  ctx.beginPath();
  ctx.moveTo(-10, -108);
  ctx.quadraticCurveTo(-36 + sway, -86, -44 + sway, -30);
  ctx.quadraticCurveTo(-34 + sway, -10, -21 + sway * 0.4, -18);
  ctx.quadraticCurveTo(-20, -46, -7, -58);
  ctx.closePath();
  const cape = ctx.createLinearGradient(-44, -105, -8, -20);
  cape.addColorStop(0, '#216243');
  cape.addColorStop(0.65, '#123527');
  cape.addColorStop(1, '#0b231a');
  ctx.fillStyle = cape;
  ctx.fill();
  ctx.strokeStyle = goldDark;
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.restore();

  // Legs.
  drawLeg(ctx, -7, -54, -stride, 54, '#1e4c39', '#2a644a', '#17251f', 10, { toeColor: '#caa24d' });
  drawLeg(ctx, 7, -54, stride, 54, '#23583f', '#327657', '#17251f', 10.5, { toeColor: gold });

  ctx.save();
  ctx.translate(lean, pose.state === 'stagger' ? pose.stagger * 3 : 0);

  // Rear arm.
  const rearIdle = [-17, -65];
  const rearHand = pose.telegraph === 'blink' ? [-26, -96] : rearIdle;
  drawArm(ctx, -15, -98, rearHand[0], rearHand[1], greenDark, 8, { bend: 5, cuff: 5, cuffColor: green, edge });

  // Long tunic / torso.
  ctx.beginPath();
  ctx.moveTo(-17, -105);
  ctx.quadraticCurveTo(-20, -84, -16, -62);
  ctx.lineTo(-22, -37);
  ctx.lineTo(-2, -42);
  ctx.lineTo(10, -36);
  ctx.lineTo(17, -61);
  ctx.quadraticCurveTo(20, -84, 17, -105);
  ctx.quadraticCurveTo(0, -112, -17, -105);
  ctx.closePath();
  const tunic = ctx.createLinearGradient(-18, -108, 18, -36);
  tunic.addColorStop(0, greenLight);
  tunic.addColorStop(0.45, green);
  tunic.addColorStop(1, greenDark);
  ctx.fillStyle = tunic;
  ctx.fill();
  ctx.strokeStyle = edge;
  ctx.lineWidth = 2.2;
  ctx.stroke();
  // Gold trims.
  ctx.strokeStyle = gold;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-11, -104);
  ctx.lineTo(0, -80);
  ctx.lineTo(11, -104);
  ctx.moveTo(0, -80);
  ctx.lineTo(0, -48);
  ctx.stroke();
  fillRR(ctx, -15, -63, 30, 8, 3, '#31503a', edge, 1.4);
  fillRR(ctx, -4.5, -64, 9, 10, 2.5, gold, goldDark, 1.3);
  fillCircle(ctx, 0, -59, 2.4, '#8cffb0');
  // Shoulder guards.
  fillEllipse(ctx, -17, -102, 8.5, 7.5, greenDark, edge, 1.8);
  fillEllipse(ctx, 17, -102, 8.5, 7.5, green, edge, 1.8);
  fillRR(ctx, 11, -108, 12, 5, 2.5, gold, goldDark, 1.2);

  // Head with horned crown.
  ctx.save();
  ctx.translate(0, -108);
  fillRR(ctx, -5, -2, 10, 9, 3, '#c9b39d', edge, 1.3);
  fillEllipse(ctx, 0, -15, 10.5, 12.5, skin, '#5b493b', 1.7);
  // Slicked black hair.
  ctx.beginPath();
  ctx.moveTo(-10, -18);
  ctx.quadraticCurveTo(-8, -30, 2, -28);
  ctx.quadraticCurveTo(11, -28, 10.5, -17);
  ctx.quadraticCurveTo(5, -22, 1, -20);
  ctx.quadraticCurveTo(-4, -23, -10, -18);
  ctx.closePath();
  ctx.fillStyle = '#101915';
  ctx.fill();
  // Eyes, brows and smirk.
  fillEllipse(ctx, 3.8, -14.3, 2.2, 1.4, '#b5ffca');
  fillEllipse(ctx, -2.6, -14.3, 2, 1.3, '#b5ffca');
  ctx.strokeStyle = '#1b2a22';
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.moveTo(-6, -17.6);
  ctx.lineTo(-1, -16);
  ctx.moveTo(2, -16.2);
  ctx.lineTo(7.4, -18.2);
  ctx.moveTo(-2, -7.6);
  ctx.quadraticCurveTo(3, -5.8, 7, -8.4);
  ctx.stroke();
  // Golden horned crown.
  ctx.strokeStyle = '#f1c65c';
  ctx.lineWidth = 5.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-8, -24);
  ctx.quadraticCurveTo(-24, -28, -21, -49);
  ctx.moveTo(8, -24);
  ctx.quadraticCurveTo(24, -28, 21, -49);
  ctx.stroke();
  ctx.strokeStyle = '#8f6a20';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-8, -24);
  ctx.quadraticCurveTo(-24, -28, -21, -49);
  ctx.moveTo(8, -24);
  ctx.quadraticCurveTo(24, -28, 21, -49);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-12, -23);
  ctx.quadraticCurveTo(0, -34, 12, -23);
  ctx.lineTo(10, -19);
  ctx.lineTo(0, -23);
  ctx.lineTo(-10, -19);
  ctx.closePath();
  ctx.fillStyle = gold;
  ctx.fill();
  ctx.strokeStyle = goldDark;
  ctx.lineWidth = 1.3;
  ctx.stroke();
  fillEllipse(ctx, 0, -25.5, 2.8, 3.8, '#5cff91', '#e1ffe9', 1.1);
  ctx.restore();

  // Front arm + scepter pose.
  const idle = [22, -68];
  let hand = idle;
  let scepterAngle = 0.08;
  let scepterGlow = 0.15 + 0.1 * Math.sin(time * 4);
  if (pose.attackName === 'slash') {
    hand = phaseBlend(pose, idle, [28, -96], [45, -74]);
    scepterAngle = pose.state === 'windup' ? 0.1 - pose.windup * 1.6 : pose.state === 'active' ? 1.35 : 1.35 - pose.recover * 1.2;
    scepterGlow = pose.state === 'active' ? 0.9 : pose.state === 'windup' ? pose.windup * 0.6 : 0.3;
  } else if (pose.attackName === 'bolt') {
    hand = phaseBlend(pose, idle, [14, -82], [38, -86]);
    scepterAngle = pose.state === 'windup' ? 0.08 + pose.windup * 0.8 : pose.state === 'active' ? 1.15 : 1.15 - pose.recover * 0.9;
    scepterGlow = pose.state === 'windup' ? 0.3 + pose.windup * 0.7 : pose.state === 'active' ? 1 : 0.5;
  } else if (pose.telegraph === 'blink') {
    hand = phaseBlend(pose, idle, [30, -92], [10, -96]);
    scepterAngle = 0.35;
    scepterGlow = 1;
  }
  drawArm(ctx, 17, -99, hand[0], hand[1], green, 8.5, { bend: 5, cuff: 4.5, cuffColor: gold, edge });
  drawScepter(ctx, hand[0] + 2, hand[1], scepterAngle, scepterGlow);
  if (pose.telegraph === 'blink') {
    glowCircle(ctx, 0, -78, 50 + 16 * Math.sin(time * 18), 'rgba(125, 255, 168, 0.55)', 0.7);
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// ULTRON
// ---------------------------------------------------------------------------
function drawUltron(ctx, enemy, time) {
  const pose = getPose(enemy);
  const steel = '#8793a8';
  const steelLight = '#eef3fa';
  const steelDark = '#3c4658';
  const dark = '#242c3b';
  const red = '#ff4d4d';
  const edge = '#10151f';
  const stride = Math.sin(enemy.age * 9.5) * 0.22 * (enemy.state === 'idle' ? 1 : 0.25);
  const rush = pose.attackName === 'rush';
  const lean = rush && (pose.state === 'windup' || pose.state === 'active') ? (pose.state === 'active' ? 11 : -5) : 0;
  const crouch = pose.state === 'stagger' ? 4 : 0;

  drawLeg(ctx, -10, -60 + crouch, -stride, 59, '#566174', '#77849a', dark, 15, { kneeColor: '#ff5d52', toeColor: '#a9b5c7' });
  drawLeg(ctx, 10, -60 + crouch, stride + (rush && pose.active ? 0.25 : 0), 59, '#67748a', steel, '#323a49', 15.5, { kneeColor: '#ff5d52', toeColor: '#b9c4d6' });

  ctx.save();
  ctx.translate(lean, 0);

  // Rear arm.
  const rearIdle = [-25, -69];
  let rearHand = rearIdle;
  if (pose.attackName === 'plasma') {
    rearHand = phaseBlend(pose, rearIdle, [22, -86], [10, -88]);
  } else if (rush) {
    rearHand = phaseBlend(pose, rearIdle, [-32, -84], [10, -88]);
  } else if (pose.state === 'stagger') {
    rearHand = [-34, -76];
  }
  drawArm(ctx, -22, -103, rearHand[0], rearHand[1], '#5b667b', 11.5, { bend: 7, handColor: steel, edge });
  // Rear forearm plate.
  fillCircle(ctx, rearHand[0], rearHand[1], 6.5, '#aab5c7', edge, 1.8);

  // Torso: broad armored robot chest.
  ctx.beginPath();
  ctx.moveTo(-27, -111);
  ctx.quadraticCurveTo(-30, -88, -18, -62);
  ctx.lineTo(-13, -52);
  ctx.lineTo(13, -52);
  ctx.lineTo(18, -62);
  ctx.quadraticCurveTo(30, -88, 27, -111);
  ctx.quadraticCurveTo(0, -120, -27, -111);
  ctx.closePath();
  const torso = ctx.createLinearGradient(-28, -116, 26, -52);
  torso.addColorStop(0, steelLight);
  torso.addColorStop(0.34, steel);
  torso.addColorStop(0.7, '#556176');
  torso.addColorStop(1, '#2d3646');
  ctx.fillStyle = torso;
  ctx.fill();
  ctx.strokeStyle = edge;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  // Chest plates.
  ctx.strokeStyle = 'rgba(20, 28, 42, 0.66)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-16, -109);
  ctx.lineTo(-7, -98);
  ctx.lineTo(-9, -78);
  ctx.moveTo(16, -109);
  ctx.lineTo(7, -98);
  ctx.lineTo(9, -78);
  ctx.moveTo(-16, -67);
  ctx.lineTo(16, -67);
  ctx.moveTo(0, -96);
  ctx.lineTo(0, -56);
  ctx.stroke();
  // Abdominal segments.
  for (let i = 0; i < 3; i += 1) {
    fillRR(ctx, -11, -67 + i * 5, 22, 3.5, 1.5, i % 2 === 0 ? '#4b576b' : '#69768c');
  }
  fillRR(ctx, -14, -55, 28, 7, 2.5, '#374153', edge, 1.5);
  // Red chest reactor.
  const coreGlow = pose.attackName === 'plasma' && pose.state !== 'recover' ? 1 : 0.6;
  glowCircle(ctx, 0, -93, 15 + coreGlow * 8, 'rgba(255, 78, 76, 0.7)', 0.7);
  fillCircle(ctx, 0, -93, 8.5, '#311012', '#b5c0d1', 2.2);
  fillCircle(ctx, 0, -93, 4.8 + 1.2 * Math.sin(time * 7), red, '#ffe3dc', 1.1);
  // Shoulder armor.
  fillEllipse(ctx, -26, -108, 12, 11, '#a9b5c6', edge, 2.2);
  fillEllipse(ctx, 26, -108, 12.5, 11.5, steelLight, edge, 2.2);
  fillCircle(ctx, 26, -108, 5, '#5e6b81', edge, 1.4);
  for (const side of [-1, 1]) {
    ctx.strokeStyle = '#ccd6e5';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(side * 19, -113);
    ctx.lineTo(side * 30, -118);
    ctx.stroke();
  }

  // Robot head.
  ctx.save();
  ctx.translate(0, -116);
  // Neck.
  fillRR(ctx, -7, -4, 14, 10, 3, '#3d4759', edge, 1.5);
  // Side antennae / ear fins.
  ctx.strokeStyle = steel;
  ctx.lineWidth = 4.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-10, -14);
  ctx.quadraticCurveTo(-23, -19, -23, -33);
  ctx.moveTo(10, -14);
  ctx.quadraticCurveTo(23, -19, 23, -33);
  ctx.stroke();
  ctx.strokeStyle = '#dfe8f5';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-10, -17);
  ctx.quadraticCurveTo(-21, -21, -22, -33);
  ctx.moveTo(10, -17);
  ctx.quadraticCurveTo(21, -21, 22, -33);
  ctx.stroke();
  // Skull.
  ctx.beginPath();
  ctx.moveTo(-11, -24);
  ctx.quadraticCurveTo(0, -31, 11, -24);
  ctx.lineTo(12, -13);
  ctx.lineTo(8, -4);
  ctx.lineTo(-8, -4);
  ctx.lineTo(-12, -13);
  ctx.closePath();
  const headGrad = ctx.createLinearGradient(-12, -28, 12, -4);
  headGrad.addColorStop(0, steelLight);
  headGrad.addColorStop(0.55, steel);
  headGrad.addColorStop(1, '#4e5a6e');
  ctx.fillStyle = headGrad;
  ctx.fill();
  ctx.strokeStyle = edge;
  ctx.lineWidth = 2.2;
  ctx.stroke();
  // Faceplate split.
  ctx.strokeStyle = 'rgba(20, 28, 42, 0.62)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, -27);
  ctx.lineTo(0, -6);
  ctx.moveTo(-9, -9);
  ctx.lineTo(9, -9);
  ctx.stroke();
  // Glowing eyes.
  const eyeGlow = pose.attackName === 'plasma' && (pose.state === 'windup' || pose.state === 'active') ? 1 : 0.35;
  glowCircle(ctx, -4.8, -17, 8 + eyeGlow * 5, 'rgba(255, 67, 62, 0.8)', 0.7 + eyeGlow * 0.3);
  glowCircle(ctx, 4.8, -17, 8 + eyeGlow * 5, 'rgba(255, 67, 62, 0.8)', 0.7 + eyeGlow * 0.3);
  fillEllipse(ctx, -4.8, -17, 4.3, 2.4, '#ff443e', '#ffd4c7', 1);
  fillEllipse(ctx, 4.8, -17, 4.3, 2.4, '#ff443e', '#ffd4c7', 1);
  // Mouth grille.
  fillRR(ctx, -6.2, -10.5, 12.4, 3.4, 1.4, '#2b1114');
  fillRR(ctx, -4.8, -9.9, 2, 2.2, 0.6, '#ff5a4a');
  fillRR(ctx, 0.2, -9.9, 2, 2.2, 0.6, '#ff5a4a');
  fillRR(ctx, 3.8, -9.9, 1.8, 2.2, 0.6, '#ff5a4a');
  ctx.restore();

  // Front arm + attack pose.
  const frontIdle = [27 + stride * 10, -68];
  let frontHand = frontIdle;
  if (pose.attackName === 'rush') {
    frontHand = phaseBlend(pose, frontIdle, [8, -88], [46, -82]);
  } else if (pose.attackName === 'plasma') {
    frontHand = phaseBlend(pose, frontIdle, [34, -88], [40, -88]);
  } else if (pose.state === 'stagger') {
    frontHand = [34, -76];
  }
  drawArm(ctx, 25, -103, frontHand[0], frontHand[1], steel, 12, { bend: 7, handColor: '#bcc7d8', edge });
  fillCircle(ctx, frontHand[0], frontHand[1], 6.2, '#a9b5c8', edge, 1.8);
  // Palm blaster glow.
  if (pose.attackName === 'plasma') {
    let glow = 0;
    if (pose.state === 'windup') glow = pose.windup;
    else if (pose.state === 'active') glow = 1;
    else if (pose.state === 'recover') glow = 1 - pose.recover;
    if (glow > 0.05) {
      glowCircle(ctx, frontHand[0] + 4, frontHand[1], 12 + glow * 18, 'rgba(255, 88, 76, 0.85)', glow);
      fillCircle(ctx, frontHand[0] + 4, frontHand[1], 4 + glow * 3.5, '#fff0df');
    }
  }
  if (rush && pose.state === 'windup') {
    glowCircle(ctx, 0, -8, 90, 'rgba(255, 80, 70, 0.28)', pose.windup * 0.7);
  }
  if (pose.state === 'stagger') {
    ctx.globalAlpha = 0.16;
    fillRR(ctx, -24, -112, 48, 62, 12, '#ffffff');
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// ULTRON DRONE
// ---------------------------------------------------------------------------
function drawDrone(ctx, enemy, time) {
  const pose = getPose(enemy);
  const hoverTilt = Math.sin(enemy.age * 2.4 + enemy.phase) * 0.09;
  const charging = pose.attackName === 'drone_bolt';
  const chargeLevel = pose.state === 'windup' ? pose.windup : pose.state === 'active' ? 1 : pose.state === 'recover' ? 1 - pose.recover : 0;
  const staggerWobble = pose.state === 'stagger' ? Math.sin(enemy.stateTimer * 38) * 0.24 : 0;

  ctx.save();
  ctx.translate(0, -20);
  ctx.rotate(hoverTilt + staggerWobble);
  ctx.translate(0, 20);

  // Thruster jets.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const tx of [-22, 20]) {
    const flame = 12 + 5 * Math.sin(time * 28 + tx);
    const g = ctx.createLinearGradient(tx, -14, tx, 10 + flame);
    g.addColorStop(0, 'rgba(255, 240, 190, 0.9)');
    g.addColorStop(0.35, 'rgba(255, 130, 78, 0.7)');
    g.addColorStop(1, 'rgba(255, 80, 50, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(tx - 5, -13);
    ctx.lineTo(tx + 5, -13);
    ctx.lineTo(tx + 2, 2 + flame);
    ctx.lineTo(tx - 2, 2 + flame);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Side thruster pods.
  fillRR(ctx, -32, -30, 14, 20, 5, '#4e5a6d', '#11151e', 2);
  fillRR(ctx, 18, -30, 14, 20, 5, '#748197', '#11151e', 2);
  fillCircle(ctx, -25, -20, 3.4, '#ffb066');
  fillCircle(ctx, 25, -20, 3.4, '#ffb066');

  // Main armored body.
  ctx.beginPath();
  ctx.moveTo(-24, -29);
  ctx.quadraticCurveTo(-27, -42, -10, -44);
  ctx.lineTo(12, -44);
  ctx.quadraticCurveTo(28, -41, 25, -27);
  ctx.quadraticCurveTo(23, -12, 9, -10);
  ctx.lineTo(-10, -10);
  ctx.quadraticCurveTo(-23, -13, -24, -29);
  ctx.closePath();
  const body = ctx.createLinearGradient(-24, -44, 22, -10);
  body.addColorStop(0, '#d7e0ee');
  body.addColorStop(0.4, '#7e8b9f');
  body.addColorStop(1, '#2e3748');
  ctx.fillStyle = body;
  ctx.fill();
  ctx.strokeStyle = '#0f141e';
  ctx.lineWidth = 2.2;
  ctx.stroke();
  // Orange warning stripes.
  fillRR(ctx, -22, -32, 8, 4, 1.5, '#ff7a52');
  fillRR(ctx, 14, -32, 8, 4, 1.5, '#ff7a52');
  ctx.strokeStyle = 'rgba(13, 19, 30, 0.6)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-12, -12);
  ctx.lineTo(-14, -20);
  ctx.moveTo(8, -11);
  ctx.lineTo(10, -19);
  ctx.stroke();

  // Top sensor fin.
  ctx.beginPath();
  ctx.moveTo(-4, -43);
  ctx.lineTo(0, -52);
  ctx.lineTo(5, -43);
  ctx.closePath();
  ctx.fillStyle = '#8895aa';
  ctx.fill();
  ctx.strokeStyle = '#0f141e';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Central eye.
  const eyeX = 6;
  const eyeY = -27;
  fillCircle(ctx, eyeX, eyeY, 10.5, '#1a0c0d', '#c3cfde', 2.4);
  glowCircle(ctx, eyeX, eyeY, 11 + chargeLevel * 15, 'rgba(255, 93, 74, 0.9)', 0.6 + chargeLevel * 0.4);
  fillCircle(ctx, eyeX, eyeY, 6.5, chargeLevel > 0.5 ? '#ffd9a8' : '#ff6c54');
  fillCircle(ctx, eyeX + 1.2, eyeY - 1, 2.6 + chargeLevel * 1.6, '#fff8ec');
  // Eye lid/brow for readable expression.
  ctx.strokeStyle = '#161d2a';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(eyeX - 8, eyeY - 8);
  ctx.lineTo(eyeX + 8, eyeY - 8);
  ctx.stroke();

  ctx.restore();
}

// ---------------------------------------------------------------------------
// EBONY MAW
// ---------------------------------------------------------------------------
function drawMaw(ctx, enemy, time) {
  const pose = getPose(enemy);
  const t = enemy.age;
  const robe = '#2a184d';
  const robeLight = '#4f3282';
  const robeDark = '#120a26';
  const trim = '#8f6bd1';
  const skin = '#b7c3d8';
  const skinDark = '#75829a';
  const edge = '#090416';
  const floatBob = Math.sin(t * 2.2 + enemy.phase) * 2.5;
  const castName = pose.attackName;
  const casting = (castName === 'orb' || castName === 'shard_volley') && pose.state !== 'recover';

  ctx.save();
  ctx.translate(0, floatBob);

  // Flowing robe skirt (no feet — he hovers).
  ctx.beginPath();
  ctx.moveTo(-17, -98);
  ctx.quadraticCurveTo(-28, -65, -34, -30 + Math.sin(time * 2.4 + 1) * 4);
  ctx.lineTo(-22, -40);
  ctx.lineTo(-20, -16 + Math.sin(time * 2 + 0.4) * 4);
  ctx.lineTo(-8, -37);
  ctx.lineTo(0, -13 + Math.sin(time * 2.4 + 2) * 4);
  ctx.lineTo(8, -38);
  ctx.lineTo(20, -17 + Math.sin(time * 2.2 + 1.2) * 4);
  ctx.lineTo(24, -40);
  ctx.lineTo(34, -31 + Math.sin(time * 2.6 + 0.6) * 4);
  ctx.quadraticCurveTo(26, -68, 17, -98);
  ctx.closePath();
  const skirt = ctx.createLinearGradient(-30, -98, 30, -16);
  skirt.addColorStop(0, robeLight);
  skirt.addColorStop(0.5, robe);
  skirt.addColorStop(1, robeDark);
  ctx.fillStyle = skirt;
  ctx.fill();
  ctx.strokeStyle = edge;
  ctx.lineWidth = 2.2;
  ctx.stroke();
  // Center robe panel with violet runes.
  ctx.beginPath();
  ctx.moveTo(-7, -92);
  ctx.lineTo(-13, -28);
  ctx.lineTo(0, -18);
  ctx.lineTo(13, -28);
  ctx.lineTo(7, -92);
  ctx.closePath();
  ctx.fillStyle = 'rgba(124, 82, 200, 0.42)';
  ctx.fill();
  ctx.strokeStyle = trim;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  for (let i = 0; i < 3; i += 1) {
    fillCircle(ctx, 0, -76 + i * 17, 2.4, '#d5b6ff');
    ctx.strokeStyle = 'rgba(213, 182, 255, 0.6)';
    ctx.beginPath();
    ctx.arc(0, -76 + i * 17, 7, 0.2, Math.PI - 0.2);
    ctx.stroke();
  }

  // Tall cape collar behind head.
  ctx.beginPath();
  ctx.moveTo(-12, -108);
  ctx.quadraticCurveTo(-36, -122, -35, -150);
  ctx.quadraticCurveTo(-22, -140, -16, -128);
  ctx.lineTo(-8, -112);
  ctx.closePath();
  fillRR;
  ctx.fillStyle = robeDark;
  ctx.fill();
  ctx.strokeStyle = trim;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(12, -108);
  ctx.quadraticCurveTo(36, -122, 35, -150);
  ctx.quadraticCurveTo(22, -140, 16, -128);
  ctx.lineTo(8, -112);
  ctx.closePath();
  ctx.fillStyle = robeDark;
  ctx.fill();
  ctx.stroke();

  // Rear arm, long and thin.
  const rearIdle = [-19, -72];
  const rearCast = castName === 'orb' ? [-28, -92] : [-16, -94];
  const rearHand = phaseBlend(pose, rearIdle, rearCast, rearCast);
  drawArm(ctx, -15, -101, rearHand[0], rearHand[1], robeDark, 7, { bend: 6, handColor: skinDark, edge });
  // Long fingers.
  ctx.strokeStyle = skinDark;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i += 1) {
    ctx.beginPath();
    ctx.moveTo(rearHand[0], rearHand[1]);
    ctx.lineTo(rearHand[0] - 5 - i * 2, rearHand[1] + 8 + i * 2);
    ctx.stroke();
  }

  // Thin torso.
  ctx.beginPath();
  ctx.moveTo(-16, -106);
  ctx.quadraticCurveTo(-17, -86, -11, -72);
  ctx.lineTo(11, -72);
  ctx.quadraticCurveTo(17, -86, 16, -106);
  ctx.quadraticCurveTo(0, -112, -16, -106);
  ctx.closePath();
  const torso = ctx.createLinearGradient(-16, -108, 16, -72);
  torso.addColorStop(0, robeLight);
  torso.addColorStop(1, robe);
  ctx.fillStyle = torso;
  ctx.fill();
  ctx.strokeStyle = edge;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.strokeStyle = trim;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-11, -104);
  ctx.lineTo(0, -86);
  ctx.lineTo(11, -104);
  ctx.stroke();
  fillEllipse(ctx, 0, -94, 4.5, 5.5, '#c6a2ff', '#f0e2ff', 1.3);
  // Shoulders.
  fillEllipse(ctx, -15, -104, 8, 7, robeDark, trim, 1.4);
  fillEllipse(ctx, 15, -104, 8, 7, robe, trim, 1.4);

  // Head: gaunt, hooded alien face.
  ctx.save();
  ctx.translate(0, -110);
  fillRR(ctx, -4, -4, 8, 9, 2.5, skinDark, edge, 1.2);
  // Hood shell.
  ctx.beginPath();
  ctx.moveTo(-13, -11);
  ctx.quadraticCurveTo(-17, -33, 0, -35);
  ctx.quadraticCurveTo(17, -33, 13, -11);
  ctx.lineTo(10, -22);
  ctx.lineTo(0, -26);
  ctx.lineTo(-10, -22);
  ctx.closePath();
  ctx.fillStyle = robeDark;
  ctx.fill();
  ctx.strokeStyle = trim;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // Long face.
  ctx.beginPath();
  ctx.moveTo(-8.5, -23);
  ctx.quadraticCurveTo(0, -29, 8.5, -23);
  ctx.lineTo(8.5, -11);
  ctx.quadraticCurveTo(5, 1, 0, 4);
  ctx.quadraticCurveTo(-5, 1, -8.5, -11);
  ctx.closePath();
  const face = ctx.createLinearGradient(-8, -26, 8, 3);
  face.addColorStop(0, skin);
  face.addColorStop(1, skinDark);
  ctx.fillStyle = face;
  ctx.fill();
  ctx.strokeStyle = edge;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // Sunken eyes with violet pupils.
  fillEllipse(ctx, -3.8, -15.5, 3.6, 2.5, '#1b1830');
  fillEllipse(ctx, 4, -15.5, 3.6, 2.5, '#1b1830');
  fillCircle(ctx, -3.6, -15.3, 1.1, '#d3b1ff');
  fillCircle(ctx, 4.2, -15.3, 1.1, '#d3b1ff');
  // Angular cheek creases and thin mouth.
  ctx.strokeStyle = 'rgba(25, 20, 48, 0.64)';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(-5, -10);
  ctx.lineTo(-3.4, -5);
  ctx.moveTo(5, -10);
  ctx.lineTo(3.4, -5);
  ctx.moveTo(-2.5, -2.8);
  ctx.lineTo(2.8, -2.8);
  ctx.stroke();
  ctx.restore();

  // Front arm + telekinetic gestures.
  const frontIdle = [20, -73];
  let frontHand = frontIdle;
  let castGlow = 0;
  if (castName === 'orb') {
    frontHand = phaseBlend(pose, frontIdle, [30, -97], [42, -92]);
    castGlow = pose.state === 'windup' ? pose.windup : pose.state === 'active' ? 1 : 0;
  } else if (castName === 'shard_volley') {
    frontHand = phaseBlend(pose, frontIdle, [34, -92], [42, -90]);
    castGlow = pose.state === 'windup' ? pose.windup : pose.state === 'active' ? 1 : 0;
  } else if (castName === 'warp') {
    frontHand = phaseBlend(pose, frontIdle, [28, -100], [6, -102]);
    castGlow = 0.6;
  }
  drawArm(ctx, 15, -101, frontHand[0], frontHand[1], robe, 7.5, { bend: 6, handColor: skin, edge });
  // Splayed fingers.
  ctx.strokeStyle = skin;
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  const spread = casting ? 1 : 0.25;
  for (let i = 0; i < 4; i += 1) {
    const a = -0.7 + i * 0.42 * (0.5 + spread * 0.8);
    ctx.beginPath();
    ctx.moveTo(frontHand[0] + 2, frontHand[1]);
    ctx.lineTo(frontHand[0] + 2 + Math.cos(a) * (9 + i * 1.3), frontHand[1] + Math.sin(a) * (9 + i * 1.3));
    ctx.stroke();
  }
  if (castGlow > 0.04) {
    if (castName === 'orb') {
      const r = 8 + castGlow * 12;
      glowCircle(ctx, frontHand[0] + 8, frontHand[1] - 10, r * 2.4, 'rgba(163, 103, 255, 0.8)', castGlow);
      fillCircle(ctx, frontHand[0] + 8, frontHand[1] - 10, r * 0.72, '#a66eff', '#f0e2ff', 2);
      fillCircle(ctx, frontHand[0] + 4, frontHand[1] - 13, r * 0.25, '#26104d');
    } else {
      glowCircle(ctx, frontHand[0] + 8, frontHand[1], 20 + castGlow * 14, 'rgba(181, 140, 255, 0.72)', castGlow);
      for (let i = 0; i < 3; i += 1) {
        fillEllipse(ctx, frontHand[0] + 18 + i * 8, frontHand[1] - 8 + i * 8, 3.5, 9, '#e3ccff', '#7f4de0', 1, 0.6);
      }
    }
  }
  // Telekinetic aura ring when casting.
  if (casting) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = 'rgba(181, 140, 255, 0.4)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([10, 9]);
    ctx.lineDashOffset = -time * 46;
    ctx.beginPath();
    ctx.ellipse(0, -70, 46, 72, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// THANOS
// ---------------------------------------------------------------------------
function drawThanosBlade(ctx, hx, hy, angle, glow = 0) {
  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(angle);
  // Grip.
  fillRR(ctx, -4, -6, 8, 26, 3, '#4b3220', '#1c1109', 1.8);
  fillCircle(ctx, 0, 22, 5.5, '#e1ae48', '#5e4012', 1.6);
  // Curved cleaver blade extending upward from the hand.
  ctx.beginPath();
  ctx.moveTo(-10, -4);
  ctx.quadraticCurveTo(-25, -50, -8, -102);
  ctx.quadraticCurveTo(8, -88, 14, -64);
  ctx.quadraticCurveTo(7, -43, 18, -12);
  ctx.closePath();
  const blade = ctx.createLinearGradient(-22, -90, 18, -10);
  blade.addColorStop(0, '#f0e4ff');
  blade.addColorStop(0.4, '#9a83bd');
  blade.addColorStop(0.7, '#4d3a6c');
  blade.addColorStop(1, '#c6a1ff');
  ctx.fillStyle = blade;
  ctx.fill();
  ctx.strokeStyle = '#1d122b';
  ctx.lineWidth = 2.4;
  ctx.stroke();
  // Gold spine/guard.
  ctx.strokeStyle = '#e6b450';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-11, -8);
  ctx.quadraticCurveTo(-8, -54, -8, -94);
  ctx.stroke();
  fillRR(ctx, -13, -12, 27, 7, 3, '#e6b450', '#5e4012', 1.6);
  glowCircle(ctx, 0, -58, 24 + glow * 24, 'rgba(185, 125, 255, 0.7)', 0.35 + glow * 0.5);
  ctx.restore();
}

function drawThanos(ctx, enemy, time) {
  const pose = getPose(enemy);
  const t = enemy.age;
  const purple = '#8a58c4';
  const purpleDark = '#563585';
  const purpleLight = '#b685e8';
  const armor = '#232a4d';
  const armorLight = '#3e4a7a';
  const gold = '#e2b24e';
  const goldDark = '#765417';
  const edge = '#130d22';
  const walkStride = Math.sin(t * 7) * 0.24 * (enemy.state === 'idle' ? 1 : 0.2);
  const attackName = pose.attackName;
  const lean = attackName === 'charge' ? (pose.state === 'windup' ? -7 : pose.state === 'active' ? 9 : 0) : 0;
  const crouch = attackName === 'slam' && pose.state === 'active' ? 8 : attackName === 'slam' && pose.state === 'windup' ? -3 : 0;

  // Legs.
  drawLeg(ctx, -17, -72 + crouch, -walkStride, 70, armor, armorLight, '#1a203b', 22, { kneeColor: gold, toeColor: goldDark });
  drawLeg(ctx, 17, -72 + crouch, walkStride + (attackName === 'charge' && pose.state === 'active' ? 0.22 : 0), 70, '#2c365e', '#536197', '#232a4d', 23, { kneeColor: gold, toeColor: gold });

  ctx.save();
  ctx.translate(lean, crouch);

  // Rear arm.
  const rearIdle = [-38, -76];
  let rearHand = rearIdle;
  let rearBend = 10;
  if (attackName === 'slam') {
    rearHand = phaseBlend(pose, rearIdle, [12, -150], [26, -60]);
    rearBend = pose.state === 'windup' ? 6 : 8;
  } else if (attackName === 'shockwave') {
    rearHand = phaseBlend(pose, rearIdle, [4, -152], [-36, -60]);
    rearBend = pose.state === 'active' ? 12 : 6;
  } else if (attackName === 'charge') {
    rearHand = phaseBlend(pose, rearIdle, [-44, -96], [22, -84]);
  }
  drawArm(ctx, -34, -118, rearHand[0], rearHand[1], purpleDark, 20, { bend: rearBend, handColor: purple, edge });
  // Rear gauntlet cuff.
  fillEllipse(ctx, rearHand[0], rearHand[1], 10, 8, '#d6a642', goldDark, 2);

  // Massive armored torso.
  ctx.beginPath();
  ctx.moveTo(-38, -132);
  ctx.quadraticCurveTo(-42, -103, -25, -72);
  ctx.lineTo(-20, -58);
  ctx.lineTo(20, -58);
  ctx.lineTo(25, -72);
  ctx.quadraticCurveTo(42, -103, 38, -132);
  ctx.quadraticCurveTo(0, -144, -38, -132);
  ctx.closePath();
  const torsoGrad = ctx.createLinearGradient(-40, -138, 34, -58);
  torsoGrad.addColorStop(0, armorLight);
  torsoGrad.addColorStop(0.45, armor);
  torsoGrad.addColorStop(1, '#141a33');
  ctx.fillStyle = torsoGrad;
  ctx.fill();
  ctx.strokeStyle = edge;
  ctx.lineWidth = 3;
  ctx.stroke();
  // Purple pectoral / sternum area.
  ctx.beginPath();
  ctx.moveTo(-15, -126);
  ctx.lineTo(15, -126);
  ctx.lineTo(9, -86);
  ctx.lineTo(0, -78);
  ctx.lineTo(-9, -86);
  ctx.closePath();
  const chest = ctx.createLinearGradient(-14, -126, 14, -78);
  chest.addColorStop(0, purpleLight);
  chest.addColorStop(1, purple);
  ctx.fillStyle = chest;
  ctx.fill();
  ctx.strokeStyle = edge;
  ctx.lineWidth = 2;
  ctx.stroke();
  // Gold chest trim.
  ctx.strokeStyle = gold;
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(-28, -127);
  ctx.lineTo(-12, -111);
  ctx.lineTo(-9, -91);
  ctx.moveTo(28, -127);
  ctx.lineTo(12, -111);
  ctx.lineTo(9, -91);
  ctx.stroke();
  // Armored abs.
  for (let i = 0; i < 3; i += 1) {
    fillRR(ctx, -16 + i * 1.5, -83 + i * 8, 32 - i * 3, 5.5, 2.2, i % 2 === 0 ? '#1c2443' : '#34416f', edge, 1.3);
  }
  // Gold war belt.
  fillRR(ctx, -24, -63, 48, 10, 4, gold, goldDark, 2);
  fillEllipse(ctx, 0, -58, 8, 6, goldDark, edge, 1.8);
  fillEllipse(ctx, 0, -58, 4, 3, '#ffe69c');
  // Huge gold-trimmed pauldrons.
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    ctx.beginPath();
    ctx.moveTo(28, -132);
    ctx.quadraticCurveTo(48, -148, 52, -120);
    ctx.quadraticCurveTo(49, -104, 34, -108);
    ctx.closePath();
    const pauldron = ctx.createLinearGradient(26, -144, 50, -108);
    pauldron.addColorStop(0, '#f0c76a');
    pauldron.addColorStop(0.5, gold);
    pauldron.addColorStop(1, goldDark);
    ctx.fillStyle = pauldron;
    ctx.fill();
    ctx.strokeStyle = edge;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 244, 200, 0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(35, -134);
    ctx.lineTo(46, -127);
    ctx.stroke();
    ctx.restore();
  }

  // Head: bald purple titan with ridged chin.
  ctx.save();
  ctx.translate(0, -135);
  fillRR(ctx, -8, -4, 16, 12, 4, purpleDark, edge, 1.8);
  ctx.beginPath();
  ctx.moveTo(-14, -8);
  ctx.quadraticCurveTo(-15, -30, 0, -31);
  ctx.quadraticCurveTo(15, -30, 14, -8);
  ctx.lineTo(11, 3);
  ctx.lineTo(6, 7);
  ctx.lineTo(-6, 7);
  ctx.lineTo(-11, 3);
  ctx.closePath();
  const face = ctx.createLinearGradient(-14, -28, 12, 6);
  face.addColorStop(0, purpleLight);
  face.addColorStop(0.55, purple);
  face.addColorStop(1, purpleDark);
  ctx.fillStyle = face;
  ctx.fill();
  ctx.strokeStyle = edge;
  ctx.lineWidth = 2.4;
  ctx.stroke();
  // Vertical chin ridges.
  ctx.strokeStyle = 'rgba(40, 20, 72, 0.62)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-5, 1);
  ctx.lineTo(-4, 6);
  ctx.moveTo(0, 1);
  ctx.lineTo(0, 7);
  ctx.moveTo(5, 1);
  ctx.lineTo(4, 6);
  ctx.stroke();
  // Deep-set eyes and heavy brow.
  ctx.strokeStyle = '#27143f';
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.moveTo(-11, -14);
  ctx.lineTo(-3, -11);
  ctx.moveTo(3, -11);
  ctx.lineTo(11, -14);
  ctx.stroke();
  fillEllipse(ctx, -5.2, -9.8, 2.4, 1.3, '#f2e8ff');
  fillEllipse(ctx, 5.2, -9.8, 2.4, 1.3, '#f2e8ff');
  fillCircle(ctx, -4.8, -9.8, 1, '#5a3892');
  fillCircle(ctx, 5.6, -9.8, 1, '#5a3892');
  // Nose and mouth.
  ctx.strokeStyle = '#3f2268';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(0, -10);
  ctx.lineTo(-2, -3.5);
  ctx.lineTo(2, -3.5);
  ctx.moveTo(-5, -1);
  ctx.quadraticCurveTo(0, -2, 5, -1);
  ctx.stroke();
  ctx.restore();

  // Front arm with Infinity Gauntlet, holding the great blade.
  const frontIdle = [40 + walkStride * 6, -76];
  let frontHand = frontIdle;
  let frontBend = 10;
  let bladeAngle = 0.6;
  let bladeGlow = 0.15 + 0.08 * Math.sin(time * 3);
  if (attackName === 'slam') {
    frontHand = phaseBlend(pose, frontIdle, [30, -150], [52, -48]);
    frontBend = pose.state === 'windup' ? 6 : 5;
    bladeAngle = pose.state === 'windup' ? -0.2 - pose.windup * 0.55 : pose.state === 'active' ? 1.25 : 1.25 - pose.recover * 0.6;
    bladeGlow = pose.state === 'active' ? 1 : pose.state === 'windup' ? pose.windup * 0.8 : 0.35;
  } else if (attackName === 'shockwave') {
    frontHand = phaseBlend(pose, frontIdle, [26, -146], [44, -44]);
    frontBend = 6;
    bladeAngle = pose.state === 'windup' ? -0.15 - pose.windup * 0.4 : pose.state === 'active' ? 1.32 : 1.32 - pose.recover * 0.7;
    bladeGlow = pose.state === 'active' ? 1 : pose.state === 'windup' ? pose.windup * 0.7 : 0.4;
  } else if (attackName === 'charge') {
    frontHand = phaseBlend(pose, frontIdle, [16, -68], [48, -80]);
    frontBend = 8;
    bladeAngle = pose.state === 'windup' ? 0.9 + pose.windup * 0.8 : pose.state === 'active' ? 0.05 : 0.05 + pose.recover * 0.55;
    bladeGlow = pose.state === 'active' ? 0.8 : 0.3;
  }
  drawArm(ctx, 35, -118, frontHand[0], frontHand[1], purple, 21, { bend: frontBend, handColor: purpleLight, edge });
  // Golden Infinity Gauntlet on the front forearm.
  fillEllipse(ctx, frontHand[0] - 2, frontHand[1] - 2, 14, 12, '#e0af49', goldDark, 2.4);
  const stones = ['#ffd35c', '#ff5f57', '#5fe6ff', '#b58cff', '#59e37b', '#ff9d3d'];
  stones.forEach((stone, i) => {
    const a = (i / stones.length) * Math.PI * 2 + 0.4;
    glowCircle(ctx, frontHand[0] - 2 + Math.cos(a) * 7.2, frontHand[1] - 2 + Math.sin(a) * 6, 5, stone, 0.75);
    fillCircle(ctx, frontHand[0] - 2 + Math.cos(a) * 7.2, frontHand[1] - 2 + Math.sin(a) * 6, 1.9, stone);
  });
  drawThanosBlade(ctx, frontHand[0] + 2, frontHand[1] + 2, bladeAngle, bladeGlow);

  // Ground impact flare for slams.
  if (attackName === 'slam' && pose.state === 'active') {
    glowCircle(ctx, 52, -12, 52, 'rgba(192, 132, 252, 0.8)', 0.85);
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// DOCTOR DOOM (with energy shield bubble)
// ---------------------------------------------------------------------------
function drawDoomMaskHead(ctx) {
  // Hood shell.
  ctx.beginPath();
  ctx.moveTo(-17, 2);
  ctx.quadraticCurveTo(-21, -28, 0, -38);
  ctx.quadraticCurveTo(21, -28, 17, 2);
  ctx.lineTo(13, 13);
  ctx.lineTo(-13, 13);
  ctx.closePath();
  const hood = ctx.createLinearGradient(-18, -34, 16, 12);
  hood.addColorStop(0, '#346c51');
  hood.addColorStop(0.6, '#1b4534');
  hood.addColorStop(1, '#0c251b');
  ctx.fillStyle = hood;
  ctx.fill();
  ctx.strokeStyle = '#071710';
  ctx.lineWidth = 2.2;
  ctx.stroke();
  // Gold hood trim.
  ctx.strokeStyle = '#d7ac52';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-15, 0);
  ctx.quadraticCurveTo(-18, -25, 0, -34);
  ctx.quadraticCurveTo(18, -25, 15, 0);
  ctx.stroke();
  // Iron mask.
  ctx.beginPath();
  ctx.moveTo(-10.5, -25);
  ctx.quadraticCurveTo(0, -31, 10.5, -25);
  ctx.lineTo(12, -12);
  ctx.lineTo(9, 0);
  ctx.lineTo(4, 5);
  ctx.lineTo(-4, 5);
  ctx.lineTo(-9, 0);
  ctx.lineTo(-12, -12);
  ctx.closePath();
  const metal = ctx.createLinearGradient(-12, -28, 12, 6);
  metal.addColorStop(0, '#eef2f6');
  metal.addColorStop(0.35, '#9aa5b2');
  metal.addColorStop(0.7, '#5a6572');
  metal.addColorStop(1, '#2d3641');
  ctx.fillStyle = metal;
  ctx.fill();
  ctx.strokeStyle = '#131921';
  ctx.lineWidth = 2.2;
  ctx.stroke();
  // Brow seam and cheek plates.
  ctx.strokeStyle = 'rgba(18, 25, 33, 0.7)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-10, -17);
  ctx.lineTo(-3, -14.5);
  ctx.lineTo(0, -16);
  ctx.lineTo(3, -14.5);
  ctx.lineTo(10, -17);
  ctx.moveTo(0, -15);
  ctx.lineTo(0, 3.5);
  ctx.moveTo(-8, -4);
  ctx.lineTo(-3, 1);
  ctx.moveTo(8, -4);
  ctx.lineTo(3, 1);
  ctx.stroke();
  // Eye slits, glowing green.
  const pulse = 0.78 + 0.22 * Math.sin(ctx.__time ?? 0 * 5);
  ctx.save();
  ctx.shadowColor = '#6cff5c';
  ctx.shadowBlur = 10;
  ctx.fillStyle = '#9bff8d';
  ctx.beginPath();
  ctx.moveTo(-8.5, -13.2);
  ctx.lineTo(-2.2, -11.8);
  ctx.lineTo(-2.2, -9.6);
  ctx.lineTo(-8.2, -10.4);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(8.5, -13.2);
  ctx.lineTo(2.2, -11.8);
  ctx.lineTo(2.2, -9.6);
  ctx.lineTo(8.2, -10.4);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.globalAlpha = 0.65 * pulse;
  ctx.globalAlpha = 1;
  // Mouth grille slits.
  ctx.fillStyle = '#131a21';
  for (let i = 0; i < 4; i += 1) {
    ctx.fillRect(-4.6 + i * 2.9, -3.4, 1.5, 6.4);
  }
  // Rivets.
  ctx.fillStyle = '#2d3641';
  for (const [rx, ry] of [[-8.5, -21], [8.5, -21], [-10, -7], [10, -7], [-4.5, 2.5], [4.5, 2.5]]) {
    fillCircle(ctx, rx, ry, 1.15, '#3a4450', '#d5dde6', 0.6);
  }
}

function drawDoomShield(ctx, cx, cy, time, flash = 0) {
  const radius = 84;
  ctx.save();
  const pulse = 0.9 + 0.1 * Math.sin(time * 4.2);
  // Outer soft aura.
  const aura = ctx.createRadialGradient(cx, cy, radius * 0.72, cx, cy, radius * 1.2);
  aura.addColorStop(0, 'rgba(88, 255, 164, 0)');
  aura.addColorStop(0.72, `rgba(88, 255, 164, ${0.14 + flash * 0.4})`);
  aura.addColorStop(1, 'rgba(88, 255, 164, 0)');
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 1.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.globalCompositeOperation = 'screen';
  // Tinted dome.
  const dome = ctx.createRadialGradient(cx - 24, cy - 30, 8, cx, cy, radius);
  dome.addColorStop(0, `rgba(170, 255, 214, ${0.05 + flash * 0.4})`);
  dome.addColorStop(0.7, `rgba(58, 210, 136, ${0.12 + flash * 0.3})`);
  dome.addColorStop(1, `rgba(96, 255, 174, ${0.34 + flash * 0.45})`);
  ctx.fillStyle = dome;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();

  // Hexagonal lattice clipped to the dome.
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.clip();
  const hexR = 18;
  const drift = (time * 7) % (hexR * 1.5);
  ctx.strokeStyle = `rgba(160, 255, 210, ${0.25 + flash * 0.5})`;
  ctx.lineWidth = 1.3;
  for (let row = -7; row <= 7; row += 1) {
    for (let col = -7; col <= 7; col += 1) {
      const hx = cx + col * hexR * 1.75 + (row % 2 === 0 ? 0 : hexR * 0.875);
      const hy = cy + row * hexR * 1.52 + drift;
      if (Math.hypot(hx - cx, hy - cy) > radius + 4) continue;
      drawHexagon(ctx, hx, hy, hexR - 1.5, Math.PI / 6);
      ctx.stroke();
    }
  }
  ctx.restore();

  // Rim rings.
  ctx.strokeStyle = `rgba(188, 255, 223, ${0.8 + flash * 0.2})`;
  ctx.lineWidth = 3.5 + flash * 4;
  ctx.shadowColor = '#65ffc0';
  ctx.shadowBlur = 14;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(100, 255, 185, 0.42)';
  ctx.lineWidth = 2;
  ctx.setLineDash([27, 16]);
  ctx.lineDashOffset = -time * 26;
  ctx.beginPath();
  ctx.arc(cx, cy, radius - 8, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Orbiting generator nodes.
  for (let i = 0; i < 4; i += 1) {
    const a = time * 0.7 + i * (Math.PI / 2);
    const nx = cx + Math.cos(a) * radius;
    const ny = cy + Math.sin(a) * radius * 0.95;
    glowCircle(ctx, nx, ny, 14, 'rgba(140, 255, 205, 0.85)', 0.9);
    ctx.save();
    ctx.translate(nx, ny);
    ctx.rotate(a);
    ctx.fillStyle = '#d8ffed';
    ctx.fillRect(-4.5, -4.5, 9, 9);
    ctx.restore();
  }

  // Impact flash rings.
  if (flash > 0.02) {
    ctx.strokeStyle = `rgba(255, 255, 255, ${flash * 1.8})`;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 5 + (0.22 - flash) * 48, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawDoom(ctx, enemy, time) {
  const pose = getPose(enemy);
  const t = enemy.age;
  const green = '#276b4c';
  const greenDark = '#123627';
  const greenLight = '#4b9b70';
  const iron = '#7d8996';
  const ironLight = '#d7dfe7';
  const ironDark = '#353e49';
  const gold = '#d8ac50';
  const goldDark = '#755418';
  const edge = '#0a120e';
  const stride = Math.sin(t * 8) * 0.24 * (enemy.state === 'idle' ? 1 : 0.2);
  const attackName = pose.attackName;
  const lean = attackName === 'slam' ? (pose.state === 'active' ? 5 : 0) : 0;
  const crouch = attackName === 'slam' && pose.state === 'active' ? 6 : 0;

  // Long cape.
  ctx.save();
  const sway = Math.sin(time * 2.8 + enemy.phase) * 5 + (pose.state === 'active' ? -8 : 0);
  ctx.beginPath();
  ctx.moveTo(-15, -123);
  ctx.quadraticCurveTo(-48 + sway, -98, -50 + sway, -30);
  ctx.quadraticCurveTo(-40 + sway, -9, -27 + sway * 0.4, -16);
  ctx.quadraticCurveTo(-24, -54, -9, -65);
  ctx.closePath();
  const cape = ctx.createLinearGradient(-48, -120, -6, -16);
  cape.addColorStop(0, greenLight);
  cape.addColorStop(0.42, green);
  cape.addColorStop(1, greenDark);
  ctx.fillStyle = cape;
  ctx.fill();
  ctx.strokeStyle = '#071711';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  // Legs in armored boots with green trousers.
  drawLeg(ctx, -9, -62 + crouch, -stride, 60, greenDark, iron, '#39424d', 13, { kneeColor: gold, toeColor: goldDark });
  drawLeg(ctx, 9, -62 + crouch, stride, 60, green, ironLight, '#4b5663', 13.5, { kneeColor: gold, toeColor: gold });

  ctx.save();
  ctx.translate(lean, 0);

  // Rear armored arm.
  const rearIdle = [-24, -78];
  let rearHand = rearIdle;
  if (attackName === 'slam') {
    rearHand = phaseBlend(pose, rearIdle, [0, -150], [30, -54]);
  } else if (attackName === 'beam' || attackName === 'plasma_volley') {
    rearHand = phaseBlend(pose, rearIdle, [14, -92], [22, -88]);
  }
  drawArm(ctx, -22, -114, rearHand[0], rearHand[1], '#45505c', 10, { bend: 7, handColor: '#aab5c2', edge });
  fillRR(ctx, rearHand[0] - 5, rearHand[1] - 4, 10, 8, 3, iron, ironDark, 1.5);

  // Green armored tunic + chest plate.
  ctx.beginPath();
  ctx.moveTo(-24, -122);
  ctx.quadraticCurveTo(-27, -94, -17, -70);
  ctx.lineTo(-24, -48);
  ctx.lineTo(-6, -55);
  ctx.lineTo(0, -46);
  ctx.lineTo(7, -55);
  ctx.lineTo(24, -48);
  ctx.lineTo(17, -70);
  ctx.quadraticCurveTo(27, -94, 24, -122);
  ctx.quadraticCurveTo(0, -130, -24, -122);
  ctx.closePath();
  const tunic = ctx.createLinearGradient(-25, -126, 24, -46);
  tunic.addColorStop(0, greenLight);
  tunic.addColorStop(0.48, green);
  tunic.addColorStop(1, greenDark);
  ctx.fillStyle = tunic;
  ctx.fill();
  ctx.strokeStyle = edge;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  // Iron cuirass.
  ctx.beginPath();
  ctx.moveTo(-17, -118);
  ctx.lineTo(17, -118);
  ctx.lineTo(21, -92);
  ctx.lineTo(10, -76);
  ctx.lineTo(-10, -76);
  ctx.lineTo(-21, -92);
  ctx.closePath();
  const cuirass = ctx.createLinearGradient(-20, -120, 20, -76);
  cuirass.addColorStop(0, ironLight);
  cuirass.addColorStop(0.45, iron);
  cuirass.addColorStop(1, ironDark);
  ctx.fillStyle = cuirass;
  ctx.fill();
  ctx.strokeStyle = '#1a222a';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Cuirass detailing.
  ctx.strokeStyle = 'rgba(16, 23, 30, 0.55)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, -118);
  ctx.lineTo(0, -77);
  ctx.moveTo(-17, -96);
  ctx.lineTo(17, -96);
  ctx.stroke();
  for (const [rx, ry] of [[-13, -112], [13, -112], [-16, -88], [16, -88]]) {
    fillCircle(ctx, rx, ry, 1.4, ironLight, '#414b56', 0.8);
  }
  // Gold medallion clasp and belt.
  fillCircle(ctx, 0, -104, 6, gold, goldDark, 1.8);
  fillCircle(ctx, 0, -104, 2.4, '#fff0b8');
  // Chain across cloak.
  ctx.strokeStyle = gold;
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-21, -119);
  ctx.quadraticCurveTo(-12, -106, 0, -104);
  ctx.quadraticCurveTo(12, -106, 21, -119);
  ctx.stroke();
  fillRR(ctx, -18, -73, 36, 8, 3, gold, goldDark, 1.8);
  fillRR(ctx, -5, -75, 10, 12, 3, goldDark, edge, 1.5);
  fillCircle(ctx, 0, -69, 2.5, '#ffe49a');
  // Armored shoulders with gold trim.
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    fillEllipse(ctx, 24, -117, 12, 10.5, side === -1 ? '#6e7a87' : '#b3bfcb', '#1a222a', 2.2);
    fillRR(ctx, 18, -126, 16, 6, 3, gold, goldDark, 1.5);
    ctx.restore();
  }

  // Hooded iron-mask head.
  ctx.save();
  ctx.translate(0, -123);
  ctx.__time = time;
  drawDoomMaskHead(ctx);
  ctx.restore();

  // Front arm + spell/slam poses.
  const frontIdle = [25 + stride * 8, -77];
  let frontHand = frontIdle;
  let castGlow = 0;
  if (attackName === 'slam') {
    frontHand = phaseBlend(pose, frontIdle, [16, -148], [48, -46]);
    castGlow = pose.state === 'active' ? 1 : pose.state === 'windup' ? pose.windup * 0.7 : 0.3;
  } else if (attackName === 'plasma_volley') {
    frontHand = phaseBlend(pose, frontIdle, [34, -92], [42, -88]);
    castGlow = pose.state === 'windup' ? pose.windup : pose.state === 'active' ? 1 : pose.state === 'recover' ? 1 - pose.recover : 0;
  } else if (attackName === 'beam') {
    frontHand = phaseBlend(pose, frontIdle, [30, -90], [46, -86]);
    castGlow = pose.state === 'windup' ? pose.windup : pose.state === 'active' ? 1 : pose.state === 'recover' ? 1 - pose.recover : 0;
  }
  drawArm(ctx, 22, -114, frontHand[0], frontHand[1], '#57636f', 10.5, { bend: 7, handColor: '#b9c4d0', edge });
  fillRR(ctx, frontHand[0] - 4.5, frontHand[1] - 4.5, 11, 9, 3, iron, ironDark, 1.5);
  if (castGlow > 0.04 && attackName) {
    glowCircle(ctx, frontHand[0] + 8, frontHand[1] - 2, 16 + castGlow * 20, 'rgba(108, 255, 92, 0.8)', castGlow);
    fillCircle(ctx, frontHand[0] + 7, frontHand[1] - 1, 4 + castGlow * 4, '#e9ffdc');
  }
  // Green sorcery aura when vulnerable.
  if (!enemy.shieldActive) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = 'rgba(125, 255, 130, 0.35)';
    ctx.lineWidth = 2.4;
    for (let i = 0; i < 3; i += 1) {
      const a = time * 1.7 + i * 2.1;
      ctx.beginPath();
      ctx.ellipse(0, -76, 40 + i * 8, 70 + i * 5, Math.sin(a) * 0.2, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Dispatcher
// ---------------------------------------------------------------------------
export function drawEnemy(ctx, enemy, time, { reduceMotion = false } = {}) {
  if (!enemy || !enemy.alive) return;
  const groundY = enemy.flying ? enemy.groundY ?? FLOOR_Y : enemy.y;
  if (enemy.kind === 'drone') {
    drawGroundShadow(ctx, enemy.x, groundY, 26, 6, 0.22);
  } else if (enemy.flying) {
    drawGroundShadow(ctx, enemy.x, groundY, 30, 8, 0.2);
  } else {
    drawGroundShadow(ctx, enemy.x, groundY, enemy.boss ? enemy.width * 0.56 : enemy.width * 0.44, enemy.boss ? 12 : 9, 0.36);
  }

  ctx.save();
  if (enemy.hitFlash > 0.03) ctx.filter = 'brightness(2.3) saturate(0.6)';
  if (enemy.state === 'stagger' && !enemy.superArmor) {
    ctx.translate(Math.sin(time * 42 + enemy.phase) * 2.2, 0);
  }
  ctx.translate(enemy.x, enemy.y);
  ctx.scale(enemy.facing, 1);
  switch (enemy.kind) {
    case 'loki':
      drawLoki(ctx, enemy, time);
      break;
    case 'ultron':
      drawUltron(ctx, enemy, time);
      break;
    case 'drone':
      drawDrone(ctx, enemy, time);
      break;
    case 'ebony-maw':
      drawMaw(ctx, enemy, time);
      break;
    case 'thanos':
      drawThanos(ctx, enemy, time);
      break;
    case 'doctor-doom':
      drawDoom(ctx, enemy, time);
      break;
    default:
      fillRR(ctx, -enemy.width / 2, -enemy.height, enemy.width, enemy.height, 8, '#c04040', '#101010', 2);
  }
  ctx.restore();

  // Doom's shield bubble stays circular regardless of facing.
  if (enemy.kind === 'doctor-doom' && enemy.shieldActive && enemy.alive) {
    drawDoomShield(ctx, enemy.x, enemy.y - 84, time, enemy.shieldFlash);
  }

  // Stagger stars above non-super-armored or forcibly staggered enemies.
  if (enemy.state === 'stagger') {
    ctx.save();
    const cy = enemy.y - enemy.height - 14;
    for (let i = 0; i < 3; i += 1) {
      const a = time * 5 + i * ((Math.PI * 2) / 3);
      const sx = enemy.x + Math.cos(a) * 18;
      const sy = cy + Math.sin(a) * 5;
      const alpha = 0.55 + 0.4 * Math.sin(a);
      ctx.globalAlpha = alpha;
      drawStar(ctx, sx, sy, 5, 2.2, 5, '#ffe27a', '#5b4209', 1, reduceMotion ? 0 : a);
    }
    ctx.restore();
  }
}
