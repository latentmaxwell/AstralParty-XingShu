import { useLocation } from 'react-router-dom';
import { useLaunch } from './launchController';
import { useLaunchNotes } from './launchNotes';
import { useMods } from './modsController';

/**
 * 底部启动栏：左边一句话说这次启动会带上什么，右边是整个窗口里唯一的黄色按钮。
 * 在主页和模组页都有，所以改完开关不用回主页就能启动。
 */
export function Dock() {
  const launch = useLaunch();
  const mods = useMods();
  const { zh, target, installationId, busy, action, pluginIssue } = launch;
  const count = mods.enabledCount;
  const { error } = useLaunchNotes();
  const onHome = useLocation().pathname === '/dashboard';

  // 星枢插件装不上时，要靠它的模组不会载入，不能算在“启动后载入”里。
  const blocked = mods.blockedCount;
  const effect = launch.blocker?.effect;
  const modsEn = (n: number) => `${n} ${n === 1 ? 'mod' : 'mods'}`;
  const loads =
    !blocked || !effect
      ? zh ? `启动后载入 ${count} 个模组` : `${modsEn(count)} will load`
      : count > blocked
        ? zh ? `启动后载入 ${count - blocked} 个模组，另有 ${blocked} 个${effect}` : `${modsEn(count - blocked)} will load, ${blocked} ${effect}`
        : zh ? `已启用的 ${count} 个模组${effect}` : `Your ${count} enabled ${count === 1 ? 'mod' : 'mods'} ${effect}`;

  // 游戏文件被别的插件改过时，不带星枢的模组启动，也不是原版。
  const altered = launch.blocker?.kind === 'files' || launch.blocker?.kind === 'conflict';

  const idleNote = !installationId
    ? target.busy
      ? zh ? '正在检测游戏位置…' : 'Looking for the game…'
      : zh ? '尚未找到游戏，请先选择游戏位置' : 'Game not found yet. Pick its folder first.'
    : action === 'running'
      ? launch.connectionLabel
      : pluginIssue?.officialOnly
        ? zh ? `${pluginIssue.title}，请从官方启动器启动游戏` : `${pluginIssue.title}. Start the game from its official launcher`
        : count === 0
          ? altered
            ? zh ? '本次启动不载入星枢的模组' : 'No XingShu mods this time'
            : zh ? '本次为原版启动，不载入模组' : 'Vanilla launch, no mods'
          : mods.activePreset
            ? zh ? `当前方案“${mods.activePreset}”，${loads}` : `Preset “${mods.activePreset}”, ${loads}`
            : mods.currentPreset
              ? zh
                ? `方案“${mods.currentPreset.name}”有 ${mods.presetDrift.length} 项修改未保存，${loads}`
                : `Preset “${mods.currentPreset.name}” with ${mods.presetDrift.length} ${mods.presetDrift.length === 1 ? 'change' : 'changes'}, ${loads}`
              : loads;

  // 没检查成功，就不知道插件装没装、该不该先装，这时不能直接启动，按钮换成重新检查。
  const checkFailed = Boolean(installationId) && !busy && action === 'checking' && Boolean(launch.checkProblem) && !launch.rechecking;
  // 有打开的模组却还没装星枢插件：启动时顺手装上，不让玩家多跑一步。页面上的状态可能已经过时，
  // 所以点启动时只说“用到插件”，装不装由 launch 按刚读到的状态决定。
  const needCoreFirst = mods.enabledNeedCore && launch.disk?.state === 'installable';

  // 有冲突、或者检查没成功时，不说“启动后载入”，只说还差哪一步，原因主页上方已经写了。
  // 别的页面没有地方写检查、启动失败的原因，就写在这里。启动失败时，主页的启动栏不变，原因在上方的待办里。
  const failure =
    !installationId || action === 'running'
      ? ''
      : launch.conflict && needCoreFirst
        ? zh ? '处理冲突文件后才能启动游戏' : 'Sort out the conflicting files before launching'
        : !onHome
          ? error?.line ?? ''
          : checkFailed
            ? zh ? '检查完成后才能启动游戏' : 'The game can start once the check finishes'
            : '';
  const pickFolder = !installationId && !target.busy;
  const disabled = pickFolder
    ? false
    : checkFailed
      ? Boolean(mods.pendingKey)
      : !installationId || busy || action === 'checking' || action === 'running' || Boolean(mods.pendingKey);

  return (
    <footer className="xs-dock" aria-label={zh ? '启动栏' : 'Launch bar'}>
      <div className="xs-dock-status">
        <span className="xs-dock-name">{zh ? '吉星派对' : 'Astral Party'}</span>
        <span className={failure || blocked || pluginIssue?.officialOnly ? 'xs-dock-note is-long' : 'xs-dock-note'} aria-live="polite">
          {busy ? `${launch.progressText} · ${launch.phasePercent}%` : failure || idleNote}
        </span>
      </div>

      <button
        type="button"
        className="xs-btn xs-btn--launch"
        disabled={disabled}
        onClick={() => (pickFolder ? launch.setLocationOpen(true) : checkFailed ? void launch.refresh() : void launch.launch(mods.usesCore ? 'both' : 'start'))}
      >
        {!busy && !pickFolder && action !== 'running' && action !== 'checking' && (
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24">
            <path d="M7 4l13 8-13 8z" fill="currentColor" />
          </svg>
        )}
        {pickFolder
          ? zh ? '选择游戏位置' : 'Pick the game folder'
          : busy
            ? zh ? '正在启动…' : 'Launching…'
            : action === 'running'
              ? zh ? '游戏正在运行' : 'Game is running'
              : checkFailed
                ? zh ? '重新检查' : 'Check again'
                : action === 'checking'
                  ? zh ? '正在检查…' : 'Checking…'
                  : zh ? '启动游戏' : 'Launch game'}
      </button>

      {busy && (
        <div
          className="xs-dock-bar"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={launch.phasePercent}
          aria-label={zh ? '启动进度' : 'Launch progress'}
        >
          <i style={{ width: `${launch.phasePercent}%` }} />
        </div>
      )}
    </footer>
  );
}
