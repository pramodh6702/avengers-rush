/**
 * Achievement system for AVENGERS RUSH.
 * Tracks player progress and unlocks achievements based on gameplay conditions.
 * Progress is persisted to localStorage and survives restarts.
 */
const STORAGE_KEY = 'avengers-rush-achievements';

export const ACHIEVEMENTS = Object.freeze([
  {
    id: 'first_victory',
    name: 'First Victory',
    description: 'Defeat your first villain.',
    icon: '🏆',
    condition: (stats) => stats.victories >= 1,
  },
  {
    id: 'loki_defeated',
    name: 'Mischief Ended',
    description: 'Defeat Loki.',
    icon: '🎭',
    condition: (stats) => stats.clearedEncounters.includes('loki'),
  },
  {
    id: 'ultron_defeated',
    name: 'Age of Steel Ended',
    description: 'Defeat Ultron & Drones.',
    icon: '🤖',
    condition: (stats) => stats.clearedEncounters.includes('ultron'),
  },
  {
    id: 'ebony-maw_defeated',
    name: 'Voice Silenced',
    description: 'Defeat Ebony Maw.',
    icon: '🔮',
    condition: (stats) => stats.clearedEncounters.includes('ebony-maw'),
  },
  {
    id: 'thanos_defeated',
    name: 'Titan Fallen',
    description: 'Defeat Thanos.',
    icon: '👊',
    condition: (stats) => stats.clearedEncounters.includes('thanos'),
  },
  {
    id: 'five_battles',
    name: 'Gauntlet Cleared',
    description: 'Complete all five battles.',
    icon: '🏅',
    condition: (stats) => stats.clearedEncounters.includes('doom'),
  },
  {
    id: 'special_master',
    name: 'Special Attack Master',
    description: 'Use 10 special attacks in a single run.',
    icon: '⚡',
    condition: (stats) => stats.specialAttacksUsed >= 10,
  },
  {
    id: 'doom_defeated',
    name: 'Doom Defeated',
    description: 'Defeat Doctor Doom with A.R.C. assistance.',
    icon: '🛡️',
    condition: (stats) => stats.doomDefeated,
  },
]);

export class AchievementSystem {
  constructor({ events = null, storageKey = STORAGE_KEY } = {}) {
    this.events = events;
    this.storageKey = storageKey;
    this.unlocked = new Set();
    this.stats = {
      victories: 0,
      clearedEncounters: [],
      specialAttacksUsed: 0,
      doomDefeated: false,
    };
    this.load();
  }

  load() {
    try {
      const raw = globalThis.localStorage?.getItem(this.storageKey);
      if (raw) {
        const data = JSON.parse(raw);
        if (data.unlocked) this.unlocked = new Set(data.unlocked);
        if (data.stats) this.stats = { ...this.stats, ...data.stats };
      }
    } catch {
      // Storage unavailable; start fresh.
    }
  }

  save() {
    try {
      const data = {
        unlocked: [...this.unlocked],
        stats: this.stats,
      };
      globalThis.localStorage?.setItem(this.storageKey, JSON.stringify(data));
    } catch {
      // Storage unavailable; skip save.
    }
  }

  unlock(achievementId) {
    if (this.unlocked.has(achievementId)) return null;
    const achievement = ACHIEVEMENTS.find((a) => a.id === achievementId);
    if (!achievement) return null;
    this.unlocked.add(achievementId);
    this.save();
    this.events?.emit('achievement:unlocked', { achievement });
    return achievement;
  }

  check(achievementId) {
    const achievement = ACHIEVEMENTS.find((a) => a.id === achievementId);
    if (!achievement) return false;
    if (this.unlocked.has(achievementId)) return true;
    if (achievement.condition(this.stats)) {
      return this.unlock(achievementId) !== null;
    }
    return false;
  }

  checkAll() {
    const newlyUnlocked = [];
    for (const achievement of ACHIEVEMENTS) {
      if (!this.unlocked.has(achievement.id) && achievement.condition(this.stats)) {
        const result = this.unlock(achievement.id);
        if (result) newlyUnlocked.push(result);
      }
    }
    return newlyUnlocked;
  }

  incrementStat(key, value = 1) {
    if (key === 'clearedEncounters') {
      if (value && !this.stats.clearedEncounters.includes(value)) {
        this.stats.clearedEncounters.push(value);
      }
    } else if (key === 'doomDefeated') {
      this.stats.doomDefeated = true;
    } else {
      this.stats[key] = (this.stats[key] || 0) + value;
    }
    this.save();
    this.checkAll();
  }

  isUnlocked(achievementId) {
    return this.unlocked.has(achievementId);
  }

  getUnlocked() {
    return ACHIEVEMENTS.filter((a) => this.unlocked.has(a.id));
  }

  getLocked() {
    return ACHIEVEMENTS.filter((a) => !this.unlocked.has(a.id));
  }
}

export { STORAGE_KEY };
