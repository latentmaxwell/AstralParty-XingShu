import { useEffect, useState, type ReactNode } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { useTranslation } from '../../i18n';
import { errorMessage } from '../../pages/launcher/launcherModel';
import { broadcastLauncherBgImage, useLauncherAppearance, useLauncherTheme } from '../../pages/launcher/launcherTheme';
import { RESTART_SECONDS, type AppUpdatePhase } from '../../shared/appUpdateCore';
import { appUpdateStore, useAppUpdateState } from '../../shared/appUpdateStore';
import { useCloseBehavior, type CloseBehaviorMode } from '../../shared/closeBehavior';
import { PROJECT_SOURCE, PROJECT_SOURCE_LABEL } from '../../shared/projectSource';
import { isLauncherPreview, isTauriRuntime, openExternalUrl } from '../../shared/runtime';
import { useScheme, type SchemePreference } from '../scheme';
import { Choice, Range, SettingRow, SwitchRow, formatBytes } from './controls';
import { useLaunch } from './launchController';

/**
 * 设置：只放“星枢启动器自己”的事——长什么样、关窗口时怎么办、怎么更新、游戏在哪、占了多少空间。
 * 改游戏里的样子去“游戏外观”，查问题去“工具与记录”。
 */

type CacheCategory = { key: string; label: string; bytes: number; files: number };
type CacheSummary = { totalBytes: number; totalFiles: number; categories: CacheCategory[] };
type CacheCleanupResult = {
  freedBytes: number;
  removedFiles: number;
  skippedLockedFiles: number;
  remainingBytes: number;
  remainingFiles: number;
  categories: CacheCategory[];
};
type Notice = { text: string; bad?: boolean } | null;

const mb = (bytes: number) => (bytes / 1048576).toFixed(1);

export function SettingsPage() {
  const { zh } = useLaunch();
  return (
    <div className="xs-page">
      <div className="xs-page-main xs-set">
        <h1 className="xs-h-page">{zh ? '设置' : 'Settings'}</h1>
        <LookSection zh={zh} />
        <CloseSection zh={zh} />
        {!isLauncherPreview && <UpdateSection zh={zh} />}
        <GameSection zh={zh} />
        <StorageSection zh={zh} />
        <AboutSection zh={zh} />
      </div>
    </div>
  );
}

/* -- 启动器的样子 ------------------------------------------------------------ */

function LookSection({ zh }: { zh: boolean }) {
  const { locale, setLocale } = useTranslation();
  const { preference, setPreference } = useScheme();
  const { startupAnimEnabled, setStartupAnimEnabled, replayStartup } = useLauncherTheme();
  const appearance = useLauncherAppearance();
  const desktop = isTauriRuntime();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  const pickImage = async () => {
    if (!desktop || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const paths = await invoke<string[]>('customize_pick_files', {
        title: zh ? '选一张图当星枢的背景' : 'Pick a background image for XingShu',
        filter: '图片文件 (*.png;*.jpg;*.jpeg;*.webp;*.bmp)|*.png;*.jpg;*.jpeg;*.webp;*.bmp',
        multi: false,
      });
      if (!paths?.length) return;
      const info = await invoke<{ hasImage: boolean; fileName: string | null; dataUrl: string | null }>(
        'customize_save_launcher_bg',
        { sourcePath: paths[0] },
      );
      broadcastLauncherBgImage(info.dataUrl, info.fileName);
    } catch (issue) {
      setNotice({ text: errorMessage(issue), bad: true });
    } finally {
      setBusy(false);
    }
  };

  const clearImage = async () => {
    if (!desktop || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      await invoke('customize_clear_launcher_bg');
      broadcastLauncherBgImage(null, null);
    } catch (issue) {
      setNotice({ text: errorMessage(issue), bad: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="xs-set-look">
      <h2 className="xs-h-section xs-page-section" id="xs-set-look">
        {zh ? '启动器的样子' : 'How the launcher looks'}
      </h2>
      <div className="xs-rows">
        <SettingRow
          title={zh ? '浅色还是夜间' : 'Light or night'}
          note={zh ? '跟随系统时，电脑切到深色模式，星枢也跟着换成夜间。' : 'Follow system switches to night when Windows goes dark.'}
        >
          <Choice<SchemePreference>
            label={zh ? '浅色还是夜间' : 'Light or night'}
            value={preference}
            onChange={setPreference}
            options={[
              ['system', zh ? '跟随系统' : 'Follow system'],
              ['light', zh ? '浅色' : 'Light'],
              ['dark', zh ? '夜间' : 'Night'],
            ]}
          />
        </SettingRow>

        <SettingRow
          title={zh ? '背景图' : 'Background image'}
          note={
            appearance.imageUrl
              ? zh
                ? `正在用“${appearance.fileName || '自己的图'}”。图垫在最底下，上面盖一层底色，字始终看得清。`
                : `Using “${appearance.fileName || 'your image'}”. It sits under a veil of the page colour so text stays readable.`
              : zh
                ? '在界面底下垫一张自己的图。只改星枢，不改游戏。'
                : 'Put your own picture under the interface. It changes XingShu only, not the game.'
          }
        >
          {appearance.imageUrl && (
            <button type="button" className="xs-btn xs-btn--quiet xs-btn--sm" disabled={busy} onClick={() => void clearImage()}>
              {zh ? '不用背景图' : 'Remove'}
            </button>
          )}
          <button type="button" className="xs-btn xs-btn--outline xs-btn--sm" disabled={busy || !desktop} onClick={() => void pickImage()}>
            {appearance.imageUrl ? (zh ? '换一张' : 'Change') : zh ? '选一张图' : 'Pick an image'}
          </button>
        </SettingRow>
        {notice && (
          <p className={notice.bad ? 'xs-set-line is-bad' : 'xs-set-line'} role={notice.bad ? 'alert' : 'status'}>
            {notice.text}
          </p>
        )}
        {appearance.imageUrl && (
          <>
            <SettingRow title={zh ? '把图糊一点' : 'Blur the image'} note={zh ? '越往右越模糊，图案越不抢眼。' : 'Further right is blurrier and calmer.'}>
              <Range label={zh ? '背景图模糊程度' : 'Background blur'} value={appearance.blur} min={0} max={100} unit="" live onCommit={appearance.setBlur} />
            </SettingRow>
            <SettingRow title={zh ? '底色盖多厚' : 'Veil strength'} note={zh ? '越往右图越淡，字越清楚。' : 'Further right fades the image and sharpens text.'}>
              <Range label={zh ? '底色厚度' : 'Veil strength'} value={appearance.opacity} min={40} max={100} live onCommit={appearance.setOpacity} />
            </SettingRow>
          </>
        )}

        <SwitchRow
          title={zh ? '开屏动画' : 'Startup animation'}
          note={
            <>
              {zh ? '每次打开星枢时播一小段动画。系统设了“减少动态效果”时自动跳过。' : 'Plays a short animation when XingShu opens. Skipped when the system asks for reduced motion.'}
              {desktop && (
                <>
                  {' '}
                  <button type="button" className="xs-link xs-inline-link" onClick={replayStartup}>
                    {zh ? '现在播一遍' : 'Play it now'}
                  </button>
                </>
              )}
            </>
          }
          checked={startupAnimEnabled}
          onChange={setStartupAnimEnabled}
        />

        <SettingRow title={zh ? '界面语言' : 'Language'}>
          <Choice
            label={zh ? '界面语言' : 'Language'}
            value={locale === 'zh-CN' ? 'zh-CN' : 'en-US'}
            onChange={(next) => setLocale(next)}
            options={[
              ['zh-CN', '简体中文'],
              ['en-US', 'English'],
            ]}
          />
        </SettingRow>
      </div>
    </section>
  );
}

/* -- 关掉窗口时 -------------------------------------------------------------- */

function CloseSection({ zh }: { zh: boolean }) {
  const [mode, setMode] = useCloseBehavior();
  const notes: Record<CloseBehaviorMode, [string, string]> = {
    ask: ['每次点关闭都会问你：收进托盘，还是退出。', 'Each time you close the window, XingShu asks: tray or quit.'],
    minimize_to_tray: [
      '星枢留在右下角托盘里继续开着，网桥和观战不会断。点托盘图标回来，右键可以退出。',
      'XingShu stays in the tray, so bridge and spectating keep running. Click the tray icon to come back, right-click to quit.',
    ],
    quit: ['直接退出，后台什么都不留。网桥和观战也会一起停。', 'Quits completely. Bridge and spectating stop too.'],
  };
  return (
    <section aria-labelledby="xs-set-close">
      <h2 className="xs-h-section xs-page-section" id="xs-set-close">
        {zh ? '点右上角关闭时' : 'When you close the window'}
      </h2>
      <div className="xs-rows">
        <SettingRow title={zh ? '星枢怎么办' : 'What XingShu does'} note={notes[mode][zh ? 0 : 1]} stack>
          <Choice<CloseBehaviorMode>
            label={zh ? '点关闭时星枢怎么办' : 'What XingShu does on close'}
            value={mode}
            onChange={setMode}
            options={[
              ['ask', zh ? '每次问我' : 'Ask me'],
              ['minimize_to_tray', zh ? '收进托盘' : 'Keep in tray'],
              ['quit', zh ? '直接退出' : 'Quit'],
            ]}
          />
          {isTauriRuntime() && (
            <button type="button" className="xs-btn xs-btn--quiet xs-btn--sm" onClick={() => void invoke('hide_main_to_tray').catch(() => {})}>
              {zh ? '现在就收进托盘' : 'Send to tray now'}
            </button>
          )}
        </SettingRow>
      </div>
    </section>
  );
}

/* -- 更新 -------------------------------------------------------------------- */

function UpdateSection({ zh }: { zh: boolean }) {
  const state = useAppUpdateState();
  useEffect(() => {
    void appUpdateStore.ensureBuildLoaded();
  }, []);

  const { prefs, phase, result, error, lastAutoError, lastCheckedAt, isDesktopRuntime, buildVersion, buildLoadFailed, progress } = state;
  const busy = phase === 'checking' || phase === 'downloading' || phase === 'applying';
  const release = result?.available ? result.release : null;

  const version = !isDesktopRuntime
    ? zh ? '网页预览里看不到版本' : 'Not shown in web preview'
    : buildVersion || (buildLoadFailed ? (zh ? '读不到版本号' : 'Version unavailable') : zh ? '读取中…' : 'Loading…');
  let checkedAt = '';
  if (lastCheckedAt) {
    try {
      checkedAt = new Date(lastCheckedAt).toLocaleTimeString(zh ? 'zh-CN' : 'en-US', { hour: '2-digit', minute: '2-digit' });
    } catch {
      checkedAt = '';
    }
  }

  const headline = release
    ? zh ? `有新版本 ${release.version} 可以装。` : `Version ${release.version} is available.`
    : phase === 'checking'
      ? zh ? '正在看有没有新版本…' : 'Checking for a new version…'
      : result
        ? zh ? `已经是最新的了${checkedAt ? `，${checkedAt} 查过` : ''}。` : `Up to date${checkedAt ? `, checked at ${checkedAt}` : ''}.`
        : checkedAt
          ? zh ? `上次检查是 ${checkedAt}。` : `Last checked at ${checkedAt}.`
          : zh ? '还没检查过更新。' : 'Not checked yet.';

  const percent = progress && progress.total > 0 ? Math.min(100, Math.floor((progress.downloaded / progress.total) * 100)) : 0;

  return (
    <section aria-labelledby="xs-set-update">
      <h2 className="xs-h-section xs-page-section" id="xs-set-update">
        {zh ? '更新' : 'Updates'}
      </h2>
      <div className="xs-rows">
        <SettingRow title={zh ? `星枢启动器 ${version}` : `XingShu launcher ${version}`} note={headline}>
          <button
            type="button"
            className="xs-btn xs-btn--outline xs-btn--sm"
            disabled={busy || !isDesktopRuntime || typeof state.autoRestart === 'number' || state.installOnExit}
            onClick={() => void appUpdateStore.checkForUpdates({ silent: false })}
          >
            {phase === 'checking' ? (zh ? '正在检查…' : 'Checking…') : zh ? '检查更新' : 'Check now'}
          </button>
        </SettingRow>

        {result && release && (
          <div className="xs-note xs-set-release">
            <strong className="xs-h-section">
              {zh ? `新版本 ${release.version}，${mb(release.desktop.size)} MB` : `Version ${release.version}, ${mb(release.desktop.size)} MB`}
            </strong>
            {release.notes && <p className="xs-set-release-notes">{release.notes}</p>}
            {state.previewNotice && (
              <p>{zh ? `另外还有测试版 ${state.previewNotice}；自动安装只装正式版。` : `Preview ${state.previewNotice} is also out; automatic installs use stable releases only.`}</p>
            )}
            {result.legacyStartup && (
              <p>{zh ? '这个版本装完要重启后确认能正常打开，所以不能“下次退出时安装”。' : 'This release must confirm it starts after a restart, so it cannot be installed on exit.'}</p>
            )}
            {result.checkWarning && <p role="status">{result.checkWarning}</p>}
            {phase === 'downloading' && (
              <p className="xs-set-progress" role="status">
                <span>
                  {!progress
                    ? zh ? '正在准备下载…' : 'Preparing download…'
                    : progress.verifying || progress.downloaded >= progress.total
                      ? zh ? '正在核对安装包…' : 'Verifying the package…'
                      : zh
                        ? `正在下载 ${percent}%，${mb(progress.downloaded)} / ${mb(progress.total)} MB`
                        : `Downloading ${percent}%, ${mb(progress.downloaded)} / ${mb(progress.total)} MB`}
                </span>
                <span className="xs-mods-progress-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
                  <i style={{ width: `${percent}%` }} />
                </span>
              </p>
            )}
            <div className="xs-chip-row">
              {phase === 'ready' ? (
                <button
                  type="button"
                  className="xs-btn xs-btn--primary"
                  disabled={busy || !result.canApply || Boolean(result.checkWarning)}
                  onClick={() => void appUpdateStore.applyUpdate()}
                >
                  {zh ? '安装并重启星枢' : 'Install and restart'}
                </button>
              ) : (
                <button
                  type="button"
                  className="xs-btn xs-btn--primary"
                  disabled={busy || !result.canApply || Boolean(result.checkWarning)}
                  onClick={() => void appUpdateStore.prepareUpdate()}
                >
                  {phase === 'downloading' ? (zh ? '正在下载…' : 'Downloading…') : zh ? '下载新版本' : 'Download'}
                </button>
              )}
              {phase === 'ready' && state.preparedSequence !== null && result.canApply && !result.checkWarning && !result.legacyStartup && (
                <button type="button" className="xs-btn xs-btn--outline" onClick={appUpdateStore.toggleInstallOnExit}>
                  {state.installOnExit ? (zh ? '取消“退出时安装”' : 'Cancel install on exit') : zh ? '下次退出时再装' : 'Install when I quit'}
                </button>
              )}
              <button type="button" className="xs-btn xs-btn--outline" onClick={appUpdateStore.openModal}>
                {zh ? '看完整更新说明' : 'Read release notes'}
              </button>
            </div>
            <p className="xs-small">
              {result.canApply
                ? zh
                  ? '安装前会先备份现在的文件。正在装模组或还原时，等它做完再更新。'
                  : 'Current files are backed up first. Wait for any install or restore to finish before updating.'
                : zh
                  ? '现在这个星枢不是从安装位置打开的，没法自己更新。请从已安装的星枢，或完整解压出来的文件夹里打开。'
                  : 'This copy was not started from its install folder and cannot update itself. Start the installed XingShu or the fully extracted folder.'}
            </p>
          </div>
        )}

        {phase === 'ready' && result?.reusedCache && <StatusLine>{zh ? '安装包之前下过，已经重新核对，可以直接装。' : 'The saved package was reverified and is ready.'}</StatusLine>}
        {state.autoRestart === 'waiting' && (
          <StatusLine>{zh ? '新版本已经备好。等游戏和安装任务都结束、星枢空闲时开始倒数重启。' : 'Update ready. The restart countdown starts once the game and installs finish and XingShu is idle.'}</StatusLine>
        )}
        {state.installOnExit && <StatusLine>{zh ? '已经安排好：你退出星枢时安装新版本。' : 'Scheduled: the update installs when you quit XingShu.'}</StatusLine>}
        {result && !release && result.checkWarning && <StatusLine>{result.checkWarning}</StatusLine>}
        {lastAutoError && phase === 'idle' && (
          <StatusLine>{zh ? `后台更新没做完：${lastAutoError}` : `Background update did not finish: ${lastAutoError}`}</StatusLine>
        )}
        {error && (
          <p className="xs-set-line is-bad" role="alert">
            {zh ? `没更新成：${error}。可以再试一次，或者去发布页手动下载。` : `Update failed: ${error}. Try again or download it from the releases page.`}
          </p>
        )}

        <SwitchRow
          title={zh ? '自动检查更新' : 'Check automatically'}
          note={zh ? '打开星枢时看一次，之后每 30 分钟看一次，有新版本就提醒你。' : 'Checks when XingShu opens and every 30 minutes, and tells you when a new version is out.'}
          checked={prefs.autoCheck}
          disabled={busy}
          onChange={(next) => appUpdateStore.setPreference('autoCheck', next)}
        />
        <SwitchRow
          title={zh ? '也接收测试版' : 'Include preview releases'}
          note={zh ? '测试版来得更早，但可能不稳定。' : 'Preview releases arrive sooner but may be unstable.'}
          checked={prefs.includePreview}
          disabled={busy}
          onChange={(next) => appUpdateStore.setPreference('includePreview', next)}
        />
        <SwitchRow
          title={zh ? '发现新版本后自动下载' : 'Download in the background'}
          note={zh ? '在后台下好并核对，装不装还是等你点头。' : 'Downloads and verifies in the background; installing still waits for you.'}
          checked={prefs.autoDownload}
          disabled={busy || !prefs.autoCheck}
          onChange={(next) => appUpdateStore.setPreference('autoDownload', next)}
        />
        <SwitchRow
          title={zh ? '下好后自动安装并重启' : 'Install and restart automatically'}
          note={
            zh
              ? `等游戏和安装任务都结束、星枢空闲时，倒数 ${RESTART_SECONDS} 秒后重启，可以取消。${prefs.autoInstallPreview ? '测试版也会自动装。' : '只自动装正式版。'}`
              : `Once the game and installs finish and XingShu is idle, it restarts after a ${RESTART_SECONDS}-second countdown you can cancel. ${prefs.autoInstallPreview ? 'Preview releases included.' : 'Stable releases only.'}`
          }
          checked={prefs.autoInstall}
          disabled={!isDesktopRuntime || !prefs.autoCheck || phase === 'checking' || phase === 'applying'}
          onChange={(next) => appUpdateStore.setPreference('autoInstall', next)}
        />
        <SwitchRow
          title={zh ? '测试版也自动安装' : 'Auto-install preview releases too'}
          note={zh ? '默认关着。关着时测试版仍然可以手动装。' : 'Off by default. Preview releases can still be installed by hand.'}
          checked={prefs.autoInstallPreview}
          disabled={!prefs.autoInstall || !prefs.includePreview || busy}
          onChange={(next) => appUpdateStore.setPreference('autoInstallPreview', next)}
        />

        <div className="xs-set-foot">
          <p className="xs-muted xs-small">
            {zh
              ? '这里只更新启动器本身。星枢插件和模组在“模组”页更新，安卓版在手机上更新。所有安装包都会核对签名。'
              : 'This updates the launcher only. The XingShu plugin and mods update on the Mods page; the Android edition updates on the phone. Every package is signature-checked.'}
          </p>
          <button type="button" className="xs-link" onClick={() => void openExternalUrl(`${PROJECT_SOURCE}/releases`)}>
            {zh ? '打开官方发布页' : 'Open the releases page'}
          </button>
        </div>
        {isDesktopRuntime && <UpdateHistory phase={phase} zh={zh} />}
      </div>
    </section>
  );
}

function StatusLine({ children }: { children: ReactNode }) {
  return (
    <p className="xs-set-line" role="status">
      {children}
    </p>
  );
}

type HistoryEntry = { at: string; status: string; previous: string | null; version: string | null; detail: string | null; removed: number };

const HISTORY_LABELS: Record<string, [string, string]> = {
  downloaded: ['下载并核对完成', 'Download verified'],
  reused: ['用了之前下好的安装包', 'Saved package verified'],
  downloadFailed: ['下载或核对失败', 'Download or verification failed'],
  installed: ['安装成功', 'Installed'],
  failed: ['安装没做完', 'Installation failed'],
  rolledBack: ['安装失败，已退回原来的版本', 'Rolled back'],
  recovered: ['已恢复更新前的文件', 'Interrupted update restored'],
  recoveryFailed: ['恢复没做完', 'Recovery failed'],
  confirmed: ['新版本确认能正常打开', 'New version confirmed'],
  repaired: ['核对过安装并修好了记录', 'Installation verified and records repaired'],
};

function UpdateHistory({ phase, zh }: { phase: AppUpdatePhase; zh: boolean }) {
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<HistoryEntry[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setFailed(false);
    invoke<unknown>('get_app_update_history')
      .then((raw) => {
        if (!active) return;
        const rows: HistoryEntry[] = [];
        for (const item of Array.isArray(raw) ? raw : []) {
          if (!item || typeof item !== 'object') continue;
          const rec = item as Record<string, unknown>;
          if (typeof rec.status !== 'string' || !rec.status) continue;
          rows.push({
            at: typeof rec.at === 'string' ? rec.at : '',
            status: rec.status,
            previous: typeof rec.previous === 'string' ? rec.previous : null,
            version: typeof rec.version === 'string' ? rec.version : null,
            detail: typeof rec.detail === 'string' ? rec.detail : null,
            removed: typeof rec.removed === 'number' && Number.isFinite(rec.removed) ? rec.removed : 0,
          });
        }
        setEntries(rows);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [open, phase]);

  const when = (raw: string) => {
    if (!raw) return '';
    const date = new Date(raw);
    return Number.isNaN(date.getTime()) ? raw : date.toLocaleString(zh ? 'zh-CN' : 'en-US');
  };

  return (
    <details className="xs-set-history" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>{zh ? '以前的更新记录' : 'Past updates'}</summary>
      {failed ? (
        <p className="xs-set-line is-bad" role="alert">
          {zh ? '读不到更新记录。' : 'Could not load the update history.'}
        </p>
      ) : entries === null ? (
        <p className="xs-muted xs-small">{zh ? '正在读取…' : 'Loading…'}</p>
      ) : entries.length === 0 ? (
        <p className="xs-muted xs-small">{zh ? '这台电脑上还没更新过。' : 'No updates on this computer yet.'}</p>
      ) : (
        <ol className="xs-rows">
          {entries.map((item, index) => (
            <li className="xs-row xs-set-history-row" key={`${item.at}-${index}`}>
              <span className="xs-row-main">
                <span>{HISTORY_LABELS[item.status]?.[zh ? 0 : 1] ?? item.status}</span>
                <span className="xs-row-note">
                  {item.previous || '—'}
                  {item.version && ` → ${item.version}`}
                  {item.removed > 0 && (zh ? `，清掉 ${item.removed} 个旧文件` : `, ${item.removed} old files removed`)}
                  {item.detail && ` · ${item.detail}`}
                </span>
              </span>
              <time className="xs-muted xs-small" dateTime={item.at || undefined}>
                {when(item.at)}
              </time>
            </li>
          ))}
        </ol>
      )}
    </details>
  );
}

/* -- 游戏 -------------------------------------------------------------------- */

function GameSection({ zh }: { zh: boolean }) {
  const launch = useLaunch();
  const path = launch.target.selected?.install_path;
  return (
    <section aria-labelledby="xs-set-game">
      <h2 className="xs-h-section xs-page-section" id="xs-set-game">
        {zh ? '游戏' : 'Game'}
      </h2>
      <div className="xs-rows">
        <SettingRow
          title={path ? `${zh ? '游戏位置' : 'Game folder'} · ${launch.channelShort}` : zh ? '还没告诉星枢游戏装在哪' : 'XingShu does not know where the game is yet'}
          note={path || (zh ? '选好之后才能装模组和启动游戏。' : 'Mods and launching need this first.')}
        >
          <button type="button" className="xs-btn xs-btn--outline xs-btn--sm" onClick={() => launch.setLocationOpen(true)}>
            {path ? (zh ? '换渠道或游戏位置' : 'Change edition or folder') : zh ? '选择游戏位置' : 'Pick the game folder'}
          </button>
        </SettingRow>
      </div>
    </section>
  );
}

/* -- 占用的空间 -------------------------------------------------------------- */

function StorageSection({ zh }: { zh: boolean }) {
  const desktop = isTauriRuntime();
  const [summary, setSummary] = useState<CacheSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  useEffect(() => {
    if (!desktop) return;
    invoke<CacheSummary>('get_hub_cache_summary')
      .then(setSummary)
      .catch(() => {});
  }, [desktop]);

  const clear = async () => {
    if (!desktop || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await invoke<CacheCleanupResult>('clear_hub_caches');
      setSummary({ totalBytes: res.remainingBytes, totalFiles: res.remainingFiles, categories: res.categories });
      const skipped = res.skippedLockedFiles > 0
        ? zh ? `，有 ${res.skippedLockedFiles} 个正在用的文件留着没动` : `; ${res.skippedLockedFiles} in-use files were left alone`
        : '';
      setNotice({
        text: zh
          ? `清掉了 ${res.removedFiles} 个文件，腾出 ${formatBytes(res.freedBytes)}${skipped}。`
          : `Removed ${res.removedFiles} files and freed ${formatBytes(res.freedBytes)}${skipped}.`,
      });
    } catch (issue) {
      setNotice({ text: errorMessage(issue), bad: true });
    } finally {
      setBusy(false);
    }
  };

  const parts = summary?.categories.filter((cat) => cat.bytes > 0).map((cat) => `${cat.label} ${formatBytes(cat.bytes)}`) ?? [];

  return (
    <section aria-labelledby="xs-set-storage" data-update-busy={busy}>
      <h2 className="xs-h-section xs-page-section" id="xs-set-storage">
        {zh ? '占用的空间' : 'Storage'}
      </h2>
      <div className="xs-rows">
        <SettingRow
          title={
            !desktop
              ? zh ? '缓存' : 'Cache'
              : summary
                ? zh ? `缓存占了 ${formatBytes(summary.totalBytes)}` : `Cache uses ${formatBytes(summary.totalBytes)}`
                : zh ? '正在算缓存有多大…' : 'Measuring the cache…'
          }
          note={
            <>
              {zh
                ? '预览图、下载过的模组包、更新包这些都能清。账号登录、已装的模组、备份和安装记录不会动。'
                : 'Previews, downloaded mod packages and update packages can be cleared. Sign-ins, installed mods, backups and install history are untouched.'}
              {parts.length > 0 && <span className="xs-set-parts">{parts.join(zh ? '，' : ', ')}</span>}
            </>
          }
        >
          <button type="button" className="xs-btn xs-btn--outline xs-btn--sm" disabled={busy || !desktop || summary?.totalBytes === 0} onClick={() => void clear()}>
            {busy ? (zh ? '正在清理…' : 'Clearing…') : zh ? '清理缓存' : 'Clear cache'}
          </button>
        </SettingRow>
        {notice && (
          <p className={notice.bad ? 'xs-set-line is-bad' : 'xs-set-line'} role={notice.bad ? 'alert' : 'status'}>
            {notice.text}
          </p>
        )}
      </div>
    </section>
  );
}

/* -- 关于 -------------------------------------------------------------------- */

function AboutSection({ zh }: { zh: boolean }) {
  return (
    <section aria-labelledby="xs-set-about">
      <h2 className="xs-h-section xs-page-section" id="xs-set-about">
        {zh ? '关于星枢' : 'About XingShu'}
      </h2>
      <div className="xs-rows">
        <SettingRow
          title={zh ? '源代码是公开的' : 'The source is open'}
          note={zh ? `启动器和游戏内插件的代码都在 ${PROJECT_SOURCE_LABEL}，许可见仓库里的 LICENSE。` : `The launcher and in-game plugin live at ${PROJECT_SOURCE_LABEL}; see LICENSE there.`}
        >
          <button type="button" className="xs-btn xs-btn--outline xs-btn--sm" onClick={() => void openExternalUrl(PROJECT_SOURCE)}>
            {zh ? '在浏览器打开' : 'Open in browser'}
          </button>
        </SettingRow>
        <p className="xs-set-line xs-muted">
          {zh
            ? '角色、卡面和游戏配置素材来自《吉星派对》，相关权利归原权利人所有。'
            : 'Characters, card art and game data come from Astral Party and belong to their respective owners.'}
        </p>
      </div>
    </section>
  );
}
