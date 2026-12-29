import type { ObjectDef } from "../core/DataTables";
import { isClothing, isStructure } from "../core/DataTables";
import { CLOTHING_SLOT, ITEM } from "../core/DenseLayout";
import type { GameState } from "../core/GameState";
import { clampStat, computeCarryWeight } from "./LegacySurvival";

export interface CraftCheck {
  canCraft: boolean;
  missingIngredients: Array<{ id: number; name: string; need: number; have: number }>;
  missingTools: Array<{ id: number; name: string; need: number; have: number }>;
}

/** Validate objects.csv recipe (row 8) and required tools (row 9). */
export function checkCraftable(
  state: GameState,
  itemId: number,
  defs: ObjectDef[],
): CraftCheck {
  const def = defs[itemId];
  if (!def || def.recipe.length === 0) {
    return { canCraft: false, missingIngredients: [], missingTools: [] };
  }

  const missingIngredients: CraftCheck["missingIngredients"] = [];
  for (const req of def.recipe) {
    const have = state.inventory[req.id] ?? 0;
    if (have < req.qty) {
      missingIngredients.push({
        id: req.id,
        name: defs[req.id]?.name ?? `Item #${req.id}`,
        need: req.qty,
        have,
      });
    }
  }

  const missingTools: CraftCheck["missingTools"] = [];
  for (const req of def.requiredTools) {
    const have = state.inventory[req.id] ?? 0;
    if (have < req.qty) {
      missingTools.push({
        id: req.id,
        name: defs[req.id]?.name ?? `Tool #${req.id}`,
        need: req.qty,
        have,
      });
    }
  }

  return {
    canCraft: missingIngredients.length === 0 && missingTools.length === 0,
    missingIngredients,
    missingTools,
  };
}

/** Execute crafting/building for an item, consuming ingredients (keeping required tools). */
export function craftItem(
  state: GameState,
  itemId: number,
  defs: ObjectDef[],
): { ok: boolean; message: string; victory: boolean } {
  const check = checkCraftable(state, itemId, defs);
  const def = defs[itemId];
  if (!def) return { ok: false, message: "Unknown recipe.", victory: false };
  if (!check.canCraft) {
    const parts: string[] = [];
    if (check.missingIngredients.length > 0) {
      parts.push(
        "Need " + check.missingIngredients.map((m) => `${m.need - m.have}x ${m.name}`).join(", "),
      );
    }
    if (check.missingTools.length > 0) {
      parts.push("Tool: " + check.missingTools.map((m) => m.name).join(", "));
    }
    return { ok: false, message: parts.join(" | "), victory: false };
  }

  // Deduct ingredients (tools are NOT consumed!)
  for (const req of def.recipe) {
    state.inventory[req.id] -= req.qty;
  }

  state.inventory[itemId] = (state.inventory[itemId] ?? 0) + 1;
  state.craftedCount += 1;

  // Track built structures
  if (isStructure(def) && !state.builtStructures.includes(itemId)) {
    state.builtStructures.push(itemId);
  }

  // Morale & energy effect from creating
  state.stats.morale = clampStat(state.stats.morale + 8);
  state.stats.energy = clampStat(state.stats.energy - Math.min(8, Math.max(2, def.buildTier)));
  state.stats.weight = computeCarryWeight(state.inventory, defs);

  const victory = itemId === ITEM.PIRATE_SHIP;
  return {
    ok: true,
    message: victory
      ? "You repaired the Pirate Ship and escaped the island!"
      : `${def.name} has been created!`,
    victory,
  };
}

/** Equip or unequip clothing item by slot (matching objects.csv row 11). */
export function equipClothing(
  state: GameState,
  itemId: number,
  defs: ObjectDef[],
): { ok: boolean; message: string } {
  const def = defs[itemId];
  if (!def || !isClothing(def)) return { ok: false, message: "Not wearable." };
  if (state.inventory[itemId] <= 0) return { ok: false, message: `No ${def.name} owned.` };

  if (def.clothingSlot === CLOTHING_SLOT.HAT) state.clothes.hat = itemId;
  else if (def.clothingSlot === CLOTHING_SLOT.SHIRT) state.clothes.shirt = itemId;
  else if (def.clothingSlot === CLOTHING_SLOT.SHOES) state.clothes.shoes = itemId;
  else if (def.clothingSlot === CLOTHING_SLOT.TROUSERS) state.clothes.trousers = itemId;

  state.stats.morale = clampStat(state.stats.morale + 4);
  return { ok: true, message: `Equipped ${def.name}.` };
}

export function unequipClothingSlot(
  state: GameState,
  slot: "hat" | "shirt" | "shoes" | "trousers",
): void {
  state.clothes[slot] = -1;
}

/** Move items between backpack inventory and house storage (requires Tent or Cabin). */
export function transferStorage(
  state: GameState,
  itemId: number,
  qty: number,
  toStorage: boolean,
  defs: ObjectDef[],
): { ok: boolean; message: string } {
  const hasShelter =
    state.builtStructures.includes(ITEM.TENT) || state.builtStructures.includes(ITEM.CABIN);
  if (!hasShelter) {
    return { ok: false, message: "Build a Tent or Cabin first to use House Storage." };
  }
  if (qty <= 0) return { ok: false, message: "Invalid quantity." };
  if (toStorage) {
    const move = Math.min(qty, state.inventory[itemId] ?? 0);
    if (move <= 0) return { ok: false, message: "None in inventory." };
    state.inventory[itemId] -= move;
    state.storage[itemId] += move;
    state.stats.weight = computeCarryWeight(state.inventory, defs);
    return { ok: true, message: `Stored ${move}x ${defs[itemId]?.name ?? "item"}.` };
  } else {
    const move = Math.min(qty, state.storage[itemId] ?? 0);
    if (move <= 0) return { ok: false, message: "None in storage." };
    state.storage[itemId] -= move;
    state.inventory[itemId] += move;
    state.stats.weight = computeCarryWeight(state.inventory, defs);
    return { ok: true, message: `Retrieved ${move}x ${defs[itemId]?.name ?? "item"}.` };
  }
}

/** Return sorted list of craftable items grouped for the UI. */
export function getAllRecipes(defs: ObjectDef[]): ObjectDef[] {
  return defs.filter((d) => d.recipe.length > 0);
}
