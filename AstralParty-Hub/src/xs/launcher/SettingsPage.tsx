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
        title: zh ? '选择星枢的背景图' : 'Pick a background image for XingShu',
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
        {zh ? '启动器外观' : 'How the launcher looks'}
      </h2>
      <div className="xs-rows">
        <SettingRow
          title={zh ? '浅色或夜间' : 'Light or night'}
          note={zh ? '跟随系统时，电脑切换到深色模式，星枢会同步切换为夜间。' : 'Follow system switches to night when Windows goes dark.'}
        >
          <Choice<SchemePreference>
            label={zh ? '浅色或夜间' : 'Light or night'}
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
                ? `正在使用“${appearance.fileName || '自己的图片'}”。图片位于界面最底层，上面覆盖一层底色，文字始终清晰。`
                : `Using “${appearance.fileName || 'your image'}”. It sits under a veil of the page colour so text stays readable.`
              : zh
                ? '在界面底层显示一张自己的图片。仅更改星枢，不影响游戏。'
                : 'Put your own picture under the interface. It changes XingShu only, not the game.'
          }
        >
          {appearance.imageUrl && (
            <button type="button" className="xs-btn xs-btn--quiet xs-btn--sm" disabled={busy} onClick={() => void clearImage()}>
              {zh ? '移除背景图' : 'Remove'}
            </button>
          )}
          <button type="button" className="xs-btn xs-btn--outline xs-btn--sm" disabled={busy || !desktop} onClick={() => void pickImage()}>
            {appearance.imageUrl ? (zh ? '更换图片' : 'Change') : zh ? '选择图片' : 'Pick an image'}
          </button>
        </SettingRow>
        {notice && (
          <p className={notice.bad ? 'xs-set-line is-bad' : 'xs-set-line'} role={notice.bad ? 'alert' : 'status'}>
            {notice.text}
          </p>
        )}
        {appearance.imageUrl && (
          <>
            <SettingRow title={zh ? '背景图模糊程度' : 'Blur the image'} note={zh ? '越往右越模糊，图案越不显眼。' : 'Further right is blurrier and calmer.'}>
              <Range label={zh ? '背景图模糊程度' : 'Background blur'} value={appearance.blur} min={0} max={100} unit="" live onCommit={appearance.setBlur} />
            </SettingRow>
            <SettingRow title={zh ? '底色浓度' : 'Veil strength'} note={zh ? '越往右图片越淡，文字越清晰。' : 'Further right fades the image and sharpens text.'}>
              <Range label={zh ? '底色浓度' : 'Veil strength'} value={appearance.opacity} min={40} max={100} live onCommit={appearance.setOpacity} />
            </SettingRow>
          </>
        )}

        <SwitchRow
          title={zh ? '开屏动画' : 'Startup animation'}
          note={
            <>
              {zh ? '每次打开星枢时播放一小段动画。系统设置为减少动画时自动跳过。' : 'Plays a short animation when XingShu opens. Skipped when the system asks for reduced motion.'}
              {desktop && (
                <>
                  {' '}
                  <button type="button" className="xs-link xs-inline-link" onClick={replayStartup}>
                    {zh ? '立即播放' : 'Play it now'}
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
    ask: ['每次点击关闭时询问：收进托盘，还是退出。', 'Each time you close the window, XingShu asks: tray or quit.'],
    minimize_to_tray: [
      '星枢会留在右下角托盘继续运行，联机和观战不会中断。点击托盘图标可返回，右键可退出。',
      'XingShu stays in the tray, so bridge and spectating keep running. Click the tray icon to come back, right-click to quit.',
    ],
    quit: ['直接退出，不在后台运行。联机和观战也会同时停止。', 'Quits completely. Bridge and spectating stop too.'],
  };
  return (
    <section aria-labelledby="xs-set-close">
      <h2 className="xs-h-section xs-page-section" id="xs-set-close">
        {zh ? '点击右上角关闭时' : 'When you close the window'}
      </h2>
      <div className="xs-rows">
        <SettingRow title={zh ? '星枢的处理方式' : 'What XingShu does'} note={notes[mode][zh ? 0 : 1]} stack>
          <Choice<CloseBehaviorMode>
            label={zh ? '点击关闭时星枢的处理方式' : 'What XingShu does on close'}
            value={mode}
            onChange={setMode}
            options={[
              ['ask', zh ? '每次询问' : 'Ask me'],
              ['minimize_to_tray', zh ? '收进托盘' : 'Keep in tray'],
              ['quit', zh ? '直接退出' : 'Quit'],
            ]}
          />
          {isTauriRuntime() && (
            <button type="button" className="xs-btn xs-btn--quiet xs-btn--sm" onClick={() => void invoke('hide_main_to_tray').catch(() => {})}>
              {zh ? '立即收进托盘' : 'Send to tray now'}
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
    ? zh ? '网页预览中不显示版本' : 'Not shown in web preview'
    : buildVersion || (buildLoadFailed ? (zh ? '无法读取版本号' : 'Version unavailable') : zh ? '正在读取…' : 'Loading…');
  let checkedAt = '';
  if (lastCheckedAt) {
    try {
      checkedAt = new Date(lastCheckedAt).toLocaleTimeString(zh ? 'zh-CN' : 'en-US', { hour: '2-digit', minute: '2-digit' });
    } catch {
      checkedAt = '';
    }
  }

  const headline = release
    ? zh ? `有新版本 ${release.version} 可安装。` : `Version ${release.version} is available.`
    : phase === 'checking'
      ? zh ? '正在检查新版本…' : 'Checking for a new version…'
      : result
        ? zh ? `已是最新版本${checkedAt ? `，检查于 ${checkedAt}` : ''}。` : `Up to date${checkedAt ? `, checked at ${checkedAt}` : ''}.`
        : checkedAt
          ? zh ? `上次检查于 ${checkedAt}。` : `Last checked at ${checkedAt}.`
          : zh ? '尚未检查更新。' : 'Not checked yet.';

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
              <p>{zh ? `另有测试版 ${state.previewNotice}；仅自动安装正式版。` : `Preview ${state.previewNotice} is also out; automatic installs use stable releases only.`}</p>
            )}
            {result.legacyStartup && (
              <p>{zh ? '此版本安装后需要重启并确认能正常打开，因此不能“下次退出时安装”。' : 'This release must confirm it starts after a restart, so it cannot be installed on exit.'}</p>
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
                  {state.installOnExit ? (zh ? '取消“退出时安装”' : 'Cancel install on exit') : zh ? '下次退出时安装' : 'Install when I quit'}
                </button>
              )}
              <button type="button" className="xs-btn xs-btn--outline" onClick={appUpdateStore.openModal}>
                {zh ? '查看完整更新内容' : 'Read release notes'}
              </button>
            </div>
            <p className="xs-small">
              {result.canApply
                ? zh
                  ? '安装前会先备份当前文件。正在安装模组或还原时，请等待完成后再更新。'
                  : 'Current files are backed up first. Wait for any install or restore to finish before updating.'
                : zh
                  ? '当前的星枢不是从安装位置打开的，无法自行更新。请从已安装的星枢或完整解压的文件夹中打开。'
                  : 'This copy was not started from its install folder and cannot update itself. Start the installed XingShu or the fully extracted folder.'}
            </p>
          </div>
        )}

        {phase === 'ready' && result?.reusedCache && <StatusLine>{zh ? '安装包此前已下载，并已重新核对，可直接安装。' : 'The saved package was reverified and is ready.'}</StatusLine>}
        {state.autoRestart === 'waiting' && (
          <StatusLine>{zh ? '新版本已准备就绪。待游戏和安装任务全部结束、星枢空闲时开始倒计时重启。' : 'Update ready. The restart countdown starts once the game and installs finish and XingShu is idle.'}</StatusLine>
        )}
        {state.installOnExit && <StatusLine>{zh ? '已安排：退出星枢时安装新版本。' : 'Scheduled: the update installs when you quit XingShu.'}</StatusLine>}
        {result && !release && result.checkWarning && <StatusLine>{result.checkWarning}</StatusLine>}
        {lastAutoError && phase === 'idle' && (
          <StatusLine>{zh ? `后台更新未完成：${lastAutoError}` : `Background update did not finish: ${lastAutoError}`}</StatusLine>
        )}
        {error && (
          <p className="xs-set-line is-bad" role="alert">
            {zh ? `更新失败：${error}。可重试，或前往发布页手动下载。` : `Update failed: ${error}. Try again or download it from the releases page.`}
          </p>
        )}

        <SwitchRow
          title={zh ? '自动检查更新' : 'Check automatically'}
          note={zh ? '打开星枢时检查一次，之后每 30 分钟检查一次，有新版本时提醒你。' : 'Checks when XingShu opens and every 30 minutes, and tells you when a new version is out.'}
          checked={prefs.autoCheck}
          disabled={busy}
          onChange={(next) => appUpdateStore.setPreference('autoCheck', next)}
        />
        <SwitchRow
          title={zh ? '同时接收测试版' : 'Include preview releases'}
          note={zh ? '测试版发布更早，但可能不稳定。' : 'Preview releases arrive sooner but may be unstable.'}
          checked={prefs.includePreview}
          disabled={busy}
          onChange={(next) => appUpdateStore.setPreference('includePreview', next)}
        />
        <SwitchRow
          title={zh ? '发现新版本后自动下载' : 'Download in the background'}
          note={zh ? '在后台下载并核对，是否安装仍由你决定。' : 'Downloads and verifies in the background; installing still waits for you.'}
          checked={prefs.autoDownload}
          disabled={busy || !prefs.autoCheck}
          onChange={(next) => appUpdateStore.setPreference('autoDownload', next)}
        />
        <SwitchRow
          title={zh ? '下载完成后自动安装并重启' : 'Install and restart automatically'}
          note={
            zh
              ? `待游戏和安装任务全部结束、星枢空闲时，倒计时 ${RESTART_SECONDS} 秒后重启，可取消。${prefs.autoInstallPreview ? '测试版也会自动安装。' : '仅自动安装正式版。'}`
              : `Once the game and installs finish and XingShu is idle, it restarts after a ${RESTART_SECONDS}-second countdown you can cancel. ${prefs.autoInstallPreview ? 'Preview releases included.' : 'Stable releases only.'}`
          }
          checked={prefs.autoInstall}
          disabled={!isDesktopRuntime || !prefs.autoCheck || phase === 'checking' || phase === 'applying'}
          onChange={(next) => appUpdateStore.setPreference('autoInstall', next)}
        />
        <SwitchRow
          title={zh ? '测试版也自动安装' : 'Auto-install preview releases too'}
          note={zh ? '默认关闭。关闭时仍可手动安装测试版。' : 'Off by default. Preview releases can still be installed by hand.'}
          checked={prefs.autoInstallPreview}
          disabled={!prefs.autoInstall || !prefs.includePreview || busy}
          onChange={(next) => appUpdateStore.setPreference('autoInstallPreview', next)}
        />

        <div className="xs-set-foot">
          <p className="xs-muted xs-small">
            {zh
              ? '这里仅更新启动器本身。星枢插件和模组在“模组”页更新，安卓版在手机上更新。所有安装包均会核对签名。'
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
  reused: ['使用了此前下载的安装包', 'Saved package verified'],
  downloadFailed: ['下载或核对失败', 'Download or verification failed'],
  installed: ['安装成功', 'Installed'],
  failed: ['安装未完成', 'Installation failed'],
  rolledBack: ['安装失败，已恢复原版本', 'Rolled back'],
  recovered: ['已恢复更新前的文件', 'Interrupted update restored'],
  recoveryFailed: ['恢复未完成', 'Recovery failed'],
  confirmed: ['已确认新版本可正常打开', 'New version confirmed'],
  repaired: ['已核对安装并修复记录', 'Installation verified and records repaired'],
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
      <summary>{zh ? '历史更新记录' : 'Past updates'}</summary>
      {failed ? (
        <p className="xs-set-line is-bad" role="alert">
          {zh ? '无法读取更新记录。' : 'Could not load the update history.'}
        </p>
      ) : entries === null ? (
        <p className="xs-muted xs-small">{zh ? '正在读取…' : 'Loading…'}</p>
      ) : entries.length === 0 ? (
        <p className="xs-muted xs-small">{zh ? '这台电脑尚未更新过。' : 'No updates on this computer yet.'}</p>
      ) : (
        <ol className="xs-rows">
          {entries.map((item, index) => (
            <li className="xs-row xs-set-history-row" key={`${item.at}-${index}`}>
              <span className="xs-row-main">
                <span>{HISTORY_LABELS[item.status]?.[zh ? 0 : 1] ?? item.status}</span>
                <span className="xs-row-note">
                  {item.previous || '—'}
                  {item.version && ` → ${item.version}`}
                  {item.removed > 0 && (zh ? `，清理 ${item.removed} 个旧文件` : `, ${item.removed} old files removed`)}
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
          title={path ? `${zh ? '游戏位置' : 'Game folder'} · ${launch.channelShort}` : zh ? '尚未选择游戏位置' : 'XingShu does not know where the game is yet'}
          note={path || (zh ? '选择后才能安装模组和启动游戏。' : 'Mods and launching need this first.')}
        >
          <button type="button" className="xs-btn xs-btn--outline xs-btn--sm" onClick={() => launch.setLocationOpen(true)}>
            {path ? (zh ? '更改渠道或游戏位置' : 'Change edition or folder') : zh ? '选择游戏位置' : 'Pick the game folder'}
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
        ? zh ? `，另有 ${res.skippedLockedFiles} 个正在使用的文件未清理` : `; ${res.skippedLockedFiles} in-use files were left alone`
        : '';
      setNotice({
        text: zh
          ? `已清理 ${res.removedFiles} 个文件，释放 ${formatBytes(res.freedBytes)}${skipped}。`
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
        {zh ? '占用空间' : 'Storage'}
      </h2>
      <div className="xs-rows">
        <SettingRow
          title={
            !desktop
              ? zh ? '缓存' : 'Cache'
              : summary
                ? zh ? `缓存占用 ${formatBytes(summary.totalBytes)}` : `Cache uses ${formatBytes(summary.totalBytes)}`
                : zh ? '正在计算缓存大小…' : 'Measuring the cache…'
          }
          note={
            <>
              {zh
                ? '预览图、已下载的模组包和更新包均可清理。账号登录、已安装的模组、备份和安装记录不受影响。'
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
          title={zh ? '源代码公开' : 'The source is open'}
          note={zh ? `启动器和星枢插件的代码均在 ${PROJECT_SOURCE_LABEL}，许可见仓库中的 LICENSE。` : `The launcher and in-game plugin live at ${PROJECT_SOURCE_LABEL}; see LICENSE there.`}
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
