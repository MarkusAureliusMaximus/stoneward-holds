/**
 * Stoneward Holds — shared ids and the hold plan.
 * Pure data. No @minecraft/server import.
 *
 * Local space: +v digs into the mountain, +u is right when facing inward,
 * dy is the floor offset from the gate floor (origin.y + dy).
 * Feet stand in the air block at floorY + 1.
 * Every link is axis-aligned (same u or same v) so a 3-wide tunnel can join them.
 */

export const PACK_VERSION = "1.5.0";
export const FREEZE_VERSION = "stoneward-1.5.0";

export const DWARF_LORD_ID = "dwarfhold:dwarf_lord";
export const DWARF_STEWARD_ID = "dwarfhold:dwarf_steward";
export const DWARF_DOORWARDEN_ID = "dwarfhold:dwarf_doorwarden";
export const DWARF_WARDEN_ID = "dwarfhold:dwarf_warden";
export const DWARF_SMITH_ID = "dwarfhold:dwarf_smith";
export const DWARF_DELVER_ID = "dwarfhold:dwarf_delver";
export const DWARF_MASON_ID = "dwarfhold:dwarf_mason";
export const DWARF_QUARTERMASTER_ID = "dwarfhold:dwarf_quartermaster";
export const DWARF_RUNESMITH_ID = "dwarfhold:dwarf_runesmith";
export const DWARF_PROSPECTOR_ID = "dwarfhold:dwarf_prospector";
export const DWARF_CHILD_ID = "dwarfhold:dwarf_child";
export const PATH_MARKER_ID = "dwarfhold:path_marker";

export const DELVING_CHARTER_ID = "dwarfhold:delving_charter";
export const RUNE_SEAL_ID = "dwarfhold:rune_seal";
export const WAYBREAD_ID = "dwarfhold:waybread";
export const HOLD_AXE_ID = "dwarfhold:hold_axe";
export const DWARF_HELM_ID = "dwarfhold:dwarf_helm";

export const DWARF_NPC_IDS = Object.freeze([
  DWARF_LORD_ID,
  DWARF_STEWARD_ID,
  DWARF_DOORWARDEN_ID,
  DWARF_WARDEN_ID,
  DWARF_SMITH_ID,
  DWARF_DELVER_ID,
  DWARF_MASON_ID,
  DWARF_QUARTERMASTER_ID,
  DWARF_RUNESMITH_ID,
  DWARF_PROSPECTOR_ID,
]);

const NPC_SET = new Set(DWARF_NPC_IDS);

export function isDwarfNpc(typeId) {
  return typeof typeId === "string" && NPC_SET.has(typeId);
}

export function isDwarfChild(typeId) {
  return typeId === DWARF_CHILD_ID;
}

/** @type {readonly {role: string, typeId: string, name: string, title: string}[]} */
export const ROSTER = Object.freeze([
  { role: "lord", typeId: DWARF_LORD_ID, name: "Bram Stoneward", title: "Stoneward" },
  { role: "steward", typeId: DWARF_STEWARD_ID, name: "Orin Hallkeep", title: "Hallkeep" },
  { role: "doorwarden", typeId: DWARF_DOORWARDEN_ID, name: "Duran Gateward", title: "Gateward" },
  { role: "warden", typeId: DWARF_WARDEN_ID, name: "Kazan Axeward", title: "Axeward" },
  { role: "smith", typeId: DWARF_SMITH_ID, name: "Torin Forgefather", title: "Forgemaster" },
  { role: "delver", typeId: DWARF_DELVER_ID, name: "Rurik Deepdelver", title: "Deepdelver" },
  { role: "mason", typeId: DWARF_MASON_ID, name: "Brun Stonewright", title: "Stonewright" },
  { role: "quartermaster", typeId: DWARF_QUARTERMASTER_ID, name: "Hilda Vaultkeep", title: "Vaultkeep" },
  { role: "runesmith", typeId: DWARF_RUNESMITH_ID, name: "Svala Runekeep", title: "Runekeep" },
  { role: "prospector", typeId: DWARF_PROSPECTOR_ID, name: "Einar Veinseeker", title: "Veinseeker" },
]);

export const ROLE_GREETINGS = Object.freeze({
  lord: Object.freeze([
    "You stand in Stoneward Hall. Speak plain, and the mountain will answer.",
    "We delved this gate when the ridge was still young. Mind the pillars.",
    "Gold is a tool. A true hall is cut from living stone.",
    "The clan keeps its word longer than the ore lasts.",
  ]),
  steward: Object.freeze([
    "Hallkeep Orin. Beds, barrels, and the bell — I know where each one sits.",
    "If you are lost, follow the lamps. Every road leads back to the hall.",
    "Guests eat at the mess. Kin eat first when the stores run thin.",
  ]),
  doorwarden: Object.freeze([
    "Hold. Name yourself, then you may pass the gate.",
    "Nothing walks in from the weather that I do not see.",
    "The door is an arch. The watch is the door.",
  ]),
  warden: Object.freeze([
    "Axeward on the aisle. Trouble turns around here.",
    "Steel for the gate, stone for the rest. Trade if you came in peace.",
    "I walk the hall so the smith can keep his fire.",
  ]),
  smith: Object.freeze([
    "The forge is hot. Bring ore, leave with something that lasts.",
    "Iron remembers the hand that folded it.",
    "Stand clear of the lava pit. The fire is working.",
  ]),
  delver: Object.freeze([
    "The gallery goes down. The good veins are never in the daylight.",
    "I cut stone so the clan can keep building.",
    "Cobble for the mason, metal for the forge.",
  ]),
  mason: Object.freeze([
    "Every block I set has a neighbor it must hold.",
    "Walls, arches, and a floor that does not lie. That is the craft.",
    "Give me cobble and I will lengthen the deep cut.",
  ]),
  quartermaster: Object.freeze([
    "Vault's open for fair trade. Count what you take.",
    "Ore on the left, bread on the right, and no mixing the barrels.",
    "A hold starves from a sloppy ledger before it starves from a siege.",
  ]),
  runesmith: Object.freeze([
    "The niche remembers names. A rune seal if you walk the deep roads.",
    "I do not curse. I remind the stone who cut it.",
    "Amethyst for the lamp-mark, iron for the binding.",
  ]),
  prospector: Object.freeze([
    "The ridge told me where to put the gate. The ridge was right.",
    "I walk outside so the rest can stay below.",
    "Fresh stone, clean grain. This mountain will hold a city.",
  ]),
});

export const SCOREBOARD_ID = "dwarf_hold";

export const HOLD_PROP = "dwarfhold:holds";
export const LEASH_SLOTS = 10;

export const FLOOR_BLOCK = "polished_deepslate";
export const WALL_BLOCK = "deepslate_bricks";
export const PILLAR_BLOCK = "deepslate_tiles";
export const TRIM_BLOCK = "chiseled_deepslate";
export const LAMP_BLOCK = "shroomlight";

/**
 * Floor-relative waypoints. dy 0 is the gate floor.
 * @type {readonly {id: string, u: number, v: number, dy: number}[]}
 */
export const WAYPOINTS = Object.freeze([
  { id: "porch", u: 0, v: -4, dy: 0 },
  { id: "gate", u: 0, v: 0, dy: 0 },
  { id: "entry", u: 0, v: 8, dy: 0 },
  { id: "sp12", u: 0, v: 12, dy: 0 },
  { id: "hall_mouth", u: 0, v: 16, dy: 0 },
  { id: "hall_s", u: 0, v: 24, dy: 0 },
  { id: "hall", u: 0, v: 30, dy: 0 },
  { id: "hall_n", u: 0, v: 36, dy: 0 },
  { id: "throne_aisle", u: 0, v: 40, dy: 0 },
  { id: "throne", u: -5, v: 40, dy: 0 },
  { id: "mine_top", u: 0, v: 46, dy: 0 },
  { id: "mine_d1", u: 0, v: 49, dy: -3 },
  { id: "mine_d2", u: 0, v: 52, dy: -5 },
  { id: "mine_d3", u: 0, v: 55, dy: -7 },
  { id: "mine", u: 0, v: 62, dy: -7 },
  { id: "west0", u: -8, v: 30, dy: 0 },
  { id: "west1", u: -14, v: 30, dy: 0 },
  { id: "west2", u: -20, v: 30, dy: 0 },
  { id: "west3", u: -26, v: 30, dy: 0 },
  { id: "q6", u: -31, v: 30, dy: 0 },
  { id: "q0", u: -26, v: 35, dy: 0 },
  { id: "q1", u: -20, v: 35, dy: 0 },
  { id: "q2", u: -14, v: 35, dy: 0 },
  { id: "q3", u: -26, v: 24, dy: 0 },
  { id: "q4", u: -20, v: 24, dy: 0 },
  { id: "q5", u: -14, v: 24, dy: 0 },
  { id: "q7", u: -31, v: 35, dy: 0 },
  { id: "east_door", u: 8, v: 24, dy: 0 },
  { id: "east_junc", u: 12, v: 24, dy: 0 },
  { id: "forge", u: 18, v: 24, dy: 0 },
  { id: "east_m", u: 12, v: 32, dy: 0 },
  { id: "east_n", u: 12, v: 38, dy: 0 },
  { id: "store", u: 17, v: 38, dy: 0 },
  { id: "ej12", u: 6, v: 12, dy: 0 },
  { id: "east_low", u: 12, v: 12, dy: 0 },
  { id: "mason", u: 17, v: 12, dy: 0 },
  { id: "mess_j", u: -7, v: 8, dy: 0 },
  { id: "mess", u: -7, v: 10, dy: 0 },
  { id: "shrine_j", u: 5, v: 8, dy: 0 },
  { id: "shrine", u: 5, v: 5, dy: 0 },
]);

/** Axis-aligned edges. Bidirectional. */
export const LINKS = Object.freeze([
  ["porch", "gate"],
  ["gate", "entry"],
  ["entry", "sp12"],
  ["sp12", "hall_mouth"],
  ["hall_mouth", "hall_s"],
  ["hall_s", "hall"],
  ["hall", "hall_n"],
  ["hall_n", "throne_aisle"],
  ["throne_aisle", "throne"],
  ["throne_aisle", "mine_top"],
  ["mine_top", "mine_d1"],
  ["mine_d1", "mine_d2"],
  ["mine_d2", "mine_d3"],
  ["mine_d3", "mine"],
  ["hall", "west0"],
  ["west0", "west1"],
  ["west1", "west2"],
  ["west2", "west3"],
  ["west3", "q6"],
  ["west3", "q0"],
  ["west2", "q1"],
  ["west1", "q2"],
  ["west3", "q3"],
  ["west2", "q4"],
  ["west1", "q5"],
  ["q6", "q7"],
  ["hall_s", "east_door"],
  ["east_door", "east_junc"],
  ["east_junc", "forge"],
  ["east_junc", "east_m"],
  ["east_m", "east_n"],
  ["east_n", "store"],
  ["sp12", "ej12"],
  ["ej12", "east_low"],
  ["east_low", "mason"],
  ["entry", "mess_j"],
  ["mess_j", "mess"],
  ["entry", "shrine_j"],
  ["shrine_j", "shrine"],
]);

/**
 * Larger chambers carved in addition to the 3-wide tunnels.
 * h = air blocks above the floor. dy matches the waypoints inside.
 */
export const CHAMBERS = Object.freeze([
  { id: "mouth", u1: -3, u2: 3, v1: -6, v2: 1, dy: 0, h: 5 },
  { id: "hall", u1: -8, u2: 8, v1: 16, v2: 43, dy: 0, h: 7 },
  { id: "forge", u1: 14, u2: 23, v1: 19, v2: 29, dy: 0, h: 4 },
  { id: "store", u1: 14, u2: 21, v1: 34, v2: 42, dy: 0, h: 4 },
  { id: "mason", u1: 14, u2: 21, v1: 8, v2: 16, dy: 0, h: 3 },
  { id: "mess", u1: -12, u2: -4, v1: 6, v2: 13, dy: 0, h: 3 },
  { id: "shrine", u1: 3, u2: 9, v1: 3, v2: 9, dy: 0, h: 3 },
  { id: "q0", u1: -28, u2: -23, v1: 32, v2: 37, dy: 0, h: 3 },
  { id: "q1", u1: -22, u2: -17, v1: 32, v2: 37, dy: 0, h: 3 },
  { id: "q2", u1: -16, u2: -11, v1: 32, v2: 37, dy: 0, h: 3 },
  { id: "q3", u1: -28, u2: -23, v1: 21, v2: 27, dy: 0, h: 3 },
  { id: "q4", u1: -22, u2: -17, v1: 21, v2: 27, dy: 0, h: 3 },
  { id: "q5", u1: -16, u2: -11, v1: 21, v2: 27, dy: 0, h: 3 },
  { id: "q6", u1: -34, u2: -29, v1: 27, v2: 32, dy: 0, h: 3 },
  { id: "q7", u1: -34, u2: -29, v1: 33, v2: 38, dy: 0, h: 3 },
  { id: "gallery", u1: -5, u2: 5, v1: 58, v2: 70, dy: -7, h: 4 },
]);

/** Work / meet / sleep / wander targets. Night watch roles stay up. */
export const ROLE_GOALS = Object.freeze({
  lord: { work: "throne", meet: "hall", sleep: "q0", wander: "hall", night: "sleep" },
  steward: { work: "hall", meet: "mess", sleep: "q1", wander: "hall", night: "sleep" },
  doorwarden: { work: "gate", meet: "porch", sleep: "gate", wander: "entry", night: "watch" },
  warden: { work: "hall", meet: "east_door", sleep: "hall", wander: "west0", night: "watch" },
  smith: { work: "forge", meet: "hall", sleep: "q2", wander: "east_junc", night: "sleep" },
  delver: { work: "mine", meet: "hall", sleep: "q3", wander: "mine", night: "sleep" },
  mason: { work: "mason", meet: "hall", sleep: "q4", wander: "east_low", night: "sleep" },
  quartermaster: { work: "store", meet: "hall", sleep: "q5", wander: "east_n", night: "sleep" },
  runesmith: { work: "shrine", meet: "hall", sleep: "q6", wander: "shrine_j", night: "sleep" },
  prospector: { work: "porch", meet: "gate", sleep: "q7", wander: "porch", night: "sleep" },
});

export const PILLARS = Object.freeze([
  { u: -5, v: 22 },
  { u: 5, v: 22 },
  { u: -5, v: 31 },
  { u: 5, v: 31 },
  { u: -5, v: 38 },
  { u: 5, v: 38 },
]);

/** Decor anchors. Must stay off tunnel centerlines. */
export const FURNISH = Object.freeze({
  throneGold: { u: -5, v: 42, dy: 0 },
  forgeChest: { u: 16, v: 21, dy: 0 },
  forgeLava: { u: 22, v: 28, dy: 0 },
  storeChest: { u: 19, v: 36, dy: 0 },
  messChest: { u: -10, v: 12, dy: 0 },
  masonChest: { u: 19, v: 14, dy: 0 },
  mineChest: { u: 3, v: 64, dy: -7 },
  shrineMark: { u: 8, v: 4, dy: 0 },
  gateSign: { u: 2, v: -1, dy: 0 },
  hallSign: { u: 3, v: 18, dy: 0 },
});

export const GREET_COOLDOWN_MS = 2000;
export const CHARTER_COOLDOWN_MS = 8000;
export const JOB_COOLDOWN_MS = 7000;
export const JOB_RETRY_MS = 3500;
export const LIFE_POLL_TICKS = 10;
export const BUILD_OPS_PER_TICK = 3;
export const WORLDGEN_TICKS = 600;
export const WORLDGEN_MIN_DIST = 480;
export const HOLD_NEAR_REJECT = 96;

export const MOUNTAIN_BIOME_SNIPS = Object.freeze([
  "peak",
  "stony",
  "frozen_peaks",
  "jagged",
  "snowy_slopes",
  "meadow",
  "grove",
  "windswept",
  "extreme_hills",
  "cherry_grove",
]);
