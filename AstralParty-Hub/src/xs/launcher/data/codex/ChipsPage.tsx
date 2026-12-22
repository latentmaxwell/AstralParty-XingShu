import { useMemo, useState } from 'react';
import { gameCatalog, plainGameText } from '../../../../shared/gameLibrary';
import { Choice } from '../../controls';
import { useLaunch } from '../../launchController';
import { CodexNav, GameProse, ModArt, ModArtBar, ModNote, useArtMods } from './art';
import './codex.css';

export type CodexChip = {
  id: number;
  name: string;
  description: string;
  image: string;
  quality?: number;
  qualityName?: string;
  typeName?: string;
  tags?: Array<number | string>;
};
export const codexChips = (gameCatalog as unknown as { chips?: CodexChip[] }).chips ?? [];

/** 筹码图鉴：左边一行一个筹码，点一下在右边看大图和完整效果。 */
export function ChipsPage() {
  const { zh } = useLaunch();
  const mods = useArtMods('chip');
  const [query, setQuery] = useState('');
  const [quality, setQuality] = useState('all');
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const qualities = useMemo(() => {
    const seen = new Map<number, string>();
    for (const chip of codexChips) if (chip.quality !== undefined && !seen.has(chip.quality)) seen.set(chip.quality, chip.qualityName || `品质 ${chip.quality}`);
    return [...seen].sort((a, b) => a[0] - b[0]);
  }, []);
  const needle = query.trim().toLowerCase();
  const visible = codexChips.filter(
    (chip) =>
      (!needle || `${chip.name} ${plainGameText(chip.description)} ${chip.id}`.toLowerCase().includes(needle)) &&
      (quality === 'all' || chip.quality === Number(quality)) &&
      (!mods.onlyReplaced || mods.pick(chip.id, chip.image)),
  );
  const selected = visible.find((chip) => chip.id === selectedId) ?? visible[0] ?? null;
  const selectedMod = selected ? mods.pick(selected.id, selected.image) : null;

  return (
    <div className="xs-page">
      <div className="xs-page-main">
        <header className="xs-look-head">
          <h1 className="xs-h-page">
            {codexChips.length
              ? zh ? `合作挑战里一共有 ${codexChips.length} 个筹码。` : `${codexChips.length} chips in co-op challenges.`
              : zh ? '这个版本的图鉴里还没有筹码。' : 'This codex has no chips yet.'}
          </h1>
          <CodexNav zh={zh} />
        </header>

        <section className="xs-data-list" aria-label={zh ? '筹码' : 'Chips'}>
          <div className="xs-data-filters">
            <input
              className="xs-input xs-codex-search"
              type="search"
              aria-label={zh ? '搜索筹码' : 'Search chips'}
              placeholder={zh ? '搜索名称或效果' : 'Search by name or effect'}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <Choice
              label={zh ? '品质' : 'Quality'}
              value={quality}
              options={[['all', zh ? '全部' : 'All'], ...qualities.map(([id, name]): [string, string] => [String(id), name])]}
              onChange={setQuality}
            />
            <span className="xs-muted xs-small">{zh ? `${visible.length} 个` : `${visible.length}`}</span>
          </div>
          <ModArtBar mods={mods} noun={zh ? '个筹码' : 'chips'} zh={zh} />

          <ul className="xs-rows">
            {visible.map((chip) => (
              <li key={chip.id}>
                <button
                  type="button"
                  className="xs-row xs-codex-row"
                  aria-pressed={selected?.id === chip.id}
                  onClick={() => setSelectedId(chip.id)}
                >
                  <span className="xs-codex-icon">
                    <ModArt mods={mods} override={mods.pick(chip.id, chip.image)} asset={chip.image} name={chip.name} />
                  </span>
                  <span className="xs-row-main">
                    <span className="xs-row-title">{chip.name}</span>
                    <span className="xs-row-note xs-codex-clamp">{plainGameText(chip.description)}</span>
                  </span>
                  {chip.qualityName && <span className="xs-tag xs-tag--plain">{chip.qualityName}</span>}
                </button>
              </li>
            ))}
          </ul>
          {!visible.length && <p className="xs-look-empty xs-muted">{zh ? '没有符合条件的筹码。' : 'No chips fit this filter.'}</p>}
        </section>
      </div>

      {selected && (
        <aside className="xs-page-side xs-codex-side" aria-label={selected.name}>
          <div className="xs-codex-figure xs-codex-figure--square">
            <ModArt key={selected.id} mods={mods} override={selectedMod} asset={selected.image} name={selected.name} />
          </div>
          <h2 className="xs-figure-line">{selected.name}</h2>
          <div className="xs-chip-row">
            {selected.qualityName && <span className="xs-tag">{selected.qualityName}</span>}
            {selected.typeName && <span className="xs-tag xs-tag--plain">{selected.typeName}</span>}
            {selected.tags?.filter((tag) => typeof tag === 'string').map((tag) => (
              <span className="xs-tag xs-tag--plain" key={tag}>
                {tag}
              </span>
            ))}
          </div>
          <GameProse text={selected.description} empty={zh ? '游戏未提供这个筹码的效果说明。' : 'The game gives no description.'} />
          <ModNote override={selectedMod} zh={zh} />
          <span className="xs-muted xs-small">{zh ? `筹码编号 ${selected.id}` : `Chip ${selected.id}`}</span>
        </aside>
      )}
    </div>
  );
}
