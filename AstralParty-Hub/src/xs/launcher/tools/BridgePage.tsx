import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '../../../i18n';
import { api } from '../../../shared/api/tauri';
import { isTauriRuntime } from '../../../shared/runtime';
import type { BridgeConnectionState, BridgeLogEntry } from '../../../shared/types';
import { SwitchRow } from '../controls';
import './tools.css';

const errorText = (error: unknown) =>
  typeof error === 'string' ? error : error && typeof error === 'object' && 'message' in error ? String(error.message) : JSON.stringify(error);

function clock(timestamp: number | undefined): string {
  if (!timestamp) return '';
  const date = new Date(timestamp);
  return `${date.toTimeString().split(' ')[0]}.${String(date.getMilliseconds()).padStart(3, '0')}`;
}

function ago(timestamp: number | undefined, zh: boolean): string {
  if (!timestamp) return '';
  const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (seconds < 5) return zh ? '刚刚' : 'just now';
  if (seconds < 60) return zh ? `${seconds} 秒前` : `${seconds}s ago`;
  return zh ? `${Math.floor(seconds / 60)} 分钟前` : `${Math.floor(seconds / 60)}m ago`;
}

function pretty(raw: string): string {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

const DIRECTION: Record<BridgeLogEntry['direction'], [string, string]> = {
  IN: ['游戏发来', 'From game'],
  OUT: ['发给游戏', 'To game'],
  SYS: ['连接', 'Link'],
};

/**
 * 星枢网桥：启动器和游戏里的星枢插件之间那条本机连接。
 * 玩家来这里只想知道“连上没有”；排查问题的人还要看收发了什么、发一条测试消息。
 */
export function BridgePage() {
  const zh = useTranslation().locale === 'zh-CN';
  const desktop = isTauriRuntime();
  const [status, setStatus] = useState<BridgeConnectionState | null>(null);
  const [live, setLive] = useState(true);
  const [copied, setCopied] = useState(false);
  const [message, setMessage] = useState(zh ? '来自星枢启动器的测试消息' : 'Test message from the XingShu launcher');
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<{
    text: string;
    bad: boolean;
  } | null>(null);
  const [open, setOpen] = useState('');
  const [armed, setArmed] = useState(false);

  const load = useCallback(() => api.getBridgeStatus().then(setStatus), []);

  useEffect(() => {
    void load();
    if (!live) return;
    const timer = window.setInterval(() => void load(), 1500);
    return () => window.clearInterval(timer);
  }, [live, load]);

  const connected = Boolean(status?.runtimeConnected);
  const tcp = status?.activeTransport === 'LOOPBACK_TCP' || Boolean(status?.tcpConnected);
  const address = status ? (tcp ? status.tcpAddr : status.namedPipe) || '' : '';
  const messages = status?.recentMessages ?? [];

  const copy = () => {
    if (!address) return;
    void navigator.clipboard.writeText(address).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    });
  };

  const send = async () => {
    setSending(true);
    setFeedback(null);
    try {
      await api.sendBridgeTestEvent(message);
      setFeedback({
        text: zh ? '发出去了。游戏的回应会出现在下面的消息记录里。' : 'Sent. The game’s reply will show up in the log below.',
        bad: false,
      });
    } catch (error) {
      setFeedback({
        text: zh ? `没发出去：${errorText(error)}。先确认游戏开着，而且上面显示已经连上。` : `Could not send: ${errorText(error)}. Check that the game is running and connected.`,
        bad: true,
      });
    } finally {
      setSending(false);
      void load();
    }
  };

  const clear = async () => {
    if (!armed) {
      setArmed(true);
      return;
    }
    setArmed(false);
    await api.clearBridgeLogs().catch(() => undefined);
    void load();
  };

  const headline = !desktop
    ? zh
      ? '网桥要在电脑上的星枢里看。'
      : 'The bridge is shown in the desktop app.'
    : status === null
      ? zh
        ? '正在看星枢和游戏连上没有…'
        : 'Checking the link to the game…'
      : connected
        ? zh
          ? '星枢和游戏已经连上了。'
          : 'XingShu is connected to the game.'
        : zh
          ? '还没连上游戏。'
          : 'Not connected to the game yet.';
  const lead = !desktop
    ? ''
    : connected
      ? zh
        ? '启动器靠这条连接把消息送进游戏，游戏里的星枢插件也靠它把状态报回来。'
        : 'The launcher uses this link to send messages into the game, and the in-game plugin reports back over it.'
      : zh
        ? '启动游戏后会自动连上，不用手动操作。这条连接只在你这台电脑内部，不经过网络。'
        : 'It connects by itself once the game starts. The link stays inside this computer and never touches the network.';

  const unknown = zh ? '还不知道' : 'Not known yet';

  return (
    <div className="xs-page">
      <div className="xs-page-main xs-look-main">
        <header className="xs-look-head">
          <h1 className="xs-h-page">{headline}</h1>
          {lead && <p className="xs-muted">{lead}</p>}
          {desktop && !connected && status !== null && (
            <p className="xs-muted xs-small">
              {zh ? '游戏开着却一直连不上？去' : 'Game running but still not connected? Open '}
              <Link className="xs-look-foot-link" to="/diagnostics">
                {zh ? '检查问题' : 'Diagnostics'}
              </Link>
              {zh ? '看看是哪一环没通。' : ' to see which part is failing.'}
            </p>
          )}
        </header>

        {status && (
          <section aria-labelledby="xs-bridge-link">
            <h2 className="xs-h-section xs-page-section" id="xs-bridge-link">
              {zh ? '这条连接' : 'This link'}
            </h2>
            <dl className="xs-facts">
              <div>
                <dt>{zh ? '现在' : 'Right now'}</dt>
                <dd>
                  <span className="xs-dot xs-tool-dot" data-on={connected} aria-hidden="true" />
                  {connected ? (zh ? '已连上，能收能发' : 'Connected, two-way') : zh ? '在等游戏启动' : 'Waiting for the game'}
                </dd>
              </div>
              <div>
                <dt>{zh ? '连接方式' : 'Transport'}</dt>
                <dd>{tcp ? (zh ? '本机 TCP' : 'Local TCP') : zh ? '本机命名管道' : 'Local named pipe'}</dd>
              </div>
              <div>
                <dt>{zh ? '地址' : 'Address'}</dt>
                <dd className="xs-tool-address">
                  <code>{address || unknown}</code>
                  {address && (
                    <button type="button" className="xs-btn xs-btn--quiet xs-btn--sm" onClick={copy}>
                      {copied ? (zh ? '已复制' : 'Copied') : zh ? '复制' : 'Copy'}
                    </button>
                  )}
                </dd>
              </div>
              <div>
                <dt>{zh ? '延迟' : 'Latency'}</dt>
                <dd>
                  {status.lastHeartbeatLatencyMs != null ? `${status.lastHeartbeatLatencyMs} ms` : unknown}
                  {status.lastHeartbeatTimestamp ? (
                    <span className="xs-muted xs-tool-aside">
                      {zh ? `上次心跳在${ago(status.lastHeartbeatTimestamp, zh)}` : `last heartbeat ${ago(status.lastHeartbeatTimestamp, zh)}`}
                    </span>
                  ) : null}
                </dd>
              </div>
              <div>
                <dt>{zh ? '游戏进程' : 'Game process'}</dt>
                <dd>{status.gamePid ? `PID ${status.gamePid}` : zh ? '没找到正在运行的游戏' : 'No running game found'}</dd>
              </div>
              <div>
                <dt>{zh ? '游戏版本' : 'Game version'}</dt>
                <dd>{status.gameVersion || unknown}</dd>
              </div>
              <div>
                <dt>{zh ? '游戏里的星枢插件' : 'In-game plugin'}</dt>
                <dd>
                  {status.runtimeVersion || unknown}
                  <span className="xs-muted xs-tool-aside">{zh ? `协议 ${status.protocolVersion}` : `protocol ${status.protocolVersion}`}</span>
                </dd>
              </div>
              <div>
                <dt>{zh ? '收发了多少' : 'Traffic'}</dt>
                <dd>
                  {zh
                    ? `收到 ${status.totalMessagesReceived} 条，发出 ${status.totalMessagesSent} 条`
                    : `${status.totalMessagesReceived} received, ${status.totalMessagesSent} sent`}
                  {status.connectedAt ? (
                    <span className="xs-muted xs-tool-aside">{zh ? `${clock(status.connectedAt)} 连上的` : `connected at ${clock(status.connectedAt)}`}</span>
                  ) : null}
                </dd>
              </div>
            </dl>
          </section>
        )}

        {desktop && (
          <section aria-labelledby="xs-bridge-test">
            <h2 className="xs-h-section xs-page-section" id="xs-bridge-test">
              {zh ? '发一条测试消息' : 'Send a test message'}
            </h2>
            <p className="xs-muted xs-tool-lead">
              {zh
                ? '模组功能在游戏里没反应时用：给游戏里的星枢插件发一句话，看它回不回。'
                : 'For when a mod does nothing in game: send the in-game plugin a line and see whether it answers.'}
            </p>
            <form
              className="xs-tool-send"
              onSubmit={(event) => {
                event.preventDefault();
                void send();
              }}
            >
              <input className="xs-input" value={message} aria-label={zh ? '测试消息的内容' : 'Test message text'} onChange={(event) => setMessage(event.target.value)} />
              <button type="submit" className="xs-btn xs-btn--primary" disabled={sending || !message.trim()}>
                {sending ? (zh ? '正在发…' : 'Sending…') : zh ? '发送测试消息' : 'Send test message'}
              </button>
            </form>
            {feedback && (
              <p className="xs-note xs-look-note" role={feedback.bad ? 'alert' : 'status'}>
                {feedback.text}
              </p>
            )}
          </section>
        )}

        {desktop && (
          <section aria-labelledby="xs-bridge-log">
            <div className="xs-look-section-head">
              <h2 className="xs-h-section" id="xs-bridge-log">
                {zh ? `最近的消息（${messages.length}）` : `Recent messages (${messages.length})`}
              </h2>
              {messages.length > 0 && (
                <button type="button" className="xs-btn xs-btn--outline xs-btn--sm" onClick={() => void clear()} onBlur={() => setArmed(false)}>
                  {armed ? (zh ? '再点一次，清空记录' : 'Click again to clear') : zh ? '清空记录' : 'Clear log'}
                </button>
              )}
            </div>
            <div className="xs-rows">
              <SwitchRow
                title={zh ? '自动刷新' : 'Auto refresh'}
                note={zh ? '每一秒半读一次。想停下来细看某一条时关掉。' : 'Reads every 1.5 seconds. Turn it off to study one entry.'}
                checked={live}
                onChange={setLive}
              />
            </div>
            {messages.length === 0 ? (
              <p className="xs-look-empty xs-muted">
                {zh ? '还没有消息。启动游戏，或者在上面发一条测试消息，这里就会出现。' : 'No messages yet. Start the game or send a test message above and they will show up here.'}
              </p>
            ) : (
              <ul className="xs-rows xs-tool-log">
                {messages
                  .slice()
                  .reverse()
                  .map((entry) => {
                    const expanded = open === entry.id;
                    return (
                      <li key={entry.id}>
                        <button type="button" className="xs-tool-log-row" aria-expanded={expanded} onClick={() => setOpen(expanded ? '' : entry.id)}>
                          <span className={`xs-tag${entry.direction === 'SYS' ? '' : ' xs-tag--plain'}`}>{DIRECTION[entry.direction]?.[zh ? 0 : 1] ?? entry.direction}</span>
                          <code className="xs-tool-log-type">{entry.messageType}</code>
                          <span className="xs-muted xs-tool-log-summary">{entry.summary}</span>
                          <span className="xs-muted xs-small xs-tool-log-time">{clock(entry.timestamp)}</span>
                        </button>
                        {expanded && <pre className="xs-tool-code">{entry.rawJson ? pretty(entry.rawJson) : zh ? '这条消息没有带内容。' : 'This message had no body.'}</pre>}
                      </li>
                    );
                  })}
              </ul>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
