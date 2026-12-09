import { useEffect, useRef, useState } from "react";
import { MAX_PLAYERS, type GameView } from "@steal/shared";
import {
  ArrowIcon,
  CheckIcon,
  CopyIcon,
  FlagIcon,
  LeaveIcon,
  LinkIcon,
  RulesIcon,
  SoundOffIcon,
  SoundOnIcon,
  UsersIcon
} from "./Icons";
import { copyText } from "../lib/clipboard";
import { ConfirmDialog } from "./ConfirmDialog";
import { sound } from "../lib/sound";

interface LobbyProps {
  view: GameView;
  myId: string;
  connected: boolean;
  onStart: () => void;
  onLeave: () => void;
  onRules: () => void;
}

export function Lobby({ view, myId, connected, onStart, onLeave, onRules }: LobbyProps) {
  const [copied, setCopied] = useState<"link" | "code" | null>(null);
  const [copyHint, setCopyHint] = useState<string | null>(null);
  const [manualText, setManualText] = useState<string | null>(null);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [muted, setMuted] = useState(() => sound.isMuted());
  const manualRef = useRef<HTMLInputElement>(null);
  const isHost = view.hostId === myId;
  const connectedCount = view.players.filter((player) => player.connected).length;
  const invite = `${location.origin}/?room=${view.code}`;

  useEffect(() => {
    if (!manualText) return;
    manualRef.current?.focus();
    manualRef.current?.select();
  }, [manualText]);

  const copy = async (kind: "link" | "code", text: string) => {
    const success = await copyText(text);
    if (!success) {
      setCopied(null);
      setManualText(text);
      setCopyHint("浏览器拦截了自动复制，请在下面手动复制：");
      return;
    }
    const message = kind === "link" ? "邀请链接已复制" : "房间码已复制";
    sound.play("copy");
    setCopied(kind);
    setCopyHint(message);
    setManualText(null);
    window.setTimeout(() => setCopied((current) => (current === kind ? null : current)), 1800);
    window.setTimeout(() => setCopyHint((current) => (current === message ? null : current)), 2200);
  };

  return (
    <div className="lobby">
      <header className="topbar">
        <div className="topbar__brand">
          <span className="brand__mark brand__mark--small">AR</span>
          <span className="topbar__title">神偷大盗</span>
        </div>
        <div className="topbar__center">
          <span className="room-chip">房间 {view.code}</span>
        </div>
        <div className="topbar__actions">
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
          <button className="icon-button" type="button" onClick={onRules} aria-label="规则">
            <RulesIcon size={20} />
          </button>
          <button
            className="icon-button"
            type="button"
            onClick={() => setLeaveOpen(true)}
            aria-label="离开房间"
          >
            <LeaveIcon size={20} />
          </button>
        </div>
      </header>

      <main className="lobby__main">
        <section className="lobby__intro">
          <p className="eyebrow">ROOM {view.code} · PRIVATE TABLE</p>
          <h1>
            等朋友
            <br />
            到齐。
          </h1>
          <p className="lobby__copy">发链接，等人齐，开局。</p>

          <div className="invite">
            <span className="invite__code" aria-label={`房间码 ${view.code}`}>
              {view.code}
            </span>
            <div className="invite__actions">
              <button
                className="btn btn--primary btn--compact"
                type="button"
                onClick={() => copy("link", invite)}
              >
                {copied === "link" ? <CheckIcon size={18} /> : <CopyIcon size={18} />}
                {copied === "link" ? "已复制链接" : "复制邀请链接"}
              </button>
              <button
                className="btn btn--quiet btn--compact"
                type="button"
                onClick={() => copy("code", view.code)}
              >
                {copied === "code" ? <CheckIcon size={18} /> : <LinkIcon size={18} />}
                {copied === "code" ? "已复制房间码" : "只复制房间码"}
              </button>
            </div>
            {copyHint && (
              <p className="lobby__copy-hint" role="status">
                {copyHint}
              </p>
            )}
            {manualText && (
              <div className="copy-fallback">
                <input
                  ref={manualRef}
                  readOnly
                  value={manualText}
                  aria-label="手动复制内容"
                  onFocus={(event) => event.currentTarget.select()}
                  onClick={(event) => event.currentTarget.select()}
                />
              </div>
            )}
          </div>

          <div className="lobby-flow" aria-label="发链接、等人齐、开局">
            <span className="lobby-flow__step">
              <LinkIcon size={16} />
              <em>发链接</em>
            </span>
            <ArrowIcon size={12} />
            <span className="lobby-flow__step">
              <UsersIcon size={16} />
              <em>2–5 人</em>
            </span>
            <ArrowIcon size={12} />
            <span className="lobby-flow__step">
              <FlagIcon size={16} />
              <em>开局</em>
            </span>
          </div>
        </section>

        <section className="lobby__seats" aria-label="玩家席位">
          <div className="lobby__seats-head">
            <h2>桌边的人</h2>
            <span>{connectedCount} / {MAX_PLAYERS}</span>
          </div>
          <ul className="seat-list">
            {Array.from({ length: MAX_PLAYERS }, (_, index) => {
              const player = view.players[index];
              if (!player) {
                return (
                  <li className="seat-row seat-row--empty" key={`empty-${index}`}>
                    <span className="seat-row__avatar">+</span>
                    <span className="seat-row__name">等待朋友…</span>
                  </li>
                );
              }
              return (
                <li
                  className={[
                    "seat-row",
                    player.id === myId ? "seat-row--you" : "",
                    player.connected ? "" : "seat-row--offline"
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  key={player.id}
                >
                  <span className="seat-row__avatar" aria-hidden="true">
                    {player.name.trim().slice(0, 1).toUpperCase()}
                  </span>
                  <span className="seat-row__name">
                    {player.name}
                    {player.id === myId && <em>你</em>}
                  </span>
                  <span className="seat-row__tags">
                    {player.isHost && <span className="tag">房主</span>}
                    <span className={player.connected ? "tag tag--live" : "tag tag--off"}>
                      {player.connected ? "已就位" : "离线"}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>

          <div className="lobby__action">
            {isHost ? (
              <>
                <button
                  className="btn btn--primary btn--wide"
                  type="button"
                  onClick={onStart}
                  disabled={connectedCount < 2 || !connected}
                >
                  {!connected
                    ? "正在重连…"
                    : connectedCount < 2
                      ? "至少需要 2 人"
                      : "开始分赃"}
                </button>
                <p className="lobby__hint">房主开局 · 立即发牌</p>
              </>
            ) : (
              <>
                <div className="lobby__waiting" role="status">
                  <span className="dot dot--live" />
                  等待房主开始…
                </div>
                <p className="lobby__hint">可先看规则</p>
              </>
            )}
          </div>
        </section>
      </main>

      <ConfirmDialog
        open={leaveOpen}
        eyebrow="LEAVE ROOM"
        title="离开房间？"
        body={`房间码是 ${view.code}，回来后可凭房间码重新加入。`}
        confirmLabel="离开房间"
        cancelLabel="继续等待"
        onConfirm={() => {
          setLeaveOpen(false);
          onLeave();
        }}
        onCancel={() => setLeaveOpen(false)}
      />
    </div>
  );
}
