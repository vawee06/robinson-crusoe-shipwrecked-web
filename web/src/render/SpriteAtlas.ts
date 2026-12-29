import type { AtlasData, SpriteRect } from "../core/DataTables";

export interface LoadedAtlas {
  data: AtlasData;
  images: HTMLImageElement[];
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load ${src}`));
    img.src = src;
  });
}

export async function loadSpriteAtlas(baseUrl = "./assets"): Promise<LoadedAtlas> {
  const res = await fetch(`${baseUrl}/atlas.json`);
  if (!res.ok) throw new Error(`Failed to fetch atlas.json: ${res.status}`);
  const data = (await res.json()) as AtlasData;

  const images = await Promise.all(
    data.sheets.map((sheet) => loadImage(`${baseUrl}/${sheet.file}`)),
  );
  return { data, images };
}

/**
 * Draw a sprite using exact anchor offset (ox, oy) and horizontal flip (0x8000)
 * matching data.w.a(Graphics, int, int, int).
 */
export function drawAtlasSprite(
  ctx: CanvasRenderingContext2D,
  atlas: LoadedAtlas,
  sheetId: number,
  spriteIdx: number,
  destX: number,
  destY: number,
  scale = 1,
): void {
  const sheet = atlas.data.sheets[sheetId];
  const img = atlas.images[sheetId];
  if (!sheet || !img) return;
  const sp: SpriteRect | undefined = sheet.sprites[spriteIdx];
  if (!sp || sp.w <= 0 || sp.h <= 0) return;

  const drawX = Math.round(destX - sp.ox * scale);
  const drawY = Math.round(destY - sp.oy * scale);
  const dw = sp.w * scale;
  const dh = sp.h * scale;

  ctx.save();
  if (sp.flipX) {
    ctx.translate(drawX + dw, drawY);
    ctx.scale(-1, 1);
    ctx.drawImage(img, sp.x, sp.y, sp.w, sp.h, 0, 0, dw, dh);
  } else {
    ctx.drawImage(img, sp.x, sp.y, sp.w, sp.h, drawX, drawY, dw, dh);
  }
  ctx.restore();
}

export function drawTileFromBS1(
  ctx: CanvasRenderingContext2D,
  atlas: LoadedAtlas,
  tileId: number,
  dx: number,
  dy: number,
  size: number,
): void {
  const img = atlas.images[1];
  if (!img) return;
  const clamped = Math.max(0, Math.min(15, tileId));
  ctx.drawImage(img, 0, clamped * 16, 16, 16, dx, dy, size, size);
}
