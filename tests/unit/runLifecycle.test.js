import { describe, expect, it } from 'vitest';
import { MATCH_DURATION } from '../../src/core/constants.js';
import { AutoplayBot, createGameWithModel, simulateRun } from '../helpers/autoplay.js';

const HEROES = ['iron-man', 'thor', 'captain-america', 'hulk'];
const STAGES = ['loki', 'ultron', 'ebony-maw', 'thanos', 'doom'];

function runForSeconds(game, input, seconds) {
  const bot = new AutoplayBot(game, input);
  const steps = Math.round(seconds * 60);
  for (let step = 0; step < steps && game.state === 'playing'; step += 1) {
    bot.update();
    game.step(1 / 60);
  }
  return bot;
}

function freshState(game) {
  return {
    state: game.state,
    characterId: game.selectedCharacter?.id ?? null,
    timer: game.timer,
    elapsed: game.elapsed,
    stageIndex: game.encounterManager?.index ?? -1,
    stageId: game.currentEncounter?.id ?? null,
    cleared: [...(game.clearedEncounterIds ?? [])],
    enemies: game.enemies.map((enemy) => enemy.kind),
    hp: game.player?.hp ?? null,
    maxHp: game.player?.maxHp ?? null,
    ai: game.ai,
    companion: game.companion,
    companionActive: game.companionActive,
    result: game.result,
    transitioning: game.transitioning,
  };
}

function expectFreshStart(game, hero) {
  expect(freshState(game)).toEqual({
    state: 'playing',
    characterId: hero,
    timer: MATCH_DURATION,
    elapsed: 0,
    stageIndex: 0,
    stageId: 'loki',
    cleared: [],
    enemies: ['loki'],
    hp: game.player.maxHp,
    maxHp: game.player.maxHp,
    ai: null,
    companion: null,
    companionActive: false,
    result: null,
    transitioning: false,
  });
}

describe('full run lifecycle', () => {
  it.each(HEROES)(
    '%s clears all five encounters solo until the local MLP companion joins at Doom',
    (hero) => {
      const { game, input } = createGameWithModel({ characterId: hero });
      const bot = new AutoplayBot(game, input);
      const stagesSeen = new Set();
      let soloViolation = false;
      let sawCompanion = false;

      const outcome = simulateRun(game, bot, {
        maxSeconds: 305,
        onStep: (liveGame) => {
          const stageId = liveGame.currentEncounter?.id;
          if (stageId) stagesSeen.add(stageId);
          if (!liveGame.isDoomEncounter) {
            if (liveGame.ai || liveGame.companion || liveGame.companionActive) {
              soloViolation = true;
            }
          } else if (liveGame.companion && liveGame.ai) {
            sawCompanion = true;
          }
        },
      });

      expect([...stagesSeen]).toEqual(STAGES);
      expect(soloViolation).toBe(false);
      expect(sawCompanion).toBe(true);
      expect(outcome.state).toBe('victory');
      expect(outcome.result).toMatchObject({
        victory: true,
        reason: 'doom-defeated',
        encountersCleared: 5,
        characterId: hero,
      });
      expect(outcome.result.aiStats).not.toBeNull();
      expect(outcome.result.aiStats.decisions).toBeGreaterThan(0);
      expect(outcome.result.aiStats.actions).toBeGreaterThan(0);
      expect(outcome.result.aiStats.interruptCount).toBeGreaterThanOrEqual(1);
      expect(outcome.result.aiStats.comboPrimedCount).toBeGreaterThanOrEqual(1);
      expect(outcome.result.aiStats.comboLandedCount).toBeGreaterThanOrEqual(1);
      expect(outcome.result.aiStats.actions).toBeLessThanOrEqual(outcome.result.aiStats.decisions);
      expect(game.enemies.every((enemy) => !enemy.alive)).toBe(true);
      expect(game.player.alive).toBe(true);
    },
  );

  it('restarts mid-combat without carrying over health, timer, enemies or AI state', () => {
    const { game, input } = createGameWithModel({ characterId: 'iron-man' });
    runForSeconds(game, input, 7);

    expect(game.state).toBe('playing');
    expect(game.elapsed).toBeGreaterThan(6.9);
    expect(game.timer).toBeLessThan(MATCH_DURATION);

    game.startRun('iron-man');
    expectFreshStart(game, 'iron-man');
    expect(input.isDown('right')).toBe(false);
    expect(input.isDown('attack')).toBe(false);

    // The restarted run is playable to completion, not just visually reset.
    const bot = new AutoplayBot(game, input);
    const outcome = simulateRun(game, bot, { maxSeconds: 305 });
    expect(outcome.state).toBe('victory');
    expect(outcome.result.encountersCleared).toBe(5);
  });

  it('restarts after clearing an encounter from the original starting state', () => {
    const { game, input } = createGameWithModel({ characterId: 'thor' });
    const bot = new AutoplayBot(game, input);

    for (let step = 0; step < 60 * 120; step += 1) {
      if (game.encounterManager.index === 1 && !game.transitioning) break;
      bot.update();
      game.step(1 / 60);
    }
    expect(game.currentEncounter.id).toBe('ultron');
    expect([...game.clearedEncounterIds]).toEqual(['loki']);
    expect(game.enemies.length).toBeGreaterThan(1);

    game.startRun('thor');
    expectFreshStart(game, 'thor');
  });

  it('starts a fresh run after quitting to title mid-combat', () => {
    const { game, input } = createGameWithModel({ characterId: 'hulk' });
    runForSeconds(game, input, 5);
    expect(game.player.hp).toBeLessThanOrEqual(game.player.maxHp);

    game.quitToTitle();
    expect(game.state).toBe('idle');
    expect(game.enemies).toEqual([]);
    expect(game.projectiles).toEqual([]);
    expect(game.ai).toBeNull();
    expect(game.companion).toBeNull();
    expect(game.result).toBeNull();

    game.startRun('hulk');
    expectFreshStart(game, 'hulk');
  });
});
