import { describe, expect, it } from 'vitest';
import { Game } from '../../src/core/Game.js';
import { Input } from '../../src/core/Input.js';
import { rectsOverlap } from '../../src/utils/math.js';
import { MATCH_DURATION } from '../../src/core/constants.js';
import { AutoplayBot, createGameWithModel, simulateRun } from '../helpers/autoplay.js';

function createGame({ characterId = 'iron-man', startAt = 0 } = {}) {
  const input = new Input();
  const game = new Game({ model: null, input, startAtEncounter: startAt });
  game.startRun(characterId, { startAt });
  return { game, input };
}

function stepGame(game, input, seconds, botFn = null) {
  const steps = Math.round(seconds * 60);
  for (let i = 0; i < steps && game.state === 'playing'; i += 1) {
    if (botFn) botFn(game, input);
    game.step(1 / 60);
  }
}

describe('Combat at close and long range', () => {
  it('Player melee hit registers at close range against Loki', () => {
    const { game, input } = createGame({ characterId: 'thor' });
    const loki = game.enemies[0];

    // Move player close to Loki (Thor melee range is 142)
    game.player.x = 1050;
    game.player.facing = 1;

    // Set up attack in active frames manually (Thor's basic is melee)
    const ctx = {
      nearestEnemy: loki,
      spawnPlayerProjectile: () => {},
      onPlayerEvent: () => {},
    };

    game.player.startAttack(game.player.character.basics, false, ctx);
    game.player.attack.timer = game.player.attack.spec.startup + 0.01;

    const hitbox = game.player.getAttackHitbox();
    expect(hitbox).not.toBeNull();

    const enemyBounds = loki.bounds;
    expect(rectsOverlap(hitbox, enemyBounds)).toBe(true);

    // Apply the hit through combat system
    const initialHp = loki.hp;
    game.combat.resolvePlayerMelee({
      player: game.player,
      enemies: game.enemies,
    });

    expect(loki.hp).toBeLessThan(initialHp);
  });

  it('Player projectile hits at long range', () => {
    const { game, input } = createGame();
    const loki = game.enemies[0];

    // Fire a projectile at Loki from distance
    const ctx = {
      nearestEnemy: loki,
      spawnPlayerProjectile: (player, spec, attack) => {
        game.spawnPlayerProjectile(player, spec, attack);
      },
      onPlayerEvent: () => {},
    };

    game.player.startAttack(game.player.character.special, true, ctx);
    // Advance animation to spawn the projectile
    game.player.advanceAttackAnimation(
      game.player.attack.spec.startup + 0.01,
      ctx
    );

    expect(game.projectiles.length).toBeGreaterThan(0);

    const projectile = game.projectiles[0];
    expect(projectile.ownerTeam).toBe('player');

    // Move projectile to overlap with Loki
    projectile.x = loki.x;
    projectile.y = loki.y - loki.height * 0.5;

    const initialHp = loki.hp;
    game.combat.resolvePlayerProjectiles({
      player: game.player,
      enemies: game.enemies,
      projectiles: game.projectiles,
    });

    expect(loki.hp).toBeLessThan(initialHp);
  });

  it('Enemy melee hit registers at close range', () => {
    const { game, input } = createGame();
    const loki = game.enemies[0];

    // Clear spawn invulnerability so hits can register
    game.player.invulnTimer = 0;
    game.player.hurtInvuln = 0;

    // Move player into Loki's range
    game.player.x = 500;
    loki.x = 530; // Within melee range
    loki.facing = -1;

    // Force Loki into active attack state with slash (melee)
    loki.blinkCooldown = 4.5;
    loki.cooldown = 0;
    loki.state = 'idle';
    loki.currentAttack = null;
    const ctx = {
      player: game.player,
      enemies: game.enemies,
      rng: () => 0.5,
      elapsed: 0,
      spawnProjectile: () => {},
      onEnemyEvent: () => {},
    };
    loki.update(0.01, ctx);
    expect(loki.state).toBe('windup');
    expect(loki.currentAttack.name).toBe('slash');
    loki.update(loki.currentAttack.windup + 0.01, ctx);
    expect(loki.state).toBe('active');

    const hitbox = loki.getHitbox();
    expect(hitbox).not.toBeNull();

    const playerBounds = game.player.bounds;
    expect(rectsOverlap(hitbox, playerBounds)).toBe(true);

    const initialHp = game.player.hp;
    game.combat.resolveEnemyMelee({
      player: game.player,
      enemies: game.enemies,
    });

    expect(game.player.hp).toBeLessThan(initialHp);
  });

  it('Enemy projectile hits player', () => {
    const { game, input } = createGame();
    const loki = game.enemies[0];

    // Clear spawn invulnerability so hits can register
    game.player.invulnTimer = 0;
    game.player.hurtInvuln = 0;

    // Spawn an enemy projectile heading toward player
    game.spawnProjectile({
      owner: loki,
      x: loki.x,
      y: loki.y - 40,
      vx: -400,
      vy: 0,
      radius: 14,
      damage: 11,
      range: 960,
      life: 2.3,
      ownerTeam: 'enemy',
      sourceName: 'test bolt',
    });

    const projectile = game.projectiles[0];
    expect(projectile.ownerTeam).toBe('enemy');

    // Move projectile into player
    projectile.x = game.player.x;
    projectile.y = game.player.y - game.player.height * 0.5;

    const initialHp = game.player.hp;
    game.combat.resolveEnemyProjectiles({
      player: game.player,
      enemies: game.enemies,
      projectiles: game.projectiles,
    });

    expect(game.player.hp).toBeLessThan(initialHp);
  });

  it('Blocking reduces enemy damage', () => {
    const { game, input } = createGame();
    const loki = game.enemies[0];

    game.player.x = 500;
    loki.x = 530;
    loki.facing = -1;

    // Block
    game.player.blocking = true;
    game.player.blockTimer = 0;
    game.player.facing = 1; // Facing the enemy

    loki.blinkCooldown = 4.5;
    loki.cooldown = 0;
    loki.state = 'idle';
    loki.currentAttack = null;
    const ctx = {
      player: game.player,
      enemies: game.enemies,
      rng: () => 0.5,
      elapsed: 0,
      spawnProjectile: () => {},
      onEnemyEvent: () => {},
    };
    loki.update(0.01, ctx);
    loki.update(loki.currentAttack.windup + 0.01, ctx);

    const initialHp = game.player.hp;
    game.combat.resolveEnemyMelee({
      player: game.player,
      enemies: game.enemies,
    });

    // Blocked damage should be less than unblocked (block reduces by 65% + defense multiplier)
    expect(game.player.hp).toBeGreaterThan(initialHp - 22);
  });

  it('Dodge grants invulnerability frames', () => {
    const { game, input } = createGame();

    // Dodge
    game.player.startDodge(1, { onPlayerEvent: () => {} });
    expect(game.player.isDodging()).toBe(true);

    // During i-frames, enemy hit should be consumed/dodged
    game.player.x = 500;
    const loki = game.enemies[0];
    loki.x = 530;
    loki.facing = -1;

    loki.blinkCooldown = 4.5;
    loki.cooldown = 0;
    loki.state = 'idle';
    loki.currentAttack = null;
    const ctx = {
      player: game.player,
      enemies: game.enemies,
      rng: () => 0.5,
      elapsed: 0,
      spawnProjectile: () => {},
      onEnemyEvent: () => {},
    };
    loki.update(0.01, ctx);
    loki.update(loki.currentAttack.windup + 0.01, ctx);

    const initialHp = game.player.hp;
    game.combat.resolveEnemyMelee({
      player: game.player,
      enemies: game.enemies,
    });

    // Should not take damage during i-frames
    expect(game.player.hp).toBe(initialHp);
  });
});

describe('Every villain encounter works', () => {
  const VILLAINS = [
    { id: 'loki', hp: 260, character: 'iron-man' },
    { id: 'ultron', hp: 250, character: 'thor' },
    { id: 'ebony-maw', hp: 300, character: 'captain-america' },
    { id: 'thanos', hp: 400, character: 'hulk' },
  ];

  it.each(VILLAINS)('%s encounter: enemy spawns, moves, attacks, and can be defeated', (villain) => {
    const { game, input } = createGame({ characterId: villain.character, startAt: 0 });

    // Advance to the specific encounter
    const encounterIndex = ['loki', 'ultron', 'ebony-maw', 'thanos'].indexOf(villain.id);
    if (encounterIndex > 0) {
      game.startRun(villain.character, { startAt: encounterIndex });
    }

    const enemy = game.enemies.find((e) => e.kind === villain.id);
    expect(enemy).not.toBeNull();
    expect(enemy.hp).toBe(villain.hp);
    expect(enemy.alive).toBe(true);

    // Enemy should move toward player
    const startX = enemy.x;
    const ctx = {
      player: game.player,
      enemies: game.enemies,
      rng: () => 0.5,
      elapsed: 0,
      spawnProjectile: () => {},
      onEnemyEvent: () => {},
    };

    // Let enemy move and attack for several seconds
    let attacked = false;
    for (let i = 0; i < 300 && game.state === 'playing'; i += 1) {
      enemy.update(1 / 60, ctx);
      if (enemy.state === 'active' || enemy.state === 'windup') attacked = true;
      game.player.update(1 / 60, input, {
        nearestEnemy: enemy,
        spawnPlayerProjectile: () => {},
        onPlayerEvent: () => {},
      });
      game.combat.update(1 / 60, {
        player: game.player,
        enemies: game.enemies,
        projectiles: game.projectiles,
        companion: null,
        ai: null,
        rng: game.rng,
      });
    }

    expect(attacked).toBe(true);
    expect(enemy.x).not.toBe(startX); // Should have moved

    // Player should be able to damage the enemy
    const initialHp = enemy.hp;
    enemy.takeDamage(100, ctx);
    expect(enemy.hp).toBeLessThan(initialHp);
  });

  it('Doctor Doom encounter: shield blocks damage, AI companion interrupts', async () => {
    const { game, input } = createGameWithModel({ characterId: 'iron-man', startAt: 4 });

    const doom = game.enemies.find((e) => e.kind === 'doctor-doom');
    expect(doom).not.toBeNull();
    expect(doom.shieldActive).toBe(true);
    expect(game.companion).not.toBeNull();
    expect(game.ai).not.toBeNull();

    // Damage while shielded should be blocked
    const initialHp = doom.hp;
    doom.takeDamage(100, { player: game.player, onEnemyEvent: () => {} });
    expect(doom.hp).toBe(initialHp);

    // AI controller should interrupt
    const decision = game.ai.update(0, {
      player: game.player,
      companion: game.companion,
      doom,
      projectiles: [],
      timeRemaining: 300,
      matchDuration: 300,
      elapsed: 0,
    });

    expect(decision.action).toBe('INTERRUPT');
    expect(doom.shieldActive).toBe(false);
    expect(doom.vulnerabilityTimer).toBeGreaterThan(0);

    // Now damage should go through
    doom.takeDamage(100, { player: game.player, onEnemyEvent: () => {} });
    expect(doom.hp).toBeLessThan(doom.maxHp);
  });
});

describe('Stage transitions and restart', () => {
  it('Transitions from Loki to Ultron after Loki is defeated', () => {
    const { game, input } = createGame({ characterId: 'iron-man' });

    // Defeat Loki
    const loki = game.enemies[0];
    loki.takeDamage(loki.hp, { player: game.player, onEnemyEvent: () => {} });

    game.step(1 / 60);
    expect(game.enemies.some((e) => e.alive)).toBe(false);

    // Should trigger encounter cleared
    expect(game.transitioning).toBe(true);
    expect(game.nextEncounterIndex).toBe(1);

    // Complete transition
    game.transitionTimer = 0;
    game.step(1 / 60);
    expect(game.currentEncounter.id).toBe('ultron');
    expect(game.enemies.length).toBeGreaterThan(1); // Ultron + drones
    expect(game.transitioning).toBe(false);
  });

  it('Restart after victory resets to original state', async () => {
    const { game, input } = createGameWithModel({ characterId: 'thor' });

    // Play through to victory (simulate quickly)
    const bot = new AutoplayBot(game, input);
    const outcome = simulateRun(game, bot, { maxSeconds: 305 });

    expect(outcome.state).toBe('victory');
    expect(game.state).toBe('victory');

    // Restart
    game.startRun('thor');

    expect(game.state).toBe('playing');
    expect(game.timer).toBe(MATCH_DURATION);
    expect(game.elapsed).toBe(0);
    expect(game.encounterManager.index).toBe(0);
    expect(game.currentEncounter.id).toBe('loki');
    expect(game.clearedEncounterIds.size).toBe(0);
    expect(game.enemies.length).toBe(1);
    expect(game.enemies[0].kind).toBe('loki');
    expect(game.player.hp).toBe(game.player.maxHp);
    expect(game.ai).toBeNull();
    expect(game.companion).toBeNull();
    expect(game.result).toBeNull();
  });

  it('Restart after defeat resets to original state', () => {
    const { game, input } = createGame({ characterId: 'hulk' });

    // Defeat player
    game.player.hp = 0;
    game.player.alive = false;

    game.step(1 / 60);
    expect(game.state).toBe('defeat');

    // Restart
    game.startRun('hulk');

    expect(game.state).toBe('playing');
    expect(game.timer).toBe(MATCH_DURATION);
    expect(game.elapsed).toBe(0);
    expect(game.player.hp).toBe(game.player.maxHp);
    expect(game.player.alive).toBe(true);
    expect(game.enemies.length).toBe(1);
    expect(game.enemies[0].kind).toBe('loki');
    expect(game.result).toBeNull();
  });

  it('Restart does not carry over AI or companion state', async () => {
    const { game, input } = createGameWithModel({ characterId: 'iron-man', startAt: 4 });

    // Verify AI and companion exist during Doom
    expect(game.ai).not.toBeNull();
    expect(game.companion).not.toBeNull();

    // Restart from the beginning (startAt: 0)
    game.startRun('iron-man', { startAt: 0 });

    expect(game.ai).toBeNull();
    expect(game.companion).toBeNull();
    expect(game.currentEncounter.id).toBe('loki');
  });

  it('Input is cleared on restart', () => {
    const { game, input } = createGame();

    // Press some keys
    input.setAction('right', true);
    input.setAction('attack', true);
    expect(input.isDown('right')).toBe(true);
    expect(input.isDown('attack')).toBe(true);

    // Restart
    game.startRun('iron-man');

    expect(input.isDown('right')).toBe(false);
    expect(input.isDown('attack')).toBe(false);
  });
});
