import { Application, Graphics as PixiGraphics } from "pixi.js";
import { DIR, ITEM, MAP_HEIGHT, MAP_WIDTH, TERRAIN, TILE_SIZE, WATER_TILES } from "../core/DenseLayout";
import type { MapLayers, ObjectDef } from "../core/DataTables";
import type { GameState } from "../core/GameState";
import { drawAtlasSprite, drawTileFromBS1, type LoadedAtlas } from "./SpriteAtlas";
import type { LoadedHdArt } from "./HdArt";

/** Deterministic visual color + glyph badge for world objects without hardcoded BS13 remap */
function getItemVisual(itemId: number, defs: ObjectDef[]): {
  color: string;
  accent: string;
  badge: string;
  shape: "circle" | "diamond" | "structure" | "flag" | "ship" | "tree" | "tool" | "animal";
} {
  const def = defs[itemId];
  if (!def) return { color: "#e5c07b", accent: "#8c6239", badge: "?", shape: "circle" };

  if (itemId === ITEM.PIRATE_SHIPWRECK || itemId === ITEM.PIRATE_SHIP) {
    return { color: "#6d4423", accent: "#f0e2c2", badge: "SHIP", shape: "ship" };
  }
  if (itemId === ITEM.FLAG) {
    return { color: "#d63b3b", accent: "#f7d560", badge: "FLAG", shape: "flag" };
  }
  if (itemId === ITEM.BROKEN_RAFT || itemId === ITEM.RAFT) {
    return { color: "#8c5b2b", accent: "#d9b484", badge: "RAFT", shape: "structure" };
  }
  if (itemId === ITEM.TENT || itemId === ITEM.CABIN || itemId === ITEM.SINGLE_BED || itemId === ITEM.DOUBLE_BED) {
    return { color: "#c9974c", accent: "#6e471b", badge: "HOME", shape: "structure" };
  }
  if (itemId === ITEM.FIRE) {
    return { color: "#ff7b29", accent: "#ffe14d", badge: "FIRE", shape: "circle" };
  }
  if (itemId === ITEM.MANGO || itemId === ITEM.BANANA || itemId === ITEM.PAPAYA || itemId === ITEM.PINEAPPLE || itemId === ITEM.COCONUT || itemId === ITEM.RED_BERRY || itemId === ITEM.POTATO) {
    const col =
      itemId === ITEM.RED_BERRY ? "#e03a3e" :
      itemId === ITEM.COCONUT ? "#6e4427" :
      itemId === ITEM.MANGO ? "#ff8c24" :
      itemId === ITEM.BANANA || itemId === ITEM.PINEAPPLE ? "#f4d03f" :
      itemId === ITEM.PAPAYA ? "#ff9f43" : "#b8894c";
    return { color: col, accent: "#2ecc71", badge: def.name[0], shape: "circle" };
  }
  if (itemId === ITEM.STONE || itemId === ITEM.ROCK || itemId === ITEM.CLAY) {
    return { color: itemId === ITEM.CLAY ? "#a6633c" : "#8b939c", accent: "#cfd5dc", badge: def.name[0], shape: "diamond" };
  }
  if (itemId === ITEM.BRANCH || itemId === ITEM.LOG || itemId === ITEM.VINE || itemId === ITEM.DRY_GRASS || itemId === ITEM.BAMBOO || itemId === ITEM.MOSS || itemId === ITEM.TREE_ROOT) {
    return { color: itemId === ITEM.VINE || itemId === ITEM.MOSS || itemId === ITEM.BAMBOO ? "#4ca64c" : "#7e4f28", accent: "#b8844c", badge: def.name[0], shape: "tree" };
  }
  if (def.category === 1 || [ITEM.KNIFE, ITEM.HAMMER, ITEM.SAW, ITEM.ANCHOR, ITEM.COMPASS, ITEM.SEXTANT, ITEM.MAP, ITEM.AXE, ITEM.BOW, ITEM.NET, ITEM.FISHING_ROD].includes(itemId as never)) {
    return { color: "#f5b041", accent: "#2c3e50", badge: def.name[0], shape: "tool" };
  }
  if ([4, 41, 42, 43, 44, 46, 47, 48, 49, 51, 52, 53, 61, 62, 63].includes(itemId)) {
    return { color: "#e67e22", accent: "#fdf2e9", badge: def.name[0], shape: "animal" };
  }
  return { color: "#5dade2", accent: "#eaf2f8", badge: def.name[0], shape: "circle" };
}

/** Map Robinson direction + animFrame to BS3.png sprite index (20 sprites total). */
function getRobinsonSpriteIndex(facing: number, animFrame: number, moving: boolean): number {
  const f = moving ? animFrame % 2 : 0;
  switch (facing) {
    case DIR.DOWN:
      return f === 0 ? 0 : 1;
    case DIR.UP:
      return f === 0 ? 2 : 3;
    case DIR.LEFT:
      return f === 0 ? 8 : 9;
    case DIR.RIGHT:
      return f === 0 ? 15 : 16;
    default:
      return 0;
  }
}

export class IslandRenderer {
  private container: HTMLElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private pixiApp: Application | null = null;
  private pixiRainLayer: PixiGraphics | null = null;
  private atlas: LoadedAtlas;
  private layers: MapLayers;
  private defs: ObjectDef[];

  private camX = 0;
  private camY = 0;
  private camInit = false;
  private zoom = 2.5;
  private dpr = 1;
  private width = 800;
  private height = 600;
  private raindrops: Array<{ x: number; y: number; spd: number }> = [];
  private motes: Array<{ x: number; y: number; r: number; spd: number; phase: number }> = [];
  private floatingTexts: Array<{ text: string; x: number; y: number; color: string; age: number; maxAge: number }> = [];
  private walkMarker: { x: number; y: number; age: number } | null = null;
  private lightningAlpha = 0;
  private hdArt: LoadedHdArt | null = null;
  hdMode = true;

  constructor(
    container: HTMLElement,
    atlas: LoadedAtlas,
    layers: MapLayers,
    defs: ObjectDef[],
    hdArt: LoadedHdArt | null = null,
  ) {
    this.container = container;
    this.atlas = atlas;
    this.layers = layers;
    this.defs = defs;
    this.hdArt = hdArt;

    this.canvas = document.createElement("canvas");
    this.canvas.className = "game-canvas";
    this.container.appendChild(this.canvas);
    const ctx = this.canvas.getContext("2d");
    if (!ctx) throw new Error("Could not initialize 2D context");
    this.ctx = ctx;

    for (let i = 0; i < 65; i++) {
      this.raindrops.push({
        x: Math.random(),
        y: Math.random(),
        spd: 0.7 + Math.random() * 0.6,
      });
    }
    for (let i = 0; i < 24; i++) {
      this.motes.push({
        x: Math.random(),
        y: Math.random(),
        r: 1 + Math.random() * 1.8,
        spd: 0.015 + Math.random() * 0.02,
        phase: Math.random() * Math.PI * 2,
      });
    }

    this.resize();
    void this.tryInitWebGLOverlay();
  }

  setHdArt(hdArt: LoadedHdArt | null): void {
    this.hdArt = hdArt;
  }

  setHdMode(enabled: boolean): void {
    this.hdMode = enabled;
    this.canvas.style.imageRendering = enabled ? "auto" : "pixelated";
  }

  addFloatingText(text: string, worldX: number, worldY: number, color = "#ffe58f"): void {
    this.floatingTexts.push({ text, x: worldX, y: worldY, color, age: 0, maxAge: 1.35 });
  }

  setWalkMarker(worldX: number, worldY: number): void {
    this.walkMarker = { x: worldX, y: worldY, age: 0 };
  }

  /** Optional PixiJS WebGL atmospheric overlay (gracefully skips if WebGL unavailable). */
  private async tryInitWebGLOverlay(): Promise<void> {
    try {
      const app = new Application();
      await app.init({
        backgroundAlpha: 0,
        antialias: false,
        resizeTo: this.container,
        preference: "webgl",
      });
      app.canvas.style.position = "absolute";
      app.canvas.style.inset = "0";
      app.canvas.style.pointerEvents = "none";
      app.canvas.style.zIndex = "2";
      this.container.appendChild(app.canvas);
      const gfx = new PixiGraphics();
      app.stage.addChild(gfx);
      this.pixiApp = app;
      this.pixiRainLayer = gfx;
    } catch {
      // Headless / no WebGL: Canvas2D fallback handles weather seamlessly
      this.pixiApp = null;
      this.pixiRainLayer = null;
    }
  }

  resize(): void {
    const rect = this.container.getBoundingClientRect();
    this.width = Math.max(320, Math.floor(rect.width));
    this.height = Math.max(240, Math.floor(rect.height));
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    // Responsive zoom: crisp pixel art on both desktop and mobile
    this.zoom = this.width < 520 ? 2.2 : 2.8;
  }

  screenToWorld(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    return {
      x: this.camX + sx / this.zoom,
      y: this.camY + sy / this.zoom,
    };
  }

  render(state: GameState, timeSec: number): void {
    const ctx = this.ctx;
    const useHd = this.hdMode && this.hdArt !== null;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.imageSmoothingEnabled = useHd;

    const viewW = this.width / this.zoom;
    const viewH = this.height / this.zoom;
    const targetCamX = Math.max(0, Math.min(MAP_WIDTH * TILE_SIZE - viewW, state.playerX - viewW / 2));
    const targetCamY = Math.max(0, Math.min(MAP_HEIGHT * TILE_SIZE - viewH, state.playerY - viewH / 2));

    if (!this.camInit) {
      this.camX = targetCamX;
      this.camY = targetCamY;
      this.camInit = true;
    } else {
      this.camX += (targetCamX - this.camX) * 0.16;
      this.camY += (targetCamY - this.camY) * 0.16;
    }

    ctx.fillStyle = "#0e5c94";
    ctx.fillRect(0, 0, this.width, this.height);

    ctx.save();
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(-Math.round(this.camX), -Math.round(this.camY));

    const startTx = Math.max(0, Math.floor(this.camX / TILE_SIZE) - 1);
    const endTx = Math.min(MAP_WIDTH - 1, Math.ceil((this.camX + viewW) / TILE_SIZE) + 1);
    const startTy = Math.max(0, Math.floor(this.camY / TILE_SIZE) - 1);
    const endTy = Math.min(MAP_HEIGHT - 1, Math.ceil((this.camY + viewH) / TILE_SIZE) + 1);

    // 1. Terrain layer (HD 128x128 WebP when HD mode on, BS1.png in Classic mode)
    for (let ty = startTy; ty <= endTy; ty++) {
      for (let tx = startTx; tx <= endTx; tx++) {
        const idx = ty * MAP_WIDTH + tx;
        const t = this.layers.terrain[idx];
        const px = tx * TILE_SIZE;
        const py = ty * TILE_SIZE;
        const hdTile = useHd ? this.hdArt?.terrain[t] : undefined;
        if (hdTile) {
          ctx.drawImage(hdTile, px, py, TILE_SIZE + 0.25, TILE_SIZE + 0.25);
        } else {
          drawTileFromBS1(ctx, this.atlas, t, px, py, TILE_SIZE);
        }

        // Animated water shimmer & shoreline foam crests
        if (WATER_TILES.has(t)) {
          const wave = Math.sin(timeSec * 2.4 + tx * 0.7 + ty * 0.5);
          if (wave > 0.62) {
            ctx.fillStyle = "rgba(255,255,255,0.26)";
            ctx.fillRect(px + 3, py + 6 + (tx % 3), 6, 1.5);
          }
          // Check north/south/east/west for adjacent land -> draw lapping white foam!
          const foamAlpha = 0.22 + 0.18 * Math.sin(timeSec * 3.1 + tx * 0.9 + ty * 0.6);
          ctx.fillStyle = `rgba(235, 252, 255, ${foamAlpha.toFixed(2)})`;
          if (ty > 0 && !WATER_TILES.has(this.layers.terrain[(ty - 1) * MAP_WIDTH + tx])) {
            ctx.fillRect(px, py, TILE_SIZE, 2.2);
          }
          if (ty < MAP_HEIGHT - 1 && !WATER_TILES.has(this.layers.terrain[(ty + 1) * MAP_WIDTH + tx])) {
            ctx.fillRect(px, py + TILE_SIZE - 2.2, TILE_SIZE, 2.2);
          }
          if (tx > 0 && !WATER_TILES.has(this.layers.terrain[ty * MAP_WIDTH + tx - 1])) {
            ctx.fillRect(px, py, 2.2, TILE_SIZE);
          }
          if (tx < MAP_WIDTH - 1 && !WATER_TILES.has(this.layers.terrain[ty * MAP_WIDTH + tx + 1])) {
            ctx.fillRect(px + TILE_SIZE - 2.2, py, 2.2, TILE_SIZE);
          }
        }

        // High-tide coastal water wash on wet sand
        if (t === TERRAIN.WET_SAND && state.tideLevel > 0.7) {
          const alpha = (state.tideLevel - 0.7) * 1.4;
          ctx.fillStyle = `rgba(60, 195, 225, ${Math.min(0.45, alpha)})`;
          ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
        }
      }
    }

    // 1.5 Terrain Border Splatters (Classic mode uses BS8.png organic transitions at biome edges)
    if (!useHd) {
      for (let ty = startTy; ty <= endTy; ty++) {
        for (let tx = startTx; tx <= endTx; tx++) {
          const idx = ty * MAP_WIDTH + tx;
          const border = this.layers.borders[idx];
          if (border <= 0) continue;
          const curT = this.layers.terrain[idx];
          const differs =
            (ty > 0 && this.layers.terrain[idx - MAP_WIDTH] !== curT) ||
            (ty < MAP_HEIGHT - 1 && this.layers.terrain[idx + MAP_WIDTH] !== curT) ||
            (tx > 0 && this.layers.terrain[idx - 1] !== curT) ||
            (tx < MAP_WIDTH - 1 && this.layers.terrain[idx + 1] !== curT);
          if (!differs) continue;
          const px = tx * TILE_SIZE;
          const py = ty * TILE_SIZE;
          const bIdx = Math.min(12, Math.max(0, border - 1));
          ctx.save();
          ctx.globalAlpha = 0.72;
          drawAtlasSprite(ctx, this.atlas, 8, bIdx, px, py, 1);
          ctx.restore();
        }
      }
    }

    // 2. Rock Cliffs (HD mossy boulder sprite in HD mode, BS4.png cliffs in Classic mode)
    const hdCliff = useHd ? this.hdArt?.sprites.cliff : undefined;
    for (let ty = startTy; ty <= endTy; ty++) {
      for (let tx = startTx; tx <= endTx; tx++) {
        const idx = ty * MAP_WIDTH + tx;
        const rock = this.layers.rocks[idx];
        const px = tx * TILE_SIZE;
        const py = ty * TILE_SIZE;

        if (rock > 0 && rock < 50) {
          if (hdCliff) {
            ctx.fillStyle = "rgba(0,0,0,0.22)";
            ctx.beginPath();
            ctx.ellipse(px + 8, py + 13.5, 8.5, 3.8, 0, 0, Math.PI * 2);
            ctx.fill();
            const aspect = hdCliff.height / hdCliff.width;
            const dw = 20;
            const dh = dw * aspect;
            ctx.drawImage(hdCliff, px - 2, py + 15 - dh, dw, dh);
          } else {
            // Exact data.g.e[1..48] = (4 << 16) | (rock - 1)
            const spIdx = Math.min(47, Math.max(0, rock - 1));
            drawAtlasSprite(ctx, this.atlas, 4, spIdx, px, py, 1);
          }
        }
      }
    }

    // 2.5 Foliage & Decor (HD palms on sparse canopies in HD mode, BS7.png in Classic mode)
    const hdPalm = useHd ? this.hdArt?.sprites.palm : undefined;
    for (let ty = startTy; ty <= endTy; ty++) {
      for (let tx = startTx; tx <= endTx; tx++) {
        const idx = ty * MAP_WIDTH + tx;
        const decor = this.layers.decor[idx];
        if (decor <= 0) continue;
        const px = tx * TILE_SIZE + TILE_SIZE / 2;
        const py = ty * TILE_SIZE + TILE_SIZE / 2;
        if (hdPalm && (decor % 5 === 1 || decor === 35 || decor === 18)) {
          const sway = Math.sin(timeSec * 1.4 + tx * 0.7 + ty * 0.4) * 0.7;
          ctx.fillStyle = "rgba(0,0,0,0.18)";
          ctx.beginPath();
          ctx.ellipse(px + 1, py + 6, 9, 4.5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.drawImage(hdPalm, px - 13 + sway, py - 15, 26, 24);
        } else {
          // Authentic jungle foliage/driftwood/props from BS7.png (86 sprites)
          const dIdx = (decor - 1) % this.atlas.data.sheets[7].count;
          drawAtlasSprite(ctx, this.atlas, 7, dIdx, px, py + 4, 0.75);
        }
      }
    }

    // 3. World Objects layer (BIGislandObjects.byt -> id = byte - 1)
    const pulse = 0.5 + 0.5 * Math.sin(timeSec * 5);
    const bs13Count = this.atlas.data.sheets[13].count;
    for (let ty = startTy; ty <= endTy; ty++) {
      for (let tx = startTx; tx <= endTx; tx++) {
        const b = this.layers.objects[ty * MAP_WIDTH + tx];
        if (b <= 0) continue;
        const itemId = b - 1;
        if (itemId === 95) continue; // Skip invisible 'dummi' multi-tile footprint marker
        const px = tx * TILE_SIZE + TILE_SIZE / 2;
        const py = ty * TILE_SIZE + TILE_SIZE / 2;
        const isNear =
          state.nearObject?.tx === tx && state.nearObject?.ty === ty && state.nearObject.itemId === itemId;

        if (isNear) {
          ctx.strokeStyle = `rgba(255, 232, 115, ${0.55 + pulse * 0.45})`;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(px, py, 9 + pulse * 1.5, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Authentic iconic structures (HD WebP when enabled, BS6.png in Classic mode)
        if (itemId === ITEM.PIRATE_SHIPWRECK) {
          const hd = useHd ? this.hdArt?.sprites.shipwreck : undefined;
          if (hd) {
            ctx.drawImage(hd, px - 38, py - 30, 76, 63);
          } else {
            drawAtlasSprite(ctx, this.atlas, 6, 1, px, py + 10, 0.55);
          }
          continue;
        }
        if (itemId === ITEM.PIRATE_SHIP) {
          const hd = useHd ? this.hdArt?.sprites.ship : undefined;
          if (hd) {
            ctx.drawImage(hd, px - 22, py - 46, 44, 96);
          } else {
            drawAtlasSprite(ctx, this.atlas, 6, 0, px, py + 10, 0.55);
          }
          continue;
        }
        if (itemId === ITEM.TENT) {
          const hd = useHd ? this.hdArt?.sprites.tent : undefined;
          if (hd) {
            ctx.drawImage(hd, px - 18, py - 18, 36, 31);
          } else {
            drawAtlasSprite(ctx, this.atlas, 6, 2, px, py + 8, 0.8);
          }
          continue;
        }
        if (itemId === ITEM.CABIN) {
          const hd = useHd ? this.hdArt?.sprites.cabin : undefined;
          if (hd) {
            ctx.drawImage(hd, px - 22, py - 24, 44, 42);
          } else {
            drawAtlasSprite(ctx, this.atlas, 6, 4, px, py + 8, 0.72);
          }
          continue;
        }
        if (itemId === ITEM.FLAG) {
          const vis = getItemVisual(itemId, this.defs);
          ctx.fillStyle = "rgba(0,0,0,0.28)";
          ctx.beginPath();
          ctx.ellipse(px, py + 4, 5, 2.5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#5b3b1e";
          ctx.fillRect(px - 1, py - 10, 2, 14);
          ctx.fillStyle = vis.color;
          ctx.fillRect(px + 1, py - 10, 9, 6);
          ctx.fillStyle = vis.accent;
          ctx.fillRect(px + 3, py - 8, 4, 2);
          continue;
        }

        // Ground shadow + authentic BS13.png item pixel-art sprite
        ctx.fillStyle = "rgba(0,0,0,0.26)";
        ctx.beginPath();
        ctx.ellipse(px, py + 4, 5, 2.5, 0, 0, Math.PI * 2);
        ctx.fill();
        drawAtlasSprite(ctx, this.atlas, 13, itemId % bs13Count, px, py + 2, 0.9);
      }
    }

    // 3.5 Tap-to-walk target ring
    if (this.walkMarker) {
      this.walkMarker.age += 0.016;
      const t = this.walkMarker.age;
      if (t < 0.75) {
        const a = Math.max(0, 1 - t / 0.75);
        ctx.strokeStyle = `rgba(255, 224, 110, ${a.toFixed(2)})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(this.walkMarker.x, this.walkMarker.y, 3 + t * 14, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        this.walkMarker = null;
      }
    }

    // 4. Robinson Crusoe player sprite (HD hand-painted hero in HD mode, BS3.png in Classic mode)
    const pShadowX = Math.round(state.playerX);
    const pShadowY = Math.round(state.playerY + 2);
    ctx.fillStyle = "rgba(0,0,0,0.34)";
    ctx.beginPath();
    ctx.ellipse(pShadowX, pShadowY, 7, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();

    const bob = state.moving ? Math.abs(Math.sin(timeSec * 14)) * 1.8 : Math.sin(timeSec * 2.5) * 0.35;
    const hdHero = useHd ? this.hdArt?.sprites.robinson : undefined;
    if (hdHero) {
      const h = 30;
      const w = h * (hdHero.width / hdHero.height);
      const tilt = state.moving ? Math.sin(timeSec * 14) * 0.08 : 0;
      ctx.save();
      ctx.translate(state.playerX, state.playerY + 3 - bob);
      if (state.facing === DIR.LEFT) ctx.scale(-1, 1);
      ctx.rotate(tilt);
      ctx.drawImage(hdHero, -w / 2, -h, w, h);
      ctx.restore();
    } else {
      const spIdx = getRobinsonSpriteIndex(state.facing, state.animFrame, state.moving);
      drawAtlasSprite(ctx, this.atlas, 3, spIdx, Math.round(state.playerX), Math.round(state.playerY + 3 - bob), 0.72);
    }

    // 4.5 Floating pickup / status popups
    if (this.floatingTexts.length > 0) {
      ctx.font = "bold 7px system-ui, sans-serif";
      ctx.textAlign = "center";
      for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
        const ft = this.floatingTexts[i];
        ft.age += 0.016;
        if (ft.age >= ft.maxAge) {
          this.floatingTexts.splice(i, 1);
          continue;
        }
        const a = Math.max(0, 1 - ft.age / ft.maxAge);
        const fy = ft.y - ft.age * 18;
        ctx.fillStyle = `rgba(0,0,0,${(a * 0.75).toFixed(2)})`;
        ctx.fillText(ft.text, ft.x + 0.6, fy + 0.6);
        ctx.fillStyle = ft.color;
        ctx.globalAlpha = a;
        ctx.fillText(ft.text, ft.x, fy);
        ctx.globalAlpha = 1;
      }
      ctx.textAlign = "start";
    }

    ctx.restore();

    // 5. Day/night & golden-hour ambient lighting
    const hour = state.dayTimeMinutes / 60;
    if (hour >= 16.5 && hour <= 19.5) {
      const p = 1 - Math.abs(hour - 18) / 1.5;
      ctx.fillStyle = `rgba(255, 138, 48, ${(p * 0.16).toFixed(3)})`;
      ctx.fillRect(0, 0, this.width, this.height);
    }
    let nightAlpha = 0;
    if (hour < 6) nightAlpha = (6 - hour) / 6;
    else if (hour > 19) nightAlpha = Math.min(1, (hour - 19) / 3);
    if (nightAlpha > 0.01) {
      ctx.fillStyle = `rgba(10, 20, 50, ${(nightAlpha * 0.38).toFixed(3)})`;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    // 5.5 Subtle sunlit floating motes during sunny/breezy daytime
    if ((state.weather === "sunny" || state.weather === "breezy") && nightAlpha < 0.3) {
      for (const m of this.motes) {
        const mx = ((m.x + timeSec * m.spd) % 1) * this.width;
        const my = ((m.y + Math.sin(timeSec * 0.8 + m.phase) * 0.04 + 1) % 1) * this.height;
        const ma = 0.18 + 0.16 * Math.sin(timeSec * 2 + m.phase);
        ctx.fillStyle = `rgba(255, 246, 196, ${ma.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(mx, my, m.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 5.8 Soft atmospheric edge vignette
    const vig = ctx.createRadialGradient(
      this.width / 2,
      this.height / 2,
      Math.min(this.width, this.height) * 0.36,
      this.width / 2,
      this.height / 2,
      Math.max(this.width, this.height) * 0.72,
    );
    vig.addColorStop(0, "rgba(0,0,0,0)");
    vig.addColorStop(1, "rgba(8, 16, 22, 0.28)");
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, this.width, this.height);

    // 6. Weather rain & storm lightning overlay (WebGL PixiJS if available, else Canvas2D)
    const raining = state.weather === "rain" || state.weather === "storm";
    if (state.weather === "storm" && Math.random() < 0.004) {
      this.lightningAlpha = 0.55;
    }
    if (this.lightningAlpha > 0.01) {
      ctx.fillStyle = `rgba(230, 245, 255, ${this.lightningAlpha.toFixed(2)})`;
      ctx.fillRect(0, 0, this.width, this.height);
      this.lightningAlpha *= 0.82;
    }
    if (this.pixiRainLayer) {
      this.pixiRainLayer.clear();
      if (raining) {
        const count = state.weather === "storm" ? 65 : 35;
        this.pixiRainLayer.setStrokeStyle({ width: 1.5, color: 0xaadfff, alpha: 0.48 });
        for (let i = 0; i < count; i++) {
          const drop = this.raindrops[i];
          const rx = ((drop.x + timeSec * 0.18 * drop.spd) % 1) * this.width;
          const ry = ((drop.y + timeSec * 0.85 * drop.spd) % 1) * this.height;
          this.pixiRainLayer.moveTo(rx, ry).lineTo(rx - 4, ry + 11);
        }
        this.pixiRainLayer.stroke();
      }
    } else if (raining) {
      ctx.strokeStyle = "rgba(180, 225, 255, 0.42)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      const count = state.weather === "storm" ? 65 : 35;
      for (let i = 0; i < count; i++) {
        const drop = this.raindrops[i];
        const rx = ((drop.x + timeSec * 0.18 * drop.spd) % 1) * this.width;
        const ry = ((drop.y + timeSec * 0.85 * drop.spd) % 1) * this.height;
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - 4, ry + 11);
      }
      ctx.stroke();
    }
  }

  /** Render the full 180x180 island minimap into a canvas element for the Map modal. */
  renderMinimap(target: HTMLCanvasElement, state: GameState): void {
    const mctx = target.getContext("2d");
    if (!mctx) return;
    target.width = MAP_WIDTH;
    target.height = MAP_HEIGHT;
    const img = mctx.createImageData(MAP_WIDTH, MAP_HEIGHT);
    const d = img.data;

    const palette: Record<number, [number, number, number]> = {
      0: [228, 210, 128], // sand
      1: [104, 158, 52],  // grass
      2: [184, 124, 82],  // dirt
      3: [74, 108, 46],   // forest
      4: [62, 198, 212],  // shallow water
      5: [36, 150, 206],  // mid water
      6: [20, 104, 174],  // deep water
      7: [110, 106, 98],  // stone
      8: [206, 188, 120], // wet sand
      9: [56, 108, 44],   // jungle
      10: [152, 92, 60],  // clay
      11: [64, 84, 52],   // swamp
      12: [38, 118, 148], // lily A
      13: [30, 96, 132],  // lily B
      14: [14, 62, 118],  // dark ocean
      15: [62, 48, 46],   // volcanic
    };

    for (let i = 0; i < MAP_WIDTH * MAP_HEIGHT; i++) {
      const t = this.layers.terrain[i];
      const rgb = palette[t] ?? [20, 90, 160];
      const rock = this.layers.rocks[i] > 0;
      const obj = this.layers.objects[i];
      const explored = state.explored[i] === 1;
      const dim = explored ? 1.0 : 0.72;

      let r = rock ? 90 : rgb[0];
      let g = rock ? 92 : rgb[1];
      let b = rock ? 96 : rgb[2];

      if (obj === ITEM.FLAG + 1) {
        r = 255; g = 60; b = 60;
      } else if (obj === ITEM.PIRATE_SHIPWRECK + 1) {
        r = 255; g = 210; b = 40;
      }

      const o = i * 4;
      d[o] = Math.round(r * dim);
      d[o + 1] = Math.round(g * dim);
      d[o + 2] = Math.round(b * dim);
      d[o + 3] = 255;
    }
    mctx.putImageData(img, 0, 0);

    // Draw player marker
    const ptx = Math.floor(state.playerX / TILE_SIZE);
    const pty = Math.floor(state.playerY / TILE_SIZE);
    mctx.fillStyle = "#ffffff";
    mctx.beginPath();
    mctx.arc(ptx, pty, 3.2, 0, Math.PI * 2);
    mctx.fill();
    mctx.fillStyle = "#ff2f4e";
    mctx.beginPath();
    mctx.arc(ptx, pty, 2, 0, Math.PI * 2);
    mctx.fill();
  }

  /** Render active minigame arena (coconut throw, net fishing, rod fishing, bow hunt). */
  renderMinigame(target: HTMLCanvasElement, state: GameState): void {
    const g = target.getContext("2d");
    if (!g) return;
    const W = 352;
    const H = 280;
    target.width = W;
    target.height = H;
    const mg = state.minigame;

    // Background sky / water
    if (mg.kind === "net" || mg.kind === "rod") {
      const grad = g.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, "#5ad1f5");
      grad.addColorStop(0.28, "#1e96d4");
      grad.addColorStop(1, "#0a3e70");
      g.fillStyle = grad;
      g.fillRect(0, 0, W, H);
    } else {
      const grad = g.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, "#66c2ff");
      grad.addColorStop(0.75, "#c2f0c2");
      grad.addColorStop(1, "#e8d27d");
      g.fillStyle = grad;
      g.fillRect(0, 0, W, H);
    }

    const sx = W / 176;
    const sy = H / 140;

    if (mg.kind === "coconut") {
      // Palm tree trunk & coconut target
      g.fillStyle = "#7c502b";
      g.fillRect(mg.targetX * sx - 8, mg.targetY * sy, 16, H - mg.targetY * sy);
      g.fillStyle = "#2ecc71";
      g.beginPath();
      g.arc(mg.targetX * sx, mg.targetY * sy - 6, 36, Math.PI, 0);
      g.fill();
      g.fillStyle = "#6e4427";
      g.beginPath();
      g.arc(mg.targetX * sx, mg.targetY * sy, 13, 0, Math.PI * 2);
      g.fill();
      // Aiming preview dots
      const rad = (mg.angle * Math.PI) / 180;
      const spd = mg.power * 2.15;
      g.fillStyle = "rgba(255,255,255,0.65)";
      for (let t = 0.08; t <= 0.65; t += 0.1) {
        const px = (24 + Math.cos(rad) * spd * t) * sx;
        const py = (106 - Math.sin(rad) * spd * t + 0.5 * 155 * t * t) * sy;
        g.beginPath();
        g.arc(px, py, 3, 0, Math.PI * 2);
        g.fill();
      }
      // Flying stone
      if (mg.flying) {
        g.fillStyle = "#cfd5dc";
        g.beginPath();
        g.arc(mg.projX * sx, mg.projY * sy, 6, 0, Math.PI * 2);
        g.fill();
      }
      // Robinson thrower dot
      g.fillStyle = "#c0392b";
      g.fillRect(24 * sx - 10, 106 * sy - 10, 20, 28);
    } else if (mg.kind === "hunt") {
      // Prey target
      g.fillStyle = "#b87333";
      g.beginPath();
      g.ellipse(mg.targetX * sx, mg.targetY * sy, 22, 14, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "#ffffff";
      g.fillRect(mg.targetX * sx - 8, mg.targetY * sy - 16, 16, 4);
      // Aim preview
      const rad = (mg.angle * Math.PI) / 180;
      const spd = mg.power * 2.15;
      g.fillStyle = "rgba(255,240,150,0.7)";
      for (let t = 0.1; t <= 0.9; t += 0.12) {
        const px = (24 + Math.cos(rad) * spd * t) * sx;
        const py = (106 - Math.sin(rad) * spd * t + 0.5 * 155 * t * t) * sy;
        g.beginPath();
        g.arc(px, py, 3, 0, Math.PI * 2);
        g.fill();
      }
      if (mg.flying) {
        g.strokeStyle = "#f9e79f";
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(mg.projX * sx - 8, mg.projY * sy);
        g.lineTo(mg.projX * sx + 8, mg.projY * sy);
        g.stroke();
      }
      g.fillStyle = "#2c3e50";
      g.fillRect(24 * sx - 10, 106 * sy - 10, 20, 28);
    } else if (mg.kind === "net") {
      // Swimming fish
      g.fillStyle = "#ff9f43";
      g.beginPath();
      g.ellipse(mg.targetX * sx, mg.targetY * sy, 22, 10, 0, 0, Math.PI * 2);
      g.fill();
      // Net zone
      g.strokeStyle = "#f7f1e3";
      g.lineWidth = 3;
      g.strokeRect(mg.projX * sx - 32, 46, 64, H - 70);
    } else if (mg.kind === "rod") {
      // Swimming fish
      g.fillStyle = "#f1c40f";
      g.beginPath();
      g.ellipse(mg.targetX * sx, mg.targetY * sy, 24, 12, 0, 0, Math.PI * 2);
      g.fill();
      // Fishing line & hook
      g.strokeStyle = "rgba(255,255,255,0.85)";
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(mg.projX * sx, 0);
      g.lineTo(mg.projX * sx, mg.projY * sy);
      g.stroke();
      g.fillStyle = "#ff4757";
      g.beginPath();
      g.arc(mg.projX * sx, mg.projY * sy, 7, 0, Math.PI * 2);
      g.fill();
    }
  }

  destroy(): void {
    this.pixiApp?.destroy(true);
    this.canvas.remove();
  }
}
