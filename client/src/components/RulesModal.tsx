import { useEffect, useRef } from "react";
import type { Card, LootTile as LootTileType } from "@steal/shared";
import { PlayingCard } from "./PlayingCard";
import { LootTile } from "./LootTile";
import { ArrowIcon, BossIcon, CardIcon, CloseIcon, RaidIcon } from "./Icons";

interface RulesModalProps {
  open: boolean;
  onClose: () => void;
}

const sampleCards: Card[] = [
  { id: "rules-number", type: "number", value: 3 },
  { id: "rules-boss", type: "boss" },
  { id: "rules-dog", type: "dog" },
  { id: "rules-greedy", type: "greedy" }
];

const sampleTiles: LootTileType[] = [
  { id: "rules-t3", raid: 1, kind: "number", value: 3, alibi: 0, secured: false },
  { id: "rules-t0", raid: 1, kind: "number", value: 0, alibi: 2, secured: false },
  { id: "rules-boss", raid: 1, kind: "boss", value: 5, alibi: 0, secured: false }
];

export function RulesModal({ open, onClose }: RulesModalProps) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="modal rules-modal" role="dialog" aria-modal="true" aria-labelledby="rules-title">
        <header className="modal__head">
          <div>
            <p className="eyebrow">HOW TO PLAY</p>
            <h2 id="rules-title">四轮，分完这笔赃。</h2>
          </div>
          <button
            className="icon-button"
            type="button"
            onClick={onClose}
            aria-label="关闭规则"
            ref={closeRef}
          >
            <CloseIcon />
          </button>
        </header>

        <div className="rules-body">
          <section>
            <h3><span>01</span> 目标</h3>
            <p>四轮后总分最高者胜；白点最少者出局。</p>
          </section>

          <section>
            <h3><span>02</span> 一个回合</h3>
            <div className="rules-flow" aria-label="出牌、拿圆片、补牌">
              <span className="rules-flow__step">
                <CardIcon size={16} />
                <em>出牌</em>
              </span>
              <ArrowIcon size={12} />
              <span className="rules-flow__step">
                <span className="rules-tile-dot" />
                <em>拿片</em>
              </span>
              <ArrowIcon size={12} />
              <span className="rules-flow__step">
                <CardIcon size={16} />
                <em>补牌</em>
              </span>
            </div>
            <p className="rules-note">没有可拿的圆片：跳过，仍补牌。</p>
          </section>

          <section>
            <h3><span>03</span> 四种牌</h3>
            <div className="rules-cards">
              {sampleCards.map((card) => (
                <div className="rules-card" key={card.id}>
                  <PlayingCard card={card} size="sm" />
                  <p>
                    <strong>
                      {card.type === "number"
                        ? `数字 ${card.value}`
                        : card.type === "boss"
                          ? "老板"
                          : card.type === "dog"
                            ? "看门狗"
                            : "贪心贼"}
                    </strong>
                    {card.type === "number" && "：拿同值圆片；中央没有就从别人手里抢。"}
                    {card.type === "boss" && "：拿老板圆片；轮末须有本轮 4 或 5 才能留下。"}
                    {card.type === "dog" && "：拿走看门狗；被抢时可用狗代替圆片。"}
                    {card.type === "greedy" && "：从中央任取一枚，不能抢别人。"}
                  </p>
                </div>
              ))}
            </div>
          </section>

          <section>
            <h3><span>04</span> 圆片与白点</h3>
            <div className="rules-tiles">
              {sampleTiles.map((tile) => (
                <LootTile key={tile.id} tile={tile} size="md" />
              ))}
            </div>
            <ul className="rules-chips">
              <li>
                <span className="rules-tile-dot" />
                数字 0–5（3 有三枚）
              </li>
              <li>
                <BossIcon size={14} />
                老板 5 分 + 本轮 4/5 → 保留
              </li>
              <li>
                <span className="alibi-dot" />
                白点 = 终局先比
              </li>
            </ul>
          </section>

          <section>
            <h3><span>05</span> 轮次与终局</h3>
            <div className="rules-raid-track" aria-label="共四轮">
              {[1, 2, 3, 4].map((raid) => (
                <span key={raid}>
                  <RaidIcon raid={raid as 1 | 2 | 3 | 4} size={16} />
                </span>
              ))}
            </div>
            <ul className="rules-chips">
              <li>
                <span className="alibi-dot" />
                白点最少 → 出局
              </li>
              <li>
                <span className="rules-tile-dot" />
                其余 → 总分最高胜
              </li>
            </ul>
            <p className="rules-note">中央清空即换轮；手牌保留，持狗者先手。</p>
          </section>
        </div>
      </div>
    </div>
  );
}
