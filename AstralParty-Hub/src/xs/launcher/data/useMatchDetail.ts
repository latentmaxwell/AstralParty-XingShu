import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { localDetailArgs, matchingCloudDetail } from '../../../shared/cloudLibrary';
import { matchDetailRefreshComplete } from '../../../shared/gameLibrary';
import type { LibraryAccount, MatchDetail, PlayedMatch } from '../../../shared/gameLibrary';
import type { LibraryState } from '../../../pages/player/LibraryUI';

const errorMessage = (e: unknown) => (typeof e === 'object' && e && 'message' in e ? String(e.message) : String(e));

/**
 * 读一局的详细结算：先看本机存没存过，没有就让游戏（或云端）去取，边取边更新。
 * 读取顺序和各种超时沿用旧的对局详情，只是从弹窗里搬出来。
 */
export function useMatchDetail(record: PlayedMatch, state: LibraryState, account: LibraryAccount) {
  const [detail, setDetail] = useState<MatchDetail | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [request, setRequest] = useState(0);
  const pid = account.snapshot.playerId;
  const platform = account.platform;
  const session = state.session;
  const args = localDetailArgs(account, record);

  useEffect(() => {
    if (!args) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const readLocal = async () => {
      const saved = await invoke<MatchDetail | null>('get_game_match_detail', args);
      if (saved && !matchingCloudDetail(record, account.snapshot.matches, saved, pid)) {
        throw new Error('账号或回放已变更，请刷新对战记录。');
      }
      return saved;
    };
    async function run() {
      setLoading(true);
      setError('');
      try {
        const localSaved = await readLocal();
        if (cancelled) return;
        if (state.isCloud && !session) {
          setDetail(localSaved);
          const cloudArgs = { time: record.time, heroId: record.heroId, mapId: record.mapId };
          const started = Date.now();
          const cloudPoll = async (first = false) => {
            const result = await invoke<{ detail: MatchDetail | null; pending: boolean }>('get_cloud_match_detail', { ...cloudArgs, readReplay: first });
            if (cancelled) return;
            const hasMetrics = (value: MatchDetail | null) => ['replay_settlement', 'game_settlement'].includes(value?.statsSource || '');
            const remote = matchingCloudDetail(record, account.snapshot.matches, result.detail, pid);
            setDetail(remote && (!hasMetrics(localSaved) || hasMetrics(remote)) ? remote : localSaved || remote);
            if (result.pending && Date.now() - started < 65000) {
              timer = setTimeout(
                () =>
                  void cloudPoll().catch((e) => {
                    if (!cancelled) {
                      setError(errorMessage(e));
                      setLoading(false);
                    }
                  }),
                1200,
              );
            } else setLoading(false);
          };
          await cloudPoll(true);
          return;
        }
        let next = localSaved;
        if (next?.status === 'ready' && !request) {
          setDetail(next);
          setLoading(false);
          return;
        }
        if (!session) {
          setDetail(next);
          setLoading(false);
          return;
        }
        const requestId = await invoke<string>('request_game_match_detail', { connectionId: session.connectionId, ...args });
        const started = Date.now();
        async function poll() {
          if (cancelled) return;
          try {
            next = await readLocal();
            if (cancelled) return;
            setDetail(next);
            if (matchDetailRefreshComplete(next, requestId)) {
              setLoading(false);
              void state.refresh();
              return;
            }
            if (Date.now() - started > 45000) {
              setError('游戏读取超时，请确认已进入大厅后重试。');
              setLoading(false);
              return;
            }
            timer = setTimeout(() => void poll(), 800);
          } catch (e) {
            if (!cancelled) {
              setError(errorMessage(e));
              setLoading(false);
            }
          }
        }
        await poll();
      } catch (e) {
        if (!cancelled) {
          setError(errorMessage(e));
          setLoading(false);
        }
      }
    }
    void run();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [platform, pid, record.time, record.heroId, record.mapId, record.replayId, args?.time, args?.heroId, args?.mapId, args?.replayId, session?.connectionId, request, state.isCloud]);

  return { detail, error, loading, reread: () => setRequest((value) => value + 1), canReread: Boolean(session) || state.isCloud };
}
