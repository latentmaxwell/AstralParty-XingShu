import { useMemo, useState } from 'react';
import { characterName, gameCatalog } from '../../../shared/gameLibrary';
import { matchModeName } from '../../../shared/matchRating';
import { personalStats, type GroupStats, type StatsMatch } from '../../../shared/personalStats';

/** 少于这么多局分出胜负时，胜率只能当参考。 */
const SMALL_SAMPLE = 5;
const HERO_PREVIEW = 5;

const percent = (value: number | null) => (value == null ? '—' : `${Math.round(value)}%`);

function GroupRows({ groups, name, zh }: { groups: GroupStats[]; name: (id: number) => string; zh: boolean }) {
  return (
    <ul className="xs-data-groups">
      {groups.map((group) => (
        <li key={group.id}>
          <span className="xs-data-group-name">
            {name(group.id)}
            {group.decided < SMALL_SAMPLE && <span className="xs-muted xs-small">{zh ? '（局数少）' : ' (few)'}</span>}
          </span>
          <span className="xs-data-track" aria-hidden="true">
            <span style={{ width: `${group.winRate ?? 0}%` }} />
          </span>
          <span className="xs-data-group-rate">
            {percent(group.winRate)}
            <span className="xs-muted xs-small">{zh ? `${group.matches} 局` : `${group.matches}`}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** 对战记录右边那一栏：胜率、最近走势、常用角色、各个模式。 */
export function RecordSide({ records, zh }: { records: readonly StatsMatch[]; zh: boolean }) {
  const [allHeroes, setAllHeroes] = useState(false);
  const stats = useMemo(() => (records.length ? personalStats(records, gameCatalog.modes, 10) : null), [records]);
  if (!stats) return null;

  const rate = stats.winRate ?? 0;
  const filled = Math.round((rate / 100) * 12);
  const streak = stats.currentStreak;
  const ranks = Object.entries(stats.pvpRankCounts)
    .map(([rank, count]) => ({ rank: Number(rank), count }))
    .sort((a, b) => a.rank - b.rank);
  const rankTotal = ranks.reduce((sum, entry) => sum + entry.count, 0);
  const heroes = allHeroes ? stats.byHero : stats.byHero.slice(0, HERO_PREVIEW);

  return (
    <aside className="xs-page-side xs-data-side" aria-label={zh ? '我的战绩' : 'My record'}>
      <section>
        <h2 className="xs-h-section">{zh ? '我的战绩' : 'My record'}</h2>
        <p className="xs-figure-line">
          {stats.winRate == null
            ? zh ? '还没有分出胜负的对局。' : 'No decided matches yet.'
            : zh ? `分出胜负的 ${stats.decided} 局里，胜率 ${rate.toFixed(1)}%。` : `${rate.toFixed(1)}% win rate over ${stats.decided} decided matches.`}
        </p>
        <div
          className="xs-cells"
          role="img"
          aria-label={zh ? `胜率 ${rate.toFixed(1)}%，十二格里填满 ${filled} 格` : `Win rate ${rate.toFixed(1)}%, ${filled} of 12 cells filled`}
        >
          {Array.from({ length: 12 }, (_, index) => (
            <span key={index} data-on={index < filled} />
          ))}
        </div>
        <dl className="xs-facts">
          <div>
            <dt>{zh ? '现在' : 'Right now'}</dt>
            <dd>
              {streak
                ? zh
                  ? `${streak.length} 连${streak.outcome === 'win' ? '胜' : '败'}`
                  : `${streak.length} ${streak.outcome === 'win' ? 'wins' : 'losses'} in a row`
                : '—'}
            </dd>
          </div>
          <div>
            <dt>{zh ? '最长连胜' : 'Longest win streak'}</dt>
            <dd>{stats.longestWinStreak || '—'}</dd>
          </div>
          {stats.averagePvpRank != null && (
            <div>
              <dt>{zh ? '个人 PVP 平均名次' : 'Average PvP rank'}</dt>
              <dd>{stats.averagePvpRank.toFixed(2)}</dd>
            </div>
          )}
        </dl>
      </section>

      {stats.recentForm.length > 0 && (
        <section>
          <h2 className="xs-h-section">{zh ? `最近 ${stats.recentForm.length} 局` : `Last ${stats.recentForm.length}`}</h2>
          <ol className="xs-data-form" aria-label={zh ? '从旧到新' : 'Oldest to newest'}>
            {stats.recentForm.map((outcome, index) => (
              <li key={index} data-on={outcome === 'win'}>
                {zh ? (outcome === 'win' ? '胜' : '负') : outcome === 'win' ? 'W' : 'L'}
              </li>
            ))}
          </ol>
          <span className="xs-muted xs-small">{zh ? '左边旧，右边新。' : 'Oldest on the left.'}</span>
        </section>
      )}

      <section>
        <h2 className="xs-h-section">{zh ? '常用角色' : 'Characters'}</h2>
        <GroupRows groups={heroes} name={characterName} zh={zh} />
        {stats.byHero.length > HERO_PREVIEW && (
          <button type="button" className="xs-link" onClick={() => setAllHeroes((value) => !value)}>
            {allHeroes ? (zh ? '收起' : 'Show fewer') : zh ? `看全部 ${stats.byHero.length} 个角色` : `All ${stats.byHero.length} characters`}
          </button>
        )}
      </section>

      <section>
        <h2 className="xs-h-section">{zh ? '各个模式' : 'Modes'}</h2>
        <GroupRows groups={stats.byMode} name={(id) => matchModeName(id, gameCatalog.modes)} zh={zh} />
      </section>

      {rankTotal > 0 && (
        <section>
          <h2 className="xs-h-section">{zh ? '个人 PVP 拿过的名次' : 'PvP ranks'}</h2>
          <ul className="xs-data-groups">
            {ranks.map((entry) => (
              <li key={entry.rank}>
                <span className="xs-data-group-name">{zh ? `第 ${entry.rank} 名` : `Rank ${entry.rank}`}</span>
                <span className="xs-data-track" aria-hidden="true">
                  <span style={{ width: `${(entry.count / rankTotal) * 100}%` }} />
                </span>
                <span className="xs-data-group-rate">{zh ? `${entry.count} 局` : entry.count}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </aside>
  );
}
