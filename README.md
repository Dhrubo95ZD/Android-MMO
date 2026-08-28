# Wardens of Nur

A stylized top-down online action-RPG foundation for Android and the web. This first vertical slice is deliberately small and immediately playable: choose one of three classes, clear three escalating combat waves, defeat the Frontier Warden, level up during the run, and improve your score.

## Classes

- **Slayer — Vanguard:** close-range cleaves, high durability, Crescent Storm crowd control.
- **Gunslayer — Ranger:** rapid ranged fire, high mobility, piercing Prism Volley.
- **Mecha — Medic:** pulse carbine and Repair Sanctuary. The field heals Mecha in solo play and is designed to heal party members when multiplayer snapshots are introduced.

## Direction and content boundaries

The visual direction is bright painterly science-fantasy: inked silhouettes, geometric energy, warm stone and luminous color. It avoids gore, gambling, alcohol, sexualized presentation, occult worship and other unsuitable content. The conflict is protective: wardens defend communities and restore safe routes.

## Play

```bash
npm install
npm run dev
```

Desktop controls:

- `WASD` — move
- pointer — aim
- pointer / `Space` — primary attack
- `Q` — class skill
- `Shift` — dash with brief invulnerability

Mobile uses a movement stick, aim-and-attack stick, skill button and dash button. Layouts include safe-area handling for Android devices.

## Quality

```bash
npm test
npm run build
```

The simulation is separate from Phaser rendering and has deterministic unit coverage for class identity, melee, ranged attacks, healing, dash behavior and frame-gap stability.

## Android

```bash
npm run android:init
npm run android:apk
```

The manual **Build Android APK** GitHub workflow creates a debug APK without committing generated Android build output.

## MMO path

This repository is not falsely labelled as a finished MMO. The first slice uses a local `CombatSimulation`; `src/net/GameSession.ts` defines the future authoritative session boundary. The next online milestone should add:

1. authenticated player identity and cloud profiles;
2. server-authoritative party lobbies and expedition instances;
3. input sequencing, snapshot interpolation and reconnect handling;
4. server-owned damage, healing, loot and progression;
5. one social hub with presence, parties and safe chat moderation.

Rendering objects never become save data, and multiplayer authority will stay outside Phaser scenes.
