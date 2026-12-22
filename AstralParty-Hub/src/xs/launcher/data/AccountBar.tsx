import { accountKey, platformName, sessionKey } from '../../../shared/gameLibrary';
import type { LibraryState } from '../../../pages/player/LibraryUI';
import { pluginBlocks, type PluginIssue } from '../pluginIssue';

/**
 * 现在从游戏里读不到数据的原因：插件装不上，也没有哪处游戏正连着星枢。
 * 有游戏连着，说明插件在起作用，差的只是登录或选对账号，不能怪到插件上。
 */
export function outOfReach(state: LibraryState, issue?: PluginIssue | null): PluginIssue | null {
  return issue && !state.sessions.some((session) => session.connectionState === 'CONNECTED') ? issue : null;
}

const syncing = { zh: '从游戏同步', en: 'syncing from the game' };

/** 这份资料是哪个游戏账号的、多久前同步的，一句话说清。issue 是星枢插件现在装不上的原因，这时从游戏里同步不了。 */
export function accountSentence(state: LibraryState, zh: boolean, issue?: PluginIssue | null): string {
  const account = state.account;
  const blocked = outOfReach(state, issue);
  // 选的是已登录的手机号账号：直接从云端同步。请用户先启动游戏反而拿不到累计战绩。
  if (!account && state.isCloud) {
    return zh ? '尚未同步过此账号。它已在云端登录，无需启动游戏即可同步。' : 'This account has not been synced yet. It is signed in to the cloud, so it can sync without the game.';
  }
  if (!account && blocked) {
    const why = pluginBlocks(blocked, syncing, zh);
    return zh
      ? `尚未同步过游戏账号。${why}${state.cloud.identity ? '请选择已登录的手机号账号，再点击“同步游戏数据”，从云端同步。' : '在“游戏账号”页登录后，可从云端同步。'}`
      : `No game account has been synced yet. ${why} ${state.cloud.identity ? 'Pick the signed-in phone account, then sync from the cloud.' : 'Sign in on the Game accounts page to sync from the cloud.'}`;
  }
  if (!account) {
    return zh
      ? '尚未同步过游戏账号。请从星枢启动游戏并进入大厅，再点击“同步游戏数据”。'
      : 'No game account has been synced yet. Launch the game from XingShu, reach the lobby, then sync.';
  }
  const who = `${platformName(account.platform)} · ${account.snapshot.name || account.snapshot.playerId}（${account.snapshot.playerId}）`;
  const when = new Date(account.observedAt).toLocaleString(zh ? 'zh-CN' : 'en-US');
  const live = state.session
    ? zh ? '游戏正在运行，可直接同步。' : 'The game is running, so you can sync now.'
    : state.isCloud
      ? zh ? '此账号已在云端登录，无需启动游戏即可同步。' : 'This account is signed in to the cloud, so it can sync without the game.'
      : blocked
        ? zh
          ? `当前显示的是上次保存的数据。${pluginBlocks(blocked, syncing, zh)}`
          : `This is the last saved copy. ${pluginBlocks(blocked, syncing, zh)}`
        : zh ? '游戏未运行，当前显示的是上次保存的数据。' : 'The game is not running; this is the last saved copy.';
  return zh ? `${who}，上次同步于 ${when}。${live}` : `${who}, last synced ${when}. ${live}`;
}

/**
 * 数据页共用的一条：看的是哪个账号、同步、刷新。
 * 只有一个账号时不出现选择框。issue 同上。
 */
export function AccountBar({ state, zh, issue }: { state: LibraryState; zh: boolean; issue?: PluginIssue | null }) {
  const options = new Map(
    state.accounts.map((account) => [
      accountKey(account),
      `${platformName(account.platform)} · ${account.snapshot.name || account.snapshot.playerId}（${account.snapshot.playerId}）`,
    ]),
  );
  const waiting = zh ? '尚未同步' : 'not synced yet';
  if (state.cloud.identity && !options.has(state.cloudKey)) {
    options.set(state.cloudKey, `${zh ? '手机号账号' : 'Phone account'} · ${state.cloud.identity.nick}（${state.cloud.identity.uid}）· ${waiting}`);
  }
  state.sessions
    .filter((session) => session.livePlayerId)
    .forEach((session) => {
      if (!options.has(sessionKey(session))) {
        options.set(sessionKey(session), `${platformName(session.platformId)} · ${session.livePlayerId} · ${waiting}`);
      }
    });
  // 从游戏里读不到时点“同步游戏数据”，原来的提示是请用户启动游戏并登录，照做也没用，换成真正的原因。
  const blocked = state.isCloud ? null : outOfReach(state, issue);
  const message = state.error || (state.notice && blocked ? pluginBlocks(blocked, syncing, zh) : state.notice);

  return (
    <>
      <div className="xs-chip-row xs-data-bar">
        {(options.size > 1 || (options.size === 1 && !state.key)) && (
          <select
            className="xs-select"
            aria-label={zh ? '选择游戏账号' : 'Game account'}
            value={state.key}
            onChange={(event) => state.select(event.target.value)}
          >
            <option value="">{zh ? '选择账号' : 'Pick an account'}</option>
            {[...options].map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        )}
        <button type="button" className="xs-btn xs-btn--outline" disabled={state.busy} onClick={() => void state.sync()}>
          {state.busy ? (zh ? '正在同步…' : 'Syncing…') : zh ? '同步游戏数据' : 'Sync game data'}
        </button>
        <button type="button" className="xs-btn xs-btn--quiet" disabled={state.busy} onClick={() => void state.refresh(true)}>
          {zh ? '刷新' : 'Refresh'}
        </button>
      </div>
      {state.isCloud && !state.session && (
        <p className="xs-muted xs-small">
          {zh
            ? '未启动游戏时同步，星枢会代你短暂登录此游戏账号；如果游戏正在运行，请先退出。'
            : 'Syncing without the game signs in to this account briefly; quit the game first if it is running.'}
        </p>
      )}
      {message && (
        <p className="xs-note xs-look-note" role="status">
          {message}
        </p>
      )}
    </>
  );
}
