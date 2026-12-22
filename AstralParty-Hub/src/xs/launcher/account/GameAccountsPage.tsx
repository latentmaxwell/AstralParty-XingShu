import { useEffect, useRef, useState, type FormEvent } from 'react';
import { openUrl } from '@tauri-apps/plugin-opener';
import { Link, useSearchParams } from 'react-router-dom';
import { RichGameName } from '../../../components/common/RichGameName';
import { api } from '../../../shared/api/tauri';
import type { GameAccountBinding } from '../../../services/gameAccountService';
import type { GameAccountRole } from '../../../types/gameAccount';
import { SettingRow, SwitchRow } from '../controls';
import { useLaunch } from '../launchController';
import { usePluginGate } from '../launchNotes';
import { platformText } from '../tools/spectator/words';
import { useCloudLogin, type CloudLogin } from './useCloudLogin';
import { readGamePath, saveGamePath, useLocalRoles, type RunningGame } from './useLocalRoles';
import { ConfirmButton } from './parts';
import './account.css';

const PC_PLATFORMS = ['STEAM_CN', 'STEAM_GLOBAL', 'TAPTAP', 'BILIBILI', 'WEGAME'] as const;

const roleText = (role: GameAccountRole, zh: boolean) => (role === 'MAIN' ? (zh ? '主账号' : 'main account') : zh ? '小号' : 'alt');

function seenText(iso: string | null, zh: boolean): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const text = date.toLocaleString(zh ? 'zh-CN' : 'en-US', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  return zh ? `上次在游戏中出现：${text}` : `last seen in game ${text}`;
}

/** 扫码登录的弹框：二维码、在浏览器里打开、先收起来。 */
function QrDialog({ cloud, zh }: { cloud: CloudLogin; zh: boolean }) {
  const closeButton = useRef<HTMLButtonElement>(null);
  const [openFailed, setOpenFailed] = useState(false);
  const { closeLogin, grant, stage } = cloud;

  useEffect(() => {
    closeButton.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeLogin();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [closeLogin]);

  const scanning = !!grant && stage === 'pending';

  return (
    <div
      className="xs-dialog-backdrop xs-dialog-backdrop--top"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) closeLogin();
      }}
    >
      <div className="xs-card xs-dialog xs-dialog--narrow xs-acct-qr" role="dialog" aria-modal="true" aria-labelledby="xs-acct-qr-title">
        <div className="xs-dialog-text">
          <h2 className="xs-h-page" id="xs-acct-qr-title">
            {scanning ? (zh ? '用手机扫这个码登录。' : 'Scan this code with your phone.') : grant ? (zh ? '在打开的页面里完成登录。' : 'Finish signing in on the page that opened.') : zh ? '这次登录没有成功。' : 'This sign-in did not finish.'}
          </h2>
          {scanning && grant && (
            <>
              <img className="xs-acct-qr-code" src={`data:image/png;base64,${grant.qrPng}`} width={220} height={220} alt={zh ? '登录二维码' : 'Sign-in QR code'} />
              <p className="xs-muted">
                {zh
                  ? '不方便扫码时，也可以在浏览器中使用手机号、Steam、B 站、TapTap、WeGame、小米或 4399 登录。'
                  : 'Or sign in from the browser with your phone number, Steam, Bilibili, TapTap, WeGame, Xiaomi or 4399.'}
              </p>
            </>
          )}
          {!scanning && grant && <p className="xs-muted">{zh ? '登录成功后，这个对话框会自动关闭。' : 'This closes by itself once you are signed in.'}</p>}
          {!grant && cloud.notice && <p className="xs-muted">{cloud.notice.text}</p>}
          {openFailed && (
            <p className="xs-acct-notice" data-tone="error" role="alert">
              {zh ? '浏览器未能打开，请直接使用手机扫码。' : 'The browser did not open. Scan the code with your phone instead.'}
            </p>
          )}
        </div>
        <div className="xs-dialog-foot">
          <button type="button" className="xs-btn xs-btn--quiet" ref={closeButton} onClick={closeLogin}>
            {zh ? '取消登录' : 'Cancel sign-in'}
          </button>
          {grant && (
            <button type="button" className="xs-btn xs-btn--outline" onClick={cloud.hideDialog}>
              {zh ? '暂时收起' : 'Hide for now'}
            </button>
          )}
          {scanning && grant && (
            <button
              type="button"
              className="xs-btn xs-btn--primary"
              onClick={() => {
                setOpenFailed(false);
                void openUrl(grant.loginUrl).catch(() => setOpenFailed(true));
              }}
            >
              {zh ? '在浏览器中登录' : 'Sign in from the browser'}
            </button>
          )}
          {!grant && (
            <button type="button" className="xs-btn xs-btn--primary" disabled={cloud.busy} onClick={() => void cloud.start()}>
              {zh ? '重新获取二维码' : 'Get a new code'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** 把 QQ Bot 发来的登录链接贴进来，用本机的游戏给它授权。 */
function QqPairing({ cloud, zh }: { cloud: CloudLogin; zh: boolean }) {
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState('');
  const [done, setDone] = useState('');
  const { channels, selectedChannel } = cloud;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setDone('');
    if (await cloud.pairQq(link)) {
      setLink('');
      setOpen(false);
      setDone(zh ? '已授权给 QQ Bot。' : 'The QQ Bot is authorized.');
    }
  };

  return (
    <SettingRow
      stack={open}
      title={zh ? '授权给 QQ Bot' : 'Authorize the QQ Bot'}
      note={
        cloud.qqBanner ??
        (done ||
          (zh
            ? '在 QQ 中让 Bot 发送登录链接（指令为“趴登录”），粘贴到这里，即可使用这台电脑上的游戏为它授权。'
            : 'Ask the bot in QQ for a sign-in link, paste it here, and this PC’s game authorizes it.'))
      }
    >
      {open ? (
        <form className="xs-acct-qq" onSubmit={(event) => void submit(event)}>
          {channels.length > 1 && (
            <select
              className="xs-select"
              aria-label={zh ? '选择用于授权的游戏渠道' : 'Which game channel authorizes'}
              value={selectedChannel ? cloud.channelKey(selectedChannel) : ''}
              onChange={(event) => cloud.selectChannel(event.target.value)}
            >
              {channels.map((channel) => (
                <option key={cloud.channelKey(channel)} value={cloud.channelKey(channel)}>
                  {channel.label}
                </option>
              ))}
            </select>
          )}
          <input
            className="xs-input"
            value={link}
            onChange={(event) => setLink(event.target.value)}
            placeholder={zh ? '粘贴 QQ Bot 发来的登录链接' : 'Paste the sign-in link from the QQ Bot'}
            aria-label={zh ? 'QQ Bot 发来的登录链接' : 'Sign-in link from the QQ Bot'}
          />
          <button type="submit" className="xs-btn xs-btn--primary xs-btn--sm" disabled={cloud.busy || !link.trim()}>
            {cloud.busy ? (zh ? '正在授权…' : 'Authorizing…') : zh ? '授权 QQ Bot' : 'Authorize the bot'}
          </button>
          <button type="button" className="xs-btn xs-btn--quiet xs-btn--sm" onClick={() => setOpen(false)}>
            {zh ? '取消' : 'Never mind'}
          </button>
        </form>
      ) : (
        <button type="button" className="xs-btn xs-btn--outline xs-btn--sm" disabled={cloud.busy} onClick={() => setOpen(true)}>
          {zh ? '粘贴链接授权' : 'Paste a link'}
        </button>
      )}
    </SettingRow>
  );
}

/** 要先在游戏里装上星枢插件才行。游戏正连着星枢的，说明插件在起作用，不用再说。 */
function useNeedsPlugin(): boolean {
  const { session } = useLaunch();
  const gate = usePluginGate();
  return gate !== null && !session?.runtimeVersion;
}

function SignIn({ cloud, zh }: { cloud: CloudLogin; zh: boolean }) {
  const { account, channels } = cloud;
  const needsPlugin = useNeedsPlugin();
  const rememberRow = (
    <SwitchRow
      title={zh ? '在这台电脑上记住登录' : 'Remember the sign-in on this PC'}
      note={
        cloud.rememberLogin
          ? zh
            ? '下次打开星枢时会自动恢复。与他人共用的电脑请关闭此项。'
            : 'Restored automatically next time. Turn it off on a shared PC.'
          : zh
            ? '仅在本次打开星枢期间有效，退出星枢后失效。'
            : 'Lasts only until XingShu quits.'
      }
      checked={cloud.rememberLogin}
      disabled={cloud.locked}
      onChange={(next) => void cloud.changeRemember(next)}
    />
  );

  return (
    <section aria-labelledby="xs-acct-signin">
      <div className="xs-look-section-head">
        <h2 className="xs-h-section" id="xs-acct-signin">
          {account ? (zh ? '已登录的游戏账号' : 'Signed-in game account') : zh ? '登录游戏账号' : 'Sign in a game account'}
        </h2>
        <button type="button" className="xs-btn xs-btn--quiet xs-btn--sm" disabled={cloud.busy || cloud.polling} onClick={cloud.recheck}>
          {cloud.busy ? (zh ? '正在刷新…' : 'Checking…') : zh ? '刷新' : 'Check again'}
        </button>
      </div>

      <div className="xs-rows">
        {account && (
          <>
            <SettingRow
              title={
                <span className="xs-acct-who">
                  <span className="xs-tile xs-tile--on" aria-hidden="true">
                    {Array.from((account.nick || account.uid).replace(/<[^>]*>/g, ''))[0] ?? '?'}
                  </span>
                  <RichGameName text={account.nick} fallback={account.uid} />
                </span>
              }
              note={`UID ${account.uid}`}
            >
              <button type="button" className="xs-btn xs-btn--outline xs-btn--sm" disabled={cloud.busy || cloud.polling} onClick={() => void cloud.logout()}>
                {zh ? '退出此游戏账号' : 'Sign this account out'}
              </button>
            </SettingRow>
            <SettingRow
              title={zh ? '队友手牌同步' : 'Teammate hand sync'}
              note={
                cloud.cloudHands.status === 'forwarded'
                  ? zh
                    ? '正在同步队友的手牌。'
                    : 'Teammates’ hands are syncing right now.'
                  : cloud.cloudHands.enabled
                    ? needsPlugin
                      ? zh
                        ? '已开启，在游戏中安装星枢插件后才会生效。进入允许观战的合作对局后，队友的手牌会自动同步。'
                        : 'On, but it needs the XingShu plugin in the game. In a co-op match that allows spectating, teammates’ hands sync automatically.'
                      : zh
                        ? '已开启。进入允许观战的合作对局后，队友的手牌会自动同步。'
                        : 'On. In a co-op match that allows spectating, teammates’ hands sync automatically.'
                    : zh
                      ? '当前已关闭。'
                      : 'Currently off.'
              }
            />
          </>
        )}

        {!account && cloud.canStart && (
          <>
            {channels.map((channel, index) => (
              <SettingRow
                key={cloud.channelKey(channel)}
                title={zh ? `使用这台电脑上的 ${channel.label} 登录` : `Sign in with ${channel.label} on this PC`}
                note={zh ? '这台电脑运行过此渠道的游戏，可直接用它登录，无需扫码。' : 'This PC has run that version of the game, so no code is needed.'}
              >
                <button type="button" className={`xs-btn xs-btn--sm ${index === 0 ? 'xs-btn--primary' : 'xs-btn--outline'}`} disabled={cloud.locked} onClick={() => void cloud.startChannel(channel)}>
                  {zh ? `使用 ${channel.label} 登录` : `Use ${channel.label}`}
                </button>
              </SettingRow>
            ))}
            <SettingRow
              title={zh ? '扫码，或在浏览器中登录' : 'Scan a code, or sign in from the browser'}
              note={zh ? '支持手机号、Steam、B 站、TapTap、WeGame、小米和 4399。' : 'Phone number, Steam, Bilibili, TapTap, WeGame, Xiaomi and 4399 all work.'}
            >
              {cloud.grant ? (
                <button type="button" className="xs-btn xs-btn--outline xs-btn--sm" onClick={cloud.showDialog}>
                  {zh ? '返回二维码' : 'Back to the code'}
                </button>
              ) : (
                <button type="button" className={`xs-btn xs-btn--sm ${channels.length ? 'xs-btn--outline' : 'xs-btn--primary'}`} disabled={cloud.locked} onClick={() => void cloud.start()}>
                  {cloud.busy ? (zh ? '正在连接…' : 'Connecting…') : cloud.replaceLogin ? (zh ? '重新扫码登录' : 'Scan to sign in again') : zh ? '扫码登录' : 'Scan to sign in'}
                </button>
              )}
            </SettingRow>
          </>
        )}

        {!account && cloud.hasToken && (
          <SettingRow
            title={cloud.replaceLogin ? (zh ? '这台电脑保存着一份已过期的登录' : 'This PC holds an expired sign-in') : zh ? '这台电脑保存着一份登录' : 'This PC holds a saved sign-in'}
            note={
              cloud.replaceLogin
                ? zh
                  ? '重新登录会替换它；如不需要，也可以直接清除。'
                  : 'Signing in again replaces it, or clear it now.'
                : zh
                  ? '暂时无法读取它对应的账号。可以点击上方的“刷新”，或清除后重新登录。'
                  : 'Its account cannot be read right now. Check again, or clear it and sign in afresh.'
            }
          >
            <button type="button" className="xs-btn xs-btn--outline xs-btn--sm" disabled={cloud.busy || cloud.polling} onClick={() => void cloud.logout()}>
              {zh ? '清除此登录' : 'Clear this sign-in'}
            </button>
          </SettingRow>
        )}

        {(account || cloud.canStart) && rememberRow}
        {channels.length > 0 && <QqPairing cloud={cloud} zh={zh} />}
      </div>

      {cloud.unreadable && (
        <p className="xs-acct-notice" data-tone="error" role="alert">
          {zh ? '无法读取这台电脑上的登录设置。' : 'Could not read the sign-in settings on this PC.'}{' '}
          <button type="button" className="xs-look-foot-link xs-acct-inline" onClick={() => void cloud.readPreference()}>
            {zh ? '重新读取' : 'Read again'}
          </button>
        </p>
      )}
      {cloud.notice && !cloud.dialogOpen && (
        <p className="xs-acct-notice" data-tone={cloud.notice.tone} role={cloud.notice.tone === 'error' ? 'alert' : 'status'}>
          {cloud.notice.text}
        </p>
      )}
      {!account && cloud.canStart && (
        <p className="xs-row-note xs-acct-foot">
          {zh
            ? '如果此账号正在游戏中，首次验证会把游戏强制下线一次，重新启动游戏即可；之后的同步不会再导致下线。手机号和验证码仅用于本次登录，不会写入日志。'
            : 'If this account is in game, the first check signs the game out once; reopen it and later syncs will not. Your phone number and code are used only for this sign-in and are not logged.'}
        </p>
      )}
    </section>
  );
}

function RoleForm({ role, seed, onSave, onCancel, zh }: { role: GameAccountRole; seed: RunningGame | null; onSave: (playerId: number, platformId: string, name: string | null) => void; onCancel: () => void; zh: boolean }) {
  const [uid, setUid] = useState(seed ? String(seed.playerId) : '');
  const [platformId, setPlatformId] = useState<string>(seed?.platformId ?? (role === 'USER_SPECTATOR' ? 'TAPTAP' : 'STEAM_CN'));
  const [name, setName] = useState('');
  const [error, setError] = useState('');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const playerId = Number(uid.trim());
    if (!/^\d+$/.test(uid.trim()) || !Number.isSafeInteger(playerId) || playerId <= 0) {
      setError(zh ? 'UID 是游戏内显示的一串纯数字。' : 'The UID is the all-digit number shown in game.');
      return;
    }
    try {
      onSave(playerId, platformId, name.trim() || null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  const platforms: string[] = PC_PLATFORMS.includes(platformId as (typeof PC_PLATFORMS)[number]) ? [...PC_PLATFORMS] : [platformId, ...PC_PLATFORMS];

  return (
    <form className="xs-acct-form" onSubmit={submit}>
      <label>
        <span>{zh ? '游戏内 UID' : 'In-game UID'}</span>
        <input className="xs-input" inputMode="numeric" autoFocus value={uid} onChange={(event) => setUid(event.target.value)} placeholder={zh ? '例如 10086421' : 'e.g. 10086421'} />
      </label>
      <label>
        <span>{zh ? '所在渠道' : 'Platform'}</span>
        <select className="xs-select" value={platformId} onChange={(event) => setPlatformId(event.target.value)}>
          {platforms.map((id) => (
            <option key={id} value={id}>
              {platformText(id, zh)}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span>{zh ? '备注（选填）' : 'Label (optional)'}</span>
        <input className="xs-input" value={name} maxLength={24} onChange={(event) => setName(event.target.value)} placeholder={zh ? '便于自己辨认即可' : 'Anything you will recognise'} />
      </label>
      <div className="xs-acct-form-actions">
        <button type="submit" className="xs-btn xs-btn--primary xs-btn--sm">
          {zh ? `记为${roleText(role, true)}` : `Save as the ${roleText(role, false)}`}
        </button>
        <button type="button" className="xs-btn xs-btn--quiet xs-btn--sm" onClick={onCancel}>
          {zh ? '取消' : 'Never mind'}
        </button>
      </div>
      {error && (
        <p className="xs-acct-notice" data-tone="error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

/** 小号的游戏装在哪。只有不是通过 Steam 启动的平台才需要。 */
function AltGamePath({ binding, zh }: { binding: GameAccountBinding; zh: boolean }) {
  const [path, setPath] = useState(() => readGamePath(binding.platformId));
  const [note, setNote] = useState('');
  const [starting, setStarting] = useState(false);
  useEffect(() => {
    setPath(readGamePath(binding.platformId));
    setNote('');
  }, [binding.platformId]);

  const platform = platformText(binding.platformId, zh);
  const start = async () => {
    saveGamePath(binding.platformId, path);
    setStarting(true);
    setNote('');
    try {
      const result = await api.launchGameUri(undefined, binding.platformId);
      setNote(result?.message || (zh ? `已请求启动 ${platform} 上的游戏。` : `Asked the game on ${platform} to start.`));
    } catch (reason) {
      setNote(zh ? `启动失败：${reason instanceof Error ? reason.message : String(reason)}` : `Could not start: ${reason instanceof Error ? reason.message : String(reason)}`);
    } finally {
      setStarting(false);
    }
  };

  return (
    <SettingRow
      stack
      title={zh ? `小号的游戏安装位置（${platform}）` : `Where the alt’s game is installed (${platform})`}
      note={
        note ||
        (zh
          ? '观战时星枢会按此位置启动小号的游戏。留空则使用星枢自动检测到的位置；Steam 版通过 Steam 启动，无需填写。'
          : 'XingShu starts the alt’s game from here when spectating. Leave it empty to use the detected location; the Steam version starts through Steam.')
      }
    >
      <div className="xs-acct-path">
        <input
          className="xs-input"
          value={path}
          onChange={(event) => setPath(event.target.value)}
          placeholder={zh ? '游戏程序（.exe）的完整位置' : 'Full path to the game .exe'}
          aria-label={zh ? '小号的游戏程序位置' : 'Path to the alt’s game'}
        />
        <button
          type="button"
          className="xs-btn xs-btn--outline xs-btn--sm"
          onClick={() => {
            saveGamePath(binding.platformId, path);
            setNote(zh ? '位置已保存。' : 'Location saved.');
          }}
        >
          {zh ? '保存位置' : 'Save location'}
        </button>
        <button type="button" className="xs-btn xs-btn--outline xs-btn--sm" disabled={starting} onClick={() => void start()}>
          {starting ? (zh ? '正在启动…' : 'Starting…') : zh ? '启动小号的游戏' : 'Start the alt’s game'}
        </button>
      </div>
    </SettingRow>
  );
}

function Roles({ zh }: { zh: boolean }) {
  const roles = useLocalRoles();
  const needsPlugin = useNeedsPlugin();
  const [editing, setEditing] = useState<{ role: GameAccountRole; seed: RunningGame | null } | null>(null);

  const row = (role: GameAccountRole, binding: GameAccountBinding | null) => {
    const live = binding ? roles.running.some((game) => game.playerId === binding.playerId) : false;
    const open = editing?.role === role;
    const title = (
      <span className="xs-acct-who">
        <span className={`xs-tile${binding ? ' xs-tile--on' : ''}`} aria-hidden="true">
          {role === 'MAIN' ? (zh ? '主' : 'M') : zh ? '小' : 'A'}
        </span>
        {role === 'MAIN' ? (zh ? '主账号' : 'Main account') : zh ? '小号' : 'Alt'}
        {binding && <span className="xs-tag xs-tag--plain">{platformText(binding.platformId, zh)}</span>}
        {live && <span className="xs-tag">{zh ? '游戏正在运行' : 'In game now'}</span>}
      </span>
    );
    const note = binding
      ? [`UID ${binding.playerId}`, binding.displayName, seenText(binding.lastSeenAt, zh)].filter(Boolean).join(zh ? '，' : ', ') + (zh ? '。' : '.')
      : role === 'MAIN'
        ? zh
          ? '尚未记录。你平时玩游戏用的账号。'
          : 'Not set. The account you normally play on.'
        : zh
          ? '尚未记录。专门用于观战自己对局的另一个账号，通常登录在另一个渠道。'
          : 'Not set. A second account used only to spectate your own matches, usually on another platform.';
    return (
      <div key={role}>
        <SettingRow title={title} note={note}>
          {!open &&
            (binding ? (
              <>
                <button type="button" className="xs-btn xs-btn--quiet xs-btn--sm" onClick={() => setEditing({ role, seed: null })}>
                  {zh ? '更换账号' : 'Use another'}
                </button>
                <ConfirmButton label={zh ? '移除记录' : 'Forget'} confirmLabel={zh ? '再次点击，移除此记录' : 'Click again to forget'} onConfirm={() => roles.unbind(binding.bindingId)} />
              </>
            ) : (
              <button type="button" className="xs-btn xs-btn--outline xs-btn--sm" onClick={() => setEditing({ role, seed: null })}>
                {zh ? `填写${roleText(role, true)}的 UID` : `Enter the ${roleText(role, false)}’s UID`}
              </button>
            ))}
        </SettingRow>
        {open && (
          <RoleForm
            role={role}
            seed={editing.seed}
            zh={zh}
            onCancel={() => setEditing(null)}
            onSave={(playerId, platformId, name) => {
              roles.bind(role, playerId, platformId, name);
              setEditing(null);
            }}
          />
        )}
      </div>
    );
  };

  return (
    <section aria-labelledby="xs-acct-roles">
      <h2 className="xs-h-section xs-page-section" id="xs-acct-roles">
        {zh ? '观战用的两个账号' : 'The two accounts for spectating'}
      </h2>
      <p className="xs-row-note xs-acct-lead">
        {zh ? (
          <>
            仅在用小号<Link className="xs-look-foot-link" to="/spectator">观战自己的对局</Link>时需要。这里只记录 UID 和渠道，星枢据此区分两个游戏中哪个是主账号、哪个是小号；记录仅保存在这台电脑上，不含密码。
          </>
        ) : (
          <>
            Only needed when an alt <Link className="xs-look-foot-link" to="/spectator">spectates your own match</Link>. Only the UID and platform are kept, so XingShu can tell the two games apart; the record stays on this PC and holds no password.
          </>
        )}
      </p>

      {roles.unassigned.map((game) => (
        <div className="xs-note xs-acct-found" key={game.connectionId}>
          <p>
            {zh
              ? `运行中的游戏登录的是 UID ${game.playerId}（${platformText(game.platformId, true)}），星枢尚不清楚它是你的哪个账号。`
              : `The running game is signed in as UID ${game.playerId} (${platformText(game.platformId, false)}), and XingShu does not know which of your accounts it is.`}
          </p>
          <div className="xs-acct-found-actions">
            <button type="button" className="xs-btn xs-btn--primary xs-btn--sm" onClick={() => roles.bind('MAIN', game.playerId, game.platformId, null)}>
              {zh ? '这是我的主账号' : 'This is my main account'}
            </button>
            <button type="button" className="xs-btn xs-btn--outline xs-btn--sm" onClick={() => roles.bind('USER_SPECTATOR', game.playerId, game.platformId, null)}>
              {zh ? '这是我的小号' : 'This is my alt'}
            </button>
          </div>
        </div>
      ))}

      <div className="xs-rows">
        {row('MAIN', roles.main)}
        {row('USER_SPECTATOR', roles.alt)}
        {roles.alt && <AltGamePath binding={roles.alt} zh={zh} />}
      </div>
      {roles.pendingCount > 0 && roles.unassigned.length === 0 && (
        <p className="xs-row-note xs-acct-foot">
          {zh
            ? '有游戏正在运行，但尚未识别出登录的账号。进入游戏大厅后，这里会出现“这是我的主账号／小号”，点击即可记录。'
            : 'A game is running but its account is not recognised yet. Once it reaches the lobby, a one-click choice appears here.'}
        </p>
      )}
      {roles.pendingCount === 0 && roles.running.length === 0 && (!roles.main || !roles.alt) && (
        <p className="xs-row-note xs-acct-foot">
          {zh
            ? `不想手动填写时，可以启动相应账号的游戏并进入大厅，这里会自动识别，点击即可记录${needsPlugin ? '（需先为那处游戏安装星枢插件）' : ''}。`
            : `To skip typing, open that account’s game to the lobby and it shows up here to pick${needsPlugin ? ' (that game needs the XingShu plugin installed)' : ''}.`}
        </p>
      )}
    </section>
  );
}

/**
 * 游戏账号：星枢认得你的哪个游戏号（登录），以及观战用的主账号和小号（只记在本机）。
 * 工坊、评论用的“星枢账号”是另一回事，在右上角头像里。
 */
export function GameAccountsPage() {
  const { zh } = useLaunch();
  const needsPlugin = useNeedsPlugin();
  const [searchParams] = useSearchParams();
  const cloud = useCloudLogin(zh, searchParams.get('platform'));
  const { account, desktop } = cloud;

  const headline = !desktop
    ? zh
      ? '游戏账号要在星枢启动器里管理。'
      : 'Game accounts are managed in the XingShu launcher.'
    : !cloud.loaded
      ? zh
        ? '正在看星枢认得哪个游戏账号…'
        : 'Checking which game account XingShu knows…'
      : account
        ? null
        : cloud.replaceLogin
          ? zh
            ? '上次的登录过期了，要重新登录一次。'
            : 'The last sign-in expired. Sign in once more.'
          : cloud.hasToken
            ? zh
              ? '这台电脑保存着一份登录，但现在无法读取账号。'
              : 'This PC holds a sign-in, but its account cannot be read right now.'
            : zh
              ? '星枢还不知道你的游戏账号是哪个。'
              : 'XingShu does not know your game account yet.';

  return (
    <div className="xs-page">
      <div className="xs-page-main xs-look-main">
        <header className="xs-look-head">
          <h1 className="xs-h-page">
            {headline ??
              (zh ? (
                <>
                  星枢认得你的游戏账号：
                  <RichGameName text={account!.nick} fallback={account!.uid} />。
                </>
              ) : (
                <>
                  XingShu knows your game account: <RichGameName text={account!.nick} fallback={account!.uid} />.
                </>
              ))}
          </h1>
          {desktop && cloud.loaded && !account && (
            <p className="xs-muted">
              {zh
                ? `登录一次后，星枢即可读取你自己的资料和对战记录，合作对局中队友的手牌也会自动同步${needsPlugin ? '（需先在游戏中安装星枢插件）' : ''}。QQ Bot 使用的也是这份登录。`
                : `Sign in once and XingShu can read your own profile and match history, and teammates’ hands sync in co-op${needsPlugin ? ' (needs the XingShu plugin in the game)' : ''}. The QQ Bot uses this sign-in too.`}
            </p>
          )}
        </header>

        {desktop && <SignIn cloud={cloud} zh={zh} />}
        {desktop && <Roles zh={zh} />}

        <p className="xs-row-note">
          {zh ? (
            <>
              登录后可以查看<Link className="xs-look-foot-link" to="/player/profile">玩家资料</Link>和<Link className="xs-look-foot-link" to="/player/matches">对战记录</Link>。发布模组、评论和收藏使用的是另一个账号，
              <Link className="xs-look-foot-link" to="/platform-account">星枢账号</Link>。
            </>
          ) : (
            <>
              Once signed in, see your <Link className="xs-look-foot-link" to="/player/profile">player profile</Link> and <Link className="xs-look-foot-link" to="/player/matches">match history</Link>. Publishing mods, comments and bookmarks use a separate{' '}
              <Link className="xs-look-foot-link" to="/platform-account">XingShu account</Link>.
            </>
          )}
        </p>
      </div>
      {cloud.dialogOpen && <QrDialog cloud={cloud} zh={zh} />}
    </div>
  );
}
