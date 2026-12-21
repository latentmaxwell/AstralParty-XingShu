import { useState, type FormEvent } from 'react';
import type { AutoFollowContext, AutoFollowState } from '../../../../services/autoFollowStateMachine';
import { followText, platformText } from './words';

/** 没进成的原因，换成人话。没有对应说法的原因返回空，由调用的地方显示服务自己给的说明。 */
function reasonText(reason: string | null, zh: boolean): string {
  if (!reason) return '';
  const table: Record<string, [string, string]> = {
    CLIENT_LAUNCH_FAILED: ['小号的游戏没能启动起来。', 'The alt’s game failed to start.'],
    RUNTIME_CONNECT_TIMEOUT: ['小号的游戏开了，但一直没连上星枢。', 'The alt’s game started but never connected to XingShu.'],
    LOGIN_TIMEOUT: ['小号的游戏连上了，但一直没登录好。', 'The alt’s game connected but never finished logging in.'],
    WRONG_ACCOUNT_LOGGED_IN: ['小号的游戏里登的不是你绑定的那个号。', 'The alt’s game is logged in to a different account than the bound one.'],
    WATCH_JOIN_REJECTED: ['游戏拒绝了这次观战，可能是房间不让看，或者观战码已经失效。', 'The game refused to let the alt spectate. The room may not allow it, or the watch code expired.'],
    WATCH_JOIN_TIMEOUT: ['已经让小号去进房，但等了很久也没进去。', 'The alt was told to join, but it never got in.'],
    WATCH_TARGET_INVALID: ['房间或观战码不对。', 'The room or watch code is not valid.'],
    DISCONNECTED_DURING_JOIN: ['先把小号的游戏重新开起来，再让它进一次。', 'Start the alt’s game again, then send it in once more.'],
    SPECTATOR_DISCONNECTED: ['先把小号的游戏重新开起来，再让它进一次。', 'Start the alt’s game again, then send it in once more.'],
    SECURITY_VIOLATION: ['星枢拦下了这次指令：观战指令只会发给你绑定的小号。', 'XingShu blocked the command: spectate commands only ever go to your bound alt.'],
  };
  const text = table[reason];
  return text ? text[zh ? 0 : 1] : '';
}

export function FollowStatus({
  state,
  context,
  onRetry,
  onManualJoin,
  onReset,
  zh,
}: {
  state: AutoFollowState;
  context: AutoFollowContext;
  onRetry: () => void;
  onManualJoin: (code: string) => void;
  onReset: () => void;
  zh: boolean;
}) {
  const [code, setCode] = useState('');
  const failed = state === 'AUTO_JOIN_FAILED';
  const target = context.activeTarget;
  const targetCode = target?.watchCode || target?.spectatorCode || null;
  const why = failed ? reasonText(context.failureReason, zh) : '';
  const dropped = failed && (context.failureReason === 'SPECTATOR_DISCONNECTED' || context.failureReason === 'DISCONNECTED_DURING_JOIN');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const value = code.trim();
    if (value) onManualJoin(value);
  };

  return (
    <div className="xs-spec-follow">
      <p className="xs-spec-follow-now" role="status">
        <span className="xs-dot xs-tool-dot" data-on={state === 'SPECTATING'} aria-hidden="true" />
        {dropped ? (zh ? '小号断开了，这一局的观战停了。' : 'The alt disconnected, so spectating this match stopped.') : followText(state, platformText(context.targetPlatform, zh), zh)}
        {target && !failed && state !== 'SPECTATING' && state !== 'MAIN_MATCH_ENDED' && (
          <span className="xs-muted">
            {zh ? ' 目标是' : ' Target: '}
            {target.roomId > 0 && (zh ? `房间 #${target.roomId}` : `room #${target.roomId}`)}
            {targetCode && (zh ? `${target.roomId > 0 ? '，' : ''}观战码 ${targetCode}` : `${target.roomId > 0 ? ', ' : ''}watch code ${targetCode}`)}
            {zh ? '。' : '.'}
          </span>
        )}
      </p>

      {failed && (
        <div className="xs-note xs-spec-failed">
          <p>{why || context.failureMessage || (zh ? '观战指令发出去以后没有成功，可能是超时，也可能是房间不让进。' : 'The spectate command did not succeed. It may have timed out, or the room refused it.')}</p>
          {context.retryCount > 0 && <p className="xs-small">{zh ? `已经自动重试过 ${context.retryCount} 次。` : `Already retried ${context.retryCount} time(s).`}</p>}
          <div className="xs-spec-failed-actions">
            <button type="button" className="xs-btn xs-btn--primary" onClick={onRetry}>
              {zh ? '再让小号进一次' : 'Send the alt in again'}
            </button>
            <button type="button" className="xs-btn xs-btn--quiet" onClick={onReset}>
              {zh ? '这一局不跟了' : 'Skip this match'}
            </button>
          </div>
          <form className="xs-tool-send xs-spec-manual" onSubmit={submit}>
            <input
              className="xs-input"
              value={code}
              maxLength={64}
              onChange={(event) => setCode(event.target.value)}
              placeholder={zh ? '或者自己填观战码（在游戏的房间界面里能看到）' : 'Or type the watch code (shown on the room screen in game)'}
              aria-label={zh ? '观战码' : 'Watch code'}
            />
            <button type="submit" className="xs-btn xs-btn--outline" disabled={!code.trim()}>
              {zh ? '用这个观战码进房' : 'Join with this code'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

/** 给排查问题的人看的原始状态，平时收着。 */
export function FollowDetails({
  state,
  context,
  epoch,
  sequence,
  zh,
}: {
  state: AutoFollowState;
  context: AutoFollowContext;
  epoch: number;
  sequence: number;
  zh: boolean;
}) {
  const none = zh ? '没有' : 'none';
  const history = (context.history ?? []).slice(-5);
  return (
    <details className="xs-spec-details">
      <summary>{zh ? '排查问题用的细节' : 'Details for troubleshooting'}</summary>
      <dl className="xs-facts">
        <div>
          <dt>{zh ? '自动跟随的内部状态' : 'Auto-follow state'}</dt>
          <dd>
            <code>{state}</code>
          </dd>
        </div>
        <div>
          <dt>{zh ? '小号那条连接' : 'Alt connection'}</dt>
          <dd>
            <code>{context.spectatorConnectionId || none}</code>
          </dd>
        </div>
        <div>
          <dt>{zh ? '小号的游戏进程' : 'Alt game process'}</dt>
          <dd>{context.spectatorPid ? `PID ${context.spectatorPid}` : none}</dd>
        </div>
        <div>
          <dt>{zh ? '最近一次观战指令' : 'Last spectate request'}</dt>
          <dd>
            <code>{context.lastRequestId || none}</code>
          </dd>
        </div>
        <div>
          <dt>{zh ? '跟随目标' : 'Follow target'}</dt>
          <dd>
            <code>{context.activeTarget ? JSON.stringify(context.activeTarget) : none}</code>
          </dd>
        </div>
        <div>
          <dt>{zh ? '手牌数据' : 'Hand data'}</dt>
          <dd>{sequence > 0 ? (zh ? `第 ${epoch} 轮连接，第 ${sequence} 次更新` : `session ${epoch}, update ${sequence}`) : none}</dd>
        </div>
      </dl>
      {history.length > 0 && (
        <ol className="xs-spec-history">
          {history.map((entry, index) => (
            <li key={`${entry.timestamp}-${index}`}>
              <time>{new Date(entry.timestamp).toLocaleTimeString()}</time>
              <code>
                {entry.from} → {entry.to}
              </code>
              <span className="xs-muted">{entry.trigger}</span>
            </li>
          ))}
        </ol>
      )}
    </details>
  );
}
