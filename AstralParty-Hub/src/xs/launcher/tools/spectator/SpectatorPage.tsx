import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useSpectatorState } from '../../../../pages/spectator/useSpectatorState';
import { gameAccountService } from '../../../../services/gameAccountService';
import { liveMatchContext, livePlayerId } from '../../../../services/runtimeTruth';
import { isTauriRuntime } from '../../../../shared/runtime';
import { Swap } from '../../controls';
import { Mark } from '../../Glyph';
import { LaunchHere, LaunchSaid } from '../../LaunchKey';
import { useLaunch, useWatchGame } from '../../launchController';
import { usePluginGate } from '../../launchNotes';
import { pluginBlocks } from '../../pluginIssue';
import { AccountChoice } from './AccountChoice';
import { FollowDetails, FollowFailed, FollowStatus, wasDropped } from './FollowStatus';
import { Hands } from './Hands';
import { SessionFacts } from './SessionFacts';
import { handsText, platformText } from './words';
import './spectator.css';

/**
 * 星枢观战：用另一个账号（小号）观战自己正在打的对局，把四家手牌显示在这里。
 * 状态和后端调用都在 pages/spectator/useSpectatorState.ts 里，这个文件只管怎么摆。
 */
export function SpectatorPage() {
  const { zh, target } = useLaunch();
  useWatchGame();
  const blocker = usePluginGate();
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

  // 第一次读完之前，userAccountInfo 还是打开时的那一份；读的时候出错，则是连接状态先变。
  // 没读完就不能说“未启动”，也不能摆出“启动游戏”。
  const [infoAtOpen] = useState(userAccountInfo);
  const reading = desktop && userAccountInfo === infoAtOpen && lifecycleState === 'NOT_CONNECTED';

  const [launching, setLaunching] = useState(false);
  const [launchNote, setLaunchNote] = useState<string | null>(null);
  const [copied, setCopied] = useState<'done' | 'failed' | null>(null);

  const altBinding = gameAccountService.getBindingByRole('USER_SPECTATOR');
  const altPlatformId = spectatorSession?.platformId ?? altBinding?.platformId ?? null;
  const altPlatform = platformText(altPlatformId, zh);

  const hasRoom = roomState.roomId !== null && Object.keys(roomState.roomPlayers || {}).length > 0;
  const spectating = autoFollowState === 'SPECTATING' || (hasRoom && isConnected);
  const mainInMatch = liveMatchContext(mainSession?.session)?.matchState === 'MAIN_IN_MATCH';
  const watchCode = liveMatchContext(mainSession?.session)?.spectatorCode || '';
  /** 选了托管、但没开本机验证：托管服务还没上线，这时什么都不会自动发生 */
  const managedIdle = accountMode === 'XINGSHU_MANAGED' && managedAccountInfo.executionMode !== 'LOCAL_VALIDATION';
  // 自动跟随要两边的游戏都连上星枢。还没连上的那一边玩的就是当前选的这处游戏、星枢插件又装不上时，会一直等不到。
  // 这个渠道已经有游戏连着的，说明插件在起作用，差的只是认出是哪个账号。
  const mainBinding = gameAccountService.getBindingByRole('MAIN');
  const linked = resolvedSessions.some((client) => client.platformId === target.channel && client.status === 'CONNECTED');
  const altIssue = !linked && !spectatorSession && altPlatformId === target.channel ? blocker : null;
  const mainIssue = !linked && !altIssue && !mainSession && (!mainBinding || mainBinding.platformId === target.channel) ? blocker : null;
  const followIssue = altIssue ?? mainIssue;
  // 确定跟不了时，不再说“小号已经就位”“进入对局后，小号会自动跟随”。
  const cannotFollow = followIssue !== null && followIssue.kind !== 'files' && (autoFollowState === 'IDLE' || autoFollowState === 'MAIN_MATCH_ENDED');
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
    const unreachable = altIssue && pluginBlocks(altIssue, { zh: '让小号连接星枢', en: 'connecting the alt' }, zh);
    if (!result) {
      setLaunchNote(zh ? `无法启动 ${altPlatform} 上的游戏。请确认这个渠道已安装游戏后重试。` : `Could not start the game on ${altPlatform}. Check that it is installed there, then try again.`);
    } else if (result.alreadyRunning) {
      setLaunchNote(`${zh ? '小号的游戏已在运行。' : 'The alt’s game is already running. '}${unreachable ?? (zh ? '连接星枢后，这里会自动更新。' : 'This page updates once it connects.')}`);
    } else if (!result.success) {
      setLaunchNote(zh ? `启动失败：${result.message || '游戏没有回应'}。` : `Could not start: ${result.message || 'the game did not respond'}.`);
    } else {
      setLaunchNote(`${zh ? `已通知 ${altPlatform} 启动游戏。` : `Asked ${altPlatform} to start the game. `}${unreachable ?? (zh ? '在游戏中登录小号后，这里会自动更新。' : 'Log the alt in there and this page updates by itself.')}`);
    }
  };

  const copyCode = () => {
    if (!watchCode) return;
    const say = (result: 'done' | 'failed') => {
      setCopied(result);
      window.setTimeout(() => setCopied(null), 2000);
    };
    void navigator.clipboard.writeText(watchCode).then(
      () => say('done'),
      () => say('failed'),
    );
  };

  const watching = hasRoom && isConnected;
  // 手牌已经传过来了，之前那次没进成就不用再提。
  const failed = autoFollowState === 'AUTO_JOIN_FAILED' && !watching;
  /** 小号的游戏正在启动，或者小号正在进房：等着就行，没有要点的 */
  const underWay = ['LAUNCHING_SPECTATOR_CLIENT', 'WAITING_SPECTATOR_RUNTIME', 'AUTO_JOINING', 'SPECTATING'].includes(autoFollowState);
  /** 眼下该做的是启动小号的游戏，或者先记录哪个是小号 */
  const altActionFirst = !hasRoom && accountMode !== null && !managedIdle && !failed && !underWay && !cannotFollow && !spectatorSession;

  const headline = (() => {
    if (!desktop) return zh ? '观战要在电脑上的星枢里用。' : 'Spectating works in the desktop app.';
    if (reading) return zh ? '正在读取两个账号的状态…' : 'Reading the two accounts…';
    if (hasRoom && !isConnected) return zh ? '小号断开了，下面是它最后看到的手牌。' : 'The alt disconnected. Below are the last hands it saw.';
    if (hasRoom) return zh ? `正在看房间 #${roomState.roomId} 的四家手牌。` : `Watching all four hands in room #${roomState.roomId}.`;
    if (accountMode === null) return zh ? '先选择用来观战的账号。' : 'First choose which account will spectate.';
    if (managedIdle) return zh ? '星枢托管的账号还没上线，先用自己的小号。' : 'Managed accounts are not live yet. Use your own alt for now.';
    if (failed && wasDropped(autoFollowContext)) return zh ? '小号断开了，这一局的观战已停止。' : 'The alt disconnected, so spectating this match stopped.';
    if (failed) return zh ? '小号未能进入你的对局。' : 'The alt could not join your match.';
    if (autoFollowState === 'AUTO_JOINING') return zh ? '正在让小号进入你的对局。' : 'Sending the alt into your match.';
    if (autoFollowState === 'SPECTATING') return zh ? '小号进房了，正在等第一份手牌。' : 'The alt is in the room; waiting for the first hands.';
    if (autoFollowState === 'LAUNCHING_SPECTATOR_CLIENT') return zh ? '正在启动小号的游戏。' : 'Starting the game on the alt.';
    if (autoFollowState === 'WAITING_SPECTATOR_RUNTIME') return zh ? '小号的游戏已启动，正在等待它连接星枢。' : 'The game on the alt is up; waiting for it to connect to XingShu.';
    if (cannotFollow) return zh ? '现在还不能自动跟随你的对局。' : 'Auto-follow is not available right now.';
    if (!spectatorSession) {
      if (!altBinding) return zh ? '先告诉星枢，哪个账号是你的小号。' : 'First tell XingShu which account is your alt.';
      return zh ? '先启动小号的游戏。' : 'Start the game on the alt first.';
    }
    if (!isConnected) return zh ? '小号的游戏已连接，还没认出登录的是哪个账号。' : 'The game on the alt is connected, but its account is not recognised yet.';
    if (autoFollowState === 'MAIN_MATCH_ENDED') return zh ? '这一局打完了，等你开下一局。' : 'That match is over. Waiting for your next one.';
    if (mainInMatch) return zh ? '你已经在对局里，小号马上跟进来。' : 'You are in a match; the alt is about to follow.';
    return zh ? '小号已经就位，等你开一局。' : 'The alt is ready. Waiting for you to start a match.';
  })();

  // 启动小号的游戏：是眼下该做的那一步时放在标题下面，当主按钮；别的时候跟在小号那一格里，那里已经写着是哪个渠道。
  const altKey = `xs-btn ${altActionFirst ? 'xs-btn--primary' : 'xs-btn--outline xs-btn--sm'}`;
  const altWord = altActionFirst
    ? zh
      ? `启动 ${altPlatform} 上的游戏`
      : `Start the game on ${altPlatform}`
    : underWay
      ? zh
        ? '再次启动'
        : 'Start it again'
      : zh
        ? '启动小号的游戏'
        : 'Start its game';
  const altWords = [altWord, zh ? '正在启动…' : 'Starting…'];
  const altAction = spectatorSession ? null : altBinding ? (
    <button
      type="button"
      className={altKey}
      aria-disabled={launching || isGameRunning}
      aria-busy={launching || undefined}
      title={isGameRunning ? (zh ? '小号的游戏已在运行。' : 'The alt’s game is already running.') : undefined}
      onClick={() => !launching && !isGameRunning && void launchAlt()}
    >
      <Swap words={altWords} now={altWords[launching ? 1 : 0]} />
    </button>
  ) : (
    <Link className={altKey} to="/player/accounts">
      {zh ? '前往记录小号' : 'Bind the alt'}
    </Link>
  );
  const copyWords = zh ? ['复制观战码', '已复制', '未能复制'] : ['Copy watch code', 'Copied', 'Could not copy'];
  const launchResult = launchNote && (
    <p className="xs-spec-result" role="status">
      {launchNote}
    </p>
  );

  /** 标题下面的那一步。小号已经在看，或者只差等它进房时，没有要做的。 */
  const nextStep = (): ReactNode => {
    if (accountMode === null) {
      return (
        <>
          <button type="button" className="xs-btn xs-btn--primary" onClick={() => setAccountMode('USER_OWNED')}>
            {zh ? '使用自己的小号' : 'Use my own alt'}
          </button>
          <button type="button" className="xs-btn xs-btn--quiet" onClick={() => setAccountMode('XINGSHU_MANAGED')}>
            {zh ? '使用星枢托管的账号' : 'Use a managed account'}
          </button>
        </>
      );
    }
    if (managedIdle) {
      return (
        <button type="button" className="xs-btn xs-btn--primary" onClick={() => setAccountMode('USER_OWNED')}>
          {zh ? '改用自己的小号' : 'Switch to my own alt'}
        </button>
      );
    }
    if (failed || underWay) return null;
    if (cannotFollow) {
      return (
        <Link className="xs-btn xs-btn--primary" to="/extensions/launcher">
          {zh ? '前往模组页查看' : 'See the Mods page'}
        </Link>
      );
    }
    if (altActionFirst) return altAction;
    // 小号就位了，只差主账号开游戏。当前选的这处游戏就是主账号的，才给这个按钮。
    return !mainSession && (!mainBinding || mainBinding.platformId === target.channel) ? (
      <>
        <LaunchHere />
        <LaunchSaid />
      </>
    ) : null;
  };
  const step = hasRoom ? null : nextStep();

  /** 标题下面那行字：还没开始用时说这一页是做什么的，开始以后说跟到哪一步了。 */
  const explaining = accountMode === null || managedIdle || (altActionFirst && (autoFollowState === 'IDLE' || autoFollowState === 'MAIN_MATCH_ENDED'));
  // 要进的就是主账号这一局时，房间和观战码下面那一栏里有，不再说一遍。
  const mainMatch = liveMatchContext(mainSession?.session);
  const joining = autoFollowContext.activeTarget;
  const sameMatch = !!joining && (joining.watchCode || joining.spectatorCode || '') === watchCode && (joining.internalRoomId ?? joining.roomId) === mainMatch?.internalRoomId;
  const followLine = !managedIdle && accountMode !== null && !cannotFollow && !failed && (
    <FollowStatus state={autoFollowState} context={autoFollowContext} recognised={isConnected || !spectatorSession} showTarget={!sameMatch} zh={zh} />
  );
  const issueNote = followIssue && !managedIdle && accountMode !== null && (
    <p className="xs-note xs-look-note">
      {pluginBlocks(followIssue, altIssue ? { zh: '让小号连接星枢', en: 'connecting the alt' } : { zh: '自动跟随主账号的对局', en: 'following your matches' }, zh)}
      {(hasRoom || !cannotFollow) && (
        <>
          {' '}
          <Link className="xs-look-note-link" to="/extensions/launcher">
            {zh ? '前往模组页查看' : 'See the Mods page'}
          </Link>
        </>
      )}
    </p>
  );

  if (!desktop || reading) {
    return (
      <div className="xs-page xs-spec">
        <div className="xs-page-main xs-look-main">
          <h1 className="xs-h-page">{headline}</h1>
        </div>
      </div>
    );
  }

  return (
    <div className="xs-page xs-spec">
      <div className="xs-page-main xs-look-main">
        <header className="xs-look-head">
          <h1 className="xs-h-page">{headline}</h1>
          {!hasRoom && (
            <>
              {explaining ? (
                <p className="xs-muted">
                  {zh
                    ? '用另一个账号（小号）观战你正在进行的对局，四家手牌会显示在这里。主账号照常游戏，无需退出。'
                    : 'A second account (your alt) spectates the match you are playing, and all four hands show up here. Your main account keeps playing as usual.'}
                </p>
              ) : (
                followLine
              )}
              {issueNote}
              {step && <div className="xs-look-actions">{step}</div>}
              {altActionFirst && launchResult}
            </>
          )}
          {hasRoom && !failed && (
            <p className="xs-muted" role="status">
              <span className="xs-dot xs-spec-dot" data-on={isConnected} aria-hidden="true" />
              {handsText(lifecycleState, isConnected, zh)}
            </p>
          )}
          {hasRoom && !isConnected && followLine}
          {failed && (
            <FollowFailed
              context={autoFollowContext}
              connected={isConnected}
              lead={hasRoom ? handsText(lifecycleState, isConnected, zh) : undefined}
              onRetry={() => void retryAutoFollow()}
              onManualJoin={(code) => void manualJoinAutoFollow(code)}
              onReset={resetAutoFollow}
              zh={zh}
            />
          )}
        </header>

        {hasRoom && <Hands room={roomState} connected={isConnected} mainPlayerId={livePlayerId(mainSession?.session)} zh={zh} />}

        <section aria-labelledby="xs-spec-sides">
          <div className="xs-look-section-head">
            <h2 className="xs-h-section" id="xs-spec-sides">
              {zh ? '两个账号的当前状态' : 'Where the two accounts are'}
            </h2>
            <button type="button" className="xs-btn xs-btn--quiet xs-btn--sm" aria-disabled={isRefreshing || undefined} aria-busy={isRefreshing || undefined} onClick={() => !isRefreshing && void manualRefresh()}>
              <Swap words={zh ? ['刷新', '正在刷新…'] : ['Check again', 'Checking…']} now={isRefreshing ? (zh ? '正在刷新…' : 'Checking…') : zh ? '刷新' : 'Check again'} />
            </button>
          </div>
          {hasRoom && issueNote}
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
                  <Swap words={copyWords} now={copyWords[copied === 'done' ? 1 : copied === 'failed' ? 2 : 0]} />
                </button>
              ) : null
            }
            spectatorAction={altActionFirst || accountMode === null ? null : altAction}
          />
          {!altActionFirst && launchResult}
          <div className="xs-rows xs-spec-more">
            {accountMode !== null && (
              <AccountChoice
                selectedMode={accountMode}
                onSelectMode={setAccountMode}
                userAccountInfo={userAccountInfo}
                managedAccountInfo={managedAccountInfo}
                onStartLocalValidation={startLocalManagedValidation}
                onAllocateSession={startLocalManagedValidation}
                isZh={zh}
              />
            )}
            <Link className="xs-row xs-spec-link" to="/player/accounts">
              <span className="xs-row-main">
                <span className="xs-row-title">{zh ? '哪个是主账号，哪个是小号' : 'Which account is which'}</span>
                <span className="xs-row-note">
                  {zh ? '在游戏账号页记录。两个账号需登录在不同渠道的游戏中，才能同时在线。' : 'Set on the Game accounts page. The two accounts have to be on different platforms to run at the same time.'}
                </span>
              </span>
              <Mark name="go" />
            </Link>
          </div>
        </section>

        <FollowDetails state={autoFollowState} context={autoFollowContext} epoch={roomState.epoch} sequence={roomState.sequenceNumber} zh={zh} />
      </div>
    </div>
  );
}
