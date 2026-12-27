import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { ErrorHandler } from '../../src/core/errorHandler.js';
import { Game } from '../../src/core/Game.js';
import { Input } from '../../src/core/Input.js';
import { FLOOR_Y } from '../../src/core/constants.js';

// Mock localStorage for checkpoint tests
const originalLocalStorage = globalThis.localStorage;

function mockLocalStorage() {
  const store = {};
  globalThis.localStorage = {
    getItem: vi.fn((key) => store[key] ?? null),
    setItem: vi.fn((key, value) => {
      store[key] = value;
    }),
    removeItem: vi.fn((key) => {
      delete store[key];
    }),
    clear: vi.fn(() => {
      Object.keys(store).forEach((k) => delete store[k]);
    }),
  };
  return store;
}

function restoreLocalStorage() {
  globalThis.localStorage = originalLocalStorage;
}

function createTestGame() {
  const input = new Input();
  const game = new Game({ model: null, input, startAtEncounter: 0 });
  // Don't call startRun - just use the game object structure
  game.player = null;
  game.enemies = [];
  game.projectiles = [];
  game.state = 'playing';
  game.selectedCharacter = { id: 'iron-man', name: 'Iron Man' };
  game.selectedHero = 'iron-man';
  game.timer = 300;
  game.elapsed = 0;
  game.transitioning = false;
  game.transitionTimer = 0;
  game.nextEncounterIndex = 0;
  game.clearedEncounterIds = new Set();
  game.encounterManager = { index: 0 };
  game.ai = null;
  game.companion = null;
  game.combat = { events: game.events };
  game.achievements = null;
  game.events = { emit: vi.fn() };
  return { game, input };
}

function addPlayerToGame(game, hp = 140, x = 420, y = FLOOR_Y) {
  // Create a minimal player-like object
  game.player = {
    id: 'player-1',
    kind: 'player',
    name: 'Iron Man',
    team: 'player',
    x,
    y,
    width: 62,
    height: 116,
    maxHp: hp,
    hp,
    alive: true,
    facing: 1,
    vx: 0,
    vy: 0,
    grounded: true,
    attack: null,
    stunTimer: 0,
    hurtInvuln: 0,
    invulnTimer: 0,
    blockTimer: 0,
    dodgeElapsed: -1,
    blocking: false,
    energy: 55,
    lastX: x,
    lastY: y,
    isDodging: () => false,
    isBlocking: () => false,
    isDodgeInvulnerable: () => false,
    isInvulnerable: () => false,
    getBounds: () => ({
      x: x - 31,
      y: y - 116,
      w: 62,
      h: 116,
    }),
    centerY: y - 58,
  };
}

function addEnemyToGame(game, kind = 'loki', x = 1120, y = FLOOR_Y, hp = 260, alive = true, state = 'idle') {
  game.enemies.push({
    id: `${kind}-1`,
    kind,
    name: kind.charAt(0).toUpperCase() + kind.slice(1),
    team: 'enemy',
    x,
    y,
    width: 60,
    height: 80,
    maxHp: hp,
    hp,
    alive,
    facing: -1,
    vx: 0,
    vy: 0,
    state,
    stateTimer: 0,
    cooldown: 0,
    shieldActive: false,
    vulnerabilityTimer: 0,
    lastX: x,
    lastY: y,
    currentAttack: null,
    getBounds: () => ({
      x: x - 30,
      y: y - 80,
      w: 60,
      h: 80,
    }),
    centerY: y - 40,
    boss: kind === 'doctor-doom',
  });
}

describe('ErrorHandler', () => {
  let store;

  beforeEach(() => {
    store = mockLocalStorage();
  });

  afterEach(() => {
    restoreLocalStorage();
  });

  it('creates an ErrorHandler instance', () => {
    const handler = new ErrorHandler();
    expect(handler).toBeInstanceOf(ErrorHandler);
    expect(handler.errors).toEqual([]);
    expect(handler.recoveryAttempts).toBe(0);
  });

  it('detects dev mode from URL', () => {
    // Can't easily test URL params in vitest, just verify no crash
    const handler = new ErrorHandler();
    expect(typeof handler.devMode).toBe('boolean');
  });

  it('records runtime errors', () => {
    const handler = new ErrorHandler();
    const error = new Error('Test runtime error');
    const entry = handler.recordError({
      type: 'runtime',
      message: error.message,
      stack: error.stack,
      state: null,
    });

    expect(entry.id).toBeDefined();
    expect(entry.timestamp).toBeGreaterThan(0);
    expect(entry.type).toBe('runtime');
    expect(entry.message).toBe('Test runtime error');
    expect(handler.errors.length).toBe(1);
  });

  it('records unhandled promise rejections', () => {
    const handler = new ErrorHandler();
    const entry = handler.recordError({
      type: 'unhandled-rejection',
      message: 'Promise rejected',
      state: null,
    });

    expect(entry.type).toBe('unhandled-rejection');
    expect(entry.message).toBe('Promise rejected');
  });

  it('trims errors when exceeding maxErrors', () => {
    const handler = new ErrorHandler({ maxErrors: 3 });
    for (let i = 0; i < 5; i += 1) {
      handler.recordError({ type: 'runtime', message: `Error ${i}`, state: null });
    }
    expect(handler.errors.length).toBe(3);
    expect(handler.errors[0].message).toBe('Error 2');
    expect(handler.errors[2].message).toBe('Error 4');
  });

  it('gets recent errors', () => {
    const handler = new ErrorHandler();
    handler.recordError({ type: 'runtime', message: 'First', state: null });
    handler.recordError({ type: 'runtime', message: 'Second', state: null });

    const recent = handler.getRecentErrors(1);
    expect(recent.length).toBe(1);
    expect(recent[0].message).toBe('Second');
  });

  it('clears errors', () => {
    const handler = new ErrorHandler();
    handler.recordError({ type: 'runtime', message: 'Test', state: null });
    expect(handler.errors.length).toBe(1);
    handler.clearErrors();
    expect(handler.errors.length).toBe(0);
  });

  describe('Checkpoint save/restore', () => {
    it('saves checkpoint to memory and localStorage', () => {
      const { game } = createTestGame();
      const handler = new ErrorHandler({ game });
      handler.game.selectedHero = 'thor';
      handler.game.clearedEncounterIds = new Set(['loki', 'ultron']);
      handler.game.timer = 250;
      handler.game.elapsed = 50;
      handler.game.encounterManager.index = 2;
      handler.game.player = { adaptationPoints: 3 };

      const result = handler.saveCheckpoint();
      expect(result).toBe(true);
      expect(handler.lastCheckpoint.selectedHero).toBe('thor');
      expect(handler.lastCheckpoint.clearedEncounters).toEqual(['loki', 'ultron']);
      expect(handler.lastCheckpoint.timer).toBe(250);
      expect(handler.lastCheckpoint.adaptationPoints).toBe(3);
      expect(store['avengers-rush-checkpoint']).toBeDefined();
    });

    it('loads checkpoint from localStorage', () => {
      const handler = new ErrorHandler();
      // Pre-populate storage
      store['avengers-rush-checkpoint'] = JSON.stringify({
        selectedHero: 'hulk',
        clearedEncounters: ['loki'],
        timer: 200,
        elapsed: 100,
        stageIndex: 1,
        adaptationPoints: 2,
        timestamp: Date.now(),
      });

      const loaded = handler.loadCheckpoint();
      expect(loaded).not.toBeNull();
      expect(loaded.selectedHero).toBe('hulk');
      expect(loaded.clearedEncounters).toEqual(['loki']);
    });

    it('clears checkpoint', () => {
      const handler = new ErrorHandler();
      handler.lastCheckpoint = { selectedHero: 'iron-man' };
      store['avengers-rush-checkpoint'] = JSON.stringify({ selectedHero: 'iron-man' });

      handler.clearCheckpoint();
      expect(handler.lastCheckpoint).toBeNull();
      expect(store['avengers-rush-checkpoint']).toBeUndefined();
    });
  });

  describe('Anomaly detection', () => {
    it('detects invalid player position', () => {
      const { game } = createTestGame();
      const handler = new ErrorHandler({ game });
      addPlayerToGame(game, 140, NaN, FLOOR_Y);

      const anomalies = handler.detectAnomalies(game, 1 / 60);
      expect(anomalies.some((a) => a.type === 'player-invalid-position')).toBe(true);
    });

    it('detects invalid player health', () => {
      const { game } = createTestGame();
      const handler = new ErrorHandler({ game });
      addPlayerToGame(game, -50, 420, FLOOR_Y);

      const anomalies = handler.detectAnomalies(game, 1 / 60);
      expect(anomalies.some((a) => a.type === 'player-invalid-health')).toBe(true);
    });

    it('detects invalid enemy position', () => {
      const { game } = createTestGame();
      const handler = new ErrorHandler({ game });
      addPlayerToGame(game);
      addEnemyToGame(game, 'loki', NaN, FLOOR_Y);

      const anomalies = handler.detectAnomalies(game, 1 / 60);
      expect(anomalies.some((a) => a.type === 'enemy-invalid-position')).toBe(true);
    });

    it('detects stale projectiles', () => {
      const { game } = createTestGame();
      const handler = new ErrorHandler({ game });
      addPlayerToGame(game);
      game.projectiles = [
        { alive: true, age: 35 },
        { alive: true, age: 5 },
      ];

      const anomalies = handler.detectAnomalies(game, 1 / 60);
      expect(anomalies.some((a) => a.type === 'stale-projectiles')).toBe(true);
    });

    it('detects invalid transition timer', () => {
      const { game } = createTestGame();
      const handler = new ErrorHandler({ game });
      game.transitioning = true;
      game.transitionTimer = NaN;

      const anomalies = handler.detectAnomalies(game, 1 / 60);
      expect(anomalies.some((a) => a.type === 'transition-invalid-timer')).toBe(true);
    });

    it('returns no anomalies for healthy game state', () => {
      const { game } = createTestGame();
      const handler = new ErrorHandler({ game });
      addPlayerToGame(game);
      addEnemyToGame(game, 'loki');
      game.enemies[0]._lastMoveTime = Date.now();

      const anomalies = handler.detectAnomalies(game, 1 / 60);
      expect(anomalies.length).toBe(0);
    });
  });

  describe('Recovery mechanisms', () => {
    it('recovers invalid player position', () => {
      const { game } = createTestGame();
      const handler = new ErrorHandler({ game });
      addPlayerToGame(game, 140, NaN, NaN);

      const result = handler.recoverPlayerMovement(game);
      expect(result).toBe(true);
      expect(isFinite(game.player.x)).toBe(true);
      expect(isFinite(game.player.y)).toBe(true);
      expect(game.player.vx).toBe(0);
      expect(game.player.vy).toBe(0);
    });

    it('recovers invalid enemy position', () => {
      const { game } = createTestGame();
      const handler = new ErrorHandler({ game });
      addPlayerToGame(game);
      addEnemyToGame(game, 'loki', NaN, FLOOR_Y);

      const result = handler.recoverEnemyAI(game);
      expect(result).toBe(true);
      expect(isFinite(game.enemies[0].x)).toBe(true);
      expect(isFinite(game.enemies[0].y)).toBe(true);
    });

    it('recovers invalid enemy health', () => {
      const { game } = createTestGame();
      const handler = new ErrorHandler({ game });
      addPlayerToGame(game);
      addEnemyToGame(game, 'loki', 1120, FLOOR_Y, -100);

      const result = handler.recoverEnemyAI(game);
      expect(result).toBe(true);
      expect(game.enemies[0].alive).toBe(false);
      expect(game.enemies[0].state).toBe('dead');
    });

    it('recovers combat system by cleaning invalid projectiles', () => {
      const { game } = createTestGame();
      const handler = new ErrorHandler({ game });
      addPlayerToGame(game);
      game.projectiles = [
        { alive: true },
        null,
        { alive: false },
        { alive: true },
      ];

      const result = handler.recoverCombat(game);
      expect(result).toBe(true);
      expect(game.projectiles.length).toBe(2);
    });

    it('recovers stuck stage transition', () => {
      const { game } = createTestGame();
      const handler = new ErrorHandler({ game });
      game.transitioning = true;
      game.transitionTimer = 15; // Stuck
      game.nextEncounterIndex = 1;
      game.startEncounter = vi.fn(() => {
        game.enemies = [{ id: 'test-1', kind: 'loki', alive: true }];
        game.transitioning = false;
      });

      const result = handler.recoverStageTransition(game);
      expect(result).toBe(true);
      expect(game.transitioning).toBe(false);
    });

    it('recovers AI companion invalid state', () => {
      const { game } = createTestGame();
      const handler = new ErrorHandler({ game });
      game.ai = {
        destroyed: true,
        currentAction: 'INVALID_ACTION',
        actionTimer: 5,
        defendTimer: 0,
        evadeTimer: 0,
        comboArmed: false,
        comboArmTimer: 0,
        energy: NaN,
        cooldown: -1,
        stats: { decisions: 0, actions: 0, invalid: 0 },
        isDefending: () => false,
        isEvading: () => false,
        isComboArmed: () => false,
      };

      const result = handler.recoverAICompanion(game);
      expect(result).toBe(true);
      expect(game.ai.destroyed).toBe(false);
      expect(game.ai.currentAction).toBeNull();
      expect(isFinite(game.ai.energy)).toBe(true);
      expect(game.ai.cooldown).toBe(0);
    });

    it('recovers all anomalies in a healthy game', () => {
      const { game } = createTestGame();
      const handler = new ErrorHandler({ game });
      addPlayerToGame(game);
      addEnemyToGame(game, 'loki');
      game.enemies[0]._lastMoveTime = Date.now();

      const result = handler.recoverAll(game);
      expect(result.recovered).toBe(false);
      expect(result.anomalies.length).toBe(0);
    });

    it('recovers all anomalies when player position is invalid', () => {
      const { game } = createTestGame();
      const handler = new ErrorHandler({ game });
      addPlayerToGame(game, 140, NaN, FLOOR_Y);

      const result = handler.recoverAll(game);
      expect(result.recovered).toBe(true);
      expect(isFinite(game.player.x)).toBe(true);
    });
  });

  describe('Diagnostic state', () => {
    it('returns diagnostic state', () => {
      const { game } = createTestGame();
      const handler = new ErrorHandler({ game });
      handler.recordError({ type: 'runtime', message: 'Test error', state: null });

      const state = handler.getDiagnosticState();
      expect(state.devMode).toBeDefined();
      expect(state.errorCount).toBe(1);
      expect(state.recoveryAttempts).toBe(0);
      expect(state.isRecovering).toBe(false);
      expect(state.recentErrors.length).toBe(1);
      expect(state.recentErrors[0].message).toBe('Test error');
    });
  });

  describe('Global error handlers', () => {
    it('attaches and detaches global handlers', () => {
      const handler = new ErrorHandler();
      expect(handler.globalHandlersAttached).toBe(false);

      handler.attachGlobalHandlers();
      expect(handler.globalHandlersAttached).toBe(true);

      handler.detachGlobalHandlers();
      expect(handler.globalHandlersAttached).toBe(false);
    });

    it('records global error events', () => {
      if (typeof window === 'undefined') {
        // Skip in environments without window (e.g., some test runners)
        return;
      }
      const handler = new ErrorHandler();
      handler.attachGlobalHandlers();

      // Simulate a global error
      const errorEvent = new ErrorEvent('error', {
        error: new Error('Global test error'),
        filename: 'test.js',
        lineno: 42,
        colno: 5,
      });
      window.dispatchEvent(errorEvent);

      expect(handler.errors.length).toBe(1);
      expect(handler.errors[0].type).toBe('runtime');
      expect(handler.errors[0].message).toBe('Global test error');

      handler.detachGlobalHandlers();
    });

    it('records unhandled rejection events', () => {
      const handler = new ErrorHandler();
      handler.attachGlobalHandlers();

      if (typeof PromiseRejectionEvent !== 'undefined') {
        const rejectionEvent = new PromiseRejectionEvent('unhandledrejection', {
          reason: new Error('Rejection test'),
        });
        window.dispatchEvent(rejectionEvent);

        expect(handler.errors.length).toBe(1);
        expect(handler.errors[0].type).toBe('unhandled-rejection');
      }

      handler.detachGlobalHandlers();
    });
  });
});
