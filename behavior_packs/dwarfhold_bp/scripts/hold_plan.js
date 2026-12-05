/**
 * Stoneward hold layout. Pure: no @minecraft/server.
 * Local space: +v digs inward, +u is right facing inward, dy is floor offset.
 */
import {
  WAYPOINTS,
  LINKS,
  CHAMBERS,
  PILLARS,
  FURNISH,
  FLOOR_BLOCK,
  WALL_BLOCK,
  PILLAR_BLOCK,
  TRIM_BLOCK,
  LAMP_BLOCK,
} from "./constants.js";

const MAX_FILL = 32768;

const wpById = new Map(WAYPOINTS.map((wp) => [wp.id, wp]));

export function toWorld(origin, axis, u, v, dy) {
  const y = origin.y + dy;
  switch (axis) {
    case "pz":
      return { x: origin.x + u, y, z: origin.z + v };
    case "nz":
      return { x: origin.x - u, y, z: origin.z - v };
    case "px":
      return { x: origin.x + v, y, z: origin.z - u };
    case "nx":
      return { x: origin.x - v, y, z: origin.z + u };
    default:
      throw new Error(`[dwarfhold] bad axis ${axis}`);
  }
}

function walkLink(a, b) {
  const du = b.u - a.u;
  const dv = b.v - a.v;
  const ddy = b.dy - a.dy;
  const steps = Math.max(Math.abs(du), Math.abs(dv));
  if (steps === 0) return [{ u: a.u, v: a.v, dy: a.dy }];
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

function pushFill(ops, x1, y1, z1, x2, y2, z2, block) {
  const xa = Math.min(x1, x2);
  const xb = Math.max(x1, x2);
  const ya = Math.min(y1, y2);
  const yb = Math.max(y1, y2);
  const za = Math.min(z1, z2);
  const zb = Math.max(z1, z2);
  const vol = (xb - xa + 1) * (yb - ya + 1) * (zb - za + 1);
  if (vol <= MAX_FILL) {
    ops.push({ type: "fill", x1: xa, y1: ya, z1: za, x2: xb, y2: yb, z2: zb, block });
    return;
  }
  const dx = xb - xa;
  const dy = yb - ya;
  const dz = zb - za;
  if (dx >= dy && dx >= dz) {
    const mid = xa + Math.floor(dx / 2);
    pushFill(ops, xa, ya, za, mid, yb, zb, block);
    pushFill(ops, mid + 1, ya, za, xb, yb, zb, block);
  } else if (dy >= dz) {
    const mid = ya + Math.floor(dy / 2);
    pushFill(ops, xa, ya, za, xb, mid, zb, block);
    pushFill(ops, xa, mid + 1, za, xb, yb, zb, block);
  } else {
    const mid = za + Math.floor(dz / 2);
    pushFill(ops, xa, ya, za, xb, yb, mid, block);
    pushFill(ops, xa, ya, mid + 1, xb, yb, zb, block);
  }
}

function emitBox(ops, origin, axis, box, block) {
  const a = toWorld(origin, axis, box.u1, box.v1, box.dy1);
  const b = toWorld(origin, axis, box.u2, box.v2, box.dy2);
  pushFill(ops, a.x, a.y, a.z, b.x, b.y, b.z, block);
}

function setAt(ops, origin, axis, u, v, dy, block) {
  const p = toWorld(origin, axis, u, v, dy);
  ops.push({ type: "set", x: p.x, y: p.y, z: p.z, block });
}

function chamberAt(u, v, dy) {
  for (let i = 0; i < CHAMBERS.length; i++) {
    const ch = CHAMBERS[i];
    if (u < ch.u1 || u > ch.u2 || v < ch.v1 || v > ch.v2) continue;
    if (dy >= ch.dy + 1 && dy <= ch.dy + ch.h) return ch;
  }
  return null;
}

function stepOffPath(path, u, v) {
  if (!path.has(`${u},${v}`)) return { u, v };
  const opts = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ];
  for (let i = 0; i < opts.length; i++) {
    const nu = u + opts[i][0];
    const nv = v + opts[i][1];
    if (!path.has(`${nu},${nv}`)) return { u: nu, v: nv };
  }
  return { u: u + 1, v };
}

export function planHold(origin, axis) {
  if (!origin || typeof origin.x !== "number") {
    throw new Error("[dwarfhold] planHold needs an origin");
  }
  const shells = [];
  const airs = [];
  const floors = [];
  const path = new Set();
  const lamps = [];
  const lampSeen = new Set();

  function addRun(run, along) {
    let u1 = run[0].u;
    let u2 = run[0].u;
    let v1 = run[0].v;
    let v2 = run[0].v;
    const dy = run[0].dy;
    for (let i = 1; i < run.length; i++) {
      u1 = Math.min(u1, run[i].u);
      u2 = Math.max(u2, run[i].u);
      v1 = Math.min(v1, run[i].v);
      v2 = Math.max(v2, run[i].v);
    }
    if (along === "v") {
      shells.push({ u1: u1 - 2, u2: u2 + 2, v1, v2, dy1: dy, dy2: dy + 4 });
      airs.push({ u1: u1 - 1, u2: u2 + 1, v1, v2, dy1: dy + 1, dy2: dy + 3 });
      floors.push({ u1: u1 - 1, u2: u2 + 1, v1, v2, dy1: dy, dy2: dy });
    } else {
      shells.push({ u1, u2, v1: v1 - 2, v2: v2 + 2, dy1: dy, dy2: dy + 4 });
      airs.push({ u1, u2, v1: v1 - 1, v2: v2 + 1, dy1: dy + 1, dy2: dy + 3 });
      floors.push({ u1, u2, v1: v1 - 1, v2: v2 + 1, dy1: dy, dy2: dy });
    }
  }

  for (let li = 0; li < LINKS.length; li++) {
    const a = wpById.get(LINKS[li][0]);
    const b = wpById.get(LINKS[li][1]);
    if (!a || !b) throw new Error(`[dwarfhold] bad link ${LINKS[li]}`);
    if (a.u !== b.u && a.v !== b.v) {
      throw new Error(`[dwarfhold] diagonal link ${a.id}-${b.id}`);
    }
    const along = a.u === b.u ? "v" : "u";
    const cells = walkLink(a, b);
    let run = [];
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      path.add(`${c.u},${c.v}`);
      if (run.length > 0 && run[run.length - 1].dy !== c.dy) {
        addRun(run, along);
        run = [];
      }
      run.push(c);
      if (i % 4 === 0) {
        const key = `${c.u},${c.v},${c.dy}`;
        if (!lampSeen.has(key)) {
          lampSeen.add(key);
          lamps.push(c);
        }
      }
    }
    if (run.length) addRun(run, along);
  }

  for (let ci = 0; ci < CHAMBERS.length; ci++) {
    const ch = CHAMBERS[ci];
    shells.push({
      u1: ch.u1 - 1,
      u2: ch.u2 + 1,
      v1: ch.v1 - 1,
      v2: ch.v2 + 1,
      dy1: ch.dy,
      dy2: ch.dy + ch.h + 1,
    });
    airs.push({
      u1: ch.u1,
      u2: ch.u2,
      v1: ch.v1,
      v2: ch.v2,
      dy1: ch.dy + 1,
      dy2: ch.dy + ch.h,
    });
    floors.push({
      u1: ch.u1,
      u2: ch.u2,
      v1: ch.v1,
      v2: ch.v2,
      dy1: ch.dy,
      dy2: ch.dy,
    });
  }

  const ops = [];
  for (let i = 0; i < shells.length; i++) emitBox(ops, origin, axis, shells[i], WALL_BLOCK);
  for (let i = 0; i < airs.length; i++) emitBox(ops, origin, axis, airs[i], "air");
  for (let i = 0; i < floors.length; i++) emitBox(ops, origin, axis, floors[i], FLOOR_BLOCK);

  for (let i = 0; i < PILLARS.length; i++) {
    const p = PILLARS[i];
    if (path.has(`${p.u},${p.v}`)) continue;
    emitBox(
      ops,
      origin,
      axis,
      { u1: p.u, u2: p.u, v1: p.v, v2: p.v, dy1: 1, dy2: 6 },
      PILLAR_BLOCK
    );
  }

  for (let i = 0; i < lamps.length; i++) {
    const c = lamps[i];
    let dy = c.dy + 4;
    const host = chamberAt(c.u, c.v, dy);
    if (host) dy = host.dy + host.h + 1;
    if (chamberAt(c.u, c.v, dy)) continue;
    setAt(ops, origin, axis, c.u, c.v, dy, LAMP_BLOCK);
  }

  let throneU = FURNISH.throneGold.u;
  const throneV = FURNISH.throneGold.v;
  const throneDy = FURNISH.throneGold.dy;
  if (path.has(`${throneU},${throneV}`)) throneU -= 1;
  setAt(ops, origin, axis, throneU, throneV, throneDy, "gold_block");
  setAt(ops, origin, axis, throneU, throneV, throneDy + 1, "bell");

  const forge = stepOffPath(path, FURNISH.forgeChest.u, FURNISH.forgeChest.v);
  const forgeDy = FURNISH.forgeChest.dy;
  setAt(ops, origin, axis, forge.u, forge.v, forgeDy + 1, "chest");
  const stations = [
    [forge.u - 1, forge.v, "blast_furnace"],
    [forge.u + 1, forge.v, "furnace"],
    [forge.u, forge.v - 1, "anvil"],
    [forge.u, forge.v + 1, "smithing_table"],
  ];
  for (let i = 0; i < stations.length; i++) {
    const spot = stepOffPath(path, stations[i][0], stations[i][1]);
    setAt(ops, origin, axis, spot.u, spot.v, forgeDy + 1, stations[i][2]);
  }

  const lavaU = FURNISH.forgeLava.u;
  const lavaV = FURNISH.forgeLava.v;
  const lavaDy = FURNISH.forgeLava.dy;
  const lavaCells = [
    [lavaU, lavaV],
    [lavaU + 1, lavaV],
    [lavaU, lavaV + 1],
    [lavaU + 1, lavaV + 1],
  ];
  const lavaKeep = [];
  for (let i = 0; i < lavaCells.length; i++) {
    if (!path.has(`${lavaCells[i][0]},${lavaCells[i][1]}`)) lavaKeep.push(lavaCells[i]);
  }
  if (
    lavaKeep.length === 4 &&
    lavaKeep[0][0] === lavaU &&
    lavaKeep[0][1] === lavaV
  ) {
    emitBox(
      ops,
      origin,
      axis,
      { u1: lavaU, u2: lavaU + 1, v1: lavaV, v2: lavaV + 1, dy1: lavaDy, dy2: lavaDy },
      "lava"
    );
  } else {
    for (let i = 0; i < lavaKeep.length; i++) {
      setAt(ops, origin, axis, lavaKeep[i][0], lavaKeep[i][1], lavaDy, "lava");
    }
  }

  const store = stepOffPath(path, FURNISH.storeChest.u, FURNISH.storeChest.v);
  const storeDy = FURNISH.storeChest.dy;
  const storeBits = [
    [store.u, store.v, "chest"],
    [store.u + 1, store.v, "chest"],
    [store.u, store.v - 1, "barrel"],
    [store.u + 1, store.v - 1, "barrel"],
  ];
  for (let i = 0; i < storeBits.length; i++) {
    const spot = stepOffPath(path, storeBits[i][0], storeBits[i][1]);
    setAt(ops, origin, axis, spot.u, spot.v, storeDy + 1, storeBits[i][2]);
  }

  const mess = stepOffPath(path, FURNISH.messChest.u, FURNISH.messChest.v);
  const messDy = FURNISH.messChest.dy;
  setAt(ops, origin, axis, mess.u, mess.v, messDy + 1, "chest");
  const smoker = stepOffPath(path, mess.u - 1, mess.v);
  setAt(ops, origin, axis, smoker.u, smoker.v, messDy + 1, "smoker");
  const messWp = wpById.get("mess");
  const camp = stepOffPath(path, messWp.u, messWp.v + 1);
  setAt(ops, origin, axis, camp.u, camp.v, messWp.dy + 1, "campfire");

  const mason = stepOffPath(path, FURNISH.masonChest.u, FURNISH.masonChest.v);
  const masonDy = FURNISH.masonChest.dy;
  setAt(ops, origin, axis, mason.u, mason.v, masonDy + 1, "chest");
  const cutter = stepOffPath(path, mason.u + 1, mason.v);
  setAt(ops, origin, axis, cutter.u, cutter.v, masonDy + 1, "stonecutter_block");

  const mine = stepOffPath(path, FURNISH.mineChest.u, FURNISH.mineChest.v);
  setAt(ops, origin, axis, mine.u, mine.v, FURNISH.mineChest.dy + 1, "chest");

  const shrine = stepOffPath(path, FURNISH.shrineMark.u, FURNISH.shrineMark.v);
  const shrineDy = FURNISH.shrineMark.dy;
  setAt(ops, origin, axis, shrine.u, shrine.v, shrineDy, "amethyst_block");
  setAt(ops, origin, axis, shrine.u, shrine.v, shrineDy + 1, "candle");

  const linkMap = new Map();
  for (let i = 0; i < WAYPOINTS.length; i++) linkMap.set(WAYPOINTS[i].id, []);
  for (let i = 0; i < LINKS.length; i++) {
    linkMap.get(LINKS[i][0]).push(LINKS[i][1]);
    linkMap.get(LINKS[i][1]).push(LINKS[i][0]);
  }

  const waypoints = WAYPOINTS.map((wp) => {
    const feet = toWorld(origin, axis, wp.u, wp.v, wp.dy + 1);
    return {
      id: wp.id,
      x: feet.x,
      y: feet.y,
      z: feet.z,
      links: linkMap.get(wp.id).slice(),
    };
  });

  const beds = {};
  const quarterIds = ["q0", "q1", "q2", "q3", "q4", "q5", "q6", "q7"];
  for (let qi = 0; qi < quarterIds.length; qi++) {
    const id = quarterIds[qi];
    const ch = CHAMBERS.find((c) => c.id === id);
    const wp = wpById.get(id);
    const corners = [
      [ch.u1, ch.v1],
      [ch.u2, ch.v1],
      [ch.u1, ch.v2 - 1],
      [ch.u2, ch.v2 - 1],
    ];
    let foot = null;
    for (let i = 0; i < corners.length; i++) {
      const u = corners[i][0];
      const v = corners[i][1];
      const headV = v + 1;
      if (headV > ch.v2 || headV < ch.v1) continue;
      if (u === wp.u && v === wp.v) continue;
      if (u === wp.u && headV === wp.v) continue;
      if (path.has(`${u},${v}`) || path.has(`${u},${headV}`)) continue;
      foot = { u, v };
      break;
    }
    if (!foot) foot = { u: ch.u1, v: ch.v1 };
    const footPos = toWorld(origin, axis, foot.u, foot.v, ch.dy + 1);
    beds[id] = { x: footPos.x, y: footPos.y, z: footPos.z };
    ops.push({
      type: "bed",
      x: footPos.x,
      y: footPos.y,
      z: footPos.z,
      axis,
    });
    const chestCorners = [
      [ch.u2, ch.v2],
      [ch.u1, ch.v2],
      [ch.u2, ch.v1],
      [ch.u1, ch.v2 - 1],
    ];
    let chest = null;
    for (let i = 0; i < chestCorners.length; i++) {
      const u = chestCorners[i][0];
      const v = chestCorners[i][1];
      if (u === wp.u && v === wp.v) continue;
      if (u === foot.u && v === foot.v) continue;
      if (u === foot.u && v === foot.v + 1) continue;
      if (path.has(`${u},${v}`)) continue;
      chest = { u, v };
      break;
    }
    if (!chest) chest = { u: ch.u2, v: ch.v2 };
    setAt(ops, origin, axis, chest.u, chest.v, ch.dy + 1, "chest");
  }

  const gateSign = toWorld(
    origin,
    axis,
    FURNISH.gateSign.u,
    FURNISH.gateSign.v,
    FURNISH.gateSign.dy + 1
  );
  const hallSign = toWorld(
    origin,
    axis,
    FURNISH.hallSign.u,
    FURNISH.hallSign.v,
    FURNISH.hallSign.dy + 1
  );
  ops.push({
    type: "sign",
    x: gateSign.x,
    y: gateSign.y,
    z: gateSign.z,
    text: "Stoneward Gate\nKin of the Ridge",
  });
  ops.push({
    type: "sign",
    x: hallSign.x,
    y: hallSign.y,
    z: hallSign.z,
    text: "Great Hall\nUnder the Ridge",
  });

  // Arch on the v=0 plane. Leave u -1..1 open through the mouth air.
  emitBox(
    ops,
    origin,
    axis,
    { u1: -3, u2: -2, v1: 0, v2: 0, dy1: 0, dy2: 6 },
    TRIM_BLOCK
  );
  emitBox(
    ops,
    origin,
    axis,
    { u1: 2, u2: 3, v1: 0, v2: 0, dy1: 0, dy2: 6 },
    TRIM_BLOCK
  );
  emitBox(
    ops,
    origin,
    axis,
    { u1: -1, u2: 1, v1: 0, v2: 0, dy1: 6, dy2: 6 },
    TRIM_BLOCK
  );

  // The mouth shell is a closed brick box. Open the whole front face
  // (7 wide, 5 tall) and a short stoop so the gate is not a buried slot.
  emitBox(ops, origin, axis, { u1: -3, u2: 3, v1: -12, v2: -7, dy1: 1, dy2: 5 }, "air");
  emitBox(ops, origin, axis, { u1: -3, u2: 3, v1: -12, v2: -7, dy1: 0, dy2: 0 }, FLOOR_BLOCK);
  emitBox(ops, origin, axis, { u1: -4, u2: -4, v1: -7, v2: -7, dy1: 0, dy2: 6 }, TRIM_BLOCK);
  emitBox(ops, origin, axis, { u1: 4, u2: 4, v1: -7, v2: -7, dy1: 0, dy2: 6 }, TRIM_BLOCK);
  emitBox(ops, origin, axis, { u1: -3, u2: 3, v1: -7, v2: -7, dy1: 6, dy2: 6 }, TRIM_BLOCK);
  emitBox(ops, origin, axis, { u1: -4, u2: -4, v1: -12, v2: -12, dy1: 0, dy2: 6 }, TRIM_BLOCK);
  emitBox(ops, origin, axis, { u1: 4, u2: 4, v1: -12, v2: -12, dy1: 0, dy2: 6 }, TRIM_BLOCK);
  emitBox(ops, origin, axis, { u1: -3, u2: 3, v1: -12, v2: -12, dy1: 6, dy2: 6 }, TRIM_BLOCK);

  const chestAt = (spec) => {
    const spot = stepOffPath(path, spec.u, spec.v);
    return toWorld(origin, axis, spot.u, spot.v, spec.dy + 1);
  };
  const chests = {
    forge: chestAt(FURNISH.forgeChest),
    store: chestAt(FURNISH.storeChest),
    mess: chestAt(FURNISH.messChest),
    mason: chestAt(FURNISH.masonChest),
    mine: chestAt(FURNISH.mineChest),
  };

  return { waypoints, chests, beds, ops };
}
