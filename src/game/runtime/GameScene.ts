import Phaser from "phaser";
import { CLASSES } from "../domain/classes";
import { CombatSimulation, WORLD } from "../domain/CombatSimulation";
import type { ClassId, CombatEvent, EnemyState, PickupState, PlayerState, ProjectileState, RepairField } from "../domain/types";
import { inputBridge } from "./InputBridge";
import { publishReady, publishSnapshot } from "./events";

type Keys = Record<"up" | "down" | "left" | "right" | "attack" | "skill" | "dash", Phaser.Input.Keyboard.Key>;

export class GameScene extends Phaser.Scene {
  private simulation!: CombatSimulation;
  private classId: ClassId;
  private keys!: Keys;
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private playerView!: Phaser.GameObjects.Container;
  private enemyViews = new Map<number, Phaser.GameObjects.Graphics>();
  private projectileViews = new Map<number, Phaser.GameObjects.Graphics>();
  private fieldViews = new Map<number, Phaser.GameObjects.Graphics>();
  private pickupViews = new Map<number, Phaser.GameObjects.Graphics>();
  private lastStatus = "playing";

  constructor(classId: ClassId) { super("field"); this.classId = classId; }

  create() {
    this.simulation = new CombatSimulation(this.classId);
    this.cameras.main.setBounds(0, 0, WORLD.width, WORLD.height).setBackgroundColor("#07131f");
    this.drawWorld();
    this.playerView = this.createPlayer(this.simulation.player);
    const keyboard = this.input.keyboard;
    if (!keyboard) throw new Error("Keyboard input unavailable");
    this.keys = keyboard.addKeys({
      up: Phaser.Input.Keyboard.KeyCodes.W, down: Phaser.Input.Keyboard.KeyCodes.S,
      left: Phaser.Input.Keyboard.KeyCodes.A, right: Phaser.Input.Keyboard.KeyCodes.D,
      attack: Phaser.Input.Keyboard.KeyCodes.SPACE, skill: Phaser.Input.Keyboard.KeyCodes.Q,
      dash: Phaser.Input.Keyboard.KeyCodes.SHIFT,
    }) as Keys;
    this.cursors = keyboard.createCursorKeys();
    this.input.on("pointerdown", () => inputBridge.setAttack(true));
    this.input.on("pointerup", () => inputBridge.setAttack(false));
    publishReady();
  }

  update(_time: number, deltaMs: number) {
    const pointer = this.input.activePointer;
    const pointerWorld = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    const fallback = {
      move: {
        x: Number(this.keys.right.isDown || this.cursors.right.isDown) - Number(this.keys.left.isDown || this.cursors.left.isDown),
        y: Number(this.keys.down.isDown || this.cursors.down.isDown) - Number(this.keys.up.isDown || this.cursors.up.isDown),
      },
      aim: { x: pointerWorld.x - this.simulation.player.x, y: pointerWorld.y - this.simulation.player.y },
      attack: this.keys.attack.isDown || pointer.isDown,
      skill: Phaser.Input.Keyboard.JustDown(this.keys.skill),
      dash: Phaser.Input.Keyboard.JustDown(this.keys.dash),
    };
    const snapshot = this.simulation.step(deltaMs / 1000, inputBridge.consume(fallback));
    this.renderPlayer(snapshot.player);
    this.syncEnemies(snapshot.enemies);
    this.syncProjectiles(snapshot.projectiles);
    this.syncFields(snapshot.fields);
    this.syncPickups(snapshot.pickups);
    snapshot.events.forEach((event) => this.renderEvent(event));
    this.cameras.main.centerOn(snapshot.player.x, snapshot.player.y);
    publishSnapshot(snapshot);
    if (snapshot.status !== this.lastStatus) {
      this.lastStatus = snapshot.status;
      if (snapshot.status !== "playing") this.time.delayedCall(250, () => this.scene.pause());
    }
  }

  private drawWorld() {
    const g = this.add.graphics();
    g.fillStyle(0x07131f).fillRect(0, 0, WORLD.width, WORLD.height);
    for (let y = 0; y < WORLD.height; y += 80) {
      g.fillStyle(y % 160 ? 0x0c2030 : 0x0a1a29, 1).fillRect(0, y, WORLD.width, 80);
    }
    g.lineStyle(3, 0x234456, .45);
    for (let x = 80; x < WORLD.width; x += 160) g.lineBetween(x, 0, x - 260, WORLD.height);
    g.lineStyle(1, 0x5fe1dd, .15);
    for (let x = 0; x < WORLD.width; x += 80) g.lineBetween(x, 0, x, WORLD.height);
    for (let y = 0; y < WORLD.height; y += 80) g.lineBetween(0, y, WORLD.width, y);
    const decor = this.add.graphics();
    for (let i = 0; i < 26; i++) {
      const x = 70 + ((i * 251) % 1460), y = 80 + ((i * 173) % 840);
      decor.fillStyle(i % 3 === 0 ? 0xffb45e : 0x35b4ba, .12).fillCircle(x, y, 30 + (i % 4) * 13);
      decor.lineStyle(2, i % 3 === 0 ? 0xffcf88 : 0x64e5dc, .18).strokeCircle(x, y, 22 + (i % 4) * 13);
    }
    g.lineStyle(8, 0xffd27c, .55).strokeRoundedRect(36, 36, WORLD.width - 72, WORLD.height - 72, 28);
  }

  private createPlayer(player: PlayerState) {
    const container = this.add.container(player.x, player.y).setDepth(20);
    const shadow = this.add.ellipse(0, 18, 52, 19, 0x000000, .32);
    const art = this.add.graphics();
    const color = CLASSES[player.classId].color;
    art.lineStyle(4, 0xf4f2df, .9);
    if (player.classId === "slayer") {
      art.fillStyle(color).fillRoundedRect(-18, -25, 36, 48, 12).strokeRoundedRect(-18, -25, 36, 48, 12);
      art.fillStyle(0xffd27c).fillTriangle(14, -8, 53, 0, 14, 8);
    } else if (player.classId === "gunslayer") {
      art.fillStyle(color).fillCircle(0, 0, 24).strokeCircle(0, 0, 24);
      art.fillStyle(0xd9f7ff).fillRoundedRect(8, -7, 42, 14, 4);
      art.fillStyle(0x102536).fillRect(18, -3, 36, 6);
    } else {
      art.fillStyle(color).fillRoundedRect(-27, -24, 54, 48, 15).strokeRoundedRect(-27, -24, 54, 48, 15);
      art.fillStyle(0xd9fff0).fillCircle(0, 0, 10); art.lineStyle(3, 0x0c6348).strokeCircle(0, 0, 10);
      art.fillStyle(0x82efad).fillRect(-5, -18, 10, 36).fillRect(-18, -5, 36, 10);
    }
    container.add([shadow, art]);
    return container;
  }

  private renderPlayer(player: PlayerState) {
    this.playerView.setPosition(player.x, player.y).setRotation(player.facing);
    this.playerView.setAlpha(player.invulnerable > 0 && Math.floor(player.invulnerable * 25) % 2 ? .45 : 1);
  }

  private syncEnemies(enemies: EnemyState[]) {
    const alive = new Set(enemies.map((enemy) => enemy.id));
    for (const [id, view] of this.enemyViews) if (!alive.has(id)) { view.destroy(); this.enemyViews.delete(id); }
    for (const enemy of enemies) {
      let view = this.enemyViews.get(enemy.id);
      if (!view) { view = this.add.graphics().setDepth(12); this.enemyViews.set(enemy.id, view); }
      view.clear().setPosition(enemy.x, enemy.y);
      const color = enemy.flash > 0 ? 0xffffff : enemy.kind === "brute" ? 0xe28958 : enemy.kind === "shooter" ? 0xb18cff : enemy.kind === "warden" ? 0xffc45d : 0xff657a;
      view.fillStyle(0x000000, .28).fillEllipse(0, enemy.radius * .7, enemy.radius * 2.2, enemy.radius * .8);
      view.lineStyle(enemy.kind === "warden" ? 5 : 3, 0xf6edd9, .85).fillStyle(color).fillCircle(0, 0, enemy.radius).strokeCircle(0, 0, enemy.radius);
      if (enemy.kind === "shooter") view.fillStyle(0x2d174a).fillTriangle(0, -13, 20, 10, -20, 10);
      else if (enemy.kind === "brute") view.fillStyle(0x573019).fillRoundedRect(-18, -7, 36, 14, 4);
      else if (enemy.kind === "warden") { view.lineStyle(5, 0xffefae).strokeCircle(0, 0, enemy.radius + 10); view.fillStyle(0x143d47).fillCircle(0, 0, 17); }
      view.fillStyle(0x07131f, .8).fillRoundedRect(-enemy.radius, -enemy.radius - 13, enemy.radius * 2, 6, 3);
      view.fillStyle(0x7cf0ad).fillRoundedRect(-enemy.radius, -enemy.radius - 13, enemy.radius * 2 * Math.max(0, enemy.hp / enemy.maxHp), 6, 3);
    }
  }

  private syncProjectiles(projectiles: ProjectileState[]) {
    this.syncSimple(projectiles, this.projectileViews, (view, projectile) => {
      view.clear().setPosition(projectile.x, projectile.y).fillStyle(projectile.owner === "player" ? 0x8ff9ff : 0xff8a78, .95).fillCircle(0, 0, projectile.radius);
      view.lineStyle(2, 0xffffff, .8).strokeCircle(0, 0, projectile.radius + 3);
    });
  }

  private syncFields(fields: RepairField[]) {
    this.syncSimple(fields, this.fieldViews, (view, field) => {
      const pulse = 1 + Math.sin(this.time.now * .006) * .04;
      view.clear().setPosition(field.x, field.y).lineStyle(5, 0x79f0ae, .55).strokeCircle(0, 0, field.radius * pulse).fillStyle(0x69dca4, .09).fillCircle(0, 0, field.radius);
    });
  }

  private syncPickups(pickups: PickupState[]) {
    this.syncSimple(pickups, this.pickupViews, (view, pickup) => {
      view.clear().setPosition(pickup.x, pickup.y).setRotation(this.time.now * .0015);
      view.fillStyle(pickup.kind === "repair" ? 0x7cf0ad : 0xffd778, .95).fillTriangle(0, -12, 10, 8, -10, 8);
      view.lineStyle(2, 0xffffff, .7).strokeCircle(0, 0, 15);
    });
  }

  private syncSimple<T extends { id: number }>(items: T[], views: Map<number, Phaser.GameObjects.Graphics>, draw: (view: Phaser.GameObjects.Graphics, item: T) => void) {
    const alive = new Set(items.map((item) => item.id));
    for (const [id, view] of views) if (!alive.has(id)) { view.destroy(); views.delete(id); }
    for (const item of items) { let view = views.get(item.id); if (!view) { view = this.add.graphics().setDepth(14); views.set(item.id, view); } draw(view, item); }
  }

  private renderEvent(event: CombatEvent) {
    if (event.type === "hit" && event.label === "storm") {
      const ring = this.add.circle(event.x, event.y, 45).setStrokeStyle(8, 0xffc166, .85).setDepth(30);
      this.tweens.add({ targets: ring, radius: 165, alpha: 0, duration: 320, onComplete: () => ring.destroy() });
    } else if ((event.type === "hit" || event.type === "heal") && typeof event.value === "number") {
      const text = this.add.text(event.x ?? 0, (event.y ?? 0) - 24, event.value > 0 ? `+${event.value}` : `${event.value}`, { fontFamily: "system-ui", fontStyle: "bold", fontSize: "18px", color: event.value > 0 ? "#8affb5" : "#fff0b5", stroke: "#07131f", strokeThickness: 4 }).setOrigin(.5).setDepth(50);
      this.tweens.add({ targets: text, y: text.y - 34, alpha: 0, duration: 650, onComplete: () => text.destroy() });
      if (event.value < 0) this.cameras.main.shake(90, .0035);
    } else if (event.type === "kill") {
      for (let i = 0; i < 7; i++) {
        const spark = this.add.circle(event.x, event.y, 3 + (i % 3), i % 2 ? 0x65e4e0 : 0xffc86a, .9).setDepth(40);
        this.tweens.add({ targets: spark, x: spark.x + Math.cos(i) * 45, y: spark.y + Math.sin(i) * 45, alpha: 0, duration: 360, onComplete: () => spark.destroy() });
      }
    } else if (event.type === "wave" || event.type === "level") {
      this.cameras.main.flash(180, 100, 225, 210, false);
    }
  }
}
