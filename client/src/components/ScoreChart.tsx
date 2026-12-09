import { RAID_INFO, type PlayerResult, type Raid } from "@steal/shared";

const WIDTH = 640;
const HEIGHT = 250;
const MARGIN = { top: 20, right: 22, bottom: 38, left: 44 };
const PLOT_WIDTH = WIDTH - MARGIN.left - MARGIN.right;
const PLOT_HEIGHT = HEIGHT - MARGIN.top - MARGIN.bottom;

const SERIES_STYLES = [
  { color: "var(--ink)", dash: "0" },
  { color: "var(--red)", dash: "7 4" },
  { color: "var(--cobalt)", dash: "2 4" },
  { color: "var(--clay)", dash: "10 4 2 4" },
  { color: "var(--forest)", dash: "12 5" }
];

interface ScoreChartProps {
  players: PlayerResult[];
  myId: string;
  winnerIds: string[];
}

export function ScoreChart({ players, myId, winnerIds }: ScoreChartProps) {
  const winners = new Set(winnerIds);
  const series = players.map((player, index) => {
    let running = 0;
    const cumulative = (player.raidPoints ?? [0, 0, 0, 0]).map((points) => {
      running += points;
      return running;
    });
    return {
      player,
      cumulative,
      style: SERIES_STYLES[index % SERIES_STYLES.length]
    };
  });

  const rawMax = Math.max(1, ...series.map((item) => item.cumulative[3] ?? 0));
  const tickStep = Math.max(5, Math.ceil(rawMax / 4 / 5) * 5);
  const max = Math.max(tickStep, Math.ceil(rawMax / tickStep) * tickStep);
  const ticks: number[] = [];
  for (let value = 0; value <= max; value += tickStep) ticks.push(value);

  const x = (raidIndex: number) =>
    MARGIN.left + ((raidIndex + 0.5) * PLOT_WIDTH) / 4;
  const y = (value: number) => MARGIN.top + PLOT_HEIGHT * (1 - value / max);
  const summary = series
    .map((item) => `${item.player.name}：${item.cumulative.join("、")}`)
    .join("；");

  return (
    <section className="score-chart" aria-labelledby="score-chart-title">
      <div className="score-chart__head">
        <p className="gameover__section-label" id="score-chart-title">
          四轮走势
        </p>
        <p className="score-chart__note">按每轮赃物面值累计，未扣终局罚分</p>
      </div>

      <figure className="score-chart__figure">
        <svg
          className="score-chart__svg"
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          role="img"
          aria-labelledby="score-chart-title score-chart-desc"
        >
          <desc id="score-chart-desc">
            四轮累计赃物得分。{summary}
          </desc>

          {ticks.map((value) => (
            <g key={value}>
              <line
                x1={MARGIN.left}
                x2={WIDTH - MARGIN.right}
                y1={y(value)}
                y2={y(value)}
                className="score-chart__grid"
              />
              <text
                x={MARGIN.left - 8}
                y={y(value) + 4}
                textAnchor="end"
                className="score-chart__tick"
              >
                {value}
              </text>
            </g>
          ))}

          {([1, 2, 3, 4] as Raid[]).map((raid, index) => (
            <g key={raid}>
              <line
                x1={x(index)}
                x2={x(index)}
                y1={MARGIN.top}
                y2={HEIGHT - MARGIN.bottom}
                className="score-chart__grid score-chart__grid--vertical"
              />
              <text
                x={x(index)}
                y={HEIGHT - 14}
                textAnchor="middle"
                className="score-chart__xlabel"
              >
                {RAID_INFO[raid].name}
              </text>
            </g>
          ))}

          {series
            .slice()
            .reverse()
            .map((item) => {
              const winner = winners.has(item.player.playerId);
              const points = item.cumulative
                .map((value, index) => `${x(index)},${y(value)}`)
                .join(" ");
              return (
                <g
                  key={item.player.playerId}
                  className="score-chart__series"
                  style={{ color: item.style.color }}
                  opacity={item.player.eliminated ? 0.55 : 1}
                >
                  <polyline
                    className="score-chart__line"
                    points={points}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={winner ? 3.4 : 2.2}
                    strokeDasharray={item.style.dash === "0" ? undefined : item.style.dash}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {item.cumulative.map((value, index) => (
                    <circle
                      key={index}
                      className="score-chart__dot"
                      cx={x(index)}
                      cy={y(value)}
                      r={winner ? 4 : 3}
                      fill="currentColor"
                    />
                  ))}
                </g>
              );
            })}
        </svg>
      </figure>

      <ul className="score-chart__legend" aria-label="四轮累计得分">
        {series.map((item) => (
          <li className="score-chart__legend-item" key={item.player.playerId}>
            <span className="score-chart__swatch" style={{ color: item.style.color }}>
              <svg viewBox="0 0 24 8" aria-hidden="true">
                <line
                  x1="1"
                  y1="4"
                  x2="23"
                  y2="4"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeDasharray={item.style.dash === "0" ? undefined : item.style.dash}
                />
              </svg>
            </span>
            <span className="score-chart__name">
              {item.player.name}
              {item.player.playerId === myId && <em>你</em>}
            </span>
            <strong>{item.cumulative[3] ?? 0}</strong>
            {winners.has(item.player.playerId) && (
              <span className="score-chart__tag is-winner">赢家</span>
            )}
            {item.player.eliminated && (
              <span className="score-chart__tag is-eliminated">出局</span>
            )}
            {item.player.penalty > 0 && (
              <span className="score-chart__tag is-penalty">罚 {item.player.penalty}</span>
            )}
          </li>
        ))}
      </ul>

      <p className="score-chart__footnote">
        曲线为四轮赃物累计；最终总分、罚分与出局情况见下方计分明细。
      </p>
    </section>
  );
}
