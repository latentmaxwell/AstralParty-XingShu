import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';

/**
 * 设置类页面共用的几种行：带开关的一行、几选一、滑块。
 * 都是列表行，行与行之间一条细线。
 */

export function SettingRow({
  title,
  note,
  children,
  stack = false,
}: {
  title: ReactNode;
  note?: ReactNode;
  children?: ReactNode;
  /** 右边的东西太宽时，放到说明下面一行。 */
  stack?: boolean;
}) {
  return (
    <div className={`xs-row xs-set-row${stack ? ' is-stack' : ''}`}>
      <div className="xs-row-main">
        <span className="xs-row-title">{title}</span>
        {note && <span className="xs-row-note">{note}</span>}
      </div>
      {children && <div className="xs-set-side">{children}</div>}
    </div>
  );
}

export function SwitchRow({
  title,
  note,
  checked,
  disabled,
  onChange,
}: {
  title: string;
  note?: ReactNode;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <SettingRow title={title} note={note}>
      <button
        type="button"
        className="xs-switch"
        role="switch"
        aria-checked={checked}
        aria-label={title}
        disabled={disabled}
        onClick={() => onChange(!checked)}
      >
        <span className="xs-switch-track" />
      </button>
    </SettingRow>
  );
}

export function Choice<T extends string>({
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<[T, string]>;
  disabled?: boolean;
  onChange: (next: T) => void;
}) {
  return (
    <div className="xs-chip-row" role="group" aria-label={label}>
      {options.map(([id, text]) => (
        <button
          key={id}
          type="button"
          className="xs-btn xs-btn--outline xs-btn--sm"
          aria-pressed={value === id}
          disabled={disabled}
          onClick={() => {
            if (value !== id) onChange(id);
          }}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

/** 拖动时只改显示的数字，松手才保存，不会拖一下存几十次。 */
export function Range({
  label,
  value,
  min,
  max,
  unit = '%',
  disabled,
  live = false,
  onCommit,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  unit?: string;
  disabled?: boolean;
  /** 改动只影响本机界面、很便宜时，拖动过程中就生效。 */
  live?: boolean;
  onCommit: (next: number) => void;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const commit = () => {
    if (draft !== value) onCommit(draft);
  };
  return (
    <span className="xs-range">
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        value={draft}
        disabled={disabled}
        style={{ '--xs-range-fill': `calc(9px + (100% - 18px) * ${max > min ? (draft - min) / (max - min) : 0})` } as CSSProperties}
        onChange={(event) => {
          const next = Number(event.target.value);
          setDraft(next);
          if (live) onCommit(next);
        }}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
      />
      <span className="xs-range-value">
        {draft}
        {unit}
      </span>
    </span>
  );
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
