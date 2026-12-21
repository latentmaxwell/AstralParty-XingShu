import { useCallback, useEffect, useState } from 'react';

export type Note = { text: string; tone: 'ok' | 'error' | 'info' };

/** 点第一下变成“再点一次”，几秒不点就恢复。给解绑、删除这类不好反悔的动作用。 */
export function ConfirmButton({ label, confirmLabel, onConfirm, disabled }: { label: string; confirmLabel: string; onConfirm: () => void; disabled?: boolean }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const timer = window.setTimeout(() => setArmed(false), 4000);
    return () => window.clearTimeout(timer);
  }, [armed]);
  return (
    <button
      type="button"
      className="xs-btn xs-btn--outline xs-btn--sm"
      disabled={disabled}
      onClick={() => {
        if (!armed) {
          setArmed(true);
          return;
        }
        setArmed(false);
        onConfirm();
      }}
    >
      {armed ? confirmLabel : label}
    </button>
  );
}

/** 一节里的操作共用一个“正在忙”和一句结果。出错时原样显示服务器说的话。 */
export function useTask() {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note | null>(null);
  const run = useCallback(async (action: () => Promise<unknown>, done: string): Promise<boolean> => {
    setBusy(true);
    setNote(null);
    try {
      await action();
      setNote({ text: done, tone: 'ok' });
      return true;
    } catch (reason) {
      setNote({ text: reason instanceof Error ? reason.message : String(reason), tone: 'error' });
      return false;
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, note, run, setNote };
}

export function NoteLine({ note }: { note: Note | null }) {
  if (!note) return null;
  return (
    <p className="xs-acct-notice" data-tone={note.tone} role={note.tone === 'error' ? 'alert' : 'status'}>
      {note.text}
    </p>
  );
}
