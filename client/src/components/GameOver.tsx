import { useEffect, useState } from "react";
import { RAID_INFO, type GameView, type Raid } from "@steal/shared";
import { BossIcon, CoinIcon, CrownIcon } from "./Icons";
import { ScoreChart } from "./ScoreChart";
import { useDialogFocus } from "../hooks/useDialogFocus";
import { sound } from "../lib/sound";

interface GameOverProps {
  view: GameView;
  myId: string;
  connected: boolean;
  onRematch: (force?: boolean) => void;
  onReady: (ready: boolean) => void;
  onLeave: () => void;
}

function Score({ value }: { value: number }) {
  const [shown, setShown] = useState(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setShown(value);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const duration = 650;
    const tick = (time: number) => {
      const progress = Math.min(1, (time - start) / duration);
      const eased = 1 - (1 - progress) ** 3;
      setShown(Math.round(value * eased));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  return <span className="score-number">{shown}</span>;
}

export function GameOver({ view, myId, connected, onRematch, onReady, onLeave }: GameOverProps) {
  const result = view.result;
  const dialogRef = useDialogFocus<HTMLDivElement>(Boolean(result), {
    initialFocus: "container"
  });

  useEffect(() => {
    if (!result) return;
    const won = result.winnerIds.includes(myId);
    const timer = window.setTimeout(() => sound.play(won ? "win" : "lose"), 350);
    return () => window.clearTimeout(timer);
  }, []);

  if (!result) return null;
  const winners = new Set(result.winnerIds);
  const isHost = view.hostId === myId;
  const winnerNames = result.players
    .filter((player) => winners.has(player.playerId))
    .map((player) => player.name)
    .join("、");
  const bossLosses = view.events.flatMap((event) => {
    if (event.type !== "bossLost") return [];
    const name = view.players.find((player) => player.id === event.playerId)?.name ?? "有人";
    return [{ key: `${event.playerId}-${event.tile.id}`, name }];
  });
  const podium = result.players
    .filter((player) => !player.eliminated)
    .slice(0, 3);
  const maxScore = Math.max(1, ...result.players.map((player) => player.score));
  const rankInfo = new Map<string, { label: string; tied: boolean }>();
  let lastScore: number | null = null;
  let lastAlibi: number | null = null;
  let currentRank = 0;
  result.players.forEach((player, index) => {
    if (player.eliminated) {
      rankInfo.set(player.playerId, { label: "出局", tied: false });
      return;
    }
    const tied = lastScore === player.score && lastAlibi === player.alibi;
    if (!tied) currentRank = index + 1;
    rankInfo.set(player.playerId, {
      label: String(currentRank).padStart(2, "0"),
      tied
    });
    lastScore = player.score;
    lastAlibi = player.alibi;
  });

  const livePlayers = new Map(view.players.map((player) => [player.id, player]));
  const connectedPlayers = view.players.filter((player) => player.connected);
  const connectedCount = connectedPlayers.length;
  const readyCount = connectedPlayers.filter((player) => player.ready).length;
  const meReady = Boolean(livePlayers.get(myId)?.ready);
  const canStart = connectedCount >= 2 && readyCount === connectedCount;
  const canForce = connectedCount >= 2 && readyCount >= 2 && readyCount < connectedCount;
  const statusOf = (playerId: string) => {
    const live = livePlayers.get(playerId);
    if (!live?.connected) return { className: "is-offline", label: "离线" };
    return live.ready
      ? { className: "is-ready", label: "已准备" }
      : { className: "is-waiting", label: "未准备" };
  };

  return (
    <div className="modal-backdrop modal-backdrop--solid">
      <div
        className="modal gameover"
        role="dialog"
        aria-modal="true"
        aria-labelledby="over-title"
        tabIndex={-1}
        ref={dialogRef}
      >
        <header className="gameover__head">
          <div className="gameover__crown" aria-hidden="true">
            <CrownIcon size={44} />
          </div>
          <p className="eyebrow">FINAL SCORE</p>
          <h2 id="over-title">
            {result.winnerIds.length > 0 ? `${winnerNames} 拿走了最大一份` : "全员被捕"}
          </h2>
          {bossLosses.length > 0 && (
            <p className="gameover__boss-lost">
              <BossIcon size={16} />
              老板失效 · {bossLosses.map((item) => item.name).join("、")}
            </p>
          )}
        </header>

        <div
          className="gameover__ready"
          role="status"
          aria-label={`准备进度 ${readyCount}/${connectedCount}`}
        >
          <div className="gameover__ready-copy">
            <span>准备进度</span>
            <strong>
              {readyCount}/{connectedCount}
            </strong>
          </div>
          <div className="gameover__ready-bar" aria-hidden="true">
            <i
              style={{
                width: connectedCount
                  ? `${Math.round((readyCount / connectedCount) * 100)}%`
                  : "0%"
              }}
            />
          </div>
        </div>

        {podium.length > 0 && (
          <>
            <div
              className="gameover__podium"
              style={{
                gridTemplateColumns: `repeat(${podium.length}, minmax(0, 1fr))`
              }}
              role="list"
              aria-label="最终排名前三名"
            >
              {podium.map((player) => {
                const info = rankInfo.get(player.playerId);
                const isWinner = winners.has(player.playerId);
                const status = statusOf(player.playerId);
                return (
                  <article
                    className={[
                      "podium-card",
                      isWinner ? "is-winner" : "",
                      player.playerId === myId ? "is-you" : ""
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    role="listitem"
                    key={player.playerId}
                  >
                    <div className="podium-card__rank">
                      {isWinner ? <CrownIcon size={18} /> : null}
                      <span>{info?.label ?? ""}</span>
                    </div>
                    <h3>
                      {player.name}
                      {player.playerId === myId && <em>你</em>}
                    </h3>
                    <strong>
                      <Score value={player.score} />
                    </strong>
                    <span className="podium-card__meta">
                      白点 {player.alibi}
                      {player.bossKept > 0 ? ` · 老板 ${player.bossKept}` : ""}
                    </span>
                    {info?.tied && <span className="tag tag--tie">并列</span>}
                    <span className={`ready-flag ${status.className}`}>{status.label}</span>
                  </article>
                );
              })}
            </div>
          </>
        )}

        {!connected && (
          <p className="gameover__offline" role="status">
            连接断开，正在重连…恢复后才能准备或开始下一局。
          </p>
        )}

        <div className="gameover__actions">
          {isHost ? (
            <>
              <button
                className="btn btn--primary"
                type="button"
                disabled={!canStart || !connected}
                onClick={() => {
                  sound.play("click");
                  onRematch();
                }}
              >
                {!connected
                  ? "正在重连…"
                  : canStart
                    ? "开始下一局"
                    : connectedCount < 2
                      ? "至少需要 2 人"
                      : `等待准备 ${readyCount}/${connectedCount}`}
              </button>
              {!canStart && canForce && (
                <button
                  className="btn btn--ghost"
                  type="button"
                  disabled={!connected}
                  onClick={() => {
                    sound.play("click");
                    onRematch(true);
                  }}
                >
                  不等了，用已准备玩家开始
                </button>
              )}
            </>
          ) : (
            <>
              <button
                className={`btn ${meReady ? "btn--primary" : "btn--ghost"}`}
                type="button"
                disabled={!connected}
                onClick={() => {
                  sound.play("click");
                  onReady(!meReady);
                }}
              >
                {meReady ? "已准备，点击取消" : "准备下一局"}
              </button>
              <div className="gameover__waiting" role="status">
                <span className="dot dot--live" />
                {meReady ? "等待房主开始…" : "准备后房主才能开始"}
              </div>
            </>
          )}
          <button
            className="btn btn--quiet"
            type="button"
            onClick={() => {
              sound.play("click");
              onLeave();
            }}
          >
            回到首页
          </button>
        </div>

        <ScoreChart
          players={result.players}
          myId={myId}
          winnerIds={result.winnerIds}
        />

        <p className="gameover__section-label">
          {podium.length > 0 ? "计分明细" : "最终排名"}
        </p>

        <div className="standings" role="list" aria-label="最终排名与计分明细">
          {result.players.map((player, index) => {
            const isWinner = winners.has(player.playerId);
            const info = rankInfo.get(player.playerId);
            const rank =
              info?.label ??
              (player.eliminated ? "出局" : String(index + 1).padStart(2, "0"));
            const status = statusOf(player.playerId);
            return (
              <article
                className={[
                  "standing",
                  isWinner ? "is-winner" : "",
                  player.eliminated ? "is-eliminated" : ""
                ]
                  .filter(Boolean)
                  .join(" ")}
                role="listitem"
                key={player.playerId}
              >
                <div className="standing__rank">
                  {isWinner ? <CrownIcon size={20} /> : null}
                  <span>{rank}</span>
                </div>

                <div className="standing__body">
                  <div className="standing__top">
                    <div className="standing__player">
                      <h3>
                        {player.name}
                        {player.playerId === myId && <em>你</em>}
                      </h3>
                      <div className="standing__tags">
                        {isWinner && <span className="tag tag--win">赢家</span>}
                        {player.eliminated && <span className="tag tag--off">被逮捕</span>}
                        {player.penalty > 0 && (
                          <span className="tag tag--penalty">罚 {player.penalty} 分</span>
                        )}
                        {info?.tied && <span className="tag tag--tie">并列</span>}
                        {player.bossKept > 0 && (
                          <span className="tag tag--boss">老板 ×{player.bossKept}</span>
                        )}
                        <span className={`tag ready-flag ${status.className}`}>
                          {status.label}
                        </span>
                      </div>
                    </div>
                    <div className="standing__total">
                      <span>{player.eliminated ? "赃物总额" : "总分"}</span>
                      <strong>
                        <Score value={player.score} />
                      </strong>
                    </div>
                  </div>

                  <div className="standing__meter" aria-hidden="true">
                    <i
                      style={{
                        width: `${Math.max(
                          4,
                          Math.round((player.score / maxScore) * 100)
                        )}%`
                      }}
                    />
                  </div>

                  <div className="standing__segments" aria-label={`${player.name} 的四轮赃物`}>
                    {(player.raidPoints ?? [0, 0, 0, 0]).map((points, raidIndex) => (
                      <span
                        className={`standing__segment standing__segment--r${raidIndex + 1}`}
                        key={`${player.playerId}-raid-${raidIndex + 1}`}
                      >
                        <em>{RAID_INFO[(raidIndex + 1) as Raid].name}</em>
                        <b>{points}</b>
                      </span>
                    ))}
                  </div>

                  <div
                    className="standing__breakdown"
                    title={
                      player.eliminated
                        ? `赃物 ${player.lootPoints}，白点 ${player.alibi}，白点最少被逮捕`
                        : `赃物 ${player.lootPoints}${player.penalty > 0 ? `，罚分 ${player.penalty}` : ""}，总分 ${player.score}，白点 ${player.alibi}`
                    }
                  >
                    <span className="standing__stat">
                      <CoinIcon size={12} />
                      {player.lootPoints}
                    </span>
                    {player.penalty > 0 && (
                      <span className="is-penalty">−{player.penalty}</span>
                    )}
                    {!player.eliminated && (
                      <>
                        <span className="standing__equals">=</span>
                        <strong>{player.score}</strong>
                      </>
                    )}
                    <span className="standing__alibi" title={`白点 ${player.alibi}`}>
                      <span className="alibi-dot" aria-hidden="true" />
                      {player.alibi}
                    </span>
                    {player.eliminated && <span className="arrest-stamp">出局</span>}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}
