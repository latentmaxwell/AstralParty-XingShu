import type { matchResult } from '../../../shared/matchResults';

export type MatchOutcome = ReturnType<typeof matchResult>;

/** 方块里的一个字：赢了、输了、第几名。 */
export function resultMark(result: MatchOutcome): string {
  if (result.outcome === 'unknown') return '—';
  if (result.kind === 'pve') return result.outcome === 'win' ? '胜' : '负';
  return result.label.replace('#', '');
}

/** 方块旁边的一句：这一局算什么结果。 */
export function resultWords(result: MatchOutcome, zh: boolean): string {
  if (result.outcome === 'unknown') {
    if (result.label === '—') return zh ? '结果未知' : 'Unknown result';
    return zh ? `${result.label}，不计名次` : `${result.labelEn}, unranked`;
  }
  if (result.kind === 'pve') return zh ? (result.outcome === 'win' ? '通关' : '没通关') : result.labelEn;
  const rank = result.label.replace('#', '');
  return zh ? `第 ${rank} 名` : `Rank ${rank}`;
}

/** 赢了的那一局用粉色方块，和战绩格子是同一个意思。 */
export function ResultTile({ result }: { result: MatchOutcome }) {
  return (
    <span className={`xs-tile xs-match-tile${result.outcome === 'win' ? ' xs-tile--on' : ''}`} aria-hidden="true">
      {resultMark(result)}
    </span>
  );
}
