"""Servidor para conversar com o Claude pelo navegador: texto, fotos e câmera ao vivo.

Rodar:  python3 server.py   e abrir http://localhost:8000 no Chrome do celular.
Precisa de credencial da API (ant auth login, ou export ANTHROPIC_API_KEY=...).
"""
import json
import os
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import anthropic

MODEL = "claude-opus-5-5"
MAX_BODY = 20 * 1024 * 1024  # 20 MB por envio
IMAGE_TYPES = ("image/jpeg", "image/png", "image/gif", "image/webp")
SYSTEM = (
    "Você conversa em português do Brasil pelo navegador do celular do usuário. "
    "Às vezes ele manda fotos ou quadros da câmera ao vivo: descreva o que vê de forma curta e direta."
)
HTML_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "index.html")

client = anthropic.Anthropic()
lock = threading.Lock()  # chat e câmera ao vivo não mexem na conversa ao mesmo tempo
history = []  # shortcut: uma conversa só, em memória; some ao reiniciar o servidor


def image_block(data_url):
    """Converte 'data:image/jpeg;base64,...' (vindo do navegador) em bloco de imagem da API."""
    head, _, b64 = data_url.partition(",")
    media = head.removeprefix("data:").split(";")[0]
    if not head.startswith("data:") or media not in IMAGE_TYPES or not b64:
        raise ValueError("imagem inválida")
    return {"type": "image", "source": {"type": "base64", "media_type": media, "data": b64}}


def ask(text, images):
    content = [image_block(u) for u in images]
    content.append({"type": "text", "text": text or "O que você vê?"})
    messages = history + [{"role": "user", "content": content}]
    resp = client.beta.messages.create(
        model=MODEL,
        max_tokens=16000,
        system=SYSTEM,
        messages=messages,
        output_config={"effort": "low"},
        cache_control={"type": "ephemeral"},  # reaproveita a conversa anterior e barateia
        betas=["server-side-fallback-2026-07-01"],
        fallbacks="default",
    )
    if resp.stop_reason == "refusal":
        return "(O Claude recusou responder a isso.)"
    # Guarda a resposta inteira, sem editar, para a conversa continuar válida.
    history[:] = messages + [{"role": "assistant", "content": [b.model_dump(exclude_none=True) for b in resp.content]}]
    return "".join(b.text for b in resp.content if b.type == "text") or "(sem texto)"


class Handler(BaseHTTPRequestHandler):
    def send(self, code, body, ctype="application/json; charset=utf-8"):
        data = body if isinstance(body, bytes) else json.dumps(body, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path != "/":
            return self.send(404, {"erro": "não encontrado"})
        with open(HTML_PATH, "rb") as f:
            self.send(200, f.read(), "text/html; charset=utf-8")

    def do_POST(self):
        if self.path == "/reset":
            with lock:
                history.clear()
            return self.send(200, {"ok": True})
        if self.path != "/chat":
            return self.send(404, {"erro": "não encontrado"})
        size = int(self.headers.get("Content-Length") or 0)
        if not 0 < size <= MAX_BODY:
            return self.send(413, {"erro": "envio grande demais (máx. 20 MB)"})
        try:
            req = json.loads(self.rfile.read(size))
            with lock:
                reply = ask(str(req.get("text", "")), list(req.get("images", []))[:20])
        except (ValueError, json.JSONDecodeError) as e:
            return self.send(400, {"erro": str(e)})
        except anthropic.AuthenticationError:
            return self.send(401, {"erro": "sem credencial: rode 'ant auth login' ou defina ANTHROPIC_API_KEY"})
        except anthropic.RateLimitError:
            return self.send(429, {"erro": "limite de uso atingido, espere um pouco"})
        except anthropic.APIStatusError as e:
            return self.send(502, {"erro": f"API: {e.message}"})
        except anthropic.APIConnectionError:
            return self.send(502, {"erro": "sem conexão com a API"})
        self.send(200, {"reply": reply})


if __name__ == "__main__":
    # Só localhost: ninguém da rede Wi-Fi usa seu crédito.
    print("Abra http://localhost:8000 no navegador do celular")
    ThreadingHTTPServer(("127.0.0.1", 8000), Handler).serve_forever()
