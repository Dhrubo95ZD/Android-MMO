import type { AdventureProgress, ClassId, CombatSnapshot, EquipmentState, InventoryItem } from "./game/domain/types";

const KEY = "wardens-of-nur:profile:v2";

export interface LocalProfile extends AdventureProgress { lastClass: ClassId | null; bestScore: number; runs: number }

const emptyEquipment = (): EquipmentState => ({ weapon: null, armor: null, charm: null });
const defaults = (): LocalProfile => ({ lastClass: null, bestScore: 0, runs: 0, highestStage: 1, gold: 0, inventory: [] as InventoryItem[], equipped: emptyEquipment() });

export const loadProfile = (): LocalProfile => {
  try { const saved = JSON.parse(localStorage.getItem(KEY) || "{}"); return { ...defaults(), ...saved, equipped: { ...emptyEquipment(), ...saved.equipped } }; }
  catch { return defaults(); }
};

export const saveRun = (classId: ClassId, score: number) => {
  const profile = loadProfile();
  localStorage.setItem(KEY, JSON.stringify({ ...profile, lastClass: classId, bestScore: Math.max(profile.bestScore, score), runs: profile.runs + 1 }));
};

export const saveAdventure = (snapshot: CombatSnapshot) => {
  const profile = loadProfile();
  localStorage.setItem(KEY, JSON.stringify({ ...profile, lastClass: snapshot.player.classId, highestStage: Math.max(profile.highestStage, snapshot.stage), gold: snapshot.gold, inventory: snapshot.inventory, equipped: snapshot.equipped }));
};
