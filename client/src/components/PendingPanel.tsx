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
import { sound } from "../lib/sound";

interface PendingPanelProps {
  view: GameView;
  myId: string;
  now: number;
  onDogResponse: (giveDog: boolean) => void;
}

export function PendingPanel({ view, myId, now, onDogResponse }: PendingPanelProps) {
  const pending = view.pending;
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
    const seconds = Math.max(0, Math.ceil((pending.deadline - now) / 1000));
    return createPortal(
      <div className="modal-backdrop modal-backdrop--soft">
        <div className="modal dog-modal" role="dialog" aria-modal="true" aria-labelledby="dog-title">
          <div className="dog-modal__icon" aria-hidden="true">
            <DogIcon size={48} />
          </div>
          <p className="eyebrow">看门狗护镖</p>
          <h2 id="dog-title">交出哪一样？</h2>
          <p className="dog-modal__lead">对方要抢这枚圆片，你可以交出看门狗代替。</p>
          <div className="dog-choices">
            <button
              className="dog-choice dog-choice--dog"
              type="button"
              aria-label="交出看门狗，留下这枚圆片"
              onClick={() => {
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
              onClick={() => {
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
          <p
            className="dog-modal__timer"
            aria-live="polite"
            aria-label={`${seconds} 秒后自动交出圆片`}
            title={`${seconds} 秒后自动交出圆片`}
          >
            <ClockIcon size={12} />
            {seconds} 秒后自动交出圆片
          </p>
        </div>
      </div>,
      document.body
    );
  }

  const message =
    pending.kind === "middle"
      ? `中央有几枚数字 ${pending.value}，挑一枚。`
      : pending.kind === "steal"
        ? `中央没有数字 ${pending.value} 了，从亮起的人里挑一个。`
        : "中央的圆片随你挑一枚。";
  const isGreedy = pending.kind === "greedy";
  const isSteal = pending.kind === "steal";

  return (
    <div className="pending-bar" role="status" aria-label={message} title={message}>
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
