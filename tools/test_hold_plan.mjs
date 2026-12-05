/**
 * Offline check for the Stoneward hold plan. No Minecraft.
 */
import { planHold, toWorld } from "../behavior_packs/dwarfhold_bp/scripts/hold_plan.js";
import { WAYPOINTS, LINKS } from "../behavior_packs/dwarfhold_bp/scripts/constants.js";

const failures = [];

function fail(msg) {
  failures.push(msg);
}

function eqPos(a, b) {
  return a.x === b.x && a.y === b.y && a.z === b.z;
}

function checkToWorld() {
  const o = { x: 100, y: 50, z: 200 };
  const cases = [
    ["pz", { x: 102, y: 51, z: 203 }],
    ["nz", { x: 98, y: 51, z: 197 }],
    ["px", { x: 103, y: 51, z: 198 }],
    ["nx", { x: 97, y: 51, z: 202 }],
  ];
  for (const [axis, expect] of cases) {
    const got = toWorld(o, axis, 2, 3, 1);
    if (!eqPos(got, expect)) fail(`toWorld ${axis} got ${got.x},${got.y},${got.z}`);
  }
}

function wpMap() {
  const map = new Map();
  for (const wp of WAYPOINTS) map.set(wp.id, wp);
  return map;
}

function walkLink(a, b) {
  const du = b.u - a.u;
  const dv = b.v - a.v;
  const ddy = b.dy - a.dy;
  const steps = Math.max(Math.abs(du), Math.abs(dv));
  const cells = [];
  for (let i = 0; i <= steps; i++) {
    cells.push({
      u: a.u + Math.round((du * i) / steps),
      v: a.v + Math.round((dv * i) / steps),
      dy: a.dy + Math.round((ddy * i) / steps),
    });
  }
  return cells;
}

function pathCenters() {
  const byId = wpMap();
  const set = new Set();
  for (const [aId, bId] of LINKS) {
    const a = byId.get(aId);
    const b = byId.get(bId);
    if (a.u !== b.u && a.v !== b.v) fail(`link ${aId}-${bId} is diagonal`);
    for (const c of walkLink(a, b)) set.add(`${c.u},${c.v},${c.dy}`);
  }
  return set;
}

function graphBfs() {
  const adj = new Map();
  for (const wp of WAYPOINTS) adj.set(wp.id, []);
  for (const [a, b] of LINKS) {
    if (!adj.has(a) || !adj.has(b)) {
      fail(`link ${a}-${b} names an unknown waypoint`);
      continue;
    }
    adj.get(a).push(b);
    adj.get(b).push(a);
  }
  const seen = new Set();
  const queue = ["porch"];
  seen.add("porch");
  while (queue.length) {
    const id = queue.shift();
    for (const next of adj.get(id) || []) {
      if (seen.has(next)) continue;
      seen.add(next);
      queue.push(next);
    }
  }
  for (const wp of WAYPOINTS) {
    if (!seen.has(wp.id)) fail(`BFS from porch missed ${wp.id}`);
  }
}

function key(x, y, z) {
  return `${x},${y},${z}`;
}

function volume(op) {
  return (
    (Math.abs(op.x2 - op.x1) + 1) *
    (Math.abs(op.y2 - op.y1) + 1) *
    (Math.abs(op.z2 - op.z1) + 1)
  );
}

function headDelta(axis) {
  if (axis === "pz") return { x: 0, z: 1 };
  if (axis === "nz") return { x: 0, z: -1 };
  if (axis === "px") return { x: 1, z: 0 };
  if (axis === "nx") return { x: -1, z: 0 };
  return { x: 0, z: 0 };
}

function simulate(origin, axis) {
  const plan = planHold(origin, axis);
  if (!plan || !Array.isArray(plan.ops)) {
    fail(`planHold ${axis} returned no ops`);
    return null;
  }
  if (plan.ops.length >= 900) fail(`${axis} ops length ${plan.ops.length} >= 900`);
  const map = new Map();
  for (const op of plan.ops) {
    if (op.type === "fill") {
      const vol = volume(op);
      if (vol > 32768) fail(`${axis} fill volume ${vol}`);
      if (typeof op.block === "string" && op.block.includes(":")) {
        fail(`${axis} namespaced block ${op.block}`);
      }
      const x1 = Math.min(op.x1, op.x2);
      const x2 = Math.max(op.x1, op.x2);
      const y1 = Math.min(op.y1, op.y2);
      const y2 = Math.max(op.y1, op.y2);
      const z1 = Math.min(op.z1, op.z2);
      const z2 = Math.max(op.z1, op.z2);
      for (let x = x1; x <= x2; x++) {
        for (let y = y1; y <= y2; y++) {
          for (let z = z1; z <= z2; z++) map.set(key(x, y, z), op.block);
        }
      }
    } else if (op.type === "set") {
      if (typeof op.block === "string" && op.block.includes(":")) {
        fail(`${axis} namespaced block ${op.block}`);
      }
      map.set(key(op.x, op.y, op.z), op.block);
    } else if (op.type === "bed") {
      map.set(key(op.x, op.y, op.z), "bed");
      const d = headDelta(op.axis || axis);
      map.set(key(op.x + d.x, op.y, op.z + d.z), "bed");
    } else if (op.type === "sign") {
      map.set(key(op.x, op.y, op.z), "standing_sign");
    } else {
      fail(`${axis} unknown op ${op.type}`);
    }
  }
  return { plan, map };
}

function floodReaches(map, start, goals) {
  const startKey = key(start.x, start.y, start.z);
  if (map.get(startKey) !== "air") return new Set();
  const seen = new Set([startKey]);
  const queue = [start];
  let qi = 0;
  while (qi < queue.length) {
    const p = queue[qi++];
    const next = [
      { x: p.x + 1, y: p.y, z: p.z },
      { x: p.x - 1, y: p.y, z: p.z },
      { x: p.x, y: p.y + 1, z: p.z },
      { x: p.x, y: p.y - 1, z: p.z },
      { x: p.x, y: p.y, z: p.z + 1 },
      { x: p.x, y: p.y, z: p.z - 1 },
    ];
    for (const n of next) {
      const k = key(n.x, n.y, n.z);
      if (seen.has(k)) continue;
      if (map.get(k) !== "air") continue;
      seen.add(k);
      queue.push(n);
    }
  }
  return seen;
}

function checkPlan(origin, axis, centers) {
  const sim = simulate(origin, axis);
  if (!sim) return;
  const { plan, map } = sim;
  const byPlan = new Map(plan.waypoints.map((wp) => [wp.id, wp]));
  if (byPlan.size !== WAYPOINTS.length) {
    fail(`${axis} waypoint count ${byPlan.size}`);
  }
  for (const wp of WAYPOINTS) {
    const got = byPlan.get(wp.id);
    if (!got) {
      fail(`${axis} missing waypoint ${wp.id}`);
      continue;
    }
    const feet = toWorld(origin, axis, wp.u, wp.v, wp.dy + 1);
    if (got.x !== feet.x || got.y !== feet.y || got.z !== feet.z) {
      fail(`${axis} ${wp.id} feet ${got.x},${got.y},${got.z} != ${feet.x},${feet.y},${feet.z}`);
    }
    const at = map.get(key(got.x, got.y, got.z));
    const under = map.get(key(got.x, got.y - 1, got.z));
    if (at !== "air") fail(`${axis} ${wp.id} feet is ${at || "missing"} not air`);
    if (!under || under === "air") fail(`${axis} ${wp.id} floor under feet is ${under || "missing"}`);
  }
  const expectLinks = new Map();
  for (const wp of WAYPOINTS) expectLinks.set(wp.id, new Set());
  for (const [a, b] of LINKS) {
    expectLinks.get(a).add(b);
    expectLinks.get(b).add(a);
  }
  for (const wp of plan.waypoints) {
    const got = new Set(wp.links || []);
    const expect = expectLinks.get(wp.id) || new Set();
    if (got.size !== expect.size) fail(`${axis} ${wp.id} link count`);
    for (const id of expect) {
      if (!got.has(id)) fail(`${axis} ${wp.id} missing link ${id}`);
    }
  }
  const door = toWorld(origin, axis, 0, -12, 1);
  if (map.get(key(door.x, door.y, door.z)) !== "air") {
    fail(`${axis} gate stoop at v=-12 is ${map.get(key(door.x, door.y, door.z)) || "missing"} not air`);
  }
  for (const u of [-3, 0, 3]) {
    for (const v of [-12, -8, -7]) {
      const cell = toWorld(origin, axis, u, v, 1);
      const got = map.get(key(cell.x, cell.y, cell.z));
      if (got !== "air") fail(`${axis} gate opening u=${u} v=${v} is ${got || "missing"} not air`);
    }
  }
  const jamb = toWorld(origin, axis, 4, -7, 1);
  if (map.get(key(jamb.x, jamb.y, jamb.z)) === "air") {
    fail(`${axis} gate jamb was carved away`);
  }
  const fromDoor = floodReaches(map, door, null);
  const porch = byPlan.get("porch");
  const hallWp = byPlan.get("hall");
  if (!fromDoor.has(key(porch.x, porch.y, porch.z))) fail(`${axis} door air does not reach the porch`);
  if (hallWp && !fromDoor.has(key(hallWp.x, hallWp.y, hallWp.z))) {
    fail(`${axis} door air does not reach the hall`);
  }
  const seen = floodReaches(map, porch, null);
  for (const id of ["mine", "forge", "hall", "q0", "q4", "store", "mason", "mess", "shrine"]) {
    const wp = byPlan.get(id);
    if (!wp) continue;
    if (!seen.has(key(wp.x, wp.y, wp.z))) fail(`${axis} air flood did not reach ${id}`);
  }
  if (axis === "pz" && origin.x === 0 && origin.y === 0 && origin.z === 0) {
    const lava = [];
    for (const [k, block] of map) {
      if (block === "lava") lava.push(k);
    }
    if (lava.length < 2) fail(`expected a lava pit, found ${lava.length}`);
    for (const k of lava) {
      const [xs, ys, zs] = k.split(",").map(Number);
      const local = `${xs},${zs},${ys}`;
      if (centers.has(local)) fail(`lava at ${k} is a path center`);
      const above = map.get(key(xs, ys + 1, zs));
      if (above !== "air") fail(`lava at ${k} air above is ${above || "missing"}`);
      const neighbors = [
        [xs + 1, ys, zs],
        [xs - 1, ys, zs],
        [xs, ys, zs + 1],
        [xs, ys, zs - 1],
      ];
      for (const [nx, ny, nz] of neighbors) {
        const nb = map.get(key(nx, ny, nz));
        if (nb === "air" || nb === undefined) {
          fail(`lava at ${k} is open toward ${nx},${ny},${nz} (${nb || "missing"})`);
        }
      }
    }
  }
  return plan.ops.length;
}

checkToWorld();
graphBfs();
const centers = pathCenters();
const origin = { x: 0, y: 0, z: 0 };
let opCount = 0;
for (const axis of ["pz", "nz", "px", "nx"]) {
  const n = checkPlan(origin, axis, centers);
  if (axis === "pz" && typeof n === "number") opCount = n;
}

if (failures.length) {
  console.log("FAIL");
  for (const msg of failures) console.log(msg);
  console.log(`ops ${opCount}`);
  process.exit(1);
} else {
  console.log(`ops ${opCount}`);
  console.log("PASS");
}
