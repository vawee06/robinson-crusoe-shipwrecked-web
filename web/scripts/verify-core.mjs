import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = path.resolve(__dirname, "..");
const ASSETS = path.join(WEB_DIR, "public", "assets");

// Bundle GameRuntime + helpers in-memory via esbuild
const entryCode = `
export { GameRuntime } from "./src/sim/GameRuntime";
export { isTileWalkable, getTile, getObjectItemId, tileIndex } from "./src/sim/LegacyWorld";
export { checkCraftable, craftItem, equipClothing, transferStorage } from "./src/sim/LegacyCrafting";
export { consumeItem, restPlayer, tickSurvivalStats } from "./src/sim/LegacySurvival";
export { startCoconutMinigame, fireMinigameAction, tickMinigame } from "./src/sim/LegacyMinigames";
export { saveGame, loadGame } from "./src/platform/Storage";
export { ITEM, MAP_SIZE, TERRAIN, TILE_SIZE } from "./src/core/DenseLayout";
`;

const built = await esbuild.build({
  stdin: {
    contents: entryCode,
    resolveDir: WEB_DIR,
    loader: "ts",
  },
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
});

const dataUrl =
  "data:text/javascript;base64," + Buffer.from(built.outputFiles[0].text).toString("base64");
const mod = await import(dataUrl);

const objectsData = JSON.parse(fs.readFileSync(path.join(ASSETS, "objects.json"), "utf8"));
const defs = objectsData.objects;

function loadLayers() {
  const rd = (fn) => new Uint8Array(fs.readFileSync(path.join(ASSETS, "map", fn)));
  return {
    terrain: rd("terrain.bin"),
    borders: rd("borders.bin"),
    decor: rd("decor.bin"),
    objects: rd("objects.bin"),
    rocks: rd("rocks.bin"),
  };
}

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  PASS  ${name}`);
}

console.log("Running Robinson Crusoe: Shipwrecked core oracle tests...\n");

test("Map layers are 180x180 and border is deep water (tile 6)", () => {
  const layers = loadLayers();
  assert.equal(layers.terrain.length, mod.MAP_SIZE);
  assert.equal(layers.borders.length, mod.MAP_SIZE);
  assert.equal(layers.decor.length, mod.MAP_SIZE);
  assert.equal(layers.objects.length, mod.MAP_SIZE);
  assert.equal(layers.rocks.length, mod.MAP_SIZE);
  assert.equal(mod.getTile(layers, 0, 0), mod.TERRAIN.DEEP_WATER);
  assert.equal(mod.getTile(layers, 179, 179), mod.TERRAIN.DEEP_WATER);
});

test("Unique story objects exist exactly once (Flag, Shipwreck, Tools)", () => {
  const layers = loadLayers();
  const countItem = (id) => {
    let n = 0;
    for (let i = 0; i < layers.objects.length; i++) {
      if (layers.objects[i] === id + 1) n++;
    }
    return n;
  };
  assert.equal(countItem(mod.ITEM.FLAG), 1);
  assert.equal(countItem(mod.ITEM.PIRATE_SHIPWRECK), 1);
  assert.equal(countItem(mod.ITEM.PIRATE_SHIP), 0);
  assert.equal(countItem(mod.ITEM.SEXTANT), 1);
  assert.equal(countItem(mod.ITEM.MAP), 1);
  assert.equal(countItem(mod.ITEM.KNIFE), 1);
  assert.equal(countItem(mod.ITEM.HAMMER), 1);
  assert.equal(countItem(mod.ITEM.SAW), 1);
  assert.equal(countItem(mod.ITEM.ANCHOR), 1);
  assert.equal(countItem(mod.ITEM.COMPASS), 1);
});

test("Robinson spawns on dry walkable tile and deep water blocks walking", () => {
  const layers = loadLayers();
  const rt = new mod.GameRuntime(layers, defs, 42);
  const tx = Math.floor(rt.state.playerX / mod.TILE_SIZE);
  const ty = Math.floor(rt.state.playerY / mod.TILE_SIZE);
  assert.equal(mod.isTileWalkable(layers, tx, ty, 0), true);
  assert.equal(mod.isTileWalkable(layers, 0, 0, 0), false);
});

test("Crafting Axe follows objects.csv recipe (1 Stone + 1 Branch + 1 Vine)", () => {
  const rt = new mod.GameRuntime(loadLayers(), defs, 1);
  rt.newGame();
  rt.state.inventory[mod.ITEM.STONE] = 1;
  rt.state.inventory[mod.ITEM.BRANCH] = 1;
  rt.state.inventory[mod.ITEM.VINE] = 1;
  const check = mod.checkCraftable(rt.state, mod.ITEM.AXE, defs);
  assert.equal(check.canCraft, true);
  const res = mod.craftItem(rt.state, mod.ITEM.AXE, defs);
  assert.equal(res.ok, true);
  assert.equal(res.victory, false);
  assert.equal(rt.state.inventory[mod.ITEM.AXE], 1);
  assert.equal(rt.state.inventory[mod.ITEM.STONE], 0);
  assert.equal(rt.state.inventory[mod.ITEM.BRANCH], 0);
  assert.equal(rt.state.inventory[mod.ITEM.VINE], 0);
});

test("Crafting Pirate Ship requires tools, keeps tools, and triggers victory", () => {
  const rt = new mod.GameRuntime(loadLayers(), defs, 1);
  rt.newGame();
  const shipDef = defs[mod.ITEM.PIRATE_SHIP];
  for (const r of shipDef.recipe) rt.state.inventory[r.id] = r.qty;
  // Missing tools should fail
  assert.equal(mod.checkCraftable(rt.state, mod.ITEM.PIRATE_SHIP, defs).canCraft, false);
  for (const t of shipDef.requiredTools) rt.state.inventory[t.id] = t.qty;
  assert.equal(mod.checkCraftable(rt.state, mod.ITEM.PIRATE_SHIP, defs).canCraft, true);
  const res = mod.craftItem(rt.state, mod.ITEM.PIRATE_SHIP, defs);
  assert.equal(res.ok, true);
  assert.equal(res.victory, true);
  // Required tools are preserved
  for (const t of shipDef.requiredTools) {
    assert.equal(rt.state.inventory[t.id], t.qty);
  }
});

test("Eating Mango restores food/water; Red Mushroom poisons (-50 energy)", () => {
  const rt = new mod.GameRuntime(loadLayers(), defs, 1);
  rt.newGame();
  rt.state.stats.hunger = 50;
  rt.state.stats.thirst = 50;
  rt.state.inventory[mod.ITEM.MANGO] = 1;
  const r1 = mod.consumeItem(rt.state, mod.ITEM.MANGO, defs);
  assert.equal(r1.ok, true);
  assert.equal(rt.state.stats.hunger, 53); // Mango foodValue=3
  assert.equal(rt.state.stats.thirst, 65); // Mango waterValue=15

  rt.state.stats.energy = 80;
  rt.state.inventory[31] = 1; // Red mushroom (effectValue = -50)
  const r2 = mod.consumeItem(rt.state, 31, defs);
  assert.equal(r2.ok, true);
  assert.equal(rt.state.stats.energy, 30);
});

test("Survival exhaustion triggers gameover unless immortal flag is set", () => {
  const rt = new mod.GameRuntime(loadLayers(), defs, 1);
  rt.newGame();
  rt.state.stats.thirst = 0.01;
  rt.state.immortal = true;
  assert.equal(mod.tickSurvivalStats(rt.state, 1000, defs).dead, false);
  rt.state.immortal = false;
  assert.equal(mod.tickSurvivalStats(rt.state, 1000, defs).dead, true);
});

test("Tide cycle oscillates cleanly between low and high", () => {
  const rt = new mod.GameRuntime(loadLayers(), defs, 1);
  rt.newGame();
  let sawLow = false;
  let sawHigh = false;
  for (let i = 0; i < 4000; i++) {
    rt.tick(50);
    if (rt.state.tideState === "low") sawLow = true;
    if (rt.state.tideState === "high") sawHigh = true;
  }
  assert.equal(sawLow, true);
  assert.equal(sawHigh, true);
});

test("Save/load round-trip preserves state and sparse object diffs", () => {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
    removeItem: (k) => store.delete(k),
  };
  const layers = loadLayers();
  const rt = new mod.GameRuntime(layers, defs, 1);
  rt.newGame();
  rt.state.day = 5;
  rt.state.inventory[mod.ITEM.KNIFE] = 1;
  const removedIdx = layers.objects.findIndex((b) => b > 0);
  layers.objects[removedIdx] = 0;
  assert.equal(mod.saveGame(rt.state, layers.objects, rt.originalObjects), true);

  const layers2 = loadLayers();
  const rt2 = new mod.GameRuntime(layers2, defs, 1);
  assert.equal(mod.loadGame(rt2.state, layers2, rt2.originalObjects), true);
  assert.equal(rt2.state.day, 5);
  assert.equal(rt2.state.inventory[mod.ITEM.KNIFE], 1);
  assert.equal(layers2.objects[removedIdx], 0);
});

test("House storage requires Tent or Cabin before transferring items", () => {
  const rt = new mod.GameRuntime(loadLayers(), defs, 1);
  rt.newGame();
  rt.state.inventory[mod.ITEM.STONE] = 4;
  assert.equal(mod.transferStorage(rt.state, mod.ITEM.STONE, 2, true, defs).ok, false);
  rt.state.builtStructures.push(mod.ITEM.TENT);
  assert.equal(mod.transferStorage(rt.state, mod.ITEM.STONE, 2, true, defs).ok, true);
  assert.equal(rt.state.inventory[mod.ITEM.STONE], 2);
  assert.equal(rt.state.storage[mod.ITEM.STONE], 2);
});

console.log(`\nAll ${passed} verification tests passed!`);
