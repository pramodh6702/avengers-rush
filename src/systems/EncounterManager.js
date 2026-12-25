import { Loki } from '../enemies/Loki.js';
import { Ultron } from '../enemies/Ultron.js';
import { UltronDrone } from '../enemies/UltronDrone.js';
import { EbonyMaw } from '../enemies/EbonyMaw.js';
import { Thanos } from '../enemies/Thanos.js';
import { DoctorDoom } from '../enemies/DoctorDoom.js';

/**
 * Encounter order and metadata. The first four fights are strictly solo; only
 * the Doctor Doom encounter activates the autonomous companion.
 */
export const ENCOUNTERS = Object.freeze([
  {
    id: 'loki',
    number: 1,
    title: 'Loki',
    subtitle: 'God of Mischief',
    theme: 'asgard',
    isDoom: false,
    aiAlly: false,
    hint: 'Bait the scepter slash, block or dodge, then punish the recovery.',
    spawn: () => [new Loki({ x: 1120 })],
  },
  {
    id: 'ultron',
    number: 2,
    title: 'Ultron & Drones',
    subtitle: 'Age of Steel',
    theme: 'ultron',
    isDoom: false,
    aiAlly: false,
    hint: 'Clear the drones first, then break Ultron’s rush with a dodge.',
    spawn: () => [
      new Ultron({ x: 1080 }),
      new UltronDrone({ x: 840, orbitSign: -1, phase: 0.4 }),
      new UltronDrone({ x: 1330, orbitSign: 1, phase: 2.1 }),
    ],
  },
  {
    id: 'ebony-maw',
    number: 3,
    title: 'Ebony Maw',
    subtitle: 'The Black Order’s Voice',
    theme: 'maw',
    isDoom: false,
    aiAlly: false,
    hint: 'Keep moving against homing orbs and shard volleys.',
    spawn: () => [new EbonyMaw({ x: 1120 })],
  },
  {
    id: 'thanos',
    number: 4,
    title: 'Thanos',
    subtitle: 'The Mad Titan',
    theme: 'thanos',
    isDoom: false,
    aiAlly: false,
    hint: 'Jump ground shockwaves and avoid the telegraphed charge.',
    spawn: () => [new Thanos({ x: 1140 })],
  },
  {
    id: 'doom',
    number: 5,
    title: 'Doctor Doom',
    subtitle: 'The Final Protocol',
    theme: 'doom',
    isDoom: true,
    aiAlly: true,
    hint: 'A.R.C. must interrupt the shield. Strike Doom while he is vulnerable.',
    spawn: () => [new DoctorDoom({ x: 1130 })],
  },
]);

export class EncounterManager {
  constructor({ events = null } = {}) {
    this.events = events;
    this.index = -1;
    this.phase = 'idle';
    this.bannerTimer = 0;
    this.stageAge = 0;
  }

  get count() {
    return ENCOUNTERS.length;
  }

  get current() {
    return ENCOUNTERS[this.index] ?? null;
  }

  get isDoomEncounter() {
    return this.current?.isDoom === true;
  }

  get aiAllyActive() {
    return this.current?.aiAlly === true;
  }

  start(index, spawnContext = {}) {
    if (!Number.isInteger(index) || index < 0 || index >= ENCOUNTERS.length) {
      throw new Error(`Invalid encounter index: ${index}`);
    }
    this.index = index;
    this.phase = 'active';
    this.bannerTimer = 2.4;
    this.stageAge = 0;
    const encounter = ENCOUNTERS[index];
    const enemies = encounter.spawn(spawnContext);
    this.events?.emit('encounter:start', { index, encounter });
    return enemies;
  }

  markCleared() {
    if (this.phase === 'cleared') return;
    this.phase = 'cleared';
    this.events?.emit('encounter:cleared', {
      index: this.index,
      encounter: this.current,
      completed: this.index + 1,
    });
  }

  update(dt) {
    this.stageAge += dt;
    this.bannerTimer = Math.max(0, this.bannerTimer - dt);
  }
}
