import { useEffect } from 'react';
import { useTranslation } from '../../i18n';
import { allowsAutoInstall, type UpdateProgress } from '../../shared/appUpdateCore';
import { appUpdateStore, useAppUpdateState } from '../../shared/appUpdateStore';
import { ReleaseNotes } from './ReleaseNotes';

const mb = (bytes: number) => (bytes / 1048576).toFixed(1);

function timeLeft(seconds: number, zh: boolean): string {
  if (seconds < 60) return zh ? `大约还要 ${seconds} 秒` : `about ${seconds}s left`;
  const minutes = Math.ceil(seconds / 60);
  return zh ? `大约还要 ${minutes} 分钟` : `about ${minutes} min left`;
}

function progressSentence(progress: UpdateProgress | null, zh: boolean): string {
  if (!progress) return zh ? '正在准备下载…' : 'Preparing download…';
  const { downloaded, total, verifying } = progress;
  if (verifying || (total > 0 && downloaded >= total)) return zh ? '正在核对安装包…' : 'Verifying the package…';
  const percent = total > 0 ? Math.min(100, Math.floor((downloaded / total) * 100)) : 0;
  return zh ? `正在下载 ${percent}%` : `Downloading ${percent}%`;
}

function DownloadProgress({ progress, zh }: { progress: UpdateProgress | null; zh: boolean }) {
  const percent = progress && progress.total > 0 ? Math.min(100, Math.floor((progress.downloaded / progress.total) * 100)) : 0;
  const downloading = progress && !progress.verifying && progress.downloaded < progress.total;
  return (
    <div className="xs-update-progress" role="status">
      <div className="xs-update-progress-line">
        <strong>{progressSentence(progress, zh)}</strong>
        {progress && progress.total > 0 && (
          <span className="xs-muted">
            {mb(progress.downloaded)} / {mb(progress.total)} MB
            {downloading && progress.bytesPerSecond > 0
              ? `，${timeLeft(Math.ceil((progress.total - progress.downloaded) / progress.bytesPerSecond), zh)}`
              : ''}
          </span>
        )}
      </div>
      <span className="xs-mods-progress-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <i style={{ width: `${percent}%` }} />
      </span>
    </div>
  );
}

/**
 * 有新版本时：顶栏下面一条黄色提示，点开是更新对话框。
 * 检查、下载、安装的逻辑都在 appUpdateStore 里，这里只负责显示。
 */
export function UpdatePromptController() {
  const zh = useTranslation().locale === 'zh-CN';
  const state = useAppUpdateState();

  useEffect(() => appUpdateStore.startBackgroundSync(), []);

  useEffect(() => {
    if (!state.modalOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && appUpdateStore.getSnapshot().phase !== 'applying') {
        event.preventDefault();
        appUpdateStore.closeModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [state.modalOpen]);

  const result = state.result;
  if (!result?.available || !result.release) {
    if (!result && state.error && state.phase === 'idle' && state.isDesktopRuntime) {
      return (
        <div className="xs-update-bar" role="alert">
          <span className="xs-update-bar-text">{zh ? `没查到更新：${state.error}` : `Could not check for updates: ${state.error}`}</span>
          <button type="button" className="xs-btn xs-btn--sm xs-update-bar-btn" onClick={() => void appUpdateStore.checkForUpdates()}>
            {zh ? '再查一次' : 'Check again'}
          </button>
          <button type="button" className="xs-btn xs-btn--sm xs-update-bar-quiet" onClick={appUpdateStore.dismissError}>
            {zh ? '知道了' : 'Dismiss'}
          </button>
        </div>
      );
    }
    return null;
  }

  const release = result.release;
  const phase = state.phase === 'checking' ? 'idle' : state.phase;
  const busy = state.phase === 'checking' || phase === 'downloading' || phase === 'applying';
  const countdown = typeof state.autoRestart === 'number' ? state.autoRestart : null;
  const waiting = state.autoRestart === 'waiting';
  const automatic = state.autoRestart !== null || (allowsAutoInstall(state.prefs, result) && phase === 'downloading');
  const restartText = state.installOnExit
    ? zh ? '已经安排好：你退出星枢时装上新版本。' : 'Scheduled: the update installs when you quit XingShu.'
    : countdown !== null
      ? zh ? `${countdown} 秒后自动安装并重启星枢。` : `Installing and restarting in ${countdown}s.`
      : waiting
        ? zh ? '新版本已经备好。等游戏和安装任务都结束、星枢空闲时开始倒数重启。' : 'Update ready. The countdown starts once the game and installs finish and XingShu is idle.'
        : '';
  const size = release.desktop?.size && release.desktop.size > 0 ? `${mb(release.desktop.size)} MB` : '';
  const bannerDismissed = state.bannerDismissedSequence === release.sequence;
  const blockedReason = !result.canApply
    ? zh
      ? '现在这个星枢不是从安装位置打开的，没法自己更新。请从已安装的星枢，或完整解压出来的文件夹里打开。'
      : 'This copy was not started from its install folder and cannot update itself. Start the installed XingShu or the fully extracted folder.'
    : result.checkWarning || '';
  const canSelfUpdate = result.canApply && !result.checkWarning;

  const barText =
    waiting || state.installOnExit || countdown !== null
      ? restartText
      : phase === 'downloading'
        ? zh ? `新版本 ${release.version}：${progressSentence(state.progress, zh)}` : `Version ${release.version}: ${progressSentence(state.progress, zh)}`
        : phase === 'ready'
          ? zh ? `新版本 ${release.version} 已经下好，可以装了。` : `Version ${release.version} is downloaded and ready.`
          : zh ? `有新版本 ${release.version}。` : `Version ${release.version} is available.`;

  const laterLabel = state.installOnExit
    ? zh ? '取消“退出时安装”' : 'Cancel install on exit'
    : automatic
      ? zh ? '这次先不自动重启' : 'Skip this automatic restart'
      : zh ? '先不提醒' : 'Not now';

  const primaryLabel =
    phase === 'downloading'
      ? zh ? '正在下载…' : 'Downloading…'
      : phase === 'ready'
        ? zh ? '安装并重启星枢' : 'Install and restart'
        : phase === 'applying'
          ? state.applyingOnExit
            ? zh ? '正在退出并安装…' : 'Quitting to install…'
            : zh ? '正在安装并重启…' : 'Installing and restarting…'
          : zh ? `下载新版本${size ? `（${size}）` : ''}` : `Download${size ? ` (${size})` : ''}`;

  return (
    <>
      {(!bannerDismissed || state.installOnExit) && (
        <div className="xs-update-bar" role="status" aria-live="polite">
          <span className="xs-update-bar-text">{barText}</span>
          <button type="button" className="xs-btn xs-btn--sm xs-update-bar-btn" onClick={appUpdateStore.openModal}>
            {zh ? '看看更新了什么' : 'See what changed'}
          </button>
          <button
            type="button"
            className="xs-btn xs-btn--sm xs-update-bar-quiet"
            disabled={phase === 'applying'}
            onClick={state.installOnExit ? appUpdateStore.toggleInstallOnExit : appUpdateStore.dismissBanner}
          >
            {laterLabel}
          </button>
        </div>
      )}

      {state.modalOpen && (
        <div className="xs-dialog-backdrop">
          <div className="xs-card xs-dialog xs-update-dialog" role="dialog" aria-modal="true" aria-labelledby="xs-update-title" data-update-dialog>
            <div className="xs-update-head">
              <h2 className="xs-h-page" id="xs-update-title">
                {zh ? `新版本 ${release.version}` : `Version ${release.version}`}
              </h2>
              <p className="xs-muted">
                {zh ? `你现在用的是 ${result.currentVersion}` : `You are on ${result.currentVersion}`}
                {result.channel === 'preview' && (zh ? '，这是测试版' : ', a preview release')}
                {result.channel === 'unknown' && (zh ? '，还没确认是正式版还是测试版' : ', release type not confirmed')}
                {zh ? '。下面是这一版改了什么。' : '. Here is what changed.'}
              </p>
            </div>

            <div className="xs-update-notes" tabIndex={0} aria-label={zh ? '更新内容' : 'What changed'}>
              <ReleaseNotes notes={release.notes} fallback={zh ? '这一版修了一些已知问题。' : 'This release fixes known issues.'} zh={zh} />
            </div>

            {(phase === 'downloading' || restartText || blockedReason || state.error || state.previewNotice || result.legacyStartup || (phase === 'ready' && result.reusedCache)) && (
              <div className="xs-update-status">
                {phase === 'downloading' && <DownloadProgress progress={state.progress} zh={zh} />}
                {phase === 'ready' && result.reusedCache && (
                  <p role="status">{zh ? '安装包之前下过，已经重新核对，可以直接装。' : 'The saved package was reverified and is ready.'}</p>
                )}
                {state.previewNotice && (
                  <p role="status">
                    {zh ? `另外还有测试版 ${state.previewNotice}；这次只装正式版。` : `Preview ${state.previewNotice} is also out; only the stable release is installed this time.`}
                  </p>
                )}
                {result.legacyStartup && (
                  <p>{zh ? '这个版本装完重启后，请让星枢开着大约 10 秒，它要确认自己能正常打开。' : 'After restarting, leave XingShu open for about 10 seconds so it can confirm it starts correctly.'}</p>
                )}
                {restartText && <p role="status">{restartText}</p>}
                {blockedReason && <p className="xs-note xs-update-note">{blockedReason}</p>}
                {state.error && (
                  <p className="xs-update-warn" role="alert">
                    {zh ? `没更新成：${state.error}` : `Update failed: ${state.error}`}
                  </p>
                )}
              </div>
            )}

            <div className="xs-dialog-foot">
              <button type="button" className="xs-btn xs-btn--quiet" disabled={phase === 'applying'} onClick={appUpdateStore.closeModal}>
                {automatic ? (zh ? '这次先不自动重启' : 'Skip this automatic restart') : zh ? '以后再说' : 'Later'}
              </button>
              <div className="xs-chip-row">
                {phase === 'ready' && state.preparedSequence !== null && !blockedReason && !result.legacyStartup && (
                  <button type="button" className="xs-btn xs-btn--outline" onClick={appUpdateStore.toggleInstallOnExit}>
                    {state.installOnExit ? (zh ? '取消“退出时安装”' : 'Cancel install on exit') : zh ? '下次退出时再装' : 'Install when I quit'}
                  </button>
                )}
                {canSelfUpdate ? (
                  <button
                    type="button"
                    className="xs-btn xs-btn--primary"
                    disabled={busy}
                    onClick={() => void (phase === 'ready' ? appUpdateStore.applyUpdate() : appUpdateStore.prepareUpdate())}
                  >
                    {primaryLabel}
                  </button>
                ) : (
                  <a className="xs-btn xs-btn--primary" href={result.releaseUrl} target="_blank" rel="noreferrer">
                    {zh ? `去发布页下载 ${release.version}` : `Download ${release.version} from the releases page`}
                  </a>
                )}
              </div>
            </div>

            <p className="xs-muted xs-small">
              {result.downloadSource && canSelfUpdate && (zh ? `从 ${result.downloadSource} 下载。` : `Downloads from ${result.downloadSource}. `)}
              {zh
                ? '安装前会核对官方签名，并先备份现在的文件；手机配对不会丢。要不要自动更新，在设置里改。'
                : 'The official signature is verified and current files are backed up first; phone pairing is kept. Change automatic updates in Settings.'}
            </p>
          </div>
        </div>
      )}
    </>
  );
}
