# Robinson Crusoe: Shipwrecked (Web Port)

A TypeScript + Vite + PixiJS WebGL port of the classic J2ME mobile game **Robinson Crusoe: Shipwrecked** (Exkee, 2009), keeping the original pixel art, island map, crafting recipes, survival mechanics, and minigames.

## Features
- **Full 180×180 Island Map**: Original terrain (`BS1.png`), rock cliffs (`BS4.png`), border splatters (`BS8.png`), foliage/props (`BS7.png`), structures (`BS6.png`), item icons (`BS13.png`), and Robinson's 4-direction walk cycle (`BS3.png`).
- **Survival Mechanics**: Hunger, thirst, energy, morale, carry weight, clothing protection, day/night cycle, weather (sunny, breezy, rain, storm), and dynamic high/low tides that flood coastal wet sand.
- **Exact Crafting & Recipes**: All 120 items and recipes ported from `objects.csv` — tools, food, poisonous mushrooms, Tent, Cabin, House Storage, Raft, and repairing the **Pirate Ship** to escape.
- **4 Minigames**: Coconut stone-throwing (double-hit rule), shallow-water net fishing, deep-water rod fishing, and bow hunting (downward-arc rule).
- **Save / Load**: `localStorage` persistence matching `RobinsonSave_1` with sparse map object diffs.
- **Responsive Controls**: Arrow keys / WASD, click-to-walk, keyboard shortcuts (`I`, `C`, `M`, `E`/`Space`), and mobile touch D-pad + OK button.

## Project Structure
```text
robinson-crusoe-port/
├── extract_assets.py        # Extracts BS0..BS14, D0 atlas, strings, map layers & objects.csv
└── web/
    ├── public/assets/       # Extracted sprites, atlas.json, map/*.bin, objects.json, strings.json
    ├── scripts/
    │   └── verify-core.mjs  # Headless Node oracle tests for core rules
    └── src/
        ├── core/            # DenseLayout, DataTables, GameState
        ├── sim/             # LegacyWorld, LegacySurvival, LegacyCrafting, LegacyMinigames, GameRuntime
        ├── platform/        # Storage (localStorage), Audio (Web Audio SFX), Rng (deterministic LCG)
        ├── render/          # SpriteAtlas, IslandRenderer (PixiJS WebGL + Canvas2D)
        ├── ui/              # Responsive tropical survival stylesheet
        └── main.ts          # App bootstrap, input, in-place HUD & modals
```

## Development
```bash
cd web
npm install
npm run dev       # Start Vite dev server
npm run verify    # Run 10 core oracle verification tests
npm run build     # Type-check (tsc --noEmit) + production build
```
