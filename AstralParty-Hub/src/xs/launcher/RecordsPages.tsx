import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '../../i18n';
import { api } from '../../shared/api/tauri';
import launcherModules from '../../shared/launcherModules.json';
import { isTauriRuntime } from '../../shared/runtime';
import type { Backup, InstallTransaction } from '../../shared/types';
import { useLaunch } from './launchController';
import { useMods } from './modsController';
import { useWindowReturn } from './useWindowReturn';

const MODULE_NAMES = new Map<string, string>(
  (launcherModules as Array<{ id: string; name: string }>).map((module) => [module.id, module.name]),
);

/** 把 `xingshu.launcher.hand-monitor@ceb774…` 这样的包标识换成玩家认识的名字。 */
function packageName(packageId: string, zh: boolean): string {
  const bare = packageId.split('@')[0];
  const slug = bare.startsWith('xingshu.launcher.') ? bare.slice('xingshu.launcher.'.length) : bare;
  if (zh && MODULE_NAMES.has(slug)) return MODULE_NAMES.get(slug)!;
  return slug;
}

function when(iso: string, zh: boolean): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(zh ? 'zh-CN' : 'en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
}

const errorText = (error: unknown) =>
  error && typeof error === 'object' && 'message' in error ? String(error.message) : String(error);

/** 安装记录：每次装、更新、卸载都留一条；装之前有备份的，可以撤销回去。 */
export function InstallHistoryPage() {
  const zh = useTranslation().locale === 'zh-CN';
  const desktop = isTauriRuntime();
  const [items, setItems] = useState<InstallTransaction[] | null>(null);
  const mods = useMods();
  const launch = useLaunch();
  const [backupIds, setBackupIds] = useState<Set<string>>(() => new Set());
  const [loading, setLoading] = useState(false);
  const [armed, setArmed] = useState('');
  const [undoing, setUndoing] = useState('');
  const [notice, setNotice] = useState<{ text: string; bad: boolean } | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    return Promise.all([api.listInstallTransactions(50), api.listBackups().catch(() => [] as Backup[])])
      .then(([transactions, backups]) => {
        setItems(transactions);
        setBackupIds(new Set(backups.map((backup) => backup.id)));
      })
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // 哪几条能撤销：装成功了、当时留了备份，而且是这个模组在这个游戏位置上最近的一次
  // （后端不让撤销已经被更新的安装覆盖掉的旧记录）。
  // 备份和安装记录用的是同一个编号；记录上的 backup_id 后端一直没写进数据库，所以要对着备份清单认。
  const undoable = useMemo(() => {
    const latest = new Set<string>();
    const seen = new Set<string>();
    for (const item of [...(items ?? [])].sort((a, b) => b.started_at.localeCompare(a.started_at))) {
      if (item.state !== 'COMPLETED') continue;
      const slot = `${item.game_installation_id ?? ''}|${item.package_id}`;
      if (seen.has(slot)) continue;
      seen.add(slot);
      if (item.backup_id || backupIds.has(item.id)) latest.add(item.id);
    }
    return latest;
  }, [items, backupIds]);

  useWindowReturn(() => {
    if (!undoing) void load();
  });

  const undo = async (item: InstallTransaction) => {
    if (armed !== item.id) {
      setArmed(item.id);
      return;
    }
    setArmed('');
    setUndoing(item.id);
    setNotice(null);
    try {
      await api.rollbackTransaction(item.id);
      setNotice({
        text: zh ? `已撤销“${packageName(item.package_id, zh)}”的此次安装，文件已恢复到安装前的状态。` : `Undone. Files for ${packageName(item.package_id, zh)} were restored.`,
        bad: false,
      });
      // 模组页、主页和启动栏上的状态是另一处记着的，撤销改了游戏里的文件，要叫它们重新看一遍。
      mods.reload();
      launch.recheck();
      await load();
    } catch (error) {
      setNotice({ text: zh ? `撤销失败：${errorText(error)}` : `Could not undo: ${errorText(error)}`, bad: true });
    } finally {
      setUndoing('');
    }
  };

  const headline = !desktop
    ? zh ? '安装记录要在电脑上的星枢里查看。' : 'Install history is shown in the desktop app.'
    : items === null
      ? zh ? '正在读取安装记录…' : 'Loading install history…'
      : items.length === 0
        ? zh ? '还没有安装记录。' : 'Nothing has been installed yet.'
        : zh ? `最近 ${items.length} 次安装和改动。` : `Your last ${items.length} installs and changes.`;

  return (
    <div className="xs-page">
      <div className="xs-page-main" data-update-busy={undoing ? 'true' : undefined}>
        <header className="xs-look-head">
          <h1 className="xs-h-page">{headline}</h1>
          <p className="xs-muted">
            {items?.length === 0
              ? zh ? '安装第一个模组后，会显示在这里。' : 'Your first installed mod will show up here.'
              : zh ? '安装前保留了备份的记录可以撤销，文件会恢复到安装前的状态。' : 'Installs that kept a backup can be undone; files go back to how they were.'}
          </p>
          {desktop && (
            <div className="xs-chip-row">
              <button type="button" className="xs-btn xs-btn--outline" disabled={loading} onClick={() => void load()}>
                {loading ? (zh ? '正在刷新…' : 'Refreshing…') : zh ? '刷新' : 'Refresh'}
              </button>
              <Link className="xs-btn xs-btn--quiet" to="/maintenance/backups">
                {zh ? '查看备份' : 'See backups'}
              </Link>
            </div>
          )}
          {notice && (
            <p className="xs-note xs-look-note" role={notice.bad ? 'alert' : 'status'}>
              {notice.text}
            </p>
          )}
        </header>

        {items && items.length > 0 && (
          <ul className="xs-rows">
            {items.map((item) => {
              const failed = item.state.includes('FAIL');
              const name = packageName(item.package_id, zh);
              return (
                <li className="xs-row xs-set-row" key={item.id} title={`${item.package_id} · ${item.id}`}>
                  <span className={`xs-tile${failed ? ' xs-tile--warn' : ''}`} aria-hidden="true">
                    {name.slice(0, 1).toUpperCase()}
                  </span>
                  <div className="xs-row-main">
                    <span className="xs-row-title">
                      {name} <span className="xs-muted xs-small">v{item.package_version}</span>
                    </span>
                    <span className="xs-row-note xs-record-meta">
                      <span>{when(item.started_at, zh)}</span>
                      <span className="xs-tag xs-tag--plain">{item.operation}</span>
                      <span className={`xs-tag${failed ? '' : ' xs-tag--plain'}`}>{item.state}</span>
                    </span>
                    {item.error_message && <span className="xs-row-note">{item.error_message}</span>}
                  </div>
                  {undoable.has(item.id) && (
                    <div className="xs-set-side">
                      <button
                        type="button"
                        className="xs-btn xs-btn--outline xs-btn--sm"
                        disabled={Boolean(undoing)}
                        onClick={() => void undo(item)}
                        onBlur={() => setArmed((current) => (current === item.id ? '' : current))}
                      >
                        {undoing === item.id
                          ? zh ? '正在撤销…' : 'Undoing…'
                          : armed === item.id
                            ? zh ? '再次点击，撤销此次安装' : 'Click again to restore'
                            : zh ? '撤销' : 'Undo'}
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

/** 备份：星枢装模组包之前自动留的底。这里只是清单，要还原去安装记录里撤销。 */
export function BackupsPage() {
  const zh = useTranslation().locale === 'zh-CN';
  const desktop = isTauriRuntime();
  const [items, setItems] = useState<Backup[] | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    return api
      .listBackups()
      .then(setItems)
      .catch(() => setItems([]))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    void load();
  }, [load]);
  useWindowReturn(() => void load());

  const headline = !desktop
    ? zh ? '备份要在电脑上的星枢里查看。' : 'Backups are shown in the desktop app.'
    : items === null
      ? zh ? '正在读取备份…' : 'Loading backups…'
      : items.length === 0
        ? zh ? '现在没有备份。' : 'There are no backups yet.'
        : zh ? `星枢替你保留了 ${items.length} 份备份。` : `XingShu is keeping ${items.length} backup${items.length > 1 ? 's' : ''} for you.`;

  return (
    <div className="xs-page">
      <div className="xs-page-main">
        <header className="xs-look-head">
          <h1 className="xs-h-page">{headline}</h1>
          <p className="xs-muted">
            {zh
              ? '安装模组包之前，星枢会先备份将要改动的文件。如需还原，请在安装记录中点击相应记录的“撤销”。'
              : 'Before a mod package is installed, XingShu saves the files it will change. To go back, undo that install in the install history.'}
          </p>
          {desktop && (
            <div className="xs-chip-row">
              <Link className="xs-btn xs-btn--primary" to="/maintenance/transactions">
                {zh ? '前往安装记录' : 'Open install history'}
              </Link>
              <button type="button" className="xs-btn xs-btn--outline" disabled={loading} onClick={() => void load()}>
                {loading ? (zh ? '正在刷新…' : 'Refreshing…') : zh ? '刷新' : 'Refresh'}
              </button>
            </div>
          )}
        </header>

        {items && items.length > 0 && (
          <ul className="xs-rows">
            {items.map((item) => {
              const name = item.target_id ? packageName(item.target_id, zh) : zh ? '整体备份' : 'Full backup';
              return (
                <li className="xs-row xs-set-row" key={item.id} title={item.id}>
                  <span className="xs-tile" aria-hidden="true">
                    {name.slice(0, 1).toUpperCase()}
                  </span>
                  <div className="xs-row-main">
                    <span className="xs-row-title">{name}</span>
                    <span className="xs-row-note xs-record-meta">
                      <span>{when(item.created_at, zh)}</span>
                      <span className="xs-tag xs-tag--plain">{item.backup_type}</span>
                      <span className="xs-tag xs-tag--plain">{item.status}</span>
                    </span>
                    <span className="xs-row-note">{item.storage_path}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {items?.length === 0 && (
          <p className="xs-muted">
            {zh
              ? '星枢插件本体和本地贴图模组库不在这里还原，请分别在模组页的“更多”菜单和“从文件安装模组”页操作。'
              : 'Restoring the XingShu plugin itself or the texture library happens where each is installed.'}
          </p>
        )}
      </div>
    </div>
  );
}
