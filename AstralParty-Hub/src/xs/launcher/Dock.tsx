import { useLaunch } from './launchController';
import { useMods } from './modsController';

/**
 * 底部启动栏：左边一句话说这次启动会带上什么，右边是整个窗口里唯一的黄色按钮。
 * 在主页和模组页都有，所以改完开关不用回主页就能启动。
 */
export function Dock() {
  const launch = useLaunch();
  const mods = useMods();
  const { zh, target, installationId, busy, action } = launch;
  const count = mods.enabledCount;

  const idleNote = !installationId
    ? target.busy
      ? zh ? '正在检测游戏位置…' : 'Looking for the game…'
      : zh ? '尚未找到游戏，请先选择游戏位置' : 'Game not found yet. Pick its folder first.'
    : action === 'running'
      ? launch.connectionLabel
      : count === 0
        ? zh ? '本次为原版启动，不载入模组' : 'Vanilla launch, no mods'
        : mods.activePreset
          ? zh ? `当前方案“${mods.activePreset}”，启动后载入 ${count} 个模组` : `Preset “${mods.activePreset}”, ${count} mods will load`
          : mods.currentPreset
            ? zh
              ? `方案“${mods.currentPreset.name}”有 ${mods.presetDrift.length} 项修改未保存，启动后载入 ${count} 个模组`
              : `Preset “${mods.currentPreset.name}” with ${mods.presetDrift.length} changes, ${count} mods will load`
            : zh ? `启动后载入 ${count} 个模组` : `${count} mods will load`;

  // 有打开的模组却还没装星枢插件：启动时顺手装上，不让玩家多跑一步。
  const needCoreFirst = mods.enabledNeedCore && launch.disk?.state === 'installable';
  const pickFolder = !installationId && !target.busy;
  const disabled = pickFolder ? false : !installationId || busy || action === 'checking' || action === 'running' || Boolean(mods.pendingKey);

  return (
    <footer className="xs-dock" aria-label={zh ? '启动栏' : 'Launch bar'}>
      <div className="xs-dock-status">
        <span className="xs-dock-name">{zh ? '吉星派对' : 'Astral Party'}</span>
        <span className="xs-dock-note" aria-live="polite">
          {busy ? `${launch.progressText} · ${launch.phasePercent}%` : idleNote}
        </span>
      </div>

      <button
        type="button"
        className="xs-btn xs-btn--launch"
        disabled={disabled}
        onClick={() => (pickFolder ? launch.setLocationOpen(true) : void launch.launch(needCoreFirst ? 'both' : 'start'))}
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
