import {
  ADAPTATION_MAX_POINTS,
  DOOM_VULNERABILITY_DURATION,
  ENCOUNTER_COUNT,
  MATCH_DURATION,
} from '../core/constants.js';
import { ACTIONS, FEATURE_NAMES } from '../ai/features.js';
import { ADAPTATION_PERKS } from '../systems/AdaptationSystem.js';
import { actionMeta, formatTime, toPercent } from '../utils/ui.js';

const FEATURE_SHORT_LABELS = Object.freeze({
  shield_active: 'shield',
  vulnerability_remaining: 'vuln',
  player_health: 'your HP',
  player_attacking: 'atk',
  player_near_doom: 'near',
  companion_energy: 'A.R.C. EN',
  companion_ready: 'ready',
  doom_health: 'doom HP',
  doom_charging_attack: 'windup',
  incoming_projectile_threat: 'threat',
  teammate_combo_opportunity: 'combo',
  time_remaining: 'time',
});

const INVALID_REASON_TEXT = Object.freeze({
  energy: 'recharging energy',
  cooldown: 'cooldown',
  'shield-active': 'shield still up',
  'no-vulnerability': 'no vulnerability window',
  'shield-inactive': 'shield already down',
  'player-too-far': 'waiting for you to get close',
  'combo-already-armed': 'combo already armed',
});

const TONE_CLASSES = ['is-gold', 'is-cyan', 'is-danger', 'is-warning', 'is-violet', 'is-success'];

function pctText(value) {
  return `${Math.round(Math.max(0, Math.min(1, Number(value) || 0)) * 100)}%`;
}

/**
 * DOM heads-up display. Reads Game state once per frame and only touches the
 * DOM when a displayed value actually changes. All gameplay truth stays in
 * Game/AI/A.R.C.; the HUD is write-only presentation.
 */
export class Hud {
  constructor(doc = document) {
    this.doc = doc;
    this.el = {};
    this.textCache = new WeakMap();
    this.widthCache = new WeakMap();
    this.displayCache = new WeakMap();
    this.bannerTimer = null;
    this.bannerHideTimer = null;
    this.toastTimers = new Map();
    this.toastEntries = [];
    this.roster = new Map();
    this.lastEncounterId = null;
    this.probRows = new Map();
    this.featureCells = new Map();

    this.cacheElements();
    this.buildProbabilityRows();
    this.buildFeatureCells();
    this.resetAdaptationPips();
  }

  require(id) {
    const node = this.doc.getElementById(id);
    if (!node) throw new Error(`Required HUD element is missing: #${id}`);
    return node;
  }

  cacheElements() {
    const ids = [
      'hud', 'hud-hero-emblem', 'hud-hero-name', 'hud-hero-alias',
      'hud-hp-bar', 'hud-hp-fill', 'hud-hp-text', 'hud-energy-bar', 'hud-energy-fill',
      'hud-energy-text', 'hud-adapt-pips', 'hud-adapt-perks', 'hud-stage-label',
      'hud-stage-dots', 'hud-timer-value', 'hud-timer-fill', 'hud-stage-kicker',
      'hud-encounter-title', 'hud-encounter-subtitle', 'hud-encounter-hint', 'hud-enemy-list',
      'ai-panel', 'ai-arch', 'ai-decision-badge', 'ai-shield-state', 'ai-vuln-track',
      'ai-vuln-fill', 'ai-vuln-text', 'ai-energy-text', 'ai-energy-fill', 'ai-mode-defend',
      'ai-mode-evade', 'ai-mode-combo', 'ai-mode-ready', 'ai-decision-desc', 'ai-probs',
      'ai-features', 'ai-stats', 'ai-combo-timer', 'banner', 'banner-kicker', 'banner-title',
      'banner-subtitle', 'banner-hint', 'toasts',
    ];
    for (const id of ids) this.el[id] = this.require(id);
    this.pips = [...this.el['hud-adapt-pips'].querySelectorAll('span')];
    this.stageDots = [...this.el['hud-stage-dots'].querySelectorAll('span')];
  }

  buildProbabilityRows() {
    const list = this.el['ai-probs'];
    list.textContent = '';
    for (const action of ACTIONS) {
      const meta = actionMeta(action);
      const li = this.doc.createElement('li');
      li.className = 'prob-row';
      li.dataset.action = action;
      li.style.setProperty('--tone', meta.tone);

      const label = this.doc.createElement('span');
      label.className = 'prob-row__label';
      label.textContent = meta.label;

      const track = this.doc.createElement('span');
      track.className = 'prob-row__track';
      const fill = this.doc.createElement('span');
      fill.className = 'prob-row__fill';
      track.appendChild(fill);

      const pct = this.doc.createElement('span');
      pct.className = 'prob-row__pct';
      pct.textContent = '0%';

      li.append(label, track, pct);
      list.appendChild(li);
      this.probRows.set(action, { root: li, fill, pct });
    }
  }

  buildFeatureCells() {
    const wrap = this.el['ai-features'];
    wrap.textContent = '';
    for (const name of FEATURE_NAMES) {
      const cell = this.doc.createElement('span');
      cell.className = 'feature-cell';
      cell.dataset.feature = name;
      cell.title = name;
      const label = this.doc.createElement('span');
      label.className = 'feature-cell__label';
      label.textContent = FEATURE_SHORT_LABELS[name] ?? name;
      const value = this.doc.createElement('strong');
      value.className = 'feature-cell__value';
      value.textContent = '0.00';
      cell.append(label, value);
      wrap.appendChild(cell);
      this.featureCells.set(name, { root: cell, value });
    }
  }

  resetAdaptationPips() {
    for (const pip of this.pips) pip.classList.remove('is-active');
    this.el['hud-adapt-pips'].setAttribute('aria-label', `0 of ${ADAPTATION_MAX_POINTS} Adaptation Points`);
  }

  // ---------------------------------------------------------------------------
  // Cached DOM helpers
  // ---------------------------------------------------------------------------
  setText(node, text) {
    const value = String(text);
    if (this.textCache.get(node) === value) return;
    this.textCache.set(node, value);
    node.textContent = value;
  }

  setWidth(node, percent) {
    const value = `${Math.max(0, Math.min(100, Number(percent) || 0)).toFixed(1)}%`;
    if (this.widthCache.get(node) === value) return;
    this.widthCache.set(node, value);
    node.style.width = value;
  }

  setDisplay(node, shouldShow) {
    const show = Boolean(shouldShow);
    if (this.displayCache.get(node) === show && node.hidden === !show) return;
    this.displayCache.set(node, show);
    node.hidden = !show;
  }

  setAttr(node, name, value) {
    const str = String(value);
    if (node.getAttribute(name) !== str) node.setAttribute(name, str);
  }

  setClass(node, className, on) {
    if (node.classList.contains(className) !== Boolean(on)) node.classList.toggle(className, Boolean(on));
  }

  // ---------------------------------------------------------------------------
  // Lifecycle
  // ---------------------------------------------------------------------------
  resetRun() {
    this.clearTransient();
    this.roster.clear();
    this.el['hud-enemy-list'].textContent = '';
    this.lastEncounterId = null;
    this.lastAdaptationPoints = null;
    this.lastDotsKey = null;
    this.resetAdaptationPips();
    this.setText(this.el['ai-decision-desc'], 'Awaiting the first battlefield read…');
    this.setText(this.el['ai-stats'], 'Decisions 0 · Actions 0 · Invalid 0');
    for (const row of this.probRows.values()) {
      this.setWidth(row.fill, 0);
      this.setText(row.pct, '0%');
      row.root.classList.remove('is-top');
      row.root.dataset.prob = '0.000';
    }
    for (const cell of this.featureCells.values()) {
      this.setText(cell.value, '0.00');
    }
    this.setAttr(this.el['ai-panel'], 'data-action', 'STANDBY');
    this.setDisplay(this.el['ai-panel'], false);
    this.hideBanner();
  }

  clearTransient() {
    if (this.bannerTimer) clearTimeout(this.bannerTimer);
    if (this.bannerHideTimer) clearTimeout(this.bannerHideTimer);
    this.bannerTimer = null;
    this.bannerHideTimer = null;
    this.hideBanner();
    for (const entry of this.toastEntries) {
      if (entry.timer) clearTimeout(entry.timer);
      entry.el.remove();
    }
    this.toastEntries.length = 0;
  }

  destroy() {
    this.clearTransient();
  }

  // ---------------------------------------------------------------------------
  // Banners and toasts
  // ---------------------------------------------------------------------------
  showBanner({ kicker = '', title = '', subtitle = '', hint = '', tone = 'stage', duration = 2600 }) {
    const banner = this.el.banner;
    if (this.bannerTimer) clearTimeout(this.bannerTimer);
    if (this.bannerHideTimer) clearTimeout(this.bannerHideTimer);
    this.bannerHideTimer = null;

    this.setText(this.el['banner-kicker'], kicker);
    this.setText(this.el['banner-title'], title);
    this.setText(this.el['banner-subtitle'], subtitle);
    this.setText(this.el['banner-hint'], hint);
    this.setDisplay(this.el['banner-subtitle'], Boolean(subtitle));
    this.setDisplay(this.el['banner-hint'], Boolean(hint));
    this.setDisplay(this.el['banner-kicker'], Boolean(kicker));

    banner.classList.remove('is-visible', 'is-stage', 'is-doom', 'is-clear', 'is-danger');
    banner.classList.add(`is-${tone}`);
    banner.hidden = false;
    banner.dataset.tone = tone;
    // Restart the entry animation on rapid banners.
    void banner.offsetWidth;
    banner.classList.add('is-visible');

    this.bannerTimer = setTimeout(() => {
      this.bannerTimer = null;
      banner.classList.remove('is-visible');
      this.bannerHideTimer = setTimeout(() => {
        banner.hidden = true;
        this.bannerHideTimer = null;
      }, 280);
    }, Math.max(500, duration));
  }

  hideBanner() {
    const banner = this.el.banner;
    banner.classList.remove('is-visible');
    banner.hidden = true;
  }

  toast(message, { tone = 'cyan', duration = 2400, priority = false } = {}) {
    const stack = this.el.toasts;
    const text = String(message);
    if (priority) {
      for (const entry of [...this.toastEntries]) this.removeToast(entry, true);
    }
    const existing = this.toastEntries.find((entry) => entry.message === text);
    if (existing) {
      if (existing.timer) clearTimeout(existing.timer);
      existing.deadline = Date.now() + duration;
      existing.timer = setTimeout(() => this.removeToast(existing), duration);
      return existing.el;
    }
    while (this.toastEntries.length >= 4) {
      this.removeToast(this.toastEntries[0], true);
    }

    const el = this.doc.createElement('div');
    el.className = `toast toast--${tone}`;
    el.setAttribute('role', 'status');
    const dot = this.doc.createElement('span');
    dot.className = 'toast__dot';
    dot.setAttribute('aria-hidden', 'true');
    const copy = this.doc.createElement('span');
    copy.className = 'toast__text';
    copy.textContent = text;
    el.append(dot, copy);
    stack.appendChild(el);

    const entry = { el, message: text, timer: null };
    entry.timer = setTimeout(() => this.removeToast(entry), duration);
    this.toastEntries.push(entry);
    return el;
  }

  removeToast(entry, immediate = false) {
    const index = this.toastEntries.indexOf(entry);
    if (index >= 0) this.toastEntries.splice(index, 1);
    if (entry.timer) clearTimeout(entry.timer);
    entry.timer = null;
    if (immediate) {
      entry.el.remove();
      return;
    }
    entry.el.classList.add('is-leaving');
    setTimeout(() => entry.el.remove(), 240);
  }

  // ---------------------------------------------------------------------------
  // Roster
  // ---------------------------------------------------------------------------
  setRoster(enemies = []) {
    const list = this.el['hud-enemy-list'];
    list.textContent = '';
    this.roster.clear();
    for (const enemy of enemies) {
      const li = this.doc.createElement('li');
      li.className = `enemy-row${enemy.boss ? ' is-boss' : ''}`;
      li.dataset.enemyKind = enemy.kind;

      const head = this.doc.createElement('div');
      head.className = 'enemy-row__head';
      const name = this.doc.createElement('span');
      name.className = 'enemy-row__name';
      name.textContent = enemy.displayName ?? enemy.name;
      if (enemy.boss) {
        const tag = this.doc.createElement('span');
        tag.className = 'enemy-row__tag';
        tag.textContent = enemy.kind === 'doctor-doom' ? 'FINAL BOSS' : 'BOSS';
        name.appendChild(tag);
      }
      const state = this.doc.createElement('span');
      state.className = 'enemy-row__state';
      state.textContent = '';
      head.append(name, state);

      const track = this.doc.createElement('div');
      track.className = 'enemy-row__track';
      track.setAttribute('role', 'progressbar');
      track.setAttribute('aria-label', `${enemy.displayName ?? enemy.name} health`);
      track.setAttribute('aria-valuemin', '0');
      track.setAttribute('aria-valuemax', String(enemy.maxHp));
      track.setAttribute('aria-valuenow', String(Math.ceil(enemy.hp)));
      const fill = this.doc.createElement('div');
      fill.className = 'enemy-row__fill';
      track.appendChild(fill);

      li.append(head, track);
      list.appendChild(li);
      this.roster.set(enemy.id, { root: li, fill, track, state, enemy });
    }
  }

  updateRoster(enemies) {
    for (const enemy of enemies) {
      const row = this.roster.get(enemy.id);
      if (!row) continue;
      const hp = Math.max(0, enemy.hp);
      this.setWidth(row.fill, toPercent(hp, enemy.maxHp));
      this.setAttr(row.track, 'aria-valuenow', String(Math.ceil(hp)));
      this.setClass(row.root, 'is-dead', !enemy.alive || hp <= 0);
      this.setClass(row.root, 'is-warning', enemy.hp / enemy.maxHp <= 0.3 && enemy.alive);
      let stateText = '';
      if (!enemy.alive || hp <= 0) stateText = 'DOWN';
      else if (enemy.kind === 'doctor-doom') stateText = enemy.shieldActive ? 'SHIELDED' : `OPEN ${Math.max(0, enemy.vulnerabilityTimer).toFixed(1)}s`;
      else if (enemy.state === 'windup') stateText = 'WIND-UP';
      else if (enemy.state === 'stagger') stateText = 'STAGGERED';
      else if (enemy.state === 'recover') stateText = 'RECOVER';
      else stateText = `${Math.ceil(hp)} HP`;
      this.setText(row.state, stateText);
      this.setClass(row.root, 'is-vulnerable', enemy.kind === 'doctor-doom' && enemy.vulnerable);
    }
  }

  // ---------------------------------------------------------------------------
  // Per-frame update
  // ---------------------------------------------------------------------------
  update(game) {
    if (!game?.player) return;
    const player = game.player;
    const character = player.character;

    this.updateHero(game, player, character);
    this.updateTimer(game);
    this.updateEncounter(game);
    this.updateRoster(game.enemies);
    this.updateAiPanel(game);
  }

  updateHero(game, player, character) {
    const emblemFile = `./assets/emblem-${character.id}.svg`;
    if (this.el['hud-hero-emblem'].dataset.character !== character.id) {
      this.el['hud-hero-emblem'].dataset.character = character.id;
      this.el['hud-hero-emblem'].src = emblemFile;
      this.el['hud-hero-emblem'].alt = `${character.name} emblem`;
      this.setText(this.el['hud-hero-name'], character.name);
      this.setText(this.el['hud-hero-alias'], character.alias);
    }

    const hp = Math.max(0, player.hp);
    const hpPct = toPercent(hp, player.maxHp);
    this.setWidth(this.el['hud-hp-fill'], hpPct);
    this.setText(this.el['hud-hp-text'], `${Math.ceil(hp)} / ${player.maxHp}`);
    this.setAttr(this.el['hud-hp-bar'], 'aria-valuemax', String(player.maxHp));
    this.setAttr(this.el['hud-hp-bar'], 'aria-valuenow', String(Math.ceil(hp)));
    this.setClass(this.el['hud-hp-fill'], 'is-low', hpPct <= 30);

    const energyPct = toPercent(player.energy, 100);
    this.setWidth(this.el['hud-energy-fill'], energyPct);
    this.setText(this.el['hud-energy-text'], `${Math.floor(player.energy)} / 100`);
    this.setAttr(this.el['hud-energy-bar'], 'aria-valuenow', String(Math.round(player.energy)));
    this.setClass(this.el['hud-energy-fill'], 'is-low', player.energy < (character.special.energyCost ?? 30));

    const points = Math.max(0, Math.min(ADAPTATION_MAX_POINTS, player.adaptationPoints ?? 0));
    if (this.lastAdaptationPoints !== points) {
      this.lastAdaptationPoints = points;
      this.pips.forEach((pip, index) => pip.classList.toggle('is-active', index < points));
      this.setAttr(this.el['hud-adapt-pips'], 'aria-label', `${points} of ${ADAPTATION_MAX_POINTS} Adaptation Points`);
      const atk = Math.round(points * ADAPTATION_PERKS.attackPerPoint * 100);
      const def = Math.round(points * ADAPTATION_PERKS.defensePerPoint * 100);
      const regen = Math.round(points * ADAPTATION_PERKS.energyRegenPerPoint * 100);
      this.setText(this.el['hud-adapt-perks'], `+${atk}% ATK · −${def}% DMG · +${regen}% EN`);
    }
    if (this.lastAdaptationPoints === undefined) this.lastAdaptationPoints = points;
  }

  updateTimer(game) {
    const timerValue = formatTime(game.timer);
    this.setText(this.el['hud-timer-value'], timerValue);
    this.setWidth(this.el['hud-timer-fill'], toPercent(game.timer, MATCH_DURATION));
    this.setClass(this.el['hud-timer-value'], 'is-danger', game.timer <= 30);
    this.setClass(this.el['hud-timer-value'], 'is-urgent', game.timer <= 10 && game.state === 'playing');

    const index = game.encounterManager?.index ?? 0;
    this.setText(this.el['hud-stage-label'], `Stage ${Math.max(1, index + 1)} / ${ENCOUNTER_COUNT}`);

    const dotsKey = `${index}:${[...(game.clearedEncounterIds ?? [])].join(',')}:${game.transitioning}`;
    if (this.lastDotsKey !== dotsKey) {
      this.lastDotsKey = dotsKey;
      const transitioning = game.transitioning;
      this.stageDots.forEach((dot, dotIndex) => {
        const encounterId = ['loki', 'ultron', 'ebony-maw', 'thanos', 'doom'][dotIndex];
        const cleared = game.clearedEncounterIds?.has(encounterId) ?? false;
        dot.classList.toggle('is-cleared', cleared && !(dotIndex === index && !transitioning));
        dot.classList.toggle('is-current', dotIndex === index && !cleared);
        dot.classList.toggle('is-doom', dotIndex === ENCOUNTER_COUNT - 1);
      });
    }
  }

  updateEncounter(game) {
    const encounter = game.currentEncounter;
    if (!encounter) return;
    if (this.lastEncounterId !== encounter.id) {
      this.lastEncounterId = encounter.id;
      this.setText(this.el['hud-stage-kicker'], encounter.isDoom ? 'Final encounter' : `Encounter ${encounter.number} of ${ENCOUNTER_COUNT}`);
      this.setText(this.el['hud-encounter-title'], encounter.title);
      this.setText(this.el['hud-encounter-subtitle'], encounter.subtitle);
      this.setText(this.el['hud-encounter-hint'], encounter.hint);
      this.setClass(this.el['hud-encounter-title'], 'is-doom', encounter.isDoom);
    }
  }

  updateAiPanel(game) {
    const ai = game.ai;
    const doom = game.enemies.find((enemy) => enemy.kind === 'doctor-doom') ?? null;
    const show = Boolean(ai && doom);
    this.setDisplay(this.el['ai-panel'], show);
    if (!show) {
      this.setAttr(this.el['ai-panel'], 'data-visible', 'false');
      return;
    }
    const panel = this.el['ai-panel'];
    this.setAttr(panel, 'data-visible', 'true');

    const architecture = ai.model?.architecture ?? [12, 24, 12, 5];
    this.setText(this.el['ai-arch'], architecture.join('→'));

    // Shield / vulnerability state.
    const duration = doom.vulnerabilityDuration || DOOM_VULNERABILITY_DURATION;
    const vulnerable = !doom.shieldActive && doom.vulnerabilityTimer > 0;
    const shieldState = doom.hp <= 0 ? 'defeated' : vulnerable ? 'vulnerable' : 'shielded';
    const shieldLabel = shieldState === 'defeated' ? 'DEFEATED' : shieldState === 'vulnerable' ? 'VULNERABLE' : 'SHIELDED';
    this.setText(this.el['ai-shield-state'], shieldLabel);
    this.setAttr(this.el['ai-shield-state'], 'data-state', shieldState);
    const vulnRatio = vulnerable ? Math.min(1, doom.vulnerabilityTimer / duration) : 0;
    this.setWidth(this.el['ai-vuln-fill'], vulnRatio * 100);
    this.setAttr(this.el['ai-vuln-track'], 'aria-valuenow', String(Math.round(vulnRatio * 100)));
    this.setAttr(this.el['ai-vuln-track'], 'data-vulnerable', vulnerable ? 'true' : 'false');
    if (vulnerable) {
      this.setText(this.el['ai-vuln-text'], `${doom.vulnerabilityTimer.toFixed(1)}s window · strike Doom now!`);
    } else {
      const breaks = doom.breakCount > 0 ? ` · ${doom.breakCount} shield break${doom.breakCount === 1 ? '' : 's'}` : '';
      this.setText(this.el['ai-vuln-text'], `Interrupt required${breaks}`);
    }
    this.setClass(panel, 'is-vulnerable', vulnerable);

    // Companion energy & active modes.
    this.setWidth(this.el['ai-energy-fill'], Math.max(0, Math.min(1, ai.energy)) * 100);
    this.setText(this.el['ai-energy-text'], `${Math.round(ai.energy * 100)}%`);
    const defending = ai.isDefending?.() ?? false;
    const evading = ai.isEvading?.() ?? false;
    const comboArmed = ai.isComboArmed?.() ?? false;
    this.setDisplay(this.el['ai-mode-defend'], defending);
    this.setDisplay(this.el['ai-mode-evade'], evading);
    this.setDisplay(this.el['ai-mode-combo'], comboArmed);
    this.setDisplay(this.el['ai-mode-ready'], !defending && !evading && !comboArmed);
    this.setDisplay(this.el['ai-combo-timer'], comboArmed);
    if (comboArmed) this.setText(this.el['ai-combo-timer'], `COMBO ARMED ${ai.comboArmTimer.toFixed(1)}s`);
    else {
      this.setText(this.el['ai-combo-timer'], '');
      this.setAttr(this.el['ai-combo-timer'], 'data-combo', 'false');
    }
    if (comboArmed) this.setAttr(this.el['ai-combo-timer'], 'data-combo', 'true');

    // Latest model decision.
    const decision = ai.lastDecision;
    const badge = this.el['ai-decision-badge'];
    if (!decision) {
      this.setText(badge, 'STANDBY');
      this.setAttr(badge, 'data-action', 'STANDBY');
      this.setAttr(panel, 'data-action', 'STANDBY');
      this.setAttr(panel, 'data-valid', 'false');
      this.setText(this.el['ai-decision-desc'], 'Awaiting the first battlefield read…');
      for (const [action, row] of this.probRows) {
        row.root.classList.remove('is-top');
        this.setWidth(row.fill, 0);
        this.setText(row.pct, '0%');
        this.setAttr(row.root, 'data-prob', '0.000');
        void action;
      }
      for (const cell of this.featureCells.values()) this.setText(cell.value, '0.00');
    } else {
      const meta = actionMeta(decision.action);
      this.setText(badge, meta.label);
      this.setAttr(badge, 'data-action', decision.action);
      this.setAttr(panel, 'data-action', decision.action);
      this.setAttr(panel, 'data-valid', decision.valid ? 'true' : 'false');
      this.setAttr(panel, 'data-decision-count', String(ai.stats?.decisions ?? 0));
      this.setAttr(panel, 'data-action-count', String(ai.stats?.actions ?? 0));
      this.setAttr(panel, 'data-combo-armed', comboArmed ? 'true' : 'false');

      const confidence = pctText(decision.confidence);
      if (decision.valid) {
        this.setText(this.el['ai-decision-desc'], `${meta.description} · ${decision.action} at ${confidence} confidence`);
      } else {
        const reason = INVALID_REASON_TEXT[decision.reason] ?? decision.reason ?? 'not executable';
        this.setText(
          this.el['ai-decision-desc'],
          `Model picked ${decision.action} (${confidence}) — not executable: ${reason}. Re-reading battlefield.`,
        );
      }
      this.setClass(this.el['ai-decision-desc'], 'is-invalid', !decision.valid);
      this.setClass(badge, 'is-invalid', !decision.valid);

      const probabilities = decision.probabilities ?? [];
      ACTIONS.forEach((action, index) => {
        const row = this.probRows.get(action);
        const probability = Math.max(0, Math.min(1, probabilities[index] ?? 0));
        this.setWidth(row.fill, probability * 100);
        this.setText(row.pct, pctText(probability));
        this.setAttr(row.root, 'data-prob', probability.toFixed(4));
        this.setClass(row.root, 'is-top', action === decision.action);
      });

      const features = decision.features ?? [];
      FEATURE_NAMES.forEach((name, index) => {
        const cell = this.featureCells.get(name);
        if (cell) this.setText(cell.value, (Number(features[index]) || 0).toFixed(2));
      });
    }

    const stats = ai.stats ?? {};
    this.setText(
      this.el['ai-stats'],
      `Decisions ${stats.decisions ?? 0} · Actions ${stats.actions ?? 0} · Invalid ${stats.invalid ?? 0}`,
    );
  }
}
