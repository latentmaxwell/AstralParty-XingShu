import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { RichGameName } from '../../../components/common/RichGameName';
import { characterName, gameCatalog, matchDate } from '../../../shared/gameLibrary';
import type { LibraryAccount, MatchParticipant, PlayedMatch } from '../../../shared/gameLibrary';
import { matchModeName, rateMatch, ratingMethod } from '../../../shared/matchRating';
import { matchMode, matchOwner, matchResult, matchResultIssue } from '../../../shared/matchResults';
import type { LibraryState } from '../../../pages/player/LibraryUI';
import { matchReplayPath } from '../../../pages/player/replay/replayLink';
import { ResultTile, resultWords } from './matchWords';
import { useMatchDetail } from './useMatchDetail';

const metric = (value: number | null | undefined) => (value == null ? '—' : value.toLocaleString('zh-CN'));

const DETAIL_ERRORS: Record<string, string> = {
  REPLAY_UNAVAILABLE: '这一局的回放暂时拿不到，下面是服务器给的基础战绩。',
  REPLAY_NOT_FOUND: '服务器没有留这一局的回放，下面是基础战绩。',
  REPLAY_DOWNLOAD_FAILED: '回放没下载下来，可以过一会儿重新读取。',
  REPLAY_VERSION_UNSUPPORTED: '这个版本的回放星枢还读不了，下面是基础战绩。',
  REPLAY_PARSE_FAILED: '这个版本的回放星枢还读不了，下面是基础战绩。',
  REPLAY_ID_MISMATCH: '回放和这一局对不上，没有采用它的数据。',
  REPLAY_IDENTITY_MISMATCH: '回放和所选账号或这一局对不上，没有采用它的数据。',
  REPLAY_READ_FAILED: '回放暂时没读成，可以过一会儿重新读取。',
  REPLAY_TRUNCATED: '回放文件不完整，下面是基础战绩。',
  REPLAY_STATISTICS_MISSING: '这份回放里没有完整的统计，下面是基础战绩。',
  REPLAY_SETTLEMENT_MISSING: '这份回放里没有结算，下面是基础战绩。',
  REPLAY_TIMEOUT: '读回放超时了，可以过一会儿重新读取。',
  REPLAY_CDN_UNAVAILABLE: '游戏的回放服务暂时连不上，可以过一会儿重新读取。',
  REPLAY_ID_UNAVAILABLE: '这一局没有回放编号，下面是基础战绩。',
  REPLAY_TOO_LARGE: '回放太大，星枢没有读，下面是基础战绩。',
};

const METRICS: Array<[string, string, keyof MatchParticipant]> = [
  ['击杀', 'Kills', 'kills'],
  ['死亡', 'Deaths', 'deaths'],
  ['输出', 'Damage', 'damage'],
  ['承伤', 'Taken', 'taken'],
  ['治疗', 'Healing', 'healing'],
  ['累计金币', 'Coins', 'coins'],
  ['转账', 'Transfer', 'transfer'],
  ['轮数', 'Turns', 'turns'],
  ['移动', 'Moves', 'movement'],
];

/** 一局的详情：每个人用了谁、拿了第几、打了多少。 */
export function MatchDialog({
  record,
  state,
  account,
  zh,
  previousIssue,
  onReview,
  close,
}: {
  record: PlayedMatch;
  state: LibraryState;
  account: LibraryAccount;
  zh: boolean;
  previousIssue?: string;
  onReview: (issue?: string) => void;
  close: () => void;
}) {
  const { detail, error, loading, reread, canReread } = useMatchDetail(record, state, account);
  const cardRef = useRef<HTMLDivElement>(null);
  const pid = account.snapshot.playerId;
  const replayPath = matchReplayPath(account.platform, record.replayId);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKeyDown);
    cardRef.current?.focus();
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const players = detail?.participants || [];
  const ownSeat = matchOwner(players, pid);
  const hasStats = ['replay_settlement', 'game_settlement'].includes(detail?.statsSource || '');
  const ratings = players.length > 1 && hasStats ? rateMatch(players) : players.map(() => null);
  const settlementMode = detail && matchMode(detail.mapId, gameCatalog.modes) !== 'unknown' ? detail.mapId : record.mapId;
  const best =
    matchMode(settlementMode, gameCatalog.modes) === 'individual'
      ? Math.max(...ratings.filter((value): value is number => value != null))
      : null;
  const map = gameCatalog.maps.find((entry) => entry.id === detail?.arenaId);
  const checkedIssue =
    detail?.status === 'ready' ? matchResultIssue(record, gameCatalog.modes, pid, { modeId: detail.mapId, players }) : undefined;
  const reviewed = detail?.status === 'ready' && (!!checkedIssue || players.length > 0);
  const issue = reviewed ? checkedIssue : previousIssue;
  useEffect(() => {
    if (reviewed) onReview(issue);
  }, [reviewed, issue, onReview]);

  const result = matchResult(issue ? 0 : record.rank, record.mapId, gameCatalog.modes);
  const facts = [
    matchModeName(record.mapId, gameCatalog.modes),
    map?.name,
    detail?.rounds != null ? (zh ? `${detail.rounds} 回合` : `${detail.rounds} rounds`) : '',
    detail?.durationSeconds != null
      ? zh
        ? `${Math.floor(detail.durationSeconds / 60)} 分 ${detail.durationSeconds % 60} 秒`
        : `${Math.floor(detail.durationSeconds / 60)}m ${detail.durationSeconds % 60}s`
      : '',
    matchDate(record.time),
    record.version ? (zh ? `版本 ${record.version}` : `v${record.version}`) : '',
  ].filter(Boolean);
  const status = loading
    ? zh ? '正在读这一局的战绩和回放结算…' : 'Loading this match…'
    : detail?.status === 'ready'
      ? zh ? `已经存在本机，读取于 ${new Date(detail.observedAt).toLocaleString('zh-CN')}。` : `Saved locally, read ${new Date(detail.observedAt).toLocaleString('en-US')}.`
      : state.isCloud
        ? zh ? '云端存着这一局，点“重新读取”可以再取一次回放结算。' : 'Saved in the cloud; read again to refresh the replay stats.'
        : zh ? '第一次读要这个账号的游戏开着并停在大厅，读过一次以后不开游戏也能看。' : 'The first read needs the game running in the lobby; afterwards it works offline.';

  return (
    <div
      className="xs-dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div className="xs-card xs-dialog xs-match-dialog" role="dialog" aria-modal="true" aria-labelledby="xs-match-title" tabIndex={-1} ref={cardRef}>
        <header className="xs-match-head">
          <ResultTile result={result} />
          <div className="xs-row-main">
            <h2 className="xs-h-page" id="xs-match-title">
              {characterName(record.heroId)}，{resultWords(result, zh)}
            </h2>
            <p className="xs-muted">{facts.join(' · ')}</p>
          </div>
          <button type="button" className="xs-btn xs-btn--quiet" onClick={close}>
            {zh ? '关上' : 'Close'}
          </button>
        </header>

        {issue && (
          <p className="xs-note xs-look-note" role="status">
            {issue}
            {zh ? '，这一局不计入胜率和平均名次。' : '. This match is left out of the win rate and average rank.'}
          </p>
        )}
        {(error || detail?.status === 'error') && (
          <p className="xs-note xs-look-note" role="alert">
            {error || detail?.message || detail?.error || (zh ? '游戏没有返回这一局的详情，过一会儿再试。' : 'The game returned no details; try again later.')}
          </p>
        )}
        {detail?.refreshError && (
          <p className="xs-note xs-look-note" role="status">
            {zh ? `重新读取没成功：${detail.refreshError}。下面是之前存下的结算。` : `Reading again failed: ${detail.refreshError}. Showing the saved result.`}
          </p>
        )}
        {detail?.statsError && (
          <p className="xs-muted xs-small">
            {DETAIL_ERRORS[detail.statsError] || (zh ? `回放统计暂时用不了（${detail.statsError}），下面是服务器给的战绩。` : `Replay stats unavailable (${detail.statsError}).`)}
          </p>
        )}

        {players.length > 0 ? (
          <ul className="xs-rows xs-match-players">
            {players.map((player, index) => {
              const own = player === ownSeat;
              const place = matchResult(player.rank, settlementMode, gameCatalog.modes, players);
              const hero = characterName(player.heroId);
              const rating = ratings[index];
              return (
                <li className="xs-match-player" key={`${player.playerId}:${player.slot}`}>
                  <div className="xs-match-player-head">
                    <span className={`xs-tile${own ? ' xs-tile--on' : ''}`} aria-hidden="true">
                      {hero.slice(0, 1)}
                    </span>
                    <div className="xs-row-main">
                      <span className="xs-row-title">
                        <RichGameName text={player.name} fallback={zh ? `玩家 ${player.playerId}` : `Player ${player.playerId}`} />
                        {own && <span className="xs-tag xs-tag--plain xs-match-me">{zh ? '我' : 'Me'}</span>}
                      </span>
                      <span className="xs-row-note">
                        {hero} · {zh ? `对局星级 ${player.level}` : `Star level ${player.level}`}
                        {player.giveUp ? (zh ? ' · 中途退出' : ' · Left early') : ''}
                      </span>
                    </div>
                    <div className="xs-match-score">
                      <strong>{resultWords(place, zh)}</strong>
                      <span className="xs-muted xs-small">
                        {rating == null
                          ? zh ? '没有评分' : 'No rating'
                          : `${zh ? '星枢评分' : 'Rating'} ${rating.toFixed(2)}${rating === best ? (zh ? '，本局最高' : ', best') : ''}`}
                      </span>
                    </div>
                  </div>
                  {hasStats && (
                    <dl className="xs-match-metrics">
                      {METRICS.map(([zhName, enName, key]) => (
                        <div key={key}>
                          <dt>{zh ? zhName : enName}</dt>
                          <dd>{metric(player[key] as number | null | undefined)}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          !loading && (
            <p className="xs-look-empty xs-muted">
              {state.session
                ? zh ? '这一局还没存下详情。点“重新读取”试试；太久以前的回放服务器可能已经不留了。' : 'No details saved yet. Try reading again; very old replays may be gone.'
                : zh ? '这一局还没存下详情。启动这个账号的游戏、停在大厅，再回来读。' : 'No details saved yet. Launch the game for this account, stay in the lobby, then read again.'}
            </p>
          )
        )}

        {players.length > 0 && (
          <details className="xs-set-history">
            <summary>{zh ? '评分怎么算的，数据从哪来' : 'How the rating works'}</summary>
            <p className="xs-muted xs-small">{ratingMethod}</p>
            <p className="xs-muted xs-small">
              胜负、个人 PVP 名次和对局星级来自游戏的战绩接口；击杀、伤害、治疗这些来自这一局的官方结算或回放结算。统计不全或只有一个人的对局不评分。评分只用来看这一局谁发挥好，不能跨模式比较。
            </p>
          </details>
        )}

        <div className="xs-dialog-foot">
          <span className="xs-muted xs-small">{status}</span>
          <div className="xs-chip-row xs-match-foot-actions">
            <button type="button" className="xs-btn xs-btn--outline" disabled={loading || !canReread} onClick={reread}>
              {loading ? (zh ? '正在读…' : 'Loading…') : zh ? '重新读取' : 'Read again'}
            </button>
            {replayPath && (
              <Link className="xs-btn xs-btn--primary" to={replayPath}>
                {zh ? '一轮一轮看回放' : 'Step through the replay'}
              </Link>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
