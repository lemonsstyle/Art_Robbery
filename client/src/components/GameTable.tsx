import { useEffect, useMemo, useRef, useState } from "react";
import { QUICK_CHAT, RAID_INFO, cardLabel, describeEvent, type GameView } from "@steal/shared";
import type { SocketApi } from "../hooks/useSocket";
import { PlayingCard } from "./PlayingCard";
import { LootTile } from "./LootTile";
import { PlayerSeat } from "./PlayerSeat";
import { PendingPanel } from "./PendingPanel";
import { GameOver } from "./GameOver";
import { ActionLayer } from "./ActionLayer";
import { ActionLogModal, type LogEntry } from "./ActionLogModal";
import { ConfirmDialog } from "./ConfirmDialog";
import { VaultStacks } from "./VaultStacks";
import { EventTicker } from "./EventTicker";
import {
  ArrowIcon,
  BossIcon,
  CardIcon,
  ChatIcon,
  CloseIcon,
  CoinIcon,
  DogIcon,
  FeedIcon,
  HandIcon,
  LeaveIcon,
  RaidIcon,
  RulesIcon,
  SoundOffIcon,
  SoundOnIcon
} from "./Icons";
import { sound } from "../lib/sound";
import { playChatAudio } from "../lib/chatAudio";

const MIDDLE_SLOTS: Array<{ kind: "number" | "boss"; value: number }> = [
  { kind: "number", value: 0 },
  { kind: "number", value: 1 },
  { kind: "number", value: 2 },
  { kind: "number", value: 3 },
  { kind: "number", value: 3 },
  { kind: "number", value: 3 },
  { kind: "number", value: 4 },
  { kind: "number", value: 5 },
  { kind: "boss", value: 5 }
];

interface GameTableProps {
  view: GameView;
  myId: string;
  connected: boolean;
  api: SocketApi;
  onRules: () => void;
}

export function GameTable({ view, myId, connected, api, onRules }: GameTableProps) {
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [logOpen, setLogOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [chatOpen, setChatOpen] = useState(false);
  const [bubbles, setBubbles] = useState<Record<string, { text: string; at: number }>>({});
  const [dealing, setDealing] = useState(true);
  const [muted, setMuted] = useState(() => sound.isMuted());
  const [showHandGuide, setShowHandGuide] = useState(() => {
    try {
      return localStorage.getItem("art-robbery.hand-guide.v1") !== "done";
    } catch {
      return true;
    }
  });
  const lastSeqRef = useRef(0);
  const lastSoundSeqRef = useRef(0);
  const lastTurnRef = useRef<string | null>(null);
  const chatTriggerRef = useRef<HTMLButtonElement>(null);
  const quickChatRef = useRef<HTMLDivElement>(null);
  const bubbleTimers = useRef(new Map<string, number>());
  const lastTickSecondRef = useRef<number | null>(null);
  const wasConnectedRef = useRef(connected);

  const myPlayer = view.players.find((player) => player.id === myId);
  const opponents = view.players.filter((player) => player.id !== myId);
  const topOpponentCount = opponents.length === 3 ? 1 : Math.min(opponents.length, 2);
  const topOpponents = opponents.slice(0, topOpponentCount);
  const sideOpponents =
    opponents.length >= 3 ? opponents.slice(topOpponentCount, topOpponentCount + 2) : [];
  const currentPlayer = view.players.find((player) => player.id === view.currentPlayerId);
  const pending = view.pending;
  const pendingMine = pending?.actorId === myId;
  const stealPending = pending && pendingMine && pending.kind === "steal" ? pending : null;
  const stealCounts = new Map<string, number>(
    stealPending?.options.map((option) => [option.playerId, option.count]) ?? []
  );
  const myTurn =
    view.phase === "PLAYING" && view.currentPlayerId === myId && pending === null;
  const raidInfo = RAID_INFO[view.raid];
  const selectedCard =
    view.you?.hand.find((card) => card.id === selectedCardId) ?? null;

  useEffect(() => {
    setSelectedCardId(null);
  }, [view.currentPlayerId, view.pending?.kind, view.raid, view.phase]);

  useEffect(() => {
    if (!dealing) return;
    const timer = window.setTimeout(() => setDealing(false), 900);
    return () => window.clearTimeout(timer);
  }, [dealing]);

  useEffect(() => {
    if (connected && !wasConnectedRef.current) sound.play("reconnect");
    wasConnectedRef.current = connected;
  }, [connected]);

  useEffect(() => {
    if (!pending || pending.kind !== "dog") return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [pending]);

  useEffect(() => {
    const deadline = pending && "deadline" in pending ? pending.deadline : undefined;
    if (!pending || pending.actorId !== myId || !deadline) {
      lastTickSecondRef.current = null;
      return;
    }
    const seconds = Math.max(0, Math.ceil((deadline - now) / 1000));
    if (seconds > 0 && seconds <= 5 && lastTickSecondRef.current !== seconds) {
      lastTickSecondRef.current = seconds;
      sound.play("tick");
    }
  }, [pending, now, myId]);

  useEffect(() => {
    if (view.seq < lastSeqRef.current) {
      lastSeqRef.current = 0;
      setLog([]);
    }
    if (view.seq <= lastSeqRef.current) return;
    lastSeqRef.current = view.seq;
    const entries: LogEntry[] = view.events.map((event, index) => {
      const description = describeEvent(event, view.players);
      const isMarker = event.type === "raidStart" || event.type === "gameStart";
      return {
        key: view.seq * 100 + index,
        text: isMarker ? description : `第 ${view.raid} 轮 · ${description}`
      };
    });
    if (entries.length > 0) setLog((previous) => [...entries, ...previous].slice(0, 30));
  }, [view.seq, view.raid, view.events, view.players]);

  useEffect(() => {
    if (view.phase === "LOBBY") {
      lastSoundSeqRef.current = 0;
      return;
    }
    if (view.seq < lastSoundSeqRef.current) lastSoundSeqRef.current = 0;
    if (view.seq <= lastSoundSeqRef.current) return;
    lastSoundSeqRef.current = view.seq;

    const events = view.events;
    const gameStart = events.find((event) => event.type === "gameStart");
    const play = events.find((event) => event.type === "play");
    const take = events.find((event) => event.type === "take");
    const dogTaken = events.find((event) => event.type === "dogTaken");
    const dogGiven = events.find((event) => event.type === "dogGiven");
    const bossLost = events.find((event) => event.type === "bossLost");
    const raidStart = events.find((event) => event.type === "raidStart");
    const raidEnd = events.find((event) => event.type === "raidEnd");

    if (gameStart) sound.play("deal");
    else if (raidStart) sound.play("roundStart");
    if (play) sound.play("play");
    if (take) {
      const dogKept = take.from === "player" && view.dogHolderId === take.targetId;
      window.setTimeout(
        () =>
          sound.play(
            dogKept ? "dogKept" : take.from === "player" ? "steal" : "take"
          ),
        180
      );
      if (take.tile.kind === "boss") {
        window.setTimeout(() => sound.play("boss"), 420);
      }
    }
    if (dogTaken) window.setTimeout(() => sound.play("dog"), 120);
    if (dogGiven) window.setTimeout(() => sound.play("dogGiven"), 120);
    if (bossLost) {
      window.setTimeout(() => sound.play("bossLost"), 120);
    } else if (
      raidEnd &&
      view.players.some((player) =>
        player.loot.some((tile) => tile.kind === "boss" && tile.raid === view.raid)
      )
    ) {
      window.setTimeout(() => sound.play("bossKept"), 120);
    }
    if (raidEnd) window.setTimeout(() => sound.play("roundEnd"), 300);
    if (view.pending?.actorId === myId) {
      window.setTimeout(() => sound.play("prompt"), 260);
    }
  }, [view.seq, view.events, view.phase, view.pending, myId]);

  useEffect(() => {
    if (
      view.phase === "PLAYING" &&
      view.currentPlayerId === myId &&
      lastTurnRef.current !== myId
    ) {
      sound.play("turn");
    }
    lastTurnRef.current = view.currentPlayerId;
  }, [view.currentPlayerId, view.phase, myId]);

  useEffect(() => {
    const chat = api.chat;
    if (!chat) return;
    const phrase = QUICK_CHAT.find((item) => item.id === chat.messageId);
    if (phrase && chat.playerId !== myId) playChatAudio(phrase.audio);
    setBubbles((previous) => ({
      ...previous,
      [chat.playerId]: { text: chat.text, at: chat.at }
    }));
    const existing = bubbleTimers.current.get(chat.playerId);
    if (existing) window.clearTimeout(existing);
    const timer = window.setTimeout(() => {
      setBubbles((previous) => {
        const current = previous[chat.playerId];
        if (!current || current.at !== chat.at) return previous;
        const next = { ...previous };
        delete next[chat.playerId];
        return next;
      });
      bubbleTimers.current.delete(chat.playerId);
    }, 4500);
    bubbleTimers.current.set(chat.playerId, timer);
  }, [api.chat, myId]);

  useEffect(
    () => () => {
      for (const timer of bubbleTimers.current.values()) window.clearTimeout(timer);
      bubbleTimers.current.clear();
    },
    []
  );

  useEffect(() => {
    if (!chatOpen) return;
    const frame = window.requestAnimationFrame(() => {
      quickChatRef.current?.querySelector<HTMLButtonElement>(".quick-chat__item:not(:disabled)")?.focus();
    });
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (quickChatRef.current?.contains(target) || chatTriggerRef.current?.contains(target)) return;
      setChatOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [chatOpen]);

  const eligibleMiddle = useMemo(() => {
    const set = new Set<string>();
    if (pending && pendingMine && (pending.kind === "middle" || pending.kind === "greedy")) {
      for (const id of pending.tileIds) set.add(id);
    }
    return set;
  }, [pending, pendingMine]);

  const stealTargets = useMemo(() => {
    const set = new Set<string>();
    if (pending && pendingMine && pending.kind === "steal") {
      for (const option of pending.options) set.add(option.playerId);
    }
    return set;
  }, [pending, pendingMine]);

  const dismissHandGuide = () => {
    setShowHandGuide(false);
    try {
      localStorage.setItem("art-robbery.hand-guide.v1", "done");
    } catch {
      // ignore storage failures
    }
  };

  const playSelected = () => {
    if (!selectedCardId || !myTurn || !connected) return;
    dismissHandGuide();
    sound.play("click");
    api.playCard(selectedCardId);
    setSelectedCardId(null);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (chatOpen) {
          setChatOpen(false);
          chatTriggerRef.current?.focus();
        } else {
          setSelectedCardId(null);
        }
        return;
      }
      if (event.key !== "Enter" || !selectedCardId || !myTurn || !connected) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target?.closest("button, input, textarea, select, [role='dialog'], [contenteditable='true']")) {
        return;
      }
      event.preventDefault();
      dismissHandGuide();
      sound.play("click");
      api.playCard(selectedCardId);
      setSelectedCardId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [api, chatOpen, connected, myTurn, selectedCardId]);

  const onMiddleTile = (tileId: string) => {
    if (!connected || !pending || !pendingMine) return;
    sound.play("select");
    if (pending.kind === "middle") api.chooseTile(tileId);
    if (pending.kind === "greedy") api.chooseGreedy(tileId);
  };

  const onStealTarget = (playerId: string) => {
    if (!connected || !pending || !pendingMine || pending.kind !== "steal") return;
    sound.play("select");
    api.chooseSteal(playerId);
  };

  const myAllLoot = myPlayer?.loot ?? [];
  const myLoot = myAllLoot
    .filter((tile) => !tile.secured)
    .sort(
      (a, b) =>
        a.value - b.value ||
        (a.kind === "boss" ? 1 : 0) - (b.kind === "boss" ? 1 : 0) ||
        a.id.localeCompare(b.id)
    );
  const myCurrentBoss = myAllLoot.find(
    (tile) => tile.raid === view.raid && tile.kind === "boss"
  );
  const myPoints = myLoot.reduce((sum, tile) => sum + tile.value, 0);
  const myAlibi = myLoot.reduce((sum, tile) => sum + tile.alibi, 0);
  const bossOnTable = view.middle.some((tile) => tile.kind === "boss");
  const dogOnTable = view.dogHolderId === null;
  const tableClassName = [
    "table",
    bossOnTable ? "table--boss-table" : "",
    dogOnTable ? "table--dog-table" : ""
  ]
    .filter(Boolean)
    .join(" ");

  const renderOpponent = (player: (typeof opponents)[number], extra = "") => (
    <PlayerSeat
      key={player.id}
      player={player}
      currentRaid={view.raid}
      isCurrent={view.currentPlayerId === player.id}
      hasDog={view.dogHolderId === player.id}
      chatText={bubbles[player.id]?.text}
      stealable={connected && stealTargets.has(player.id)}
      stealMode={Boolean(stealPending)}
      stealCount={stealCounts.get(player.id)}
      stealValue={stealPending?.value}
      onSteal={() => onStealTarget(player.id)}
      className={extra}
    />
  );

  const turnText =
    view.phase === "RAID_END"
      ? "本轮结束，正在整理赃物"
      : view.phase === "GAME_END"
        ? "牌局结束，开始结算"
        : pending
          ? pendingMine
            ? "轮到你做选择"
            : `等待 ${view.players.find((player) => player.id === pending.actorId)?.name ?? "对手"} 做选择`
          : myTurn
            ? "轮到你出牌"
            : `${currentPlayer?.name ?? "对手"} 出牌中`;
  const turnActor = pending
    ? view.players.find((player) => player.id === pending.actorId)
    : currentPlayer;
  const turnInitial =
    myTurn || pendingMine
      ? "你"
      : turnActor?.name.trim().slice(0, 1).toUpperCase() ?? "·";
  const turnName = turnActor?.name.trim() || "对手";
  const turnShort = !connected
    ? "连接断开"
    : view.phase === "RAID_END"
      ? "本轮结束"
      : view.phase === "GAME_END"
        ? "牌局结束"
        : pending
          ? pendingMine
            ? "你来选择"
            : `等待${turnName}选择`
          : myTurn
            ? "你的回合"
            : `${turnName}出牌中`;

  const nextRaid = view.raid < 4 ? RAID_INFO[(view.raid + 1) as 1 | 2 | 3 | 4] : null;

  const usedMiddleTiles = new Set<string>();
  const middleSlots = MIDDLE_SLOTS.map((slot, index) => {
    const tile = view.middle.find(
      (candidate) =>
        !usedMiddleTiles.has(candidate.id) &&
        candidate.kind === slot.kind &&
        candidate.value === slot.value
    );
    if (tile) usedMiddleTiles.add(tile.id);
    return { slot, tile, key: `${slot.kind}-${slot.value}-${index}` };
  });

  const bossLosses = view.events.flatMap((event) => {
    if (event.type !== "bossLost") return [];
    const name = view.players.find((player) => player.id === event.playerId)?.name ?? "有人";
    return [{ key: `${event.playerId}-${event.tile.id}`, name }];
  });

  return (
    <div className="game">
      <header className="topbar">
        <div className="topbar__brand">
          <span className="brand__mark brand__mark--small">AR</span>
          <span className="topbar__title">神偷大盗</span>
        </div>

        <div className="topbar__actions">
          <span className={connected ? "conn conn--live" : "conn"} title={connected ? "已连接" : "重连中"}>
            <i />
          </span>
          <button
            className="icon-button"
            type="button"
            onClick={() => {
              sound.unlock();
              if (!muted) sound.play("click");
              const next = sound.toggle();
              setMuted(next);
            }}
            aria-label={muted ? "开启音效和音乐" : "关闭音效和音乐"}
            title={muted ? "开启音效和音乐" : "关闭音效和音乐"}
          >
            {muted ? <SoundOffIcon size={20} /> : <SoundOnIcon size={20} />}
          </button>
          <button
            className="icon-button"
            type="button"
            onClick={() => {
              sound.play("click");
              setLogOpen(true);
            }}
            aria-label="最近动作"
            title="最近动作"
          >
            <FeedIcon size={20} />
          </button>
          <button
            className="icon-button"
            type="button"
            onClick={() => {
              sound.play("click");
              onRules();
            }}
            aria-label="规则"
            title="规则"
          >
            <RulesIcon size={20} />
          </button>
          <button
            className="icon-button"
            type="button"
            onClick={() => {
              sound.play("click");
              setLeaveOpen(true);
            }}
            aria-label="离开牌桌"
            title="离开牌桌"
          >
            <LeaveIcon size={20} />
          </button>
        </div>
      </header>

      {!connected && (
        <div className="conn-banner" role="status">
          <span className="conn-banner__dot" aria-hidden="true" />
          <span>连接断开，正在重连…你的回合会自动出牌</span>
        </div>
      )}

      <main className="game__board">
        <section
          className="opponents"
          data-count={topOpponents.length}
          aria-label="对手"
        >
          {topOpponents.map((player) => renderOpponent(player))}
        </section>

        <div
          className={[
            "table-zone",
            sideOpponents.length > 0 ? "table-zone--with-sides" : ""
          ]
            .filter(Boolean)
            .join(" ")}
        >
          {sideOpponents[0] &&
            renderOpponent(sideOpponents[0], "seat--side seat--side-left")}

            <section className={tableClassName} aria-label="牌桌中央">
            <div className="table__head">
              <div className="table__round">
                <span className="table__round-index">0{view.raid}</span>
                <div className="table__round-copy">
                  <h2>{raidInfo.name}</h2>
                  <div className="raid-track" aria-label="四轮进度">
                    {[1, 2, 3, 4].map((raid) => (
                      <span
                        key={raid}
                        className={[
                          "raid-track__dot",
                          raid < view.raid ? "is-done" : "",
                          raid === view.raid ? "is-active" : ""
                        ]
                          .filter(Boolean)
                          .join(" ")}
                        title={RAID_INFO[raid as 1 | 2 | 3 | 4].name}
                      >
                        <i />
                      </span>
                    ))}
                  </div>
                </div>
                <span className="table__round-icon" aria-hidden="true">
                  <RaidIcon raid={view.raid} size={42} />
                </span>
              </div>
              <div className="table__status">
                <span
                  key={`${view.currentPlayerId ?? "none"}-${pending?.kind ?? "none"}`}
                  className={[
                    "turn-pill",
                    myTurn ? "turn-pill--you" : "",
                    pendingMine ? "turn-pill--choose" : ""
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  role="status"
                  aria-live="polite"
                  title={connected ? turnText : "连接断开，正在重连"}
                  aria-label={connected ? turnText : "连接断开，正在重连"}
                >
                  <span className="turn-pill__avatar">{turnInitial}</span>
                  <span className="turn-pill__text">{turnShort}</span>
                  <i />
                </span>
                {!stealPending && (
                  <PendingPanel
                    view={view}
                    myId={myId}
                    now={now}
                    connected={connected}
                    onDogResponse={api.dogResponse}
                  />
                )}
                <EventTicker view={view} />
                {view.notice && <span className="table__notice">{view.notice}</span>}
              </div>
            </div>

            {stealPending && (
              <div className="steal-callout" role="status">
                <span className="steal-callout__value">抢 {stealPending.value}</span>
                <span>选一个亮起的玩家</span>
              </div>
            )}

            <div className="table__center" data-discard>
              <div className="table__middle" data-middle>
                {middleSlots.map(({ slot, tile, key }) =>
                  tile ? (
                    <LootTile
                      key={key}
                      tile={tile}
                      eligible={eligibleMiddle.has(tile.id)}
                      disabled={!connected || !eligibleMiddle.has(tile.id)}
                      onClick={
                        eligibleMiddle.has(tile.id) ? () => onMiddleTile(tile.id) : undefined
                      }
                      className="tile--enter"
                    />
                  ) : (
                    <span
                      className="table__slot-empty"
                      key={key}
                      aria-label={`${slot.kind === "boss" ? "老板" : `数字 ${slot.value}`} 已取走`}
                    />
                  )
                )}
              </div>
            </div>
            </section>

          {sideOpponents[1] &&
            renderOpponent(sideOpponents[1], "seat--side seat--side-right")}
        </div>

        <section className="you-area" aria-label="你的手牌与赃物">
          <div
            className={[
              "hand-wrap",
              view.currentPlayerId === myId ? "is-current" : "",
              myCurrentBoss ? "is-boss-holder" : "",
              view.dogHolderId === myId ? "is-dog-holder" : "",
              !connected ? "is-offline" : ""
            ]
              .filter(Boolean)
              .join(" ")}
          >
            <div className="player-console">
              <div className="player-console__head">
                <span className="player-console__name">{myPlayer?.name ?? "你"}</span>
                {myCurrentBoss && (
                  <span
                    className="holder-seal holder-seal--boss"
                    title="持有老板：本轮结束需同时持有 4 或 5 才能留下"
                  >
                    <BossIcon size={18} />
                    <b>老板</b>
                    <em>需本轮 4/5</em>
                  </span>
                )}
                {view.dogHolderId === myId && (
                  <span className="holder-seal holder-seal--dog" title="持有看门狗">
                    <DogIcon size={18} />
                    <b>看门狗</b>
                  </span>
                )}
                <button
                  className="chat-trigger"
                  type="button"
                  ref={chatTriggerRef}
                  onClick={() => {
                    sound.play("click");
                    setChatOpen((open) => !open);
                  }}
                  aria-label="快捷语"
                  aria-expanded={chatOpen}
                  aria-controls="quick-chat"
                >
                  <ChatIcon size={18} />
                  <span>快捷语</span>
                </button>
                <div className="hand-meta hand-meta--inline">
                  {myTurn && (
                    <span
                      className="self-turn"
                      title="轮到你出牌"
                      aria-label="轮到你出牌"
                    >
                      <i />
                      <CardIcon size={12} />
                    </span>
                  )}
                  {pendingMine && (
                    <span
                      className="self-turn self-turn--choice"
                      title="轮到你选择"
                      aria-label="轮到你选择"
                    >
                      <i />
                      <HandIcon size={12} />
                    </span>
                  )}
                  {selectedCard && (
                    <span className="hand-meta__label">已选：{cardLabel(selectedCard)}</span>
                  )}
                  {selectedCard && myTurn && (
                    <button
                      className="btn btn--primary btn--compact"
                      type="button"
                      disabled={!connected}
                      onClick={playSelected}
                    >
                      打出这张牌
                    </button>
                  )}

                </div>
                <span
                  className="player-console__meta"
                  title={`本轮 ${myPoints} 分，${myAlibi} 白点`}
                  aria-label={`本轮 ${myPoints} 分，${myAlibi} 白点`}
                >
                  <span className="player-console__stat">
                    <CoinIcon size={12} />
                    {myPoints}
                  </span>
                  <span className="player-console__stat">
                    <span className="alibi-dot" aria-hidden="true" />
                    {myAlibi}
                  </span>
                </span>
              </div>
              <div className="player-console__body">
                <div className="player-console__loot" data-loot={myId}>
                  {myLoot.length === 0 ? (
                    <span
                      className="player-console__empty"
                      title="还没有赃物"
                      aria-label="还没有赃物"
                    >
                      <span className="loot-empty" aria-hidden="true" />
                    </span>
                  ) : (
                    myLoot.map((tile) => (
                      <LootTile key={tile.id} tile={tile} size="sm" />
                    ))
                  )}
                </div>

                <div
                  className={["hand", myTurn ? "is-active" : ""].filter(Boolean).join(" ")}
                  data-hand="you"
                >
                  {view.you?.hand.map((card, index) => (
                    <PlayingCard
                      key={card.id}
                      card={card}
                      selected={card.id === selectedCardId}
                      disabled={!myTurn || !connected}
                      onClick={
                        myTurn && connected
                          ? () => {
                              sound.play("select");
                              setSelectedCardId(card.id);
                            }
                          : undefined
                      }
                      onDoubleClick={
                        myTurn && connected
                          ? () => {
                              dismissHandGuide();
                              sound.play("click");
                              api.playCard(card.id);
                            }
                          : undefined
                      }
                      style={dealing ? { animationDelay: `${index * 45}ms` } : undefined}
                      className={dealing ? "card--deal" : ""}
                    />
                  ))}
                </div>
              </div>
              <VaultStacks tiles={myAllLoot.filter((tile) => tile.secured)} />
            </div>

            {bubbles[myId]?.text && (
              <div className="chat-bubble chat-bubble--self" role="status">
                {bubbles[myId].text}
              </div>
            )}

            {chatOpen && (
              <div
                className="quick-chat"
                id="quick-chat"
                role="group"
                aria-label="快捷语"
                ref={quickChatRef}
              >
                <div className="quick-chat__head">
                  <span>快捷语</span>
                  <button
                    type="button"
                    onClick={() => {
                      setChatOpen(false);
                      window.requestAnimationFrame(() => chatTriggerRef.current?.focus());
                    }}
                    aria-label="关闭快捷语"
                  >
                    <CloseIcon size={16} />
                  </button>
                </div>
                {QUICK_CHAT.map((phrase) => (
                  <button
                    className="quick-chat__item"
                    type="button"
                    key={phrase.id}
                    disabled={!connected}
                    onClick={() => {
                      if (!connected) return;
                      playChatAudio(phrase.audio);
                      api.sendChat(phrase.id);
                      setChatOpen(false);
                      window.requestAnimationFrame(() => chatTriggerRef.current?.focus());
                    }}
                  >
                    {phrase.text}
                  </button>
                ))}
              </div>
            )}

            {showHandGuide && myTurn && connected && (
              <div
                className="hand-guide"
                role="status"
                aria-label="点一张牌选中，再点打出；也可以双击直接打出"
                title="点一张牌选中，再点打出；也可以双击直接打出"
              >
                <span className="hand-guide__step">
                  <CardIcon size={14} />
                  <em>点牌</em>
                </span>
                <ArrowIcon size={12} />
                <span className="hand-guide__step">
                  <HandIcon size={14} />
                  <em>点打出</em>
                </span>
              </div>
            )}
          </div>
        </section>
      </main>

      <ActionLayer view={view} myId={myId} />

      {view.phase === "RAID_END" && (
        <div className="round-overlay" key={`raid-${view.raid}`} role="status">
          <div className="round-overlay__card">
            <p className="eyebrow">RAID {view.raid} COMPLETE</p>
            <span className="round-overlay__number">0{view.raid}</span>
            <h2>{raidInfo.name}，分完了</h2>
            <p>{nextRaid ? `下一轮：${nextRaid.name}。手里的牌留着，牌堆不洗。` : "四轮结束，开始结算。"}</p>
            {bossLosses.length > 0 && (
              <div className="round-overlay__boss">
                <p className="round-overlay__boss-title">
                  <BossIcon size={18} />
                  老板失效 · {bossLosses.map((item) => item.name).join("、")}
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {view.phase === "GAME_END" && (
        <GameOver
          view={view}
          myId={myId}
          connected={connected}
          onRematch={api.rematch}
          onReady={api.ready}
          onLeave={api.leave}
        />
      )}

      <ConfirmDialog
        open={leaveOpen}
        eyebrow="LEAVE TABLE"
        title="离开牌桌？"
        body="本局将由自动出牌接管，当前座位无法恢复。"
        confirmLabel="离开牌桌"
        cancelLabel="继续游戏"
        onConfirm={() => {
          setLeaveOpen(false);
          api.leave();
        }}
        onCancel={() => setLeaveOpen(false)}
      />

      <ActionLogModal
        open={logOpen}
        roomCode={view.code}
        entries={log}
        onClose={() => setLogOpen(false)}
      />
    </div>
  );
}
