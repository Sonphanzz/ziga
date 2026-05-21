// ==UserScript==
// @name         ZigaVN Pikafish Xiangqi Helper
// @namespace    https://zigavn.com/
// @version      1.0.0
// @description  Phan tich co tuong tren zigavn.com bang Pikafish chay cuc bo qua WebSocket.
// @author       Codex
// @match        https://zigavn.com/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(function () {
  "use strict";

  const WS_URL = "ws://localhost:8765";
  const BOARD_FILES = 9;
  const BOARD_RANKS = 10;
  const DEFAULT_MOVETIME = 1500;
  const SEND_DEBOUNCE_MS = 250;
  const COCOS_POLL_MS = 500;

  // Mapping theo game.min.js:
  // BkChessType: 0 Tuong, 1 Si, 2 Tuong/Voi, 3 Xe, 4 Phao, 5 Ma, 6 Tot.
  const COCOS_TYPE_TO_FEN = {
    0: "K",
    1: "A",
    2: "B",
    3: "R",
    4: "C",
    5: "N",
    6: "P"
  };

  // Map day du cac ten quan co pho bien cua ZigaVN / xiangqi UI sang ky hieu FEN.
  // Neu ZigaVN doi ten class/data-piece, them alias vao day la du.
  const PIECE_MAP = {
    // Quan do - ky hieu FEN viet hoa.
    r_king: "K",
    red_king: "K",
    red_general: "K",
    red_jiang: "K",
    rk: "K",
    king_red: "K",
    general_red: "K",
    "red-king": "K",
    "red-general": "K",
    tuong_do: "K",
    "tuong-do": "K",
    red_advisor: "A",
    red_guard: "A",
    red_mandarin: "A",
    ra: "A",
    advisor_red: "A",
    guard_red: "A",
    "red-advisor": "A",
    "red-guard": "A",
    si_do: "A",
    "si-do": "A",
    red_elephant: "B",
    red_bishop: "B",
    rb: "B",
    elephant_red: "B",
    bishop_red: "B",
    "red-elephant": "B",
    "red-bishop": "B",
    tuongj_do: "B",
    "tuongj-do": "B",
    red_horse: "N",
    red_knight: "N",
    rn: "N",
    horse_red: "N",
    knight_red: "N",
    "red-horse": "N",
    "red-knight": "N",
    ma_do: "N",
    "ma-do": "N",
    red_rook: "R",
    red_chariot: "R",
    rr: "R",
    rook_red: "R",
    chariot_red: "R",
    "red-rook": "R",
    "red-chariot": "R",
    xe_do: "R",
    "xe-do": "R",
    red_cannon: "C",
    rc: "C",
    cannon_red: "C",
    "red-cannon": "C",
    phao_do: "C",
    "phao-do": "C",
    red_pawn: "P",
    red_soldier: "P",
    rp: "P",
    pawn_red: "P",
    soldier_red: "P",
    "red-pawn": "P",
    "red-soldier": "P",
    tot_do: "P",
    "tot-do": "P",

    // Quan den - ky hieu FEN viet thuong.
    b_king: "k",
    black_king: "k",
    black_general: "k",
    black_jiang: "k",
    bk: "k",
    king_black: "k",
    general_black: "k",
    "black-king": "k",
    "black-general": "k",
    tuong_den: "k",
    "tuong-den": "k",
    black_advisor: "a",
    black_guard: "a",
    black_mandarin: "a",
    ba: "a",
    advisor_black: "a",
    guard_black: "a",
    "black-advisor": "a",
    "black-guard": "a",
    si_den: "a",
    "si-den": "a",
    black_elephant: "b",
    black_bishop: "b",
    bb: "b",
    elephant_black: "b",
    bishop_black: "b",
    "black-elephant": "b",
    "black-bishop": "b",
    tuongj_den: "b",
    "tuongj-den": "b",
    black_horse: "n",
    black_knight: "n",
    bn: "n",
    horse_black: "n",
    knight_black: "n",
    "black-horse": "n",
    "black-knight": "n",
    ma_den: "n",
    "ma-den": "n",
    black_rook: "r",
    black_chariot: "r",
    br: "r",
    rook_black: "r",
    chariot_black: "r",
    "black-rook": "r",
    "black-chariot": "r",
    xe_den: "r",
    "xe-den": "r",
    black_cannon: "c",
    bc: "c",
    cannon_black: "c",
    "black-cannon": "c",
    phao_den: "c",
    "phao-den": "c",
    black_pawn: "p",
    black_soldier: "p",
    bp: "p",
    pawn_black: "p",
    soldier_black: "p",
    "black-pawn": "p",
    "black-soldier": "p",
    tot_den: "p",
    "tot-den": "p",

    // Alias mot ky tu khi data-piece da gan san ky hieu engine.
    K: "K",
    A: "A",
    B: "B",
    N: "N",
    R: "R",
    C: "C",
    P: "P",
    k: "k",
    a: "a",
    b: "b",
    n: "n",
    r: "r",
    c: "c",
    p: "p"
  };

  const state = {
    ws: null,
    connected: false,
    enabled: true,
    currentFen: "",
    lastSentFen: "",
    bestmove: "",
    status: "Dang ket noi...",
    movetime: DEFAULT_MOVETIME,
    boardStatus: "",
    sendTimer: 0,
    observer: null,
    cocosLayer: null,
    drawTimer: 0
  };

  const overlay = createOverlay();
  document.body.appendChild(overlay.root);
  const moveLayer = createMoveLayer();
  document.body.appendChild(moveLayer.root);

  connectWebSocket();
  startBoardObserver();
  window.setInterval(() => scheduleAnalyze(), COCOS_POLL_MS);
  window.addEventListener("resize", scheduleDrawBestMove);
  window.addEventListener("scroll", scheduleDrawBestMove, true);
  scheduleAnalyze();

  function connectWebSocket() {
    try {
      state.ws = new WebSocket(WS_URL);
      state.status = "Dang ket noi...";
      renderOverlay();

      state.ws.onopen = () => {
        state.connected = true;
        state.status = "Da ket noi";
        renderOverlay();
        scheduleAnalyze(true);
      };

      state.ws.onerror = () => {
        state.status = "Loi WebSocket";
        renderOverlay();
      };

      state.ws.onclose = () => {
        state.connected = false;
        state.status = "Mat ket noi, thu lai sau 2s";
        renderOverlay();
        window.setTimeout(connectWebSocket, 2000);
      };

      state.ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.bestmove) {
            state.bestmove = data.bestmove;
            renderOverlay();
            scheduleDrawBestMove();
          }
          if (data.error) {
            state.status = `Server loi: ${data.error}`;
            renderOverlay();
          }
        } catch (err) {
          state.status = `JSON loi: ${err.message}`;
          renderOverlay();
        }
      };
    } catch (err) {
      state.status = `Khong tao duoc WebSocket: ${err.message}`;
      renderOverlay();
      window.setTimeout(connectWebSocket, 2000);
    }
  }

  function startBoardObserver() {
    const target = document.querySelector("#Cocos2dGameContainer") || document.body;
    state.observer = new MutationObserver(() => scheduleAnalyze());
    state.observer.observe(target, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: [
        "class",
        "style",
        "width",
        "height",
        "data-piece",
        "data-x",
        "data-y",
        "data-row",
        "data-col",
        "data-square"
      ]
    });
  }

  function scheduleAnalyze(force = false) {
    window.clearTimeout(state.sendTimer);
    state.sendTimer = window.setTimeout(() => analyzeBoard(force), force ? 0 : SEND_DEBOUNCE_MS);
  }

  function analyzeBoard(force = false) {
    const fen = buildFen();
    if (!fen) {
      state.currentFen = state.boardStatus || "Chua tim thay ban co";
      renderOverlay();
      return;
    }

    state.currentFen = fen;
    renderOverlay();
    scheduleDrawBestMove();

    if (!state.enabled || !state.connected || !state.ws || state.ws.readyState !== WebSocket.OPEN) {
      return;
    }

    if (!force && fen === state.lastSentFen) {
      return;
    }

    state.lastSentFen = fen;
    state.ws.send(JSON.stringify({ fen, movetime: state.movetime }));
  }

  function buildFen() {
    const cocosFen = buildFenFromCocos();
    if (cocosFen) {
      return cocosFen;
    }
    return buildFenFromDom();
  }

  function buildFenFromCocos() {
    const layer = findCocosChessLayer();
    if (!layer || !Array.isArray(layer.U) || layer.U.length < 32) {
      return "";
    }

    const board = Array.from({ length: BOARD_RANKS }, () => Array(BOARD_FILES).fill(""));
    let livePieces = 0;
    for (let i = 0; i < layer.U.length; i += 1) {
      const piece = layer.U[i];
      if (!piece || piece.ra) {
        continue;
      }

      const symbol = readCocosPieceFen(piece);
      if (!symbol) {
        continue;
      }

      const pos = normalizeCocosPosition(piece.ea, piece.rowIndex, Boolean(layer.kc));
      if (!pos) {
        continue;
      }

      board[pos.y][pos.x] = symbol;
      livePieces += 1;
    }

    if (livePieces < 2) {
      state.boardStatus = "Da thay layer Cocos nhung chua co du lieu quan co hop le";
      return "";
    }

    const placement = boardToFenPlacement(board);
    const side = inferSideToMoveFromCocos(layer) || inferSideToMoveFromDom();
    state.boardStatus = "";
    return `${placement} ${side} - - 0 1`;
  }

  function findCocosChessLayer() {
    if (isValidCocosChessLayer(state.cocosLayer)) {
      return state.cocosLayer;
    }

    const ccObject = window.cc;
    const scene = ccObject && ccObject.director && ccObject.director.getRunningScene
      ? ccObject.director.getRunningScene()
      : null;
    if (!scene) {
      return null;
    }

    const found = walkCocosNode(scene, isValidCocosChessLayer);
    state.cocosLayer = found || null;
    return state.cocosLayer;
  }

  function walkCocosNode(root, predicate) {
    const stack = [root];
    const seen = new Set();
    while (stack.length) {
      const node = stack.pop();
      if (!node || seen.has(node)) {
        continue;
      }
      seen.add(node);

      if (predicate(node)) {
        return node;
      }

      const children = getCocosChildren(node);
      for (const child of children) {
        stack.push(child);
      }
    }
    return null;
  }

  function getCocosChildren(node) {
    if (node && typeof node.getChildren === "function") {
      return node.getChildren() || [];
    }
    if (node && Array.isArray(node.children)) {
      return node.children;
    }
    if (node && Array.isArray(node._children)) {
      return node._children;
    }
    return [];
  }

  function isValidCocosChessLayer(node) {
    return Boolean(
      node &&
        Array.isArray(node.U) &&
        node.U.length >= 32 &&
        typeof node.Sb === "function" &&
        typeof node.Tb === "function" &&
        node.U.some((piece) => piece && Number.isInteger(piece.ea) && Number.isInteger(piece.rowIndex))
    );
  }

  function readCocosPieceFen(piece) {
    const base = COCOS_TYPE_TO_FEN[Number(piece.Ha)];
    if (!base) {
      return "";
    }

    // Trong game.min.js RED_COLOR=0, BLACK_COLOR=1.
    return Number(piece.la) === 0 ? base : base.toLowerCase();
  }

  function normalizeCocosPosition(x, y, boardRotated) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      return null;
    }

    let nx = Math.round(Number(x));
    let ny = Math.round(Number(y));

    // ZigaVN luu ben do o hang tren khi ban co chua xoay; FEN Pikafish can ben do o duoi.
    if (!boardRotated) {
      nx = BOARD_FILES - 1 - nx;
      ny = BOARD_RANKS - 1 - ny;
    }

    if (nx < 0 || nx >= BOARD_FILES || ny < 0 || ny >= BOARD_RANKS) {
      return null;
    }
    return { x: nx, y: ny };
  }

  function fenPositionToCocosPosition(x, y, boardRotated) {
    if (!boardRotated) {
      return {
        x: BOARD_FILES - 1 - x,
        y: BOARD_RANKS - 1 - y
      };
    }
    return { x, y };
  }

  function inferSideToMoveFromCocos(layer) {
    if (layer && (layer.Zc === 0 || layer.Zc === 1)) {
      return layer.Zc === 0 ? "w" : "b";
    }
    return "";
  }

  function buildFenFromDom() {
    const pieces = findPieces();
    if (!pieces.length) {
      state.boardStatus = detectCanvasBoard()
        ? "Da thay Cocos2d canvas nhung chua tim thay layer U gom 32 quan co"
        : "Chua tim thay DOM quan co";
      return "";
    }
    state.boardStatus = "";

    const board = Array.from({ length: BOARD_RANKS }, () => Array(BOARD_FILES).fill(""));
    for (const piece of pieces) {
      if (piece.x < 0 || piece.x >= BOARD_FILES || piece.y < 0 || piece.y >= BOARD_RANKS) {
        continue;
      }
      board[piece.y][piece.x] = piece.fen;
    }

    const placement = boardToFenPlacement(board);
    const side = inferSideToMoveFromDom();
    return `${placement} ${side} - - 0 1`;
  }

  function boardToFenPlacement(board) {
    return board.map((row) => {
      let text = "";
      let empty = 0;
      for (const cell of row) {
        if (!cell) {
          empty += 1;
          continue;
        }
        if (empty) {
          text += String(empty);
          empty = 0;
        }
        text += cell;
      }
      return text + (empty ? String(empty) : "");
    }).join("/");
  }

  function findPieces() {
    const candidates = Array.from(document.querySelectorAll([
      "[data-piece]",
      "[piece]",
      "[data-chess]",
      "[data-name]",
      ".piece",
      ".chess-piece",
      ".ccpiece",
      ".xq-piece",
      ".qizi",
      ".棋子",
      ".red_king",
      ".black_king",
      ".red-rook",
      ".black-rook"
    ].join(",")));

    const pieces = [];
    for (const el of candidates) {
      if (isOverlayNode(el)) {
        continue;
      }

      const fen = readPieceFen(el);
      if (!fen) {
        continue;
      }

      const pos = readPiecePosition(el);
      if (!pos) {
        continue;
      }

      pieces.push({ fen, x: pos.x, y: pos.y });
    }
    return pieces;
  }

  function readPieceFen(el) {
    const tokens = [];
    for (const attr of ["data-piece", "piece", "data-chess", "data-name", "data-role", "data-type"]) {
      const value = el.getAttribute(attr);
      if (value) {
        tokens.push(value);
      }
    }
    tokens.push(...Array.from(el.classList || []));

    const normalized = tokens.flatMap((token) => {
      const lower = token.trim().toLowerCase();
      return [
        token.trim(),
        lower,
        lower.replace(/\s+/g, "_"),
        lower.replace(/-/g, "_"),
        lower.replace(/_/g, "-")
      ];
    });

    for (const key of normalized) {
      if (Object.prototype.hasOwnProperty.call(PIECE_MAP, key)) {
        return PIECE_MAP[key];
      }
    }

    const joined = normalized.join(" ");
    const side = /\b(red|do|r_|\br\b)/i.test(joined) ? "red" : /\b(black|den|b_|\bb\b)/i.test(joined) ? "black" : "";
    const type = detectPieceType(joined);
    if (!side || !type) {
      return "";
    }
    const symbol = { king: "K", advisor: "A", elephant: "B", horse: "N", rook: "R", cannon: "C", pawn: "P" }[type];
    return side === "red" ? symbol : symbol.toLowerCase();
  }

  function detectPieceType(text) {
    if (/king|general|jiang|tuong_do|tuong-den|tuong_den/.test(text)) return "king";
    if (/advisor|guard|mandarin|\bsi\b|si_do|si_den/.test(text)) return "advisor";
    if (/elephant|bishop|tuongj|voi/.test(text)) return "elephant";
    if (/horse|knight|\bma\b|ma_do|ma_den/.test(text)) return "horse";
    if (/rook|chariot|\bxe\b|xe_do|xe_den/.test(text)) return "rook";
    if (/cannon|\bphao\b|phao_do|phao_den/.test(text)) return "cannon";
    if (/pawn|soldier|\btot\b|tot_do|tot_den/.test(text)) return "pawn";
    return "";
  }

  function readPiecePosition(el) {
    const fromData = readPositionFromData(el);
    if (fromData) {
      return fromData;
    }

    const fromSquare = readPositionFromSquare(el);
    if (fromSquare) {
      return fromSquare;
    }

    return readPositionFromPixels(el);
  }

  function readPositionFromData(el) {
    const xAttrs = ["data-x", "data-col", "data-file", "x", "col"];
    const yAttrs = ["data-y", "data-row", "data-rank", "y", "row"];
    const x = firstIntegerAttr(el, xAttrs);
    const y = firstIntegerAttr(el, yAttrs);
    if (Number.isInteger(x) && Number.isInteger(y)) {
      return normalizePosition(x, y);
    }

    const square = el.getAttribute("data-square") || el.getAttribute("square");
    if (square) {
      return parseSquare(square);
    }
    return null;
  }

  function readPositionFromSquare(el) {
    const tokens = [
      ...Array.from(el.classList || []),
      el.id || "",
      el.parentElement ? el.parentElement.getAttribute("data-square") || "" : "",
      el.parentElement ? el.parentElement.className || "" : ""
    ].filter(Boolean);

    for (const token of tokens) {
      const parsed = parseSquare(String(token));
      if (parsed) {
        return parsed;
      }
    }
    return null;
  }

  function readPositionFromPixels(el) {
    const boardEl = findBoardElement(el);
    if (!boardEl) {
      return null;
    }

    const boardRect = boardEl.getBoundingClientRect();
    const pieceRect = el.getBoundingClientRect();
    if (!boardRect.width || !boardRect.height || !pieceRect.width || !pieceRect.height) {
      return null;
    }

    const centerX = pieceRect.left + pieceRect.width / 2 - boardRect.left;
    const centerY = pieceRect.top + pieceRect.height / 2 - boardRect.top;
    const cellW = boardRect.width / BOARD_FILES;
    const cellH = boardRect.height / BOARD_RANKS;
    const x = Math.round(centerX / cellW - 0.5);
    const y = Math.round(centerY / cellH - 0.5);
    return normalizePosition(x, y);
  }

  function firstIntegerAttr(el, names) {
    for (const name of names) {
      const value = el.getAttribute(name);
      if (value !== null && /^-?\d+$/.test(value.trim())) {
        return Number.parseInt(value, 10);
      }
    }
    return null;
  }

  function parseSquare(value) {
    const text = String(value).trim().toLowerCase();

    // Dang so: square-4-6, pos_4_6, 4,6.
    const numeric = text.match(/(?:square|pos|cell|point)?[-_\s]*(\d)[-_,\s]+(\d)/);
    if (numeric) {
      return normalizePosition(Number(numeric[1]), Number(numeric[2]));
    }

    // Dang toa do engine: a0..i9 hoac h2.
    const algebraic = text.match(/\b([a-i])([0-9])\b/);
    if (algebraic) {
      return normalizePosition(algebraic[1].charCodeAt(0) - 97, Number(algebraic[2]));
    }

    return null;
  }

  function normalizePosition(x, y) {
    // Chap nhan ca toa do 1-based neu DOM dung 1..9 va 1..10.
    let nx = x;
    let ny = y;
    if (nx >= 1 && nx <= 9 && ny >= 1 && ny <= 10) {
      nx -= 1;
      ny -= 1;
    }
    if (nx < 0 || nx >= BOARD_FILES || ny < 0 || ny >= BOARD_RANKS) {
      return null;
    }
    return { x: nx, y: ny };
  }

  function findBoardElement(pieceEl) {
    const selectors = [
      "[data-board]",
      ".board",
      ".chessboard",
      ".xiangqi-board",
      ".xq-board",
      ".checkerboard",
      "#Cocos2dGameContainer",
      "#Cocos2dGameContainer canvas",
      "canvas",
      "#board",
      "#chessboard"
    ];

    for (const selector of selectors) {
      const closest = pieceEl.closest(selector);
      if (closest) {
        return closest;
      }
    }

    let node = pieceEl.parentElement;
    while (node && node !== document.body) {
      const rect = node.getBoundingClientRect();
      const ratio = rect.width / Math.max(rect.height, 1);
      if (rect.width >= 240 && rect.height >= 260 && ratio > 0.65 && ratio < 1.1) {
        return node;
      }
      node = node.parentElement;
    }
    return null;
  }

  function detectCanvasBoard() {
    const cocos = document.querySelector("#Cocos2dGameContainer");
    if (cocos && cocos.querySelector("canvas")) {
      return true;
    }

    return Array.from(document.querySelectorAll("canvas")).some((canvas) => {
      const rect = canvas.getBoundingClientRect();
      return rect.width >= 240 && rect.height >= 260;
    });
  }

  function createMoveLayer() {
    const root = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    root.id = "pikafish-zigavn-move-layer";
    root.setAttribute("aria-hidden", "true");
    root.style.display = "none";
    root.innerHTML = `
      <defs>
        <marker id="pz-arrow-head" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z"></path>
        </marker>
      </defs>
      <line data-role="arrow"></line>
      <circle data-role="from"></circle>
      <circle data-role="to"></circle>
    `;
    const style = document.createElement("style");
    style.textContent = `
      #pikafish-zigavn-move-layer {
        position: fixed;
        inset: 0;
        width: 100vw;
        height: 100vh;
        z-index: 2147483646;
        pointer-events: none;
        overflow: visible;
      }
      #pikafish-zigavn-move-layer [data-role="arrow"] {
        stroke: #19e85f;
        stroke-width: 9;
        stroke-linecap: round;
        opacity: 0.92;
        filter: drop-shadow(0 0 5px rgba(0,0,0,0.72));
        marker-end: url(#pz-arrow-head);
      }
      #pikafish-zigavn-move-layer path {
        fill: #19e85f;
      }
      #pikafish-zigavn-move-layer circle {
        fill: rgba(25, 232, 95, 0.18);
        stroke: #19e85f;
        stroke-width: 6;
        filter: drop-shadow(0 0 4px rgba(0,0,0,0.65));
      }
    `;
    document.head.appendChild(style);
    return {
      root,
      arrow: root.querySelector('[data-role="arrow"]'),
      from: root.querySelector('[data-role="from"]'),
      to: root.querySelector('[data-role="to"]')
    };
  }

  function scheduleDrawBestMove() {
    window.cancelAnimationFrame(state.drawTimer);
    state.drawTimer = window.requestAnimationFrame(drawBestMove);
  }

  function drawBestMove() {
    const move = parseEngineMove(state.bestmove);
    const layer = findCocosChessLayer();
    const canvas = findGameCanvas();
    if (!move || !layer || !canvas) {
      hideBestMove();
      return;
    }

    const from = fenSquareToPagePoint(move.from, layer, canvas);
    const to = fenSquareToPagePoint(move.to, layer, canvas);
    if (!from || !to) {
      hideBestMove();
      return;
    }

    const radius = Math.max(18, Math.min(34, Math.hypot(to.x - from.x, to.y - from.y) * 0.06));
    moveLayer.root.style.display = "block";
    moveLayer.arrow.setAttribute("x1", String(from.x));
    moveLayer.arrow.setAttribute("y1", String(from.y));
    moveLayer.arrow.setAttribute("x2", String(to.x));
    moveLayer.arrow.setAttribute("y2", String(to.y));
    setCircle(moveLayer.from, from, radius);
    setCircle(moveLayer.to, to, radius);
  }

  function hideBestMove() {
    moveLayer.root.style.display = "none";
  }

  function setCircle(circle, point, radius) {
    circle.setAttribute("cx", String(point.x));
    circle.setAttribute("cy", String(point.y));
    circle.setAttribute("r", String(radius));
  }

  function parseEngineMove(move) {
    const text = String(move || "").trim().toLowerCase();
    const match = text.match(/^([a-i])([0-9])([a-i])([0-9])/);
    if (!match) {
      return null;
    }
    return {
      from: engineSquareToFenPoint(match[1], match[2]),
      to: engineSquareToFenPoint(match[3], match[4])
    };
  }

  function engineSquareToFenPoint(file, rank) {
    return {
      x: file.charCodeAt(0) - 97,
      y: BOARD_RANKS - 1 - Number(rank)
    };
  }

  function fenSquareToPagePoint(point, layer, canvas) {
    if (!point || point.x < 0 || point.x >= BOARD_FILES || point.y < 0 || point.y >= BOARD_RANKS) {
      return null;
    }

    const gamePoint = fenPositionToCocosPosition(point.x, point.y, Boolean(layer.kc));
    const cocosX = layer.Sb(gamePoint.x);
    const cocosY = layer.Tb(gamePoint.y);
    return cocosPointToViewportPoint(cocosX, cocosY, canvas);
  }

  function cocosPointToViewportPoint(x, y, canvas) {
    const rect = canvas.getBoundingClientRect();
    const ccObject = window.cc;
    const designWidth = ccObject && ccObject.winSize && ccObject.winSize.width
      ? ccObject.winSize.width
      : canvas.width || rect.width;
    const designHeight = ccObject && ccObject.winSize && ccObject.winSize.height
      ? ccObject.winSize.height
      : canvas.height || rect.height;
    if (!rect.width || !rect.height || !designWidth || !designHeight) {
      return null;
    }

    return {
      x: rect.left + x * rect.width / designWidth,
      y: rect.top + (designHeight - y) * rect.height / designHeight
    };
  }

  function findGameCanvas() {
    const cocos = document.querySelector("#Cocos2dGameContainer canvas");
    if (cocos) {
      return cocos;
    }
    return Array.from(document.querySelectorAll("canvas")).find((canvas) => {
      const rect = canvas.getBoundingClientRect();
      return rect.width >= 240 && rect.height >= 260;
    }) || null;
  }

  function inferSideToMoveFromDom() {
    const text = document.body.innerText.toLowerCase();

    // Tim cac cum tu thong bao luot di bang tieng Viet, Anh, Trung.
    const redPatterns = [
      /luot\s*(do|đỏ|ban|bạn)/,
      /(red|your)\s*(turn|move)/,
      /den\s*luot\s*(do|đỏ|ban|bạn)/,
      /红方.*(走|行|turn|move)/
    ];
    const blackPatterns = [
      /luot\s*(den|đen|doi thu|đối thủ)/,
      /black\s*(turn|move)/,
      /den\s*luot\s*(den|đen|doi thu|đối thủ)/,
      /黑方.*(走|行|turn|move)/
    ];

    if (redPatterns.some((pattern) => pattern.test(text))) {
      return "w";
    }
    if (blackPatterns.some((pattern) => pattern.test(text))) {
      return "b";
    }

    // Mac dinh de engine phan tich theo ben do neu UI khong hien ro luot.
    return "w";
  }

  function createOverlay() {
    const root = document.createElement("div");
    root.id = "pikafish-zigavn-overlay";
    root.innerHTML = `
      <div class="pz-title">Pikafish</div>
      <div class="pz-row"><span>WS</span><strong data-field="status"></strong></div>
      <div class="pz-row"><span>Best</span><strong data-field="bestmove"></strong></div>
      <div class="pz-fen" data-field="fen"></div>
      <label class="pz-toggle"><input type="checkbox" data-action="enabled" checked> Bat phan tich</label>
      <label class="pz-slider">
        <span>Movetime: <strong data-field="movetime"></strong> ms</span>
        <input type="range" min="500" max="5000" step="100" value="${DEFAULT_MOVETIME}" data-action="movetime">
      </label>
    `;

    const style = document.createElement("style");
    style.textContent = `
      #pikafish-zigavn-overlay {
        position: fixed;
        z-index: 2147483647;
        top: 72px;
        right: 16px;
        width: 320px;
        box-sizing: border-box;
        padding: 12px;
        border: 1px solid rgba(255,255,255,0.18);
        border-radius: 8px;
        background: rgba(18, 22, 28, 0.94);
        color: #f4f7fb;
        font: 13px/1.35 Arial, Helvetica, sans-serif;
        box-shadow: 0 8px 28px rgba(0,0,0,0.35);
      }
      #pikafish-zigavn-overlay .pz-title {
        font-size: 16px;
        font-weight: 700;
        margin-bottom: 8px;
      }
      #pikafish-zigavn-overlay .pz-row {
        display: flex;
        justify-content: space-between;
        gap: 8px;
        margin: 6px 0;
      }
      #pikafish-zigavn-overlay .pz-row span {
        color: #aeb8c5;
      }
      #pikafish-zigavn-overlay .pz-row strong {
        text-align: right;
        word-break: break-word;
      }
      #pikafish-zigavn-overlay .pz-fen {
        max-height: 92px;
        overflow: auto;
        margin: 10px 0;
        padding: 8px;
        border-radius: 6px;
        background: rgba(255,255,255,0.08);
        color: #dbe7f4;
        font-family: Consolas, monospace;
        font-size: 12px;
        word-break: break-all;
      }
      #pikafish-zigavn-overlay .pz-toggle,
      #pikafish-zigavn-overlay .pz-slider {
        display: block;
        margin-top: 8px;
      }
      #pikafish-zigavn-overlay input[type="range"] {
        width: 100%;
      }
    `;
    document.head.appendChild(style);

    root.querySelector('[data-action="enabled"]').addEventListener("change", (event) => {
      state.enabled = event.target.checked;
      renderOverlay();
      scheduleAnalyze(true);
    });

    root.querySelector('[data-action="movetime"]').addEventListener("input", (event) => {
      state.movetime = Number(event.target.value);
      renderOverlay();
      scheduleAnalyze(true);
    });

    return {
      root,
      status: root.querySelector('[data-field="status"]'),
      bestmove: root.querySelector('[data-field="bestmove"]'),
      fen: root.querySelector('[data-field="fen"]'),
      movetime: root.querySelector('[data-field="movetime"]')
    };
  }

  function renderOverlay() {
    overlay.status.textContent = state.enabled ? state.status : "Da tat";
    overlay.bestmove.textContent = state.bestmove || "-";
    overlay.fen.textContent = state.currentFen || "Dang doc ban co...";
    overlay.movetime.textContent = String(state.movetime);
  }

  function isOverlayNode(el) {
    return Boolean(el.closest && el.closest("#pikafish-zigavn-overlay"));
  }
})();
