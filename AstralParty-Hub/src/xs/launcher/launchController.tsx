import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { useTranslation } from '../../i18n';
import { readNativeIdentity } from '../../shared/nativeCloudIdentity';
import { isTauriRuntime } from '../../shared/runtime';
import { warmHotHeroes } from './useHomeStats';
import { useWindowReturn } from './useWindowReturn';
import type { GameLaunchResult } from '../../shared/types';
import { extensionChannels, useExtensionTarget } from '../../pages/extensions/ExtensionWorkspace';
import {
  LAUNCH_TIPS_EN,
  LAUNCH_TIPS_ZH,
  type LaunchPhase,
  type LauncherDiskState,
  type LauncherSession,
  errorMessage,
  launchPhaseProgress,
  launcherAction,
  shortFolderName,
} from '../../pages/launcher/launcherModel';

/**
 * 启动游戏这件事的全部状态和动作。
 *
 * 以前它们写在主页组件里；现在启动栏固定在窗口底部、多个页面共用，
 * 所以挪到外壳这一层，主页和启动栏读的是同一份。检查、安装、启动、
 * 等待连接的顺序和调用的后端接口都没有变。
 */

export type GameAccount = { uid: string; nick?: string };
export type NodeState = 'ok' | 'info' | 'warn' | 'idle';

export interface ComponentProgress {
  channel: string;
  stage: string;
  downloadedBytes: number;
  totalBytes: number;
  percent: number;
  detail: string;
}

export interface PipelineNode {
  key: 'account' | 'directory' | 'component' | 'bridge';
  label: string;
  value: string;
  detail: string;
  state: NodeState;
}

const DISK_CACHE_TTL_MS = 30_000;
const cachedDiskByInstallId = new Map<string, { value: LauncherDiskState; at: number }>();
const cachedSessionByInstallId = new Map<string, LauncherSession>();

const channelShortNames: Record<string, string> = {
  STEAM_CN: 'Steam CN',
  STEAM_GLOBAL: 'Steam Global',
  TAPTAP: 'TapTap',
  BILIBILI: 'Bilibili',
  WEGAME: 'WeGame',
};

export function channelLabel(id: string, zh: boolean): string {
  if (!zh) return channelShortNames[id] ?? 'Astral Party';
  const name = extensionChannels.find(([channelId]) => channelId === id)?.[1] ?? '吉星派对';
  return name.replace(' Windows', '').replace('哔哩哔哩', 'B 站');
}

const stripComponentPrefix = (version?: string) => version?.replace(/^1\.0\.0-game-ui-/, '');

function useLaunchState(active: boolean) {
  const zh = useTranslation().locale === 'zh-CN';
  const target = useExtensionTarget();
  const installationId = target.selected?.id ?? '';

  const [diskRead, setDiskRead] = useState<{ id: string; value: LauncherDiskState } | undefined>(() => {
    if (!installationId) return undefined;
    const hit = cachedDiskByInstallId.get(installationId);
    return hit ? { id: installationId, value: hit.value } : undefined;
  });
  const [sessionRead, setSessionRead] = useState<{ id: string; value: LauncherSession } | undefined>(() => {
    if (!installationId) return undefined;
    const hit = cachedSessionByInstallId.get(installationId);
    return hit ? { id: installationId, value: hit } : undefined;
  });
  const disk = diskRead?.id === installationId ? diskRead.value : undefined;
  const session = sessionRead?.id === installationId ? sessionRead.value : undefined;
  const [account, setAccount] = useState<GameAccount | null>();
  const [accountError, setAccountError] = useState(false);
  const [phase, setPhase] = useState<LaunchPhase>('idle');
  const phaseRef = useRef<LaunchPhase>('idle');
  phaseRef.current = phase;
  const [componentProgress, setComponentProgress] = useState<ComponentProgress | null>(null);
  const [locationOpen, setLocationOpen] = useState(false);
  const [tipIndex, setTipIndex] = useState(0);
  const [problem, setProblem] = useState('');
  const [conflict, setConflict] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refreshes, setRefreshes] = useState(0);
  const [diskTick, setDiskTick] = useState(0);
  const forceCoreRefresh = useRef(false);
  const launching = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    readNativeIdentity(undefined, refreshes > 0)
      .then((nextAccount) => {
        if (alive) {
          setAccount(nextAccount);
          setAccountError(false);
        }
      })
      .catch(() => {
        if (alive) {
          setAccount(null);
          setAccountError(true);
        }
      });
    return () => {
      alive = false;
    };
  }, [refreshes]);

  useEffect(() => {
    setProblem('');
    setConflict(false);
    setPhase('idle');
    if (!installationId) return;
    const forceRefresh = forceCoreRefresh.current;
    forceCoreRefresh.current = false;
    const cachedDisk = cachedDiskByInstallId.get(installationId);
    if (cachedDisk) {
      setDiskRead({ id: installationId, value: cachedDisk.value });
    }
    if (refreshes === 0 && !forceRefresh && cachedDisk && Date.now() - cachedDisk.at < DISK_CACHE_TTL_MS) {
      return;
    }
    let alive = true;
    invoke<LauncherDiskState>('launcher_check', { installationId, forceRefresh })
      .then((value) => {
        cachedDiskByInstallId.set(installationId, { value, at: Date.now() });
        if (alive) setDiskRead({ id: installationId, value });
      })
      .catch((error) => {
        if (alive) {
          setDiskRead(undefined);
          setProblem(errorMessage(error));
        }
      });
    return () => {
      alive = false;
    };
  }, [installationId, refreshes]);

  // 悄悄重看一遍“星枢插件装没装、是哪个版本”：不清提示、不打断正在进行的启动。
  // 撤销了一次安装、或者用户离开窗口又回来之后用它，免得页面还说着旧状态。
  useEffect(() => {
    if (!diskTick || !installationId) return;
    let alive = true;
    invoke<LauncherDiskState>('launcher_check', { installationId, forceRefresh: false })
      .then((value) => {
        cachedDiskByInstallId.set(installationId, { value, at: Date.now() });
        if (alive) setDiskRead({ id: installationId, value });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [diskTick]);
  const recheck = () => {
    if (!launching.current) setDiskTick((count) => count + 1);
  };
  useWindowReturn(recheck, 10_000);

  // 只在启动栏看得见（或正在启动）的时候轮询游戏是否在运行，别的页面不打扰后端。
  const polling = active || busy;
  useEffect(() => {
    if (!installationId || !polling) return;
    const cachedSess = cachedSessionByInstallId.get(installationId);
    if (cachedSess) {
      setSessionRead({ id: installationId, value: cachedSess });
    }
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function poll() {
      if (!alive) return;
      if (typeof document !== 'undefined' && document.hidden) {
        timer = setTimeout(poll, 5000);
        return;
      }
      const result = await invoke<LauncherSession>('launcher_session', { installationId }).catch(() => undefined);
      if (!alive) return;
      if (result) {
        cachedSessionByInstallId.set(installationId, result);
      } else {
        cachedSessionByInstallId.delete(installationId);
      }
      setSessionRead(result ? { id: installationId, value: result } : undefined);
      if (result?.runtimeVersion) setPhase((previous) => (previous === 'waiting' ? 'connected' : previous));
      const delay = phaseRef.current === 'waiting' ? 2000 : 5000;
      timer = setTimeout(poll, delay);
    }
    const onVisibilityChange = () => {
      if (!document.hidden && alive) {
        if (timer) clearTimeout(timer);
        void poll();
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }
    void poll();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
    };
  }, [installationId, refreshes, polling]);

  useEffect(() => {
    if (!busy) setComponentProgress(null);
  }, [busy]);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let alive = true;
    let unlisten: (() => void) | undefined;
    void listen<ComponentProgress>('xingshu:component-install-progress', ({ payload }) => {
      if (!alive || !payload) return;
      setComponentProgress(payload);
    }).then((fn) => {
      if (!alive) fn();
      else unlisten = fn;
    });
    return () => {
      alive = false;
      if (unlisten) unlisten();
    };
  }, []);

  const tips = zh ? LAUNCH_TIPS_ZH : LAUNCH_TIPS_EN;

  useEffect(() => {
    if (!busy) return;
    const timer = setInterval(() => {
      setTipIndex((index) => (index + 1) % tips.length);
    }, 6500);
    return () => clearInterval(timer);
  }, [busy, tips.length]);

  const launch = async (behavior: 'install' | 'start' | 'both') => {
    if (!installationId || launching.current) return;
    launching.current = true;
    setLocationOpen(false);
    setTipIndex((index) => (index + 1) % tips.length);
    setBusy(true);
    setConflict(false);
    setProblem('');
    setPhase('checking');
    try {
      const current = await invoke<LauncherDiskState>('launcher_check', { installationId });
      if (!mounted.current) return;
      cachedDiskByInstallId.set(installationId, { value: current, at: Date.now() });
      setDiskRead({ id: installationId, value: current });
      if (behavior !== 'start' && current.state !== 'installed') {
        setPhase('installing');
        const installed = await invoke<LauncherDiskState>('launcher_install', { installationId });
        if (!mounted.current) return;
        cachedDiskByInstallId.set(installationId, { value: installed, at: Date.now() });
        setDiskRead({ id: installationId, value: installed });
      }
      if (behavior === 'install') {
        setPhase('idle');
        return;
      }
      setPhase('starting');
      const start = await invoke<GameLaunchResult>('launcher_start', { installationId });
      if (!mounted.current) return;
      if (!start.success && !start.alreadyRunning) throw new Error(start.message);
      setPhase('connecting');
      for (let attempt = 0; attempt < 14 && mounted.current; attempt++) {
        const value = await invoke<LauncherSession>('launcher_session', { installationId }).catch(() => undefined);
        if (!mounted.current) return;
        if (value) {
          cachedSessionByInstallId.set(installationId, value);
          setSessionRead({ id: installationId, value });
        }
        if (value?.runtimeVersion) {
          setPhase('connected');
          return;
        }
        // An official-only launch is complete when its process is confirmed.
        if (value?.running && behavior === 'start' && current.state !== 'installed') break;
        await new Promise((resolve) => setTimeout(resolve, 1100));
      }
      if (mounted.current) setPhase('waiting');
    } catch (error) {
      if (!mounted.current) return;
      setProblem(errorMessage(error));
      setConflict(Boolean(error && typeof error === 'object' && 'code' in error && error.code === 'CONFLICT_CONFIRM_REQUIRED'));
      setPhase('idle');
    } finally {
      launching.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  const refresh = async () => {
    forceCoreRefresh.current = true;
    await target.refresh(true);
    if (mounted.current) setRefreshes((count) => count + 1);
  };

  const openModulePanel = () => {
    void invoke('open_module_panel', { installationId: installationId || null }).catch((error) =>
      setProblem(errorMessage(error)),
    );
  };

  const channelShort = channelLabel(target.channel, zh);
  const action = launcherAction(disk, session);
  const componentUpdate = disk?.state === 'updateAvailable';
  const hasPlugin = disk?.state === 'installed' || componentUpdate;
  const installedComponentVersion = stripComponentPrefix(disk?.version);
  const availableComponentVersion = stripComponentPrefix(disk?.availableVersion);
  const folderShort = shortFolderName(target.selected?.install_path);

  const actionLabel = {
    checking: zh ? '正在检查游戏' : 'Checking game',
    running: zh ? '游戏正在运行' : 'Game running',
    start: zh ? '启动游戏' : 'Launch game',
    startOfficial: zh ? '启动游戏' : 'Launch game',
  }[action];

  const installingBytesText =
    phase === 'installing' && componentProgress && componentProgress.totalBytes > 0
      ? ` (${(componentProgress.downloadedBytes / 1048576).toFixed(1)} MB / ${(componentProgress.totalBytes / 1048576).toFixed(1)} MB)`
      : '';

  const progressText = {
    idle: '',
    checking: zh ? '正在核对安装位置' : 'Checking installation',
    installing:
      phase === 'installing' && componentProgress?.detail
        ? `${componentProgress.detail}${installingBytesText}`
        : zh
          ? '正在备份并安装星枢插件'
          : 'Backing up and installing',
    starting: zh ? '正在启动官方游戏' : 'Starting game',
    connecting: zh ? '等待游戏连接星枢' : 'Waiting for XingShu',
    connected: zh ? '星枢插件已连接' : 'XingShu plugin connected',
    waiting: zh ? '游戏已启动，进入大厅后会自动更新状态' : 'Game launched; status updates in the lobby',
  }[phase];

  const phasePercent =
    phase === 'installing' && componentProgress
      ? Math.max(launchPhaseProgress('checking'), componentProgress.percent)
      : launchPhaseProgress(phase);

  const diskLabel = disk
    ? {
        installed: zh ? '已安装' : 'Installed',
        installable: zh ? '未安装，纯净启动' : 'Not installed, clean launch',
        updateAvailable: zh
          ? `已安装旧版 ${installedComponentVersion || ''}`.trim()
          : `Installed ${installedComponentVersion || 'older'} (update available)`,
        incompatible: zh ? '资源版本需核对' : 'Version mismatch',
        resourceMissing: zh ? '需先进入游戏一次' : 'Open the game first',
        packageMissing: zh ? '缺少安装包' : 'Package missing',
        unsupported: zh ? '此渠道暂无插件' : 'Unsupported edition',
      }[disk.state]
    : installationId
      ? problem
        ? zh
          ? '检查未完成'
          : 'Check failed'
        : zh
          ? '检查中'
          : 'Checking'
      : zh
        ? '待选择游戏'
        : 'Choose an installation';

  const connectionLabel = session?.runtimeVersion
    ? zh
      ? '星枢插件已连接'
      : 'Plugin connected'
    : session?.running
      ? zh
        ? '游戏正在运行'
        : 'Game running'
      : session
        ? zh
          ? '游戏未运行'
          : 'Game stopped'
        : zh
          ? '待检测'
          : 'Pending detection';

  const accountLabel = accountError
    ? zh
      ? '暂时无法校验'
      : 'Check unavailable'
    : account === undefined
      ? zh
        ? '查询中'
        : 'Checking'
      : account
        ? zh
          ? '已连接'
          : 'Connected'
        : zh
          ? '未连接'
          : 'Not connected';

  const componentDetail =
    componentUpdate && installedComponentVersion && availableComponentVersion
      ? zh
        ? `已安装 ${installedComponentVersion}，可前往模组页更新到 ${availableComponentVersion} 或还原`
        : `${installedComponentVersion} → ${availableComponentVersion}`
      : installedComponentVersion
        ? zh
          ? `已安装 ${installedComponentVersion}`
          : `Installed ${installedComponentVersion}`
        : availableComponentVersion && disk?.state === 'installable'
          ? zh
            ? `可前往模组页选择安装 ${availableComponentVersion}`
            : `Optional in Mods (${availableComponentVersion})`
          : zh
            ? '纯净原版直接启动'
            : 'Pure vanilla launch';

  const uidMismatch = Boolean(account && session?.playerId && String(account.uid) !== session.playerId);

  const pipelineNodes: PipelineNode[] = [
    {
      key: 'account',
      label: zh ? '游戏账号' : 'Game account',
      value: accountLabel,
      detail: account
        ? account.nick
          ? `${account.nick} · UID ${account.uid}`
          : `UID ${account.uid}`
        : zh
          ? '可选：登录后同步云端数据'
          : 'Optional cloud data sync',
      state: account ? 'ok' : accountError ? 'warn' : 'idle',
    },
    {
      key: 'directory',
      label: zh ? '游戏位置' : 'Game folder',
      value: installationId ? folderShort || (zh ? '已选择' : 'Selected') : zh ? '尚未选择' : 'Not set',
      detail: target.selected?.install_path || (zh ? '在底部启动栏中选择或粘贴游戏位置' : 'Pick or paste a folder in the launch bar'),
      state: installationId ? 'ok' : 'warn',
    },
    {
      key: 'component',
      label: zh ? '星枢插件' : 'XingShu plugin',
      value: diskLabel,
      detail: componentDetail,
      state: disk?.state === 'installed' ? 'ok' : disk?.state === 'installable' || componentUpdate ? 'info' : disk ? 'warn' : 'idle',
    },
    {
      key: 'bridge',
      label: zh ? '局内连接' : 'In-game bridge',
      value: connectionLabel,
      detail: session?.runtimeVersion
        ? zh
          ? `运行时 ${session.runtimeVersion}`
          : `Runtime ${session.runtimeVersion}`
        : session?.playerId
          ? `UID ${session.playerId}`
          : zh
            ? '进入游戏大厅后自动连接'
            : 'Connects after entering the lobby',
      state: session?.runtimeVersion ? 'ok' : session?.running ? 'info' : 'idle',
    },
  ];

  return {
    zh,
    target,
    installationId,
    disk,
    session,
    account,
    accountError,
    phase,
    busy,
    problem,
    conflict,
    activeError: problem || target.error,
    locationOpen,
    setLocationOpen,
    tip: tips[tipIndex % tips.length],
    nextTip: () => setTipIndex((index) => (index + 1) % tips.length),
    launch,
    refresh,
    recheck,
    openModulePanel,
    channelShort,
    folderShort,
    action,
    actionLabel,
    progressText,
    phasePercent,
    hasPlugin: Boolean(hasPlugin),
    componentUpdate,
    installedComponentVersion,
    availableComponentVersion,
    diskLabel,
    connectionLabel,
    accountLabel,
    uidMismatch,
    pipelineNodes,
  };
}

export type LaunchController = ReturnType<typeof useLaunchState>;

const LaunchContext = createContext<LaunchController | null>(null);

export function LaunchProvider({ active, children }: { active: boolean; children: ReactNode }) {
  const value = useLaunchState(active);
  // 数据页右栏的全服出场率读一次要几秒，启动器打开后就在后台先读好。
  // 等 1.5 秒再读，让开刚打开时读游戏目录、读模组清单的那一阵。
  useEffect(() => {
    const timer = window.setTimeout(warmHotHeroes, 1500);
    return () => window.clearTimeout(timer);
  }, []);
  return <LaunchContext.Provider value={value}>{children}</LaunchContext.Provider>;
}

export function useLaunch(): LaunchController {
  const value = useContext(LaunchContext);
  if (!value) throw new Error('useLaunch must be used inside <LaunchProvider>');
  return value;
}
