// COPIA de bedrock/tools/omomc.js - edite la e rode tools/gerar.py
// Biblioteca comum dos mods de raca One Mapas (copiada em cada pack por tools/gerar.py).
// Conversa com o One Mapas Official Mods Container via system.sendScriptEvent.
import { world, system, Player, EquipmentSlot } from "@minecraft/server";

export const TAG_T = "omomc_transformado";

/**
 * Registra a raca no Container e liga os ganchos.
 * @param {{id:string,nome:string,cor:string,transformacao:string,descricao:string[],escala:number[],voa:boolean[],inimigos:string[],soNoite?:boolean,permissao?:string}} def
 * @param {{tick?:(p:Player,t:boolean)=>void, aoTransformar?:(p:Player,forcado:boolean)=>void, aoDestransformar?:(p:Player,forcado:boolean)=>void}} ganchos
 */
export function registrar(def, ganchos) {
  const enviar = () => system.sendScriptEvent("omomc:registrar", JSON.stringify(def));
  system.run(enviar);
  system.runTimeout(enviar, 40);
  system.afterEvents.scriptEventReceive.subscribe((ev) => {
    if (ev.id === "omomc:pedir_registro") {
      enviar();
    } else if (ev.id === "omomc:transformou") {
      try {
        const d = JSON.parse(ev.message);
        if (d.raca !== def.id) return;
        const p = world.getEntity(d.jogador);
        if (!(p instanceof Player)) return;
        if (d.transformado) ganchos.aoTransformar?.(p, !!d.forcado);
        else ganchos.aoDestransformar?.(p, !!d.forcado);
      } catch (e) { console.warn(`[OneMapas/${def.id}] ${e}`); }
    }
  }, { namespaces: ["omomc"] });
  system.runInterval(() => {
    for (const p of world.getAllPlayers()) {
      if (!p.hasTag("omomc_raca_" + def.id)) continue;
      try { ganchos.tick?.(p, p.hasTag(TAG_T)); } catch (e) { console.warn(`[OneMapas/${def.id}] ${e}`); }
    }
  }, 20);
}

/** Pede ao Container para transformar (forcado = ignora espera e horario). */
export function pedirTransformacao(/** @type {Player} */ p, /** @type {boolean} */ estado) {
  system.sendScriptEvent("omomc:pedido_transformar", JSON.stringify({ jogador: p.id, estado, forcado: true }));
}

/**
 * @param {any} e @param {string} id
 * @returns {e is Player}
 */
export function temRaca(e, id) {
  return e instanceof Player && e.hasTag("omomc_raca_" + id);
}

/** @param {Player} p */
export function transformado(p) {
  return p.hasTag(TAG_T);
}

/** Efeito curto e silencioso, renovado a cada segundo. */
export function efeito(/** @type {Player} */ p, /** @type {string} */ id, nivel = 0, duracao = 60) {
  p.addEffect(id, id === "night_vision" ? 300 : duracao, { amplifier: nivel, showParticles: false });
}

export function particula(/** @type {Player} */ p, /** @type {string} */ id, qtd = 1, altura = 1) {
  for (let i = 0; i < qtd; i++) {
    try {
      p.dimension.spawnParticle(id, {
        x: p.location.x + (Math.random() - 0.5),
        y: p.location.y + altura * Math.random() + 0.2,
        z: p.location.z + (Math.random() - 0.5),
      });
    } catch { }
  }
}

export function som(/** @type {Player} */ p, /** @type {string} */ id, volume = 1, tom = 1) {
  try { p.dimension.playSound(id, p.location, { volume, pitch: tom }); } catch { }
}

/** @param {Player} p */
export function ehNoite(p) {
  const t = world.getTimeOfDay();
  return p.dimension.id === "minecraft:overworld" && t >= 13000 && t <= 23000;
}

/** @param {Player} p */
export function ehDia(p) {
  const t = world.getTimeOfDay();
  return p.dimension.id === "minecraft:overworld" && (t < 12300 || t > 23850);
}

/** Item na mao principal (typeId) de um jogador, ou "". @param {any} e */
export function armaNaMao(e) {
  if (!(e instanceof Player)) return "";
  const eq = e.getComponent("minecraft:equippable");
  return eq?.getEquipment(EquipmentSlot.Mainhand)?.typeId ?? "";
}

/** @param {Player} p */
export function capacete(p) {
  const eq = p.getComponent("minecraft:equippable");
  return eq?.getEquipment(EquipmentSlot.Head)?.typeId ?? "";
}

export function curar(/** @type {Player} */ p, /** @type {number} */ qtd) {
  const h = p.getComponent("minecraft:health");
  if (h) h.setCurrentValue(Math.min(h.effectiveMax, h.currentValue + qtd));
}

/** Ceu aberto sobre a cabeca. @param {Player} p */
export function soboCeu(p) {
  try {
    const topo = p.dimension.getTopmostBlock({ x: p.location.x, z: p.location.z });
    return !topo || topo.location.y < p.location.y + 1;
  } catch { return false; }
}

/** Entidades vivas perto (exceto o proprio). @param {Player} p @param {number} raio */
export function vizinhos(p, raio) {
  return p.dimension.getEntities({ location: p.location, maxDistance: raio })
    .filter((e) => e.id !== p.id && e.getComponent("minecraft:health") !== undefined);
}
