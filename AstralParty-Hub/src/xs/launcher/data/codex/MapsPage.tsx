import { useState } from 'react';
import { gameCatalog, plainGameText } from '../../../../shared/gameLibrary';
import { Choice } from '../../controls';
import { useLaunch } from '../../launchController';
import { CodexNav, GameArt, GameProse, ModArt, ModArtBar, ModNote, useArtMods } from './art';
import { codexChips } from './ChipsPage';
import './codex.css';

type CodexMap = {
  id: number;
  name: string;
  description?: string;
  galleryDescription?: string;
  image?: string;
  sceneImage?: string;
  modeIds?: number[];
  galleryTypes?: number[];
  specialChipIds?: number[];
  difficulties?: Array<{
    index?: number;
    name?: string;
    description?: string;
    turnLimit?: number;
    monsters?: Array<{ id: number; name: string; title: string }>;
  }>;
};
type CodexMode = { id: number; name: string; description?: string; rules?: string[] | string; mapIds?: number[]; visible?: boolean };

const catalog = gameCatalog as unknown as { maps: CodexMap[]; modes: CodexMode[] };
const maps = catalog.maps.filter((map) => map.name && map.image && map.galleryTypes?.length);
const modes = catalog.modes.filter((mode) => mode.visible !== false && mode.name);
const modesOf = (map: CodexMap) => modes.filter((mode) => map.modeIds?.includes(mode.id) || mode.mapIds?.includes(map.id));
const mapsOf = (mode: CodexMode) => maps.filter((map) => map.modeIds?.includes(mode.id) || mode.mapIds?.includes(map.id));
const rulesOf = (mode: CodexMode) => (Array.isArray(mode.rules) ? mode.rules.join('\n') : mode.rules) || '';

type View = 'maps' | 'modes' | 'effects';

/** 地图与场地：地图（带图）、玩法规则、场地效果三样分开看。 */
export function MapsPage() {
  const { zh } = useLaunch();
  const mods = useArtMods('map');
  const [view, setView] = useState<View>('maps');
  const [query, setQuery] = useState('');
  const [modeId, setModeId] = useState('all');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [scene, setScene] = useState(false);

  const needle = query.trim().toLowerCase();
  const hit = (...parts: Array<string | number | undefined>) => !needle || parts.map((part) => plainGameText(String(part ?? ''))).join(' ').toLowerCase().includes(needle);
  const override = (map: CodexMap, wantScene = false) =>
    mods.pick(map.id, wantScene ? map.sceneImage : map.image, wantScene ? map.image : map.sceneImage);
  const visibleMaps = maps.filter(
    (map) =>
      hit(map.name, map.description, map.id) &&
      (modeId === 'all' || modesOf(map).some((mode) => mode.id === Number(modeId))) &&
      (!mods.onlyReplaced || override(map)),
  );
  const visibleModes = modes.filter((mode) => hit(mode.name, mode.description));
  const effects = gameCatalog.mutators.filter((effect) => hit(effect.name, effect.description, effect.id));
  const selected = view === 'maps' ? (visibleMaps.find((map) => map.id === selectedId) ?? visibleMaps[0] ?? null) : null;
  const twoImages = !!selected?.image && !!selected.sceneImage && selected.image !== selected.sceneImage;
  const showScene = scene && twoImages;
  const selectedMod = selected ? override(selected, showScene) : null;
  const openMap = (id: number) => {
    setView('maps');
    setQuery('');
    setModeId('all');
    setSelectedId(id);
    setScene(false);
  };

  return (
    <div className="xs-page">
      <div className="xs-page-main">
        <header className="xs-look-head">
          <h1 className="xs-h-page">
            {zh
              ? `${maps.length} 张地图，${modes.length} 种玩法，${gameCatalog.mutators.length} 种场地效果。`
              : `${maps.length} maps, ${modes.length} modes, ${gameCatalog.mutators.length} field effects.`}
          </h1>
          <CodexNav zh={zh} />
        </header>

        <section className="xs-data-list">
          <div className="xs-data-filters">
            <Choice<View>
              label={zh ? '看什么' : 'Show'}
              value={view}
              options={[
                ['maps', zh ? '地图' : 'Maps'],
                ['modes', zh ? '玩法规则' : 'Modes'],
                ['effects', zh ? '场地效果' : 'Field effects'],
              ]}
              onChange={setView}
            />
            <input
              className="xs-input xs-codex-search"
              type="search"
              aria-label={zh ? '搜索' : 'Search'}
              placeholder={view === 'maps' ? (zh ? '搜地图名字或说明' : 'Search maps') : view === 'modes' ? (zh ? '搜玩法' : 'Search modes') : zh ? '搜场地效果' : 'Search effects'}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            {view === 'maps' && (
              <select className="xs-select" aria-label={zh ? '哪种玩法' : 'Mode'} value={modeId} onChange={(event) => setModeId(event.target.value)}>
                <option value="all">{zh ? '所有玩法' : 'All modes'}</option>
                {modes.map((mode) => (
                  <option key={mode.id} value={mode.id}>
                    {mode.name}
                  </option>
                ))}
              </select>
            )}
          </div>
          {view === 'maps' && <ModArtBar mods={mods} noun={zh ? '张地图' : 'maps'} zh={zh} />}

          {view === 'maps' && (
            <>
              <ul className="xs-codex-grid xs-codex-grid--wide">
                {visibleMaps.map((map) => (
                  <li key={map.id}>
                    <button
                      type="button"
                      className="xs-codex-card"
                      aria-pressed={selected?.id === map.id}
                      onClick={() => {
                        setSelectedId(map.id);
                        setScene(false);
                      }}
                    >
                      <span className="xs-codex-thumb xs-codex-thumb--wide">
                        <ModArt mods={mods} override={override(map)} asset={map.image} name={map.name} />
                      </span>
                      <span className="xs-codex-card-name">{map.name}</span>
                      <span className="xs-codex-card-note">{modesOf(map).map((mode) => mode.name).join('、') || (zh ? '没有标玩法' : 'No mode listed')}</span>
                    </button>
                  </li>
                ))}
              </ul>
              {!visibleMaps.length && <p className="xs-look-empty xs-muted">{zh ? '没有符合条件的地图。' : 'No maps fit this filter.'}</p>}
            </>
          )}

          {view === 'modes' && (
            <>
              <ul className="xs-rows xs-codex-entries">
                {visibleModes.map((mode) => (
                  <li key={mode.id}>
                    <h2 className="xs-row-title">{mode.name}</h2>
                    <GameProse text={mode.description} />
                    <GameProse text={rulesOf(mode)} />
                    {mapsOf(mode).length > 0 && (
                      <div className="xs-chip-row">
                        <span className="xs-muted xs-small">{zh ? '能玩的地图' : 'Maps'}</span>
                        {mapsOf(mode).map((map) => (
                          <button type="button" className="xs-link" key={map.id} onClick={() => openMap(map.id)}>
                            {map.name}
                          </button>
                        ))}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
              {!visibleModes.length && <p className="xs-look-empty xs-muted">{zh ? '没有符合条件的玩法。' : 'No modes fit this search.'}</p>}
            </>
          )}

          {view === 'effects' && (
            <>
              <p className="xs-muted xs-small">
                {zh ? '场地效果是某些玩法里额外生效的特殊规则。' : 'Field effects are extra rules that apply in some modes.'}
              </p>
              <ul className="xs-rows">
                {effects.map((effect) => (
                  <li key={effect.id} className="xs-row xs-codex-effect">
                    <span className="xs-codex-icon">
                      <GameArt asset={effect.image} name={effect.name} />
                    </span>
                    <span className="xs-row-main">
                      <span className="xs-row-title">{effect.name}</span>
                      <GameProse text={effect.description} />
                    </span>
                  </li>
                ))}
              </ul>
              {!effects.length && <p className="xs-look-empty xs-muted">{zh ? '没有符合条件的场地效果。' : 'No effects fit this search.'}</p>}
            </>
          )}
        </section>
      </div>

      {selected && (
        <aside className="xs-page-side xs-codex-side" aria-label={selected.name}>
          <div className="xs-codex-figure xs-codex-figure--wide">
            <ModArt
              key={`${selected.id}:${showScene}`}
              mods={mods}
              override={selectedMod}
              asset={(showScene ? selected.sceneImage : selected.image) || selected.sceneImage}
              name={selected.name}
            />
          </div>
          {twoImages && (
            <Choice
              label={zh ? '看哪张图' : 'Which picture'}
              value={showScene ? 'scene' : 'map'}
              options={[
                ['map', zh ? '地图预览' : 'Map'],
                ['scene', zh ? '场景' : 'Scene'],
              ]}
              onChange={(next) => setScene(next === 'scene')}
            />
          )}
          <h2 className="xs-figure-line">{selected.name}</h2>
          <GameProse text={selected.description} />
          {selected.galleryDescription && selected.galleryDescription !== selected.description && <GameProse text={selected.galleryDescription} />}
          <ModNote override={selectedMod} zh={zh} />

          {modesOf(selected).length > 0 && (
            <section>
              <h3 className="xs-h-section">{zh ? '能玩的玩法' : 'Modes'}</h3>
              {modesOf(selected).map((mode) => (
                <details className="xs-set-history" key={mode.id}>
                  <summary>{mode.name}</summary>
                  <GameProse text={mode.description} />
                  <GameProse text={rulesOf(mode)} />
                </details>
              ))}
            </section>
          )}

          {!!selected.difficulties?.length && (
            <section>
              <h3 className="xs-h-section">{zh ? '挑战难度' : 'Difficulties'}</h3>
              {selected.difficulties.map((level, index) => (
                <details className="xs-set-history" key={level.index ?? index}>
                  <summary>
                    {level.name}
                    {level.turnLimit ? (zh ? `，最多 ${level.turnLimit} 回合` : `, up to ${level.turnLimit} turns`) : ''}
                  </summary>
                  <GameProse text={level.description} />
                  {!!level.monsters?.length && (
                    <p className="xs-codex-text">
                      {zh ? '会遇到：' : 'Enemies: '}
                      {level.monsters.map((monster) => monster.name || monster.title).join('、')}
                    </p>
                  )}
                </details>
              ))}
            </section>
          )}

          {!!selected.specialChipIds?.length && (
            <section>
              <h3 className="xs-h-section">{zh ? '这张地图专属的筹码' : 'Map-only chips'}</h3>
              <ul className="xs-rows">
                {codexChips
                  .filter((chip) => selected.specialChipIds?.includes(chip.id))
                  .map((chip) => (
                    <li key={chip.id} className="xs-row xs-codex-effect">
                      <span className="xs-codex-icon">
                        <GameArt asset={chip.image} name={chip.name} />
                      </span>
                      <span className="xs-row-main">
                        <span className="xs-row-title">{chip.name}</span>
                        <GameProse text={chip.description} />
                      </span>
                    </li>
                  ))}
              </ul>
            </section>
          )}
        </aside>
      )}
    </div>
  );
}
