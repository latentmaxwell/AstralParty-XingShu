import { useCallback, useEffect, useRef, useState } from 'react';
import { NavLink } from 'react-router-dom';
import {
  useEncyclopediaModOverrides,
  useModTexturePreview,
  type EncyclopediaAssetOverride,
} from '../../../../shared/encyclopediaMods';
import { steamAnimatedEmoteUrl } from '../../../../shared/gameEmotes';
import { gameCatalog, plainGameText } from '../../../../shared/gameLibrary';
import { assetUrl, installedArtworkUrl, isTauriRuntime } from '../../../../shared/runtime';
import { Choice } from '../../controls';
import '../data.css';
import './codex.css';

/** 图鉴里的一张游戏图。读不到图时退回名字首字的方块。 */
export function GameArt({ asset, name, className = '' }: { asset?: string; name: string; className?: string }) {
  const raw = asset ? gameCatalog.assets[asset] : '';
  // 启动器里的图直接读装好的游戏。开发时在浏览器里预览没有游戏可读，退回仓库里自带的那份。
  const preview = import.meta.env.DEV && !isTauriRuntime() && asset ? `/catalog/${asset}.webp` : '';
  const src = asset ? installedArtworkUrl(asset) || steamAnimatedEmoteUrl(asset) || (raw ? assetUrl(raw) : '') || preview : '';
  const [failed, setFailed] = useState('');
  if (!src || failed === src) {
    return (
      <span className={`xs-art xs-art--missing ${className}`} role="img" aria-label={name}>
        {[...name.trim()][0] || '？'}
      </span>
    );
  }
  return <img className={`xs-art ${className}`} src={src} alt={name} loading="lazy" onError={() => setFailed(src)} />;
}

/** 游戏配置里的说明文字：去掉颜色之类的标记，保留换行。 */
export function GameProse({ text, empty }: { text?: string; empty?: string }) {
  const clean = plainGameText(text || '').trim();
  if (!clean && !empty) return null;
  return <p className={`xs-codex-text${clean ? '' : ' xs-muted'}`}>{clean || empty}</p>;
}

const PAGES: Array<[string, string, string]> = [
  ['/player/characters', '角色', 'Characters'],
  ['/player/cards', '卡牌', 'Cards'],
  ['/player/chips', '筹码', 'Chips'],
  ['/player/maps', '地图与场地', 'Maps'],
];

/** 四个图鉴页之间来回切。 */
export function CodexNav({ zh }: { zh: boolean }) {
  return (
    <nav className="xs-chip-row xs-codex-nav" aria-label={zh ? '图鉴' : 'Codex'}>
      {PAGES.map(([to, nameZh, nameEn]) => (
        <NavLink key={to} to={to} className="xs-btn xs-btn--outline xs-btn--sm">
          {zh ? nameZh : nameEn}
        </NavLink>
      ))}
    </nav>
  );
}

/** 这一类图鉴里，哪些图被装着的模组换掉了。 */
export function useArtMods(kind: 'character' | 'card' | 'chip' | 'map') {
  const data = useEncyclopediaModOverrides(kind);
  const [showMod, setShowMod] = useState(true);
  const [onlyReplaced, setOnlyReplaced] = useState(false);
  const { overridesByAsset, overridesByEntity } = data;
  /** 先按图片名找，再按条目编号找；开着的模组优先。 */
  const pick = useCallback(
    (entityId: number | string | null, ...assets: Array<string | undefined>): EncyclopediaAssetOverride | null => {
      const pool: EncyclopediaAssetOverride[] = [];
      for (const asset of assets) if (asset) pool.push(...(overridesByAsset.get(asset.toLowerCase()) ?? []));
      if (entityId != null) pool.push(...(overridesByEntity.get(String(entityId)) ?? []));
      return pool.find((entry) => entry.enabled) ?? pool[0] ?? null;
    },
    [overridesByAsset, overridesByEntity],
  );
  return {
    installationId: data.installationId,
    replacedCount: data.replacedCount,
    showMod,
    setShowMod,
    onlyReplaced: onlyReplaced && data.replacedCount > 0,
    setOnlyReplaced,
    pick,
  };
}
export type ArtMods = ReturnType<typeof useArtMods>;

/** 有图被模组换过时才出现的一行：看模组的图还是原版的图，要不要只看换过的。 */
export function ModArtBar({ mods, noun, zh }: { mods: ArtMods; noun: string; zh: boolean }) {
  if (!mods.replacedCount) return null;
  return (
    <div className="xs-codex-mods">
      <span className="xs-muted xs-small">
        {zh ? `有 ${mods.replacedCount} ${noun}的图已被你安装的模组替换。` : `${mods.replacedCount} ${noun} have art replaced by your mods.`}
      </span>
      <Choice
        label={zh ? '图片来源' : 'Which art'}
        value={mods.showMod ? 'mod' : 'game'}
        options={[
          ['mod', zh ? '模组图片' : 'Mod art'],
          ['game', zh ? '原版图片' : 'Original art'],
        ]}
        onChange={(next) => mods.setShowMod(next === 'mod')}
      />
      <button
        type="button"
        className="xs-btn xs-btn--outline xs-btn--sm"
        aria-pressed={mods.onlyReplaced}
        onClick={() => mods.setOnlyReplaced((value) => !value)}
      >
        {zh ? '只看已替换的' : 'Replaced only'}
      </button>
    </div>
  );
}

/** 详情里的一句话：这张图是哪个模组换的。 */
export function ModNote({ override, zh }: { override: EncyclopediaAssetOverride | null; zh: boolean }) {
  if (!override) return null;
  return (
    <p className="xs-muted xs-small">
      {override.enabled
        ? zh ? `这张图已被模组“${override.modName}”替换。` : `Replaced by the mod “${override.modName}”.`
        : zh ? `模组“${override.modName}”会替换这张图，但当前已停用。` : `The mod “${override.modName}” replaces this, but it is turned off.`}
    </p>
  );
}

function ReplacedArt({
  installationId,
  override,
  asset,
  name,
  className,
}: {
  installationId: string;
  override: EncyclopediaAssetOverride;
  asset?: string;
  name: string;
  className?: string;
}) {
  const host = useRef<HTMLSpanElement>(null);
  const [near, setNear] = useState(false);
  // 模组的图要从游戏文件里现解，滚到附近才去读。
  useEffect(() => {
    const element = host.current;
    if (!element || typeof IntersectionObserver === 'undefined') {
      setNear(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setNear(true);
          observer.disconnect();
        }
      },
      { rootMargin: '220px' },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [override.bundlePath, override.assetName]);
  const { src } = useModTexturePreview(installationId, override, near);
  return (
    <span ref={host} className="xs-art-host">
      {src ? <img className={`xs-art ${className ?? ''}`} src={src} alt={name} loading="lazy" /> : <GameArt asset={asset} name={name} className={className} />}
    </span>
  );
}

/** 一张可能被模组换过的图。模组开着、又选了“看模组的图”时显示模组的那张。 */
export function ModArt({
  mods,
  override,
  asset,
  name,
  className,
}: {
  mods: ArtMods;
  override: EncyclopediaAssetOverride | null;
  asset?: string;
  name: string;
  className?: string;
}) {
  if (override && override.enabled && mods.showMod && mods.installationId) {
    return <ReplacedArt installationId={mods.installationId} override={override} asset={asset} name={name} className={className} />;
  }
  return <GameArt asset={asset} name={name} className={className} />;
}
