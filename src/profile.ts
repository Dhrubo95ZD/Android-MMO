import type { ClassId } from "./game/domain/types";

const KEY = "wardens-of-nur:profile:v1";

export interface LocalProfile { lastClass: ClassId | null; bestScore: number; runs: number }

export const loadProfile = (): LocalProfile => {
  try { return { lastClass: null, bestScore: 0, runs: 0, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; }
  catch { return { lastClass: null, bestScore: 0, runs: 0 }; }
};

export const saveRun = (classId: ClassId, score: number) => {
  const profile = loadProfile();
  localStorage.setItem(KEY, JSON.stringify({ lastClass: classId, bestScore: Math.max(profile.bestScore, score), runs: profile.runs + 1 }));
};
