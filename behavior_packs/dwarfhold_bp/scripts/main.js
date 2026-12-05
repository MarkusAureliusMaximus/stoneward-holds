/**
 * Stoneward Holds — script entry.
 * @minecraft/server 2.9.0. No Beta APIs. Pulses use runTimeout, not runInterval.
 */
import { world, system } from "@minecraft/server";
import {
  FREEZE_VERSION,
  isDwarfChild,
  isDwarfNpc,
  DELVING_CHARTER_ID,
  RUNE_SEAL_ID,
  WAYBREAD_ID,
  CHARTER_COOLDOWN_MS,
} from "./constants.js";
import { tryFoundHold, startHoldBuilder } from "./hold_city.js";
import {
  startDwarfLife,
  onDwarfSpawn,
  onDwarfInteract,
  onChildInteract,
  onRuneSealUse,
  onWaybreadUse,
} from "./dwarf_life.js";

const lastCharter = new Map();

try {
  world.afterEvents.entitySpawn.subscribe((event) => {
    try {
      const entity = event.entity;
      if (!entity || !isDwarfNpc(entity.typeId)) return;
      onDwarfSpawn(entity);
    } catch (err) {
      console.warn("[dwarfhold] entitySpawn:", err);
    }
  });
} catch (err) {
  console.warn("[dwarfhold] entitySpawn wire failed:", err);
}

try {
  world.afterEvents.playerInteractWithEntity.subscribe((event) => {
    try {
      if (!event.target) return;
      if (isDwarfChild(event.target.typeId)) {
        onChildInteract(event.player, event.target);
        return;
      }
      if (!isDwarfNpc(event.target.typeId)) return;
      onDwarfInteract(event.player, event.target);
    } catch (err) {
      console.warn("[dwarfhold] interact:", err);
    }
  });
} catch (err) {
  console.warn("[dwarfhold] interact wire failed:", err);
}

function charterAt(player, loc) {
  try {
    if (!player || !loc) return;
    const now = Date.now();
    const prev = lastCharter.get(player.name) ?? 0;
    if (now - prev < CHARTER_COOLDOWN_MS) {
      player.sendMessage("§7The charter is still warm. Wait a moment.§r");
      return;
    }
    lastCharter.set(player.name, now);
    tryFoundHold(player, loc);
  } catch (err) {
    console.warn("[dwarfhold] charter:", err);
  }
}

try {
  if (world.afterEvents.itemUseOn) {
    world.afterEvents.itemUseOn.subscribe((event) => {
      try {
        const item = event.itemStack;
        if (!item || item.typeId !== DELVING_CHARTER_ID) return;
        const block = event.block;
        if (!block) return;
        charterAt(event.source, {
          x: block.location.x,
          y: block.location.y,
          z: block.location.z,
        });
      } catch (err) {
        console.warn("[dwarfhold] itemUseOn:", err);
      }
    });
  }
  if (world.afterEvents.itemUse) {
    world.afterEvents.itemUse.subscribe((event) => {
      try {
        const item = event.itemStack;
        if (!item || !event.source) return;
        if (item.typeId === DELVING_CHARTER_ID) {
          const p = event.source;
          charterAt(p, {
            x: Math.floor(p.location.x),
            y: Math.floor(p.location.y) - 1,
            z: Math.floor(p.location.z),
          });
        }
      } catch (err) {
        console.warn("[dwarfhold] itemUse:", err);
      }
    });
  }
  if (world.afterEvents.itemCompleteUse) {
    world.afterEvents.itemCompleteUse.subscribe((event) => {
      try {
        const item = event.itemStack;
        if (!item || !event.source) return;
        if (item.typeId === RUNE_SEAL_ID) onRuneSealUse(event.source);
        else if (item.typeId === WAYBREAD_ID) onWaybreadUse(event.source);
      } catch (err) {
        console.warn("[dwarfhold] itemCompleteUse:", err);
      }
    });
  }
} catch (err) {
  console.warn("[dwarfhold] item wire failed:", err);
}

function arm() {
  try {
    startHoldBuilder();
  } catch (err) {
    console.warn("[dwarfhold] builder arm:", err);
  }
  try {
    startDwarfLife();
  } catch (err) {
    console.warn("[dwarfhold] life arm:", err);
  }
}

try {
  system.runTimeout(arm, 40);
} catch (err) {
  console.warn("[dwarfhold] arm schedule:", err);
}

console.warn(
  `[dwarfhold] main.js loaded — ${FREEZE_VERSION}: delving charter | mountain hold | dwarf life`
);
