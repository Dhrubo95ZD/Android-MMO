import type { CombatSnapshot } from "../domain/types";

export const publishSnapshot = (snapshot: CombatSnapshot) => window.dispatchEvent(new CustomEvent<CombatSnapshot>("nur:snapshot", { detail: snapshot }));
export const publishReady = () => window.dispatchEvent(new Event("nur:ready"));
