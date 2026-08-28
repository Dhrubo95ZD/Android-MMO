import type { CombatInput, Vec2 } from "../domain/types";

export class InputBridge {
  private move: Vec2 = { x: 0, y: 0 };
  private aim: Vec2 = { x: 0, y: 0 };
  private attack = false;
  private skill = false;
  private dash = false;

  setMove(value: Vec2) { this.move = value; }
  setAim(value: Vec2) { this.aim = value; }
  setAttack(value: boolean) { this.attack = value; }
  triggerSkill() { this.skill = true; }
  triggerDash() { this.dash = true; }

  consume(fallback: CombatInput): CombatInput {
    const hasTouchMove = Math.hypot(this.move.x, this.move.y) > .05;
    const hasTouchAim = Math.hypot(this.aim.x, this.aim.y) > .05;
    const value = {
      move: hasTouchMove ? this.move : fallback.move,
      aim: hasTouchAim ? this.aim : fallback.aim,
      attack: this.attack || fallback.attack,
      skill: this.skill || fallback.skill,
      dash: this.dash || fallback.dash,
    };
    this.skill = false; this.dash = false;
    return value;
  }

  reset() { this.move = { x: 0, y: 0 }; this.aim = { x: 0, y: 0 }; this.attack = false; this.skill = false; this.dash = false; }
}

export const inputBridge = new InputBridge();
