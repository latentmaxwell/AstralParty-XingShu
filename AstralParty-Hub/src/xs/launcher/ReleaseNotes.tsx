import { Fragment, useMemo, type ReactNode } from 'react';

/**
 * 更新日志的排版。日志是作者用 Markdown 写的一段文字，原样显示全是 #、**、` 这些符号，读着累。
 * 这里只认日志里用得到的几样：标题、列表、加粗、行内代码、代码块。
 * 不认 HTML，所有内容都当普通文字放进页面，日志里写什么都不会变成能执行的东西。
 */

type Inline = { kind: 'text' | 'strong' | 'code'; text: string };

interface Item {
  title: Inline[] | null;
  body: Inline[];
  children: Inline[][];
}

type Block =
  | { kind: 'heading'; level: number; text: Inline[] }
  | { kind: 'list'; items: Item[] }
  | { kind: 'para'; text: Inline[] }
  | { kind: 'code'; text: string };

/** 把一行里的 **加粗**、`代码`、[文字](链接) 拆开；链接只留文字。 */
function inline(source: string): Inline[] {
  const text = source.replace(/\[([^\]]+)\]\((?:[^)]+)\)/g, '$1');
  const out: Inline[] = [];
  const pattern = /\*\*([^*]+)\*\*|`([^`]+)`/g;
  let last = 0;
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    if (match.index > last) out.push({ kind: 'text', text: text.slice(last, match.index) });
    if (match[1] != null) out.push({ kind: 'strong', text: match[1] });
    else out.push({ kind: 'code', text: match[2] });
    last = match.index + match[0].length;
  }
  if (last < text.length) out.push({ kind: 'text', text: text.slice(last) });
  return out;
}

/** “**小标题**：正文”这种条目，把小标题单独拿出来放一行。 */
function splitTitle(parts: Inline[]): { title: Inline[] | null; body: Inline[] } {
  if (parts[0]?.kind !== 'strong' || parts.length < 2) return { title: null, body: parts };
  const next = parts[1];
  if (next.kind !== 'text') return { title: null, body: parts };
  const rest = next.text.replace(/^\s*[：:。.\-—]?\s*/, '');
  const body = rest ? [{ ...next, text: rest }, ...parts.slice(2)] : parts.slice(2);
  if (body.length === 0) return { title: null, body: parts };
  return { title: [{ kind: 'text', text: parts[0].text.replace(/[：:]\s*$/, '') }], body };
}

const LIST_LINE = /^(\s*)(?:[-*+]|\d+[.)、])\s+(.*)$/;

export function parseNotes(source: string): Block[] {
  const blocks: Block[] = [];
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  let para: string[] = [];
  let list: Item[] | null = null;
  let fence: string[] | null = null;

  const endPara = () => {
    if (para.length) blocks.push({ kind: 'para', text: inline(para.join('\n')) });
    para = [];
  };
  const endList = () => {
    if (list?.length) blocks.push({ kind: 'list', items: list });
    list = null;
  };

  for (const raw of lines) {
    if (fence) {
      if (raw.trim().startsWith('```')) {
        blocks.push({ kind: 'code', text: fence.join('\n') });
        fence = null;
      } else fence.push(raw);
      continue;
    }
    const line = raw.trimEnd();
    if (line.trim().startsWith('```')) {
      endPara();
      endList();
      fence = [];
      continue;
    }
    if (!line.trim()) {
      endPara();
      continue;
    }
    if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
      endPara();
      endList();
      continue;
    }
    const heading = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*$/.exec(line);
    if (heading) {
      endPara();
      endList();
      blocks.push({ kind: 'heading', level: heading[1].length, text: inline(heading[2]) });
      continue;
    }
    const item = LIST_LINE.exec(line);
    if (item) {
      endPara();
      const parts = inline(item[2]);
      if (item[1].length >= 2 && list?.length) list[list.length - 1].children.push(parts);
      else {
        list ??= [];
        list.push({ ...splitTitle(parts), children: [] });
      }
      continue;
    }
    // 缩进的续行接在上一条后面
    if (list?.length && /^\s{2,}\S/.test(raw) && para.length === 0) {
      const lastItem = list[list.length - 1];
      lastItem.body = [...lastItem.body, { kind: 'text', text: ' ' }, ...inline(line.trim())];
      continue;
    }
    endList();
    para.push(line.trim());
  }
  if (fence) blocks.push({ kind: 'code', text: fence.join('\n') });
  endPara();
  endList();
  return blocks;
}

function Text({ parts }: { parts: Inline[] }) {
  return (
    <>
      {parts.map((part, index) =>
        part.kind === 'strong' ? <strong key={index}>{part.text}</strong> : part.kind === 'code' ? <code key={index}>{part.text}</code> : <Fragment key={index}>{part.text}</Fragment>,
      )}
    </>
  );
}

/**
 * 日志开头那几行（大标题、发布日期、适配的游戏版本）不是“改了什么”，
 * 大标题弹窗上已经有了，其余的收成一行小字放在最后。
 */
function splitLead(blocks: Block[]): { lead: Inline[][]; rest: Block[] } {
  const lead: Inline[][] = [];
  let index = 0;
  if (blocks[0]?.kind === 'heading' && blocks[0].level === 1) index = 1;
  while (index < blocks.length && blocks[index].kind === 'para' && blocks.slice(index + 1).some((block) => block.kind === 'heading')) {
    lead.push((blocks[index] as { text: Inline[] }).text);
    index += 1;
  }
  return { lead, rest: blocks.slice(index) };
}

/** 内部用的发布序号对玩家没有意义，不显示。 */
const hideSequence = (parts: Inline[]): Inline[] => {
  const merged: Inline[] = [];
  for (const part of parts) {
    if (part.kind === 'code' && /^sequence\s*=/.test(part.text)) continue;
    const last = merged[merged.length - 1];
    if (part.kind === 'text' && last?.kind === 'text') last.text += part.text;
    else merged.push({ ...part });
  }
  // 序号拿掉以后会剩一对空括号，一起拿掉
  return merged.map((part) => (part.kind === 'text' ? { ...part, text: part.text.replace(/[（(]\s*[）)]/g, '') } : part));
};

export function ReleaseNotes({ notes, fallback, zh }: { notes: string | null | undefined; fallback: string; zh: boolean }) {
  const { lead, rest } = useMemo(() => splitLead(parseNotes(notes?.trim() ?? '')), [notes]);
  if (rest.length === 0 && lead.length === 0) return <p className="xs-notes-plain">{fallback}</p>;

  const out: ReactNode[] = [];
  rest.forEach((block, index) => {
    if (block.kind === 'heading') {
      out.push(
        block.level <= 2 ? (
          <h3 key={index} className="xs-notes-h">
            <Text parts={block.text} />
          </h3>
        ) : (
          <h4 key={index} className="xs-notes-h xs-notes-h--sub">
            <Text parts={block.text} />
          </h4>
        ),
      );
    } else if (block.kind === 'list') {
      out.push(
        <ul key={index} className="xs-notes-list">
          {block.items.map((item, itemIndex) => (
            <li key={itemIndex}>
              {item.title && (
                <strong className="xs-notes-item-title">
                  <Text parts={item.title} />
                </strong>
              )}
              <span className={item.title ? 'xs-notes-item-body' : 'xs-notes-item-body xs-notes-item-body--solo'}>
                <Text parts={item.body} />
              </span>
              {item.children.length > 0 && (
                <ul className="xs-notes-sub">
                  {item.children.map((child, childIndex) => (
                    <li key={childIndex}>
                      <Text parts={child} />
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>,
      );
    } else if (block.kind === 'code') {
      out.push(
        <pre key={index} className="xs-notes-code">
          {block.text}
        </pre>,
      );
    } else {
      out.push(
        <p key={index} className="xs-notes-plain">
          <Text parts={block.text} />
        </p>,
      );
    }
  });

  return (
    <>
      {out}
      {lead.length > 0 && (
        <p className="xs-notes-lead" aria-label={zh ? '此版本的发布信息' : 'Release details'}>
          {lead.map((parts, index) => (
            <span key={index}>
              <Text parts={hideSequence(parts)} />
            </span>
          ))}
        </p>
      )}
    </>
  );
}
