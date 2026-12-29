export interface RecipeEntry {
  id: number;
  qty: number;
}

export interface ObjectDef {
  id: number;
  name: string;
  harvestTool: number;
  actionTool: number;
  specialTool: number;
  foodValue: number;
  waterValue: number;
  buildTier: number;
  effectValue: number;
  isUnique: boolean;
  recipe: RecipeEntry[];
  requiredTools: RecipeEntry[];
  stationId: number;
  clothingSlot: number;
  category: number;
}

export interface ObjectsData {
  count: number;
  objects: ObjectDef[];
}

export interface SpriteRect {
  x: number;
  y: number;
  w: number;
  h: number;
  ox: number;
  oy: number;
  flipX: boolean;
  flipY: boolean;
}

export interface SpriteSheetMeta {
  id: number;
  file: string;
  count: number;
  sprites: SpriteRect[];
}

export interface AtlasData {
  sheetCount: number;
  totalSprites: number;
  sheets: SpriteSheetMeta[];
}

export interface UiStrings {
  languages: string[];
  tutorials: string[];
  dstOn: string;
  dstOff: string;
  langLabel: string;
  load: string;
  newGame: string;
  options: string;
  help: string;
  credits: string;
  ok: string;
  exit: string;
  inventory: string;
  stats: string;
  examine: string;
  clothes: string;
  restSleep: string;
  creations: string;
  constructions: string;
  toCreate: string;
  equipment: string;
  houseStorage: string;
  islandMap: string;
  weather: string;
  reconstruction: string;
  hungry: string;
  thirsty: string;
  energy: string;
  strength: string;
  morale: string;
  weight: string;
  createdSuffix: string;
  restShort: string;
  sleepSave: string;
  saveExitPrompt: string;
  idleWarning: string;
  tideWarning: string;
  tideChanging: string;
  youLose: string;
  caughtFish: string;
  noWorms: string;
  enoughFish: string;
  needFishGoal: string;
  noPotatoes: string;
  wonCoconut: string;
  hitCoconutTwice: string;
  noStones: string;
  noArrows: string;
  huntedLabel: string;
  gameOver: string;
  killedByAnimal: string;
  exhaustion: string;
  youWon: string;
  winMessage: string;
  tide: string;
  nextTide: string;
  min: string;
  day: string;
}

export interface StringsData {
  ui: UiStrings;
  itemNames: string[];
}

export interface MapLayers {
  terrain: Uint8Array;
  borders: Uint8Array;
  decor: Uint8Array;
  objects: Uint8Array;
  rocks: Uint8Array;
}

export function isEdible(def: ObjectDef): boolean {
  return def.category === 0 && (def.foodValue > 0 || def.waterValue > 0);
}

export function isCraftable(def: ObjectDef): boolean {
  return def.recipe.length > 0;
}

export function isStructure(def: ObjectDef): boolean {
  return def.category >= 2 && def.category <= 6;
}

export function isClothing(def: ObjectDef): boolean {
  return def.clothingSlot >= 0 && def.clothingSlot <= 3;
}
