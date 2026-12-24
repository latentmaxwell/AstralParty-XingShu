import type { ReactNode } from 'react';
import type { ResolvedRuntimeSession } from '../../../../types/runtimeSession';
import { liveMatchContext, livePlayerId } from '../../../../services/runtimeTruth';
import { counted } from '../../counted';
import { matchKindText, platformText } from './words';

export interface SessionFactsProps {
  /** 主账号那个游戏；没连上就是 null */
  mainSession: ResolvedRuntimeSession | null;
  /** 小号那个游戏；没连上就是 null */
  spectatorSession: ResolvedRuntimeSession | null;
  /** 小号绑定在哪个平台。小号还没连上时靠它来称呼。 */
  spectatorPlatformId?: string | null;
  /** 小号是不是已经在观战了 */
  spectating?: boolean;
  /** 除了主账号和小号以外，还连着的游戏 */
  others?: ResolvedRuntimeSession[];
  /** 放在各行右边的按钮 */
  matchAction?: ReactNode;
  spectatorAction?: ReactNode;
  isZh?: boolean;
}

/** 绑定时填的账号。只是“应该是谁”，不能当成“现在是谁”来显示。 */
function boundId(session: ResolvedRuntimeSession | null): number | null {
  const id = session?.session?.expectedBoundPlayerId ?? session?.matchedBinding?.playerId ?? null;
  return typeof id === 'number' && id > 0 ? id : null;
}

function Who({ side, session, zh }: { side: 'main' | 'alt'; session: ResolvedRuntimeSession; zh: boolean }) {
  const live = livePlayerId(session.session);
  const bound = boundId(session);
  if (live === null) {
    return (
      <>
        <span data-fact={`${side}-live-id`} data-pending="true">
          {zh ? '尚未识别登录的账号' : 'account not recognised yet'}
        </span>
        {bound !== null && (zh ? `（记录的是 UID ${bound}）` : ` (bound to UID ${bound})`)}
      </>
    );
  }
  return (
    <>
      UID <span data-fact={`${side}-live-id`}>{live}</span>
      {bound !== null && bound !== live && (zh ? `（与记录的 UID ${bound} 不是同一账号）` : ` (not the bound UID ${bound})`)}
    </>
  );
}

/**
 * 主账号、小号、这一局，各一格。
 * 这里显示的账号、观战码、房间号全部来自当前连着的游戏，没有就说没有，不拿绑定时填的值顶上。
 */
export function SessionFacts({ mainSession, spectatorSession, spectatorPlatformId, spectating = false, others = [], matchAction, spectatorAction, isZh = true }: SessionFactsProps) {
  const zh = isZh;
  const mainOn = !!mainSession && mainSession.status === 'CONNECTED';
  const altOn = !!spectatorSession && spectatorSession.status === 'CONNECTED';
  const match = mainOn ? liveMatchContext(mainSession.session) : null;
  const inMatch = match?.matchState === 'MAIN_IN_MATCH';
  const code = typeof match?.spectatorCode === 'string' && match.spectatorCode ? match.spectatorCode : null;
  const roomId = typeof match?.internalRoomId === 'number' ? match.internalRoomId : null;
  const players = typeof match?.playerCount === 'number' ? match.playerCount : null;
  const altPlatform = spectatorSession?.platformId ?? spectatorPlatformId ?? null;
  const altLive = altOn ? livePlayerId(spectatorSession.session) : null;

  /** 平台写在名字后面的括号里。 */
  const on = (platformId: string | null | undefined) => (platformId ? (zh ? `（${platformText(platformId, zh)}）` : ` (${platformText(platformId, zh)})`) : '');

  return (
    <ul className="xs-rows xs-spec-sides">
      <li className="xs-row" data-side="main">
        <span className={`xs-tile xs-spec-tile${mainOn ? '' : ' is-off'}`} aria-hidden="true">
          {zh ? '主' : 'M'}
        </span>
        <div className="xs-row-main">
          <span className="xs-row-title">
            {zh ? '主账号' : 'Main account'}
            {mainOn && on(mainSession.platformId)}
          </span>
          <span className="xs-row-note">
            {mainOn ? (
              <>
                <Who side="main" session={mainSession} zh={zh} />
                {inMatch ? (zh ? '，正在对局中。' : ', in a match.') : zh ? '，在大厅。' : ', in the lobby.'}
              </>
            ) : zh ? (
              '未启动，或尚未连接星枢。'
            ) : (
              'Not running, or not connected to XingShu yet.'
            )}
          </span>
        </div>
      </li>

      <li className="xs-row" data-side="alt">
        <span className={`xs-tile xs-spec-tile${spectating ? ' xs-tile--on' : altOn ? '' : ' is-off'}`} aria-hidden="true">
          {zh ? '小' : 'A'}
        </span>
        <div className="xs-row-main">
          <span className="xs-row-title">
            {zh ? '小号' : 'Alt account'}
            {on(altPlatform)}
          </span>
          <span className="xs-row-note">
            {altOn ? (
              <>
                <Who side="alt" session={spectatorSession} zh={zh} />
                {altLive === null
                  ? zh
                    ? '。'
                    : '.'
                  : spectating
                    ? zh
                      ? '，正在观战。'
                      : ', spectating.'
                    : zh
                      ? '，已就位。'
                      : ', ready.'}
              </>
            ) : zh ? (
              '未启动，或尚未连接星枢。'
            ) : (
              'Not running, or not connected to XingShu yet.'
            )}
          </span>
        </div>
        {spectatorAction}
      </li>

      {inMatch && (
        <li className="xs-row" data-side="match">
          <span className="xs-tile xs-spec-tile" aria-hidden="true">
            {zh ? '局' : 'G'}
          </span>
          <div className="xs-row-main">
            <span className="xs-row-title">
              {zh ? '观战码 ' : 'Watch code '}
              {code ? (
                <strong className="xs-spec-code" data-fact="watch-code">
                  {code}
                </strong>
              ) : (
                <span data-fact="watch-code" data-pending="true">
                  {zh ? '尚未获取' : 'not received yet'}
                </span>
              )}
            </span>
            <span className="xs-row-note">
              {zh ? '本局为' : 'This match: '}
              <span data-fact="match-kind">{matchKindText(match?.matchKind, zh)}</span>
              {players !== null && (zh ? `，${players} 人` : `, ${counted(players, 'player')}`)}
              {roomId !== null && (
                <>
                  {zh ? '，房间 ' : ', room '}
                  <span data-fact="room-id">#{roomId}</span>
                </>
              )}
              {zh ? '。' : '.'}
            </span>
          </div>
          {matchAction}
        </li>
      )}

      {others.map((client) => (
        <li className="xs-row" data-side="other" key={client.connectionId}>
          <span className="xs-tile xs-spec-tile is-off" aria-hidden="true">
            {zh ? '另' : 'O'}
          </span>
          <div className="xs-row-main">
            <span className="xs-row-title">
              {zh ? '另一个运行中的游戏' : 'Another running game'}
              {on(client.platformId)}
            </span>
            <span className="xs-row-note">
              {client.playerId !== null ? `UID ${client.playerId}` : zh ? '尚未识别登录的账号' : 'account not recognised yet'}
              {zh ? `，${client.roleLabelZh}。` : `, ${client.roleLabelEn}.`}
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}
