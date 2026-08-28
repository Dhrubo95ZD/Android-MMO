import Phaser from "phaser";
import type { ClassId } from "../domain/types";
import { inputBridge } from "./InputBridge";
import { GameScene } from "./GameScene";
import { loadProfile } from "../../profile";

let game: Phaser.Game | null = null;

export const startGame = (classId: ClassId) => {
  game?.destroy(true);
  inputBridge.reset();
  game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: "game-canvas",
    backgroundColor: "#07131f",
    width: 1280,
    height: 720,
    scene: [new GameScene(classId, loadProfile())],
    scale: { mode: Phaser.Scale.RESIZE, autoCenter: Phaser.Scale.CENTER_BOTH },
    render: { antialias: true, pixelArt: false, roundPixels: false },
    input: { activePointers: 3 },
    banner: false,
  });
  return game;
};

export const stopGame = () => { game?.destroy(true); game = null; inputBridge.reset(); };
export const setGamePaused = (paused: boolean) => {
  if (!game) return;
  if (paused) game.scene.pause("field"); else game.scene.resume("field");
};
