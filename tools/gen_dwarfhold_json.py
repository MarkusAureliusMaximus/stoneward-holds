"""Write Stoneward Holds behavior and resource JSON. Safe to re-run."""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BP = ROOT / "behavior_packs" / "dwarfhold_bp"
RP = ROOT / "resource_packs" / "dwarfhold_rp"

DESC = "Dwarf holds delved into stone mountains. Pack 1.5.0."

ROLES = [
    ("lord", "dwarf_lord", "Bram Stoneward", "#3E4654", "#E1B44A"),
    ("steward", "dwarf_steward", "Orin Hallkeep", "#D4B15A", "#5C4632"),
    ("doorwarden", "dwarf_doorwarden", "Duran Gateward", "#9AA3AE", "#2A3140"),
    ("warden", "dwarf_warden", "Kazan Axeward", "#C4511E", "#4E5663"),
    ("smith", "dwarf_smith", "Torin Forgefather", "#E1842E", "#6A4328"),
    ("delver", "dwarf_delver", "Rurik Deepdelver", "#6B4E38", "#8E97A1"),
    ("mason", "dwarf_mason", "Brun Stonewright", "#5A6270", "#A98456"),
    ("quartermaster", "dwarf_quartermaster", "Hilda Vaultkeep", "#C9A15A", "#7E8791"),
    ("runesmith", "dwarf_runesmith", "Svala Runekeep", "#7A5336", "#F0D48A"),
    ("prospector", "dwarf_prospector", "Einar Veinseeker", "#B7C0C8", "#D2652A"),
]

SLOTS = list(range(10))


def dump(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, indent=2) + "\n", encoding="utf-8")


def buy(cost, item, qty, uses):
    return {
        "max_uses": uses,
        "wants": [{"item": "minecraft:emerald", "quantity": cost}],
        "gives": [{"item": item, "quantity": qty}],
    }


def sell(item, qty, emeralds, uses):
    return {
        "max_uses": uses,
        "wants": [{"item": item, "quantity": qty}],
        "gives": [{"item": "minecraft:emerald", "quantity": emeralds}],
    }


def trade_table(trades):
    return {
        "tiers": [
            {
                "groups": [
                    {
                        "num_to_select": -1,
                        "trades": trades,
                    }
                ]
            }
        ]
    }


TRADES = {
    "lord": [
        buy(6, "minecraft:gold_ingot", 3, 10),
        buy(18, "minecraft:gold_block", 1, 4),
        buy(12, "minecraft:emerald_block", 1, 4),
        buy(8, "minecraft:bell", 1, 6),
        sell("minecraft:raw_iron", 6, 2, 8),
    ],
    "steward": [
        buy(1, "minecraft:bread", 4, 16),
        buy(3, "minecraft:lantern", 1, 10),
        buy(4, "minecraft:barrel", 1, 8),
        buy(6, "minecraft:barrel", 2, 4),
        sell("minecraft:bread", 8, 1, 12),
    ],
    "doorwarden": [
        buy(6, "minecraft:iron_door", 1, 8),
        buy(5, "minecraft:shield", 1, 8),
        buy(3, "minecraft:lantern", 1, 10),
        buy(11, "minecraft:iron_door", 2, 4),
        sell("minecraft:coal", 8, 2, 10),
    ],
    "warden": [
        buy(6, "minecraft:iron_axe", 1, 6),
        buy(7, "minecraft:iron_sword", 1, 6),
        buy(2, "minecraft:chain", 6, 12),
        buy(5, "minecraft:chain", 16, 8),
        sell("minecraft:raw_iron", 5, 2, 10),
    ],
    "smith": [
        buy(2, "minecraft:iron_ingot", 4, 12),
        buy(10, "minecraft:blast_furnace", 1, 4),
        buy(1, "minecraft:coal", 8, 12),
        buy(14, "minecraft:anvil", 1, 4),
        sell("minecraft:raw_iron", 4, 2, 12),
    ],
    "delver": [
        buy(1, "minecraft:cobblestone", 20, 16),
        buy(3, "minecraft:raw_iron", 3, 10),
        buy(2, "minecraft:raw_copper", 6, 10),
        buy(1, "minecraft:torch", 16, 12),
        sell("minecraft:cobblestone", 24, 1, 12),
    ],
    "mason": [
        buy(2, "minecraft:stone_bricks", 8, 12),
        buy(3, "minecraft:deepslate_bricks", 8, 12),
        buy(7, "minecraft:stonecutter", 1, 4),
        buy(4, "minecraft:stone_bricks", 16, 8),
        sell("minecraft:cobblestone", 20, 1, 12),
    ],
    "quartermaster": [
        buy(4, "minecraft:chest", 1, 10),
        buy(4, "minecraft:barrel", 1, 10),
        buy(7, "minecraft:chest", 2, 6),
        sell("minecraft:coal", 8, 2, 12),
        sell("minecraft:raw_iron", 5, 3, 10),
    ],
    "runesmith": [
        buy(2, "minecraft:amethyst_shard", 4, 12),
        buy(5, "minecraft:amethyst_shard", 8, 8),
        buy(2, "minecraft:candle", 6, 10),
        buy(4, "minecraft:glowstone", 4, 8),
        sell("minecraft:coal", 6, 1, 10),
    ],
    "prospector": [
        buy(4, "minecraft:compass", 1, 8),
        buy(3, "minecraft:empty_map", 1, 10),
        buy(6, "minecraft:spyglass", 1, 6),
        sell("minecraft:bread", 6, 1, 10),
    ],
}


def follow_group(slot):
    return {
        "minecraft:behavior.follow_mob": {
            "priority": 3,
            "speed_multiplier": 1.05,
            "stop_distance": 1.4,
            "search_range": 48,
            "preferred_actor_type": "dwarfhold:path_marker",
            "use_home_position_restriction": False,
            "filters": {
                "all_of": [
                    {
                        "test": "is_family",
                        "subject": "other",
                        "value": "marker_slot_%d" % slot,
                    }
                ]
            },
        }
    }


def follow_event(slot):
    others = ["follow_slot_%d" % n for n in SLOTS if n != slot]
    return {
        "add": {"component_groups": ["follow_slot_%d" % slot]},
        "remove": {"component_groups": others},
    }


def npc_entity(role, entity_id):
    groups = {"follow_slot_%d" % n: follow_group(n) for n in SLOTS}
    events = {"dwarfhold:follow_%d" % n: follow_event(n) for n in SLOTS}
    return {
        "format_version": "1.21.0",
        "minecraft:entity": {
            "description": {
                "identifier": "dwarfhold:%s" % entity_id,
                "is_spawnable": True,
                "is_summonable": True,
                "is_experimental": False,
                "properties": {
                    "dwarfhold:act": {
                        "type": "int",
                        "range": [0, 5],
                        "default": 0,
                        "client_sync": True,
                    },
                    "dwarfhold:walking": {
                        "type": "int",
                        "range": [0, 1],
                        "default": 0,
                        "client_sync": True,
                    },
                },
            },
            "component_groups": groups,
            "components": {
                "minecraft:type_family": {
                    "family": [
                        "dwarfhold",
                        "dwarf",
                        "npc",
                        "mob",
                        role,
                        entity_id,
                    ]
                },
                "minecraft:collision_box": {"width": 0.6, "height": 1.35},
                "minecraft:health": {"value": 24, "max": 24},
                "minecraft:movement": {"value": 0.22},
                "minecraft:navigation.walk": {
                    "can_walk": True,
                    "can_jump": True,
                    "can_open_doors": True,
                    "can_pass_doors": True,
                    "avoid_damage_blocks": True,
                    "using_door_annotation": True,
                    "blocks_to_avoid": [
                        "minecraft:lava",
                        "minecraft:fire",
                        "minecraft:campfire",
                        "minecraft:magma",
                        "minecraft:cactus",
                    ],
                },
                "minecraft:movement.basic": {},
                "minecraft:jump.static": {},
                "minecraft:can_climb": {},
                "minecraft:physics": {},
                "minecraft:pushable": {
                    "is_pushable": True,
                    "is_pushable_by_piston": True,
                },
                "minecraft:nameable": {},
                "minecraft:home": {
                    "restriction_radius": 96,
                    "restriction_type": "random_movement",
                },
                "minecraft:hurt_on_condition": {
                    "damage_conditions": [
                        {
                            "filters": {
                                "test": "in_lava",
                                "subject": "self",
                                "operator": "==",
                                "value": True,
                            },
                            "cause": "lava",
                            "damage_per_tick": 4,
                        }
                    ]
                },
                "minecraft:breathable": {
                    "total_supply": 15,
                    "suffocate_time": 0,
                    "breathes_air": True,
                },
                "minecraft:persistent": {},
                "minecraft:annotation.open_door": {},
                "minecraft:behavior.float": {"priority": 0},
                "minecraft:behavior.look_at_player": {
                    "priority": 8,
                    "look_distance": 10,
                    "probability": 0.04,
                },
                "minecraft:behavior.random_stroll": {
                    "priority": 15,
                    "xz_dist": 3,
                    "y_dist": 2,
                    "speed_multiplier": 0.6,
                },
                "minecraft:behavior.trade_with_player": {"priority": 6},
                "minecraft:behavior.open_door": {
                    "priority": 5,
                    "close_door_after": True,
                },
                "minecraft:economy_trade_table": {
                    "display_name": "entity.dwarfhold:%s.name" % entity_id,
                    "new_screen": True,
                    "use_legacy_price_formula": True,
                    "table": "trading/economy_trades/%s_trades.json" % role,
                },
            },
            "events": events,
        },
    }


def marker_group(slot):
    return {
        "minecraft:type_family": {
            "family": ["inanimate", "path_marker", "marker_slot_%d" % slot]
        }
    }


def marker_event(slot):
    others = ["as_slot_%d" % n for n in SLOTS if n != slot]
    return {
        "add": {"component_groups": ["as_slot_%d" % slot]},
        "remove": {"component_groups": others},
    }


def path_marker():
    return {
        "format_version": "1.21.0",
        "minecraft:entity": {
            "description": {
                "identifier": "dwarfhold:path_marker",
                "is_spawnable": False,
                "is_summonable": True,
                "is_experimental": False,
            },
            "component_groups": {
                "as_slot_%d" % n: marker_group(n) for n in SLOTS
            },
            "components": {
                "minecraft:type_family": {
                    "family": ["inanimate", "path_marker"]
                },
                "minecraft:collision_box": {"width": 0.2, "height": 0.2},
                "minecraft:pushable": {
                    "is_pushable": False,
                    "is_pushable_by_piston": False,
                },
                "minecraft:physics": {
                    "has_gravity": False,
                    "has_collision": False,
                },
                "minecraft:knockback_resistance": {"value": 1.0},
                "minecraft:damage_sensor": {
                    "triggers": [{"cause": "all", "deals_damage": "no"}]
                },
                "minecraft:cannot_be_attacked": {},
                "minecraft:fire_immune": {},
                "minecraft:health": {"value": 99999, "max": 99999},
                "minecraft:movement": {"value": 0},
                "minecraft:persistent": {},
                "minecraft:nameable": {
                    "always_show": False,
                    "allow_name_tag_renaming": False,
                },
            },
            "events": {"dwarfhold:as_slot_%d" % n: marker_event(n) for n in SLOTS},
        },
    }


def client_npc(role, entity_id, base, overlay):
    return {
        "format_version": "1.10.0",
        "minecraft:client_entity": {
            "description": {
                "identifier": "dwarfhold:%s" % entity_id,
                "materials": {"default": "entity_alphatest"},
                "textures": {"default": "textures/entity/%s" % role},
                "geometry": {"default": "geometry.dwarf_body"},
                "render_controllers": ["controller.render.dwarf_npc"],
                "spawn_egg": {"base_color": base, "overlay_color": overlay},
                "animations": {
                    "idle": "animation.dwarf_body.idle",
                    "walk": "animation.dwarf_body.walk",
                    "look_at_target": "animation.dwarf_body.look_at_target",
                    "work": "animation.dwarf_body.work",
                    "mine": "animation.dwarf_body.mine",
                    "wave": "animation.dwarf_body.wave",
                    "sleep": "animation.dwarf_body.sleep",
                    "carry": "animation.dwarf_body.carry",
                    "move": "controller.animation.dwarf_body.move",
                },
                "scripts": {"animate": ["move"]},
            }
        },
    }


def client_marker():
    return {
        "format_version": "1.10.0",
        "minecraft:client_entity": {
            "description": {
                "identifier": "dwarfhold:path_marker",
                "materials": {"default": "entity_alphatest"},
                "textures": {"default": "textures/entity/marker"},
                "geometry": {"default": "geometry.dwarf_marker"},
                "render_controllers": ["controller.render.dwarf_npc"],
            }
        },
    }


def item(identifier, stack, icon, extra, category="items", group=None):
    menu = {"category": category}
    if group:
        menu["group"] = group
    components = {
        "minecraft:max_stack_size": stack,
        "minecraft:icon": {"textures": {"default": icon}},
        "minecraft:display_name": {"value": "item.%s.name" % identifier},
    }
    components.update(extra)
    return {
        "format_version": "1.21.0",
        "minecraft:item": {
            "description": {"identifier": identifier, "menu_category": menu},
            "components": components,
        },
    }


def shaped(identifier, pattern, key, result):
    return {
        "format_version": "1.12",
        "minecraft:recipe_shaped": {
            "description": {"identifier": identifier},
            "tags": ["crafting_table"],
            "pattern": pattern,
            "key": {k: {"item": v} for k, v in key.items()},
            "result": {"item": result, "count": 1},
        },
    }


def shapeless(identifier, ingredients, result):
    return {
        "format_version": "1.12",
        "minecraft:recipe_shapeless": {
            "description": {"identifier": identifier},
            "tags": ["crafting_table"],
            "ingredients": [{"item": item_id} for item_id in ingredients],
            "result": {"item": result, "count": 1},
        },
    }


def manifests():
    dump(
        BP / "manifest.json",
        {
            "format_version": 2,
            "header": {
                "name": "Stoneward Holds Behaviors",
                "description": DESC,
                "uuid": "c33f5714-3785-47fa-93c9-7a4b418ab8e9",
                "version": [1, 5, 0],
                "min_engine_version": [1, 26, 0],
            },
            "modules": [
                {
                    "type": "data",
                    "uuid": "045d6ccb-a1dd-4aa5-ac15-4ea0a35abc84",
                    "version": [1, 5, 0],
                },
                {
                    "type": "script",
                    "language": "javascript",
                    "uuid": "2693785c-fd00-4abf-bdcb-3b0ef4051e69",
                    "entry": "scripts/main.js",
                    "version": [1, 5, 0],
                },
            ],
            "dependencies": [
                {
                    "uuid": "6efa74ba-7573-4309-b9c7-a6dac3303398",
                    "version": [1, 5, 0],
                },
                {"module_name": "@minecraft/server", "version": "2.9.0"},
            ],
        },
    )
    dump(
        RP / "manifest.json",
        {
            "format_version": 2,
            "header": {
                "name": "Stoneward Holds Resources",
                "description": DESC,
                "uuid": "6efa74ba-7573-4309-b9c7-a6dac3303398",
                "version": [1, 5, 0],
                "min_engine_version": [1, 26, 0],
            },
            "modules": [
                {
                    "type": "resources",
                    "uuid": "5a2d559d-d121-4c8f-9281-070ebffc4c0f",
                    "version": [1, 5, 0],
                }
            ],
        },
    )


def items_and_recipes():
    dump(
        BP / "items" / "delving_charter.json",
        item(
            "dwarfhold:delving_charter",
            1,
            "delving_charter",
            {
                "minecraft:glint": True,
                "minecraft:use_modifiers": {"use_duration": 0.2, "movement_modifier": 0.4},
            },
        ),
    )
    dump(
        BP / "items" / "rune_seal.json",
        item(
            "dwarfhold:rune_seal",
            16,
            "rune_seal",
            {
                "minecraft:glint": True,
                "minecraft:use_modifiers": {"use_duration": 1.0, "movement_modifier": 0.5},
            },
        ),
    )
    dump(
        BP / "items" / "waybread.json",
        item(
            "dwarfhold:waybread",
            16,
            "waybread",
            {
                "minecraft:use_animation": "eat",
                "minecraft:use_modifiers": {
                    "use_duration": 1.6,
                    "movement_modifier": 0.35,
                },
                "minecraft:food": {
                    "nutrition": 8,
                    "saturation_modifier": 0.8,
                    "can_always_eat": False,
                },
            },
        ),
    )
    dump(
        BP / "items" / "hold_axe.json",
        item(
            "dwarfhold:hold_axe",
            1,
            "hold_axe",
            {
                "minecraft:hand_equipped": True,
                "minecraft:damage": {"value": 7},
                "minecraft:durability": {
                    "max_durability": 250,
                    "damage_chance": {"min": 60, "max": 100},
                },
                "minecraft:enchantable": {"slot": "sword", "value": 10},
            },
        ),
    )
    dump(
        BP / "items" / "dwarf_helm.json",
        item(
            "dwarfhold:dwarf_helm",
            1,
            "dwarf_helm",
            {
                "minecraft:wearable": {
                    "slot": "slot.armor.head",
                    "protection": 2,
                },
                "minecraft:durability": {
                    "max_durability": 165,
                    "damage_chance": {"min": 60, "max": 100},
                },
                "minecraft:enchantable": {"slot": "armor_head", "value": 9},
            },
            category="equipment",
            group="itemGroup.name.helmet",
        ),
    )
    dump(
        BP / "recipes" / "delving_charter.json",
        shaped(
            "dwarfhold:delving_charter",
            [" P ", " I ", " C "],
            {
                "P": "minecraft:paper",
                "I": "minecraft:iron_ingot",
                "C": "minecraft:cobbled_deepslate",
            },
            "dwarfhold:delving_charter",
        ),
    )
    dump(
        BP / "recipes" / "waybread.json",
        shapeless(
            "dwarfhold:waybread",
            ["minecraft:bread", "minecraft:sweet_berries"],
            "dwarfhold:waybread",
        ),
    )
    dump(
        BP / "recipes" / "rune_seal.json",
        shapeless(
            "dwarfhold:rune_seal",
            ["minecraft:amethyst_shard", "minecraft:iron_ingot"],
            "dwarfhold:rune_seal",
        ),
    )
    dump(
        BP / "recipes" / "hold_axe.json",
        shaped(
            "dwarfhold:hold_axe",
            ["II ", "IS ", " S "],
            {"I": "minecraft:iron_ingot", "S": "minecraft:stick"},
            "dwarfhold:hold_axe",
        ),
    )
    dump(
        BP / "recipes" / "dwarf_helm.json",
        shaped(
            "dwarfhold:dwarf_helm",
            ["III", "I I"],
            {"I": "minecraft:iron_ingot"},
            "dwarfhold:dwarf_helm",
        ),
    )


def lang_and_textures():
    lines = [
        "## Stoneward Holds — lamp-lit halls under the ridge.",
        "",
    ]
    for role, entity_id, name, _base, _overlay in ROLES:
        lines.append("entity.dwarfhold:%s.name=%s" % (entity_id, name))
        lines.append(
            "item.spawn_egg.entity.dwarfhold:%s.name=Spawn %s" % (entity_id, name)
        )
    lines.append("entity.dwarfhold:dwarf_child.name=Hold-child")
    lines.append("entity.dwarfhold:path_marker.name=Path Mark")
    lines.append("")
    names = {
        "delving_charter": "Delving Charter",
        "rune_seal": "Rune Seal",
        "waybread": "Waybread",
        "hold_axe": "Hold Axe",
        "dwarf_helm": "Ridge Helm",
    }
    texture_data = {}
    for key, label in names.items():
        lines.append("item.dwarfhold:%s.name=%s" % (key, label))
        lines.append("item.dwarfhold:%s=%s" % (key, label))
        texture_data[key] = {"textures": "textures/items/%s" % key}
    dump_text = "\n".join(lines) + "\n"
    lang_path = RP / "texts" / "en_US.lang"
    lang_path.parent.mkdir(parents=True, exist_ok=True)
    lang_path.write_text(dump_text, encoding="utf-8")
    dump(
        RP / "texts" / "languages.json",
        ["en_US"],
    )
    dump(
        RP / "textures" / "item_texture.json",
        {
            "resource_pack_name": "dwarfhold_rp",
            "texture_name": "atlas.items",
            "texture_data": texture_data,
        },
    )


def main():
    manifests()
    for role, entity_id, _name, base, overlay in ROLES:
        dump(BP / "entities" / ("%s.json" % entity_id), npc_entity(role, entity_id))
        dump(
            RP / "entity" / ("%s.entity.json" % entity_id),
            client_npc(role, entity_id, base, overlay),
        )
        dump(
            BP / "trading" / "economy_trades" / ("%s_trades.json" % role),
            trade_table(TRADES[role]),
        )
    dump(BP / "entities" / "path_marker.json", path_marker())
    dump(RP / "entity" / "path_marker.entity.json", client_marker())
    items_and_recipes()
    lang_and_textures()

    json_files = list(BP.rglob("*.json")) + list(RP.rglob("*.json"))
    bad = []
    for path in json_files:
        if "scripts" in path.parts:
            continue
        try:
            json.loads(path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as err:
            bad.append("%s: %s" % (path, err))
    owned = [p for p in json_files if "scripts" not in p.parts]
    print("json_files", len(owned))
    print("parse_errors", len(bad))
    for line in bad:
        print(line)
    for role, trades in TRADES.items():
        if not 4 <= len(trades) <= 6:
            print("trade_count", role, len(trades))
        gives_emerald = any(
            g["item"] == "minecraft:emerald"
            for t in trades
            for g in t["gives"]
        )
        wants_emerald = any(
            w["item"] == "minecraft:emerald"
            for t in trades
            for w in t["wants"]
        )
        if not gives_emerald or not wants_emerald:
            print("trade_emerald", role, gives_emerald, wants_emerald)


if __name__ == "__main__":
    main()
