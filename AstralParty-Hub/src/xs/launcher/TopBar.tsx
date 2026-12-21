import React, { useEffect, useRef, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { Copy, Minus, Square, X } from 'lucide-react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from '../../i18n';
import {
  logoutPlatformAccount,
  openCreateProjectModal,
  openPlatformAuthModal,
  usePlatformAccount,
} from '../../shared/platformAccountClient';
import { isTauriRuntime } from '../../shared/runtime';
import { resolveRouteMeta, type TabKey } from './routeMeta';

/** 标志：深色方块里一颗黄色四角星。 */
export function XsMark({ size = 30 }: { size?: number }) {
  return (
    <span className="xs-mark" style={{ width: size, height: size }} aria-hidden="true">
      <svg width={size * 0.54} height={size * 0.54} viewBox="0 0 24 24">
        <path d="M12 2l2.6 7.4L22 12l-7.4 2.6L12 22l-2.6-7.4L2 12l7.4-2.6z" fill="currentColor" />
      </svg>
    </span>
  );
}

function AccountAvatar({ name, avatarUrl }: { name: string; avatarUrl?: string | null }) {
  if (avatarUrl) return <img className="xs-avatar" src={avatarUrl} alt="" />;
  return (
    <span className="xs-avatar" aria-hidden="true">
      {Array.from(name.trim())[0] ?? '星'}
    </span>
  );
}

const NAV: Array<{ key: TabKey; to: string; zh: string; en: string }> = [
  { key: 'home', to: '/dashboard', zh: '主页', en: 'Home' },
  { key: 'mods', to: '/extensions/launcher', zh: '模组', en: 'Mods' },
  { key: 'data', to: '/data', zh: '数据', en: 'Data' },
  { key: 'tools', to: '/tools', zh: '工具与记录', en: 'Tools & records' },
];

/**
 * 顶栏：标志、四个去处、设置、账号。窗口没有系统标题栏，所以拖动窗口和最小化、关闭也在这里。
 * 进到某个具体工具时，左边的标志换成“返回”和这一页的名字。
 */
export function TopBar() {
  const zh = useTranslation().locale === 'zh-CN';
  const { pathname, search, state } = useLocation();
  const navigate = useNavigate();
  const { user, gameBindings, loaded, recoveryPending } = usePlatformAccount();
  const recovering = !user && (!loaded || recoveryPending);
  const { tab, subPage } = resolveRouteMeta(pathname, search);
  // 从工坊点进模组介绍时，返回键回工坊，不回“我的模组”。来路由进来的那个链接带着。
  const from = (state as { xsBack?: { to?: unknown; zh?: unknown; en?: unknown } } | null)?.xsBack;
  const cameFrom = from && typeof from.to === 'string' && from.to.startsWith('/') ? from : null;
  const back = subPage
    ? {
        to: cameFrom ? String(cameFrom.to) : subPage.backTo,
        label: zh ? (cameFrom && typeof cameFrom.zh === 'string' ? cameFrom.zh : subPage.backZh) : cameFrom && typeof cameFrom.en === 'string' ? cameFrom.en : subPage.backEn,
      }
    : null;

  const [maximized, setMaximized] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const accountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let disposed = false;
    let unlisten: undefined | (() => void);
    try {
      const appWindow = getCurrentWindow();
      const sync = () => {
        Promise.resolve(appWindow?.isMaximized?.())
          .then((value) => {
            if (!disposed && typeof value === 'boolean') setMaximized(value);
          })
          .catch(() => {});
      };
      sync();
      Promise.resolve(appWindow?.onResized?.(sync))
        .then((stop) => {
          if (!stop) return;
          if (disposed) stop();
          else unlisten = stop;
        })
        .catch(() => {});
    } catch {
      // 浏览器预览里没有窗口接口。
    }
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname, user?.id]);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (accountRef.current && !accountRef.current.contains(event.target as Node)) setMenuOpen(false);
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

  const runWindowAction = (action: 'minimize' | 'toggleMaximize' | 'close') => {
    if (!isTauriRuntime()) return;
    try {
      const appWindow = getCurrentWindow();
      const fn = appWindow?.[action];
      if (typeof fn !== 'function') return;
      Promise.resolve(fn.call(appWindow))
        .then(() => (action === 'toggleMaximize' ? appWindow.isMaximized() : undefined))
        .then((value) => {
          if (typeof value === 'boolean') setMaximized(value);
        })
        .catch(() => {});
    } catch {
      // 浏览器预览里没有窗口接口。
    }
  };

  // 按住顶栏的空白处拖动窗口，双击最大化。
  const handleHeaderMouseDown = (event: React.MouseEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    const target = event.target as Element | null;
    if (target?.closest('button, a, input, select, textarea, [role="button"], [role="dialog"], [role="menu"], [data-no-drag]')) return;
    event.preventDefault();
    if (!isTauriRuntime()) return;
    try {
      const appWindow = getCurrentWindow();
      if (event.detail === 2) Promise.resolve(appWindow.toggleMaximize()).catch(() => {});
      else Promise.resolve(appWindow.startDragging()).catch(() => {});
    } catch {
      // 同上。
    }
  };

  return (
    <header className="xs-topbar" data-tauri-drag-region onMouseDown={handleHeaderMouseDown}>
      {/* 返回键放在窗口最左上角的留白里：大家都在这儿找“返回”，而且标志和导航不用给它让位置。 */}
      {back && (
        <Link className="xs-back" to={back.to} aria-label={back.label} title={back.label}>
          <span aria-hidden="true">←</span>
        </Link>
      )}

      <Link className="xs-wordmark" to="/dashboard" aria-label={zh ? '星枢，回到主页' : 'XingShu, back to home'}>
        <XsMark />
        <span>{zh ? '星枢' : 'XingShu'}</span>
      </Link>

      <nav className="xs-nav" aria-label={zh ? '主导航' : 'Main'}>
        {NAV.map((item) => {
          const current = tab === item.key;
          return (
            <NavLink key={item.key} to={item.to} className={`xs-nav-item${current ? ' is-current' : ''}`} aria-current={current ? 'page' : undefined}>
              {current && <span className="xs-dot" aria-hidden="true" />}
              <span className="xs-hold" data-label={zh ? item.zh : item.en}>
                {zh ? item.zh : item.en}
              </span>
            </NavLink>
          );
        })}
      </nav>

      {/* 二级页面的名字跟在导航后面；返回键在窗口最左上角（见上面）。 */}
      {subPage && (
        <div className="xs-topbar-sub">
          <span className="xs-topbar-title">{zh ? subPage.titleZh : subPage.titleEn}</span>
        </div>
      )}

      <div className="xs-topbar-right" data-no-drag>
        <NavLink
          to="/settings"
          className={`xs-nav-item${tab === 'settings' ? ' is-current' : ''}`}
          aria-current={tab === 'settings' ? 'page' : undefined}
        >
          {tab === 'settings' && <span className="xs-dot" aria-hidden="true" />}
          <span className="xs-hold" data-label={zh ? '设置' : 'Settings'}>
            {zh ? '设置' : 'Settings'}
          </span>
        </NavLink>

        <div className="xs-pop-host" ref={accountRef}>
          {recovering ? (
            <button type="button" className="xs-account" onClick={() => navigate('/platform-account')}>
              {recoveryPending ? (zh ? '登录没恢复，点这里重试' : 'Sign-in not restored, retry') : zh ? '正在恢复登录…' : 'Restoring sign-in…'}
            </button>
          ) : !user ? (
            <button type="button" className="xs-account" onClick={() => openPlatformAuthModal('login')}>
              {zh ? '登录' : 'Sign in'}
            </button>
          ) : (
            <>
              <button
                type="button"
                className="xs-account"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((open) => !open)}
              >
                <AccountAvatar name={user.displayName || user.username} avatarUrl={user.avatarUrl} />
                <span className="xs-account-name">{user.displayName}</span>
              </button>
              {menuOpen && (
                <div className="xs-pop xs-account-pop" role="menu">
                  <div className="xs-account-head">
                    <strong>{user.displayName}</strong>
                    <span className="xs-muted xs-small">
                      {zh ? `绑定了 ${gameBindings.length} 个游戏账号` : `${gameBindings.length} linked game accounts`}
                    </span>
                  </div>
                  <button type="button" role="menuitem" className="xs-menu-item" onClick={() => navigate('/platform-account?tab=profile')}>
                    {zh ? '我的星枢账号' : 'My XingShu account'}
                  </button>
                  <button type="button" role="menuitem" className="xs-menu-item" onClick={() => navigate('/platform-account?tab=game-bindings')}>
                    {zh ? '绑定游戏账号' : 'Link game accounts'}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="xs-menu-item"
                    onClick={() => {
                      setMenuOpen(false);
                      openCreateProjectModal();
                    }}
                  >
                    {zh ? '发布我做的模组' : 'Publish a mod I made'}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="xs-menu-item"
                    onClick={() => {
                      setMenuOpen(false);
                      void logoutPlatformAccount();
                    }}
                  >
                    {zh ? '退出登录' : 'Sign out'}
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        <div className="xs-window-controls">
          <button type="button" aria-label={zh ? '最小化' : 'Minimize'} onClick={() => runWindowAction('minimize')}>
            <Minus size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label={maximized ? (zh ? '还原窗口' : 'Restore window') : zh ? '最大化' : 'Maximize'}
            onClick={() => runWindowAction('toggleMaximize')}
          >
            {maximized ? <Copy size={13} aria-hidden="true" /> : <Square size={12} aria-hidden="true" />}
          </button>
          <button type="button" className="is-close" aria-label={zh ? '关闭' : 'Close'} onClick={() => runWindowAction('close')}>
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  );
}
