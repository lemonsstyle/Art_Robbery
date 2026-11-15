import { describe, expect, it } from "vitest";
import {
  GAME_OVER_TTL_MS,
  GAME_STALL_TTL_MS,
  LOBBY_TTL_MS,
  MAX_ROOMS,
  RoomStore
} from "../src/rooms";
import { MAX_ROOMS_PER_IP } from "../src/limits";
import { Game } from "@steal/shared";

describe("RoomStore", () => {
  it("creates a six-letter room and assigns the host", () => {
    const store = new RoomStore();
    const { room, player } = store.create("阿飞");
    expect(room.code).toMatch(/^[A-Z]{6}$/);
    expect(room.hostId).toBe(player.id);
    expect(player.connected).toBe(true);
    expect(store.buildView(room, player.id).phase).toBe("LOBBY");
  });

  it("accepts five players and rejects the sixth", () => {
    const store = new RoomStore();
    const { room } = store.create("P1");
    for (let index = 2; index <= 5; index += 1) {
      store.join(room.code, `P${index}`);
    }
    expect(room.players).toHaveLength(5);
    expect(() => store.join(room.code, "P6")).toThrow("房间已满");
  });

  it("rejects duplicate names and restores a seat with the right token", () => {
    const store = new RoomStore();
    const { room, player } = store.create("阿飞");
    expect(() => store.join(room.code, "阿飞")).toThrow("名字已经有人用了");
    expect(() => store.rejoin(room.code, player.id, "wrong")).toThrow("无法恢复座位");
    const restored = store.rejoin(room.code, player.id, player.token);
    expect(restored.player.id).toBe(player.id);
  });

  it("transfers host to a connected player when a new player joins after the host leaves", () => {
    const store = new RoomStore();
    const { room } = store.create("旧房主");
    room.players[0].connected = false;
    const { player } = store.join(room.code, "新房主");
    expect(room.hostId).toBe(player.id);
  });

  it("starts a game with the connected seats", () => {
    const store = new RoomStore();
    const { room } = store.create("P1");
    store.join(room.code, "P2");
    const seats = store.seatsFor(room);
    const game = new Game(room.code, seats, { hostId: room.hostId });
    expect(game.players).toHaveLength(2);
    expect(game.getView(seats[0].id).phase).toBe("PLAYING");
  });

  it("caps the total number of rooms", () => {
    const store = new RoomStore();
    for (let index = 0; index < MAX_ROOMS; index += 1) {
      store.create(`P${index}`);
    }
    expect(() => store.create("P51")).toThrow("房间已满");
  });

  it("limits how many rooms one ip can create", () => {
    const store = new RoomStore();
    for (let index = 0; index < MAX_ROOMS_PER_IP; index += 1) {
      store.create(`P${index}`, "203.0.113.1");
    }
    expect(() => store.create("P4", "203.0.113.1")).toThrow("最多创建");
    expect(() => store.create("P5", "203.0.113.2")).not.toThrow();
  });

  it("sweeps lobby rooms that have not started within five minutes", () => {
    const store = new RoomStore();
    const { room } = store.create("P1");
    const removed = store.sweep(room.updatedAt + LOBBY_TTL_MS);
    expect(removed.map((item) => item.code)).toContain(room.code);
    expect(store.rooms.size).toBe(0);
  });

  it("keeps a started room past the lobby ttl", () => {
    const store = new RoomStore();
    const { room } = store.create("P1");
    store.join(room.code, "P2");
    const seats = store.seatsFor(room);
    room.game = new Game(room.code, seats, { hostId: room.hostId });
    const removed = store.sweep(room.updatedAt + LOBBY_TTL_MS * 10);
    expect(removed).toHaveLength(0);
    expect(store.rooms.has(room.code)).toBe(true);
  });

  it("keeps a disconnected game while auto-play is still making progress", () => {
    const store = new RoomStore();
    const { room } = store.create("P1");
    store.join(room.code, "P2");
    const seats = store.seatsFor(room);
    room.game = new Game(room.code, seats, { hostId: room.hostId });
    room.players.forEach((player) => {
      player.connected = false;
    });
    room.lastProgressAt = Date.now();
    const removed = store.sweep(Date.now() + GAME_STALL_TTL_MS - 1);
    expect(removed).toHaveLength(0);
    expect(store.rooms.has(room.code)).toBe(true);
  });

  it("sweeps a disconnected game after ten minutes without progress", () => {
    const store = new RoomStore();
    const { room } = store.create("P1");
    store.join(room.code, "P2");
    const seats = store.seatsFor(room);
    room.game = new Game(room.code, seats, { hostId: room.hostId });
    room.players.forEach((player) => {
      player.connected = false;
    });
    room.lastProgressAt = Date.now() - GAME_STALL_TTL_MS;
    const removed = store.sweep(Date.now());
    expect(removed.map((item) => item.code)).toContain(room.code);
  });

  it("sweeps finished rooms after five minutes without activity", () => {
    const store = new RoomStore();
    const { room } = store.create("P1");
    store.join(room.code, "P2");
    const seats = store.seatsFor(room);
    room.game = new Game(room.code, seats, { hostId: room.hostId });
    const endedAt = Date.now() - GAME_OVER_TTL_MS;
    room.gameEndedAt = endedAt;
    room.updatedAt = endedAt;
    const removed = store.sweep(Date.now());
    expect(removed.map((item) => item.code)).toContain(room.code);
  });

  it("frees expired lobby slots for new rooms", () => {
    const store = new RoomStore();
    for (let index = 0; index < MAX_ROOMS; index += 1) {
      store.create(`P${index}`);
    }
    store.sweep(Date.now() + LOBBY_TTL_MS);
    expect(store.rooms.size).toBe(0);
    expect(() => store.create("新房")).not.toThrow();
  });
});
