import json
import math
import os
import random
from PIL import Image, ImageDraw, ImageFilter

ART_DIR = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/629c32a3-fa50-4722-be66-4d3e1da2da90"
OUT = "/home/antigravity/robinson-crusoe-port/web/public/hd"

os.makedirs(f"{OUT}/sprites", exist_ok=True)
os.makedirs(f"{OUT}/terrain", exist_ok=True)

# Map logical names to generated image basenames
SPRITES = {
    "robinson": ("hd_robinson_hero_1798550134952.jpg", 256),
    "shipwreck": ("hd_pirate_shipwreck_1798550127496.jpg", 320),
    "ship": ("hd_pirate_ship_1798550127571.jpg", 320),
    "palm": ("hd_tropical_palm_1798550125057.jpg", 192),
    "tent": ("hd_shelter_tent_1798550182867.jpg", 224),
    "cabin": ("hd_wood_cabin_1798550185325.jpg", 256),
    "cliff": ("hd_mossy_cliff_1798550186274.jpg", 160),
}

def chroma_key_magenta(im: Image.Image) -> Image.Image:
    im = im.convert("RGBA")
    px = im.load()
    w, h = im.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            # Detect pure magenta background & fringe spill
            mag = min(r, b) - g
            if mag > 95 and g < 140:
                px[x, y] = (r, g, b, 0)
            elif mag > 45 and g < 170:
                alpha = int(max(0, min(255, (1.0 - (mag - 45) / 50.0) * 255)))
                # Suppress magenta fringe by pulling r/b toward g slightly
                nr = min(r, g + 35)
                nb = min(b, g + 35)
                px[x, y] = (nr, g, nb, alpha)
    bbox = im.getbbox()
    if bbox:
        im = im.crop(bbox)
    return im

catalog = {
    "version": 1,
    "titleCover": "hd/cover.webp",
    "sprites": {},
    "terrain": {},
}

# 1. Process chroma-keyed HD sprites
for name, (fn, max_dim) in SPRITES.items():
    src = os.path.join(ART_DIR, fn)
    im = Image.open(src)
    keyed = chroma_key_magenta(im)
    keyed.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)
    out_path = f"{OUT}/sprites/{name}.webp"
    keyed.save(out_path, "WEBP", quality=88, method=6)
    catalog["sprites"][name] = {
        "file": f"hd/sprites/{name}.webp",
        "w": keyed.width,
        "h": keyed.height,
    }
    print(f"Sprite {name:10s}: {keyed.width}x{keyed.height} -> {os.path.getsize(out_path)} B")

# 2. Process HD title cover
cover_src = os.path.join(ART_DIR, "hd_title_cover_1798550186839.jpg")
cover_im = Image.open(cover_src).convert("RGB")
cover_im.thumbnail((540, 720), Image.Resampling.LANCZOS)
cover_out = f"{OUT}/cover.webp"
cover_im.save(cover_out, "WEBP", quality=86, method=6)
print(f"Cover: {cover_im.width}x{cover_im.height} -> {os.path.getsize(cover_out)} B")

# 3. Generate 16 seamless painterly 128x128 HD WebP terrain tiles
SIZE = 128

def make_seamless_noise(seed: int, grid: int = 8) -> list[list[float]]:
    rng = random.Random(seed)
    vals = [[rng.random() for _ in range(grid)] for _ in range(grid)]
    out = [[0.0] * SIZE for _ in range(SIZE)]
    for y in range(SIZE):
        gy = (y / SIZE) * grid
        y0 = int(gy) % grid
        y1 = (y0 + 1) % grid
        fy = gy - int(gy)
        sy = fy * fy * (3 - 2 * fy)
        for x in range(SIZE):
            gx = (x / SIZE) * grid
            x0 = int(gx) % grid
            x1 = (x0 + 1) % grid
            fx = gx - int(gx)
            sx = fx * fx * (3 - 2 * fx)
            v00 = vals[y0][x0]
            v10 = vals[y0][x1]
            v01 = vals[y1][x0]
            v11 = vals[y1][x1]
            i0 = v00 + (v10 - v00) * sx
            i1 = v01 + (v11 - v01) * sx
            out[y][x] = i0 + (i1 - i0) * sy
    return out

def fbm(seed: int) -> list[list[float]]:
    n1 = make_seamless_noise(seed, 4)
    n2 = make_seamless_noise(seed + 17, 8)
    n3 = make_seamless_noise(seed + 53, 16)
    return [
        [n1[y][x] * 0.55 + n2[y][x] * 0.30 + n3[y][x] * 0.15 for x in range(SIZE)]
        for y in range(SIZE)
    ]

def lerp_rgb(c1, c2, t):
    t = max(0.0, min(1.0, t))
    return (
        int(c1[0] + (c2[0] - c1[0]) * t),
        int(c1[1] + (c2[1] - c1[1]) * t),
        int(c1[2] + (c2[2] - c1[2]) * t),
    )

BIOMES = {
    0:  ("sand",         (216, 194, 122), (244, 226, 158)),
    1:  ("grass",        (86, 148, 44),   (126, 186, 62)),
    2:  ("dirt",         (160, 108, 70),  (204, 148, 100)),
    3:  ("forest",       (58, 98, 40),    (102, 134, 58)),
    4:  ("shallow",      (56, 194, 206),  (118, 232, 236)),
    5:  ("midwater",     (30, 144, 198),  (68, 186, 228)),
    6:  ("deepwater",    (14, 92, 160),   (34, 130, 198)),
    7:  ("stone",        (96, 94, 88),    (138, 136, 126)),
    8:  ("wetsand",      (184, 164, 104), (214, 196, 132)),
    9:  ("jungle",       (42, 92, 34),    (78, 136, 52)),
    10: ("clay",         (134, 78, 52),   (176, 110, 74)),
    11: ("swamp",        (54, 76, 44),    (88, 108, 60)),
    12: ("lily_a",       (26, 104, 136),  (48, 136, 164)),
    13: ("lily_b",       (22, 86, 120),   (40, 118, 150)),
    14: ("darkocean",    (10, 52, 102),   (22, 76, 136)),
    15: ("volcanic",     (48, 38, 36),    (78, 64, 58)),
}

for tid, (bname, c_dark, c_light) in BIOMES.items():
    noise = fbm(100 + tid * 31)
    im = Image.new("RGB", (SIZE, SIZE))
    px = im.load()
    for y in range(SIZE):
        for x in range(SIZE):
            v = noise[y][x]
            # Add soft directional sand/water ripples
            if tid in (0, 8):
                v = v * 0.72 + (0.5 + 0.5 * math.sin((x + y * 0.4) * (2 * math.pi / 32) + v * 3.0)) * 0.28
            elif tid in (4, 5, 6, 14):
                v = v * 0.68 + (0.5 + 0.5 * math.sin((x * 0.8 + y * 0.2) * (2 * math.pi / 32) + v * 4.0)) * 0.32
            px[x, y] = lerp_rgb(c_dark, c_light, v)

    draw = ImageDraw.Draw(im)
    rng = random.Random(500 + tid * 19)

    # Biome-specific painterly micro-details
    if tid in (1, 9):  # Grass / Jungle blades
        for _ in range(95):
            bx, by = rng.randint(0, SIZE - 1), rng.randint(0, SIZE - 1)
            col = (146, 206, 78) if tid == 1 else (92, 158, 62)
            draw.line((bx, by, bx + rng.randint(-2, 2), by - rng.randint(3, 6)), fill=col, width=1)
    elif tid in (0, 8):  # Sand pebbles & shell specks
        for _ in range(60):
            sx, sy = rng.randint(0, SIZE - 1), rng.randint(0, SIZE - 1)
            col = (176, 152, 92) if tid == 0 else (152, 134, 82)
            draw.ellipse((sx, sy, sx + 2, sy + 1), fill=col)
    elif tid in (3, 11):  # Fallen leaves / moss spots
        for _ in range(42):
            lx, ly = rng.randint(0, SIZE - 1), rng.randint(0, SIZE - 1)
            col = (128, 76, 38) if rng.random() < 0.55 else (74, 126, 48)
            draw.ellipse((lx, ly, lx + 4, ly + 2), fill=col)
    elif tid in (12, 13):  # Painterly lily pads
        for _ in range(4):
            lx, ly = rng.randint(14, SIZE - 20), rng.randint(14, SIZE - 20)
            r = rng.randint(6, 10)
            draw.pieslice((lx - r, ly - r, lx + r, ly + r), 20, 340, fill=(68, 168, 62), outline=(38, 106, 42))
            if rng.random() < 0.45:
                draw.ellipse((lx - 2, ly - 2, lx + 2, ly + 2), fill=(252, 238, 156))
    elif tid in (4, 5):  # Soft water sparkle caustics
        for _ in range(28):
            wx, wy = rng.randint(2, SIZE - 10), rng.randint(2, SIZE - 4)
            draw.line((wx, wy, wx + rng.randint(5, 11), wy), fill=(210, 250, 255), width=1)
    elif tid in (7, 15):  # Stone / basalt speckles
        for _ in range(55):
            rx, ry = rng.randint(0, SIZE - 3), rng.randint(0, SIZE - 3)
            col = (158, 156, 146) if tid == 7 else (98, 82, 74)
            draw.ellipse((rx, ry, rx + 3, ry + 2), fill=col)

    out_path = f"{OUT}/terrain/{tid}.webp"
    im.save(out_path, "WEBP", quality=86, method=6)
    catalog["terrain"][str(tid)] = f"hd/terrain/{tid}.webp"

with open(f"{OUT}/catalog.json", "w") as f:
    json.dump(catalog, f, indent=2)

print(f"Generated 16 HD WebP terrain tiles + 7 HD sprites + HD cover + catalog.json!")
