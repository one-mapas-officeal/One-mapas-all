// One Mapas - Vampiro (requer One Mapas Official Mods Container)
import { world, EntityDamageCause, system } from "@minecraft/server";
import { registrar, temRaca, transformado, efeito, particula, som, ehNoite, ehDia, armaNaMao, capacete, curar, soboCeu } from "./omomc.js";

registrar({
  id: "vampiro", nome: "Vampiro", cor: "§5", transformacao: "Forma de Morcego",
  descricao: ["Rouba vida ao atacar.", "Forte a noite, queima ao sol (use capacete).", "Morcego: voa (segure pular) e ve no escuro.", "Fraqueza: estacas (armas de madeira)."],
  escala: [1.0, 0.35], voa: [false, true], inimigos: ["lobisomem"],
}, {
  tick(p, t) {
    efeito(p, "night_vision");
    if (ehNoite(p)) { efeito(p, "strength", 0); efeito(p, "speed", 0); }
    if (t) {
      efeito(p, "speed", 1);
      if (Math.random() < 0.15) som(p, "mob.bat.idle", 0.6, 1.2);
      particula(p, "minecraft:dragon_breath_trail", 2, 0.5);
    }
    // Sol: queima sem capacete (na forma de morcego sempre queima)
    if (ehDia(p) && soboCeu(p) && !p.isInWater && !world.getDynamicProperty("omomc:chuva")) {
      if (t || capacete(p) === "") {
        p.setOnFire(t ? 4 : 2, true);
        efeito(p, "weakness", 0);
        try { p.onScreenDisplay.setActionBar("§6O sol queima sua pele!"); } catch { }
      }
    }
  },
  aoTransformar(p) {
    som(p, "mob.bat.takeoff", 1.5, 0.8);
    particula(p, "minecraft:dragon_breath_trail", 25, 2);
    particula(p, "minecraft:campfire_smoke_particle", 8, 2);
    p.sendMessage("§5Segure PULAR para voar, AGACHAR para descer.");
  },
  aoDestransformar(p) {
    som(p, "mob.bat.death", 1, 0.6);
    particula(p, "minecraft:campfire_smoke_particle", 6, 2);
  },
});

world.afterEvents.entityHurt.subscribe((ev) => {
  const vitima = ev.hurtEntity;
  const at = ev.damageSource.damagingEntity;
  // Roubo de vida
  if (temRaca(at, "vampiro") && ev.damageSource.cause === EntityDamageCause.entityAttack
      && !vitima.typeId.includes("skeleton") && !vitima.typeId.includes("zombie")) {
    curar(at, ev.damage * (transformado(at) ? 0.5 : 0.25));
    try { at.addEffect("saturation", 2, { amplifier: 0, showParticles: false }); } catch { }
    try { vitima.dimension.spawnParticle("minecraft:critical_hit_emitter", vitima.location); } catch { }
  }
  // Estaca: armas de madeira causam dano dobrado
  if (temRaca(vitima, "vampiro") && armaNaMao(at).startsWith("minecraft:wooden_")) {
    system.run(() => { if (vitima.isValid) vitima.applyDamage(ev.damage, { cause: EntityDamageCause.magic }); });
    try { vitima.onScreenDisplay.setActionBar("§cUma estaca!"); } catch { }
  }
});

// chuva protege do sol
world.afterEvents.weatherChange.subscribe((ev) => {
  world.setDynamicProperty("omomc:chuva", ev.newWeather !== "Clear");
});
