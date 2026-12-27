import { rectsOverlap } from '../utils/math.js';
import { HIT_INVULNERABILITY, PERFECT_BLOCK_WINDOW } from '../core/constants.js';

export const TEAM_COMBO_BONUS = 24;
const AI_INTERCEPT_RADIUS = 200;

/**
 * Resolves all damage interactions each frame. Gameplay actors only describe
 * hitboxes and projectiles; this system decides what connects, how blocking
 * and dodge invulnerability interact, and how Adaptation Points are awarded.
 */
export class CombatSystem {
  constructor({ events, adaptation }) {
    this.events = events;
    this.adaptation = adaptation;
  }

  emit(type, payload) {
    this.events?.emit(type, payload);
  }

  update(dt, world) {
    for (const projectile of world.projectiles) projectile.update(dt);

    if (world.player?.alive) {
      this.resolvePlayerMelee(world);
      this.resolveEnemyMelee(world);
      this.resolvePlayerProjectiles(world);
      this.resolveEnemyProjectiles(world);
    }

    // Floating obstacles (Ebony Maw debris) damage on contact
    if (world.player?.alive && world.player.invulnTimer <= 0 && !world.player.isDodgeInvulnerable() && !world.player.hurtInvuln) {
      const playerBounds = world.player.getBounds?.() ?? world.player.bounds;
      for (const enemy of world.enemies) {
        if (!enemy.obstacles) continue;
        for (let i = enemy.obstacles.length - 1; i >= 0; i -= 1) {
          const obs = enemy.obstacles[i];
          const obsBounds = {
            x: obs.x - obs.radius,
            y: obs.y - obs.radius,
            w: obs.radius * 2,
            h: obs.radius * 2,
          };
          if (!rectsOverlap(playerBounds, obsBounds)) continue;
          const comesFromFront = obs.x < world.player.x ? world.player.facing === -1 : world.player.facing === 1;
          if (comesFromFront && world.player.isBlocking()) {
            world.player.gainEnergy(3);
            obs.life = 0;
            continue;
          }
          const damage = this.applyPlayerDamage(world.player, obs.damage, {
            knockback: obs.knockback,
            hitstun: 0.2,
            sourceX: obs.x,
            sourceName: 'floating debris',
            blocked: false,
            ai: world.ai,
          });
          this.emit('player:damaged', {
            player: world.player,
            damage,
            hp: world.player.hp,
            blocked: false,
            sourceName: 'floating debris',
            x: world.player.x,
            y: world.player.centerY,
          });
          obs.life = 0;
        }
      }

      // Doom Field: passive aura damage while near vulnerable Doom
      const doom = world.enemies.find((e) => e.kind === 'doctor-doom' && e.alive && e.doomFieldActive);
      if (doom) {
        const dist = Math.abs(doom.x - world.player.x);
        if (dist <= 200 && world.player.invulnTimer <= 0 && !world.player.isDodgeInvulnerable() && !world.player.hurtInvuln) {
          const comesFromFront = doom.x < world.player.x ? world.player.facing === -1 : world.player.facing === 1;
          if (comesFromFront && world.player.isBlocking()) {
            world.player.gainEnergy(2);
          } else {
            const damage = this.applyPlayerDamage(world.player, 4, {
              knockback: 200,
              hitstun: 0.15,
              sourceX: doom.x,
              sourceName: 'doom field',
              blocked: false,
              ai: world.ai,
            });
            this.emit('player:damaged', {
              player: world.player,
              damage,
              hp: world.player.hp,
              blocked: false,
              sourceName: 'doom field',
              x: world.player.x,
              y: world.player.centerY,
            });
          }
        }
      }
    }

    const { projectiles } = world;
    for (let i = projectiles.length - 1; i >= 0; i -= 1) {
      if (!projectiles[i].alive) projectiles.splice(i, 1);
    }
  }

  resolvePlayerMelee(world) {
    const player = world.player;
    const hitbox = player.getAttackHitbox();
    if (!hitbox) return;
    const attack = player.attack;
    if (!attack) return;

    for (const enemy of world.enemies) {
      if (!enemy.alive) continue;
      if (attack.hitTargets.has(enemy.id)) continue;
      // Fallback bounds if enemy misses width/height
      const eb = enemy.bounds ?? (enemy.width && enemy.height
        ? { x: enemy.x - enemy.width * 0.5, y: enemy.y - enemy.height * 0.5, w: enemy.width, h: enemy.height }
        : { x: enemy.x - 30, y: enemy.y - 40, w: 60, h: 80 });
      if (!rectsOverlap(hitbox, eb)) continue;
      attack.hitTargets.add(enemy.id);
      this.applyPlayerHit(enemy, {
        rawDamage: hitbox.damage,
        energyGain: hitbox.spec.energyGain ?? 0,
        attackId: hitbox.id,
        sourceType: hitbox.spec.kind,
        sourceName: hitbox.spec.name,
        isSpecial: hitbox.isSpecial,
        knockback: hitbox.spec.knockback ?? 180,
        direction: hitbox.facing,
      }, world);
    }
  }

  resolveEnemyMelee(world) {
    const player = world.player;
    for (const enemy of world.enemies) {
      if (!enemy.alive || !enemy.currentAttack) continue;
      if (enemy.currentAttack.hasHit.has(player.id)) continue;
      const hitbox = enemy.getHitbox?.() ?? enemy.getAttackHitbox();
      if (!hitbox) continue;
      // Fallback bounds if enemy misses width/height
      const pb = player.getBounds?.() ?? player.bounds;
      const fallback = player.bounds ?? { x: player.x - player.width * 0.5, y: player.y - player.height * 0.5, w: player.width ?? 62, h: player.height ?? 116 };
      if (!rectsOverlap(hitbox, pb ?? fallback)) continue;

      const result = this.applyEnemyHit(player, {
        rawDamage: hitbox.damage,
        attackId: hitbox.id,
        sourceX: enemy.x,
        enemy,
        projectile: null,
        knockback: hitbox.spec.knockback ?? 220,
        hitstun: hitbox.spec.hitstun ?? 0.2,
        sourceName: hitbox.spec.name,
      }, world);
      if (result.consumedForMelee) {
        enemy.currentAttack?.hasHit.add(player.id);
      }
    }
  }

  resolvePlayerProjectiles(world) {
    for (const projectile of world.projectiles) {
      if (!projectile.alive || projectile.ownerTeam !== 'player') continue;
      for (const enemy of world.enemies) {
        if (!enemy.alive) continue;
        if (projectile.hitTargets.has(enemy.id)) continue;
        // Fallback bounds if enemy misses width/height
        const eb = enemy.bounds ?? (enemy.width && enemy.height
          ? { x: enemy.x - enemy.width * 0.5, y: enemy.y - enemy.height * 0.5, w: enemy.width, h: enemy.height }
          : { x: enemy.x - 30, y: enemy.y - 40, w: 60, h: 80 });
        if (!rectsOverlap(projectile.bounds, eb)) continue;

        projectile.hitTargets.add(enemy.id);
        const result = this.applyPlayerHit(enemy, {
          rawDamage: projectile.damage,
          energyGain: projectile.energyGain ?? 0,
          attackId: projectile.id,
          sourceType: 'projectile',
          sourceName: projectile.sourceName,
          isSpecial: projectile.special,
          knockback: projectile.knockback ?? 180,
          direction: Math.sign(projectile.vx) || projectile.owner?.facing || 1,
        }, world);

        if (result.blocked) {
          // Doom's shield stops the entire projectile, including piercing shots.
          projectile.alive = false;
          break;
        }

        if (projectile.pierce) {
          projectile.hitsRemaining -= 1;
          if (projectile.hitsRemaining <= 0) {
            projectile.alive = false;
            break;
          }
        } else {
          projectile.alive = false;
          break;
        }
      }
    }
  }

  resolveEnemyProjectiles(world) {
    const player = world.player;
    const { companion, ai } = world;

    for (const projectile of world.projectiles) {
      if (!projectile.alive || projectile.ownerTeam !== 'enemy') continue;

      // A.R.C. EVADE actively swats incoming projectiles close to the team.
      if (ai?.isEvading?.()) {
        const nearPlayer = Math.hypot(projectile.x - player.x, projectile.y - (player.y - player.height * 0.5));
        const nearCompanion = companion
          ? Math.hypot(projectile.x - companion.x, projectile.y - companion.y)
          : Infinity;
        if (Math.min(nearPlayer, nearCompanion) <= AI_INTERCEPT_RADIUS) {
          projectile.alive = false;
          this.emit('ai:intercept', {
            projectile,
            x: projectile.x,
            y: projectile.y,
            color: projectile.glow || projectile.color,
          });
          continue;
        }
      }

      if (!player.alive) continue;
      if (!rectsOverlap(projectile.bounds, player.bounds)) continue;

      const direction = Math.sign(projectile.vx) || projectile.owner?.facing || 1;
      const result = this.applyEnemyHit(player, {
        rawDamage: projectile.damage,
        attackId: projectile.id,
        sourceX: projectile.x - direction * 18,
        enemy: projectile.owner ?? null,
        projectile,
        knockback: projectile.knockback ?? 200,
        hitstun: projectile.hitstun ?? 0.2,
        sourceName: projectile.sourceName,
      }, world);

      if (result.destroyProjectile) projectile.alive = false;
    }
  }

  applyPlayerHit(enemy, attackInfo, world) {
    const { player, ai } = world;
    const comboEligible =
      enemy.kind === 'doctor-doom' && enemy.vulnerable && typeof ai?.isComboArmed === 'function' && ai.isComboArmed();

    let comboTriggered = false;
    let bonus = 0;
    if (comboEligible && ai.consumeCombo()) {
      comboTriggered = true;
      bonus = TEAM_COMBO_BONUS;
    }

    const baseDamage = Math.round(attackInfo.rawDamage * player.attackMultiplier);
    const result = enemy.takeDamage(baseDamage + bonus, world);

    if (result.blocked) {
      this.emit('doom:shield-hit', {
        enemy,
        attackId: attackInfo.attackId,
        x: attackInfo.direction >= 0 ? enemy.x - enemy.width * 0.45 : enemy.x + enemy.width * 0.45,
        y: enemy.centerY,
      });
      return { ...result, applied: 0, comboTriggered: false, bonus: 0 };
    }

    player.stats.hitsLanded += 1;
    player.stats.damageDealt += result.applied;

    if (attackInfo.energyGain > 0) player.gainEnergy(attackInfo.energyGain);

    if (!result.killed && attackInfo.knockback) {
      enemy.applyKnockback((attackInfo.direction || player.facing) * attackInfo.knockback);
    }

    if (comboTriggered) {
      if (!result.killed) enemy.stagger(1.1, { force: true });
      this.emit('team:combo', {
        enemy,
        bonus,
        baseDamage,
        applied: result.applied,
        attackId: attackInfo.attackId,
        killed: result.killed,
        x: enemy.x,
        y: enemy.centerY - 30,
      });
    }

    this.emit('enemy:damaged', {
      enemy,
      amount: result.applied,
      baseDamage,
      bonus,
      isSpecial: attackInfo.isSpecial,
      sourceType: attackInfo.sourceType,
      sourceName: attackInfo.sourceName,
      combo: comboTriggered,
      killed: result.killed,
      x: enemy.x,
      y: enemy.centerY,
    });

    if (result.killed) {
      this.emit('enemy:defeated', {
        enemy,
        killer: comboTriggered ? 'team' : 'player',
        x: enemy.x,
        y: enemy.y - enemy.height * 0.5,
      });
    }

    return { ...result, comboTriggered, bonus };
  }

  /**
   * Shared defense pipeline for melee hits and projectiles. Handles spawn
   * grace, dodge i-frames, directional blocking, perfect-block counters,
   * Adaptation Point rewards, defense scaling and A.R.C.'s DEFEND aura.
   */
  applyEnemyHit(player, hitInfo, world) {
    const {
      rawDamage,
      attackId,
      sourceX,
      enemy = null,
      knockback = 200,
      hitstun = 0.2,
      sourceName = 'attack',
    } = hitInfo;
    const { ai } = world;

    if (player.invulnTimer > 0) {
      return { consumedForMelee: false, destroyProjectile: false, ignored: true };
    }

    if (player.isDodgeInvulnerable()) {
      const awarded = this.adaptation.registerCounter(player, { kind: 'dodge', attackId });
      this.emit('player:dodged', { attackId, awarded, sourceX, player, sourceName });
      return { consumedForMelee: true, destroyProjectile: false, dodged: true, awarded };
    }

    if (player.hurtInvuln > 0) {
      return { consumedForMelee: true, destroyProjectile: false, ignored: true };
    }

    const comesFromFront = this.isFromFront(player, sourceX);

    if (comesFromFront && player.isBlocking()) {
      player.stats.blocks += 1;
      const perfect = player.blockTimer <= PERFECT_BLOCK_WINDOW;

      if (perfect) {
        const awarded = this.adaptation.registerCounter(player, { kind: 'block', attackId });
        player.blockTimer = PERFECT_BLOCK_WINDOW + 0.01;
        player.hurtInvuln = Math.max(player.hurtInvuln, 0.18);
        player.gainEnergy(8);
        if (enemy?.alive) enemy.stagger(0.7, { force: true });
        this.emit('player:perfect-block', {
          player,
          attackId,
          enemy,
          awarded,
          x: player.x + player.facing * 42,
          y: player.y - 64,
        });
        return {
          consumedForMelee: true,
          destroyProjectile: true,
          blocked: true,
          perfect: true,
          damage: 0,
        };
      }

      const mitigated = rawDamage * (1 - player.character.blockReduction);
      const damage = this.applyPlayerDamage(player, mitigated, {
        knockback: knockback * 0.35,
        hitstun: 0.08,
        sourceX,
        sourceName,
        blocked: true,
        ai,
      });
      player.gainEnergy(3);
      this.emit('player:blocked', {
        player,
        attackId,
        enemy,
        damage,
        x: player.x + player.facing * 40,
        y: player.y - 64,
      });
      return {
        consumedForMelee: true,
        destroyProjectile: true,
        blocked: true,
        perfect: false,
        damage,
      };
    }

    const damage = this.applyPlayerDamage(player, rawDamage, {
      knockback,
      hitstun,
      sourceX,
      sourceName,
      blocked: false,
      ai,
    });
    return {
      consumedForMelee: true,
      destroyProjectile: true,
      blocked: false,
      perfect: false,
      damage,
    };
  }

  isFromFront(player, sourceX) {
    if (sourceX === player.x) return true;
    return sourceX < player.x ? player.facing === -1 : player.facing === 1;
  }

  applyPlayerDamage(player, rawDamage, { knockback = 200, hitstun = 0.2, sourceX, sourceName = '', blocked = false, ai = null } = {}) {
    const defendMultiplier = ai?.isDefending?.() ? 0.5 : 1;
    const mitigated = rawDamage * player.defenseMultiplier * defendMultiplier;
    const damage = Math.max(1, Math.round(mitigated));

    player.hp = Math.max(0, player.hp - damage);
    player.stats.damageTaken += damage;
    player.hitFlash = 0.16;
    player.hurtInvuln = HIT_INVULNERABILITY;
    player.stunTimer = Math.max(player.stunTimer, hitstun);
    player.attack = null;
    player.basicBuffer = 0;
    player.specialBuffer = 0;
    player.blocking = false;
    player.blockTimer = 0;
    if (player.dodgeElapsed < 0) {
      const direction = Number.isFinite(sourceX) ? Math.sign(player.x - sourceX) || 1 : 1;
      player.vx = direction * knockback;
    }

    const defeated = player.hp <= 0;
    if (defeated) player.alive = false;

    this.emit('player:damaged', {
      player,
      damage,
      hp: player.hp,
      blocked,
      sourceName,
      x: player.x,
      y: player.centerY,
    });

    if (defeated) {
      this.emit('player:defeated', { player });
    }
    return damage;
  }
}
