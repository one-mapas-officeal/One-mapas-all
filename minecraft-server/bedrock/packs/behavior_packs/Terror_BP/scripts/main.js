// One Mapas - Terror (requer One Mapas Official Mods Container)
//
// Regras de seguranca (para nunca "bugar" o jogo):
// - Nenhum item e destruido (o que o Vulto quebra/arranca cai no chao); sem fogo/explosao.
// - Roda a cada 2 segundos; no maximo 1 Vulto por jogador, que fica ate 90 s
//   (e a propria entidade tem um timer de 120 s que a apaga mesmo se o script parar).
// - O Vulto e ativo (ver vulto.js): persegue, ataca e mexe no mundo, com limite de mudancas.
//   Desligar so a parte que mexe no mundo: /scriptevent omomc:vulto_mundo off
// - Tudo dentro de try/catch: um erro so aparece no log de conteudo, o jogo segue.
// - Vultos que sobrarem sao apagados ao abrir o mundo.
// - Cada jogador desliga para si: /scriptevent omomc:terror off  (on / status)
import { world, system, Player, GameMode } from "@minecraft/server";
import { temRaca } from "./omomc.js";
import { Vulto, atras as atrasV, chao as chaoV } from "./vulto.js";

const TAG_OFF = "omomc_terror_off";
const VULTO_TICKS = 1800; // 90 s

/** @type {Map<string, number>} */ const medo = new Map();
/** @type {Map<string, number>} */ const proximo = new Map();
/** @type {Map<string, Vulto>} */ const vultos = new Map();
let avisou = false;

const SUSSURROS = [
  "...voce nao esta sozinho...", "...atras de voce...", "...ele esta olhando...", "...nao apague a luz...",
  "...ouviu isso?...", "...a escuridao lembra do seu nome...", "...volte para a luz...", "...quantos passos ate a porta?...",
];
const SONS = ["ambient.cave", "random.door_close", "random.door_open", "random.chestopen", "mob.endermen.stare", "mob.zombie.say", "mob.ghast.moan", "step.gravel"];

function erro(onde, e) {
  if (!avisou) { avisou = true; console.warn(`[OneMapas/Terror] erro ignorado em ${onde}: ${e}`); }
}

function intensidade() {
  const v = world.getDynamicProperty("omomc:terror_intensidade");
  return typeof v === "number" ? Math.max(0, Math.min(3, v)) : 1;
}

/** Racas do Container sentem medo diferente. @param {Player} p */
function multRaca(p) {
  if (temRaca(p, "deus")) return 0;
  if (temRaca(p, "vampiro") || temRaca(p, "lobisomem")) return 0.5;
  if (temRaca(p, "orc")) return 0.7;
  if (temRaca(p, "anao")) return 0.8;
  if (temRaca(p, "fada")) return 1.2;
  return 1;
}

const rnd = (a, b) => a + Math.random() * (b - a);

/** Ponto atras do jogador. @param {Player} p @param {number} d */
function atras(p, d) {
  const v = p.getViewDirection();
  const len = Math.hypot(v.x, v.z) || 1;
  return { x: p.location.x - (v.x / len) * d, y: p.location.y + 1, z: p.location.z - (v.z / len) * d };
}

/** Som que so este jogador ouve. @param {Player} p @param {string} id */
function somPara(p, id, local, volume = 1, tom = 1) {
  try { p.playSound(id, { location: local, volume, pitch: tom }); } catch { }
}

function barra(p, m) {
  if (m < 10) return;
  const n = Math.round(m / 10);
  const cor = m >= 75 ? "§4" : "§5";
  try { p.onScreenDisplay.setActionBar(`${cor}Medo ${"█".repeat(n)}§8${"█".repeat(10 - n)}`); } catch { }
}

// ---------------- sustos (so para o proprio jogador) ----------------

function somAtras(p) {
  somPara(p, SONS[Math.floor(Math.random() * SONS.length)], atras(p, 4), 1, rnd(0.7, 1));
}

function passos(p) {
  for (let i = 0; i < 4; i++) {
    system.runTimeout(() => { if (p.isValid) somPara(p, "step.gravel", atras(p, 5 - i), 0.8, 0.8); }, i * 8);
  }
}

function sussurro(p) {
  p.sendMessage("§8§o" + SUSSURROS[Math.floor(Math.random() * SUSSURROS.length)]);
  somPara(p, "ambient.cave", atras(p, 1.5), 0.6, 1.6);
}

function escuridao(p) {
  p.addEffect("darkness", 100, { amplifier: 0, showParticles: false });
  somPara(p, "mob.warden.nearby_close", p.location, 0.8, 0.8);
}

function vulto(p) {
  const a = atrasV(p, rnd(14, 18));
  const lugar = chaoV(p.dimension, a.x, p.location.y, a.z);
  if (!lugar) { somAtras(p); return; }
  const e = p.dimension.spawnEntity("omomc:vulto", lugar);
  e.addTag("omomc_vulto");
  try { e.teleport(lugar, { facingLocation: p.getHeadLocation() }); } catch { }
  vultos.set(p.id, new Vulto(e, p, VULTO_TICKS));
  somPara(p, "mob.endermen.stare", lugar, 0.6, 0.5);
  p.sendMessage("§4§o...ele chegou...");
}

function mexeNoMundo() {
  const v = world.getDynamicProperty("omomc:vulto_mundo");
  return v === undefined ? true : v === true;
}

function apagar(e) {
  try { if (e && e.isValid) e.remove(); } catch { }
}

// ---------------- ciclo principal (2 s) ----------------

system.runInterval(() => {
  const inten = intensidade();
  for (const p of world.getAllPlayers()) {
    try {
      const gm = p.getGameMode();
      if (inten <= 0 || p.hasTag(TAG_OFF) || gm === GameMode.Creative || gm === GameMode.Spectator) {
        medo.set(p.id, 0);
        continue;
      }
      const dim = p.dimension;
      const pos = { x: Math.floor(p.location.x), y: Math.floor(p.location.y + 1), z: Math.floor(p.location.z) };
      let luz = 15, ceu = 15;
      try { luz = dim.getLightLevel(pos); ceu = dim.getSkyLightLevel(pos); } catch { }
      const t = world.getTimeOfDay();
      const noite = dim.id === "minecraft:overworld" && t >= 13000 && t <= 23000;
      const caverna = p.location.y < 50 && ceu === 0;
      const acompanhado = dim.getPlayers({ location: p.location, maxDistance: 16 }).length > 1;

      let sobe = 0, desce = 0;
      if (luz <= 3) sobe += 2; else if (luz <= 7) sobe += 0.6;
      if (caverna) sobe += 1;
      if (noite) sobe += 0.5;
      if (dim.id === "minecraft:nether") sobe += 0.4;
      if (luz >= 10) desce += 2.5;
      if (acompanhado) desce += 1.5;

      let m = (medo.get(p.id) ?? 0) + sobe * inten * multRaca(p) - desce;
      m = Math.max(0, Math.min(100, m));
      medo.set(p.id, m);
      barra(p, m);
      if (m >= 75) somPara(p, "mob.warden.heartbeat", p.location, 0.7, 1);

      const agora = system.currentTick;
      if (!proximo.has(p.id)) proximo.set(p.id, agora + 600);
      if (m < 25 || agora < (proximo.get(p.id) ?? 0) || Math.random() > m / 100) continue;

      const opcoes = [somAtras, passos];
      if (m >= 40) opcoes.push(sussurro);
      if (m >= 50) opcoes.push(escuridao);
      if (m >= 60 && !vultos.has(p.id)) opcoes.push(vulto, vulto);
      opcoes[Math.floor(Math.random() * opcoes.length)](p);
      proximo.set(p.id, agora + Math.floor(rnd(800, 1800) / Math.max(0.5, inten)));
    } catch (e) { erro("tick", e); }
  }
}, 40);

// O Vulto age a cada 0,5 s; some quando o tempo acaba, o medo baixa ou o jogador sai.
system.runInterval(() => {
  for (const [id, v] of vultos) {
    let continua = false;
    try { continua = v.passo(medo.get(id) ?? 0, mexeNoMundo()); } catch (e) { erro("vulto", e); }
    if (!continua) {
      try { if (v.e.isValid) v.e.dimension.spawnParticle("minecraft:campfire_smoke_particle", { x: v.e.location.x, y: v.e.location.y + 1.5, z: v.e.location.z }); } catch { }
      apagar(v.e);
      vultos.delete(id);
    }
  }
}, 10);

// Matou o Vulto: o medo zera.
world.afterEvents.entityDie.subscribe((ev) => {
  const k = ev.damageSource.damagingEntity;
  for (const [id, v] of vultos) {
    if (v.e.id === ev.deadEntity.id) {
      vultos.delete(id);
      if (k instanceof Player) { medo.set(k.id, 0); k.sendMessage("§5Voce derrotou o Vulto... por enquanto."); }
    }
  }
}, { entityTypes: ["omomc:vulto"] });

// Ao abrir o mundo: apaga vultos que tenham sobrado.
system.runTimeout(() => {
  for (const d of ["minecraft:overworld", "minecraft:nether", "minecraft:the_end"]) {
    try { for (const e of world.getDimension(d).getEntities({ type: "omomc:vulto" })) apagar(e); } catch { }
  }
}, 20);


world.afterEvents.playerLeave.subscribe((ev) => {
  const v = vultos.get(ev.playerId);
  if (v) apagar(v.e);
  vultos.delete(ev.playerId);
  medo.delete(ev.playerId);
  proximo.delete(ev.playerId);
});

world.afterEvents.playerSpawn.subscribe((ev) => medo.set(ev.player.id, 0));

// /scriptevent omomc:terror on|off|status   e   /scriptevent omomc:terror_intensidade 0..3
system.afterEvents.scriptEventReceive.subscribe((ev) => {
  const p = ev.sourceEntity instanceof Player ? ev.sourceEntity : undefined;
  if (ev.id === "omomc:vulto_mundo") {
    const on = ev.message.trim().toLowerCase() !== "off";
    world.setDynamicProperty("omomc:vulto_mundo", on);
    world.sendMessage(on ? "§5[Terror] O Vulto pode mexer no mundo." : "§5[Terror] O Vulto nao mexe mais no mundo (so persegue e ataca).");
    return;
  }
  if (ev.id === "omomc:terror_intensidade") {
    const v = Math.max(0, Math.min(3, Number(ev.message.replace(",", ".")) || 0));
    world.setDynamicProperty("omomc:terror_intensidade", v);
    world.sendMessage(`§5[Terror] Intensidade: ${v}`);
    return;
  }
  if (ev.id !== "omomc:terror" || !p) return;
  const arg = ev.message.trim().toLowerCase();
  if (arg === "off") {
    p.addTag(TAG_OFF);
    const v = vultos.get(p.id); if (v) apagar(v.e); vultos.delete(p.id);
    p.sendMessage("§7Terror desligado para voce.");
  } else if (arg === "on") {
    p.removeTag(TAG_OFF);
    p.sendMessage("§5Terror ligado... boa sorte.");
  } else {
    p.sendMessage(`§5Terror: ${p.hasTag(TAG_OFF) ? "desligado" : "ligado"} | Medo: ${Math.round(medo.get(p.id) ?? 0)}% | Intensidade: ${intensidade()}`);
  }
}, { namespaces: ["omomc"] });
