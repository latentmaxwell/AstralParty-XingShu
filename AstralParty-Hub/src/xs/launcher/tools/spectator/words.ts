import type { AutoFollowState } from '../../../../services/autoFollowStateMachine';
import type { SpectatorLifecycleState } from '../../../../pages/spectator/spectatorTransition';

/** 平台的叫法。认不出的平台原样显示它的代号。 */
const PLATFORMS: Record<string, [zh: string, en: string]> = {
  STEAM_CN: ['Steam 国服', 'Steam CN'],
  STEAM_GLOBAL: ['Steam 国际服', 'Steam Global'],
  TAPTAP: ['TapTap', 'TapTap'],
  BILIBILI: ['B 站', 'Bilibili'],
  WEGAME: ['WeGame', 'WeGame'],
};

export function platformText(platformId: string | null | undefined, zh: boolean): string {
  if (!platformId) return zh ? '未知渠道' : 'unknown platform';
  const names = PLATFORMS[platformId];
  return names ? names[zh ? 0 : 1] : platformId;
}

export function matchKindText(kind: string | null | undefined, zh: boolean): string {
  if (kind === 'PVE') return zh ? '合作' : 'Co-op';
  if (kind === 'PVP') return zh ? '对战' : 'Versus';
  return zh ? '类型未知' : 'Kind unknown';
}

/** 自动跟随走到哪一步了，用一句话说。 */
export function followText(state: AutoFollowState, altPlatform: string, zh: boolean): string {
  switch (state) {
    case 'MAIN_IN_MATCH':
      return zh ? '检测到你已进入对局，正在准备让小号跟随。' : 'Saw you enter a match; getting the alt ready to follow.';
    case 'SPECTATOR_CLIENT_OFFLINE':
      return zh ? '你已在对局中，但小号的游戏尚未启动。' : 'You are in a match, but the alt’s game is not running.';
    case 'LAUNCHING_SPECTATOR_CLIENT':
      return zh ? `正在启动小号的游戏（${altPlatform}）。` : `Starting the alt’s game (${altPlatform}).`;
    case 'WAITING_SPECTATOR_RUNTIME':
      return zh ? '小号的游戏已启动，正在等待它连接星枢。' : 'The alt’s game is up; waiting for it to connect to XingShu.';
    case 'WAITING_SPECTATOR_LOGIN':
      return zh ? '小号的游戏已连接，正在等待登录完成。' : 'The alt’s game is connected; waiting for it to finish logging in.';
    case 'SPECTATOR_READY':
      return zh ? '小号已就位，即将进房。' : 'The alt is ready and about to join.';
    case 'AUTO_JOINING':
      return zh ? '已通知小号进入你的房间，正在等待它进入。' : 'Told the alt to join your room; waiting for it to get in.';
    case 'SPECTATING':
      return zh ? '小号已在你的对局中观战。' : 'The alt is spectating your match.';
    case 'AUTO_JOIN_FAILED':
      return zh ? '小号未能进入你的对局。' : 'The alt could not join your match.';
    case 'MAIN_MATCH_ENDED':
      return zh ? '本局已结束。你开始下一局时，小号会再次跟随。' : 'That match is over. The alt will follow again when you start the next one.';
    case 'IDLE':
    default:
      return zh ? '正在等待你进入对局。进入后，小号会自动跟随观战。' : 'Waiting for you to enter a match. The alt follows as soon as you do.';
  }
}

/** 手牌现在新不新。 */
export function handsText(lifecycle: SpectatorLifecycleState, connected: boolean, zh: boolean): string {
  if (!connected) return zh ? '小号已断开，这是断开前最后获取的手牌，可能已过时。' : 'The alt disconnected. This is the last thing it saw and may be out of date.';
  switch (lifecycle) {
    case 'STREAMING':
      return zh ? '实时更新中。' : 'Updating live.';
    case 'SNAPSHOT_STALE_IDLE':
      return zh ? '手牌已有一段时间没有变化，有新动作时会立即更新。' : 'No hand has changed for a while; this updates as soon as one does.';
    case 'SYNCHRONIZING':
      return zh ? '刚进房，正在同步。' : 'Just joined; syncing.';
    case 'SESSION_EPOCH_CHANGED':
      return zh ? '已开始新的一局，正在重新同步。' : 'A new match started; syncing again.';
    default:
      return zh ? '正在等待下一次更新。' : 'Waiting for the next update.';
  }
}
