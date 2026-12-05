/**
 * Stoneward hold founding, worldgen, and the chunk-safe build cursor.
 */
import { world, system, GameMode, EquipmentSlot } from "@minecraft/server";
import { planHold, toWorld } from "./hold_plan.js";
import {
  HOLD_PROP,
  DELVING_CHARTER_ID,
  HOLD_NEAR_REJECT,
  WORLDGEN_TICKS,
  WORLDGEN_MIN_DIST,
  MOUNTAIN_BIOME_SNIPS,
  BUILD_OPS_PER_TICK,
} from "./constants.js";
import {
  aimAhead,
  bedHead,
  blockSupportsFloor,
  chooseExplore,
  digResult,
  floorCanPolish,
  floorIsSupported,
  forwardFace,
  rememberRoad,
  sidePocket,
  stairStep,
  masonCourse,
  approachStep,
  wingSlice,
  BRANCH_CAP,
  BRANCH_LEN,
  EXPLORE_CAP,
  MINE_LEVELS,
  ROAD_CAP,
  STAIR_STEPS,
  WING_CAP,
  WING_COST,
} from "./work_rules.js";

const MAX_FILL = 32768;
const PATH_TORCH = "dwarfhold:path_torch";
const AXES = [
  { id: "pz", x: 0, z: 1 },
  { id: "nz", x: 0, z: -1 },
  { id: "px", x: 1, z: 0 },
  { id: "nx", x: -1, z: 0 },
];
const HALL_SAMPLES = [
  [-4, 20], [0, 20], [4, 20],
  [-4, 24], [0, 24], [4, 24],
  [-4, 28], [0, 28], [4, 28],
  [-4, 32], [0, 32], [4, 36],
];


const STONE_BITS = [
  "stone",
  "deepslate",
  "andesite",
  "diorite",
  "granite",
  "tuff",
  "calcite",
  "basalt",
  "blackstone",
  "obsidian",
  "ore",
];

let builderArmed = false;
let failStreak = 0;
let warnedWait = false;
let worldgenAccum = 0;

function tell(player, text) {
  if (!player) return;
  try {
    player.sendMessage(text);
  } catch (err) {
    console.warn("[dwarfhold] message:", err);
  }
}

function isUnloaded(err) {
  if (!err) return false;
  const name = String(err.name || "");
  const msg = String(err.message || err);
  return name.includes("Unloaded") || msg.includes("Unloaded") || msg.includes("unloaded");
}

/** Remember a birth on the hold record. Missing lastBirth means no child yet. */
export function noteBirth(holdId) {
  try {
    const holds = listHolds();
    const hold = holds.find((h) => h && h.id === holdId);
    if (!hold) return false;
    hold.lastBirth = Date.now();
    return saveHolds(holds);
  } catch (err) {
    console.warn("[dwarfhold] noteBirth:", err);
    return false;
  }
}

export function listHolds() {
  try {
    const raw = world.getDynamicProperty(HOLD_PROP);
    if (typeof raw !== "string" || raw.length === 0) return [];
    const data = JSON.parse(raw);
    return Array.isArray(data) ? data : [];
  } catch (err) {
    console.warn("[dwarfhold] listHolds:", err);
    return [];
  }
}

function saveHolds(holds) {
  try {
    let payload = holds;
    let json = JSON.stringify(payload);
    if (json.length > 32767) {
      payload = holds.map((h) => {
        const copy = Object.assign({}, h);
        delete copy.beds;
        return copy;
      });
      json = JSON.stringify(payload);
      console.warn("[dwarfhold] dropped beds to fit the hold record");
    }
    if (json.length > 32767) {
      console.warn(`[dwarfhold] persist skipped, length ${json.length}`);
      return false;
    }
    world.setDynamicProperty(HOLD_PROP, json);
    return true;
  } catch (err) {
    console.warn("[dwarfhold] persist:", err);
    return false;
  }
}

function bare(block) {
  return String(block || "").replace(/^minecraft:/, "");
}

function isStoneType(typeId) {
  if (!typeId || typeof typeId !== "string") return false;
  const id = typeId.toLowerCase();
  if (id.includes("slab") || id.includes("stair") || id.includes("bedrock")) return false;
  for (let i = 0; i < STONE_BITS.length; i++) {
    if (id.includes(STONE_BITS[i])) return true;
  }
  return false;
}

function isAirType(typeId) {
  if (!typeId || typeof typeId !== "string") return false;
  const id = typeId.replace("minecraft:", "");
  return id === "air" || id === "cave_air" || id === "void_air";
}

function axisStep(axis) {
  for (let i = 0; i < AXES.length; i++) {
    if (AXES[i].id === axis) return AXES[i];
  }
  return null;
}

function holdDistance(x, z, maxDist) {
  const holds = listHolds();
  const limit = maxDist * maxDist;
  for (let i = 0; i < holds.length; i++) {
    const dx = holds[i].x - x;
    const dz = holds[i].z - z;
    if (dx * dx + dz * dz <= limit) return true;
  }
  return false;
}

function bestAxis(dim, origin) {
  let best = null;
  let bestN = 13;
  for (let a = 0; a < AXES.length; a++) {
    const step = AXES[a];
    let n = 0;
    for (let i = 1; i <= 20; i++) {
      const block = dim.getBlock({
        x: origin.x + step.x * i,
        y: origin.y,
        z: origin.z + step.z * i,
      });
      if (block && isStoneType(block.typeId)) n++;
    }
    if (n > bestN) {
      bestN = n;
      best = step.id;
    }
  }
  return best;
}

function countHallStone(dim, origin, axis) {
  let n = 0;
  for (let i = 0; i < HALL_SAMPLES.length; i++) {
    const p = toWorld(origin, axis, HALL_SAMPLES[i][0], HALL_SAMPLES[i][1], 0);
    const block = dim.getBlock(p);
    if (block && isStoneType(block.typeId)) n++;
  }
  return n;
}

function shiftIn(origin, axis, n) {
  const step = axisStep(axis);
  return {
    x: origin.x + step.x * n,
    y: origin.y,
    z: origin.z + step.z * n,
  };
}

function consumeCharter(player) {
  try {
    if (player.getGameMode() === GameMode.Creative) return;
  } catch (err) {
    console.warn("[dwarfhold] gamemode:", err);
  }
  try {
    const equip = player.getComponent("minecraft:equippable");
    if (!equip) return;
    const stack = equip.getEquipment(EquipmentSlot.Mainhand);
    if (!stack || stack.typeId !== DELVING_CHARTER_ID) return;
    if (stack.amount > 1) {
      stack.amount -= 1;
      equip.setEquipment(EquipmentSlot.Mainhand, stack);
    } else {
      equip.setEquipment(EquipmentSlot.Mainhand, undefined);
    }
  } catch (err) {
    console.warn("[dwarfhold] consume:", err);
  }
}

function commitHold(player, origin, axis, opts) {
  let plan;
  try {
    plan = planHold(origin, axis);
  } catch (err) {
    console.warn("[dwarfhold] planHold:", err);
    if (opts.tellFail) tell(player, "The stone refused that delving.");
    return false;
  }
  const rec = {
    id: `${origin.x}_${origin.y}_${origin.z}`,
    x: origin.x,
    y: origin.y,
    z: origin.z,
    axis,
    phase: "building",
    spawned: false,
    opIndex: 0,
    galleryExtra: 0,
    waypoints: plan.waypoints,
    chests: plan.chests,
    beds: plan.beds,
  };
  const holds = listHolds();
  if (holds.some((h) => h && h.id === rec.id)) {
    if (opts.tellFail) tell(player, "Another hold already delves this stone.");
    return false;
  }
  holds.push(rec);
  if (!saveHolds(holds)) {
    if (opts.tellFail) tell(player, "The stone refused that delving.");
    return false;
  }
  if (opts.message) tell(player, opts.message);
  if (opts.consume) consumeCharter(player);
  console.warn(`[dwarfhold] founding ${rec.id} ${axis}`);
  return true;
}

export function tryFoundHold(player, blockLoc) {
  try {
    if (!player || !blockLoc) return;
    if (player.dimension.id !== "minecraft:overworld") {
      tell(player, "A hold must be delved in the overworld.");
      return;
    }
    const dim = player.dimension;
    const origin0 = {
      x: Math.floor(Number(blockLoc.x)),
      y: Math.floor(Number(blockLoc.y)),
      z: Math.floor(Number(blockLoc.z)),
    };
    if (holdDistance(origin0.x, origin0.z, HOLD_NEAR_REJECT)) {
      tell(player, "Another hold already delves this stone.");
      return;
    }
    try {
      const probe = dim.getBlock(origin0);
      if (!probe) {
        tell(player, "This chunk is not loaded. Step closer and use the charter again.");
        return;
      }
    } catch (err) {
      console.warn("[dwarfhold] probe:", err);
      tell(player, "This chunk is not loaded. Step closer and use the charter again.");
      return;
    }
    let axis;
    try {
      axis = bestAxis(dim, origin0);
    } catch (err) {
      console.warn("[dwarfhold] axis:", err);
      if (isUnloaded(err)) {
        tell(player, "This chunk is not loaded. Step closer and use the charter again.");
      } else {
        tell(player, "The stone here is too thin for a hold. Try a mountainside.");
      }
      return;
    }
    if (!axis) {
      tell(player, "The stone here is too thin for a hold. Try a mountainside.");
      return;
    }
    let origin = origin0;
    let stoneCount;
    try {
      stoneCount = countHallStone(dim, origin, axis);
      if (stoneCount < 7) {
        origin = shiftIn(origin, axis, 4);
        if (holdDistance(origin.x, origin.z, HOLD_NEAR_REJECT)) {
          tell(player, "Another hold already delves this stone.");
          return;
        }
        stoneCount = countHallStone(dim, origin, axis);
      }
    } catch (err) {
      console.warn("[dwarfhold] hall sample:", err);
      tell(player, "This chunk is not loaded. Step closer and use the charter again.");
      return;
    }
    if (stoneCount < 7) {
      tell(player, "The stone here is too thin for a hold. Try a mountainside.");
      return;
    }
    commitHold(player, origin, axis, {
      consume: true,
      tellFail: true,
      message: "The Stoneward are delving. Stand back — the gate will open as you walk the ridge.",
    });
  } catch (err) {
    console.warn("[dwarfhold] tryFoundHold:", err);
    tell(player, "The stone refused that delving.");
  }
}

function overworld() {
  return world.getDimension("overworld");
}

function runCmd(dim, command) {
  try {
    dim.runCommand(command);
    return true;
  } catch (err) {
    if (failStreak === 0) {
      console.warn(`[dwarfhold] command failed: ${command}`);
    }
    return false;
  }
}

function fillBox(dim, x1, y1, z1, x2, y2, z2, block) {
  const xa = Math.min(x1, x2);
  const xb = Math.max(x1, x2);
  const ya = Math.min(y1, y2);
  const yb = Math.max(y1, y2);
  const za = Math.min(z1, z2);
  const zb = Math.max(z1, z2);
  const vol = (xb - xa + 1) * (yb - ya + 1) * (zb - za + 1);
  if (vol > MAX_FILL) {
    const dx = xb - xa;
    const dy = yb - ya;
    const dz = zb - za;
    if (dx >= dy && dx >= dz) {
      const mid = xa + Math.floor(dx / 2);
      return (
        fillBox(dim, xa, ya, za, mid, yb, zb, block) &&
        fillBox(dim, mid + 1, ya, za, xb, yb, zb, block)
      );
    }
    if (dy >= dz) {
      const mid = ya + Math.floor(dy / 2);
      return (
        fillBox(dim, xa, ya, za, xb, mid, zb, block) &&
        fillBox(dim, xa, mid + 1, za, xb, yb, zb, block)
      );
    }
    const mid = za + Math.floor(dz / 2);
    return (
      fillBox(dim, xa, ya, za, xb, yb, mid, block) &&
      fillBox(dim, xa, ya, mid + 1, xb, yb, zb, block)
    );
  }
  const id = bare(block);
  return runCmd(dim, `fill ${xa} ${ya} ${za} ${xb} ${yb} ${zb} ${id}`);
}

function applySet(dim, op) {
  return runCmd(dim, `setblock ${op.x} ${op.y} ${op.z} ${bare(op.block)}`);
}

function applySign(dim, op) {
  const ok = runCmd(dim, `setblock ${op.x} ${op.y} ${op.z} standing_sign`);
  if (!ok) return false;
  const x = op.x;
  const y = op.y;
  const z = op.z;
  const text = op.text || "";
  system.runTimeout(() => {
    try {
      const block = dim.getBlock({ x, y, z });
      if (!block) return;
      const sign = block.getComponent("minecraft:sign");
      if (sign && typeof sign.setText === "function") sign.setText(text);
    } catch (err) {
      console.warn("[dwarfhold] sign text:", err);
    }
  }, 2);
  return true;
}

function applyBed(dim, op) {
  const head = bedHead(op.axis);
  const x2 = op.x + head.x;
  const z2 = op.z + head.z;
  const y = op.y;
  const dir = head.direction;
  const footCmd =
    `setblock ${op.x} ${y} ${op.z} bed ["direction"=${dir},"head_piece_bit"=false,"occupied_bit"=false]`;
  const headCmd =
    `setblock ${x2} ${y} ${z2} bed ["direction"=${dir},"head_piece_bit"=true,"occupied_bit"=false]`;
  try {
    dim.runCommand(footCmd);
    dim.runCommand(headCmd);
    return true;
  } catch (err) {
    console.warn("[dwarfhold] bed states:", err);
    const footOk = runCmd(dim, `setblock ${op.x} ${y} ${op.z} red_bed`);
    const headOk = runCmd(dim, `setblock ${x2} ${y} ${z2} red_bed`);
    return footOk && headOk;
  }
}

function applyOp(dim, op) {
  if (!op) return false;
  if (op.type === "fill") {
    return fillBox(dim, op.x1, op.y1, op.z1, op.x2, op.y2, op.z2, op.block);
  }
  if (op.type === "set") return applySet(dim, op);
  if (op.type === "sign") return applySign(dim, op);
  if (op.type === "bed") return applyBed(dim, op);
  console.warn(`[dwarfhold] skip unknown op ${op.type}`);
  return true;
}

function tellNearest(origin, maxDist, text) {
  let dim;
  try {
    dim = overworld();
  } catch (err) {
    return;
  }
  let players = [];
  try {
    players = dim.getPlayers();
  } catch (err) {
    return;
  }
  let best = null;
  let bestD = Infinity;
  const cap = maxDist == null ? Infinity : maxDist * maxDist;
  for (let i = 0; i < players.length; i++) {
    const p = players[i];
    const dx = p.location.x - origin.x;
    const dy = p.location.y - origin.y;
    const dz = p.location.z - origin.z;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 <= cap && d2 < bestD) {
      best = p;
      bestD = d2;
    }
  }
  if (best) tell(best, text);
}

function buildSome(hold, holds) {
  let dim;
  try {
    dim = overworld();
  } catch (err) {
    console.warn("[dwarfhold] overworld:", err);
    return false;
  }
  let plan;
  try {
    plan = planHold({ x: hold.x, y: hold.y, z: hold.z }, hold.axis);
  } catch (err) {
    console.warn("[dwarfhold] rebuild plan:", err);
    return false;
  }
  const ops = plan.ops;
  if (hold.opIndex >= ops.length) {
    hold.phase = "ready";
    saveHolds(holds);
    tellNearest(hold, 128, "The gate of Stoneward Hold stands open.");
    return true;
  }
  let advanced = false;
  const budget = BUILD_OPS_PER_TICK;
  for (let n = 0; n < budget && hold.opIndex < ops.length; n++) {
    const op = ops[hold.opIndex];
    if (!applyOp(dim, op)) {
      if (advanced) saveHolds(holds);
      return false;
    }
    hold.opIndex += 1;
    advanced = true;
    if (hold.opIndex >= ops.length) {
      hold.phase = "ready";
      saveHolds(holds);
      tellNearest(hold, 128, "The gate of Stoneward Hold stands open.");
      return true;
    }
  }
  if (advanced) saveHolds(holds);
  return true;
}

function biomeIdOf(biome) {
  if (!biome) return "";
  if (typeof biome === "string") return biome;
  if (typeof biome.id === "string") return biome.id;
  if (typeof biome.typeId === "string") return biome.typeId;
  return String(biome);
}

function findStoneFloor(dim, x, y, z) {
  let first = null;
  for (let dy = 0; dy <= 8; dy++) {
    const by = y - dy;
    const block = dim.getBlock({ x, y: by, z });
    if (!block || !isStoneType(block.typeId)) continue;
    if (!first) first = { x, y: by, z };
    const above = dim.getBlock({ x, y: by + 1, z });
    if (above && isAirType(above.typeId)) return { x, y: by, z };
  }
  return first;
}

function finishWorldgen(player, floor) {
  if (holdDistance(floor.x, floor.z, WORLDGEN_MIN_DIST)) return;
  const dim = player.dimension;
  const axis = bestAxis(dim, floor);
  if (!axis) return;
  let origin = floor;
  let n = countHallStone(dim, origin, axis);
  if (n < 7) {
    origin = shiftIn(origin, axis, 4);
    if (holdDistance(origin.x, origin.z, WORLDGEN_MIN_DIST)) return;
    n = countHallStone(dim, origin, axis);
  }
  if (n < 7) return;
  commitHold(player, origin, axis, {
    consume: false,
    tellFail: false,
    message: "A gate opens in the ridge. The Stoneward have begun a hold.",
  });
}

function considerWorldgen(player) {
  const dim = player.dimension;
  if (!dim || dim.id !== "minecraft:overworld") return;
  let x;
  let y;
  let z;
  try {
    const rot = player.getRotation();
    const yaw = (rot.y * Math.PI) / 180;
    const dist = 20 + Math.floor(Math.random() * 21);
    x = Math.floor(player.location.x - Math.sin(yaw) * dist);
    z = Math.floor(player.location.z + Math.cos(yaw) * dist);
    y = Math.floor(player.location.y);
  } catch (err) {
    return;
  }
  if (holdDistance(x, z, WORLDGEN_MIN_DIST)) return;
  let floor;
  try {
    floor = findStoneFloor(dim, x, y, z);
  } catch (err) {
    return;
  }
  if (!floor) return;
  const accept = () => {
    try {
      finishWorldgen(player, floor);
    } catch (err) {
      if (!isUnloaded(err)) console.warn("[dwarfhold] worldgen:", err);
    }
  };
  if (typeof dim.getBiome !== "function") {
    accept();
    return;
  }
  let result;
  try {
    result = dim.getBiome(floor);
  } catch (err) {
    return;
  }
  const check = (biome) => {
    const id = biomeIdOf(biome);
    for (let i = 0; i < MOUNTAIN_BIOME_SNIPS.length; i++) {
      if (id.includes(MOUNTAIN_BIOME_SNIPS[i])) {
        accept();
        return;
      }
    }
  };
  if (result && typeof result.then === "function") {
    result.then(check).catch(() => {});
  } else {
    check(result);
  }
}

function runWorldgen() {
  let dim;
  try {
    dim = overworld();
  } catch (err) {
    return;
  }
  let players = [];
  try {
    players = dim.getPlayers();
  } catch (err) {
    return;
  }
  for (let i = 0; i < players.length; i++) {
    if (Math.random() >= 0.08) continue;
    try {
      considerWorldgen(players[i]);
    } catch (err) {
      if (!isUnloaded(err)) console.warn("[dwarfhold] worldgen:", err);
    }
  }
}

function noteWorldgen(ticks) {
  worldgenAccum += ticks;
  while (worldgenAccum >= WORLDGEN_TICKS) {
    worldgenAccum -= WORLDGEN_TICKS;
    runWorldgen();
  }
}

function stepBuilder() {
  const holds = listHolds();
  const hold = holds.find((h) => h && h.phase === "building");
  if (!hold) {
    noteWorldgen(20);
    return 20;
  }
  const ok = buildSome(hold, holds);
  if (!ok) {
    failStreak += 1;
    if (failStreak >= 30) {
      failStreak = 0;
      if (!warnedWait) {
        warnedWait = true;
        tellNearest(hold, null, "The deep cut is waiting. Step further into the ridge.");
      }
      noteWorldgen(80);
      return 80;
    }
    noteWorldgen(1);
    return 1;
  }
  failStreak = 0;
  warnedWait = false;
  noteWorldgen(1);
  return 1;
}

function queueBuilder(delay) {
  system.runTimeout(() => {
    let next = 20;
    try {
      next = stepBuilder();
    } catch (err) {
      console.warn("[dwarfhold] builder:", err);
      next = 20;
    }
    queueBuilder(next);
  }, delay);
}

export function startHoldBuilder() {
  if (builderArmed) return;
  builderArmed = true;
  console.warn("[dwarfhold] hold builder armed");
  queueBuilder(1);
}

export function markSpawned(holdId) {
  try {
    const holds = listHolds();
    const hold = holds.find((h) => h && h.id === holdId);
    if (!hold) return;
    hold.spawned = true;
    saveHolds(holds);
  } catch (err) {
    console.warn("[dwarfhold] markSpawned:", err);
  }
}

function sliceIsStone(dim, origin, axis, v0) {
  for (let u = -4; u <= 4; u++) {
    for (let v = v0; v <= v0 + 3; v++) {
      for (let dy = -7; dy <= -2; dy++) {
        const p = toWorld(origin, axis, u, v, dy);
        let block;
        try {
          block = dim.getBlock(p);
        } catch (err) {
          return false;
        }
        if (!block || !isStoneType(block.typeId)) return false;
      }
    }
  }
  return true;
}

export function shiftGallery(holdId) {
  try {
    const holds = listHolds();
    const hold = holds.find((h) => h && h.id === holdId);
    if (!hold) return false;
    const extra = hold.galleryExtra || 0;
    if (extra >= 6) return false;
    const dim = overworld();
    const origin = { x: hold.x, y: hold.y, z: hold.z };
    const v0 = 71 + extra * 4;
    if (!sliceIsStone(dim, origin, hold.axis, v0)) return false;
    const airA = toWorld(origin, hold.axis, -4, v0, -6);
    const airB = toWorld(origin, hold.axis, 4, v0 + 3, -3);
    const floorA = toWorld(origin, hold.axis, -4, v0, -7);
    const floorB = toWorld(origin, hold.axis, 4, v0 + 3, -7);
    const ceilA = toWorld(origin, hold.axis, -4, v0, -2);
    const ceilB = toWorld(origin, hold.axis, 4, v0 + 3, -2);
    if (!fillBox(dim, airA.x, airA.y, airA.z, airB.x, airB.y, airB.z, "air")) return false;
    if (!fillBox(dim, floorA.x, floorA.y, floorA.z, floorB.x, floorB.y, floorB.z, "polished_deepslate")) {
      return false;
    }
    if (!fillBox(dim, ceilA.x, ceilA.y, ceilA.z, ceilB.x, ceilB.y, ceilB.z, "deepslate_bricks")) {
      return false;
    }
    hold.galleryExtra = extra + 1;
    if (!saveHolds(holds)) return false;
    console.warn(`[dwarfhold] gallery ${hold.id} extra ${hold.galleryExtra}`);
    return true;
  } catch (err) {
    console.warn("[dwarfhold] shiftGallery:", err);
    return false;
  }
}

function readCell(dim, pos) {
  try {
    const block = dim.getBlock(pos);
    if (!block) return null;
    return block;
  } catch (err) {
    return null;
  }
}

function isAirId(typeId) {
  const id = bare(typeId);
  return id === "air" || id === "cave_air" || id === "void_air";
}

function isLiquid(typeId) {
  const id = bare(typeId);
  return id.indexOf("lava") >= 0 || id === "water" || id === "flowing_water" || id === "bubble_column";
}

/** Torches and grass are not a wall. The dig cursor can walk through them. */
function isSoftBlock(typeId) {
  const id = bare(typeId);
  if (!id || isAirId(id)) return true;
  if (id.indexOf("torch") >= 0 || id.indexOf("lantern") >= 0 || id.indexOf("sign") >= 0) return true;
  if (id.indexOf("flower") >= 0 || id === "short_grass" || id === "tall_grass" || id === "fern") return true;
  if (id === "snow_layer" || id === "vine" || id === "glow_lichen" || id === "hanging_roots") return true;
  return false;
}

function writeBlock(dim, pos, typeId) {
  const block = readCell(dim, pos);
  if (!block) return false;
  const id = String(typeId).indexOf(":") < 0 ? "minecraft:" + typeId : typeId;
  try {
    if (typeof block.setType === "function") {
      block.setType(id);
      return true;
    }
  } catch (err) {
    /* command fallback below */
  }
  return runCmd(dim, `setblock ${pos.x} ${pos.y} ${pos.z} ${bare(id)}`);
}

function pushDrop(drops, drop) {
  if (!drop || !(drop.n > 0) || !drop.item) return;
  for (let i = 0; i < drops.length; i++) {
    if (drops[i].item === drop.item) {
      drops[i].n += drop.n;
      return;
    }
  }
  drops.push({ item: drop.item, n: drop.n });
}

function upsertWaypoint(hold, id, feet, linkTo) {
  if (!hold.waypoints) hold.waypoints = [];
  let wp = null;
  for (let i = 0; i < hold.waypoints.length; i++) {
    if (hold.waypoints[i] && hold.waypoints[i].id === id) {
      wp = hold.waypoints[i];
      break;
    }
  }
  if (!wp) {
    wp = { id: id, x: feet.x, y: feet.y, z: feet.z, links: [] };
    hold.waypoints.push(wp);
  } else {
    wp.x = feet.x;
    wp.y = feet.y;
    wp.z = feet.z;
    if (!wp.links) wp.links = [];
  }
  if (linkTo && wp.links.indexOf(linkTo) < 0) wp.links.push(linkTo);
  for (let i = 0; i < hold.waypoints.length; i++) {
    const other = hold.waypoints[i];
    if (!other || other.id !== linkTo) continue;
    if (!other.links) other.links = [];
    if (other.links.indexOf(id) < 0) other.links.push(id);
  }
}

/**
 * Clear a walk slice. Null means a chunk was unloaded — caller must not advance.
 * Solid hold fabric and liquids are left in place.
 */
function carveWalk(dim, origin, axis, uList, v, floorDy, bodyDys) {
  const body = [];
  const floors = [];
  for (let i = 0; i < uList.length; i++) {
    const u = uList[i];
    for (let k = 0; k < bodyDys.length; k++) {
      const p = toWorld(origin, axis, u, v, bodyDys[k]);
      const block = readCell(dim, p);
      if (!block) return null;
      body.push({ u: u, p: p, typeId: block.typeId });
    }
    const fp = toWorld(origin, axis, u, v, floorDy);
    const floor = readCell(dim, fp);
    const below = readCell(dim, toWorld(origin, axis, u, v, floorDy - 1));
    if (!floor || !below) return null;
    floors.push({ u: u, p: fp, typeId: floor.typeId, below: below.typeId });
  }
  const drops = [];
  let open = true;
  let centerBlocked = false;
  for (let i = 0; i < body.length; i++) {
    const cell = body[i];
    const found = digResult(cell.typeId);
    if (found) {
      if (!writeBlock(dim, cell.p, "minecraft:air")) {
        return { drops: drops, failed: true, open: false, centerBlocked: true, floors: floors };
      }
      pushDrop(drops, found);
      continue;
    }
    if (isSoftBlock(cell.typeId)) continue;
    open = false;
    if (cell.u === 0 || uList.length === 1) centerBlocked = true;
  }
  return { drops: drops, open: open, centerBlocked: centerBlocked, floors: floors };
}

function probeFloors(dim, origin, axis, uList, v, floorDy) {
  const floors = [];
  for (let i = 0; i < uList.length; i++) {
    const u = uList[i];
    const fp = toWorld(origin, axis, u, v, floorDy);
    const floor = readCell(dim, fp);
    const below = readCell(dim, toWorld(origin, axis, u, v, floorDy - 1));
    if (!floor || !below) return null;
    floors.push({ u: u, p: fp, typeId: floor.typeId, below: below.typeId });
  }
  return floors;
}

function centerFloor(floors) {
  for (let i = 0; i < floors.length; i++) {
    if (floors[i].u === 0) return floors[i];
  }
  return floors.length ? floors[0] : null;
}

/**
 * Replace a dug stone floor with polished deepslate.
 * Never writes a block into air, so a cave lip stays a cave lip.
 */
function dressFloors(dim, floors, drops) {
  for (let i = 0; i < floors.length; i++) {
    const cell = floors[i];
    if (!floorCanPolish(cell.typeId, cell.below)) continue;
    const found = digResult(cell.typeId);
    if (!writeBlock(dim, cell.p, "minecraft:polished_deepslate")) return false;
    if (found) pushDrop(drops, found);
  }
  return true;
}

function rememberFace(hold, origin, u, v, floorDy, linkTo) {
  const feet = toWorld(origin, hold.axis, u, v, floorDy + 1);
  upsertWaypoint(hold, "mine_face", feet, linkTo);
  return feet;
}

function trailFace(hold, feet) {
  hold.road = rememberRoad(hold.road, feet, ROAD_CAP);
  return feet;
}

/**
 * One pace of the deep cut. Returns drops even when the chunk closes mid-swing
 * so the ore already broken is not thrown away. Cursor advances only after a full pace.
 */
function commitDrive(hold, origin, holds, face, drops) {
  const at = trailFace(hold, rememberFace(hold, origin, 0, face.v, face.floorDy, "mine"));
  if (!saveHolds(holds)) return { ok: false, drops: drops };
  console.warn(`[dwarfhold] delved ${hold.id} depth ${hold.depth || 0} v=${face.v}`);
  return { ok: true, drops: drops, at: at };
}

function beginStairs(hold, holds, depth) {
  if (depth < MINE_LEVELS - 1) {
    hold.digPhase = "stair";
    hold.stairN = 0;
    hold.airSteps = 0;
    if (!saveHolds(holds)) return { ok: false, drops: [] };
    return { ok: true, drops: [] };
  }
  hold.digPhase = "side";
  hold.mineSide = 0;
  if (!saveHolds(holds)) return { ok: false, drops: [] };
  return { ok: true, drops: [] };
}

function axisVec(axis) {
  if (axis === "nz") return { fx: 0, fz: -1, rx: -1, rz: 0 };
  if (axis === "px") return { fx: 1, fz: 0, rx: 0, rz: -1 };
  if (axis === "nx") return { fx: -1, fz: 0, rx: 0, rz: 1 };
  return { fx: 0, fz: 1, rx: 1, rz: 0 };
}

function hazardFloor(typeId) {
  const id = bare(typeId);
  return (
    id === "magma_block" ||
    id === "fire" ||
    id === "soul_fire" ||
    id === "campfire" ||
    id === "soul_campfire"
  );
}

/** Hall floors are already a road. A cave trip stays on raw ground. */
function builtFloor(typeId) {
  const id = bare(typeId);
  return (
    id.indexOf("brick") >= 0 ||
    id.indexOf("polished") >= 0 ||
    id.indexOf("tile") >= 0 ||
    id.indexOf("chiseled") >= 0
  );
}

/** Feet cell a dwarf can occupy. Null means the chunk is unloaded. */
function standAt(dim, x, y, z) {
  const feet = readCell(dim, { x: x, y: y, z: z });
  const head = readCell(dim, { x: x, y: y + 1, z: z });
  const floor = readCell(dim, { x: x, y: y - 1, z: z });
  if (!feet || !head || !floor) return null;
  if (isLiquid(feet.typeId) || isLiquid(head.typeId) || isLiquid(floor.typeId)) return false;
  if (hazardFloor(feet.typeId) || hazardFloor(head.typeId) || hazardFloor(floor.typeId)) return false;
  if (!isSoftBlock(feet.typeId) || !isSoftBlock(head.typeId)) return false;
  if (!blockSupportsFloor(floor.typeId) || builtFloor(floor.typeId)) return false;
  return true;
}

/** Stone that can be cut without removing the floor or opening a side void. */
function tunnelCell(dim, x, y, z) {
  const feet = readCell(dim, { x: x, y: y, z: z });
  const head = readCell(dim, { x: x, y: y + 1, z: z });
  const floor = readCell(dim, { x: x, y: y - 1, z: z });
  if (!feet || !head || !floor) return null;
  if (isLiquid(feet.typeId) || isLiquid(head.typeId) || isLiquid(floor.typeId)) return false;
  if (hazardFloor(feet.typeId) || hazardFloor(head.typeId) || hazardFloor(floor.typeId)) return false;
  if (!blockSupportsFloor(floor.typeId)) return false;
  const feetDig = digResult(feet.typeId);
  const headDig = digResult(head.typeId);
  if (!feetDig && !headDig) return false;
  if (!feetDig && !isSoftBlock(feet.typeId)) return false;
  if (!headDig && !isSoftBlock(head.typeId)) return false;
  return true;
}

/**
 * Break the body of one standing cell. The floor is polished only when it is
 * real stone on solid ground. Air is never filled.
 */
function carveStanding(dim, x, y, z, drops) {
  for (let dy = 0; dy <= 1; dy++) {
    const pos = { x: x, y: y + dy, z: z };
    const block = readCell(dim, pos);
    if (!block) return null;
    if (isLiquid(block.typeId) || hazardFloor(block.typeId)) return false;
    const found = digResult(block.typeId);
    if (found) {
      if (!writeBlock(dim, pos, "minecraft:air")) return null;
      pushDrop(drops, found);
      continue;
    }
    if (!isSoftBlock(block.typeId)) return false;
  }
  const floor = readCell(dim, { x: x, y: y - 1, z: z });
  const below = readCell(dim, { x: x, y: y - 2, z: z });
  if (!floor || !below) return null;
  if (floorCanPolish(floor.typeId, below.typeId)) {
    const found = digResult(floor.typeId);
    if (!writeBlock(dim, { x: x, y: y - 1, z: z }, "minecraft:polished_deepslate")) return null;
    if (found) pushDrop(drops, found);
  }
  return true;
}

function plantTorch(dim, x, y, z, payer) {
  if (!payer || payer.unloaded || typeof payer.hasLight !== "function") return "skip";
  const spot = readCell(dim, { x: x, y: y, z: z });
  const under = readCell(dim, { x: x, y: y - 1, z: z });
  if (!spot || !under) return "wait";
  if (!isAirId(spot.typeId)) return "skip";
  if (isLiquid(under.typeId) || hazardFloor(under.typeId) || !blockSupportsFloor(under.typeId)) return "skip";
  if (!payer.hasLight()) return "dark";
  if (!writeBlock(dim, { x: x, y: y, z: z }, PATH_TORCH)) return "skip";
  if (typeof payer.takeLight !== "function" || !payer.takeLight()) {
    writeBlock(dim, { x: x, y: y, z: z }, "minecraft:air");
    return "dark";
  }
  return "lit";
}

/** A path torch sits beside the heading, never in the block the dwarf walks. */
function plantRoadLight(dim, feet, dx, dz, payer) {
  const sx = dx | 0;
  const sz = dz | 0;
  if (!sx && !sz) return "skip";
  const left = plantTorch(dim, feet.x - sz, feet.y, feet.z + sx, payer);
  if (left === "lit" || left === "dark" || left === "wait") return left;
  return plantTorch(dim, feet.x + sz, feet.y, feet.z - sx, payer);
}

function lightFlags(light) {
  return { lit: light === "lit", dark: light === "dark" };
}

function frontier(hold) {
  const wps = hold.waypoints || [];
  for (let i = 0; i < wps.length; i++) {
    if (wps[i] && wps[i].id === "mine_face") return wps[i];
  }
  const road = hold.road || [];
  if (road.length) return road[road.length - 1];
  return { x: hold.x | 0, y: (hold.y | 0) + 1, z: hold.z | 0 };
}

/**
 * The unsupported face is walkable when the dwarf can stand there or one
 * block down. A two-block drop is not a step.
 */
function findCaveStand(dim, origin, axis, v, floorDy) {
  const floor = toWorld(origin, axis, 0, v, floorDy);
  const feet = { x: floor.x, y: floor.y + 1, z: floor.z };
  const vec = axisVec(axis);
  const prev = { x: feet.x - vec.fx, y: feet.y, z: feet.z - vec.fz };
  const drops = [0, -1];
  for (let i = 0; i < drops.length; i++) {
    const y = feet.y + drops[i];
    const stood = standAt(dim, feet.x, y, feet.z);
    if (stood === null) return null;
    if (!stood) continue;
    return {
      x: feet.x,
      y: y,
      z: feet.z,
      px: prev.x,
      py: prev.y,
      pz: prev.z,
      dx: vec.fx,
      dz: vec.fz,
    };
  }
  return false;
}

function gatherSteps(dim, here, dx, dz) {
  const options = [];
  let unloaded = false;
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  for (let i = 0; i < dirs.length; i++) {
    const sx = dirs[i][0];
    const sz = dirs[i][1];
    for (let dy = -1; dy <= 1; dy++) {
      const stood = standAt(dim, here.x + sx, here.y + dy, here.z + sz);
      if (stood === null) {
        unloaded = true;
        continue;
      }
      if (stood) {
        options.push({
          x: here.x + sx,
          y: here.y + dy,
          z: here.z + sz,
          kind: "walk",
        });
      }
    }
    if (sx !== dx || sz !== dz) continue;
    const dug = tunnelCell(dim, here.x + sx, here.y, here.z + sz);
    if (dug === null) unloaded = true;
    else if (dug) {
      options.push({
        x: here.x + sx,
        y: here.y,
        z: here.z + sz,
        kind: "dig",
      });
    }
  }
  return { options: options, unloaded: unloaded };
}

function beginExplore(dim, hold, holds, stand, from, payer) {
  hold.digPhase = "explore";
  hold.exploreFrom = from;
  if (from === "stair") hold.caveSkip = 1;
  if (from === "side") hold.stairCave = 1;
  if (from !== "done") {
    const home = frontier(hold);
    hold.exploreHome = { x: home.x | 0, y: home.y | 0, z: home.z | 0 };
    hold.exploreRoad = rememberRoad(hold.road, null, ROAD_CAP);
  }
  const dx = stand.dx | 0;
  const dz = stand.dz | 0;
  const feet = { x: stand.x | 0, y: stand.y | 0, z: stand.z | 0 };
  hold.explore = {
    x: feet.x,
    y: feet.y,
    z: feet.z,
    px: stand.px | 0,
    py: stand.py | 0,
    pz: stand.pz | 0,
    n: 0,
    dx: dx,
    dz: dz,
  };
  if (!hold.explore.dx && !hold.explore.dz) hold.explore.dz = 1;
  hold.road = rememberRoad(hold.road, feet, ROAD_CAP);
  upsertWaypoint(hold, "mine_face", feet, "mine");
  const light = plantRoadLight(dim, feet, hold.explore.dx, hold.explore.dz, payer);
  if (!saveHolds(holds)) return { ok: false, drops: [] };
  console.warn(`[dwarfhold] cave ${hold.id} from ${from}`);
  const flags = lightFlags(light);
  return { ok: true, drops: [], at: feet, cave: true, lit: flags.lit, dark: flags.dark };
}

function finishExplore(hold, holds, drops) {
  const from = hold.exploreFrom || "stair";
  let phase = from;
  if (phase === "stair" && (hold.depth || 0) >= MINE_LEVELS - 1) phase = "side";
  if (from !== "done" && hold.exploreHome) {
    upsertWaypoint(hold, "mine_face", hold.exploreHome, "mine");
    if (Array.isArray(hold.exploreRoad)) hold.road = rememberRoad(hold.exploreRoad, null, ROAD_CAP);
  }
  hold.digPhase = phase;
  delete hold.explore;
  delete hold.exploreHome;
  delete hold.exploreRoad;
  delete hold.exploreFrom;
  if (!saveHolds(holds)) return { ok: false, drops: drops };
  console.warn(`[dwarfhold] cave ended ${hold.id} -> ${phase}`);
  return { ok: true, drops: drops, at: frontier(hold) };
}

function openAlcove(dim, feet, dx, dz, drops, payer) {
  const x = feet.x - dz;
  const z = feet.z + dx;
  const y = feet.y;
  const canDig = tunnelCell(dim, x, y, z);
  if (canDig === null) return null;
  if (!canDig) return false;
  const carved = carveStanding(dim, x, y, z, drops);
  if (carved === null) return null;
  if (!carved) return false;
  plantTorch(dim, x, y, z, payer);
  return true;
}

function stepExplore(dim, hold, holds, payer) {
  const ex = hold.explore;
  if (!ex) return finishExplore(hold, holds, []);
  if ((ex.n || 0) >= EXPLORE_CAP) return finishExplore(hold, holds, []);
  const here = { x: ex.x | 0, y: ex.y | 0, z: ex.z | 0 };
  const prev = { x: ex.px | 0, y: ex.py | 0, z: ex.pz | 0 };
  let dx = ex.dx | 0;
  let dz = ex.dz | 0;
  if (!dx && !dz) dz = 1;
  const gathered = gatherSteps(dim, here, dx, dz);
  const pick = chooseExplore(prev, here, gathered.options);
  if (!pick) {
    if (gathered.unloaded) return { ok: false, drops: [] };
    return finishExplore(hold, holds, []);
  }
  const drops = [];
  if (pick.kind === "dig") {
    const carved = carveStanding(dim, pick.x, pick.y, pick.z, drops);
    if (carved === null) return { ok: false, drops: drops };
    if (!carved) return finishExplore(hold, holds, drops);
  }
  const n = (ex.n || 0) + 1;
  const stepDx = pick.x - here.x;
  const stepDz = pick.z - here.z;
  hold.explore = {
    x: pick.x,
    y: pick.y,
    z: pick.z,
    px: here.x,
    py: here.y,
    pz: here.z,
    n: n,
    dx: stepDx,
    dz: stepDz,
  };
  const feet = { x: pick.x, y: pick.y, z: pick.z };
  hold.road = rememberRoad(hold.road, feet, ROAD_CAP);
  upsertWaypoint(hold, "mine_face", feet, "mine");
  let room = false;
  if (n === 12) {
    const alcove = openAlcove(dim, feet, stepDx, stepDz, drops, payer);
    if (alcove === true) room = true;
  }
  let light = "skip";
  if (n % 4 === 0) light = plantRoadLight(dim, feet, stepDx, stepDz, payer);
  if (!saveHolds(holds)) return { ok: false, drops: drops };
  const flags = lightFlags(light);
  return {
    ok: true,
    drops: drops,
    at: feet,
    lit: flags.lit,
    dark: flags.dark,
    room: room,
  };
}

function roomOffset(br, index) {
  const lx = -(br.dz | 0);
  const lz = br.dx | 0;
  const spots = [
    [lx, lz],
    [-lx, -lz],
    [br.dx | 0, br.dz | 0],
    [(br.dx | 0) + lx, (br.dz | 0) + lz],
  ];
  const spot = spots[index];
  if (!spot || (!spot[0] && !spot[1])) return null;
  return { x: (br.x | 0) + spot[0], y: br.y | 0, z: (br.z | 0) + spot[1] };
}

function finishBranch(hold, holds, drops, opened) {
  hold.branches = (hold.branches || 0) + 1;
  hold.digPhase = "done";
  delete hold.branch;
  if (!saveHolds(holds)) return { ok: false, drops: drops };
  console.warn(`[dwarfhold] branch ${hold.id} count ${hold.branches}`);
  return { ok: true, drops: drops, at: frontier(hold), hall: !!opened };
}

function stepBranch(dim, hold, holds, payer) {
  const br = hold.branch;
  if (!br) {
    hold.digPhase = "done";
    if (!saveHolds(holds)) return { ok: false, drops: [] };
    return { ok: true, idle: true, drops: [] };
  }
  if ((br.n || 0) >= BRANCH_LEN) {
    const index = br.hall || 0;
    if (index >= 4) return finishBranch(hold, holds, [], br.opened);
    const cell = roomOffset(br, index);
    if (!cell) return finishBranch(hold, holds, [], br.opened);
    const canDig = tunnelCell(dim, cell.x, cell.y, cell.z);
    if (canDig === null) return { ok: false, drops: [] };
    const drops = [];
    let carved = false;
    if (canDig) {
      const did = carveStanding(dim, cell.x, cell.y, cell.z, drops);
      if (did === null) return { ok: false, drops: drops };
      carved = !!did;
    }
    if (carved) {
      plantTorch(dim, cell.x, cell.y, cell.z, payer);
      hold.road = rememberRoad(hold.road, cell, ROAD_CAP);
      upsertWaypoint(hold, "mine_face", cell, "mine");
      br.opened = 1;
    }
    br.hall = index + 1;
    if (br.hall >= 4) return finishBranch(hold, holds, drops, br.opened);
    if (!saveHolds(holds)) return { ok: false, drops: drops };
    return { ok: true, drops: drops, at: cell, skip: !carved };
  }
  const nx = (br.x | 0) + (br.dx | 0);
  const ny = br.y | 0;
  const nz = (br.z | 0) + (br.dz | 0);
  const stood = standAt(dim, nx, ny, nz);
  if (stood === null) return { ok: false, drops: [] };
  if (stood) {
    hold.branches = (hold.branches || 0) + 1;
    delete hold.branch;
    return beginExplore(
      dim,
      hold,
      holds,
      { x: nx, y: ny, z: nz, px: br.x | 0, py: ny, pz: br.z | 0, dx: br.dx | 0, dz: br.dz | 0 },
      "done",
      payer
    );
  }
  const canDig = tunnelCell(dim, nx, ny, nz);
  if (canDig === null) return { ok: false, drops: [] };
  if (!canDig) {
    hold.branches = (hold.branches || 0) + 1;
    hold.digPhase = "done";
    delete hold.branch;
    if (!saveHolds(holds)) return { ok: false, drops: [] };
    return { ok: true, skip: true, drops: [] };
  }
  const drops = [];
  const carved = carveStanding(dim, nx, ny, nz, drops);
  if (carved === null) return { ok: false, drops: drops };
  if (!carved) {
    hold.branches = (hold.branches || 0) + 1;
    hold.digPhase = "done";
    delete hold.branch;
    if (!saveHolds(holds)) return { ok: false, drops: drops };
    return { ok: true, skip: true, drops: drops };
  }
  const feet = { x: nx, y: ny, z: nz };
  br.x = nx;
  br.y = ny;
  br.z = nz;
  br.n = (br.n || 0) + 1;
  hold.road = rememberRoad(hold.road, feet, ROAD_CAP);
  upsertWaypoint(hold, "mine_face", feet, "mine");
  let light = "skip";
  if (br.n % 4 === 0) light = plantRoadLight(dim, feet, br.dx | 0, br.dz | 0, payer);
  if (!saveHolds(holds)) return { ok: false, drops: drops };
  const flags = lightFlags(light);
  return { ok: true, drops: drops, at: feet, lit: flags.lit, dark: flags.dark };
}

function startBranch(dim, hold, holds, payer) {
  const vec = axisVec(hold.axis || "pz");
  const sign = (hold.branches || 0) % 2 === 0 ? 1 : -1;
  const face = frontier(hold);
  hold.digPhase = "branch";
  hold.branch = {
    x: face.x | 0,
    y: face.y | 0,
    z: face.z | 0,
    n: 0,
    dx: vec.rx * sign,
    dz: vec.rz * sign,
    hall: 0,
    room: 0,
  };
  if (!hold.branch.dx && !hold.branch.dz) hold.branch.dx = 1;
  return stepBranch(dim, hold, holds, payer);
}

export function digMineFace(holdId, salt, payer) {
  try {
    const holds = listHolds();
    const hold = holds.find((h) => h && h.id === holdId);
    if (!hold) return { ok: false, drops: [] };
    const dim = overworld();
    const origin = { x: hold.x, y: hold.y, z: hold.z };
    const depth = hold.depth || 0;
    const phase = hold.digPhase || "drive";
    if (phase === "explore") return stepExplore(dim, hold, holds, payer);
    if (phase === "branch") return stepBranch(dim, hold, holds, payer);
    if (phase === "done") {
      if ((hold.branches || 0) < BRANCH_CAP) return startBranch(dim, hold, holds, payer);
      return { ok: true, idle: true, drops: [] };
    }

    if (phase === "drive") {
      const mineDig = hold.mineDig || 0;
      const face = forwardFace(mineDig, depth);
      if (face) {
        const preview = probeFloors(dim, origin, hold.axis, [-1, 0, 1], face.v, face.floorDy);
        if (!preview) return { ok: false, drops: [] };
        // A cave is a trip, not a bridge. Step in only when the floor is there.
        if (!floorIsSupported(centerFloor(preview).typeId, centerFloor(preview).below)) {
          if (!hold.caveSkip) {
            const stand = findCaveStand(dim, origin, hold.axis, face.v, face.floorDy);
            if (stand === null) return { ok: false, drops: [] };
            if (stand) return beginExplore(dim, hold, holds, stand, "stair", payer);
          }
          return beginStairs(hold, holds, depth);
        }
        const carved = carveWalk(dim, origin, hold.axis, [-1, 0, 1], face.v, face.floorDy, face.body);
        if (!carved || carved.failed) return { ok: false, drops: carved ? carved.drops : [] };
        if (carved.open && !carved.centerBlocked) {
          if (!dressFloors(dim, carved.floors, carved.drops)) {
            return { ok: false, drops: carved.drops };
          }
          hold.mineDig = mineDig + 1;
          hold.airSteps = 0;
          hold.caveSkip = 0;
          const committed = commitDrive(hold, origin, holds, face, carved.drops);
          if (!committed.ok || !committed.at || hold.mineDig % 4 !== 0) return committed;
          const vec = axisVec(hold.axis);
          const light = plantRoadLight(dim, committed.at, vec.fx, vec.fz, payer);
          const flags = lightFlags(light);
          committed.lit = flags.lit;
          committed.dark = flags.dark;
          return committed;
        }
      }
      return beginStairs(hold, holds, depth);
    }

    if (phase === "stair") {
      const step = stairStep(hold.stairN || 0, depth);
      if (!step) {
        hold.depth = depth + 1;
        hold.mineDig = 0;
        hold.airSteps = 0;
        hold.mineSide = 0;
        hold.stairN = 0;
        hold.digPhase = "drive";
        hold.caveSkip = 0;
        if (!saveHolds(holds)) return { ok: false, drops: [] };
        return { ok: true, drops: [], descended: true };
      }
      const preview = probeFloors(dim, origin, hold.axis, [-1, 0, 1], step.v, step.floorDy);
      if (!preview) return { ok: false, drops: [] };
      const lip = centerFloor(preview);
      // Air over a lower shelf is not a stair. A walkable cave is followed first.
      if (!floorIsSupported(lip.typeId, lip.below)) {
        if (!hold.stairCave) {
          const stand = findCaveStand(dim, origin, hold.axis, step.v, step.floorDy);
          if (stand === null) return { ok: false, drops: [] };
          if (stand) return beginExplore(dim, hold, holds, stand, "side", payer);
        }
        hold.digPhase = "side";
        hold.mineSide = 0;
        if (!saveHolds(holds)) return { ok: false, drops: [] };
        return { ok: true, drops: [] };
      }
      const carved = carveWalk(dim, origin, hold.axis, [-1, 0, 1], step.v, step.floorDy, step.body);
      if (!carved || carved.failed) return { ok: false, drops: carved ? carved.drops : [] };
      if (!carved.open || carved.centerBlocked) {
        hold.digPhase = "side";
        hold.mineSide = 0;
        if (!saveHolds(holds)) return { ok: false, drops: carved.drops };
        return { ok: true, drops: carved.drops };
      }
      if (!dressFloors(dim, carved.floors, carved.drops)) {
        return { ok: false, drops: carved.drops };
      }
      hold.stairN = (hold.stairN || 0) + 1;
      hold.stairCave = 0;
      let descended = false;
      if (hold.stairN >= STAIR_STEPS) {
        hold.depth = depth + 1;
        hold.mineDig = 0;
        hold.airSteps = 0;
        hold.mineSide = 0;
        hold.stairN = 0;
        hold.digPhase = "drive";
        hold.caveSkip = 0;
        descended = true;
      }
      const at = trailFace(hold, rememberFace(hold, origin, 0, step.v, step.floorDy, "mine"));
      if (!saveHolds(holds)) return { ok: false, drops: carved.drops };
      console.warn(`[dwarfhold] stair ${hold.id} depth ${hold.depth || 0}`);
      const result = { ok: true, drops: carved.drops, at: at, descended: descended };
      if (at && (hold.stairN === 0 || hold.stairN % 4 === 0)) {
        const vec = axisVec(hold.axis);
        const light = plantRoadLight(dim, at, vec.fx, vec.fz, payer);
        const flags = lightFlags(light);
        result.lit = flags.lit;
        result.dark = flags.dark;
      }
      return result;
    }

    const pocket = sidePocket(hold.mineSide || 0, salt, depth);
    if (!pocket) {
      hold.digPhase = "done";
      if (!saveHolds(holds)) return { ok: false, drops: [] };
      return { ok: true, idle: true, drops: [] };
    }
    const preview = probeFloors(dim, origin, hold.axis, [pocket.u], pocket.v, pocket.floorDy);
    if (!preview) return { ok: false, drops: [] };
    const lip = centerFloor(preview);
    if (!floorIsSupported(lip.typeId, lip.below)) {
      hold.mineSide = (hold.mineSide || 0) + 1;
      if (!saveHolds(holds)) return { ok: false, drops: [] };
      return { ok: true, skip: true, drops: [] };
    }
    const side = carveWalk(dim, origin, hold.axis, [pocket.u], pocket.v, pocket.floorDy, pocket.body);
    if (!side || side.failed) return { ok: false, drops: side ? side.drops : [] };
    const sideDug = side.drops.length > 0;
    if (sideDug && !dressFloors(dim, side.floors, side.drops)) {
      return { ok: false, drops: side.drops };
    }
    hold.mineSide = (hold.mineSide || 0) + 1;
    if (!sideDug) {
      if (!saveHolds(holds)) return { ok: false, drops: [] };
      return { ok: true, skip: true, drops: [] };
    }
    const at = rememberFace(hold, origin, pocket.u, pocket.v, pocket.floorDy, "mine");
    if (!saveHolds(holds)) return { ok: false, drops: side.drops };
    console.warn(`[dwarfhold] side cut ${hold.id} u=${pocket.u} v=${pocket.v}`);
    return { ok: true, drops: side.drops, at: at };
  } catch (err) {
    console.warn("[dwarfhold] digMineFace:", err);
    return { ok: false, drops: [] };
  }
}

/**
 * Lay one deepslate brick on the gallery shoulder. payer supplies cobble
 * after the block is set, and puts the old block back if the chest cannot pay.
 * Torch is optional and only placed when a chest already holds one.
 */
export function layMasonCourse(holdId, payer) {
  try {
    const holds = listHolds();
    const hold = holds.find((h) => h && h.id === holdId);
    if (!hold) return { ok: false, drops: [] };
    const spec = masonCourse(hold.masonLay || 0, hold.mineDig || 0);
    if (!spec) return { ok: true, idle: true, drops: [] };
    const dim = overworld();
    const origin = { x: hold.x, y: hold.y, z: hold.z };
    const brickPos = toWorld(origin, hold.axis, spec.u, spec.v, spec.brickDy);
    const block = readCell(dim, brickPos);
    if (!block) return { ok: false, drops: [] };
    const drops = [];
    const already = bare(block.typeId) === "deepslate_bricks";
    if (!already) {
      const found = digResult(block.typeId);
      if (!found && !isSoftBlock(block.typeId)) {
        hold.masonLay = (hold.masonLay || 0) + 1;
        if (!saveHolds(holds)) return { ok: false, drops: [] };
        return { ok: false, drops: [] };
      }
      if (!payer || typeof payer.hasRubble !== "function" || !payer.hasRubble()) {
        return { ok: false, drops: [] };
      }
      const previous = block.typeId;
      if (!writeBlock(dim, brickPos, "minecraft:deepslate_bricks")) return { ok: false, drops: [] };
      if (typeof payer.takeRubble !== "function" || !payer.takeRubble()) {
        writeBlock(dim, brickPos, previous);
        return { ok: false, drops: [] };
      }
      if (found) pushDrop(drops, found);
      tryPlaceTorch(dim, origin, hold.axis, spec, payer);
    }
    hold.masonLay = (hold.masonLay || 0) + 1;
    const feet = toWorld(origin, hold.axis, 0, spec.v, spec.floorDy + 1);
    upsertWaypoint(hold, "mason_work", feet, "mine");
    if (!saveHolds(holds)) return { ok: false, drops: drops };
    return { ok: true, drops: drops, at: brickPos };
  } catch (err) {
    console.warn("[dwarfhold] layMasonCourse:", err);
    return { ok: false, drops: [] };
  }
}

function tryPlaceTorch(dim, origin, axis, spec, payer) {
  if (!payer || typeof payer.hasTorch !== "function" || typeof payer.takeTorch !== "function") return;
  const pos = toWorld(origin, axis, spec.torchU, spec.v, spec.torchDy);
  const block = readCell(dim, pos);
  if (!block || !isAirId(block.typeId)) return;
  if (!payer.hasTorch()) return;
  if (!writeBlock(dim, pos, "minecraft:torch")) return;
  if (!payer.takeTorch()) writeBlock(dim, pos, "minecraft:air");
}

/**
 * Dress one pace outside the mouth. Stops at sky (air with nothing solid under it)
 * and after APPROACH_CAP paces. Does not march a bridge into open air.
 */
export function layApproach(holdId) {
  try {
    const holds = listHolds();
    const hold = holds.find((h) => h && h.id === holdId);
    if (!hold) return { ok: false, drops: [] };
    const steps = hold.approach || 0;
    const spec = approachStep(steps);
    if (!spec) return { ok: true, idle: true, drops: [] };
    const dim = overworld();
    const origin = { x: hold.x, y: hold.y, z: hold.z };
    const carved = carveWalk(dim, origin, hold.axis, [-1, 0, 1], spec.v, spec.floorDy, spec.body);
    if (!carved || carved.failed) return { ok: false, drops: carved ? carved.drops : [] };
    let supported = false;
    for (let i = 0; i < carved.floors.length; i++) {
      const floor = carved.floors[i];
      if (floorIsSupported(floor.typeId, floor.below)) supported = true;
    }
    if (!supported) return { ok: true, idle: true, drops: carved.drops };
    if (!dressFloors(dim, carved.floors, carved.drops)) {
      return { ok: false, drops: carved.drops };
    }
    hold.approach = steps + 1;
    const feet = toWorld(origin, hold.axis, 0, spec.v, spec.floorDy + 1);
    upsertWaypoint(hold, "approach", feet, "porch");
    if (!saveHolds(holds)) return { ok: false, drops: carved.drops };
    console.warn(`[dwarfhold] approach ${hold.id} v=${spec.v}`);
    return { ok: true, drops: carved.drops, at: feet };
  } catch (err) {
    console.warn("[dwarfhold] layApproach:", err);
    return { ok: false, drops: [] };
  }
}

const GATE_FACE = -7;
const GATE_FAR = -24;

function canBreach(typeId) {
  if (!typeId || isAirId(typeId) || isSoftBlock(typeId)) return true;
  if (isLiquid(typeId)) return false;
  if (digResult(typeId)) return true;
  const id = bare(typeId);
  return (
    id === "deepslate_bricks" ||
    id === "deepslate_tiles" ||
    id === "cracked_deepslate_bricks" ||
    id === "chiseled_deepslate" ||
    id === "polished_deepslate" ||
    id === "cobbled_deepslate"
  );
}

function fillLocal(dim, origin, axis, u1, u2, v1, v2, dy1, dy2, block) {
  const a = toWorld(origin, axis, u1, v1, dy1);
  const b = toWorld(origin, axis, u2, v2, dy2);
  const xa = Math.min(a.x, b.x);
  const xb = Math.max(a.x, b.x);
  const ya = Math.min(a.y, b.y);
  const yb = Math.max(a.y, b.y);
  const za = Math.min(a.z, b.z);
  const zb = Math.max(a.z, b.z);
  return runCmd(dim, `fill ${xa} ${ya} ${za} ${xb} ${yb} ${zb} ${bare(block)}`);
}

/**
 * True when this pace still has a wall in the 7×5 gate. Null if unloaded.
 * False when the pace is already open, or an unbreachable block stops us.
 */
function sliceNeedsCut(dim, origin, axis, v) {
  let solid = false;
  for (let u = -3; u <= 3; u++) {
    for (let dy = 1; dy <= 5; dy++) {
      const block = readCell(dim, toWorld(origin, axis, u, v, dy));
      if (!block) return null;
      if (isAirId(block.typeId) || isSoftBlock(block.typeId)) continue;
      if (!canBreach(block.typeId)) return false;
      solid = true;
    }
  }
  return solid;
}

function dressGateFloor(dim, origin, axis, v) {
  for (let u = -3; u <= 3; u++) {
    const floorPos = toWorld(origin, axis, u, v, 0);
    const floor = readCell(dim, floorPos);
    const below = readCell(dim, toWorld(origin, axis, u, v, -1));
    if (!floor || !below) return false;
    if (isLiquid(floor.typeId) || isLiquid(below.typeId)) continue;
    if (isAirId(floor.typeId) && (isAirId(below.typeId) || isSoftBlock(below.typeId))) continue;
    if (!writeBlock(dim, floorPos, "minecraft:polished_deepslate")) return false;
  }
  return true;
}

/**
 * Open the full front of an existing hold. One pace per pulse.
 * gateWide is the finished flag. An older gateOpen only cut a 3-wide slot.
 */
export function ensureGate(holdId) {
  try {
    const holds = listHolds();
    const hold = holds.find((h) => h && h.id === holdId);
    if (!hold) return { ok: false, drops: [] };
    if (hold.gateWide) return { ok: true, idle: true, drops: [] };
    if (hold.phase !== "ready") return { ok: false, drops: [] };
    const dim = overworld();
    const origin = { x: hold.x, y: hold.y, z: hold.z };
    const v = typeof hold.gateV === "number" ? hold.gateV : GATE_FACE;
    if (v < GATE_FAR) {
      hold.gateWide = true;
      if (!saveHolds(holds)) return { ok: false, drops: [] };
      return { ok: true, done: true, drops: [] };
    }
    const probe = readCell(dim, toWorld(origin, hold.axis, 0, v, 2));
    if (!probe) return { ok: false, drops: [] };
    const opened = v === GATE_FACE && !hold.gateAnnounced;
    if (!fillLocal(dim, origin, hold.axis, -3, 3, v, v, 1, 5, "air")) {
      return { ok: false, drops: [] };
    }
    if (!dressGateFloor(dim, origin, hold.axis, v)) return { ok: false, drops: [] };
    if (v === GATE_FACE) {
      if (!fillLocal(dim, origin, hold.axis, -4, -4, v, v, 0, 6, "chiseled_deepslate")) {
        return { ok: false, drops: [] };
      }
      if (!fillLocal(dim, origin, hold.axis, 4, 4, v, v, 0, 6, "chiseled_deepslate")) {
        return { ok: false, drops: [] };
      }
      if (!fillLocal(dim, origin, hold.axis, -3, 3, v, v, 6, 6, "chiseled_deepslate")) {
        return { ok: false, drops: [] };
      }
      hold.gateAnnounced = true;
    }
    let stop = v <= GATE_FAR;
    if (!stop) {
      const next = sliceNeedsCut(dim, origin, hold.axis, v - 1);
      if (next === null) {
        hold.gateV = v;
        if (!saveHolds(holds)) return { ok: false, drops: [] };
        return { ok: false, drops: [], at: toWorld(origin, hold.axis, 0, v, 1), opened: opened };
      }
      stop = next === false;
    }
    hold.gateV = stop ? v : v - 1;
    if (stop) hold.gateWide = true;
    const at = toWorld(origin, hold.axis, 0, GATE_FACE, 1);
    if (!saveHolds(holds)) return { ok: false, drops: [] };
    if (opened) console.warn(`[dwarfhold] wide gate opened ${hold.id}`);
    return { ok: true, opened: opened, done: !!hold.gateWide, drops: [], at: at };
  } catch (err) {
    console.warn("[dwarfhold] ensureGate:", err);
    return { ok: false, drops: [] };
  }
}

function corridorBlocks(typeId) {
  if (!typeId || isSoftBlock(typeId) || isLiquid(typeId)) return false;
  if (digResult(typeId)) return true;
  const id = bare(typeId);
  return id === "deepslate_bricks" || id === "deepslate_tiles" || id === "cracked_deepslate_bricks";
}

function corridorDrop(typeId) {
  const found = digResult(typeId);
  if (found) return found;
  const id = bare(typeId);
  if (id === "deepslate_bricks" || id === "deepslate_tiles" || id === "cracked_deepslate_bricks") {
    return { item: "minecraft:cobbled_deepslate", n: 1 };
  }
  return null;
}

function columnStand(dim, x, feetY, z) {
  const floor = readCell(dim, { x: x, y: feetY - 1, z: z });
  const below = readCell(dim, { x: x, y: feetY - 2, z: z });
  if (!floor || !below) return null;
  if (isLiquid(floor.typeId) || isAirId(floor.typeId) || isSoftBlock(floor.typeId)) return false;
  return { floor: floor, below: below };
}

/**
 * Break stone or uncarved brick in front of a delver, toward `to`.
 * The floor is never removed. Air is never filled. A cave returns skip.
 */
export function digAhead(holdId, from, to) {
  try {
    const aim = aimAhead(from, to);
    if (!aim) return { ok: true, skip: true, drops: [] };
    const holds = listHolds();
    const hold = holds.find((h) => h && h.id === holdId);
    if (!hold) return { ok: false, drops: [] };
    const dim = overworld();
    const cy = aim.y;
    const columns = [];
    for (let side = -1; side <= 1; side++) {
      columns.push({
        x: aim.x + (aim.alongX ? 0 : side),
        z: aim.z + (aim.alongX ? side : 0),
      });
    }
    const centerStand = columnStand(dim, aim.x, cy, aim.z);
    if (centerStand === null) return { ok: false, drops: [] };
    if (!centerStand) return { ok: true, skip: true, cave: true, drops: [] };
    const center = readCell(dim, { x: aim.x, y: cy, z: aim.z });
    const head = readCell(dim, { x: aim.x, y: cy + 1, z: aim.z });
    if (!center || !head) return { ok: false, drops: [] };
    if (!corridorBlocks(center.typeId) && !corridorBlocks(head.typeId)) {
      return { ok: true, skip: true, drops: [] };
    }
    const drops = [];
    let broke = false;
    for (let i = 0; i < columns.length; i++) {
      const col = columns[i];
      const stand = i === 1 ? centerStand : columnStand(dim, col.x, cy, col.z);
      if (stand === null) return { ok: false, drops: drops };
      if (!stand) continue;
      for (let dy = 0; dy <= 2; dy++) {
        const pos = { x: col.x, y: cy + dy, z: col.z };
        const block = readCell(dim, pos);
        if (!block) return { ok: false, drops: drops };
        if (!corridorBlocks(block.typeId)) continue;
        const found = corridorDrop(block.typeId);
        if (!writeBlock(dim, pos, "minecraft:air")) return { ok: false, drops: drops };
        broke = true;
        if (found) pushDrop(drops, found);
      }
      if (floorCanPolish(stand.floor.typeId, stand.below.typeId)) {
        const found = digResult(stand.floor.typeId);
        const floorPos = { x: col.x, y: cy - 1, z: col.z };
        if (!writeBlock(dim, floorPos, "minecraft:polished_deepslate")) return { ok: false, drops: drops };
        if (found) pushDrop(drops, found);
      }
    }
    if (!broke) return { ok: true, skip: true, drops: drops };
    return { ok: true, dug: true, drops: drops, at: { x: aim.x, y: cy, z: aim.z } };
  } catch (err) {
    console.warn("[dwarfhold] digAhead:", err);
    return { ok: false, drops: [] };
  }
}

function wingCells(spec) {
  const cells = [];
  if (spec.kind === "hall") {
    for (let v = spec.v0; v <= spec.v1; v++) cells.push({ u: spec.u, v: v });
    return cells;
  }
  for (let u = spec.u0; u <= spec.u1; u++) cells.push({ u: u, v: spec.v });
  return cells;
}

function sliceWorthCutting(dim, origin, axis, spec) {
  const cells = wingCells(spec);
  let diggable = 0;
  let solid = 0;
  let unsupported = false;
  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i];
    for (let k = 0; k < spec.body.length; k++) {
      const block = readCell(dim, toWorld(origin, axis, cell.u, cell.v, spec.body[k]));
      if (!block) return null;
      if (digResult(block.typeId)) diggable += 1;
      else if (!isSoftBlock(block.typeId)) solid += 1;
    }
    const floor = readCell(dim, toWorld(origin, axis, cell.u, cell.v, spec.floorDy));
    const below = readCell(dim, toWorld(origin, axis, cell.u, cell.v, spec.floorDy - 1));
    if (!floor || !below) return null;
    if (digResult(floor.typeId)) diggable += 1;
    else if (!isAirId(floor.typeId) && !isLiquid(floor.typeId)) solid += 1;
    if (!floorIsSupported(floor.typeId, below.typeId)) unsupported = true;
  }
  return { diggable: diggable, solid: solid, unsupported: unsupported };
}

/**
 * Carve one slice of the next east room. Costs cobble when stone is actually cut.
 * Stops the wing program if the next slice is open sky.
 */
export function growWing(holdId, payer) {
  try {
    const holds = listHolds();
    const hold = holds.find((h) => h && h.id === holdId);
    if (!hold) return { ok: false, drops: [] };
    const spec = wingSlice(hold.wingN || 0, hold.wingStep || 0);
    if (!spec) return { ok: true, idle: true, drops: [] };
    const dim = overworld();
    const origin = { x: hold.x, y: hold.y, z: hold.z };
    const worth = sliceWorthCutting(dim, origin, hold.axis, spec);
    if (!worth) return { ok: false, drops: [] };
    if ((worth.diggable === 0 && worth.solid === 0) || worth.unsupported) {
      hold.wingN = WING_CAP;
      hold.wingStep = 0;
      if (!saveHolds(holds)) return { ok: false, drops: [] };
      return { ok: true, idle: true, drops: [] };
    }
    const drops = [];
    if (worth.diggable > 0) {
      if (!payer || typeof payer.hasRubbleN !== "function" || !payer.hasRubbleN(WING_COST)) {
        return { ok: false, drops: [] };
      }
      if (typeof payer.takeRubbleN !== "function" || !payer.takeRubbleN(WING_COST)) {
        return { ok: false, drops: [] };
      }
    }
    const cells = wingCells(spec);
    for (let i = 0; i < cells.length; i++) {
      const carved = carveWalk(
        dim,
        origin,
        hold.axis,
        [cells[i].u],
        cells[i].v,
        spec.floorDy,
        spec.body
      );
      if (!carved || carved.failed) return { ok: false, drops: drops.concat(carved ? carved.drops : []) };
      for (let d = 0; d < carved.drops.length; d++) pushDrop(drops, carved.drops[d]);
      if (!dressFloors(dim, carved.floors, drops)) return { ok: false, drops: drops };
    }
    hold.wingStep = (hold.wingStep || 0) + 1;
    const feet = toWorld(origin, hold.axis, spec.center.u, spec.center.v, spec.floorDy + 1);
    upsertWaypoint(hold, "mason_work", feet, spec.link);
    let finished = false;
    if (spec.last) {
      upsertWaypoint(hold, spec.id, feet, spec.link);
      const lamp = toWorld(origin, hold.axis, spec.center.u, spec.center.v, 4);
      const lampBlock = readCell(dim, lamp);
      if (lampBlock && (isAirId(lampBlock.typeId) || digResult(lampBlock.typeId))) {
        writeBlock(dim, lamp, "minecraft:shroomlight");
      }
      hold.wingN = (hold.wingN || 0) + 1;
      hold.wingStep = 0;
      finished = true;
      console.warn(`[dwarfhold] wing ${spec.id} opened in ${hold.id}`);
    }
    if (!saveHolds(holds)) return { ok: false, drops: drops };
    return { ok: true, drops: drops, at: feet, finished: finished };
  } catch (err) {
    console.warn("[dwarfhold] growWing:", err);
    return { ok: false, drops: [] };
  }
}
