import Phaser from "phaser";
import { CLASSES } from "../domain/classes";
import { CombatSimulation, WORLD } from "../domain/CombatSimulation";
import type { AdventureProgress, ClassId, CombatEvent, CombatSnapshot, EnemyKind, EnemyState, PickupState, PlayerState, ProjectileState, RepairField } from "../domain/types";
import { inputBridge } from "./InputBridge";
import { publishReady, publishSnapshot } from "./events";

type Keys = Record<"up" | "down" | "left" | "right" | "attack" | "skill" | "dash", Phaser.Input.Keyboard.Key>;
type EnemyView = { root: Phaser.GameObjects.Container; sprite: Phaser.GameObjects.Image; hpFill: Phaser.GameObjects.Rectangle; lastX: number; lastY: number };

const ENEMY_FRAME: Record<EnemyKind, number> = { skirmisher: 0, brute: 1, shooter: 2, warden: 3 };
const ENEMY_SCALE: Record<EnemyKind, number> = { skirmisher: .18, brute: .22, shooter: .19, warden: .34 };

export class GameScene extends Phaser.Scene {
  private simulation!: CombatSimulation;
  private classId: ClassId;
  private keys!: Keys;
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private playerView!: Phaser.GameObjects.Container;
  private playerSprite!: Phaser.GameObjects.Sprite;
  private enemyViews = new Map<number, EnemyView>();
  private projectileViews = new Map<number, Phaser.GameObjects.Graphics>();
  private fieldViews = new Map<number, Phaser.GameObjects.Graphics>();
  private pickupViews = new Map<number, Phaser.GameObjects.Graphics>();
  private gateView!: Phaser.GameObjects.Graphics;
  private lastStatus = "playing";
  private lastPlayerX = 0;
  private lastPlayerY = 0;
  private lastAttackCooldown = 0;
  private lastInvulnerable = 0;

  private readonly progress: AdventureProgress;
  private readonly equipHandler: EventListener = (event) => { this.simulation?.equipItem((event as CustomEvent<string>).detail); };

  constructor(classId: ClassId, progress: AdventureProgress) { super("field"); this.classId = classId; this.progress = progress; }

  preload() {
    this.load.image("frontier-citadel", "/assets/environment/frontier-citadel-v2.webp");
    this.load.spritesheet("hero-slayer", "/assets/characters/slayer.png", { frameWidth: 256, frameHeight: 256 });
    this.load.spritesheet("hero-gunslayer", "/assets/characters/gunslayer.png", { frameWidth: 256, frameHeight: 256 });
    this.load.spritesheet("hero-mecha", "/assets/characters/mecha.png", { frameWidth: 256, frameHeight: 256 });
    this.load.spritesheet("frontier-constructs", "/assets/enemies/frontier-constructs-clean.png", { frameWidth: 512, frameHeight: 512 });
  }

  create() {
    this.simulation = new CombatSimulation(this.classId, Math.random, this.progress);
    this.cameras.main.setBounds(0, 0, WORLD.width, WORLD.height).setBackgroundColor("#0b2630");
    this.drawWorld();
    this.createAnimations();
    this.playerView = this.createPlayer(this.simulation.player);
    this.gateView = this.add.graphics().setDepth(18);
    this.lastPlayerX = this.simulation.player.x;
    this.lastPlayerY = this.simulation.player.y;
    this.cameras.main.startFollow(this.playerView, true, .1, .1);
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
    window.addEventListener("nur:equip", this.equipHandler);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => window.removeEventListener("nur:equip", this.equipHandler));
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
      skill: Phaser.Input.Keyboard.JustDown(this.keys.skill), dash: Phaser.Input.Keyboard.JustDown(this.keys.dash),
    };
    const snapshot = this.simulation.step(deltaMs / 1000, inputBridge.consume(fallback));
    this.renderPlayer(snapshot.player);
    this.syncEnemies(snapshot.enemies);
    this.syncProjectiles(snapshot.projectiles);
    this.syncFields(snapshot.fields);
    this.syncPickups(snapshot.pickups);
    this.renderGate(snapshot);
    snapshot.events.forEach((event) => this.renderEvent(event));
    publishSnapshot(snapshot);
    if (snapshot.status !== this.lastStatus) {
      this.lastStatus = snapshot.status;
      if (snapshot.status === "victory") this.playerSprite.play(`${this.classId}-victory`, true);
      if (snapshot.status !== "playing") this.time.delayedCall(650, () => this.scene.pause());
    }
  }

  private drawWorld() {
    this.add.image(0, 0, "frontier-citadel").setOrigin(0).setDisplaySize(WORLD.width, WORLD.height).setDepth(-20);
    const vignette = this.add.graphics().setDepth(-10);
    vignette.lineStyle(18, 0x07131f, .42).strokeRoundedRect(18, 18, WORLD.width - 36, WORLD.height - 36, 42);
    vignette.lineStyle(3, 0xffd486, .55).strokeRoundedRect(38, 38, WORLD.width - 76, WORLD.height - 76, 30);
    const zoneStyle = { fontFamily: "system-ui", fontStyle: "bold", fontSize: "16px", color: "#f8e7b1", stroke: "#102531", strokeThickness: 5 } as const;
    this.add.text(800, 885, "LOWER COURT", zoneStyle).setOrigin(.5).setAlpha(.72).setDepth(3);
    this.add.text(800, 470, "CANAL WARD", zoneStyle).setOrigin(.5).setAlpha(.62).setDepth(3);
    this.add.text(800, 105, "WARDEN SANCTUM", zoneStyle).setOrigin(.5).setAlpha(.72).setDepth(3);
    for (let i = 0; i < 22; i++) {
      const mote = this.add.circle(70 + ((i * 233) % 1450), 80 + ((i * 167) % 820), 1.5 + i % 3, i % 3 ? 0x73f0e2 : 0xffd488, .28).setDepth(4);
      this.tweens.add({ targets: mote, y: mote.y - 18 - i % 16, alpha: { from: .08, to: .52 }, duration: 1800 + (i % 7) * 310, yoyo: true, repeat: -1, delay: i * 95, ease: "Sine.InOut" });
    }
  }

  private createAnimations() {
    const texture = `hero-${this.classId}`;
    const add = (suffix: string, frames: number[], frameRate: number, repeat: number, yoyo = false) => {
      const animationKey = `${this.classId}-${suffix}`;
      if (!this.anims.exists(animationKey)) this.anims.create({ key: animationKey, frames: frames.map((frame) => ({ key: texture, frame })), frameRate, repeat, yoyo });
    };
    add("idle", [0, 1], 2.4, -1, true); add("run", [2, 3], 8, -1, true);
    add("attack", [4, 5], 11, 0); add("hit", [6], 1, 0); add("victory", [7], 1, -1);
  }

  private createPlayer(player: PlayerState) {
    const container = this.add.container(player.x, player.y).setDepth(30);
    const glow = this.add.ellipse(0, 7, 68, 28, CLASSES[player.classId].color, .2);
    const shadow = this.add.ellipse(0, 12, 58, 20, 0x061018, .48);
    this.playerSprite = this.add.sprite(0, 7, `hero-${player.classId}`, 0).setOrigin(.5, .8).setScale(.5);
    this.playerSprite.play(`${player.classId}-idle`);
    container.add([glow, shadow, this.playerSprite]);
    this.tweens.add({ targets: glow, scaleX: 1.15, scaleY: 1.15, alpha: .08, duration: 1100, yoyo: true, repeat: -1, ease: "Sine.InOut" });
    return container;
  }

  private renderPlayer(player: PlayerState) {
    const moving = Math.hypot(player.x - this.lastPlayerX, player.y - this.lastPlayerY) > .35;
    const attacked = player.attackCooldown > this.lastAttackCooldown + .04;
    const hurt = player.invulnerable > this.lastInvulnerable + .04;
    this.playerView.setPosition(player.x, player.y).setDepth(30 + player.y / 1000);
    this.playerSprite.setFlipX(Math.cos(player.facing) < 0);
    this.playerSprite.setAlpha(player.invulnerable > 0 && Math.floor(player.invulnerable * 25) % 2 ? .5 : 1);
    if (hurt) this.playerSprite.play(`${player.classId}-hit`, true);
    else if (attacked) this.playerSprite.play(`${player.classId}-attack`, true);
    else if (!this.playerSprite.anims.isPlaying || !this.playerSprite.anims.currentAnim?.key.match(/attack|hit/)) this.playerSprite.play(`${player.classId}-${moving ? "run" : "idle"}`, true);
    this.lastPlayerX = player.x; this.lastPlayerY = player.y;
    this.lastAttackCooldown = player.attackCooldown; this.lastInvulnerable = player.invulnerable;
  }

  private syncEnemies(enemies: EnemyState[]) {
    const alive = new Set(enemies.map((enemy) => enemy.id));
    for (const [id, view] of this.enemyViews) if (!alive.has(id)) { view.root.destroy(true); this.enemyViews.delete(id); }
    for (const enemy of enemies) {
      let view = this.enemyViews.get(enemy.id);
      if (!view) {
        const root = this.add.container(enemy.x, enemy.y);
        const width = enemy.kind === "warden" ? 104 : 58;
        const shadow = this.add.ellipse(0, 12, width, width * .32, 0x061018, .46);
        const aura = this.add.ellipse(0, 9, width * 1.2, width * .52, enemy.kind === "shooter" ? 0x9568ff : enemy.kind === "warden" ? 0xffd27c : 0x4de0d2, .13);
        const sprite = this.add.image(0, 8, "frontier-constructs", ENEMY_FRAME[enemy.kind]).setOrigin(.5, .76).setScale(ENEMY_SCALE[enemy.kind]);
        const hpBack = this.add.rectangle(-width / 2, -enemy.radius - 42, width, 6, 0x07131f, .88).setOrigin(0, .5);
        const hpFill = this.add.rectangle(-width / 2, -enemy.radius - 42, width, 6, 0x73efb0, 1).setOrigin(0, .5);
        root.add([aura, shadow, sprite, hpBack, hpFill]);
        view = { root, sprite, hpFill, lastX: enemy.x, lastY: enemy.y };
        this.enemyViews.set(enemy.id, view);
        this.tweens.add({ targets: aura, scaleX: 1.18, scaleY: 1.18, alpha: .03, duration: 900 + enemy.id % 450, yoyo: true, repeat: -1 });
      }
      const movementX = enemy.x - view.lastX;
      view.root.setPosition(enemy.x, enemy.y).setDepth(15 + enemy.y / 1000);
      view.sprite.setFlipX(movementX < -.05);
      view.sprite.setY(8 + Math.sin(this.time.now * .004 + enemy.id) * (enemy.kind === "shooter" ? 5 : 1.5));
      view.sprite.setAngle(Math.sin(this.time.now * .007 + enemy.id) * (enemy.kind === "skirmisher" ? 2.5 : .8));
      view.sprite.setAlpha(enemy.flash > 0 ? .72 : 1);
      view.hpFill.setScale(Math.max(0, enemy.hp / enemy.maxHp), 1);
      view.lastX = enemy.x; view.lastY = enemy.y;
    }
  }

  private syncProjectiles(projectiles: ProjectileState[]) {
    this.syncSimple(projectiles, this.projectileViews, (view, projectile) => {
      const playerOwned = projectile.owner === "player";
      const angle = Math.atan2(projectile.velocity.y, projectile.velocity.x);
      view.clear().setPosition(projectile.x, projectile.y);
      view.lineStyle(projectile.radius * 1.6, playerOwned ? 0x5df5f0 : 0xff725f, .2).lineBetween(-Math.cos(angle) * 30, -Math.sin(angle) * 30, 0, 0);
      view.lineStyle(Math.max(2, projectile.radius * .55), playerOwned ? 0xc9ffff : 0xffd2b3, .9).lineBetween(-Math.cos(angle) * 20, -Math.sin(angle) * 20, 0, 0);
      view.fillStyle(0xffffff, .95).fillCircle(0, 0, Math.max(2.5, projectile.radius * .45));
    });
  }

  private syncFields(fields: RepairField[]) {
    this.syncSimple(fields, this.fieldViews, (view, field) => {
      const pulse = 1 + Math.sin(this.time.now * .006) * .04;
      view.clear().setPosition(field.x, field.y).fillStyle(0x69dca4, .08).fillCircle(0, 0, field.radius);
      view.lineStyle(10, 0x79f0ae, .09).strokeCircle(0, 0, field.radius * pulse).lineStyle(3, 0xd5ffe5, .62).strokeCircle(0, 0, field.radius * pulse);
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4 + this.time.now * .00035;
        const x = Math.cos(a) * field.radius, y = Math.sin(a) * field.radius;
        view.fillStyle(0xa6ffd0, .72).fillPoints([{ x, y: y - 9 }, { x: x + 5, y }, { x, y: y + 9 }, { x: x - 5, y }], true);
      }
    });
  }

  private syncPickups(pickups: PickupState[]) {
    this.syncSimple(pickups, this.pickupViews, (view, pickup) => {
      view.clear().setPosition(pickup.x, pickup.y - 4 - Math.sin(this.time.now * .006 + pickup.id) * 5).setRotation(this.time.now * .0015);
      const color = pickup.kind === "repair" ? 0x7cf0ad : pickup.kind === "loot" ? 0xb784ff : pickup.kind === "key" ? 0x66eaff : 0xffd778;
      view.fillStyle(color, .2).fillCircle(0, 0, pickup.kind === "loot" ? 24 : 20);
      view.fillStyle(color, .98).fillPoints([{ x: 0, y: -16 }, { x: 11, y: 0 }, { x: 0, y: 16 }, { x: -11, y: 0 }], true);
      view.lineStyle(2, 0xffffff, .75).strokeCircle(0, 0, 16);
    });
  }

  private renderGate(snapshot: CombatSnapshot) {
    this.gateView.clear();
    if (!snapshot.gate) return;
    const { x, y } = snapshot.gate;
    if (snapshot.gateOpen) {
      this.gateView.lineStyle(3, 0x8fffe2, .72).strokeCircle(x, y, 34);
      this.gateView.fillStyle(0x8fffe2, .18).fillTriangle(x, y - 26, x + 13, y - 8, x - 13, y - 8);
    } else {
      this.gateView.fillStyle(0x092838, .66).fillRoundedRect(x - 82, y - 12, 164, 24, 10);
      this.gateView.lineStyle(5, 0x56dff2, .72).lineBetween(x - 78, y, x + 78, y);
      for (let i = -3; i <= 3; i++) this.gateView.fillStyle(0xb9ffff, .78).fillCircle(x + i * 22, y, 3);
    }
  }

  private syncSimple<T extends { id: number }>(items: T[], views: Map<number, Phaser.GameObjects.Graphics>, draw: (view: Phaser.GameObjects.Graphics, item: T) => void) {
    const alive = new Set(items.map((item) => item.id));
    for (const [id, view] of views) if (!alive.has(id)) { view.destroy(); views.delete(id); }
    for (const item of items) { let view = views.get(item.id); if (!view) { view = this.add.graphics().setDepth(35); views.set(item.id, view); } draw(view, item); }
  }

  private renderEvent(event: CombatEvent) {
    if (event.type === "dash") {
      for (let i = 0; i < 3; i++) {
        const echo = this.add.image(event.x ?? 0, event.y ?? 0, `hero-${this.classId}`, 3).setOrigin(.5, .8).setScale(.5).setTint(CLASSES[this.classId].color).setAlpha(.22).setDepth(25);
        this.tweens.add({ targets: echo, alpha: 0, scaleX: .64, scaleY: .64, duration: 260 + i * 70, delay: i * 35, onComplete: () => echo.destroy() });
      }
    } else if (event.type === "hit" && (event.label === "storm" || event.label === "cleave")) {
      const radius = event.label === "storm" ? 165 : 88;
      const arc = this.add.graphics({ x: event.x, y: event.y }).setDepth(45);
      arc.lineStyle(event.label === "storm" ? 12 : 8, 0xbffeff, .88).beginPath().arc(0, 0, radius * .45, -.9, event.label === "storm" ? 5.5 : .9).strokePath();
      this.tweens.add({ targets: arc, scaleX: 1.35, scaleY: 1.35, alpha: 0, angle: event.label === "storm" ? 85 : 12, duration: 300, onComplete: () => arc.destroy() });
    } else if ((event.type === "hit" || event.type === "heal") && typeof event.value === "number") {
      const text = this.add.text(event.x ?? 0, (event.y ?? 0) - 34, event.value > 0 ? `+${event.value}` : `${event.value}`, { fontFamily: "system-ui", fontStyle: "bold", fontSize: "18px", color: event.value > 0 ? "#8affb5" : "#fff0b5", stroke: "#07131f", strokeThickness: 5 }).setOrigin(.5).setDepth(60);
      this.tweens.add({ targets: text, y: text.y - 38, alpha: 0, scale: 1.18, duration: 650, ease: "Cubic.Out", onComplete: () => text.destroy() });
      if (event.value < 0) this.cameras.main.shake(90, .0035);
    } else if (event.type === "kill") {
      for (let i = 0; i < 11; i++) {
        const spark = this.add.circle(event.x, event.y, 2 + (i % 4), i % 2 ? 0x65e4e0 : 0xffc86a, .95).setDepth(50);
        this.tweens.add({ targets: spark, x: spark.x + Math.cos(i * 2.1) * (42 + i * 4), y: spark.y + Math.sin(i * 2.1) * (42 + i * 4), alpha: 0, scale: .2, duration: 360 + i * 18, onComplete: () => spark.destroy() });
      }
    } else if (event.type === "wave" || event.type === "stage" || event.type === "level") this.cameras.main.flash(180, 100, 225, 210, false);
  }
}
