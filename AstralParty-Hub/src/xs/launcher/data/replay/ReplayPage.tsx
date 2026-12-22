import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { REPLAY_DROP_HINT, replayFileError } from '../../../../shared/replayDrop';
import { isTauriRuntime } from '../../../../shared/runtime';
import { analyzeReplayById, uploadReplayFile } from '../../../../shared/webCloudClient';
import {
  HISTORY_KEY,
  MAX_RECENT,
  ReplayHistoryWatch,
  ReplayNoteConflict,
  ReplaySession,
  historyKeyFor,
  readReplayHistory,
  removeReplayHistory,
  sameReplayRecord,
  toggleReplayFavorite,
  updateReplayNote,
  upsertReplayHistory,
  type ReplayHistoryRecord,
} from '../../../../pages/player/replay/replayHistory';
import {
  buildReplayLink,
  readReplayRoute,
  requestForReplayRoute,
  resolveReplayStep,
  type ReplayPageRequest,
} from '../../../../pages/player/replay/replayLink';
import { findReplayMoments } from '../../../../pages/player/replay/replayMoments';
import {
  DEFAULT_SERVER,
  formatDuration,
  formatTime,
  replayOutcome,
  replayReportPerspective,
  replayRoundLabel,
} from '../../../../pages/player/replay/replayShared';
import { Choice } from '../../controls';
import '../data.css';
import './replay.css';
import { Economy } from './Economy';
import { ChipsView, ExportView } from './Extras';
import { Overview } from './Overview';
import { momentFocus, type ReplayFocus } from './focus';
import { CopyLink, NoteInput, type Report, type ReplayView } from './parts';
import { Playback } from './Playback';

const VIEWS: Array<[ReplayView, string]> = [
  ['overview', '总览'],
  ['economy', '经济与转账'],
  ['board', '逐步回看'],
  ['chips', '筹码'],
  ['export', '导出'],
];

type Shelf = 'recent' | 'favorite' | 'notes';

/** 回放分析：给一个对局编号或一个 .rep 文件，把这一局摊开来看。 */
export default function ReplayPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { state: routeState, key: routeKey } = useLocation();
  const tabsRef = useRef<HTMLDivElement>(null);
  const request = useRef<ReplayPageRequest | null>(null);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const preservedRoute = useRef<{ baseKey: string; routeKey?: string; awaiting: boolean } | null>(null);
  const [session] = useState(() => new ReplaySession());
  const desktop = isTauriRuntime();
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [uploadHint, setUploadHint] = useState('');
  const { mid: queryMid, privateLink, invalid: invalidLink } = readReplayRoute(searchParams);

  const [replayInput, setReplayInput] = useState(queryMid);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState<{
    report: Report;
    source: ReplayHistoryRecord['source'];
    saved?: ReplayHistoryRecord;
    revision: number;
  } | null>(null);
  const report = loaded?.report;
  const outcome = report && replayOutcome(report);
  const moments = useMemo(() => (report ? findReplayMoments(report) : []), [report]);
  const shareUrl = report && loaded?.source === 'id' ? buildReplayLink(report) : null;
  const [view, setView] = useState<ReplayView>('overview');
  const [stepIndex, setStepIndex] = useState(0);
  /** 从名场面、转账、筹码跳到“一步一步看”时带着的那一段。 */
  const [focus, setFocus] = useState<ReplayFocus | null>(null);
  const [linkNotice, setLinkNotice] = useState('');
  const [dragging, setDragging] = useState(false);

  const [{ items: history, issue: historyIssue }, setHistory] = useState(readReplayHistory);
  const [shelf, setShelf] = useState<Shelf>('recent');
  const [removing, setRemoving] = useState<string | null>(null);

  const changeHistory = useCallback(
    (change: () => ReplayHistoryRecord[]) => {
      try {
        const items = change();
        session.retain(items);
        setHistory({ items, issue: '' });
        return items;
      } catch (problem) {
        setHistory((prev) => ({
          ...prev,
          issue: problem instanceof ReplayNoteConflict ? problem.message : '本机记录修改失败。请检查存储权限和剩余空间后重试。',
        }));
      }
    },
    [session],
  );

  const saveNote = (key: string, value: string, original: string) => !!changeHistory(() => updateReplayNote(key, value, original));

  useEffect(() => {
    const refresh = (event: StorageEvent) => {
      if (event.key !== HISTORY_KEY && event.key !== null) return;
      request.current?.watch?.observe(event);
      const snapshot = readReplayHistory();
      session.retain(snapshot.items);
      setHistory(snapshot);
    };
    const nativeDrop = () => {
      setPendingFile(null);
      setUploadHint('文件未上传。请点击“选择 .rep 文件”，确认后再上传。');
    };
    window.addEventListener('storage', refresh);
    window.addEventListener(REPLAY_DROP_HINT, nativeDrop);
    return () => {
      window.removeEventListener('storage', refresh);
      window.removeEventListener(REPLAY_DROP_HINT, nativeDrop);
    };
  }, [session]);

  const selectFile = (file: File) => {
    const issue = replayFileError(file);
    setError('');
    setUploadHint(issue);
    setPendingFile(issue ? null : file);
  };

  const applyReport = useCallback(
    (next: Report, source: ReplayHistoryRecord['source'], watch: ReplayHistoryWatch | null) => {
      // 从个人主页和名场面链接进来的，不往这台电脑的记录里写。
      let saved: ReplayHistoryRecord | undefined;
      if (watch) {
        const items = changeHistory(() => upsertReplayHistory(next, source, watch));
        saved = items && watch.saved;
        if (saved) session.remember(next, saved);
      }
      setLoaded((prev) => ({ report: next, source, saved, revision: (prev?.revision ?? 0) + 1 }));
      setStepIndex(0);
      setFocus(null);
      setView('overview');
      setError('');
      setPendingFile(null);
      setUploadHint('');
    },
    [changeHistory, session],
  );

  const runAnalysis = useCallback(
    async (input: File | string, fromLink = false) => {
      const mid = typeof input === 'string' ? input.trim() : null;
      if (mid === '') {
        setError('请先输入对局编号，或选择一个 .rep 文件。');
        return;
      }
      request.current?.controller.abort();
      const controller = new AbortController();
      const retryPrivate = privateLink && mid === queryMid;
      const watch = retryPrivate ? null : new ReplayHistoryWatch(history);
      request.current = { controller, watch, autoMid: fromLink ? mid : null };
      setLoading(true);
      setError('');
      try {
        const result =
          typeof input === 'string' ? await analyzeReplayById(input, DEFAULT_SERVER, controller.signal) : await uploadReplayFile(input, controller.signal);
        if (controller.signal.aborted) return;
        applyReport(result, mid ? 'id' : 'upload', watch);
        if (!mid) setReplayInput('');
        if (!fromLink && !retryPrivate) {
          setSearchParams(mid ? { mid, server: DEFAULT_SERVER } : {}, { replace: true, state: routeState });
        }
      } catch (problem) {
        if (!controller.signal.aborted) setError(problem instanceof Error ? problem.message : String(problem));
      } finally {
        if (request.current?.controller === controller) {
          request.current = null;
          setLoading(false);
        }
      }
    },
    [applyReport, privateLink, queryMid, routeState, setSearchParams, history],
  );

  useLayoutEffect(
    () => () => {
      request.current?.controller.abort();
      request.current = null;
    },
    [],
  );

  if (preservedRoute.current?.awaiting && privateLink && queryMid) {
    preservedRoute.current = { baseKey: preservedRoute.current.baseKey, routeKey, awaiting: false };
  }

  useLayoutEffect(() => {
    if (preservedRoute.current && !preservedRoute.current.awaiting && preservedRoute.current.routeKey === routeKey) return;
    preservedRoute.current = null;
    request.current = requestForReplayRoute(request.current, queryMid, privateLink);
    setLoading(!!request.current);
    setLinkNotice('');
    setReplayInput(queryMid);
    setPendingFile(null);
    setUploadHint('');
    setError(invalidLink ? '链接中的对局编号或服务器无效。请输入国服的对局编号。' : '');
    if (!queryMid) {
      // 去掉链接以后，表单里不能还留着上一个私人编号。自己选文件打开的那一局没有网址，留着。
      setLoaded((prev) => (!invalidLink && prev?.source === 'upload' ? prev : null));
      setView('overview');
      setStepIndex(0);
    } else {
      setLoaded((prev) => (prev?.source === 'id' && prev.report.replayId === queryMid ? prev : null));
    }
  }, [routeKey, queryMid, privateLink, invalidLink]);

  // 联网的事放到普通 effect 里排队。严格模式会把第一次挂载重放一遍，放在 layout effect 的定时器可能抢在清理之前触发。
  useEffect(() => {
    if (!queryMid || request.current || (loaded?.source === 'id' && report?.replayId === queryMid)) return;
    const timer = window.setTimeout(() => {
      if (!request.current) void runAnalysis(queryMid, true);
    }, 0);
    return () => window.clearTimeout(timer);
    // 只换了第几步时，下面用同一份报告去对。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeKey, queryMid, privateLink]);

  const selectStep = useCallback((index: number) => {
    setLinkNotice('');
    setStepIndex(Math.max(0, index));
  }, []);

  const jumpToStep = useCallback(
    (index: number, nextFocus: ReplayFocus | null = null) => {
      selectStep(index);
      setFocus(nextFocus);
      setView('board');
      tabsRef.current?.focus({ preventScroll: true });
    },
    [selectStep],
  );

  // “一步一步看”占满一屏。进到这个视图时把那排视图按钮顶到最上面，棋盘和进度条才都在屏幕里。
  useEffect(() => {
    if (view === 'board') tabsRef.current?.scrollIntoView({ block: 'start' });
  }, [view, focus]);

  const linked = loaded?.source === 'id' && report?.replayId === queryMid;
  // 每次跳转都重新定位并从头播放，哪怕是同一步。
  const playbackKey = routeKey === preservedRoute.current?.routeKey ? preservedRoute.current.baseKey : `${routeKey}:${loaded?.revision ?? 0}`;
  useEffect(() => {
    if (!linked || !report) return;
    const { index, notice } = resolveReplayStep(report, searchParams, moments);
    // 链接指向某个名场面时，把那一段也带上。
    const linkedMoment = index !== null ? moments.find((moment) => moment.stepIndex === index) : undefined;
    if (index !== null) jumpToStep(index, linkedMoment ? momentFocus(report, linkedMoment) : null);
    else setView('overview');
    setLinkNotice(notice);
    // 只在 playbackKey、报告或名场面变了的时候重新定位。删掉本机记录后把 history 置为 off，
    // playbackKey 故意保持不变，正在看的那一步不会跳走。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playbackKey, linked, report, jumpToStep, moments]);

  // 记录被删了（包括在别的窗口删的），正开着的这一局还能接着看；刷新这一条不能悄悄把记录又建回来。
  useEffect(() => {
    if (!linked || privateLink || loading || historyIssue || history.some((item) => item.key === historyKeyFor(queryMid, DEFAULT_SERVER, 'id'))) return;
    preservedRoute.current = { baseKey: playbackKey, awaiting: true };
    const params = new URLSearchParams(searchParams);
    params.set('history', 'off');
    setSearchParams(params, { replace: true, state: routeState });
  }, [linked, privateLink, loading, historyIssue, history, queryMid, playbackKey, searchParams, setSearchParams, routeState]);

  const recent = history.slice(0, MAX_RECENT);
  const favorites = history.filter((item) => item.favorite);
  const annotated = history.filter((item) => item.note.trim());
  const shelfItems = shelf === 'favorite' ? favorites : shelf === 'notes' ? annotated : recent;
  const saved = loaded?.saved;
  const activeEntry = saved && !(linked && privateLink) ? history.find((item) => sameReplayRecord(item, saved)) : undefined;

  const closeReport = () => {
    request.current?.controller.abort();
    request.current = null;
    setLoading(false);
    setLoaded(null);
    setReplayInput('');
    setLinkNotice('');
    setSearchParams({}, { replace: true, state: routeState });
  };

  const openFromHistory = (item: ReplayHistoryRecord) => {
    // 点下去的那一刻，别的窗口的改动可能还在路上，先读一遍最新的。
    const snapshot = readReplayHistory();
    if (!snapshot.items.some((current) => sameReplayRecord(current, item))) {
      session.retain(snapshot.items);
      setHistory(snapshot);
      return;
    }
    const cached = session.get(item.key);
    if (cached) {
      const byId = item.source === 'id';
      setReplayInput(byId ? item.replayId : '');
      const samePrivate = byId && privateLink && item.replayId === queryMid;
      applyReport(cached, item.source, samePrivate ? null : new ReplayHistoryWatch(history));
      if (samePrivate) return;
      setSearchParams(byId ? { mid: item.replayId, server: item.server } : {}, { replace: true, state: routeState });
      return;
    }
    if (item.source === 'upload') {
      fileInput.current?.click();
      return;
    }
    setReplayInput(item.replayId);
    void runAnalysis(item.replayId);
  };

  const filePicker = (
    <input
      ref={fileInput}
      type="file"
      accept=".rep"
      hidden
      onChange={(event) => {
        const file = event.target.files?.[0];
        if (file && !loading) selectFile(file);
        event.target.value = '';
      }}
    />
  );

  if (report && outcome) {
    const title = [report.meta.mapName, report.meta.difficultyName].filter(Boolean).join(' · ');
    return (
      <div className="xs-replay">
        <header className="xs-replay-head">
          <button type="button" className="xs-inline-link xs-replay-back xs-replay-noprint" onClick={closeReport}>
            查看其他对局
          </button>
          <h1 className="xs-h-page">
            {title}，{replayRoundLabel(report.meta.rounds)}，{outcome.label}。
          </h1>
          <p className="xs-muted">
            {replayReportPerspective(report)}，用时 {formatDuration(report.meta.durationSec)}，{report.meta.roomMode}，版本 {report.meta.version}，对局编号{' '}
            {report.replayId}。共 {report.steps.length} 步、{report.chipEvents.length} 次筹码选择。
          </p>
          <div className="xs-replay-headbar xs-replay-noprint">
            {shareUrl ? (
              <CopyLink key={shareUrl} url={shareUrl} context="本局" label="复制本局链接" />
            ) : (
              <span className="xs-muted xs-small">从文件导入的回放没有可分享的链接。</span>
            )}
            {activeEntry && (
              <>
                <button
                  type="button"
                  className="xs-btn xs-btn--outline xs-btn--sm"
                  aria-pressed={activeEntry.favorite}
                  onClick={() => changeHistory(() => toggleReplayFavorite(activeEntry.key))}
                >
                  {activeEntry.favorite ? '已收藏' : '收藏本局'}
                </button>
                <NoteInput key={activeEntry.key} current item={activeEntry} recent={recent.includes(activeEntry)} save={saveNote} />
              </>
            )}
          </div>
          {historyIssue && (
            <p className="xs-note xs-replay-noprint" role="alert">
              {historyIssue}
            </p>
          )}
          {error && (
            <p className="xs-note xs-replay-noprint" role="alert">
              解析失败：{error}
            </p>
          )}
        </header>

        <div className="xs-replay-tabs xs-replay-noprint" ref={tabsRef} tabIndex={-1}>
          <Choice
            label="查看本局的哪一部分"
            value={view}
            options={VIEWS}
            onChange={(next) => {
              setLinkNotice('');
              setView(next);
            }}
          />
          <span className="xs-muted xs-small">部分地图规则和卡牌效果在回放中记录不全，请以游戏内的回放为准。</span>
        </div>
        {linkNotice && (
          <p className="xs-note xs-replay-noprint" role="status">
            {linkNotice}
          </p>
        )}

        {view === 'overview' && <Overview key={loaded.revision} report={report} moments={moments} canShare={!!shareUrl} onJump={jumpToStep} />}
        {view === 'economy' && <Economy key={loaded.revision} report={report} onJump={jumpToStep} />}
        {view === 'board' && (
          <Playback
            key={playbackKey}
            report={report}
            moments={moments}
            canShare={!!shareUrl}
            stepIndex={stepIndex}
            onSelectStep={selectStep}
            focus={focus}
            onFocus={setFocus}
          />
        )}
        {view === 'chips' && <ChipsView report={report} onJump={jumpToStep} />}
        {view === 'export' && <ExportView report={report} />}
        {filePicker}
      </div>
    );
  }

  return (
    <div className="xs-page">
      <div className="xs-page-main">
        <header className="xs-look-head">
          <h1 className="xs-h-page">{loading ? '正在解析这一局…' : '想把哪一局摊开来看？'}</h1>
          <p className="xs-muted">
            输入对局编号，或选择一个 .rep 文件。对战局可查看谁领先、谁翻盘；合作局可查看任务进度和队友配合。
          </p>
        </header>

        <form
          className="xs-replay-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (!loading) void runAnalysis(replayInput);
          }}
        >
          <input
            type="text"
            className="xs-input"
            inputMode="numeric"
            placeholder="16 位对局编号，例如 1797253652230683"
            aria-label="对局编号"
            value={replayInput}
            onChange={(event) => setReplayInput(event.target.value)}
            disabled={loading}
          />
          <button type="submit" className="xs-btn xs-btn--primary" disabled={loading}>
            {loading ? '正在解析…' : '解析对局'}
          </button>
          {loading && (
            <button type="button" className="xs-btn xs-btn--outline" onClick={() => request.current?.controller.abort()}>
              取消
            </button>
          )}
        </form>

        <div
          className="xs-replay-file"
          data-dragging={dragging}
          onDragOver={(event) => {
            event.preventDefault();
            if (!desktop) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            const file = event.dataTransfer.files?.[0];
            if (file && !loading && !desktop) selectFile(file);
          }}
        >
          {filePicker}
          <button type="button" className="xs-btn xs-btn--outline xs-btn--sm" disabled={loading} onClick={() => fileInput.current?.click()}>
            选择 .rep 文件
          </button>
          <span className="xs-muted xs-small">文件需上传到星枢服务器解析，上传前会再次确认。从文件导入的回放没有分享链接。</span>
          {uploadHint && (
            <span className="xs-small" role="status">
              {uploadHint}
            </span>
          )}
          {pendingFile && (
            <span className="xs-replay-pending">
              <span>
                {pendingFile.name}，{Math.ceil(pendingFile.size / 1024)} KB
              </span>
              <button type="button" className="xs-btn xs-btn--primary xs-btn--sm" disabled={loading} onClick={() => void runAnalysis(pendingFile)}>
                上传并解析
              </button>
              <button type="button" className="xs-btn xs-btn--quiet xs-btn--sm" disabled={loading} onClick={() => setPendingFile(null)}>
                取消
              </button>
            </span>
          )}
        </div>

        {error && (
          <p className="xs-note" role="alert">
            解析失败：{error}
          </p>
        )}

        <section aria-labelledby="xs-replay-history">
          <h2 className="xs-h-section xs-page-section" id="xs-replay-history">
            本机查看记录
          </h2>
          {historyIssue && (
            <p className="xs-note" role="alert">
              {historyIssue}
            </p>
          )}
          {history.length === 0 ? (
            <p className="xs-muted">暂无查看记录。查看过的对局会记录在这里，下次可直接打开。</p>
          ) : (
            <div className="xs-data-list">
              <div className="xs-data-filters">
                <Choice
                  label="查看哪些记录"
                  value={shelf}
                  options={[
                    ['recent', `最近 ${recent.length}`],
                    ['favorite', `收藏 ${favorites.length}`],
                    ['notes', `有备注 ${annotated.length}`],
                  ]}
                  onChange={setShelf}
                />
                <span className="xs-muted xs-small">
                  仅保存在本机，保留最近 {MAX_RECENT} 局；已收藏和有备注的对局另行保留。
                </span>
              </div>
              {shelfItems.length === 0 ? (
                <p className="xs-look-empty xs-muted">{shelf === 'favorite' ? '暂无收藏的对局。' : shelf === 'notes' ? '暂无带备注的对局。' : '最近没有查看记录。'}</p>
              ) : (
                <ul className="xs-rows">
                  {shelfItems.map((item) => {
                    const needsFile = item.source === 'upload' && !session.has(item.key);
                    return (
                      <li key={item.key} className="xs-row xs-replay-history">
                        <span className={`xs-tile${item.favorite ? ' xs-tile--on' : ''}`} aria-hidden="true">
                          {[...item.mapName.trim()][0] || '局'}
                        </span>
                        <span className="xs-row-main">
                          <span className="xs-row-title">
                            {[item.mapName, item.difficultyName].filter(Boolean).join(' · ')}，{item.outcomeLabel || '对局结束'}
                          </span>
                          <span className="xs-row-note">
                            {item.source === 'upload' ? '从文件导入' : '国服'}，{item.replayId}，{replayRoundLabel(item.rounds)}，{formatTime(item.savedAt)}
                          </span>
                          {item.playersSummary && <span className="xs-muted xs-small">{item.playersSummary}</span>}
                          <NoteInput item={item} recent={recent.includes(item)} save={saveNote} />
                        </span>
                        <span className="xs-replay-actions">
                          <button type="button" className="xs-btn xs-btn--primary xs-btn--sm" disabled={loading} onClick={() => openFromHistory(item)}>
                            {needsFile ? '重新选择文件' : '打开'}
                          </button>
                          <button
                            type="button"
                            className="xs-btn xs-btn--outline xs-btn--sm"
                            aria-pressed={item.favorite}
                            onClick={() => changeHistory(() => toggleReplayFavorite(item.key))}
                          >
                            {item.favorite ? '已收藏' : '收藏'}
                          </button>
                          {removing === item.key ? (
                            <>
                              <button
                                type="button"
                                className="xs-btn xs-btn--outline xs-btn--sm"
                                onClick={() => {
                                  setRemoving(null);
                                  changeHistory(() => removeReplayHistory(item.key));
                                }}
                              >
                                确认删除
                              </button>
                              <button type="button" className="xs-btn xs-btn--quiet xs-btn--sm" onClick={() => setRemoving(null)}>
                                取消
                              </button>
                            </>
                          ) : (
                            <button type="button" className="xs-btn xs-btn--quiet xs-btn--sm" onClick={() => setRemoving(item.key)}>
                              删除
                            </button>
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </section>
      </div>

      <aside className="xs-page-side xs-data-side">
        <section aria-labelledby="xs-replay-where">
          <h2 className="xs-h-section" id="xs-replay-where">
            如何找到对局编号
          </h2>
          <p className="xs-muted">游戏内的对局记录中，每一局都有一个 16 位的对局编号，复制到这里即可。也可以从星枢的对战记录中直接打开一局。</p>
          <Link className="xs-link" to="/player/matches">
            前往对战记录选择对局
          </Link>
        </section>
        <section aria-labelledby="xs-replay-what">
          <h2 className="xs-h-section" id="xs-replay-what">
            可查看的内容
          </h2>
          <ul className="xs-replay-points">
            <li>本局的名场面，点击可跳转到棋盘上对应的一步</li>
            <li>每位玩家的伤害、经济、筹码，以及逐轮走势</li>
            <li>谁向谁转了星币，哪些轮次可到店但未去</li>
            <li>整局逐步回放，可保存为网页、图片或打印</li>
          </ul>
        </section>
      </aside>
    </div>
  );
}
