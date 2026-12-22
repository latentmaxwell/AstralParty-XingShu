import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { RichGameName } from '../../../components/common/RichGameName';
import { PlatformUserAvatar } from '../../../components/platform/PlatformUserAvatar';
import type { CloudAccount } from '../../../pages/account/cloudLoginStatus';
import { QqBotAccessPanel } from '../../../pages/account/QqBotAccessPanel';
import { readNativeIdentity } from '../../../shared/nativeCloudIdentity';
import {
  GAME_BIND_PLATFORMS,
  PLATFORM_AVATAR_SWATCHES,
  bindPlatformGameAccount,
  bindVerifiedPlatformGameAccount,
  bindingChannel,
  changePlatformPassword,
  createPlatformCollection,
  deletePlatformAvatar,
  deletePlatformCollection,
  deleteWorkshopProject,
  fetchMyWorkshopProjects,
  logoutPlatformAccount,
  openCreateProjectModal,
  openPlatformAuthModal,
  platformSessionGeneration,
  refreshPlatformAccount,
  removeSavedPlatformAccount,
  retryPlatformLoginPersistence,
  setPrimaryPlatformGameBinding,
  setRememberLogin,
  switchSavedPlatformAccount,
  unbindPlatformGameAccount,
  updatePlatformProfile,
  uploadPlatformAvatar,
  usePlatformAccount,
  type PlatformGameBinding,
} from '../../../shared/platformAccountClient';
import { profileRequests } from '../../../shared/profileRequests';
import { eligibleForQq } from '../../../shared/qqBotProtocol';
import { isTauriRuntime, openExternalUrl } from '../../../shared/runtime';
import { fetchWorkshopMods, formatModBytes, type WorkshopModItem } from '../../../shared/workshopClient';
import { SettingRow, SwitchRow } from '../controls';
import { useLaunch } from '../launchController';
import { WEB_BASE_URL } from '../useHomeStats';
import { storageIssueText } from './AuthDialog';
import { ConfirmButton, NoteLine, useTask } from './parts';
import './account.css';

type Platform = ReturnType<typeof usePlatformAccount>;
type User = NonNullable<Platform['user']>;

const subscribeSession = (listener: () => void) => profileRequests.subscribePrivate(listener);
const cloudSession = () => profileRequests.privateSession;
const subscribeOwner = (listener: () => void) => profileRequests.subscribeOwner(listener);
const cloudOwner = () => profileRequests.cloudOwner;

/** 旧链接里的 ?tab= 对应到这一页的哪一节。 */
const TAB_SECTION: Record<string, string> = {
  'game-bindings': 'xs-acct-games',
  projects: 'xs-acct-mods',
  collections: 'xs-acct-saved',
  settings: 'xs-acct-signin',
  'edit-profile': 'xs-acct-profile',
};

function Section({ id, title, action, children }: { id: string; title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={id}>
      <div className="xs-look-section-head">
        <h2 className="xs-h-section" id={id}>
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** 这台电脑上存着的星枢账号：切换、忘掉。登没登录都能用。 */
function SavedAccounts({ platform, zh }: { platform: Platform; zh: boolean }) {
  const task = useTask();
  const { savedAccounts, user } = platform;
  if (!savedAccounts.length || (savedAccounts.length === 1 && savedAccounts[0].user.id === user?.id)) return null;

  const change = async (action: () => Promise<boolean | void>, done: string, failed: string) => {
    await task.run(async () => {
      if ((await action()) === false) throw new Error(failed);
    }, done);
  };

  return (
    <>
      {savedAccounts.map((saved) => {
        const current = saved.user.id === user?.id;
        return (
          <SettingRow
            key={saved.user.id}
            title={
              <span className="xs-acct-who">
                <span className="xs-acct-avatar"><PlatformUserAvatar name={saved.user.displayName || saved.user.username} avatarUrl={saved.user.avatarUrl} avatarColor={saved.user.avatarColor} size={32} /></span>
                {saved.user.displayName}
                {current && <span className="xs-tag xs-tag--plain">{zh ? '使用中' : 'In use'}</span>}
              </span>
            }
            note={`@${saved.user.username}`}
          >
            {!current && (
              <>
                <button
                  type="button"
                  className="xs-btn xs-btn--outline xs-btn--sm"
                  disabled={task.busy}
                  onClick={() => void change(() => switchSavedPlatformAccount(saved.user.id), zh ? '已切换到此账号。' : 'Switched to this account.', zh ? '切换失败，此账号需要重新登录。' : 'Could not switch; sign in to that account again.')}
                >
                  {zh ? '切换到此账号' : 'Switch to this account'}
                </button>
                <ConfirmButton
                  label={zh ? '移除' : 'Forget'}
                  confirmLabel={zh ? '再次点击，移除此登录' : 'Click again to forget'}
                  disabled={task.busy}
                  onConfirm={() => void change(() => removeSavedPlatformAccount(saved.user.id), zh ? '这台电脑不再保存此账号的登录。' : 'This PC no longer holds that sign-in.', zh ? '移除失败，请重试。' : 'Could not remove it; try again.')}
                />
              </>
            )}
          </SettingRow>
        );
      })}
      <NoteLine note={task.note} />
    </>
  );
}

function SignedOut({ platform, zh }: { platform: Platform; zh: boolean }) {
  const recovering = !platform.loaded;
  const failed = platform.recoveryPending;
  return (
    <div className="xs-page">
      <div className="xs-page-main xs-look-main">
        <header className="xs-look-head">
          <h1 className="xs-h-page">
            {recovering ? (zh ? '正在看你登录了没有…' : 'Checking whether you are signed in…') : failed ? (zh ? '登录没能恢复。' : 'Your sign-in could not be restored.') : zh ? '还没登录星枢账号。' : 'You are not signed in to XingShu.'}
          </h1>
          {!recovering && (
            <p className="xs-muted">
              {failed
                ? zh
                  ? '可能是网络未连接。请重试；如果仍然失败，可退出此次登录后重新登录。'
                  : 'The network may be down. Try again, or sign out of this session and sign in afresh.'
                : zh
                  ? '星枢账号用于发布模组、评论和收藏，启动器和网页通用。不登录也可以安装模组和玩游戏。'
                  : 'A XingShu account is for publishing mods, comments and bookmarks, shared with the website. Installing mods and playing work without one.'}
            </p>
          )}
          {!recovering && (
            <div className="xs-acct-found-actions">
              {failed ? (
                <>
                  <button type="button" className="xs-btn xs-btn--primary" onClick={() => void refreshPlatformAccount()}>
                    {zh ? '重试' : 'Try again'}
                  </button>
                  <button type="button" className="xs-btn xs-btn--outline" onClick={() => void logoutPlatformAccount()}>
                    {zh ? '退出此次登录' : 'Sign out of this session'}
                  </button>
                </>
              ) : (
                <>
                  <button type="button" className="xs-btn xs-btn--primary" onClick={() => openPlatformAuthModal('login')}>
                    {zh ? '登录' : 'Sign in'}
                  </button>
                  <button type="button" className="xs-btn xs-btn--outline" onClick={() => openPlatformAuthModal('register')}>
                    {zh ? '注册新账号' : 'Create an account'}
                  </button>
                </>
              )}
            </div>
          )}
        </header>
        {!recovering && platform.savedAccounts.length > 0 && (
          <Section id="xs-acct-saved-logins" title={zh ? '这台电脑上保存的账号' : 'Accounts saved on this PC'}>
            <div className="xs-rows">
              <SavedAccounts platform={platform} zh={zh} />
            </div>
          </Section>
        )}
        <p className="xs-row-note">
          {zh ? (
            <>
              查看自己的战绩、让星枢识别你的游戏账号，需要使用另一个登录：<Link className="xs-look-foot-link" to="/player/accounts">游戏账号</Link>。
            </>
          ) : (
            <>
              Your own match history and letting XingShu recognise your game account use a different sign-in: <Link className="xs-look-foot-link" to="/player/accounts">game accounts</Link>.
            </>
          )}
        </p>
      </div>
    </div>
  );
}

/** 绑在星枢账号上的游戏号：别人在你的主页和模组页上看到的就是这些。 */
function Games({ platform, zh }: { platform: Platform; zh: boolean }) {
  const { user, gameBindings } = platform;
  const task = useTask();
  const session = useSyncExternalStore(subscribeSession, cloudSession, cloudSession);
  const owner = useSyncExternalStore(subscribeOwner, cloudOwner, cloudOwner);
  const [candidate, setCandidate] = useState<{ account: CloudAccount; session: number }>();
  const [chosenChannel, setChosenChannel] = useState('');
  const [adding, setAdding] = useState(false);
  const [platformId, setPlatformId] = useState('STEAM_CN');
  const [uid, setUid] = useState('');
  const [nick, setNick] = useState('');

  // 已经在“游戏账号”页登录的那个游戏号。只有它能给绑定带上“已核验”。
  useEffect(() => {
    setCandidate(undefined);
    setChosenChannel('');
    if (!user || !isTauriRuntime()) return;
    const controller = new AbortController();
    void readNativeIdentity(controller.signal)
      .then((value) => {
        if (controller.signal.aborted || session !== cloudSession()) return;
        const id = value?.uid == null ? '' : String(value.uid);
        if (value && id) setCandidate({ account: { ...value, uid: id }, session });
      })
      .catch(() => {});
    return () => controller.abort();
  }, [user?.id, session]);

  const signedInGame = candidate?.session === session && candidate.account.uid === owner ? candidate.account : null;
  const detectedChannel = bindingChannel(signedInGame?.platform);
  const channel = detectedChannel ?? bindingChannel(chosenChannel);
  const stillCurrent = () => !!signedInGame && session === cloudSession() && signedInGame.uid === profileRequests.cloudOwner;
  const alreadyBound = !!signedInGame && gameBindings.some((binding) => binding.gameUid === signedInGame.uid);

  const bindSignedIn = () => {
    if (!signedInGame || !channel || !stillCurrent()) return;
    void task.run(
      () => bindVerifiedPlatformGameAccount({ gameUid: signedInGame.uid, gameNick: signedInGame.nick || '', platform: channel.id }),
      zh ? `UID ${signedInGame.uid} 已绑定，并已核验为你的账号。` : `UID ${signedInGame.uid} is linked and verified as yours.`,
    );
  };

  const verify = (binding: PlatformGameBinding) => {
    if (!signedInGame || signedInGame.uid !== binding.gameUid || !stillCurrent()) return;
    void task.run(
      () => bindVerifiedPlatformGameAccount({ gameUid: binding.gameUid, gameNick: binding.gameNick || signedInGame.nick || '', platform: binding.platform, setPrimary: binding.isPrimary }),
      zh ? `UID ${binding.gameUid} 已核验。` : `UID ${binding.gameUid} is verified.`,
    );
  };

  const add = async (event: FormEvent) => {
    event.preventDefault();
    const done = await task.run(() => bindPlatformGameAccount({ gameUid: uid.trim(), gameNick: nick.trim(), platform: platformId }), zh ? '游戏账号已绑定。' : 'Game account linked.');
    if (done) {
      setUid('');
      setNick('');
      setAdding(false);
    }
  };

  return (
    <Section
      id="xs-acct-games"
      title={zh ? '已绑定的游戏账号' : 'Game accounts linked to this account'}
      action={
        !adding && (
          <button type="button" className="xs-btn xs-btn--quiet xs-btn--sm" onClick={() => setAdding(true)}>
            {zh ? '手动添加' : 'Add one by hand'}
          </button>
        )
      }
    >
      {signedInGame && !alreadyBound && (
        <div className="xs-note xs-acct-found">
          <p>
            {zh ? (
              <>
                你已登录游戏账号 <RichGameName text={signedInGame.nick} fallback={signedInGame.uid} />（UID {signedInGame.uid}），它尚未绑定到此星枢账号。
              </>
            ) : (
              <>
                You are signed in as game account <RichGameName text={signedInGame.nick} fallback={signedInGame.uid} /> (UID {signedInGame.uid}), which is not linked to this XingShu account yet.
              </>
            )}
          </p>
          <div className="xs-acct-found-actions">
            {!detectedChannel && (
              <select className="xs-select" aria-label={zh ? '此账号所在的渠道' : 'Which platform this account plays on'} value={chosenChannel} onChange={(event) => setChosenChannel(event.target.value)}>
                <option value="">{zh ? '请先选择所在渠道' : 'Pick its platform first'}</option>
                {GAME_BIND_PLATFORMS.map((item) => (
                  <option key={item.id} value={item.id}>
                    {zh ? item.labelZh : item.labelEn}
                  </option>
                ))}
              </select>
            )}
            <button type="button" className="xs-btn xs-btn--primary xs-btn--sm" disabled={task.busy || !channel} onClick={bindSignedIn}>
              {task.busy ? (zh ? '正在绑定…' : 'Linking…') : zh ? '绑定此账号' : 'Link it'}
            </button>
          </div>
        </div>
      )}

      {gameBindings.length === 0 ? (
        <p className="xs-look-empty">
          {zh ? '尚未绑定游戏账号。绑定后，它会显示在你的公开主页和你发布的模组旁。' : 'No game account is linked yet. Once linked, it shows on your page and next to your mods.'}
        </p>
      ) : (
        <div className="xs-rows">
          {gameBindings.map((binding) => (
            <div key={binding.id}>
              <SettingRow
                title={
                  <span className="xs-acct-who">
                    <RichGameName text={binding.gameNick} fallback={`UID ${binding.gameUid}`} />
                    {binding.isPrimary && <span className="xs-tag xs-tag--plain">{zh ? '主账号' : 'Primary'}</span>}
                    <span className="xs-tag xs-tag--plain">{binding.verified ? (zh ? '已核验' : 'Verified') : zh ? '未核验' : 'Unverified'}</span>
                  </span>
                }
                note={`${binding.platformLabel}${zh ? '，' : ', '}UID ${binding.gameUid}`}
              >
                {!binding.verified && signedInGame?.uid === binding.gameUid && (
                  <button type="button" className="xs-btn xs-btn--outline xs-btn--sm" disabled={task.busy} onClick={() => verify(binding)}>
                    {zh ? '核验为本人' : 'Verify it is mine'}
                  </button>
                )}
                {!binding.isPrimary && (
                  <button type="button" className="xs-btn xs-btn--quiet xs-btn--sm" disabled={task.busy} onClick={() => void task.run(() => setPrimaryPlatformGameBinding(binding.id), zh ? '已设为主账号。' : 'Primary account changed.')}>
                    {zh ? '设为主账号' : 'Make primary'}
                  </button>
                )}
                <ConfirmButton
                  label={zh ? '解绑' : 'Unlink'}
                  confirmLabel={zh ? '再次点击，解绑此账号' : 'Click again to unlink'}
                  disabled={task.busy}
                  onConfirm={() => void task.run(() => unbindPlatformGameAccount(binding.id), zh ? '已解绑。' : 'Unlinked.')}
                />
              </SettingRow>
              {eligibleForQq(binding) && (
                <div className="xs-acct-qqbot">
                  <QqBotAccessPanel
                    binding={binding}
                    isZh={zh}
                    key={JSON.stringify([binding.id, binding.gameUid, binding.platform])}
                    botAccount={
                      signedInGame?.uid === binding.gameUid &&
                      (detectedChannel ? detectedChannel.id === bindingChannel(binding.platform)?.id : !signedInGame.platform || signedInGame.platform === 'PHONE_CN')
                        ? signedInGame
                        : null
                    }
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {adding && (
        <form className="xs-acct-form xs-acct-form--flush" onSubmit={(event) => void add(event)}>
          <label>
            <span>{zh ? '所在渠道' : 'Platform'}</span>
            <select className="xs-select" value={platformId} onChange={(event) => setPlatformId(event.target.value)}>
              {GAME_BIND_PLATFORMS.map((item) => (
                <option key={item.id} value={item.id}>
                  {zh ? item.labelZh : item.labelEn}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>{zh ? '游戏内 UID' : 'In-game UID'}</span>
            <input className="xs-input" required inputMode="numeric" autoFocus value={uid} onChange={(event) => setUid(event.target.value)} placeholder={zh ? '例如 10086421' : 'e.g. 10086421'} />
          </label>
          <label>
            <span>{zh ? '昵称（留空则自动查询）' : 'Nickname (looked up if empty)'}</span>
            <input className="xs-input" value={nick} onChange={(event) => setNick(event.target.value)} />
          </label>
          <div className="xs-acct-form-actions">
            <button type="submit" className="xs-btn xs-btn--primary xs-btn--sm" disabled={task.busy}>
              {task.busy ? (zh ? '正在绑定…' : 'Linking…') : zh ? '绑定此游戏账号' : 'Link this game account'}
            </button>
            <button type="button" className="xs-btn xs-btn--quiet xs-btn--sm" onClick={() => setAdding(false)}>
              {zh ? '取消' : 'Never mind'}
            </button>
          </div>
        </form>
      )}
      <NoteLine note={task.note} />
      {!signedInGame && (
        <p className="xs-row-note xs-acct-foot">
          {zh ? (
            <>
              手动添加的账号显示为“未核验”。如需核验，请先在<Link className="xs-look-foot-link" to="/player/accounts">游戏账号</Link>页登录同一个账号，再回到这里。
            </>
          ) : (
            <>
              Accounts added by hand stay unverified. To verify one, sign in to it on the <Link className="xs-look-foot-link" to="/player/accounts">game accounts</Link> page, then come back.
            </>
          )}
        </p>
      )}
    </Section>
  );
}

/** 管理员能改的别人的模组可能有几十个，先只列这么多。 */
const MANAGED_PREVIEW = 5;

function Mods({ user, zh }: { user: User; zh: boolean }) {
  const task = useTask();
  // undefined 正在读，null 读失败
  const [mods, setMods] = useState<WorkshopModItem[] | null>();
  const [allManaged, setAllManaged] = useState(false);
  const loading = useRef(false);
  const load = useCallback(async () => {
    if (loading.current) return;
    loading.current = true;
    try {
      setMods(await fetchMyWorkshopProjects());
    } catch {
      setMods(null);
    } finally {
      loading.current = false;
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load, user.id]);

  const visibility = (mod: WorkshopModItem) => (mod.visibility === 'private' ? (zh ? '仅自己可见' : 'Private') : mod.visibility === 'unlisted' ? (zh ? '仅链接可见' : 'Unlisted') : zh ? '公开' : 'Public');

  // 管理员从服务器拿到的这份清单里，除了自己发的，还有官方自带的和别人发的（管理员都能改）。
  // 这些不是“我发的”，要分开放，不然看着像全是自己的。
  const isMine = (mod: WorkshopModItem) => {
    if (mod.isOfficialSeed || mod.isSeed) return false;
    if (mod.ownerUserId) return mod.ownerUserId === user.id;
    if (mod.ownerUsername) return mod.ownerUsername.trim().toLowerCase() === user.username.trim().toLowerCase();
    return true;
  };
  const mine = (mods ?? []).filter(isMine);
  const managed = (mods ?? []).filter((mod) => !isMine(mod));
  const shownManaged = allManaged ? managed : managed.slice(0, MANAGED_PREVIEW);

  const row = (mod: WorkshopModItem, own: boolean) => {
    const to = `/mod/${encodeURIComponent(mod.slug || mod.id)}`;
    const from = own ? '' : mod.isOfficialSeed || mod.isSeed ? (zh ? '星枢官方内置' : 'Built in by XingShu') : mod.author ? (zh ? `${mod.author} 发布` : `By ${mod.author}`) : '';
    return (
      <SettingRow
        key={mod.id}
        title={
          <span className="xs-acct-who">
            <span className="xs-tile" aria-hidden="true">
              {Array.from(mod.name)[0] ?? '?'}
            </span>
            <Link to={to}>{mod.name}</Link>
            <span className="xs-tag xs-tag--plain">{mod.status === 'approved' ? (zh ? '已上架' : 'Published') : zh ? '草稿' : 'Draft'}</span>
            <span className="xs-tag xs-tag--plain">{visibility(mod)}</span>
          </span>
        }
        note={[from, mod.categoryLabel, `v${mod.version || '1.0.0'}`, formatModBytes(mod.sizeBytes)].filter(Boolean).join(zh ? '，' : ', ')}
      >
        <button type="button" className="xs-btn xs-btn--quiet xs-btn--sm" onClick={() => void openExternalUrl(`${WEB_BASE_URL}${to}?tab=settings`)}>
          {zh ? '在网页上编辑' : 'Edit on the web'}
        </button>
        {!mod.isSeed && (
          <ConfirmButton
            label={zh ? '删除' : 'Delete'}
            confirmLabel={zh ? '再次点击，删除后无法恢复' : 'Click again; this cannot be undone'}
            disabled={task.busy}
            onConfirm={() =>
              void task.run(async () => {
                await deleteWorkshopProject(mod.id);
                await load();
              }, zh ? `已删除“${mod.name}”。` : `Deleted “${mod.name}”.`)
            }
          />
        )}
      </SettingRow>
    );
  };

  return (
    <>
      <Section
        id="xs-acct-mods"
        title={zh ? '我发布的模组' : 'Mods I published'}
        action={
          <button type="button" className="xs-btn xs-btn--outline xs-btn--sm" onClick={openCreateProjectModal}>
            {zh ? '发布新模组' : 'Publish a new mod'}
          </button>
        }
      >
        {mods === undefined ? (
          <p className="xs-look-empty" role="status">
            {zh ? '正在读取你发布的模组…' : 'Loading your mods…'}
          </p>
        ) : mods === null ? (
          <p className="xs-look-empty">
            {zh ? '未能读取你发布的模组。' : 'Could not load your mods.'}{' '}
            <button type="button" className="xs-look-foot-link xs-acct-inline" onClick={() => void load()}>
              {zh ? '重新读取' : 'Load again'}
            </button>
          </p>
        ) : mine.length === 0 ? (
          <p className="xs-look-empty">{zh ? '尚未发布过模组。点击右上角“发布新模组”开始。' : 'Nothing published yet. Use “Publish a new mod” to start.'}</p>
        ) : (
          <div className="xs-rows">{mine.map((mod) => row(mod, true))}</div>
        )}
        {managed.length === 0 && <NoteLine note={task.note} />}
      </Section>

      {managed.length > 0 && (
        <Section id="xs-acct-managed" title={zh ? `非你发布但可编辑的模组（${managed.length} 个）` : `Not yours, but you can edit them (${managed.length})`}>
          <p className="xs-look-note">
            {zh
              ? '你登录的是管理员账号，因此也可以编辑和下架星枢官方内置的模组及他人发布的模组。这些模组不计入你的名下。'
              : 'This is an administrator account, so you can also edit or take down built-in mods and mods published by others. They are not listed under your name.'}
          </p>
          <div className="xs-rows">{shownManaged.map((mod) => row(mod, false))}</div>
          {managed.length > MANAGED_PREVIEW && (
            <button type="button" className="xs-link xs-acct-more" onClick={() => setAllManaged((value) => !value)}>
              {allManaged ? (zh ? '收起' : 'Show fewer') : zh ? `查看全部 ${managed.length} 个` : `Show all ${managed.length}`}
            </button>
          )}
          <NoteLine note={task.note} />
        </Section>
      )}
    </>
  );
}

function Saved({ platform, zh }: { platform: Platform; zh: boolean }) {
  const { follows, bookmarks, collections } = platform;
  const task = useTask();
  const [catalog, setCatalog] = useState<WorkshopModItem[]>([]);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const ids = Array.from(new Set([...follows, ...bookmarks]));

  useEffect(() => {
    if (!ids.length) return;
    let active = true;
    fetchWorkshopMods('all', '')
      .then((result) => {
        if (active) setCatalog(result.items || []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
    // 只在数量变化时重读目录
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids.length]);

  const byId = new Map(catalog.map((mod) => [mod.id, mod]));

  const create = async (event: FormEvent) => {
    event.preventDefault();
    const done = await task.run(() => createPlatformCollection({ name: name.trim(), description: description.trim() }), zh ? '收藏夹已创建。' : 'Collection created.');
    if (done) {
      setName('');
      setDescription('');
      setCreating(false);
    }
  };

  return (
    <Section
      id="xs-acct-saved"
      title={zh ? '关注和收藏' : 'Following and bookmarks'}
      action={
        !creating && (
          <button type="button" className="xs-btn xs-btn--quiet xs-btn--sm" onClick={() => setCreating(true)}>
            {zh ? '新建收藏夹' : 'New collection'}
          </button>
        )
      }
    >
      {ids.length === 0 && collections.length === 0 ? (
        <p className="xs-look-empty">
          {zh ? (
            <>
              尚未关注或收藏模组。在<Link className="xs-look-foot-link" to="/extensions/launcher">模组</Link>页打开任意模组，点击“在浏览器中打开此模组”，即可在网页上关注和收藏。
            </>
          ) : (
            <>
              Nothing followed or bookmarked yet. Open any mod on the <Link className="xs-look-foot-link" to="/extensions/launcher">Mods</Link> page and choose “open this mod in the browser” to follow or bookmark it on the web.
            </>
          )}
        </p>
      ) : (
        <div className="xs-rows">
          {ids.map((id) => {
            const mod = byId.get(id);
            return (
              <SettingRow
                key={id}
                title={
                  <span className="xs-acct-who">
                    <Link to={`/mod/${encodeURIComponent(mod?.slug || id)}`}>{mod?.name || id}</Link>
                    {follows.includes(id) && <span className="xs-tag xs-tag--plain">{zh ? '已关注' : 'Following'}</span>}
                    {bookmarks.includes(id) && <span className="xs-tag xs-tag--plain">{zh ? '已收藏' : 'Bookmarked'}</span>}
                  </span>
                }
                note={mod?.description}
              />
            );
          })}
          {collections.map((collection) => (
            <SettingRow
              key={collection.id}
              title={
                <span className="xs-acct-who">
                  {collection.name}
                  <span className="xs-tag xs-tag--plain">{zh ? `收藏夹，${collection.modIds.length} 个模组` : `Collection, ${collection.modIds.length} mods`}</span>
                </span>
              }
              note={collection.description}
            >
              <ConfirmButton
                label={zh ? '删除' : 'Delete'}
                confirmLabel={zh ? '再次点击，删除此收藏夹' : 'Click again to delete'}
                disabled={task.busy}
                onConfirm={() => void task.run(() => deletePlatformCollection(collection.id), zh ? '收藏夹已删除。' : 'Collection deleted.')}
              />
            </SettingRow>
          ))}
        </div>
      )}
      {creating && (
        <form className="xs-acct-form xs-acct-form--flush" onSubmit={(event) => void create(event)}>
          <label>
            <span>{zh ? '收藏夹名称' : 'Collection name'}</span>
            <input className="xs-input" required autoFocus maxLength={40} value={name} onChange={(event) => setName(event.target.value)} placeholder={zh ? '例如：开黑必备' : 'e.g. Party essentials'} />
          </label>
          <label>
            <span>{zh ? '一句话说明（选填）' : 'One-line description (optional)'}</span>
            <input className="xs-input" maxLength={120} value={description} onChange={(event) => setDescription(event.target.value)} />
          </label>
          <div className="xs-acct-form-actions">
            <button type="submit" className="xs-btn xs-btn--primary xs-btn--sm" disabled={task.busy}>
              {task.busy ? (zh ? '正在创建…' : 'Creating…') : zh ? '创建收藏夹' : 'Create the collection'}
            </button>
            <button type="button" className="xs-btn xs-btn--quiet xs-btn--sm" onClick={() => setCreating(false)}>
              {zh ? '取消' : 'Never mind'}
            </button>
          </div>
        </form>
      )}
      <NoteLine note={task.note} />
    </Section>
  );
}

function Profile({ user, zh }: { user: User; zh: boolean }) {
  const task = useTask();
  const [displayName, setDisplayName] = useState(user.displayName);
  const [email, setEmail] = useState(user.email || '');
  const [bio, setBio] = useState(user.bio || '');
  const [color, setColor] = useState(user.avatarColor || PLATFORM_AVATAR_SWATCHES[0]);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDisplayName(user.displayName);
    setEmail(user.email || '');
    setBio(user.bio || '');
    setColor(user.avatarColor || PLATFORM_AVATAR_SWATCHES[0]);
  }, [user]);

  const save = (event: FormEvent) => {
    event.preventDefault();
    void task.run(() => updatePlatformProfile({ displayName: displayName.trim(), email: email.trim(), bio: bio.trim(), avatarColor: color }), zh ? '资料已保存。' : 'Profile saved.');
  };

  return (
    <Section id="xs-acct-profile" title={zh ? '他人可见的资料' : 'What others see'}>
      <div className="xs-rows">
        <SettingRow
          title={
            <span className="xs-acct-who">
              <span className="xs-acct-avatar"><PlatformUserAvatar name={user.displayName || user.username} avatarUrl={user.avatarUrl} avatarColor={color} size={40} /></span>
              {zh ? '头像' : 'Avatar'}
            </span>
          }
          note={zh ? 'PNG、JPG 或 WebP，不超过 2 MB。未上传图片时使用名称的第一个字。' : 'PNG, JPG or WebP up to 2 MB. Without a picture, the first letter of your name is used.'}
        >
          <input
            ref={file}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            hidden
            onChange={(event) => {
              const picked = event.target.files?.[0];
              event.target.value = '';
              if (picked) void task.run(() => uploadPlatformAvatar(picked), zh ? '头像已更新。' : 'Avatar updated.');
            }}
          />
          <button type="button" className="xs-btn xs-btn--outline xs-btn--sm" disabled={task.busy} onClick={() => file.current?.click()}>
            {zh ? '选择图片' : 'Choose a picture'}
          </button>
          {user.avatarUrl && (
            <button type="button" className="xs-btn xs-btn--quiet xs-btn--sm" disabled={task.busy} onClick={() => void task.run(() => deletePlatformAvatar(), zh ? '头像已恢复为名称的第一个字。' : 'Avatar reset to your initial.')}>
              {zh ? '移除图片' : 'Remove the picture'}
            </button>
          )}
        </SettingRow>
      </div>
      <form className="xs-acct-form xs-acct-form--flush xs-acct-form--two" onSubmit={save}>
        <label>
          <span>{zh ? '显示名称' : 'Display name'}</span>
          <input className="xs-input" required maxLength={32} value={displayName} onChange={(event) => setDisplayName(event.target.value)} />
        </label>
        <label>
          <span>{zh ? '邮箱' : 'Email'}</span>
          <input className="xs-input" type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
        </label>
        <label className="xs-acct-wide">
          <span>{zh ? '自我介绍' : 'About you'}</span>
          <textarea className="xs-input xs-acct-text" rows={3} maxLength={300} value={bio} onChange={(event) => setBio(event.target.value)} />
        </label>
        <div className="xs-acct-wide">
          <span className="xs-acct-label">{zh ? '未上传头像时的底色' : 'Avatar colour when there is no picture'}</span>
          <div className="xs-acct-swatches" role="group" aria-label={zh ? '头像底色' : 'Avatar colour'}>
            {PLATFORM_AVATAR_SWATCHES.map((hex) => (
              <button key={hex} type="button" className="xs-acct-swatch" aria-pressed={color === hex} aria-label={hex} style={{ background: hex }} onClick={() => setColor(hex)} />
            ))}
          </div>
        </div>
        <div className="xs-acct-form-actions">
          <button type="submit" className="xs-btn xs-btn--primary xs-btn--sm" disabled={task.busy}>
            {task.busy ? (zh ? '正在保存…' : 'Saving…') : zh ? '保存资料' : 'Save profile'}
          </button>
        </div>
      </form>
      <NoteLine note={task.note} />
    </Section>
  );
}

function SignInAndPassword({ platform, zh }: { platform: Platform; zh: boolean }) {
  const task = useTask();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [changing, setChanging] = useState(false);

  const changePassword = async (event: FormEvent) => {
    event.preventDefault();
    const done = await task.run(() => changePlatformPassword(current, next), zh ? '密码已修改。' : 'Password changed.');
    if (done) {
      setCurrent('');
      setNext('');
      setChanging(false);
    }
  };

  return (
    <Section id="xs-acct-signin" title={zh ? '登录和密码' : 'Sign-in and password'}>
      <div className="xs-rows">
        <SwitchRow
          title={zh ? '在这台电脑上记住登录' : 'Remember the sign-in on this PC'}
          note={
            platform.rememberLogin
              ? zh
                ? '下次打开星枢时无需再次登录。关闭后只影响此账号，不影响这台电脑上保存的其他账号。'
                : 'No need to sign in next time. Turning it off affects only this account, not others saved here.'
              : zh
                ? '仅在本次打开星枢期间有效。'
                : 'Lasts only until XingShu quits.'
          }
          checked={platform.rememberLogin}
          disabled={task.busy}
          onChange={(value) =>
            void task.run(
              () => setRememberLogin(value),
              value ? (zh ? '已保存此账号的登录。' : 'This sign-in is saved.') : zh ? '这台电脑不再保存此账号的登录，本次仍可正常使用。' : 'This PC no longer saves that sign-in; this session keeps working.',
            )
          }
        />
        <SavedAccounts platform={platform} zh={zh} />
        <SettingRow title={zh ? '密码' : 'Password'} note={zh ? '修改后，此账号在其他地方需要重新登录。' : 'After changing it, this account must sign in again elsewhere.'}>
          {!changing && (
            <button type="button" className="xs-btn xs-btn--outline xs-btn--sm" onClick={() => setChanging(true)}>
              {zh ? '修改密码' : 'Change password'}
            </button>
          )}
        </SettingRow>
      </div>
      {changing && (
        <form className="xs-acct-form xs-acct-form--flush" onSubmit={(event) => void changePassword(event)}>
          <label>
            <span>{zh ? '当前密码' : 'Current password'}</span>
            <input className="xs-input" type="password" required autoFocus autoComplete="current-password" value={current} onChange={(event) => setCurrent(event.target.value)} />
          </label>
          <label>
            <span>{zh ? '新密码（至少 8 位）' : 'New password (8+ characters)'}</span>
            <input className="xs-input" type="password" required minLength={8} maxLength={128} autoComplete="new-password" value={next} onChange={(event) => setNext(event.target.value)} />
          </label>
          <div className="xs-acct-form-actions">
            <button type="submit" className="xs-btn xs-btn--primary xs-btn--sm" disabled={task.busy}>
              {task.busy ? (zh ? '正在保存…' : 'Saving…') : zh ? '保存新密码' : 'Set the new password'}
            </button>
            <button type="button" className="xs-btn xs-btn--quiet xs-btn--sm" onClick={() => setChanging(false)}>
              {zh ? '取消' : 'Never mind'}
            </button>
          </div>
        </form>
      )}
      {platform.persistenceIssue && (
        <p className="xs-acct-notice" data-tone="error" role="alert">
          {storageIssueText(platform.persistenceIssue, zh, true)}{' '}
          {platform.persistenceIssue !== 'read' && (
            <button
              type="button"
              className="xs-look-foot-link xs-acct-inline"
              disabled={task.busy}
              onClick={() => void task.run(() => retryPlatformLoginPersistence(), zh ? '重试成功。' : 'That worked.')}
            >
              {zh ? '重试' : 'Try again'}
            </button>
          )}
        </p>
      )}
      <NoteLine note={task.note} />
    </Section>
  );
}

function SignedIn({ platform, user, zh }: { platform: Platform; user: User; zh: boolean }) {
  const [searchParams] = useSearchParams();
  const tab = searchParams.get('tab') ?? '';
  useEffect(() => {
    const id = TAB_SECTION[tab];
    if (id) document.getElementById(id)?.scrollIntoView({ block: 'start' });
  }, [tab]);

  const primary = platform.gameBindings.find((binding) => binding.isPrimary) ?? platform.gameBindings[0];
  const authorKey = String(user.uid > 0 ? user.uid : user.username);

  return (
    <div className="xs-page">
      <div className="xs-page-main xs-look-main">
        <header className="xs-look-head">
          <h1 className="xs-h-page">{zh ? `你登录的是 ${user.displayName}。` : `You are signed in as ${user.displayName}.`}</h1>
          <p className="xs-muted">
            @{user.username}
            {user.uid > 0 && (zh ? `，星枢 UID ${user.uid}` : `, XingShu UID ${user.uid}`)}
            {primary && (zh ? `，主账号是 ${primary.platformLabel} 上的 UID ${primary.gameUid}` : `, primary game account UID ${primary.gameUid} on ${primary.platformLabel}`)}
            {zh ? '。' : '.'}
            {user.bio?.trim() ? ` ${user.bio.trim()}` : ''}
          </p>
          <div className="xs-acct-found-actions">
            <Link className="xs-btn xs-btn--outline xs-btn--sm" to={`/author/${encodeURIComponent(authorKey)}`}>
              {zh ? '查看我的公开主页' : 'See my public page'}
            </Link>
            <button type="button" className="xs-btn xs-btn--quiet xs-btn--sm" onClick={() => void logoutPlatformAccount()}>
              {zh ? '退出登录' : 'Sign out'}
            </button>
          </div>
        </header>

        <Games platform={platform} zh={zh} />
        <Mods user={user} zh={zh} />
        <Saved platform={platform} zh={zh} />
        <Profile user={user} zh={zh} />
        <SignInAndPassword platform={platform} zh={zh} />
      </div>
    </div>
  );
}

/**
 * 星枢账号：发模组、评论、收藏用的那个账号。一页分五节，不分标签页。
 * 让星枢认得游戏号的登录在“游戏账号”页（GameAccountsPage）。
 */
export function AccountPage() {
  const { zh } = useLaunch();
  const platform = usePlatformAccount();
  const { user } = platform;
  // 换账号时整页重来，上一个账号没做完的请求不会落到新账号上。
  const key = platformSessionGeneration() + ':' + (user?.id ?? '');
  if (!user || !platform.token) return <SignedOut key={key} platform={platform} zh={zh} />;
  return <SignedIn key={key} platform={platform} user={user} zh={zh} />;
}
