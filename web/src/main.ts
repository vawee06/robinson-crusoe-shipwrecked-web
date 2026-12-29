import "./ui/style.css";
import { FIXED_TICK_MS, ITEM } from "./core/DenseLayout";
import {
  isClothing,
  isEdible,
  type MapLayers,
  type ObjectsData,
  type StringsData,
} from "./core/DataTables";
import { GameRuntime } from "./sim/GameRuntime";
import { checkCraftable, getAllRecipes } from "./sim/LegacyCrafting";
import { isDeepWater, isShallowWater } from "./sim/LegacyWorld";
import { hasSavedGame, loadGame, saveGame } from "./platform/Storage";
import { sound } from "./platform/Audio";
import { loadSpriteAtlas } from "./render/SpriteAtlas";
import { loadHdArt } from "./render/HdArt";
import { IslandRenderer } from "./render/IslandRenderer";

async function loadBinary(url: string): Promise<Uint8Array> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch ${url}: ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

async function loadJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch ${url}: ${res.status}`);
  return (await res.json()) as T;
}

function formatClock(minutes: number): string {
  const m = Math.floor(minutes) % 1440;
  const hh = String(Math.floor(m / 60)).padStart(2, "0");
  const mm = String(m % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}

function vitalColor(v: number): string {
  if (v > 55) return "#4ade80";
  if (v > 25) return "#facc15";
  return "#f87171";
}

function weatherLabel(w: string): string {
  if (w === "sunny") return "Sunny";
  if (w === "breezy") return "Breezy";
  if (w === "rain") return "Rain";
  return "Storm";
}

async function bootstrap(): Promise<void> {
  const stage = document.getElementById("stage")!;
  const uiRoot = document.getElementById("ui-root")!;
  uiRoot.innerHTML = `<div class="title-screen"><div class="title-card"><p>Loading island assets...</p></div></div>`;

  const [atlas, hdArt, objectsData, stringsData, terrain, borders, decor, objects, rocks] =
    await Promise.all([
      loadSpriteAtlas("./assets"),
      loadHdArt("."),
      loadJson<ObjectsData>("./assets/objects.json"),
      loadJson<StringsData>("./assets/strings.json"),
      loadBinary("./assets/map/terrain.bin"),
      loadBinary("./assets/map/borders.bin"),
      loadBinary("./assets/map/decor.bin"),
      loadBinary("./assets/map/objects.bin"),
      loadBinary("./assets/map/rocks.bin"),
    ]);

  const layers: MapLayers = { terrain, borders, decor, objects, rocks };
  const runtime = new GameRuntime(layers, objectsData.objects);
  const renderer = new IslandRenderer(stage, atlas, layers, objectsData.objects, hdArt);
  renderer.setHdMode(hdArt !== null);

  runtime.onEvent = (kind) => {
    const s = runtime.state;
    if (kind === "pickup") {
      sound.playPickup();
      if (s.toast) renderer.addFloatingText(s.toast, s.playerX, s.playerY - 12, "#ffe58f");
    } else if (kind === "craft") {
      sound.playCraft();
      if (s.toast) renderer.addFloatingText(s.toast, s.playerX, s.playerY - 12, "#7ee787");
    } else if (kind === "eat") {
      sound.playEat();
      if (s.toast) renderer.addFloatingText(s.toast, s.playerX, s.playerY - 12, "#9be9ff");
    } else if (kind === "error") {
      sound.playError();
    } else if (kind === "throw") {
      sound.playThrow();
    } else if (kind === "hit") {
      sound.playHit();
    } else if (kind === "win") {
      sound.playWin();
    }
  };

  // Expose debug handle for automated checks
  (window as unknown as { __robinson: unknown }).__robinson = {
    runtime,
    layers,
    renderer,
  };

  let showTouchPad = false;
  let modalFocusIdx = 0;

  function updateModalFocus(): void {
    const rows = uiRoot.querySelectorAll<HTMLElement>(".modal-body .list-row");
    if (rows.length === 0) return;
    modalFocusIdx = ((modalFocusIdx % rows.length) + rows.length) % rows.length;
    rows.forEach((r, i) => r.classList.toggle("kb-focus", i === modalFocusIdx));
    rows[modalFocusIdx]?.scrollIntoView({ block: "nearest" });
  }

  window.addEventListener("resize", () => renderer.resize());

  // Full keyboard navigation (world + shortcuts + modal row selection)
  const keyMap = (code: string, down: boolean): void => {
    const s = runtime.state;
    const inModal =
      s.screen !== "title" &&
      s.screen !== "playing" &&
      !s.screen.startsWith("minigame_");

    if (down && inModal) {
      if (code === "ArrowDown" || code === "KeyS") {
        modalFocusIdx += 1;
        updateModalFocus();
        return;
      }
      if (code === "ArrowUp" || code === "KeyW") {
        modalFocusIdx -= 1;
        updateModalFocus();
        return;
      }
      if (code === "Enter" || code === "Space") {
        const rows = uiRoot.querySelectorAll<HTMLElement>(".modal-body .list-row");
        const btn = rows[modalFocusIdx]?.querySelector<HTMLButtonElement>("button:not(:disabled)");
        btn?.click();
        return;
      }
      if (code === "Escape") {
        s.screen = s.screen === "help" || s.screen === "credits" ? (hasStarted ? "playing" : "title") : "playing";
        s.minigame.kind = null;
        renderUI(true);
        return;
      }
      return;
    }

    if (code === "ArrowUp" || code === "KeyW") runtime.input.up = down;
    else if (code === "ArrowDown" || code === "KeyS") runtime.input.down = down;
    else if (code === "ArrowLeft" || code === "KeyA") runtime.input.left = down;
    else if (code === "ArrowRight" || code === "KeyD") runtime.input.right = down;
    else if (down && (code === "Space" || code === "Enter" || code === "KeyE")) {
      if (s.screen === "playing" || s.screen.startsWith("minigame_")) {
        runtime.interact();
        renderUI(true);
      } else if (s.screen === "title") {
        runtime.newGame();
        renderUI(true);
      }
    } else if (down && code === "Escape") {
      if (s.screen !== "title" && s.screen !== "playing") {
        s.screen = "playing";
        s.minigame.kind = null;
        renderUI(true);
      }
    } else if (down && s.screen === "playing") {
      if (code === "KeyI") { s.screen = "inventory"; modalFocusIdx = 0; renderUI(true); }
      else if (code === "KeyC") { s.screen = "crafting"; modalFocusIdx = 0; renderUI(true); }
      else if (code === "KeyM") { s.screen = "map"; renderUI(true); }
      else if (code === "KeyT") { s.screen = "weather"; renderUI(true); }
      else if (code === "KeyG") { s.screen = "clothes"; modalFocusIdx = 0; renderUI(true); }
      else if (code === "KeyH") { s.screen = "storage"; modalFocusIdx = 0; renderUI(true); }
      else if (code === "KeyR") { runtime.rest(false); renderUI(true); }
      else if (code === "KeyK") { runtime.openCoconutGame(); renderUI(true); }
      else if (code === "KeyU") { runtime.openHuntGame(); renderUI(true); }
      else if (code === "KeyP" || code === "F5") {
        const ok = saveGame(s, layers.objects, runtime.originalObjects);
        runtime.showToast(ok ? "Game saved!" : "Save failed.", 2200);
        renderUI(true);
      }
    }
  };
  window.addEventListener("keydown", (e) => {
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space", "F5"].includes(e.code)) {
      e.preventDefault();
    }
    keyMap(e.code, true);
  });
  window.addEventListener("keyup", (e) => keyMap(e.code, false));

  // Click/tap on world to walk toward target with visual ring marker
  stage.addEventListener("pointerdown", (e) => {
    if (runtime.state.screen !== "playing") return;
    if ((e.target as HTMLElement)?.closest("button, .modal")) return;
    const worldPt = renderer.screenToWorld(e.clientX, e.clientY);
    runtime.input.pointerTarget = worldPt;
    renderer.setWalkMarker(worldPt.x, worldPt.y);
  });

  // UI Rendering (in-place updates during gameplay so clicks are never swallowed by DOM rebuilds)
  let lastRenderedScreen: string = "";
  let lastUiKey = "";
  let minimapCanvas: HTMLCanvasElement | null = null;
  let minigameCanvas: HTMLCanvasElement | null = null;

  function computeNearText(): string {
    const near = runtime.state.nearObject;
    if (near && near.itemId >= 0) {
      const def = runtime.defs[near.itemId];
      return `OK / E: Pick up ${def?.name ?? "Object"}`;
    } else if (near && isShallowWater(near.tile)) {
      return "OK / E: Fish (Net + Potato)";
    } else if (near && isDeepWater(near.tile)) {
      return "OK / E: Fish (Rod + Worms)";
    }
    return "";
  }

  function updatePlayingHudInPlace(): boolean {
    const s = runtime.state;
    const clockEl = document.getElementById("hud-clock");
    if (!clockEl) return false;
    clockEl.textContent = `Day ${s.day} • ${formatClock(s.dayTimeMinutes)}`;
    const weatherEl = document.getElementById("hud-weather");
    if (weatherEl) weatherEl.textContent = weatherLabel(s.weather);
    const tideEl = document.getElementById("hud-tide");
    if (tideEl) tideEl.textContent = `Tide: ${s.tideState}`;

    const setVital = (id: string, val: number) => {
      const numEl = document.getElementById(`vital-num-${id}`);
      const barEl = document.getElementById(`vital-bar-${id}`);
      if (numEl) numEl.textContent = String(Math.round(val));
      if (barEl) {
        barEl.style.width = `${val}%`;
        barEl.style.background = vitalColor(val);
      }
    };
    setVital("food", s.stats.hunger);
    setVital("water", s.stats.thirst);
    setVital("energy", s.stats.energy);
    setVital("morale", s.stats.morale);

    const toastEl = document.getElementById("hud-toast");
    if (toastEl) {
      toastEl.textContent = s.toast;
      toastEl.style.display = s.toast ? "block" : "none";
    }
    const nearBtn = document.getElementById("btn-near");
    const nearText = computeNearText();
    if (nearBtn) {
      nearBtn.textContent = nearText;
      nearBtn.style.display = nearText && s.screen === "playing" ? "inline-flex" : "none";
    }
    const soundBtn = document.getElementById("b-sound");
    if (soundBtn) soundBtn.textContent = s.soundEnabled ? "SFX On" : "SFX Off";
    return true;
  }

  function renderUI(force = false): void {
    const s = runtime.state;
    const key = [
      s.screen,
      s.day,
      Math.floor(s.dayTimeMinutes),
      s.tideState,
      s.weather,
      Math.round(s.stats.hunger),
      Math.round(s.stats.thirst),
      Math.round(s.stats.energy),
      Math.round(s.stats.morale),
      s.toast,
      s.nearObject ? `${s.nearObject.tx},${s.nearObject.ty},${s.nearObject.itemId}` : "",
      s.gatheredCount,
      s.craftedCount,
      s.soundEnabled ? "1" : "0",
    ].join("|");
    if (!force && key === lastUiKey && !s.screen.startsWith("minigame_")) return;
    lastUiKey = key;

    if (!force && s.screen === "playing" && lastRenderedScreen === "playing") {
      if (updatePlayingHudInPlace()) return;
    }

    lastRenderedScreen = s.screen;
    minimapCanvas = null;
    minigameCanvas = null;

    if (s.screen === "title") {
      const canLoad = hasSavedGame();
      const coverSrc = renderer.hdMode && hdArt?.cover ? "./hd/cover.webp" : "./assets/bs/BS0.png";
      uiRoot.innerHTML = `
        <div class="title-screen">
          <div class="title-card">
            <img class="title-art" src="${coverSrc}" alt="Robinson Crusoe Shipwrecked" style="${renderer.hdMode && hdArt?.cover ? "image-rendering:auto;width:210px;height:280px;object-fit:cover;" : ""}" />
            <p class="title-sub">Shipwrecked • ${renderer.hdMode && hdArt?.cover ? "HD Web Port" : "Classic Web Port"}</p>
            <div class="title-actions">
              <button class="btn-primary" id="btn-new">${stringsData.ui.newGame}</button>
              <button id="btn-load" ${canLoad ? "" : "disabled"}>${stringsData.ui.load}</button>
              <button id="btn-help">${stringsData.ui.help}</button>
              <button id="btn-credits">${stringsData.ui.credits}</button>
              <button id="btn-title-hd">${renderer.hdMode ? "Art: HD" : "Art: Classic"}</button>
            </div>
          </div>
        </div>
      `;
      document.getElementById("btn-new")?.addEventListener("click", () => {
        runtime.newGame();
        renderUI(true);
      });
      document.getElementById("btn-load")?.addEventListener("click", () => {
        if (loadGame(runtime.state, layers, runtime.originalObjects)) {
          runtime.state.screen = "playing";
          runtime.showToast(`Loaded Day ${runtime.state.day}!`, 2600);
          renderUI(true);
        }
      });
      document.getElementById("btn-help")?.addEventListener("click", () => {
        runtime.state.screen = "help";
        renderUI(true);
      });
      document.getElementById("btn-credits")?.addEventListener("click", () => {
        runtime.state.screen = "credits";
        renderUI(true);
      });
      document.getElementById("btn-title-hd")?.addEventListener("click", () => {
        renderer.setHdMode(!renderer.hdMode);
        renderUI(true);
      });
      return;
    }

    // Build shared HUD (shown during play & underneath modals)
    const near = s.nearObject;
    let nearText = "";
    if (near && near.itemId >= 0) {
      const def = runtime.defs[near.itemId];
      nearText = `OK / E: Pick up ${def?.name ?? "Object"}`;
    } else if (near && isShallowWater(near.tile)) {
      nearText = "OK / E: Fish (Net + Potato)";
    } else if (near && isDeepWater(near.tile)) {
      nearText = "OK / E: Fish (Rod + Worms)";
    }

    let modalHtml = "";
    if (s.screen === "inventory") {
      const owned = runtime.defs.filter((d) => (s.inventory[d.id] ?? 0) > 0);
      modalHtml = `
        <div class="modal-backdrop">
          <div class="modal">
            <div class="modal-header">
              <h2>${stringsData.ui.inventory} (${owned.length} types • Weight ${s.stats.weight}%)</h2>
              <button data-close="1">Close</button>
            </div>
            <div class="modal-body">
              ${
                owned.length === 0
                  ? `<p>Your backpack is empty. Walk up to items on the beach and press OK / E!</p>`
                  : owned
                      .map((d) => {
                        const qty = s.inventory[d.id];
                        const eat = isEdible(d);
                        const wear = isClothing(d);
                        return `
                        <div class="list-row">
                          <div>
                            <strong>${d.name}</strong> × ${qty}
                            <div class="list-row-meta">
                              ${d.foodValue > 0 ? `Food +${d.foodValue} ` : ""}
                              ${d.waterValue > 0 ? `Water +${d.waterValue} ` : ""}
                              ${d.effectValue !== 0 ? `Energy ${d.effectValue > 0 ? "+" : ""}${d.effectValue}` : ""}
                            </div>
                          </div>
                          <div style="display:flex;gap:6px">
                            ${eat ? `<button data-eat="${d.id}">Eat</button>` : ""}
                            ${wear ? `<button data-equip="${d.id}">Wear</button>` : ""}
                          </div>
                        </div>`;
                      })
                      .join("")
              }
            </div>
          </div>
        </div>
      `;
    } else if (s.screen === "crafting") {
      const recipes = getAllRecipes(runtime.defs);
      modalHtml = `
        <div class="modal-backdrop">
          <div class="modal">
            <div class="modal-header">
              <h2>${stringsData.ui.creations} &amp; ${stringsData.ui.constructions}</h2>
              <button data-close="1">Close</button>
            </div>
            <div class="modal-body">
              ${recipes
                .map((d) => {
                  const check = checkCraftable(s, d.id, runtime.defs);
                  const ingStr = d.recipe
                    .map((r) => {
                      const have = s.inventory[r.id] ?? 0;
                      const nm = runtime.defs[r.id]?.name ?? `#${r.id}`;
                      return `<span class="${have >= r.qty ? "badge-ok" : "badge-miss"}">${nm} ${have}/${r.qty}</span>`;
                    })
                    .join(", ");
                  const toolStr = d.requiredTools
                    .map((t) => {
                      const have = s.inventory[t.id] ?? 0;
                      const nm = runtime.defs[t.id]?.name ?? `#${t.id}`;
                      return `<span class="${have >= t.qty ? "badge-ok" : "badge-miss"}">${nm}</span>`;
                    })
                    .join(", ");
                  return `
                  <div class="list-row">
                    <div>
                      <strong>${d.name}</strong>${d.id === ITEM.PIRATE_SHIP ? " (ESCAPE!)" : ""}
                      <div class="list-row-meta">${ingStr}</div>
                      ${toolStr ? `<div class="list-row-meta">Tools: ${toolStr}</div>` : ""}
                    </div>
                    <button data-craft="${d.id}" ${check.canCraft ? "" : "disabled"}>Craft</button>
                  </div>`;
                })
                .join("")}
            </div>
          </div>
        </div>
      `;
    } else if (s.screen === "clothes") {
      const slots: Array<{ key: "hat" | "shirt" | "trousers" | "shoes"; label: string }> = [
        { key: "hat", label: "Hat" },
        { key: "shirt", label: "Shirt" },
        { key: "trousers", label: "Trousers" },
        { key: "shoes", label: "Shoes" },
      ];
      modalHtml = `
        <div class="modal-backdrop">
          <div class="modal">
            <div class="modal-header">
              <h2>${stringsData.ui.clothes}</h2>
              <button data-close="1">Close</button>
            </div>
            <div class="modal-body">
              ${slots
                .map(({ key: sk, label }) => {
                  const id = s.clothes[sk];
                  const nm = id >= 0 ? runtime.defs[id]?.name ?? "Item" : "None";
                  return `<div class="list-row"><div><strong>${label}:</strong> ${nm}</div>${id >= 0 ? `<button data-unequip="${sk}">Remove</button>` : ""}</div>`;
                })
                .join("")}
            </div>
          </div>
        </div>
      `;
    } else if (s.screen === "storage") {
      const hasShelter =
        s.builtStructures.includes(ITEM.TENT) || s.builtStructures.includes(ITEM.CABIN);
      const owned = runtime.defs.filter((d) => (s.inventory[d.id] ?? 0) > 0);
      const stored = runtime.defs.filter((d) => (s.storage[d.id] ?? 0) > 0);
      modalHtml = `
        <div class="modal-backdrop">
          <div class="modal">
            <div class="modal-header">
              <h2>${stringsData.ui.houseStorage}</h2>
              <button data-close="1">Close</button>
            </div>
            <div class="modal-body">
              ${
                !hasShelter
                  ? `<p>Build a <strong>Tent</strong> or <strong>Cabin</strong> in Creations to unlock House Storage.</p>`
                  : `
                  <strong>In Backpack (click to store 1)</strong>
                  ${owned.map((d) => `<div class="list-row"><span>${d.name} × ${s.inventory[d.id]}</span><button data-store="${d.id}">Store</button></div>`).join("") || `<div class="list-row-meta">Empty</div>`}
                  <strong style="margin-top:8px">In House Storage (click to take 1)</strong>
                  ${stored.map((d) => `<div class="list-row"><span>${d.name} × ${s.storage[d.id]}</span><button data-take="${d.id}">Take</button></div>`).join("") || `<div class="list-row-meta">Empty</div>`}
                  `
              }
            </div>
          </div>
        </div>
      `;
    } else if (s.screen === "map") {
      modalHtml = `
        <div class="modal-backdrop">
          <div class="modal">
            <div class="modal-header">
              <h2>${stringsData.ui.islandMap} (180×180)</h2>
              <button data-close="1">Close</button>
            </div>
            <div class="modal-body" style="align-items:center">
              <canvas id="minimap-cv" class="minimap-canvas"></canvas>
              <div class="list-row-meta">Red dot: Robinson • Yellow: Pirate Shipwreck (NE) • Bright Red: Amber Queen Flag</div>
            </div>
          </div>
        </div>
      `;
    } else if (s.screen === "weather") {
      modalHtml = `
        <div class="modal-backdrop">
          <div class="modal">
            <div class="modal-header">
              <h2>${stringsData.ui.weather} &amp; ${stringsData.ui.tide}</h2>
              <button data-close="1">Close</button>
            </div>
            <div class="modal-body">
              <div class="weather-grid">
                <div class="stat-card"><div>Day</div><div class="big">${s.day}</div></div>
                <div class="stat-card"><div>Clock</div><div class="big">${formatClock(s.dayTimeMinutes)}</div></div>
                <div class="stat-card"><div>Weather</div><div class="big">${weatherLabel(s.weather)}</div></div>
                <div class="stat-card"><div>Tide</div><div class="big">${s.tideState.toUpperCase()}</div></div>
              </div>
              <div class="list-row-meta" style="text-align:center;margin-top:6px">
                High tide floods shoreline wet sand tiles. Storms increase energy drain.
              </div>
            </div>
          </div>
        </div>
      `;
    } else if (s.screen === "help") {
      modalHtml = `
        <div class="modal-backdrop">
          <div class="modal">
            <div class="modal-header">
              <h2>${stringsData.ui.help}</h2>
              <button id="btn-back-help">Close</button>
            </div>
            <div class="modal-body">
              <div class="list-row"><div><strong>Move:</strong> Arrow keys, WASD, tap/click anywhere, or slide on the D-pad (toggle with <strong>Pad</strong>).</div></div>
              <div class="list-row"><div><strong>Interact / Pick up:</strong> Space, Enter, E, green prompt button, or Touch OK button.</div></div>
              <div class="list-row"><div><strong>Goal:</strong> Survive hunger, thirst, and storms. Gather the 6 ship tools (Saw, Hammer, Compass, Map, Sextant, Anchor) and repair the <strong>Pirate Ship</strong>!</div></div>
              <div class="list-row"><div><strong>Minigames:</strong> Throw stones at coconuts (hit twice!), fish in shallow/deep water, or hunt with a bow.</div></div>
              <div class="list-row"><div><strong>Shortcuts:</strong> I = Bag • C = Craft • G = Clothes • H = Storage • M = Map • T = Weather • R = Rest • K = Coconut • U = Hunt • P/F5 = Save • Esc = Close.</div></div>
              <div class="list-row"><div><strong>Menus:</strong> Use Up/Down (or W/S) to highlight rows and Enter/Space to activate.</div></div>
            </div>
          </div>
        </div>
      `;
    } else if (s.screen === "credits") {
      modalHtml = `
        <div class="modal-backdrop">
          <div class="modal">
            <div class="modal-header">
              <h2>${stringsData.ui.credits}</h2>
              <button id="btn-back-credits">Close</button>
            </div>
            <div class="modal-body">
              <p><strong>Original J2ME Game:</strong> Robinson Crusoe: Shipwrecked (2009) by Exkee.</p>
              <p><strong>Web Port:</strong> Reverse-engineered bytecode &amp; assets ported to TypeScript, Vite, PixiJS WebGL &amp; Canvas2D.</p>
            </div>
          </div>
        </div>
      `;
    } else if (s.screen.startsWith("minigame_")) {
      const mg = s.minigame;
      modalHtml = `
        <div class="modal-backdrop">
          <div class="modal">
            <div class="modal-header">
              <h2>${mg.kind?.toUpperCase()} MINIGAME (${mg.hits}/${mg.goal})</h2>
              <button data-close="1">Exit</button>
            </div>
            <div class="modal-body" style="align-items:center">
              <canvas id="minigame-cv" class="minigame-canvas"></canvas>
              <div class="list-row-meta" style="text-align:center">${mg.message}</div>
              <div style="display:flex;gap:8px">
                <button class="btn-primary" id="btn-mg-act">${mg.finished ? "Done" : "OK / Action (Space)"}</button>
              </div>
              <div class="list-row-meta">Attempts left: ${mg.attemptsLeft} ${mg.kind === "coconut" || mg.kind === "hunt" ? `• Angle ${Math.round(mg.angle)}° • Power ${Math.round(mg.power)}%` : ""}</div>
            </div>
          </div>
        </div>
      `;
    } else if (s.screen === "gameover" || s.screen === "victory") {
      const win = s.screen === "victory";
      modalHtml = `
        <div class="modal-backdrop">
          <div class="modal">
            <div class="modal-header">
              <h2>${win ? stringsData.ui.youWon : stringsData.ui.gameOver}</h2>
            </div>
            <div class="modal-body" style="align-items:center;text-align:center">
              <p>${win ? stringsData.ui.winMessage : s.gameOverReason}</p>
              <p>Survived <strong>${s.day}</strong> day(s) • Gathered <strong>${s.gatheredCount}</strong> • Crafted <strong>${s.craftedCount}</strong></p>
              <button class="btn-primary" id="btn-restart">Play Again</button>
            </div>
          </div>
        </div>
      `;
    }

    uiRoot.innerHTML = `
      <div class="hud-top">
        <div class="hud-pills">
          <div class="pill" id="hud-clock">Day ${s.day} • ${formatClock(s.dayTimeMinutes)}</div>
          <div class="pill" id="hud-weather">${weatherLabel(s.weather)}</div>
          <div class="pill" id="hud-tide">Tide: ${s.tideState}</div>
        </div>
        <div class="hud-vitals">
          <div class="vital"><div class="vital-label"><span>Food</span><span id="vital-num-food">${Math.round(s.stats.hunger)}</span></div><div class="vital-track"><div class="vital-fill" id="vital-bar-food" style="width:${s.stats.hunger}%;background:${vitalColor(s.stats.hunger)}"></div></div></div>
          <div class="vital"><div class="vital-label"><span>Water</span><span id="vital-num-water">${Math.round(s.stats.thirst)}</span></div><div class="vital-track"><div class="vital-fill" id="vital-bar-water" style="width:${s.stats.thirst}%;background:${vitalColor(s.stats.thirst)}"></div></div></div>
          <div class="vital"><div class="vital-label"><span>Energy</span><span id="vital-num-energy">${Math.round(s.stats.energy)}</span></div><div class="vital-track"><div class="vital-fill" id="vital-bar-energy" style="width:${s.stats.energy}%;background:${vitalColor(s.stats.energy)}"></div></div></div>
          <div class="vital"><div class="vital-label"><span>Morale</span><span id="vital-num-morale">${Math.round(s.stats.morale)}</span></div><div class="vital-track"><div class="vital-fill" id="vital-bar-morale" style="width:${s.stats.morale}%;background:${vitalColor(s.stats.morale)}"></div></div></div>
        </div>
      </div>

      <div class="toast-area">
        <div class="toast" id="hud-toast" style="display:${s.toast ? "block" : "none"}">${s.toast}</div>
        <button class="near-prompt" id="btn-near" style="display:${nearText && s.screen === "playing" ? "inline-flex" : "none"}">${nearText}</button>
      </div>

      <div class="touch-controls ${showTouchPad ? "visible" : ""}" id="touch-controls">
        <div class="dpad" id="touch-dpad">
          <div></div><button data-dir="up" aria-label="Move Up">▲</button><div></div>
          <button data-dir="left" aria-label="Move Left">◀</button><div></div><button data-dir="right" aria-label="Move Right">▶</button>
          <div></div><button data-dir="down" aria-label="Move Down">▼</button><div></div>
        </div>
        <button class="touch-ok" id="btn-touch-ok" aria-label="Interact">OK</button>
      </div>

      <div class="hud-bottom">
        <button id="b-inv" title="Shortcut: I">Bag</button>
        <button id="b-craft" title="Shortcut: C">Craft</button>
        <button id="b-clothes" title="Shortcut: G">Clothes</button>
        <button id="b-store" title="Shortcut: H">Storage</button>
        <button id="b-map" title="Shortcut: M">Map</button>
        <button id="b-weather" title="Shortcut: T">Weather</button>
        <button id="b-rest" title="Shortcut: R">Rest</button>
        <button id="b-coco" title="Shortcut: K">Coconut</button>
        <button id="b-hunt" title="Shortcut: U">Hunt</button>
        <button id="b-save" title="Shortcut: P / F5">Save</button>
        <button id="b-pad" title="Toggle Touch D-Pad">${showTouchPad ? "Pad On" : "Pad"}</button>
        <button id="b-hd" title="Toggle HD / Classic Art">${renderer.hdMode ? "HD On" : "Classic"}</button>
        <button id="b-sound">${s.soundEnabled ? "SFX On" : "SFX Off"}</button>
      </div>
      ${modalHtml}
    `;

    // Wire bottom bar buttons
    document.getElementById("b-inv")?.addEventListener("click", () => { s.screen = "inventory"; modalFocusIdx = 0; renderUI(true); });
    document.getElementById("b-craft")?.addEventListener("click", () => { s.screen = "crafting"; modalFocusIdx = 0; renderUI(true); });
    document.getElementById("b-clothes")?.addEventListener("click", () => { s.screen = "clothes"; modalFocusIdx = 0; renderUI(true); });
    document.getElementById("b-store")?.addEventListener("click", () => { s.screen = "storage"; modalFocusIdx = 0; renderUI(true); });
    document.getElementById("b-map")?.addEventListener("click", () => { s.screen = "map"; renderUI(true); });
    document.getElementById("b-weather")?.addEventListener("click", () => { s.screen = "weather"; renderUI(true); });
    document.getElementById("b-rest")?.addEventListener("click", () => { runtime.rest(false); renderUI(true); });
    document.getElementById("b-coco")?.addEventListener("click", () => { runtime.openCoconutGame(); renderUI(true); });
    document.getElementById("b-hunt")?.addEventListener("click", () => { runtime.openHuntGame(); renderUI(true); });
    document.getElementById("b-save")?.addEventListener("click", () => {
      const ok = saveGame(s, layers.objects, runtime.originalObjects);
      runtime.showToast(ok ? "Game saved!" : "Save failed.", 2200);
      renderUI(true);
    });
    document.getElementById("b-pad")?.addEventListener("click", () => {
      showTouchPad = !showTouchPad;
      const tc = document.getElementById("touch-controls");
      if (tc) tc.classList.toggle("visible", showTouchPad);
      const bp = document.getElementById("b-pad");
      if (bp) bp.textContent = showTouchPad ? "Pad On" : "Pad";
    });
    document.getElementById("b-hd")?.addEventListener("click", () => {
      renderer.setHdMode(!renderer.hdMode);
      const bh = document.getElementById("b-hd");
      if (bh) bh.textContent = renderer.hdMode ? "HD On" : "Classic";
      runtime.showToast(renderer.hdMode ? "HD Art enabled" : "Classic J2ME Pixel Art enabled", 1800);
      renderUI(true);
    });
    document.getElementById("b-sound")?.addEventListener("click", () => {
      s.soundEnabled = !s.soundEnabled;
      sound.enabled = s.soundEnabled;
      renderUI(true);
    });
    document.getElementById("btn-near")?.addEventListener("click", () => { runtime.interact(); renderUI(true); });
    document.getElementById("btn-touch-ok")?.addEventListener("click", () => { runtime.interact(); renderUI(true); });
    document.getElementById("btn-mg-act")?.addEventListener("click", () => { runtime.interact(); renderUI(true); });
    document.getElementById("btn-restart")?.addEventListener("click", () => { runtime.newGame(); renderUI(true); });
    document.getElementById("btn-back-help")?.addEventListener("click", () => {
      s.screen = s.tickCount > 5 && s.gatheredCount >= 0 && hasStarted ? "playing" : "title";
      renderUI(true);
    });
    document.getElementById("btn-back-credits")?.addEventListener("click", () => {
      s.screen = "title";
      renderUI(true);
    });

    // Slide-friendly Touch D-pad bindings
    const dpad = document.getElementById("touch-dpad");
    if (dpad) {
      const clearDirs = () => {
        runtime.input.up = false;
        runtime.input.down = false;
        runtime.input.left = false;
        runtime.input.right = false;
        dpad.querySelectorAll("button").forEach((b) => b.classList.remove("active"));
      };
      const applyFromPoint = (clientX: number, clientY: number) => {
        clearDirs();
        const el = document.elementFromPoint(clientX, clientY)?.closest<HTMLButtonElement>("[data-dir]");
        if (!el) return;
        const dir = el.dataset.dir as "up" | "down" | "left" | "right";
        runtime.input[dir] = true;
        el.classList.add("active");
      };
      dpad.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        dpad.setPointerCapture(e.pointerId);
        applyFromPoint(e.clientX, e.clientY);
      });
      dpad.addEventListener("pointermove", (e) => {
        if (e.buttons === 0 && e.pointerType === "mouse") return;
        if (!dpad.hasPointerCapture(e.pointerId)) return;
        applyFromPoint(e.clientX, e.clientY);
      });
      dpad.addEventListener("pointerup", clearDirs);
      dpad.addEventListener("pointercancel", clearDirs);
    }

    // Modal action bindings
    uiRoot.querySelectorAll<HTMLButtonElement>("[data-close]").forEach((b) => {
      b.addEventListener("click", () => {
        s.screen = "playing";
        s.minigame.kind = null;
        renderUI(true);
      });
    });
    uiRoot.querySelectorAll<HTMLButtonElement>("[data-eat]").forEach((b) => {
      b.addEventListener("click", () => { runtime.consume(Number(b.dataset.eat)); renderUI(true); });
    });
    uiRoot.querySelectorAll<HTMLButtonElement>("[data-equip]").forEach((b) => {
      b.addEventListener("click", () => { runtime.equip(Number(b.dataset.equip)); renderUI(true); });
    });
    uiRoot.querySelectorAll<HTMLButtonElement>("[data-unequip]").forEach((b) => {
      b.addEventListener("click", () => {
        runtime.unequip(b.dataset.unequip as "hat" | "shirt" | "shoes" | "trousers");
        renderUI(true);
      });
    });
    uiRoot.querySelectorAll<HTMLButtonElement>("[data-craft]").forEach((b) => {
      b.addEventListener("click", () => { runtime.craft(Number(b.dataset.craft)); renderUI(true); });
    });
    uiRoot.querySelectorAll<HTMLButtonElement>("[data-store]").forEach((b) => {
      b.addEventListener("click", () => { runtime.store(Number(b.dataset.store), 1, true); renderUI(true); });
    });
    uiRoot.querySelectorAll<HTMLButtonElement>("[data-take]").forEach((b) => {
      b.addEventListener("click", () => { runtime.store(Number(b.dataset.take), 1, false); renderUI(true); });
    });

    if (s.screen === "map") {
      minimapCanvas = document.getElementById("minimap-cv") as HTMLCanvasElement | null;
      if (minimapCanvas) renderer.renderMinimap(minimapCanvas, s);
    }
    if (s.screen.startsWith("minigame_")) {
      minigameCanvas = document.getElementById("minigame-cv") as HTMLCanvasElement | null;
      if (minigameCanvas) renderer.renderMinigame(minigameCanvas, s);
    }
  }

  let hasStarted = false;
  let accMs = 0;
  let lastTs = performance.now();

  renderUI(true);

  function loop(now: number): void {
    const dt = Math.min(100, now - lastTs);
    lastTs = now;
    accMs += dt;

    if (runtime.state.screen === "playing") hasStarted = true;

    while (accMs >= FIXED_TICK_MS) {
      runtime.tick(FIXED_TICK_MS);
      accMs -= FIXED_TICK_MS;
    }

    renderer.render(runtime.state, now / 1000);
    if (minigameCanvas && runtime.state.screen.startsWith("minigame_")) {
      renderer.renderMinigame(minigameCanvas, runtime.state);
    }
    renderUI(false);

    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
}

bootstrap().catch((err) => {
  console.error("Failed to start Robinson Crusoe web port:", err);
  const root = document.getElementById("ui-root");
  if (root) {
    root.innerHTML = `<div class="title-screen"><div class="title-card"><h2>Error</h2><p>${String(err)}</p></div></div>`;
  }
});
