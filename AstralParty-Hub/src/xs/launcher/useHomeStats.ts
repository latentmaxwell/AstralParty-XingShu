import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { mergeCloudLibrary } from '../../shared/cloudLibrary';
import type { LibraryAccount } from '../../shared/gameLibrary';
import { readNativeLibrary, type NativeLibrary } from '../../shared/profileLibrary';
import { profileRequests } from '../../shared/profileRequests';
import { isTauriRuntime } from '../../shared/runtime';

/**
 * 当前游戏账号的累计战绩（多少局、赢了多少局），主页和数据页共用。
 * 本机资料和云端同步的资料合并后再取；读不到就返回空。
 */

export const STATS_WEB_URL = 'https://astralparty-xingshu.lanxichaxu.cn/xingshu-hub/stats';

export interface Career {
  name: string;
  matches: number;
  wins: number;
}

const CAREER_CACHE_KEY = 'xingshu.home.career.v1';

/** 上次读到的战绩，按玩家编号存。回到首页时先显示它，避免卡片跳一下。 */
function readCachedCareer(uid: number | null): Career | null {
  if (uid == null) return null;
  try {
    const raw = localStorage.getItem(CAREER_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { uid?: string; career?: Career };
    if (parsed.uid !== String(uid) || !parsed.career) return null;
    const { name, matches, wins } = parsed.career;
    if (typeof matches !== 'number' || typeof wins !== 'number' || matches <= 0) return null;
    return { name: String(name ?? ''), matches, wins };
  } catch {
    return null;
  }
}

function writeCachedCareer(uid: number | null, career: Career | null) {
  try {
    if (uid != null && career) localStorage.setItem(CAREER_CACHE_KEY, JSON.stringify({ uid: String(uid), career }));
    else localStorage.removeItem(CAREER_CACHE_KEY);
  } catch {
    /* 存不了就算了，下次重新读 */
  }
}

function pickCareer(accounts: LibraryAccount[], uid: number | null): Career | null {
  // 只认当前登录的游戏账号；没登录或对不上时不显示，避免把别的账号的战绩当成“我的”。
  if (uid == null) return null;
  const chosen = accounts.find(
    // 云端资料里的玩家编号可能是字符串，统一转成字符串再比（资料页也是这么比的）。
    (a) => String(a.snapshot.playerId) === String(uid) && a.official?.career && a.official.career.matches > 0,
  );
  if (!chosen?.official?.career) return null;
  return {
    name: chosen.snapshot.name,
    matches: chosen.official.career.matches,
    wins: chosen.official.career.wins,
  };
}

export function useCareer(uid: number | null): Career | null {
  const [career, setCareer] = useState<Career | null>(() => readCachedCareer(uid));

  useEffect(() => {
    return profileRequests.subscribePrivate((change) => {
      if (change === 'session') {
        setCareer(null);
        writeCachedCareer(null, null);
      }
    });
  }, []);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    if (uid == null) {
      setCareer(null);
      return;
    }
    const controller = new AbortController();
    setCareer(readCachedCareer(uid));
    // 累计战绩在云端同步的那份资料里，和本机的合并后再取。
    void Promise.allSettled([
      invoke<LibraryAccount[]>('get_game_library'),
      readNativeLibrary(() => invoke<NativeLibrary>('get_cloud_game_library'), controller.signal),
    ]).then(([local, remote]) => {
      if (controller.signal.aborted) return;
      const accounts = mergeCloudLibrary(
        local.status === 'fulfilled' ? local.value : [],
        remote.status === 'fulfilled' ? remote.value.account ?? null : null,
      );
      // 还没有同步过账号资料时，不显示“我的战绩”。
      const fresh = pickCareer(accounts, uid);
      if (fresh) {
        setCareer(fresh);
        writeCachedCareer(uid, fresh);
      } else if (local.status === 'fulfilled' && remote.status === 'fulfilled') {
        // 两边都读成功却没有战绩，才认为确实没有；读取失败时保留上次的数字。
        setCareer(null);
        writeCachedCareer(uid, null);
      }
    });
    return () => {
      controller.abort();
    };
  }, [uid]);

  return career;
}
