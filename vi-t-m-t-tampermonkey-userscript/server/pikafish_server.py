import asyncio
import json
import os
from pathlib import Path

import websockets


HOST = "localhost"
PORT = 8765
ENGINE_NAME = "pikafish-avx2.exe"


class PikafishEngine:
    def __init__(self, exe_path: Path):
        self.exe_path = exe_path
        self.process = None
        self.lock = asyncio.Lock()

    async def start(self):
        # Khoi dong Pikafish voi stdin/stdout PIPE de gui lenh UCI.
        self.process = await asyncio.create_subprocess_exec(
            str(self.exe_path),
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
            cwd=str(self.exe_path.parent),
        )

        await self.write("uci\n")
        await self.read_until_prefix("uciok")
        await self.write("isready\n")
        await self.read_until_prefix("readyok")
        print("Pikafish da san sang")

    async def stop(self):
        if not self.process:
            return
        try:
            await self.write("quit\n")
            await asyncio.wait_for(self.process.wait(), timeout=2)
        except Exception:
            self.process.kill()
            await self.process.wait()

    async def write(self, text: str):
        if not self.process or not self.process.stdin:
            raise RuntimeError("Engine chua duoc khoi dong")
        self.process.stdin.write(text.encode("utf-8"))
        await self.process.stdin.drain()

    async def read_line(self) -> str:
        if not self.process or not self.process.stdout:
            raise RuntimeError("Engine chua duoc khoi dong")
        raw = await self.process.stdout.readline()
        if not raw:
            raise RuntimeError("Engine da dung dot ngot")
        return raw.decode("utf-8", errors="replace").strip()

    async def read_until_prefix(self, prefix: str) -> str:
        # Doc stdout den khi gap dong bat dau bang prefix can tim.
        while True:
            line = await self.read_line()
            print(f"< {line}")
            if line.startswith(prefix):
                return line

    async def bestmove(self, fen: str, movetime: int) -> str:
        async with self.lock:
            # Dung ucinewgame/isready de tranh ket qua cu con nam trong buffer.
            await self.write("ucinewgame\n")
            await self.write("isready\n")
            await self.read_until_prefix("readyok")

            await self.write(f"position fen {fen}\n")
            await self.write(f"go movetime {movetime}\n")

            while True:
                line = await self.read_line()
                print(f"< {line}")
                if line.startswith("bestmove"):
                    parts = line.split()
                    return parts[1] if len(parts) >= 2 else ""


def find_engine() -> Path:
    # Uu tien file exe dat cung thu muc voi script server.
    here = Path(__file__).resolve().parent
    local = here / ENGINE_NAME
    if local.exists():
        return local

    # Cho phep cau hinh duong dan qua bien moi truong PIKAFISH_EXE.
    env_path = os.environ.get("PIKAFISH_EXE")
    if env_path:
        candidate = Path(env_path).expanduser().resolve()
        if candidate.exists():
            return candidate

    raise FileNotFoundError(
        f"Khong tim thay {ENGINE_NAME}. Dat file nay vao thu muc server hoac set PIKAFISH_EXE."
    )


async def handle_client(websocket, engine: PikafishEngine):
    print("Tampermonkey da ket noi")
    async for message in websocket:
        try:
            data = json.loads(message)
            fen = str(data.get("fen", "")).strip()
            movetime = int(data.get("movetime", 1500))
            movetime = max(500, min(5000, movetime))

            if not fen:
                await websocket.send(json.dumps({"error": "Thieu FEN"}))
                continue

            print(f"> position fen {fen}")
            print(f"> go movetime {movetime}")
            move = await engine.bestmove(fen, movetime)
            await websocket.send(json.dumps({"bestmove": move}))
        except Exception as exc:
            print(f"Loi request: {exc}")
            await websocket.send(json.dumps({"error": str(exc)}))


async def main():
    engine_path = find_engine()
    engine = PikafishEngine(engine_path)
    await engine.start()

    async def client_handler(websocket):
        await handle_client(websocket, engine)

    print(f"WebSocket server dang chay tai ws://{HOST}:{PORT}")
    try:
        async with websockets.serve(client_handler, HOST, PORT):
            await asyncio.Future()
    finally:
        await engine.stop()


if __name__ == "__main__":
    asyncio.run(main())
