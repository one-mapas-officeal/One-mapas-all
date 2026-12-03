// One Mapas Official Mods Container (Bedrock)
// Nucleo que interliga os mods de racas: registro, escolha de raca, transformacao,
// tamanho (escala), voo, rivalidades e menu.
//
// Protocolo entre packs (system.sendScriptEvent):
//   omomc:registrar          (mod -> nucleo)  JSON da raca
//   omomc:pedir_registro     (nucleo -> mods) pede que os mods se registrem de novo
//   omomc:pedido_transformar (mod -> nucleo)  {jogador, estado, forcado}
//   omomc:transformou        (nucleo -> mods) {jogador, raca, transformado, forcado}
//   omomc:raca_definida      (nucleo -> mods) {jogador, raca, anterior}
// A raca do jogador fica em tags: "omomc_raca_<id>" e "omomc_transformado".

import { world, system, Player, EntityDamageCause, PlayerPermissionLevel } from "@minecraft/server";
import { ActionFormData, MessageFormData } from "@minecraft/server-ui";
import { ESCALAS } from "./escalas.js";

const TAG_RACA = "omomc_raca_";
const TAG_T = "omomc_transformado";
const TAG_KIT = "omomc_recebeu_kit";
const COOLDOWN_TICKS = 100;
const MULT_RIVALIDADE = 0.25;

/** @type {Map<string, any>} */
const racas = new Map();
/** @type {Map<string, number>} */
const cooldowns = new Map();

// ---------------- utilitarios ----------------

/** @param {Player} p */
function idRaca(p) {
  for (const t of p.getTags()) if (t.startsWith(TAG_RACA)) return t.slice(TAG_RACA.length);
  return undefined;
}

/** @param {Player} p */
function racaDe(p) {
  const id = idRaca(p);
  return id ? racas.get(id) : undefined;
}

/** Raca com "permissao": "op" so pode ser pega por operadores (ex.: Deus). @param {Player} p @param {any} r */
function permitida(p, r) {
  return !r || r.permissao !== "op" || p.playerPermissionLevel === PlayerPermissionLevel.Operator;
}

/** @param {Player} p */
function transformado(p) {
  return p.hasTag(TAG_T);
}

function ehNoite() {
  const t = world.getTimeOfDay();
  return t >= 13000 && t <= 23000;
}

/** @param {Player} p @param {string} txt */
function barra(p, txt) {
  try { p.onScreenDisplay.setActionBar(txt); } catch { }
}

/** @param {Player} p */
function aplicarEscala(p) {
  const r = racaDe(p);
  let alvo = 1.0;
  if (r && Array.isArray(r.escala)) alvo = transformado(p) ? r.escala[1] : r.escala[0];
  let melhor = ESCALAS[0];
  for (const e of ESCALAS) if (Math.abs(e - alvo) < Math.abs(melhor - alvo)) melhor = e;
  try { p.triggerEvent(`omomc:escala_${Math.round(melhor * 100)}`); } catch (e) { console.warn("[OneMapas] escala: " + e); }
}

/** @param {string} id @param {any} dados */
function enviar(id, dados) {
  system.sendScriptEvent(id, JSON.stringify(dados));
}

function permitirTroca() {
  const v = world.getDynamicProperty("omomc:permitir_troca");
  return v === undefined ? true : v === true;
}

// ---------------- raca ----------------

/** @param {Player} p @param {any} nova */
function definirRaca(p, nova) {
  const anterior = idRaca(p);
  if (anterior && transformado(p)) transformar(p, false, true);
  for (const t of p.getTags()) if (t.startsWith(TAG_RACA)) p.removeTag(t);
  p.removeTag(TAG_T);
  if (nova) {
    p.addTag(TAG_RACA + nova.id);
    p.sendMessage(`§6Agora voce e ${nova.cor}${nova.nome}§6! Use o §dAmuleto de Transformacao§6 para: §d${nova.transformacao}`);
    p.dimension.playSound("random.levelup", p.location);
    try { p.dimension.spawnParticle("minecraft:totem_particle", { x: p.location.x, y: p.location.y + 1, z: p.location.z }); } catch { }
  } else {
    p.sendMessage("§7Voce nao pertence mais a nenhuma raca.");
  }
  aplicarEscala(p);
  enviar("omomc:raca_definida", { jogador: p.id, raca: nova ? nova.id : null, anterior: anterior ?? null });
}

/** @param {Player} p @param {boolean} estado @param {boolean} forcado */
function transformar(p, estado, forcado) {
  const r = racaDe(p);
  if (!r || transformado(p) === estado) return false;
  if (!forcado) {
    const agora = system.currentTick;
    const ultimo = cooldowns.get(p.id) ?? -99999;
    if (agora - ultimo < COOLDOWN_TICKS) {
      barra(p, `§cAguarde ${Math.ceil((COOLDOWN_TICKS - (agora - ultimo)) / 20)}s para transformar de novo.`);
      return false;
    }
    if (estado && r.soNoite && (!ehNoite() || p.dimension.id !== "minecraft:overworld")) {
      barra(p, "§cSua transformacao so desperta a noite...");
      return false;
    }
    cooldowns.set(p.id, agora);
  }
  if (estado) p.addTag(TAG_T);
  else p.removeTag(TAG_T);
  aplicarEscala(p);
  if (!estado) {
    p.removeEffect("levitation");
    barra(p, "§7Voce voltou a forma normal.");
  } else {
    try {
      p.onScreenDisplay.setTitle(`${r.cor}${r.transformacao}`, {
        subtitle: `§7${r.nome}`, fadeInDuration: 5, stayDuration: 40, fadeOutDuration: 10,
      });
    } catch { }
  }
  try {
    p.dimension.spawnParticle("minecraft:campfire_smoke_particle", { x: p.location.x, y: p.location.y + 1, z: p.location.z });
  } catch { }
  enviar("omomc:transformou", { jogador: p.id, raca: r.id, transformado: estado, forcado });
  return true;
}

// ---------------- menu ----------------

/** @param {Player} p */
async function abrirMenu(p, tentativa = 0) {
  if (racas.size === 0) {
    p.sendMessage("§cNenhum mod de raca instalado. Ative Lobisomem, Vampiro, Anao, Fada, Elfo ou Orc no mundo.");
    return;
  }
  const lista = [...racas.values()];
  const atual = idRaca(p);
  const form = new ActionFormData().title("§5Escolha sua raca").body("§7One Mapas Official Mods Container\n§7Toque em uma raca para ver detalhes.");
  for (const r of lista) {
    const op = r.permissao === "op" ? (permitida(p, r) ? " §b(op)" : " §4(somente operadores)") : "";
    form.button(`${r.cor}${r.nome}${r.id === atual ? " §a(atual)" : ""}${op}\n§8${r.transformacao}`);
  }
  if (atual) form.button("§cRemover minha raca");
  const res = await form.show(p);
  if (res.canceled) {
    if (res.cancelationReason === "UserBusy" && tentativa < 5) system.runTimeout(() => abrirMenu(p, tentativa + 1), 40);
    return;
  }
  const i = res.selection ?? -1;
  if (i === lista.length && atual) {
    if (!permitirTroca()) { p.sendMessage("§cNeste mundo a escolha de raca e permanente."); return; }
    definirRaca(p, undefined);
    return;
  }
  const r = lista[i];
  if (!r) return;
  const detalhes = [
    ...(r.descricao ?? []).map((/** @type {string} */ l) => "§7- " + l),
    `§dTransformacao: ${r.transformacao}`,
    (r.inimigos && r.inimigos.length) ? `§cInimigos: ${r.inimigos.join(", ")}` : "",
  ].join("\n");
  const conf = await new MessageFormData()
    .title(`${r.cor}${r.nome}`)
    .body(detalhes)
    .button1("§aEscolher")
    .button2("Voltar")
    .show(p);
  if (conf.canceled || conf.selection !== 0) { system.run(() => abrirMenu(p)); return; }
  if (r.id === atual) { p.sendMessage(`§eVoce ja e ${r.nome}.`); return; }
  if (!permitida(p, r)) { p.sendMessage(`§cSomente operadores podem pegar a raca ${r.nome}.`); return; }
  if (atual && !permitirTroca()) { p.sendMessage("§cNeste mundo a escolha de raca e permanente."); return; }
  definirRaca(p, r);
}

// ---------------- eventos ----------------

system.afterEvents.scriptEventReceive.subscribe((ev) => {
  const p = ev.sourceEntity instanceof Player ? ev.sourceEntity : undefined;
  switch (ev.id) {
    case "omomc:registrar": {
      try {
        const def = JSON.parse(ev.message);
        if (!def.id) return;
        const nova = !racas.has(def.id);
        racas.set(def.id, def);
        if (nova) console.info(`[OneMapas] Raca registrada: ${def.nome} (${def.id})`);
        for (const pl of world.getAllPlayers()) if (idRaca(pl) === def.id) aplicarEscala(pl);
      } catch (e) { console.warn("[OneMapas] registro invalido: " + e); }
      break;
    }
    case "omomc:pedido_transformar": {
      try {
        const d = JSON.parse(ev.message);
        const alvo = world.getEntity(d.jogador);
        if (alvo instanceof Player) transformar(alvo, !!d.estado, !!d.forcado);
      } catch { }
      break;
    }
    // comandos: /scriptevent omomc:menu | omomc:transformar | omomc:lista | omomc:permanente <true|false>
    case "omomc:menu": if (p) abrirMenu(p); break;
    case "omomc:transformar": if (p) alternar(p); break;
    case "omomc:lista": {
      const txt = `§6Racas instaladas (${racas.size}): ` + [...racas.values()].map((r) => `${r.cor}${r.nome}`).join("§7, ");
      if (p) p.sendMessage(txt); else world.sendMessage(txt);
      break;
    }
    case "omomc:permanente": {
      const v = ev.message.trim() === "true";
      world.setDynamicProperty("omomc:permitir_troca", !v);
      world.sendMessage(v ? "§6[One Mapas] Escolha de raca agora e permanente." : "§6[One Mapas] Jogadores podem trocar de raca.");
      break;
    }
  }
});

/** @param {Player} p */
function alternar(p) {
  if (!racaDe(p)) {
    if (idRaca(p)) p.sendMessage("§cO mod da sua raca nao esta ativo neste mundo.");
    else abrirMenu(p);
    return;
  }
  transformar(p, !transformado(p), false);
}

world.afterEvents.itemUse.subscribe((ev) => {
  const id = ev.itemStack.typeId;
  if (id === "omomc:grimorio") abrirMenu(ev.source);
  else if (id === "omomc:amuleto") alternar(ev.source);
});

world.afterEvents.playerSpawn.subscribe((ev) => {
  const p = ev.player;
  system.runTimeout(() => {
    if (!p.isValid) return;
    aplicarEscala(p);
    if (!ev.initialSpawn) return;
    if (!p.hasTag(TAG_KIT)) {
      p.addTag(TAG_KIT);
      try {
        p.runCommand("give @s omomc:grimorio");
        p.runCommand("give @s omomc:amuleto");
      } catch { }
      p.sendMessage("§6[One Mapas] Voce recebeu o §dGrimorio das Racas§6 e o §dAmuleto de Transformacao§6!");
    }
    if (!idRaca(p) && racas.size > 0) abrirMenu(p);
  }, 60);
});

world.afterEvents.entityDie.subscribe((ev) => {
  const p = ev.deadEntity;
  if (p instanceof Player && transformado(p)) transformar(p, false, true);
}, { entityTypes: ["minecraft:player"] });

world.afterEvents.playerLeave.subscribe((ev) => cooldowns.delete(ev.playerId));

// Rivalidades entre racas: +25% de dano contra raca inimiga.
world.afterEvents.entityHurt.subscribe((ev) => {
  const atacante = ev.damageSource.damagingEntity;
  const vitima = ev.hurtEntity;
  if (!(atacante instanceof Player) || !(vitima instanceof Player)) return;
  const ra = racaDe(atacante);
  const rv = racaDe(vitima);
  if (!ra || !rv || !Array.isArray(ra.inimigos) || !ra.inimigos.includes(rv.id)) return;
  system.run(() => {
    if (vitima.isValid) vitima.applyDamage(ev.damage * MULT_RIVALIDADE, { cause: EntityDamageCause.magic });
  });
}, { entityTypes: ["minecraft:player"] });

// Voo (fada, vampiro morcego...): segurar PULAR sobe, AGACHAR desce, solto = planar.
system.runInterval(() => {
  for (const p of world.getAllPlayers()) {
    const r = racaDe(p);
    if (!r || !Array.isArray(r.voa) || !r.voa[transformado(p) ? 1 : 0]) continue;
    if (p.isJumping) {
      p.addEffect("levitation", 6, { amplifier: 3, showParticles: false });
    } else if (!p.isOnGround) {
      p.removeEffect("levitation");
      if (!p.isSneaking) p.addEffect("slow_falling", 10, { amplifier: 0, showParticles: false });
      else p.removeEffect("slow_falling");
    }
  }
}, 2);

// Quem perdeu o cargo de operador perde a raca restrita (ex.: Deus).
system.runInterval(() => {
  for (const p of world.getAllPlayers()) {
    const r = racaDe(p);
    if (r && !permitida(p, r)) {
      p.sendMessage(`§cVoce perdeu a permissao para ser ${r.nome}.`);
      definirRaca(p, undefined);
    }
  }
}, 100);

// Pede registro aos mods (cobre qualquer ordem de carregamento dos packs).
system.run(() => enviar("omomc:pedir_registro", {}));
system.runTimeout(() => {
  enviar("omomc:pedir_registro", {});
  for (const p of world.getAllPlayers()) aplicarEscala(p);
}, 60);
