/**
 * Offline check for dig drops and work cursors. No Minecraft.
 */
import {
  aimAhead,
  bedHead,
  digResult,
  digTarget,
  floorCanPolish,
  floorIsSupported,
  forwardFace,
  chooseExplore,
  pickForwardPoint,
  rememberRoad,
  ROAD_CAP,
  sidePocket,
  masonCourse,
  approachStep,
  stairStep,
  wingSlice,
  MINE_FACE_CAP,
  MINE_LEVELS,
  MINE_SIDE_CAP,
  APPROACH_CAP,
  WING_CAP,
} from "../behavior_packs/dwarfhold_bp/scripts/work_rules.js";

const failures = [];

function fail(msg) {
  failures.push(msg);
}

function expectDrop(typeId, item, n) {
  const got = digResult(typeId);
  if (!got || got.item !== item || got.n !== n) {
    fail(`${typeId} => ${got ? got.item + " x" + got.n : "null"}, want ${item} x${n}`);
  }
}

function expectKeep(typeId) {
  const got = digResult(typeId);
  if (got) fail(`${typeId} should stay, got ${got.item} x${got.n}`);
}

expectKeep("minecraft:air");
expectKeep("minecraft:cave_air");
expectKeep("minecraft:polished_deepslate");
expectKeep("minecraft:deepslate_bricks");
expectKeep("minecraft:deepslate_tiles");
expectKeep("minecraft:chiseled_deepslate");
expectKeep("minecraft:stone_bricks");
expectKeep("minecraft:cracked_deepslate_bricks");
expectKeep("minecraft:mossy_cobblestone");
expectKeep("minecraft:smooth_basalt");
expectKeep("minecraft:cobblestone_wall");
expectKeep("minecraft:chest");
expectKeep("minecraft:trapped_chest");
expectKeep("minecraft:barrel");
expectKeep("minecraft:furnace");
expectKeep("minecraft:blast_furnace");
expectKeep("minecraft:torch");
expectKeep("minecraft:wall_torch");
expectKeep("minecraft:lantern");
expectKeep("minecraft:shroomlight");
expectKeep("minecraft:obsidian");
expectKeep("minecraft:bedrock");
expectKeep("minecraft:infested_deepslate");
expectKeep("minecraft:infested_stone");
expectKeep("minecraft:amethyst_block");
expectKeep("minecraft:gold_block");
expectKeep("minecraft:ladder");
expectKeep("minecraft:water");
expectKeep("minecraft:lava");
expectKeep("minecraft:reinforced_deepslate");

expectDrop("minecraft:deepslate_iron_ore", "minecraft:raw_iron", 1);
expectDrop("minecraft:iron_ore", "minecraft:raw_iron", 1);
expectDrop("minecraft:deepslate_coal_ore", "minecraft:coal", 1);
expectDrop("minecraft:coal_ore", "minecraft:coal", 1);
expectDrop("minecraft:deepslate_copper_ore", "minecraft:raw_copper", 1);
expectDrop("minecraft:deepslate_gold_ore", "minecraft:raw_gold", 1);
expectDrop("minecraft:deepslate_diamond_ore", "minecraft:diamond", 1);
expectDrop("minecraft:deepslate_lapis_ore", "minecraft:lapis_lazuli", 2);
expectDrop("minecraft:redstone_ore", "minecraft:redstone", 2);
expectDrop("minecraft:ancient_debris", "minecraft:ancient_debris", 1);
expectDrop("minecraft:deepslate", "minecraft:cobbled_deepslate", 1);
expectDrop("minecraft:tuff", "minecraft:cobbled_deepslate", 1);
expectDrop("minecraft:cobbled_deepslate", "minecraft:cobbled_deepslate", 1);
expectDrop("minecraft:stone", "minecraft:cobblestone", 1);
expectDrop("minecraft:andesite", "minecraft:cobblestone", 1);
expectDrop("minecraft:cobblestone", "minecraft:cobblestone", 1);
expectDrop("minecraft:oak_log", "minecraft:stick", 2);
expectDrop("minecraft:gravel", "minecraft:gravel", 1);
expectDrop("minecraft:dirt", "minecraft:dirt", 1);
expectDrop("minecraft:grass_block", "minecraft:dirt", 1);

const face = forwardFace(0);
if (!face || face.v !== 71 || face.u0 !== -1 || face.u1 !== 1 || face.floorDy !== -7) {
  fail("first mine face should be v=71, three wide, floor dy -7");
}
if (forwardFace(MINE_FACE_CAP)) fail("mine face should stop at the cap");

const sideA = sidePocket(0, 0);
const sideB = sidePocket(0, 1);
if (!sideA || sideA.u !== 6 || sideA.v !== 62) fail("even salt starts on +u");
if (!sideB || sideB.u !== -6 || sideB.v !== 62) fail("odd salt starts on -u");
if (sideA.u === sideB.u) fail("two delvers should pick opposite walls");
if (sidePocket(MINE_SIDE_CAP, 0)) fail("side pocket should stop at the cap");

const course = masonCourse(0, 0);
if (!course || course.u !== 2 || course.v !== 58 || course.brickDy !== -6) {
  fail("first mason course should be the right shoulder at v=58");
}
if (Math.abs(course.u) < 2) fail("mason course must stay off the path center");
const later = masonCourse(13, 0);
if (!later || later.u !== -2) fail("second side should be u=-2");
if (masonCourse(26, 4)) fail("gallery shoulders stay capped so deeper stone stays rough");
if (masonCourse(26, 0)) fail("mason should stop once both gallery sides are laid");

const deep = forwardFace(0, 1);
if (!deep || deep.v !== 103 || deep.floorDy !== -15) fail("second level starts at v=103, floor dy -15");
if (forwardFace(0, MINE_LEVELS)) fail("there is no fifth mine level");
const stair = stairStep(0, 0);
if (!stair || stair.floorDy !== -8 || stair.v !== 95) fail("first stair drops to dy -8 at v=95");
if (stairStep(0, MINE_LEVELS - 1)) fail("the last level does not stair further");
const deepSide = sidePocket(0, 0, 1);
if (!deepSide || deepSide.v !== 94 || deepSide.floorDy !== -15) fail("deeper side pocket stays on its level");

const hall = wingSlice(0, 0);
if (!hall || hall.kind !== "hall" || hall.u !== 21) fail("first wing slice starts at the mason's east edge");
const room = wingSlice(0, 8);
if (!room || room.kind !== "room" || room.u0 !== 29) fail("wing room sits east of the workshops");
const lastRow = wingSlice(1, 12);
if (!lastRow || lastRow.last !== true) fail("last room row finishes the wing");
if (wingSlice(0, 13)) fail("a wing has no thirteenth slice");
if (wingSlice(WING_CAP, 0)) fail("wing program stops at four rooms");

const approach = approachStep(0);
if (!approach || approach.v !== -13 || approach.floorDy !== 0) fail("approach starts outside the stoop at v=-13");
if (approachStep(APPROACH_CAP)) fail("approach should stop at the cap");

if (floorIsSupported("minecraft:cave_air", "minecraft:stone")) {
  fail("a cave lip over a lower shelf is not a floor");
}
if (floorIsSupported("minecraft:air", "minecraft:deepslate")) {
  fail("air over stone is not a place to bridge");
}
if (floorIsSupported("minecraft:deepslate", "minecraft:air")) {
  fail("a one-block crust over a cave is not a stair");
}
if (!floorIsSupported("minecraft:deepslate", "minecraft:deepslate")) {
  fail("stone on stone is a real floor");
}
if (floorCanPolish("minecraft:air", "minecraft:stone")) fail("never polish air");
if (floorCanPolish("minecraft:cave_air", "minecraft:deepslate")) fail("never polish a cave");
if (floorCanPolish("minecraft:polished_deepslate", "minecraft:deepslate")) {
  fail("polished fabric stays as it is");
}
if (!floorCanPolish("minecraft:deepslate", "minecraft:deepslate")) {
  fail("dug stone on solid ground can be polished");
}
if (floorCanPolish("minecraft:stone", "minecraft:air")) fail("do not polish a crust over air");

const paces = [
  ["minecraft:deepslate", "minecraft:deepslate", "cut"],
  ["minecraft:stone", "minecraft:deepslate", "cut"],
  ["minecraft:cave_air", "minecraft:stone", "stop"],
  ["minecraft:air", "minecraft:deepslate", "stop"],
];
for (let i = 0; i < paces.length; i++) {
  const row = paces[i];
  const choice = floorIsSupported(row[0], row[1]) ? "cut" : "stop";
  if (choice !== row[2]) fail(`pace ${i} should ${row[2]}, got ${choice}`);
  if (choice === "stop" && floorCanPolish(row[0], row[1])) {
    fail(`pace ${i} would place a block in the air`);
  }
}

const from = { x: 10.2, y: 70, z: 5.4 };
const forward = aimAhead(from, { x: 14, y: 70, z: 5 });
if (!forward || forward.x !== 11 || forward.z !== 5) fail("aim steps toward the dig, not sideways");
const backCell = aimAhead(from, { x: 10, y: 70, z: 5 });
if (backCell) fail("aim does nothing when the target is already underfoot");

const site = { x: 20, y: 64, z: 0 };
const aheadHop = digTarget({ x: 10.2, y: 64, z: 0.5 }, { x: 14, y: 64, z: 0 }, site, "work");
if (!aheadHop || aheadHop.x !== 14) fail("dig toward the hop that is closer to the face");
const behindHop = digTarget({ x: 12.2, y: 64, z: 0.5 }, { x: 6, y: 64, z: 0 }, site, "work");
if (!behindHop || behindHop.x !== 20) fail("a hop behind the delver must not be the swing");
const passed = digTarget({ x: 25.2, y: 64, z: 0.5 }, { x: 6, y: 64, z: 0 }, site, "work");
if (passed) fail("do not dig back after walking past the face");
const meeting = digTarget({ x: 12.2, y: 64, z: 0.5 }, { x: 6, y: 64, z: 0 }, site, "meet");
if (meeting) fail("the walk back to the hall is not a dig");

const road = [];
for (let i = 0; i < 8; i++) road.push({ id: "p" + i, x: i * 3, y: 10, z: 0 });
const goal = road[road.length - 1];
let walker = 0.5;
let lastGoal = Infinity;
for (let step = 0; step < 40; step++) {
  const loc = { x: walker, y: 10, z: 0.5 };
  const picked = pickForwardPoint(loc, road, goal);
  if (!picked) {
    fail(`step ${step} lost the road`);
    break;
  }
  const here = Math.abs(loc.x - (goal.x + 0.5));
  const hop = Math.abs(picked.x + 0.5 - (goal.x + 0.5));
  if (hop > here + 0.6) fail(`step ${step} picked a waypoint behind the walker`);
  if (here > lastGoal + 0.05) fail(`step ${step} walker moved away from the goal`);
  lastGoal = here;
  const tx = picked.x + 0.5;
  walker += Math.sign(tx - walker) * Math.min(1.1, Math.abs(tx - walker));
}
if (Math.abs(walker - (goal.x + 0.5)) > 1.7) fail("walker did not reach the end of the road");

const passedWp = pickForwardPoint({ x: 10.4, y: 10, z: 0.5 }, road, goal);
if (!passedWp || passedWp.x < 9) fail("passing a waypoint must not turn the walker around");

let prev = { x: 0, y: 10, z: 0 };
let here = { x: 1, y: 10, z: 0 };
for (let i = 0; i < 20; i++) {
  const pick = chooseExplore(prev, here, [
    { x: here.x + 1, y: 10, z: here.z, kind: "walk" },
    { x: here.x - 1, y: 10, z: here.z, kind: "walk" },
  ]);
  if (!pick || pick.x !== here.x + 1) {
    fail(`explore step ${i} left the +x heading`);
    break;
  }
  prev = here;
  here = { x: pick.x, y: pick.y, z: pick.z };
}
const fell = chooseExplore({ x: 0, y: 10, z: 0 }, { x: 1, y: 10, z: 0 }, [
  { x: 2, y: 8, z: 0, kind: "walk" },
  { x: 1, y: 10, z: 1, kind: "walk" },
]);
if (!fell || fell.z !== 1) fail("a two-block drop is not a cave step");
const reverse = chooseExplore({ x: 0, y: 10, z: 0 }, { x: 1, y: 10, z: 0 }, [
  { x: 0, y: 10, z: 0, kind: "walk" },
]);
if (reverse) fail("a reverse step must end the trip");
const backStep = chooseExplore({ x: 0, y: 9, z: 0 }, { x: 1, y: 10, z: 0 }, [
  { x: 0, y: 10, z: 0, kind: "walk" },
]);
if (backStep) fail("backing up must not win");
const preferWalk = chooseExplore({ x: 0, y: 10, z: 0 }, { x: 1, y: 10, z: 0 }, [
  { x: 2, y: 10, z: 0, kind: "dig" },
  { x: 2, y: 10, z: 0, kind: "walk" },
]);
if (!preferWalk || preferWalk.kind !== "walk") fail("an open cave beats cutting stone");

let trail = [];
for (let i = 0; i < 20; i++) trail = rememberRoad(trail, { x: i, y: 5.9, z: 2 });
if (trail.length !== ROAD_CAP) fail(`road keeps ${ROAD_CAP} points, got ${trail.length}`);
if (!trail.length || trail[0].x !== 8 || trail[trail.length - 1].x !== 19) {
  fail("road drops the oldest point");
}
const same = rememberRoad(trail, { x: 19, y: 5, z: 2 });
if (same.length !== trail.length) fail("road does not repeat the last point");

const yaw = bedHead("pz");
if (yaw.yaw !== 0 || yaw.z !== 1) fail("south gate sleeper faces the pillow");
if (bedHead("nz").yaw !== 180) fail("north gate sleeper turns to the pillow");
if (bedHead("px").yaw !== -90) fail("east gate sleeper turns to the pillow");
if (bedHead("nx").yaw !== 90) fail("west gate sleeper turns to the pillow");

if (failures.length) {
  for (let i = 0; i < failures.length; i++) console.error(failures[i]);
  console.error(`FAIL ${failures.length}`);
  process.exit(1);
}
console.log("PASS work rules");
