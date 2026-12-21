import { useEffect, useMemo, useState } from 'react';
import { gameCatalog, plainGameText } from '../../../shared/gameLibrary';
import { Choice } from '../controls';
import { GameArt } from './codex/art';

/**
 * 道具的说明、图标名和类型，外加游戏自己背包里的那几个分类。
 * 由 tools/export_item_details.py 从官方配置表导出；有一百多 KB，进到这一页才读。
 */
type ItemData = {
  tabs: Array<{ name: string; types: number[] }>;
  types: Record<string, string | undefined>;
  items: Record<string, [string, string, number] | undefined>;
};
type Tab = { id: string; name: string; has: (type: number) => boolean; order: number[] };

const PAGE_SIZE = 10;
const CURRENCY = 1;

/** 背包：分类和游戏里一样，一页十种，每种带图标、说明和数量。 */
export function Bag({ items, zh }: { items: Array<{ id: number; count: number }>; zh: boolean }) {
  const [data, setData] = useState<ItemData | null>(null);
  const [tabId, setTabId] = useState('0');
  /** 一类里再细分的类型，比如“时尚”下面的头像、名片、骰子；'all' 是不细分。 */
  const [kind, setKind] = useState('all');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);

  useEffect(() => {
    let alive = true;
    import('../../../shared/gameItems.generated.json')
      .then((module) => {
        if (alive) setData(module.default as unknown as ItemData);
      })
      .catch(() => {
        if (alive) setData({ tabs: [], types: {}, items: {} });
      });
    return () => {
      alive = false;
    };
  }, []);

  const rows = useMemo(
    () =>
      items.map((item) => {
        const [description = '', icon = '', type = 0] = data?.items[String(item.id)] ?? [];
        return {
          ...item,
          name: gameCatalog.itemNames?.[String(item.id)] || (zh ? `道具 #${item.id}` : `Item #${item.id}`),
          description: plainGameText(description).trim(),
          icon,
          type,
          typeName: data?.types[String(type)] || '',
        };
      }),
    [items, data, zh],
  );
  // 前面几个分类照搬游戏的背包；货币和游戏不放进背包的东西排在后面，免得凭空少了。
  const tabs = useMemo(() => {
    if (!data) return [];
    const inBag = new Set(data.tabs[0]?.types ?? []);
    const all: Tab[] = data.tabs.map((tab, index) => ({ id: String(index), name: tab.name, has: (type) => tab.types.includes(type), order: tab.types }));
    all.push({ id: 'currency', name: data.types[String(CURRENCY)] || (zh ? '货币' : 'Currency'), has: (type) => type === CURRENCY, order: [] });
    all.push({ id: 'rest', name: zh ? '其他' : 'Other', has: (type) => type !== CURRENCY && !inBag.has(type), order: [] });
    return all
      .map((tab) => ({ ...tab, count: rows.filter((row) => tab.has(row.type)).length }))
      .filter((tab, index) => index === 0 || tab.count > 0);
  }, [data, rows, zh]);

  if (!data) return <p className="xs-muted">{zh ? '正在读道具资料…' : 'Loading item details…'}</p>;

  const tab = tabs.find((entry) => entry.id === tabId) ?? tabs[0];
  const needle = query.trim().toLowerCase();
  // 一类里的先后照游戏的来：按类型排，同一类型里按编号。
  const rank = (type: number) => {
    const index = tab ? tab.order.indexOf(type) : -1;
    return index < 0 ? 1000 + type : index;
  };
  const inTab = rows.filter((row) => !tab || tab.has(row.type)).sort((a, b) => rank(a.type) - rank(b.type) || a.id - b.id);
  const kinds = [...new Map(inTab.filter((row) => row.typeName).map((row) => [row.type, row.typeName])).entries()];
  const shownKind = tab !== tabs[0] && kinds.length > 1 && kinds.some(([type]) => String(type) === kind) ? kind : 'all';
  const visible = inTab.filter(
    (row) =>
      (shownKind === 'all' || String(row.type) === shownKind) &&
      (!needle || `${row.name} ${row.description} ${row.typeName} ${row.id}`.toLowerCase().includes(needle)),
  );
  const pages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const safePage = Math.min(page, pages - 1);
  const mixed = new Set(visible.map((row) => row.type)).size > 1;

  return (
    <div className="xs-data-list">
      <div className="xs-data-filters">
        {tabs.length > 1 && (
          <Choice
            label={zh ? '哪一类' : 'Category'}
            value={tab?.id ?? '0'}
            options={tabs.map((entry): [string, string] => [entry.id, `${entry.name} ${entry.count}`])}
            onChange={(next) => {
              setTabId(next);
              setKind('all');
              setPage(0);
            }}
          />
        )}
        {tab !== tabs[0] && kinds.length > 1 && (
          <select
            className="xs-select"
            aria-label={zh ? '哪种类型' : 'Type'}
            value={shownKind}
            onChange={(event) => {
              setKind(event.target.value);
              setPage(0);
            }}
          >
            <option value="all">{zh ? `${tab?.name ?? ''}里的全部` : 'All types'}</option>
            {kinds.map(([type, name]) => (
              <option key={type} value={type}>
                {name}
              </option>
            ))}
          </select>
        )}
        <input
          className="xs-input xs-codex-search"
          type="search"
          aria-label={zh ? '搜道具' : 'Search items'}
          placeholder={zh ? '在这一类里搜名字或说明' : 'Search this category'}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setPage(0);
          }}
        />
      </div>

      <ul className="xs-rows">
        {visible.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE).map((row) => (
          <li key={row.id} className="xs-row xs-data-bag-row">
            <span className="xs-codex-icon">
              <GameArt asset={row.icon || undefined} name={row.name} />
            </span>
            <span className="xs-row-main">
              <span className="xs-row-title">
                {row.name}
                {mixed && row.typeName && <span className="xs-tag xs-tag--plain xs-data-bag-type">{row.typeName}</span>}
              </span>
              {row.description && <span className="xs-row-note">{row.description}</span>}
            </span>
            <span className="xs-data-bag-count">× {row.count.toLocaleString()}</span>
          </li>
        ))}
      </ul>
      {!visible.length && (
        <p className="xs-look-empty xs-muted">
          {needle ? (zh ? '这一类里没有符合的道具。' : 'Nothing in this category fits the search.') : zh ? '这一类里什么都没有。' : 'Nothing in this category.'}
        </p>
      )}

      {pages > 1 && (
        <div className="xs-data-pager">
          <button type="button" className="xs-btn xs-btn--outline xs-btn--sm" disabled={!safePage} onClick={() => setPage(safePage - 1)}>
            {zh ? '上一页' : 'Previous'}
          </button>
          <span className="xs-muted xs-small">
            {safePage + 1} / {pages}
          </span>
          <button type="button" className="xs-btn xs-btn--outline xs-btn--sm" disabled={safePage + 1 >= pages} onClick={() => setPage(safePage + 1)}>
            {zh ? '下一页' : 'Next'}
          </button>
        </div>
      )}
      <p className="xs-muted xs-small">
        {zh
          ? '前面几类和游戏里的背包一样。货币，还有游戏不放进背包的东西（角色、皮肤、表情这些），单独列在后面。'
          : 'The first categories match the in-game bag. Currency and things the game keeps out of the bag are listed after them.'}
      </p>
    </div>
  );
}
