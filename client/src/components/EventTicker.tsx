import { describeEvent, RAID_INFO, type GameEvent, type GameView, type Tile } from "@steal/shared";
import { ArrowIcon, BossIcon, CardIcon, CrownIcon, DogIcon, GreedyIcon, RaidIcon } from "./Icons";

function Avatar({ name }: { name: string }) {
  const initial = name.trim().slice(0, 1).toUpperCase();
  return <span className="event-avatar">{initial || "?"}</span>;
}

function CardChip({ event }: { event: Extract<GameEvent, { type: "play" }> }) {
  const card = event.card;
  if (card.type === "boss") {
    return (
      <span className="event-card event-card--boss" title="老板牌">
        <BossIcon size={12} />
      </span>
    );
  }
  if (card.type === "dog") {
    return (
      <span className="event-card event-card--dog" title="看门狗牌">
        <DogIcon size={12} />
      </span>
    );
  }
  if (card.type === "greedy") {
    return (
      <span className="event-card event-card--greedy" title="贪心贼牌">
        <GreedyIcon size={12} />
      </span>
    );
  }
  return <span className="event-card">{card.value ?? 0}</span>;
}

function TileChip({ tile }: { tile: Tile }) {
  return (
    <span
      className={["event-tile", tile.kind === "boss" ? "event-tile--boss" : ""].filter(Boolean).join(" ")}
      title={tile.kind === "boss" ? "老板圆片，5 分" : `数字 ${tile.value} 圆片`}
    >
      {tile.kind === "boss" ? <BossIcon size={12} /> : tile.value}
      {tile.alibi > 0 && (
        <span className="event-tile__dots" aria-hidden="true">
          {Array.from({ length: tile.alibi }, (_, index) => (
            <i key={index} />
          ))}
        </span>
      )}
    </span>
  );
}

function MiddleChip() {
  return <span className="event-middle" title="中央牌桌" aria-label="中央牌桌" />;
}

export function EventTicker({ view }: { view: GameView }) {
  const event = view.events[view.events.length - 1];
  if (!event) return null;
  const nameOf = (id: string | undefined) =>
    view.players.find((player) => player.id === id)?.name ?? "有人";
  const fullText = describeEvent(event, view.players);

  let content = null;
  switch (event.type) {
    case "play":
      content = (
        <>
          <Avatar name={nameOf(event.playerId)} />
          <ArrowIcon size={12} />
          <CardChip event={event} />
        </>
      );
      break;
    case "take":
      content = (
        <>
          <Avatar name={nameOf(event.playerId)} />
          <ArrowIcon size={12} />
          <TileChip tile={event.tile} />
          <ArrowIcon size={12} />
          {event.from === "middle" ? <MiddleChip /> : <Avatar name={nameOf(event.targetId)} />}
        </>
      );
      break;
    case "dogTaken":
      content = (
        <>
          <Avatar name={nameOf(event.playerId)} />
          <ArrowIcon size={12} />
          <span className="event-icon event-icon--dog" title="看门狗">
            <DogIcon size={14} />
          </span>
          <ArrowIcon size={12} />
          {event.from === "middle" ? <MiddleChip /> : <Avatar name={nameOf(event.targetId)} />}
        </>
      );
      break;
    case "dogGiven":
      content = (
        <>
          <Avatar name={nameOf(event.fromId)} />
          <ArrowIcon size={12} />
          <span className="event-icon event-icon--dog" title="看门狗">
            <DogIcon size={14} />
          </span>
          <ArrowIcon size={12} />
          <Avatar name={nameOf(event.toId)} />
        </>
      );
      break;
    case "bossLost":
      content = (
        <>
          <Avatar name={nameOf(event.playerId)} />
          <span className="event-icon event-icon--boss" title="老板圆片飞走">
            <BossIcon size={14} />
          </span>
          <span className="event-cross" aria-hidden="true">×</span>
        </>
      );
      break;
    case "noop":
      content = (
        <>
          <Avatar name={nameOf(event.playerId)} />
          <CardChip event={{ type: "play", playerId: event.playerId, card: event.card }} />
          <span className="event-cross" aria-hidden="true">×</span>
        </>
      );
      break;
    case "raidStart":
    case "raidEnd":
      content = (
        <>
          <RaidIcon raid={event.raid} size={16} />
          <span className="event-raid">
            0{event.raid}
            <em>{RAID_INFO[event.raid].name}</em>
          </span>
        </>
      );
      break;
    case "gameStart":
      content = (
        <span className="event-game">
          <CardIcon size={14} />
          <span>开局</span>
        </span>
      );
      break;
    case "gameEnd":
      content = (
        <span className="event-game">
          <CrownIcon size={14} />
          <span>结算</span>
        </span>
      );
      break;
    default:
      content = <span className="event-game">{fullText}</span>;
  }

  return (
    <div className="event-ticker" role="status" aria-label={fullText} title={fullText}>
      {content}
    </div>
  );
}
