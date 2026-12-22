import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ReplayAnalysisReport, ReplayChipInfo, ReplayPlayerReport } from '../../../../shared/webCloudClient';
import { replayChipIcons } from '../../../../pages/player/replay/replayChipIcons';
import { clearsSavedReplay, type ReplayHistoryRecord } from '../../../../pages/player/replay/replayHistory';
import { heroDisplayName, playerSeatColor } from '../../../../pages/player/replay/replayShared';
import { GameArt } from '../codex/art';
import type { ReplayFocus } from './focus';

/**
 * 回放分析各个视图共用的小部件。
 * 算数和判断都在 pages/player/replay 下面的那些 .ts 里，这里只管怎么摆。
 */

export type Report = ReplayAnalysisReport;
export type Player = ReplayPlayerReport;
export type ReplayView = 'overview' | 'economy' | 'board' | 'chips' | 'export';
/** 跳到“一步一步看”：落在哪一步，以及带过去的那一段（没有就看整局）。 */
export type Jump = (stepIndex: number, focus?: ReplayFocus | null) => void;

/** 席位颜色的小方块。四个席位各一种颜色，图表和列表里都用它认人。 */
export function SeatDot({ color }: { color: string }) {
  return <i className="xs-replay-dot" style={{ background: color }} aria-hidden="true" />;
}

/** “P1 角色名”，前面带席位颜色。 */
export function Who({ player, fallbackSlot }: { player: Player; fallbackSlot?: number }) {
  return (
    <span className="xs-replay-who">
      <SeatDot color={playerSeatColor(player, fallbackSlot)} />
      <b>{player.label}</b> {heroDisplayName(player)}
    </span>
  );
}

/** 跳到逐步回看里的某一步。 */
export function JumpButton({ precise, onClick, title }: { precise: boolean; onClick: () => void; title?: string }) {
  return (
    <button type="button" className="xs-btn xs-btn--outline xs-btn--sm" title={title} onClick={onClick}>
      {precise ? '回看这一步' : '回看本轮'}
    </button>
  );
}

/** 复制链接。剪贴板用不了时给一个能手动复制的框。 */
export function CopyLink({ url, label, context, onCopy }: { url: string; label: string; context: string; onCopy?: () => void }) {
  const [feedback, setFeedback] = useState<{ url: string; status: 'copied' | 'manual' }>();
  const status = feedback?.url === url ? feedback.status : 'idle';
  const revision = useRef(0);
  useEffect(
    () => () => {
      revision.current++;
    },
    [url],
  );
  useEffect(() => {
    if (!feedback) return;
    if (feedback.url !== url) {
      setFeedback(undefined);
      return;
    }
    if (feedback.status !== 'copied') return;
    const timeout = window.setTimeout(() => setFeedback(undefined), 1800);
    return () => window.clearTimeout(timeout);
  }, [feedback, url]);

  async function copy() {
    const attempt = ++revision.current;
    onCopy?.();
    try {
      await navigator.clipboard.writeText(url);
      if (attempt === revision.current) setFeedback({ url, status: 'copied' });
    } catch {
      if (attempt === revision.current) setFeedback({ url, status: 'manual' });
    }
  }

  return (
    <span className="xs-replay-copy">
      <button
        type="button"
        className="xs-btn xs-btn--outline xs-btn--sm"
        onClick={copy}
        aria-label={`${context}，${label}`}
        title="链接中包含对局编号，获得链接的人可查看整局公开回放"
      >
        <span role="status">{status === 'copied' ? '已复制' : label}</span>
      </button>
      {status === 'manual' && (
        <input
          className="xs-input"
          readOnly
          aria-label="请手动复制回放链接"
          value={url}
          onFocus={(event) => event.currentTarget.select()}
          onClick={(event) => event.currentTarget.select()}
          autoFocus
        />
      )}
    </span>
  );
}

/** 一局的备注。清空备注可能把这条记录一起移除，所以那一步要再点一次确认。 */
export function NoteInput({
  item,
  recent,
  current,
  save,
}: {
  item: ReplayHistoryRecord;
  recent: boolean;
  current?: boolean;
  save: (key: string, value: string, original: string) => boolean;
}) {
  const [draft, setDraft] = useState<{ value: string; original: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const removesRecord = draft && clearsSavedReplay(item, recent, draft.value);
  const cancel = () => {
    setDraft(null);
    setFailed(false);
  };
  const commit = () => {
    if (!draft || draft.original === draft.value || save(item.key, draft.value, draft.original)) cancel();
    else setFailed(true);
  };

  return (
    <span className="xs-replay-note">
      <input
        type="text"
        className="xs-input"
        placeholder={current ? '为本局添加备注…' : '添加备注…'}
        aria-label={`对局 ${item.replayId} 的备注`}
        value={draft?.value ?? item.note}
        maxLength={200}
        onChange={(event) => {
          setDraft({ value: event.target.value, original: draft?.original ?? item.note });
          setFailed(false);
        }}
        onBlur={() => {
          if (!removesRecord) commit();
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === 'Enter' && !removesRecord) event.currentTarget.blur();
          if (event.key === 'Escape') cancel();
        }}
      />
      {removesRecord && (
        <>
          <span className="xs-small" role="status">
            这一局已不在最近记录中，清空备注会同时删除这条记录。
          </span>
          <button type="button" className="xs-btn xs-btn--outline xs-btn--sm" onClick={commit}>
            清空并删除
          </button>
          <button type="button" className="xs-btn xs-btn--quiet xs-btn--sm" onClick={cancel}>
            取消
          </button>
        </>
      )}
      {failed && (
        <span className="xs-small" role="alert">
          备注保存失败。
          <button type="button" className="xs-inline-link" onClick={cancel}>
            恢复为已保存的备注
          </button>
        </span>
      )}
    </span>
  );
}

/** 结算时手里的筹码：一排图标，点一个看说明。 */
export function HeldChips({ relics, seat }: { relics: ReplayChipInfo[]; seat: string }) {
  const chips = useMemo(() => replayChipIcons(relics), [relics]);
  const [selected, setSelected] = useState<string>();
  const detailsId = useId();
  if (!chips.length) return null;
  const active = chips.find((chip) => chip.key === selected);
  return (
    <div className="xs-replay-held" role="group" aria-label={`${seat} 结算时的筹码，共 ${chips.length} 枚`}>
      <span className="xs-muted xs-small">结算时的筹码 {chips.length} 枚</span>
      <div className="xs-replay-held-icons">
        {chips.map((chip) => (
          <button
            type="button"
            className="xs-replay-chip"
            data-tone={chip.tone}
            key={chip.key}
            aria-label={chip.label}
            title={[chip.label, chip.text].filter(Boolean).join('\n')}
            aria-expanded={chip === active}
            aria-controls={detailsId}
            onClick={() => setSelected(chip === active ? undefined : chip.key)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') setSelected(undefined);
            }}
          >
            <GameArt asset={chip.asset} name={chip.name} />
          </button>
        ))}
      </div>
      <div id={detailsId} role="status">
        {active && (
          <p className="xs-replay-held-detail xs-small">
            <b>{active.label}</b>
            {active.text && <span className="xs-muted">{active.text}</span>}
          </p>
        )}
      </div>
    </div>
  );
}

/** 点表头排序用的那点状态。 */
export function useSort<K extends string>(initial: K) {
  const [key, setKey] = useState<K>(initial);
  const [dir, setDir] = useState<'asc' | 'desc'>('asc');
  const toggle = (next: K) => {
    if (key === next) setDir((current) => (current === 'desc' ? 'asc' : 'desc'));
    else {
      setKey(next);
      setDir(next === initial ? 'asc' : 'desc');
    }
  };
  return { key, dir, toggle };
}

/** 能点着排序的表头。 */
export function SortHead<K extends string>({
  id,
  sort,
  children,
  num = true,
}: {
  id: K;
  sort: { key: K; dir: 'asc' | 'desc'; toggle: (key: K) => void };
  children: React.ReactNode;
  num?: boolean;
}) {
  const active = sort.key === id;
  return (
    <th className={num ? 'is-num' : undefined} aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className="xs-replay-sort" data-on={active} onClick={() => sort.toggle(id)}>
        {children}
        <span aria-hidden="true">{active ? (sort.dir === 'desc' ? '↓' : '↑') : '·'}</span>
      </button>
    </th>
  );
}
