// O Vulto ativo (Bedrock): persegue, ataca e mexe no mundo.
// Pode: perseguir e atacar (IA da entidade), aparecer atras de voce, apagar tochas/velas/fogueiras,
// abrir/fechar portas, alcapoes e portoes, fazer barulho nos baus, quebrar blocos, deixar placas,
// por teias, atirar flechas, amaldicoar (cegueira/lentidao), arrancar o item da sua mao e mexer na hotbar.
//
// Travas para nao travar/fechar o jogo:
// - 1 acao a cada 2-5 s; no maximo LIMITE mudancas no mundo por aparicao.
// - Sem fogo/explosao; nunca mexe em blocos com inventario (baus, fornalhas...) nem inquebraveis,
//   entao nenhum item some: o que ele quebra ou arranca cai no chao.
// - So perto do jogador (raio 8). A entidade tem timer proprio de 120 s.
import { world, system, Player } from "@minecraft/server";

const LIMITE = 25;
const PROIBIDOS = ["bedrock", "barrier", "command_block", "chain_command_block", "repeating_command_block", "structure_block",
  "structure_void", "jigsaw", "end_portal", "end_portal_frame", "portal", "end_gateway", "obsidian", "crying_obsidian",
  "reinforced_deepslate", "respawn_anchor", "spawner", "trial_spawner", "vault", "light_block", "allow", "deny", "border_block"];
const LUZES = ["torch", "soul_torch", "copper_torch", "redstone_torch", "lantern", "soul_lantern", "copper_lantern", "glowstone",
  "sea_lantern", "shroomlight", "lit_pumpkin", "ochre_froglight", "pearlescent_froglight", "verdant_froglight"];
const PLACAS = ["ESTOU AQUI", "OLHE PARA TRAS", "NAO DURMA", "VOCE ME VIU?", "EU VI VOCE", "FUJA", "..."];

const rnd = (a, b) => a + Math.random() * (b - a);
const sortear = (l) => (l.length ? l[Math.floor(Math.random() * l.length)] : undefined);
const curto = (id) => id.replace("minecraft:", "");

/** Ponto atras do jogador. @param {Player} p @param {number} d */
export function atras(p, d) {
  const v = p.getViewDirection();
  const len = Math.hypot(v.x, v.z) || 1;
  return { x: p.location.x - (v.x / len) * d, y: p.location.y, z: p.location.z - (v.z / len) * d };
}

/** Chao firme com 3 blocos de ar em cima, sem mexer em nada. */
export function chao(dim, x, y0, z) {
  x = Math.floor(x); z = Math.floor(z);
  for (let dy = 4; dy >= -6; dy--) {
    const y = Math.floor(y0) + dy;
    try {
      const piso = dim.getBlock({ x, y: y - 1, z });
      const a = dim.getBlock({ x, y, z }), b = dim.getBlock({ x, y: y + 1, z }), c = dim.getBlock({ x, y: y + 2, z });
      if (piso && a && b && c && piso.isSolid && a.isAir && b.isAir && c.isAir) return { x: x + 0.5, y, z: z + 0.5 };
    } catch { }
  }
  return undefined;
}

function sussurro(p, txt) { try { p.sendMessage("§8§o" + txt); } catch { } }
function som(p, id, loc, vol = 1, tom = 0.6) { try { p.playSound(id, { location: loc, volume: vol, pitch: tom }); } catch { } }

/** Blocos perto do jogador que passam no filtro. */
function perto(p, raio, filtro) {
  const r = [];
  const c = p.location, dim = p.dimension;
  for (let x = -raio; x <= raio; x++) for (let y = -3; y <= 3; y++) for (let z = -raio; z <= raio; z++) {
    try {
      const b = dim.getBlock({ x: Math.floor(c.x) + x, y: Math.floor(c.y) + y, z: Math.floor(c.z) + z });
      if (b && filtro(b)) r.push(b);
    } catch { /* chunk nao carregado */ }
  }
  return r;
}

/** Quebra como se fosse minerado (o item cai no chao). */
function quebrar(b) {
  const l = b.location;
  b.dimension.runCommand(`setblock ${l.x} ${l.y} ${l.z} air destroy`);
}

export class Vulto {
  /** @param {import("@minecraft/server").Entity} e @param {Player} alvo */
  constructor(e, alvo, duracaoTicks) {
    this.e = e;
    this.alvo = alvo;
    this.nasceu = system.currentTick;
    this.ate = system.currentTick + duracaoTicks;
    this.proxima = system.currentTick + 60;
    this.mudancas = 0;
  }

  /** Chamado a cada 0,5 s. Retorna false quando deve sumir. */
  passo(medo, mexeNoMundo) {
    const p = this.alvo;
    if (!p.isValid || !this.e.isValid || this.e.dimension.id !== p.dimension.id) return false;
    if (system.currentTick > this.ate || medo < 10) return false;
    const d = Math.hypot(this.e.location.x - p.location.x, this.e.location.y - p.location.y, this.e.location.z - p.location.z);
    if (d > 28) {
      const a = atras(p, 10);
      const l = chao(p.dimension, a.x, p.location.y, a.z);
      if (l) this.teleportar(l);
    }
    if (system.currentTick < this.proxima) return true;
    this.proxima = system.currentTick + Math.floor(rnd(40, 100));
    const ops = [() => this.flecha(), () => this.maldicao(), () => this.trovao(), () => this.colarAtras(),
      () => this.hotbar(), () => this.arrancar()];
    if (mexeNoMundo && this.mudancas < LIMITE) {
      ops.push(() => this.apagarLuzes(), () => this.apagarLuzes(), () => this.portas(), () => this.bau(),
        () => this.quebrarBloco(), () => this.placa(), () => this.teia());
    }
    sortear(ops)();
    return true;
  }

  teleportar(l) {
    try { this.e.dimension.spawnParticle("minecraft:campfire_smoke_particle", { x: this.e.location.x, y: this.e.location.y + 1.5, z: this.e.location.z }); } catch { }
    this.e.teleport(l, { facingLocation: this.alvo.getHeadLocation() });
    som(this.alvo, "mob.endermen.portal", l, 1, 0.5);
  }

  // ---------- no jogador ----------
  flecha() {
    const o = this.e.getHeadLocation(), a = this.alvo.getHeadLocation();
    const dx = a.x - o.x, dy = a.y - o.y, dz = a.z - o.z, n = Math.hypot(dx, dy, dz) || 1;
    const seta = this.e.dimension.spawnEntity("minecraft:arrow", { x: o.x + dx / n, y: o.y + dy / n, z: o.z + dz / n });
    seta.getComponent("minecraft:projectile")?.shoot({ x: dx / n * 1.6, y: dy / n * 1.6 + 0.1, z: dz / n * 1.6 }, { uncertainty: 0.5 });
    som(this.alvo, "random.bow", this.e.location, 1, 0.6);
  }
  maldicao() {
    this.alvo.addEffect(Math.random() < 0.5 ? "blindness" : "slowness", 100, { amplifier: 0 });
    som(this.alvo, "mob.evocation_illager.cast_spell", this.e.location, 1, 0.5);
    sussurro(this.alvo, "...nao consegue fugir...");
  }
  trovao() { som(this.alvo, "ambient.weather.thunder", this.alvo.location, 1, 0.8); }
  colarAtras() {
    const a = atras(this.alvo, 2);
    const l = chao(this.alvo.dimension, a.x, this.alvo.location.y, a.z);
    if (!l) return this.trovao();
    this.teleportar(l);
    try { this.alvo.onScreenDisplay.setTitle(" ", { subtitle: "§4ATRAS DE VOCE", fadeInDuration: 0, stayDuration: 30, fadeOutDuration: 10 }); } catch { }
  }
  hotbar() {
    const inv = this.alvo.getComponent("minecraft:inventory")?.container;
    if (!inv) return;
    const a = Math.floor(Math.random() * 9), b = Math.floor(Math.random() * 9);
    const ia = inv.getItem(a), ib = inv.getItem(b);
    inv.setItem(a, ib);
    inv.setItem(b, ia);
    sussurro(this.alvo, "...mexi nas suas coisas...");
  }
  /** Arranca o item da mao e joga no chao (o item NAO some). */
  arrancar() {
    const inv = this.alvo.getComponent("minecraft:inventory")?.container;
    const slot = this.alvo.selectedSlotIndex;
    const item = inv?.getItem(slot);
    if (!inv || !item) return this.flecha();
    inv.setItem(slot, undefined);
    const v = this.alvo.getViewDirection();
    this.alvo.dimension.spawnItem(item, { x: this.alvo.location.x + v.x * 2, y: this.alvo.location.y + 0.5, z: this.alvo.location.z + v.z * 2 });
    sussurro(this.alvo, "...isso e meu agora...");
  }

  // ---------- no mundo ----------
  apagarLuzes() {
    const l = perto(this.alvo, 8, (b) => {
      const id = curto(b.typeId);
      if (LUZES.includes(id)) return true;
      if (id.endsWith("campfire")) return b.permutation.getState("extinguished") === false;
      if (id.endsWith("candle")) return b.permutation.getState("lit") === true;
      return false;
    });
    let n = 0;
    while (n < 3 && l.length) {
      const b = l.splice(Math.floor(Math.random() * l.length), 1)[0];
      const id = curto(b.typeId);
      try {
        if (id.endsWith("campfire")) b.setPermutation(b.permutation.withState("extinguished", true));
        else if (id.endsWith("candle")) b.setPermutation(b.permutation.withState("lit", false));
        else quebrar(b);
        n++;
      } catch { }
    }
    if (!n) return this.portas();
    this.mudancas += n;
    som(this.alvo, "random.fizz", this.alvo.location, 1, 0.6);
    sussurro(this.alvo, "...gosto do escuro...");
  }
  portas() {
    const l = perto(this.alvo, 8, (b) => {
      if (b.typeId.includes("iron")) return false;
      const s = b.permutation.getAllStates();
      return "open_bit" in s && s["upper_block_bit"] !== true;
    });
    let n = 0;
    for (const b of l) {
      if (n >= 4) break;
      try {
        const aberto = !b.permutation.getState("open_bit");
        b.setPermutation(b.permutation.withState("open_bit", aberto));
        const cima = b.above();
        if (cima && cima.typeId === b.typeId && cima.permutation.getState("upper_block_bit") === true) {
          cima.setPermutation(cima.permutation.withState("open_bit", aberto));
        }
        som(this.alvo, aberto ? "random.door_open" : "random.door_close", b.location, 1, 0.6);
        n++;
      } catch { }
    }
    if (!n) return this.flecha();
    this.mudancas += n;
  }
  bau() {
    const b = sortear(perto(this.alvo, 8, (x) => x.typeId.endsWith("chest") || x.typeId === "minecraft:barrel"));
    if (!b) return this.trovao();
    som(this.alvo, "random.chestopen", b.location, 1, 0.5);
    system.runTimeout(() => som(this.alvo, "random.chestclosed", b.location, 1, 0.5), 40);
  }
  /** Quebra um bloco perto (vidros primeiro). Nunca blocos com inventario ou proibidos. */
  quebrarBloco() {
    let b = sortear(perto(this.alvo, 6, (x) => x.typeId.includes("glass")));
    if (!b) {
      const cand = perto(this.alvo, 5, (x) => x.isSolid && !x.isLiquid && !x.isAir && !PROIBIDOS.includes(curto(x.typeId)));
      for (let i = 0; i < 10 && cand.length; i++) {
        const c = cand.splice(Math.floor(Math.random() * cand.length), 1)[0];
        if (!c.getComponent("minecraft:inventory")) { b = c; break; }
      }
    }
    if (!b) return this.trovao();
    try { quebrar(b); this.mudancas++; } catch { }
  }
  placa() {
    const b = sortear(perto(this.alvo, 5, (x) => {
      if (!x.isAir) return false;
      const baixo = x.below();
      const dx = x.location.x - this.alvo.location.x, dz = x.location.z - this.alvo.location.z;
      return !!baixo && baixo.isSolid && dx * dx + dz * dz > 4;
    }));
    if (!b) return this.trovao();
    try {
      b.setType("minecraft:darkoak_standing_sign");
      b.getComponent("minecraft:sign")?.setText("§4" + sortear(PLACAS));
      this.mudancas++;
      som(this.alvo, "dig.wood", b.location, 1, 0.6);
    } catch { }
  }
  /** Teia nos seus pes, some sozinha em 8 s se voce nao quebrar. */
  teia() {
    const l = this.alvo.location;
    const b = this.alvo.dimension.getBlock({ x: Math.floor(l.x), y: Math.floor(l.y), z: Math.floor(l.z) });
    if (!b || !b.isAir) return this.trovao();
    b.setType("minecraft:web");
    this.mudancas++;
    sussurro(this.alvo, "...fique...");
    system.runTimeout(() => { try { if (b.isValid && b.typeId === "minecraft:web") b.setType("minecraft:air"); } catch { } }, 160);
  }
}
