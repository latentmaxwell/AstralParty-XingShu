import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { Link } from 'react-router-dom';
import { api } from '../../shared/api/tauri';
import { isTauriRuntime } from '../../shared/runtime';
import type { ProbeResult, ProviderMetadata } from '../../shared/types';
import type { Inventory } from '../../pages/extensions/ExtensionWorkspace';
import { selectedRuntimeSessions } from '../../pages/runtime/selectedRuntimeSessions';
import { errorText } from './errorText';
import { useLaunch } from './launchController';
import { fileWarnings } from './pluginIssue';
import { useWindowReturn } from './useWindowReturn';

interface Session {
  connectionId: string;
  platformId: string;
  pid: number;
  executablePath?: string;
  runtimeVersion?: string;
  boundRole?: string;
  connectionState: string;
}

interface ProcessState {
  processIds: number[];
  bepInExFilesDetected: boolean;
}

type CheckState = 'ok' | 'warn' | 'idle' | 'busy';

interface Check {
  key: string;
  state: CheckState;
  title: string;
  note?: string;
  action?: ReactNode;
}

const GLYPH: Record<CheckState, string> = { ok: '✓', warn: '!', idle: '–', busy: '…' };

/**
 * “检查问题”：把“为什么模组没生效”拆成几件能看懂的事，一行一件，
 * 有问题的那一行直接告诉人该怎么办。
 */
export function DiagnosticsPage() {
  const launch = useLaunch();
  const { zh, target, disk } = launch;
  const game = target.selected;
  const desktop = isTauriRuntime();

  const [inventory, setInventory] = useState<{ id: string; value: Inventory } | null>(null);
  const [inventoryError, setInventoryError] = useState('');
  const [live, setLive] = useState<{ id: string; process: ProcessState | null; sessions: Session[]; error: string } | null>(null);
  const [checking, setChecking] = useState(false);
  const ticket = useRef(0);

  const readFiles = useCallback(async () => {
    if (!desktop) return;
    const mine = ++ticket.current;
    setInventoryError('');
    if (!game) {
      setInventory(null);
      return;
    }
    setChecking(true);
    try {
      const value = await invoke<Inventory>('get_extension_inventory', { installationId: game.id });
      if (mine === ticket.current) setInventory({ id: game.id, value });
    } catch (error) {
      if (mine === ticket.current) setInventoryError(errorText(error, zh));
    } finally {
      if (mine === ticket.current) setChecking(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [desktop, game?.id]);

  useEffect(() => {
    void readFiles();
    return () => {
      ticket.current++;
    };
  }, [readFiles]);

  // 游戏开没开、连没连上，每 3 秒看一次；离开这一页就停。
  useEffect(() => {
    if (!desktop || !game) {
      setLive(null);
      return;
    }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      const [sessions, process] = await Promise.allSettled([
        invoke<Session[]>('get_runtime_sessions'),
        invoke<ProcessState>('get_extension_runtime_state', { installationId: game.id }),
      ]);
      if (cancelled) return;
      setLive({
        id: game.id,
        sessions: sessions.status === 'fulfilled' ? selectedRuntimeSessions(sessions.value, game.platform, game.executable_path) : [],
        process: process.status === 'fulfilled' ? process.value : null,
        error: [sessions, process]
          .filter((result): result is PromiseRejectedResult => result.status === 'rejected')
          .map((result) => errorText(result.reason, zh))
          .join(zh ? '；' : '; '),
      });
      timer = setTimeout(poll, 3000);
    };
    void poll();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [desktop, game?.id, game?.platform, game?.executable_path]);

  const recheck = () => {
    void launch.refresh();
    void readFiles();
  };
  useWindowReturn(() => {
    void launch.recheck();
    void readFiles();
  }, 5000);

  const current = live && game && live.id === game.id ? live : null;
  const files = inventory && game && inventory.id === game.id ? inventory.value : null;
  const running = Boolean(current?.process?.processIds.length);
  const connected = Boolean(current?.sessions.length);

  const goHome = (
    <Link className="xs-btn xs-btn--outline xs-btn--sm" to="/dashboard">
      {zh ? '前往主页' : 'Go to home'}
    </Link>
  );
  const goMods = (
    <Link className="xs-btn xs-btn--outline xs-btn--sm" to="/extensions/launcher">
      {zh ? '前往模组页' : 'Open Mods'}
    </Link>
  );

  // 游戏里没有插件的两种情况：装不上，或者还没装。都连不上，“尚未连接”那一行要说这个原因。
  const notInstalled = zh ? '游戏中尚未安装星枢插件' : 'The XingShu plugin is not installed';
  const missing = launch.blocker?.title ?? (disk?.state === 'installable' ? notInstalled : '');

  const checks: Check[] = [];

  if (!game) {
    checks.push({
      key: 'game',
      state: target.busy ? 'busy' : 'warn',
      title: target.busy ? (zh ? '正在检测游戏位置…' : 'Looking for the game…') : zh ? '尚未找到游戏' : 'The game was not found',
      note: zh ? '选择渠道和游戏位置后，才能检查以下各项。' : 'Pick your edition and game folder so the rest can be checked.',
      action: (
        <button type="button" className="xs-btn xs-btn--primary xs-btn--sm" onClick={() => launch.setLocationOpen(true)}>
          {zh ? '选择游戏位置' : 'Choose folder'}
        </button>
      ),
    });
  } else {
    checks.push({
      key: 'game',
      state: 'ok',
      title: zh ? `已找到游戏，${launch.channelShort}` : `Game found, ${launch.channelShort}`,
      note: game.install_path,
      action: (
        <button type="button" className="xs-btn xs-btn--quiet xs-btn--sm" onClick={() => launch.setLocationOpen(true)}>
          {zh ? '重新选择' : 'Not this one'}
        </button>
      ),
    });

    if (connected && (!disk || launch.diskIssue)) {
      // 游戏里的插件正连着，说明它在起作用：文件没读成、或者认不出来，都不要紧。
      checks.push({ key: 'plugin', state: 'ok', title: zh ? '星枢插件已安装到游戏' : 'The XingShu plugin is installed' });
    } else if (!disk) {
      checks.push(
        launch.checkProblem
          ? { key: 'plugin', state: 'warn', title: zh ? '无法确认星枢插件是否已安装' : 'Could not read the XingShu plugin', note: launch.checkProblem }
          : { key: 'plugin', state: 'busy', title: zh ? '正在检测星枢插件是否已安装…' : 'Checking the XingShu plugin…' },
      );
    } else if (disk.state === 'installed') {
      checks.push({
        key: 'plugin',
        state: 'ok',
        title: zh ? '星枢插件已安装到游戏' : 'The XingShu plugin is installed',
        note: launch.installedComponentVersion ? (zh ? `版本 ${launch.installedComponentVersion}` : `Version ${launch.installedComponentVersion}`) : undefined,
      });
    } else if (disk.state === 'updateAvailable') {
      checks.push({
        key: 'plugin',
        state: 'warn',
        title: zh ? '星枢插件有新版本' : 'The XingShu plugin has an update',
        note: zh
          ? `已安装 ${launch.installedComponentVersion ?? '旧版'}，最新为 ${launch.availableComponentVersion ?? '更新版'}。回到主页点击“立即更新”即可。`
          : `Installed ${launch.installedComponentVersion ?? 'older'}, available ${launch.availableComponentVersion ?? 'newer'}. Go to the home page and click “Upgrade now”.`,
        action: goHome,
      });
    } else if (launch.blocker) {
      const { kind, title, note } = launch.blocker;
      checks.push({
        key: 'plugin',
        state: 'warn',
        title,
        note,
        action: kind === 'resource' ? goHome : kind === 'files' || kind === 'conflict' ? goMods : undefined,
      });
    } else {
      checks.push({
        key: 'plugin',
        state: 'warn',
        title: notInstalled,
        note: zh ? '前往模组页点击“立即安装”即可。' : 'Open the Mods page and click “Install now”.',
        action: goMods,
      });
    }

    if (!current) {
      checks.push({ key: 'process', state: 'busy', title: zh ? '正在检测游戏是否在运行…' : 'Checking whether the game is running…' });
    } else if (!current.process) {
      checks.push({ key: 'process', state: 'warn', title: zh ? '无法确认游戏是否在运行' : 'Could not tell whether the game is running', note: current.error });
    } else if (running) {
      checks.push({
        key: 'process',
        state: 'ok',
        title: zh ? '游戏正在运行' : 'The game is running',
        note: zh ? `进程号 ${current.process.processIds.join('、')}` : `Process ${current.process.processIds.join(', ')}`,
      });
      checks.push(
        connected
          ? {
              key: 'link',
              state: 'ok',
              title: zh ? '星枢已连接游戏' : 'XingShu is connected to the game',
              note: zh
                ? `游戏内的星枢插件版本 ${current.sessions.map((session) => session.runtimeVersion || '未报告版本').join('、')}`
                : `In-game XingShu ${current.sessions.map((session) => session.runtimeVersion || 'unknown').join(', ')}`,
            }
          : {
              key: 'link',
              // 插件没装上就连不上，这是同一件事，上面已经算过一处，这里只说明原因。
              state: missing ? 'idle' : 'warn',
              title: zh ? '游戏正在运行，但星枢尚未连接' : 'The game is running but XingShu is not connected',
              note: !missing
                ? zh
                  ? '刚启动时需等待十几秒。如果始终无法连接，请退出游戏，回到主页点击“启动游戏”重新启动。'
                  : 'Give it ten seconds or so after launch. If it never connects, close the game and launch it from the home page.'
                : launch.diskIssue?.kind === 'files'
                  ? zh
                    ? `刚启动时需等待十几秒。如果始终无法连接，请查看上面“${missing}”的说明。`
                    : `Give it ten seconds or so after launch. If it never connects, see “${missing}” above.`
                  : zh
                    ? `星枢要通过星枢插件连接游戏，请查看上面“${missing}”的说明。`
                    : `XingShu connects through its plugin in the game. See “${missing}” above.`,
            },
      );
    } else {
      checks.push({
        key: 'process',
        state: 'idle',
        title: zh ? '游戏未运行' : 'The game is not running',
        note: zh ? '游戏运行时，这里会继续检查星枢是否已连接。' : 'While the game runs, this also checks whether XingShu is connected.',
      });
    }

    if (current?.process) {
      const withPlugin = launch.hasPlugin || connected;
      checks.push(
        current.process.bepInExFilesDetected
          ? {
              key: 'loader',
              state: 'warn',
              title: zh ? '游戏中还安装了 BepInEx' : 'BepInEx is also installed in the game',
              // 安装助手把它当成冲突：不移走就不给安装或更新星枢插件。
              note: withPlugin
                ? zh
                  ? '它可以和星枢同时使用，但两边安装了同类功能时会冲突，更新星枢插件前也需要先备份并移走它。模组表现异常时，可先停用其中一方排查。'
                  : 'It can run next to XingShu, but overlapping features conflict, and it has to be backed up and moved away before the XingShu plugin is updated. If mods misbehave, try disabling one side first.'
                : zh
                  ? '安装星枢插件前，需要先备份并移走它。'
                  : 'It has to be backed up and moved away before the XingShu plugin can be installed.',
              action: withPlugin && (
                <Link className="xs-btn xs-btn--outline xs-btn--sm" to="/tools/plugin-guide">
                  {zh ? '查看共存方法' : 'How they coexist'}
                </Link>
              ),
            }
          : { key: 'loader', state: 'ok', title: zh ? '未发现其他插件加载器' : 'No other plugin loader found' },
      );
    }
  }

  const warnings = fileWarnings(files?.warnings ?? [], connected ? null : launch.blocker?.kind);
  const problems = checks.filter((check) => check.state === 'warn').length + warnings.length + (inventoryError ? 1 : 0);
  const stillChecking = checks.some((check) => check.state === 'busy');

  const headline = !desktop
    ? zh ? '检查问题要在电脑上的星枢里进行。' : 'Diagnostics run in the desktop app.'
    : !game && !target.busy
      ? zh ? '先告诉星枢游戏装在哪。' : 'First, tell XingShu where the game is.'
      : problems > 0
        ? zh ? `有 ${problems} 处需要你看一下。` : `${problems} thing${problems > 1 ? 's need' : ' needs'} your attention.`
        : stillChecking
          ? zh ? '正在检查…' : 'Checking…'
          : connected
            ? zh ? '都正常，星枢已连接游戏。' : 'All good, and XingShu is connected to the game.'
            : zh ? '都正常，没发现问题。' : 'All good. Nothing to fix.';

  return (
    <div className="xs-page">
      <div className="xs-page-main">
        <header className="xs-look-head">
          <h1 className="xs-h-page">{headline}</h1>
          {desktop && (
            <div className="xs-chip-row">
              <button type="button" className="xs-btn xs-btn--outline" disabled={checking || target.busy} onClick={recheck}>
                {checking || target.busy ? (zh ? '正在检查…' : 'Checking…') : zh ? '重新检查' : 'Check again'}
              </button>
            </div>
          )}
        </header>

        {desktop && (
          <section aria-label={zh ? '检查结果' : 'Results'}>
            <ul className="xs-rows xs-checks">
              {checks.map((check) => (
                <li className="xs-row xs-set-row" key={check.key}>
                  <span className={`xs-tile${check.state === 'warn' ? ' xs-tile--warn' : ''}`} aria-hidden="true">
                    {GLYPH[check.state]}
                  </span>
                  <div className="xs-row-main">
                    <span className="xs-row-title">{check.title}</span>
                    {check.note && <span className="xs-row-note">{check.note}</span>}
                  </div>
                  {check.action && <div className="xs-set-side">{check.action}</div>}
                </li>
              ))}
              {warnings.map((warning) => (
                <li className="xs-row xs-set-row" key={warning}>
                  <span className="xs-tile xs-tile--warn" aria-hidden="true">
                    !
                  </span>
                  <div className="xs-row-main">
                    <span className="xs-row-title">{warning}</span>
                  </div>
                </li>
              ))}
            </ul>
            {inventoryError && (
              <p className="xs-set-line is-bad" role="alert">
                {zh ? `读取游戏文件时出错：${inventoryError}` : `Could not read the game files: ${inventoryError}`}
              </p>
            )}
          </section>
        )}

        {desktop && (
          <p className="xs-muted">
            {zh ? '如需撤销出错的安装，可查看 ' : 'Need to undo an install? See '}
            <Link className="xs-link xs-inline-link" to="/maintenance/transactions">
              {zh ? '安装记录' : 'install history'}
            </Link>
            {zh ? ' 和 ' : ' and '}
            <Link className="xs-link xs-inline-link" to="/maintenance/backups">
              {zh ? '备份' : 'backups'}
            </Link>
            {zh ? '。' : '.'}
          </p>
        )}

        {desktop && <Sources zh={zh} />}
      </div>
    </div>
  );
}

/** 数据来源探测：平时用不到，排查“数据页是空的”时才打开，所以收在折叠里，展开才去探测。 */
function Sources({ zh }: { zh: boolean }) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Array<[ProviderMetadata, ProbeResult]> | null>(null);
  const [busy, setBusy] = useState(false);

  const probe = useCallback(() => {
    setBusy(true);
    api
      .probeProviders()
      .then(setRows)
      .catch(() => setRows([]))
      .finally(() => setBusy(false));
  }, []);

  useEffect(() => {
    if (open && rows === null && !busy) probe();
  }, [open, rows, busy, probe]);

  return (
    <details className="xs-set-history" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>{zh ? '数据页为空？查看数据来源' : 'Data pages empty? See where data comes from'}</summary>
      {open && (
        <div className="xs-rows">
          {rows === null || (busy && rows.length === 0) ? (
            <p className="xs-set-line">{zh ? '正在逐个检测…' : 'Probing…'}</p>
          ) : rows.length === 0 ? (
            <p className="xs-set-line">{zh ? '未读取到任何数据来源。' : 'No data sources were found.'}</p>
          ) : (
            rows.map(([meta, result]) => (
              <div className="xs-row xs-set-row" key={meta.id}>
                <span className={`xs-tile${result.available ? '' : ' xs-tile--warn'}`} aria-hidden="true">
                  {result.available ? '✓' : '!'}
                </span>
                <div className="xs-row-main">
                  <span className="xs-row-title">{meta.name}</span>
                  <span className="xs-row-note">
                    {result.status_message}
                    {typeof result.latency_ms === 'number' ? (zh ? `，耗时 ${result.latency_ms} 毫秒` : `, ${result.latency_ms} ms`) : ''}
                  </span>
                </div>
                <span className="xs-tag">{meta.provider_type}</span>
              </div>
            ))
          )}
          <p className="xs-set-line">
            <button type="button" className="xs-link xs-inline-link" disabled={busy} onClick={probe}>
              {busy ? (zh ? '正在检测…' : 'Probing…') : zh ? '重新检测' : 'Probe again'}
            </button>
          </p>
        </div>
      )}
    </details>
  );
}
