// One Mapas - Orc (requer One Mapas Official Mods Container)
import { world, system, EntityDamageCause } from "@minecraft/server";
import { registrar, temRaca, efeito, particula, som, vizinhos, armaNaMao } from "./omomc.js";

registrar({
  id: "orc", nome: "Orc", cor: "§2", transformacao: "Furia Orc",
  descricao: ["Grande e forte.", "Machados mais pesados.", "Furia: fica gigante e ruge,", "empurrando e ferindo quem esta perto."],
  escala: [1.15, 1.45], voa: [false, false], inimigos: ["elfo", "anao"],
}, {
  tick(p, t) {
    efeito(p, "health_boost", t ? 3 : 1, 100);
    if (t) {
      efeito(p, "strength", 2);
      efeito(p, "resistance", 0);
      efeito(p, "fire_resistance", 0);
      efeito(p, "hunger", 0);
      if (Math.random() < 0.3) particula(p, "minecraft:villager_angry", 1, 2);
      if (Math.random() < 0.04) som(p, "mob.ravager.ambient", 1, 0.7);
    } else {
      efeito(p, "strength", 0);
    }
  },
  aoTransformar(p) {
    som(p, "mob.ravager.roar", 2, 0.7);
    try { p.dimension.spawnParticle("minecraft:knockback_roar_particle", { x: p.location.x, y: p.location.y + 1, z: p.location.z }); } catch { }
    // Rugido: fere e empurra quem esta perto (exceto outros orcs)
    for (const e of vizinhos(p, 5)) {
      if (temRaca(e, "orc")) continue;
      try {
        e.applyDamage(6, { cause: EntityDamageCause.entityAttack, damagingEntity: p });
        const dx = e.location.x - p.location.x, dz = e.location.z - p.location.z;
        const d = Math.hypot(dx, dz) || 1;
        e.applyKnockback({ x: (dx / d) * 1.5, z: (dz / d) * 1.5 }, 0.5);
      } catch { }
    }
  },
  aoDestransformar(p) {
    p.removeEffect("health_boost");
    som(p, "mob.ravager.stun", 1, 0.8);
  },
});

// Machados orcs: +20% de dano
world.afterEvents.entityHurt.subscribe((ev) => {
  const at = ev.damageSource.damagingEntity;
  if (!temRaca(at, "orc") || ev.damageSource.cause !== EntityDamageCause.entityAttack) return;
  if (!armaNaMao(at).endsWith("_axe")) return;
  const vitima = ev.hurtEntity;
  system.run(() => { if (vitima.isValid) vitima.applyDamage(ev.damage * 0.2, { cause: EntityDamageCause.magic }); });
});
