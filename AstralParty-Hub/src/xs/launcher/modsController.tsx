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
import { errorCode, errorText, isCoreConflict } from './errorText';
import { getLauncherModuleMeta, normalizeModuleSlug, type ModSubGroup } from '../../pages/launcher/launcherModMeta';
import {
  MAX_PRESETS,
  MAX_PRESET_NAME,
  capturePreset,
  presetChanges,
  presetCurrentKey,
  presetStorageKey,
  readCurrentPresetName,
  readPresets,
  resolveCurrentPreset,
  type PresetChange,
  type PresetItem,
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

/** 装进这两个文件夹的图片和动态立绘，只有星枢插件会读。 */
const PLUGIN_FOLDERS = /^(modimg|xingshu_dynamic_cards)[\\/]/i;
const readByPlugin = (paths: string[] | undefined) => Boolean(paths?.some((path) => PLUGIN_FOLDERS.test(path)));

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
  /** 要装了星枢插件，游戏里才生效。启用了这样的模组，启动游戏时会自动装上插件。 */
  needsCore: boolean;
  /** 靠星枢插件生效的都算：needsCore 的，还有装进插件文件夹的图片。后一种启动时不会为它自动装插件，这里只用来说清楚生不生效。 */
  viaPlugin: boolean;
  /** 能不能在游戏里的悬浮球调设置。 */
  hasInGameSettings: boolean;
  workshopId?: string;
  /** 工坊网址里的名字。网页上“复制 ID”复制的就是它，所以搜索也认。 */
  slug?: string;
  downloads?: number;
  officialMod?: ModRow;
  localState?: WorkshopLocalItemState;
  droppedRecord?: DroppedModRecord;
  native?: boolean;
}

/** 正在处理的、或者提示里说的是星枢插件本身，不是哪个模组。 */
export const CORE_KEY = 'core';

export interface ModsNotice {
  kind: 'ok' | 'error' | 'info';
  text: string;
  /** 这条提示对应的补救动作，比如“跳过冲突文件继续安装”。 */
  action?: { label: string; run: () => void };
  /** 涉及的文件，一行一个：是谁的、在哪，能打开所在位置的带 open。检查冲突时用。 */
  files?: Array<{ owner: string; path: string; open?: () => void }>;
  /** 说的是哪个模组（星枢插件本身的 key 是 CORE_KEY）。装到一半时可能已经转到另一个模组的介绍页，靠它说清楚这条提示是谁的。 */
  about?: { key: string; name: string };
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
  /** 有打开的模组要靠星枢插件，不管插件现在装没装。 */
  usesCore: boolean;
  /** 已启用、但因为星枢插件装不上或有冲突文件而不会生效的有几个。原因见 launch.blocker。 */
  blockedCount: number;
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
  /** 插件要用的文件被改过时，先看清是哪些文件。 */
  inspectCore: () => Promise<void>;
  uninstallCore: () => Promise<void>;
  openFolder: () => void;
  reload: () => void;
  /**
   * 介绍页刚读到一个模组时交过来。清单可能是几小时前读的，之后上架的模组、出的新版本都不在里面，
   * 所以以刚读到的这份为准：该能安装的能安装，该有“更新”的有“更新”。
   */
  noteDetail: (detail: WorkshopModItem) => void;
  presets: StoredPreset[];
  /** 方案管的那些开关现在各是开是关。原版立绘不在里面。 */
  presetItems: PresetItem[];
  /** 现在用的方案。开关被改过也还是它，改了哪些看 presetDrift。 */
  currentPreset: StoredPreset | null;
  /** 现在的开关和 currentPreset 差在哪（enabled 是方案里记的样子）。空的就是没改过。 */
  presetDrift: PresetChange[];
  /** 现在用的方案的名字，只有一处没改过时才有值。 */
  activePreset: string;
  canSavePreset: boolean;
  /** 把当前开关保存为新方案。出问题时返回一句原因，成功返回空串。 */
  savePreset: (name: string) => string;
  /** 用当前开关覆盖一个已有的方案。 */
  updatePreset: (name: string) => void;
  renamePreset: (name: string, next: string) => string;
  deletePreset: (name: string) => void;
  applyPreset: (preset: StoredPreset) => Promise<void>;
}

const WORKSHOP_CACHE_TTL_MS = 60_000;
let cachedWorkshop: WorkshopModItem[] | null = null;
let cachedWorkshopAt = 0;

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
  const [detailed, setDetailed] = useState<ReadonlyMap<string, WorkshopModItem>>(() => new Map());
  const [workshopLoading, setWorkshopLoading] = useState(() => !cachedWorkshop);
  const [workshopError, setWorkshopError] = useState('');
  const [revision, setRevision] = useState(0);
  const [remoteRevision, setRemoteRevision] = useState(0);
  const [pendingKey, setPendingKey] = useState('');
  const [progress, setProgress] = useState<{ percent: number; detail: string } | null>(null);
  const [notice, setNotice] = useState<ModsNotice | null>(null);
  const [codeConfirm, setCodeConfirm] = useState<ModItem | null>(null);
  const [presets, setPresets] = useState<StoredPreset[]>([]);
  const [presetName, setPresetName] = useState('');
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
      if (failure?.status === 'rejected' && !keep) setNotice({ kind: 'error', text: errorText(failure.reason, zh) });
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
        const before = new Set((cachedWorkshop ?? []).map((item) => item.id));
        const now = new Set(items.map((item) => item.id));
        cachedWorkshop = items;
        cachedWorkshopAt = Date.now();
        setWorkshopItems(items);
        // 清单刚读过，以它为准：里面有的用清单那份；原来有、现在没有的是下架了，也不留。
        // 仅凭链接访问的，和刚上架、清单还没跟上的继续留着，介绍页才装得了。
        const keep = (item: WorkshopModItem) => !now.has(item.id) && (item.visibility === 'unlisted' || !before.has(item.id));
        setDetailed((prev) => (prev.size ? new Map([...prev].filter(([, item]) => keep(item))) : prev));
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
    setPresetName(installationId ? readCurrentPresetName(installationId) : '');
  }, [installationId]);

  // 换了游戏位置，上一个位置留下的提示和确认就过时了：上面的按钮（跳过冲突、备份后安装、撤销）
  // 动的还是原来那个文件夹。处理途中换不了位置，见 LocationDialog。
  useEffect(() => {
    setNotice(null);
    setCodeConfirm(null);
  }, [installationId]);

  // 插件装不上的原因没有了（比如校验完游戏文件回来），还说着它的旧提示就收掉。
  const coreBlocked = Boolean(launch.diskIssue);
  useEffect(() => {
    if (!coreBlocked) setNotice((prev) => (prev?.kind === 'error' && prev.about?.key === CORE_KEY ? null : prev));
  }, [coreBlocked]);

  // 开始启动时会顺带装上插件，之前说着插件的提示（冲突清单、没装成功、已卸载）就过时了。
  // 又被冲突拦下的话，页面上方会重新写出原因和“检查冲突文件”。
  useEffect(() => {
    if (launch.busy) setNotice((prev) => (prev?.about?.key === CORE_KEY ? null : prev));
  }, [launch.busy]);

  // -- 把三种来源合成一张清单 ----------------------------------------------
  const items = useMemo<ModItem[]>(() => {
    const ws = new Map(workshopItems.map((item) => [item.id, item]));
    for (const item of detailed.values()) ws.set(item.id, item);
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
        viaPlugin: true,
        hasInGameSettings: true,
        workshopId: remote ? id : undefined,
        slug: remote?.slug,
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
        ? zh ? '显示未和谐的原版立绘和卡面，无需星枢插件' : 'Shows the original uncensored artwork. No plugin needed.'
        : zh ? '显示未和谐的原版立绘和卡面，并解锁游戏设置中的“直播模式”开关，无需星枢插件' : 'Shows the original artwork and unlocks the in-game Live Mode switch. No plugin needed.',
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
      viaPlugin: false,
      hasInGameSettings: false,
      native: true,
    });

    const droppedById = new Map((ready ? dropped : []).map((record) => [record.modId, record]));

    for (const id of new Set([...ws.keys(), ...Object.keys(states)])) {
      if (id.startsWith('xingshu.launcher.') || RETIRED.has(normalizeModuleSlug(id))) continue;
      const remote = ws.get(id);
      const local = states[id];
      const phase = local?.phase;
      const installed = phase === 'installed' || phase === 'disabled' || phase === 'prepared';
      const fromLibrary = local?.source === 'library';
      const update = detectWorkshopModUpdate(local, remote);
      // 工坊那份读不到时（断网、已下架、仅凭链接访问），看本机装的是哪一类。
      const needsCore = Boolean(remote?.containsCode || remote?.installKind === 'xspkg' || local?.installKind === 'xspkg' || local?.installKind === 'plugin_mod');
      list.push({
        key: id,
        id,
        name: remote?.name || local?.name || id,
        author: remote?.author || (fromLibrary ? (zh ? '从文件导入' : 'Imported') : zh ? '社区作者' : 'Community'),
        brief: remote?.description || (zh ? '此模组已不在工坊中，本机仍保留。' : 'No longer listed in the workshop.'),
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
        adaptation: update.needsAdaptation ? update.adaptationReason || (zh ? '游戏更新后资源有变化，此模组需要重新安装。' : 'Game resources changed; reinstall this mod.') : undefined,
        needsCore,
        // 本地贴图库的模组在 Steam 上直接改游戏文件，在其他渠道装成由插件读的图片。
        viaPlugin:
          needsCore ||
          (fromLibrary && !target.channel.startsWith('STEAM_')) ||
          readByPlugin(Object.keys(local?.installedFileHashes ?? {})) ||
          readByPlugin(local?.linkedDropId ? droppedById.get(local.linkedDropId)?.targets : undefined),
        hasInGameSettings: false,
        workshopId: remote ? id : undefined,
        slug: remote?.slug,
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
          ? `从文件导入的模组，修改了 ${Math.max(record.fileCount, (record.targets || []).length)} 个游戏文件，可随时停用或卸载。`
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
        adaptation: record.needsAdaptation && record.phase !== 'restored' ? record.adaptationReason || (zh ? '游戏更新后资源有变化，请重新导入此模组的文件。' : 'Game resources changed; import this mod again.') : undefined,
        needsCore: record.sourceKind === 'xspkg',
        viaPlugin: record.sourceKind === 'xspkg' || readByPlugin(record.targets),
        hasInGameSettings: false,
        droppedRecord: record,
      });
    }
    return list;
  }, [catalog?.modules, detailed, dropped, ready, localStates, nativeArt, target.channel, workshopItems, zh]);

  const mine = useMemo(() => items.filter((item) => item.mine), [items]);
  // 工坊页列的、数的只算正式清单里的。介绍页单独读来的（清单还没读到时先打开的、仅凭链接访问的）不混进来。
  const workshop = useMemo(() => {
    const listed = new Set(workshopItems.map((item) => item.id));
    return items.filter((item) => item.source === 'community' && item.workshopId && listed.has(item.workshopId));
  }, [items, workshopItems]);
  const enabledCount = useMemo(() => mine.filter((item) => item.enabled).length, [mine]);
  const updatableCount = useMemo(() => mine.filter((item) => item.hasUpdate).length, [mine]);
  const adaptCount = useMemo(() => mine.filter((item) => item.adaptation).length, [mine]);
  const usesCore = mine.some((item) => item.enabled && item.needsCore);
  const enabledNeedCore = !hasPlugin && usesCore;
  const blockedCount = launch.waitsForPlugin ? mine.filter((item) => item.enabled && item.viaPlugin).length : 0;

  // -- 动作 ----------------------------------------------------------------
  const begin = (key: string) => {
    // 装、卸、检查星枢插件只看游戏文件夹，不用等模组清单读完。
    if (!(key === CORE_KEY ? installationId : ready) || busy.current || pendingKey) return false;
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
    const about = { key: item.key, name: item.name };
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
            ? zh ? '已启用“原版立绘”，重新进入游戏后生效。' : 'Original artwork is on. Restart the game to see it.'
            : zh ? '已停用“原版立绘”，游戏设置已还原。' : 'Original artwork is off.',
        });
      } catch (issue) {
        setNotice({ kind: 'error', text: errorText(issue, zh), about });
      } finally {
        finish();
      }
      return;
    }
    if (!item.canSwitch || !begin(item.key)) return;
    // 没装星枢插件、启动时又不会自动装上的（比如游戏刚更新，插件还没适配），启用了也要等装好插件。
    const waitsForPlugin = item.viaPlugin && launch.waitsForPlugin;
    // 下载好还没装过的，装进去才知道里面有没有要插件读的图片；插件又装不上时，先不说什么时候生效。
    const unsure = !waitsForPlugin && launch.waitsForPlugin && item.localState?.phase === 'downloaded';
    const next = !item.enabled;
    try {
      await flip(item, next);
      setNotice({
        kind: 'ok',
        text: next
          ? waitsForPlugin
            ? zh ? `已启用“${item.name}”，安装星枢插件后生效。` : `${item.name} is on. It takes effect once the plugin is installed.`
            : unsure
              ? zh ? `已启用“${item.name}”。` : `${item.name} is on.`
              : zh ? `已启用“${item.name}”，下次启动游戏时生效。` : `${item.name} is on from the next launch.`
          : zh ? `已停用“${item.name}”。` : `${item.name} is off.`,
      });
    } catch (issue) {
      setNotice({ kind: 'error', text: errorText(issue, zh), about });
    } finally {
      finish();
      reload();
    }
  };

  const runInstall = async (item: ModItem, skipConflicts: boolean) => {
    if (!item.workshopId || !begin(item.key)) return;
    const updating = item.hasUpdate;
    const about = { key: item.key, name: item.name };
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
      const remote = detailed.get(item.workshopId) ?? workshopItems.find((entry) => entry.id === item.workshopId);
      if (remote && remote.sizeBytes > 0) void reportWorkshopDownloadComplete(remote.id, { bytesReceived: remote.sizeBytes });
      // 后端的说明只看装没装成，不知道星枢插件现在装不上；更新时保留着停用状态的，照它的原话。
      const waitsForPlugin = item.viaPlugin && launch.waitsForPlugin && result.phase !== 'disabled';
      setNotice({
        kind: 'ok',
        text: !waitsForPlugin
          ? result.message
          : updating
            ? zh ? `已更新“${item.name}”，安装星枢插件后生效。` : `${item.name} is updated. It takes effect once the plugin is installed.`
            : zh ? `已安装“${item.name}”，安装星枢插件后生效。` : `${item.name} is installed. It takes effect once the plugin is installed.`,
        about,
      });
    } catch (issue) {
      const message = errorMessage(issue);
      const code = errorCode(issue);
      if (code === 'MOD_INSTALL_IN_PROGRESS' || message.includes('正在处理')) {
        keepBusy = true;
        setNotice({ kind: 'info', text: zh ? '另一个模组正在安装，请等待完成后重试。' : 'Another mod is still installing. Try again once it finishes.' });
      } else if (!skipConflicts && (code === 'MOD_TARGET_CONFLICT' || message.includes('冲突') || message.includes('由其他模组管理'))) {
        setNotice({
          kind: 'error',
          text: message,
          action: {
            // 后端的说明里就是这么叫它的，两边的字要一样。
            label: zh ? '跳过冲突文件继续安装' : 'Skip the conflicting files and install',
            run: () => void runInstall(item, true),
          },
          about,
        });
      } else {
        setNotice({ kind: 'error', text: errorText(issue, zh), about });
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
    const about = { key: item.key, name: item.name };
    try {
      const message = item.droppedRecord
        ? await api.restoreDroppedMod(installationId, item.droppedRecord.modId)
        : item.localState
          ? await api.workshopRestoreMod(installationId, item.localState.modId)
          : '';
      setNotice({ kind: 'ok', text: message || (zh ? `已卸载“${item.name}”。` : `Removed ${item.name}.`), about });
    } catch (issue) {
      setNotice({ kind: 'error', text: errorText(issue, zh), about });
    } finally {
      finish();
      reload();
    }
  };

  const enableAllOfficial = async () => {
    if (!begin('batch')) return;
    setProgress({ percent: 4, detail: zh ? '正在启用全部官方模组…' : 'Turning on every official mod…' });
    try {
      const res = await invoke<{ installedCount: number; enabledCount: number; totalCount: number; newlyInstalledIds?: string[] }>(
        'launcher_install_all_official_mods',
        { installationId, includeCore: true },
      );
      if (res.newlyInstalledIds?.length) void reportOfficialModulesInstalled(res.newlyInstalledIds, 'pc');
      // 这一步顺带装上了星枢插件，先让各处改口，再出提示。
      await launch.recheck(true);
      setNotice({
        kind: 'ok',
        text: zh ? `已启用全部 ${res.totalCount} 个官方模组，下次启动游戏时生效。` : `All ${res.totalCount} official mods are on.`,
      });
    } catch (issue) {
      // 这一步会先装星枢插件，装不上就整个停下，一个模组也没有启用。
      if (isCoreConflict(issue)) await showCoreConflict(undefined, true);
      else {
        const reason = errorCode(issue) === 'INCOMPATIBLE' && launch.pluginIssue ? `${launch.pluginIssue.title}${zh ? '。' : '.'}` : errorText(issue, zh);
        setNotice({
          kind: 'error',
          text: errorCode(issue) === 'INCOMPATIBLE' ? (zh ? `未能启用官方模组。${reason}` : `No mods were turned on. ${reason}`) : reason,
        });
      }
      void launch.recheck(true);
    } finally {
      finish();
      reload();
    }
  };

  const disableAllOfficial = async () => {
    if (!begin('batch')) return;
    setProgress({ percent: 5, detail: zh ? '正在停用全部官方模组…' : 'Turning off every official mod…' });
    try {
      const res = await invoke<{ removedCount: number }>('launcher_uninstall_all_official_mods', { installationId });
      setNotice({ kind: 'ok', text: zh ? `已停用 ${res.removedCount} 个官方模组。` : `Turned off ${res.removedCount} official mods.` });
    } catch (issue) {
      setNotice({ kind: 'error', text: errorText(issue, zh) });
    } finally {
      finish();
      reload();
    }
  };

  const core = { key: CORE_KEY, name: zh ? '星枢插件' : 'XingShu plugin' };

  const inspectConflicts = () => invoke<ConflictInspectReport>('launcher_inspect_conflicts', { installationId });

  /**
   * 有文件和星枢插件冲突：列出是哪些，说清备份安装会把它们移走，由用户决定。
   * batch：是“启用全部官方模组”时查出来的，插件没装上，模组也就一个都没启用，装好以后要再点一次。
   */
  const showCoreConflict = async (known?: ConflictInspectReport, batch = false) => {
    // 插件要用的文件不认得时，原因本来就写着，不用再记一笔：文件恢复以后那条会自己消失，记下的这一笔不会。
    if (launch.disk?.state === 'installable') launch.noteConflict(true);
    const report = known ?? (await inspectConflicts().catch(() => undefined));
    const n = report?.items.length ?? 0;
    const what = n
      ? zh
        ? `以下 ${n} 项与星枢插件冲突。点击“备份后安装”，会先将它们备份到游戏文件夹的“.xingshu-backup”中，再移除它们并安装星枢插件。以后卸载插件时，这些文件不会自动放回。`
        : `${n === 1 ? 'This item conflicts' : `These ${n} items conflict`} with the XingShu plugin. “Back them up, then install” copies them to “.xingshu-backup” in the game folder, removes them and installs the plugin. Removing the plugin later does not put them back.`
      : zh
        ? '游戏文件夹中有与星枢插件冲突的文件。点击“备份后安装”，会先备份并移除它们，再安装星枢插件。以后卸载插件时，这些文件不会自动放回。'
        : 'Some files conflict with the XingShu plugin. “Back them up, then install” backs them up, removes them and installs the plugin. Removing the plugin later does not put them back.';
    setNotice({
      kind: 'error',
      text: !batch
        ? what
        : zh
          ? `未能启用官方模组。${what}安装完成后，请再次点击“启用全部官方模组”。`
          : `No mods were turned on. ${what} Once it is installed, choose “Enable every official mod” again.`,
      files: report?.items.map((item) => ({
        // 认不出是哪个插件的，后端叫它“同定位覆盖插件”，这里换成看得懂的说法。
        owner: item.pluginName.startsWith('同定位') ? (zh ? '其他插件或模组' : 'Another plugin or mod') : item.pluginName,
        path: item.relativePath,
        // 这一类不在游戏文件夹里，后端打开的会是别的位置。
        open: item.category === 'locallow-file' ? undefined : () => void invoke('launcher_reveal_conflict_item', { installationId, relativePath: item.relativePath }).catch(() => {}),
      })),
      action: {
        label: zh ? '备份后安装' : 'Back them up, then install',
        run: () => void installCore(true),
      },
      about: core,
    });
  };

  const inspectCore = async () => {
    if (!begin(CORE_KEY)) return;
    setProgress({ percent: 30, detail: zh ? '正在检查冲突文件…' : 'Checking the files…' });
    setNotice(null);
    try {
      const report = await inspectConflicts();
      if (report.targetState === 'incompatible') {
        // 不是别的插件改的，是文件本身不完整，备份安装也装不上，只能先修复游戏。
        setNotice({
          kind: 'error',
          text: zh
            ? '星枢插件要用的游戏文件可能已损坏。请先在 Steam 或官方启动器中校验游戏文件，再启动游戏进入一次大厅，退出游戏后重新检查。'
            : 'A game file the XingShu plugin needs may be damaged. Verify the game files in Steam or the official launcher, launch the game once to the lobby, quit it, then check again.',
          action: {
            label: zh ? '重新检查' : 'Check again',
            run: () => {
              setNotice(null);
              void launch.refresh();
            },
          },
          about: core,
        });
      } else if (report.hasConflicts) await showCoreConflict(report);
      else {
        // 没有冲突，说明这期间文件已经恢复，先把插件的状态重读一遍，再说结果。
        launch.noteConflict(false);
        await launch.recheck();
        setNotice({ kind: 'info', text: zh ? '未发现冲突文件。' : 'No conflicting files were found.', about: core });
      }
    } catch (issue) {
      setNotice({ kind: 'error', text: errorText(issue, zh), about: core });
    } finally {
      finish();
    }
  };

  const installCore = async (replaceConflicts = false) => {
    if (!begin(CORE_KEY)) return;
    // 点的是“立即更新”还是“立即安装”，完成后的说法要对得上。
    const updating = launch.componentUpdate;
    setProgress({
      percent: 4,
      detail: updating ? (zh ? '正在下载并更新星枢插件…' : 'Updating the XingShu plugin…') : zh ? '正在下载并安装星枢插件…' : 'Installing the XingShu plugin…',
    });
    setNotice(null);
    try {
      launch.notePluginChange(await invoke<LauncherDiskState>('launcher_install', { installationId, replaceConflicts }));
      setNotice({
        kind: 'ok',
        text: updating
          ? zh ? '星枢插件已更新，下次启动游戏时生效。' : 'The XingShu plugin is updated.'
          : zh ? '星枢插件已安装，已启用的模组下次启动游戏时生效。' : 'The XingShu plugin is installed.',
        about: core,
      });
    } catch (issue) {
      if (isCoreConflict(issue)) await showCoreConflict();
      else {
        const why = errorText(issue, zh);
        // 安装助手先移走冲突的文件再装插件，装到一半失败，那些文件不会自己回来。
        const moved = replaceConflicts && errorCode(issue) === 'INSTALL_FAILED' && !why.includes('未修改任何游戏文件');
        setNotice({
          kind: 'error',
          text: moved ? (zh ? `${why}冲突的文件可能已移到游戏文件夹的“.xingshu-backup”中。` : `${why} The conflicting files may already be in “.xingshu-backup” in the game folder.`) : why,
          about: core,
        });
      }
      void launch.recheck();
    } finally {
      finish();
      reload();
    }
  };

  const uninstallCore = async () => {
    if (!begin(CORE_KEY)) return;
    setProgress({ percent: 40, detail: zh ? '正在卸载星枢插件，还原游戏文件…' : 'Removing the plugin and restoring the game files…' });
    try {
      const value = await invoke<LauncherDiskState>('launcher_restore', { installationId });
      launch.notePluginChange(value);
      // 没有原版的备份时，还原回去的是上一版插件，它还在游戏里。
      // 装插件之前就被其他插件改过的，还原回去的是那时的样子，不是官方原版。
      const stillThere = value.state === 'updateAvailable' || value.state === 'installed';
      setNotice({
        kind: stillThere ? 'error' : 'ok',
        text: stillThere
          ? zh
            ? '没有可用的官方原版备份，只能还原为更新前的旧版星枢插件，插件仍在游戏中。如需官方原版，请在 Steam 或官方启动器中校验游戏文件。'
            : 'There is no backup of the official file, so the game went back to the previous version of the XingShu plugin, which is still there. To get the official version, verify the game files in Steam or the official launcher.'
          : value.state === 'installable'
            ? zh ? '已卸载星枢插件，游戏已还原为原版。' : 'Plugin removed. The game is back to vanilla.'
            : zh
              ? '已卸载星枢插件，游戏文件已还原为安装前的样子（不是官方原版）。如需原版，请在 Steam 或官方启动器中校验游戏文件。安装时移走的文件在游戏文件夹的“.xingshu-backup”中。'
              : 'Plugin removed. The game files are back to how they were before the install, which was not the official version. To get that, verify the game files in Steam or the official launcher. Files moved during the install are in “.xingshu-backup” in the game folder.',
        about: core,
      });
    } catch (issue) {
      setNotice({ kind: 'error', text: errorText(issue, zh), about: core });
      void launch.recheck();
    } finally {
      finish();
      reload();
    }
  };

  const noteDetail = (detail: WorkshopModItem) => {
    // 还没过审的、作者设为不公开的，只有作者自己登录后看得到，启动器下载不到。
    if ((detail.status && detail.status !== 'approved') || detail.visibility === 'private') return;
    setDetailed((prev) => new Map(prev).set(detail.id, detail));
  };

  const openFolder = () => {
    if (!installationId) return;
    void invoke('launcher_open_mods_dir', { installationId }).catch((issue) => setNotice({ kind: 'error', text: errorText(issue, zh) }));
  };

  // -- 模组方案：把一整套开关存起来，以后一键换 ----------------------------
  // 只管“装了、能开关”的模组；原版立绘改的是游戏自己的设置，不放进方案。
  // 方案只记开关，不带模组本身。记着“现在用的是哪个”：之后再拨开关不会悄悄改掉方案，
  // 只算“在它上面改过”，由玩家决定存进去还是改回去。
  const presetItems = useMemo(
    () =>
      mine
        .filter((item) => item.canSwitch && !item.native)
        .map((item) => ({ key: item.key, name: item.name, enabled: item.enabled, group: item.group })),
    [mine],
  );
  const currentPreset = useMemo(() => resolveCurrentPreset(presets, presetName, presetItems), [presetItems, presetName, presets]);
  const presetDrift = useMemo(
    () => (currentPreset ? presetChanges(presetItems, currentPreset.enabledKeys, currentPreset.knownKeys) : []),
    [currentPreset, presetItems],
  );
  const activePreset = currentPreset && presetDrift.length === 0 ? currentPreset.name : '';

  // 提示条上的“撤销”是过一会儿才点的，那时要用最新的清单，不能用点之前那一份。
  const live = useRef({ mine, presetItems });
  live.current = { mine, presetItems };

  const writePresets = (next: StoredPreset[]) => {
    setPresets(next);
    try {
      localStorage.setItem(presetStorageKey(installationId), JSON.stringify(next));
    } catch {
      // 存不进去时方案只在这次打开期间有效。
    }
  };
  const writeCurrent = (name: string) => {
    setPresetName(name);
    try {
      if (name) localStorage.setItem(presetCurrentKey(installationId), name);
      else localStorage.removeItem(presetCurrentKey(installationId));
    } catch {
      // 同上。
    }
  };

  const presetNameIssue = (rawName: string, except = '') => {
    const name = rawName.trim().slice(0, MAX_PRESET_NAME);
    if (!name || !installationId) return zh ? '请输入方案名称。' : 'Enter a name for the preset.';
    if (name !== except && presets.some((preset) => preset.name === name)) {
      return zh ? `已存在名为“${name}”的方案，请使用其他名称。` : `A preset named “${name}” already exists.`;
    }
    return '';
  };

  const savePreset = (rawName: string) => {
    const issue = presetNameIssue(rawName);
    if (issue) return issue;
    if (presets.length >= MAX_PRESETS) return zh ? `最多可保存 ${MAX_PRESETS} 个方案，请先删除不需要的方案。` : `Up to ${MAX_PRESETS} presets. Delete one first.`;
    const name = rawName.trim().slice(0, MAX_PRESET_NAME);
    writePresets([...presets, capturePreset(name, presetItems, Date.now())]);
    writeCurrent(name);
    setNotice({ kind: 'ok', text: zh ? `已保存方案“${name}”，并设为当前方案。` : `Saved “${name}” and set it as the current preset.` });
    return '';
  };

  const updatePreset = (name: string) => {
    if (!presets.some((preset) => preset.name === name)) return;
    writePresets(presets.map((preset) => (preset.name === name ? capturePreset(name, presetItems, Date.now()) : preset)));
    writeCurrent(name);
    setNotice({ kind: 'ok', text: zh ? `已将当前的模组开关保存到方案“${name}”。` : `Saved the current switches to “${name}”.` });
  };

  const renamePreset = (name: string, rawNext: string) => {
    const issue = presetNameIssue(rawNext, name);
    if (issue) return issue;
    const next = rawNext.trim().slice(0, MAX_PRESET_NAME);
    if (next === name) return '';
    writePresets(presets.map((preset) => (preset.name === name ? { ...preset, name: next } : preset)));
    if (currentPreset?.name === name) writeCurrent(next);
    return '';
  };

  const deletePreset = (name: string) => {
    writePresets(presets.filter((preset) => preset.name !== name));
    if (presetName === name) writeCurrent('');
    setNotice({ kind: 'ok', text: zh ? `已删除方案“${name}”，模组和当前开关不受影响。` : `Deleted “${name}”. Mods and switches are unaffected.` });
  };

  const listNames = (names: string[]) =>
    names.length <= 3 ? names.join(zh ? '、' : ', ') : zh ? `${names.slice(0, 2).join('、')}等 ${names.length} 个模组` : `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`;

  /** 把开关切换为 target 记录的状态。undo 是应用之前的那一套，给提示条上的“撤销”用。 */
  const switchTo = async (target: StoredPreset, nextCurrent: string, undo: boolean) => {
    const before = capturePreset('', live.current.presetItems);
    const beforeName = currentPreset?.name ?? '';
    const changes = presetChanges(live.current.presetItems, target.enabledKeys, target.knownKeys);
    if (!changes.length) {
      // 开关本来就是这套：只是认下“现在用的是它”。
      writeCurrent(nextCurrent);
      if (nextCurrent) setNotice({ kind: 'ok', text: zh ? `当前开关已与方案“${nextCurrent}”一致，无需切换。` : `The switches already match “${nextCurrent}”.` });
      return;
    }
    if (!begin('preset')) return;
    const done: PresetChange[] = [];
    try {
      for (const change of changes) {
        const item = live.current.mine.find((entry) => entry.key === change.key);
        if (!item) continue;
        setPendingKey(item.key);
        await flip(item, change.enabled);
        done.push(change);
      }
      writeCurrent(nextCurrent);
      const on = done.filter((change) => change.enabled).map((change) => change.name);
      const off = done.filter((change) => !change.enabled).map((change) => change.name);
      const what = [
        on.length ? (zh ? `启用了${listNames(on)}` : `enabled ${listNames(on)}`) : '',
        off.length ? (zh ? `停用了${listNames(off)}` : `disabled ${listNames(off)}`) : '',
      ]
        .filter(Boolean)
        .join(zh ? '，' : '; ');
      // 刚启用的里面有要靠星枢插件的，而插件装不上：不能说下次启动就生效。
      const waitsForPlugin =
        launch.waitsForPlugin &&
        done.some((change) => {
          const item = change.enabled ? live.current.mine.find((entry) => entry.key === change.key) : undefined;
          return item?.viaPlugin || item?.localState?.phase === 'downloaded';
        });
      const when = waitsForPlugin
        ? zh ? '需要星枢插件的模组，安装插件后才会生效。' : 'Mods that need the plugin take effect once it is installed.'
        : zh ? '下次启动游戏时生效。' : 'Takes effect on the next launch.';
      setNotice({
        kind: 'ok',
        text: nextCurrent
          ? zh ? `已应用方案“${nextCurrent}”：${what}。${when}` : `Applied “${nextCurrent}”: ${what}. ${when}`
          : zh ? `已恢复到应用前的开关：${what}。` : `Restored the previous switches: ${what}.`,
        action: undo ? { label: zh ? '撤销' : 'Undo', run: () => void switchTo(before, beforeName, false) } : undefined,
      });
    } catch (issue) {
      setNotice({
        kind: 'error',
        text: zh
          ? `应用方案时中断：已切换 ${done.length} 个开关，剩余 ${changes.length - done.length} 个未处理。${errorText(issue, zh)}`
          : `Switching stopped after ${done.length} of ${changes.length} changes: ${errorText(issue, zh)}`,
      });
    } finally {
      finish();
      reload();
    }
  };

  const applyPreset = (preset: StoredPreset) => switchTo(preset, preset.name, true);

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
    usesCore,
    blockedCount,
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
    inspectCore,
    uninstallCore,
    openFolder,
    reload,
    noteDetail,
    presets,
    presetItems,
    currentPreset,
    presetDrift,
    activePreset,
    canSavePreset: ready && presetItems.length > 0,
    savePreset,
    updatePreset,
    renamePreset,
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
