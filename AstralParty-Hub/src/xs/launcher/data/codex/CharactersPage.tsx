import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { gameCatalog, isPreviewCharacter, libraryCharacterName } from '../../../../shared/gameLibrary';
import type { HeroProgress, LibraryCharacter, LibrarySkill, LibrarySkin } from '../../../../shared/gameLibrary';
import { isTauriRuntime } from '../../../../shared/runtime';
import { useGameLibrary } from '../../../../pages/player/LibraryUI';
import { Choice } from '../../controls';
import { useLaunch } from '../../launchController';
import { usePluginGate } from '../../launchNotes';
import { AccountBar, accountSentence } from '../AccountBar';
import { CodexNav, GameArt, GameProse, ModArt, ModArtBar, ModNote, useArtMods } from './art';
import './codex.css';

type Character = LibraryCharacter & {
  pvePotential?: {
    id?: number;
    description?: string;
    skills?: Array<{ id: number; name: string; description: string }>;
    requiredLevel?: number;
    materials?: Record<string, number>;
  } | null;
};
type Section = 'skills' | 'growth' | 'bond' | 'skins' | 'archive' | 'emotes' | 'preview';
type Filter = 'all' | 'owned' | 'preview';

const characters = gameCatalog.characters as Character[];
const released = characters.filter((character) => !isPreviewCharacter(character));
const maxBond = Math.max(...gameCatalog.favorLevels.map((level) => level.Id || 0), 0);
const defaultSkin = (character: Character) => character.skins.find((skin) => skin.default) || character.skins[0];
const itemWords = (items: Record<string, number> | undefined, zh: boolean) =>
  items && Object.keys(items).length
    ? Object.entries(items)
        .map(([id, count]) => `${gameCatalog.itemNames?.[id] || (zh ? `道具 #${id}` : `Item #${id}`)} × ${count}`)
        .join('、')
    : '';

function SkillList({ skills, preview, zh }: { skills: LibrarySkill[]; preview: boolean; zh: boolean }) {
  if (!skills.length) return <p className="xs-look-empty xs-muted">{zh ? '游戏未提供这个模式下的技能。' : 'No skills listed for this mode.'}</p>;
  return (
    <ul className="xs-rows xs-codex-entries">
      {skills.map((skill) => (
        <li key={skill.id}>
          <div className="xs-codex-entry-head">
            <h3 className="xs-row-title">{skill.name || (zh ? `技能 #${skill.id}` : `Skill #${skill.id}`)}</h3>
            {skill.kind && <span className="xs-tag xs-tag--plain">{skill.kind === 'active' ? (zh ? '主动' : 'Active') : zh ? '被动' : 'Passive'}</span>}
            {skill.cooldown > 0 && (
              <span className="xs-tag xs-tag--plain">
                {zh ? `冷却 ${skill.cooldown} 回合` : `${skill.cooldown}-turn cooldown`}
                {preview ? (zh ? '（暂定）' : ' (tentative)') : ''}
              </span>
            )}
          </div>
          <GameProse text={skill.description} empty={zh ? '游戏尚未提供这个技能的效果说明。' : 'No description yet.'} />
          {preview && (!!skill.params?.length || !!skill.buffs?.length) && (
            <details className="xs-set-history">
              <summary>{zh ? '预装参数和相关状态' : 'Preloaded parameters and states'}</summary>
              {!!skill.params?.length && (
                <p className="xs-codex-text">
                  {zh ? `参数：${skill.params.join(' / ')}。各数字的含义尚未公布，请勿按顺序推测。` : `Parameters: ${skill.params.join(' / ')}. Their meaning is not published yet.`}
                </p>
              )}
              {skill.buffs?.map((buff) => (
                <div key={buff.id}>
                  <strong>{buff.name || (zh ? `状态 #${buff.id}` : `State #${buff.id}`)}</strong>
                  <GameProse text={buff.description} empty={zh ? '暂无状态说明。' : 'No description yet.'} />
                </div>
              ))}
            </details>
          )}
        </li>
      ))}
    </ul>
  );
}

/** 角色图鉴：先是所有角色的一面墙，点一个进去看技能、成长、羁绊、皮肤和档案。 */
export function CharactersPage() {
  const { zh } = useLaunch();
  const blocker = usePluginGate();
  const desktop = isTauriRuntime();
  const state = useGameLibrary();
  const mods = useArtMods('character');
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [section, setSection] = useState<Section>('skills');
  const [skillMode, setSkillMode] = useState<'pvp' | 'pve'>('pvp');
  const [skinId, setSkinId] = useState<number | null>(null);

  const account = state.account;
  const progress = account?.snapshot.heroes as HeroProgress[] | undefined;
  const progressOf = (id: number) => progress?.find((hero) => hero.id === id);
  const ownedCount = progress?.filter((hero) => released.some((character) => character.id === hero.id)).length;
  const detail = characters.find((character) => String(character.id) === params.get('id')) ?? null;
  const open = (id: number | null, replace = false) => {
    setSkinId(null);
    setParams(id == null ? {} : { id: String(id) }, { replace });
  };

  if (!detail) {
    const needle = query.trim().toLowerCase();
    const previews = characters.length - released.length;
    const visible = characters.filter(
      (character) =>
        (!needle || `${libraryCharacterName(character)} ${character.title} ${character.id}`.toLowerCase().includes(needle)) &&
        (filter !== 'owned' || !!progressOf(character.id)) &&
        (filter !== 'preview' || isPreviewCharacter(character)) &&
        (!mods.onlyReplaced || !!mods.pick(character.id)),
    );
    const filters: Array<[Filter, string]> = [
      ['all', zh ? '全部' : 'All'],
      ['owned', zh ? '已拥有' : 'Owned'],
    ];
    if (previews) filters.push(['preview', zh ? '未上线' : 'Unreleased']);
    return (
      <div className="xs-page">
        <div className="xs-page-main xs-codex-main--full">
          <header className="xs-look-head">
            <h1 className="xs-h-page">
              {ownedCount !== undefined
                ? zh ? `${released.length} 个角色里，你有 ${ownedCount} 个。` : `You own ${ownedCount} of ${released.length} characters.`
                : zh ? `一共 ${released.length} 个角色。` : `${released.length} characters.`}
            </h1>
            {desktop && <p className="xs-muted">{accountSentence(state, zh, blocker)}</p>}
            {desktop && <AccountBar state={state} zh={zh} issue={blocker} />}
            <CodexNav zh={zh} />
          </header>

          <section className="xs-data-list" aria-label={zh ? '角色' : 'Characters'}>
            <div className="xs-data-filters">
              <Choice<Filter> label={zh ? '显示范围' : 'Show'} value={filter} options={filters} onChange={setFilter} />
              <input
                className="xs-input xs-codex-search"
                type="search"
                aria-label={zh ? '搜索角色' : 'Search characters'}
                placeholder={zh ? '搜索名称或称号' : 'Search by name or title'}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              <span className="xs-muted xs-small">{zh ? `${visible.length} 个` : `${visible.length}`}</span>
            </div>
            <ModArtBar mods={mods} noun={zh ? '个角色' : 'characters'} zh={zh} />

            <ul className="xs-codex-grid xs-codex-grid--tall">
              {visible.map((character) => {
                const hero = progressOf(character.id);
                const skin = character.skins.find((entry) => entry.index === hero?.skin) || defaultSkin(character);
                const name = libraryCharacterName(character);
                return (
                  <li key={character.id}>
                    <button type="button" className="xs-codex-card" onClick={() => open(character.id)}>
                      <span className="xs-codex-thumb xs-codex-thumb--tall">
                        <ModArt mods={mods} override={mods.pick(character.id, skin?.image)} asset={skin?.image || character.image} name={name} />
                      </span>
                      <span className="xs-codex-card-name">{name}</span>
                      <span className="xs-codex-card-note">
                        {isPreviewCharacter(character)
                          ? zh ? '未上线' : 'Unreleased'
                          : !progress
                            ? character.title
                            : hero
                              ? zh ? `羁绊 ${hero.level} 级` : `Bond ${hero.level}`
                              : zh ? '未拥有' : 'Not owned'}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {!visible.length && (
              <p className="xs-look-empty xs-muted">
                {filter === 'owned' && !progress
                  ? zh ? '请先同步一次游戏数据，才能显示你拥有的角色。' : 'Sync your game account to see which characters you own.'
                  : zh ? '没有符合条件的角色。' : 'No characters fit this filter.'}
              </p>
            )}
          </section>
        </div>
      </div>
    );
  }

  const name = libraryCharacterName(detail);
  const preview = isPreviewCharacter(detail);
  const hero = progressOf(detail.id);
  const skin = detail.skins.find((entry) => entry.id === skinId) || detail.skins.find((entry) => entry.index === hero?.skin) || defaultSkin(detail);
  const skinMod = mods.pick(detail.id, skin?.image || detail.image);
  const skinOwned = (entry: LibrarySkin) =>
    !account
      ? ''
      : account.snapshot.skins.includes(entry.id) || (!!hero && (entry.default || hero.skin === entry.index))
        ? zh ? '已拥有' : 'Owned'
        : zh ? '未拥有' : 'Not owned';
  const step = (direction: number) => {
    const index = characters.findIndex((character) => character.id === detail.id);
    open(characters[(index + direction + characters.length) % characters.length].id, true);
  };
  const sections: Array<[Section, string]> = [
    ['skills', zh ? '技能' : 'Skills'],
    ['growth', zh ? '成长' : 'Growth'],
    ['bond', zh ? '羁绊' : 'Bond'],
    ['skins', zh ? `皮肤 ${detail.skins.length}` : `Skins ${detail.skins.length}`],
    ['archive', zh ? '档案' : 'Profile'],
  ];
  if (detail.emotes?.length) sections.push(['emotes', zh ? '表情' : 'Emotes']);
  if (detail.preview) sections.push(['preview', zh ? '预装配置' : 'Preloaded data']);
  const shownSection = sections.some(([id]) => id === section) ? section : 'skills';
  const skills = skillMode === 'pvp' ? detail.skills : detail.pveSkills;
  const potential = detail.pvePotential;

  return (
    <div className="xs-page">
      <div className="xs-page-main">
        <header className="xs-look-head">
          <button type="button" className="xs-link xs-codex-back" onClick={() => open(null)}>
            {zh ? `← 全部 ${characters.length} 个角色` : `← All ${characters.length} characters`}
          </button>
          <h1 className="xs-h-page">
            {preview
              ? zh ? `${name}，还没上线。` : `${name}, not released yet.`
              : !progress
                ? detail.title ? `${name}，${detail.title}。` : name
                : hero
                  ? zh ? `${name}，羁绊 ${hero.level} 级${hero.level >= maxBond ? '，已经满了' : ''}。` : `${name}, bond level ${hero.level}.`
                  : zh ? `${name}，你还没有这个角色。` : `${name}. You do not own this character yet.`}
          </h1>
          {!!progress && !preview && detail.title && <p className="xs-muted">{detail.title}</p>}
          {preview && (
            <p className="xs-note xs-look-note">
              {zh
                ? '这是游戏预装的角色。以下数值、技能和成长均为预装内容，名称和完整效果尚未公布，正式上线前可能调整。'
                : 'This character is preloaded ahead of release. Everything below is preliminary and may change.'}
            </p>
          )}
          <dl className="xs-codex-stats">
            <div>
              <dt>{zh ? '攻击' : 'Attack'}</dt>
              <dd>{detail.attack}</dd>
            </div>
            <div>
              <dt>{zh ? '防御' : 'Defense'}</dt>
              <dd>{detail.defense}</dd>
            </div>
            <div>
              <dt>{zh ? '生命' : 'HP'}</dt>
              <dd>{detail.hp}</dd>
            </div>
          </dl>
        </header>

        <section className="xs-data-list">
          <Choice<Section> label={zh ? '显示内容' : 'Show'} value={shownSection} options={sections} onChange={setSection} />

          {shownSection === 'skills' && (
            <>
              <Choice
                label={zh ? '模式' : 'Mode'}
                value={skillMode}
                options={[
                  ['pvp', zh ? '标准模式' : 'Standard'],
                  ['pve', zh ? '合作挑战' : 'Co-op'],
                ]}
                onChange={setSkillMode}
              />
              <SkillList skills={skills} preview={preview} zh={zh} />
            </>
          )}

          {shownSection === 'growth' && (
            <>
              <p className="xs-muted">
                {typeof hero?.pveLevel === 'number'
                  ? zh
                    ? `你的这个角色在合作挑战中为 ${hero.pveLevel} 级${typeof hero.pveExp === 'number' ? `，经验 ${hero.pveExp}` : ''}。`
                    : `Your co-op level for this character is ${hero.pveLevel}.`
                  : zh ? '合作挑战的成长等级与羁绊等级分开计算。' : 'Co-op growth is tracked separately from bond level.'}
              </p>
              {detail.pveProgression?.length ? (
                <ul className="xs-rows xs-codex-entries">
                  {detail.pveProgression.map((level) => (
                    <li key={level.level}>
                      <div className="xs-codex-entry-head">
                        <h3 className="xs-row-title">{zh ? `${level.level} 级` : `Level ${level.level}`}</h3>
                        {typeof hero?.pveLevel === 'number' && hero.pveLevel >= level.level && <span className="xs-tag">{zh ? '已达到' : 'Reached'}</span>}
                      </div>
                      <GameProse text={level.description} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="xs-look-empty xs-muted">{zh ? '游戏未提供这个角色的成长效果。' : 'No growth effects listed.'}</p>
              )}
              {potential && (potential.description || potential.skills?.length) && (
                <section className="xs-codex-block">
                  <div className="xs-codex-entry-head">
                    <h3 className="xs-h-section">{zh ? '潜能激发' : 'Potential'}</h3>
                    {potential.requiredLevel !== undefined && (
                      <span className="xs-tag xs-tag--plain">{zh ? `需合作挑战 ${potential.requiredLevel} 级` : `Needs co-op level ${potential.requiredLevel}`}</span>
                    )}
                    {hero?.potential && potential.id !== undefined && (
                      <span className="xs-tag">{hero.potential.includes(potential.id) ? (zh ? '已激发' : 'Unlocked') : zh ? '未激发' : 'Locked'}</span>
                    )}
                  </div>
                  <GameProse text={potential.description} />
                  {potential.skills?.map((skill) => (
                    <div key={skill.id}>
                      <strong>{skill.name}</strong>
                      <GameProse text={skill.description} />
                    </div>
                  ))}
                  {itemWords(potential.materials, zh) && (
                    <p className="xs-codex-text">
                      {zh ? '所需材料：' : 'Materials: '}
                      {itemWords(potential.materials, zh)}
                    </p>
                  )}
                </section>
              )}
            </>
          )}

          {shownSection === 'bond' && (
            <>
              <p className="xs-muted">
                {hero
                  ? zh
                    ? `羁绊 ${hero.level} 级，经验 ${hero.exp}，${hero.breakthrough ? '已突破' : '尚未突破'}。`
                    : `Bond level ${hero.level}, ${hero.exp} exp, ${hero.breakthrough ? 'breakthrough done' : 'no breakthrough yet'}.`
                  : zh ? '以下是每一级羁绊的奖励。同步账号后可查看你当前的等级。' : 'Rewards for each bond level. Sync your account to see your progress.'}
              </p>
              {detail.hasBond ? (
                <ul className="xs-rows xs-codex-entries">
                  {gameCatalog.favorLevels
                    .filter((level) => (level.Id || 0) > 0)
                    .map((level) => {
                      const rewards = itemWords(detail.bondRewards.find((reward) => reward.FavorLevel === level.Id)?.Rewards, zh);
                      return (
                        <li key={level.Id}>
                          <div className="xs-codex-entry-head">
                            <h3 className="xs-row-title">{zh ? `羁绊 ${level.Id} 级` : `Bond level ${level.Id}`}</h3>
                            {hero && hero.level >= (level.Id || 0) && <span className="xs-tag">{zh ? '已达到' : 'Reached'}</span>}
                          </div>
                          <p className="xs-codex-text">{rewards || (zh ? '没有额外的道具奖励。' : 'No item rewards.')}</p>
                          <span className="xs-muted xs-small">
                            {level.NeedExp ? (zh ? `升至下一级需 ${level.NeedExp} 经验` : `${level.NeedExp} exp to the next level`) : zh ? '最高等级' : 'Top level'}
                          </span>
                        </li>
                      );
                    })}
                </ul>
              ) : (
                <p className="xs-look-empty xs-muted">{zh ? '这个角色没有羁绊。' : 'This character has no bond.'}</p>
              )}
              {detail.hasBond && (itemWords(detail.breakthrough.NeedMaterials, zh) || itemWords(detail.breakthrough.Rewards, zh)) && (
                <section className="xs-codex-block">
                  <h3 className="xs-h-section">{zh ? '羁绊突破' : 'Breakthrough'}</h3>
                  {itemWords(detail.breakthrough.NeedMaterials, zh) && (
                    <p className="xs-codex-text">
                      {zh ? '所需材料：' : 'Materials: '}
                      {itemWords(detail.breakthrough.NeedMaterials, zh)}
                    </p>
                  )}
                  {itemWords(detail.breakthrough.Rewards, zh) && (
                    <p className="xs-codex-text">
                      {zh ? '突破奖励：' : 'Rewards: '}
                      {itemWords(detail.breakthrough.Rewards, zh)}
                    </p>
                  )}
                </section>
              )}
            </>
          )}

          {shownSection === 'skins' && (
            <>
              <p className="xs-muted">{zh ? '选择一套皮肤，右侧会显示它的立绘。' : 'Pick a skin to see its art on the right.'}</p>
              <ModArtBar mods={mods} noun={zh ? '个角色' : 'characters'} zh={zh} />
              <ul className="xs-codex-grid xs-codex-grid--tall">
                {detail.skins.map((entry) => (
                  <li key={entry.id}>
                    <button type="button" className="xs-codex-card" aria-pressed={skin?.id === entry.id} onClick={() => setSkinId(entry.id)}>
                      <span className="xs-codex-thumb xs-codex-thumb--tall">
                        <ModArt mods={mods} override={mods.pick(null, entry.image)} asset={entry.image} name={entry.name} />
                      </span>
                      <span className="xs-codex-card-name">{entry.name}</span>
                      <span className="xs-codex-card-note">
                        {[skinOwned(entry), hero?.skin === entry.index ? (zh ? '游戏中正在使用' : 'In use') : ''].filter(Boolean).join('，') || entry.description}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}

          {shownSection === 'archive' && (
            <>
              <GameProse text={detail.biography || detail.comment} empty={zh ? '游戏尚未提供这个角色的档案。' : 'No profile yet.'} />
              {detail.biography && detail.comment && <GameProse text={detail.comment} />}
            </>
          )}

          {shownSection === 'emotes' && (
            <ul className="xs-codex-grid xs-codex-grid--small">
              {detail.emotes?.map((emote) => (
                <li key={emote.id} className="xs-codex-card xs-codex-card--still">
                  <span className="xs-codex-thumb">
                    <GameArt asset={emote.image} name={emote.name} />
                  </span>
                  <span className="xs-codex-card-note">{emote.name}</span>
                </li>
              ))}
            </ul>
          )}

          {shownSection === 'preview' && detail.preview && (
            <>
              <p className="xs-codex-text">
                {zh
                  ? `已预装：${detail.skills.length} 个标准技能，${detail.pveSkills.length} 个合作技能，${detail.pveProgression?.length || 0} 级成长，${detail.preview.skinSlots} 个皮肤位，${detail.preview.emoteSlots} 个表情位。`
                  : `Preloaded: ${detail.skills.length} standard skills, ${detail.pveSkills.length} co-op skills, ${detail.pveProgression?.length || 0} growth levels.`}
              </p>
              <p className="xs-codex-text">
                {zh ? '仍缺少：' : 'Missing: '}
                {detail.preview.missing.join('、') || (zh ? '无' : 'nothing')}
              </p>
              {detail.preview.placeholderReferences.length > 0 && (
                <details className="xs-set-history">
                  <summary>{zh ? '配置中借用其他角色占位的条目' : 'Placeholder references in the config'}</summary>
                  <ul className="xs-rows xs-codex-entries">
                    {detail.preview.placeholderReferences.map((reference, index) => (
                      <li key={`${reference.field}:${index}`}>
                        <strong>
                          {reference.field}：{String(reference.value)}
                        </strong>
                        <p className="xs-codex-text">{reference.reason}</p>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </>
          )}
        </section>
      </div>

      <aside className="xs-page-side xs-codex-side" aria-label={zh ? `${name}的立绘` : `${name} art`}>
        <div className="xs-codex-figure xs-codex-figure--tall">
          <ModArt key={`${detail.id}:${skin?.id}`} mods={mods} override={skinMod} asset={skin?.image || detail.image} name={skin?.name || name} />
        </div>
        {skin && (
          <span className="xs-muted xs-small">
            {[skin.name, skinOwned(skin)].filter(Boolean).join('，')}
          </span>
        )}
        {skin?.description && skin.description !== skin.name && <GameProse text={skin.description} />}
        <ModNote override={skinMod} zh={zh} />
        <div className="xs-chip-row">
          <button type="button" className="xs-btn xs-btn--outline xs-btn--sm" onClick={() => step(-1)}>
            {zh ? '上一个角色' : 'Previous'}
          </button>
          <button type="button" className="xs-btn xs-btn--outline xs-btn--sm" onClick={() => step(1)}>
            {zh ? '下一个角色' : 'Next'}
          </button>
        </div>
      </aside>
    </div>
  );
}
