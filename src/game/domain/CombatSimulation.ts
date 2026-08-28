import { resolveWalkableMove } from "./CollisionMap.ts";
import { CLASSES } from "./classes.ts";
import { ITEMS, STARTER_ITEM } from "./items.ts";
import { angleVector, clamp, distanceSq, normalize } from "./math.ts";
import type {
  AdventureProgress, ClassId, CombatEvent, CombatInput, CombatSnapshot, EnemyKind, EnemyState,
  EquipmentState, InventoryItem, PickupState, PlayerState, ProjectileState, RepairField, Vec2,
} from "./types.ts";

const WORLD = { width: 1600, height: 1000, padding: 45 };
const WAVE_GOALS = [4, 2, 1];
const STAGE_NAMES = ["Lower Court", "Canal Ward", "Warden Sanctum"];
const GATES: Array<Vec2 | null> = [{ x: 800, y: 545 }, { x: 800, y: 260 }, null];

const ENEMY_STATS: Record<EnemyKind, Omit<EnemyState, "id" | "x" | "y" | "attackCooldown" | "flash">> = {
  skirmisher: { kind: "skirmisher", hp: 42, maxHp: 42, speed: 108, damage: 9, radius: 19 },
  brute: { kind: "brute", hp: 125, maxHp: 125, speed: 65, damage: 18, radius: 29 },
  shooter: { kind: "shooter", hp: 62, maxHp: 62, speed: 78, damage: 11, radius: 21 },
  warden: { kind: "warden", hp: 760, maxHp: 760, speed: 54, damage: 24, radius: 48 },
};

const ENCOUNTERS: Array<Array<{ kind: EnemyKind; x: number; y: number }>> = [
  [
    { kind: "skirmisher", x: 710, y: 725 }, { kind: "skirmisher", x: 890, y: 725 },
    { kind: "shooter", x: 610, y: 620 }, { kind: "brute", x: 990, y: 620 },
  ],
  [
    { kind: "brute", x: 420, y: 400 }, { kind: "shooter", x: 260, y: 340 }, { kind: "skirmisher", x: 545, y: 305 },
    { kind: "brute", x: 1180, y: 400 }, { kind: "shooter", x: 1340, y: 340 }, { kind: "skirmisher", x: 1055, y: 305 },
  ],
  [{ kind: "warden", x: 800, y: 145 }],
];

const emptyProgress = (): AdventureProgress => ({ highestStage: 1, gold: 0, inventory: [], equipped: { weapon: null, armor: null, charm: null } });

export class CombatSimulation {
  readonly player: PlayerState;
  readonly enemies: EnemyState[] = [];
  readonly projectiles: ProjectileState[] = [];
  readonly fields: RepairField[] = [];
  readonly pickups: PickupState[] = [];
  readonly inventory: InventoryItem[];
  readonly equipped: EquipmentState;
  stage = 1;
  stageKills = 0;
  score = 0;
  gold = 0;
  elapsed = 0;
  status: CombatSnapshot["status"] = "playing";

  private id = 1;
  private questKeys = 0;
  private keysDropped = 0;
  private events: CombatEvent[] = [];
  private readonly random: () => number;

  constructor(classId: ClassId, random: () => number = Math.random, saved: AdventureProgress = emptyProgress()) {
    this.random = random;
    const definition = CLASSES[classId];
    const starter = STARTER_ITEM[classId];
    this.inventory = saved.inventory.map((item) => ({ ...item }));
    if (!this.inventory.some((item) => item.itemId === starter)) this.inventory.unshift({ itemId: starter, level: 1 });
    this.equipped = { weapon: saved.equipped.weapon ?? starter, armor: saved.equipped.armor ?? null, charm: saved.equipped.charm ?? null };
    if (!this.inventory.some((item) => item.itemId === this.equipped.weapon)) this.equipped.weapon = starter;
    this.gold = saved.gold || 0;
    this.player = {
      classId, x: 800, y: 850, hp: definition.maxHp, maxHp: definition.maxHp, level: 1, xp: 0, xpNext: 80,
      damage: definition.power, facing: -Math.PI / 2, attackCooldown: 0, skillCooldown: 0, dashCooldown: 0,
      invulnerable: 0, moveSpeed: definition.speed, armor: 0,
    };
    this.recomputeEquipmentStats();
    this.beginStage(1);
  }

  get wave() { return this.stage; }
  get waveKills() { return this.stage === 2 ? this.questKeys : this.stageKills; }
  get gateOpen() { return this.stage === 1 ? this.stageKills >= 4 : this.stage === 2 ? this.questKeys >= 2 : false; }

  equipItem(itemId: string) {
    if (!this.inventory.some((item) => item.itemId === itemId)) return false;
    const item = ITEMS[itemId];
    if (!item) return false;
    this.equipped[item.slot] = itemId;
    this.recomputeEquipmentStats();
    this.events.push({ type: "equip", itemId, label: item.name });
    return true;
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
    this.tickEnemies(dt); this.tickProjectiles(dt); this.tickFields(dt); this.tickPickups(dt);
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
    const movement = normalize(input.move);
    const current = { x: this.player.x, y: this.player.y };
    const target = { x: current.x + movement.x * this.player.moveSpeed * dt, y: current.y + movement.y * this.player.moveSpeed * dt };
    const resolved = this.resolveStageMove(current, resolveWalkableMove(current, target));
    this.player.x = resolved.x; this.player.y = resolved.y;
    if (Math.hypot(input.aim.x, input.aim.y) > .05) this.player.facing = Math.atan2(input.aim.y, input.aim.x);
    else if (Math.hypot(movement.x, movement.y) > .05) this.player.facing = Math.atan2(movement.y, movement.x);
  }

  private resolveStageMove(current: Vec2, target: Vec2) {
    const gateY = this.stage === 1 ? 545 : this.stage === 2 ? 260 : 0;
    if (!this.gateOpen && gateY && current.y >= gateY && target.y < gateY) return { x: target.x, y: current.y };
    return target;
  }

  private dash(input: CombatInput) {
    if (this.player.dashCooldown > 0) return;
    const direction = normalize(Math.hypot(input.move.x, input.move.y) > .1 ? input.move : input.aim);
    const current = { x: this.player.x, y: this.player.y };
    const target = { x: current.x + direction.x * 132, y: current.y + direction.y * 132 };
    const resolved = this.resolveStageMove(current, resolveWalkableMove(current, target));
    this.player.x = resolved.x; this.player.y = resolved.y;
    this.player.dashCooldown = 2.2; this.player.invulnerable = .32;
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
        const angleDelta = Math.atan2(Math.sin(Math.atan2(dy, dx) - facing), Math.cos(Math.atan2(dy, dx) - facing));
        if (Math.hypot(dx, dy) <= definition.attackRange + enemy.radius && Math.abs(angleDelta) < .9) this.hurtEnemy(enemy, this.player.damage);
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
      for (const enemy of this.enemies) if (distanceSq(enemy, this.player) <= (155 + enemy.radius) ** 2) {
        this.hurtEnemy(enemy, this.player.damage * 2.1);
        const push = normalize({ x: enemy.x - this.player.x, y: enemy.y - this.player.y }); enemy.x += push.x * 75; enemy.y += push.y * 75;
      }
      this.events.push({ type: "hit", x: this.player.x, y: this.player.y, label: "storm" });
    } else if (this.player.classId === "gunslayer") {
      const base = Math.atan2(aim.y, aim.x);
      [-.24, -.12, 0, .12, .24].forEach((offset) => this.projectiles.push(this.makeProjectile("player", this.player, angleVector(base + offset), this.player.damage * 1.35, 720, 8, 3)));
    } else {
      this.fields.push({ id: this.id++, x: this.player.x, y: this.player.y, radius: 145, life: 5, tick: 0 });
      this.events.push({ type: "heal", x: this.player.x, y: this.player.y, label: "field" });
    }
  }

  private beginStage(stage: number) {
    this.stage = stage; this.stageKills = 0; this.questKeys = 0; this.keysDropped = 0;
    for (const placement of ENCOUNTERS[stage - 1]) {
      const base = ENEMY_STATS[placement.kind];
      const scale = 1 + (stage - 1) * .14;
      this.enemies.push({ ...base, x: placement.x, y: placement.y, id: this.id++, hp: base.hp * scale, maxHp: base.maxHp * scale, attackCooldown: .8 + this.random(), flash: 0 });
    }
    this.events.push({ type: "stage", value: stage, label: STAGE_NAMES[stage - 1] });
  }

  private tickEnemies(dt: number) {
    for (const enemy of this.enemies) {
      if (enemy.hp <= 0) continue;
      enemy.flash = Math.max(0, enemy.flash - dt); enemy.attackCooldown -= dt;
      const toPlayer = { x: this.player.x - enemy.x, y: this.player.y - enemy.y };
      const distance = Math.hypot(toPlayer.x, toPlayer.y), direction = normalize(toPlayer);
      const preferredRange = enemy.kind === "shooter" ? 245 : enemy.radius + 24;
      if (distance > preferredRange) {
        const next = resolveWalkableMove(enemy, { x: enemy.x + direction.x * enemy.speed * dt, y: enemy.y + direction.y * enemy.speed * dt }, enemy.radius);
        enemy.x = next.x; enemy.y = next.y;
      }
      if (enemy.kind === "shooter" && distance < 340 && enemy.attackCooldown <= 0) {
        this.projectiles.push(this.makeProjectile("enemy", enemy, direction, enemy.damage, 280, 8, 0)); enemy.attackCooldown = 1.7;
      } else if (enemy.kind !== "shooter" && distance < enemy.radius + 28 && enemy.attackCooldown <= 0) {
        this.hurtPlayer(enemy.damage); enemy.attackCooldown = enemy.kind === "warden" ? 1.15 : .9;
      }
    }
  }

  private tickProjectiles(dt: number) {
    for (const projectile of this.projectiles) {
      projectile.x += projectile.velocity.x * dt; projectile.y += projectile.velocity.y * dt; projectile.life -= dt;
      if (projectile.owner === "player") {
        for (const enemy of this.enemies) if (enemy.hp > 0 && !projectile.hit.has(enemy.id) && distanceSq(projectile, enemy) <= (projectile.radius + enemy.radius) ** 2) {
          projectile.hit.add(enemy.id); this.hurtEnemy(enemy, projectile.damage);
          if (projectile.piercing-- <= 0) { projectile.life = 0; break; }
        }
      } else if (distanceSq(projectile, this.player) <= (projectile.radius + 18) ** 2) { this.hurtPlayer(projectile.damage); projectile.life = 0; }
    }
  }

  private tickFields(dt: number) {
    for (const field of this.fields) {
      field.life -= dt; field.tick -= dt;
      if (field.tick <= 0 && distanceSq(field, this.player) <= field.radius ** 2) {
        field.tick = .45; const amount = Math.min(8 + this.player.level * 2, this.player.maxHp - this.player.hp);
        if (amount > 0) { this.player.hp += amount; this.events.push({ type: "heal", x: this.player.x, y: this.player.y, value: amount }); }
      }
    }
  }

  private tickPickups(dt: number) {
    for (const pickup of this.pickups) {
      pickup.life -= dt;
      if (distanceSq(pickup, this.player) > 44 ** 2) continue;
      pickup.life = 0;
      if (pickup.kind === "repair") {
        const amount = Math.min(pickup.value, this.player.maxHp - this.player.hp); this.player.hp += amount;
        if (amount > 0) this.events.push({ type: "heal", x: pickup.x, y: pickup.y, value: amount });
      } else if (pickup.kind === "key") {
        this.questKeys++; this.score += 125; this.events.push({ type: "loot", x: pickup.x, y: pickup.y, label: "Canal key" });
      } else if (pickup.kind === "loot" && pickup.itemId) this.collectItem(pickup.itemId, pickup);
      else { this.gold += pickup.value; this.score += pickup.value; }
    }
  }

  private collectItem(itemId: string, pickup: PickupState) {
    const item = ITEMS[itemId]; if (!item) return;
    if (this.inventory.some((owned) => owned.itemId === itemId)) { this.gold += 60; this.events.push({ type: "loot", x: pickup.x, y: pickup.y, label: `${item.name} converted to 60 gold` }); }
    else { this.inventory.push({ itemId, level: this.stage }); this.events.push({ type: "loot", x: pickup.x, y: pickup.y, label: item.name, itemId }); }
  }

  private hurtEnemy(enemy: EnemyState, damage: number) { enemy.hp -= damage; enemy.flash = .1; this.events.push({ type: "hit", x: enemy.x, y: enemy.y, value: Math.round(damage) }); }

  private hurtPlayer(damage: number) {
    if (this.player.invulnerable > 0 || this.status !== "playing") return;
    const applied = Math.max(1, damage - this.player.armor);
    this.player.hp = Math.max(0, this.player.hp - applied); this.player.invulnerable = .22;
    this.events.push({ type: "hit", x: this.player.x, y: this.player.y, value: -Math.round(applied) });
    if (this.player.hp <= 0) { this.status = "defeat"; this.events.push({ type: "defeat" }); }
  }

  private cleanupAndProgress() {
    for (let index = this.enemies.length - 1; index >= 0; index--) {
      const enemy = this.enemies[index]; if (enemy.hp > 0) continue;
      this.enemies.splice(index, 1); this.stageKills++; this.score += enemy.kind === "warden" ? 1000 : 100; this.gold += enemy.kind === "warden" ? 180 : 18;
      this.gainXp(enemy.kind === "warden" ? 180 : 24); this.events.push({ type: "kill", x: enemy.x, y: enemy.y, label: enemy.kind });
      if (this.stage === 2 && this.keysDropped < 2 && (enemy.kind === "brute" || enemy.kind === "shooter")) {
        this.keysDropped++; this.pickups.push({ id: this.id++, x: enemy.x, y: enemy.y, kind: "key", value: 1, life: 999 });
      }
      const guaranteed = this.guaranteedLoot();
      if (guaranteed) this.pickups.push({ id: this.id++, x: enemy.x + 18, y: enemy.y, kind: "loot", itemId: guaranteed, value: 0, life: 999 });
      else this.pickups.push({ id: this.id++, x: enemy.x, y: enemy.y, kind: this.random() < .14 ? "repair" : "light", value: 22, life: 18 });
    }
    for (let index = this.projectiles.length - 1; index >= 0; index--) if (this.projectiles[index].life <= 0) this.projectiles.splice(index, 1);
    for (let index = this.fields.length - 1; index >= 0; index--) if (this.fields[index].life <= 0) this.fields.splice(index, 1);
    for (let index = this.pickups.length - 1; index >= 0; index--) if (this.pickups[index].life <= 0) this.pickups.splice(index, 1);

    const gate = GATES[this.stage - 1];
    if (this.gateOpen && gate && distanceSq(this.player, gate) < 58 ** 2) this.beginStage(this.stage + 1);
    if (this.stage === 3 && this.enemies.length === 0) { this.status = "victory"; this.events.push({ type: "victory" }); }
  }

  private guaranteedLoot() {
    if (this.stage === 1 && this.stageKills === 2) return "sandguard-plate";
    if (this.stage === 1 && this.stageKills === 4) return "canal-runner-wrap";
    if (this.stage === 2 && this.stageKills === 3) return "prism-focus";
    if (this.stage === 2 && this.stageKills === 6) return "breeze-seal";
    if (this.stage === 3 && this.stageKills === 1) return "warden-aegis";
    return null;
  }

  private recomputeEquipmentStats() {
    const definition = CLASSES[this.player.classId];
    const equipped = Object.values(this.equipped).map((id) => id ? ITEMS[id] : null).filter(Boolean);
    const oldMax = this.player.maxHp;
    const vitality = equipped.reduce((sum, item) => sum + (item?.vitality || 0), 0);
    this.player.maxHp = definition.maxHp + vitality + (this.player.level - 1) * 18;
    this.player.hp = Math.min(this.player.maxHp, this.player.hp + Math.max(0, this.player.maxHp - oldMax));
    this.player.damage = definition.power * (1 + (this.player.level - 1) * .12) + equipped.reduce((sum, item) => sum + (item?.power || 0), 0);
    this.player.moveSpeed = definition.speed + equipped.reduce((sum, item) => sum + (item?.speed || 0), 0);
    this.player.armor = equipped.reduce((sum, item) => sum + (item?.armor || 0), 0);
  }

  private gainXp(amount: number) {
    this.player.xp += amount;
    while (this.player.xp >= this.player.xpNext) {
      this.player.xp -= this.player.xpNext; this.player.level++; this.player.xpNext = Math.round(this.player.xpNext * 1.35);
      this.recomputeEquipmentStats(); this.player.hp = this.player.maxHp; this.events.push({ type: "level", value: this.player.level });
    }
  }

  private makeProjectile(owner: ProjectileState["owner"], origin: Vec2, direction: Vec2, damage: number, speed: number, radius: number, piercing: number): ProjectileState {
    return { id: this.id++, owner, x: origin.x, y: origin.y, velocity: { x: direction.x * speed, y: direction.y * speed }, damage, radius, life: 1.25, piercing, hit: new Set() };
  }

  private objective() {
    if (this.stage === 1) return this.gateOpen ? ["Enter the Canal Ward", "Follow the open north gate"] : ["Secure the Lower Court", `${this.stageKills}/4 raiders defeated`];
    if (this.stage === 2) return this.gateOpen ? ["Enter the Warden Sanctum", "The northern seal is open"] : ["Recover the canal keys", `${this.questKeys}/2 keys recovered from elites`];
    const boss = this.enemies.find((enemy) => enemy.kind === "warden");
    return ["Defeat the Frontier Warden", boss ? `${Math.max(0, Math.ceil(boss.hp))}/${Math.ceil(boss.maxHp)} integrity` : "Warden defeated"];
  }

  private snapshot(): CombatSnapshot {
    const [objective, objectiveProgress] = this.objective();
    const snapshot: CombatSnapshot = {
      player: this.player, enemies: this.enemies, projectiles: this.projectiles, fields: this.fields, pickups: this.pickups,
      wave: this.stage, waveGoal: WAVE_GOALS[this.stage - 1], waveKills: this.waveKills, score: this.score, elapsed: this.elapsed,
      status: this.status, events: this.events, stage: this.stage, stageName: STAGE_NAMES[this.stage - 1], objective, objectiveProgress,
      gateOpen: this.gateOpen, gate: GATES[this.stage - 1], gold: this.gold, inventory: this.inventory, equipped: this.equipped,
    };
    this.events = [];
    return snapshot;
  }
}

export { WORLD, WAVE_GOALS, STAGE_NAMES, GATES };
