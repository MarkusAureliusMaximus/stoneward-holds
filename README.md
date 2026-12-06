# Stoneward Holds

A Minecraft **Bedrock** add-on in which a dwarf clan delves a working city into a stone mountain: a cliff gate, a pillared great hall, clan rooms, a forge, a vault, a mason's cut, a mess, a rune niche, and a deep gallery. Ten dwarves walk that road and work their stations.

The life loop uses a waypoint graph, a personal path marker, and `follow_mob`. The buildings are underground holds, not jungle towns. The names and lines are original, inspired by mountain-dwarf lore (gates cut into ridges, pillared halls, forges, vaults, and mines).

Current version: **1.5.0**.

## Features

- **Found a hold** with a Delving Charter on a stone mountainside, or discover one while exploring mountain biomes (at least 480 blocks from another gate).
- **Carved interiors**: a seven-by-five gate, pillared hall and throne, eight clan rooms, forge, vault, mason's cut, mess, rune niche, and a deep gallery.
- **Ten dwarf roles**: lord, steward, smith, mason, quartermaster, runesmith, prospector, delver, doorwarden, and warden, plus extra crew from spawn eggs (up to sixteen).
- **Jobs and supply chain**: delvers mine and mark trails with path torches; the quartermaster hauls ore, coal, and cobble; the smith smelts and crafts; the mason lines galleries and opens east rooms; the steward bakes bread; the runesmith binds seals; the warden patrols; the doorwarden and warden keep night watch.
- **Children and kin**: enough bread in the mess can bear a child, who later grows into the craft the hold has fewest of. Sidebar objective `dwarf_hold` shows ore, ingots, bread, and kin.
- **Trade and items**: empty-hand a dwarf to hear them, or trade for hold goods. Waybread gives a short regeneration; a rune seal gives resistance.

## How to found a hold

1. Stand on a stone mountainside in the overworld. Peaks, windswept hills, and groves work. A cliff of stone, deepslate, andesite, or granite is enough for the charter.
2. Put a Delving Charter in your hand.

```
/give @s dwarfhold:delving_charter
```

3. Use it on the stone face. The clan carves inward from that block. Walk into the gate as it opens. If a room is still solid, step closer. The script waits until that chunk is loaded, then keeps cutting.
4. When the gate is open, ten dwarves spawn on the stoop and walk to their stations.

Crafting a charter: paper, iron ingot, and cobbled deepslate, stacked in a column.

While you explore mountain biomes, a hold can also open on its own, at least 480 blocks from another gate.

## What you should see

- A stone stoop and a wide arch, seven blocks across and five tall. Stand at the brick face after you reapply the pack. The next pulses cut that whole face open, then keep cutting outward through cliff stone until the gate reaches daylight.
- A tall pillared hall, throne, and lamps in the ceiling.
- Eight clan rooms off the west road.
- Forge (lava pit, furnaces, anvil), vault, mason's cut, mess, and rune niche.
- A stepped ramp down to a deep gallery.
- Dwarves moving along those roads. The warden patrols.
- Delvers face the dig and break the stone in front of them. They stay at the face through the afternoon instead of walking back up the ramp. At an open cave they step in only when the floor is level or one block down, follow it, and mark the trail with a path torch. A deeper void stops them. They do not lay floor blocks in the air, and a stair is cut only where the floor is real stone. When the cave ends they walk back and cut that stair. Drops go into the mine chest. Each level is 24 paces, then eight steps down, four levels in all. After the mine is finished they cut up to four side tunnels, each with a small room.
- At night the clan lies down in the beds in the west rooms. The doorwarden and the warden stay on watch.
- The quartermaster hauls ore, coal, and sticks to the forge, path torches back to the mine, and cobble to the mason.
- The smith smelts ingots only when the forge has ore and coal, then can make path torches, vanilla torches, one hold axe, and one helm. A path torch is crafted from coal, a stick, and cobbled deepslate. The forge turns one coal and one stick into four when the mine needs light. Without coal and sticks the dig still goes on, and the road stays dark after one warning.
- The mason spends that cobble to set deepslate brick along the first gallery shoulder. After those courses, three cobble opens one slice of a new east room. Up to four rooms. Open sky stops the wing instead of building a bridge.
- The steward bakes bread from wheat. The runesmith binds a rune seal from lapis and iron.
- The prospector dresses a short path outside the gate.
- Extra dwarves from spawn eggs join the nearest hold as crew (up to sixteen) and walk the same roads. They do not take a named dwarf's path marker.
- Put wheat in any hold chest, or bread in the mess. The quartermaster hauls wheat to the mess. The steward bakes it (3 wheat to 1 bread). When the mess holds 4 bread, the hold can bear a child and spends 2 bread. At most four children, and at least three real minutes between births. A child walks the mess and hall, and after about eight real minutes grows into whichever craft the hold has fewest of, then takes a job. Kin on the sidebar stays the adult count.
- Empty-hand a dwarf to hear them. Trade with them for hold goods.
- Waybread gives a short regeneration. A rune seal gives resistance.

Sidebar objective `dwarf_hold` shows ore, ingots, bread, and kin when the vaultkeep counts the chests.

## Requirements

- **Minecraft Bedrock Edition 1.26.0 or newer** (Windows, consoles, or mobile).
- Script API module `@minecraft/server` **2.9.0**, declared as a stable (non-`beta`) dependency in the behavior pack manifest.
- Both packs must be active on the world: **Stoneward Holds Behaviors** and **Stoneward Holds Resources**.
- **World Experiments:** none required. The scripts are written for the stable module and do not use Beta APIs; entities are marked `is_experimental: false`. If a world refuses to load the behavior pack, turn on **Beta APIs** under Experiments and try again.

## Install the .mcaddon (Windows)

1. Build `StonewardHolds-1.5.0.mcaddon` from source (see below). The file is gitignored, so it is not in the repo.
2. On Windows, double-click the `.mcaddon`. Minecraft should open and import both packs. You can also import from inside Minecraft (Settings → Global Resources, or the Import button on a world's Resource Packs / Behavior Packs screens).
3. Create a world (Creative is the fastest test) or edit an existing one.
4. In **Edit World**, activate both packs:
   - Resource Packs → My Packs → **Stoneward Holds Resources**
   - Behavior Packs → My Packs → **Stoneward Holds Behaviors** (Minecraft may offer to turn on the matching resource pack)
5. Leave Experiments off unless the pack fails to load, as noted above. Save and enter the world.
6. An already-open world keeps the old script until you reapply the packs. Save and quit, import the new `.mcaddon`, then open the world again. The hold you already delved stays. The content log should show `stoneward-1.5.0`.

## Build the .mcaddon from source

Python 3 is enough to pack. The PowerShell script does the same on Windows.

```bash
python tools/pack_mcaddon.py          # writes StonewardHolds-1.5.0.mcaddon (gitignored)
```

```powershell
powershell -File tools\pack_mcaddon.ps1
```

## Run the tests

Node.js 18 or newer. No npm packages are required.

```bash
node tools/test_hold_plan.mjs         # hold layout / dig-plan checks
node tools/test_work_rules.mjs        # dwarf job rules
```

Offline checks cover the waypoint graph, job rules, and JSON. They are not a substitute for playing the world in Minecraft. This pack has not been clicked through inside Minecraft from the machine that prepared this repo; the first world test is yours. If a dwarf stands still, walk to them so the chunk stays loaded, then watch the path marker pull them along the corridor.

## Layout

| Path | Role |
|--|--|
| `behavior_packs/dwarfhold_bp/scripts` | Script API logic: `hold_plan.js` (layout), `hold_city.js` (carving), `dwarf_life.js` (schedules, jobs, children), `work_rules.js` |
| `behavior_packs/dwarfhold_bp/entities` | Ten dwarf roles plus the path marker |
| `resource_packs/dwarfhold_rp` | Models, textures, animations, language strings |
| `tools` | Packer, JSON generator, and offline tests |

Built `.mcaddon` files are not committed; build one with the packer.

## License

MIT, see [LICENSE](LICENSE). Copyright (c) 2026 Markus Peterson.

Minecraft is a trademark of Mojang Studios and Microsoft. Stoneward Holds is an unofficial fan add-on and is not affiliated with, endorsed by, or associated with Mojang or Microsoft.
