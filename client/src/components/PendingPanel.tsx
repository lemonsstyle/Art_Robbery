import { createPortal } from "react-dom";
import type { GameView } from "@steal/shared";
import { LootTile } from "./LootTile";
import {
  ArrowIcon,
  CardIcon,
  ClockIcon,
  DogIcon,
  GreedyIcon,
  HandIcon
} from "./Icons";
import { useDialogFocus } from "../hooks/useDialogFocus";
import { sound } from "../lib/sound";

interface PendingPanelProps {
  view: GameView;
  myId: string;
  now: number;
  connected: boolean;
  onDogResponse: (giveDog: boolean) => void;
}

export function PendingPanel({ view, myId, now, connected, onDogResponse }: PendingPanelProps) {
  const pending = view.pending;
  const dogDecision = Boolean(
    pending && pending.kind === "dog" && pending.actorId === myId
  );
  const dialogRef = useDialogFocus<HTMLDivElement>(dogDecision, {
    initialFocus: "container"
  });

  if (!pending) return null;

  const actor = view.players.find((player) => player.id === pending.actorId);
  const mine = pending.actorId === myId;
  const actorInitial = actor?.name.trim().slice(0, 1).toUpperCase() ?? "?";
  const waitText = `等待 ${actor?.name ?? "对手"} 做选择`;

  if (!mine) {
    return (
      <div
        className="pending-bar pending-bar--wait"
        role="status"
        aria-label={waitText}
        title={waitText}
      >
        <span className="event-avatar">{actorInitial}</span>
        <HandIcon size={14} />
        <span className="dot dot--live" />
      </div>
    );
  }

  if (pending.kind === "dog") {
    const tile = view.you?.loot.find((item) => item.id === pending.tileId);
    const thief = view.players.find((player) => player.id === pending.thiefId);
    const seconds = Math.max(0, Math.ceil((pending.deadline - now) / 1000));
    const announce =
      seconds === 5
        ? "还有 5 秒，将自动交出圆片"
        : seconds === 0
          ? "时间到，已自动交出圆片"
          : "";
    return createPortal(
      <div className="modal-backdrop modal-backdrop--soft">
        <div
          className="modal dog-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="dog-title"
          aria-describedby="dog-lead"
          tabIndex={-1}
          ref={dialogRef}
        >
          <div className="dog-modal__icon" aria-hidden="true">
            <DogIcon size={48} />
          </div>
          <p className="eyebrow">看门狗护镖</p>
          <h2 id="dog-title">交出哪一样？</h2>
          <p className="dog-modal__lead" id="dog-lead">
            {thief?.name ?? "对手"}想抢这枚圆片，你可以交出看门狗代替。
          </p>
          <div className="dog-choices">
            <button
              className="dog-choice dog-choice--dog"
              type="button"
              aria-label="交出看门狗，留下这枚圆片"
              disabled={!connected}
              onClick={() => {
                if (!connected) return;
                sound.play("click");
                onDogResponse(true);
              }}
            >
              <span className="dog-choice__icon">
                <DogIcon size={34} />
              </span>
              <b>交出看门狗</b>
              <span>留下这枚圆片</span>
            </button>
            <button
              className="dog-choice dog-choice--tile"
              type="button"
              aria-label="交出这枚圆片，留下看门狗"
              disabled={!connected}
              onClick={() => {
                if (!connected) return;
                sound.play("click");
                onDogResponse(false);
              }}
            >
              <span className="dog-choice__icon">
                {tile ? <LootTile tile={tile} size="sm" /> : <span>?</span>}
              </span>
              <b>交出这枚圆片</b>
              <span>留下看门狗</span>
            </button>
          </div>
          {!connected && (
            <p className="dog-modal__offline" role="status">
              连接断开，正在重连；超时将自动交出圆片。
            </p>
          )}
          <p
            className="dog-modal__timer"
            aria-hidden="true"
            title={`${seconds} 秒后自动交出圆片`}
          >
            <ClockIcon size={12} />
            {seconds} 秒后自动交出圆片
          </p>
          <span className="sr-only" aria-live="polite">
            {announce}
          </span>
        </div>
      </div>,
      document.body
    );
  }

  const message =
    pending.kind === "middle"
      ? `中央有 ${pending.tileIds.length} 枚数字 ${pending.value}，挑一枚。`
      : pending.kind === "steal"
        ? `抢数字 ${pending.value}：选一个亮起的玩家。`
        : "从中央挑一枚圆片。";
  const isGreedy = pending.kind === "greedy";
  const isSteal = pending.kind === "steal";

  return (
    <div
      className={`pending-bar ${isSteal ? "pending-bar--steal" : ""}`}
      role="status"
      aria-label={message}
      title={message}
    >
      <span className="pending-bar__label">
        <HandIcon size={14} />
      </span>
      <span className="pending-choice">
        <span className="pending-card">
          {isGreedy ? (
            <GreedyIcon size={14} />
          ) : (
            <>
              <CardIcon size={14} />
              <b>{pending.value}</b>
            </>
          )}
        </span>
        <ArrowIcon size={12} />
        <span
          className={`pending-target ${isSteal ? "is-hand" : "is-tile"}`}
          aria-hidden="true"
        >
          {isSteal ? <HandIcon size={14} /> : <i />}
        </span>
      </span>
    </div>
  );
}
