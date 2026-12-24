import { Fragment, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import { EntryGlyph, Mark, ModGlyph } from './Glyph';
import { useLaunch } from './launchController';
import { fromTodos, ModsNotices } from './ModActions';
import { modGroups, nameParts, shortBrief } from './modCopy';
import { DriftLine, PRESETS_PATH, PresetChips } from './ModPresets';
import { useModsHold } from './ModRows';
import { applyingText, useMods, type ModItem } from './modsController';

/**
 * 主页的模组棋盘：一格一个模组，亮着的是启用的，点一下启用或停用。
 *
 * - 只画“现在的开关”这一套状态，不画方案里记的样子。切换方案时，格子跟着一个一个翻过去。
 * - 每个模组的位置按分类固定，不随启用、停用变，用熟了不用找。
 * - 下面那一行高度固定：指到哪一格，就说那个模组是做什么的；平时说怎么用，或者上一次切换方案的结果。
 *   棋盘上下都不会因为点了什么而移位，连着点不会点错格子。
 */
export function ModBoard() {
  const mods = useMods();
  const launch = useLaunch();
  const { zh } = mods;
  // 正在启动时，后端已经会说“游戏在运行”，这时按“正在启动”算。
  const running = launch.action === 'running' && !launch.busy;
  const noGame = !launch.installationId && !launch.target.busy;

  const cells = useMemo(() => {
    const order = modGroups(zh).map((group) => group.id);
    return order.flatMap((id) => mods.mine.filter((item) => item.group === id));
  }, [mods.mine, zh]);
  // 八列，和棋盘一样。模组多到放不下时再加一两列，不让棋盘长到窗口外面去。
  const squares = cells.length + 1;
  const columns = squares > 54 ? 10 : squares > 40 ? 9 : 8;
  const rows = Math.ceil(squares / columns);
  const blanks = rows * columns - squares;

  const [pointed, setPointed] = useState('');
  /** 整块棋盘只占一个 Tab 位，里面用方向键走。记着上次停在哪一格。 */
  const [stop, setStop] = useState(0);
  /** 切到别的窗口去了，焦点其实还在那一格上。 */
  const away = useRef(false);
  const grid = useRef<HTMLDivElement>(null);
  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: columns, ArrowUp: -columns }[event.key];
    const last = squares - 1;
    const at = Math.min(stop, last);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? last : step === undefined ? -1 : at + step;
    if (step === undefined && next < 0) return;
    event.preventDefault();
    if (next < 0 || next > last) return;
    setStop(next);
    grid.current?.querySelectorAll<HTMLElement>('.xs-cell:not(.is-blank)')[next]?.focus();
  };

  // 别的操作（安装、应用方案、启动）正在进行时先不收；正在切的只是开关时照样能点，会排队。
  const { held } = useModsHold();
  const waits = (item: ModItem) => item.enabled && item.viaPlugin && launch.waitsForPlugin;
  // 刚点的那一格没切成：指针还停在上面，这时要说原因，不说它是做什么的。
  const failed = mods.notice?.kind === 'error' ? mods.notice.about?.key : '';
  const shown = pointed && pointed !== failed ? cells.find((item) => item.key === pointed) : undefined;

  return (
    <section className="xs-board" aria-label={zh ? '模组' : 'Mods'} style={{ '--cols': columns, '--rows': rows } as CSSProperties}>
      <header className="xs-board-head">
        {mods.presets.length > 0 ? (
          <>
            <h2 className="xs-h-section">
              <Link to={PRESETS_PATH} className="xs-board-title" aria-label={zh ? '管理模组方案' : 'Manage mod presets'} title={zh ? '管理方案' : 'Manage'}>
                {zh ? '模组方案' : 'Mod presets'}
                <Mark name="go" />
              </Link>
            </h2>
            <div className="xs-board-presets">
              <PresetChips disabled={launch.busy || running} />
            </div>
          </>
        ) : noGame ? (
          // 还没选游戏位置，说方案太早。
          <h2 className="xs-h-section">{zh ? '模组' : 'Mods'}</h2>
        ) : (
          <>
            <h2 className="xs-h-section">{zh ? '模组方案' : 'Mod presets'}</h2>
            <span className="xs-muted xs-board-lead">
              {zh ? '将当前的模组开关保存为方案，之后可一键切换。' : 'Save the current switches as a preset and switch back to it in one click.'}
            </span>
            <Link to={PRESETS_PATH} className="xs-btn xs-btn--outline xs-btn--sm">
              {zh ? '新建方案' : 'Create a preset'}
            </Link>
          </>
        )}
      </header>

      <div
        className="xs-board-grid"
        role="group"
        aria-label={zh ? '模组开关，用方向键移动，用空格键启用或停用' : 'Mod switches. Arrow keys move, Space toggles'}
        ref={grid}
        onKeyDown={move}
        onPointerLeave={() => setPointed('')}
        onBlur={(event) => {
          away.current = document.activeElement === event.target;
          if (!away.current) setPointed('');
        }}
      >
        {cells.map((item, index) => (
          <button
            key={item.key}
            type="button"
            role="switch"
            className="xs-cell"
            aria-checked={item.enabled}
            aria-label={item.name}
            aria-description={shortBrief(item, zh)}
            aria-disabled={held || !item.canSwitch || undefined}
            data-waits={waits(item) || undefined}
            tabIndex={index === Math.min(stop, squares - 1) ? 0 : -1}
            onPointerEnter={() => setPointed(item.key)}
            onFocus={(event) => {
              setStop(index);
              // 不是从别的按钮走过来的：“撤销”“保存修改”做完消失以后交过来的，下面那一行先留给结果；
              // 切到别的窗口又回来的，原来说什么还说什么，不然直接点着“保存修改”回来，它会当场被盖住，这一下点空。
              const told = away.current || mods.applying || (mods.notice && !mods.notice.quiet);
              away.current = false;
              if (event.relatedTarget || (!told && event.currentTarget.matches(':focus-visible'))) setPointed(item.key);
            }}
            onClick={() => {
              if (!held && item.canSwitch) void mods.toggle(item);
            }}
          >
            {(item.hasUpdate || item.adaptation) && <span className="xs-preset-mark" aria-hidden="true" />}
            <ModGlyph id={item.id} name={item.name} />
            <CellName item={item} />
          </button>
        ))}
        <Link
          to="/extensions/launcher?view=workshop"
          className="xs-cell xs-cell--add"
          tabIndex={stop >= squares - 1 ? 0 : -1}
          onPointerEnter={() => setPointed('')}
          onFocus={() => {
            setStop(squares - 1);
            setPointed('');
          }}
        >
          <EntryGlyph name="more" />
          <span className="xs-cell-name">
            <span>{zh ? '浏览工坊' : 'Get more'}</span>
          </span>
        </Link>
        {Array.from({ length: blanks }, (_, index) => (
          <span key={index} className="xs-cell is-blank" aria-hidden="true" />
        ))}
      </div>

      <div className="xs-board-line">
        {shown ? (
          <p className="xs-board-about">
            <strong>{shown.name}</strong>
            <span className="xs-board-state">{stateWords(shown)}</span>
            <span className="xs-board-brief">{shown.adaptation || shortBrief(shown, zh)}</span>
          </p>
        ) : null}
        <div className="xs-board-rest" data-under={Boolean(shown) || undefined} aria-live="polite">
          {restLine()}
        </div>
      </div>
    </section>
  );

  /** 这一格现在怎样，点了会怎样。 */
  function stateWords(item: ModItem): string {
    const now = !item.enabled
      ? zh ? '已停用' : 'Off'
      : waits(item)
        ? zh ? '已启用，安装星枢插件后生效' : 'On, takes effect once the plugin is installed'
        : zh ? '已启用' : 'On';
    if (running) return zh ? `${now}，退出游戏后才能更改` : `${now}. Quit the game to change it`;
    if (item.hasUpdate) return zh ? `${now}，有新版本 ${item.version}` : `${now}. ${item.version} is out`;
    if (held || !item.canSwitch || waits(item)) return now;
    return zh ? `${now}，点击${item.enabled ? '停用' : '启用'}` : `${now}. Click to turn ${item.enabled ? 'off' : 'on'}`;
  }

  /** 没有指着哪一格时说的话。 */
  function restLine() {
    // 从左边点的（星枢插件、更新模组），进度和结果显示在那件事的下面，不在这里重复。
    const elsewhere = fromTodos(mods);
    // 启动栏也写着这一句，读屏软件听那边的就够了。
    if (mods.applying) {
      return (
        <p className="xs-muted" aria-hidden="true">
          {applyingText(mods.applying, zh)}
        </p>
      );
    }
    const unsaved = mods.presetDrift.length > 0 && !running && !launch.busy;
    // 撤销以后又回到“有修改尚未保存”：这一行直接给“保存修改”和“撤销修改”，“已恢复”那句只念给读屏软件听。
    const restored = unsaved && mods.notice?.kind === 'ok';
    if (!elsewhere && (mods.progress || (mods.notice && !mods.notice.quiet && !restored))) return <ModsNotices brief />;
    if (unsaved) {
      return (
        <>
          <DriftLine />
          {!elsewhere && <ModsNotices brief quiet />}
        </>
      );
    }
    const text = noGame
      ? zh ? '选择游戏位置后，即可在这里启用或停用模组。' : 'Pick the game folder to turn mods on or off here.'
      : running
        ? zh ? '游戏正在运行，退出游戏后才能更改模组开关。' : 'The game is running. Quit it to change these switches.'
        : launch.busy
          ? zh ? '正在启动游戏，暂时不能更改模组开关。' : 'The game is starting. These switches are on hold.'
          : !mods.ready
            ? zh ? '正在读取模组清单…' : 'Reading your mods…'
            : launch.waitsForPlugin
              ? zh ? '白字的格子是已启用的模组，点击即可启用或停用。' : 'Squares with white text are the mods that are on. Click one to switch it.'
              : zh ? '亮起的是已启用的模组。点击即可启用或停用，下次启动游戏时生效。' : 'Lit squares are the mods that are on. Click one to switch it from the next launch.';
    return (
      <>
        <p className="xs-muted">{text}</p>
        {!elsewhere && <ModsNotices />}
      </>
    );
  }
}

function CellName({ item }: { item: ModItem }) {
  const parts = nameParts(item);
  return (
    <span className="xs-cell-name" data-parts={parts.length > 1 || undefined}>
      <span>
        {parts.map((part, index) => (
          <Fragment key={part}>
            {index > 0 && <wbr />}
            {part}
          </Fragment>
        ))}
      </span>
    </span>
  );
}
