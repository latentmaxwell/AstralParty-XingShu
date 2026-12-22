import { accountKey, platformName, sessionKey } from '../../../shared/gameLibrary';
import type { LibraryState } from '../../../pages/player/LibraryUI';

/** 这份资料是哪个游戏账号的、多久前同步的，一句话说清。 */
export function accountSentence(state: LibraryState, zh: boolean): string {
  const account = state.account;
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
      : zh ? '游戏未运行，当前显示的是上次保存的数据。' : 'The game is not running; this is the last saved copy.';
  return zh ? `${who}，上次同步于 ${when}。${live}` : `${who}, last synced ${when}. ${live}`;
}

/**
 * 数据页共用的一条：看的是哪个账号、同步、刷新。
 * 只有一个账号时不出现选择框。
 */
export function AccountBar({ state, zh }: { state: LibraryState; zh: boolean }) {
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
  const message = state.error || state.notice;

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
