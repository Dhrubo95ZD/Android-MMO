import "./styles.css";
import "./assets.css";
import "./rpg.css";
import { CLASSES, classList } from "./game/domain/classes";
import { ITEMS } from "./game/domain/items";
import type { ClassId, CombatSnapshot, Vec2 } from "./game/domain/types";
import { inputBridge } from "./game/runtime/InputBridge";
import { loadProfile, saveAdventure, saveRun } from "./profile";

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) throw new Error("App mount missing");

let selectedClass: ClassId = loadProfile().lastClass || "slayer";
let lastSnapshot: CombatSnapshot | null = null;
let runtime: typeof import("./game/runtime/createGame") | null = null;
let launchToken = 0;
let inventoryHash = "";

const bootRuntime = async (classId: ClassId) => {
  const token = ++launchToken;
  runtime = await import("./game/runtime/createGame");
  if (token === launchToken) runtime.startGame(classId);
};

const stopRuntime = () => { launchToken++; runtime?.stopGame(); };

const classMark = (classId: ClassId) => classId === "slayer" ? "刃" : classId === "gunslayer" ? "光" : "護";

const showClassSelect = () => {
  stopRuntime();
  const profile = loadProfile();
  app.innerHTML = `
    <main class="select-screen">
      <div class="paint-orb orb-a"></div><div class="paint-orb orb-b"></div>
      <header class="title-lockup"><span>WARDENS OF</span><h1>NUR</h1><p>A bright cooperative action RPG</p></header>
      <section class="opening-copy"><small>THE FIRST EXPEDITION</small><h2>Choose how you protect the frontier.</h2><p>One arena. Three disciplines. Real-time combat built to grow into a shared online world.</p></section>
      <section class="class-grid" aria-label="Choose a class">
        ${classList.map((definition) => `
          <button class="class-card ${definition.id === selectedClass ? "selected" : ""}" data-class="${definition.id}" style="--class:${definition.accent}">
            <span class="class-art ${definition.id}" aria-hidden="true"></span>
            <span class="class-glyph">${classMark(definition.id)}</span><small>${definition.role}</small><h3>${definition.name}</h3>
            <em>${definition.motto}</em><p>${definition.description}</p>
            <div class="kit"><b>${definition.skillName}</b><span>${definition.skillDescription}</span></div>
          </button>`).join("")}
      </section>
      <div class="launch-row"><div><small>LOCAL ADVENTURE</small><b>Stage ${profile.highestStage}/3 · ${profile.gold.toLocaleString()} gold · ${profile.inventory.length} items</b></div><button id="launch">Continue adventure <span>→</span></button></div>
      <footer>Keyboard: WASD · Aim with pointer · Space to strike · Q skill · Shift dash<br/>Mobile: twin sticks · skill and dash buttons</footer>
    </main>`;
  app.querySelectorAll<HTMLButtonElement>("[data-class]").forEach((button) => button.addEventListener("click", () => {
    selectedClass = button.dataset.class as ClassId;
    app.querySelectorAll(".class-card").forEach((card) => card.classList.toggle("selected", card === button));
  }));
  app.querySelector<HTMLButtonElement>("#launch")?.addEventListener("click", () => startRun(selectedClass));
};

const startRun = (classId: ClassId) => {
  selectedClass = classId;
  inventoryHash = "";
  const definition = CLASSES[classId];
  app.innerHTML = `
    <main class="game-shell" style="--class:${definition.accent}">
      <div id="game-canvas" aria-label="Combat arena"></div>
      <section class="hud hud-player">
        <div class="portrait">${classMark(classId)}</div><div class="vitals"><small>${definition.name.toUpperCase()} · <span id="level">LEVEL 1</span></small>
        <div class="meter hp"><i id="hp-fill"></i></div><div class="meter xp"><i id="xp-fill"></i></div></div>
      </section>
      <section class="hud objective"><small id="stage-name">LOWER COURT</small><b id="objective">Secure the Lower Court</b><span id="wave-progress">0/4 raiders defeated</span></section>
      <section class="hud score"><small>GOLD · SCORE</small><b><span id="gold">0</span> · <span id="score">0</span></b></section>
      <section class="route-map" aria-label="Adventure map"><span data-stage="1"><i>1</i>COURT</span><b></b><span data-stage="2"><i>2</i>CANAL</span><b></b><span data-stage="3"><i>3</i>SANCTUM</span></section>
      <button class="inventory-button" id="inventory-button"><span>▣</span> ITEMS</button>
      <div class="desktop-hint">WASD move · Pointer aim · Space attack · <b>Q ${definition.skillName}</b> · Shift dash</div>
      <section class="touch-controls" aria-label="Touch controls">
        <div class="stick move-stick"><i></i><span>MOVE</span></div>
        <div class="touch-actions"><button id="skill-button"><small>SKILL</small><b>${definition.skillName}</b><i id="skill-cooldown"></i></button><button id="dash-button"><small>DASH</small><b>Slipstream</b><i id="dash-cooldown"></i></button></div>
        <div class="stick aim-stick"><i></i><span>AIM + ATTACK</span></div>
      </section>
      <div class="announcement" id="announcement"></div>
      <div class="result-overlay" id="result" hidden></div>
      <section class="inventory-panel" id="inventory-panel" hidden aria-label="Inventory"><div class="inventory-card"><header><div><small>WARDEN KIT</small><h2>Inventory</h2></div><button id="inventory-close" aria-label="Close inventory">×</button></header><div class="equipment-summary" id="equipment-summary"></div><div class="item-list" id="item-list"></div></div></section>
      <button class="exit-run" id="exit-run" aria-label="Leave expedition">×</button>
    </main>`;
  bindStick(app.querySelector(".move-stick"), (value) => inputBridge.setMove(value), () => inputBridge.setMove({ x: 0, y: 0 }));
  bindStick(app.querySelector(".aim-stick"), (value) => { inputBridge.setAim(value); inputBridge.setAttack(true); }, () => { inputBridge.setAim({ x: 0, y: 0 }); inputBridge.setAttack(false); });
  app.querySelector("#skill-button")?.addEventListener("pointerdown", () => inputBridge.triggerSkill());
  app.querySelector("#dash-button")?.addEventListener("pointerdown", () => inputBridge.triggerDash());
  app.querySelector("#exit-run")?.addEventListener("click", showClassSelect);
  const inventoryPanel = app.querySelector<HTMLElement>("#inventory-panel");
  const toggleInventory = (open: boolean) => {
    if (!inventoryPanel) return;
    inventoryPanel.hidden = !open;
    runtime?.setGamePaused(open);
    if (!open) inputBridge.reset();
  };
  app.querySelector("#inventory-button")?.addEventListener("click", () => toggleInventory(true));
  app.querySelector("#inventory-close")?.addEventListener("click", () => toggleInventory(false));
  void bootRuntime(classId);
};

const bindStick = (element: Element | null, onMove: (value: Vec2) => void, onRelease: () => void) => {
  if (!(element instanceof HTMLElement)) return;
  const knob = element.querySelector<HTMLElement>("i");
  const move = (event: PointerEvent) => {
    const rect = element.getBoundingClientRect();
    const dx = event.clientX - (rect.left + rect.width / 2), dy = event.clientY - (rect.top + rect.height / 2);
    const length = Math.hypot(dx, dy), max = rect.width * .32, scale = Math.min(1, max / Math.max(1, length));
    knob?.style.setProperty("transform", `translate(${dx * scale}px,${dy * scale}px)`);
    onMove({ x: dx / Math.max(max, length), y: dy / Math.max(max, length) });
  };
  element.addEventListener("pointerdown", (event) => { element.setPointerCapture(event.pointerId); move(event); });
  element.addEventListener("pointermove", (event) => { if (element.hasPointerCapture(event.pointerId)) move(event); });
  const release = (event: PointerEvent) => { if (element.hasPointerCapture(event.pointerId)) element.releasePointerCapture(event.pointerId); knob?.style.removeProperty("transform"); onRelease(); };
  element.addEventListener("pointerup", release); element.addEventListener("pointercancel", release);
};

const updateHud = (snapshot: CombatSnapshot) => {
  lastSnapshot = snapshot;
  const setWidth = (selector: string, value: number) => app.querySelector<HTMLElement>(selector)?.style.setProperty("width", `${Math.max(0, Math.min(100, value))}%`);
  setWidth("#hp-fill", snapshot.player.hp / snapshot.player.maxHp * 100);
  setWidth("#xp-fill", snapshot.player.xp / snapshot.player.xpNext * 100);
  app.querySelector("#level")!.textContent = `LEVEL ${snapshot.player.level}`;
  app.querySelector("#stage-name")!.textContent = `STAGE ${snapshot.stage} · ${snapshot.stageName.toUpperCase()}`;
  app.querySelector("#objective")!.textContent = snapshot.objective;
  app.querySelector("#wave-progress")!.textContent = snapshot.objectiveProgress;
  app.querySelector("#score")!.textContent = snapshot.score.toLocaleString();
  app.querySelector("#gold")!.textContent = snapshot.gold.toLocaleString();
  app.querySelectorAll<HTMLElement>("[data-stage]").forEach((node) => {
    const stage = Number(node.dataset.stage);
    node.classList.toggle("complete", stage < snapshot.stage);
    node.classList.toggle("active", stage === snapshot.stage);
    node.classList.toggle("locked", stage > snapshot.stage);
  });
  renderInventory(snapshot);
  const skill = app.querySelector<HTMLElement>("#skill-cooldown"), dash = app.querySelector<HTMLElement>("#dash-cooldown");
  if (skill) skill.style.setProperty("--cooldown", `${snapshot.player.skillCooldown / CLASSES[snapshot.player.classId].skillCooldown * 100}%`);
  if (dash) dash.style.setProperty("--cooldown", `${snapshot.player.dashCooldown / 2.2 * 100}%`);
  for (const event of snapshot.events) {
    if (event.type === "wave") announce(`WAVE ${event.value} // STAND READY`);
    if (event.type === "stage") announce(`STAGE ${event.value} // ${event.label?.toUpperCase()}`);
    if (event.type === "level") announce(`LEVEL ${event.value} // POWER RESTORED`);
    if (event.type === "loot") announce(`LOOT // ${event.label?.toUpperCase()}`);
    if (event.type === "loot" || event.type === "equip" || event.type === "stage") saveAdventure(snapshot);
  }
  if (snapshot.status !== "playing") showResult(snapshot);
};

const renderInventory = (snapshot: CombatSnapshot) => {
  const nextHash = JSON.stringify([snapshot.inventory, snapshot.equipped, snapshot.gold]);
  if (nextHash === inventoryHash) return;
  inventoryHash = nextHash;
  const summary = app.querySelector<HTMLElement>("#equipment-summary");
  const list = app.querySelector<HTMLElement>("#item-list");
  if (!summary || !list) return;
  const equippedName = (slot: "weapon" | "armor" | "charm") => snapshot.equipped[slot] ? ITEMS[snapshot.equipped[slot]!]?.name || "Unknown" : "Empty";
  summary.innerHTML = `<div><small>WEAPON</small><b>${equippedName("weapon")}</b></div><div><small>ARMOR</small><b>${equippedName("armor")}</b></div><div><small>CHARM</small><b>${equippedName("charm")}</b></div><p>Power ${Math.round(snapshot.player.damage)} · Armor ${snapshot.player.armor} · Speed ${Math.round(snapshot.player.moveSpeed)}</p>`;
  list.innerHTML = snapshot.inventory.map(({ itemId, level }) => {
    const item = ITEMS[itemId]; if (!item) return "";
    const equipped = snapshot.equipped[item.slot] === itemId;
    const stats = [item.power && `+${item.power} power`, item.vitality && `+${item.vitality} vitality`, item.armor && `+${item.armor} armor`, item.speed && `+${item.speed} speed`].filter(Boolean).join(" · ");
    return `<article class="item ${item.rarity}"><span>${item.slot.slice(0, 1).toUpperCase()}</span><div><small>${item.rarity.toUpperCase()} · ${item.slot.toUpperCase()} · LV ${level}</small><b>${item.name}</b><p>${item.description}</p><em>${stats}</em></div><button data-equip="${itemId}" ${equipped ? "disabled" : ""}>${equipped ? "Equipped" : "Equip"}</button></article>`;
  }).join("");
  list.querySelectorAll<HTMLButtonElement>("[data-equip]").forEach((button) => button.addEventListener("click", () => window.dispatchEvent(new CustomEvent("nur:equip", { detail: button.dataset.equip }))));
};

const announce = (message: string) => {
  const element = app.querySelector<HTMLElement>("#announcement");
  if (!element) return;
  element.textContent = message; element.classList.remove("show"); void element.offsetWidth; element.classList.add("show");
};

const showResult = (snapshot: CombatSnapshot) => {
  const result = app.querySelector<HTMLElement>("#result");
  if (!result || !result.hidden) return;
  saveRun(snapshot.player.classId, snapshot.score);
  saveAdventure(snapshot);
  result.hidden = false;
  result.innerHTML = `<div class="result-card"><small>${snapshot.status === "victory" ? "FRONTIER SECURED" : "EXPEDITION ENDED"}</small><h2>${snapshot.status === "victory" ? "The path is open." : "Return stronger."}</h2><p>Score ${snapshot.score.toLocaleString()} · Level ${snapshot.player.level} · ${Math.floor(snapshot.elapsed)} seconds</p><div><button id="retry">Run again</button><button id="classes">Change class</button></div></div>`;
  result.querySelector("#retry")?.addEventListener("click", () => startRun(snapshot.player.classId));
  result.querySelector("#classes")?.addEventListener("click", showClassSelect);
};

window.addEventListener("nur:snapshot", ((event: CustomEvent<CombatSnapshot>) => updateHud(event.detail)) as EventListener);
window.addEventListener("beforeunload", () => { if (lastSnapshot?.status === "playing") stopRuntime(); });
showClassSelect();
