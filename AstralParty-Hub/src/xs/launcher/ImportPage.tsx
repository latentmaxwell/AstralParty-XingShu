import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { Link } from 'react-router-dom';
import { api, type DroppedModInspectResult, type DroppedModInstallResult } from '../../shared/api/tauri';
import { usePendingDroppedModPaths } from '../../shared/modDropBridge';
import { isTauriRuntime } from '../../shared/runtime';
import { formatModBytes } from '../../shared/workshopClient';
import { errorMessage } from '../../pages/launcher/launcherModel';
import { errorCode, errorText } from './errorText';
import { useLaunch } from './launchController';
import { useMods } from './modsController';
import { useWindowReturn } from './useWindowReturn';

/**
 * “从文件安装模组”：拖进来或选一个文件，星枢先检查它会改游戏里的哪些文件，
 * 确认后备份再安装。页面第一句话始终说现在到哪一步了。
 */

const SOURCE_KIND: Record<string, [string, string]> = {
  community_zip: ['ZIP 压缩包', 'ZIP archive'],
  community_rar: ['RAR 压缩包', 'RAR archive'],
  xspkg: ['.xspkg 扩展包', '.xspkg package'],
  apmm: ['.apmm 模组包', '.apmm package'],
  single_bundle: ['单个 bundle 文件', 'Single bundle file'],
  folder: ['模组文件夹', 'Mod folder'],
};

const TARGET_KIND: Record<string, [string, string]> = {
  streaming_assets: ['游戏资源', 'Game asset'],
  addressables: ['游戏资源', 'Game asset'],
  modimg: ['贴图', 'Texture'],
  modimg_adapted: ['贴图（自动适配）', 'Texture (adapted)'],
  migrated_bundle: ['旧版包（自动转换）', 'Old package (converted)'],
  dynamic_card: ['动态立绘', 'Animated card art'],
  catalog: ['catalog.bundle', 'catalog.bundle'],
  xspkg: ['扩展包内容', 'Package content'],
};

const label = (table: Record<string, [string, string]>, key: string, zh: boolean) => table[key]?.[zh ? 0 : 1] ?? key;

const isPasswordError = (error: unknown) => {
  const text = `${errorCode(error)} ${errorMessage(error)}`;
  return text.includes('ARCHIVE_PASSWORD_REQUIRED') || text.includes('ARCHIVE_PASSWORD_INVALID');
};
const fileName = (path: string) => path.split(/[\\/]/).filter(Boolean).pop() || path;

export function ImportModsPage() {
  const launch = useLaunch();
  const mods = useMods();
  const { zh, installationId } = launch;
  const desktop = isTauriRuntime();
  const blocked = Boolean(mods.pendingKey);

  const [pendingPaths, clearPendingPaths] = usePendingDroppedModPaths();
  const [sourcePath, setSourcePath] = useState('');
  const [queue, setQueue] = useState<string[]>([]);
  const [result, setResult] = useState<DroppedModInspectResult | null>(null);
  const [installed, setInstalled] = useState<DroppedModInstallResult | null>(null);
  const [includeCatalog, setIncludeCatalog] = useState(false);
  /** 用户确认过“可以跳过那些没找到的可选文件”的那一次检查的编号；换了文件或重新检查后要重新确认。 */
  const [agreedOptional, setAgreedOptional] = useState<string>();
  const [password, setPassword] = useState('');
  const [needsPassword, setNeedsPassword] = useState(false);
  const [waitingForGame, setWaitingForGame] = useState(false);
  const [busy, setBusy] = useState<'' | 'reading' | 'checking' | 'installing' | 'exporting'>('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const picker = useRef<HTMLInputElement>(null);

  const inspect = useCallback(
    async (path: string, passwordOverride?: string, keepPassword = false) => {
      const clean = path.trim().replace(/^"|"$/g, '');
      if (!clean) return;
      if (!keepPassword) {
        setPassword('');
        setNeedsPassword(false);
      }
      setSourcePath(clean);
      setInstalled(null);
      setNotice('');
      setError('');
      if (!installationId) {
        setResult(null);
        setWaitingForGame(true);
        return;
      }
      setWaitingForGame(false);
      setBusy('checking');
      try {
        const next = await api.inspectDroppedMod(installationId, clean, passwordOverride || undefined);
        setResult(next);
        setIncludeCatalog(false);
        setAgreedOptional(undefined);
        setNeedsPassword(Boolean(passwordOverride));
      } catch (caught) {
        setResult(null);
        if (isPasswordError(caught)) setNeedsPassword(true);
        setError(errorText(caught, zh));
      } finally {
        setBusy('');
      }
    },
    [installationId, zh],
  );

  // 拖到窗口任何地方的文件，外壳会送到这里。
  useEffect(() => {
    if (!pendingPaths.length) return;
    setQueue(pendingPaths);
    const first = pendingPaths[0];
    clearPendingPaths();
    void inspect(first);
  }, [pendingPaths, clearPendingPaths, inspect]);

  // 换了游戏位置：文件留着，但要按新的位置重新检查一遍。
  useEffect(() => {
    const stale = result ? result.installationId !== installationId : waitingForGame;
    if (installationId && sourcePath && !busy && stale) void inspect(sourcePath, password || undefined, needsPassword);
  }, [installationId, sourcePath, result, busy, waitingForGame, inspect, password, needsPassword]);

  const pickFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size === 0 || file.size > 1024 * 1024 * 1024) {
      setError(zh ? '此文件为空或超过 1 GB，星枢无法处理。' : 'This file is empty or larger than 1 GB.');
      return;
    }
    setBusy('reading');
    setError('');
    setNotice('');
    setInstalled(null);
    try {
      const staged = await api.stageDroppedModRaw(file.name, new Uint8Array(await file.arrayBuffer()));
      setQueue([staged]);
      await inspect(staged);
    } catch (caught) {
      setError(errorText(caught, zh));
      setBusy('');
    }
  };

  const current = result && result.installationId === installationId ? result : null;

  const install = async () => {
    if (!installationId || !current || busy || blocked) return;
    setBusy('installing');
    setError('');
    setNotice('');
    try {
      const secret = password.trim() || undefined;
      const done = await api.installDroppedMod(installationId, current.sourcePath, includeCatalog, secret, current.optionalToken);
      setInstalled(done);
      setAgreedOptional(undefined);
      setResult(await api.inspectDroppedMod(installationId, current.sourcePath, secret));
      mods.reload();
    } catch (caught) {
      if (isPasswordError(caught)) setNeedsPassword(true);
      setError(errorText(caught, zh));
    } finally {
      setBusy('');
    }
  };

  const exportAndroid = async () => {
    if (!installationId || !current || busy || blocked) return;
    setBusy('exporting');
    setError('');
    setNotice('');
    try {
      const saved = await api.exportDroppedModAndroidPack(installationId, current.sourcePath, password.trim() || undefined);
      setNotice(zh ? `安卓版可用的贴图包已导出到：${saved}` : `The Android texture pack was saved to: ${saved}`);
    } catch (caught) {
      setError(errorText(caught, zh));
    } finally {
      setBusy('');
    }
  };

  const reset = () => {
    setResult(null);
    setInstalled(null);
    setSourcePath('');
    setQueue([]);
    setPassword('');
    setNeedsPassword(false);
    setWaitingForGame(false);
    setError('');
    setNotice('');
  };

  const installable = current ? current.matchedFiles.filter((file) => (includeCatalog || !file.isCatalog) && !file.conflictWith).length : 0;
  const onlyCatalog = current ? current.hasCatalogBundle && current.matchedFiles.every((file) => file.isCatalog) : false;
  // 有些包里标了“可选”的文件在这份游戏里找不到。要用户看过清单、点头了才跳过它们去装。
  const optionalPending = Boolean(current?.optionalToken) && agreedOptional !== current?.optionalToken;
  const canInstall = Boolean(current?.canInstall) && installable > 0 && !optionalPending && !busy && !blocked;
  const name = current?.displayName ?? '';

  const headline = !desktop
    ? zh ? '从文件安装模组要在电脑上的星枢里操作。' : 'Installing from a file happens in the desktop app.'
    : busy === 'reading'
      ? zh ? '正在读取这个文件…' : 'Reading the file…'
      : busy === 'checking'
        ? zh ? '正在检查它会修改游戏里的哪些文件…' : 'Checking which game files it changes…'
        : busy === 'installing'
          ? zh ? `正在备份并安装“${name}”…` : `Backing up and installing ${name}…`
          : installed
            ? zh ? `“${name || installed.displayName}”安装完成，替换了 ${installed.installedCount} 个文件。` : `${name || installed.displayName} is installed; ${installed.installedCount} files were replaced.`
            : !installationId
              ? zh ? '先告诉星枢游戏装在哪，再安装模组。' : 'Tell XingShu where the game is before installing mods.'
              : current
                ? current.alreadyInstalled
                  ? zh ? `“${name}”已经安装过了。` : `${name} is already installed.`
                  : current.canInstall && installable > 0 && optionalPending
                    ? zh ? `“${name}”可以安装，但有 ${current.unmatchedFiles.length} 个可选文件没找到，需要你先确认。` : `${name} can be installed, but ${current.unmatchedFiles.length} optional file${current.unmatchedFiles.length > 1 ? 's were' : ' was'} not found. Confirm below first.`
                  : current.canInstall && installable > 0
                    ? zh ? `“${name}”可以安装，会替换游戏里 ${installable} 个文件。` : `${name} can be installed. It replaces ${installable} game file${installable > 1 ? 's' : ''}.`
                    : zh ? `“${name}”现在无法安装。` : `${name} cannot be installed right now.`
                : zh ? '把模组文件拖进这个窗口，或者选择一个。' : 'Drop a mod file onto this window, or choose one.';

  return (
    <div className="xs-page">
      <div className="xs-page-main" data-update-busy={busy === 'installing' ? 'true' : undefined}>
        <header className="xs-look-head">
          <h1 className="xs-h-page">{headline}</h1>
          <p className="xs-muted">
            {current
              ? `${label(SOURCE_KIND, current.sourceKind, zh)}，${current.sourcePath}`
              : zh
                ? '支持 .zip、.rar、.xspkg、.apmm、.bundle，或解压后的模组文件夹。安装前会先备份将被修改的文件，出现问题时可撤销。'
                : 'Supports .zip, .rar, .xspkg, .apmm, .bundle, or an extracted mod folder. Files are backed up first, so an install can be undone.'}
          </p>

          {desktop && (
            <div className="xs-chip-row">
              <input ref={picker} type="file" accept=".zip,.rar,.xspkg,.apmm,.bundle" hidden onChange={(event) => void pickFile(event)} />
              {!installationId ? (
                <button type="button" className="xs-btn xs-btn--primary" onClick={() => launch.setLocationOpen(true)}>
                  {zh ? '选择游戏位置' : 'Choose game folder'}
                </button>
              ) : installed || current?.alreadyInstalled ? (
                <Link className="xs-btn xs-btn--primary" to="/extensions/launcher">
                  {zh ? '前往模组页管理' : 'Manage it on the mods page'}
                </Link>
              ) : current ? (
                <button type="button" className="xs-btn xs-btn--primary" disabled={!canInstall} onClick={() => void install()}>
                  {busy === 'installing' ? (zh ? '正在安装…' : 'Installing…') : zh ? '备份并安装' : 'Back up and install'}
                </button>
              ) : (
                <button type="button" className="xs-btn xs-btn--primary" disabled={Boolean(busy) || blocked} onClick={() => picker.current?.click()}>
                  {zh ? '选择模组文件' : 'Choose a mod file'}
                </button>
              )}
              {current && (current.androidExportableCount ?? 0) > 0 && (
                <button type="button" className="xs-btn xs-btn--outline" disabled={Boolean(busy) || blocked} onClick={() => void exportAndroid()}>
                  {busy === 'exporting'
                    ? zh ? '正在导出…' : 'Exporting…'
                    : zh ? `导出安卓版贴图包（${current.androidExportableCount} 张）` : `Export Android texture pack (${current.androidExportableCount})`}
                </button>
              )}
              {(current || sourcePath) && (
                <button type="button" className="xs-btn xs-btn--quiet" disabled={Boolean(busy)} onClick={reset}>
                  {zh ? '选择其他文件' : 'Choose another file'}
                </button>
              )}
            </div>
          )}

          {error && (
            <p className="xs-mods-error" role="alert">
              {error}
            </p>
          )}
          {notice && (
            <p className="xs-note xs-look-note" role="status">
              {notice}
            </p>
          )}
          {/* 只有 .xspkg 会记进安装记录，能在那里撤销；其他的在模组页卸载，文件就还原了。 */}
          {installed?.backupId && !installed.transactionId && (
            <p className="xs-muted xs-small">
              {zh ? '原文件已备份。如需还原，可在 ' : 'The original files are backed up. To go back, open the '}
              <Link className="xs-link xs-inline-link" to="/extensions/launcher">
                {zh ? '模组页' : 'Mods page'}
              </Link>
              {zh ? ' 找到此模组，点击“卸载”。' : ', find this mod and click “Remove”.'}
            </p>
          )}
          {installed?.backupId && installed.transactionId && (
            <p className="xs-muted xs-small">
              {zh ? '原文件已备份。如需还原，可在 ' : 'The original files are backed up. To go back, open '}
              <Link className="xs-link xs-inline-link" to="/maintenance/transactions">
                {zh ? '安装记录' : 'install history'}
              </Link>
              {zh ? ' 中撤销此次安装。' : ' and undo this install.'}
            </p>
          )}
        </header>

        {desktop && needsPassword && (
          <form
            className="xs-location-form"
            onSubmit={(event) => {
              event.preventDefault();
              void inspect(sourcePath, password.trim(), true);
            }}
          >
            <input
              type="password"
              className="xs-input"
              value={password}
              disabled={Boolean(busy)}
              onChange={(event) => setPassword(event.target.value)}
              aria-label={zh ? '压缩包的解压密码' : 'Archive password'}
              placeholder={zh ? '压缩包有密码，请在此输入（仅本次使用，不保存）' : 'This archive has a password; enter it here (used once, never saved)'}
            />
            <button type="submit" className="xs-btn xs-btn--outline" disabled={Boolean(busy) || !password.trim()}>
              {zh ? '使用密码重试' : 'Try with password'}
            </button>
          </form>
        )}

        {desktop && !current && !needsPassword && installationId && (
          <form
            className="xs-location-form"
            onSubmit={(event) => {
              event.preventDefault();
              void inspect(sourcePath);
            }}
          >
            <input
              className="xs-input"
              value={sourcePath}
              disabled={Boolean(busy) || blocked}
              onChange={(event) => setSourcePath(event.target.value)}
              aria-label={zh ? '模组文件或文件夹的路径' : 'Path to the mod file or folder'}
              placeholder={zh ? '也可以将文件或文件夹的路径粘贴到这里' : 'Or paste the path to a file or folder here'}
            />
            <button type="submit" className="xs-btn xs-btn--outline" disabled={Boolean(busy) || blocked || !sourcePath.trim()}>
              {busy === 'checking' ? (zh ? '正在检查…' : 'Checking…') : zh ? '检查' : 'Check'}
            </button>
          </form>
        )}

        {queue.length > 1 && (
          <div className="xs-chip-row" aria-label={zh ? '本次拖入的文件' : 'Dropped files'}>
            {queue.map((path) => (
              <button
                key={path}
                type="button"
                className="xs-btn xs-btn--outline xs-btn--sm"
                aria-pressed={path === sourcePath}
                disabled={Boolean(busy)}
                onClick={() => void inspect(path)}
              >
                {fileName(path)}
              </button>
            ))}
          </div>
        )}

        {current && (
          <>
            {(current.warnings.length > 0 || current.conflicts.length > 0 || (onlyCatalog && !includeCatalog)) && (
              <ul className="xs-note xs-import-notes">
                {onlyCatalog && !includeCatalog && (
                  <li>{zh ? '包内只有 catalog.bundle，需勾选下方选项才能安装。' : 'This package only contains catalog.bundle; tick the option below to install it.'}</li>
                )}
                {current.conflicts.map((conflict) => (
                  <li key={`c-${conflict}`}>{conflict}</li>
                ))}
                {current.warnings.map((warning) => (
                  <li key={`w-${warning}`}>{warning}</li>
                ))}
              </ul>
            )}

            {current.hasCatalogBundle && (
              <label className="xs-check">
                <input
                  type="checkbox"
                  checked={includeCatalog}
                  disabled={Boolean(busy) || blocked || current.alreadyInstalled}
                  onChange={(event) => setIncludeCatalog(event.target.checked)}
                />
                <span>
                  {zh
                    ? '同时替换 catalog.bundle。仅当它与游戏当前使用的清单内容完全一致时才能替换，否则会被拦截。不确定时请勿勾选。'
                    : 'Also replace catalog.bundle. This only goes through when it is identical to the catalog the game is using now; anything else is refused. Leave it off if unsure.'}
                </span>
              </label>
            )}

            {current.optionalToken && !current.alreadyInstalled && (
              <label className="xs-check">
                <input
                  type="checkbox"
                  checked={agreedOptional === current.optionalToken}
                  disabled={Boolean(busy) || blocked}
                  onChange={(event) => setAgreedOptional(event.target.checked ? current.optionalToken : undefined)}
                />
                <span>
                  {zh
                    ? `包内有 ${current.unmatchedFiles.length} 个标为“可选”的文件，在你的游戏中未找到。我已查看下方清单，跳过这些文件，只安装能找到的。`
                    : `${current.unmatchedFiles.length} file${current.unmatchedFiles.length > 1 ? 's' : ''} marked optional were not found in your game. I have checked the list below; skip them and install the rest.`}
                </span>
              </label>
            )}

            {current.matchedFiles.length > 0 && (
              <details className="xs-set-history" open={current.matchedFiles.length <= 6}>
                <summary>{zh ? `将修改的文件（${current.matchedFiles.length} 个）` : `Files it changes (${current.matchedFiles.length})`}</summary>
                <ul className="xs-rows xs-file-rows">
                  {current.matchedFiles.map((file) => (
                    <li key={`${file.sourceEntry}->${file.targetRel}`}>
                      <span className="xs-file-path">{file.targetRel}</span>
                      <span className="xs-record-meta xs-muted">
                        <span className={`xs-tag${file.isCatalog || file.conflictWith ? '' : ' xs-tag--plain'}`}>{label(TARGET_KIND, file.targetKind, zh)}</span>
                        <span>{formatModBytes(file.size)}</span>
                        <span>{zh ? `来自 ${file.sourceEntry}` : `from ${file.sourceEntry}`}</span>
                        {file.alreadySame && <span>{zh ? '与游戏中当前文件相同' : 'same as the current file'}</span>}
                        {file.conflictWith && <span className="xs-update-warn">{zh ? `与“${file.conflictWith}”修改同一个文件` : `conflicts with ${file.conflictWith}`}</span>}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            )}

            {current.unmatchedFiles.length > 0 && (
              <details className="xs-set-history" open={Boolean(current.optionalToken) || !current.canInstall}>
                <summary>
                  {current.optionalToken
                    ? zh ? `未找到的可选文件（${current.unmatchedFiles.length} 个）` : `Optional files not found (${current.unmatchedFiles.length})`
                    : zh ? `与你的游戏不匹配的文件（${current.unmatchedFiles.length} 个）` : `Files that do not match your game (${current.unmatchedFiles.length})`}
                </summary>
                <ul className="xs-rows xs-file-rows">
                  {current.unmatchedFiles.map((file) => (
                    <li key={file.sourceEntry}>
                      <span className="xs-file-path">{file.sourceEntry}</span>
                      <span className="xs-record-meta xs-muted">
                        <span>{formatModBytes(file.size)}</span>
                        <span>{file.reason}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            )}

            {(current.previewFiles.length > 0 || current.docFiles.length > 0) && (
              <p className="xs-muted xs-small">
                {current.previewFiles.length > 0 && (zh ? `包内附带的预览图：${current.previewFiles.join('、')}（仅供预览，不会放入游戏）。` : `Previews in the package: ${current.previewFiles.join(', ')} (not copied into the game). `)}
                {current.docFiles.length > 0 && (zh ? `附带的说明：${current.docFiles.join('、')}。` : `Docs: ${current.docFiles.join(', ')}.`)}
              </p>
            )}
          </>
        )}

        {desktop && installationId && <OtherFiles key={installationId} installationId={installationId} zh={zh} blocked={blocked} onChanged={mods.reload} />}
      </div>
    </div>
  );
}

interface LibraryFile {
  target: string;
  assets: string[];
  size: number;
}
interface LibraryEntry {
  id: string;
  name: string;
  author: string;
  archive: string;
  files: LibraryFile[];
  unmappedCount: number;
  conflicts: string[];
  status: string;
  canInstall: boolean;
  canRestore: boolean;
}
interface Finding {
  name: string;
  path: string;
  sha256: string;
  level: string;
  description: string;
}
interface ModReport {
  gamePath: string;
  libraryPath: string | null;
  compatible: boolean;
  findings: Finding[];
  library: LibraryEntry[];
  notes: string[];
}

const FINDING_LEVEL: Record<string, [string, string]> = {
  conflict: ['与星枢冲突', 'Conflicts with XingShu'],
  compatible: ['已识别，可兼容', 'Known and compatible'],
  review: ['未识别，需你确认', 'Unknown, needs review'],
};

/** 游戏目录里不是星枢装的插件文件，以及电脑上配套的本地贴图模组库（有才显示）。 */
function OtherFiles({ installationId, zh, blocked, onChanged }: { installationId: string; zh: boolean; blocked: boolean; onChanged: () => void }) {
  const [report, setReport] = useState<ModReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [armed, setArmed] = useState('');
  const [acting, setActing] = useState(false);
  const [query, setQuery] = useState('');
  const alive = useRef(true);
  const ticket = useRef(0);

  const load = useCallback(async () => {
    const mine = ++ticket.current;
    setBusy(true);
    setError('');
    try {
      const next = await invoke<ModReport>('get_external_mod_report', { installationId });
      if (mine === ticket.current && alive.current) setReport(next);
    } catch (caught) {
      if (mine === ticket.current && alive.current) setError(errorText(caught, zh));
    } finally {
      if (mine === ticket.current && alive.current) setBusy(false);
    }
  }, [installationId, zh]);

  useWindowReturn(() => {
    if (!acting && !busy) void load();
  }, 5000);

  useEffect(() => {
    alive.current = true;
    void load();
    return () => {
      alive.current = false;
      ticket.current++;
    };
  }, [load]);

  const act = async (item: LibraryEntry, operation: 'install' | 'restore') => {
    const key = `${operation}:${item.id}`;
    if (blocked || busy) return;
    if (armed !== key) {
      setArmed(key);
      return;
    }
    setArmed('');
    setBusy(true);
    setActing(true);
    setError('');
    setNotice('');
    try {
      const message = await invoke<string>('external_mod_action', { installationId, itemId: item.id, action: operation });
      onChanged();
      if (alive.current) {
        setNotice(message);
        await load();
      }
    } catch (caught) {
      if (alive.current) setError(errorText(caught, zh));
    } finally {
      if (alive.current) {
        setBusy(false);
        setActing(false);
      }
    }
  };

  const saveReport = async () => {
    if (blocked || busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const path = await invoke<string>('archive_external_mod_report', { installationId });
      if (alive.current) setNotice(zh ? `检查结果和相应文件的副本已保存到：${path}。原文件不受影响。` : `The report and copies of those files were saved to: ${path}. The originals are untouched.`);
    } catch (caught) {
      if (alive.current) setError(errorText(caught, zh));
    } finally {
      if (alive.current) setBusy(false);
    }
  };

  const library = report?.library ?? [];
  const shown = library.filter((item) => `${item.name} ${item.author} ${item.archive}`.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <section aria-labelledby="xs-import-other" data-update-busy={acting ? 'true' : undefined}>
      <div className="xs-look-section-head">
        <h2 className="xs-h-section" id="xs-import-other">
          {zh ? '游戏文件夹中非星枢安装的内容' : 'Things in the game folder XingShu did not install'}
        </h2>
        <div className="xs-chip-row">
          <button type="button" className="xs-link" disabled={busy} onClick={() => void load()}>
            {busy ? (zh ? '正在检查…' : 'Checking…') : zh ? '重新检查' : 'Check again'}
          </button>
          {report && report.findings.length > 0 && (
            <button type="button" className="xs-link" disabled={busy || blocked} onClick={() => void saveReport()}>
              {zh ? '保存检查结果' : 'Save a copy of the report'}
            </button>
          )}
        </div>
      </div>

      {error && (
        <p className="xs-mods-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="xs-note xs-look-note" role="status">
          {notice}
        </p>
      )}

      {!report ? (
        <p className="xs-look-empty xs-muted">{busy ? (zh ? '正在检查游戏文件夹中的文件…' : 'Checking files in the game folder…') : zh ? '尚未完成检查。' : 'Not checked yet.'}</p>
      ) : report.findings.length === 0 ? (
        <p className="xs-look-empty xs-muted">
          {zh ? '未发现其他插件或加载器文件。（手动替换过的贴图无法在此检测。）' : 'No other plugin or loader files were found. (Manually replaced textures are not detected here.)'}
        </p>
      ) : (
        <ul className="xs-rows">
          {report.findings.map((finding) => (
            <li className="xs-row xs-set-row" key={finding.path} title={`SHA-256 ${finding.sha256}`}>
              <span className={`xs-tile${finding.level === 'compatible' ? '' : ' xs-tile--warn'}`} aria-hidden="true">
                {finding.level === 'compatible' ? '✓' : finding.level === 'conflict' ? '!' : '?'}
              </span>
              <div className="xs-row-main">
                <span className="xs-row-title">{finding.name}</span>
                <span className="xs-row-note">{finding.description}</span>
                <span className="xs-row-note">{finding.path}</span>
              </div>
              <span className={`xs-tag${finding.level === 'compatible' ? ' xs-tag--plain' : ''}`}>{label(FINDING_LEVEL, finding.level, zh)}</span>
            </li>
          ))}
        </ul>
      )}

      {library.length > 0 && (
        <>
          <div className="xs-look-section-head xs-import-library-head">
            <h2 className="xs-h-section">{zh ? `本地贴图模组库（${library.length} 个）` : `Local texture mod library (${library.length})`}</h2>
            {library.length > 8 && (
              <input
                className="xs-input xs-import-search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                aria-label={zh ? '在模组库中搜索' : 'Search the library'}
                placeholder={zh ? '搜索模组或作者' : 'Find a mod or author'}
              />
            )}
          </div>
          <p className="xs-muted xs-small">
            {report?.libraryPath
              ? zh ? `文件位于 ${report.libraryPath}。启用前请先正常退出游戏。` : `Files are in ${report.libraryPath}. Quit the game before enabling one.`
              : zh ? '未找到配套的 ModLibrary 文件夹，因此只能查看，无法启用。' : 'The companion ModLibrary folder was not found, so entries can be viewed but not enabled.'}
          </p>
          <ul className="xs-rows">
            {shown.map((item) => (
              <li className="xs-row xs-set-row" key={item.id}>
                <span className="xs-tile" aria-hidden="true">
                  {item.name.slice(0, 1).toUpperCase()}
                </span>
                <div className="xs-row-main">
                  <span className="xs-row-title">{item.name}</span>
                  <span className="xs-row-note">
                    {zh ? `作者 ${item.author}，${item.files.length} 张贴图` : `By ${item.author}, ${item.files.length} textures`}
                    {item.unmappedCount > 0 ? (zh ? `，另有 ${item.unmappedCount} 个文件（模型、语音）暂时无法安装` : `, ${item.unmappedCount} other files (models, voice) cannot be installed yet`) : ''}
                    {zh ? `。${item.status}` : `. ${item.status}`}
                  </span>
                  {item.conflicts.length > 0 && (
                    <span className="xs-row-note xs-update-warn">
                      {zh ? `不能与以下模组同时启用：${item.conflicts.join('、')}` : `Cannot be enabled together with: ${item.conflicts.join(', ')}`}
                    </span>
                  )}
                </div>
                <div className="xs-set-side">
                  {item.canRestore && (
                    <button
                      type="button"
                      className="xs-btn xs-btn--outline xs-btn--sm"
                      disabled={busy || blocked}
                      onClick={() => void act(item, 'restore')}
                      onBlur={() => setArmed((value) => (value === `restore:${item.id}` ? '' : value))}
                    >
                      {armed === `restore:${item.id}` ? (zh ? '再次点击，还原为原来的贴图' : 'Click again to restore') : zh ? '还原' : 'Restore'}
                    </button>
                  )}
                  {item.canInstall && (
                    <button
                      type="button"
                      className="xs-btn xs-btn--outline xs-btn--sm"
                      disabled={busy || blocked}
                      onClick={() => void act(item, 'install')}
                      onBlur={() => setArmed((value) => (value === `install:${item.id}` ? '' : value))}
                    >
                      {armed === `install:${item.id}`
                        ? zh ? `再次点击，备份并替换 ${item.files.length} 张贴图` : `Click again to back up and replace ${item.files.length} textures`
                        : zh ? '启用' : 'Enable'}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {shown.length === 0 && <p className="xs-look-empty xs-muted">{zh ? '未找到匹配项。' : 'Nothing matches.'}</p>}
        </>
      )}

      {report && report.notes.length > 0 && (
        <details className="xs-set-history">
          <summary>{zh ? '关于适配和备份的说明' : 'Notes on compatibility and backups'}</summary>
          {report.notes.map((note) => (
            <p className="xs-set-line" key={note}>
              {note}
            </p>
          ))}
        </details>
      )}
    </section>
  );
}
