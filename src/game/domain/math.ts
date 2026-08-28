import type { Vec2 } from "./types.ts";

export const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
export const distanceSq = (a: Vec2, b: Vec2) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
export const length = (value: Vec2) => Math.hypot(value.x, value.y);
export const normalize = (value: Vec2): Vec2 => {
  const magnitude = length(value);
  return magnitude > .0001 ? { x: value.x / magnitude, y: value.y / magnitude } : { x: 0, y: 0 };
};
export const angleVector = (angle: number): Vec2 => ({ x: Math.cos(angle), y: Math.sin(angle) });
