import { useEffect, useRef } from 'react';
import { useLaunch } from './launchController';
import { useMods, type ModItem } from './modsController';

/**
 * 一个模组“现在怎样”和“能对它做什么”：状态一句话，下面是启用／停用、安装、更新、卸载。
 * 含代码的模组安装前要先确认。模组页的详情卡和模组介绍页用的是同一块。
 */
export function ModActions({ item }: { item: ModItem }) {
  const mods = useMods();
  const launch = useLaunch();
  const { zh } = mods;
  const busy = Boolean(mods.pendingKey);

  if (mods.codeConfirm?.key === item.key) {
    return (
      <div className="xs-note xs-mod-confirm">
        <span>
          {zh
            ? '此模组包含程序代码。上架前已由星枢管理员审核，但代码能做的事远多于替换图片，请只安装你信任的作者的模组。'
            : 'This mod contains code. It was reviewed before listing, but only install code from authors you trust.'}
        </span>
        <div className="xs-mod-actions">
          <button type="button" className="xs-btn xs-btn--primary" onClick={mods.confirmCodeInstall}>
            {zh ? '我已了解，安装' : 'I understand, install'}
          </button>
          <button type="button" className="xs-btn xs-btn--outline" onClick={mods.cancelCodeInstall}>
            {zh ? '取消' : 'Cancel'}
          </button>
        </div>
      </div>
    );
  }

  const state =
    mods.pendingKey === item.key
      ? zh ? '正在处理…' : 'Working…'
      : !item.mine
        ? zh ? '尚未安装' : 'Not installed'
        : !item.enabled
          ? zh ? '已停用' : 'Off'
          : item.needsCore && !launch.hasPlugin
            ? zh ? '已启用，安装星枢插件后生效' : 'On, takes effect once the plugin is installed'
            : zh ? '已启用，下次启动游戏时生效' : 'On from the next launch';

  return (
    <>
      <div className="xs-mod-state">
        <span className="xs-muted">{zh ? '当前' : 'Now'}</span>
        <strong>{state}</strong>
      </div>
      <div className="xs-mod-actions">
        {item.mine ? (
          <button type="button" className="xs-btn xs-btn--primary" disabled={busy || !item.canSwitch} onClick={() => void mods.toggle(item)}>
            {item.enabled ? (zh ? '停用此模组' : 'Turn this mod off') : zh ? '启用此模组' : 'Turn this mod on'}
          </button>
        ) : (
          <button type="button" className="xs-btn xs-btn--primary" disabled={busy || !item.canInstall} onClick={() => void mods.install(item)}>
            {zh ? '安装此模组' : 'Install this mod'}
          </button>
        )}
        {item.mine && item.hasUpdate && (
          <button type="button" className="xs-btn xs-btn--outline" disabled={busy} onClick={() => void mods.install(item)}>
            {zh ? '更新' : 'Update'}
          </button>
        )}
        {item.canRemove && (
          <button type="button" className="xs-btn xs-btn--outline" disabled={busy} onClick={() => void mods.remove(item)}>
            {zh ? '卸载' : 'Remove'}
          </button>
        )}
      </div>
      {!item.mine && !item.canInstall && mods.ready && (
        <span className="xs-muted xs-small">
          {zh ? '此模组无法在启动器中直接安装，请前往介绍页查看作者提供的下载方式。' : 'This mod cannot be installed directly. See its page for the author’s download.'}
        </span>
      )}
    </>
  );
}

/** 正在处理的进度条，和上一次操作的结果（有的带一个补救按钮）。模组清单和方案页都用它。 */
export function ModsNotices() {
  const mods = useMods();
  const { zh } = mods;
  const busy = Boolean(mods.pendingKey);
  if (mods.progress) {
    return (
      <p className="xs-mods-progress">
        <span>{mods.progress.detail}</span>
        <span className="xs-mods-progress-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(mods.progress.percent)}>
          <i style={{ width: `${Math.max(2, Math.min(100, mods.progress.percent))}%` }} />
        </span>
      </p>
    );
  }
  if (!mods.notice) return null;
  return (
    <p className={mods.notice.kind === 'error' ? 'xs-note' : 'xs-mods-ok'} role={mods.notice.kind === 'error' ? 'alert' : 'status'}>
      <span>{mods.notice.text}</span>
      {mods.notice.action && (
        <button type="button" className="xs-btn xs-btn--outline xs-btn--sm" disabled={busy} onClick={mods.notice.action.run}>
          {mods.notice.action.label}
        </button>
      )}
      <button type="button" className="xs-link" onClick={mods.clearNotice}>
        {zh ? '知道了' : 'Dismiss'}
      </button>
    </p>
  );
}

/** 上一次操作的结果只属于做这件事的那一页：离开时收掉，免得跟到别的页面上去。 */
export function useNoticeScope() {
  const { clearNotice } = useMods();
  const clear = useRef(clearNotice);
  clear.current = clearNotice;
  useEffect(() => () => clear.current(), []);
}
