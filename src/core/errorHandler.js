/**
 * Automatic Error Detection and Recovery System for AVENGERS RUSH.
 *
 * Detects JavaScript runtime errors, unhandled promise rejections, game loop
 * errors, and gameplay anomalies (frozen movement, stalled AI, broken combat,
 * failed transitions, AI companion failure). Provides safe recovery mechanisms
 * that keep the game running without exposing sensitive information.
 *
 * Developer diagnostic panel is hidden unless debug mode is enabled
 * (?debug=1 or ?dev=1 in the URL).
 */
import { clamp } from '../utils/math.js';

const MAX_ERRORS = 50;
const STORAGE_KEY = 'avengers-rush-checkpoint';
const ARENA_MARGIN = 50;

// Thresholds for anomaly detection
const ENEMY_STALL_SECONDS = 5.0;
const PLAYER_STUCK_SECONDS = 3.0;

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function sanitizeError(error) {
  if (!(error instanceof Error)) return String(error ?? 'Unknown error');
  return {
    message: error.message,
    name: error.name,
    stack: error.stack,
  };
}

/**
 * Captures a snapshot of current game state for diagnostics and recovery.
 */
function captureGameState(game) {
  if (!game) return null;
  const player = game.player;
  const doom = game.enemies?.find((e) => e.kind === 'doctor-doom' && e.alive) ?? null;
  const villains = game.enemies?.filter((e) => e.alive) ?? [];

  return {
    screen: game.screenState?.current ?? 'unknown',
    gameState: game.state ?? 'unknown',
    characterId: game.selectedCharacter?.id ?? null,
    selectedHero: game.selectedHero ?? null,
    timer: isFiniteNumber(game.timer) ? game.timer : null,
    elapsed: isFiniteNumber(game.elapsed) ? game.elapsed : null,
    stageIndex: game.encounterManager?.index ?? -1,
    stageId: game.currentEncounter?.id ?? null,
    stageTitle: game.currentEncounter?.title ?? null,
    isDoom: Boolean(game.currentEncounter?.isDoom),
    transitioning: Boolean(game.transitioning),
    clearedEncounters: game.clearedEncounterIds ? [...game.clearedEncounterIds] : [],
    player: player
      ? {
          x: isFiniteNumber(player.x) ? player.x : null,
          y: isFiniteNumber(player.y) ? player.y : null,
          hp: isFiniteNumber(player.hp) ? player.hp : null,
          maxHp: isFiniteNumber(player.maxHp) ? player.maxHp : null,
          energy: isFiniteNumber(player.energy) ? player.energy : null,
          alive: Boolean(player.alive),
          grounded: Boolean(player.grounded),
          facing: player.facing ?? null,
          attacking: Boolean(player.attack),
          dodging: Boolean(player.isDodging?.()),
          blocking: Boolean(player.isBlocking?.()),
          invulnTimer: isFiniteNumber(player.invulnTimer) ? player.invulnTimer : null,
          stunTimer: isFiniteNumber(player.stunTimer) ? player.stunTimer : null,
          lastX: isFiniteNumber(player.lastX) ? player.lastX : null,
          lastY: isFiniteNumber(player.lastY) ? player.lastY : null,
        }
      : null,
    villain: doom
      ? {
          kind: doom.kind,
          name: doom.name,
          x: isFiniteNumber(doom.x) ? doom.x : null,
          y: isFiniteNumber(doom.y) ? doom.y : null,
          hp: isFiniteNumber(doom.hp) ? doom.hp : null,
          maxHp: isFiniteNumber(doom.maxHp) ? doom.maxHp : null,
          alive: Boolean(doom.alive),
          state: doom.state ?? null,
          shieldActive: Boolean(doom.shieldActive),
          vulnerabilityTimer: isFiniteNumber(doom.vulnerabilityTimer) ? doom.vulnerabilityTimer : null,
          lastX: isFiniteNumber(doom.lastX) ? doom.lastX : null,
          lastY: isFiniteNumber(doom.lastY) ? doom.lastY : null,
          lastMoveTime: doom._lastMoveTime ?? null,
        }
      : villains.length > 0
        ? {
            kind: villains[0].kind,
            name: villains[0].name,
            x: isFiniteNumber(villains[0].x) ? villains[0].x : null,
            y: isFiniteNumber(villains[0].y) ? villains[0].y : null,
            hp: isFiniteNumber(villains[0].hp) ? villains[0].hp : null,
            maxHp: isFiniteNumber(villains[0].maxHp) ? villains[0].maxHp : null,
            alive: Boolean(villains[0].alive),
            state: villains[0].state ?? null,
            shieldActive: Boolean(villains[0].shieldActive),
            lastX: isFiniteNumber(villains[0].lastX) ? villains[0].lastX : null,
            lastY: isFiniteNumber(villains[0].lastY) ? villains[0].lastY : null,
            lastMoveTime: villains[0]._lastMoveTime ?? null,
          }
        : null,
    ai: game.ai
      ? {
          energy: isFiniteNumber(game.ai.energy) ? game.ai.energy : null,
          cooldown: isFiniteNumber(game.ai.cooldown) ? game.ai.cooldown : null,
          currentAction: game.ai.currentAction ?? null,
          defending: Boolean(game.ai.isDefending?.()),
          evading: Boolean(game.ai.isEvading?.()),
          comboArmed: Boolean(game.ai.isComboArmed?.()),
          decisions: game.ai.stats?.decisions ?? 0,
          actions: game.ai.stats?.actions ?? 0,
          invalid: game.ai.stats?.invalid ?? 0,
        }
      : null,
    companion: game.companion
      ? {
          x: isFiniteNumber(game.companion.x) ? game.companion.x : null,
          y: isFiniteNumber(game.companion.y) ? game.companion.y : null,
          action: game.companion.action ?? null,
          alive: Boolean(game.companion.alive),
        }
      : null,
  };
}

export class ErrorHandler {
  constructor({ game = null, maxErrors = MAX_ERRORS, devMode = false } = {}) {
    this.game = game;
    this.maxErrors = maxErrors;
    this.devMode = devMode;
    this.errors = [];
    this.recoveryAttempts = 0;
    this.lastCheckpoint = null;
    this.globalHandlersAttached = false;
    this.isRecovering = false;
    this.recoveryInProgress = false;

    // Anomaly tracking
    this._playerLastMoveTime = null;
    this._playerLastPosition = null;
    this._enemyLastMoveTimes = new Map();
    this._enemyLastPositions = new Map();
    this._anomalyTimestamps = new Map();

    // Bind methods
    this._onGlobalError = this._onGlobalError.bind(this);
    this._onUnhandledRejection = this._onUnhandledRejection.bind(this);
    this._onVisibilityChange = this._onVisibilityChange.bind(this);

    // Detect dev mode from URL
    if (this.devMode === undefined) {
      try {
        const params = new URLSearchParams(window.location.search);
        this.devMode = params.get('debug') === '1' || params.get('dev') === '1';
      } catch {
        this.devMode = false;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Global error detection
  // ---------------------------------------------------------------------------

  attachGlobalHandlers() {
    if (this.globalHandlersAttached) return;
    this.globalHandlersAttached = true;

    try {
      window.addEventListener('error', this._onGlobalError);
      window.addEventListener('unhandledrejection', this._onUnhandledRejection);
      window.addEventListener('visibilitychange', this._onVisibilityChange);
    } catch {
      // Window may not be available in test environments
    }
  }

  detachGlobalHandlers() {
    if (!this.globalHandlersAttached) return;
    this.globalHandlersAttached = false;
    try {
      window.removeEventListener('error', this._onGlobalError);
      window.removeEventListener('unhandledrejection', this._onUnhandledRejection);
      window.removeEventListener('visibilitychange', this._onVisibilityChange);
    } catch {
      // Ignore
    }
  }

  _onGlobalError(event) {
    const error = event.error || new Error(event.message || 'Unknown runtime error');
    this.recordError({
      type: 'runtime',
      message: error.message,
      source: event.filename ?? 'unknown',
      lineno: event.lineno ?? null,
      colno: event.colno ?? null,
      stack: error.stack,
      state: captureGameState(this.game),
    });
  }

  _onUnhandledRejection(event) {
    const reason = event.reason;
    this.recordError({
      type: 'unhandled-rejection',
      message: reason instanceof Error ? reason.message : String(reason ?? 'Unknown rejection'),
      stack: reason instanceof Error ? reason.stack : null,
      state: captureGameState(this.game),
    });
  }

  _onVisibilityChange() {
    // When tab becomes hidden, save a checkpoint so we can recover on refresh
    if (document.hidden && this.game) {
      this.saveCheckpoint();
    }
  }

  // ---------------------------------------------------------------------------
  // Error recording
  // ---------------------------------------------------------------------------

  recordError(errorInfo) {
    const entry = {
      id: `err-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      timestamp: Date.now(),
      ...errorInfo,
    };

    this.errors.push(entry);
    if (this.errors.length > this.maxErrors) {
      this.errors.shift();
    }

    // Emit so UI can react
    if (this.game?.events) {
      this.game.events.emit('error:recorded', { error: entry });
    }

    // Auto-attempt recovery for critical errors
    if (errorInfo.type === 'runtime' || errorInfo.type === 'unhandled-rejection') {
      // Recovery is intentionally NOT attempted here; it is triggered by
      // detectAnomalies/recoverAll or manually via the recovery interface.
      // This prevents side effects from simply recording an error.
    }

    return entry;
  }

  getRecentErrors(limit = 10) {
    return this.errors.slice(-limit);
  }

  clearErrors() {
    this.errors = [];
  }

  // ---------------------------------------------------------------------------
  // Checkpoint save / restore
  // ---------------------------------------------------------------------------

  saveCheckpoint() {
    if (!this.game) return false;
    try {
      const state = {
        selectedHero: this.game.selectedHero ?? null,
        clearedEncounters: this.game.clearedEncounterIds
          ? [...this.game.clearedEncounterIds]
          : [],
        timer: isFiniteNumber(this.game.timer) ? this.game.timer : null,
        elapsed: isFiniteNumber(this.game.elapsed) ? this.game.elapsed : null,
        stageIndex: this.game.encounterManager?.index ?? 0,
        adaptationPoints: this.game.player?.adaptationPoints ?? 0,
        timestamp: Date.now(),
      };
      this.lastCheckpoint = state;
      try {
        globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch {
        // Storage unavailable; keep in-memory only
      }
      return true;
    } catch {
      return false;
    }
  }

  loadCheckpoint() {
    try {
      const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      this.lastCheckpoint = data;
      return data;
    } catch {
      return null;
    }
  }

  clearCheckpoint() {
    this.lastCheckpoint = null;
    try {
      globalThis.localStorage?.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
  }

  // ---------------------------------------------------------------------------
  // Anomaly detection (called each frame)
  // ---------------------------------------------------------------------------

  detectAnomalies(game, dt) {
    if (!game || this.isRecovering) return [];

    const anomalies = [];
    const now = Date.now();

    // --- Player movement anomaly detection ---
    const player = game.player;
    if (player && player.alive) {
      // Check for NaN/Infinity in position or health
      if (!isFiniteNumber(player.x) || !isFiniteNumber(player.y)) {
        anomalies.push({
          type: 'player-invalid-position',
          severity: 'critical',
          message: 'Player position is invalid (NaN/Infinity)',
          details: { x: player.x, y: player.y },
        });
      }
      if (!isFiniteNumber(player.hp) || player.hp < 0 || player.hp > player.maxHp * 2) {
        anomalies.push({
          type: 'player-invalid-health',
          severity: 'critical',
          message: 'Player health is invalid',
          details: { hp: player.hp, maxHp: player.maxHp },
        });
      }
      if (!isFiniteNumber(player.vx) || !isFiniteNumber(player.vy)) {
        anomalies.push({
          type: 'player-invalid-velocity',
          severity: 'high',
          message: 'Player velocity is invalid',
          details: { vx: player.vx, vy: player.vy },
        });
      }

      // Check for stuck player (not moving for threshold seconds)
      const playerMoved =
        this._playerLastPosition !== null &&
        (Math.abs(player.x - this._playerLastPosition.x) > 0.5 ||
          Math.abs(player.y - this._playerLastPosition.y) > 0.5);
      if (playerMoved) {
        this._playerLastMoveTime = now;
        this._playerLastPosition = { x: player.x, y: player.y };
      } else if (
        this._playerLastMoveTime !== null &&
        now - this._playerLastMoveTime > PLAYER_STUCK_SECONDS * 1000 &&
        !player.attack &&
        !player.isDodging?.() &&
        player.stunTimer <= 0 &&
        !player.blocking
      ) {
        const key = 'player-stuck';
        if (!this._anomalyTimestamps.has(key) || now - this._anomalyTimestamps.get(key) > 10000) {
          this._anomalyTimestamps.set(key, now);
          anomalies.push({
            type: 'player-stuck',
            severity: 'medium',
            message: 'Player appears stuck in place',
            details: { x: player.x, y: player.y },
          });
        }
      }
    }

    // --- Enemy AI anomaly detection ---
    if (game.enemies) {
      for (const enemy of game.enemies) {
        if (!enemy.alive) continue;

        // Check for NaN/Infinity
        if (!isFiniteNumber(enemy.x) || !isFiniteNumber(enemy.y)) {
          anomalies.push({
            type: 'enemy-invalid-position',
            severity: 'critical',
            message: `${enemy.kind} position is invalid`,
            details: { kind: enemy.kind, x: enemy.x, y: enemy.y },
          });
        }
        if (!isFiniteNumber(enemy.hp) || enemy.hp < 0 || enemy.hp > enemy.maxHp * 2) {
          anomalies.push({
            type: 'enemy-invalid-health',
            severity: 'critical',
            message: `${enemy.kind} health is invalid`,
            details: { kind: enemy.kind, hp: enemy.hp, maxHp: enemy.maxHp },
          });
        }

        // Check for stalled enemy (not moving while alive and not attacking)
        const isAttacking = enemy.state === 'windup' || enemy.state === 'active' || enemy.state === 'recover';
        const isStaggered = enemy.state === 'stagger';
        const moved =
          this._enemyLastPositions.has(enemy.id) &&
          (Math.abs(enemy.x - this._enemyLastPositions.get(enemy.id).x) > 0.5 ||
            Math.abs(enemy.y - this._enemyLastPositions.get(enemy.id).y) > 0.5);

        if (!this._enemyLastPositions.has(enemy.id)) {
          this._enemyLastPositions.set(enemy.id, { x: enemy.x, y: enemy.y });
        }

        if (moved || isAttacking || isStaggered) {
          this._enemyLastMoveTimes.set(enemy.id, now);
          this._enemyLastPositions.set(enemy.id, { x: enemy.x, y: enemy.y });
        } else if (
          this._enemyLastMoveTimes.has(enemy.id) &&
          now - this._enemyLastMoveTimes.get(enemy.id) > ENEMY_STALL_SECONDS * 1000 &&
          enemy.state === 'idle'
        ) {
          const key = `enemy-stalled-${enemy.id}`;
          if (!this._anomalyTimestamps.has(key) || now - this._anomalyTimestamps.get(key) > 10000) {
            this._anomalyTimestamps.set(key, now);
            anomalies.push({
              type: 'enemy-stalled',
              severity: 'medium',
              message: `${enemy.kind} AI appears stalled`,
              details: { kind: enemy.kind, state: enemy.state, x: enemy.x, y: enemy.y },
            });
          }
        }
      }
      // Clean up maps for dead enemies
      for (const [id] of this._enemyLastMoveTimes) {
        if (!game.enemies.some((e) => e.id === id && e.alive)) {
          this._enemyLastMoveTimes.delete(id);
          this._enemyLastPositions.delete(id);
          this._anomalyTimestamps.delete(`enemy-stalled-${id}`);
        }
      }
    }

    // --- Combat system anomaly detection ---
    if (game.combat && game.player && game.player.alive) {
      // Check for projectiles that have lived too long (potential infinite loop)
      const staleProjectiles = (game.projectiles || []).filter(
        (p) => p.alive && p.age && p.age > 30
      );
      if (staleProjectiles.length > 0) {
        anomalies.push({
          type: 'stale-projectiles',
          severity: 'low',
          message: `${staleProjectiles.length} projectile(s) have exceeded max lifetime`,
          details: { count: staleProjectiles.length },
        });
      }
    }

    // --- Transition anomaly detection ---
    if (game.transitioning && game.transitionTimer !== undefined) {
      if (!isFiniteNumber(game.transitionTimer) || game.transitionTimer < 0) {
        anomalies.push({
          type: 'transition-invalid-timer',
          severity: 'high',
          message: 'Stage transition timer is invalid',
          details: { transitionTimer: game.transitionTimer },
        });
      }
      if (game.transitionTimer > 0 && game.transitionTimer > STAGE_TRANSITION_SECONDS * 2) {
        anomalies.push({
          type: 'transition-stuck',
          severity: 'high',
          message: 'Stage transition appears stuck',
          details: { transitionTimer: game.transitionTimer, nextIndex: game.nextEncounterIndex },
        });
      }
    }

    return anomalies;
  }

  // ---------------------------------------------------------------------------
  // Recovery mechanisms
  // ---------------------------------------------------------------------------

  attemptRecovery(errorInfo) {
    if (this.recoveryInProgress) return false;
    this.recoveryInProgress = true;
    this.recoveryAttempts += 1;

    try {
      const game = this.game;
      if (!game) return false;

      let recovered = false;

      switch (errorInfo.type) {
        case 'runtime':
        case 'unhandled-rejection':
          // For general runtime errors, try to stabilize the game state
          recovered = this._recoverGeneralError(game, errorInfo);
          break;
        default:
          recovered = false;
      }

      if (recovered) {
        this.isRecovering = true;
        setTimeout(() => {
          this.isRecovering = false;
        }, 1000);
      }

      return recovered;
    } finally {
      this.recoveryInProgress = false;
    }
  }

  _recoverGeneralError(game, errorInfo) {
    const state = game.state;

    // If game is not playing, nothing to recover
    if (state !== 'playing' && state !== 'paused') return false;

    const player = game.player;
    if (!player) return false;

    // Fix invalid player position
    if (!isFiniteNumber(player.x) || !isFiniteNumber(player.y)) {
      player.x = clamp(player.x ?? 420, 100, 2300);
      player.y = 600;
      player.vx = 0;
      player.vy = 0;
      player.grounded = true;
    }

    // Clamp player health to valid range
    if (!isFiniteNumber(player.hp) || player.hp < 0) {
      player.hp = 0;
      player.alive = false;
    } else if (player.hp > player.maxHp) {
      player.hp = player.maxHp;
    }

    // Clamp player energy
    if (!isFiniteNumber(player.energy)) {
      player.energy = 55;
    } else {
      player.energy = Math.max(0, Math.min(100, player.energy));
    }

    // Clear invalid attack state
    if (player.attack && (!player.attack.spec || !isFiniteNumber(player.attack.timer))) {
      player.attack = null;
    }

    // Fix invalid enemy states
    if (game.enemies) {
      for (const enemy of game.enemies) {
        if (!enemy.alive) continue;
        if (!isFiniteNumber(enemy.x) || !isFiniteNumber(enemy.y)) {
          enemy.x = clamp(enemy.x ?? 1120, 100, 2300);
          enemy.y = 600;
          enemy.vx = 0;
          enemy.vy = 0;
        }
        if (!isFiniteNumber(enemy.hp) || enemy.hp < 0) {
          enemy.hp = 0;
          enemy.alive = false;
          enemy.state = 'dead';
        }
        if (!isFiniteNumber(enemy.hp) || enemy.hp > enemy.maxHp) {
          enemy.hp = enemy.maxHp;
        }
        // Reset stalled enemy AI
        if (enemy.state === 'idle' && enemy.cooldown <= 0) {
          // Allow enemy to choose a new attack on next update
        }
      }
    }

    return true;
  }

  recoverPlayerMovement(game) {
    if (!game || !game.player) return false;
    const player = game.player;
    let recovered = false;

    // Restore last valid position if current is invalid
    if (!isFiniteNumber(player.x) || !isFiniteNumber(player.y)) {
      if (this._playerLastPosition) {
        player.x = this._playerLastPosition.x;
        player.y = this._playerLastPosition.y;
        recovered = true;
      } else {
        player.x = 420;
        player.y = 600;
        recovered = true;
      }
      player.vx = 0;
      player.vy = 0;
      player.grounded = true;
    }

    // Clamp to arena bounds
    const halfW = player.width * 0.5;
    const halfH = player.height * 0.5;
    player.x = clamp(player.x, 70 + halfW, 2330 - halfW);
    player.y = clamp(player.y, 100, 600);

    return recovered;
  }

  recoverEnemyAI(game) {
    if (!game || !game.enemies) return false;
    let recovered = false;

    for (const enemy of game.enemies) {
      if (!enemy.alive) continue;

      // Fix invalid position
      if (!isFiniteNumber(enemy.x) || !isFiniteNumber(enemy.y)) {
        const safeX = isFiniteNumber(enemy.x) ? enemy.x : 1120;
        enemy.x = clamp(safeX, 100, 2300);
        enemy.y = 600;
        enemy.vx = 0;
        enemy.vy = 0;
        recovered = true;
      }

      // Fix invalid health
      if (!isFiniteNumber(enemy.hp) || enemy.hp < 0) {
        enemy.hp = 0;
        enemy.alive = false;
        enemy.state = 'dead';
        enemy.currentAttack = null;
        recovered = true;
      }

      // Reset stalled idle enemy
      if (
        enemy.state === 'idle' &&
        enemy.cooldown <= 0 &&
        this._enemyLastMoveTimes.has(enemy.id)
      ) {
        const stalledTime = Date.now() - this._enemyLastMoveTimes.get(enemy.id);
        if (stalledTime > ENEMY_STALL_SECONDS * 1000) {
          // Force the enemy to choose a new attack on the next update
          // This is handled by the normal idleUpdate/chooseAttack flow
          // We just need to ensure cooldown is 0 (already checked above)
          recovered = true;
        }
      }
    }

    return recovered;
  }

  recoverCombat(game) {
    if (!game || !game.combat) return false;
    // Combat errors are caught by the game loop's try/catch.
    // The main recovery is to ensure projectiles and hit targets are cleaned up.
    let recovered = false;

    if (game.projectiles) {
      const initialCount = game.projectiles.length;
      game.projectiles = game.projectiles.filter((p) => p && p.alive !== false);
      if (game.projectiles.length !== initialCount) recovered = true;
    }

    // Clear invalid player attack state
    const player = game.player;
    if (player && player.attack) {
      if (!player.attack.spec || !isFiniteNumber(player.attack.timer)) {
        player.attack = null;
        recovered = true;
      }
    }

    return recovered;
  }

  recoverStageTransition(game) {
    if (!game) return false;
    let recovered = false;

    // If transitioning but timer is invalid, reset
    if (game.transitioning) {
      if (!isFiniteNumber(game.transitionTimer) || game.transitionTimer < 0) {
        game.transitionTimer = 0;
        recovered = true;
      }
      // If stuck in transition for too long, force advance
      if (game.transitionTimer > 0 && game.transitionTimer > 10) {
        game.transitionTimer = 0;
        const nextIndex = game.nextEncounterIndex ?? 0;
        if (nextIndex < 5 && game.encounterManager) {
          try {
            game.startEncounter(nextIndex);
            recovered = true;
          } catch {
            // Cannot advance; leave transitioning state
            game.transitioning = false;
            recovered = true;
          }
        }
      }
    }

    // Prevent duplicate enemies: if transitioning, clear dead enemies
    if (game.transitioning && game.enemies) {
      const deadCount = game.enemies.filter((e) => !e.alive).length;
      if (deadCount > 0) {
        game.enemies = game.enemies.filter((e) => e.alive);
        recovered = true;
      }
    }

    return recovered;
  }

  recoverAICompanion(game) {
    if (!game) return false;
    const ai = game.ai;
    if (!ai) return false;

    let recovered = false;

    // If AI controller is destroyed or invalid, reset it
    if (ai.destroyed) {
      ai.destroyed = false;
      ai.currentAction = null;
      ai.actionTimer = 0;
      ai.defendTimer = 0;
      ai.evadeTimer = 0;
      ai.comboArmed = false;
      ai.comboArmTimer = 0;
      recovered = true;
    }

    // Clamp AI energy
    if (!isFiniteNumber(ai.energy)) {
      ai.energy = 0.7;
      recovered = true;
    } else {
      ai.energy = Math.max(0, Math.min(1, ai.energy));
    }

    // Clamp cooldown
    if (!isFiniteNumber(ai.cooldown) || ai.cooldown < 0) {
      ai.cooldown = 0;
      recovered = true;
    }

    // Reset invalid currentAction
    if (ai.currentAction && !['ATTACK', 'DEFEND', 'INTERRUPT', 'EVADE', 'TEAM_COMBO'].includes(ai.currentAction)) {
      ai.currentAction = null;
      ai.actionTimer = 0;
      recovered = true;
    }

    return recovered;
  }

  // ---------------------------------------------------------------------------
  // Full recovery pass (called each frame when anomalies detected)
  // ---------------------------------------------------------------------------

  recoverAll(game) {
    if (!game || this.recoveryInProgress) return { recovered: false, anomalies: [] };

    const anomalies = this.detectAnomalies(game, 0);
    if (anomalies.length === 0) return { recovered: false, anomalies: [] };

    this.recoveryInProgress = true;
    let anyRecovered = false;

    try {
      // Record each anomaly
      for (const anomaly of anomalies) {
        this.recordError({
          type: 'anomaly',
          severity: anomaly.severity,
          message: anomaly.message,
          details: anomaly.details,
          state: captureGameState(game),
        });
      }

      // Attempt recoveries based on anomaly types
      const types = new Set(anomalies.map((a) => a.type));

      if (types.has('player-invalid-position') || types.has('player-stuck')) {
        if (this.recoverPlayerMovement(game)) anyRecovered = true;
      }

      if (types.has('enemy-invalid-position') || types.has('enemy-invalid-health') || types.has('enemy-stalled')) {
        if (this.recoverEnemyAI(game)) anyRecovered = true;
      }

      if (types.has('stale-projectiles') || types.has('player-invalid-health')) {
        if (this.recoverCombat(game)) anyRecovered = true;
      }

      if (types.has('transition-invalid-timer') || types.has('transition-stuck')) {
        if (this.recoverStageTransition(game)) anyRecovered = true;
      }

      // Always try AI companion recovery if AI exists
      if (game.ai) {
        if (this.recoverAICompanion(game)) anyRecovered = true;
      }

      // Save checkpoint after successful recovery
      if (anyRecovered) {
        this.saveCheckpoint();
      }
    } finally {
      this.recoveryInProgress = false;
    }

    return { recovered: anyRecovered, anomalies };
  }

  // ---------------------------------------------------------------------------
  // Diagnostic state for developer panel
  // ---------------------------------------------------------------------------

  getDiagnosticState() {
    const game = this.game;
    return {
      devMode: this.devMode,
      errorCount: this.errors.length,
      recentErrors: this.getRecentErrors(5),
      recoveryAttempts: this.recoveryAttempts,
      isRecovering: this.isRecovering,
      lastCheckpoint: this.lastCheckpoint,
      gameState: captureGameState(game),
      loopRunning: game?.loop?.isRunning ?? false,
    };
  }
}

export { captureGameState, sanitizeError };
