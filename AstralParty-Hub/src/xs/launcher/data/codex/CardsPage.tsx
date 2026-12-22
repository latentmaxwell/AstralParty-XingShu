import { lazy, Suspense, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { cardTypes, gameCatalog } from '../../../../shared/gameLibrary';
import type { LibraryAltArt, LibraryCard } from '../../../../shared/gameLibrary';
import { assetUrl, installedArtworkUrl } from '../../../../shared/runtime';
import { useGameLibrary } from '../../../../pages/player/LibraryUI';
import { Choice } from '../../controls';
import { useLaunch } from '../../launchController';
import { CodexNav, GameArt, GameProse, ModArt, ModArtBar, ModNote, useArtMods, type ArtMods } from './art';
import './codex.css';

const SpineCardArt = lazy(() => import('../../../../pages/player/SpineCardArt'));

type AltArt = LibraryAltArt & { video?: string; spine?: string };
type SpineAsset = { skeleton: string; atlas: string; animation?: string; poster?: string };
type Entry = { card: LibraryCard; art: AltArt | null };
type Tab = 'cards' | 'dedicated' | 'art';

const altArts = gameCatalog.altArts as AltArt[];
const spineAssets = (gameCatalog as unknown as { spineAssets?: Record<string, SpineAsset> }).spineAssets ?? {};
const cardById = new Map(gameCatalog.cards.map((card) => [card.id, card]));
const entryKey = (entry: Entry) => `${entry.card.id}:${entry.art?.id ?? 0}`;
const typeName = (card: LibraryCard) => cardTypes[card.type] || '其他';

/** 一张卡面的静态图。异画没有现成的图时，用它动画的封面垫上。 */
function CardStill({ entry, mods }: { entry: Entry; mods: ArtMods }) {
  const { card, art } = entry;
  const asset = art?.image || card.image;
  const name = art?.name || card.name;
  const override = mods.pick(art ? null : card.id, art?.image, card.image);
  const replaced = !!override && override.enabled && mods.showMod;
  const poster = !replaced && art?.spine && !installedArtworkUrl(asset) ? spineAssets[art.spine]?.poster : undefined;
  if (poster) {
    const back = art?.image && gameCatalog.assets[art.image] ? assetUrl(gameCatalog.assets[art.image]) : undefined;
    return (
      <img
        className="xs-art"
        src={assetUrl(poster)}
        alt={name}
        loading="lazy"
        style={back ? { backgroundImage: `url("${back}")`, backgroundSize: 'cover', backgroundPosition: 'center' } : undefined}
      />
    );
  }
  return <ModArt mods={mods} override={override} asset={asset} name={name} />;
}

/** 右边的大卡面：有动态卡面、又没关掉动画时，把动画叠在静态图上。 */
function CardFigure({ entry, mods, motion }: { entry: Entry; mods: ArtMods; motion: boolean }) {
  const { card, art } = entry;
  const [videoFailed, setVideoFailed] = useState(false);
  const [spineReady, setSpineReady] = useState(false);
  const [spineFailed, setSpineFailed] = useState(false);
  const video = art?.video && gameCatalog.assets[art.video] ? assetUrl(gameCatalog.assets[art.video]) : undefined;
  const rawSpine = art?.spine ? spineAssets[art.spine] : undefined;
  const override = mods.pick(art ? null : card.id, art?.image, card.image);
  const replaced = !!override && override.enabled && mods.showMod;
  const play = motion && !replaced;
  useEffect(() => {
    setVideoFailed(false);
    setSpineReady(false);
    setSpineFailed(false);
  }, [video, art?.spine, motion]);
  return (
    <div className="xs-codex-figure xs-codex-figure--card">
      {play && spineReady && !spineFailed ? <GameArt asset={art?.image || card.image} name={art?.name || card.name} /> : <CardStill entry={entry} mods={mods} />}
      {play && video && !videoFailed && (
        <video key={video} src={video} muted autoPlay loop playsInline preload="metadata" onError={() => setVideoFailed(true)} aria-label={art?.name || card.name} />
      )}
      {play && rawSpine && !spineFailed && (
        <Suspense fallback={null}>
          <SpineCardArt
            asset={{ ...rawSpine, skeleton: assetUrl(rawSpine.skeleton), atlas: assetUrl(rawSpine.atlas) }}
            onReady={() => setSpineReady(true)}
            onError={() => setSpineFailed(true)}
          />
        </Suspense>
      )}
    </div>
  );
}

/** 卡牌图鉴：左边是卡面，点一张在右边看大图、效果和它的异画。 */
export function CardsPage() {
  const { zh } = useLaunch();
  const state = useGameLibrary();
  const mods = useArtMods('card');
  const [tab, setTab] = useState<Tab>('cards');
  const [query, setQuery] = useState('');
  const [type, setType] = useState('all');
  const [selectedKey, setSelectedKey] = useState('');
  /** 右边临时换着看的卡面版本；undefined 表示就看左边点的那张。 */
  const [version, setVersion] = useState<AltArt | null | undefined>(undefined);
  const [motion, setMotion] = useState(true);

  const ownedArts = state.account?.snapshot.altArts;
  const owned = (art: AltArt) => (!ownedArts ? (zh ? '拥有情况未知' : 'Ownership unknown') : ownedArts.includes(art.id) ? (zh ? '已拥有' : 'Owned') : zh ? '未拥有' : 'Not owned');
  const needle = query.trim().toLowerCase();
  const hit = (row: { id: number; name: string; description: string }) => !needle || `${row.id} ${row.name} ${row.description}`.toLowerCase().includes(needle);
  const entries: Entry[] =
    tab === 'art'
      ? altArts.flatMap((art) => {
          const card = cardById.get(art.cardId);
          return card && hit(art) && (!mods.onlyReplaced || !!mods.pick(null, art.image, card.image)) ? [{ card, art }] : [];
        })
      : gameCatalog.cards
          .filter(
            (card) =>
              hit(card) &&
              (type === 'all' || card.type === Number(type)) &&
              (tab !== 'dedicated' || card.dedicated) &&
              (!mods.onlyReplaced || !!mods.pick(card.id, card.image)),
          )
          .map((card) => ({ card, art: null }));
  const picked = entries.find((entry) => entryKey(entry) === selectedKey) ?? entries[0] ?? null;
  const shown: Entry | null = picked ? { card: picked.card, art: version === undefined ? picked.art : version } : null;
  const versions = shown ? altArts.filter((art) => art.cardId === shown.card.id) : [];
  const shownMod = shown ? mods.pick(shown.art ? null : shown.card.id, shown.art?.image, shown.card.image) : null;
  const hasMotion = !!shown?.art && ((!!shown.art.video && !!gameCatalog.assets[shown.art.video]) || (!!shown.art.spine && !!spineAssets[shown.art.spine]));
  const usedTypes = [...new Set(gameCatalog.cards.map((card) => card.type))].sort((a, b) => a - b);
  const select = (entry: Entry) => {
    setSelectedKey(entryKey(entry));
    setVersion(undefined);
  };
  const openCard = (card: LibraryCard) => {
    setTab('cards');
    setQuery('');
    setType('all');
    select({ card, art: null });
  };

  return (
    <div className="xs-page">
      <div className="xs-page-main">
        <header className="xs-look-head">
          <h1 className="xs-h-page">
            {zh
              ? `一共 ${gameCatalog.cards.length} 张卡牌，${altArts.length} 张异画。`
              : `${gameCatalog.cards.length} cards and ${altArts.length} alternate arts.`}
          </h1>
          <CodexNav zh={zh} />
        </header>

        <section className="xs-data-list" aria-label={zh ? '卡牌' : 'Cards'}>
          <div className="xs-data-filters">
            <Choice<Tab>
              label={zh ? '显示范围' : 'Show'}
              value={tab}
              options={[
                ['cards', zh ? '全部卡牌' : 'All cards'],
                ['dedicated', zh ? '角色专属' : 'Character cards'],
                ['art', zh ? '异画' : 'Alternate art'],
              ]}
              onChange={(next) => {
                setTab(next);
                setVersion(undefined);
              }}
            />
            <input
              className="xs-input xs-codex-search"
              type="search"
              aria-label={zh ? '搜索卡牌' : 'Search cards'}
              placeholder={zh ? '搜索名称、效果或编号' : 'Search by name, effect or number'}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            {tab !== 'art' && (
              <select className="xs-select" aria-label={zh ? '卡牌类型' : 'Card type'} value={type} onChange={(event) => setType(event.target.value)}>
                <option value="all">{zh ? '所有类型' : 'All types'}</option>
                {usedTypes.map((id) => (
                  <option key={id} value={id}>
                    {cardTypes[id] || '其他'}
                  </option>
                ))}
              </select>
            )}
            <span className="xs-muted xs-small">{zh ? `${entries.length} 张` : `${entries.length}`}</span>
          </div>
          <ModArtBar mods={mods} noun={zh ? '张卡牌' : 'cards'} zh={zh} />

          <ul className="xs-codex-grid">
            {entries.map((entry) => (
              <li key={entryKey(entry)}>
                <button
                  type="button"
                  className="xs-codex-card"
                  aria-pressed={!!picked && entryKey(picked) === entryKey(entry)}
                  onClick={() => select(entry)}
                >
                  <span className="xs-codex-thumb">
                    <CardStill entry={entry} mods={mods} />
                  </span>
                  <span className="xs-codex-card-name">{entry.art?.name || entry.card.name || `#${entry.card.id}`}</span>
                  <span className="xs-codex-card-note">
                    {entry.art
                      ? owned(entry.art)
                      : `${typeName(entry.card)}${entry.card.cost > 0 ? (zh ? `，费用 ${entry.card.cost}` : `, cost ${entry.card.cost}`) : ''}`}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {!entries.length && <p className="xs-look-empty xs-muted">{zh ? '没有符合条件的卡牌。' : 'No cards fit this filter.'}</p>}
          {tab === 'art' && !ownedArts && (
            <p className="xs-muted xs-small">
              {zh ? '要查看自己拥有的异画，请先前往' : 'To see which you own, sync your account in '}
              <Link className="xs-inline-link" to="/player/profile">
                {zh ? '玩家资料' : 'Player profile'}
              </Link>
              {zh ? '同步一次游戏数据。' : '.'}
            </p>
          )}
        </section>
      </div>

      {shown && (
        <aside className="xs-page-side xs-codex-side" aria-label={shown.art?.name || shown.card.name}>
          <CardFigure key={entryKey(shown)} entry={shown} mods={mods} motion={motion} />
          {hasMotion && !(shownMod?.enabled && mods.showMod) && (
            <button type="button" className="xs-link" onClick={() => setMotion((value) => !value)}>
              {motion ? (zh ? '停止动画' : 'Stop the animation') : zh ? '播放动画' : 'Play the animation'}
            </button>
          )}
          <h2 className="xs-figure-line">{shown.art?.name || shown.card.name || `#${shown.card.id}`}</h2>
          <div className="xs-chip-row">
            <span className="xs-tag">{typeName(shown.card)}</span>
            {shown.card.cost > 0 && <span className="xs-tag xs-tag--plain">{zh ? `费用 ${shown.card.cost}` : `Cost ${shown.card.cost}`}</span>}
            {shown.card.dedicated && <span className="xs-tag xs-tag--plain">{zh ? '角色专属' : 'Character card'}</span>}
            {shown.art && <span className="xs-tag xs-tag--plain">{owned(shown.art)}</span>}
          </div>
          <GameProse text={shown.card.description} empty={zh ? '游戏未提供这张卡牌的效果说明。' : 'The game gives no description.'} />
          {shown.art && shown.art.description && shown.art.description !== shown.art.name && <GameProse text={shown.art.description} />}
          <ModNote override={shownMod} zh={zh} />

          {versions.length > 0 && (
            <section>
              <h3 className="xs-h-section">{zh ? '卡面' : 'Art'}</h3>
              <ul className="xs-codex-versions">
                <li>
                  <button type="button" className="xs-codex-card" aria-pressed={!shown.art} onClick={() => setVersion(null)}>
                    <span className="xs-codex-thumb">
                      <CardStill entry={{ card: shown.card, art: null }} mods={mods} />
                    </span>
                    <span className="xs-codex-card-note">{zh ? '原卡面' : 'Original'}</span>
                  </button>
                </li>
                {versions.map((art) => (
                  <li key={art.id}>
                    <button type="button" className="xs-codex-card" aria-pressed={shown.art?.id === art.id} onClick={() => setVersion(art)}>
                      <span className="xs-codex-thumb">
                        <CardStill entry={{ card: shown.card, art }} mods={mods} />
                      </span>
                      <span className="xs-codex-card-note">{art.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {shown.card.comment && (
            <section>
              <h3 className="xs-h-section">{zh ? '补充说明' : 'Notes'}</h3>
              <GameProse text={shown.card.comment} />
            </section>
          )}

          {shown.card.relatedCards.length > 0 && (
            <section>
              <h3 className="xs-h-section">{zh ? '相关卡牌' : 'Related cards'}</h3>
              <div className="xs-chip-row">
                {shown.card.relatedCards.map((id) => {
                  const related = cardById.get(id);
                  return related ? (
                    <button type="button" className="xs-link" key={id} onClick={() => openCard(related)}>
                      {related.name || `#${id}`}
                    </button>
                  ) : null;
                })}
              </div>
            </section>
          )}
          <span className="xs-muted xs-small">{shown.card.number || `#${shown.card.id}`}</span>
        </aside>
      )}
    </div>
  );
}
