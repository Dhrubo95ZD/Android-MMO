import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CLASSES, classList } from "./classes.ts";
import { CombatSimulation } from "./CombatSimulation.ts";
import type { CombatInput, EnemyState } from "./types.ts";
import { InputBridge } from "../runtime/InputBridge.ts";

const idle: CombatInput = { move: { x: 0, y: 0 }, aim: { x: 1, y: 0 }, attack: false, skill: false, dash: false };
const enemy = (overrides: Partial<EnemyState> = {}): EnemyState => ({ id: 999, kind: "skirmisher", x: 880, y: 850, hp: 100, maxHp: 100, speed: 0, damage: 0, radius: 18, attackCooldown: 99, flash: 0, ...overrides });

describe("class foundations", () => {
  it("ships three distinct combat roles", () => {
    assert.deepEqual(classList.map((entry) => entry.id), ["slayer", "gunslayer", "mecha"]);
    assert.ok(CLASSES.slayer.attackRange < CLASSES.gunslayer.attackRange);
    assert.match(CLASSES.mecha.skillName, /Repair/);
  });
});

describe("combat simulation", () => {
  it("lets Slayer damage targets with a facing cleave", () => {
    const simulation = new CombatSimulation("slayer", () => .5);
    const target = enemy(); simulation.enemies.push(target);
    simulation.step(.016, { ...idle, attack: true });
    assert.ok(target.hp < 100);
    assert.equal(simulation.projectiles.length, 0);
  });

  it("lets Gunslayer fire a ranged projectile", () => {
    const simulation = new CombatSimulation("gunslayer", () => .5);
    simulation.step(.016, { ...idle, attack: true });
    assert.ok(simulation.projectiles.some((projectile) => projectile.owner === "player"));
  });

  it("lets Mecha restore health inside its sanctuary", () => {
    const simulation = new CombatSimulation("mecha", () => .5);
    simulation.player.hp = 50;
    simulation.step(.016, { ...idle, skill: true });
    for (let index = 0; index < 12; index++) simulation.step(.05, idle);
    assert.equal(simulation.fields.length, 1);
    assert.ok(simulation.player.hp > 50);
  });

  it("gives dash invulnerability and enforces cooldown", () => {
    const simulation = new CombatSimulation("slayer", () => .5);
    const start = simulation.player.x;
    simulation.step(.016, { ...idle, move: { x: 1, y: 0 }, dash: true });
    assert.ok(simulation.player.x > start + 100);
    assert.ok(simulation.player.invulnerable > 0);
    assert.ok(simulation.player.dashCooldown > 2);
  });

  it("caps large frame gaps to keep simulation stable", () => {
    const simulation = new CombatSimulation("gunslayer", () => .5);
    const start = simulation.player.x;
    simulation.step(2, { ...idle, move: { x: 1, y: 0 } });
    assert.ok(simulation.player.x - start < 20);
  });

  it("keeps the player on authored walkable paths", () => {
    const simulation = new CombatSimulation("gunslayer", () => .5);
    for (let index = 0; index < 160; index++) simulation.step(.05, { ...idle, move: { x: -1, y: 0 } });
    assert.ok(simulation.player.x >= 640);
  });

  it("opens a physical stage gate after the encounter is cleared", () => {
    const simulation = new CombatSimulation("slayer", () => .5);
    simulation.enemies.forEach((target) => { target.hp = 0; });
    const snapshot = simulation.step(.016, idle);
    assert.equal(snapshot.gateOpen, true);
    assert.match(snapshot.objective, /Canal Ward/);
  });

  it("equips persistent RPG items and applies their stats", () => {
    const simulation = new CombatSimulation("mecha", () => .5, {
      highestStage: 1, gold: 0, inventory: [{ itemId: "sandguard-plate", level: 1 }],
      equipped: { weapon: null, armor: null, charm: null },
    });
    const before = simulation.player.maxHp;
    assert.equal(simulation.equipItem("sandguard-plate"), true);
    assert.ok(simulation.player.maxHp > before);
    assert.ok(simulation.player.armor > 0);
  });
});

describe("input boundary", () => {
  it("does not let an idle touch stick override desktop pointer aim", () => {
    const bridge = new InputBridge();
    const desktop = { ...idle, aim: { x: -4, y: 7 } };
    assert.deepEqual(bridge.consume(desktop).aim, desktop.aim);
    bridge.setAim({ x: 0, y: -1 });
    assert.deepEqual(bridge.consume(desktop).aim, { x: 0, y: -1 });
  });
});
