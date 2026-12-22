import { useEffect, useRef } from 'react';
import { extensionChannels } from '../../pages/extensions/ExtensionWorkspace';
import { locationError } from './errorText';
import { channelLabel, useLaunch } from './launchController';
import { useMods } from './modsController';

/**
 * “游戏装在哪”对话框：选渠道、选或粘贴游戏位置。
 * 从主页的待办、启动栏的按钮和设置里都能打开，哪里需要哪里开。
 */
export function LocationDialog() {
  const launch = useLaunch();
  const { zh, target, installationId } = launch;
  // 正在安装、卸载或切换模组时不能换：做到一半换了位置，剩下的步骤和结果就落到另一处游戏上了。
  const working = Boolean(useMods().pendingKey);
  const busy = launch.busy || working;
  const open = launch.locationOpen;
  const close = () => launch.setLocationOpen(false);
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') launch.setLocationOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    const card = cardRef.current;
    (card?.querySelector<HTMLElement>('button[aria-pressed="true"]:enabled') ?? card?.querySelector<HTMLElement>('.xs-dialog-foot .xs-btn--primary'))?.focus();
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="xs-dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div className="xs-card xs-dialog" role="dialog" aria-modal="true" aria-labelledby="xs-location-title" ref={cardRef}>
        <h2 className="xs-h-page" id="xs-location-title">
          {zh ? '游戏装在哪' : 'Where is the game'}
        </h2>
        {working && (
          <p className="xs-muted" role="status">
            {zh ? '正在处理模组，完成后即可更改渠道或游戏位置。' : 'A mod is being processed. You can change the folder once it finishes.'}
          </p>
        )}

        <fieldset className="xs-location-group" disabled={busy}>
          <legend className="xs-h-section">{zh ? '选择游戏渠道' : 'Which edition do you play'}</legend>
          <div className="xs-chip-row">
            {extensionChannels.map(([id]) => (
              <button key={id} type="button" className="xs-btn xs-btn--outline" aria-pressed={target.channel === id} onClick={() => target.setChannel(id)}>
                {channelLabel(id, zh)}
              </button>
            ))}
          </div>
          {target.channel.startsWith('STEAM_') && (
            <p className="xs-muted xs-small">
              {zh ? '如果 Steam 弹出版本选择，请选择与这里相同的国服或国际服。' : 'If Steam asks for an edition, choose the same one as here.'}
            </p>
          )}
        </fieldset>

        <div className="xs-location-group">
          <label className="xs-h-section" htmlFor="xs-launch-installation">
            {zh ? '游戏位置' : 'Game folder'}
          </label>
          {target.options.length > 0 ? (
            <select
              id="xs-launch-installation"
              className="xs-select"
              value={installationId}
              disabled={busy}
              onChange={(event) => target.select(event.target.value)}
            >
              {target.options.map((game) => (
                <option value={game.id} key={game.id}>
                  {game.install_path}
                </option>
              ))}
            </select>
          ) : (
            <p className="xs-muted">
              {target.busy
                ? zh ? '正在检测…' : 'Detecting…'
                : zh ? '此渠道未自动找到游戏。将游戏文件夹的路径粘贴到下方即可。' : 'Not found automatically for this edition. Paste the game folder path below.'}
            </p>
          )}
          <form
            className="xs-location-form"
            onSubmit={(event) => {
              event.preventDefault();
              void target.save();
            }}
          >
            <input
              id={target.options.length ? undefined : 'xs-launch-installation'}
              className="xs-input"
              value={target.path}
              onChange={(event) => target.setPath(event.target.value)}
              aria-label={zh ? '游戏文件夹或程序的完整路径' : 'Full path to the game folder or executable'}
              placeholder={zh ? '例如 D:\\Steam\\steamapps\\common\\Astral Party' : 'e.g. D:\\Steam\\steamapps\\common\\Astral Party'}
            />
            <button type="submit" className="xs-btn xs-btn--outline" disabled={target.busy || busy || !target.path.trim()}>
              {zh ? '使用此位置' : 'Use this folder'}
            </button>
          </form>
          {target.error && (
            <p className="xs-mods-error" role="alert">
              {locationError(target.error, zh)}
            </p>
          )}
        </div>

        <div className="xs-dialog-foot">
          <button type="button" className="xs-btn xs-btn--quiet" disabled={busy || target.busy} onClick={() => void launch.refresh()}>
            {target.busy ? (zh ? '正在重新检测…' : 'Rescanning…') : zh ? '重新自动检测' : 'Scan again'}
          </button>
          <button type="button" className="xs-btn xs-btn--primary" onClick={close}>
            {zh ? '完成' : 'Done'}
          </button>
        </div>
      </div>
    </div>
  );
}
