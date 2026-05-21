"use strict";

const { spawn } = require("node:child_process");
const { existsSync } = require("node:fs");
const path = require("node:path");
const readline = require("node:readline");
const WebSocket = require("ws");

const HOST = "127.0.0.1";
const PORT = 8765;
const DEFAULT_ENGINE = path.join(
  "D:",
  "pikafish-web-to-local-main",
  "pikafish-web-to-local-main",
  "Pikafish.2026-01-02",
  "Windows",
  "pikafish-avx2.exe"
);
const ENGINE_PATH = process.env.PIKAFISH_EXE || path.join(__dirname, "pikafish-avx2.exe");
const FALLBACK_ENGINE_PATH = DEFAULT_ENGINE;

let engine = null;
let engineQueue = Promise.resolve();

function pickEnginePath() {
  if (existsSync(ENGINE_PATH)) {
    return ENGINE_PATH;
  }
  if (existsSync(FALLBACK_ENGINE_PATH)) {
    return FALLBACK_ENGINE_PATH;
  }
  throw new Error(`Khong tim thay Pikafish. Dat pikafish-avx2.exe vao thu muc server hoac set PIKAFISH_EXE.`);
}

class PikafishEngine {
  constructor(exePath) {
    this.exePath = exePath;
    this.process = null;
    this.waiters = [];
    this.ready = false;
  }

  async start() {
    if (this.process) {
      return;
    }

    this.process = spawn(this.exePath, [], {
      cwd: path.dirname(this.exePath),
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true
    });

    this.process.on("exit", (code) => {
      this.ready = false;
      this.process = null;
      const err = new Error(`Pikafish da tat, code=${code}`);
      for (const waiter of this.waiters.splice(0)) {
        waiter.reject(err);
      }
    });

    this.process.stderr.on("data", (chunk) => {
      process.stderr.write(`[pikafish] ${chunk}`);
    });

    readline.createInterface({ input: this.process.stdout }).on("line", (line) => {
      const text = line.trim();
      if (text) {
        console.log(`< ${text}`);
      }
      for (let i = 0; i < this.waiters.length; i += 1) {
        const waiter = this.waiters[i];
        if (waiter.predicate(text)) {
          this.waiters.splice(i, 1);
          waiter.resolve(text);
          return;
        }
      }
    });

    this.send("uci");
    await this.waitFor((line) => line === "uciok", 10000);
    const nnuePath = path.join(path.dirname(this.exePath), "pikafish.nnue");
    if (existsSync(nnuePath)) {
      this.send(`setoption name EvalFile value ${nnuePath}`);
    }
    await this.readyOk();
    this.ready = true;
  }

  send(command) {
    if (!this.process || !this.process.stdin.writable) {
      throw new Error("Pikafish chua san sang");
    }
    console.log(`> ${command}`);
    this.process.stdin.write(`${command}\n`);
  }

  waitFor(predicate, timeoutMs) {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        const index = this.waiters.findIndex((waiter) => waiter.resolve === resolve);
        if (index >= 0) {
          this.waiters.splice(index, 1);
        }
        reject(new Error("Qua thoi gian cho Pikafish tra loi"));
      }, timeoutMs);

      this.waiters.push({
        predicate,
        resolve: (line) => {
          clearTimeout(timeout);
          resolve(line);
        },
        reject: (err) => {
          clearTimeout(timeout);
          reject(err);
        }
      });
    });
  }

  async readyOk() {
    this.send("isready");
    await this.waitFor((line) => line === "readyok", 10000);
  }

  async bestMove(fen, movetime) {
    await this.start();
    await this.readyOk();
    this.send("ucinewgame");
    this.send(`position fen ${fen}`);
    this.send(`go movetime ${Math.max(100, Math.min(Number(movetime) || 1500, 30000))}`);
    const line = await this.waitFor((text) => text.startsWith("bestmove "), 60000);
    return line.split(/\s+/)[1] || "";
  }

  stop() {
    if (!this.process) {
      return;
    }
    try {
      this.send("quit");
    } catch (_) {
      // Bo qua loi khi engine da tat.
    }
  }
}

function getEngine() {
  if (!engine) {
    engine = new PikafishEngine(pickEnginePath());
  }
  return engine;
}

function analyzePosition(fen, movetime) {
  engineQueue = engineQueue.then(async () => {
    const bestmove = await getEngine().bestMove(fen, movetime);
    return { bestmove };
  });
  return engineQueue;
}

const server = new WebSocket.Server({ host: HOST, port: PORT }, () => {
  console.log(`Pikafish WebSocket dang chay tai ws://${HOST}:${PORT}`);
  console.log(`Engine: ${pickEnginePath()}`);
});

server.on("connection", (socket) => {
  console.log("Tampermonkey da ket noi");

  socket.on("message", async (message) => {
    try {
      const data = JSON.parse(String(message));
      if (!data.fen) {
        socket.send(JSON.stringify({ error: "Thieu FEN" }));
        return;
      }
      const result = await analyzePosition(data.fen, data.movetime);
      socket.send(JSON.stringify(result));
    } catch (err) {
      socket.send(JSON.stringify({ error: err.message }));
    }
  });
});

process.on("SIGINT", () => {
  if (engine) {
    engine.stop();
  }
  process.exit(0);
});
