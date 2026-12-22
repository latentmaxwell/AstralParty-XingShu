import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../../shared/api/tauri';
import { isTauriRuntime } from '../../../shared/runtime';
import type { BridgeConnectionState, BridgeLogEntry } from '../../../shared/types';
import { SwitchRow } from '../controls';
import { useLaunch } from '../launchController';
import { pluginBlocks } from '../pluginIssue';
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
  IN: ['来自游戏', 'From game'],
  OUT: ['发往游戏', 'To game'],
  SYS: ['连接', 'Link'],
};

/**
 * 星枢网桥：启动器和游戏里的星枢插件之间那条本机连接。
 * 玩家来这里只想知道“连上没有”；排查问题的人还要看收发了什么、发一条测试消息。
 */
export function BridgePage() {
  const launch = useLaunch();
  const { zh } = launch;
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
  // 连接的另一头是游戏里的星枢插件：插件没装上，启动游戏也连不上。
  const issue = launch.blocker;
  const noPlugin = Boolean(issue) || launch.disk?.state === 'installable';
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
        text: zh ? '已发送。游戏的回应会显示在下方的消息记录中。' : 'Sent. The game’s reply will show up in the log below.',
        bad: false,
      });
    } catch (error) {
      setFeedback({
        text: zh ? `发送失败：${errorText(error)}。请确认游戏正在运行，且上方显示已连接。` : `Could not send: ${errorText(error)}. Check that the game is running and connected.`,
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
        ? '正在检查星枢和游戏是否已连接…'
        : 'Checking the link to the game…'
      : connected
        ? zh
          ? '星枢和游戏已连接。'
          : 'XingShu is connected to the game.'
        : zh
          ? '还没连接游戏。'
          : 'Not connected to the game yet.';
  const lead = !desktop
    ? ''
    : connected
      ? zh
        ? '启动器通过这条连接向游戏发送消息，游戏里的星枢插件也通过它回报状态。'
        : 'The launcher uses this link to send messages into the game, and the in-game plugin reports back over it.'
      : issue
        ? pluginBlocks(issue, { zh: '连接游戏', en: 'the link' }, zh)
        : noPlugin
          ? zh
            ? '游戏中尚未安装星枢插件，安装后启动游戏才会自动连接。'
            : 'The XingShu plugin is not in the game yet. Once it is, the link comes up by itself when the game starts.'
          : zh
            ? '启动游戏后会自动连接，无需手动操作。这条连接只在本机内部，不经过网络。'
            : 'It connects by itself once the game starts. The link stays inside this computer and never touches the network.';

  const unknown = zh ? '尚未获取' : 'Not known yet';

  return (
    <div className="xs-page">
      <div className="xs-page-main xs-look-main">
        <header className="xs-look-head">
          <h1 className="xs-h-page">{headline}</h1>
          {lead && <p className="xs-muted">{lead}</p>}
          {desktop && !connected && status !== null && (
            <p className="xs-muted xs-small">
              {noPlugin ? (
                <Link className="xs-look-foot-link" to="/extensions/launcher">
                  {issue ? (zh ? '前往模组页查看' : 'See the Mods page') : zh ? '前往模组页安装' : 'Install it on the Mods page'}
                </Link>
              ) : (
                <>
                  {zh ? '游戏正在运行却始终无法连接？前往' : 'Game running but still not connected? Open '}
                  <Link className="xs-look-foot-link" to="/diagnostics">
                    {zh ? '检查问题' : 'Diagnostics'}
                  </Link>
                  {zh ? '页，查看是哪个环节未连通。' : ' to see which part is failing.'}
                </>
              )}
            </p>
          )}
        </header>

        {status && (
          <section aria-labelledby="xs-bridge-link">
            <h2 className="xs-h-section xs-page-section" id="xs-bridge-link">
              {zh ? '连接信息' : 'This link'}
            </h2>
            <dl className="xs-facts">
              <div>
                <dt>{zh ? '当前状态' : 'Right now'}</dt>
                <dd>
                  <span className="xs-dot xs-tool-dot" data-on={connected} aria-hidden="true" />
                  {connected
                    ? zh ? '已连接，可收发' : 'Connected, two-way'
                    : noPlugin
                      ? zh ? '未连接' : 'Not connected'
                      : zh ? '等待游戏启动' : 'Waiting for the game'}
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
                      {zh ? `上次心跳：${ago(status.lastHeartbeatTimestamp, zh)}` : `last heartbeat ${ago(status.lastHeartbeatTimestamp, zh)}`}
                    </span>
                  ) : null}
                </dd>
              </div>
              <div>
                <dt>{zh ? '游戏进程' : 'Game process'}</dt>
                {/* 进程号要由游戏里的插件报上来。没有插件时，游戏开着这里也不知道。 */}
                <dd>{status.gamePid ? `PID ${status.gamePid}` : noPlugin ? unknown : zh ? '未找到正在运行的游戏' : 'No running game found'}</dd>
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
                <dt>{zh ? '收发统计' : 'Traffic'}</dt>
                <dd>
                  {zh
                    ? `收到 ${status.totalMessagesReceived} 条，发出 ${status.totalMessagesSent} 条`
                    : `${status.totalMessagesReceived} received, ${status.totalMessagesSent} sent`}
                  {status.connectedAt ? (
                    <span className="xs-muted xs-tool-aside">{zh ? `${clock(status.connectedAt)} 建立连接` : `connected at ${clock(status.connectedAt)}`}</span>
                  ) : null}
                </dd>
              </div>
            </dl>
          </section>
        )}

        {desktop && (
          <section aria-labelledby="xs-bridge-test">
            <h2 className="xs-h-section xs-page-section" id="xs-bridge-test">
              {zh ? '发送测试消息' : 'Send a test message'}
            </h2>
            <p className="xs-muted xs-tool-lead">
              {zh
                ? '模组功能在游戏里无反应时使用：向游戏里的星枢插件发一条消息，检查是否回应。'
                : 'For when a mod does nothing in game: send the in-game plugin a line and see whether it answers.'}
            </p>
            <form
              className="xs-tool-send"
              onSubmit={(event) => {
                event.preventDefault();
                void send();
              }}
            >
              <input className="xs-input" value={message} aria-label={zh ? '测试消息内容' : 'Test message text'} onChange={(event) => setMessage(event.target.value)} />
              <button type="submit" className="xs-btn xs-btn--primary" disabled={sending || !message.trim()}>
                {sending ? (zh ? '正在发送…' : 'Sending…') : zh ? '发送测试消息' : 'Send test message'}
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
                  {armed ? (zh ? '再次点击，清空记录' : 'Click again to clear') : zh ? '清空记录' : 'Clear log'}
                </button>
              )}
            </div>
            <div className="xs-rows">
              <SwitchRow
                title={zh ? '自动刷新' : 'Auto refresh'}
                note={zh ? '每 1.5 秒读取一次。需要仔细查看某条消息时可关闭。' : 'Reads every 1.5 seconds. Turn it off to study one entry.'}
                checked={live}
                onChange={setLive}
              />
            </div>
            {messages.length === 0 ? (
              <p className="xs-look-empty xs-muted">
                {zh ? '暂无消息。启动游戏或在上方发送测试消息后，会显示在这里。' : 'No messages yet. Start the game or send a test message above and they will show up here.'}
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
                        {expanded && <pre className="xs-tool-code">{entry.rawJson ? pretty(entry.rawJson) : zh ? '这条消息不含内容。' : 'This message had no body.'}</pre>}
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
