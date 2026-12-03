#!/usr/bin/env python3
"""Gateway One Mapas: liga os servidores Java (TCP) e Bedrock (UDP) e mostra uma página HTTPS.

  TCP   :25565 -> servidor Java    (JAVA_HOST:JAVA_PORT)
  UDP   :19132 -> servidor Bedrock (BEDROCK_HOST:BEDROCK_PORT)
  HTTPS :8443  -> página de status + /api/status (JSON)

O jogo não entra por HTTPS (Minecraft só usa TCP/UDP); a página HTTPS mostra se os
2 servidores estão online e o endereço para entrar em cada um.

Uso:  python3 gateway.py              (configura pelas variáveis de ambiente em CFG)
      python3 gateway.py --selftest
Só usa a biblioteca padrão. Sem CERT/KEY, gera um certificado próprio com o openssl.
"""
import asyncio, html, json, os, ssl, struct, subprocess, sys, time

CFG = {k: os.environ.get(k, v) for k, v in {
    "JAVA_HOST": "127.0.0.1", "JAVA_PORT": "25566",        # onde o Paper escuta
    "BEDROCK_HOST": "127.0.0.1", "BEDROCK_PORT": "19133",   # onde o Bedrock escuta
    "LISTEN": "0.0.0.0", "TCP_PORT": "25565", "UDP_PORT": "19132", "HTTPS_PORT": "8443",
    "PUBLIC_HOST": "localhost", "CERT": "", "KEY": "",
}.items()}
UDP_IDLE = 60  # segundos sem pacote até fechar a sessão UDP de um jogador


# ---------------- TCP (Java) ----------------
async def pipe(r, w):
    try:
        while data := await r.read(65536):
            w.write(data)
            await w.drain()
    except (ConnectionError, OSError):
        pass
    finally:
        w.close()


async def tcp_client(cr, cw, host, port):
    try:
        sr, sw = await asyncio.open_connection(host, port)
    except OSError:
        cw.close()
        return
    await asyncio.gather(pipe(cr, sw), pipe(sr, cw))


# ---------------- UDP (Bedrock) ----------------
class UdpSession(asyncio.DatagramProtocol):
    """Socket próprio de um jogador até o Bedrock, para o servidor diferenciar cada um."""

    def __init__(self, front, client):
        self.front, self.client = front, client
        self.transport, self.queue, self.last = None, [], time.monotonic()

    def connection_made(self, transport):
        self.transport = transport
        for d in self.queue:
            transport.sendto(d)
        self.queue = []

    def send(self, data):
        self.last = time.monotonic()
        if self.transport:
            self.transport.sendto(data)
        else:
            self.queue.append(data)

    def datagram_received(self, data, _):
        self.last = time.monotonic()
        self.front.transport.sendto(data, self.client)


class UdpFront(asyncio.DatagramProtocol):
    def __init__(self, target):
        self.target, self.sessions = target, {}

    def connection_made(self, transport):
        self.transport = transport

    def datagram_received(self, data, client):
        s = self.sessions.get(client)
        if s is None:
            s = self.sessions[client] = UdpSession(self, client)
            asyncio.ensure_future(self._open(s))
        s.send(data)

    async def _open(self, s):
        try:
            await asyncio.get_running_loop().create_datagram_endpoint(lambda: s, remote_addr=self.target)
        except OSError:
            self.sessions.pop(s.client, None)

    async def reaper(self):
        while True:
            await asyncio.sleep(10)
            for c, s in list(self.sessions.items()):
                if time.monotonic() - s.last > UDP_IDLE:
                    if s.transport:
                        s.transport.close()
                    del self.sessions[c]


# ---------------- Status dos servidores ----------------
def varint(n):
    out = b""
    while True:
        b, n = n & 0x7F, n >> 7
        out += bytes([b | (0x80 if n else 0)])
        if not n:
            return out


async def read_varint(r):
    n = shift = 0
    while True:
        b = (await r.readexactly(1))[0]
        n |= (b & 0x7F) << shift
        if not b & 0x80:
            return n
        shift += 7
        if shift > 35:
            raise ValueError("varint grande demais")


async def java_status(host, port, timeout=3):
    """Server List Ping do Java: devolve dict com versão e jogadores, ou None se offline."""
    try:
        r, w = await asyncio.wait_for(asyncio.open_connection(host, port), timeout)
        try:
            hs = varint(0) + varint(-1 & 0xFFFFFFFF) + varint(len(host)) + host.encode() + struct.pack(">H", port) + varint(1)
            w.write(varint(len(hs)) + hs + b"\x01\x00")
            await w.drain()

            async def read():
                await read_varint(r)                # tamanho do pacote
                await read_varint(r)                # id do pacote
                return json.loads(await r.readexactly(await read_varint(r)))
            d = await asyncio.wait_for(read(), timeout)
        finally:
            w.close()
        motd = d.get("description", "")
        return {"online": True, "versao": d.get("version", {}).get("name", "?"),
                "jogadores": d.get("players", {}).get("online", 0), "max": d.get("players", {}).get("max", 0),
                "motd": motd if isinstance(motd, str) else motd.get("text", "")}
    except (OSError, asyncio.TimeoutError, ValueError, asyncio.IncompleteReadError):
        return {"online": False}


RAKNET_MAGIC = bytes.fromhex("00ffff00fefefefefdfdfdfd12345678")


async def bedrock_status(host, port, timeout=3):
    """Unconnected Ping do RakNet: o Bedrock responde 'MCPE;motd;proto;versao;on;max;...'."""
    loop = asyncio.get_running_loop()
    fut = loop.create_future()

    class P(asyncio.DatagramProtocol):
        def datagram_received(self, data, _):
            if data[:1] == b"\x1c" and not fut.done():
                fut.set_result(data)

        def error_received(self, exc):
            if not fut.done():
                fut.set_exception(exc)
    try:
        t, _ = await loop.create_datagram_endpoint(P, remote_addr=(host, port))
    except OSError:
        return {"online": False}
    try:
        t.sendto(b"\x01" + struct.pack(">Q", int(time.time() * 1000)) + RAKNET_MAGIC + struct.pack(">Q", 1))
        data = await asyncio.wait_for(fut, timeout)
        f = data[35:35 + struct.unpack(">H", data[33:35])[0]].decode("utf-8", "replace").split(";")
        return {"online": True, "motd": f[1], "versao": f[3], "jogadores": int(f[4]), "max": int(f[5])}
    except (OSError, asyncio.TimeoutError, ValueError, IndexError):
        return {"online": False}
    finally:
        t.close()


async def all_status():
    j, b = await asyncio.gather(java_status(CFG["JAVA_HOST"], int(CFG["JAVA_PORT"])),
                                bedrock_status(CFG["BEDROCK_HOST"], int(CFG["BEDROCK_PORT"])))
    j["endereco"] = f'{CFG["PUBLIC_HOST"]}:{CFG["TCP_PORT"]}'
    b["endereco"] = f'{CFG["PUBLIC_HOST"]}:{CFG["UDP_PORT"]}'
    return {"java": j, "bedrock": b}


# ---------------- HTTPS ----------------
def page(st):
    def card(nome, s):
        cor, txt = ("#2e7d32", "Online") if s["online"] else ("#c62828", "Offline")
        extra = (f'<p>{html.escape(s["motd"])}</p><p>Versão {html.escape(s["versao"])} · '
                 f'{s["jogadores"]}/{s["max"]} jogadores</p>') if s["online"] else ""
        return (f'<section><h2>{nome} <span style="color:{cor}">● {txt}</span></h2>{extra}'
                f'<p>Entrar: <code>{html.escape(s["endereco"])}</code></p></section>')
    return f"""<!doctype html><html lang="pt-br"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="15">
<title>One Mapas Official</title>
<style>body{{font-family:sans-serif;max-width:640px;margin:auto;padding:16px;background:#111;color:#eee}}
section{{background:#222;border-radius:8px;padding:12px 16px;margin:12px 0}}code{{font-size:1.1em}}</style>
<h1>One Mapas Official</h1>{card("Java", st["java"])}{card("Bedrock", st["bedrock"])}</html>"""


async def https_client(r, w):
    try:
        req = await asyncio.wait_for(r.readuntil(b"\r\n\r\n"), 10)
        path = req.split(b" ", 2)[1].decode() if req.count(b" ") >= 2 else "/"
        st = await all_status()
        if path.startswith("/api/status"):
            body, ctype, code = json.dumps(st).encode(), "application/json", "200 OK"
        elif path in ("/", "/index.html"):
            body, ctype, code = page(st).encode(), "text/html; charset=utf-8", "200 OK"
        else:
            body, ctype, code = b"nao encontrado", "text/plain", "404 Not Found"
        w.write(f"HTTP/1.1 {code}\r\nContent-Type: {ctype}\r\nContent-Length: {len(body)}\r\n"
                f"Connection: close\r\n\r\n".encode() + body)
        await w.drain()
    except (OSError, asyncio.TimeoutError, asyncio.IncompleteReadError, asyncio.LimitOverrunError, ssl.SSLError):
        pass
    finally:
        w.close()


def tls_context():
    cert, key = CFG["CERT"], CFG["KEY"]
    if not cert:
        # shortcut: certificado autoassinado (o navegador avisa); passe CERT/KEY de um certificado real (ex.: Let's Encrypt) em produção
        cert, key = "gateway-cert.pem", "gateway-key.pem"
        if not os.path.exists(cert):
            subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "825",
                            "-keyout", key, "-out", cert, "-subj", f"/CN={CFG['PUBLIC_HOST']}"],
                           check=True, capture_output=True)
    ctx = ssl.create_default_context(ssl.Purpose.CLIENT_AUTH)
    ctx.load_cert_chain(cert, key)
    return ctx


async def main():
    loop = asyncio.get_running_loop()
    L = CFG["LISTEN"]
    jt = (CFG["JAVA_HOST"], int(CFG["JAVA_PORT"]))
    await asyncio.start_server(lambda r, w: tcp_client(r, w, *jt), L, int(CFG["TCP_PORT"]))
    _, udp = await loop.create_datagram_endpoint(
        lambda: UdpFront((CFG["BEDROCK_HOST"], int(CFG["BEDROCK_PORT"]))), local_addr=(L, int(CFG["UDP_PORT"])))
    asyncio.ensure_future(udp.reaper())
    await asyncio.start_server(https_client, L, int(CFG["HTTPS_PORT"]), ssl=tls_context())
    print(f'Java TCP :{CFG["TCP_PORT"]} -> {jt[0]}:{jt[1]} | Bedrock UDP :{CFG["UDP_PORT"]} -> '
          f'{CFG["BEDROCK_HOST"]}:{CFG["BEDROCK_PORT"]} | HTTPS https://{CFG["PUBLIC_HOST"]}:{CFG["HTTPS_PORT"]}', flush=True)
    await asyncio.Event().wait()


# ---------------- Autoteste (servidores falsos locais) ----------------
async def selftest():
    import tempfile
    loop = asyncio.get_running_loop()

    async def fake_java(r, w):  # responde ao Server List Ping, senão faz eco
        first = await r.read(4096)
        if first.endswith(b"\x01\x00"):
            js = json.dumps({"version": {"name": "Paper 1.21.1"}, "players": {"online": 2, "max": 20},
                             "description": {"text": "Teste"}}).encode()
            pkt = varint(0) + varint(len(js)) + js
            w.write(varint(len(pkt)) + pkt)
        else:
            w.write(first)
        await w.drain()
        w.close()

    class FakeBedrock(asyncio.DatagramProtocol):
        def connection_made(self, t): self.t = t
        def datagram_received(self, d, a):
            if d[:1] == b"\x01":
                s = b"MCPE;Teste BR;800;1.21.50;3;10;1;x;Survival;1;19133;19134;"
                self.t.sendto(b"\x1c" + d[1:9] + struct.pack(">Q", 7) + RAKNET_MAGIC + struct.pack(">H", len(s)) + s, a)
            else:
                self.t.sendto(b"eco:" + d, a)

    js = await asyncio.start_server(fake_java, "127.0.0.1", 0)
    bt, _ = await loop.create_datagram_endpoint(FakeBedrock, local_addr=("127.0.0.1", 0))
    os.chdir(tempfile.mkdtemp())
    CFG.update(JAVA_PORT=str(js.sockets[0].getsockname()[1]), BEDROCK_PORT=str(bt.get_extra_info("sockname")[1]),
               LISTEN="127.0.0.1", TCP_PORT="35565", UDP_PORT="39132", HTTPS_PORT="38443")
    task = asyncio.ensure_future(main())
    await asyncio.sleep(1.5)

    r, w = await asyncio.open_connection("127.0.0.1", 35565)        # TCP passa pelo gateway
    w.write(b"ola"); await w.drain()
    assert await r.read(10) == b"ola"; w.close()

    got = loop.create_future()
    class C(asyncio.DatagramProtocol):
        def datagram_received(self, d, _): got.set_result(d)
    ct, _ = await loop.create_datagram_endpoint(C, remote_addr=("127.0.0.1", 39132))
    ct.sendto(b"pacote")                                             # UDP passa pelo gateway
    assert await asyncio.wait_for(got, 3) == b"eco:pacote"; ct.close()

    ctx = ssl.create_default_context(); ctx.check_hostname = False; ctx.verify_mode = ssl.CERT_NONE
    r, w = await asyncio.open_connection("127.0.0.1", 38443, ssl=ctx)  # HTTPS + status dos 2
    w.write(b"GET /api/status HTTP/1.1\r\nHost: x\r\n\r\n"); await w.drain()
    st = json.loads((await r.read()).split(b"\r\n\r\n", 1)[1])
    assert st["java"] == {"online": True, "versao": "Paper 1.21.1", "jogadores": 2, "max": 20, "motd": "Teste",
                          "endereco": "localhost:35565"}, st
    assert st["bedrock"]["online"] and st["bedrock"]["jogadores"] == 3 and st["bedrock"]["versao"] == "1.21.50", st
    task.cancel()
    print("selftest OK: TCP, UDP, HTTPS e status Java/Bedrock")


if __name__ == "__main__":
    asyncio.run(selftest() if "--selftest" in sys.argv else main())
