/**
 * Stoneward Holds — dwarf life.
 * Paths a personal path_marker along the hold graph. follow_mob walks.
 * The only movement assist is a short rescue teleport when a dwarf is stuck.
 * No runInterval. Chunk-unloaded getBlock / spawnEntity throws are skipped.
 */
import { world, system, EquipmentSlot, DisplaySlotId, ItemStack } from "@minecraft/server";
import {
  DWARF_CHILD_ID,
  DWARF_HELM_ID,
  GREET_COOLDOWN_MS,
  HOLD_AXE_ID,
  isDwarfNpc,
  JOB_COOLDOWN_MS,
  JOB_RETRY_MS,
  LIFE_POLL_TICKS,
  PATH_MARKER_ID,
  ROLE_GOALS,
  ROLE_GREETINGS,
  ROSTER,
  RUNE_SEAL_ID,
  SCOREBOARD_ID,
  WAYBREAD_ID,
} from "./constants.js";
import {
  digAhead,
  digMineFace,
  ensureGate,
  growWing,
  layApproach,
  layMasonCourse,
  listHolds,
  markSpawned,
  noteBirth,
} from "./hold_city.js";
import { planHold } from "./hold_plan.js";
import { bedHead, digTarget, pickForwardPoint } from "./work_rules.js";

const HID = "dwarfhold:hid:";
const ROLE = "dwarfhold:role:";
const SLOT = "dwarfhold:slot:";
const CREW_TAG = "dwarfhold:crew";
const CREW_IX = "dwarfhold:crew:";
const CREW_CAP = 16;
const CREW_NAMES = Object.freeze([
  "Borin",
  "Dagna",
  "Kori",
  "Marn",
  "Tova",
  "Vig",
  "Nali",
  "Orik",
  "Orla",
  "Dain",
  "Ketta",
  "Runa",
  "Torv",
  "Sif",
  "Elda",
  "Harn",
]);
const CHILD_TAG = "dwarfhold:child";
const BORN_PROP = "dwarfhold:born";
const BORN_TAG = "dwarfhold:born:";
const GROW_MS = 8 * 60 * 1000;
const BIRTH_GAP_MS = 3 * 60 * 1000;
const BREED_POLL_MS = 8000;
const CHILD_CAP = 4;
const SCARCE_ROLES = Object.freeze([
  "delver",
  "mason",
  "smith",
  "quartermaster",
  "prospector",
  "steward",
  "warden",
  "runesmith",
  "doorwarden",
  "lord",
]);
const INGOT = "minecraft:iron_ingot";
const GOLD = "minecraft:gold_ingot";
const COPPER = "minecraft:copper_ingot";
const RAW = "minecraft:raw_iron";
const RAW_GOLD = "minecraft:raw_gold";
const RAW_COPPER = "minecraft:raw_copper";
const COAL = "minecraft:coal";
const COBBLE = "minecraft:cobblestone";
const COBBLED = "minecraft:cobbled_deepslate";
const STICK = "minecraft:stick";
const TORCH = "minecraft:torch";
const PATH_TORCH = "dwarfhold:path_torch";
const WHEAT = "minecraft:wheat";
const BERRIES = "minecraft:sweet_berries";
const LAPIS = "minecraft:lapis_lazuli";
const BREAD = "minecraft:bread";
const WORK_ROLES = Object.freeze({
  smith: true,
  delver: true,
  mason: true,
  quartermaster: true,
  steward: true,
  runesmith: true,
  prospector: true,
});
const STOCK_MS = 45000;
const PATROL_MS = 30000;
const WARDEN_LOOP = Object.freeze(["hall", "gate", "east_door"]);
const SCORE_NAMES = Object.freeze(["Ore", "Ingots", "Bread", "Kin"]);

/** @type {Map<string, {slot:number, holdId:string, role:string, markerId:string, hopId:string, markerAt:string, lastNodeId:string, anchor:{tick:number,x:number,z:number}|null, jobAt:number, delveN:number, patrolIx:number, patrolAt:number}>} */
const tracked = new Map();
const bedPlans = new Map();
const wokeHolds = new Set();
const greeted = new Map();
const stockSaid = new Map();
const graphs = new Map();
const childPaths = new Map();
const birthAt = new Map();
const breedAt = new Map();

let armed = false;
let inSpawn = false;
let boardReady = false;
let boardLogged = false;
let scoreLogged = false;
let propLogged = false;
let fallbackTick = 0;

export function startDwarfLife() {
  if (armed) return;
  armed = true;
  ensureBoard();
  watchRemovals();
  chain();
}

function chain() {
  try {
    system.runTimeout(() => {
      try {
        runPulse();
      } catch (err) {
        console.warn("[dwarfhold] pulse:", err);
      }
      chain();
    }, LIFE_POLL_TICKS);
  } catch (err) {
    console.warn("[dwarfhold] schedule:", err);
  }
}

export function onDwarfSpawn(entity) {
  try {
    if (inSpawn || !entity || !entity.isValid) return;
    if (!isDwarfNpc(entity.typeId)) return;
    const hid = tagValue(entity, HID);
    if (hid) {
      const role = roleOf(entity);
      const crewN = crewIndex(entity);
      const slot = crewN >= 0 ? 100 + crewN : rosterSlot(role);
      if (role && slot >= 0) recall(entity, hid, role, slot, "");
      return;
    }
    const hold = nearestReadyHold(entity.location, 96);
    if (!hold) return;
    const role = roleFromType(entity.typeId);
    const slot = rosterSlot(role);
    if (!role || slot < 0) return;
    let dim = null;
    try {
      dim = entity.dimension;
    } catch {
      return;
    }
    if (slotFree(hold, slot, dim)) {
      joinPrimary(entity, hold, dim, role, slot);
      return;
    }
    joinCrew(entity, hold, dim, role);
  } catch (err) {
    console.warn("[dwarfhold] onDwarfSpawn:", err);
  }
}

function joinPrimary(entity, hold, dim, role, slot) {
  entity.addTag(HID + hold.id);
  entity.addTag(ROLE + role);
  try {
    entity.nameTag = "§6" + ROSTER[slot].name + "§r";
  } catch (err) {
    console.warn("[dwarfhold] name:", err);
  }
  try {
    entity.triggerEvent("dwarfhold:follow_" + slot);
  } catch (err) {
    console.warn("[dwarfhold] follow event:", err);
  }
  const st = recall(entity, hold.id, role, slot, "");
  const porch = waypoint(hold, "porch") || waypoint(hold, "gate");
  if (porch) st.lastNodeId = porch.id;
  const hop = planHop(hold, role, entity, porch) || porch;
  if (hop) markerReady(dim, hold, entity, st, hop);
}

function joinCrew(entity, hold, dim, role) {
  const used = crewUsed(dim, hold);
  if (used.size >= CREW_CAP) return false;
  let n = -1;
  for (let i = 0; i < CREW_CAP; i++) {
    if (!used.has(i)) {
      n = i;
      break;
    }
  }
  if (n < 0) return false;
  try {
    entity.addTag(HID + hold.id);
    entity.addTag(ROLE + role);
    entity.addTag(CREW_TAG);
    entity.addTag(CREW_IX + n);
  } catch (err) {
    stripJoinTags(entity);
    console.warn("[dwarfhold] crew tag:", err);
    return false;
  }
  const member = ROSTER[rosterSlot(role)];
  const title = member ? member.title : "Kin";
  try {
    entity.nameTag = "§6" + CREW_NAMES[n] + " " + title + "§r";
  } catch (err) {
    console.warn("[dwarfhold] crew name:", err);
  }
  const st = recall(entity, hold.id, role, 100 + n, "");
  const porch = waypoint(hold, "porch") || waypoint(hold, "gate");
  if (porch) st.lastNodeId = porch.id;
  console.warn(`[dwarfhold] crew ${n} ${role} joined ${hold.id}`);
  return true;
}

export function onDwarfInteract(player, entity) {
  try {
    if (!player || !entity) return;
    // Empty hand or any held item still greets. Do not close the trade UI.
    try {
      const eq = player.getComponent("minecraft:equippable");
      if (eq) eq.getEquipment(EquipmentSlot.Mainhand);
    } catch {
      /* hand slot is optional */
    }
    const name = player.name || player.id || "";
    const now = Date.now();
    if (now - (greeted.get(name) || 0) < GREET_COOLDOWN_MS) return;
    const role = tagValue(entity, ROLE);
    const lines = ROLE_GREETINGS[role];
    if (!lines || !lines.length) return;
    greeted.set(name, now);
    player.sendMessage(lines[Math.floor(Math.random() * lines.length)]);
  } catch (err) {
    console.warn("[dwarfhold] greet:", err);
  }
}

export function onChildInteract(player, entity) {
  try {
    if (!player || !entity) return;
    const name = player.name || player.id || "";
    const now = Date.now();
    if (now - (greeted.get(name) || 0) < GREET_COOLDOWN_MS) return;
    greeted.set(name, now);
    player.sendMessage("The child is still learning the roads of the hold.");
  } catch (err) {
    console.warn("[dwarfhold] child greet:", err);
  }
}

export function onRuneSealUse(player) {
  try {
    if (!player) return;
    player.addEffect("resistance", 400, { amplifier: 0 });
    player.sendMessage("A rune settles into the stone under your boots.");
  } catch (err) {
    console.warn("[dwarfhold] rune seal:", err);
  }
}

export function onWaybreadUse(player) {
  try {
    if (!player) return;
    player.addEffect("regeneration", 80, { amplifier: 0 });
    player.sendMessage("Waybread, baked under the ridge.");
  } catch (err) {
    console.warn("[dwarfhold] waybread:", err);
  }
}

function runPulse() {
  fallbackTick += LIFE_POLL_TICKS;
  ensureBoard();
  const dim = overworld();
  if (!dim) return;
  let holds = [];
  try {
    const raw = listHolds();
    holds = Array.isArray(raw) ? raw : [];
  } catch (err) {
    console.warn("[dwarfhold] holds:", err);
    return;
  }
  let phase = "work";
  try {
    phase = dayPhase(world.getTimeOfDay());
  } catch {
    phase = "work";
  }
  for (let i = 0; i < holds.length; i++) {
    const hold = holds[i];
    if (!hold || hold.phase !== "ready" || hold.spawned) continue;
    try {
      ensureRoster(dim, hold);
    } catch (err) {
      console.warn("[dwarfhold] spawn " + hold.id + ":", err);
    }
  }
  for (let i = 0; i < holds.length; i++) {
    const hold = holds[i];
    if (!hold || hold.phase !== "ready") continue;
    try {
      tendHold(dim, hold, phase);
    } catch (err) {
      console.warn("[dwarfhold] tend " + hold.id + ":", err);
    }
  }
}

/**
 * Spawn any missing roster slot. markSpawned only if the loop does not throw.
 * A chunk miss leaves spawned false so the next pulse can fill the gap.
 */
function ensureRoster(dim, hold) {
  const porch = waypoint(hold, "porch") || waypoint(hold, "gate");
  if (!porch) throw new Error("no porch");
  dim.getBlock({ x: porch.x, y: porch.y, z: porch.z });
  const split = splitTagged(dim, hold);
  const byRole = new Map();
  for (let i = 0; i < split.dwarves.length; i++) {
    if (crewIndex(split.dwarves[i]) >= 0) continue;
    const role = roleOf(split.dwarves[i]);
    if (role && !byRole.has(role)) byRole.set(role, split.dwarves[i]);
  }
  const bySlot = new Map();
  for (let i = 0; i < split.markers.length; i++) {
    const s = slotFromTags(split.markers[i]);
    if (s >= 0 && !bySlot.has(s)) bySlot.set(s, split.markers[i]);
  }
  inSpawn = true;
  try {
    for (let slot = 0; slot < ROSTER.length; slot++) {
      const member = ROSTER[slot];
      let entity = byRole.get(member.role) || null;
      let marker = bySlot.get(slot) || null;
      const freshDwarf = !entity;
      const freshMarker = !marker;
      if (!entity) {
        const loc = spreadLoc(porch, hold.axis, slot);
        entity = dim.spawnEntity(member.typeId, loc);
        entity.addTag(HID + hold.id);
        entity.addTag(ROLE + member.role);
        try {
          entity.nameTag = "§6" + member.name + "§r";
        } catch (err) {
          console.warn("[dwarfhold] name:", err);
        }
      }
      const st = recall(entity, hold.id, member.role, slot, marker ? marker.id : "");
      if (!st.lastNodeId) st.lastNodeId = porch.id;
      const hopWp = (st.hopId && waypoint(hold, st.hopId)) || planHop(hold, member.role, entity, porch) || porch;
      if (!marker) {
        marker = dim.spawnEntity(PATH_MARKER_ID, {
          x: hopWp.x + 0.5,
          y: hopWp.y,
          z: hopWp.z + 0.5,
        });
        marker.addTag(SLOT + slot);
        marker.addTag(HID + hold.id);
        st.markerId = marker.id;
      }
      if (freshMarker) {
        try {
          marker.triggerEvent("dwarfhold:as_slot_" + slot);
        } catch (err) {
          console.warn("[dwarfhold] marker event:", err);
        }
        st.markerAt = hopWp.id;
      }
      if (freshDwarf || freshMarker) {
        try {
          entity.triggerEvent("dwarfhold:follow_" + slot);
        } catch (err) {
          console.warn("[dwarfhold] follow event:", err);
        }
      }
      if (!st.hopId) st.hopId = hopWp.id;
    }
    markSpawned(hold.id);
  } finally {
    inSpawn = false;
  }
}

function tendHold(dim, hold, phase) {
  wakeHold(dim, hold, phase);
  if (!hold.gateWide) {
    try {
      const gate = ensureGate(hold.id);
      if (gate && gate.opened) hold.gateOpen = true;
      if (gate && gate.done) hold.gateWide = true;
      if (gate && gate.drops && gate.drops.length) {
        giveDrops(dim, hold.chests && hold.chests.mine, gate.drops);
      }
      if (gate && gate.opened && gate.at) {
        sayNear(
          dim,
          gate.at,
          "The gate is cut. The way into the hold stands open.",
          "gate",
          hold.id
        );
      }
    } catch (err) {
      console.warn("[dwarfhold] gate:", err);
    }
  }
  try {
    adoptNearby(dim, hold);
  } catch (err) {
    console.warn("[dwarfhold] adopt:", err);
  }
  const split = splitTagged(dim, hold);
  const seen = new Set();
  const dwarves = split.dwarves.slice();
  for (let i = 0; i < dwarves.length; i++) seen.add(dwarves[i].id);
  for (const [id, st] of tracked) {
    if (st.holdId !== hold.id || seen.has(id)) continue;
    const extra = live(id);
    if (!extra || !isDwarfNpc(extra.typeId)) continue;
    dwarves.push(extra);
    seen.add(id);
  }
  const kin = dwarves.length;
  for (let i = 0; i < dwarves.length; i++) {
    try {
      stepDwarf(dim, hold, dwarves[i], phase, kin, split.markers);
    } catch (err) {
      console.warn("[dwarfhold] dwarf:", err);
    }
  }
  try {
    tendYoung(dim, hold, dwarves);
  } catch (err) {
    console.warn("[dwarfhold] young:", err);
  }
}

function stepDwarf(dim, hold, entity, phase, kin, markers) {
  if (!entity.isValid) return;
  const role = roleOf(entity);
  if (!role || !ROLE_GOALS[role]) return;
  const crewN = crewIndex(entity);
  const slot = crewN >= 0 ? 100 + crewN : rosterSlot(role);
  if (slot < 0) return;
  const crew = slot >= 100;
  const st = recall(entity, hold.id, role, slot, "");
  if (!crew && !st.markerId && markers) {
    for (let i = 0; i < markers.length; i++) {
      if (slotFromTags(markers[i]) === slot) {
        st.markerId = markers[i].id;
        break;
      }
    }
  }
  const g = graph(hold);
  const loc = entity.location;
  const goals = ROLE_GOALS[role];
  const sleeping = phase === "night" && goals.night === "sleep";
  if (!sleeping && st.asleep) {
    st.asleep = false;
    st.markerAt = "";
  }
  const goalId = goalFor(st, phase, hold);
  const goalWp = g.byId.get(goalId);
  if (!goalWp) return;
  if (sleeping && settleSleeper(dim, hold, entity, st, loc, goals.sleep, goalWp, crew)) {
    setProp(entity, "dwarfhold:walking", 0);
    setProp(entity, "dwarfhold:act", 4);
    return;
  }
  let node = nearestWp(g, loc, true);
  if (!node && st.lastNodeId) node = g.byId.get(st.lastNodeId) || null;
  if (!node) node = nearestWp(g, loc, false);
  if (!node) return;
  st.lastNodeId = node.id;
  const path = pathPoints(g, node.id, goalId);
  let nextWp = pickForwardPoint(loc, path, goalWp) || goalWp;
  let nextId = nextWp.id || goalId;
  if (sleeping) {
    const bed = bedFor(hold, goals.sleep);
    if (bed && (near(loc, goalWp, 4.2) || xzBed(loc, bed) <= 4)) {
      nextWp = bedApproach(dim, bed, goalWp);
      nextId = "bedside:" + goals.sleep;
    }
  }
  nextWp = clampStand(dim, loc, nextWp);
  if (nextWp && nextWp.clamped && role === "delver" && goalId === "mine_face") {
    const lamp = nearestPathTorch(dim, loc, goalWp);
    if (lamp) {
      const along = clampStand(dim, loc, lamp);
      if (along) nextWp = along;
    }
  }
  if (!nextWp) return;
  if (nextId !== st.hopId) {
    st.hopId = nextId;
    st.anchor = null;
  }
  let moved = loc;
  const hopDist = xz(moved, nextWp);
  const markerKey = (nextWp.id || "hop") + "@" + nextWp.x + "," + nextWp.y + "," + nextWp.z;
  if (!crew) {
    const marker = markerReady(dim, hold, entity, st, nextWp);
    if (marker && st.markerAt !== markerKey) {
      teleport(marker, { x: nextWp.x + 0.5, y: nextWp.y, z: nextWp.z + 0.5 });
      st.markerAt = markerKey;
    }
    if (stuckLong(st, moved, hopDist)) {
      const dest = rescueStep(dim, moved, nextWp);
      if (dest) {
        try {
          teleport(entity, dest);
        } catch (err) {
          console.warn("[dwarfhold] rescue:", err);
        }
      }
      try {
        moved = entity.location;
      } catch {
        moved = dest || loc;
      }
      st.anchor = { tick: gameTick(), x: moved.x, z: moved.z };
    }
  } else if (hopDist > 1.6) {
    const dest = rescueStep(dim, moved, nextWp);
    if (dest) {
      try {
        teleport(entity, dest);
      } catch (err) {
        console.warn("[dwarfhold] crew step:", err);
      }
      try {
        moved = entity.location;
      } catch {
        moved = dest;
      }
    }
  }
  const distNow = xz(moved, nextWp);
  const walking = distNow > 1.8 ? 1 : 0;
  let act = 0;
  if (walking === 1) act = 0;
  else if (phase === "work" && near(moved, goalWp, 3.2)) act = workAct(role);
  setProp(entity, "dwarfhold:walking", walking);
  setProp(entity, "dwarfhold:act", act);
  try {
    runJob(dim, hold, st, phase, moved, kin);
  } catch (err) {
    console.warn("[dwarfhold] job:", err);
  }
}

function runJob(dim, hold, st, phase, loc, kin) {
  if (!WORK_ROLES[st.role]) return;
  const now = Date.now();
  if (st.role === "delver" && phase !== "night") {
    if (now - (st.jobAt || 0) < JOB_COOLDOWN_MS) return;
    const site = waypoint(hold, workSite(st, hold));
    const hop = st.hopId ? waypoint(hold, st.hopId) : null;
    const aimAt = digTarget(loc, hop, site, phase);
    const ahead = aimAt ? digAhead(hold.id, loc, aimAt) : null;
    if (ahead && !ahead.skip) {
      giveDrops(dim, hold.chests && hold.chests.mine, ahead.drops);
      if (ahead.dug && ahead.ok) {
        if (ahead.at) puff(dim, ahead.at, "minecraft:basic_smoke_particle", "dig.stone");
        st.roadN = (st.roadN || 0) + 1;
        if (st.roadN % 3 === 0 && ahead.at) {
          sayNear(dim, ahead.at, "The delvers are cutting the stone in the road.", "road", hold.id);
        }
        st.jobAt = now - (JOB_COOLDOWN_MS - 3000);
        return;
      }
      if (!ahead.ok) {
        st.jobAt = now - (JOB_COOLDOWN_MS - JOB_RETRY_MS);
        return;
      }
    }
    if (phase === "work") {
      const work = waypoint(hold, workSite(st, hold));
      if (near(loc, work, 3.2)) {
        const ok = jobDelver(dim, hold, st);
        st.jobAt = ok ? now : now - (JOB_COOLDOWN_MS - JOB_RETRY_MS);
      }
    }
    return;
  }
  if (phase !== "work") return;
  const work = waypoint(hold, workSite(st, hold));
  if (!near(loc, work, 3.2)) return;
  if (now - (st.jobAt || 0) < JOB_COOLDOWN_MS) return;
  let ok = false;
  if (st.role === "smith") ok = jobSmith(dim, hold);
  else if (st.role === "delver") ok = jobDelver(dim, hold, st);
  else if (st.role === "mason") ok = jobMason(dim, hold);
  else if (st.role === "quartermaster") ok = jobVault(dim, hold, kin);
  else if (st.role === "steward") ok = jobSteward(dim, hold);
  else if (st.role === "runesmith") ok = jobRune(dim, hold);
  else if (st.role === "prospector") ok = jobProspect(dim, hold, st);
  st.jobAt = ok ? now : now - (JOB_COOLDOWN_MS - JOB_RETRY_MS);
}

function jobSmith(dim, hold) {
  const pos = hold.chests && hold.chests.forge;
  const chest = chestContainer(dim, pos);
  if (!chest) return false;
  const store = chestContainer(dim, hold.chests && hold.chests.store);
  const needAxe = !!store && countItem(chest, HOLD_AXE_ID) < 1 && countItem(store, HOLD_AXE_ID) < 1;
  const needHelm = !!store && countItem(chest, DWARF_HELM_ID) < 1 && countItem(store, DWARF_HELM_ID) < 1;
  const did =
    smeltPair(chest, RAW, INGOT) ||
    smeltPair(chest, RAW_GOLD, GOLD) ||
    smeltPair(chest, RAW_COPPER, COPPER) ||
    (countItem(chest, PATH_TORCH) < 16 &&
      craftInto(chest, [{ id: STICK, n: 1 }, { id: COAL, n: 1 }], PATH_TORCH, 4, 32)) ||
    craftInto(chest, [{ id: STICK, n: 1 }, { id: COAL, n: 1 }], TORCH, 4, 32) ||
    (needAxe && craftInto(chest, [{ id: INGOT, n: 3 }], HOLD_AXE_ID, 1, 1)) ||
    (needHelm && craftInto(chest, [{ id: INGOT, n: 5 }], DWARF_HELM_ID, 1, 1));
  if (did) {
    puff(dim, pos, "minecraft:basic_flame_particle", "fire.fire");
    return true;
  }
  if (countItem(chest, RAW) < 1 && countItem(chest, COAL) < 1) {
    sayNear(dim, pos, "The forge is cold. It wants ore and coal.", "forge", hold.id);
  }
  return true;
}

function pathPayer(dim, hold) {
  const chest = chestContainer(dim, hold.chests && hold.chests.mine);
  return {
    unloaded: !chest,
    hasLight: function () {
      if (!chest) return false;
      if (countItem(chest, PATH_TORCH) >= 1) return true;
      return countItem(chest, COAL) >= 1 && countItem(chest, STICK) >= 1;
    },
    takeLight: function () {
      if (!chest) return false;
      if (countItem(chest, PATH_TORCH) >= 1) return removeOne(chest, PATH_TORCH);
      if (countItem(chest, COAL) < 1 || countItem(chest, STICK) < 1) return false;
      if (!removeOne(chest, COAL)) return false;
      if (!removeOne(chest, STICK)) {
        addUpTo(chest, COAL, 1, 1024);
        return false;
      }
      return true;
    },
  };
}

function jobDelver(dim, hold, st) {
  const result = digMineFace(hold.id, st.slot || 0, pathPayer(dim, hold));
  if (!result) return false;
  const pos = hold.chests && hold.chests.mine;
  giveDrops(dim, pos, result.drops);
  if (!result.ok) return false;
  if (result.idle || result.skip) return true;
  if (result.at) puff(dim, result.at, "minecraft:basic_smoke_particle", "dig.stone");
  if (result.cave && result.at) {
    sayNear(dim, result.at, "The delvers are following the cave.", "cave", hold.id);
  }
  if (result.room && result.at) {
    sayNear(dim, result.at, "The delvers opened a chamber off the cave.", "chamber", hold.id);
  }
  if (result.hall && result.at) {
    sayNear(dim, result.at, "The delvers opened a side hall.", "sidehall", hold.id);
  }
  if (result.lit && result.at) {
    sayNear(dim, result.at, "A path torch marks the new road.", "torch", hold.id);
  }
  if (result.dark && result.at) {
    sayNear(dim, result.at, "The road is dark. It wants coal and sticks.", "dark", hold.id);
  }
  if (result.descended && result.at) {
    sayNear(dim, result.at, "The deep road drops another flight.", "descend", hold.id);
  }
  st.delveN = (st.delveN || 0) + 1;
  if (!result.cave && !result.room && !result.hall && st.delveN % 4 === 0 && result.at) {
    sayNear(dim, result.at, "The delvers cut another pace into the stone.", "delve", hold.id);
  }
  return true;
}

function jobMason(dim, hold) {
  const payer = rubblePayer(dim, hold);
  const result = layMasonCourse(hold.id, payer);
  if (!result) return false;
  const pos = hold.chests && hold.chests.mason;
  giveDrops(dim, pos, result.drops);
  if (!result.ok) return false;
  if (result.idle) {
    const wing = growWing(hold.id, payer);
    if (!wing) return false;
    giveDrops(dim, pos, wing.drops);
    if (wing.finished && wing.at) {
      puff(dim, wing.at, "minecraft:basic_smoke_particle", "dig.stone");
      sayNear(dim, wing.at, "The masons have opened another room in the hold.", "wing", hold.id);
    } else if (wing.ok && !wing.idle && wing.at) {
      puff(dim, wing.at, "minecraft:basic_smoke_particle", "dig.stone");
    }
    return !!wing.ok;
  }
  if (result.at) puff(dim, result.at, "minecraft:basic_smoke_particle", "dig.stone");
  return true;
}

function jobProspect(dim, hold, st) {
  const result = layApproach(hold.id);
  if (!result) return false;
  const pos = hold.chests && hold.chests.mine;
  giveDrops(dim, pos, result.drops);
  if (!result.ok) return false;
  if (result.idle) return true;
  if (result.at) puff(dim, result.at, "minecraft:basic_smoke_particle", "dig.stone");
  st.delveN = (st.delveN || 0) + 1;
  if (st.delveN % 4 === 0 && result.at) {
    sayNear(dim, result.at, "The veinseeker dressed another pace outside the gate.", "approach", hold.id);
  }
  return true;
}

function jobVault(dim, hold, kin) {
  const chests = hold.chests || {};
  const forge = chestContainer(dim, chests.forge);
  const store = chestContainer(dim, chests.store);
  const mason = chestContainer(dim, chests.mason);
  const mine = chestContainer(dim, chests.mine);
  const mess = chestContainer(dim, chests.mess);
  if (!forge && !store && !mason && !mine && !mess) return false;
  if (mine && forge) {
    moveStack(mine, forge, RAW, 8, 64);
    moveStack(mine, forge, RAW_GOLD, 8, 64);
    moveStack(mine, forge, RAW_COPPER, 8, 64);
    moveStack(mine, forge, COAL, 8, 64);
    moveStack(mine, forge, STICK, 8, 64);
    moveStack(forge, mine, PATH_TORCH, 8, 32);
  }
  if (mine && mason) {
    moveStack(mine, mason, COBBLE, 8, 64);
    moveStack(mine, mason, COBBLED, 8, 64);
  }
  if (mess) {
    const grain = [store, mine, forge, mason];
    for (let i = 0; i < grain.length; i++) {
      if (grain[i]) moveStack(grain[i], mess, WHEAT, 8, 64);
    }
  }
  if (forge && store) {
    moveExcess(forge, store, INGOT, 4, 64);
    moveExcess(forge, store, GOLD, 4, 64);
    moveExcess(forge, store, COPPER, 4, 64);
    moveStack(forge, store, HOLD_AXE_ID, 1, 4);
    moveStack(forge, store, DWARF_HELM_ID, 1, 4);
  }
  const spots = [forge, store, mess, mine, mason];
  let ore = 0;
  let ingots = 0;
  let bread = 0;
  let read = 0;
  for (let i = 0; i < spots.length; i++) {
    const chest = spots[i];
    if (!chest) continue;
    read++;
    ore += countItem(chest, RAW);
    ore += countItem(chest, RAW_GOLD);
    ore += countItem(chest, RAW_COPPER);
    ingots += countItem(chest, INGOT);
    ingots += countItem(chest, GOLD);
    ingots += countItem(chest, COPPER);
    bread += countItem(chest, BREAD);
    bread += countItem(chest, WAYBREAD_ID);
  }
  if (read) setScores(ore, ingots, bread, kin);
  const now = Date.now();
  if (!read || now - (stockSaid.get(hold.id) || 0) < STOCK_MS) return true;
  stockSaid.set(hold.id, now);
  const where = waypoint(hold, "store") || chests.store;
  if (!where) return true;
  sayNear(dim, where, "Stores: " + ore + " ore, " + ingots + " ingots, " + bread + " bread.", "stock", hold.id);
  return true;
}

function jobSteward(dim, hold) {
  const pos = hold.chests && hold.chests.mess;
  const chest = chestContainer(dim, pos);
  if (!chest) return false;
  const baked = craftInto(chest, [{ id: WHEAT, n: 3 }], BREAD, 1, 16);
  let packed = false;
  if (!baked && countItem(chest, BREAD) >= 6 && countItem(chest, BERRIES) >= 1) {
    packed = craftInto(
      chest,
      [{ id: BREAD, n: 1 }, { id: BERRIES, n: 1 }],
      WAYBREAD_ID,
      1,
      8
    );
  }
  if (baked || packed) {
    sayNear(dim, pos, "The mess table has fresh bread.", "bread", hold.id);
    return true;
  }
  if (Math.random() < 0.2) {
    const hall = waypoint(hold, "hall") || pos;
    sayNear(dim, hall, "The hall lamps are lit. The roads are open.", "hall", hold.id);
  }
  return true;
}

function jobRune(dim, hold) {
  const shrine = waypoint(hold, "shrine");
  if (shrine) {
    try {
      dim.spawnParticle("minecraft:blue_flame_particle", {
        x: shrine.x + 0.5,
        y: shrine.y + 1.1,
        z: shrine.z + 0.5,
      });
    } catch {
      /* particle missing */
    }
  }
  const pos = hold.chests && hold.chests.store;
  const chest = chestContainer(dim, pos);
  if (!chest) return true;
  if (countItem(chest, RUNE_SEAL_ID) >= 4) return true;
  if (countItem(chest, LAPIS) < 1 || countItem(chest, INGOT) < 1) return true;
  if (craftInto(chest, [{ id: LAPIS, n: 1 }, { id: INGOT, n: 1 }], RUNE_SEAL_ID, 1, 4)) {
    sayNear(dim, shrine || pos, "A rune seal is bound and set in the vault.", "rune", hold.id);
  }
  return true;
}

function workAct(role) {
  if (role === "delver" || role === "prospector") return 2;
  if (role === "quartermaster") return 5;
  return 1;
}

function smeltPair(chest, rawId, ingotId) {
  return craftInto(chest, [{ id: rawId, n: 1 }, { id: COAL, n: 1 }], ingotId, 1, 64);
}

function giveDrops(dim, pos, drops) {
  if (!drops || !drops.length) return;
  const chest = chestContainer(dim, pos);
  for (let i = 0; i < drops.length; i++) {
    const drop = drops[i];
    if (!drop || !(drop.n > 0)) continue;
    deposit(dim, pos, chest, drop.item, drop.n, 64);
  }
}

function rightOf(axis) {
  if (axis === "nz") return { x: -1, z: 0 };
  if (axis === "px") return { x: 0, z: -1 };
  if (axis === "nx") return { x: 0, z: 1 };
  return { x: 1, z: 0 };
}

function inwardOf(axis) {
  if (axis === "nz") return { x: 0, z: -1 };
  if (axis === "px") return { x: 1, z: 0 };
  if (axis === "nx") return { x: -1, z: 0 };
  return { x: 0, z: 1 };
}

function spreadLoc(porch, axis, slot) {
  const rh = rightOf(axis);
  const inward = inwardOf(axis);
  const col = slot % 5;
  const row = slot < 5 ? 0 : 1;
  const u = col - 2;
  return {
    x: porch.x + 0.5 + rh.x * u + inward.x * row,
    y: porch.y,
    z: porch.z + 0.5 + rh.z * u + inward.z * row,
  };
}

function planHop(hold, role, entity, porch) {
  const g = graph(hold);
  let phase = "work";
  try {
    phase = dayPhase(world.getTimeOfDay());
  } catch {
    phase = "work";
  }
  const goalId = goalFor({ role: role, patrolIx: 0, patrolAt: Date.now() }, phase, hold);
  const fallback = porch
    ? { x: porch.x + 0.5, y: porch.y, z: porch.z + 0.5 }
    : { x: hold.x + 0.5, y: hold.y, z: hold.z + 0.5 };
  const loc = safeLoc(entity, fallback);
  let node = nearestWp(g, loc, true);
  if (!node && porch) node = g.byId.get(porch.id) || null;
  if (!node) node = nearestWp(g, loc, false);
  const from = node ? node.id : goalId;
  const goalWp = g.byId.get(goalId);
  if (node && goalWp) {
    const picked = pickForwardPoint(loc, pathPoints(g, from, goalId), goalWp);
    if (picked) return picked;
  }
  const next = bfsNext(g.adj, from, goalId) || from;
  return g.byId.get(next) || node || porch;
}

function goalFor(st, phase, hold) {
  const goals = ROLE_GOALS[st.role];
  if (!goals) return "hall";
  if (phase === "night") {
    if (goals.night === "sleep") return goals.sleep;
    if (st.role === "warden") return wardenGoal(st);
    return goals.work;
  }
  if (phase === "meet") return goals.meet;
  if (phase === "wander") {
    if (st.role === "delver") return workSite(st, hold);
    return goals.wander;
  }
  if (st.role === "warden") return wardenGoal(st);
  return workSite(st, hold);
}

function workSite(st, hold) {
  const goals = ROLE_GOALS[st.role];
  if (!goals) return "hall";
  if (!hold) return goals.work;
  if (st.role === "delver" && waypoint(hold, "mine_face")) return "mine_face";
  if (st.role === "mason" && waypoint(hold, "mason_work")) return "mason_work";
  if (st.role === "prospector" && waypoint(hold, "approach")) return "approach";
  return goals.work;
}

function wardenGoal(st) {
  const now = Date.now();
  if (!st.patrolAt) st.patrolAt = now;
  const elapsed = now - st.patrolAt;
  if (elapsed >= PATROL_MS) {
    const steps = Math.floor(elapsed / PATROL_MS);
    st.patrolIx = ((st.patrolIx || 0) + steps) % WARDEN_LOOP.length;
    st.patrolAt += steps * PATROL_MS;
  }
  return WARDEN_LOOP[st.patrolIx || 0];
}

function dayPhase(time) {
  const t = Number(time);
  if (!Number.isFinite(t)) return "work";
  const day = ((t % 24000) + 24000) % 24000;
  if (day >= 13000 && day < 23000) return "night";
  if (day >= 11000 && day < 13000) return "wander";
  if (day >= 9000 && day < 11000) return "meet";
  return "work";
}

function dropEdge(adj, a, b) {
  const left = adj.get(a);
  const right = adj.get(b);
  if (left) {
    const next = [];
    for (let i = 0; i < left.length; i++) if (left[i] !== b) next.push(left[i]);
    adj.set(a, next);
  }
  if (right) {
    const next = [];
    for (let i = 0; i < right.length; i++) if (right[i] !== a) next.push(right[i]);
    adj.set(b, next);
  }
}

function joinEdge(adj, a, b) {
  if (!a || !b || a === b || !adj.has(a) || !adj.has(b)) return;
  const left = adj.get(a);
  const right = adj.get(b);
  if (left.indexOf(b) < 0) left.push(b);
  if (right.indexOf(a) < 0) right.push(a);
}

function graph(hold) {
  const wps = hold.waypoints || [];
  let linkCount = 0;
  let sig = String(wps.length);
  for (let i = 0; i < wps.length; i++) {
    const wp = wps[i];
    linkCount += (wp && wp.links && wp.links.length) || 0;
    if (!wp) continue;
    if (
      wp.id === "mine_face" ||
      wp.id === "approach" ||
      wp.id === "mason_work" ||
      (typeof wp.id === "string" && wp.id.indexOf("wing") === 0)
    ) {
      sig += "|" + wp.id + ":" + wp.x + "," + wp.y + "," + wp.z;
    }
  }
  sig += ":" + linkCount;
  const road = Array.isArray(hold.road) ? hold.road : [];
  sig += "#r" + road.length;
  for (let r = 0; r < road.length; r++) {
    const point = road[r];
    if (!point) continue;
    sig += "|" + (point.x | 0) + "," + (point.y | 0) + "," + (point.z | 0);
  }
  const hit = graphs.get(hold.id);
  if (hit && hit.sig === sig) return hit;
  const adj = new Map();
  const byId = new Map();
  for (let i = 0; i < wps.length; i++) {
    const wp = wps[i];
    if (!wp || !wp.id) continue;
    byId.set(wp.id, wp);
    if (!adj.has(wp.id)) adj.set(wp.id, []);
  }
  for (let i = 0; i < wps.length; i++) {
    const wp = wps[i];
    if (!wp || !wp.links) continue;
    for (let k = 0; k < wp.links.length; k++) {
      const link = wp.links[k];
      if (!byId.has(link) || !byId.has(wp.id)) continue;
      const a = adj.get(wp.id);
      const b = adj.get(link);
      if (a.indexOf(link) < 0) a.push(link);
      if (b.indexOf(wp.id) < 0) b.push(wp.id);
    }
  }
  if (road.length && byId.has("mine") && byId.has("mine_face")) {
    dropEdge(adj, "mine", "mine_face");
    let prev = "mine";
    for (let r = 0; r < road.length; r++) {
      const point = road[r];
      if (!point) continue;
      const id = "road" + r;
      byId.set(id, { id: id, x: point.x | 0, y: point.y | 0, z: point.z | 0 });
      if (!adj.has(id)) adj.set(id, []);
      joinEdge(adj, prev, id);
      prev = id;
    }
    joinEdge(adj, prev, "mine_face");
  }
  const built = { sig: sig, adj: adj, byId: byId };
  graphs.set(hold.id, built);
  return built;
}

function pathPoints(g, fromId, goalId) {
  const points = [];
  const seen = new Set();
  let cur = fromId;
  let guard = 0;
  while (cur && guard < 64 && !seen.has(cur)) {
    seen.add(cur);
    const wp = g.byId.get(cur);
    if (!wp) break;
    points.push(wp);
    if (cur === goalId) break;
    const next = bfsNext(g.adj, cur, goalId);
    if (!next || next === cur) break;
    cur = next;
    guard++;
  }
  return points;
}

function bfsNext(adj, fromId, goalId) {
  if (!fromId || !goalId) return "";
  if (fromId === goalId) return goalId;
  if (!adj.has(fromId) || !adj.has(goalId)) return "";
  const prev = new Map();
  prev.set(fromId, null);
  const q = [fromId];
  let qi = 0;
  while (qi < q.length) {
    const cur = q[qi++];
    const neigh = adj.get(cur) || [];
    for (let i = 0; i < neigh.length; i++) {
      const n = neigh[i];
      if (prev.has(n)) continue;
      prev.set(n, cur);
      if (n === goalId) {
        let hop = goalId;
        while (prev.get(hop) && prev.get(hop) !== fromId) hop = prev.get(hop);
        return hop;
      }
      q.push(n);
    }
  }
  return "";
}

function nearestWp(g, loc, limited) {
  let best = null;
  let bestScore = Infinity;
  for (const wp of g.byId.values()) {
    const h = xz(loc, wp);
    const dy = Math.abs(loc.y - wp.y);
    if (limited) {
      if (h > 4 || dy >= 3) continue;
      if (h < bestScore) {
        bestScore = h;
        best = wp;
      }
    } else {
      const score = h + dy * 2;
      if (score < bestScore) {
        bestScore = score;
        best = wp;
      }
    }
  }
  return best;
}

function waypoint(hold, id) {
  if (!id) return null;
  const wps = hold.waypoints || [];
  for (let i = 0; i < wps.length; i++) {
    if (wps[i] && wps[i].id === id) return wps[i];
  }
  return null;
}

function xz(loc, wp) {
  return Math.hypot(loc.x - (wp.x + 0.5), loc.z - (wp.z + 0.5));
}

function near(loc, wp, dist) {
  if (!loc || !wp) return false;
  if (Math.abs(loc.y - wp.y) >= 3) return false;
  return xz(loc, wp) <= dist;
}

function stuckLong(st, loc, hopDist) {
  const tick = gameTick();
  if (hopDist <= 2.2) {
    st.anchor = { tick: tick, x: loc.x, z: loc.z };
    return false;
  }
  if (!st.anchor) {
    st.anchor = { tick: tick, x: loc.x, z: loc.z };
    return false;
  }
  if (tick - st.anchor.tick < 60) return false;
  const moved = Math.hypot(loc.x - st.anchor.x, loc.z - st.anchor.z);
  if (moved >= 0.35) {
    st.anchor = { tick: tick, x: loc.x, z: loc.z };
    return false;
  }
  return true;
}

function rescueStep(dim, loc, hopWp) {
  const hx = hopWp.x + 0.5;
  const hz = hopWp.z + 0.5;
  const dx = hx - loc.x;
  const dz = hz - loc.z;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.05) return null;
  const step = Math.min(1.15, dist);
  const tx = loc.x + (dx / dist) * step;
  const tz = loc.z + (dz / dist) * step;
  const feet0 = Math.floor(loc.y);
  const ys = [];
  const yTry = [feet0, Math.floor(hopWp.y), feet0 + 1, feet0 - 1];
  for (let i = 0; i < yTry.length; i++) {
    if (ys.indexOf(yTry[i]) < 0) ys.push(yTry[i]);
  }
  const points = [[tx, tz]];
  const bx = Math.floor(tx);
  const bz = Math.floor(tz);
  for (let ox = -1; ox <= 1; ox++) {
    for (let oz = -1; oz <= 1; oz++) {
      const cx = bx + ox + 0.5;
      const cz = bz + oz + 0.5;
      if (Math.hypot(cx - loc.x, cz - loc.z) <= 1.15) points.push([cx, cz]);
    }
  }
  let best = null;
  let bestD = dist;
  for (let i = 0; i < points.length; i++) {
    const x = points[i][0];
    const z = points[i][1];
    if (Math.hypot(x - loc.x, z - loc.z) > 1.15 + 1e-4) continue;
    for (let k = 0; k < ys.length; k++) {
      const y = ys[k];
      if (!canStand(dim, x, y, z)) continue;
      const d = Math.hypot(hx - x, hz - z);
      if (d < bestD - 0.05) {
        bestD = d;
        best = { x: x, y: y, z: z };
      }
    }
  }
  return best;
}

function canStand(dim, x, feetY, z) {
  const feet = blockAt(dim, x, feetY, z);
  const head = blockAt(dim, x, feetY + 1, z);
  const floor = blockAt(dim, x, feetY - 1, z);
  if (!feet || !head || !floor) return false;
  const ft = feet.typeId;
  const hd = head.typeId;
  const fl = floor.typeId;
  if (bare(ft).indexOf("lava") >= 0 || bare(hd).indexOf("lava") >= 0 || bare(fl).indexOf("lava") >= 0) return false;
  if (!isPassable(ft) || !isPassable(hd)) return false;
  if (!isFloor(fl)) return false;
  return true;
}

function blockAt(dim, x, y, z) {
  try {
    return dim.getBlock({ x: Math.floor(x), y: Math.floor(y), z: Math.floor(z) });
  } catch {
    return null;
  }
}

function isPassable(typeId) {
  const n = bare(typeId);
  if (n === "air" || n === "cave_air" || n === "light_block" || n === "light" || n === "snow_layer") return true;
  if (n.indexOf("sign") >= 0 || n.indexOf("banner") >= 0 || n.indexOf("lantern") >= 0) return true;
  if (n.indexOf("torch") >= 0 || n.indexOf("carpet") >= 0 || n.indexOf("flower") >= 0) return true;
  return false;
}

function isFloor(typeId) {
  const n = bare(typeId);
  if (!n || n === "air" || n === "cave_air" || n === "lava" || n === "water") return false;
  if (n === "flowing_lava" || n === "flowing_water" || n.indexOf("lava") >= 0) return false;
  return true;
}

function chestContainer(dim, pos) {
  if (!pos || pos.x == null || pos.y == null || pos.z == null) return null;
  let block = null;
  try {
    block = dim.getBlock({ x: Math.floor(pos.x), y: Math.floor(pos.y), z: Math.floor(pos.z) });
  } catch {
    return null;
  }
  if (!block || !isChestBlock(block.typeId)) return null;
  let comp = null;
  try {
    comp = block.getComponent("minecraft:inventory");
  } catch {
    comp = null;
  }
  if (!comp) {
    try {
      comp = block.getComponent("inventory");
    } catch {
      comp = null;
    }
  }
  if (!comp || !comp.container) return null;
  return comp.container;
}

function isChestBlock(typeId) {
  const n = bare(typeId);
  return n === "chest" || n === "trapped_chest";
}

function countItem(container, typeId) {
  let n = 0;
  let size = 0;
  try {
    size = container.size;
  } catch {
    return 0;
  }
  for (let i = 0; i < size; i++) {
    let it = null;
    try {
      it = container.getItem(i);
    } catch {
      continue;
    }
    if (it && sameItem(it.typeId, typeId)) n += it.amount || 0;
  }
  return n;
}

function addUpTo(container, typeId, n, cap) {
  if (n <= 0) return 0;
  const room = cap - countItem(container, typeId);
  if (room <= 0) return 0;
  const put = Math.min(n, room);
  try {
    const left = container.addItem(new ItemStack(typeId, put));
    if (!left) return put;
    const leftover = typeof left.amount === "number" ? left.amount : put;
    return Math.max(0, put - leftover);
  } catch (err) {
    console.warn("[dwarfhold] chest add:", err);
    return 0;
  }
}

function removeOne(container, typeId) {
  let size = 0;
  try {
    size = container.size;
  } catch {
    return false;
  }
  for (let i = 0; i < size; i++) {
    let it = null;
    try {
      it = container.getItem(i);
    } catch {
      continue;
    }
    if (!it || !sameItem(it.typeId, typeId) || !(it.amount > 0)) continue;
    try {
      if (it.amount <= 1) container.setItem(i, undefined);
      else container.setItem(i, new ItemStack(it.typeId, it.amount - 1));
      return true;
    } catch (err) {
      console.warn("[dwarfhold] chest take:", err);
      return false;
    }
  }
  return false;
}

function sameItem(typeId, want) {
  if (!typeId || !want) return false;
  if (typeId === want) return true;
  if (typeId === "minecraft:" + want) return true;
  if ("minecraft:" + typeId === want) return true;
  return false;
}

function removeUpTo(container, typeId, n) {
  let left = n;
  let removed = 0;
  while (left > 0) {
    if (!removeOne(container, typeId)) break;
    left -= 1;
    removed += 1;
  }
  return removed;
}

function craftInto(container, inputs, output, outN, outCap) {
  if (!container || outN <= 0) return false;
  for (let i = 0; i < inputs.length; i++) {
    if (countItem(container, inputs[i].id) < inputs[i].n) return false;
  }
  if (countItem(container, output) + outN > outCap) return false;
  const taken = [];
  for (let i = 0; i < inputs.length; i++) {
    const got = removeUpTo(container, inputs[i].id, inputs[i].n);
    taken.push({ id: inputs[i].id, n: got });
    if (got < inputs[i].n) {
      for (let k = 0; k < taken.length; k++) addUpTo(container, taken[k].id, taken[k].n, 1024);
      return false;
    }
  }
  const put = addUpTo(container, output, outN, outCap);
  if (put < outN) {
    removeUpTo(container, output, put);
    for (let i = 0; i < inputs.length; i++) addUpTo(container, inputs[i].id, inputs[i].n, 1024);
    return false;
  }
  return true;
}

function moveStack(fromC, toC, typeId, n, cap) {
  if (!fromC || !toC || n <= 0) return 0;
  const have = countItem(fromC, typeId);
  const room = cap - countItem(toC, typeId);
  const want = Math.min(n, have, room);
  if (want <= 0) return 0;
  const took = removeUpTo(fromC, typeId, want);
  if (took <= 0) return 0;
  const put = addUpTo(toC, typeId, took, cap);
  const back = took - put;
  if (back > 0) addUpTo(fromC, typeId, back, 1024);
  return put;
}

function moveExcess(fromC, toC, typeId, keep, cap) {
  const have = countItem(fromC, typeId);
  if (have <= keep) return 0;
  return moveStack(fromC, toC, typeId, have - keep, cap);
}

function deposit(dim, pos, container, typeId, n, cap) {
  if (!typeId || n <= 0) return;
  let put = 0;
  if (container) put = addUpTo(container, typeId, n, cap);
  const left = n - put;
  if (left > 0 && pos) dropItem(dim, pos, typeId, left);
}

function dropItem(dim, pos, typeId, n) {
  let left = n;
  const at = { x: pos.x + 0.5, y: pos.y + 1, z: pos.z + 0.5 };
  while (left > 0) {
    const put = Math.min(64, left);
    try {
      dim.spawnItem(new ItemStack(typeId, put), at);
    } catch (err) {
      console.warn("[dwarfhold] drop:", err);
      return;
    }
    left -= put;
  }
}

function rubblePayer(dim, hold) {
  const chests = hold.chests || {};
  function boxes() {
    const out = [];
    const mason = chestContainer(dim, chests.mason);
    const mine = chestContainer(dim, chests.mine);
    if (mason) out.push(mason);
    if (mine) out.push(mine);
    return out;
  }
  return {
    hasRubble: function () {
      const list = boxes();
      for (let i = 0; i < list.length; i++) {
        if (countItem(list[i], COBBLE) > 0 || countItem(list[i], COBBLED) > 0) return true;
      }
      return false;
    },
    takeRubble: function () {
      const list = boxes();
      for (let i = 0; i < list.length; i++) {
        if (removeOne(list[i], COBBLE) || removeOne(list[i], COBBLED)) return true;
      }
      return false;
    },
    hasRubbleN: function (n) {
      const need = n | 0;
      if (need <= 0) return true;
      const list = boxes();
      let have = 0;
      for (let i = 0; i < list.length; i++) {
        have += countItem(list[i], COBBLE);
        have += countItem(list[i], COBBLED);
        if (have >= need) return true;
      }
      return false;
    },
    takeRubbleN: function (n) {
      const need = n | 0;
      if (need <= 0) return true;
      const list = boxes();
      const kinds = [COBBLE, COBBLED];
      let have = 0;
      for (let i = 0; i < list.length; i++) {
        have += countItem(list[i], COBBLE);
        have += countItem(list[i], COBBLED);
      }
      if (have < need) return false;
      let left = need;
      const taken = [];
      for (let i = 0; i < list.length && left > 0; i++) {
        for (let k = 0; k < kinds.length && left > 0; k++) {
          const got = removeUpTo(list[i], kinds[k], left);
          if (got > 0) {
            taken.push({ box: list[i], id: kinds[k], n: got });
            left -= got;
          }
        }
      }
      if (left > 0) {
        for (let i = 0; i < taken.length; i++) addUpTo(taken[i].box, taken[i].id, taken[i].n, 1024);
        return false;
      }
      return true;
    },
    hasTorch: function () {
      const forge = chestContainer(dim, chests.forge);
      const mason = chestContainer(dim, chests.mason);
      if (mason && countItem(mason, TORCH) > 0) return true;
      if (forge && countItem(forge, TORCH) > 0) return true;
      return false;
    },
    takeTorch: function () {
      const mason = chestContainer(dim, chests.mason);
      const forge = chestContainer(dim, chests.forge);
      if (mason && removeOne(mason, TORCH)) return true;
      if (forge && removeOne(forge, TORCH)) return true;
      return false;
    },
  };
}

function sayNear(dim, pos, text, key, holdId) {
  if (!pos || !text) return;
  const now = Date.now();
  const id = (holdId || "hold") + ":" + (key || "say");
  if (now - (stockSaid.get(id) || 0) < 18000) return;
  stockSaid.set(id, now);
  const at = { x: (pos.x || 0) + 0.5, y: pos.y || 0, z: (pos.z || 0) + 0.5 };
  const players = playersNear(dim, at, 28);
  for (let i = 0; i < players.length; i++) {
    try {
      players[i].sendMessage(text);
    } catch {
      /* player already gone */
    }
  }
}

function tendYoung(dim, hold, adults) {
  const children = findChildren(dim, hold);
  let grew = false;
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (!grew && childReady(child) && growChild(dim, hold, child)) {
      grew = true;
      continue;
    }
    stepChild(dim, hold, child);
  }
  const now = Date.now();
  if (now - (breedAt.get(hold.id) || 0) < BREED_POLL_MS) return;
  breedAt.set(hold.id, now);
  tryBirth(dim, hold, adults.length, children.length - (grew ? 1 : 0));
}

function findChildren(dim, hold) {
  const anchors = holdAnchors(hold);
  const seen = new Set();
  const out = [];
  for (let a = 0; a < anchors.length; a++) {
    let list = [];
    try {
      list = dim.getEntities({ location: anchors[a], maxDistance: 96 });
    } catch {
      list = [];
    }
    for (const entity of list) {
      try {
        if (!entity || !entity.isValid || seen.has(entity.id)) continue;
        if (entity.typeId !== DWARF_CHILD_ID) continue;
        seen.add(entity.id);
        const hid = tagValue(entity, HID);
        if (hid && hid !== hold.id) continue;
        if (!hid) {
          try {
            entity.addTag(HID + hold.id);
            entity.addTag(CHILD_TAG);
          } catch {
            /* still tend them */
          }
          if (!readBorn(entity)) stampBorn(entity, Date.now());
        }
        out.push(entity);
      } catch {
        /* skip one child */
      }
    }
  }
  return out;
}

function readBorn(entity) {
  try {
    const n = entity.getDynamicProperty(BORN_PROP);
    if (typeof n === "number" && n > 0) return n;
  } catch {
    /* property missing on this build */
  }
  const raw = Number(tagValue(entity, BORN_TAG));
  return raw > 0 ? raw : 0;
}

function stampBorn(entity, when) {
  let stuck = false;
  try {
    entity.setDynamicProperty(BORN_PROP, when);
    const back = entity.getDynamicProperty(BORN_PROP);
    stuck = typeof back === "number" && back > 0;
  } catch {
    stuck = false;
  }
  if (stuck) return;
  try {
    if (!tagValue(entity, BORN_TAG)) entity.addTag(BORN_TAG + when);
  } catch {
    /* age will stamp again next pulse */
  }
}

function childReady(entity) {
  const born = readBorn(entity);
  if (!born) {
    stampBorn(entity, Date.now());
    return false;
  }
  return Date.now() - born >= GROW_MS;
}

function scarcestRole(dim, hold) {
  const counts = new Map();
  for (let i = 0; i < SCARCE_ROLES.length; i++) counts.set(SCARCE_ROLES[i], 0);
  const split = splitTagged(dim, hold);
  for (let i = 0; i < split.dwarves.length; i++) {
    const role = roleOf(split.dwarves[i]);
    if (counts.has(role)) counts.set(role, counts.get(role) + 1);
  }
  let best = SCARCE_ROLES[0];
  let bestN = counts.get(best);
  for (let i = 1; i < SCARCE_ROLES.length; i++) {
    const role = SCARCE_ROLES[i];
    const n = counts.get(role);
    if (n < bestN) {
      best = role;
      bestN = n;
    }
  }
  return best;
}

function growChild(dim, hold, child) {
  if (hasTag(child, "dwarfhold:growing")) {
    try {
      child.remove();
    } catch {
      /* retry next pulse */
    }
    childPaths.delete(child.id);
    return true;
  }
  const role = scarcestRole(dim, hold);
  const slot = rosterSlot(role);
  if (slot < 0) return false;
  const primaryFree = slotFree(hold, slot, dim);
  const crewRoom = crewUsed(dim, hold).size < CREW_CAP;
  if (!primaryFree && !crewRoom) return false;
  const member = ROSTER[slot];
  try {
    child.addTag("dwarfhold:growing");
  } catch {
    /* the remove still guards a second adult */
  }
  try {
    const loc = child.location;
    dim.spawnEntity(member.typeId, { x: loc.x, y: loc.y, z: loc.z });
  } catch (err) {
    console.warn("[dwarfhold] grow spawn:", err);
    try {
      child.removeTag("dwarfhold:growing");
    } catch {
      /* tag may not have landed */
    }
    return false;
  }
  try {
    child.remove();
  } catch (err) {
    console.warn("[dwarfhold] grow remove:", err);
  }
  childPaths.delete(child.id);
  const title = member.title || role;
  const at = waypoint(hold, "hall") || waypoint(hold, "mess") || { x: hold.x, y: hold.y, z: hold.z };
  sayNear(
    dim,
    at,
    "A child of the hold has taken up the " + title + " craft.",
    "grown",
    hold.id
  );
  return true;
}

function tryBirth(dim, hold, adultCount, childCount) {
  if (adultCount >= ROSTER.length + CREW_CAP) return;
  if (childCount >= CHILD_CAP) return;
  const now = Date.now();
  const prev = Math.max(hold.lastBirth || 0, birthAt.get(hold.id) || 0);
  if (prev && now - prev < BIRTH_GAP_MS) return;
  const messPos = hold.chests && hold.chests.mess;
  const mess = chestContainer(dim, messPos);
  if (!mess || countItem(mess, BREAD) < 4) return;
  const spot = waypoint(hold, "mess") || waypoint(hold, "hall");
  if (!spot || !blockAt(dim, spot.x, spot.y, spot.z)) return;
  let child = null;
  try {
    child = dim.spawnEntity(DWARF_CHILD_ID, {
      x: spot.x + 0.5,
      y: spot.y,
      z: spot.z + 0.5,
    });
  } catch (err) {
    console.warn("[dwarfhold] birth spawn:", err);
    return;
  }
  try {
    child.addTag(HID + hold.id);
    child.addTag(CHILD_TAG);
    child.nameTag = "§6Hold-child§r";
    stampBorn(child, now);
  } catch (err) {
    console.warn("[dwarfhold] birth tag:", err);
    try {
      child.remove();
    } catch {
      /* already gone */
    }
    return;
  }
  const paid = removeUpTo(mess, BREAD, 2);
  if (paid < 2) {
    if (paid > 0) addUpTo(mess, BREAD, paid, 64);
    try {
      child.remove();
    } catch {
      /* already gone */
    }
    return;
  }
  birthAt.set(hold.id, now);
  hold.lastBirth = now;
  noteBirth(hold.id);
  sayNear(
    dim,
    spot,
    "A child is born under the ridge. In time they will take up a craft.",
    "birth",
    hold.id
  );
  console.warn(`[dwarfhold] child born in ${hold.id}`);
}

function stepChild(dim, hold, entity) {
  if (!entity.isValid) return;
  const g = graph(hold);
  const goal = g.byId.get("mess") || g.byId.get("hall");
  if (!goal) return;
  let st = childPaths.get(entity.id);
  if (!st) {
    st = { hopId: "", lastNodeId: "", anchor: null };
    childPaths.set(entity.id, st);
  }
  const loc = entity.location;
  let node = nearestWp(g, loc, true);
  if (!node && st.lastNodeId) node = g.byId.get(st.lastNodeId) || null;
  if (!node) node = nearestWp(g, loc, false);
  if (!node) return;
  st.lastNodeId = node.id;
  const path = pathPoints(g, node.id, goal.id);
  let nextWp = pickForwardPoint(loc, path, goal) || goal;
  const nextId = nextWp.id || goal.id;
  nextWp = clampStand(dim, loc, nextWp);
  if (!nextWp) return;
  if (nextId !== st.hopId) {
    st.hopId = nextId;
    st.anchor = null;
  }
  let moved = loc;
  const hopDist = xz(moved, nextWp);
  if (hopDist > 1.6) {
    const dest = rescueStep(dim, moved, nextWp);
    if (dest) {
      try {
        teleport(entity, dest);
      } catch (err) {
        console.warn("[dwarfhold] child step:", err);
      }
      try {
        moved = entity.location;
      } catch {
        moved = dest;
      }
    }
  }
  const walking = xz(moved, nextWp) > 1.8 ? 1 : 0;
  setProp(entity, "dwarfhold:walking", walking);
  setProp(entity, "dwarfhold:act", 0);
}

function adoptNearby(dim, hold) {
  const anchors = holdAnchors(hold);
  const seen = new Set();
  for (let a = 0; a < anchors.length; a++) {
    let list = [];
    try {
      list = dim.getEntities({ location: anchors[a], maxDistance: 96 });
    } catch {
      list = [];
    }
    for (const entity of list) {
      try {
        if (!entity || !entity.isValid || seen.has(entity.id)) continue;
        seen.add(entity.id);
        if (!isDwarfNpc(entity.typeId)) continue;
        if (tagValue(entity, HID)) continue;
        onDwarfSpawn(entity);
      } catch {
        /* skip one entity */
      }
    }
  }
}

function crewIndex(entity) {
  const raw = tagValue(entity, CREW_IX);
  if (!raw) return -1;
  const n = Number(raw);
  if (n >= 0 && n < CREW_CAP) return n;
  return -1;
}

function crewUsed(dim, hold) {
  const used = new Set();
  for (const [id, st] of tracked) {
    if (st.holdId === hold.id && st.slot >= 100 && live(id)) used.add(st.slot - 100);
  }
  try {
    const list = queryByTag(dim, HID + hold.id, holdOrigin(hold), 176);
    for (let i = 0; i < list.length; i++) {
      const n = crewIndex(list[i]);
      if (n >= 0) used.add(n);
    }
  } catch {
    /* tracked set still applies */
  }
  return used;
}

function stripJoinTags(entity) {
  const tags = tagsOf(entity);
  for (let i = 0; i < tags.length; i++) {
    const tag = tags[i];
    if (
      tag.indexOf(HID) === 0 ||
      tag.indexOf(ROLE) === 0 ||
      tag === CREW_TAG ||
      tag.indexOf(CREW_IX) === 0
    ) {
      try {
        entity.removeTag(tag);
      } catch {
        /* already clear */
      }
    }
  }
}

function puff(dim, pos, particle, sound) {
  const at = { x: pos.x + 0.5, y: pos.y + 1.05, z: pos.z + 0.5 };
  try {
    dim.spawnParticle(particle, at);
  } catch {
    /* particle missing */
  }
  try {
    dim.playSound(sound, at);
  } catch {
    /* sound missing */
  }
}

function markerReady(dim, hold, entity, st, hopWp) {
  if (!st || st.slot >= 100) return null;
  if (st.markerId) {
    const found = live(st.markerId);
    if (found) return found;
    // Id is set but missing. Respawn only if this hop's chunk is loaded,
    // so an unloaded marker is not duplicated.
    const hereKey = (hopWp.id || "hop") + "@" + hopWp.x + "," + hopWp.y + "," + hopWp.z;
    const placedHere = !st.markerAt || st.markerAt === hereKey || st.markerAt === hopWp.id;
    if (!placedHere || !blockAt(dim, hopWp.x, hopWp.y, hopWp.z)) return null;
    st.markerId = "";
  }
  try {
    const marker = dim.spawnEntity(PATH_MARKER_ID, {
      x: hopWp.x + 0.5,
      y: hopWp.y,
      z: hopWp.z + 0.5,
    });
    marker.addTag(SLOT + st.slot);
    marker.addTag(HID + hold.id);
    try {
      marker.triggerEvent("dwarfhold:as_slot_" + st.slot);
    } catch (err) {
      console.warn("[dwarfhold] marker event:", err);
    }
    try {
      entity.triggerEvent("dwarfhold:follow_" + st.slot);
    } catch (err) {
      console.warn("[dwarfhold] follow event:", err);
    }
    st.markerId = marker.id;
    st.markerAt = (hopWp.id || "hop") + "@" + hopWp.x + "," + hopWp.y + "," + hopWp.z;
    return marker;
  } catch (err) {
    console.warn("[dwarfhold] marker spawn:", err);
    return null;
  }
}

function teleport(entity, loc) {
  try {
    entity.teleport(loc, { keepVelocity: false });
  } catch {
    entity.teleport(loc);
  }
}

function teleportFacing(entity, loc, yaw) {
  try {
    entity.teleport(loc, { keepVelocity: false, rotation: { x: 0, y: yaw } });
    return;
  } catch (err) {
    console.warn("[dwarfhold] turn:", err);
  }
  teleport(entity, loc);
}

function xzBed(loc, bed) {
  return Math.hypot(loc.x - (bed.x + 0.5), loc.z - (bed.z + 0.5));
}

function bedFor(hold, sleepId) {
  if (!sleepId) return null;
  const saved = hold.beds && hold.beds[sleepId];
  if (saved && saved.x != null) return saved;
  const key = hold.id + ":" + (hold.axis || "pz") + ":" + hold.x + ":" + hold.y + ":" + hold.z;
  let beds = bedPlans.get(key);
  if (!beds) {
    try {
      beds = planHold({ x: hold.x, y: hold.y, z: hold.z }, hold.axis || "pz").beds || {};
    } catch (err) {
      console.warn("[dwarfhold] beds:", err);
      beds = {};
    }
    bedPlans.set(key, beds);
  }
  return beds[sleepId] || null;
}

function markBed(dim, hold, bed, occupied) {
  const head = bedHead(hold.axis || "pz");
  const bit = occupied ? "true" : "false";
  const y = bed.y;
  const dir = head.direction;
  try {
    dim.runCommand(
      `setblock ${bed.x} ${y} ${bed.z} bed ["direction"=${dir},"head_piece_bit"=false,"occupied_bit"=${bit}]`
    );
    dim.runCommand(
      `setblock ${bed.x + head.x} ${y} ${bed.z + head.z} bed ["direction"=${dir},"head_piece_bit"=true,"occupied_bit"=${bit}]`
    );
  } catch (err) {
    console.warn("[dwarfhold] bed:", err);
  }
}

function wakeHold(dim, hold, phase) {
  if (!hold) return;
  if (phase === "night") {
    wokeHolds.delete(hold.id);
    return;
  }
  if (wokeHolds.has(hold.id)) return;
  wokeHolds.add(hold.id);
  const rooms = ["q0", "q1", "q2", "q3", "q4", "q5", "q6", "q7"];
  for (let i = 0; i < rooms.length; i++) {
    const bed = bedFor(hold, rooms[i]);
    if (bed) markBed(dim, hold, bed, false);
  }
}

function bedApproach(dim, bed, roomWp) {
  const dx = roomWp.x - bed.x;
  const dz = roomWp.z - bed.z;
  const sx = dx === 0 ? 0 : dx > 0 ? 1 : -1;
  const sz = dz === 0 ? 0 : dz > 0 ? 1 : -1;
  const spots = [
    { x: bed.x + sx, y: bed.y, z: bed.z },
    { x: bed.x, y: bed.y, z: bed.z + sz },
    { x: roomWp.x, y: roomWp.y, z: roomWp.z },
  ];
  for (let i = 0; i < spots.length; i++) {
    const spot = spots[i];
    if (canStand(dim, spot.x + 0.5, spot.y, spot.z + 0.5)) {
      return { id: "bedside", x: spot.x, y: spot.y, z: spot.z };
    }
  }
  return { id: "bedside", x: roomWp.x, y: roomWp.y, z: roomWp.z };
}

function settleSleeper(dim, hold, entity, st, loc, sleepId, roomWp, crew) {
  const bed = bedFor(hold, sleepId);
  if (!bed) return false;
  const dist = xzBed(loc, bed);
  const inRoom = near(loc, roomWp, 3.2) && dist <= 3.6;
  if (!st.asleep && dist > 1.7 && !inRoom) return false;
  const head = bedHead(hold.axis || "pz");
  let ox = 0;
  let oz = 0;
  if (crew) {
    const side = ((st.slot || 100) - 100) % 3 - 1;
    if (head.z !== 0) ox = side * 0.65;
    else oz = side * 0.65;
  }
  const dest = { x: bed.x + 0.5 + ox, y: bed.y + 0.56, z: bed.z + 0.5 + oz };
  const drifted =
    Math.hypot(loc.x - dest.x, loc.z - dest.z) > 0.35 || Math.abs(loc.y - dest.y) > 0.45;
  if (!st.asleep || drifted) teleportFacing(entity, dest, head.yaw);
  st.asleep = true;
  if (!crew && st.markerId) {
    const marker = live(st.markerId);
    if (marker) teleport(marker, dest);
    st.markerAt = "asleep";
  }
  if (!st.bedMarked) {
    markBed(dim, hold, bed, true);
    st.bedMarked = true;
  }
  return true;
}

/**
 * Keep the path marker on ground. A cave between the dwarf and the hop
 * stops the marker at the lip instead of pulling them off it.
 */
function clampStand(dim, loc, hop) {
  if (!hop) return hop;
  const destX = hop.x + 0.5;
  const destZ = hop.z + 0.5;
  const destY = hop.y;
  const dx = destX - loc.x;
  const dz = destZ - loc.z;
  const dist = Math.hypot(dx, dz);
  if (dist <= 0.4) return hop;
  const steps = Math.max(1, Math.ceil(dist));
  let safe = null;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const x = loc.x + dx * t;
    const z = loc.z + dz * t;
    const yLine = loc.y + (destY - loc.y) * t;
    const ys = [Math.floor(yLine), Math.floor(loc.y), Math.floor(destY), Math.floor(loc.y) - 1];
    let stoodY = 0;
    let stood = false;
    for (let k = 0; k < ys.length; k++) {
      if (canStand(dim, x, ys[k], z)) {
        stood = true;
        stoodY = ys[k];
        break;
      }
    }
    if (!stood) break;
    safe = { x: Math.floor(x), y: stoodY, z: Math.floor(z) };
  }
  if (!safe) {
    return {
      id: hop.id,
      x: Math.floor(loc.x),
      y: Math.floor(loc.y),
      z: Math.floor(loc.z),
      clamped: true,
    };
  }
  if (safe.x === Math.floor(destX) && safe.z === Math.floor(destZ)) return hop;
  return { id: hop.id, x: safe.x, y: safe.y, z: safe.z, clamped: true };
}

/**
 * When a hop would cross a hole, walk toward a path torch that is closer
 * to the mine face than the dwarf is. Only called after a clamp.
 */
function nearestPathTorch(dim, loc, goal) {
  if (!loc || !goal) return null;
  const gx = goal.x + 0.5;
  const gz = goal.z + 0.5;
  const here = Math.hypot(loc.x - gx, loc.z - gz);
  const fx = Math.floor(loc.x);
  const fy = Math.floor(loc.y);
  const fz = Math.floor(loc.z);
  let best = null;
  let bestD = Infinity;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -4; dx <= 4; dx++) {
      for (let dz = -4; dz <= 4; dz++) {
        if (dx * dx + dz * dz > 18) continue;
        const block = blockAt(dim, fx + dx, fy + dy, fz + dz);
        if (!block || bare(block.typeId) !== "path_torch") continue;
        const lampGoal = Math.hypot(fx + dx + 0.5 - gx, fz + dz + 0.5 - gz);
        if (lampGoal >= here - 0.25) continue;
        const d = Math.hypot(loc.x - (fx + dx + 0.5), loc.z - (fz + dz + 0.5));
        if (d >= bestD) continue;
        bestD = d;
        best = { id: "lamp", x: fx + dx, y: fy + dy, z: fz + dz };
      }
    }
  }
  return best;
}

function splitTagged(dim, hold) {
  const origin = holdOrigin(hold);
  const tagged = queryByTag(dim, HID + hold.id, origin, 176);
  const dwarves = [];
  const markers = [];
  for (let i = 0; i < tagged.length; i++) {
    const e = tagged[i];
    try {
      if (e.typeId === PATH_MARKER_ID) markers.push(e);
      else if (isDwarfNpc(e.typeId)) dwarves.push(e);
    } catch {
      /* invalid */
    }
  }
  return { dwarves: dwarves, markers: markers };
}

function queryByTag(dim, tag, loc, maxDist) {
  let raw = null;
  let queried = false;
  try {
    raw = dim.getEntities({ tags: [tag], location: loc, maxDistance: maxDist });
    queried = true;
  } catch {
    raw = null;
  }
  if (!queried) {
    raw = dim.getEntities({ location: loc, maxDistance: maxDist });
  }
  if (!raw) raw = [];
  const out = [];
  for (const e of raw) {
    try {
      if (!e || !e.isValid) continue;
      if (!hasTag(e, tag)) continue;
      const p = e.location;
      const d = Math.hypot(p.x - loc.x, p.y - loc.y, p.z - loc.z);
      if (d > maxDist) continue;
      out.push(e);
    } catch {
      /* skip unloaded */
    }
  }
  return out;
}

function slotFree(hold, slot, dim) {
  const role = ROSTER[slot].role;
  for (const [id, st] of tracked) {
    if (st.holdId === hold.id && st.slot === slot && st.slot < 100 && live(id)) return false;
  }
  try {
    const list = queryByTag(dim, HID + hold.id, holdOrigin(hold), 176);
    for (let i = 0; i < list.length; i++) {
      if (!isDwarfNpc(list[i].typeId)) continue;
      if (crewIndex(list[i]) >= 0) continue;
      if (roleOf(list[i]) === role) return false;
    }
  } catch {
    /* map check already passed */
  }
  return true;
}

function nearestReadyHold(loc, maxDist) {
  let holds = [];
  try {
    const raw = listHolds();
    holds = Array.isArray(raw) ? raw : [];
  } catch {
    return null;
  }
  let best = null;
  let bestD = maxDist;
  for (let i = 0; i < holds.length; i++) {
    const hold = holds[i];
    if (!hold || hold.phase !== "ready") continue;
    const d = distToHold(loc, hold);
    if (d <= bestD) {
      best = hold;
      bestD = d;
    }
  }
  return best;
}

function distToHold(loc, hold) {
  const pts = holdAnchors(hold);
  let best = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const d = Math.hypot(loc.x - p.x, loc.y - p.y, loc.z - p.z);
    if (d < best) best = d;
  }
  return best;
}

function holdAnchors(hold) {
  const pts = [holdOrigin(hold)];
  const hall = waypoint(hold, "hall");
  const mine = waypoint(hold, "mine");
  if (hall) pts.push({ x: hall.x + 0.5, y: hall.y, z: hall.z + 0.5 });
  if (mine) pts.push({ x: mine.x + 0.5, y: mine.y, z: mine.z + 0.5 });
  return pts;
}

function holdOrigin(hold) {
  const gate = waypoint(hold, "gate");
  if (gate) return { x: gate.x + 0.5, y: gate.y, z: gate.z + 0.5 };
  return { x: (hold.x || 0) + 0.5, y: hold.y || 0, z: (hold.z || 0) + 0.5 };
}

function recall(entity, holdId, role, slot, markerId) {
  let st = tracked.get(entity.id);
  if (!st) {
    st = {
      slot: slot,
      holdId: holdId,
      role: role,
      markerId: markerId || "",
      hopId: "",
      markerAt: "",
      lastNodeId: "",
      anchor: null,
      jobAt: 0,
      delveN: 0,
      patrolIx: 0,
      patrolAt: 0,
    };
    tracked.set(entity.id, st);
    return st;
  }
  st.slot = slot;
  st.holdId = holdId;
  st.role = role;
  if (markerId) st.markerId = markerId;
  return st;
}

function watchRemovals() {
  try {
    const ev = world.afterEvents && world.afterEvents.entityRemove;
    if (!ev || !ev.subscribe) return;
    ev.subscribe((event) => {
      try {
        const id = event.removedEntityId;
        if (!id) return;
        childPaths.delete(id);
        const st = tracked.get(id);
        if (st) {
          tracked.delete(id);
          const marker = live(st.markerId);
          if (marker) {
            try {
              marker.remove();
            } catch {
              /* marker already gone */
            }
          }
          return;
        }
        for (const s of tracked.values()) {
          if (s.markerId === id) s.markerId = "";
        }
      } catch (err) {
        console.warn("[dwarfhold] entityRemove:", err);
      }
    });
  } catch (err) {
    console.warn("[dwarfhold] entityRemove wire:", err);
  }
}

function playersNear(dim, loc, max) {
  let list = [];
  try {
    list = dim.getPlayers({ location: loc, maxDistance: max });
  } catch {
    try {
      list = dim.getPlayers();
    } catch {
      return [];
    }
  }
  const out = [];
  for (const p of list || []) {
    try {
      if (!p || !p.isValid) continue;
      const pl = p.location;
      if (Math.hypot(pl.x - loc.x, pl.y - loc.y, pl.z - loc.z) <= max) out.push(p);
    } catch {
      /* skip */
    }
  }
  return out;
}

function ensureBoard() {
  if (boardReady) return;
  try {
    let obj = world.scoreboard.getObjective(SCOREBOARD_ID);
    if (!obj) obj = world.scoreboard.addObjective(SCOREBOARD_ID, "Stoneward");
    try {
      world.scoreboard.setObjectiveAtDisplaySlot(DisplaySlotId.Sidebar, { objective: obj });
    } catch (err) {
      console.warn("[dwarfhold] sidebar:", err);
    }
    for (let i = 0; i < SCORE_NAMES.length; i++) {
      const name = SCORE_NAMES[i];
      let cur;
      try {
        cur = obj.getScore(name);
      } catch {
        cur = undefined;
      }
      if (cur == null) {
        try {
          obj.setScore(name, 0);
        } catch (err) {
          if (!scoreLogged) {
            scoreLogged = true;
            console.warn("[dwarfhold] setScore:", err);
          }
        }
      }
    }
    boardReady = true;
  } catch (err) {
    if (!boardLogged) {
      boardLogged = true;
      console.warn("[dwarfhold] scoreboard:", err);
    }
  }
}

function setScores(ore, ingots, bread, kin) {
  try {
    let obj = world.scoreboard.getObjective(SCOREBOARD_ID);
    if (!obj) obj = world.scoreboard.addObjective(SCOREBOARD_ID, "Stoneward");
    const pairs = [
      ["Ore", ore],
      ["Ingots", ingots],
      ["Bread", bread],
      ["Kin", kin],
    ];
    for (let i = 0; i < pairs.length; i++) {
      try {
        obj.setScore(pairs[i][0], pairs[i][1] | 0);
      } catch (err) {
        if (!scoreLogged) {
          scoreLogged = true;
          console.warn("[dwarfhold] setScore:", err);
        }
      }
    }
  } catch (err) {
    if (!scoreLogged) {
      scoreLogged = true;
      console.warn("[dwarfhold] scoreboard:", err);
    }
  }
}

function setProp(entity, id, value) {
  try {
    entity.setProperty(id, value);
  } catch (err) {
    if (!propLogged) {
      propLogged = true;
      console.warn("[dwarfhold] setProperty:", err);
    }
  }
}

function overworld() {
  try {
    return world.getDimension("overworld");
  } catch (err) {
    console.warn("[dwarfhold] overworld:", err);
    return null;
  }
}

function live(id) {
  if (!id) return null;
  try {
    const e = world.getEntity(id);
    if (e && e.isValid) return e;
  } catch {
    /* unloaded or gone */
  }
  return null;
}

function safeLoc(entity, fallback) {
  try {
    const l = entity.location;
    if (l && typeof l.x === "number") return l;
  } catch {
    /* unloaded */
  }
  return fallback;
}

function gameTick() {
  try {
    if (typeof system.currentTick === "number") return system.currentTick;
  } catch {
    /* fallback counter */
  }
  return fallbackTick;
}

function rosterSlot(role) {
  for (let i = 0; i < ROSTER.length; i++) {
    if (ROSTER[i].role === role) return i;
  }
  return -1;
}

function roleFromType(typeId) {
  for (let i = 0; i < ROSTER.length; i++) {
    if (ROSTER[i].typeId === typeId) return ROSTER[i].role;
  }
  return "";
}

function roleOf(entity) {
  const tagged = tagValue(entity, ROLE);
  if (tagged && ROLE_GOALS[tagged]) return tagged;
  return roleFromType(entity.typeId);
}

function slotFromTags(entity) {
  const raw = tagValue(entity, SLOT);
  if (!raw) return -1;
  const n = Number(raw);
  if (n >= 0 && n < ROSTER.length) return n;
  return -1;
}

function tagValue(entity, prefix) {
  const tags = tagsOf(entity);
  for (let i = 0; i < tags.length; i++) {
    if (tags[i].indexOf(prefix) === 0) return tags[i].slice(prefix.length);
  }
  return "";
}

function hasTag(entity, tag) {
  try {
    if (typeof entity.hasTag === "function" && entity.hasTag(tag)) return true;
  } catch {
    /* fall through */
  }
  const tags = tagsOf(entity);
  for (let i = 0; i < tags.length; i++) {
    if (tags[i] === tag) return true;
  }
  return false;
}

function tagsOf(entity) {
  try {
    const tags = entity.getTags();
    return Array.isArray(tags) ? tags : [];
  } catch {
    return [];
  }
}

function bare(typeId) {
  if (!typeId) return "";
  const i = typeId.indexOf(":");
  return i >= 0 ? typeId.slice(i + 1) : typeId;
}
