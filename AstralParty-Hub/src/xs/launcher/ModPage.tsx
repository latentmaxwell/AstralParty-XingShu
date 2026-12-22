import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { usePlatformAccount } from '../../shared/platformAccountClient';
import { openExternalUrl } from '../../shared/runtime';
import { fetchWorkshopModDetail, formatModBytes, workshopAssetUrl, type WorkshopModItem } from '../../shared/workshopClient';
import { useLaunch } from './launchController';
import { ModActions, ModsNotices, useNoticeScope } from './ModActions';
import { useMods, type ModItem } from './modsController';
import { WEB_BASE_URL } from './useHomeStats';
import { otherVersionPicked, readWebOpenState } from './webOpen';

/**
 * 模组介绍页：左边一张卡说“这是什么、现在怎样、能做什么”，右边是截图、作者写的介绍、
 * 含代码时的文件清单和更新记录。评论、收藏和作者自己的管理工具在网页上。
 * 网页上点“用星枢启动器安装”以后也落在这一页（见 webOpen.ts）。
 */

const WEB_BASE = WEB_BASE_URL;

function inline(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`*]+`)/g;
  let last = 0;
  let key = 0;
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    const token = match[0];
    parts.push(token.startsWith('**') ? <strong key={key++}>{inline(token.slice(2, -2))}</strong> : <code key={key++}>{token.slice(1, -1)}</code>);
    last = match.index + token.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

/** 作者写的介绍：只认标题、列表、加粗和行内代码，其余原样成段。 */
function Prose({ text }: { text: string }) {
  const nodes: ReactNode[] = [];
  let bullets: string[] = [];
  let steps: Array<[number, string]> = [];
  let key = 0;
  const flush = () => {
    if (bullets.length) {
      nodes.push(<ul key={key++}>{bullets.map((line, index) => <li key={index}>{inline(line)}</li>)}</ul>);
      bullets = [];
    }
    if (steps.length) {
      nodes.push(<ol key={key++}>{steps.map(([number, line], index) => <li key={index} value={number}>{inline(line)}</li>)}</ol>);
      steps = [];
    }
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) {
      flush();
    } else if (line.startsWith('### ') || line.startsWith('## ') || line.startsWith('# ')) {
      flush();
      nodes.push(<h3 className="xs-h-section" key={key++}>{line.replace(/^#+\s+/, '')}</h3>);
    } else if (line.startsWith('- ') || line.startsWith('* ')) {
      if (steps.length) flush();
      bullets.push(line.slice(2));
    } else if (/^\d+\.\s+/.test(line)) {
      if (bullets.length) flush();
      steps.push([Number.parseInt(line, 10), line.replace(/^\d+\.\s+/, '')]);
    } else {
      flush();
      nodes.push(<p key={key++}>{inline(line)}</p>);
    }
  }
  flush();
  return <div className="xs-prose">{nodes}</div>;
}

function day(iso: string | null | undefined, zh: boolean): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString(zh ? 'zh-CN' : 'en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

/** 从网页打开时多说一句：安装要自己点；官方模组没有“安装”，对应的是“启用”。 */
function webHint(item: ModItem, zh: boolean): string {
  if (!item.mine && item.canInstall) {
    return zh ? '从网页打开的模组不会自动安装，请核对信息后点击“安装此模组”。' : 'Nothing has been installed yet. Check the details, then choose “Install this mod”.';
  }
  if (item.source === 'official' && !item.enabled && item.canSwitch) {
    return zh ? '官方模组无需单独安装，点击“启用此模组”即可启用。' : 'Official mods need no separate install. Just choose “Turn this mod on”.';
  }
  return '';
}

/** 一个模组一份：从一个模组直接换到另一个（比如接连从网页打开两个，再按鼠标侧键返回）时整块重来，不会还留着上一个的内容。 */
export function ModPage() {
  const { modId = '' } = useParams();
  return <ModPageBody key={modId} modId={modId} />;
}

function ModPageBody({ modId }: { modId: string }) {
  const { state } = useLocation();
  const mods = useMods();
  const launch = useLaunch();
  const { zh } = mods;
  const noteDetail = useRef(mods.noteDetail);
  noteDetail.current = mods.noteDetail;
  useNoticeScope();
  const platform = usePlatformAccount();
  const [detail, setDetail] = useState<WorkshopModItem | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [shot, setShot] = useState(0);

  const load = useCallback(() => {
    let alive = true;
    setLoading(true);
    setError('');
    fetchWorkshopModDetail(modId, platform.token || null)
      .then((next) => {
        if (alive) {
          setDetail(next);
          setShot(0);
          noteDetail.current(next);
        }
      })
      .catch((caught) => {
        if (alive) setError(caught instanceof Error ? caught.message : String(caught));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [modId, platform.token]);

  useEffect(() => load(), [load]);

  const item = useMemo(
    () => (detail ? mods.items.find((entry) => entry.id === detail.id) : undefined),
    [detail, mods.items],
  );
  const noGame = !launch.installationId && !launch.target.busy;
  // 游戏文件夹里装了什么还没读完，这时候说“尚未安装”不准。
  const checking = !mods.ready && !noGame;

  if (!detail) {
    return (
      <div className="xs-page">
        <div className="xs-page-main">
          <header className="xs-look-head">
            <h1 className="xs-h-page">
              {loading ? (zh ? '正在读取这个模组的介绍…' : 'Loading this mod…') : zh ? '没能读取这个模组的介绍。' : 'This mod could not be loaded.'}
            </h1>
            {error && <p className="xs-muted">{error}</p>}
            {!loading && (
              <div className="xs-chip-row">
                <button type="button" className="xs-btn xs-btn--primary" onClick={() => load()}>
                  {zh ? '重试' : 'Try again'}
                </button>
                <Link className="xs-btn xs-btn--outline" to="/extensions/launcher?view=workshop">
                  {zh ? '返回工坊' : 'Back to the workshop'}
                </Link>
              </div>
            )}
          </header>
        </div>
      </div>
    );
  }

  const shots = [
    ...(detail.gallery ?? []).map((image) => ({ url: workshopAssetUrl(image.url), caption: image.caption })),
  ];
  const cover = workshopAssetUrl(detail.featuredImageUrl || detail.previewUrl);
  if (cover && !shots.some((entry) => entry.url === cover)) shots.unshift({ url: cover, caption: '' });
  const current = shots[Math.min(shot, shots.length - 1)];

  const platforms = detail.platformLabels?.length ? detail.platformLabels.join(zh ? '、' : ', ') : detail.platforms.join(zh ? '、' : ', ');
  const facts: Array<[string, string]> = [
    [zh ? '版本' : 'Version', item?.installedVersion && item.installedVersion !== detail.version ? (zh ? `${detail.version ?? '—'}（已安装 ${item.installedVersion}）` : `${detail.version ?? '—'} (installed ${item.installedVersion})`) : detail.version ?? ''],
    [zh ? '适配游戏' : 'Game version', detail.gameVersion],
    [zh ? '平台' : 'Platforms', platforms],
    [zh ? '大小' : 'Size', detail.sizeBytes > 0 ? formatModBytes(detail.sizeBytes) : ''],
    [zh ? '下载' : 'Downloads', typeof detail.downloads === 'number' ? (zh ? `${detail.downloads.toLocaleString('zh-CN')} 次` : detail.downloads.toLocaleString('en-US')) : ''],
    [zh ? '许可' : 'License', detail.license ?? ''],
  ].filter((fact): fact is [string, string] => Boolean(fact[1]));

  const codeFiles = detail.archiveFiles?.length
    ? detail.archiveFiles.map((file) => ({ name: file.name, size: file.sizeBytes, sha256: file.sha256 }))
    : (detail.dllFiles ?? []).map((file) => ({ name: file.name, size: file.sizeBytes, sha256: file.sha256 }));

  const history = detail.changelog?.length
    ? detail.changelog.map((entry) => ({ version: entry.version, date: entry.date, text: [entry.title, entry.notes].filter(Boolean).join('\n') }))
    : (detail.versions ?? []).map((entry) => ({ version: entry.version, date: entry.publishedAt, text: [entry.title, entry.notes].filter(Boolean).join('\n') }));

  const fromWeb = readWebOpenState(state);
  // 还没选游戏位置，或者这个模组启动器装不了的时候，先不提版本的事，下面有更要紧的话。
  const otherVersion =
    fromWeb && item && mods.ready && (item.mine || item.canInstall) ? otherVersionPicked(fromWeb.version, detail.version, item.installedVersion) : '';
  // 和进度、结果用同一块地方（按钮下面），它们出来时让位，按钮不会上下跳。
  const hint = fromWeb && item && !mods.pendingKey && !mods.notice && mods.codeConfirm?.key !== item.key ? webHint(item, zh) : '';
  // 官方模组和原版立绘在网页上没有可下载的文件。
  const webHasFiles = detail.installKind !== 'xspkg' && detail.installKind !== 'native_config';

  const webUrl = `${WEB_BASE}/mod/${encodeURIComponent(detail.slug || detail.id)}`;
  const about = (detail.longDescription || '').trim();

  return (
    <div className="xs-mods xs-modpage">
      <aside className="xs-card xs-mod-detail xs-modpage-card" aria-label={zh ? '模组概况' : 'Mod summary'}>
        <div className="xs-mod-banner">
          <span className="xs-serif" aria-hidden="true">
            {Array.from(detail.name)[0]}
          </span>
          <span className="xs-mod-badge">
            {detail.containsCode ? (zh ? '含代码' : 'Has code') : detail.id.startsWith('xingshu.launcher.') ? (zh ? '官方' : 'Official') : detail.categoryLabel}
          </span>
        </div>
        <div className="xs-mod-body">
          <div className="xs-mod-heading">
            <h1>{detail.name}</h1>
            <span className="xs-muted xs-small">
              {detail.authorKey ? (
                <Link className="xs-inline-link" to={`/author/${encodeURIComponent(detail.authorKey)}`}>
                  {detail.author}
                </Link>
              ) : (
                detail.author
              )}
              {` · ${detail.categoryLabel}`}
            </span>
          </div>
          <p className="xs-mod-desc">{detail.description}</p>

          <div className="xs-mods-status">
            {otherVersion && (
              <p className="xs-note">
                <span>
                  {zh
                    ? `你在网页上选择的版本是 ${otherVersion}，启动器只能安装当前版本 ${detail.version}。${webHasFiles ? `如需 ${otherVersion}，请在网页的版本列表中下载。` : ''}`
                    : `You picked version ${otherVersion} on the web. The launcher installs the current version, ${detail.version}.${webHasFiles ? ` To get ${otherVersion}, download it from the version list on the web.` : ''}`}
                </span>
              </p>
            )}
            {item?.adaptation && !checking && (
              <p className="xs-note">
                <span>{zh ? `需重新适配：${item.adaptation}` : `Needs re-adapting: ${item.adaptation}`}</span>
              </p>
            )}
            {item?.viaPlugin && launch.waitsForPlugin && !checking && !noGame && (
              <p className="xs-note">
                <span>
                  {launch.pluginIssue
                    ? zh
                      ? `${launch.pluginIssue.title}，此模组${launch.pluginIssue.effect}。`
                      : `${launch.pluginIssue.title}. This mod ${launch.pluginIssue.effect}.`
                    : zh
                      ? '此模组需要星枢插件。游戏文件夹中存在与星枢冲突的文件，请前往模组页处理后再安装插件。'
                      : 'This mod needs the XingShu plugin. Files in the game folder conflict with it. Sort them out on the Mods page first.'}
                </span>
              </p>
            )}
            {noGame && !(item?.canSwitch || item?.canInstall) && (
              <p className="xs-note">
                <span>{zh ? '尚未选择游戏位置，目前只能查看，无法安装或启用模组。' : 'No game folder yet, so mods cannot be installed or turned on.'}</span>
                <button type="button" className="xs-btn xs-btn--outline xs-btn--sm" onClick={() => launch.setLocationOpen(true)}>
                  {zh ? '选择游戏位置' : 'Pick the folder'}
                </button>
              </p>
            )}
          </div>

          {item && !checking ? (
            <ModActions item={item} onPage />
          ) : (
            <p className="xs-muted xs-small">
              {checking || mods.workshopLoading
                ? zh ? '正在检测是否已安装…' : 'Checking whether you have it…'
                : zh ? '此模组不在工坊清单中，暂时无法在启动器中安装。' : 'This mod is not in the workshop list, so it cannot be installed from the launcher right now.'}
            </p>
          )}
          {hint && !checking && <p className="xs-muted xs-small">{hint}</p>}
          <div className="xs-mods-status" aria-live="polite">
            <ModsNotices about={item} />
          </div>

          <dl className="xs-facts">
            {facts.map(([name, value]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </aside>

      <div className="xs-mods-main xs-modpage-main">
        {current && (
          <figure className="xs-modpage-shots">
            <img className="xs-modpage-shot" src={current.url} alt={current.caption || (zh ? `${detail.name} 的截图` : `Screenshot of ${detail.name}`)} />
            {current.caption && <figcaption className="xs-muted xs-small">{current.caption}</figcaption>}
            {shots.length > 1 && (
              <div className="xs-modpage-thumbs">
                {shots.map((entry, index) => (
                  <button
                    key={entry.url}
                    type="button"
                    aria-pressed={index === shot}
                    aria-label={zh ? `第 ${index + 1} 张截图` : `Screenshot ${index + 1}`}
                    onClick={() => setShot(index)}
                  >
                    <img src={entry.url} alt="" loading="lazy" />
                  </button>
                ))}
              </div>
            )}
          </figure>
        )}

        <section>
          <h2 className="xs-h-section xs-page-section">{zh ? '模组介绍' : 'What this mod does'}</h2>
          {about ? <Prose text={about} /> : <p className="xs-prose">{detail.description}</p>}
          {detail.targetInfo && (
            <p className="xs-muted xs-small xs-modpage-target">
              {zh ? `会修改：${detail.targetInfo}` : `It changes: ${detail.targetInfo}`}
            </p>
          )}
        </section>

        {detail.containsCode && (
          <section className="xs-note xs-modpage-code">
            <h2 className="xs-h-section">{zh ? '此模组包含代码' : 'This mod contains code'}</h2>
            <p>
              {zh
                ? '含代码的模组能做的事比图片和声音多，因此每个版本都由管理员逐一审核后才上架。请只安装你信任的作者的模组。'
                : 'Mods with code can do more than pictures and sound, so every version is reviewed by an admin before listing. Only install code from authors you trust.'}
            </p>
            {codeFiles.length > 0 && (
              <ul className="xs-modpage-files">
                {codeFiles.map((file) => (
                  <li key={file.name} title={`SHA-256 ${file.sha256}`}>
                    <span>{file.name}</span>
                    <span>{formatModBytes(file.size)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {history.length > 0 && (
          <section>
            <h2 className="xs-h-section xs-page-section">{zh ? '更新记录' : 'Changelog'}</h2>
            <ul className="xs-rows">
              {history.map((entry, index) => (
                <li className="xs-row xs-modpage-history" key={`${entry.version}-${index}`}>
                  <span className="xs-serif xs-modpage-version">{entry.version}</span>
                  <div className="xs-row-main">
                    {entry.text ? <span className="xs-modpage-notes">{entry.text}</span> : <span className="xs-muted">{zh ? '作者未填写此版本的更新内容。' : 'No notes for this version.'}</span>}
                    {entry.date && <span className="xs-row-note">{day(entry.date, zh)}</span>}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        <p className="xs-muted">
          {zh ? '评论、收藏和作者的管理工具在网页上：' : 'Comments, bookmarks and the author’s own tools are on the web: '}
          <button type="button" className="xs-link xs-inline-link" onClick={() => void openExternalUrl(webUrl)}>
            {zh ? '在浏览器中打开此模组' : 'open this mod in the browser'}
          </button>
          {zh ? '。' : '.'}
        </p>
      </div>
    </div>
  );
}
