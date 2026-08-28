export type ClassId = "slayer" | "gunslayer" | "mecha";

export interface Vec2 { x: number; y: number }

export interface ClassDefinition {
  id: ClassId;
  name: string;
  role: string;
  motto: string;
  description: string;
  color: number;
  accent: string;
  maxHp: number;
  speed: number;
  power: number;
  attackRate: number;
  attackRange: number;
  skillName: string;
  skillDescription: string;
  skillCooldown: number;
}

export interface CombatInput {
  move: Vec2;
  aim: Vec2;
  attack: boolean;
  skill: boolean;
  dash: boolean;
}

export interface PlayerState extends Vec2 {
  classId: ClassId;
  hp: number;
  maxHp: number;
  level: number;
  xp: number;
  xpNext: number;
  damage: number;
  facing: number;
  attackCooldown: number;
  skillCooldown: number;
  dashCooldown: number;
  invulnerable: number;
}

export type EnemyKind = "skirmisher" | "brute" | "shooter" | "warden";

export interface EnemyState extends Vec2 {
  id: number;
  kind: EnemyKind;
  hp: number;
  maxHp: number;
  speed: number;
  damage: number;
  radius: number;
  attackCooldown: number;
  flash: number;
}

export interface ProjectileState extends Vec2 {
  id: number;
  owner: "player" | "enemy";
  velocity: Vec2;
  damage: number;
  radius: number;
  life: number;
  piercing: number;
  hit: Set<number>;
}

export interface RepairField extends Vec2 {
  id: number;
  radius: number;
  life: number;
  tick: number;
}

export interface PickupState extends Vec2 {
  id: number;
  kind: "light" | "repair";
  value: number;
  life: number;
}

export interface CombatEvent {
  type: "hit" | "kill" | "heal" | "level" | "wave" | "dash" | "victory" | "defeat";
  x?: number;
  y?: number;
  value?: number;
  label?: string;
}

export interface CombatSnapshot {
  player: PlayerState;
  enemies: EnemyState[];
  projectiles: ProjectileState[];
  fields: RepairField[];
  pickups: PickupState[];
  wave: number;
  waveGoal: number;
  waveKills: number;
  score: number;
  elapsed: number;
  status: "playing" | "victory" | "defeat";
  events: CombatEvent[];
}
