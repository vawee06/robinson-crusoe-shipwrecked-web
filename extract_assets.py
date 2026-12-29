import json
import os
import shutil
import struct

UNPACKED = "/home/antigravity/robinson-crusoe-port/unpacked"
OUT = "/home/antigravity/robinson-crusoe-port/web/public/assets"

os.makedirs(f"{OUT}/bs", exist_ok=True)
os.makedirs(f"{OUT}/map", exist_ok=True)

# 1. Copy PNG sprite sheets & icon
for i in range(15):
    shutil.copy2(f"{UNPACKED}/data/BS{i}.png", f"{OUT}/bs/BS{i}.png")
shutil.copy2(f"{UNPACKED}/icon46_48.png", f"{OUT}/icon.png")

# 2. Copy map layers (each 32400 bytes = 180x180)
map_files = {
    "terrain": "BIGislandFULL.byt",
    "borders": "BIGislandBorders.byt",
    "decor": "BIGislandDecor.byt",
    "objects": "BIGislandObjects.byt",
    "rocks": "BIGislandRocks.byt",
}
for key, fn in map_files.items():
    shutil.copy2(f"{UNPACKED}/{fn}", f"{OUT}/map/{key}.bin")

# 3. Parse data/D0 sprite atlas + string table
d0 = open(f"{UNPACKED}/data/D0", "rb").read()
counts = struct.unpack("<15H", d0[:30])
off = 30
sheets = []
for i, cnt in enumerate(counts):
    sprites = []
    for j in range(cnt):
        sx, sy, raw_w, raw_h, ox, oy = struct.unpack("<6h", d0[off : off + 12])
        off += 12
        flip_x = bool(raw_w & 0x8000)
        flip_y = bool(raw_h & 0x8000)
        w = raw_w & 0x7FFF
        h = raw_h & 0x7FFF
        sprites.append({
            "x": sx,
            "y": sy,
            "w": w,
            "h": h,
            "ox": ox,
            "oy": oy,
            "flipX": flip_x,
            "flipY": flip_y,
        })
    sheets.append({"id": i, "file": f"bs/BS{i}.png", "count": cnt, "sprites": sprites})

with open(f"{OUT}/atlas.json", "w") as f:
    json.dump({"sheetCount": 15, "totalSprites": sum(counts), "sheets": sheets}, f)

# 4. Parse strings from D0 tail (offset 9366)
def clean_str(b: bytes) -> str:
    s = b.decode("latin1", errors="replace")
    s = s.replace("\\@", "\n").replace("¦@", "\n")
    s = s.replace("\x01", "")
    return s

raw_parts = d0[off:].split(b"\x00")
strings = [clean_str(p) for p in raw_parts]
en_item_names = strings[590:710]

# Save English UI subset + item names
ui_strings = {
    "languages": strings[0:5],
    "tutorials": strings[5:52],
    "dstOn": strings[52],
    "dstOff": strings[53],
    "langLabel": strings[54],
    "load": strings[55],
    "newGame": strings[56],
    "options": strings[57],
    "help": strings[58],
    "credits": strings[59],
    "ok": strings[60],
    "exit": strings[61],
    "inventory": strings[62],
    "stats": strings[63],
    "examine": strings[64],
    "clothes": strings[65],
    "restSleep": strings[66],
    "creations": strings[67],
    "constructions": strings[68],
    "toCreate": strings[69],
    "equipment": strings[70],
    "houseStorage": strings[71],
    "islandMap": strings[72],
    "weather": strings[73],
    "reconstruction": strings[74],
    "hungry": strings[75],
    "thirsty": strings[76],
    "energy": strings[77],
    "strength": strings[78],
    "morale": strings[79],
    "weight": strings[80],
    "createdSuffix": strings[81],
    "restShort": strings[82],
    "sleepSave": strings[83],
    "saveExitPrompt": strings[84],
    "idleWarning": strings[85],
    "tideWarning": strings[86],
    "tideChanging": strings[87],
    "youLose": strings[88],
    "caughtFish": strings[89],
    "noWorms": strings[90],
    "enoughFish": strings[91],
    "needFishGoal": strings[92],
    "noPotatoes": strings[93],
    "wonCoconut": strings[94],
    "hitCoconutTwice": strings[95],
    "noStones": strings[96],
    "noArrows": strings[97],
    "huntedLabel": strings[98],
    "gameOver": strings[99],
    "killedByAnimal": strings[100],
    "exhaustion": strings[101],
    "youWon": strings[102],
    "winMessage": strings[103],
    "tide": strings[106],
    "nextTide": strings[107],
    "min": strings[108],
    "day": strings[109],
}
with open(f"{OUT}/strings.json", "w") as f:
    json.dump({"ui": ui_strings, "itemNames": en_item_names}, f, indent=2)

# 5. Parse objects.csv (13 data rows x 120 cols)
csv_lines = open(f"{UNPACKED}/objects.csv", "r", encoding="latin1").read().splitlines()
rows = [line.split(";") for line in csv_lines[:13]]

def parse_pairs(cell: str):
    if not cell or cell == "-1":
        return []
    out = []
    for entry in cell.split("#"):
        if "|" in entry:
            a, b = entry.split("|", 1)
            out.append({"id": int(a), "qty": int(b)})
    return out

def to_int(cell: str, default=-1) -> int:
    try:
        return int(cell)
    except ValueError:
        return default

objects = []
for i in range(120):
    objects.append({
        "id": i,
        "name": en_item_names[i] if i < len(en_item_names) else f"Item {i}",
        "harvestTool": to_int(rows[0][i]),
        "actionTool": to_int(rows[1][i]),
        "specialTool": to_int(rows[2][i]),
        "foodValue": to_int(rows[3][i]),
        "waterValue": to_int(rows[4][i]),
        "buildTier": to_int(rows[5][i]),
        "effectValue": to_int(rows[6][i]),
        "isUnique": to_int(rows[7][i], 0) == 1,
        "recipe": parse_pairs(rows[8][i]),
        "requiredTools": parse_pairs(rows[9][i]),
        "stationId": to_int(rows[10][i]),
        "clothingSlot": to_int(rows[11][i]),
        "category": to_int(rows[12][i], 0),
    })

with open(f"{OUT}/objects.json", "w") as f:
    json.dump({"count": len(objects), "objects": objects}, f, indent=2)

print(f"Exported: 15 BS sheets, 5 map layers (180x180), {sum(counts)} sprites, {len(objects)} objects, {len(ui_strings)} UI keys.")
