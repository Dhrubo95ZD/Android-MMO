import { CLASSES } from "./classes.ts";
import { angleVector, clamp, distanceSq, normalize } from "./math.ts";
import type {
  ClassId, CombatEvent, CombatInput, CombatSnapshot, EnemyKind, EnemyState,
  PickupState, PlayerState, ProjectileState, RepairField, Vec2,
} from "./types.ts";

const WORLD = { width: 1600, height: 1000, padding: 70 };
const WAVE_GOALS = [6, 10, 1];
const ENEMY_STATS: Record<EnemyKind, Omit<EnemyState, "id" | "x" | "y" | "attackCooldown" | "flash">> = {
  skirmisher: { kind: "skirmisher", hp: 42, maxHp: 42, speed: 108, damage: 9, radius: 19 },
  brute: { kind: "brute", hp: 115, maxHp: 115, speed: 65, damage: 18, radius: 29 },
  shooter: { kind: "shooter", hp: 58, maxHp: 58, speed: 78, damage: 11, radius: 21 },
  warden: { kind: "warden", hp: 720, maxHp: 720, speed: 54, damage: 24, radius: 48 },
};

export class CombatSimulation {
  readonly player: PlayerState;
  readonly enemies: EnemyState[] = [];
  readonly projectiles: ProjectileState[] = [];
  readonly fields: RepairField[] = [];
  readonly pickups: PickupState[] = [];
  wave = 1;
  waveKills = 0;
  score = 0;
  elapsed = 0;
  status: CombatSnapshot["status"] = "playing";

  private id = 1;
  private spawnTimer = .2;
  private events: CombatEvent[] = [];
  private readonly random: () => number;

  constructor(classId: ClassId, random: () => number = Math.random) {
    this.random = random;
    const definition = CLASSES[classId];
    this.player = {
      classId, x: WORLD.width / 2, y: WORLD.height / 2,
      hp: definition.maxHp, maxHp: definition.maxHp, level: 1, xp: 0, xpNext: 80,
      damage: definition.power, facing: 0, attackCooldown: 0, skillCooldown: 0,
      dashCooldown: 0, invulnerable: 0,
    };
  }

  step(deltaSeconds: number, input: CombatInput): CombatSnapshot {
    if (this.status !== "playing") return this.snapshot();
    const dt = clamp(deltaSeconds, 0, .05);
    this.elapsed += dt;
    this.tickCooldowns(dt);
    this.movePlayer(dt, input);
    if (input.dash) this.dash(input);
    if (input.attack) this.attack(input.aim);
    if (input.skill) this.skill(input.aim);
    this.spawnEnemies(dt);
    this.tickEnemies(dt);
    this.tickProjectiles(dt);
    this.tickFields(dt);
    this.tickPickups(dt);
    this.cleanupAndProgress();
    return this.snapshot();
  }

  private tickCooldowns(dt: number) {
    this.player.attackCooldown = Math.max(0, this.player.attackCooldown - dt);
    this.player.skillCooldown = Math.max(0, this.player.skillCooldown - dt);
    this.player.dashCooldown = Math.max(0, this.player.dashCooldown - dt);
    this.player.invulnerable = Math.max(0, this.player.invulnerable - dt);
  }

  private movePlayer(dt: number, input: CombatInput) {
    const definition = CLASSES[this.player.classId];
    const movement = normalize(input.move);
    this.player.x = clamp(this.player.x + movement.x * definition.speed * dt, WORLD.padding, WORLD.width - WORLD.padding);
    this.player.y = clamp(this.player.y + movement.y * definition.speed * dt, WORLD.padding, WORLD.height - WORLD.padding);
    if (Math.hypot(input.aim.x, input.aim.y) > .05) this.player.facing = Math.atan2(input.aim.y, input.aim.x);
    else if (Math.hypot(movement.x, movement.y) > .05) this.player.facing = Math.atan2(movement.y, movement.x);
  }

  private dash(input: CombatInput) {
    if (this.player.dashCooldown > 0) return;
    const direction = normalize(Math.hypot(input.move.x, input.move.y) > .1 ? input.move : input.aim);
    this.player.x = clamp(this.player.x + direction.x * 132, WORLD.padding, WORLD.width - WORLD.padding);
    this.player.y = clamp(this.player.y + direction.y * 132, WORLD.padding, WORLD.height - WORLD.padding);
    this.player.dashCooldown = 2.2;
    this.player.invulnerable = .32;
    this.events.push({ type: "dash", x: this.player.x, y: this.player.y });
  }

  private attack(aim: Vec2) {
    if (this.player.attackCooldown > 0) return;
    const definition = CLASSES[this.player.classId];
    this.player.attackCooldown = definition.attackRate;
    const direction = normalize(Math.hypot(aim.x, aim.y) > .05 ? aim : angleVector(this.player.facing));
    if (this.player.classId === "slayer") {
      const facing = Math.atan2(direction.y, direction.x);
      for (const enemy of this.enemies) {
        const dx = enemy.x - this.player.x, dy = enemy.y - this.player.y;
        const distance = Math.hypot(dx, dy);
        const angleDelta = Math.atan2(Math.sin(Math.atan2(dy, dx) - facing), Math.cos(Math.atan2(dy, dx) - facing));
        if (distance <= definition.attackRange + enemy.radius && Math.abs(angleDelta) < .9) this.hurtEnemy(enemy, this.player.damage);
      }
      this.events.push({ type: "hit", x: this.player.x + direction.x * 62, y: this.player.y + direction.y * 62, label: "cleave" });
      return;
    }
    this.projectiles.push(this.makeProjectile("player", this.player, direction, this.player.damage, this.player.classId === "gunslayer" ? 620 : 490, 7, 0));
  }

  private skill(aim: Vec2) {
    if (this.player.skillCooldown > 0) return;
    const definition = CLASSES[this.player.classId];
    this.player.skillCooldown = definition.skillCooldown;
    if (this.player.classId === "slayer") {
      for (const enemy of this.enemies) {
        if (distanceSq(enemy, this.player) <= (155 + enemy.radius) ** 2) {
          this.hurtEnemy(enemy, this.player.damage * 2.1);
          const push = normalize({ x: enemy.x - this.player.x, y: enemy.y - this.player.y });
          enemy.x += push.x * 75; enemy.y += push.y * 75;
        }
      }
      this.events.push({ type: "hit", x: this.player.x, y: this.player.y, label: "storm" });
    } else if (this.player.classId === "gunslayer") {
      const base = Math.atan2(aim.y, aim.x);
      [-.24, -.12, 0, .12, .24].forEach((offset) => {
        this.projectiles.push(this.makeProjectile("player", this.player, angleVector(base + offset), this.player.damage * 1.35, 720, 8, 3));
      });
    } else {
      this.fields.push({ id: this.id++, x: this.player.x, y: this.player.y, radius: 145, life: 5, tick: 0 });
      this.events.push({ type: "heal", x: this.player.x, y: this.player.y, label: "field" });
    }
  }

  private spawnEnemies(dt: number) {
    const goal = WAVE_GOALS[this.wave - 1];
    if (this.waveKills + this.enemies.length >= goal) return;
    this.spawnTimer -= dt;
    if (this.spawnTimer > 0) return;
    this.spawnTimer = this.wave === 3 ? 2 : .75;
    const angle = this.random() * Math.PI * 2;
    const distance = 470 + this.random() * 160;
    const position = {
      x: clamp(this.player.x + Math.cos(angle) * distance, WORLD.padding, WORLD.width - WORLD.padding),
      y: clamp(this.player.y + Math.sin(angle) * distance, WORLD.padding, WORLD.height - WORLD.padding),
    };
    let kind: EnemyKind = "skirmisher";
    if (this.wave === 3) kind = "warden";
    else if (this.wave === 2) kind = this.random() < .35 ? "brute" : this.random() < .58 ? "shooter" : "skirmisher";
    else if (this.random() < .22) kind = "shooter";
    const base = ENEMY_STATS[kind];
    const scale = 1 + (this.wave - 1) * .14;
    this.enemies.push({ ...base, ...position, id: this.id++, hp: base.hp * scale, maxHp: base.maxHp * scale, attackCooldown: .8 + this.random(), flash: 0 });
  }

  private tickEnemies(dt: number) {
    for (const enemy of this.enemies) {
      if (enemy.hp <= 0) continue;
      enemy.flash = Math.max(0, enemy.flash - dt);
      enemy.attackCooldown -= dt;
      const toPlayer = { x: this.player.x - enemy.x, y: this.player.y - enemy.y };
      const distance = Math.hypot(toPlayer.x, toPlayer.y);
      const direction = normalize(toPlayer);
      const preferredRange = enemy.kind === "shooter" ? 245 : enemy.radius + 24;
      if (distance > preferredRange) { enemy.x += direction.x * enemy.speed * dt; enemy.y += direction.y * enemy.speed * dt; }
      if (enemy.kind === "shooter" && distance < 340 && enemy.attackCooldown <= 0) {
        this.projectiles.push(this.makeProjectile("enemy", enemy, direction, enemy.damage, 280, 8, 0));
        enemy.attackCooldown = 1.7;
      } else if (enemy.kind !== "shooter" && distance < enemy.radius + 28 && enemy.attackCooldown <= 0) {
        this.hurtPlayer(enemy.damage); enemy.attackCooldown = enemy.kind === "warden" ? 1.15 : .9;
      }
    }
  }

  private tickProjectiles(dt: number) {
    for (const projectile of this.projectiles) {
      projectile.x += projectile.velocity.x * dt; projectile.y += projectile.velocity.y * dt; projectile.life -= dt;
      if (projectile.owner === "player") {
        for (const enemy of this.enemies) {
          if (enemy.hp <= 0 || projectile.hit.has(enemy.id)) continue;
          if (distanceSq(projectile, enemy) <= (projectile.radius + enemy.radius) ** 2) {
            projectile.hit.add(enemy.id); this.hurtEnemy(enemy, projectile.damage);
            if (projectile.piercing-- <= 0) { projectile.life = 0; break; }
          }
        }
      } else if (distanceSq(projectile, this.player) <= (projectile.radius + 18) ** 2) {
        this.hurtPlayer(projectile.damage); projectile.life = 0;
      }
    }
  }

  private tickFields(dt: number) {
    for (const field of this.fields) {
      field.life -= dt; field.tick -= dt;
      if (field.tick <= 0 && distanceSq(field, this.player) <= field.radius ** 2) {
        field.tick = .45;
        const amount = Math.min(8 + this.player.level * 2, this.player.maxHp - this.player.hp);
        if (amount > 0) { this.player.hp += amount; this.events.push({ type: "heal", x: this.player.x, y: this.player.y, value: amount }); }
      }
    }
  }

  private tickPickups(dt: number) {
    for (const pickup of this.pickups) {
      pickup.life -= dt;
      if (distanceSq(pickup, this.player) > 38 ** 2) continue;
      pickup.life = 0;
      if (pickup.kind === "repair") {
        const amount = Math.min(pickup.value, this.player.maxHp - this.player.hp); this.player.hp += amount;
        if (amount > 0) this.events.push({ type: "heal", x: pickup.x, y: pickup.y, value: amount });
      } else this.score += pickup.value;
    }
  }

  private hurtEnemy(enemy: EnemyState, damage: number) {
    enemy.hp -= damage; enemy.flash = .1;
    this.events.push({ type: "hit", x: enemy.x, y: enemy.y, value: Math.round(damage) });
  }

  private hurtPlayer(damage: number) {
    if (this.player.invulnerable > 0 || this.status !== "playing") return;
    this.player.hp = Math.max(0, this.player.hp - damage);
    this.player.invulnerable = .22;
    this.events.push({ type: "hit", x: this.player.x, y: this.player.y, value: -Math.round(damage) });
    if (this.player.hp <= 0) { this.status = "defeat"; this.events.push({ type: "defeat" }); }
  }

  private cleanupAndProgress() {
    for (let index = this.enemies.length - 1; index >= 0; index--) {
      const enemy = this.enemies[index];
      if (enemy.hp > 0) continue;
      this.enemies.splice(index, 1); this.waveKills++; this.score += enemy.kind === "warden" ? 1000 : 100;
      this.gainXp(enemy.kind === "warden" ? 180 : 24);
      this.events.push({ type: "kill", x: enemy.x, y: enemy.y, label: enemy.kind });
      if (this.random() < .65) {
        const repair = this.random() < .18;
        this.pickups.push({ id: this.id++, x: enemy.x, y: enemy.y, kind: repair ? "repair" : "light", value: repair ? 22 : 35, life: 9 });
      }
    }
    for (let index = this.projectiles.length - 1; index >= 0; index--) if (this.projectiles[index].life <= 0) this.projectiles.splice(index, 1);
    for (let index = this.fields.length - 1; index >= 0; index--) if (this.fields[index].life <= 0) this.fields.splice(index, 1);
    for (let index = this.pickups.length - 1; index >= 0; index--) if (this.pickups[index].life <= 0) this.pickups.splice(index, 1);
    if (this.waveKills >= WAVE_GOALS[this.wave - 1] && this.enemies.length === 0) {
      if (this.wave === WAVE_GOALS.length) { this.status = "victory"; this.events.push({ type: "victory" }); }
      else { this.wave++; this.waveKills = 0; this.spawnTimer = 1.5; this.events.push({ type: "wave", value: this.wave }); }
    }
  }

  private gainXp(amount: number) {
    this.player.xp += amount;
    while (this.player.xp >= this.player.xpNext) {
      this.player.xp -= this.player.xpNext; this.player.level++; this.player.xpNext = Math.round(this.player.xpNext * 1.35);
      this.player.maxHp += 18; this.player.hp = this.player.maxHp; this.player.damage *= 1.12;
      this.events.push({ type: "level", value: this.player.level });
    }
  }

  private makeProjectile(owner: ProjectileState["owner"], origin: Vec2, direction: Vec2, damage: number, speed: number, radius: number, piercing: number): ProjectileState {
    return { id: this.id++, owner, x: origin.x, y: origin.y, velocity: { x: direction.x * speed, y: direction.y * speed }, damage, radius, life: 1.25, piercing, hit: new Set() };
  }

  private snapshot(): CombatSnapshot {
    const snapshot = {
      player: this.player, enemies: this.enemies, projectiles: this.projectiles, fields: this.fields, pickups: this.pickups,
      wave: this.wave, waveGoal: WAVE_GOALS[this.wave - 1], waveKills: this.waveKills,
      score: this.score, elapsed: this.elapsed, status: this.status, events: this.events,
    };
    this.events = [];
    return snapshot;
  }
}

export { WORLD, WAVE_GOALS };
