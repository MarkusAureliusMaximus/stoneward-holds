# Stoneward Holds

A Minecraft Bedrock add-on. Dwarves delve a city into a stone mountain: a cliff gate, a pillared great hall, clan rooms, a forge, a vault, a mason's cut, a mess, a rune niche, and a deep gallery. Ten dwarves walk that road and work their stations.

The life loop follows the same idea as the tiki grove mod: a waypoint graph, a personal path marker, and `follow_mob`. The buildings are underground holds, not jungle towns.

Inspired by mountain-dwarf lore (gates cut into ridges, pillared halls, forges, vaults, and mines). The names and lines are original.

## Pack

| | |
|--|--|
| Behavior | `behavior_packs/dwarfhold_bp` |
| Resources | `resource_packs/dwarfhold_rp` |
| Script | `@minecraft/server` 2.9.0 |
| Engine | 1.26.0 or newer |
| Version | 1.5.0 |

Import file, after you build it: `StonewardHolds-1.5.0.mcaddon`.

An already-open world keeps the old script until you reapply the packs. Save and quit, double-click the new mcaddon, then open the world again. The hold you already delved stays. The content log should show `stoneward-1.5.0`.

```powershell
powershell -File tools\pack_mcaddon.ps1
```

In Minecraft: double-click the mcaddon, or use Settings, then Global Resources, and turn on both Stoneward packs. Create a new world or apply the packs to an existing one. Creative is the fastest test.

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

## Honest limit

This pack has not been clicked through inside Minecraft from this machine. Offline checks cover the waypoint graph and JSON. The first world test is yours. If a dwarf stands still, walk to them so the chunk stays loaded, then watch the path marker pull them along the corridor.

## Development

Requirements: Python 3 (packing) and Node.js 18+ (offline tests). No npm packages are needed.

```bash
python tools/pack_mcaddon.py          # builds StonewardHolds-1.5.0.mcaddon (gitignored)
node tools/test_hold_plan.mjs         # hold layout / dig-plan checks
node tools/test_work_rules.mjs        # dwarf job rules
```

| Folder | What lives there |
|--|--|
| `behavior_packs/dwarfhold_bp/scripts` | Script API logic: `hold_plan.js` (layout), `hold_city.js` (carving), `dwarf_life.js` (schedules, jobs, children), `work_rules.js` |
| `behavior_packs/dwarfhold_bp/entities` | Ten dwarf roles plus the path marker |
| `resource_packs/dwarfhold_rp` | Models, textures, animations, language strings |
| `tools` | Packer, JSON generator and offline tests |

Built `.mcaddon` files are not committed; build one with the packer.

## License

MIT, see [LICENSE](LICENSE). Copyright (c) 2026 Markus Peterson. Minecraft is a trademark of Mojang/Microsoft; this is an unofficial fan add-on.
