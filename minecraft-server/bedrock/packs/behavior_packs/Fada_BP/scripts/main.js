// One Mapas - Fada (requer One Mapas Official Mods Container)
import { Player } from "@minecraft/server";
import { registrar, efeito, particula, som, vizinhos } from "./omomc.js";

registrar({
  id: "fada", nome: "Fada", cor: "§d", transformacao: "Forma Alada",
  descricao: ["Minuscula e veloz, cai devagar.", "Forma Alada: voa (segure pular).", "Po de fada cura aliados proximos."],
  escala: [0.5, 0.3], voa: [false, true], inimigos: ["orc"],
}, {
  tick(p, t) {
    efeito(p, "speed", t ? 1 : 0);
    efeito(p, "jump_boost", 0);
    // asas: nunca leva dano de queda (cai devagar)
    const v = p.getVelocity();
    if (!p.isOnGround && v.y < -0.4) efeito(p, "slow_falling", 0);
    if (!t) {
      if (Math.random() < 0.3) particula(p, "minecraft:endrod", 1, 1);
      return;
    }
    particula(p, "minecraft:endrod", 4, 1);
    if (Math.random() < 0.1) som(p, "chime.amethyst_block", 0.6, 1.8);
    // po de fada: regeneracao para jogadores num raio de 6 blocos
    efeito(p, "regeneration", 0);
    for (const e of vizinhos(p, 6)) {
      if (e instanceof Player) {
        e.addEffect("regeneration", 60, { amplifier: 0 });
        try { e.dimension.spawnParticle("minecraft:heart_particle", { x: e.location.x, y: e.location.y + 2, z: e.location.z }); } catch { }
      }
    }
  },
  aoTransformar(p) {
    som(p, "chime.amethyst_block", 2, 1.6);
    som(p, "mob.allay.item_taken", 1, 1.4);
    particula(p, "minecraft:endrod", 25, 1);
    p.sendMessage("§dSegure PULAR para voar, AGACHAR para descer.");
  },
  aoDestransformar(p) {
    som(p, "chime.amethyst_block", 1, 0.8);
  },
});
