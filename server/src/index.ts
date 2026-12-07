import { existsSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { networkInterfaces } from "node:os";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocket, WebSocketServer } from "ws";
import { Game, GameError, MAX_PLAYERS, QUICK_CHAT } from "@steal/shared";
import {
  HEARTBEAT_INTERVAL_MS,
  MAX_CLIENTS,
  MAX_CONNECTIONS_PER_IP,
  MESSAGE_BURST,
  UNSEATED_IDLE_MS,
  joinBlocked,
  pruneFailures,
  recordJoinFailure,
  takeToken,
  type FailureWindow,
  type TokenBucket
} from "./limits.js";
import { RoomStore, type Room, type RoomPlayer } from "./rooms.js";

const CLIENT_DIST = fileURLToPath(new URL("../../client/dist", import.meta.url));

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".mp3": "audio/mpeg",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".map": "application/json"
};

interface Session {
  code: string;
  playerId: string;
}

interface ClientMessage {
  type?: unknown;
  [key: string]: unknown;
}

function send(socket: WebSocket, message: unknown): void {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
}

function readString(message: ClientMessage, key: string): string {
  const value = message[key];
  return typeof value === "string" ? value : "";
}

function readBoolean(message: ClientMessage, key: string): boolean {
  return message[key] === true;
}

function normalizeIp(ip: string | undefined): string {
  if (!ip) return "unknown";
  return ip.startsWith("::ffff:") ? ip.slice(7) : ip;
}

function clientIp(request: IncomingMessage): string {
  const remote = normalizeIp(request.socket.remoteAddress);
  const forwarded = request.headers["x-forwarded-for"];
  const first = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  const parts =
    typeof first === "string"
      ? first.split(",").map((part) => part.trim()).filter(Boolean)
      : [];
  const candidate = parts[parts.length - 1] ?? "";
  if (candidate && (remote === "127.0.0.1" || remote === "::1" || process.env.TRUST_PROXY === "1")) {
    return normalizeIp(candidate);
  }
  return remote;
}

export function startServer(
  port = Number(process.env.PORT ?? 8787),
  host = process.env.HOST ?? "0.0.0.0"
) {
  const store = new RoomStore();
  const sessions = new WeakMap<WebSocket, Session>();
  const lastChatAt = new Map<string, number>();
  const ipConnections = new Map<string, number>();
  const joinFailures = new Map<string, FailureWindow>();
  const messageBuckets = new WeakMap<WebSocket, TokenBucket>();
  const alive = new WeakMap<WebSocket, boolean>();
  const lastMessageAt = new WeakMap<WebSocket, number>();
  const socketIps = new WeakMap<WebSocket, string>();

  const sweepRooms = (): void => {
    for (const room of store.sweep()) {
      const notice =
        room.gameEndedAt != null
          ? "牌局结束超过 5 分钟无操作，房间已关闭"
          : room.game == null
            ? "房间超过 5 分钟未开始，已关闭"
            : "牌局 10 分钟没有进展，房间已关闭";
      for (const player of room.players) {
        lastChatAt.delete(player.id);
        const socket = player.socket;
        if (!socket || !player.connected) continue;
        if (notice) send(socket, { type: "error", message: notice });
        socket.close();
        player.socket = null;
        player.connected = false;
      }
    }
    pruneFailures(joinFailures, Date.now());
  };

  const broadcast = (room: Room): void => {
    for (const player of room.players) {
      if (!player.socket || !player.connected) continue;
      send(player.socket, { type: "state", view: store.buildView(room, player.id) });
    }
  };

  const settle = (room: Room): void => {
    const game = room.game;
    if (game && game.seq !== room.lastProgressSeq) {
      room.lastProgressSeq = game.seq;
      room.lastProgressAt = Date.now();
    }
    if (game?.phase === "RAID_END" && game.phaseEndsAt == null) {
      game.phaseEndsAt = Date.now() + 2800;
    }
    if (game?.phase === "GAME_END" && room.gameEndedAt == null) {
      room.gameEndedAt = Date.now();
      room.updatedAt = room.gameEndedAt;
    }
    broadcast(room);
    schedule(room);
  };

  const schedule = (room: Room): void => {
    store.clearTimers(room);
    const game = room.game;
    if (!game) return;

    if (game.phase === "RAID_END") {
      if (game.phaseEndsAt == null) game.phaseEndsAt = Date.now() + 2800;
      room.phaseTimer = setTimeout(() => {
        const current = room.game;
        if (!current || current.phase !== "RAID_END") return;
        try {
          current.startNextRaid();
          current.phaseEndsAt = null;
          room.lastProgressSeq = current.seq;
          room.lastProgressAt = Date.now();
        } catch {
          return;
        }
        broadcast(room);
        schedule(room);
      }, Math.max(0, game.phaseEndsAt - Date.now()));
      return;
    }

    if (game.phase !== "PLAYING") return;

    if (game.pending) {
      const pending = game.pending;
      const actor = room.players.find((player) => player.id === pending.actorId);
      if (pending.kind === "dog") {
        room.dogTimer = setTimeout(() => {
          const current = room.game;
          if (!current) return;
          const live = current.pending;
          if (live && live.kind === "dog") {
            try {
              current.dogResponse(live.actorId, false);
            } catch {
              return;
            }
          }
          settle(room);
        }, Math.max(0, pending.deadline - Date.now()));
      } else if (actor && !actor.connected) {
        room.turnTimer = setTimeout(() => {
          const current = room.game;
          if (!current || !current.pending) return;
          try {
            current.autoPlay(current.pending.actorId);
          } catch {
            return;
          }
          settle(room);
        }, 6000);
      }
      return;
    }

    const currentPlayer = room.players.find((player) => player.id === game.currentPlayerId);
    if (currentPlayer && !currentPlayer.connected) {
      room.turnTimer = setTimeout(() => {
        const current = room.game;
        if (!current || !current.currentPlayerId) return;
        try {
          current.autoPlay(current.currentPlayerId);
        } catch {
          return;
        }
        settle(room);
      }, 12_000);
    }
  };

  const attach = (room: Room, player: RoomPlayer, socket: WebSocket): void => {
    const previousSocket = player.socket;
    player.socket = socket;
    player.connected = true;
    player.lastSeen = Date.now();
    room.updatedAt = Date.now();
    const timer = room.disconnectTimers.get(player.id);
    if (timer) clearTimeout(timer);
    room.disconnectTimers.delete(player.id);
    if (previousSocket && previousSocket !== socket) {
      send(previousSocket, { type: "superseded" });
      previousSocket.close();
    }
  };

  const detach = (room: Room, player: RoomPlayer): void => {
    player.connected = false;
    player.socket = null;
    player.ready = false;
    player.lastSeen = Date.now();
    lastChatAt.delete(player.id);
    room.updatedAt = Date.now();
    store.transferHost(room);
    if (!room.game) {
      const timer = setTimeout(() => {
        if (room.game || player.connected || !store.rooms.has(room.code)) return;
        store.removePlayer(room, player.id);
        if (store.rooms.has(room.code)) settle(room);
      }, 90_000);
      room.disconnectTimers.set(player.id, timer);
    }
    settle(room);
  };

  const requireSession = (
    session: Session | undefined
  ): { room: Room; player: RoomPlayer; game: Game } => {
    if (!session) throw new Error("先创建或加入房间");
    const room = store.get(session.code);
    if (!room) throw new Error("房间不存在或已关闭");
    const player = room.players.find((candidate) => candidate.id === session.playerId);
    if (!player) throw new Error("你的座位已经不在房间里了");
    if (!room.game) throw new Error("牌局还没开始");
    return { room, player, game: room.game };
  };

  const server = createServer((request, response) => {
    void handleRequest(request, response);
  });

  const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 64 * 1024 });

  wss.on("connection", (socket: WebSocket, request: IncomingMessage) => {
    socket.on("error", () => socket.terminate());
    const ip = clientIp(request);
    if (wss.clients.size > MAX_CLIENTS) {
      send(socket, { type: "error", message: "服务器连接已满，请稍后再试" });
      socket.close(1008, "server full");
      return;
    }
    const current = ipConnections.get(ip) ?? 0;
    if (current >= MAX_CONNECTIONS_PER_IP) {
      send(socket, { type: "error", message: "同一网络连接数过多，请稍后再试" });
      socket.close(1008, "ip limit");
      return;
    }
    ipConnections.set(ip, current + 1);
    socketIps.set(socket, ip);
    messageBuckets.set(socket, { tokens: MESSAGE_BURST, updatedAt: Date.now() });
    alive.set(socket, true);
    lastMessageAt.set(socket, Date.now());

    let released = false;
    const releaseIp = () => {
      if (released) return;
      released = true;
      const next = (ipConnections.get(ip) ?? 1) - 1;
      if (next <= 0) ipConnections.delete(ip);
      else ipConnections.set(ip, next);
    };

    let session: Session | undefined;

    socket.on("message", (raw) => {
      const now = Date.now();
      lastMessageAt.set(socket, now);
      alive.set(socket, true);
      const bucket = messageBuckets.get(socket);
      if (bucket && !takeToken(bucket, now)) {
        send(socket, { type: "error", message: "操作太频繁，连接已断开" });
        socket.close(1008, "rate limit");
        return;
      }

      let message: ClientMessage;
      try {
        const parsed = JSON.parse(raw.toString()) as unknown;
        if (!parsed || typeof parsed !== "object") throw new Error();
        message = parsed as ClientMessage;
      } catch {
        send(socket, { type: "error", message: "消息格式不对" });
        return;
      }
      if (typeof message.type !== "string") {
        send(socket, { type: "error", message: "消息格式不对" });
        return;
      }

      try {
        switch (message.type) {
          case "create": {
            if (session) throw new Error("你已经在房间里了");
            sweepRooms();
            const { room, player } = store.create(
              readString(message, "name"),
              socketIps.get(socket) ?? ""
            );
            attach(room, player, socket);
            session = { code: room.code, playerId: player.id };
            sessions.set(socket, session);
            send(socket, {
              type: "session",
              code: room.code,
              playerId: player.id,
              token: player.token,
              name: player.name
            });
            settle(room);
            return;
          }
          case "join": {
            if (session) throw new Error("你已经在房间里了");
            sweepRooms();
            const ip = socketIps.get(socket) ?? "unknown";
            const now = Date.now();
            if (joinBlocked(joinFailures.get(ip), now)) {
              throw new Error("加入尝试太频繁，请稍后再试");
            }
            const code = readString(message, "code").trim().toUpperCase();
            let joined: { room: Room; player: RoomPlayer };
            try {
              joined = store.join(code, readString(message, "name"));
            } catch (error) {
              recordJoinFailure(joinFailures, ip, now);
              throw error;
            }
            joinFailures.delete(ip);
            const { room, player } = joined;
            attach(room, player, socket);
            session = { code: room.code, playerId: player.id };
            sessions.set(socket, session);
            send(socket, {
              type: "session",
              code: room.code,
              playerId: player.id,
              token: player.token,
              name: player.name
            });
            settle(room);
            return;
          }
          case "rejoin": {
            if (session) throw new Error("你已经在房间里了");
            sweepRooms();
            const code = readString(message, "code").trim().toUpperCase();
            const { room, player } = store.rejoin(
              code,
              readString(message, "playerId"),
              readString(message, "token")
            );
            attach(room, player, socket);
            session = { code: room.code, playerId: player.id };
            sessions.set(socket, session);
            send(socket, {
              type: "session",
              code: room.code,
              playerId: player.id,
              token: player.token,
              name: player.name
            });
            settle(room);
            return;
          }
          case "start": {
            if (!session) throw new Error("先创建或加入房间");
            const room = store.requireRoom(session.code);
            if (room.hostId !== session.playerId) throw new Error("只有房主可以开始");
            if (room.game) throw new Error("牌局已经开始了");
            const seats = store.seatsFor(room);
            if (seats.length < 2) throw new Error("至少需要 2 名在线玩家");
            room.players = room.players.filter((player) => player.connected).slice(0, MAX_PLAYERS);
            room.game = new Game(room.code, seats, { hostId: room.hostId });
            room.gameEndedAt = null;
            room.lastProgressSeq = 0;
            room.lastProgressAt = Date.now();
            settle(room);
            return;
          }
          case "play": {
            const { room, player, game } = requireSession(session);
            game.playCard(player.id, readString(message, "cardId"));
            settle(room);
            return;
          }
          case "chooseTile": {
            const { room, player, game } = requireSession(session);
            game.chooseTile(player.id, readString(message, "tileId"));
            settle(room);
            return;
          }
          case "chooseSteal": {
            const { room, player, game } = requireSession(session);
            game.chooseSteal(player.id, readString(message, "playerId"));
            settle(room);
            return;
          }
          case "chooseGreedy": {
            const { room, player, game } = requireSession(session);
            game.chooseGreedy(player.id, readString(message, "tileId"));
            settle(room);
            return;
          }
          case "dogResponse": {
            const { room, player, game } = requireSession(session);
            game.dogResponse(player.id, readBoolean(message, "giveDog"));
            settle(room);
            return;
          }
          case "ready": {
            const { room, player, game } = requireSession(session);
            if (game.phase !== "GAME_END") throw new Error("现在不是准备阶段");
            player.ready = readBoolean(message, "ready");
            room.updatedAt = Date.now();
            settle(room);
            return;
          }
          case "rematch": {
            if (!session) throw new Error("先创建或加入房间");
            const room = store.requireRoom(session.code);
            if (room.hostId !== session.playerId) throw new Error("只有房主可以再来一局");
            if (!room.game || room.game.phase !== "GAME_END") throw new Error("这一局还没结束");
            const connected = room.players.filter((player) => player.connected);
            if (connected.length < 2) throw new Error("至少需要 2 名在线玩家");
            const ready = connected.filter(
              (player) => player.id === room.hostId || player.ready
            );
            if (ready.length < 2) throw new Error("至少需要 2 名玩家准备");
            const force = readBoolean(message, "force");
            if (ready.length < connected.length && !force) {
              throw new Error(`还有 ${connected.length - ready.length} 人未准备`);
            }
            if (ready.length < connected.length) {
              for (const player of connected) {
                if (ready.includes(player)) continue;
                const socket = player.socket;
                if (socket) {
                  send(socket, {
                    type: "error",
                    message: "房主已开始下一局，你未准备，已回到首页"
                  });
                  send(socket, { type: "left" });
                  sessions.delete(socket);
                  socket.close(1008, "not ready");
                }
                lastChatAt.delete(player.id);
                player.socket = null;
                player.connected = false;
              }
            }
            room.players = ready;
            room.players.forEach((player, index) => {
              player.seat = index;
              player.ready = false;
            });
            const seats = store.seatsFor(room);
            room.game = new Game(room.code, seats, { hostId: room.hostId });
            room.gameEndedAt = null;
            room.lastProgressSeq = 0;
            room.lastProgressAt = Date.now();
            room.updatedAt = Date.now();
            settle(room);
            return;
          }
          case "leave": {
            if (!session) return;
            const room = store.get(session.code);
            if (room) {
              const player = room.players.find((candidate) => candidate.id === session?.playerId);
              if (player) {
                if (room.game) {
                  detach(room, player);
                } else {
                  lastChatAt.delete(player.id);
                  store.removePlayer(room, player.id);
                  if (store.rooms.has(room.code)) settle(room);
                }
              }
            }
            sessions.delete(socket);
            session = undefined;
            send(socket, { type: "left" });
            return;
          }
          case "quickChat": {
            const { room, player } = requireSession(session);
            const messageId = readString(message, "messageId");
            const phrase = QUICK_CHAT.find((item) => item.id === messageId);
            if (!phrase) throw new Error("没有这条快捷语");
            const now = Date.now();
            if (now - (lastChatAt.get(player.id) ?? 0) < 800) {
              throw new Error("发得太快了，缓一下");
            }
            lastChatAt.set(player.id, now);
            room.updatedAt = now;
            const chat = {
              type: "chat",
              playerId: player.id,
              messageId: phrase.id,
              text: phrase.text,
              at: now
            };
            for (const member of room.players) {
              if (member.connected && member.socket) send(member.socket, chat);
            }
            return;
          }
          case "ping":
            send(socket, { type: "pong" });
            return;
          default:
            throw new Error("没有这种操作");
        }
      } catch (error) {
        const text = error instanceof GameError || error instanceof Error ? error.message : "操作失败";
        send(socket, { type: "error", message: text });
      }
    });

    socket.on("pong", () => alive.set(socket, true));

    socket.on("close", () => {
      releaseIp();
      const active = sessions.get(socket);
      if (!active) return;
      const room = store.get(active.code);
      if (!room) return;
      const player = room.players.find((candidate) => candidate.id === active.playerId);
      if (!player || player.socket !== socket) return;
      detach(room, player);
    });
  });

  function handleRequest(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);
    if (url.pathname === "/health") {
      response.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      response.end(
        JSON.stringify({
          ok: true,
          rooms: store.rooms.size,
          players: Array.from(store.rooms.values()).reduce(
            (sum, room) => sum + room.players.filter((player) => player.connected).length,
            0
          ),
          uptime: process.uptime()
        })
      );
      return Promise.resolve();
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.writeHead(405, { Allow: "GET, HEAD" });
      response.end("Method Not Allowed");
      return Promise.resolve();
    }
    return serveStatic(url.pathname, request.method === "HEAD", response);
  }

  async function serveStatic(
    rawPath: string,
    headOnly: boolean,
    response: ServerResponse
  ): Promise<void> {
    if (!existsSync(CLIENT_DIST)) {
      response.writeHead(503, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("前端还没有构建。先运行 npm run build。");
      return;
    }
    let pathname: string;
    try {
      pathname = decodeURIComponent(rawPath);
    } catch {
      response.writeHead(400);
      response.end("Bad Request");
      return;
    }
    if (pathname === "/") pathname = "/index.html";
    const filePath = resolve(CLIENT_DIST, `.${pathname}`);
    if (!filePath.startsWith(`${CLIENT_DIST}${sep}`)) {
      response.writeHead(403);
      response.end("Forbidden");
      return;
    }
    try {
      const info = await stat(filePath);
      if (!info.isFile()) throw new Error("not a file");
      const body = await readFile(filePath);
      response.writeHead(200, {
        ...securityHeaders(),
        "Content-Type": MIME[extname(filePath).toLowerCase()] ?? "application/octet-stream",
        "Content-Length": body.length,
        "Cache-Control": pathname.startsWith("/assets/")
          ? "public, max-age=31536000, immutable"
          : "no-cache"
      });
      if (headOnly) response.end();
      else response.end(body);
    } catch {
      if (!extname(pathname)) {
        const index = resolve(CLIENT_DIST, "index.html");
        if (existsSync(index)) {
          const body = await readFile(index);
          response.writeHead(200, {
            ...securityHeaders(),
            "Content-Type": "text/html; charset=utf-8",
            "Content-Length": body.length,
            "Cache-Control": "no-cache"
          });
          if (headOnly) response.end();
          else response.end(body);
          return;
        }
      }
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("Not Found");
    }
  }

  const sweepTimer = setInterval(sweepRooms, 60 * 1000);
  const heartbeatTimer = setInterval(() => {
    const now = Date.now();
    for (const client of wss.clients) {
      if (alive.get(client) === false) {
        client.terminate();
        continue;
      }
      alive.set(client, false);
      try {
        client.ping();
      } catch {
        client.terminate();
        continue;
      }
      if (!sessions.has(client) && now - (lastMessageAt.get(client) ?? now) >= UNSEATED_IDLE_MS) {
        client.close(1008, "idle");
      }
    }
  }, HEARTBEAT_INTERVAL_MS);

  server.listen(port, host, () => {
    const address = server.address();
    const actualPort = typeof address === "object" && address ? address.port : port;
    const displayHost = host === "0.0.0.0" || host === "::" ? lanAddress() : host;
    console.log(`神偷大盗服务已启动: http://${displayHost}:${actualPort}`);
    console.log(`WebSocket: ws://${displayHost}:${actualPort}/ws`);
  });

  return {
    server,
    wss,
    store,
    close: async () => {
      clearInterval(sweepTimer);
      clearInterval(heartbeatTimer);
      for (const room of store.rooms.values()) {
        store.clearTimers(room);
        for (const timer of room.disconnectTimers.values()) clearTimeout(timer);
        room.disconnectTimers.clear();
      }
      store.rooms.clear();
      for (const client of wss.clients) client.terminate();
      wss.close();
      await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
    }
  };
}

function securityHeaders(): Record<string, string> {
  return {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "same-origin",
    "X-Frame-Options": "SAMEORIGIN",
    "Content-Security-Policy":
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self' ws: wss:; base-uri 'self'; form-action 'self'"
  };
}

function lanAddress(): string {
  for (const interfaces of Object.values(networkInterfaces())) {
    for (const item of interfaces ?? []) {
      if (item.family === "IPv4" && !item.internal) return item.address;
    }
  }
  return "localhost";
}

const isMain =
  process.argv[1] != null && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  startServer();
}
