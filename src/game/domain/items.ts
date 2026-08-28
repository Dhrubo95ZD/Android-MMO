import type { ClassId, ItemRarity, ItemSlot } from "./types.ts";

export interface ItemDefinition {
  id: string;
  name: string;
  slot: ItemSlot;
  rarity: ItemRarity;
  description: string;
  power?: number;
  vitality?: number;
  armor?: number;
  speed?: number;
}

export const ITEMS: Record<string, ItemDefinition> = {
  "slayer-field-blade": { id: "slayer-field-blade", name: "Frontier Crescent", slot: "weapon", rarity: "common", description: "A balanced luminous field blade.", power: 5 },
  "gunslayer-carbine": { id: "gunslayer-carbine", name: "Prism Carbine", slot: "weapon", rarity: "common", description: "A reliable radiant carbine.", power: 5 },
  "mecha-repair-driver": { id: "mecha-repair-driver", name: "Repair Driver", slot: "weapon", rarity: "common", description: "A calibrated support-frame emitter.", power: 4, vitality: 8 },
  "sandguard-plate": { id: "sandguard-plate", name: "Sandguard Plate", slot: "armor", rarity: "uncommon", description: "Layered ceramic plate from the Lower Court.", vitality: 28, armor: 2 },
  "canal-runner-wrap": { id: "canal-runner-wrap", name: "Canal Runner Wrap", slot: "charm", rarity: "uncommon", description: "A wind-light field wrap for quicker travel.", speed: 18 },
  "prism-focus": { id: "prism-focus", name: "Prism Focus", slot: "weapon", rarity: "rare", description: "Concentrates clean energy into stronger attacks.", power: 12 },
  "warden-aegis": { id: "warden-aegis", name: "Warden Aegis", slot: "armor", rarity: "epic", description: "Masterwork ivory-and-teal guardian plating.", vitality: 54, armor: 5 },
  "breeze-seal": { id: "breeze-seal", name: "Breeze Seal", slot: "charm", rarity: "rare", description: "A plain circular travel seal carried by frontier couriers.", speed: 28, vitality: 12 },
};

export const STARTER_ITEM: Record<ClassId, string> = {
  slayer: "slayer-field-blade",
  gunslayer: "gunslayer-carbine",
  mecha: "mecha-repair-driver",
};

export const rarityRank: Record<ItemRarity, number> = { common: 0, uncommon: 1, rare: 2, epic: 3 };
