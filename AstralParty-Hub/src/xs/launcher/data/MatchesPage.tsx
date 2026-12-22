import { useCallback, useEffect, useMemo, useState } from 'react';
import { characterName, gameCatalog, matchDate } from '../../../shared/gameLibrary';
import type { PlayedMatch } from '../../../shared/gameLibrary';
import { matchModeName } from '../../../shared/matchRating';
import { matchHistorySummary, matchResult, matchReviewKey, replayLookupId, reviewedMatches } from '../../../shared/matchResults';
import { isTauriRuntime } from '../../../shared/runtime';
import { useGameLibrary } from '../../../pages/player/LibraryUI';
import { Choice } from '../controls';
import { useLaunch } from '../launchController';
import { usePluginGate } from '../launchNotes';
import { AccountBar, accountSentence } from './AccountBar';
import { MatchDialog } from './MatchDialog';
import { ResultTile, resultWords } from './matchWords';
import { RecordSide } from './RecordSide';
import { ReplayCode } from './ReplayCode';
import './data.css';

const PAGE_SIZE = 20;

/**
 * 对战记录：第一句话说存了多少局、赢了多少；左边一局一行，点开看每个人的数据；
 * 右边是胜率、最近走势、常用角色。
 */
export function MatchesPage() {
  const { zh } = useLaunch();
  const blocker = usePluginGate();
  const desktop = isTauriRuntime();
  const state = useGameLibrary();
  const account = state.account ?? null;
  const [filter, setFilter] = useState<'all' | 'win' | 'loss'>('all');
  const [mode, setMode] = useState('all');
  const [page, setPage] = useState(0);
  const [selection, setSelection] = useState<string | null>(null);
  const [reviews, setReviews] = useState(() => new Map<string, string>());

  useEffect(() => {
    setSelection(null);
    setPage(0);
    setReviews(new Map());
  }, [state.key, account?.platform, account?.snapshot.playerId]);

  const records = account?.snapshot.matches;
  const onReview = useCallback(
    (issue?: string) => {
      if (!selection) return;
      setReviews((previous) => {
        if (previous.get(selection) === issue) return previous;
        const next = new Map(previous);
        if (issue) next.set(selection, issue);
        else next.delete(selection);
        return next;
      });
    },
    [selection],
  );
  // 同步会换掉每一行的对象。只有同一个账号、同一局、同一个名次时才沿用之前的核对结果。
  const selectionKey = useCallback(
    (match: PlayedMatch) => matchReviewKey(account?.platform, account?.snapshot.playerId, match),
    [account?.platform, account?.snapshot.playerId],
  );
  const issues = useMemo(() => {
    const result = new Map<PlayedMatch, string>();
    if (reviews.size) {
      for (const row of records ?? []) {
        const issue = reviews.get(selectionKey(row));
        if (issue) result.set(row, issue);
      }
    }
    return result;
  }, [records, selectionKey, reviews]);
  const reviewed = useMemo(() => reviewedMatches(records || [], issues), [records, issues]);
  const selected = selection ? records?.find((match) => selectionKey(match) === selection) : undefined;
  const visible = (records || []).filter(
    (match) =>
      // 结果对不上或看不出输赢的那几局，两边都不算。
      (filter === 'all' || (!issues.has(match) && matchResult(match.rank, match.mapId, gameCatalog.modes).outcome === filter)) &&
      (mode === 'all' || String(match.mapId) === mode),
  );
  const pages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const safePage = Math.min(page, pages - 1);
  const summary = matchHistorySummary(reviewed, gameCatalog.modes);
  const modeIds = [...new Set(records?.map((match) => match.mapId))];

  const headline = !desktop
    ? zh ? '对战记录要在电脑上的星枢里看。' : 'Match history is shown in the desktop app.'
    : !records
      ? zh ? '还没读到对战记录，先同步一次。' : 'No match history yet. Sync once first.'
      : records.length === 0
        ? zh ? '这个账号还没有对战记录。' : 'This account has no matches yet.'
        : zh
          ? `已保存 ${records.length} 局，赢了 ${summary.wins} 局。`
          : `${records.length} matches saved, ${summary.wins} won.`;

  return (
    <div className="xs-page">
      <div className="xs-page-main">
        <header className="xs-look-head">
          <h1 className="xs-h-page">{headline}</h1>
          {desktop && <p className="xs-muted">{accountSentence(state, zh, blocker)}</p>}
          {desktop && <AccountBar state={state} zh={zh} issue={blocker} />}
        </header>

        {records && records.length > 0 && (
          <section className="xs-data-list" aria-label={zh ? '对局列表' : 'Matches'}>
            <div className="xs-data-filters">
              <Choice
                label={zh ? '显示范围' : 'Show'}
                value={filter}
                options={[
                  ['all', zh ? '全部' : 'All'],
                  ['win', zh ? '只看胜局' : 'Wins only'],
                  ['loss', zh ? '只看负局' : 'Losses only'],
                ]}
                onChange={(next) => {
                  setFilter(next);
                  setPage(0);
                }}
              />
              {modeIds.length > 1 && (
                <select
                  className="xs-select"
                  aria-label={zh ? '模式' : 'Mode'}
                  value={mode}
                  onChange={(event) => {
                    setMode(event.target.value);
                    setPage(0);
                  }}
                >
                  <option value="all">{zh ? '所有模式' : 'All modes'}</option>
                  {modeIds.map((id) => (
                    <option key={id} value={id}>
                      {matchModeName(id, gameCatalog.modes)}
                    </option>
                  ))}
                </select>
              )}
              <span className="xs-muted xs-small">{zh ? `${visible.length} 局` : `${visible.length} matches`}</span>
            </div>

            <ul className="xs-rows">
              {visible.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE).map((match) => {
                const doubtful = issues.has(match);
                const result = matchResult(doubtful ? 0 : match.rank, match.mapId, gameCatalog.modes);
                return (
                  <li key={`${match.time}:${match.heroId}:${match.mapId}:${match.replayId}`}>
                    <button type="button" className="xs-row xs-match-row" onClick={() => setSelection(selectionKey(match))}>
                      <ResultTile result={result} />
                      <span className="xs-row-main">
                        <span className="xs-row-title">{characterName(match.heroId)}</span>
                        <span className="xs-row-note">
                          {matchModeName(match.mapId, gameCatalog.modes)} ·{' '}
                          {doubtful ? (zh ? '结果待核实' : 'Result unverified') : resultWords(result, zh)}
                          {match.detailAvailable ? (zh ? ' · 详情已保存' : ' · details saved') : ''}
                        </span>
                      </span>
                      <span className="xs-match-when xs-muted xs-small">
                        <time>{matchDate(match.time)}</time>
                        {replayLookupId(match.replayId) && <span>{zh ? '有回放' : 'Replay'}</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>

            {!visible.length && <p className="xs-look-empty xs-muted">{zh ? '没有符合条件的对局。' : 'No matches fit this filter.'}</p>}

            {pages > 1 && (
              <div className="xs-data-pager">
                <button type="button" className="xs-btn xs-btn--outline xs-btn--sm" disabled={!safePage} onClick={() => setPage(safePage - 1)}>
                  {zh ? '上一页' : 'Previous'}
                </button>
                <span className="xs-muted xs-small">
                  {safePage + 1} / {pages}
                </span>
                <button
                  type="button"
                  className="xs-btn xs-btn--outline xs-btn--sm"
                  disabled={safePage + 1 >= pages}
                  onClick={() => setPage(safePage + 1)}
                >
                  {zh ? '下一页' : 'Next'}
                </button>
              </div>
            )}

            <p className="xs-muted xs-small">
              {zh
                ? 'PVE 按是否通关计算胜负，个人 PVP 获得第一名才算胜利。组队竞技、新手、练习和单人对战不计入胜率和平均名次。'
                : 'PvE counts clears; solo PvP counts first place as a win. Team, tutorial, practice and solo modes are left out of the win rate.'}
            </p>
          </section>
        )}

        {desktop && <ReplayCode state={state} zh={zh} issue={blocker} />}
      </div>

      {desktop && records && records.length > 0 && <RecordSide records={reviewed} zh={zh} />}

      {selected && account && (
        <MatchDialog
          key={selection}
          record={selected}
          state={state}
          account={account}
          zh={zh}
          pluginIssue={blocker}
          previousIssue={issues.get(selected)}
          onReview={onReview}
          close={() => setSelection(null)}
        />
      )}
    </div>
  );
}
