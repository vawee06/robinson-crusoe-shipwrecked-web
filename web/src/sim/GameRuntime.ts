import { DIR, FIXED_TICK_MS, ITEM, START_TILE_X, START_TILE_Y, TILE_SIZE } from "../core/DenseLayout";
import type { MapLayers, ObjectDef } from "../core/DataTables";
import { createInitialState, type GameState } from "../core/GameState";
import { DeterministicRng } from "../platform/Rng";
import {
  findNearestWalkableTile,
  isDeepWater,
  isShallowWater,
  isTileWalkable,
  pickupObject,
  revealAroundPlayer,
  scanNearbyObject,
  tickWorldClock,
} from "./LegacyWorld";
import { consumeItem, restPlayer, tickSurvivalStats } from "./LegacySurvival";
import { craftItem, equipClothing, transferStorage, unequipClothingSlot } from "./LegacyCrafting";
import {
  fireMinigameAction,
  startCoconutMinigame,
  startHuntMinigame,
  startNetFishingMinigame,
  startRodFishingMinigame,
  tickMinigame,
} from "./LegacyMinigames";

export interface InputState {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  pointerTarget: { x: number; y: number } | null;
}

export class GameRuntime {
  state: GameState;
  readonly layers: MapLayers;
  readonly originalObjects: Uint8Array;
  readonly defs: ObjectDef[];
  readonly rng: DeterministicRng;
  readonly input: InputState = {
    up: false,
    down: false,
    left: false,
    right: false,
    pointerTarget: null,
  };
  onEvent?: (kind: "pickup" | "craft" | "eat" | "error" | "throw" | "hit" | "win") => void;

  constructor(layers: MapLayers, defs: ObjectDef[], seed = 1337) {
    this.layers = layers;
    this.originalObjects = new Uint8Array(layers.objects);
    this.defs = defs;
    this.rng = new DeterministicRng(seed);
    this.state = createInitialState();
    this.placeAtStart();
  }

  private placeAtStart(): void {
    const spawn = findNearestWalkableTile(this.layers, START_TILE_X, START_TILE_Y);
    this.state.playerX = spawn.tx * TILE_SIZE + TILE_SIZE / 2;
    this.state.playerY = spawn.ty * TILE_SIZE + TILE_SIZE / 2;
    // Starter gear so player can immediately experiment (stone for coconut, berries/mango)
    this.state.inventory[ITEM.STONE] = 3;
    this.state.inventory[ITEM.MANGO] = 2;
    revealAroundPlayer(this.state, 7);
    this.state.nearObject = scanNearbyObject(this.state, this.layers);
  }

  newGame(): void {
    this.layers.objects.set(this.originalObjects);
    this.state = createInitialState();
    this.state.screen = "playing";
    this.placeAtStart();
    this.showToast("Day 1: Explore the beach and find the Amber Queen Flag!", 4500);
  }

  showToast(msg: string, durationMs = 2800): void {
    this.state.toast = msg;
    this.state.toastTimerMs = durationMs;
  }

  tick(dtMs = FIXED_TICK_MS): void {
    const s = this.state;
    s.tickCount += 1;
    s.elapsedMs += dtMs;

    if (s.toastTimerMs > 0) {
      s.toastTimerMs = Math.max(0, s.toastTimerMs - dtMs);
      if (s.toastTimerMs === 0) s.toast = "";
    }

    // Active minigame updates
    if (s.screen.startsWith("minigame_")) {
      const mg = s.minigame;
      if (mg.kind === "coconut" || mg.kind === "hunt") {
        if (this.input.left) mg.angle = Math.min(80, mg.angle + 1.2);
        if (this.input.right) mg.angle = Math.max(15, mg.angle - 1.2);
        if (this.input.up) mg.power = Math.min(100, mg.power + 1.4);
        if (this.input.down) mg.power = Math.max(25, mg.power - 1.4);
      } else if (mg.kind === "rod") {
        if (this.input.left) mg.projX = Math.max(12, mg.projX - 2.6);
        if (this.input.right) mg.projX = Math.min(164, mg.projX + 2.6);
        if (this.input.up) mg.projY = Math.max(16, mg.projY - 2.6);
        if (this.input.down) mg.projY = Math.min(126, mg.projY + 2.6);
      }
      const prevHits = mg.hits;
      tickMinigame(s, dtMs, this.rng);
      if (mg.hits > prevHits) {
        this.onEvent?.(mg.won ? "win" : "hit");
      }
      return;
    }

    if (s.screen !== "playing") {
      s.moving = false;
      return;
    }

    // World clock, tide & weather
    const { tideChanged, newDay } = tickWorldClock(s, dtMs, this.rng);
    if (newDay) {
      this.showToast(`Dawn of Day ${s.day}`, 2800);
    } else if (tideChanged && (s.tideState === "high" || s.tideState === "low")) {
      this.showToast(`The tide is now ${s.tideState}.`, 2400);
    }

    // Movement vector (keyboard / touch / pointer)
    let dx = 0;
    let dy = 0;
    if (this.input.left) dx -= 1;
    if (this.input.right) dx += 1;
    if (this.input.up) dy -= 1;
    if (this.input.down) dy += 1;

    if (dx === 0 && dy === 0 && this.input.pointerTarget) {
      const pdx = this.input.pointerTarget.x - s.playerX;
      const pdy = this.input.pointerTarget.y - s.playerY;
      if (Math.hypot(pdx, pdy) > 6) {
        dx = pdx;
        dy = pdy;
      } else {
        this.input.pointerTarget = null;
      }
    }

    if (dx !== 0 || dy !== 0) {
      const len = Math.hypot(dx, dy);
      const nx = (dx / len) * s.walkSpeed;
      const ny = (dy / len) * s.walkSpeed;
      if (Math.abs(dx) >= Math.abs(dy)) {
        s.facing = dx < 0 ? DIR.LEFT : DIR.RIGHT;
      } else {
        s.facing = dy < 0 ? DIR.UP : DIR.DOWN;
      }

      const moved = this.tryMove(nx, ny);
      s.moving = moved;
      if (moved) {
        if (s.tickCount % 4 === 0) {
          s.animFrame = (s.animFrame + 1) % 4;
        }
        revealAroundPlayer(s, 7);
      } else {
        this.input.pointerTarget = null;
      }
    } else {
      s.moving = false;
      s.animFrame = 0;
    }

    // Survival vitals tick
    const vital = tickSurvivalStats(s, dtMs, this.defs);
    if (vital.dead) {
      s.screen = "gameover";
      s.gameOverReason = vital.reason;
      this.onEvent?.("error");
      return;
    }

    // Scan nearby interactable object
    s.nearObject = scanNearbyObject(s, this.layers);
  }

  private tryMove(dx: number, dy: number): boolean {
    const s = this.state;
    const radius = 5;
    let moved = false;

    const candX = s.playerX + dx;
    const tx = Math.floor((candX + (dx > 0 ? radius : -radius)) / TILE_SIZE);
    const tyTop = Math.floor((s.playerY - 2) / TILE_SIZE);
    const tyBot = Math.floor((s.playerY + 4) / TILE_SIZE);
    if (
      isTileWalkable(this.layers, tx, tyTop, s.tideLevel) &&
      isTileWalkable(this.layers, tx, tyBot, s.tideLevel)
    ) {
      s.playerX = candX;
      moved = true;
    }

    const candY = s.playerY + dy;
    const ty = Math.floor((candY + (dy > 0 ? 5 : -3)) / TILE_SIZE);
    const txL = Math.floor((s.playerX - radius) / TILE_SIZE);
    const txR = Math.floor((s.playerX + radius) / TILE_SIZE);
    if (
      isTileWalkable(this.layers, txL, ty, s.tideLevel) &&
      isTileWalkable(this.layers, txR, ty, s.tideLevel)
    ) {
      s.playerY = candY;
      moved = true;
    }

    return moved;
  }

  interact(): void {
    const s = this.state;
    if (s.screen.startsWith("minigame_")) {
      if (s.minigame.finished) {
        s.screen = "playing";
        s.minigame.kind = null;
        return;
      }
      if (fireMinigameAction(s)) {
        this.onEvent?.("throw");
      }
      return;
    }

    if (s.screen !== "playing") return;
    const near = scanNearbyObject(s, this.layers);
    if (!near) {
      this.showToast("Nothing nearby. Walk closer to an item or water.");
      return;
    }

    // Object pickup
    if (near.itemId >= 0) {
      const res = pickupObject(s, this.layers, this.defs, near.tx, near.ty);
      this.showToast(res.message, res.ok ? 2500 : 3200);
      this.onEvent?.(res.ok ? "pickup" : "error");
      s.nearObject = scanNearbyObject(s, this.layers);
      return;
    }

    // Shallow water -> net fishing minigame
    if (isShallowWater(near.tile)) {
      const res = startNetFishingMinigame(s);
      if (!res.ok) {
        this.showToast(res.message, 3200);
        this.onEvent?.("error");
      }
      return;
    }

    // Deep water -> rod fishing minigame
    if (isDeepWater(near.tile)) {
      const res = startRodFishingMinigame(s);
      if (!res.ok) {
        this.showToast(res.message, 3200);
        this.onEvent?.("error");
      }
    }
  }

  openCoconutGame(): void {
    const res = startCoconutMinigame(this.state);
    if (!res.ok) {
      this.showToast(res.message, 3000);
      this.onEvent?.("error");
    }
  }

  openHuntGame(): void {
    const res = startHuntMinigame(this.state, ITEM.WILD_GOAT);
    if (!res.ok) {
      this.showToast(res.message, 3000);
      this.onEvent?.("error");
    }
  }

  consume(itemId: number): void {
    const res = consumeItem(this.state, itemId, this.defs);
    this.showToast(res.message, 2800);
    this.onEvent?.(res.ok ? "eat" : "error");
  }

  craft(itemId: number): void {
    const res = craftItem(this.state, itemId, this.defs);
    this.showToast(res.message, 3200);
    if (res.victory) {
      this.state.screen = "victory";
      this.onEvent?.("win");
    } else {
      this.onEvent?.(res.ok ? "craft" : "error");
    }
  }

  equip(itemId: number): void {
    const res = equipClothing(this.state, itemId, this.defs);
    this.showToast(res.message, 2400);
    this.onEvent?.(res.ok ? "pickup" : "error");
  }

  unequip(slot: "hat" | "shirt" | "shoes" | "trousers"): void {
    unequipClothingSlot(this.state, slot);
    this.showToast(`Removed ${slot}.`, 1800);
  }

  store(itemId: number, qty: number, toStorage: boolean): void {
    const res = transferStorage(this.state, itemId, qty, toStorage, this.defs);
    this.showToast(res.message, 2400);
    this.onEvent?.(res.ok ? "pickup" : "error");
  }

  rest(sleepFull = false): void {
    const msg = restPlayer(this.state, sleepFull);
    this.showToast(msg, 3000);
    this.onEvent?.("eat");
  }
}
