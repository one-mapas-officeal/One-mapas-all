// One Mapas - Lobisomem (requer One Mapas Official Mods Container)
import { world, MoonPhase, EntityDamageCause, system } from "@minecraft/server";
import { registrar, pedirTransformacao, temRaca, transformado, efeito, particula, som, ehNoite, ehDia, armaNaMao } from "./omomc.js";

registrar({
  id: "lobisomem", nome: "Lobisomem", cor: "§4", transformacao: "Forma de Lobo",
  descricao: ["Humano de dia, fera a noite.", "Lua cheia: transformacao forcada.", "Lobo: forca, velocidade e salto.", "Fraqueza: armas de ouro (prata)."],
  escala: [1.0, 1.3], voa: [false, false], inimigos: ["vampiro"], soNoite: true,
}, {
  tick(p, t) {
    if (!t && ehNoite(p) && world.getMoonPhase() === MoonPhase.FullMoon) {
      p.sendMessage("§4A lua cheia desperta a fera dentro de voce!");
      pedirTransformacao(p, true);
      return;
    }
    if (t && ehDia(p)) { pedirTransformacao(p, false); return; }
    if (t) {
      efeito(p, "strength", 1);
      efeito(p, "speed", 1);
      efeito(p, "jump_boost", 1);
      efeito(p, "night_vision");
      efeito(p, "regeneration", 0);
      efeito(p, "health_boost", 2, 100);
      efeito(p, "hunger", 0); // fome de lobo
      if (Math.random() < 0.05) som(p, "mob.wolf.growl", 1, 0.6);
    } else if (ehNoite(p)) {
      efeito(p, "night_vision"); // sentidos agucados
    }
  },
  aoTransformar(p) {
    som(p, "mob.wolf.growl", 2, 0.5);
    som(p, "mob.wolf.bark", 2, 0.6);
    particula(p, "minecraft:campfire_smoke_particle", 12, 2);
    particula(p, "minecraft:critical_hit_emitter", 3, 2);
  },
  aoDestransformar(p) {
    p.removeEffect("health_boost");
    som(p, "mob.wolf.whine", 1, 0.8);
    particula(p, "minecraft:campfire_smoke_particle", 6, 2);
  },
});

world.afterEvents.entityHurt.subscribe((ev) => {
  const vitima = ev.hurtEntity;
  const at = ev.damageSource.damagingEntity;
  // Fraqueza: ouro ("prata") causa dano dobrado no lobisomem
  if (temRaca(vitima, "lobisomem") && armaNaMao(at).startsWith("minecraft:golden_")) {
    system.run(() => { if (vitima.isValid) vitima.applyDamage(ev.damage, { cause: EntityDamageCause.magic }); });
    try { vitima.onScreenDisplay.setActionBar("§cPrata! Isso queima!"); } catch { }
  }
  // Mordida do lobo: sangramento
  if (temRaca(at, "lobisomem") && transformado(at) && ev.damageSource.cause === EntityDamageCause.entityAttack) {
    try { vitima.addEffect("wither", 40, { amplifier: 0 }); } catch { }
  }
});
