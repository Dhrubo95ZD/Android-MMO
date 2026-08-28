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
  moveSpeed: number;
  armor: number;
}

export type ItemSlot = "weapon" | "armor" | "charm";
export type ItemRarity = "common" | "uncommon" | "rare" | "epic";

export interface InventoryItem { itemId: string; level: number }
export interface EquipmentState { weapon: string | null; armor: string | null; charm: string | null }
export interface AdventureProgress { highestStage: number; gold: number; inventory: InventoryItem[]; equipped: EquipmentState }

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
  kind: "light" | "repair" | "loot" | "key";
  value: number;
  life: number;
  itemId?: string;
}

export interface CombatEvent {
  type: "hit" | "kill" | "heal" | "level" | "wave" | "stage" | "loot" | "equip" | "dash" | "victory" | "defeat";
  x?: number;
  y?: number;
  value?: number;
  label?: string;
  itemId?: string;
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
  stage: number;
  stageName: string;
  objective: string;
  objectiveProgress: string;
  gateOpen: boolean;
  gate: Vec2 | null;
  gold: number;
  inventory: InventoryItem[];
  equipped: EquipmentState;
}
