// One Mapas - Deus (requer One Mapas Official Mods Container)
// Tem os poderes de TODAS as racas, sem as fraquezas. SOMENTE OPERADORES.
import { world, system, Player, ItemStack, EntityDamageCause } from "@minecraft/server";
import { registrar, temRaca, transformado, efeito, particula, som, vizinhos, curar } from "./omomc.js";

registrar({
  id: "deus", nome: "Deus", cor: "§b", transformacao: "Forma Divina", permissao: "op",
  descricao: ["Tem os poderes de todas as racas.", "Sempre voa (segure pular) e nao tem fraquezas.",
    "Forma Divina: gigante, rugido com raios", "e aura que cura os aliados.", "SOMENTE OPERADORES."],
  escala: [1.0, 1.6], voa: [true, true], inimigos: ["vampiro", "lobisomem", "orc", "elfo", "anao", "fada"],
}, {
  tick(p, t) {
    efeito(p, "night_vision");
    efeito(p, "regeneration", t ? 2 : 1);
    efeito(p, "strength", t ? 3 : 1);
    efeito(p, "speed", t ? 2 : 1);
    efeito(p, "haste", 2);
    efeito(p, "resistance", t ? 2 : 1);
    efeito(p, "fire_resistance");
    efeito(p, "water_breathing");
    efeito(p, "jump_boost", 1);
    efeito(p, "saturation", 0, 2);
    efeito(p, "health_boost", t ? 9 : 4, 100);
    p.extinguishFire(false);
    if (Math.random() < 0.5) particula(p, "minecraft:endrod", 1, 2);
    if (!t) return;
    particula(p, "minecraft:totem_particle", 3, 3);
    // aura da fada: cura aliados
    for (const e of vizinhos(p, 10)) {
      if (e instanceof Player) e.addEffect("regeneration", 60, { amplifier: 1 });
    }
  },
  aoTransformar(p) {
    som(p, "mob.ravager.roar", 2, 0.6);
    som(p, "beacon.activate", 2, 1);
    try { p.dimension.spawnEntity("minecraft:lightning_bolt", p.location); } catch { }
    particula(p, "minecraft:totem_particle", 30, 3);
    p.sendMessage("§bO poder de todas as racas desperta em voce!");
    // rugido divino do orc + raios (nao atinge jogadores)
    for (const e of vizinhos(p, 8)) {
      if (e instanceof Player) continue;
      try {
        e.applyDamage(10, { cause: EntityDamageCause.entityAttack, damagingEntity: p });
        const dx = e.location.x - p.location.x, dz = e.location.z - p.location.z;
        const d = Math.hypot(dx, dz) || 1;
        e.applyKnockback({ x: (dx / d) * 1.8, z: (dz / d) * 1.8 }, 0.6);
        e.dimension.spawnParticle("minecraft:knockback_roar_particle", e.location);
      } catch { }
    }
  },
  aoDestransformar(p) {
    p.removeEffect("health_boost");
    som(p, "beacon.deactivate", 1.5, 1);
  },
});

// Ataques de todas as racas: roubo de vida (vampiro) + mordida (lobisomem)
world.afterEvents.entityHurt.subscribe((ev) => {
  const at = ev.damageSource.damagingEntity;
  const vitima = ev.hurtEntity;
  if (temRaca(at, "deus") && ev.damageSource.cause === EntityDamageCause.entityAttack) {
    curar(at, ev.damage * (transformado(at) ? 0.5 : 0.25));
    try { vitima.addEffect("wither", 40, { amplifier: 0 }); } catch { }
  }
  // sem fraquezas: devolve dano de queda e fogo
  if (temRaca(vitima, "deus")) {
    const c = ev.damageSource.cause;
    if (c === EntityDamageCause.fall || c === EntityDamageCause.fire || c === EntityDamageCause.fireTick
        || c === EntityDamageCause.lava || c === EntityDamageCause.drowning || c === EntityDamageCause.starve) {
      curar(vitima, ev.damage);
    }
  }
});

// Flechas do elfo (dobro)
world.afterEvents.projectileHitEntity.subscribe((ev) => {
  if (!temRaca(ev.source, "deus") || ev.projectile.typeId !== "minecraft:arrow") return;
  const alvo = ev.getEntityHit().entity;
  if (!alvo) return;
  const extra = transformado(/** @type {any} */ (ev.source)) ? 8 : 4;
  system.run(() => { if (alvo.isValid) alvo.applyDamage(extra, { cause: EntityDamageCause.projectile }); });
});

// Minerio em dobro do anao (50%)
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
  if (!temRaca(ev.player, "deus")) return;
  const drop = MINERIOS[/** @type {keyof typeof MINERIOS} */ (ev.brokenBlockPermutation.type.id.replace("minecraft:", ""))];
  if (!drop || Math.random() >= 0.5) return;
  const l = ev.block.location;
  ev.dimension.spawnItem(new ItemStack(drop, 1), { x: l.x + 0.5, y: l.y + 0.5, z: l.z + 0.5 });
});
