import type { PublicPlayer, Raid } from "@steal/shared";
import { LootTile } from "./LootTile";
import { BossIcon, CoinIcon, DogIcon } from "./Icons";
import { VaultStacks } from "./VaultStacks";

interface PlayerSeatProps {
  player: PublicPlayer;
  currentRaid: Raid;
  isCurrent: boolean;
  isYou?: boolean;
  hasDog?: boolean;
  chatText?: string;
  stealable?: boolean;
  stealMode?: boolean;
  stealCount?: number;
  stealValue?: number;
  onSteal?: () => void;
  className?: string;
}

export function PlayerSeat({
  player,
  currentRaid,
  isCurrent,
  isYou = false,
  hasDog = false,
  chatText,
  stealable = false,
  stealMode = false,
  stealCount,
  stealValue,
  onSteal,
  className = ""
}: PlayerSeatProps) {
  const activeLoot = player.loot
    .filter((tile) => !tile.secured)
    .sort(
      (a, b) =>
        a.value - b.value ||
        (a.kind === "boss" ? 1 : 0) - (b.kind === "boss" ? 1 : 0) ||
        a.id.localeCompare(b.id)
    );
  const vaultLoot = player.loot.filter((tile) => tile.secured);
  const activePoints = activeLoot.reduce((sum, tile) => sum + tile.value, 0);
  const activeAlibi = activeLoot.reduce((sum, tile) => sum + tile.alibi, 0);
  const currentBoss = player.loot.find(
    (tile) => tile.raid === currentRaid && tile.kind === "boss"
  );
  const initial = player.name.trim().slice(0, 1).toUpperCase();


  return (
    <article
      className={[
        "seat",
        isYou ? "seat--you" : "",
        isCurrent ? "is-current" : "",
        currentBoss ? "seat--boss-holder" : "",
        hasDog ? "seat--dog-holder" : "",
        stealable ? "is-stealable" : "",
        stealMode && !stealable ? "is-steal-dimmed" : "",
        player.connected ? "" : "is-offline",
        className
      ]
        .filter(Boolean)
        .join(" ")}
      data-player-id={player.id}
      data-loot={player.id}
    >
      <div className="seat__top">
        <span className="seat__avatar" aria-hidden="true">
          {initial}
        </span>
        <div className="seat__identity">
          <span className="seat__name">
            {player.name}
            {isYou && <em>你</em>}
            {player.isHost && <span className="seat__host">房主</span>}
          </span>
          <span
            className="seat__meta"
            title={`本轮 ${activePoints} 分，${activeAlibi} 白点`}
            aria-label={`本轮 ${activePoints} 分，${activeAlibi} 白点`}
          >
            <span className="seat__stat">
              <CoinIcon size={11} />
              {activePoints}
            </span>
            <span className="seat__stat">
              <span className="alibi-dot" aria-hidden="true" />
              {activeAlibi}
            </span>
          </span>
        </div>
      </div>

      {(currentBoss || hasDog) && (
        <div className="holder-seals">
          {currentBoss && (
            <span
              className="holder-seal holder-seal--boss"
              title="持有老板：本轮结束需同时持有 4 或 5 才能留下"
            >
              <BossIcon size={20} />
              <b>老板</b>
            </span>
          )}
          {hasDog && (
            <span className="holder-seal holder-seal--dog" title="持有看门狗">
              <DogIcon size={20} />
              <b>看门狗</b>
            </span>
          )}
        </div>
      )}

      <div className="seat__loot">
        {activeLoot.length === 0 ? (
          <span className="seat__empty" title="还没有赃物" aria-label="还没有赃物">
            <span className="loot-empty loot-empty--sm" aria-hidden="true" />
          </span>
        ) : (
          activeLoot.map((tile) => (
            <LootTile
              key={tile.id}
              tile={tile}
              size="sm"
              className={
                stealable && tile.kind === "number" && tile.value === stealValue
                  ? "tile--steal-match"
                  : undefined
              }
            />
          ))
        )}
      </div>

      <VaultStacks tiles={vaultLoot} />

      {!player.connected && <span className="seat__offline">离线</span>}
      {isCurrent && (
        <span className="seat__turn-tag" aria-label="正在出牌">
          <i />
          出牌中
        </span>
      )}
      {chatText && (
        <div className="chat-bubble chat-bubble--seat" role="status">
          {chatText}
        </div>
      )}
      {stealable && onSteal && (
        <button
          type="button"
          className="seat__steal"
          onClick={onSteal}
          aria-label={`抢 ${player.name} 的圆片${
            stealCount && stealCount > 1 ? `，共 ${stealCount} 张` : ""
          }`}
        />
      )}
    </article>
  );
}
