import type { Vec2 } from "./types.ts";

export interface WalkableRect { x: number; y: number; width: number; height: number }

// Authored to the visible citadel paths: lower entrance, central court, side wards, north sanctum.
export const WALKABLE_RECTS: WalkableRect[] = [
  { x: 620, y: 610, width: 360, height: 350 },
  { x: 450, y: 330, width: 700, height: 420 },
  { x: 650, y: 45, width: 300, height: 370 },
  { x: 110, y: 155, width: 520, height: 390 },
  { x: 970, y: 155, width: 520, height: 390 },
];

export const isWalkable = (point: Vec2, radius = 20) => WALKABLE_RECTS.some((rect) =>
  point.x >= rect.x + radius && point.x <= rect.x + rect.width - radius &&
  point.y >= rect.y + radius && point.y <= rect.y + rect.height - radius,
);

export const resolveWalkableMove = (current: Vec2, target: Vec2, radius = 20): Vec2 => {
  if (isWalkable(target, radius)) return target;
  const slideX = { x: target.x, y: current.y };
  if (isWalkable(slideX, radius)) return slideX;
  const slideY = { x: current.x, y: target.y };
  if (isWalkable(slideY, radius)) return slideY;
  return current;
};
