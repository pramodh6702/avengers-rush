import { loadModel } from './ai/mlp.js';
import { AudioManager } from './audio/AudioManager.js';
import { CHARACTERS, getCharacter } from './characters/index.js';
import {
  ARENA_LEFT,
  ARENA_RIGHT,
  ENCOUNTER_COUNT,
  MATCH_DURATION,
} from './core/constants.js';
import { Game } from './core/Game.js';
import { FIXED_STEP_SECONDS, GameLoop } from './core/gameLoop.js';
import { Input } from './core/Input.js';
import { SCREENS, ScreenState } from './core/screenState.js';
import { ParticleSystem } from './systems/ParticleSystem.js';
import { Hud } from './ui/Hud.js';
import { Presentation } from './ui/Presentation.js';
import { Renderer } from './ui/Renderer.js';
import { renderResultView } from './ui/resultView.js';
import { EventEmitter } from './utils/EventEmitter.js';
import { clamp } from './utils/math.js';
import { formatTime } from './utils/ui.js';
import { getHeroIntro, getVillainIntro } from './story/intros.js';
import { ErrorHandler } from './core/errorHandler.js';
import { ErrorPanel } from './ui/ErrorPanel.js';

const HERO_STORAGE_KEY = 'avengers-rush-hero';
const BOOT_MIN_MS = 260;
const BOOT_MESSAGES = Object.freeze({
  loading: 'Loading the local MLP model…',
  error: 'The local MLP model could not be loaded.',
});
const DURABILITY_KEYS = Object.freeze([
  ['power', 'Power'],
  ['speed', 'Speed'],
  ['durability', 'Durability'],
  ['tech', 'Tech'],
]);

function readStoredHero() {
  try {
    const stored = globalThis.localStorage?.getItem(HERO_STORAGE_KEY);
    if (CHARACTERS.some((character) => character.id === stored)) return stored;
  } catch {
    // Storage may be unavailable; fall through to the default hero.
  }
  return CHARACTERS[0].id;
}

function persistHero(id) {
  try {
    globalThis.localStorage?.setItem(HERO_STORAGE_KEY, id);
  } catch {
    // Ignore storage failures.
  }
}

function delay(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/**
 * Browser composition root. It wires the headless Game, Canvas renderer,
 * DOM screens/HUD, synthesized audio and the local MLP model together. All
 * gameplay truth stays inside Game; this class only translates user input and
 * events into screen transitions and presentation.
 */
export class App {
  constructor() {
    this.doc = document;
    this.window = window;
    this.destroyed = false;

    this.el = this.collectElements();
    this.domBindings = [];
    this.eventBindings = [];

    // Start in TITLE screen immediately; model loads asynchronously.
    // The boot screen will transition to TITLE once the model is ready.
    this.screenState = new ScreenState(SCREENS.LOADING);
    this.touchCapable = this.detectTouch();
    this.doc.body.dataset.touch = this.touchCapable ? 'true' : 'false';

    this.audio = new AudioManager();
    this.input = new Input({ target: this.window });
    this.events = new EventEmitter();
    this.game = new Game({ model: null, input: this.input, events: this.events });

    const reduceMotion = Boolean(
      this.window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    );
    this.renderer = new Renderer(this.el['game-canvas'], { reduceMotion });
    this.attractTheme = 'doom';
    this.particles = new ParticleSystem();
    this.hud = new Hud(this.doc);
    this.presentation = new Presentation({
      game: this.game,
      events: this.events,
      particles: this.particles,
      audio: this.audio,
      renderer: this.renderer,
      toast: (message, options) => this.hud.toast(message, options),
    });
    this.presentation.bind();

    this.model = null;
    this.bootStatus = 'loading';
    this.bootError = null;
    this.bootLoading = false;
    this.bootPromise = null;

    this.selectedHero = readStoredHero();
    this.modalOpen = false;
    this.modalReturnFocus = null;
    this.lastTimerWhole = MATCH_DURATION;
    this.warned30 = false;
    this.warned10 = false;
    this.introQueue = [];
    this.currentIntro = null;
    this.introSkipRequested = false;

    // Error detection and recovery system
    this.errorHandler = new ErrorHandler({ game: this.game });
    this.errorPanel = new ErrorPanel({ doc: this.doc, errorHandler: this.errorHandler, game: this.game });
    this.errorHandler.attachGlobalHandlers();

    if (this.errorHandler.devMode) {
      this.doc.body.dataset.debugMode = '1';
    }

    this.heroCards = new Map();
    this.buildHeroCards();
    this.bindGameEvents();
    this.bindUi();
    this.bindTouchControls();
    this.bindWindowEvents();

    this.syncMuteButtons();
    this.screenState.subscribe((next, previous) => this.onScreenChanged(next, previous));
    this.applyScreen(SCREENS.LOADING);
    this.renderBootState();
    this.syncPauseOverlay(false);

    this.bootPromise = this.loadModelAndBoot();

    this.renderer.resize();
    this.loop = new GameLoop({
      update: (step) => this.update(step),
      render: (frame) => this.render(frame),
      onError: (error, phase) => {
        // Keep the browser loop alive; surface the fault for diagnosis.
        console.error(`[AVENGERS RUSH] frame ${phase} error`, error);
      },
    });
    this.loop.start();
  }

  // ---------------------------------------------------------------------------
  // Setup helpers
  // ---------------------------------------------------------------------------
  collectElements() {
    const ids = [
      'app', 'game-canvas', 'boot-screen', 'boot-message', 'boot-retry', 'boot-error-detail',
      'title-screen', 'model-status', 'title-mute', 'start-game', 'open-controls',
      'instructions-screen', 'instructions-back',
      'select-screen', 'select-back', 'hero-grid', 'select-summary', 'begin-run',
      'intro-screen', 'intro-title', 'intro-skip', 'intro-continue', 'intro-portrait-img',
      'intro-char-name', 'intro-char-alias', 'intro-story-bg', 'intro-story-threat', 'intro-dialogue',
      'hud', 'hud-mute', 'hud-pause', 'pause-screen', 'pause-summary', 'resume-game',
      'restart-run', 'pause-controls', 'quit-to-title',
      'result-screen', 'result-kicker', 'result-title', 'result-subtitle', 'result-stats',
      'result-ai-section', 'result-ai', 'result-replay', 'result-change-hero', 'result-to-title',
      'controls-modal', 'controls-close', 'fatal-error', 'touch-controls',
    ];
    const elements = {};
    for (const id of ids) {
      const node = this.doc.getElementById(id);
      if (!node) throw new Error(`Required page element is missing: #${id}`);
      elements[id] = node;
    }
    return elements;
  }

  detectTouch() {
    const coarse = this.window.matchMedia?.('(pointer: coarse)').matches ?? false;
    const touchPoints = Number(this.window.navigator?.maxTouchPoints ?? 0);
    return coarse || touchPoints > 0;
  }

  listen(target, type, handler, options = undefined) {
    target.addEventListener(type, handler, options);
    this.domBindings.push([target, type, handler, options]);
  }

  focusElement(node) {
    if (!node || typeof node.focus !== 'function') return false;
    if (typeof node.getClientRects === 'function' && node.getClientRects().length === 0) {
      return false;
    }
    try {
      node.focus({ preventScroll: true });
      return true;
    } catch {
      return false;
    }
  }

  focusSoon(node) {
    const schedule = this.window.requestAnimationFrame?.bind(this.window);
    if (schedule) {
      schedule(() => {
        if (!this.destroyed) this.focusElement(node);
      });
    } else {
      this.focusElement(node);
    }
  }

  blurFocus() {
    const active = this.doc.activeElement;
    if (active && typeof active.blur === 'function' && active !== this.doc.body) {
      active.blur();
    }
  }

  showFatalError(error) {
    console.error('AVENGERS RUSH error:', error);
    const panel = this.el['fatal-error'];
    if (!panel) return;
    panel.hidden = false;
    const message = panel.querySelector('[data-error-message]');
    if (message) {
      message.textContent = error instanceof Error && error.message
        ? error.message
        : String(error ?? 'Reload the page to try again.');
    }
  }

  // ---------------------------------------------------------------------------
  // Boot & model loading
  // ---------------------------------------------------------------------------
  async loadModelAndBoot() {
    if (this.bootLoading) return this.bootPromise;
    this.bootLoading = true;
    this.bootStatus = 'loading';
    this.bootError = null;
    this.el['boot-retry'].disabled = true;
    this.renderBootState();

    try {
      const [model] = await Promise.all([
        loadModel('./models/mlp_model.json'),
        delay(BOOT_MIN_MS),
      ]);
      if (this.destroyed) return;
      this.model = model;
      this.game.model = model;
      this.bootLoading = false;
      this.bootStatus = 'ready';
      this.bootError = null;
      this.el['boot-retry'].disabled = false;
      this.updateModelStatus();
      this.renderBootState();
      if (this.screenState.current === SCREENS.LOADING) {
        this.screenState.set(SCREENS.TITLE);
      }
      this.events.emit('model:loaded');
    } catch (error) {
      if (this.destroyed) return;
      this.bootLoading = false;
      this.bootStatus = 'error';
      this.bootError = error instanceof Error ? error.message : String(error);
      this.el['boot-retry'].disabled = false;
      this.renderBootState();
    }
  }

  renderBootState() {
    const error = this.bootStatus === 'error';
    const loading = this.bootStatus === 'loading';
    const boot = this.el['boot-screen'];
    boot.classList.toggle('is-error', error);
    boot.classList.toggle('is-loading', loading);
    this.el['boot-message'].textContent = error
      ? BOOT_MESSAGES.error
      : loading
        ? BOOT_MESSAGES.loading
        : 'Model ready.';
    const detail = this.el['boot-error-detail'];
    detail.hidden = !error;
    detail.textContent = error
      ? `${this.bootError ?? 'Unknown error'} Check that ./models/mlp_model.json is available, then retry.`
      : '';
    this.el['boot-retry'].hidden = !error;
    this.el['boot-retry'].disabled = loading;
  }

  updateModelStatus() {
    const model = this.model;
    const chip = this.el['model-status'];
    const label = chip?.querySelector('[data-model-text]');
    if (!model || !label) return;
    const accuracy = model.training?.testAccuracy;
    const accuracyText = typeof accuracy === 'number'
      ? ` · ${(accuracy * 100).toFixed(1)}% test accuracy`
      : '';
    label.textContent = `Local MLP ready · ${model.architecture.join('→')}${accuracyText}`;
    chip.classList.add('is-ready');
  }

  // ---------------------------------------------------------------------------
  // Hero select
  // ---------------------------------------------------------------------------
  buildHeroCards() {
    const grid = this.el['hero-grid'];
    grid.textContent = '';
    this.heroCards.clear();

    const make = (tag, className, text) => {
      const node = this.doc.createElement(tag);
      if (className) node.className = className;
      if (text !== undefined) node.textContent = text;
      return node;
    };

    for (const character of CHARACTERS) {
      const card = make('button', 'hero-card');
      card.type = 'button';
      card.dataset.hero = character.id;
      card.setAttribute('role', 'radio');
      card.setAttribute('aria-checked', 'false');
      card.style.setProperty('--hero-color', character.color);
      card.style.setProperty('--hero-accent', character.accent);
      card.style.setProperty('--hero-glow', character.glow);

      const top = make('span', 'hero-card__top');
      const emblem = make('img', 'hero-card__emblem');
      emblem.src = `./assets/emblem-${character.id}.svg`;
      emblem.alt = '';
      emblem.width = 72;
      emblem.height = 72;
      const names = make('span', 'hero-card__names');
      names.append(
        make('strong', 'hero-card__name', character.name),
        make('span', 'hero-card__alias', character.alias),
      );
      const check = make('span', 'hero-card__check', 'Selected');
      check.setAttribute('aria-hidden', 'true');
      top.append(emblem, names, check);

      const tagline = make('span', 'hero-card__tagline', character.tagline);

      const stats = make('span', 'hero-stats');
      for (const [key, label] of DURABILITY_KEYS) {
        const value = character.stats[key];
        const row = make('span', 'hero-stat');
        row.append(make('span', 'hero-stat__label', label));
        const pips = make('span', 'hero-stat__pips');
        pips.setAttribute('aria-hidden', 'true');
        for (let index = 0; index < 5; index += 1) {
          const pip = make('span', index < value ? 'is-on' : '');
          pips.appendChild(pip);
        }
        row.append(pips, make('span', 'hero-stat__value', `${value}/5`));
        stats.appendChild(row);
      }

      const moves = make('span', 'hero-moves');
      const basic = make('span', 'hero-move');
      const basicHead = make('span', 'hero-move__head');
      basicHead.append(
        make('em', '', 'Basic'),
        make('strong', '', character.basics.name),
      );
      basic.append(basicHead, make('span', 'hero-move__hint', character.basics.hint));
      const special = make('span', 'hero-move');
      const specialHead = make('span', 'hero-move__head');
      specialHead.append(
        make('em', '', 'Special'),
        make('strong', '', character.special.name),
        make('span', 'hero-move__cost', `${character.special.energyCost} EN`),
      );
      special.append(specialHead, make('span', 'hero-move__hint', character.special.hint));
      moves.append(basic, special);

      const vitals = make('span', 'hero-card__vitals');
      vitals.append(
        make('span', 'vital', `HP ${character.maxHp}`),
        make('span', 'vital', `SPD ${character.moveSpeed}`),
        make('span', 'vital', `REGEN ${character.energyRegen}/s`),
        make('span', 'vital', `GUARD ${Math.round(character.blockReduction * 100)}%`),
      );

      card.append(top, tagline, stats, moves, vitals);
      grid.appendChild(card);
      this.heroCards.set(character.id, card);
    }

    const onClick = (event) => {
      const card = event.target.closest?.('[data-hero]');
      if (!card || !grid.contains(card)) return;
      this.selectHero(card.dataset.hero, { focus: false });
    };
    const onKeyDown = (event) => {
      const current = event.target.closest?.('[data-hero]');
      if (!current) return;
      const ids = CHARACTERS.map((character) => character.id);
      const index = ids.indexOf(current.dataset.hero);
      let nextIndex = null;
      if (event.code === 'ArrowRight' || event.code === 'ArrowDown') nextIndex = (index + 1) % ids.length;
      else if (event.code === 'ArrowLeft' || event.code === 'ArrowUp') nextIndex = (index - 1 + ids.length) % ids.length;
      else if (event.code === 'Home') nextIndex = 0;
      else if (event.code === 'End') nextIndex = ids.length - 1;
      if (nextIndex === null) return;
      event.preventDefault();
      this.selectHero(ids[nextIndex], { focus: true });
    };
    this.listen(grid, 'click', onClick);
    this.listen(grid, 'keydown', onKeyDown);
  }

  selectHero(id, { focus = false, silent = false } = {}) {
    const character = getCharacter(id);
    this.selectedHero = character.id;
    persistHero(character.id);

    for (const [heroId, card] of this.heroCards) {
      const selected = heroId === character.id;
      card.classList.toggle('is-selected', selected);
      card.setAttribute('aria-checked', selected ? 'true' : 'false');
      card.tabIndex = selected ? 0 : -1;
    }

    this.el['select-summary'].textContent =
      `${character.name} — ${character.alias}. Basic: ${character.basics.name} — ${character.basics.hint} ` +
      `Special: ${character.special.name} (${character.special.energyCost} energy) — ${character.special.hint}`;
    const label = this.el['begin-run'].querySelector('span');
    if (label) label.textContent = `Begin Run as ${character.name}`;

    if (focus) this.focusElement(this.heroCards.get(character.id));
    if (!silent) this.audio.play('uiMove');
  }

  // ---------------------------------------------------------------------------
  // Event wiring
  // ---------------------------------------------------------------------------
  bindUi() {
    const click = (id, handler) => {
      const node = this.el[id];
      this.listen(node, 'click', (event) => {
        try {
          handler(event);
        } catch (error) {
          this.showFatalError(error);
        }
      });
    };

    click('boot-retry', () => {
      this.loadModelAndBoot().catch((error) => this.showFatalError(error));
    });
    click('start-game', () => {
      if (!this.model) return;
      this.audio.play('uiConfirm');
      this.goToSelect();
    });
    click('open-controls', () => this.openControls());
    click('title-mute', () => this.toggleMute());
    click('hud-mute', () => this.toggleMute());
    click('hud-pause', () => this.pauseFromUi());
    click('select-back', () => {
      this.audio.play('uiBack');
      this.returnToTitle();
    });
    click('begin-run', () => this.startRunSafe(this.selectedHero));
    click('intro-skip', () => this.skipIntro());
    click('intro-continue', () => this.continueIntro());
    click('resume-game', () => this.resumeGame());
    click('restart-run', () => this.startRunSafe(this.selectedHero));
    click('pause-controls', () => this.openControls());
    click('quit-to-title', () => this.quitToTitle());
    click('result-replay', () => this.startRunSafe(this.selectedHero));
    click('result-change-hero', () => this.goToSelect());
    click('result-to-title', () => this.quitToTitle());
    click('controls-close', () => this.closeControls());
    click('controls-modal', (event) => {
      if (event.target === this.el['controls-modal']) this.closeControls();
    });
    click('instructions-back', () => {
      this.audio.play('uiBack');
      this.screenState.set(SCREENS.TITLE);
    });
  }

  bindWindowEvents() {
    this.listen(this.window, 'keydown', this.handleGlobalKeyDown);
    this.listen(this.window, 'keydown', this.handleFirstGesture, { capture: true });
    this.listen(this.window, 'pointerdown', this.handleFirstGesture, { capture: true });
    this.listen(this.window, 'blur', () => this.releaseTouchButtons());
    this.listen(this.doc, 'visibilitychange', () => {
      if (this.doc.hidden) this.releaseTouchButtons();
    });
  }

  bindGameEvents() {
    const on = (type, handler) => {
      this.events.on(type, handler);
      this.eventBindings.push([type, handler]);
    };

    on('run:started', () => {
      this.closeControls({ restoreFocus: false, silent: true });
      this.hud.resetRun();
      this.presentation.clear();
      this.particles.clear();
      this.releaseTouchButtons();
      this.renderer.resetCamera();
      this.lastTimerWhole = MATCH_DURATION;
      this.warned30 = false;
      this.warned10 = false;
      this.syncOverlays();
    });

    on('player:attack', (payload) => {
      if (payload.isSpecial && this.game.achievements) {
        this.game.achievements.incrementStat('specialAttacksUsed');
      }
      this.presentation.onPlayerAttack(payload);
    });
    on('encounter:spawned', ({ encounter, enemies }) => {
      this.hud.setRoster(enemies);
      const isDoom = Boolean(encounter?.isDoom);
      this.hud.showBanner({
        kicker: isDoom
          ? 'Final encounter · A.R.C. online'
          : `Encounter ${encounter?.number ?? 1} of ${ENCOUNTER_COUNT}`,
        title: encounter?.title ?? 'Encounter',
        subtitle: encounter?.subtitle ?? '',
        hint: isDoom
          ? 'A.R.C. joins the fight! Its local 12→24→12→5 MLP picks every action live. Only its INTERRUPT can break Doom’s shield — then strike while he is vulnerable.'
          : encounter?.hint ?? '',
        tone: isDoom ? 'doom' : 'stage',
        duration: isDoom ? 4200 : 3000,
      });
    });

    on('stage:transition', ({ nextEncounter, delay: transitionDelay, regenerationDuration }) => {
      const seconds = Number(transitionDelay) || 1.9;
      this.hud.showBanner({
        kicker: 'Encounter cleared',
        title: 'Stage clear',
        subtitle: regenerationDuration ? 'Full health restored · +25 energy' : '+25% health restored · +25 energy',
        hint: nextEncounter ? `Next: ${nextEncounter.title} — ${nextEncounter.subtitle}` : '',
        tone: 'clear',
        duration: Math.max(900, seconds * 1000 - 90),
      });

      // Show villain intro before next encounter (Feature 2)
      if (nextEncounter && !nextEncounter.isDoom) {
        const villainIntro = getVillainIntro(nextEncounter.id);
        this.introQueue.unshift({ type: 'villain', data: villainIntro, encounterIndex: nextEncounter.number - 1 });
        // Pause the game transition while intro shows
        if (this.screenState.current === SCREENS.GAME) {
          this.screenState.set(SCREENS.INTRODUCTION);
          this.showCurrentIntro();
        }
      }
    });

    on('run:ended', (result) => this.handleRunEnded(result));
    on('game:paused', () => this.handleGamePaused());
    on('game:resumed', () => this.handleGameResumed());
  }

  bindTouchControls() {
    const buttons = [...this.doc.querySelectorAll('[data-touch-action]')];
    for (const button of buttons) {
      const action = button.dataset.touchAction;
      const press = (event) => {
        if (this.screenState.current !== SCREENS.GAME || this.game.state !== 'playing') return;
        event.preventDefault();
        try {
          button.setPointerCapture?.(event.pointerId);
        } catch {
          // Pointer capture is an enhancement; releasing on pointerup still works.
        }
        button.classList.add('is-pressed');
        this.input.setAction(action, true);
      };
      const release = (event) => {
        event?.preventDefault?.();
        button.classList.remove('is-pressed');
        this.input.setAction(action, false);
      };
      const stopMenu = (event) => event.preventDefault();
      this.listen(button, 'pointerdown', press);
      this.listen(button, 'pointerup', release);
      this.listen(button, 'pointercancel', release);
      this.listen(button, 'pointerleave', release);
      this.listen(button, 'lostpointercapture', release);
      this.listen(button, 'contextmenu', stopMenu);
      this.touchButtons = this.touchButtons ?? [];
      this.touchButtons.push({ button, action });
    }
  }

  releaseTouchButtons() {
    if (!this.touchButtons) return;
    for (const { button, action } of this.touchButtons) {
      button.classList.remove('is-pressed');
      this.input.setAction(action, false);
    }
  }

  // ---------------------------------------------------------------------------
  // Global hotkeys, audio gesture, mute
  // ---------------------------------------------------------------------------
  handleGlobalKeyDown = (event) => {
    if (this.destroyed) return;

    if (event.code === 'KeyM') {
      if (!event.repeat) this.toggleMute();
      return;
    }
    if (event.repeat) return;

    if (this.modalOpen) {
      if (event.code === 'Escape') {
        event.preventDefault();
        this.closeControls();
      }
      return;
    }

    if (event.code === 'Escape' && this.screenState.current === SCREENS.SELECT) {
      event.preventDefault();
      this.audio.play('uiBack');
      this.returnToTitle();
      return;
    }

    if (event.code === 'Escape' || event.code === 'KeyP') {
      if (this.screenState.current !== SCREENS.GAME) return;
      if (this.game.state === 'paused') {
        event.preventDefault();
        this.resumeGame();
      }
      // While playing, Input + Game own the pause hotkey; ignoring it here
      // prevents toggling twice for one key press.
    }

    // Toggle developer diagnostic panel with Backtick (`)
    if (event.code === 'Backquote' && this.errorHandler?.devMode) {
      event.preventDefault();
      this.errorPanel?.toggle();
    }
  };

  handleFirstGesture = () => {
    if (this.destroyed) return;
    if (this.audio.unlocked && this.audio.ctx?.state === 'running') return;
    this.audio
      .unlock()
      .then((ok) => {
        if (this.destroyed || !ok) return;
        this.syncMuteButtons();
        const screen = this.screenState.current;
        if (screen === SCREENS.RESULT || screen === SCREENS.LOADING) return;
        if (screen === SCREENS.TITLE || screen === SCREENS.SELECT) {
          this.audio.setTheme('title');
        }
        this.ensureMusic(this.audio.theme);
      })
      .catch(() => {
        // Audio is optional; gameplay continues silently if Web Audio is unavailable.
      });
  };

  /**
   * Starts the adaptive music if audio has already been unlocked by a user
   * gesture. Never creates an AudioContext outside a gesture.
   */
  ensureMusic(theme = null) {
    const screen = this.screenState.current;
    if (this.destroyed || screen === SCREENS.RESULT || screen === SCREENS.LOADING) return;
    if (!this.audio.unlocked) return;
    if (!this.audio.musicTimer) this.audio.startMusic(theme ?? this.audio.theme);
  }

  toggleMute() {
    const muted = this.audio.toggleMuted();
    this.syncMuteButtons();
    return muted;
  }

  syncMuteButtons() {
    const muted = Boolean(this.audio.muted);
    for (const id of ['title-mute', 'hud-mute']) {
      const button = this.el[id];
      button.setAttribute('aria-pressed', muted ? 'true' : 'false');
      button.setAttribute('aria-label', muted ? 'Unmute audio' : 'Mute audio');
      button.title = muted ? 'Unmute audio (M)' : 'Mute audio (M)';
      button.classList.toggle('is-muted', muted);
    }
  }

  // ---------------------------------------------------------------------------
  // Screen flow
  // ---------------------------------------------------------------------------
  applyScreen(screen) {
    const el = this.el;
    el['app'].dataset.screen = screen;
    el['boot-screen'].hidden = screen !== SCREENS.LOADING;
    el['title-screen'].hidden = screen !== SCREENS.TITLE;
    el['select-screen'].hidden = screen !== SCREENS.SELECT;
    el['instructions-screen'].hidden = screen !== SCREENS.INSTRUCTIONS;
    el['intro-screen'].hidden = screen !== SCREENS.INTRODUCTION;
    el['hud'].hidden = screen !== SCREENS.GAME;
    el['result-screen'].hidden = screen !== SCREENS.RESULT;
    const paused = screen === SCREENS.GAME && this.game.state === 'paused';
    el['pause-screen'].hidden = !paused;
    this.syncTouchControls();
  }

  onScreenChanged(next, previous) {
    this.applyScreen(next);

    if (next === SCREENS.TITLE) {
      if (previous && previous !== SCREENS.LOADING) this.focusSoon(this.el['start-game']);
      this.audio.setTheme('title');
      this.ensureMusic('title');
      return;
    }

    if (next === SCREENS.SELECT) {
      this.selectHero(this.selectedHero, { focus: true, silent: true });
      this.audio.setTheme('title');
      this.ensureMusic('title');
      return;
    }

    if (next === SCREENS.INTRODUCTION) {
      this.blurFocus();
      this.showCurrentIntro();
      return;
    }

    if (next === SCREENS.GAME) {
      this.blurFocus();
      this.syncOverlays();
      return;
    }

    if (next === SCREENS.INSTRUCTIONS) {
      this.focusSoon(this.el['instructions-back']);
      return;
    }

    if (next === SCREENS.RESULT) {
      this.focusSoon(this.el['result-replay']);
    }
  }

  syncPauseOverlay(show) {
    const shouldShow = Boolean(show) && this.screenState.current === SCREENS.GAME && this.game.state === 'paused';
    this.el['pause-screen'].hidden = !shouldShow;
    if (shouldShow) this.updatePauseSummary();
  }

  syncOverlays() {
    if (this.screenState.current === SCREENS.GAME) {
      this.syncPauseOverlay(this.game.state === 'paused');
    }
    this.syncTouchControls();
  }

  syncTouchControls() {
    const show = this.touchCapable
      && this.screenState.current === SCREENS.GAME
      && this.game.state === 'playing';
    this.el['touch-controls'].hidden = !show;
    if (!show) this.releaseTouchButtons();
  }

  updatePauseSummary() {
    const game = this.game;
    const player = game.player;
    if (!player) {
      this.el['pause-summary'].textContent = '';
      return;
    }
    const encounter = game.currentEncounter;
    const number = (game.encounterManager?.index ?? 0) + 1;
    this.el['pause-summary'].textContent =
      `${player.character.name} · Encounter ${number} of ${ENCOUNTER_COUNT}` +
      `${encounter ? ` (${encounter.title})` : ''} · ${formatTime(game.timer)} remaining · ` +
      `HP ${Math.ceil(player.hp)}/${player.maxHp} · Adaptation ${player.adaptationPoints}/5`;
  }

  goToSelect() {
    this.closeControls({ restoreFocus: false, silent: true });
    const screen = this.screenState.current;
    if (screen === SCREENS.GAME || screen === SCREENS.RESULT) {
      this.game.quitToTitle();
      this.hud.resetRun();
      this.presentation.clear();
      this.particles.clear();
    }
    this.audio.setTheme('title');
    const changed = this.screenState.set(SCREENS.SELECT);
    if (!changed) {
      this.applyScreen(SCREENS.SELECT);
      this.selectHero(this.selectedHero, { focus: true, silent: true });
      this.ensureMusic('title');
    }
  }

  returnToTitle() {
    this.quitToTitle();
  }

  quitToTitle() {
    this.closeControls({ restoreFocus: false, silent: true });
    if (this.screenState.current === SCREENS.TITLE) return;
    this.game.quitToTitle();
    this.hud.resetRun();
    this.presentation.clear();
    this.particles.clear();
    this.audio.setTheme('title');
    const changed = this.screenState.set(SCREENS.TITLE);
    if (!changed) {
      this.applyScreen(SCREENS.TITLE);
      this.ensureMusic('title');
    }
  }

  startRunSafe(characterId, options) {
    try {
      return this.startRun(characterId, options);
    } catch (error) {
      this.showFatalError(error);
      return false;
    }
  }

  startRun(characterId = this.selectedHero, options = {}) {
    const id = characterId ?? this.selectedHero;
    const character = getCharacter(id);
    if (!this.model) throw new Error('The local MLP model has not finished loading yet');
    const startAt = Number.isInteger(options?.startAt) ? options.startAt : 0;

    this.closeControls({ restoreFocus: false, silent: true });
    this.selectedHero = character.id;
    persistHero(character.id);

    // Build introduction queue: hero intro first, then villain intros before each encounter (Feature 2)
    this.introQueue = [];
    this.introQueue.push({ type: 'hero', data: getHeroIntro(character.id) });
    for (let i = startAt; i < ENCOUNTER_COUNT; i += 1) {
      const encounter = ENCOUNTERS[i];
      this.introQueue.push({ type: 'villain', data: getVillainIntro(encounter.id), encounterIndex: i });
    }
    this.currentIntro = null;
    this.introSkipRequested = false;
    this.pendingStartAt = startAt;

    // Show hero introduction first; game starts after intro completes
    this.screenState.set(SCREENS.INTRODUCTION);
    this.showCurrentIntro();

    return true;
  }

  /** Called when the hero/villain intro is complete; starts the actual game run. */
  beginGameRun() {
    const startAt = this.pendingStartAt ?? 0;
    this.pendingStartAt = null;

    this.game.startRun(this.selectedHero, { startAt });
    this.renderer.resetCamera();
    // If a previous runtime fault ever stopped the frame loop, starting a run
    // must revive it so the fresh session is interactive immediately.
    if (this.loop && !this.loop.isRunning && !this.destroyed) {
      this.loop.start();
    }

    const changed = this.screenState.set(SCREENS.GAME);
    if (!changed) {
      this.applyScreen(SCREENS.GAME);
      this.blurFocus();
      this.syncOverlays();
    }
    this.ensureMusic();
    this.hud.update(this.game);
    return true;
  }

  // ---------------------------------------------------------------------------
  // Introduction screens (Feature 2)
  // ---------------------------------------------------------------------------
  showCurrentIntro() {
    const intro = this.introQueue[0];
    if (!intro) {
      // No more intros; if we're mid-run, continue the transition; otherwise start the game
      if (this.game.state === 'playing' || this.game.state === 'paused') {
        // Continue the pending transition to the next encounter
        this.game.proceedWithTransition();
        this.screenState.set(SCREENS.GAME);
        this.hud.update(this.game);
      } else {
        this.beginGameRun();
      }
      return;
    }
    // If this is a villain intro but the game hasn't started yet (first encounter),
    // skip to game start; the villain intro will show during the first transition.
    if (!this.game.player && intro.type === 'villain') {
      this.beginGameRun();
      return;
    }
    this.currentIntro = intro;
    this.introSkipRequested = false;

    const el = this.el;
    const isHero = intro.type === 'hero';
    const data = intro.data;

    // Populate intro screen
    this.setText(el['intro-title'], isHero ? 'Hero Introduction' : 'Villain Introduction');
    this.setText(el['intro-char-name'], data.name);
    this.setText(el['intro-char-alias'], data.title || data.alias || '');
    el['intro-portrait-img'].src = data.emblem || '';
    el['intro-portrait-img'].alt = data.name;
    this.setText(el['intro-story-bg'], data.background);
    this.setText(el['intro-story-threat'], data.threat);
    this.setText(el['intro-dialogue'], data.dialogue);

    // Disable continue briefly, then enable (so player reads at least a moment)
    const continueBtn = el['intro-continue'];
    continueBtn.disabled = true;
    continueBtn.textContent = 'Continue to Battle';
    setTimeout(() => {
      continueBtn.disabled = false;
    }, 1500);

    this.focusElement(el['intro-skip']);
  }

  skipIntro() {
    this.introSkipRequested = true;
    this.advanceIntro();
  }

  continueIntro() {
    this.advanceIntro();
  }

  advanceIntro() {
    this.introQueue.shift();
    const el = this.el;
    el['intro-continue'].disabled = true;
    this.showCurrentIntro();
  }

  pauseFromUi() {
    if (this.screenState.current === SCREENS.GAME && this.game.state === 'playing') {
      this.game.pause();
    }
  }

  resumeGame() {
    if (this.game.state !== 'paused') return false;
    const resumed = this.game.resume();
    if (resumed) this.audio.play('uiConfirm');
    return resumed;
  }

  handleGamePaused() {
    if (this.screenState.current !== SCREENS.GAME) return;
    this.syncPauseOverlay(true);
    this.syncTouchControls();
    this.blurFocus();
    this.focusElement(this.el['resume-game']);
  }

  handleGameResumed() {
    this.syncPauseOverlay(false);
    this.blurFocus();
    this.syncTouchControls();
  }

  handleRunEnded(result) {
    renderResultView({
      doc: this.doc,
      elements: {
        resultScreen: this.el['result-screen'],
        kicker: this.el['result-kicker'],
        title: this.el['result-title'],
        subtitle: this.el['result-subtitle'],
        stats: this.el['result-stats'],
        aiSection: this.el['result-ai-section'],
        ai: this.el['result-ai'],
      },
      result,
      hero: getCharacter(result.characterId ?? this.selectedHero),
      model: this.model,
    });
    this.audio.stopMusic();
    this.audio.play(result.victory ? 'victory' : 'defeat');
    const changed = this.screenState.set(SCREENS.RESULT);
    if (!changed) this.applyScreen(SCREENS.RESULT);
    this.syncTouchControls();
  }

  // ---------------------------------------------------------------------------
  // Controls modal
  // ---------------------------------------------------------------------------
  openControls() {
    if (this.modalOpen) return;
    this.modalOpen = true;
    const active = this.doc.activeElement;
    this.modalReturnFocus = active && typeof active.focus === 'function' && active !== this.doc.body
      ? active
      : null;
    const modal = this.el['controls-modal'];
    modal.hidden = false;
    modal.classList.add('is-open');
    this.audio.play('uiConfirm');
    this.focusElement(this.el['controls-close']);
  }

  closeControls({ restoreFocus = true, silent = false } = {}) {
    if (!this.modalOpen) return;
    this.modalOpen = false;
    const modal = this.el['controls-modal'];
    modal.hidden = true;
    modal.classList.remove('is-open');
    if (!silent) this.audio.play('uiBack');

    const previous = this.modalReturnFocus;
    this.modalReturnFocus = null;
    if (!restoreFocus) return;
    const canRestore = previous
      && previous.isConnected
      && previous.getClientRects().length > 0
      && !previous.disabled;
    if (canRestore) {
      this.focusElement(previous);
    } else if (this.screenState.current === SCREENS.GAME && this.game.state === 'paused') {
      this.focusElement(this.el['resume-game']);
    } else if (this.screenState.current === SCREENS.TITLE) {
      this.focusElement(this.el['start-game']);
    }
  }

  // ---------------------------------------------------------------------------
  // Per-frame loop
  // ---------------------------------------------------------------------------
  updateTimeWarnings() {
    const game = this.game;
    if (game.state !== 'playing') return;
    const whole = Math.ceil(game.timer - 1e-9);
    if (whole === this.lastTimerWhole) return;
    const previous = this.lastTimerWhole;
    this.lastTimerWhole = whole;
    if (!this.warned30 && game.timer <= 30) {
      this.warned30 = true;
      this.hud.toast('30 seconds remaining!', { tone: 'warning', duration: 2600, priority: true });
    }
    if (!this.warned10 && game.timer <= 10) {
      this.warned10 = true;
      this.hud.toast('10 seconds remaining — finish the fight!', { tone: 'danger', duration: 2600, priority: true });
    }
    if (game.timer <= 10 && game.timer > 0 && whole < previous) {
      this.audio.play('tick');
    }
  }

  update = (step) => {
    if (this.destroyed || this.screenState.current !== SCREENS.GAME) return;
    this.game.step(step);
    if (this.game.state === 'playing') {
      this.presentation.update(step);
      this.particles.update(step);
      this.updateTimeWarnings();

      // Automatic error detection and recovery (Feature: Automatic Error Detection)
      try {
        this.errorHandler?.recoverAll(this.game);
      } catch {
        // Error recovery must never crash the game loop
      }
    }
  };

  render = (frame = {}) => {
    if (this.destroyed) return;
    const delta = clamp(Number(frame?.delta) || 0, 0, 0.05);
    const screen = this.screenState.current;
    if ((screen === SCREENS.GAME || screen === SCREENS.RESULT) && this.game.player) {
      this.renderer.render(this.game, this.particles, delta);
      if (screen === SCREENS.GAME) this.hud.update(this.game);
      return;
    }
    this.renderer.renderAttract(this.attractTheme, delta);
  };

  // ---------------------------------------------------------------------------
  // Debug / test hook (only attached when ?debug=1 by main.js)
  // ---------------------------------------------------------------------------
  createDebugApi() {
    return {
      getState: () => this.getDebugState(),
      startRun: (characterId = this.selectedHero, options = {}) => this.startRun(characterId, options),
      step: (seconds) => this.debugStep(seconds),
      forceClearEncounter: () => this.forceClearEncounter(),
      setPlayerX: (x) => this.setPlayerX(x),
      getModelInfo: () => this.getModelInfo(),
      get model() {
        return this.getModelInfo();
      },
    };
  }

  debugStep(seconds) {
    const total = clamp(Number(seconds) || 0, 0, 600);
    let remaining = total;
    let steps = 0;
    while (remaining > 1e-9 && steps < 40000) {
      if (this.game.state !== 'playing') break;
      const stepDt = Math.min(FIXED_STEP_SECONDS, remaining);
      this.game.step(stepDt);
      if (this.game.state === 'playing') {
        this.presentation.update(stepDt);
        this.particles.update(stepDt);
        this.updateTimeWarnings();
      }
      remaining -= stepDt;
      steps += 1;
    }
    if (this.game.player) this.hud.update(this.game);
    return {
      steps,
      screen: this.screenState.current,
      gameState: this.game.state,
      timer: this.game.timer,
      elapsed: this.game.elapsed,
    };
  }

  /** Debug-only navigation helper; bypasses Doom's AI gate on purpose. */
  forceClearEncounter() {
    if (this.screenState.current !== SCREENS.GAME || this.game.state !== 'playing') return false;
    if (this.game.transitioning) return false;
    if (!this.game.enemies.some((enemy) => enemy.alive)) return false;
    for (const enemy of this.game.enemies) {
      enemy.hp = 0;
      enemy.alive = false;
      enemy.state = 'dead';
      enemy.currentAttack = null;
    }
    this.game.step(FIXED_STEP_SECONDS);
    if (this.game.state === 'playing') {
      this.presentation.update(FIXED_STEP_SECONDS);
      this.particles.update(FIXED_STEP_SECONDS);
      this.updateTimeWarnings();
    }
    this.hud.update(this.game);
    return true;
  }

  setPlayerX(x) {
    const value = Number(x);
    const player = this.game.player;
    if (!Number.isFinite(value) || !player) return null;
    const half = player.width * 0.5;
    const clamped = clamp(value, ARENA_LEFT + half, ARENA_RIGHT - half);
    player.x = clamped;
    player.vx = 0;
    return clamped;
  }

  getModelInfo() {
    const model = this.model;
    return {
      loaded: Boolean(model),
      bootStatus: this.bootStatus,
      bootError: this.bootError,
      architecture: model ? [...model.architecture] : null,
      featureNames: model ? [...model.featureNames] : null,
      actionNames: model ? [...model.actionNames] : null,
      training: model?.training ? { ...model.training } : null,
      format: model?.document?.format ?? null,
      version: model?.document?.version ?? null,
      hiddenActivation: model?.document?.hiddenActivation ?? null,
      outputActivation: model?.document?.outputActivation ?? null,
    };
  }

  getDebugState() {
    const game = this.game;
    const player = game.player;
    const ai = game.ai;
    const decision = ai?.lastDecision ?? null;
    const result = game.result;
    return {
      screen: this.screenState.current,
      gameState: game.state,
      characterId: game.selectedCharacter?.id ?? null,
      selectedHero: this.selectedHero,
      timer: game.timer,
      elapsed: game.elapsed,
      stage: {
        index: game.encounterManager?.index ?? -1,
        id: game.currentEncounter?.id ?? null,
        title: game.currentEncounter?.title ?? null,
        number: game.currentEncounter?.number ?? null,
        isDoom: Boolean(game.currentEncounter?.isDoom),
        transitioning: game.transitioning,
        transitionTimer: game.transitionTimer,
        cleared: [...game.clearedEncounterIds],
      },
      player: player
        ? {
            x: player.x,
            y: player.y,
            hp: player.hp,
            maxHp: player.maxHp,
            energy: player.energy,
            adaptationPoints: player.adaptationPoints,
            alive: player.alive,
            grounded: player.grounded,
            facing: player.facing,
            blocking: player.isBlocking(),
            dodging: player.isDodging(),
            attacking: player.attack !== null,
            stats: { ...player.stats },
            counterStats: { ...player.counterStats },
          }
        : null,
      enemies: game.enemies.map((enemy) => ({
        id: enemy.id,
        kind: enemy.kind,
        name: enemy.name,
        hp: enemy.hp,
        maxHp: enemy.maxHp,
        alive: enemy.alive,
        state: enemy.state,
        x: enemy.x,
        y: enemy.y,
        isBoss: Boolean(enemy.boss),
        shieldActive: enemy.shieldActive ?? null,
        vulnerabilityTimer: enemy.vulnerabilityTimer ?? null,
        breakCount: enemy.breakCount ?? null,
      })),
      companion: game.companion
        ? {
            x: game.companion.x,
            y: game.companion.y,
            action: game.companion.action,
            lastAction: game.companion.lastAction,
          }
        : null,
      ai: ai
        ? {
            energy: ai.energy,
            cooldown: ai.cooldown,
            currentAction: ai.currentAction,
            defending: ai.isDefending(),
            evading: ai.isEvading(),
            comboArmed: ai.isComboArmed(),
            comboArmTimer: ai.comboArmTimer,
            stats: { ...ai.stats },
            lastDecision: decision
              ? {
                  action: decision.action,
                  valid: decision.valid,
                  reason: decision.reason,
                  confidence: decision.confidence,
                  probabilities: [...decision.probabilities],
                  features: [...decision.features],
                }
              : null,
          }
        : null,
      result: result
        ? {
            ...result,
            playerStats: { ...result.playerStats },
            aiStats: result.aiStats ? { ...result.aiStats } : null,
          }
        : null,
      banner: {
        visible: !this.hud.el.banner.hidden && this.hud.el.banner.classList.contains('is-visible'),
        kicker: this.hud.el['banner-kicker'].textContent,
        title: this.hud.el['banner-title'].textContent,
      },
      pauseVisible: !this.el['pause-screen'].hidden,
      controlsOpen: this.modalOpen,
      touchVisible: !this.el['touch-controls'].hidden,
      muted: this.audio.muted,
      audioUnlocked: this.audio.unlocked,
      modelLoaded: Boolean(this.model),
      bootStatus: this.bootStatus,
      bootError: this.bootError,
    };
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.bootLoading = false;
    this.loop?.stop();
    this.presentation.unbind();
    this.hud.destroy();
    this.audio.stopMusic();
    this.input.destroy();
    this.renderer.destroy();
    this.errorHandler?.detachGlobalHandlers();
    this.errorPanel?.destroy();
    for (const [type, handler] of this.eventBindings) this.events.off(type, handler);
    this.eventBindings.length = 0;
    for (const [target, type, handler, options] of this.domBindings) {
      target.removeEventListener(type, handler, options);
    }
    this.domBindings.length = 0;
  }
}
