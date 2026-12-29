import {
  DAY_LENGTH_MS,
  ITEM,
  MAP_HEIGHT,
  MAP_WIDTH,
  TERRAIN,
  TIDE_CYCLE_MINUTES,
  TILE_SIZE,
  WATER_TILES,
  SHALLOW_WATER_TILES,
  DEEP_WATER_TILES,
} from "../core/DenseLayout";
import type { MapLayers, ObjectDef } from "../core/DataTables";
import type { GameState, TideState, WeatherKind } from "../core/GameState";
import type { DeterministicRng } from "../platform/Rng";

/** Tile coordinate to flat array index (180x180 row-major). */
export function tileIndex(tx: number, ty: number): number {
  return ty * MAP_WIDTH + tx;
}

export function inBounds(tx: number, ty: number): boolean {
  return tx >= 0 && ty >= 0 && tx < MAP_WIDTH && ty < MAP_HEIGHT;
}

export function getTile(layers: MapLayers, tx: number, ty: number): number {
  if (!inBounds(tx, ty)) return TERRAIN.DEEP_WATER;
  return layers.terrain[tileIndex(tx, ty)];
}

export function getRock(layers: MapLayers, tx: number, ty: number): number {
  if (!inBounds(tx, ty)) return 0;
  return layers.rocks[tileIndex(tx, ty)];
}

/** Raw object byte in BIGislandObjects.byt (0 = empty, 1..99 = itemId + 1). */
export function getObjectByte(layers: MapLayers, tx: number, ty: number): number {
  if (!inBounds(tx, ty)) return 0;
  return layers.objects[tileIndex(tx, ty)];
}

/** Convert map object byte to 0-based objects.csv ID, or -1 if none. */
export function getObjectItemId(layers: MapLayers, tx: number, ty: number): number {
  const b = getObjectByte(layers, tx, ty);
  return b > 0 ? b - 1 : -1;
}

/**
 * Check if a tile is walkable for Robinson.
 * Matches BIGislandFULL terrain + BIGislandRocks collision + high-tide coastal flooding.
 */
export function isTileWalkable(
  layers: MapLayers,
  tx: number,
  ty: number,
  tideLevel: number,
): boolean {
  if (!inBounds(tx, ty)) return false;
  const idx = tileIndex(tx, ty);
  const t = layers.terrain[idx];
  if (WATER_TILES.has(t)) return false;
  // At very high tide (>0.82), wet sand (tile 8) floods along shorelines
  if (t === TERRAIN.WET_SAND && tideLevel > 0.82) {
    // Only flood if adjacent to water
    if (
      WATER_TILES.has(getTile(layers, tx - 1, ty)) ||
      WATER_TILES.has(getTile(layers, tx + 1, ty)) ||
      WATER_TILES.has(getTile(layers, tx, ty - 1)) ||
      WATER_TILES.has(getTile(layers, tx, ty + 1))
    ) {
      return false;
    }
  }
  // Solid rock layer blocks movement
  if (layers.rocks[idx] > 0) return false;
  return true;
}

/** Find a valid dry walkable spawn tile nearest to (targetTx, targetTy). */
export function findNearestWalkableTile(
  layers: MapLayers,
  targetTx: number,
  targetTy: number,
): { tx: number; ty: number } {
  if (isTileWalkable(layers, targetTx, targetTy, 0)) {
    return { tx: targetTx, ty: targetTy };
  }
  for (let r = 1; r <= 20; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
        const nx = targetTx + dx;
        const ny = targetTy + dy;
        if (isTileWalkable(layers, nx, ny, 0)) {
          return { tx: nx, ty: ny };
        }
      }
    }
  }
  return { tx: targetTx, ty: targetTy };
}

/** Update fog-of-war explored tiles around the player. */
export function revealAroundPlayer(state: GameState, radius = 6): void {
  const ptx = Math.floor(state.playerX / TILE_SIZE);
  const pty = Math.floor(state.playerY / TILE_SIZE);
  const r2 = radius * radius;
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (dx * dx + dy * dy > r2) continue;
      const nx = ptx + dx;
      const ny = pty + dy;
      if (inBounds(nx, ny)) {
        state.explored[tileIndex(nx, ny)] = 1;
      }
    }
  }
}

/** Scan a 3x3 neighborhood (plus player tile) for the nearest interactable object or water tile. */
export function scanNearbyObject(
  state: GameState,
  layers: MapLayers,
): GameState["nearObject"] {
  const ptx = Math.floor(state.playerX / TILE_SIZE);
  const pty = Math.floor(state.playerY / TILE_SIZE);
  let best: GameState["nearObject"] = null;
  let bestScore = Infinity;

  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const tx = ptx + dx;
      const ty = pty + dy;
      if (!inBounds(tx, ty)) continue;
      const itemId = getObjectItemId(layers, tx, ty);
      const tile = getTile(layers, tx, ty);
      const dist = Math.hypot(dx, dy);

      if (itemId >= 0 && itemId !== 95) {
        // Prioritize world objects over water fishing prompts (skip id 95 'dummi' multi-tile footprint markers)
        const score = dist;
        if (score < bestScore) {
          bestScore = score;
          best = { tx, ty, itemId, tile, dist };
        }
      } else if (
        best === null &&
        (SHALLOW_WATER_TILES.has(tile) || DEEP_WATER_TILES.has(tile)) &&
        (dx !== 0 || dy !== 0)
      ) {
        const score = dist + 10;
        if (score < bestScore) {
          bestScore = score;
          best = { tx, ty, itemId: -1, tile, dist };
        }
      }
    }
  }
  return best;
}

/** Advance island day/time, tide oscillation, and weather cycle. */
export function tickWorldClock(
  state: GameState,
  dtMs: number,
  rng: DeterministicRng,
): { tideChanged: boolean; newDay: boolean } {
  const minutesPerMs = 1440 / DAY_LENGTH_MS;
  const dMin = dtMs * minutesPerMs;
  let newDay = false;

  state.dayTimeMinutes += dMin;
  if (state.dayTimeMinutes >= 1440) {
    state.dayTimeMinutes -= 1440;
    state.day += 1;
    newDay = true;
  }

  // Tide cycle (sinusoidal 0..1 over TIDE_CYCLE_MINUTES)
  const prevState: TideState = state.tideState;
  state.tideMinutes = (state.tideMinutes + dMin) % TIDE_CYCLE_MINUTES;
  const phase = (state.tideMinutes / TIDE_CYCLE_MINUTES) * Math.PI * 2;
  state.tideLevel = 0.5 - 0.5 * Math.cos(phase);
  if (state.tideLevel < 0.2) state.tideState = "low";
  else if (state.tideLevel > 0.8) state.tideState = "high";
  else if (Math.sin(phase) >= 0) state.tideState = "rising";
  else state.tideState = "falling";

  // Weather changes roughly every 50-90 seconds
  state.weatherTimerMs -= dtMs;
  if (state.weatherTimerMs <= 0) {
    const roll = rng.nextFloat();
    let next: WeatherKind = "sunny";
    if (roll < 0.5) next = "sunny";
    else if (roll < 0.78) next = "breezy";
    else if (roll < 0.93) next = "rain";
    else next = "storm";
    state.weather = next;
    state.weatherTimerMs = 45_000 + rng.nextInt(45_000);
  }

  return { tideChanged: prevState !== state.tideState, newDay };
}

/** Pick up an object from the map if Robinson has the required harvest tool (or none needed). */
export function pickupObject(
  state: GameState,
  layers: MapLayers,
  defs: ObjectDef[],
  tx: number,
  ty: number,
): { ok: boolean; itemId: number; message: string } {
  const itemId = getObjectItemId(layers, tx, ty);
  if (itemId < 0 || itemId >= defs.length) {
    return { ok: false, itemId: -1, message: "Nothing to pick up." };
  }
  const def = defs[itemId];

  // Pirate shipwreck cannot be picked up — prompt to repair/inspect
  if (itemId === ITEM.PIRATE_SHIPWRECK) {
    return {
      ok: false,
      itemId,
      message: "Pirate shipwreck! Gather parts and craft Pirate ship to escape.",
    };
  }
  if (itemId === ITEM.BROKEN_RAFT) {
    return {
      ok: false,
      itemId,
      message: "Broken raft! Craft Raft in Creations to repair it.",
    };
  }

  // Check harvest tool from objects.csv row 0 (e.g., Knife=76, Machete=96)
  if (def.harvestTool > 0 && state.inventory[def.harvestTool] <= 0) {
    const toolName = defs[def.harvestTool]?.name ?? `Tool #${def.harvestTool}`;
    // Allow gathering common basic items (food/shells/wood) even if bare-handed for smoother flow
    const isHardTool = def.harvestTool === ITEM.KNIFE || def.harvestTool === 96;
    if (isHardTool && def.foodValue <= 0 && def.waterValue <= 0) {
      return {
        ok: false,
        itemId,
        message: `You need a ${toolName} to collect ${def.name}.`,
      };
    }
  }

  // Collect item into inventory and remove from world map
  layers.objects[tileIndex(tx, ty)] = 0;
  state.inventory[itemId] = (state.inventory[itemId] ?? 0) + 1;
  state.gatheredCount += 1;

  // Special flavor bonus for picking up the Amber Queen flag
  if (itemId === ITEM.FLAG) {
    state.stats.morale = Math.min(100, state.stats.morale + 15);
    return { ok: true, itemId, message: "Found the Amber Queen Flag! (+15 Morale)" };
  }

  return { ok: true, itemId, message: `Picked up ${def.name}` };
}

export function isShallowWater(tile: number): boolean {
  return SHALLOW_WATER_TILES.has(tile);
}

export function isDeepWater(tile: number): boolean {
  return DEEP_WATER_TILES.has(tile);
}
