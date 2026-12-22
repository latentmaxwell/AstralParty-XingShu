import type { Career } from './useHomeStats';

/** “8,104 局，赢了 7,423 局。”加十二个格子：胜率多高，就填满几格。主页和数据页共用。 */
export function CareerBlock({ career, zh }: { career: Career; zh: boolean }) {
  const rate = career.matches > 0 ? (career.wins / career.matches) * 100 : 0;
  const filled = Math.round((rate / 100) * 12);
  return (
    <>
      <p className="xs-figure-line">
        {zh
          ? `${career.matches.toLocaleString()} 局，赢了 ${career.wins.toLocaleString()} 局。`
          : `${career.matches.toLocaleString()} matches, ${career.wins.toLocaleString()} won.`}
      </p>
      <div
        className="xs-cells"
        role="img"
        aria-label={zh ? `胜率 ${rate.toFixed(1)}%，十二格中填满 ${filled} 格` : `Win rate ${rate.toFixed(1)}%, ${filled} of 12 cells filled`}
      >
        {Array.from({ length: 12 }, (_, index) => (
          <span key={index} data-on={index < filled} />
        ))}
      </div>
      <span className="xs-muted">{zh ? `胜率 ${rate.toFixed(1)}%` : `Win rate ${rate.toFixed(1)}%`}</span>
    </>
  );
}
