/**
 * Core layout constants reverse-engineered from Robinson Crusoe: Shipwrecked (Exkee, 2009).
 * Original map layers are 180 x 180 unsigned byte grids (32,400 bytes each).
 * Original screen viewport is 176 x 220 px with 16 x 16 px tiles.
 */
export const MAP_WIDTH = 180;
export const MAP_HEIGHT = 180;
export const MAP_SIZE = MAP_WIDTH * MAP_HEIGHT; // 32400
export const TILE_SIZE = 16;

export const VIEW_WIDTH = 176;
export const VIEW_HEIGHT = 220;

export const FIXED_TICK_MS = 50; // 20 Hz simulation tick
export const MAX_OBJECTS = 120;
export const SAVE_KEY = "RobinsonSave_1";

/** Terrain tile IDs matching BIGislandFULL.byt -> BS1.png rows 0..15 */
export const TERRAIN = {
  SAND: 0,
  GRASS: 1,
  DIRT: 2,
  FOREST_FLOOR: 3,
  SHALLOW_WATER: 4,
  MID_WATER: 5,
  DEEP_WATER: 6,
  STONE: 7,
  WET_SAND: 8,
  JUNGLE_GRASS: 9,
  CLAY_DIRT: 10,
  SWAMP: 11,
  LILY_WATER_A: 12,
  LILY_WATER_B: 13,
  DARK_OCEAN: 14,
  VOLCANIC: 15,
} as const;

export const WATER_TILES = new Set<number>([
  TERRAIN.SHALLOW_WATER,
  TERRAIN.MID_WATER,
  TERRAIN.DEEP_WATER,
  TERRAIN.DARK_OCEAN,
]);

export const SHALLOW_WATER_TILES = new Set<number>([TERRAIN.SHALLOW_WATER]);
export const DEEP_WATER_TILES = new Set<number>([
  TERRAIN.MID_WATER,
  TERRAIN.DEEP_WATER,
  TERRAIN.DARK_OCEAN,
]);

/** Key story object IDs (0-indexed in objects.csv; stored as id + 1 in BIGislandObjects.byt) */
export const ITEM = {
  MANGO: 0,
  COCONUT: 1,
  GRAY_FISH: 2,
  STONE: 3,
  WILD_GOAT: 4,
  AXE: 5,
  VINE: 6,
  DRY_GRASS: 7,
  BRANCH: 8,
  TENT: 9,
  CABIN: 10,
  LOG: 11,
  SAIL: 12,
  NAIL: 13,
  FISHING_ROD: 14,
  SINGLE_BED: 15,
  FIRE: 16,
  FLAG: 17,
  PIRATE_SHIPWRECK: 18,
  PIRATE_SHIP: 19,
  CLAY: 20,
  ROCK: 21,
  SEXTANT: 22,
  MAP: 23,
  BANANA: 24,
  PAPAYA: 25,
  POTATO: 26,
  PINEAPPLE: 27,
  RED_BERRY: 28,
  TREE_ROOT: 35,
  ARROW: 45,
  BAMBOO: 38,
  MOSS: 39,
  LARGE_SAIL: 54,
  KNIFE: 76,
  HAMMER: 77,
  SAW: 78,
  ANCHOR: 79,
  COMPASS: 80,
  BOW: 81,
  NET: 83,
  BROKEN_RAFT: 84,
  DOUBLE_BED: 85,
  WORMS: 90,
  ROPE: 91,
  RAFT: 94,
} as const;

/** Clothing slot indices matching objects.csv row 11 */
export const CLOTHING_SLOT = {
  HAT: 0,
  SHIRT: 1,
  SHOES: 2,
  TROUSERS: 3,
} as const;

/** Item categories matching objects.csv row 12 */
export const CATEGORY = {
  RESOURCE_OR_FOOD: 0,
  TOOL_OR_CRAFTABLE: 1,
  TENT: 2,
  CABIN_OR_BED: 3,
  SHIP: 4,
  STATION: 5,
  RAFT: 6,
  SHIRT: 7,
  TROUSERS: 8,
  SHOES: 9,
  HAT: 10,
} as const;

/** Direction enum matching Robinson sprite rows in BS3.png */
export const DIR = {
  DOWN: 0,
  UP: 1,
  LEFT: 2,
  RIGHT: 3,
} as const;
export type Direction = (typeof DIR)[keyof typeof DIR];

/** Starting spawn coordinates near the beach & Flag (24,129) */
export const START_TILE_X = 22;
export const START_TILE_Y = 128;

/** Unique/key objects preserved by data.g.filterUniqueObjects (1-indexed byte values) */
export const UNIQUE_OBJECT_BYTES = new Set<number>([
  6, 10, 11, 15, 16, 17, 18, 19, 20, 23, 24, 77, 78, 79, 80, 81, 82, 83, 84, 85,
  86, 87, 88, 89, 90, 91,
]);

export const TIDE_CYCLE_MINUTES = 120; // 2 in-game hours per tide swing
export const DAY_LENGTH_MS = 180_000; // 3 real minutes per full island day
