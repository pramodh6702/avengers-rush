import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LocalMLP } from '../../src/ai/mlp.js';
import { Input } from '../../src/core/Input.js';
import { Game } from '../../src/core/Game.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const PROJECT_ROOT = path.resolve(HERE, '..', '..');

export function loadTestModel() {
  const modelPath = path.join(PROJECT_ROOT, 'public', 'models', 'mlp_model.json');
  return LocalMLP.fromJSON(JSON.parse(fs.readFileSync(modelPath, 'utf8')));
}

export function loadModelReference() {
  const referencePath = path.join(PROJECT_ROOT, 'tests', 'fixtures', 'model_reference.json');
  return JSON.parse(fs.readFileSync(referencePath, 'utf8'));
}

/**
 * Deterministic test player used by integration tests. It only uses the same
 * semantic input actions a human has (move, attack, special, block).
 */
export class AutoplayBot {
  constructor(game, input) {
    this.game = game;
    this.input = input;
    this.held = new Set();
    this.frame = 0;
  }

  setHeld(action, want) {
    if (want && !this.held.has(action)) {
      this.held.add(action);
      this.input.setAction(action, true);
    } else if (!want && this.held.has(action)) {
      this.held.delete(action);
      this.input.setAction(action, false);
    }
  }

  tap(action) {
    this.input.setAction(action, false);
    this.input.setAction(action, true);
  }

  releaseHeld() {
    for (const action of [...this.held]) this.setHeld(action, false);
  }

  get stopRange() {
    const player = this.game.player;
    const isDoom = this.game.isDoomEncounter;
    if (player.characterId === 'iron-man') return isDoom ? 165 : 360;
    if (isDoom) return 88;
    if (player.characterId === 'hulk') return 105;
    return 105;
  }

  shouldBlock(target) {
    const game = this.game;
    const player = game.player;
    const playerCenterY = player.y - player.height * 0.5;

    for (const enemy of game.enemies) {
      if (!enemy.alive) continue;
      const dist = Math.abs(enemy.x - player.x);
      if (enemy.state === 'windup' && enemy.currentAttack) {
        const remaining = enemy.currentAttack.windup - enemy.stateTimer;
        const name = enemy.currentAttack.name;
        const meleeThreat = ['slash', 'slam', 'beam', 'charge'].includes(name);
        if (meleeThreat && remaining <= 0.2 && remaining >= -0.04) {
          const reach = name === 'beam' ? 700 : name === 'charge' ? 430 : 270;
          if (dist <= reach) return true;
        }
      }
      if (enemy.state === 'active' && enemy.currentAttack?.hitbox) {
        const hitbox = enemy.currentAttack.hitbox;
        const reach = (hitbox.offsetX ?? hitbox.range ?? hitbox.width ?? 120) + (hitbox.range ?? hitbox.width ?? 120) * 0.5 + 60;
        if (dist <= reach) return true;
      }
    }

    for (const projectile of game.projectiles) {
      if (!projectile.alive || projectile.ownerTeam !== 'enemy') continue;
      if (Math.abs(projectile.vx) < 1) continue;
      const dx = player.x - projectile.x;
      if (Math.sign(dx) !== Math.sign(projectile.vx)) continue;
      const t = dx / projectile.vx;
      if (t < -0.03 || t > 0.19) continue;
      const predictedY = projectile.y + projectile.vy * Math.max(0, t);
      if (Math.abs(predictedY - playerCenterY) <= 130) return true;
      if (projectile.homing > 0 && Math.hypot(projectile.x - player.x, projectile.y - playerCenterY) < 180) return true;
    }
    return false;
  }

  update() {
    const game = this.game;
    if (game.state !== 'playing') {
      this.releaseHeld();
      return;
    }
    this.frame += 1;
    this.releaseHeld();

    const player = game.player;
    const target = game.nearestEnemy;
    if (!target) return;

    const blocked = this.shouldBlock(target);
    if (blocked) {
      this.setHeld('block', true);
      return;
    }

    const dx = target.x - player.x;
    const dist = Math.abs(dx);
    const stop = this.stopRange;
    let move = 0;
    if (dist > stop + 8) move = Math.sign(dx);
    if (move !== 0) this.setHeld(move > 0 ? 'right' : 'left', true);

    const targetIsDoom = target.kind === 'doctor-doom';
    if (targetIsDoom && target.shieldActive) {
      // Keep pressure on the shield so the test exercises the solo rule, but
      // save energy for the vulnerability window opened by A.R.C.
      if (dist <= stop + 80 && player.grounded) this.tap('attack');
      return;
    }

    if (move !== 0 && player.characterId !== 'iron-man' && dist > stop + 8) return;

    const spec = player.character.special;
    const canReachWithSpecial =
      spec.kind === 'projectile' ? dist <= spec.projectile.range * 0.8 : dist <= spec.range * 0.72;
    const energyEnough = player.energy >= spec.energyCost;
    const inBasicRange = dist <= (player.characterId === 'iron-man' ? 560 : spec.range ?? 200);

    if (energyEnough && canReachWithSpecial) {
      this.tap('special');
    } else if (inBasicRange) {
      this.tap('attack');
    }
  }
}

export function simulateRun(game, bot, { maxSeconds = 305, dt = 1 / 60, onStep = null } = {}) {
  const maxSteps = Math.ceil(maxSeconds / dt);
  let steps = 0;
  while (game.state === 'playing' && steps < maxSteps) {
    bot.update(dt);
    game.step(dt);
    steps += 1;
    if (onStep) onStep(game, steps);
  }
  return { steps, result: game.result, state: game.state, elapsed: game.elapsed };
}

export function createGameWithModel({ characterId = 'iron-man', startAt = 0, seed = undefined } = {}) {
  const input = new Input();
  const model = loadTestModel();
  const game = new Game({ model, input, startAtEncounter: startAt });
  game.startRun(characterId, { startAt });
  return { game, input, model };
}
