let entitySequence = 0;

export class Entity {
  constructor({ kind, name, team, x, y, width, height, maxHp = 1 }) {
    entitySequence += 1;
    this.id = `${kind}-${entitySequence}`;
    this.kind = kind;
    this.name = name;
    this.team = team;
    this.x = x;
    this.y = y;
    this.width = width;
    this.height = height;
    this.vx = 0;
    this.vy = 0;
    this.facing = 1;
    this.maxHp = maxHp;
    this.hp = maxHp;
    this.alive = true;
    this.hitFlash = 0;
    this.invulnTimer = 0;
  }

  get centerY() {
    return this.y - this.height * 0.5;
  }

  get bounds() {
    return {
      x: this.x - this.width * 0.5,
      y: this.y - this.height,
      w: this.width,
      h: this.height,
    };
  }

  tickCommonTimers(dt) {
    this.hitFlash = Math.max(0, this.hitFlash - dt);
    this.invulnTimer = Math.max(0, this.invulnTimer - dt);
  }
}
