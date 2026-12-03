// One Mapas - Elfo (requer One Mapas Official Mods Container)
import { world, system, EntityDamageCause } from "@minecraft/server";
import { registrar, temRaca, transformado, efeito, particula, som, ehNoite } from "./omomc.js";

registrar({
  id: "elfo", nome: "Elfo", cor: "§a", transformacao: "Graca Elfica",
  descricao: ["Alto e agil, salta mais alto.", "Flechas mais fortes.", "Graca Elfica: invisivel e veloz,", "flechas com o dobro de dano."],
  escala: [1.08, 1.08], voa: [false, false], inimigos: ["orc"],
}, {
  tick(p, t) {
    efeito(p, "jump_boost", t ? 2 : 0);
    if (ehNoite(p)) efeito(p, "night_vision");
    if (t) {
      efeito(p, "speed", 2);
      efeito(p, "invisibility", 0);
      efeito(p, "regeneration", 0);
      if (Math.random() < 0.4) particula(p, "minecraft:cherry_leaves_particle", 1, 2);
    } else {
      efeito(p, "speed", 0);
    }
  },
  aoTransformar(p) {
    som(p, "mob.evocation_illager.cast_spell", 1.5, 1.4);
    particula(p, "minecraft:villager_happy", 12, 2);
    particula(p, "minecraft:cherry_leaves_particle", 10, 2);
  },
  aoDestransformar(p) {
    p.removeEffect("invisibility");
  },
});

// Flechas elficas: dano extra
world.afterEvents.projectileHitEntity.subscribe((ev) => {
  const elfo = ev.source;
  if (!temRaca(elfo, "elfo") || ev.projectile.typeId !== "minecraft:arrow") return;
  const alvo = ev.getEntityHit().entity;
  if (!alvo) return;
  const extra = transformado(/** @type {any} */ (elfo)) ? 5 : 2;
  system.run(() => {
    if (alvo.isValid) alvo.applyDamage(extra, { cause: EntityDamageCause.projectile });
  });
  try { alvo.dimension.spawnParticle("minecraft:villager_happy", alvo.location); } catch { }
});
