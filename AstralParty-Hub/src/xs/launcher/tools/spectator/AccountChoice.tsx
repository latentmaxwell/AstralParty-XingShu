import type { ManagedAccountInfo, UserOwnedAccountInfo } from '../../../../types/spectatorAccount';
import type { SpectatorAccountMode } from '../../../../pages/spectator/useSpectatorState';
import { Choice, SettingRow } from '../../controls';

/**
 * 用哪个号来观战：自己的小号，或者星枢托管的号。
 * 托管这一块的状态和说明全部来自服务本身（managedAccountInfo），这里不写死任何一种结果。
 */
export function AccountChoice({
  selectedMode,
  onSelectMode,
  userAccountInfo,
  managedAccountInfo,
  onStartLocalValidation,
  onAllocateSession,
  isZh = true,
}: {
  selectedMode: SpectatorAccountMode;
  onSelectMode: (mode: 'USER_OWNED' | 'XINGSHU_MANAGED') => void;
  userAccountInfo?: UserOwnedAccountInfo;
  managedAccountInfo?: ManagedAccountInfo;
  onStartLocalValidation?: () => void;
  onAllocateSession?: () => void;
  isZh?: boolean;
}) {
  const zh = isZh;
  const managedActive = selectedMode === 'XINGSHU_MANAGED';
  const managedStatus = managedAccountInfo?.status ?? 'SERVICE_NOT_CONFIGURED';
  const localValidation = managedAccountInfo?.executionMode === 'LOCAL_VALIDATION';
  const managedMessage = managedAccountInfo?.message || (zh ? '尚未获取托管服务的状态。' : 'The managed service has not reported its status yet.');
  const managedLabel =
    managedStatus === 'AVAILABLE'
      ? zh
        ? '可用（随时可分配）'
        : 'Available'
      : managedStatus === 'ERROR'
        ? zh
          ? '服务出错'
          : 'Service error'
        : managedStatus === 'SERVICE_NOT_CONFIGURED' || managedStatus === 'UNCONFIGURED'
          ? zh
            ? '服务尚未配置'
            : 'Service not configured'
          : managedStatus === 'IN_USE'
            ? zh
              ? '使用中'
              : 'In use'
            : managedStatus;

  const ownNote =
    selectedMode !== 'USER_OWNED'
      ? ''
      : userAccountInfo?.lastKnownPlayerId && !userAccountInfo.currentSessionPlayerId
        ? zh
          ? `上次识别的小号是 UID ${userAccountInfo.lastKnownPlayerId}。`
          : `The alt last seen was UID ${userAccountInfo.lastKnownPlayerId}.`
        : '';

  return (
    <>
      <SettingRow
        title={zh ? '观战账号' : 'Which account spectates'}
        note={
          selectedMode === null
            ? zh
              ? '选择后，你进入对局时，所选账号会自动跟随。'
              : 'Once chosen, this account follows you into every match.'
            : managedActive
              ? zh
                ? '由星枢提供一个账号代为观战。'
                : 'XingShu provides an account to spectate for you.'
              : zh
                ? `在另一个渠道的游戏中登录自己的小号，主账号无需退出。${ownNote}`
                : `Log your own alt in to the game on another platform; the main account stays logged in. ${ownNote}`
        }
        stack
      >
        <Choice<string>
          label={zh ? '观战账号' : 'Which account spectates'}
          value={selectedMode ?? ''}
          options={[
            ['USER_OWNED', zh ? '自己的小号' : 'My own alt'],
            ['XINGSHU_MANAGED', zh ? '星枢托管的账号' : 'A XingShu-managed account'],
          ]}
          onChange={(next) => onSelectMode(next as 'USER_OWNED' | 'XINGSHU_MANAGED')}
        />
      </SettingRow>

      {managedActive && (
        <div className="xs-spec-managed">
          <p className="xs-spec-managed-state">
            <span className="xs-tag xs-tag--plain">{managedLabel}</span>
            <span>{managedMessage}</span>
          </p>
          <p className="xs-muted xs-small">
            {zh
              ? '“本机托管验证”使用你记录的小号，在这台电脑上完整执行租用账号、自动跟随、同步手牌的流程，因此小号的游戏仍需保持运行。'
              : 'Local validation runs leasing, auto-follow and hand sync on this computer with your bound alt, so the alt’s game still has to be running.'}
          </p>
          {localValidation && managedAccountInfo?.sessionId && (
            <p className="xs-small">
              {zh
                ? `托管账号为 UID ${managedAccountInfo.allocatedPlayerId ?? '（尚未分配）'}，房间 #${managedAccountInfo.currentRoomId ?? '（尚未进入）'}。租约有效，请保持这个页面打开。`
                : `Managed account UID ${managedAccountInfo.allocatedPlayerId ?? '(none yet)'}, room #${managedAccountInfo.currentRoomId ?? '(none yet)'}. The lease stays valid while this page is open.`}
            </p>
          )}
          <div className="xs-chip-row">
            {(managedStatus !== 'AVAILABLE' || !localValidation) && (
              <button type="button" className="xs-btn xs-btn--outline xs-btn--sm" onClick={onStartLocalValidation} disabled={localValidation}>
                {localValidation ? (zh ? '本机托管验证已开启' : 'Local validation is on') : zh ? '开启本机托管验证' : 'Turn on local validation'}
              </button>
            )}
            {managedStatus === 'AVAILABLE' && (
              <button type="button" className="xs-btn xs-btn--primary xs-btn--sm" onClick={onAllocateSession}>
                {zh ? '申请托管观战会话' : 'Request a managed spectate session'}
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
}
