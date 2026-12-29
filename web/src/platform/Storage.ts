import { SAVE_KEY } from "../core/DenseLayout";
import type { GameState } from "../core/GameState";
import type { MapLayers } from "../core/DataTables";

interface SavedPayload {
  version: 1;
  day: number;
  dayTimeMinutes: number;
  tideMinutes: number;
  weather: GameState["weather"];
  playerX: number;
  playerY: number;
  facing: GameState["facing"];
  stats: GameState["stats"];
  inventory: number[];
  storage: number[];
  clothes: GameState["clothes"];
  builtStructures: number[];
  gatheredCount: number;
  craftedCount: number;
  /** Sparse diff of removed/modified object bytes (index -> value) */
  objectDiff: Array<[number, number]>;
}

export function hasSavedGame(): boolean {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem(SAVE_KEY) !== null;
  } catch {
    return false;
  }
}

export function saveGame(
  state: GameState,
  currentObjects: Uint8Array,
  originalObjects: Uint8Array,
): boolean {
  try {
    const objectDiff: Array<[number, number]> = [];
    for (let i = 0; i < currentObjects.length; i++) {
      if (currentObjects[i] !== originalObjects[i]) {
        objectDiff.push([i, currentObjects[i]]);
      }
    }
    const payload: SavedPayload = {
      version: 1,
      day: state.day,
      dayTimeMinutes: state.dayTimeMinutes,
      tideMinutes: state.tideMinutes,
      weather: state.weather,
      playerX: state.playerX,
      playerY: state.playerY,
      facing: state.facing,
      stats: { ...state.stats },
      inventory: [...state.inventory],
      storage: [...state.storage],
      clothes: { ...state.clothes },
      builtStructures: [...state.builtStructures],
      gatheredCount: state.gatheredCount,
      craftedCount: state.craftedCount,
      objectDiff,
    };
    localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function loadGame(
  state: GameState,
  layers: MapLayers,
  originalObjects: Uint8Array,
): boolean {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return false;
    const payload = JSON.parse(raw) as SavedPayload;
    if (!payload || payload.version !== 1) return false;

    state.day = payload.day;
    state.dayTimeMinutes = payload.dayTimeMinutes;
    state.tideMinutes = payload.tideMinutes;
    state.weather = payload.weather;
    state.playerX = payload.playerX;
    state.playerY = payload.playerY;
    state.facing = payload.facing;
    state.stats = { ...payload.stats };
    state.inventory = [...payload.inventory];
    state.storage = [...payload.storage];
    state.clothes = { ...payload.clothes };
    state.builtStructures = [...payload.builtStructures];
    state.gatheredCount = payload.gatheredCount ?? 0;
    state.craftedCount = payload.craftedCount ?? 0;

    layers.objects.set(originalObjects);
    for (const [idx, val] of payload.objectDiff ?? []) {
      if (idx >= 0 && idx < layers.objects.length) {
        layers.objects[idx] = val;
      }
    }
    return true;
  } catch {
    return false;
  }
}

export function clearSavedGame(): void {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    // ignore storage errors
  }
}
