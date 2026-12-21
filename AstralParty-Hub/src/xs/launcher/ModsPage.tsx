import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { OFFICIAL_SUB_GROUPS } from '../../pages/launcher/launcherModMeta';
import { MAX_PRESET_NAME } from '../../pages/launcher/modPresets';
import { usePendingDroppedModPaths } from '../../shared/modDropBridge';
import { WORKSHOP_CATEGORIES } from '../../shared/workshopClient';
import { useLaunch } from './launchController';
import { ModActions } from './ModActions';
import { useMods, type ModItem } from './modsController';

/**
 * 模组页（第二版）。
 * 左边一张清单：每行一个模组，右端一个开关。右边是选中模组的说明。
 * “去工坊找更多”把同一张清单换成工坊里还没装的模组，开关换成“安装”。
 */

type Menu = 'presets' | 'more' | null;

function sourceTag(item: ModItem, zh: boolean): string {
  if (item.source === 'official') return '';
  if (item.source === 'local') return zh ? '从文件导入' : 'Imported';
  return item.containsCode ? (zh ? '社区 · 含代码' : 'Community · has code') : zh ? '社区' : 'Community';
}

export function ModsPage() {
  const mods = useMods();
  const launch = useLaunch();
  const { zh } = mods;
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [droppedPaths] = usePendingDroppedModPaths();
  const inWorkshop = params.get('view') === 'workshop';

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [selectedKey, setSelectedKey] = useState('');
  const [menu, setMenu] = useState<Menu>(null);
  const [presetName, setPresetName] = useState('');
  const [presetError, setPresetError] = useState('');
  const [confirmUninstall, setConfirmUninstall] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // 把文件拖进窗口、或者旧地址带着“检测本地包”过来时，转到导入页。
  useEffect(() => {
    const section = params.get('section');
    if (droppedPaths.length || section === 'inspect' || section === 'local') navigate('/extensions/import', { replace: true });
  }, [droppedPaths, params, navigate]);

  useEffect(() => {
    const slug = params.get('module');
    if (slug && /^[a-z0-9-]{2,64}$/.test(slug)) setSelectedKey(`xingshu.launcher.${slug}`);
  }, [params]);

  useEffect(() => {
    setFilter('all');
    setQuery('');
  }, [inWorkshop]);

  useEffect(() => {
    if (!menu) return;
    const onPointerDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenu(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenu(null);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menu]);

  useEffect(() => {
    if (menu !== 'more') setConfirmUninstall(false);
  }, [menu]);

  const hasCommunity = mods.mine.some((item) => item.group === 'community');
  const filters = inWorkshop
    ? WORKSHOP_CATEGORIES.map((cat) => ({ id: cat.id as string, label: zh ? cat.labelZh.replace(' Mod', '') : cat.labelEn }))
    : [
        { id: 'all', label: zh ? '全部' : 'All' },
        { id: 'on', label: zh ? '已打开' : 'On' },
        ...OFFICIAL_SUB_GROUPS.map((group) => ({ id: group.id as string, label: zh ? group.labelZh : group.labelEn })),
        ...(hasCommunity ? [{ id: 'community', label: zh ? '社区和导入' : 'Community' }] : []),
      ];

  const list = useMemo(() => {
    const source = inWorkshop ? mods.workshop.filter((item) => !item.mine) : mods.mine;
    const needle = query.trim().toLowerCase();
    return source.filter((item) => {
      if (inWorkshop) {
        if (filter !== 'all' && item.category !== filter) return false;
      } else if (filter === 'on') {
        if (!item.enabled) return false;
      } else if (filter !== 'all' && item.group !== filter) {
        return false;
      }
      return !needle || `${item.name} ${item.brief} ${item.author}`.toLowerCase().includes(needle);
    });
  }, [filter, inWorkshop, mods.mine, mods.workshop, query]);

  const selected = list.find((item) => item.key === selectedKey) ?? list[0];
  const busy = Boolean(mods.pendingKey);
  const noGame = !launch.installationId && !launch.target.busy;
  const needCore = Boolean(launch.installationId) && launch.disk && !launch.hasPlugin && launch.disk.state === 'installable';

  const savePreset = () => {
    const error = mods.savePreset(presetName);
    setPresetError(error);
    if (!error) setPresetName('');
  };

  return (
    <div className="xs-mods">
      <div className="xs-mods-main">
        <div className="xs-mods-head">
          {inWorkshop ? (
            <div className="xs-mods-title">
              <button type="button" className="xs-link" onClick={() => setParams({})}>
                {zh ? '← 回到我的模组' : '← Back to my mods'}
              </button>
              <h1 className="xs-h-page">{zh ? '工坊' : 'Workshop'}</h1>
            </div>
          ) : (
            <h1 className="xs-h-page xs-mods-title">{zh ? '模组' : 'Mods'}</h1>
          )}

          <label className="xs-search">
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.5-3.5" />
            </svg>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              aria-label={zh ? '搜索模组' : 'Search mods'}
              placeholder={zh ? '搜索' : 'Search'}
            />
          </label>

          {!inWorkshop && (
            <div className="xs-pop-host xs-mods-menus" ref={menuRef}>
              <button
                type="button"
                className="xs-btn xs-btn--quiet"
                aria-expanded={menu === 'presets'}
                onClick={() => setMenu((open) => (open === 'presets' ? null : 'presets'))}
              >
                {zh ? '方案' : 'Presets'}
              </button>
              <button
                type="button"
                className="xs-btn xs-btn--quiet"
                aria-expanded={menu === 'more'}
                onClick={() => setMenu((open) => (open === 'more' ? null : 'more'))}
              >
                {zh ? '更多' : 'More'}
              </button>

              {menu === 'presets' && (
                <div className="xs-pop xs-mods-pop" role="dialog" aria-label={zh ? '模组方案' : 'Mod presets'}>
                  <h2 className="xs-h-section">{zh ? '模组方案' : 'Mod presets'}</h2>
                  <p className="xs-muted xs-small">
                    {zh ? '把现在这一整套开关存下来，以后一键换回来。' : 'Save the current set of switches and bring it back in one click.'}
                  </p>
                  {mods.presets.length > 0 && (
                    <ul className="xs-rows xs-mods-presets">
                      {mods.presets.map((preset) => (
                        <li key={preset.name} className="xs-row">
                          <div className="xs-row-main">
                            <span className="xs-row-title">{preset.name}</span>
                            <span className="xs-row-note">
                              {preset.name === mods.activePreset
                                ? zh ? '现在用的就是这套' : 'In use now'
                                : zh ? `开 ${preset.enabledKeys.length} 个模组` : `${preset.enabledKeys.length} mods on`}
                            </span>
                          </div>
                          <button
                            type="button"
                            className="xs-btn xs-btn--outline xs-btn--sm"
                            disabled={busy || preset.name === mods.activePreset}
                            onClick={() => void mods.applyPreset(preset)}
                          >
                            {zh ? '换成这套' : 'Use'}
                          </button>
                          <button type="button" className="xs-btn xs-btn--quiet xs-btn--sm" onClick={() => mods.deletePreset(preset.name)}>
                            {zh ? '删除' : 'Delete'}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  <form
                    className="xs-mods-preset-form"
                    onSubmit={(event) => {
                      event.preventDefault();
                      savePreset();
                    }}
                  >
                    <input
                      className="xs-input"
                      value={presetName}
                      maxLength={MAX_PRESET_NAME}
                      onChange={(event) => setPresetName(event.target.value)}
                      aria-label={zh ? '方案的名字' : 'Preset name'}
                      placeholder={zh ? '起个名字，比如“直播”' : 'Name it, e.g. “Streaming”'}
                    />
                    <button type="submit" className="xs-btn xs-btn--primary" disabled={!mods.canSavePreset || !presetName.trim()}>
                      {zh ? '存成方案' : 'Save'}
                    </button>
                  </form>
                  {presetError && (
                    <p className="xs-mods-error" role="alert">
                      {presetError}
                    </p>
                  )}
                </div>
              )}

              {menu === 'more' && (
                <div className="xs-pop xs-mods-pop xs-mods-pop--menu" role="menu">
                  <button type="button" role="menuitem" className="xs-menu-item" onClick={() => navigate('/extensions/import')}>
                    {zh ? '从文件安装模组' : 'Install a mod from a file'}
                  </button>
                  <button type="button" role="menuitem" className="xs-menu-item" disabled={!mods.ready} onClick={mods.openFolder}>
                    {zh ? '打开模组文件夹' : 'Open the mods folder'}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="xs-menu-item"
                    disabled={!mods.ready || busy}
                    onClick={() => {
                      setMenu(null);
                      void mods.enableAllOfficial();
                    }}
                  >
                    {zh ? '打开全部官方模组' : 'Turn on every official mod'}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="xs-menu-item"
                    disabled={!mods.ready || busy}
                    onClick={() => {
                      setMenu(null);
                      void mods.disableAllOfficial();
                    }}
                  >
                    {zh ? '关掉全部官方模组' : 'Turn off every official mod'}
                  </button>
                  {launch.hasPlugin && (
                    <button
                      type="button"
                      role="menuitem"
                      className="xs-menu-item"
                      disabled={busy}
                      onClick={() => {
                        if (!confirmUninstall) {
                          setConfirmUninstall(true);
                          return;
                        }
                        setMenu(null);
                        void mods.uninstallCore();
                      }}
                    >
                      {confirmUninstall
                        ? zh ? '再点一次，确认卸载并还原成原版游戏' : 'Click again to remove and restore the vanilla game'
                        : zh ? '卸载星枢插件' : 'Remove the XingShu plugin'}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {!inWorkshop && (
            <button type="button" className="xs-btn xs-btn--outline" onClick={() => setParams({ view: 'workshop' })}>
              {zh ? '去工坊找更多' : 'Find more in the workshop'}
            </button>
          )}
        </div>

        <div className="xs-filters" role="group" aria-label={zh ? '分类' : 'Categories'}>
          {filters.map((entry) => (
            <button key={entry.id} type="button" className="xs-filter" aria-pressed={filter === entry.id} onClick={() => setFilter(entry.id)}>
              <span className="xs-dot" aria-hidden="true" />
              <span className="xs-hold" data-label={entry.label}>
                {entry.label}
              </span>
            </button>
          ))}
        </div>

        <div className="xs-mods-status" aria-live="polite">
          {noGame && (
            <p className="xs-note">
              <span>{zh ? '还没选游戏位置，现在只能看，不能开关。' : 'No game folder yet, so switches are locked.'}</span>
              <button type="button" className="xs-btn xs-btn--outline xs-btn--sm" onClick={() => launch.setLocationOpen(true)}>
                {zh ? '选择游戏位置' : 'Pick the folder'}
              </button>
            </p>
          )}
          {!noGame && !inWorkshop && (needCore || launch.componentUpdate) && !mods.notice?.action && (
            <p className="xs-note">
              <span>
                {launch.componentUpdate
                  ? zh
                    ? `星枢插件有新版本${launch.availableComponentVersion ? ` ${launch.availableComponentVersion}` : ''}。`
                    : 'A newer XingShu plugin is available.'
                  : zh
                    ? '官方模组要装上星枢插件才会在游戏里生效。启动游戏时会自动装，也可以现在装。'
                    : 'Official mods need the XingShu plugin. It installs automatically on launch, or you can install it now.'}
              </span>
              <button type="button" className="xs-btn xs-btn--outline xs-btn--sm" disabled={busy} onClick={() => void mods.installCore()}>
                {launch.componentUpdate ? (zh ? '现在升级' : 'Upgrade now') : zh ? '现在安装' : 'Install now'}
              </button>
            </p>
          )}
          {mods.progress && (
            <p className="xs-mods-progress">
              <span>{mods.progress.detail}</span>
              <span className="xs-mods-progress-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(mods.progress.percent)}>
                <i style={{ width: `${Math.max(2, Math.min(100, mods.progress.percent))}%` }} />
              </span>
            </p>
          )}
          {mods.notice && !mods.progress && (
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
          )}
        </div>

        <section className="xs-mods-list" aria-label={zh ? '模组列表' : 'Mod list'}>
          {list.map((item) => {
            const picked = item.key === selected?.key;
            const tag = sourceTag(item, zh);
            return (
              <div key={item.key} className="xs-mod-row">
                <button type="button" className="xs-mod-pick" aria-pressed={picked} onClick={() => setSelectedKey(item.key)}>
                  <span className={`xs-tile${picked ? ' xs-tile--on' : ''}`} aria-hidden="true">
                    {Array.from(item.name)[0]}
                  </span>
                  <span className="xs-mod-text">
                    <span className="xs-mod-name">
                      <span className="xs-row-title">{item.name}</span>
                      {tag && <span className="xs-tag">{tag}</span>}
                      {item.hasUpdate && <span className="xs-tag">{zh ? '有新版本' : 'Update'}</span>}
                      {item.adaptation && <span className="xs-tag">{zh ? '要重新适配' : 'Needs re-adapting'}</span>}
                    </span>
                    <span className="xs-mod-brief">{mods.pendingKey === item.key ? (zh ? '正在处理…' : 'Working…') : item.adaptation || item.brief}</span>
                  </span>
                </button>
                {inWorkshop ? (
                  <button
                    type="button"
                    className="xs-btn xs-btn--outline xs-btn--sm"
                    disabled={busy || !item.canInstall}
                    onClick={() => {
                      setSelectedKey(item.key);
                      void mods.install(item);
                    }}
                  >
                    {zh ? '安装' : 'Install'}
                  </button>
                ) : (
                  <button
                    type="button"
                    role="switch"
                    className="xs-switch"
                    aria-checked={item.enabled}
                    aria-label={`${item.enabled ? (zh ? '停用' : 'Turn off ') : zh ? '启用' : 'Turn on '}${item.name}`}
                    disabled={busy || !item.canSwitch}
                    onClick={() => void mods.toggle(item)}
                  >
                    <span className="xs-switch-track" />
                  </button>
                )}
              </div>
            );
          })}
          {list.length === 0 && (
            <p className="xs-mods-empty xs-muted">
              {inWorkshop && mods.workshopLoading
                ? zh ? '正在读工坊的清单…' : 'Loading the workshop…'
                : inWorkshop && mods.workshopError
                  ? zh ? `工坊现在连不上：${mods.workshopError}` : `The workshop is unreachable: ${mods.workshopError}`
                  : query.trim()
                    ? zh ? `没有找到“${query.trim()}”。` : `Nothing matches “${query.trim()}”.`
                    : inWorkshop
                      ? zh ? '工坊里这一类的模组你都装了。' : 'You already have every mod in this category.'
                      : filter === 'on'
                        ? zh ? '现在没有打开的模组，游戏会以原版启动。' : 'No mods are on. The game will launch vanilla.'
                        : zh ? '这一类还没有模组。' : 'No mods in this category yet.'}
            </p>
          )}
        </section>
      </div>

      {selected && (
        <aside className="xs-card xs-mod-detail" aria-label={zh ? '模组详情' : 'Mod details'}>
          <div className="xs-mod-banner">
            <span className="xs-serif" aria-hidden="true">
              {Array.from(selected.name)[0]}
            </span>
            <span className="xs-mod-badge">{sourceTag(selected, zh) || (zh ? '官方' : 'Official')}</span>
          </div>
          <div className="xs-mod-body">
            <div className="xs-mod-heading">
              <h2>{selected.name}</h2>
              <span className="xs-muted xs-small">
                {[
                  selected.author,
                  selected.source === 'official'
                    ? zh ? '随星枢更新' : 'Updates with XingShu'
                    : selected.installedVersion || selected.version
                      ? `${zh ? '版本' : 'v'} ${selected.installedVersion || selected.version}`
                      : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </div>
            <p className="xs-mod-desc">{selected.brief}</p>
            {selected.adaptation && (
              <p className="xs-mod-desc xs-mod-hint" role="status">
                {zh ? `要重新适配：${selected.adaptation}` : `Needs re-adapting: ${selected.adaptation}`}
              </p>
            )}
            {selected.hasInGameSettings && (
              <p className="xs-mod-desc xs-mod-hint">
                {zh ? `想调设置：进游戏点悬浮球，在功能中心找“${selected.name}”。` : `To adjust it: open the floating ball in game and find “${selected.name}”.`}
              </p>
            )}
            <ModActions item={selected} />
            {selected.workshopId && selected.source !== 'official' && (
              <Link className="xs-link" to={`/mod/${encodeURIComponent(selected.workshopId)}`}>
                {zh ? '看完整介绍、截图和更新记录' : 'Full description, screenshots and changelog'}
              </Link>
            )}
          </div>
        </aside>
      )}
    </div>
  );
}
