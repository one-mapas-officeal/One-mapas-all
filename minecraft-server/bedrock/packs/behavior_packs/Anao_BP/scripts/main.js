// One Mapas - Anao (requer One Mapas Official Mods Container)
import { world, ItemStack } from "@minecraft/server";
import { registrar, temRaca, transformado, efeito, particula, som } from "./omomc.js";

registrar({
  id: "anao", nome: "Anao", cor: "§6", transformacao: "Furia da Montanha",
  descricao: ["Baixo e robusto.", "Minera rapido, ve no subterraneo.", "25% de chance de minerio em dobro.", "Furia: pele de pedra e forca."],
  escala: [0.72, 0.85], voa: [false, false], inimigos: ["orc"],
}, {
  tick(p, t) {
    efeito(p, "haste", t ? 2 : 0);
    efeito(p, "health_boost", t ? 2 : 0, 100);
    if (p.location.y < 50) efeito(p, "night_vision");
    if (t) {
      efeito(p, "resistance", 1);
      efeito(p, "strength", 0);
      efeito(p, "slowness", 0);
    }
  },
  aoTransformar(p) {
    som(p, "random.anvil_land", 1, 0.6);
    som(p, "armor.equip_netherite", 1.5, 0.8);
    particula(p, "minecraft:critical_hit_emitter", 4, 1);
  },
  aoDestransformar(p) {
    som(p, "armor.equip_netherite", 1, 1.2);
  },
});

const MINERIOS = {
  coal_ore: "minecraft:coal", deepslate_coal_ore: "minecraft:coal",
  iron_ore: "minecraft:raw_iron", deepslate_iron_ore: "minecraft:raw_iron",
  copper_ore: "minecraft:raw_copper", deepslate_copper_ore: "minecraft:raw_copper",
  gold_ore: "minecraft:raw_gold", deepslate_gold_ore: "minecraft:raw_gold",
  diamond_ore: "minecraft:diamond", deepslate_diamond_ore: "minecraft:diamond",
  emerald_ore: "minecraft:emerald", deepslate_emerald_ore: "minecraft:emerald",
  lapis_ore: "minecraft:lapis_lazuli", deepslate_lapis_ore: "minecraft:lapis_lazuli",
  redstone_ore: "minecraft:redstone", deepslate_redstone_ore: "minecraft:redstone",
  lit_redstone_ore: "minecraft:redstone", lit_deepslate_redstone_ore: "minecraft:redstone",
  nether_gold_ore: "minecraft:gold_nugget", quartz_ore: "minecraft:quartz",
};

world.afterEvents.playerBreakBlock.subscribe((ev) => {
  const p = ev.player;
  if (!temRaca(p, "anao")) return;
  const id = ev.brokenBlockPermutation.type.id.replace("minecraft:", "");
  const drop = MINERIOS[/** @type {keyof typeof MINERIOS} */ (id)];
  if (!drop) return;
  if (Math.random() >= (transformado(p) ? 0.5 : 0.25)) return;
  const loc = { x: ev.block.location.x + 0.5, y: ev.block.location.y + 0.5, z: ev.block.location.z + 0.5 };
  ev.dimension.spawnItem(new ItemStack(drop, 1), loc);
  try { ev.dimension.spawnParticle("minecraft:villager_happy", loc); } catch { }
  som(p, "random.orb", 0.7, 1.4);
});
