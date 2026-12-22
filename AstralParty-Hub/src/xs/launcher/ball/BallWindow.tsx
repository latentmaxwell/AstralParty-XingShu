import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { useTranslation } from '../../../i18n';
import { OFFICIAL_SUB_GROUPS, getLauncherModuleMeta, type ModSubGroup } from '../../../pages/launcher/launcherModMeta';
import { errorMessage } from '../../../pages/launcher/launcherModel';
import definitions from '../../../shared/launcherModules.json';
import { isTauriRuntime } from '../../../shared/runtime';
import { useScheme } from '../../scheme';
import '../../tokens.css';
import '../../base.css';
import '../launcher.css';
import './ball.css';

type ModuleState = 'enabled' | 'disabled' | 'not_installed' | 'not_selected';
type Group = 'all' | ModSubGroup;

interface Feature {
  id: string;
  name: string;
  description: string;
  group: ModSubGroup;
}

/** 后端 module_panel_snapshot 给的内容。 */
interface Snapshot {
  ready: boolean;
  gamePlatform?: string | null;
  gameRoot?: string | null;
  modules?: Array<{ id: string; name: string; description: string }>;
  states: Record<string, ModuleState>;
}

/** 只在浏览器里预览时用的样子；真窗口里一律读后端。 */
const PREVIEW: Snapshot = {
  ready: true,
  gamePlatform: 'STEAM_CN',
  gameRoot: 'Astral Party/8vJXn6CN',
  states: Object.fromEntries(definitions.map((item, index) => [item.id, index < 14 ? 'enabled' : index < 16 ? 'disabled' : 'not_installed'])),
};

function shortPath(root?: string | null): string {
  if (!root) return '';
  return root.replace(/\\/g, '/').split('/').filter(Boolean).slice(-2).join('/');
}

function Star({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 2l2.6 7.4L22 12l-7.4 2.6L12 22l-2.6-7.4L2 12l7.4-2.6z" fill="currentColor" />
    </svg>
  );
}

/**
 * 悬浮球：游戏开着时浮在最上面的小窗口。收起是一个小方块，点开是功能开关的清单。
 * 后端命令和旧的 ModulePanelWindow 用的是同一套（module_panel_snapshot / _toggle / _manage / _set_expanded / _open_main）。
 */
export function BallWindow() {
  const zh = useTranslation().locale === 'zh-CN';
  const { scheme } = useScheme();
  const tauri = isTauriRuntime();
  const [expanded, setExpanded] = useState(() => new URLSearchParams(window.location.search).get('preview') === 'expanded');
  const [group, setGroup] = useState<Group>('all');
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState('');
  const [snapshot, setSnapshot] = useState<Snapshot | null>(() => (tauri ? null : PREVIEW));
  const [loading, setLoading] = useState(false);
  const [resizing, setResizing] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [problem, setProblem] = useState('');
  const dragOrigin = useRef<{ x: number; y: number } | null>(null);
  const dragged = useRef(false);

  const load = useCallback(async () => {
    if (!tauri) return;
    setLoading(true);
    try {
      setSnapshot(await invoke<Snapshot>('module_panel_snapshot'));
      setProblem('');
    } catch (error) {
      setProblem(errorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [tauri]);

  useEffect(() => {
    if (!tauri) return;
    void load();
    const onFocus = () => void load();
    window.addEventListener('focus', onFocus);
    let mounted = true;
    let unlisten: (() => void) | undefined;
    void listen('xingshu:panel-target-changed', () => {
      if (mounted) void load();
    }).then((stop) => {
      if (mounted) unlisten = stop;
      else stop();
    });
    return () => {
      mounted = false;
      window.removeEventListener('focus', onFocus);
      unlisten?.();
    };
  }, [load, tauri]);

  const resize = async (next: boolean) => {
    if (resizing) return;
    setResizing(true);
    setProblem('');
    try {
      if (tauri) await invoke('module_panel_set_expanded', { expanded: next });
      setExpanded(next);
      if (next) void load();
    } catch (error) {
      setProblem(errorMessage(error));
    } finally {
      setResizing(false);
    }
  };

  const toggle = async (id: string, enable: boolean) => {
    if (busyId) return;
    setBusyId(id);
    setProblem('');
    try {
      const state = tauri ? await invoke<ModuleState>('module_panel_toggle', { modId: id, enabled: enable }) : enable ? 'enabled' : 'disabled';
      setSnapshot((previous) => (previous ? { ...previous, states: { ...previous.states, [id]: state } } : previous));
    } catch (error) {
      setProblem(errorMessage(error));
    } finally {
      setBusyId('');
    }
  };

  const manage = async (id: string) => {
    if (!tauri) return;
    setProblem('');
    try {
      await invoke('module_panel_manage', { modId: id });
      await resize(false);
    } catch (error) {
      setProblem(errorMessage(error));
    }
  };

  const openLauncher = async () => {
    if (!tauri) return;
    try {
      await invoke('module_panel_open_main');
    } catch (error) {
      setProblem(errorMessage(error));
    }
  };

  const closeBall = async () => {
    if (!tauri) {
      setExpanded(false);
      return;
    }
    try {
      await getCurrentWindow().close();
    } catch (error) {
      setProblem(errorMessage(error));
    }
  };

  const features = useMemo<Feature[]>(() => {
    const source = snapshot?.modules?.length ? snapshot.modules : definitions;
    return source.map(({ id, name, description }) => ({ id, name, description, group: getLauncherModuleMeta(id).group }));
  }, [snapshot?.modules]);

  const stateOf = useCallback((id: string): ModuleState => (snapshot?.gameRoot ? snapshot.states[id] || 'not_installed' : 'not_selected'), [snapshot]);

  const onCount = features.filter((item) => stateOf(item.id) === 'enabled').length;

  const shown = useMemo(() => {
    const text = query.trim().toLowerCase();
    return features.filter((item) => (group === 'all' || item.group === group) && (!text || `${item.name} ${item.description}`.toLowerCase().includes(text)));
  }, [features, group, query]);

  if (!expanded) {
    return (
      <div className="xs-root xs-ball-stage" data-xs-scheme={scheme}>
        <button
          type="button"
          className="xs-ball-square"
          aria-label={zh ? `打开星枢悬浮球，当前已启用 ${onCount} 个功能` : `Open the XingShu ball, ${onCount} features on`}
          title={problem || (zh ? '点击打开，按住可拖动到其他位置' : 'Click to open, hold to drag')}
          disabled={resizing}
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            dragged.current = false;
            dragOrigin.current = { x: event.screenX, y: event.screenY };
          }}
          onPointerMove={(event) => {
            const origin = dragOrigin.current;
            if (!origin || dragged.current) return;
            if (Math.hypot(event.screenX - origin.x, event.screenY - origin.y) > 5) {
              dragged.current = true;
              dragOrigin.current = null;
              if (tauri) void getCurrentWindow().startDragging().catch(() => {});
            }
          }}
          onPointerUp={() => {
            dragOrigin.current = null;
          }}
          onPointerCancel={() => {
            dragOrigin.current = null;
            dragged.current = false;
          }}
          onClick={() => {
            if (dragged.current) {
              dragged.current = false;
              return;
            }
            void resize(true);
          }}
        >
          <Star size={26} />
          {onCount > 0 && <span className="xs-ball-count">{onCount}</span>}
        </button>
      </div>
    );
  }

  const open = openId ? features.find((item) => item.id === openId) : undefined;
  const openState = open ? stateOf(open.id) : 'not_selected';
  const groups: Array<[Group, string]> = [
    ['all', zh ? `全部 ${features.length}` : `All ${features.length}`],
    ...OFFICIAL_SUB_GROUPS.map((item) => [item.id, `${zh ? item.labelZh : item.labelEn} ${features.filter((feature) => feature.group === item.id).length}`] as [Group, string]),
  ];
  const headline = !snapshot
    ? zh
      ? '正在读取功能状态…'
      : 'Reading feature states…'
    : !snapshot.gameRoot
      ? zh
        ? '还没选择游戏位置。'
        : 'No game location chosen yet.'
      : zh
        ? `已启用 ${onCount} 个功能，共 ${features.length} 个。`
        : `${onCount} of ${features.length} features are on.`;

  const stateWords = (state: ModuleState): string => {
    if (state === 'enabled') return zh ? '已启用' : 'On';
    if (state === 'disabled') return zh ? '已停用' : 'Off';
    if (state === 'not_installed') return zh ? '尚未安装' : 'Not installed';
    return zh ? '尚未选择游戏位置' : 'No game location';
  };

  return (
    <div
      className="xs-root xs-ball-panel"
      data-xs-scheme={scheme}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        if (open) setOpenId('');
        else void resize(false);
      }}
    >
      <header className="xs-ball-head">
        <div className="xs-ball-grip" data-tauri-drag-region>
          <span className="xs-ball-logo" data-tauri-drag-region>
            <Star size={14} />
          </span>
          <strong data-tauri-drag-region>{zh ? '星枢' : 'XingShu'}</strong>
        </div>
        <button type="button" className="xs-btn xs-btn--quiet xs-btn--sm" disabled={loading} onClick={() => void load()}>
          {loading ? (zh ? '正在刷新…' : 'Reading…') : zh ? '刷新' : 'Refresh'}
        </button>
        <button type="button" className="xs-btn xs-btn--quiet xs-btn--sm" disabled={resizing} onClick={() => void resize(false)}>
          {zh ? '收起' : 'Collapse'}
        </button>
        <button type="button" className="xs-btn xs-btn--quiet xs-btn--sm" onClick={() => void closeBall()}>
          {zh ? '关闭' : 'Close'}
        </button>
      </header>

      {problem && (
        <div className="xs-note xs-ball-problem" role="alert">
          <span>{problem}</span>
          <button type="button" className="xs-btn xs-btn--quiet xs-btn--sm" onClick={() => setProblem('')}>
            {zh ? '知道了' : 'Dismiss'}
          </button>
        </div>
      )}

      {!open ? (
        <div className="xs-ball-body">
          <h1 className="xs-ball-title">{headline}</h1>
          <input className="xs-input" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={zh ? '搜索功能' : 'Find a feature'} aria-label={zh ? '在功能中搜索' : 'Search features'} />
          <div className="xs-chip-row" role="group" aria-label={zh ? '按类别查看' : 'Filter by category'}>
            {groups.map(([id, text]) => (
              <button key={id} type="button" className={`xs-btn xs-btn--sm ${group === id ? 'xs-btn--primary' : 'xs-btn--outline'}`} aria-pressed={group === id} onClick={() => setGroup(id)}>
                {text}
              </button>
            ))}
          </div>
          {shown.length === 0 ? (
            <p className="xs-ball-empty">{zh ? '未找到匹配的功能。' : 'No feature matches.'}</p>
          ) : (
            <ul className="xs-rows xs-ball-list">
              {shown.map((item) => {
                const state = stateOf(item.id);
                const on = state === 'enabled';
                return (
                  <li className="xs-row" key={item.id}>
                    <button type="button" className="xs-ball-row" onClick={() => setOpenId(item.id)}>
                      <span className="xs-row-title">{item.name}</span>
                      <span className="xs-row-note">{state === 'enabled' || state === 'disabled' ? item.description : stateWords(state)}</span>
                    </button>
                    {state === 'enabled' || state === 'disabled' ? (
                      <button
                        type="button"
                        className="xs-switch"
                        role="switch"
                        aria-checked={on}
                        aria-label={zh ? `${on ? '停用' : '启用'}“${item.name}”` : `Turn ${item.name} ${on ? 'off' : 'on'}`}
                        disabled={Boolean(busyId)}
                        onClick={() => void toggle(item.id, !on)}
                      >
                        <span className="xs-switch-track" />
                      </button>
                    ) : state === 'not_installed' ? (
                      <button type="button" className="xs-btn xs-btn--outline xs-btn--sm" onClick={() => void manage(item.id)}>
                        {zh ? '前往启动器安装' : 'Install in launcher'}
                      </button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : (
        <div className="xs-ball-body">
          <button type="button" className="xs-btn xs-btn--quiet xs-btn--sm xs-ball-back" onClick={() => setOpenId('')}>
            {zh ? '← 返回全部功能' : '← All features'}
          </button>
          <h1 className="xs-ball-title">{open.name}</h1>
          <p className="xs-ball-desc">{open.description}</p>
          <p className="xs-ball-state">
            {zh ? `当前：${stateWords(openState)}。` : `Now: ${stateWords(openState)}.`}
            {snapshot && !snapshot.ready && snapshot.gameRoot && (zh ? '需先安装或更新星枢插件，开关才会生效。' : ' XingShu in the game has to be installed or updated before switches take effect.')}
          </p>
          <div className="xs-ball-actions">
            {(openState === 'enabled' || openState === 'disabled') && (
              <button type="button" className="xs-btn xs-btn--primary xs-btn--sm" disabled={Boolean(busyId)} onClick={() => void toggle(open.id, openState !== 'enabled')}>
                {busyId === open.id ? (zh ? '正在更改…' : 'Changing…') : openState === 'enabled' ? (zh ? '停用此功能' : 'Turn this feature off') : zh ? '启用此功能' : 'Turn this feature on'}
              </button>
            )}
            <button type="button" className="xs-btn xs-btn--outline xs-btn--sm" onClick={() => void manage(open.id)}>
              {zh ? '在启动器中查看此功能' : 'See this feature in the launcher'}
            </button>
          </div>
        </div>
      )}

      <footer className="xs-ball-foot">
        <span className="xs-ball-dir" title={snapshot?.gameRoot || undefined}>
          {snapshot?.gameRoot ? shortPath(snapshot.gameRoot) : zh ? '尚未选择游戏位置' : 'No game location'}
        </span>
        <button type="button" className="xs-btn xs-btn--outline xs-btn--sm" onClick={() => void openLauncher()}>
          {zh ? '打开启动器' : 'Open the launcher'}
        </button>
      </footer>
    </div>
  );
}
