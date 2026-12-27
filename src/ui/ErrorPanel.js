/**
 * Developer diagnostic panel for AVENGERS RUSH.
 *
 * Hidden from normal players unless developer mode is enabled
 * (?debug=1 or ?dev=1). Shows current game status, recent errors,
 * and recovery state to help diagnose issues.
 */
import { formatTime } from '../utils/ui.js';

export class ErrorPanel {
  constructor({ doc = document, errorHandler = null, game = null } = {}) {
    this.doc = doc;
    this.errorHandler = errorHandler;
    this.game = game;
    this.el = null;
    this.visible = false;
    this._refreshTimer = null;
    this._boundToggle = this._boundToggle = null;

    this._createElement();
    this._hide();
  }

  _createElement() {
    const panel = this.doc.createElement('div');
    panel.id = 'error-panel';
    panel.className = 'error-panel';
    panel.hidden = true;

    panel.innerHTML = `
      <div class="error-panel__header">
        <h2 class="error-panel__title">AVENGERS RUSH — Diagnostics</h2>
        <button class="error-panel__close" type="button" aria-label="Close diagnostics">×</button>
        <button class="error-panel__clear" type="button" aria-label="Clear errors">Clear</button>
        <button class="error-panel__checkpoint" type="button" aria-label="Save checkpoint">Save Checkpoint</button>
        <button class="error-panel__recover" type="button" aria-label="Force recovery">Force Recovery</button>
      </div>
      <div class="error-panel__content">
        <div class="error-panel__section">
          <h3 class="error-panel__section-title">Game Status</h3>
          <div class="error-panel__row"><span class="error-panel__label">Screen:</span><span class="error-panel__value" id="ep-screen">-</span></div>
          <div class="error-panel__row"><span class="error-panel__label">Game State:</span><span class="error-panel__value" id="ep-gamestate">-</span></div>
          <div class="error-panel__row"><span class="error-panel__label">Hero:</span><span class="error-panel__value" id="ep-hero">-</span></div>
          <div class="error-panel__row"><span class="error-panel__label">Stage:</span><span class="error-panel__value" id="ep-stage">-</span></div>
          <div class="error-panel__row"><span class="error-panel__label">Timer:</span><span class="error-panel__value" id="ep-timer">-</span></div>
          <div class="error-panel__row"><span class="error-panel__label">Loop Running:</span><span class="error-panel__value" id="ep-loop">-</span></div>
        </div>
        <div class="error-panel__section">
          <h3 class="error-panel__section-title">Player</h3>
          <div class="error-panel__row"><span class="error-panel__label">HP:</span><span class="error-panel__value" id="ep-hp">-</span></div>
          <div class="error-panel__row"><span class="error-panel__label">Position:</span><span class="error-panel__value" id="ep-pos">-</span></div>
          <div class="error-panel__row"><span class="error-panel__label">Attacking:</span><span class="error-panel__value" id="ep-attacking">-</span></div>
          <div class="error-panel__row"><span class="error-panel__label">Stunned:</span><span class="error-panel__value" id="ep-stunned">-</span></div>
        </div>
        <div class="error-panel__section">
          <h3 class="error-panel__section-title">Villain</h3>
          <div class="error-panel__row"><span class="error-panel__label">Kind:</span><span class="error-panel__value" id="ep-villain-kind">-</span></div>
          <div class="error-panel__row"><span class="error-panel__label">HP:</span><span class="error-panel__value" id="ep-villain-hp">-</span></div>
          <div class="error-panel__row"><span class="error-panel__label">State:</span><span class="error-panel__value" id="ep-villain-state">-</span></div>
          <div class="error-panel__row"><span class="error-panel__label">Shielded:</span><span class="error-panel__value" id="ep-villain-shield">-</span></div>
        </div>
        <div class="error-panel__section">
          <h3 class="error-panel__section-title">A.R.C. Companion</h3>
          <div class="error-panel__row"><span class="error-panel__label">Active:</span><span class="error-panel__value" id="ep-ai-active">-</span></div>
          <div class="error-panel__row"><span class="error-panel__label">Action:</span><span class="error-panel__value" id="ep-ai-action">-</span></div>
          <div class="error-panel__row"><span class="error-panel__label">Energy:</span><span class="error-panel__value" id="ep-ai-energy">-</span></div>
          <div class="error-panel__row"><span class="error-panel__label">Decisions:</span><span class="error-panel__value" id="ep-ai-decisions">-</span></div>
        </div>
        <div class="error-panel__section">
          <h3 class="error-panel__section-title">Recent Errors</h3>
          <div id="ep-error-list" class="error-panel__error-list"></div>
          <div class="error-panel__row"><span class="error-panel__label">Recovery Attempts:</span><span class="error-panel__value" id="ep-recoveries">-</span></div>
          <div class="error-panel__row"><span class="error-panel__label">Recovering:</span><span class="error-panel__value" id="ep-recovering">-</span></div>
        </div>
      </div>
    `;

    const closeBtn = panel.querySelector('.error-panel__close');
    const clearBtn = panel.querySelector('.error-panel__clear');
    const checkpointBtn = panel.querySelector('.error-panel__checkpoint');
    const recoverBtn = panel.querySelector('.error-panel__recover');

    closeBtn.addEventListener('click', () => this.hide());
    clearBtn.addEventListener('click', () => {
      this.errorHandler?.clearErrors();
      this.refresh();
    });
    checkpointBtn.addEventListener('click', () => {
      this.errorHandler?.saveCheckpoint();
      this.refresh();
    });
    recoverBtn.addEventListener('click', () => {
      if (this.errorHandler && this.game) {
        this.errorHandler.recoverAll(this.game);
        this.refresh();
      }
    });

    this.el = panel;
    this.doc.body.appendChild(panel);
  }

  _hide() {
    if (this.el) this.el.hidden = true;
    this.visible = false;
    if (this._refreshTimer) {
      clearInterval(this._refreshTimer);
      this._refreshTimer = null;
    }
  }

  _show() {
    if (this.el) this.el.hidden = false;
    this.visible = true;
    this._startRefresh();
    this.refresh();
  }

  _startRefresh() {
    if (this._refreshTimer) clearInterval(this._refreshTimer);
    this._refreshTimer = setInterval(() => this.refresh(), 1000);
  }

  _stopRefresh() {
    if (this._refreshTimer) {
      clearInterval(this._refreshTimer);
      this._refreshTimer = null;
    }
  }

  toggle() {
    if (this.visible) this.hide();
    else this.show();
  }

  show() {
    this._show();
  }

  hide() {
    this._hide();
  }

  refresh() {
    if (!this.visible || !this.errorHandler) return;

    const state = this.errorHandler.getDiagnosticState();
    const gs = state.gameState;
    const player = gs.player;
    const villain = gs.villain;
    const ai = gs.ai;

    // Game status
    this._setText('ep-screen', gs.screen ?? '-');
    this._setText('ep-gamestate', gs.gameState ?? '-');
    this._setText('ep-hero', gs.characterId ?? '-');
    this._setText('ep-stage', gs.stageId ? `${gs.stageIndex + 1} — ${gs.stageTitle}` : '-');
    this._setText('ep-timer', gs.timer !== null ? formatTime(gs.timer) : '-');
    this._setText('ep-loop', state.loopRunning ? 'Yes' : 'No');

    // Player
    this._setText('ep-hp', player && player.hp !== null ? `${Math.ceil(player.hp)}/${player.maxHp}` : '-');
    this._setText('ep-pos', player && player.x !== null && player.y !== null ? `(${Math.round(player.x)}, ${Math.round(player.y)})` : '-');
    this._setText('ep-attacking', player && player.attacking !== undefined ? (player.attacking ? 'Yes' : 'No') : '-');
    this._setText('ep-stunned', player && player.stunTimer !== null ? `${player.stunTimer.toFixed(2)}s` : '-');

    // Villain
    this._setText('ep-villain-kind', villain ? villain.name : 'None');
    this._setText('ep-villain-hp', villain && villain.hp !== null ? `${Math.ceil(villain.hp)}/${villain.maxHp}` : '-');
    this._setText('ep-villain-state', villain ? villain.state : '-');
    this._setText('ep-villain-shield', villain && villain.shieldActive !== undefined ? (villain.shieldActive ? 'Yes' : 'No') : '-');

    // AI Companion
    this._setText('ep-ai-active', gs.companion ? 'Yes' : 'No');
    this._setText('ep-ai-action', ai && ai.currentAction ? ai.currentAction : '-');
    this._setText('ep-ai-energy', ai && ai.energy !== null ? `${(ai.energy * 100).toFixed(0)}%` : '-');
    this._setText('ep-ai-decisions', ai !== undefined ? ai.decisions : '-');

    // Errors
    const list = this.doc.getElementById('ep-error-list');
    if (list) {
      list.innerHTML = '';
      const errors = state.recentErrors;
      if (errors.length === 0) {
        list.innerHTML = '<div class="error-panel__error-none">No recent errors</div>';
      } else {
        for (const err of errors) {
          const div = this.doc.createElement('div');
          div.className = 'error-panel__error';
          const time = new Date(err.timestamp).toLocaleTimeString();
          div.innerHTML = `
            <span class="error-panel__error-time">${time}</span>
            <span class="error-panel__error-type">${err.type}</span>
            <span class="error-panel__error-message">${this._escapeHtml(err.message || 'Unknown error')}</span>
          `;
          list.appendChild(div);
        }
      }
    }

    this._setText('ep-recoveries', state.recoveryAttempts ?? 0);
    this._setText('ep-recovering', state.isRecovering ? 'Yes' : 'No');
  }

  _setText(id, text) {
    const el = this.doc.getElementById(id);
    if (el && el.textContent !== String(text)) el.textContent = String(text);
  }

  _escapeHtml(text) {
    const div = this.doc.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  destroy() {
    this._stopRefresh();
    this.hide();
    if (this.el && this.el.parentNode) {
      this.el.parentNode.removeChild(this.el);
    }
    this.el = null;
  }
}
