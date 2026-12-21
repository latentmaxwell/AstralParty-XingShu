import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { api, type DroppedModRecord, type WorkshopLocalItemState } from '../../shared/api/tauri';
import officialModules from '../../shared/launcherModules.json';
import { isTauriRuntime } from '../../shared/runtime';
import { useWindowReturn } from './useWindowReturn';
import { detectWorkshopModUpdate } from '../../shared/workshopUpdate';
import {
  fetchWorkshopMods,
  reportOfficialModulesInstalled,
  reportWorkshopDownloadComplete,
  type WorkshopModItem,
} from '../../shared/workshopClient';
import { type ConflictInspectReport, type LauncherDiskState, errorMessage } from '../../pages/launcher/launcherModel';
import { getLauncherModuleMeta, normalizeModuleSlug, type ModSubGroup } from '../../pages/launcher/launcherModMeta';
import {
  MAX_PRESETS,
  MAX_PRESET_NAME,
  presetChanges,
  presetStorageKey,
  readPresets,
  type StoredPreset,
} from '../../pages/launcher/modPresets';
import { useLaunch } from './launchController';

/**
 * 模组的数据和操作，主页、启动栏、模组页共用这一份。
 * 把三种来源（星枢官方模组、工坊模组、从文件导入的模组）合成一张清单，
 * 对外只有“开 / 关 / 安装 / 卸载”这几个动作，页面不需要知道背后走的是哪条接口。
 */

/** 已经下线、不再显示的旧官方模组。 */
const RETIRED = new Set([
  'custom-lobby-bg',
  'monster-action',
  'auto-social',
  'monster-targeting',
  'monster-cooldown',
  'monster-skill-cd',
  'thinking-time',
  'battle-card-points',
  'quick-thanks',
  'avatar-praise',
  'star-coin-shop',
  'settlement-capture',
]);

const NATIVE_ART_ID = 'xingshu.launcher.original-artwork';

type ModRow = {
  id: string;
  name: string;
  description: string;
  installed: boolean;
  disabled?: boolean;
  managed: boolean;
  available: boolean;
};
type ModCatalog = { modules: ModRow[]; ready: boolean };

type NativeArtState = {
  platform: string;
  mode: string;
  supported: boolean;
  enabled: boolean;
  fileExists: boolean;
  filePath: string;
  requiresCore: boolean;
  nativeDefaultUncensored: boolean;
};

export type ModSource = 'official' | 'community' | 'local';
export type ModGroup = ModSubGroup | 'community';

export interface ModItem {
  key: string;
  id: string;
  name: string;
  author: string;
  brief: string;
  source: ModSource;
  group: ModGroup;
  /** 工坊里的大类（功能优化、卡牌替换…），只有工坊模组才有意义。 */
  category: string;
  containsCode: boolean;
  version: string;
  installedVersion?: string;
  /** 这个模组在不在“我的模组”里：官方模组都算，社区模组要装过才算。 */
  mine: boolean;
  enabled: boolean;
  canSwitch: boolean;
  canRemove: boolean;
  canInstall: boolean;
  hasUpdate: boolean;
  /** 游戏更新后资源清单变了，这个模组要重新检查、重新装才能用。为空就是不用。 */
  adaptation?: string;
  /** 要装了星枢插件，游戏里才生效。 */
  needsCore: boolean;
  /** 能不能在游戏里的悬浮球调设置。 */
  hasInGameSettings: boolean;
  workshopId?: string;
  downloads?: number;
  officialMod?: ModRow;
  localState?: WorkshopLocalItemState;
  droppedRecord?: DroppedModRecord;
  native?: boolean;
}

export interface ModsNotice {
  kind: 'ok' | 'error' | 'info';
  text: string;
  /** 这条提示对应的补救动作，比如“跳过冲突文件继续安装”。 */
  action?: { label: string; run: () => void };
}

export interface ModsController {
  zh: boolean;
  /** 本机的数据读到了没有。没选游戏位置时一直是 false。 */
  ready: boolean;
  loading: boolean;
  items: ModItem[];
  mine: ModItem[];
  workshop: ModItem[];
  workshopLoading: boolean;
  workshopError: string;
  enabledCount: number;
  updatableCount: number;
  /** 游戏更新后要重新适配的模组有几个。 */
  adaptCount: number;
  /** 有打开的模组需要星枢插件，但插件还没装。 */
  enabledNeedCore: boolean;
  pendingKey: string;
  progress: { percent: number; detail: string } | null;
  notice: ModsNotice | null;
  clearNotice: () => void;
  /** 等用户确认的“含代码模组”安装。 */
  codeConfirm: ModItem | null;
  confirmCodeInstall: () => void;
  cancelCodeInstall: () => void;
  toggle: (item: ModItem) => Promise<void>;
  install: (item: ModItem) => Promise<void>;
  remove: (item: ModItem) => Promise<void>;
  enableAllOfficial: () => Promise<void>;
  disableAllOfficial: () => Promise<void>;
  installCore: (replaceConflicts?: boolean) => Promise<void>;
  uninstallCore: () => Promise<void>;
  coreConflict: ConflictInspectReport | null;
  openFolder: () => void;
  reload: () => void;
  presets: StoredPreset[];
  activePreset: string;
  canSavePreset: boolean;
  savePreset: (name: string) => string;
  deletePreset: (name: string) => void;
  applyPreset: (preset: StoredPreset) => Promise<void>;
}

const WORKSHOP_CACHE_TTL_MS = 60_000;
let cachedWorkshop: WorkshopModItem[] | null = null;
let cachedWorkshopAt = 0;

function errorCode(issue: unknown): string {
  return issue && typeof issue === 'object' && 'code' in issue ? String((issue as { code?: unknown }).code || '') : '';
}

function useModsState(): ModsController {
  const launch = useLaunch();
  const { zh, target, installationId, hasPlugin } = launch;
  const diskState = launch.disk?.state;

  const [catalog, setCatalog] = useState<ModCatalog>();
  const [loadedFor, setLoadedFor] = useState('');
  const [loading, setLoading] = useState(false);
  const [localStates, setLocalStates] = useState<Record<string, WorkshopLocalItemState>>({});
  const [dropped, setDropped] = useState<DroppedModRecord[]>([]);
  const [nativeArt, setNativeArt] = useState<NativeArtState | null>(null);
  const [workshopItems, setWorkshopItems] = useState<WorkshopModItem[]>(() => cachedWorkshop ?? []);
  const [workshopLoading, setWorkshopLoading] = useState(() => !cachedWorkshop);
  const [workshopError, setWorkshopError] = useState('');
  const [revision, setRevision] = useState(0);
  const [remoteRevision, setRemoteRevision] = useState(0);
  const [pendingKey, setPendingKey] = useState('');
  const [progress, setProgress] = useState<{ percent: number; detail: string } | null>(null);
  const [notice, setNotice] = useState<ModsNotice | null>(null);
  const [codeConfirm, setCodeConfirm] = useState<ModItem | null>(null);
  const [coreConflict, setCoreConflict] = useState<ConflictInspectReport | null>(null);
  const [presets, setPresets] = useState<StoredPreset[]>([]);
  const busy = useRef(false);

  const ready = Boolean(installationId) && loadedFor === installationId;
  /** 只重读本机（游戏文件夹里现在有什么），不去打扰工坊服务器。没读成就保持原样，不报错。 */
  const quiet = useRef(false);
  const shownFor = useRef('');
  const refreshLocal = () => {
    quiet.current = true;
    setRevision((value) => value + 1);
  };
  /** 本机和工坊清单都重读。 */
  const reload = () => {
    quiet.current = false;
    setRevision((value) => value + 1);
    setRemoteRevision((value) => value + 1);
  };

  // -- 读本机的模组状态 ----------------------------------------------------
  useEffect(() => {
    if (!isTauriRuntime()) return;
    let active = true;
    const wasQuiet = quiet.current;
    quiet.current = false;
    setLoading(true);
    void Promise.allSettled([
      invoke<ModCatalog>('launcher_mods', { installationId: installationId || null }),
      installationId ? api.workshopListLocalState(installationId) : Promise.resolve([] as WorkshopLocalItemState[]),
      installationId ? api.listDroppedMods(installationId) : Promise.resolve([] as DroppedModRecord[]),
      invoke<NativeArtState>('launcher_get_native_anti_censor', {
        installationId: installationId || null,
        platform: target.channel || null,
      }),
    ]).then(([modCat, localList, droppedList, art]) => {
      if (!active) return;
      // 自动重读（换页、回到窗口）时某一项没读成，就留着上一次读到的，不清空也不报错。
      const keep = wasQuiet && shownFor.current === installationId;
      if (modCat.status === 'fulfilled') setCatalog(modCat.value);
      else if (!keep) setCatalog(undefined);
      if (localList.status === 'fulfilled') {
        const states = localList.value.filter((entry) => entry.canRestore);
        // 同一个模组既有工坊记录又有本地库记录时，以工坊记录为准。
        setLocalStates(
          Object.fromEntries(
            [...states.filter((s) => s.source === 'library'), ...states.filter((s) => s.source !== 'library')].map((entry) => [
              entry.modId,
              entry,
            ]),
          ),
        );
      } else if (!keep) setLocalStates({});
      if (droppedList.status === 'fulfilled') setDropped(droppedList.value);
      else if (!keep) setDropped([]);
      if (art.status === 'fulfilled') setNativeArt(art.value);
      shownFor.current = installationId;
      setLoadedFor(installationId);
      setLoading(false);
      const failure = [modCat, localList, droppedList].find((result) => result.status === 'rejected');
      if (failure?.status === 'rejected' && !keep) setNotice({ kind: 'error', text: errorMessage(failure.reason) });
    });
    return () => {
      active = false;
    };
  }, [installationId, target.channel, revision, diskState]);

  // -- 读工坊清单 ----------------------------------------------------------
  useEffect(() => {
    if (remoteRevision === 0 && cachedWorkshop && Date.now() - cachedWorkshopAt < WORKSHOP_CACHE_TTL_MS) {
      setWorkshopItems(cachedWorkshop);
      setWorkshopLoading(false);
      return;
    }
    const controller = new AbortController();
    if (!cachedWorkshop) setWorkshopLoading(true);
    setWorkshopError('');
    void fetchWorkshopMods('all', '', controller.signal)
      .then(({ items }) => {
        if (controller.signal.aborted) return;
        cachedWorkshop = items;
        cachedWorkshopAt = Date.now();
        setWorkshopItems(items);
      })
      .catch((issue) => {
        if (!controller.signal.aborted) setWorkshopError(errorMessage(issue));
      })
      .finally(() => {
        if (!controller.signal.aborted) setWorkshopLoading(false);
      });
    return () => controller.abort();
  }, [remoteRevision]);

  // -- 别处（悬浮球、拖入安装）改了模组，这里跟着刷新 ----------------------
  useEffect(() => {
    if (!isTauriRuntime()) return;
    let active = true;
    const stops: Array<() => void> = [];
    const keep = (stop: () => void) => {
      if (active) stops.push(stop);
      else stop();
    };
    void listen('xingshu:modules-changed', () => {
      if (active) reload();
    }).then(keep);
    void listen<{ modId: string; stage: string; percent: number; detail: string }>('xingshu:mod-install-progress', ({ payload }) => {
      if (!active || !payload) return;
      if (payload.stage === 'done' || payload.stage === 'error') {
        busy.current = false;
        setPendingKey('');
        setProgress(null);
        if (payload.stage === 'done') reload();
        return;
      }
      busy.current = true;
      setPendingKey((prev) => prev || payload.modId);
      setProgress((prev) => ({ percent: Math.max(prev?.percent ?? 0, payload.percent), detail: payload.detail }));
    }).then(keep);
    return () => {
      active = false;
      stops.forEach((stop) => stop());
    };
  }, []);

  // 别的页面（安装记录里撤销、检查问题、还没重做的旧页面）也会改游戏里的文件，
  // 用户还可能在资源管理器或游戏里动过。所以每次换页、每次回到星枢窗口，都把本机状态重读一遍，
  // 不指望每个改动的地方都记得来通知。正在装东西的时候不读，等它装完自己会读。
  const { pathname } = useLocation();
  const firstPath = useRef(true);
  useEffect(() => {
    if (firstPath.current) {
      firstPath.current = false;
      return;
    }
    if (!busy.current) refreshLocal();
  }, [pathname]);
  useWindowReturn(() => {
    if (!busy.current) refreshLocal();
  });

  // 重新打开启动器时，接上还没下完的安装。
  useEffect(() => {
    if (!isTauriRuntime() || !installationId) return;
    let active = true;
    void api.workshopActiveInstallProgress(installationId).then((prog) => {
      if (!active || !prog) return;
      busy.current = true;
      setPendingKey(prog.modId);
      setProgress({ percent: prog.percent, detail: prog.detail });
    });
    return () => {
      active = false;
    };
  }, [installationId]);

  useEffect(() => {
    setPresets(installationId ? readPresets(installationId) : []);
  }, [installationId]);

  // -- 把三种来源合成一张清单 ----------------------------------------------
  const items = useMemo<ModItem[]>(() => {
    const ws = new Map(workshopItems.map((item) => [item.id, item]));
    const states = ready ? localStates : {};
    const linkedDrops = new Set(Object.values(states).map((state) => state.linkedDropId).filter(Boolean));
    const list: ModItem[] = [];
    const official = zh ? '星枢官方' : 'XingShu';

    const base: ModRow[] = (
      ready && catalog?.modules?.length
        ? catalog.modules
        : officialModules.map((mod) => ({ ...mod, installed: false, managed: false, available: false }))
    ).filter((mod) => !RETIRED.has(mod.id));
    const seen = new Set(base.map((mod) => mod.id));
    const modules = [...base];
    // 工坊里新上架、本机清单还不认识的官方模组。
    for (const item of ws.values()) {
      if (!item.id.startsWith('xingshu.launcher.')) continue;
      const slug = item.id.slice('xingshu.launcher.'.length);
      if (!slug || seen.has(slug) || RETIRED.has(slug) || slug === 'original-artwork') continue;
      seen.add(slug);
      modules.push({
        id: slug,
        name: item.name,
        description: item.description,
        installed: false,
        managed: false,
        available: Boolean(ready && catalog?.modules?.some((mod) => mod.available)),
      });
    }

    for (const mod of modules) {
      if (mod.id === 'original-artwork') continue;
      const id = `xingshu.launcher.${mod.id}`;
      const remote = ws.get(id);
      const local = states[id];
      const installed = mod.installed || Boolean(local?.canRestore);
      const enabled = mod.installed ? !mod.disabled : local?.phase === 'installed';
      const canFlip = ready && (mod.installed || local?.phase === 'installed' || local?.phase === 'disabled');
      const canFirstInstall = ready && !installed && mod.available;
      list.push({
        key: id,
        id,
        name: mod.name,
        author: remote?.author || official,
        brief: remote?.description || mod.description,
        source: 'official',
        group: getLauncherModuleMeta(mod.id).group,
        category: 'optimization',
        containsCode: false,
        version: remote?.version || '',
        mine: true,
        enabled: Boolean(enabled),
        canSwitch: canFlip || canFirstInstall,
        canRemove: false,
        canInstall: false,
        hasUpdate: false,
        needsCore: true,
        hasInGameSettings: true,
        workshopId: remote ? id : undefined,
        downloads: remote?.downloads,
        officialMod: mod,
        localState: local,
      });
    }

    // 原版立绘：不靠星枢插件，直接改游戏自己的设置，所以单独处理。
    const steam = nativeArt?.mode === 'steam_native' || target.channel.startsWith('STEAM');
    list.push({
      key: NATIVE_ART_ID,
      id: NATIVE_ART_ID,
      name: zh ? '原版立绘' : 'Original artwork',
      author: official,
      brief: steam
        ? zh ? '显示未和谐的原版立绘和卡面，不需要星枢插件' : 'Shows the original uncensored artwork. No plugin needed.'
        : zh ? '显示未和谐的原版立绘和卡面，并解锁游戏设置里的“直播模式”开关，不需要星枢插件' : 'Shows the original artwork and unlocks the in-game Live Mode switch. No plugin needed.',
      source: 'official',
      group: 'media',
      category: 'optimization',
      containsCode: false,
      version: '',
      mine: true,
      enabled: Boolean(nativeArt?.enabled),
      canSwitch: isTauriRuntime() && Boolean(nativeArt?.supported ?? true) && Boolean(nativeArt),
      canRemove: false,
      canInstall: false,
      hasUpdate: false,
      needsCore: false,
      hasInGameSettings: false,
      native: true,
    });

    for (const id of new Set([...ws.keys(), ...Object.keys(states)])) {
      if (id.startsWith('xingshu.launcher.') || RETIRED.has(normalizeModuleSlug(id))) continue;
      const remote = ws.get(id);
      const local = states[id];
      const phase = local?.phase;
      const installed = phase === 'installed' || phase === 'disabled' || phase === 'prepared';
      const fromLibrary = local?.source === 'library';
      const update = detectWorkshopModUpdate(local, remote);
      list.push({
        key: id,
        id,
        name: remote?.name || local?.name || id,
        author: remote?.author || (fromLibrary ? (zh ? '从文件导入' : 'Imported') : zh ? '社区作者' : 'Community'),
        brief: remote?.description || (zh ? '这个模组已经不在工坊里了，本机还留着。' : 'No longer listed in the workshop.'),
        source: fromLibrary && !remote ? 'local' : 'community',
        group: 'community',
        category: remote?.category || 'optimization',
        containsCode: Boolean(remote?.containsCode || remote?.dllFiles?.length),
        version: remote?.version || remote?.gameVersion || '',
        installedVersion: update.installedVersion,
        mine: installed || phase === 'downloaded',
        enabled: phase === 'installed',
        canSwitch: ready && (phase === 'installed' || phase === 'disabled' || (phase === 'downloaded' && Boolean(local?.downloadedPath))),
        canRemove: ready && Boolean(local?.canRestore),
        canInstall: ready && !installed && Boolean(remote?.downloadable && remote.downloadUrl?.startsWith('/api/workshop/')),
        hasUpdate: update.hasUpdate,
        adaptation: update.needsAdaptation ? update.adaptationReason || (zh ? '游戏更新后资源变了，这个模组要重新装一次。' : 'Game resources changed; reinstall this mod.') : undefined,
        needsCore: Boolean(remote?.containsCode || remote?.installKind === 'xspkg'),
        hasInGameSettings: false,
        workshopId: remote ? id : undefined,
        downloads: remote?.downloads,
        localState: local,
      });
    }

    for (const record of ready ? dropped : []) {
      if (!record.canRestore || linkedDrops.has(record.modId)) continue;
      list.push({
        key: `dropped:${record.modId}`,
        id: record.modId,
        name: record.name,
        author: zh ? '从文件导入' : 'Imported',
        brief: zh
          ? `从文件导入的模组，改了 ${Math.max(record.fileCount, (record.targets || []).length)} 个游戏文件，随时可以关掉或还原。`
          : `Imported from a file (${record.fileCount} game files). Can be turned off or restored any time.`,
        source: 'local',
        group: 'community',
        category: record.sourceKind === 'xspkg' ? 'optimization' : 'card',
        containsCode: false,
        version: '',
        mine: true,
        enabled: record.phase === 'installed',
        canSwitch: record.phase === 'installed' || record.phase === 'disabled',
        canRemove: true,
        canInstall: false,
        hasUpdate: false,
        adaptation: record.needsAdaptation && record.phase !== 'restored' ? record.adaptationReason || (zh ? '游戏更新后资源变了，请把这个模组的文件重新导入一次。' : 'Game resources changed; import this mod again.') : undefined,
        needsCore: record.sourceKind === 'xspkg',
        hasInGameSettings: false,
        droppedRecord: record,
      });
    }
    return list;
  }, [catalog?.modules, dropped, ready, localStates, nativeArt, target.channel, workshopItems, zh]);

  const mine = useMemo(() => items.filter((item) => item.mine), [items]);
  const workshop = useMemo(() => items.filter((item) => item.source === 'community' && item.workshopId), [items]);
  const enabledCount = useMemo(() => mine.filter((item) => item.enabled).length, [mine]);
  const updatableCount = useMemo(() => mine.filter((item) => item.hasUpdate).length, [mine]);
  const adaptCount = useMemo(() => mine.filter((item) => item.adaptation).length, [mine]);
  const enabledNeedCore = !hasPlugin && mine.some((item) => item.enabled && item.needsCore);

  // -- 动作 ----------------------------------------------------------------
  const begin = (key: string) => {
    if (!ready || busy.current || pendingKey) return false;
    busy.current = true;
    setPendingKey(key);
    return true;
  };
  const finish = () => {
    busy.current = false;
    setPendingKey('');
    setProgress(null);
  };

  const flip = async (item: ModItem, enabled: boolean) => {
    if (item.officialMod?.installed) {
      await invoke('launcher_toggle_mod', { installationId, modId: item.officialMod.id, enabled });
    } else if (item.droppedRecord) {
      await api.toggleDroppedMod(installationId, item.droppedRecord.modId, enabled);
    } else if (item.localState) {
      await api.workshopToggleMod(installationId, item.localState.modId, enabled);
    } else if (item.officialMod && enabled) {
      // 官方模组第一次打开：先下载，下载完就是开着的。
      await invoke('launcher_change_mod', { installationId, modId: item.officialMod.id, install: true });
      void reportOfficialModulesInstalled([item.officialMod.id], 'pc');
    }
  };

  const toggle = async (item: ModItem) => {
    if (item.native) {
      if (!isTauriRuntime() || busy.current || pendingKey) return;
      busy.current = true;
      setPendingKey(item.key);
      try {
        const next = await invoke<NativeArtState>('launcher_set_native_anti_censor', {
          installationId: installationId || null,
          platform: target.channel || null,
          enabled: !item.enabled,
        });
        setNativeArt(next);
        setNotice({
          kind: 'ok',
          text: next.enabled
            ? zh ? '已打开“原版立绘”，重新进游戏生效。' : 'Original artwork is on. Restart the game to see it.'
            : zh ? '已关掉“原版立绘”，游戏设置已还原。' : 'Original artwork is off.',
        });
      } catch (issue) {
        setNotice({ kind: 'error', text: errorMessage(issue) });
      } finally {
        finish();
      }
      return;
    }
    if (!item.canSwitch || !begin(item.key)) return;
    const next = !item.enabled;
    try {
      await flip(item, next);
      setNotice({
        kind: 'ok',
        text: next
          ? zh ? `已打开“${item.name}”，下次启动游戏生效。` : `${item.name} is on from the next launch.`
          : zh ? `已关掉“${item.name}”。` : `${item.name} is off.`,
      });
    } catch (issue) {
      setNotice({ kind: 'error', text: errorMessage(issue) });
    } finally {
      finish();
      reload();
    }
  };

  const runInstall = async (item: ModItem, skipConflicts: boolean) => {
    if (!item.workshopId || !begin(item.key)) return;
    const updating = item.hasUpdate;
    setProgress({
      percent: 2,
      detail: updating
        ? zh ? `正在准备更新“${item.name}”…` : `Preparing the update for ${item.name}…`
        : zh ? `正在准备下载“${item.name}”…` : `Preparing ${item.name}…`,
    });
    setNotice(null);
    let keepBusy = false;
    try {
      const result = await api.workshopDownloadAndInstall({
        installationId,
        modId: item.workshopId,
        skipConflicts,
        replaceExisting: updating,
      });
      const remote = workshopItems.find((entry) => entry.id === item.workshopId);
      if (remote && remote.sizeBytes > 0) void reportWorkshopDownloadComplete(remote.id, { bytesReceived: remote.sizeBytes });
      setNotice({ kind: 'ok', text: result.message });
    } catch (issue) {
      const message = errorMessage(issue);
      const code = errorCode(issue);
      if (code === 'MOD_INSTALL_IN_PROGRESS' || message.includes('正在处理')) {
        keepBusy = true;
        setNotice({ kind: 'info', text: zh ? '已经有一个模组在下载了，等它装完再试。' : 'Another mod is still installing. Try again once it finishes.' });
      } else if (!skipConflicts && (code === 'MOD_TARGET_CONFLICT' || message.includes('冲突') || message.includes('由其他模组管理'))) {
        setNotice({
          kind: 'error',
          text: message,
          action: {
            label: zh ? '跳过冲突的文件，继续安装' : 'Skip the conflicting files and install',
            run: () => void runInstall(item, true),
          },
        });
      } else {
        setNotice({ kind: 'error', text: message });
      }
    } finally {
      if (!keepBusy) finish();
      reload();
    }
  };

  const install = async (item: ModItem) => {
    if (item.containsCode && !item.mine) {
      setCodeConfirm(item);
      return;
    }
    await runInstall(item, false);
  };

  const remove = async (item: ModItem) => {
    if (!item.canRemove || !begin(item.key)) return;
    try {
      const message = item.droppedRecord
        ? await api.restoreDroppedMod(installationId, item.droppedRecord.modId)
        : item.localState
          ? await api.workshopRestoreMod(installationId, item.localState.modId)
          : '';
      setNotice({ kind: 'ok', text: message || (zh ? `已卸载“${item.name}”。` : `Removed ${item.name}.`) });
    } catch (issue) {
      setNotice({ kind: 'error', text: errorMessage(issue) });
    } finally {
      finish();
      reload();
    }
  };

  const enableAllOfficial = async () => {
    if (!begin('batch')) return;
    setProgress({ percent: 4, detail: zh ? '正在打开全部官方模组…' : 'Turning on every official mod…' });
    try {
      const res = await invoke<{ installedCount: number; enabledCount: number; totalCount: number; newlyInstalledIds?: string[] }>(
        'launcher_install_all_official_mods',
        { installationId, includeCore: true },
      );
      if (res.newlyInstalledIds?.length) void reportOfficialModulesInstalled(res.newlyInstalledIds, 'pc');
      setNotice({
        kind: 'ok',
        text: zh ? `${res.totalCount} 个官方模组都打开了，下次启动游戏生效。` : `All ${res.totalCount} official mods are on.`,
      });
    } catch (issue) {
      setNotice({ kind: 'error', text: errorMessage(issue) });
    } finally {
      finish();
      reload();
      void launch.refresh();
    }
  };

  const disableAllOfficial = async () => {
    if (!begin('batch')) return;
    setProgress({ percent: 5, detail: zh ? '正在关掉全部官方模组…' : 'Turning off every official mod…' });
    try {
      const res = await invoke<{ removedCount: number }>('launcher_uninstall_all_official_mods', { installationId });
      setNotice({ kind: 'ok', text: zh ? `已关掉 ${res.removedCount} 个官方模组。` : `Turned off ${res.removedCount} official mods.` });
    } catch (issue) {
      setNotice({ kind: 'error', text: errorMessage(issue) });
    } finally {
      finish();
      reload();
    }
  };

  const installCore = async (replaceConflicts = false) => {
    if (!begin('core')) return;
    setProgress({ percent: 4, detail: zh ? '正在下载并安装星枢插件…' : 'Installing the XingShu plugin…' });
    setNotice(null);
    try {
      await invoke<LauncherDiskState>('launcher_install', { installationId, replaceConflicts });
      setCoreConflict(null);
      setNotice({ kind: 'ok', text: zh ? '星枢插件装好了，打开的模组下次启动游戏就生效。' : 'The XingShu plugin is installed.' });
    } catch (issue) {
      const message = errorMessage(issue);
      if (errorCode(issue) === 'CONFLICT_CONFIRM_REQUIRED' || message.includes('CONFLICT_CONFIRM_REQUIRED')) {
        const report = await invoke<ConflictInspectReport>('launcher_inspect_conflicts', { installationId }).catch(() => null);
        setCoreConflict(report);
        setNotice({
          kind: 'error',
          text: report?.summary || (zh ? '游戏目录里有别的插件留下的文件，会和星枢插件冲突。' : 'Files from another plugin conflict with XingShu.'),
          action: {
            label: zh ? '先备份这些文件，再安装' : 'Back them up, then install',
            run: () => void installCore(true),
          },
        });
      } else {
        setNotice({ kind: 'error', text: message });
      }
    } finally {
      finish();
      reload();
      void launch.refresh();
    }
  };

  const uninstallCore = async () => {
    if (!begin('core')) return;
    setProgress({ percent: 40, detail: zh ? '正在卸载星枢插件，把游戏还原成原版…' : 'Removing the plugin and restoring the vanilla game…' });
    try {
      await invoke<LauncherDiskState>('launcher_restore', { installationId });
      setCoreConflict(null);
      setNotice({ kind: 'ok', text: zh ? '已卸载星枢插件，游戏还原成了原版。' : 'Plugin removed. The game is back to vanilla.' });
    } catch (issue) {
      setNotice({ kind: 'error', text: errorMessage(issue) });
    } finally {
      finish();
      reload();
      void launch.refresh();
    }
  };

  const openFolder = () => {
    if (!installationId) return;
    void invoke('launcher_open_mods_dir', { installationId }).catch((issue) => setNotice({ kind: 'error', text: errorMessage(issue) }));
  };

  // -- 模组方案：把一整套开关存起来，以后一键换 ----------------------------
  // 只管“装了、能开关”的模组；原版立绘改的是游戏自己的设置，不放进方案。
  const presetItems = useMemo(
    () => mine.filter((item) => item.canSwitch && !item.native).map((item) => ({ key: item.key, name: item.name, enabled: item.enabled })),
    [mine],
  );
  const activePreset = useMemo(() => {
    if (!presetItems.length) return '';
    return presets.find((preset) => presetChanges(presetItems, preset.enabledKeys).length === 0)?.name ?? '';
  }, [presetItems, presets]);

  const writePresets = (next: StoredPreset[]) => {
    setPresets(next);
    try {
      localStorage.setItem(presetStorageKey(installationId), JSON.stringify(next));
    } catch {
      // 存不进去时方案只在这次打开期间有效。
    }
  };

  const savePreset = (rawName: string) => {
    const name = rawName.trim().slice(0, MAX_PRESET_NAME);
    if (!name || !installationId) return zh ? '先给方案起个名字。' : 'Give the preset a name first.';
    const exists = presets.some((preset) => preset.name === name);
    if (!exists && presets.length >= MAX_PRESETS) return zh ? `最多存 ${MAX_PRESETS} 个方案，先删掉一个。` : `Up to ${MAX_PRESETS} presets.`;
    const entry = { name, enabledKeys: presetItems.filter((item) => item.enabled).map((item) => item.key) };
    writePresets(exists ? presets.map((preset) => (preset.name === name ? entry : preset)) : [...presets, entry]);
    return '';
  };

  const deletePreset = (name: string) => writePresets(presets.filter((preset) => preset.name !== name));

  const applyPreset = async (preset: StoredPreset) => {
    const changes = presetChanges(presetItems, preset.enabledKeys);
    if (!changes.length || !begin('preset')) return;
    let done = 0;
    try {
      for (const change of changes) {
        const item = mine.find((entry) => entry.key === change.key);
        if (!item) continue;
        setPendingKey(item.key);
        await flip(item, change.enabled);
        done += 1;
      }
      setNotice({
        kind: 'ok',
        text: zh ? `已换成方案“${preset.name}”，拨动了 ${done} 个开关，下次启动生效。` : `Switched to “${preset.name}” (${done} changes).`,
      });
    } catch (issue) {
      setNotice({
        kind: 'error',
        text: zh
          ? `换成方案“${preset.name}”时中断了，已经拨动 ${done} 个开关：${errorMessage(issue)}`
          : `Switching to “${preset.name}” stopped after ${done} changes: ${errorMessage(issue)}`,
      });
    } finally {
      finish();
      reload();
    }
  };

  return {
    zh,
    ready,
    loading,
    items,
    mine,
    workshop,
    workshopLoading,
    workshopError,
    enabledCount,
    updatableCount,
    adaptCount,
    enabledNeedCore,
    pendingKey,
    progress,
    notice,
    clearNotice: () => setNotice(null),
    codeConfirm,
    confirmCodeInstall: () => {
      const item = codeConfirm;
      setCodeConfirm(null);
      if (item) void runInstall(item, false);
    },
    cancelCodeInstall: () => setCodeConfirm(null),
    toggle,
    install,
    remove,
    enableAllOfficial,
    disableAllOfficial,
    installCore,
    uninstallCore,
    coreConflict,
    openFolder,
    reload,
    presets,
    activePreset,
    canSavePreset: ready && presetItems.length > 0,
    savePreset,
    deletePreset,
    applyPreset,
  };
}

const ModsContext = createContext<ModsController | null>(null);

export function ModsProvider({ children }: { children: ReactNode }) {
  const value = useModsState();
  return <ModsContext.Provider value={value}>{children}</ModsContext.Provider>;
}

export function useMods(): ModsController {
  const value = useContext(ModsContext);
  if (!value) throw new Error('useMods must be used inside <ModsProvider>');
  return value;
}
