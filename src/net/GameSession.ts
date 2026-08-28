import type { ClassId, CombatInput, CombatSnapshot } from "../game/domain/types";

export interface PartyMember { id: string; name: string; classId: ClassId; level: number }

export interface GameSession {
  readonly localPlayerId: string;
  connect(): Promise<void>;
  joinExpedition(classId: ClassId): Promise<{ expeditionId: string; party: PartyMember[] }>;
  sendInput(sequence: number, input: CombatInput): void;
  onSnapshot(listener: (snapshot: CombatSnapshot) => void): () => void;
  disconnect(): Promise<void>;
}

// The first vertical slice runs CombatSimulation locally. A future implementation
// must satisfy this contract and keep server snapshots authoritative for damage,
// loot, progression and party state.
