import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { characterName, gameCatalog, matchDate, platformName } from '../../../shared/gameLibrary';
import { matchModeName } from '../../../shared/matchRating';
import { matchResult, replayLookupId } from '../../../shared/matchResults';
import { isTauriRuntime } from '../../../shared/runtime';
import { fetchPublicPlayer, type PublicPlayerSnapshot } from '../../../shared/webCloudClient';
import { useGameLibrary } from '../../../pages/player/LibraryUI';
import { useLaunch } from '../launchController';
import { AccountBar, accountSentence } from './AccountBar';
import { Bag } from './Bag';
import { ResultTile, resultWords } from './matchWords';
import './data.css';

const LAST_UID_KEY = 'xingshu.public.lastUid';

function Fact({ name, value }: { name: string; value: ReactNode }) {
  return (
    <div>
      <dt>{name}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function onlineWords(player: PublicPlayerSnapshot, zh: boolean): string {
  const busy = player.inMatch || player.busy;
  const now = player.invisible
    ? zh ? (busy ? '隐身，正在对局' : '隐身在线') : busy ? 'Invisible, in a match' : 'Invisible'
    : player.online
      ? zh ? (busy ? '在线，正在对局或房间里' : '在线') : busy ? 'Online, in a match or room' : 'Online'
      : zh ? '不在线' : 'Offline';
  return player.cached ? (zh ? `上次看到时${now}` : `${now} when last seen`) : now;
}

/** 按 UID 查任何玩家公开的资料和最近几局，不用登录。 */
function UidLookup({ zh }: { zh: boolean }) {
  const [uid, setUid] = useState(() => {
    try {
      return localStorage.getItem(LAST_UID_KEY) || '';
    } catch {
      return '';
    }
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [player, setPlayer] = useState<PublicPlayerSnapshot | null>(null);

  const lookup = async (event: FormEvent) => {
    event.preventDefault();
    const clean = uid.trim();
    if (!clean || loading) return;
    setLoading(true);
    setError('');
    try {
      const found = await fetchPublicPlayer(clean);
      setPlayer(found);
      try {
        localStorage.setItem(LAST_UID_KEY, found.uid || clean);
      } catch {
        // 存不下就算了，下次重新输入。
      }
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : String(issue));
    } finally {
      setLoading(false);
    }
  };

  const career = player?.career;
  const rate = career?.matches ? `${(((career.wins || 0) / career.matches) * 100).toFixed(1)}%` : '—';

  return (
    <aside className="xs-page-side xs-data-side" aria-labelledby="xs-data-lookup">
      <section>
        <h2 className="xs-h-section" id="xs-data-lookup">
          {zh ? '查别的玩家' : 'Look up a player'}
        </h2>
        <p className="xs-muted xs-small">
          {zh ? '输入对方的游戏 UID，能看到他公开的等级、胜场和最近几局，不用登录。' : 'Enter a game UID to see that player’s public level, wins and recent matches. No sign-in needed.'}
        </p>
        <form className="xs-chip-row" onSubmit={(event) => void lookup(event)}>
          <input
            className="xs-input xs-data-code"
            inputMode="numeric"
            aria-label={zh ? '游戏 UID' : 'Game UID'}
            placeholder={zh ? '游戏 UID，比如 1556514' : 'Game UID, e.g. 1556514'}
            value={uid}
            disabled={loading}
            onChange={(event) => setUid(event.target.value)}
          />
          <button type="submit" className="xs-btn xs-btn--outline" disabled={loading || !uid.trim()}>
            {loading ? (zh ? '正在查…' : 'Looking up…') : zh ? '查这个玩家' : 'Look up'}
          </button>
        </form>
        {error && (
          <p className="xs-note xs-look-note" role="alert">
            {error}
          </p>
        )}
      </section>

      {player && (
        <section aria-live="polite">
          <p className="xs-figure-line">{player.nick || `UID ${player.uid}`}</p>
          <span className="xs-muted xs-small">
            UID {player.uid} · {onlineWords(player, zh)}
            {player.observedAt ? ` · ${new Date(player.observedAt).toLocaleString(zh ? 'zh-CN' : 'en-US')}` : ''}
          </span>
          <dl className="xs-facts">
            <Fact name={zh ? '等级' : 'Level'} value={player.level ?? '—'} />
            <Fact name={zh ? '总对局' : 'Matches'} value={career?.matches?.toLocaleString() ?? '—'} />
            <Fact name={zh ? '胜场' : 'Wins'} value={career?.wins != null ? `${career.wins.toLocaleString()}（${rate}）` : '—'} />
            <Fact name={zh ? '角色／皮肤' : 'Characters / skins'} value={`${career?.heroes ?? '—'} / ${career?.skins ?? '—'}`} />
            <Fact name={zh ? '收到的点赞' : 'Praise received'} value={player.praise?.toLocaleString() ?? '—'} />
          </dl>

          {player.matches && player.matches.length > 0 && (
            <>
              <h3 className="xs-h-section xs-data-sub">{zh ? `最近公开的 ${Math.min(10, player.matches.length)} 局` : 'Recent public matches'}</h3>
              <ul className="xs-rows">
                {player.matches.slice(0, 10).map((match, index) => {
                  const result = matchResult(match.rank, match.mapId, gameCatalog.modes);
                  const replayId = replayLookupId(match.replayId);
                  const body = (
                    <>
                      <ResultTile result={result} />
                      <span className="xs-row-main">
                        <span className="xs-row-title">{characterName(match.heroId)}</span>
                        <span className="xs-row-note">
                          {matchModeName(match.mapId, gameCatalog.modes)} · {resultWords(result, zh)}
                        </span>
                        <span className="xs-row-note">
                          {matchDate(match.time)}
                          {replayId ? (zh ? ' · 点开看回放' : ' · open the replay') : ''}
                        </span>
                      </span>
                    </>
                  );
                  return (
                    <li key={`${match.time}-${match.heroId}-${index}`}>
                      {replayId ? (
                        <Link className="xs-row xs-match-row" to={`/player/replay?mid=${encodeURIComponent(replayId)}&server=cn`}>
                          {body}
                        </Link>
                      ) : (
                        <div className="xs-row xs-match-row">{body}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </section>
      )}
    </aside>
  );
}

/** 玩家资料：左边是你自己同步下来的账号，右边按 UID 查别人。 */
export function ProfilePage() {
  const { zh } = useLaunch();
  const desktop = isTauriRuntime();
  const state = useGameLibrary();
  const account = state.account ?? null;
  const data = account?.snapshot;
  // 第一次读本机和云端的资料要几秒。这段时间说“正在读”，别让同步过的人先看到“还没同步”。
  const [settling, setSettling] = useState(desktop);
  useEffect(() => {
    if (!settling) return;
    if (data || state.error || state.accounts.length > 0) {
      setSettling(false);
      return;
    }
    const timer = setTimeout(() => setSettling(false), 6000);
    return () => clearTimeout(timer);
  }, [settling, data, state.error, state.accounts.length]);

  const knownHeroes = data ? data.heroes.filter((hero) => gameCatalog.characters.some((entry) => entry.id === hero.id)).length : 0;
  const official = account?.official;
  const role =
    account?.role === 'MAIN' ? (zh ? '主账号' : 'Main account') : account?.role === 'USER_SPECTATOR' ? (zh ? '观战账号' : 'Spectator account') : '';

  const headline = !desktop
    ? zh ? '自己的账号资料要在电脑上的星枢里看。' : 'Your own profile is shown in the desktop app.'
    : data
      ? zh
        ? `${data.name || '未命名玩家'}，${data.level} 级，有 ${knownHeroes} 个角色。`
        : `${data.name || 'Unnamed player'}, level ${data.level}, ${knownHeroes} characters.`
      : settling
        ? zh ? '正在读账号资料…' : 'Loading your profile…'
        : zh ? '还没有同步过游戏账号。' : 'No game account has been synced yet.';

  return (
    <div className="xs-page">
      <div className="xs-page-main">
        <header className="xs-look-head">
          <h1 className="xs-h-page">{headline}</h1>
          {desktop && !settling && <p className="xs-muted">{accountSentence(state, zh)}</p>}
          {desktop && <AccountBar state={state} zh={zh} />}
        </header>

        {data && account && (
          <>
            <section aria-labelledby="xs-data-account">
              <h2 className="xs-h-section xs-page-section" id="xs-data-account">
                {zh ? '这个账号' : 'This account'}
              </h2>
              <dl className="xs-facts">
                <Fact name={zh ? '渠道' : 'Edition'} value={role ? `${platformName(account.platform)} · ${role}` : platformName(account.platform)} />
                <Fact name={zh ? '玩家 ID' : 'Player ID'} value={data.playerId} />
                <Fact name={zh ? '等级' : 'Level'} value={zh ? `${data.level} 级，经验 ${data.exp.toLocaleString()}` : `${data.level}, ${data.exp.toLocaleString()} exp`} />
                {official?.career && (
                  <Fact
                    name={zh ? '游戏里的累计战绩' : 'Career'}
                    value={zh ? `${official.career.matches.toLocaleString()} 局，赢 ${official.career.wins.toLocaleString()} 局` : `${official.career.matches} matches, ${official.career.wins} won`}
                  />
                )}
                {official?.battlePass && (
                  <Fact name={zh ? '通行证' : 'Battle pass'} value={zh ? `${official.battlePass.level} 级，经验 ${official.battlePass.exp.toLocaleString()}` : `Level ${official.battlePass.level}`} />
                )}
                <Fact
                  name={zh ? '存下的对战记录' : 'Saved matches'}
                  value={
                    data.matches ? (
                      <Link className="xs-inline-link" to="/player/matches">
                        {zh ? `${data.matches.length} 局，去看` : `${data.matches.length}, open`}
                      </Link>
                    ) : zh ? '还没有' : 'None yet'
                  }
                />
              </dl>
            </section>

            <section aria-labelledby="xs-data-collection">
              <h2 className="xs-h-section xs-page-section" id="xs-data-collection">
                {zh ? '收藏' : 'Collection'}
              </h2>
              <dl className="xs-facts">
                <Fact name={zh ? '角色' : 'Characters'} value={`${knownHeroes} / ${gameCatalog.characters.length}`} />
                <Fact name={zh ? '羁绊等级加起来' : 'Total bond levels'} value={data.heroes.reduce((sum, hero) => sum + hero.level, 0)} />
                <Fact name={zh ? '羁绊到 6 级的角色' : 'Characters at bond 6'} value={data.heroes.filter((hero) => hero.level >= 6).length} />
                <Fact name={zh ? '装扮' : 'Outfits'} value={data.skins.length} />
                <Fact name={zh ? '异画' : 'Alternate art'} value={data.altArts.length} />
              </dl>
            </section>

            {official && official.inventory.length > 0 && (
              <section aria-labelledby="xs-data-bag">
                <h2 className="xs-h-section xs-page-section" id="xs-data-bag">
                  {zh ? `背包里有 ${official.inventory.length} 种东西` : `${official.inventory.length} kinds of items`}
                </h2>
                <Bag key={`${account.platform}:${data.playerId}`} items={official.inventory} zh={zh} />
              </section>
            )}
          </>
        )}

        {desktop && !data && !settling && (
          <p className="xs-look-empty xs-muted">
            {zh
              ? '角色、卡牌这些图鉴不用同步也能看；想看别人的资料，用右边的 UID 查询。'
              : 'The codex works without syncing. To see another player, use the UID lookup on the right.'}
          </p>
        )}
      </div>

      <UidLookup zh={zh} />
    </div>
  );
}
