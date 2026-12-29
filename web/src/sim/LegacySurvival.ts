import type { ObjectDef } from "../core/DataTables";
import type { GameState } from "../core/GameState";
import { ITEM } from "../core/DenseLayout";

/** Clamp stat value cleanly to [0, 100]. */
export function clampStat(v: number): number {
  return Math.max(0, Math.min(100, v));
}

/** Calculate total carry weight percentage based on inventory counts. */
export function computeCarryWeight(inventory: number[], defs: ObjectDef[]): number {
  let total = 0;
  for (let i = 0; i < inventory.length; i++) {
    const qty = inventory[i];
    if (qty <= 0) continue;
    const def = defs[i];
    const unitWeight = def && def.category === 0 ? 1.5 : 3;
    total += qty * unitWeight;
  }
  return clampStat(Math.round(total));
}

/** Clothing warmth/protection factor reducing weather & movement drain (0..0.45). */
export function computeClothingProtection(state: GameState): number {
  let bonus = 0;
  if (state.clothes.hat >= 0) bonus += 0.1;
  if (state.clothes.shirt >= 0) bonus += 0.14;
  if (state.clothes.trousers >= 0) bonus += 0.12;
  if (state.clothes.shoes >= 0) bonus += 0.09;
  return Math.min(0.45, bonus);
}

/**
 * Tick survival vitals (hunger, thirst, energy, strength, morale).
 * Rates are faithful to Robinson Crusoe: gentle enough for exploration,
 * steeper in storms/heat or when running low on food/water.
 */
export function tickSurvivalStats(
  state: GameState,
  dtMs: number,
  defs: ObjectDef[],
): { dead: boolean; reason: string } {
  const dtSec = dtMs / 1000;
  const protection = computeClothingProtection(state);
  const weatherMult =
    state.weather === "storm" ? 1.6 : state.weather === "rain" ? 1.2 : state.weather === "sunny" ? 1.05 : 1.0;

  // Base drain per second (full bar lasts ~12-18 min real time unless sprinting/storm)
  const hungerDrain = 0.09 * (state.moving ? 1.25 : 0.7);
  const thirstDrain = 0.12 * (state.weather === "sunny" ? 1.25 : 0.85) * (state.moving ? 1.2 : 0.7);
  const energyDrain =
    0.08 * (state.moving ? 1.4 : 0.4) * weatherMult * (1 - protection);

  state.stats.hunger = clampStat(state.stats.hunger - hungerDrain * dtSec);
  state.stats.thirst = clampStat(state.stats.thirst - thirstDrain * dtSec);
  state.stats.energy = clampStat(state.stats.energy - energyDrain * dtSec);

  // Rain partially helps morale slightly less; shelter boosts morale
  const hasShelter =
    state.builtStructures.includes(ITEM.TENT) || state.builtStructures.includes(ITEM.CABIN);
  if (state.stats.hunger < 25 || state.stats.thirst < 25) {
    state.stats.morale = clampStat(state.stats.morale - 0.18 * dtSec);
    state.stats.strength = clampStat(state.stats.strength - 0.12 * dtSec);
  } else if (hasShelter && state.stats.energy > 50) {
    state.stats.morale = clampStat(state.stats.morale + 0.05 * dtSec);
  }

  state.stats.weight = computeCarryWeight(state.inventory, defs);

  if (!state.immortal) {
    if (state.stats.thirst <= 0) {
      return { dead: true, reason: "You collapsed from dehydration beneath the tropical sun!" };
    }
    if (state.stats.hunger <= 0) {
      return { dead: true, reason: "You starved on the deserted island!" };
    }
    if (state.stats.energy <= 0) {
      return { dead: true, reason: "You collapsed from exhaustion beneath the blazing tropical sun!" };
    }
  }
  return { dead: false, reason: "" };
}

/** Consume an edible item using exact objects.csv foodValue / waterValue / effectValue. */
export function consumeItem(
  state: GameState,
  itemId: number,
  defs: ObjectDef[],
): { ok: boolean; message: string } {
  if (itemId < 0 || itemId >= defs.length) return { ok: false, message: "Invalid item." };
  if (state.inventory[itemId] <= 0) return { ok: false, message: "None in inventory." };
  const def = defs[itemId];

  const canEat = def.foodValue > 0 || def.waterValue > 0 || (def.category === 0 && def.effectValue !== 0);
  if (!canEat) {
    return { ok: false, message: `${def.name} cannot be eaten.` };
  }

  state.inventory[itemId] -= 1;

  const foodGain = Math.max(0, def.foodValue);
  const waterGain = Math.max(0, def.waterValue);
  const energyGain = def.effectValue; // Note: Red mushroom = -50 (poison!)

  state.stats.hunger = clampStat(state.stats.hunger + foodGain);
  state.stats.thirst = clampStat(state.stats.thirst + waterGain);
  state.stats.energy = clampStat(state.stats.energy + energyGain);
  if (energyGain > 0) {
    state.stats.morale = clampStat(state.stats.morale + Math.min(10, Math.ceil(energyGain / 3)));
  } else if (energyGain < 0) {
    state.stats.morale = clampStat(state.stats.morale + Math.max(-20, Math.ceil(energyGain / 2)));
  }

  state.stats.weight = computeCarryWeight(state.inventory, defs);

  if (energyGain < -20) {
    return { ok: true, message: `Ugh! ${def.name} was poisonous! (${energyGain} Energy)` };
  }
  const parts: string[] = [];
  if (foodGain > 0) parts.push(`+${foodGain} Food`);
  if (waterGain > 0) parts.push(`+${waterGain} Water`);
  if (energyGain !== 0) parts.push(`${energyGain > 0 ? "+" : ""}${energyGain} Energy`);
  return { ok: true, message: `Ate ${def.name} (${parts.join(", ")})` };
}

/** Rest briefly (restores energy & slight morale, costs small hunger/thirst). */
export function restPlayer(state: GameState, sleepFull = false): string {
  const hasCabin = state.builtStructures.includes(ITEM.CABIN);
  const hasBed =
    state.builtStructures.includes(ITEM.SINGLE_BED) ||
    state.builtStructures.includes(ITEM.DOUBLE_BED);
  const hasTent = state.builtStructures.includes(ITEM.TENT);

  const bonus = hasCabin ? 1.5 : hasBed ? 1.35 : hasTent ? 1.2 : 1.0;

  if (sleepFull) {
    state.stats.energy = clampStat(state.stats.energy + 45 * bonus);
    state.stats.morale = clampStat(state.stats.morale + 15 * bonus);
    state.stats.hunger = clampStat(state.stats.hunger - 8);
    state.stats.thirst = clampStat(state.stats.thirst - 10);
    state.day += 1;
    state.dayTimeMinutes = 420; // Wake up at 07:00 AM
    return hasCabin
      ? "Slept soundly in your cabin! (Day " + state.day + ")"
      : "Slept until morning! (Day " + state.day + ")";
  }

  state.stats.energy = clampStat(state.stats.energy + 18 * bonus);
  state.stats.morale = clampStat(state.stats.morale + 5 * bonus);
  state.stats.hunger = clampStat(state.stats.hunger - 2);
  state.stats.thirst = clampStat(state.stats.thirst - 3);
  return "Rested for a moment. (+" + Math.round(18 * bonus) + " Energy)";
}
