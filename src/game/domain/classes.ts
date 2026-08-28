import type { ClassDefinition, ClassId } from "./types.ts";

export const CLASSES: Record<ClassId, ClassDefinition> = {
  slayer: {
    id: "slayer", name: "Slayer", role: "Vanguard", motto: "Stand first. Strike clean.",
    description: "A swift blade guardian who controls the front line with wide cleaves and decisive movement.",
    color: 0xff6f61, accent: "#ff8b73", maxHp: 155, speed: 238, power: 26,
    attackRate: .42, attackRange: 104, skillName: "Crescent Storm",
    skillDescription: "A full-circle blade current that pushes enemies away.", skillCooldown: 6,
  },
  gunslayer: {
    id: "gunslayer", name: "Gunslayer", role: "Ranger", motto: "Read the field. Own the distance.",
    description: "A mobile marksman who threads radiant shots through enemy formations from safety.",
    color: 0x62d9ff, accent: "#69ddff", maxHp: 112, speed: 250, power: 17,
    attackRate: .2, attackRange: 520, skillName: "Prism Volley",
    skillDescription: "Launches five piercing shots in a focused spread.", skillCooldown: 5,
  },
  mecha: {
    id: "mecha", name: "Mecha", role: "Medic", motto: "No warden falls alone.",
    description: "A support frame with a pulse carbine and a restorative field for nearby allies.",
    color: 0x77e6a6, accent: "#82efad", maxHp: 135, speed: 218, power: 14,
    attackRate: .34, attackRange: 420, skillName: "Repair Sanctuary",
    skillDescription: "Deploys a healing field that restores everyone standing inside.", skillCooldown: 8,
  },
};

export const classList = Object.values(CLASSES);
