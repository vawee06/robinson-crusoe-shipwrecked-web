import { ITEM } from "../core/DenseLayout";
import { createEmptyMinigame, type GameState } from "../core/GameState";
import type { DeterministicRng } from "../platform/Rng";

const GRAVITY = 155; // px/s^2 in 176x140 minigame arena

export function startCoconutMinigame(state: GameState): { ok: boolean; message: string } {
  if (state.inventory[ITEM.STONE] <= 0) {
    return { ok: false, message: "You haven't got any stones to throw at the coconuts." };
  }
  const mg = createEmptyMinigame();
  mg.kind = "coconut";
  mg.angle = 52;
  mg.power = 72;
  mg.targetX = 128;
  mg.targetY = 48;
  mg.hits = 0;
  mg.goal = 2; // Original rule: hit the coconut twice to make it fall!
  mg.attemptsLeft = 5;
  mg.targetItemId = ITEM.COCONUT;
  mg.message = "Hit the coconut twice! Arrows: aim/power, OK/Space: throw.";
  state.minigame = mg;
  state.screen = "minigame_coconut";
  return { ok: true, message: mg.message };
}

export function startNetFishingMinigame(state: GameState): { ok: boolean; message: string } {
  if (state.inventory[ITEM.NET] <= 0) {
    return { ok: false, message: "Craft a Net first to fish in shallow water." };
  }
  if (state.inventory[ITEM.POTATO] <= 0) {
    return {
      ok: false,
      message: "You can't go fishing, because you haven't got any potatoes for bait.",
    };
  }
  const mg = createEmptyMinigame();
  mg.kind = "net";
  mg.targetX = 40;
  mg.targetY = 82;
  mg.projX = 88;
  mg.projY = 20;
  mg.hits = 0;
  mg.goal = 3;
  mg.attemptsLeft = 6;
  mg.targetItemId = ITEM.GRAY_FISH;
  mg.message = "Press OK/Space when the fish swims beneath your net!";
  state.minigame = mg;
  state.screen = "minigame_net";
  return { ok: true, message: mg.message };
}

export function startRodFishingMinigame(state: GameState): { ok: boolean; message: string } {
  if (state.inventory[ITEM.FISHING_ROD] <= 0) {
    return { ok: false, message: "Craft a Fishing Rod first to fish in deep water." };
  }
  if (state.inventory[ITEM.WORMS] <= 0) {
    return { ok: false, message: "You don't have any worms for bait." };
  }
  const mg = createEmptyMinigame();
  mg.kind = "rod";
  mg.targetX = 120;
  mg.targetY = 92;
  mg.projX = 88;
  mg.projY = 30;
  mg.hits = 0;
  mg.goal = 3;
  mg.attemptsLeft = 6;
  mg.targetItemId = 40; // Brown fish
  mg.message = "Move hook with arrows, press OK/Space when over a fish!";
  state.minigame = mg;
  state.screen = "minigame_rod";
  return { ok: true, message: mg.message };
}

export function startHuntMinigame(
  state: GameState,
  targetItemId: number,
): { ok: boolean; message: string } {
  if (state.inventory[ITEM.BOW] <= 0) {
    return { ok: false, message: "Craft a Bow first to hunt animals." };
  }
  if (state.inventory[ITEM.ARROW] <= 0) {
    return { ok: false, message: "You haven't got any arrows to go hunting with the bow." };
  }
  const mg = createEmptyMinigame();
  mg.kind = "hunt";
  mg.angle = 48;
  mg.power = 76;
  mg.targetX = 132;
  mg.targetY = 104;
  mg.hits = 0;
  mg.goal = 1;
  mg.attemptsLeft = Math.min(5, state.inventory[ITEM.ARROW]);
  mg.targetItemId = targetItemId;
  mg.message = "The arrow must hit the animal on its way down!";
  state.minigame = mg;
  state.screen = "minigame_hunt";
  return { ok: true, message: mg.message };
}

export function fireMinigameAction(state: GameState): boolean {
  const mg = state.minigame;
  if (!mg.kind || mg.finished) return false;

  if (mg.kind === "coconut" || mg.kind === "hunt") {
    if (mg.flying) return false;
    const rad = (mg.angle * Math.PI) / 180;
    const speed = mg.power * 2.15;
    mg.projX = 24;
    mg.projY = 106;
    mg.projVx = Math.cos(rad) * speed;
    mg.projVy = -Math.sin(rad) * speed;
    mg.flying = true;
    mg.attemptsLeft -= 1;
    if (mg.kind === "coconut" && state.inventory[ITEM.STONE] > 0) {
      state.inventory[ITEM.STONE] -= 1;
    } else if (mg.kind === "hunt" && state.inventory[ITEM.ARROW] > 0) {
      state.inventory[ITEM.ARROW] -= 1;
    }
    return true;
  }

  if (mg.kind === "net") {
    // Drop net immediately and check overlap with swimming fish
    mg.attemptsLeft -= 1;
    const dist = Math.abs(mg.projX - mg.targetX);
    if (dist < 22) {
      mg.hits += 1;
      mg.message = `Caught a fish! (${mg.hits}/${mg.goal})`;
      state.inventory[ITEM.GRAY_FISH] = (state.inventory[ITEM.GRAY_FISH] ?? 0) + 1;
      if (state.inventory[ITEM.POTATO] > 0 && mg.hits === mg.goal) {
        state.inventory[ITEM.POTATO] -= 1;
      }
    } else {
      mg.message = "Missed! Wait for the fish to swim closer.";
    }
    if (mg.hits >= mg.goal) {
      mg.finished = true;
      mg.won = true;
      mg.message = "You've caught enough fish!";
    } else if (mg.attemptsLeft <= 0) {
      mg.finished = true;
      mg.won = mg.hits > 0;
      mg.message = mg.won ? `Caught ${mg.hits} fish!` : "The fish escaped!";
    }
    return true;
  }

  if (mg.kind === "rod") {
    mg.attemptsLeft -= 1;
    const dist = Math.hypot(mg.projX - mg.targetX, mg.projY - mg.targetY);
    if (dist < 20) {
      mg.hits += 1;
      mg.message = `Caught a big fish! (${mg.hits}/${mg.goal})`;
      state.inventory[40] = (state.inventory[40] ?? 0) + 1;
      if (state.inventory[ITEM.WORMS] > 0 && mg.hits === mg.goal) {
        state.inventory[ITEM.WORMS] -= 1;
      }
    } else {
      mg.message = "Hook missed! Move closer to the fish.";
    }
    if (mg.hits >= mg.goal) {
      mg.finished = true;
      mg.won = true;
      mg.message = "You've caught enough fish!";
    } else if (mg.attemptsLeft <= 0) {
      mg.finished = true;
      mg.won = mg.hits > 0;
      mg.message = mg.won ? `Caught ${mg.hits} fish!` : "No fish caught.";
    }
    return true;
  }
  return false;
}

export function tickMinigame(state: GameState, dtMs: number, rng: DeterministicRng): void {
  const mg = state.minigame;
  if (!mg.kind || mg.finished) return;
  const dt = dtMs / 1000;
  mg.timer += dt;

  if (mg.kind === "net") {
    mg.targetX = 88 + Math.sin(mg.timer * 1.9) * 62;
    mg.targetY = 86 + Math.cos(mg.timer * 3.1) * 10;
    return;
  }

  if (mg.kind === "rod") {
    mg.targetX = 88 + Math.sin(mg.timer * 1.35) * 58;
    mg.targetY = 86 + Math.sin(mg.timer * 2.4) * 26;
    return;
  }

  if ((mg.kind === "coconut" || mg.kind === "hunt") && mg.flying) {
    mg.projX += mg.projVx * dt;
    mg.projY += mg.projVy * dt;
    mg.projVy += GRAVITY * dt;

    const hitDist = Math.hypot(mg.projX - mg.targetX, mg.projY - mg.targetY);
    const validPhase = mg.kind === "coconut" || mg.projVy > 0; // hunt hits on downward arc!
    if (hitDist < 16 && validPhase) {
      mg.flying = false;
      mg.hits += 1;
      if (mg.hits >= mg.goal) {
        mg.finished = true;
        mg.won = true;
        state.inventory[mg.targetItemId] = (state.inventory[mg.targetItemId] ?? 0) + 1;
        mg.message =
          mg.kind === "coconut" ? "You've won a coconut!" : "Direct hit! Prey collected!";
      } else {
        mg.message = "Hit! You must hit the coconut twice to make it fall!";
      }
      return;
    }

    // Out of arena bounds
    if (mg.projX > 185 || mg.projY > 140 || mg.projX < -10) {
      mg.flying = false;
      if (mg.attemptsLeft <= 0) {
        mg.finished = true;
        mg.won = false;
        mg.message = "You lose! Out of attempts.";
      } else {
        mg.message = "Missed! Adjust angle/power and try again.";
        // Gently shift hunt target on miss
        if (mg.kind === "hunt") {
          mg.targetX = 110 + rng.nextInt(44);
        }
      }
    }
  }
}
