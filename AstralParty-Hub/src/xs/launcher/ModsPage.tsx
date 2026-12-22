import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { OFFICIAL_SUB_GROUPS } from '../../pages/launcher/launcherModMeta';
import { usePendingDroppedModPaths } from '../../shared/modDropBridge';
import { WORKSHOP_CATEGORIES } from '../../shared/workshopClient';
import { useLaunch } from './launchController';
import { useLaunchNotes } from './launchNotes';
import { ModActions, ModsNotices, NoteStrip, useNoticeScope } from './ModActions';
import { PresetStrip, PresetsView } from './ModPresets';
import { CORE_KEY, useMods, type ModItem } from './modsController';
import { readWebOpen, type WebOpenState } from './webOpen';

/**
 * 模组页（第二版）。
 * 左边一张清单：每行一个模组，右端一个开关。右边是选中模组的说明。
 * “去工坊找更多”把同一张清单换成工坊里还没装的模组，开关换成“安装”。
 * 点一下某一行是选中它（右边出说明）；选中的那一行再点一下，进它的完整介绍页，所以双击也能进。
 * 标题下面是方案条；“管理方案”是这一页的第三个样子（?view=presets）。
 */

type View = 'mine' | 'workshop';

/** 从介绍页回来时，还停在刚才看的那个模组和那个分类上。只在这次打开期间记着。 */
const remembered: Record<View, { key: string; filter: string; query: string }> = {
  mine: { key: '', filter: 'all', query: '' },
  workshop: { key: '', filter: 'all', query: '' },
};

function sourceTag(item: ModItem, zh: boolean): string {
  if (item.source === 'official') return '';
  if (item.source === 'local') return zh ? '从文件导入' : 'Imported';
  return item.containsCode ? (zh ? '社区 · 含代码' : 'Community · has code') : zh ? '社区' : 'Community';
}

/** 网页上“复制 ID”复制的是模组的编号或网址里的名字，网页会让玩家拿它来这里搜，所以这两样也认。 */
function matchesQuery(item: ModItem, needle: string): boolean {
  return !needle || `${item.name} ${item.brief} ${item.author} ${item.id} ${item.slug ?? ''}`.toLowerCase().includes(needle);
}

export function ModsPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [droppedPaths] = usePendingDroppedModPaths();
  const view = params.get('view');

  // 把文件拖进窗口、或者旧地址带着“检测本地包”过来时，转到导入页。
  useEffect(() => {
    const section = params.get('section');
    if (droppedPaths.length || section === 'inspect' || section === 'local') navigate('/extensions/import', { replace: true });
  }, [droppedPaths, params, navigate]);

  // 从网页唤起、点名要看某个模组：转到它的介绍页。
  // state 要一直是同一个对象：每次重绘都换一个新的，Navigate 就会在介绍页载入完之前反复跳。
  const webOpen = useMemo(() => readWebOpen(params), [params]);
  const webState = useMemo<WebOpenState | undefined>(() => (webOpen ? { xsFromWeb: { version: webOpen.version } } : undefined), [webOpen]);
  if (webOpen) return <Navigate replace to={`/mod/${encodeURIComponent(webOpen.modRef)}`} state={webState} />;

  if (view === 'presets') return <PresetsView />;
  // 两张清单各记各的选中和分类，所以换的时候整块重来。
  return view === 'workshop' ? <ModsList key="workshop" view="workshop" /> : <ModsList key="mine" view="mine" />;
}

function ModsList({ view }: { view: View }) {
  const mods = useMods();
  const launch = useLaunch();
  const { zh } = mods;
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const inWorkshop = view === 'workshop';

  const [query, setQuery] = useState(remembered[view].query);
  const [filter, setFilter] = useState(remembered[view].filter);
  const [selectedKey, setSelectedKey] = useState(remembered[view].key);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmUninstall, setConfirmUninstall] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLElement>(null);
  useNoticeScope();

  useEffect(() => {
    remembered[view] = { key: selectedKey, filter, query };
  }, [filter, query, selectedKey, view]);

  // 回到这一页时，把刚才看的那一行滚回视野里。
  useEffect(() => {
    if (!remembered[view].key) return;
    listRef.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'center' });
    // 只在进来的那一下做。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const slug = params.get('module');
    if (!slug || !/^[a-z0-9-]{2,64}$/.test(slug)) return;
    // 上次留下的分类或搜索可能正好把它挡住，先清掉。
    setFilter('all');
    setQuery('');
    setSelectedKey(`xingshu.launcher.${slug}`);
  }, [params]);

  useEffect(() => {
    if (!menuOpen) {
      setConfirmUninstall(false);
      return;
    }
    const onPointerDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const hasCommunity = mods.mine.some((item) => item.group === 'community');
  const filters = inWorkshop
    ? WORKSHOP_CATEGORIES.map((cat) => ({ id: cat.id as string, label: zh ? cat.labelZh.replace(' Mod', '') : cat.labelEn }))
    : [
        { id: 'all', label: zh ? '全部' : 'All' },
        { id: 'on', label: zh ? '已启用' : 'Enabled' },
        ...OFFICIAL_SUB_GROUPS.map((group) => ({ id: group.id as string, label: zh ? group.labelZh : group.labelEn })),
        ...(hasCommunity ? [{ id: 'community', label: zh ? '社区和导入' : 'Community' }] : []),
      ];

  const { list, elsewhere } = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const available = mods.workshop.filter((item) => !item.mine);
    const found = (inWorkshop ? available : mods.mine).filter((item) => matchesQuery(item, needle));
    const shown = found.filter((item) => {
      if (filter === 'all') return true;
      if (inWorkshop) return item.category === filter;
      return filter === 'on' ? item.enabled : item.group === filter;
    });
    // 这里搜不到时，看看是不是在别的分类，或者在另一张清单里。
    const missing = Boolean(needle) && shown.length === 0;
    return {
      list: shown,
      elsewhere: {
        sameList: missing ? found.length : 0,
        otherList: missing && !found.length ? (inWorkshop ? mods.mine : available).filter((item) => matchesQuery(item, needle)).length : 0,
      },
    };
  }, [filter, inWorkshop, mods.mine, mods.workshop, query]);

  // 在模组页搜不到时会顺便看工坊里有没有。工坊清单没读到就看不全，得说出来，不然像是没有这个模组。
  const workshopUnread =
    inWorkshop || elsewhere.sameList || elsewhere.otherList
      ? ''
      : mods.workshopLoading
        ? zh ? '正在读取工坊清单…' : 'Still loading the workshop…'
        : mods.workshopError
          ? zh ? '无法连接工坊，搜索结果可能不完整。' : 'The workshop is unreachable, so results may be incomplete.'
          : '';

  const searchOtherList = () => {
    remembered[inWorkshop ? 'mine' : 'workshop'] = { key: '', filter: 'all', query };
    setParams(inWorkshop ? {} : { view: 'workshop' });
  };

  const selected = list.find((item) => item.key === selectedKey) ?? list[0];
  const busy = Boolean(mods.pendingKey);
  const noGame = !launch.installationId && !launch.target.busy;
  const needCore = Boolean(launch.installationId) && launch.disk && !launch.hasPlugin && launch.disk.state === 'installable';
  const { conflict, plugin } = useLaunchNotes();
  // 清单上方一次只说一件事：先说有冲突、插件装不上，再说有新版本、还没安装。
  // 下面的提示正说着插件的事、带着按钮时，这里不重复。别的带按钮的提示（应用方案后的“撤销”）不影响说明原因。
  const told = Boolean(mods.notice?.action) && (mods.notice?.about?.key === CORE_KEY || !(conflict || plugin));
  const strip =
    noGame || told
      ? null
      : conflict
        ? conflict
        : inWorkshop
          ? null
          : plugin
            ? plugin
            : launch.componentUpdate
              ? {
                  line: zh
                    ? `星枢插件有新版本${launch.availableComponentVersion ? ` ${launch.availableComponentVersion}` : ''}。`
                    : 'A newer XingShu plugin is available.',
                  action: zh ? '立即更新' : 'Upgrade now',
                  run: () => void mods.installCore(),
                }
              : needCore
                ? {
                    // 启用了要靠它的模组，启动时才会自动装。清单还没读完时不知道有没有，先照有的说，免得一会儿又变。
                    line: mods.enabledNeedCore || !mods.ready
                      ? zh
                        ? '官方模组需要安装星枢插件后才会在游戏中生效。启动游戏时会自动安装，也可以立即安装。'
                        : 'Official mods need the XingShu plugin. It installs automatically on launch, or you can install it now.'
                      : zh
                        ? '官方模组需要安装星枢插件后才会在游戏中生效，可以立即安装。'
                        : 'Official mods need the XingShu plugin. You can install it now.',
                    action: zh ? '立即安装' : 'Install now',
                    run: () => void mods.installCore(),
                  }
                : null;

  // 介绍页的返回键回到来的这张清单，不是一律回“我的模组”。
  const backState = {
    xsBack: inWorkshop
      ? { to: '/extensions/launcher?view=workshop', zh: '返回工坊', en: 'Back to the workshop' }
      : { to: '/extensions/launcher', zh: '返回模组', en: 'Back to mods' },
  };
  const openDetails = (item: ModItem, clicks: number) => {
    if (!item.workshopId) return;
    // 在已经选中的那行上双击：第一下就进了介绍页，第二下会落在新页面上，可能正好点到“安装”。把它吃掉。
    if (clicks < 2) {
      const swallow = (event: MouseEvent) => {
        event.preventDefault();
        event.stopPropagation();
      };
      window.addEventListener('click', swallow, { capture: true, once: true });
      window.setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 400);
    }
    navigate(`/mod/${encodeURIComponent(item.workshopId)}`, { state: backState });
  };

  const notMine = mods.workshop.filter((item) => !item.mine).length;
  const workshopHeadline = notMine
    ? zh ? `工坊里还有 ${notMine} 个你没安装的模组。` : `${notMine} mods in the workshop you have not installed.`
    : mods.workshopLoading
      ? zh ? '正在读取工坊清单…' : 'Loading the workshop…'
      : mods.workshopError
        ? zh ? '工坊现在无法连接。' : 'The workshop is unreachable.'
        : zh ? '工坊里的模组你都安装了。' : 'You have every mod in the workshop.';

  return (
    <div className="xs-mods">
      <div className="xs-mods-main">
        <div className="xs-mods-head">
          <h1 className="xs-h-page xs-mods-title">{inWorkshop ? workshopHeadline : zh ? '模组' : 'Mods'}</h1>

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
              <button type="button" className="xs-btn xs-btn--quiet" aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}>
                {zh ? '更多' : 'More'}
              </button>

              {menuOpen && (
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
                      setMenuOpen(false);
                      void mods.enableAllOfficial();
                    }}
                  >
                    {zh ? '启用全部官方模组' : 'Enable every official mod'}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="xs-menu-item"
                    disabled={!mods.ready || busy}
                    onClick={() => {
                      setMenuOpen(false);
                      void mods.disableAllOfficial();
                    }}
                  >
                    {zh ? '停用全部官方模组' : 'Disable every official mod'}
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
                        setMenuOpen(false);
                        void mods.uninstallCore();
                      }}
                    >
                      {confirmUninstall
                        ? zh ? '再次点击，确认卸载并还原插件替换的游戏文件' : 'Click again to remove it and restore the game file it replaced'
                        : zh ? '卸载星枢插件' : 'Remove the XingShu plugin'}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {!inWorkshop && (
            <button type="button" className="xs-btn xs-btn--outline" onClick={() => setParams({ view: 'workshop' })}>
              {zh ? '浏览工坊' : 'Find more in the workshop'}
            </button>
          )}
        </div>

        {!inWorkshop && <PresetStrip />}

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
              <span>{zh ? '尚未选择游戏位置，目前只能查看，无法更改开关。' : 'No game folder yet, so switches are locked.'}</span>
              <button type="button" className="xs-btn xs-btn--outline xs-btn--sm" onClick={() => launch.setLocationOpen(true)}>
                {zh ? '选择游戏位置' : 'Pick the folder'}
              </button>
            </p>
          )}
          {strip && <NoteStrip note={strip} />}
          <ModsNotices />
        </div>

        <section className="xs-mods-list" ref={listRef} aria-label={zh ? '模组列表' : 'Mod list'}>
          {list.map((item) => {
            const picked = item.key === selected?.key;
            const tag = sourceTag(item, zh);
            return (
              <div key={item.key} className="xs-mod-row">
                <button
                  type="button"
                  className="xs-mod-pick"
                  aria-pressed={picked}
                  title={picked && item.workshopId ? (zh ? '再次点击，查看完整介绍' : 'Click again for the full page') : undefined}
                  onClick={(event) => (picked ? openDetails(item, event.detail) : setSelectedKey(item.key))}
                >
                  <span className={`xs-tile${picked ? ' xs-tile--on' : ''}`} aria-hidden="true">
                    {Array.from(item.name)[0]}
                  </span>
                  <span className="xs-mod-text">
                    <span className="xs-mod-name">
                      <span className="xs-row-title">{item.name}</span>
                      {tag && <span className="xs-tag">{tag}</span>}
                      {item.hasUpdate && <span className="xs-tag">{zh ? '有新版本' : 'Update'}</span>}
                      {item.adaptation && <span className="xs-tag">{zh ? '需重新适配' : 'Needs re-adapting'}</span>}
                    </span>
                    <span className="xs-mod-brief">{mods.pendingKey === item.key ? (zh ? '正在处理…' : 'Working…') : item.adaptation || item.brief}</span>
                  </span>
                  {picked && item.workshopId && (
                    <span className="xs-mod-go" aria-hidden="true">
                      {zh ? '查看介绍' : 'Details'}
                    </span>
                  )}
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
                ? zh ? '正在读取工坊清单…' : 'Loading the workshop…'
                : inWorkshop && mods.workshopError
                  ? zh ? `无法连接工坊：${mods.workshopError}` : `The workshop is unreachable: ${mods.workshopError}`
                  : query.trim()
                    ? zh ? `未找到“${query.trim()}”。${workshopUnread}` : `Nothing matches “${query.trim()}”. ${workshopUnread}`
                    : inWorkshop
                      ? zh ? '此分类的工坊模组已全部安装。' : 'You already have every mod in this category.'
                      : filter === 'on'
                        ? launch.blocker?.kind === 'files' || launch.blocker?.kind === 'conflict'
                          ? zh ? '当前没有已启用的模组。' : 'No mods are on.'
                          : zh ? '当前没有已启用的模组，游戏将以原版启动。' : 'No mods are on. The game will launch vanilla.'
                        : zh ? '此分类暂无模组。' : 'No mods in this category yet.'}
            </p>
          )}
          {elsewhere.sameList > 0 && (
            <p className="xs-mods-elsewhere">
              <span>{zh ? `其他分类中有 ${elsewhere.sameList} 个符合的模组。` : `${elsewhere.sameList} matching in other categories.`}</span>
              <button type="button" className="xs-btn xs-btn--outline xs-btn--sm" onClick={() => setFilter('all')}>
                {zh ? '在全部分类中查看' : 'Show all categories'}
              </button>
            </p>
          )}
          {elsewhere.otherList > 0 && (
            <p className="xs-mods-elsewhere">
              <span>
                {inWorkshop
                  ? zh
                    ? `官方模组和已安装的模组在模组页中，有 ${elsewhere.otherList} 个符合。`
                    : `Official and installed mods are on the Mods page: ${elsewhere.otherList} matching.`
                  : zh
                    ? `工坊中有 ${elsewhere.otherList} 个符合的模组${mods.ready ? '尚未安装' : ''}。`
                    : `${elsewhere.otherList} matching in the workshop${mods.ready ? ', not installed yet' : ''}.`}
              </span>
              <button type="button" className="xs-btn xs-btn--outline xs-btn--sm" onClick={searchOtherList}>
                {inWorkshop ? (zh ? '在模组页中查看' : 'Show on the Mods page') : zh ? '在工坊中查看' : 'Show in the workshop'}
              </button>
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
                {zh ? `需重新适配：${selected.adaptation}` : `Needs re-adapting: ${selected.adaptation}`}
              </p>
            )}
            {selected.hasInGameSettings && (
              <p className="xs-mod-desc xs-mod-hint">
                {zh ? `如需调整设置：进入游戏后点击悬浮球，在功能中心找到“${selected.name}”。` : `To adjust it: open the floating ball in game and find “${selected.name}”.`}
              </p>
            )}
            <ModActions item={selected} />
            {selected.workshopId && (
              <Link className="xs-btn xs-btn--outline xs-mod-more" to={`/mod/${encodeURIComponent(selected.workshopId)}`} state={backState}>
                {zh ? '查看完整介绍、截图和更新记录' : 'Full description, screenshots and changelog'}
              </Link>
            )}
          </div>
        </aside>
      )}
    </div>
  );
}
