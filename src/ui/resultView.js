import { ENCOUNTER_COUNT } from '../core/constants.js';
import { formatDuration, formatTime } from '../utils/ui.js';

function createTile(doc, { label, value, sub = '', tone = '' }) {
  const tile = doc.createElement('div');
  tile.className = `result-stat${tone ? ` result-stat--${tone}` : ''}`;

  const labelEl = doc.createElement('span');
  labelEl.className = 'result-stat__label';
  labelEl.textContent = label;

  const valueEl = doc.createElement('strong');
  valueEl.className = 'result-stat__value';
  valueEl.textContent = String(value);

  tile.append(labelEl, valueEl);

  if (sub) {
    const subEl = doc.createElement('span');
    subEl.className = 'result-stat__sub';
    subEl.textContent = sub;
    tile.appendChild(subEl);
  }
  return tile;
}

/**
 * Pure DOM presentation for the run summary screen. Consumes the immutable
 * result snapshot emitted by Game and never touches gameplay state.
 */
export function renderResultView({ doc, elements, result, hero, model }) {
  const stats = result.playerStats ?? {};
  const ai = result.aiStats;
  const victory = Boolean(result.victory);
  const reason = result.reason;
  const cleared = Number(result.encountersCleared) || 0;
  const stoppedAt = Math.min(ENCOUNTER_COUNT, cleared + 1);

  elements.resultScreen.dataset.outcome = victory ? 'victory' : 'defeat';
  elements.resultScreen.dataset.reason = reason ?? '';

  if (victory) {
    elements.kicker.textContent = `Mission complete · ${hero.name}`;
    elements.title.textContent = 'Victory';
  } else if (reason === 'time') {
    elements.kicker.textContent = `Timer expired · ${hero.name}`;
    elements.title.textContent = "Time's Up";
  } else {
    elements.kicker.textContent = `Hero down · ${hero.name}`;
    elements.title.textContent = 'Defeated';
  }

  if (victory) {
    elements.subtitle.textContent =
      `${hero.name} and A.R.C. broke Doctor Doom’s shield and saved the timeline with ` +
      `${formatTime(result.timeRemaining)} to spare.`;
  } else if (reason === 'time') {
    elements.subtitle.textContent =
      `The 5:00 clock ran out after ${cleared} of ${ENCOUNTER_COUNT} encounters. ` +
      'A.R.C. and its hero have to finish the job together.';
  } else {
    elements.subtitle.textContent =
      `${hero.name} fell during encounter ${stoppedAt}. Regroup, adapt, and try a new approach.`;
  }

  const statTiles = [
    {
      label: 'Time',
      value: formatDuration(result.elapsed),
      sub: `${formatTime(result.timeRemaining)} left on the clock`,
    },
    {
      label: 'Encounters cleared',
      value: `${cleared} / ${ENCOUNTER_COUNT}`,
      sub: victory ? 'All five villains defeated' : `Reached encounter ${stoppedAt}`,
      tone: victory ? 'gold' : '',
    },
    {
      label: 'Damage dealt',
      value: Math.round(stats.damageDealt ?? 0),
      sub: `${stats.hitsLanded ?? 0} hits landed`,
    },
    {
      label: 'Damage taken',
      value: Math.round(stats.damageTaken ?? 0),
      sub: `${stats.blocks ?? 0} blocks · ${stats.dodges ?? 0} dodges`,
    },
    {
      label: 'Adaptation',
      value: `${result.adaptationPoints ?? 0} / 5`,
      sub: `${stats.perfectBlocks ?? 0} perfect blocks · ${stats.perfectDodges ?? 0} perfect dodges`,
      tone: 'gold',
    },
    {
      label: 'Basics / Specials',
      value: `${stats.basicsUsed ?? 0} / ${stats.specialsUsed ?? 0}`,
      sub: `${hero.basics.name} · ${hero.special.name}`,
    },
  ];
  elements.stats.replaceChildren(...statTiles.map((tile) => createTile(doc, tile)));

  if (!ai) {
    elements.aiSection.hidden = true;
    elements.ai.replaceChildren();
    return;
  }

  elements.aiSection.hidden = false;
  const accuracy = model?.training?.testAccuracy;
  const architecture = model?.architecture ? model.architecture.join('→') : '12→24→12→5';
  const breaks = Number(result.shieldBreaks) || 0;
  const aiTiles = [
    {
      label: 'Model decisions',
      value: ai.decisions ?? 0,
      sub: `${ai.invalid ?? 0} invalid, re-read and retried`,
    },
    {
      label: 'Actions executed',
      value: ai.actions ?? 0,
      sub: `Attack ${ai.attackCount ?? 0} · Defend ${ai.defendCount ?? 0} · Evade ${ai.evadeCount ?? 0}`,
    },
    {
      label: 'Shield interrupts',
      value: ai.interruptCount ?? 0,
      sub: `${breaks} vulnerability window${breaks === 1 ? '' : 's'} opened`,
      tone: 'gold',
    },
    {
      label: 'Team combos',
      value: `${ai.comboLandedCount ?? 0} / ${ai.comboPrimedCount ?? 0}`,
      sub: 'landed / armed',
    },
    {
      label: 'Local MLP',
      value: architecture,
      sub: typeof accuracy === 'number'
        ? `${(accuracy * 100).toFixed(1)}% test accuracy · scikit-learn`
        : 'trained offline with scikit-learn',
    },
  ];
  elements.ai.replaceChildren(...aiTiles.map((tile) => createTile(doc, tile)));
}
