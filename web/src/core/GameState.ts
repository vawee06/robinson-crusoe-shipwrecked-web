import { DIR, START_TILE_X, START_TILE_Y, TILE_SIZE, type Direction } from "./DenseLayout";

export type ScreenMode =
  | "title"
  | "playing"
  | "inventory"
  | "crafting"
  | "clothes"
  | "storage"
  | "map"
  | "weather"
  | "help"
  | "credits"
  | "minigame_coconut"
  | "minigame_net"
  | "minigame_rod"
  | "minigame_hunt"
  | "gameover"
  | "victory";

export type WeatherKind = "sunny" | "breezy" | "rain" | "storm";
export type TideState = "low" | "rising" | "high" | "falling";

export interface SurvivalStats {
  hunger: number; // 0..100 (100 = full)
  thirst: number; // 0..100 (100 = hydrated)
  energy: number; // 0..100 (100 = rested)
  strength: number; // 0..100
  morale: number; // 0..100
  weight: number; // 0..100 (carry load)
}

export interface EquippedClothes {
  hat: number; // itemId or -1
  shirt: number;
  shoes: number;
  trousers: number;
}

export interface MinigameState {
  kind: "coconut" | "net" | "rod" | "hunt" | null;
  angle: number; // 15..80 deg
  power: number; // 20..100
  projX: number;
  projY: number;
  projVx: number;
  projVy: number;
  flying: boolean;
  targetX: number;
  targetY: number;
  hits: number;
  goal: number;
  attemptsLeft: number;
  timer: number;
  message: string;
  targetItemId: number;
  finished: boolean;
  won: boolean;
}

export interface GameState {
  screen: ScreenMode;
  tickCount: number;
  elapsedMs: number;
  day: number;
  dayTimeMinutes: number; // 0..1440 (360 = 06:00 sunrise)
  tideMinutes: number; // 0..120 cycle
  tideState: TideState;
  tideLevel: number; // 0 (low) .. 1 (high)
  weather: WeatherKind;
  weatherTimerMs: number;

  // Player state (world pixels + smooth tile coord)
  playerX: number;
  playerY: number;
  facing: Direction;
  moving: boolean;
  animFrame: number;
  walkSpeed: number;

  // Survival & progression
  stats: SurvivalStats;
  inventory: number[]; // length 120, counts
  storage: number[]; // length 120, house storage counts
  clothes: EquippedClothes;
  builtStructures: number[]; // IDs built (Tent, Cabin, Fire, Bed, Raft, Pirate Ship, etc.)
  explored: Uint8Array; // 180x180 fog-of-war / minimap visited flags (1 = visited)

  // Feedback / status
  toast: string;
  toastTimerMs: number;
  gameOverReason: string;
  immortal: boolean; // debug flag matching data.aa
  soundEnabled: boolean;
  nearObject: {
    tx: number;
    ty: number;
    itemId: number;
    tile: number;
    dist: number;
  } | null;

  // Active minigame
  minigame: MinigameState;

  // Runtime stats for oracle verification
  gatheredCount: number;
  craftedCount: number;
}

export function createEmptyMinigame(): MinigameState {
  return {
    kind: null,
    angle: 45,
    power: 65,
    projX: 0,
    projY: 0,
    projVx: 0,
    projVy: 0,
    flying: false,
    targetX: 130,
    targetY: 70,
    hits: 0,
    goal: 2,
    attemptsLeft: 5,
    timer: 0,
    message: "",
    targetItemId: 1,
    finished: false,
    won: false,
  };
}

export function createInitialState(): GameState {
  return {
    screen: "title",
    tickCount: 0,
    elapsedMs: 0,
    day: 1,
    dayTimeMinutes: 420, // 07:00 AM
    tideMinutes: 20,
    tideState: "rising",
    tideLevel: 0.25,
    weather: "sunny",
    weatherTimerMs: 60_000,

    playerX: START_TILE_X * TILE_SIZE + TILE_SIZE / 2,
    playerY: START_TILE_Y * TILE_SIZE + TILE_SIZE / 2,
    facing: DIR.DOWN,
    moving: false,
    animFrame: 0,
    walkSpeed: 3, // px per 50ms tick -> 60 px/s (~3.75 tiles/s)

    stats: {
      hunger: 92,
      thirst: 90,
      energy: 95,
      strength: 75,
      morale: 85,
      weight: 0,
    },
    inventory: new Array<number>(120).fill(0),
    storage: new Array<number>(120).fill(0),
    clothes: {
      hat: -1,
      shirt: -1,
      shoes: -1,
      trousers: -1,
    },
    builtStructures: [],
    explored: new Uint8Array(180 * 180),

    toast: "",
    toastTimerMs: 0,
    gameOverReason: "",
    immortal: false,
    soundEnabled: true,
    nearObject: null,

    minigame: createEmptyMinigame(),

    gatheredCount: 0,
    craftedCount: 0,
  };
}
