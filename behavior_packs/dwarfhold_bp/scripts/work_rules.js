/**
 * Dig drops and work cursors. Pure: no @minecraft/server.
 * Hold fabric (bricks, polished floors, chests, torches) is not a dig drop.
 * Ores are matched before plain deepslate so deepslate_iron_ore is not cobble.
 */

export const MINE_LEVELS = 4;
export const MINE_PACES = 24;
export const STAIR_STEPS = 8;
export const MINE_FACE_CAP = MINE_PACES;
export const MINE_AIR_CAP = 2;
export const MINE_SIDE_CAP = 10;
export const MASON_SIDES = 2;
export const APPROACH_CAP = 12;
export const WING_CAP = 4;
export const WING_COST = 3;
export const EXPLORE_CAP = 36;
export const ROAD_CAP = 12;
export const BRANCH_CAP = 4;
export const BRANCH_LEN = 10;

const FABRIC_PARTS = [
  "brick",
  "polished_",
  "chiseled",
  "tiles",
  "smooth_",
  "mossy",
  "cracked",
  "slab",
  "stair",
  "_wall",
  "chest",
  "barrel",
  "furnace",
  "smoker",
  "anvil",
  "bed",
  "door",
  "_gate",
  "sign",
  "spawner",
  "portal",
  "bedrock",
  "obsidian",
  "shroomlight",
  "lantern",
  "torch",
  "campfire",
  "candle",
  "bell",
  "crafting_table",
  "smithing_table",
  "stonecutter",
  "amethyst",
  "gold_block",
  "ladder",
  "infested",
  "reinforced_",
  "command_block",
  "barrier",
  "structure_void",
  "jigsaw",
];

export function bareId(typeId) {
  return String(typeId || "").toLowerCase().replace(/^minecraft:/, "");
}

function drop(item, n) {
  return { item: "minecraft:" + item, n: n };
}

function isFabric(id) {
  for (let i = 0; i < FABRIC_PARTS.length; i++) {
    if (id.indexOf(FABRIC_PARTS[i]) >= 0) return true;
  }
  return false;
}

/** @returns {{item: string, n: number} | null} */
export function digResult(typeId) {
  const id = bareId(typeId);
  if (!id || id === "air" || id === "cave_air" || id === "void_air") return null;
  if (id.indexOf("lava") >= 0 || id === "water" || id === "flowing_water" || id === "bubble_column") {
    return null;
  }
  if (isFabric(id)) return null;

  if (id === "coal_ore" || id === "deepslate_coal_ore") return drop("coal", 1);
  if (id === "iron_ore" || id === "deepslate_iron_ore") return drop("raw_iron", 1);
  if (id === "copper_ore" || id === "deepslate_copper_ore") return drop("raw_copper", 1);
  if (id === "gold_ore" || id === "deepslate_gold_ore" || id === "nether_gold_ore") return drop("raw_gold", 1);
  if (id === "diamond_ore" || id === "deepslate_diamond_ore") return drop("diamond", 1);
  if (id === "emerald_ore" || id === "deepslate_emerald_ore") return drop("emerald", 1);
  if (id === "lapis_ore" || id === "deepslate_lapis_ore") return drop("lapis_lazuli", 2);
  if (
    id === "redstone_ore" ||
    id === "deepslate_redstone_ore" ||
    id === "lit_redstone_ore" ||
    id === "lit_deepslate_redstone_ore"
  ) {
    return drop("redstone", 2);
  }
  if (id === "ancient_debris") return drop("ancient_debris", 1);
  if (id === "nether_quartz_ore") return drop("quartz", 1);

  if (id.endsWith("_log") || id.endsWith("_stem") || id.endsWith("_hyphae") || id.endsWith("_wood")) {
    return drop("stick", 2);
  }
  if (id === "gravel") return drop("gravel", 1);
  if (
    id === "dirt" ||
    id === "grass_block" ||
    id === "podzol" ||
    id === "mycelium" ||
    id === "mud" ||
    id === "coarse_dirt" ||
    id === "rooted_dirt"
  ) {
    return drop("dirt", 1);
  }
  if (id === "deepslate" || id === "cobbled_deepslate" || id === "tuff") return drop("cobbled_deepslate", 1);
  if (
    id === "stone" ||
    id === "cobblestone" ||
    id === "andesite" ||
    id === "diorite" ||
    id === "granite" ||
    id === "basalt" ||
    id === "blackstone" ||
    id === "calcite" ||
    id === "dripstone_block" ||
    id === "pointed_dripstone"
  ) {
    return drop("cobblestone", 1);
  }
  return null;
}

/** Floor of a mine level. Level 0 is the gallery. Each level drops eight blocks. */
export function levelFloorDy(depth) {
  return -7 - (depth | 0) * 8;
}

/**
 * Next pace straight in from the gallery. v 71 is the first uncarved slice.
 * Deeper levels continue past the stair that joins them.
 */
export function forwardFace(mineDig, depth) {
  const n = mineDig | 0;
  const d = depth | 0;
  if (d < 0 || d >= MINE_LEVELS) return null;
  if (n < 0 || n >= MINE_PACES) return null;
  const floorDy = levelFloorDy(d);
  const v = 71 + d * (MINE_PACES + STAIR_STEPS) + n;
  return { u0: -1, u1: 1, v: v, floorDy: floorDy, body: [floorDy + 1, floorDy + 2, floorDy + 3] };
}

/** Eight steps down to the next level. One block lower and one pace deeper each step. */
export function stairStep(stairN, depth) {
  const s = stairN | 0;
  const d = depth | 0;
  if (d < 0 || d >= MINE_LEVELS - 1) return null;
  if (s < 0 || s >= STAIR_STEPS) return null;
  const floorDy = levelFloorDy(d) - (s + 1);
  const v = 71 + d * (MINE_PACES + STAIR_STEPS) + MINE_PACES + s;
  return { u0: -1, u1: 1, v: v, floorDy: floorDy, body: [floorDy + 1, floorDy + 2, floorDy + 3] };
}

/**
 * Side pocket once a level runs out of stone. u ±6 is just outside the gallery air.
 * salt picks which wall a delver tries first.
 */
export function sidePocket(mineSide, salt, depth) {
  const n = mineSide | 0;
  const d = depth | 0;
  if (n < 0 || n >= MINE_SIDE_CAP) return null;
  const sign = (salt | 0) % 2 === 0 ? 1 : -1;
  const flip = n >= 5 ? -sign : sign;
  const floorDy = levelFloorDy(d);
  const v = 62 + d * (MINE_PACES + STAIR_STEPS) + (n % 5);
  return { u: flip * 6, v: v, floorDy: floorDy, body: [floorDy + 1, floorDy + 2, floorDy + 3] };
}

/** Brick shoulder along the first gallery. Deeper cuts stay rough stone. */
export function masonCourse(masonLay) {
  const len = 13;
  const cap = len * MASON_SIDES;
  const n = masonLay | 0;
  if (n < 0 || n >= cap) return null;
  const side = Math.floor(n / len) % 2 === 0 ? 2 : -2;
  const along = n % len;
  return {
    u: side,
    v: 58 + along,
    torchU: side > 0 ? 1 : -1,
    floorDy: -7,
    brickDy: -6,
    torchDy: -6,
    cap: cap,
  };
}

/**
 * One slice of a new east room. Corridor first, then the chamber.
 * Rooms sit east of the workshops so they do not eat the forge.
 */
export function wingSlice(wingN, step) {
  const i = wingN | 0;
  const s = step | 0;
  if (i < 0 || i >= WING_CAP) return null;
  const vMid = 12 + i * 10;
  const id = "wing" + i;
  const link = i === 0 ? "east_low" : "wing" + (i - 1);
  const center = { u: 30, v: vMid };
  if (s >= 0 && s <= 7) {
    return {
      kind: "hall",
      u: 21 + s,
      v0: vMid - 1,
      v1: vMid + 1,
      floorDy: 0,
      body: [1, 2, 3],
      id: id,
      link: link,
      center: center,
      last: false,
    };
  }
  const row = s - 8;
  if (row < 0 || row > 4) return null;
  return {
    kind: "room",
    u0: 29,
    u1: 33,
    v: vMid - 2 + row,
    floorDy: 0,
    body: [1, 2, 3],
    id: id,
    link: link,
    center: center,
    last: row === 4,
  };
}

/** One pace outside the stoop. The gate opening occupies v -12..-7. */
export function approachStep(steps) {
  const n = steps | 0;
  if (n < 0 || n >= APPROACH_CAP) return null;
  return { u0: -1, u1: 1, v: -13 - n, floorDy: 0, body: [1, 2, 3] };
}

/** A block a dwarf can stand on. Air, cave air, and liquids are not a floor. */
export function blockSupportsFloor(typeId) {
  const id = bareId(typeId);
  if (!id || id === "air" || id === "cave_air" || id === "void_air") return false;
  if (id.indexOf("lava") >= 0 || id === "water" || id === "flowing_water" || id === "bubble_column") return false;
  if (id.indexOf("torch") >= 0 || id.indexOf("flower") >= 0 || id.indexOf("sapling") >= 0) return false;
  if (id === "short_grass" || id === "tall_grass" || id === "fern" || id === "snow_layer") return false;
  if (id === "vine" || id === "glow_lichen" || id === "hanging_roots") return false;
  return true;
}

/**
 * True when this floor block is real ground with stone under it.
 * Air over a lower shelf is a cave lip, not a place to lay a bridge.
 */
export function floorIsSupported(floorId, belowId) {
  return blockSupportsFloor(floorId) && blockSupportsFloor(belowId);
}

/** Polish a floor only when the dig actually broke stone that has solid ground under it. */
export function floorCanPolish(floorId, belowId) {
  return !!digResult(floorId) && blockSupportsFloor(belowId);
}

/**
 * The next block toward `to`, or null when `to` is here or the step would
 * move away from it. `to` is a block position; `from` is an entity position.
 */
export function aimAhead(from, to) {
  if (!from || !to) return null;
  const tx = to.x + 0.5;
  const tz = to.z + 0.5;
  const dx = tx - from.x;
  const dz = tz - from.z;
  const adx = Math.abs(dx);
  const adz = Math.abs(dz);
  if (adx < 0.75 && adz < 0.75) return null;
  const sx = dx === 0 ? 0 : dx > 0 ? 1 : -1;
  const sz = dz === 0 ? 0 : dz > 0 ? 1 : -1;
  const alongX = adx >= adz;
  const x = Math.floor(from.x) + (alongX ? sx : 0);
  const z = Math.floor(from.z) + (alongX ? 0 : sz);
  const y = Math.floor(from.y);
  const cellDist = Math.hypot(x + 0.5 - tx, z + 0.5 - tz);
  const hereDist = Math.hypot(from.x - tx, from.z - tz);
  if (cellDist >= hereDist - 0.15) return null;
  return { x: x, y: y, z: z, alongX: alongX };
}

/**
 * Which block the delver should swing at. A hop behind the dwarf, relative
 * to the mine face, is ignored. Meeting in the hall does not dig the road home.
 * `hop` and `site` are block positions. `loc` is the entity.
 */
export function digTarget(loc, hop, site, phase) {
  if (!loc || !site) return null;
  const sx = site.x + 0.5;
  const sz = site.z + 0.5;
  const here = Math.hypot(loc.x - sx, loc.z - sz);
  if (!hop) {
    if (phase === "meet" || here <= 1.2) return null;
    return site;
  }
  const hopDist = Math.hypot(hop.x + 0.5 - sx, hop.z + 0.5 - sz);
  if (hopDist + 0.25 < here) return hop;
  if (phase === "meet" || here <= 1.2) return null;
  const dwarfToHop = Math.hypot(loc.x - (hop.x + 0.5), loc.z - (hop.z + 0.5));
  const onTheWay = dwarfToHop + here <= hopDist + 1.25;
  if (!onTheWay) return null;
  return site;
}

/**
 * Next waypoint that still leads to the goal. Points are block positions
 * along the path, goal included. A walker who has passed a point is not
 * sent back to it.
 */
export function pickForwardPoint(loc, points, goal) {
  if (!loc || !points || !points.length || !goal) return null;
  const gx = goal.x + 0.5;
  const gz = goal.z + 0.5;
  const here = Math.hypot(loc.x - gx, loc.z - gz);
  if (here <= 1.6) return points[points.length - 1];
  let bestI = 0;
  let bestD = Infinity;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const d = Math.hypot(loc.x - (p.x + 0.5), loc.z - (p.z + 0.5));
    if (d < bestD) {
      bestD = d;
      bestI = i;
    }
  }
  let targetI = bestI;
  if (bestI + 1 < points.length && (bestD <= 1.8 || closerThan(loc, points[bestI + 1], points[bestI]))) {
    targetI = bestI + 1;
  }
  const chosen = points[targetI];
  const chosenGoal = Math.hypot(chosen.x + 0.5 - gx, chosen.z + 0.5 - gz);
  if (chosenGoal > here + 0.6 && targetI + 1 < points.length) {
    const further = points[targetI + 1];
    const furtherGoal = Math.hypot(further.x + 0.5 - gx, further.z + 0.5 - gz);
    if (furtherGoal < here) return further;
  }
  return chosen;
}

function closerThan(loc, a, b) {
  const da = Math.hypot(loc.x - (a.x + 0.5), loc.z - (a.z + 0.5));
  const db = Math.hypot(loc.x - (b.x + 0.5), loc.z - (b.z + 0.5));
  return da + 0.2 < db;
}

/**
 * Keep a short trail of feet positions. Older points fall off so the hold
 * record stays under the dynamic-property cap. The torches in the world
 * remain and still light the road.
 */
export function rememberRoad(road, point, cap) {
  const limit = cap > 0 ? cap : ROAD_CAP;
  const next = [];
  const src = road || [];
  for (let i = 0; i < src.length; i++) {
    const p = src[i];
    if (!p) continue;
    next.push({ x: p.x | 0, y: p.y | 0, z: p.z | 0 });
  }
  if (!point) return next;
  const x = point.x | 0;
  const y = point.y | 0;
  const z = point.z | 0;
  const last = next[next.length - 1];
  if (!last || last.x !== x || last.y !== y || last.z !== z) {
    next.push({ x: x, y: y, z: z });
  }
  while (next.length > limit) next.shift();
  return next;
}

/**
 * Pick the next cave or tunnel step. Options are already known to be
 * walkable or diggable. A step more than one block up or down is refused.
 * A reverse step loses, so a dead end ends the trip instead of pacing back.
 */
export function chooseExplore(prev, here, options) {
  if (!here || !options || !options.length) return null;
  const back = prev || here;
  let hx = here.x - back.x;
  let hz = here.z - back.z;
  if (hx === 0 && hz === 0) {
    hx = 0;
    hz = 1;
  }
  const sx = hx === 0 ? 0 : hx > 0 ? 1 : -1;
  const sz = hz === 0 ? 0 : hz > 0 ? 1 : -1;
  let best = null;
  let bestScore = 0;
  for (let i = 0; i < options.length; i++) {
    const opt = options[i];
    if (!opt) continue;
    const dx = opt.x - here.x;
    const dy = opt.y - here.y;
    const dz = opt.z - here.z;
    if (Math.abs(dx) + Math.abs(dz) !== 1) continue;
    if (Math.abs(dy) > 1) continue;
    if (opt.x === back.x && opt.y === back.y && opt.z === back.z) continue;
    let score = (dx * sx + dz * sz) * 2;
    if (dy === 0) score += 1;
    if (dy > 0) score += 1;
    if (dy < 0) score -= 1;
    if (opt.kind === "walk") score += 2;
    if (opt.kind === "dig") score += 1;
    if (dx === -sx && dz === -sz && (sx !== 0 || sz !== 0)) score -= 8;
    if (score > bestScore) {
      bestScore = score;
      best = opt;
    }
  }
  return best;
}

/** Yaw that lays a sleeper's head toward the pillow. Head of the bed is +v. */
export function bedHead(axis) {
  if (axis === "nz") return { x: 0, z: -1, direction: 2, yaw: 180 };
  if (axis === "px") return { x: 1, z: 0, direction: 1, yaw: -90 };
  if (axis === "nx") return { x: -1, z: 0, direction: 3, yaw: 90 };
  return { x: 0, z: 1, direction: 0, yaw: 0 };
}
