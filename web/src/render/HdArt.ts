/**
 * HD art pack loader modeled on Prehistoric Tribes Web (`public/hd/catalog.json`).
 * Loads seamless 128x128 WebP terrain tiles and hand-painted chroma-keyed WebP sprites.
 * Falls back cleanly to original BS*.png pixel art whenever Classic mode is toggled or an asset is missing.
 */
export interface HdCatalog {
  version: number;
  titleCover: string;
  sprites: Record<string, { file: string; w: number; h: number }>;
  terrain: Record<string, string>;
}

export interface LoadedHdArt {
  catalog: HdCatalog;
  cover: HTMLImageElement | null;
  sprites: Record<string, HTMLImageElement>;
  terrain: Record<number, HTMLImageElement>;
}

function loadImg(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load HD asset: ${url}`));
    img.src = url;
  });
}

export async function loadHdArt(baseUrl = "."): Promise<LoadedHdArt | null> {
  try {
    const res = await fetch(`${baseUrl}/hd/catalog.json`);
    if (!res.ok) return null;
    const catalog = (await res.json()) as HdCatalog;

    const sprites: Record<string, HTMLImageElement> = {};
    const terrain: Record<number, HTMLImageElement> = {};

    const tasks: Promise<void>[] = [];

    for (const [key, meta] of Object.entries(catalog.sprites)) {
      tasks.push(
        loadImg(`${baseUrl}/${meta.file}`)
          .then((img) => {
            sprites[key] = img;
          })
          .catch(() => {}),
      );
    }

    for (const [tid, file] of Object.entries(catalog.terrain)) {
      tasks.push(
        loadImg(`${baseUrl}/${file}`)
          .then((img) => {
            terrain[Number(tid)] = img;
          })
          .catch(() => {}),
      );
    }

    let cover: HTMLImageElement | null = null;
    if (catalog.titleCover) {
      tasks.push(
        loadImg(`${baseUrl}/${catalog.titleCover}`)
          .then((img) => {
            cover = img;
          })
          .catch(() => {}),
      );
    }

    await Promise.all(tasks);
    return { catalog, cover, sprites, terrain };
  } catch {
    return null;
  }
}
