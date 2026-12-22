import { useCallback, useEffect, useMemo, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { Link } from 'react-router-dom';
import { errorText } from './errorText';
import { isTauriRuntime } from '../../shared/runtime';
import { Choice, Range, SettingRow, SwitchRow, formatBytes } from './controls';
import { useLaunch } from './launchController';
import { useMods } from './modsController';
import { useWindowReturn } from './useWindowReturn';

/**
 * 游戏外观：把游戏大厅的背景换成自己的图片或视频。
 * 卡面、语音、皮肤这类替换包是模组，在模组页管；启动器自己的背景在设置里。
 */

interface LobbyMedia {
  fileName: string;
  kind: 'image' | 'video' | 'usm' | 'bundle' | string;
  sizeBytes: number;
  modifiedAt: number;
  previewDataUrl?: string | null;
}

interface LobbyConfig {
  enabled: boolean;
  selectedFile: string;
  syncSubPanels: boolean;
  randomOnLobby: boolean;
  fillMode: 'cover' | 'contain' | 'stretch' | string;
  brightness: number;
  speed: number;
  muted: boolean;
  volume: number;
  muteVanillaBgm: boolean;
  updatedAt: number;
}

interface LobbyState {
  gameRoot: string;
  lobbyDir: string;
  sidecarPath: string;
  gameRunning: boolean;
  files: LobbyMedia[];
  config: LobbyConfig;
}

type FillMode = 'cover' | 'contain' | 'stretch';

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

function kindWord(kind: string, zh: boolean): [glyph: string, word: string] {
  if (kind === 'image') return ['图', zh ? '图片' : 'Image'];
  if (kind === 'video') return ['视', zh ? '视频' : 'Video'];
  return ['动', zh ? '动效包' : 'Animation pack'];
}

export function GameLookPage() {
  const launch = useLaunch();
  const mods = useMods();
  const { zh, installationId } = launch;
  const desktop = isTauriRuntime();
  const ready = desktop && Boolean(installationId);

  const [state, setState] = useState<LobbyState | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; bad?: boolean } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!ready) {
      setState(null);
      return;
    }
    try {
      setState(await invoke<LobbyState>('customize_get_lobby_bg_state', { installationId }));
    } catch (issue) {
      setNotice({ text: errorText(issue, zh), bad: true });
    }
  }, [installationId, ready]);

  useEffect(() => {
    void reload();
  }, [reload]);
  // “打开素材文件夹”之后，用户会在资源管理器里放图片、删图片，回来时清单要跟上。
  useWindowReturn(() => {
    if (!busy) void reload();
  });

  /** 所有改动都走这里：做完用后端返回的最新状态刷新页面。 */
  const run = async (work: () => Promise<LobbyState>, done?: (next: LobbyState) => string) => {
    if (!ready || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const next = await work();
      setState(next);
      if (done) setNotice({ text: done(next) });
    } catch (issue) {
      setNotice({ text: errorText(issue, zh), bad: true });
    } finally {
      setBusy(false);
    }
  };

  const save = (patch: Partial<LobbyConfig>) => {
    if (!state) return;
    void run(() =>
      invoke<LobbyState>('customize_save_lobby_bg_config', {
        installationId,
        config: { ...state.config, ...patch, updatedAt: Date.now() },
      }),
    );
  };

  const importMedia = async (mode: 'image' | 'video') => {
    if (!ready || busy) return;
    let paths: string[] = [];
    try {
      paths = await invoke<string[]>('customize_pick_files', {
        title: mode === 'image' ? '选择大厅背景图片' : '选择大厅背景视频或动效包',
        filter:
          mode === 'image'
            ? '图片 (*.png;*.jpg;*.jpeg;*.webp;*.bmp)|*.png;*.jpg;*.jpeg;*.webp;*.bmp'
            : '视频或动效包 (*.mp4;*.webm;*.mov;*.m4v;*.usm;*.bundle)|*.mp4;*.webm;*.mov;*.m4v;*.usm;*.bundle',
        multi: true,
      });
    } catch (issue) {
      setNotice({ text: errorText(issue, zh), bad: true });
      return;
    }
    if (!paths?.length) return;
    await run(
      () => invoke<LobbyState>('customize_import_lobby_bg_media', { installationId, sourcePaths: paths }),
      (next) =>
        zh
          ? `已添加到游戏，并设为大厅背景：${next.config.selectedFile}。`
          : `Added to the game and set as the lobby background: ${next.config.selectedFile}.`,
    );
  };

  const removeMedia = (fileName: string) => {
    setConfirmDelete(null);
    void run(
      () => invoke<LobbyState>('customize_delete_lobby_bg_media', { installationId, fileName }),
      () => (zh ? `已删除 ${fileName}。` : `Deleted ${fileName}.`),
    );
  };

  const cfg = state?.config;
  const enabled = Boolean(cfg?.enabled);
  const current = useMemo(() => {
    if (!state || !state.config.enabled) return null;
    const picked = state.config.selectedFile;
    return (picked ? state.files.find((file) => sameName(file.fileName, picked)) : state.files[0]) ?? null;
  }, [state]);

  const fill: FillMode = cfg?.fillMode === 'contain' ? 'contain' : cfg?.fillMode === 'stretch' ? 'stretch' : 'cover';
  const fillNotes: Record<FillMode, [string, string]> = {
    cover: ['保持比例铺满屏幕，边缘可能被裁切。', 'Fills the screen and keeps proportions; edges may be cropped.'],
    contain: ['完整显示整张画面，两侧可能留空。', 'Shows the whole picture; the sides may stay empty.'],
    stretch: ['拉伸至满屏，画面可能变形。', 'Stretches to fill the screen; the picture may distort.'],
  };

  // 大厅背景由游戏里的星枢插件显示：插件没装上，就不能说“回到大厅即可看到”。
  const noPlugin = Boolean(launch.pluginIssue) || launch.disk?.state === 'installable';
  // 插件里管这件事的是一个官方模组，它没启用，背景也不会出来。清单还没读完时先不说。
  const lobbyMod = mods.items.find((item) => item.officialMod?.id === 'lobby-background');
  const modOff = mods.ready && lobbyMod !== undefined && !lobbyMod.enabled;

  const headline = !desktop
    ? zh ? '更换大厅背景要在星枢启动器里操作。' : 'Changing the lobby background needs the XingShu launcher.'
    : !installationId
      ? zh ? '先告诉星枢游戏装在哪，才能更换大厅背景。' : 'Tell XingShu where the game is before changing the lobby background.'
      : !state
        ? zh ? '正在读取游戏当前的背景…' : 'Reading the current background…'
        : current && launch.pluginIssue
          ? zh ? `你的大厅背景${launch.pluginIssue.effect}。` : `Your lobby background ${launch.pluginIssue.effect}.`
          : current && noPlugin
            ? zh ? '安装星枢插件后，你的大厅背景才会生效。' : 'Your lobby background takes effect once the XingShu plugin is installed.'
          : current && modOff
            ? zh ? '你的大厅背景暂时不会生效。' : 'Your lobby background will not show for now.'
          : current
            ? zh ? '大厅现在用的是你自己的背景。' : 'The lobby is using your own background.'
            : zh ? '大厅现在是游戏自带的背景。' : 'The lobby is using the game’s own background.';

  const facts = current
    ? `${current.fileName} · ${kindWord(current.kind, zh)[1]} · ${formatBytes(current.sizeBytes)}`
    : noPlugin || modOff
      ? zh
        ? '选择一张图片或一段视频，星枢会将其添加到游戏。'
        : 'Pick a picture or a video, and XingShu puts it into the game.'
      : zh
        ? '选择一张图片或一段视频，星枢会将其添加到游戏，回到大厅即可看到。'
        : 'Pick a picture or a video. XingShu puts it into the game and it shows the next time you are in the lobby.';

  const streamUrl =
    current && ready
      ? `http://lobby-media.localhost/${encodeURIComponent(installationId)}/${encodeURIComponent(current.fileName)}?v=${cfg?.updatedAt ?? 0}`
      : null;
  const previewStyle = {
    objectFit: fill === 'stretch' ? ('fill' as const) : fill,
    filter: `brightness(${Math.max(0.3, Math.min(1, cfg?.brightness ?? 1))})`,
  };

  return (
    <div className="xs-mods xs-look">
      <div className="xs-mods-main xs-look-main">
        <header className="xs-look-head">
          <h1 className="xs-h-page">{headline}</h1>
          {state && <p className="xs-muted xs-look-facts">{facts}</p>}
          {desktop && !installationId && (
            <div className="xs-chip-row">
              <button type="button" className="xs-btn xs-btn--primary" onClick={() => launch.setLocationOpen(true)}>
                {zh ? '选择游戏位置' : 'Pick the game folder'}
              </button>
            </div>
          )}
          {state && (
            <div className="xs-chip-row">
              <button type="button" className="xs-btn xs-btn--primary" disabled={busy} onClick={() => void importMedia('image')}>
                {zh ? '选择图片' : 'Pick a picture'}
              </button>
              <button type="button" className="xs-btn xs-btn--outline" disabled={busy} onClick={() => void importMedia('video')}>
                {zh ? '选择视频或动效包' : 'Pick a video or animation pack'}
              </button>
              {enabled && (
                <button type="button" className="xs-btn xs-btn--quiet" disabled={busy} onClick={() => save({ enabled: false })}>
                  {zh ? '恢复游戏自带背景' : 'Use the game’s own'}
                </button>
              )}
            </div>
          )}
          {notice && (
            <p className={notice.bad ? 'xs-set-line is-bad' : 'xs-set-line'} role={notice.bad ? 'alert' : 'status'}>
              {notice.text}
            </p>
          )}
          {state && noPlugin && (
            <p className="xs-note xs-look-note">
              {launch.pluginIssue
                ? zh
                  ? `大厅背景由星枢插件显示。${launch.pluginIssue.title}，这里的设置${launch.pluginIssue.effect}。`
                  : `The lobby background is drawn by the XingShu plugin. ${launch.pluginIssue.title}, so these settings ${launch.pluginIssue.effect}.`
                : modOff
                  ? zh
                    ? `大厅背景由星枢插件显示。当前尚未安装插件，安装插件并启用官方模组“${lobbyMod.name}”后才会生效。`
                    : `The lobby background is drawn by the XingShu plugin, which is not installed yet. The official mod “${lobbyMod.name}” has to be on as well.`
                  : zh ? '大厅背景由星枢插件显示。当前尚未安装插件，安装后才会生效。' : 'The lobby background is drawn by the XingShu plugin, which is not installed yet.'}{' '}
              <Link className="xs-look-note-link" to="/extensions/launcher">
                {launch.pluginIssue ? (zh ? '前往模组页查看' : 'See the Mods page') : zh ? '前往模组页安装' : 'Install it on the Mods page'}
              </Link>
            </p>
          )}
          {state && !noPlugin && modOff && (
            <p className="xs-note xs-look-note">
              {zh ? `大厅背景由官方模组“${lobbyMod.name}”显示，它尚未启用。` : `The lobby background is drawn by the official mod “${lobbyMod.name}”, which is off.`}{' '}
              <Link className="xs-look-note-link" to="/extensions/launcher">
                {zh ? '前往模组页启用' : 'Turn it on on the Mods page'}
              </Link>
            </p>
          )}
        </header>

        {state && (
          <section aria-labelledby="xs-look-media">
            <div className="xs-look-section-head">
              <h2 className="xs-h-section" id="xs-look-media">
                {zh ? `已添加的素材${state.files.length ? `（${state.files.length}）` : ''}` : `Your files${state.files.length ? ` (${state.files.length})` : ''}`}
              </h2>
              <button
                type="button"
                className="xs-link"
                onClick={() => void invoke('customize_open_lobby_bg_dir', { installationId }).catch(() => {})}
              >
                {zh ? '打开素材文件夹' : 'Open the folder'}
              </button>
            </div>
            {state.files.length === 0 ? (
              <p className="xs-muted xs-look-empty">
                {zh
                  ? '暂无素材。图片支持 PNG、JPG、WebP、BMP；视频支持 MP4、WebM、MOV，也可使用游戏的 .usm、.bundle 动效包。'
                  : 'Nothing here yet. Pictures: PNG, JPG, WebP, BMP. Videos: MP4, WebM, MOV, or the game’s own .usm and .bundle animation packs.'}
              </p>
            ) : (
              <ul className="xs-rows">
                {state.files.map((file) => {
                  const using = enabled && current !== null && sameName(current.fileName, file.fileName);
                  const [glyph, word] = kindWord(file.kind, zh);
                  const asking = confirmDelete === file.fileName;
                  return (
                    <li className="xs-row" key={file.fileName}>
                      <span className={`xs-tile${using ? ' xs-tile--on' : ''}`} aria-hidden="true">
                        {glyph}
                      </span>
                      <span className="xs-row-main">
                        <span className="xs-row-title xs-look-file">{file.fileName}</span>
                        <span className="xs-row-note">
                          {word} · {formatBytes(file.sizeBytes)}
                        </span>
                      </span>
                      <span className="xs-set-side">
                        {using ? (
                          <span className="xs-look-using">{zh ? '正在使用' : 'In use'}</span>
                        ) : (
                          <button
                            type="button"
                            className="xs-btn xs-btn--outline xs-btn--sm"
                            disabled={busy}
                            onClick={() => save({ enabled: true, selectedFile: file.fileName })}
                          >
                            {zh ? '设为背景' : 'Use this'}
                          </button>
                        )}
                        <button
                          type="button"
                          className="xs-btn xs-btn--quiet xs-btn--sm"
                          disabled={busy}
                          aria-label={zh ? `删除 ${file.fileName}` : `Delete ${file.fileName}`}
                          onClick={() => (asking ? removeMedia(file.fileName) : setConfirmDelete(file.fileName))}
                          onBlur={() => setConfirmDelete((name) => (name === file.fileName ? null : name))}
                        >
                          {asking ? (zh ? '再次点击，从游戏中删除' : 'Click again to delete') : zh ? '删除' : 'Delete'}
                        </button>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}

        {state && cfg && state.files.length > 0 && (
          <section aria-labelledby="xs-look-how">
            <h2 className="xs-h-section xs-page-section" id="xs-look-how">
              {zh ? '游戏内显示方式' : 'How it shows in the game'}
            </h2>
            <div className="xs-rows">
              <SettingRow title={zh ? '画面填充方式' : 'How the picture fits'} note={fillNotes[fill][zh ? 0 : 1]}>
                <Choice<FillMode>
                  label={zh ? '画面填充方式' : 'How the picture fits'}
                  value={fill}
                  disabled={busy}
                  onChange={(next) => save({ fillMode: next })}
                  options={[
                    ['cover', zh ? '铺满' : 'Fill'],
                    ['contain', zh ? '完整显示' : 'Fit'],
                    ['stretch', zh ? '拉伸' : 'Stretch'],
                  ]}
                />
              </SettingRow>
              <SettingRow title={zh ? '画面亮度' : 'Brightness'} note={zh ? '背景过亮、看不清按钮时可适当调暗。' : 'Turn it down when a bright background hides the buttons.'}>
                <Range
                  label={zh ? '画面亮度' : 'Brightness'}
                  value={Math.round(cfg.brightness * 100)}
                  min={30}
                  max={100}
                  disabled={busy}
                  onCommit={(next) => save({ brightness: next / 100 })}
                />
              </SettingRow>
              <SwitchRow
                title={zh ? '选角、房间、商店也使用此背景' : 'Use it in character select, rooms and the shop too'}
                checked={cfg.syncSubPanels}
                disabled={busy}
                onChange={(next) => save({ syncSubPanels: next })}
              />
              <SwitchRow
                title={zh ? '播放视频自带的声音' : 'Play the video’s own sound'}
                note={zh ? '仅对视频有效。关闭时视频静音播放。' : 'Videos only. When off, the video plays muted.'}
                checked={!cfg.muted}
                disabled={busy}
                onChange={(next) => save({ muted: !next })}
              />
              {!cfg.muted && (
                <SettingRow title={zh ? '视频音量' : 'Video volume'}>
                  <Range
                    label={zh ? '视频音量' : 'Video volume'}
                    value={Math.round(cfg.volume * 100)}
                    min={0}
                    max={100}
                    disabled={busy}
                    onCommit={(next) => save({ volume: next / 100 })}
                  />
                </SettingRow>
              )}
              <SwitchRow
                title={zh ? '关闭游戏原有的大厅音乐' : 'Mute the game’s own lobby music'}
                note={zh ? '仅在大厅中关闭，进入对局后自动恢复。' : 'Only in the lobby; it comes back when a match starts.'}
                checked={cfg.muteVanillaBgm}
                disabled={busy}
                onChange={(next) => save({ muteVanillaBgm: next })}
              />
            </div>
          </section>
        )}

        <p className="xs-muted xs-small xs-look-foot">
          {zh ? '卡面、语音和角色皮肤属于模组，' : 'Card art, voices and skins are mods: '}
          <Link className="xs-look-foot-link" to="/extensions/launcher">
            {zh ? '可在模组页安装和启用' : 'install and toggle them on the Mods page'}
          </Link>
          {zh ? '。如需更换星枢自身的背景，' : '. For XingShu’s own background, '}
          <Link className="xs-look-foot-link" to="/settings">
            {zh ? '请前往设置' : 'go to Settings'}
          </Link>
          {zh ? '。' : '.'}
        </p>
      </div>

      <aside className="xs-card xs-mod-detail xs-look-side" aria-label={zh ? '背景预览' : 'Background preview'}>
        <div className="xs-look-preview">
          {current && current.kind === 'image' && (current.previewDataUrl || streamUrl) ? (
            <img src={current.previewDataUrl || streamUrl || ''} alt="" style={previewStyle} />
          ) : current && current.kind === 'video' && streamUrl ? (
            <video key={streamUrl} src={streamUrl} autoPlay loop muted playsInline style={previewStyle} />
          ) : (
            <span className="xs-serif xs-look-preview-word">{current ? kindWord(current.kind, zh)[0] : zh ? '原' : 'A'}</span>
          )}
        </div>
        <div className="xs-mod-body">
          <div className="xs-mod-heading">
            <h2>{current ? (zh ? '预览' : 'Preview') : zh ? '游戏自带的背景' : 'The game’s own background'}</h2>
            <span className="xs-muted xs-small xs-look-file">
              {current
                ? current.fileName
                : zh ? '尚未更换。更换后可在此查看大致效果。' : 'Not changed yet. A rough preview shows here once you do.'}
            </span>
          </div>
          {current && (
            <p className="xs-mod-desc">
              {current.kind !== 'image' && current.kind !== 'video'
                ? noPlugin
                  ? zh ? '动效包无法在此预览。' : 'Animation packs cannot be previewed here.'
                  : zh ? '动效包无法在此预览，进入游戏大厅即可看到。' : 'Animation packs cannot be previewed here; open the game lobby to see it.'
                : zh ? '这里按 16:9 大致示意，实际效果以游戏内为准。' : 'A rough 16:9 preview; the game is the final word.'}
            </p>
          )}
          {!noPlugin && (
            <p className="xs-mod-desc xs-mod-hint">
              {zh
                ? '游戏运行时也可更换图片，回到大厅后生效。'
                : 'Pictures can be swapped while the game is running; they apply when you return to the lobby.'}
            </p>
          )}
        </div>
      </aside>
    </div>
  );
}
