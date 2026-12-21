import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSpectatorState } from '../../../../pages/spectator/useSpectatorState';
import { gameAccountService } from '../../../../services/gameAccountService';
import { liveMatchContext, livePlayerId } from '../../../../services/runtimeTruth';
import { isTauriRuntime } from '../../../../shared/runtime';
import { useLaunch } from '../../launchController';
import { AccountChoice } from './AccountChoice';
import { FollowDetails, FollowStatus } from './FollowStatus';
import { Hands } from './Hands';
import { SessionFacts } from './SessionFacts';
import { platformText } from './words';
import '../tools.css';
import './spectator.css';

/**
 * 星枢观战：用另一个账号（小号）观战自己正在打的对局，把四家手牌显示在这里。
 * 状态和后端调用都在 pages/spectator/useSpectatorState.ts 里，这个文件只管怎么摆。
 */
export function SpectatorPage() {
  const { zh } = useLaunch();
  const desktop = isTauriRuntime();
  const {
    lifecycleState,
    roomState,
    isConnected,
    isGameRunning,
    accountMode,
    setAccountMode,
    userAccountInfo,
    managedAccountInfo,
    startLocalManagedValidation,
    isRefreshing,
    manualRefresh,
    resolvedSessions,
    mainSession,
    spectatorSession,
    launchSpectatorClient,
    autoFollowState,
    autoFollowContext,
    retryAutoFollow,
    manualJoinAutoFollow,
    resetAutoFollow,
  } = useSpectatorState();

  const [launching, setLaunching] = useState(false);
  const [launchNote, setLaunchNote] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const altBinding = gameAccountService.getBindingByRole('USER_SPECTATOR');
  const altPlatformId = spectatorSession?.platformId ?? altBinding?.platformId ?? null;
  const altPlatform = platformText(altPlatformId, zh);

  const hasRoom = roomState.roomId !== null && Object.keys(roomState.roomPlayers || {}).length > 0;
  const spectating = autoFollowState === 'SPECTATING' || (hasRoom && isConnected);
  const mainInMatch = liveMatchContext(mainSession?.session)?.matchState === 'MAIN_IN_MATCH';
  const watchCode = liveMatchContext(mainSession?.session)?.spectatorCode || '';
  /** 选了托管、但没开本机验证：托管服务还没上线，这时什么都不会自动发生 */
  const managedIdle = accountMode === 'XINGSHU_MANAGED' && managedAccountInfo.executionMode !== 'LOCAL_VALIDATION';
  const others = resolvedSessions.filter((client) => client.connectionId !== mainSession?.connectionId && client.connectionId !== spectatorSession?.connectionId);

  // 从别处带着 ?view=hands 过来时，直接滚到手牌
  useEffect(() => {
    if (!window.location.search.includes('view=hands')) return;
    const timer = window.setTimeout(() => document.getElementById('spectator-hand-grid')?.scrollIntoView({ block: 'start' }), 600);
    return () => window.clearTimeout(timer);
  }, []);

  const launchAlt = async () => {
    setLaunching(true);
    setLaunchNote(null);
    const result = await launchSpectatorClient();
    setLaunching(false);
    if (!result) {
      setLaunchNote(zh ? `没能启动 ${altPlatform} 上的游戏。先确认这个平台已经装好游戏，再试一次。` : `Could not start the game on ${altPlatform}. Check that it is installed there, then try again.`);
    } else if (result.alreadyRunning) {
      setLaunchNote(zh ? '小号的游戏已经开着了。它连上星枢以后，上面那一行会自己变。' : 'The alt’s game is already running. The row above updates once it connects.');
    } else if (!result.success) {
      setLaunchNote(zh ? `没能启动：${result.message || '游戏没有回应'}。` : `Could not start: ${result.message || 'the game did not respond'}.`);
    } else {
      setLaunchNote(zh ? `已经让 ${altPlatform} 去启动游戏了。在那个游戏里登录小号，这里会自动更新。` : `Asked ${altPlatform} to start the game. Log the alt in there and this page updates by itself.`);
    }
  };

  const copyCode = () => {
    if (!watchCode) return;
    void navigator.clipboard.writeText(watchCode).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    });
  };

  const headline = (() => {
    if (!desktop) return zh ? '观战要在电脑上的星枢里用。' : 'Spectating works in the desktop app.';
    if (hasRoom && !isConnected) return zh ? '小号断开了，下面是它最后看到的手牌。' : 'The alt disconnected. Below are the last hands it saw.';
    if (hasRoom) return zh ? `正在看房间 #${roomState.roomId} 的四家手牌。` : `Watching all four hands in room #${roomState.roomId}.`;
    if (accountMode === null) return zh ? '先选一个用来观战的号。' : 'First choose which account will spectate.';
    if (managedIdle) return zh ? '星枢托管的号还没上线，先用自己的小号。' : 'Managed accounts are not live yet. Use your own alt for now.';
    if (autoFollowState === 'AUTO_JOIN_FAILED') return zh ? '小号没能进你的对局。' : 'The alt could not join your match.';
    if (autoFollowState === 'AUTO_JOINING') return zh ? '正在让小号进你的对局。' : 'Sending the alt into your match.';
    if (autoFollowState === 'SPECTATING') return zh ? '小号进房了，正在等第一份手牌。' : 'The alt is in the room; waiting for the first hands.';
    if (autoFollowState === 'LAUNCHING_SPECTATOR_CLIENT') return zh ? '正在把小号的游戏开起来。' : 'Starting the alt’s game.';
    if (!spectatorSession) {
      if (!altBinding) return zh ? '先告诉星枢，哪个号是你的小号。' : 'First tell XingShu which account is your alt.';
      return zh ? '先把小号的游戏开起来。' : 'Start the alt’s game first.';
    }
    if (!isConnected) return zh ? '小号的游戏连上了，还没认出登的是哪个号。' : 'The alt’s game is connected, but its account is not recognised yet.';
    if (autoFollowState === 'MAIN_MATCH_ENDED') return zh ? '这一局打完了，等你开下一局。' : 'That match is over. Waiting for your next one.';
    if (mainInMatch) return zh ? '你已经在对局里，小号马上跟进来。' : 'You are in a match; the alt is about to follow.';
    return zh ? '小号已经就位，等你开一局。' : 'The alt is ready. Waiting for you to start a match.';
  })();

  const altAction = spectatorSession ? null : altBinding ? (
    <button type="button" className="xs-btn xs-btn--outline xs-btn--sm" onClick={() => void launchAlt()} disabled={launching || isGameRunning}>
      {launching ? (zh ? '正在启动…' : 'Starting…') : zh ? `启动 ${altPlatform} 上的游戏` : `Start the game on ${altPlatform}`}
    </button>
  ) : (
    <Link className="xs-btn xs-btn--outline xs-btn--sm" to="/player/accounts">
      {zh ? '去绑定小号' : 'Bind the alt'}
    </Link>
  );

  return (
    <div className="xs-page">
      <div className="xs-page-main xs-look-main">
        <header className="xs-look-head">
          <h1 className="xs-h-page">{headline}</h1>
          {desktop && !hasRoom && (
            <p className="xs-muted">
              {zh
                ? '用另一个账号（小号）观战你自己正在打的对局，四家手牌就会显示在这里。主账号照常玩，不用退出。'
                : 'A second account (your alt) spectates the match you are playing, and all four hands show up here. Your main account keeps playing as usual.'}
            </p>
          )}
        </header>

        {desktop && hasRoom && <Hands room={roomState} lifecycle={lifecycleState} connected={isConnected} mainPlayerId={livePlayerId(mainSession?.session)} zh={zh} />}

        {desktop && (
          <section aria-labelledby="xs-spec-sides">
            <div className="xs-look-section-head">
              <h2 className="xs-h-section" id="xs-spec-sides">
                {zh ? '两个账号现在的状态' : 'Where the two accounts are'}
              </h2>
              <button type="button" className="xs-btn xs-btn--quiet xs-btn--sm" onClick={() => void manualRefresh()} disabled={isRefreshing}>
                {isRefreshing ? (zh ? '正在刷新…' : 'Checking…') : zh ? '刷新' : 'Check again'}
              </button>
            </div>
            <SessionFacts
              mainSession={mainSession}
              spectatorSession={spectatorSession}
              spectatorPlatformId={altPlatformId}
              spectating={spectating}
              others={others}
              isZh={zh}
              matchAction={
                watchCode ? (
                  <button type="button" className="xs-btn xs-btn--quiet xs-btn--sm" onClick={copyCode}>
                    {copied ? (zh ? '已复制' : 'Copied') : zh ? '复制观战码' : 'Copy watch code'}
                  </button>
                ) : null
              }
              spectatorAction={altAction}
            />
            {launchNote && (
              <p className="xs-look-note" role="status">
                {launchNote}
              </p>
            )}
            <p className="xs-muted xs-small xs-spec-foot">
              {zh ? '哪个是主账号、哪个是小号，在' : 'Which account is the main one and which is the alt is set in '}
              <Link className="xs-look-foot-link" to="/player/accounts">
                {zh ? '游戏账号' : 'Game accounts'}
              </Link>
              {zh ? '里绑定。两个号要登在不同平台的游戏里，才能同时开着。' : '. The two accounts have to be on different platforms to run at the same time.'}
            </p>
          </section>
        )}

        {desktop && (
          <section aria-labelledby="xs-spec-follow">
            <h2 className="xs-h-section xs-page-section" id="xs-spec-follow">
              {zh ? '自动跟随' : 'Auto-follow'}
            </h2>
            {accountMode === null ? (
              <p className="xs-spec-follow-now">{zh ? '还没选用哪个号观战，所以现在不会自动跟。' : 'No spectating account is chosen yet, so nothing follows automatically.'}</p>
            ) : managedIdle ? (
              <p className="xs-spec-follow-now">
                {zh ? '托管服务还没上线，所以现在不会自动跟。可以开启下面的本机验证，或者换成自己的小号。' : 'The managed service is not live, so nothing follows automatically. Turn on local validation below, or switch to your own alt.'}
              </p>
            ) : (
              <FollowStatus state={autoFollowState} context={autoFollowContext} onRetry={() => void retryAutoFollow()} onManualJoin={(code) => void manualJoinAutoFollow(code)} onReset={resetAutoFollow} zh={zh} />
            )}
            <div className="xs-rows">
              <AccountChoice
                selectedMode={accountMode}
                onSelectMode={setAccountMode}
                userAccountInfo={userAccountInfo}
                managedAccountInfo={managedAccountInfo}
                onStartLocalValidation={startLocalManagedValidation}
                onAllocateSession={startLocalManagedValidation}
                isZh={zh}
              />
            </div>
          </section>
        )}

        {desktop && !hasRoom && accountMode !== null && (
          <section aria-labelledby="xs-spec-hands-empty">
            <h2 className="xs-h-section xs-page-section" id="xs-spec-hands-empty">
              {zh ? '四家手牌' : 'All four hands'}
            </h2>
            <p className="xs-look-empty">{zh ? '小号进了你的对局以后，四家手牌会显示在这里。' : 'Once the alt is inside your match, all four hands show up here.'}</p>
          </section>
        )}

        {desktop && <FollowDetails state={autoFollowState} context={autoFollowContext} epoch={roomState.epoch} sequence={roomState.sequenceNumber} zh={zh} />}
      </div>
    </div>
  );
}
