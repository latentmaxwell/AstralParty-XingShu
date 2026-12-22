import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { PlatformUserAvatar } from '../../../components/platform/PlatformUserAvatar';
import { fetchPublicAuthorProfile, usePlatformAccount, type PublicAuthorProfile } from '../../../shared/platformAccountClient';
import { WORKSHOP_CATEGORIES, formatModBytes, type WorkshopCategory, type WorkshopModItem } from '../../../shared/workshopClient';
import { Choice } from '../controls';
import { useLaunch } from '../launchController';
import './account.css';

/** 某个人发的模组：这个人是谁，发了哪些。从模组详情里点作者名进来。 */
export function AuthorPage() {
  const { zh } = useLaunch();
  const { authorKey = '' } = useParams<{ authorKey: string }>();
  const { user } = usePlatformAccount();
  const [author, setAuthor] = useState<PublicAuthorProfile | null>(null);
  const [mods, setMods] = useState<WorkshopModItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [category, setCategory] = useState<WorkshopCategory>('all');
  const [query, setQuery] = useState('');

  let key = authorKey;
  try {
    key = decodeURIComponent(authorKey).trim();
  } catch {
    /* 地址里不是合法的编码，就按原样查 */
  }

  const load = useCallback(async () => {
    if (!key) {
      setError(zh ? '地址中未指明作者。' : 'The address does not say which author.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const result = await fetchPublicAuthorProfile(key);
      setAuthor(result.author);
      setMods(result.items || []);
    } catch (reason) {
      setAuthor(null);
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setLoading(false);
    }
  }, [key, zh]);

  useEffect(() => {
    void load();
  }, [load]);

  const categories = useMemo(
    () =>
      WORKSHOP_CATEGORIES.filter((item) => item.id === 'all' || mods.some((mod) => mod.category === item.id)).map(
        (item) => [item.id, `${zh ? item.labelZh : item.labelEn} ${item.id === 'all' ? mods.length : mods.filter((mod) => mod.category === item.id).length}`] as [WorkshopCategory, string],
      ),
    [mods, zh],
  );

  const shown = useMemo(() => {
    const text = query.trim().toLowerCase();
    return mods.filter((mod) => (category === 'all' || mod.category === category) && (!text || `${mod.name} ${mod.description} ${(mod.tags || []).join(' ')}`.toLowerCase().includes(text)));
  }, [category, mods, query]);

  const mine = Boolean(user && author && ((author.id && author.id === user.id) || (author.isOfficial && ['official', 'admin'].includes((user.role || '').toLowerCase()))));

  const headline = loading
    ? zh
      ? '正在查找这位作者…'
      : 'Looking up this author…'
    : !author
      ? zh
        ? '没找到这位作者。'
        : 'This author could not be found.'
      : author.modCount > 0
        ? zh
          ? `${author.displayName} 发布了 ${author.modCount} 个模组。`
          : `${author.displayName} has published ${author.modCount} ${author.modCount === 1 ? 'mod' : 'mods'}.`
        : zh
          ? `${author.displayName} 还没发布过模组。`
          : `${author.displayName} has not published a mod yet.`;

  return (
    <div className="xs-page">
      <div className="xs-page-main xs-look-main">
        <header className="xs-look-head">
          <h1 className="xs-h-page">{headline}</h1>
          {!loading && !author && (
            <>
              <p className="xs-muted">{error}</p>
              <div className="xs-acct-found-actions">
                <button type="button" className="xs-btn xs-btn--primary xs-btn--sm" onClick={() => void load()}>
                  {zh ? '重新查找' : 'Look again'}
                </button>
                <Link className="xs-btn xs-btn--outline xs-btn--sm" to="/extensions/launcher">
                  {zh ? '返回模组页' : 'Back to Mods'}
                </Link>
              </div>
            </>
          )}
          {author && (
            <>
              <p className="xs-acct-who xs-muted">
                <span className="xs-acct-avatar">
                  <PlatformUserAvatar name={author.displayName} avatarUrl={author.avatarUrl} avatarColor={author.avatarColor} size={40} />
                </span>
                <span>
                  {[
                    author.username ? `@${author.username}` : '',
                    author.createdAt ? (zh ? `${new Date(author.createdAt * 1000).toLocaleDateString('zh-CN')} 加入` : `joined ${new Date(author.createdAt * 1000).toLocaleDateString('en-US')}`) : '',
                    zh ? `模组累计下载 ${author.totalDownloads.toLocaleString()} 次` : `${author.totalDownloads.toLocaleString()} downloads in total`,
                  ]
                    .filter(Boolean)
                    .join(zh ? '，' : ', ')}
                  {zh ? '。' : '.'}
                </span>
                {author.isOfficial && <span className="xs-tag xs-tag--plain">{zh ? '星枢官方' : 'Official'}</span>}
              </p>
              {author.bio?.trim() && <p className="xs-muted">{author.bio.trim()}</p>}
              {mine && (
                <div className="xs-acct-found-actions">
                  <Link className="xs-btn xs-btn--outline xs-btn--sm" to="/platform-account?tab=edit-profile">
                    {zh ? '这是你本人，编辑资料' : 'This is you — edit your profile'}
                  </Link>
                </div>
              )}
            </>
          )}
        </header>

        {author && mods.length > 0 && (
          <section aria-labelledby="xs-author-mods">
            <div className="xs-look-section-head">
              <h2 className="xs-h-section" id="xs-author-mods">
                {zh ? '发布的模组' : 'Published mods'}
              </h2>
              {mods.length > 6 && (
                <input
                  className="xs-input xs-author-search"
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={zh ? '在这些模组中搜索' : 'Search these mods'}
                  aria-label={zh ? '在这位作者的模组中搜索' : 'Search this author’s mods'}
                />
              )}
            </div>
            {categories.length > 2 && <Choice<WorkshopCategory> label={zh ? '按类别筛选' : 'Filter by category'} value={category} options={categories} onChange={setCategory} />}
            {shown.length === 0 ? (
              <p className="xs-look-empty">{zh ? '没有匹配的模组。' : 'No mods match.'}</p>
            ) : (
              <ul className="xs-rows xs-author-list">
                {shown.map((mod) => (
                  <li className="xs-row" key={mod.id}>
                    <span className="xs-tile" aria-hidden="true">
                      {Array.from(mod.name)[0] ?? '?'}
                    </span>
                    <div className="xs-row-main">
                      <span className="xs-row-title xs-acct-who">
                        <Link to={`/mod/${encodeURIComponent(mod.slug || mod.id)}`}>{mod.name}</Link>
                        {mod.containsCode && <span className="xs-tag">{zh ? '含代码' : 'Has code'}</span>}
                      </span>
                      <span className="xs-row-note">{mod.description}</span>
                    </div>
                    <span className="xs-author-meta">{[mod.categoryLabel, `v${mod.version || mod.gameVersion || '1.0.0'}`, formatModBytes(mod.sizeBytes)].filter(Boolean).join(zh ? '，' : ', ')}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
