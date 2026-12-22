import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  DIFFICULTY_OPTIONS,
  OFFICIAL_MODES,
  SPEED_OPTIONS,
  THINK_TIME_OPTIONS,
  UPGRADE_PLAN_OPTIONS,
  buildInviteCopyText,
  getMapForMode,
  getModeSpec,
} from '../../../pages/room/roomTemplateData';
import { SettingRow, SwitchRow } from '../controls';
import { useLaunch } from '../launchController';
import { useLaunchNotes } from '../launchNotes';
import { pluginBlocks } from '../pluginIssue';
import { useRoom, type RoomController, type RoomPlayer } from './useRoom';
import './tools.css';

/** 几选一：一排描边小按钮，选中的填满。选项的 id 是数字，所以不用 controls 里按字符串写的那个。 */
function Pick<T extends { id: number }>({
  label,
  value,
  options,
  text,
  disabled,
  onChange,
  extra,
}: {
  label: string;
  value: number;
  options: readonly T[];
  text: (option: T) => string;
  disabled?: boolean;
  onChange: (id: number) => void;
  extra?: (option: T) => ReactNode;
}) {
  return (
    <div className="xs-chip-row" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          className="xs-btn xs-btn--outline xs-btn--sm"
          aria-pressed={value === option.id}
          disabled={disabled}
          onClick={() => {
            if (value !== option.id) onChange(option.id);
          }}
        >
          {text(option)}
          {extra?.(option)}
        </button>
      ))}
    </div>
  );
}

function useCopy() {
  const [copied, setCopied] = useState('');
  const copy = (key: string, text: string) => {
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(key);
      window.setTimeout(() => setCopied((current) => (current === key ? '' : current)), 1800);
    });
  };
  return { copied, copy };
}

/** 房间规则：没进房间时是“要开一个什么样的房”，进了房间以后房主可以接着改。 */
function Rules({ room, zh, blocked }: { room: RoomController; zh: boolean; blocked: boolean }) {
  const { draft, setDraft, mode, maps, map, inRoom, isHost, inLobby, busy } = room;
  const locked = inRoom && !isHost;
  const name = <T extends { label: string; enLabel: string }>(option: T) => (zh ? option.label : option.enLabel);

  return (
    <section aria-labelledby="xs-room-rules">
      <h2 className="xs-h-section xs-page-section" id="xs-room-rules">
        {inRoom ? (zh ? '房间规则' : 'Room rules') : zh ? '新房间的规则' : 'What kind of room'}
      </h2>
      {locked && (
        <p className="xs-muted xs-tool-lead">{zh ? '只有房主可以更改规则，以下是房间当前的设置。' : 'Only the host can change the rules. These are the current settings.'}</p>
      )}
      <div className="xs-rows">
        <SettingRow title={zh ? '玩法' : 'Mode'} note={inRoom ? (zh ? '退出房间后才能更换玩法。' : 'Leave the room to switch mode.') : undefined} stack>
          <Pick
            label={zh ? '玩法' : 'Mode'}
            value={draft.modeId}
            options={OFFICIAL_MODES}
            text={(option) => (zh ? option.name : option.enName)}
            disabled={inRoom}
            onChange={room.pickMode}
            extra={(option) =>
              room.modeOpen[option.id] === false ? (
                <span className="xs-tag xs-tag--plain xs-room-flag">{zh ? '未开放' : 'Closed'}</span>
              ) : option.seasonal ? (
                <span className="xs-tag xs-room-flag">{zh ? '限时' : 'Event'}</span>
              ) : null
            }
          />
        </SettingRow>
        <SettingRow title={zh ? '地图' : 'Map'} stack>
          <Pick
            label={zh ? '地图' : 'Map'}
            value={map.id}
            options={maps}
            text={(option) => (zh ? option.name : option.enName)}
            disabled={locked}
            onChange={(id) =>
              setDraft((previous) => ({
                ...previous,
                mapId: id,
                skipStory: maps.find((item) => item.id === id)?.hasStory ? previous.skipStory : false,
              }))
            }
          />
        </SettingRow>
        {mode.hasDifficulty && (
          <SettingRow
            title={zh ? '难度' : 'Difficulty'}
            note={zh ? '最高难度只在官方限时活动期间开放，平时创建会被游戏拒绝。' : 'The top difficulty only opens during limited official events.'}
          >
            <Pick
              label={zh ? '难度' : 'Difficulty'}
              value={draft.difficulty}
              options={DIFFICULTY_OPTIONS}
              text={name}
              disabled={locked}
              onChange={(id) => setDraft((previous) => ({ ...previous, difficulty: id }))}
            />
          </SettingRow>
        )}
        {mode.hasUpgrade && (
          <SettingRow title={zh ? '升级星币方案' : 'Star coin plan'} stack>
            <Pick
              label={zh ? '升级星币方案' : 'Star coin plan'}
              value={draft.upgradePlan}
              options={UPGRADE_PLAN_OPTIONS}
              text={name}
              disabled={locked}
              onChange={(id) => setDraft((previous) => ({ ...previous, upgradePlan: id }))}
            />
          </SettingRow>
        )}
        <SettingRow title={zh ? '思考时间' : 'Think time'}>
          <Pick
            label={zh ? '思考时间' : 'Think time'}
            value={draft.timePlan}
            options={THINK_TIME_OPTIONS}
            text={name}
            disabled={locked}
            onChange={(id) => setDraft((previous) => ({ ...previous, timePlan: id }))}
          />
        </SettingRow>
        <SettingRow title={zh ? '对局速度' : 'Game speed'}>
          <Pick
            label={zh ? '对局速度' : 'Game speed'}
            value={draft.speedType}
            options={SPEED_OPTIONS}
            text={name}
            disabled={locked}
            onChange={(id) => setDraft((previous) => ({ ...previous, speedType: id }))}
          />
        </SettingRow>
        <SettingRow title={zh ? '房间标签' : 'Room tag'} note={zh ? '其他玩家可在大厅列表中看到。' : 'Shown to others in the lobby list.'} stack>
          <Pick
            label={zh ? '房间标签' : 'Room tag'}
            value={draft.roomLabel}
            options={mode.labels}
            text={name}
            disabled={locked}
            onChange={(id) => setDraft((previous) => ({ ...previous, roomLabel: id }))}
          />
        </SettingRow>
        {map.hasStory && (
          <SwitchRow
            title={zh ? `跳过“${map.name}”的开场剧情` : `Skip the story intro on ${map.enName}`}
            checked={draft.skipStory}
            disabled={locked}
            onChange={(next) => setDraft((previous) => ({ ...previous, skipStory: next }))}
          />
        )}
        {!inRoom && (
          <SettingRow title={zh ? '房间名' : 'Room name'} note={zh ? '留空则按你的昵称自动命名。' : 'Leave empty to use a default based on your nickname.'}>
            <input
              className="xs-input xs-room-field"
              value={draft.roomName}
              maxLength={36}
              aria-label={zh ? '房间名' : 'Room name'}
              onChange={(event) =>
                setDraft((previous) => ({
                  ...previous,
                  roomName: event.target.value,
                }))
              }
            />
          </SettingRow>
        )}
        <SettingRow title={zh ? '密码' : 'Password'} note={zh ? '留空即为公开房，任何人都可加入。最多 12 位。' : 'Leave empty for a public room. Up to 12 characters.'}>
          <input
            className="xs-input xs-room-field"
            value={draft.password}
            maxLength={12}
            disabled={locked}
            aria-label={zh ? '房间密码' : 'Room password'}
            onChange={(event) =>
              setDraft((previous) => ({
                ...previous,
                password: event.target.value.slice(0, 12),
              }))
            }
          />
        </SettingRow>
      </div>
      {!locked && (
        <div className="xs-chip-row xs-room-submit">
          {inRoom ? (
            <button type="button" className="xs-btn xs-btn--outline" disabled={Boolean(busy)} onClick={() => void room.modify()}>
              {busy === 'modify' ? (zh ? '正在发送到游戏…' : 'Sending…') : zh ? '将改动应用到房间' : 'Apply these changes to the room'}
            </button>
          ) : (
            <button type="button" className="xs-btn xs-btn--primary" disabled={!inLobby || Boolean(busy)} onClick={() => void room.create()}>
              {busy === 'create' ? (zh ? '正在创建房间…' : 'Creating…') : zh ? '在游戏中创建房间' : 'Create the room in game'}
            </button>
          )}
          {!inRoom && !inLobby && !blocked && <span className="xs-muted xs-small">{zh ? '游戏进入大厅后才能创建。' : 'Available once the game is in the lobby.'}</span>}
        </div>
      )}
    </section>
  );
}

function Seat({ index, player, room, zh }: { index: number; player: RoomPlayer | undefined; room: RoomController; zh: boolean }) {
  const [armed, setArmed] = useState(false);
  const locked = room.snapshot?.hasPwd;
  if (!player) {
    return (
      <li className="xs-row xs-set-row xs-room-seat" data-empty="true">
        <span className="xs-tile xs-room-seat-tile" aria-hidden="true">
          {index + 1}
        </span>
        <div className="xs-row-main">
          <span className="xs-row-note">{zh ? `空位，${locked ? '凭密码可加入' : '任何人都可加入'}` : `Open seat, ${locked ? 'password needed' : 'anyone can join'}`}</span>
        </div>
      </li>
    );
  }
  // 人机没有自己的编号，游戏不认“移出人机”这条指令，所以不给按钮。
  const kickable = room.isHost && !player.isSelf && !player.isHost && player.playerId > 0;
  const kicking = room.busy === `kick:${player.playerId}`;
  return (
    <li className="xs-row xs-set-row xs-room-seat">
      <span className={`xs-tile xs-room-seat-tile${player.isSelf ? ' xs-tile--on' : ''}`} aria-hidden="true">
        {index + 1}
      </span>
      <div className="xs-row-main">
        <span className="xs-row-title">
          {player.name || (zh ? `玩家 ${player.playerId}` : `Player ${player.playerId}`)}
          {player.isSelf && <span className="xs-tag xs-tag--plain xs-room-flag">{zh ? '你' : 'You'}</span>}
          {player.isHost && <span className="xs-tag xs-room-flag">{zh ? '房主' : 'Host'}</span>}
          {player.isBot && <span className="xs-tag xs-tag--plain xs-room-flag">{zh ? '人机' : 'Bot'}</span>}
        </span>
        <span className="xs-row-note">
          {[
            player.isHost ? '' : player.ready ? (zh ? '已准备' : 'Ready') : zh ? '未准备' : 'Not ready',
            player.playerId > 0 ? `UID ${player.playerId}` : '',
            player.level > 0 ? `Lv.${player.level}` : '',
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </div>
      {kickable && (
        <div className="xs-set-side">
          <button
            type="button"
            className="xs-btn xs-btn--outline xs-btn--sm"
            disabled={Boolean(room.busy)}
            onBlur={() => setArmed(false)}
            onClick={() => {
              if (!armed) {
                setArmed(true);
                return;
              }
              setArmed(false);
              void room.kick(player);
            }}
          >
            {kicking ? (zh ? '正在移出…' : 'Removing…') : armed ? (zh ? '再次点击，移出房间' : 'Click again to remove') : zh ? '移出' : 'Remove'}
          </button>
        </div>
      )}
    </li>
  );
}

/** 已经在房间里：谁在、怎么把人叫来、什么时候开。 */
function Current({ room, zh }: { room: RoomController; zh: boolean }) {
  const { snapshot, isHost, busy, invite } = room;
  const { copied, copy } = useCopy();
  const [leaving, setLeaving] = useState(false);
  if (!snapshot) return null;
  const seats = Math.max(4, snapshot.maxPlayers || 4);
  const roomMode = getModeSpec(snapshot.mode);
  const roomMap = getMapForMode(roomMode.id, snapshot.mapId);

  return (
    <section aria-labelledby="xs-room-people">
      <h2 className="xs-h-section xs-page-section" id="xs-room-people">
        {zh ? '房间成员' : 'Who is here'}
      </h2>
      <p className="xs-muted xs-tool-lead">
        {[
          snapshot.name,
          zh ? roomMode.name : roomMode.enName,
          zh ? roomMap.name : roomMap.enName,
          snapshot.hasPwd ? (snapshot.roomPwd ? (zh ? `密码 ${snapshot.roomPwd}` : `password ${snapshot.roomPwd}`) : zh ? '有密码' : 'locked') : zh ? '公开房' : 'public',
          isHost ? (zh ? '你是房主' : 'you are the host') : zh ? `房主 UID ${snapshot.masterId}` : `host UID ${snapshot.masterId}`,
        ]
          .filter(Boolean)
          .join(zh ? '，' : ', ')}
      </p>
      <div className="xs-chip-row xs-room-actions">
        {isHost && (
          <button type="button" className="xs-btn xs-btn--primary" disabled={Boolean(busy)} onClick={() => void room.start()}>
            {busy === 'start' ? (zh ? '正在开始…' : 'Starting…') : zh ? '开始对局' : 'Start the match'}
          </button>
        )}
        {invite && (
          <button type="button" className="xs-btn xs-btn--outline" onClick={() => copy('invite', buildInviteCopyText(invite, zh))}>
            {copied === 'invite' ? (zh ? '邀请已复制' : 'Invite copied') : zh ? '复制邀请' : 'Copy invite'}
          </button>
        )}
        <button type="button" className="xs-btn xs-btn--outline" onClick={() => copy('id', String(snapshot.roomId))}>
          {copied === 'id' ? (zh ? '房间号已复制' : 'Number copied') : zh ? '仅复制房间号' : 'Copy number only'}
        </button>
        <button
          type="button"
          className="xs-btn xs-btn--quiet"
          disabled={Boolean(busy)}
          onBlur={() => setLeaving(false)}
          onClick={() => {
            if (!leaving) {
              setLeaving(true);
              return;
            }
            setLeaving(false);
            void room.exit();
          }}
        >
          {busy === 'exit' ? (zh ? '正在退出…' : 'Leaving…') : leaving ? (zh ? '再次点击，退出房间' : 'Click again to leave') : zh ? '退出房间' : 'Leave the room'}
        </button>
      </div>
      <ul className="xs-rows xs-room-seats">
        {Array.from({ length: seats }, (_, index) => (
          <Seat key={index} index={index} player={snapshot.players.find((player) => player.slot === index)} room={room} zh={zh} />
        ))}
        {isHost && (
          <li>
            <SwitchRow
              title={zh ? '开始时用人机补满空位' : 'Fill empty seats with bots on start'}
              note={zh ? '人数不足时也可直接开始。' : 'Start even when seats are empty.'}
              checked={room.fillBots}
              onChange={room.setFillBots}
            />
          </li>
        )}
      </ul>
    </section>
  );
}

/** 右栏：找别人的房间。只能看和复制房间号，进房间还是在游戏里进。 */
function Others({ room, zh, hasAccount }: { room: RoomController; zh: boolean; hasAccount: boolean }) {
  const [query, setQuery] = useState('');
  const { copied, copy } = useCopy();
  const { search } = room;
  return (
    <aside className="xs-page-side xs-room-side" aria-labelledby="xs-room-others">
      <h2 className="xs-h-section" id="xs-room-others">
        {zh ? '查找其他房间' : 'Find other rooms'}
      </h2>
      {!hasAccount ? (
        <p className="xs-muted xs-small">
          {zh ? '查看官方大厅中的房间，需先在' : 'To browse official lobby rooms, sign in on '}
          <Link className="xs-look-foot-link" to="/player/accounts">
            {zh ? '游戏账号' : 'Game accounts'}
          </Link>
          {zh ? '页登录。未登录也不影响自己开房。' : '. Creating your own room works without it.'}
        </p>
      ) : (
        <>
          <form
            className="xs-tool-send"
            onSubmit={(event) => {
              event.preventDefault();
              void room.find(query);
            }}
          >
            <input
              className="xs-input"
              inputMode="numeric"
              value={query}
              placeholder={zh ? '输入房间号' : 'Room number'}
              aria-label={zh ? '要查找的房间号' : 'Room number to look up'}
              onChange={(event) => setQuery(event.target.value)}
            />
            <button type="submit" className="xs-btn xs-btn--outline" disabled={room.busy === 'search'}>
              {room.busy === 'search' ? (zh ? '正在查找…' : 'Looking…') : zh ? '查找此房间' : 'Look it up'}
            </button>
          </form>
          {search && (
            <p className="xs-small xs-room-found" role="status">
              {search.found
                ? zh
                  ? `房间 #${search.roomId} 正在等待玩家，${search.isPwd ? '需要密码' : '无需密码'}。`
                  : `Room #${search.roomId} is waiting, ${search.isPwd ? 'password needed' : 'no password'}.`
                : search.error || (zh ? `未找到房间 #${search.roomId}，可能已开始对局或已解散。` : `Room #${search.roomId} was not found. It may have started or closed.`)}
              {search.found && (
                <button type="button" className="xs-btn xs-btn--quiet xs-btn--sm" onClick={() => copy(`found:${search.roomId}`, search.roomId)}>
                  {copied === `found:${search.roomId}` ? (zh ? '已复制' : 'Copied') : zh ? '复制房间号' : 'Copy number'}
                </button>
              )}
            </p>
          )}

          <div className="xs-look-section-head xs-room-lobby-head">
            <span className="xs-muted xs-small">{zh ? '官方大厅中等待玩家的房间' : 'Rooms waiting in the official lobby'}</span>
            <button type="button" className="xs-btn xs-btn--quiet xs-btn--sm" disabled={room.lobbyLoading} onClick={() => void room.reloadLobby()}>
              {room.lobbyLoading ? (zh ? '正在刷新…' : 'Refreshing…') : zh ? '刷新' : 'Refresh'}
            </button>
          </div>
          <Pick
            label={zh ? '选择要查看的玩法' : 'Mode to browse'}
            value={room.lobbyMode}
            options={OFFICIAL_MODES}
            text={(option) => (zh ? option.name : option.enName)}
            onChange={room.setLobbyMode}
          />
          {room.lobbyError ? (
            <p className="xs-note xs-look-note" role="alert">
              {zh ? `读取大厅列表失败：${room.lobbyError}` : `Could not load the lobby: ${room.lobbyError}`}
            </p>
          ) : room.lobbyRooms.length === 0 ? (
            <p className="xs-look-empty xs-muted">
              {room.lobbyLoading
                ? zh
                  ? '正在查询官方服务器…'
                  : 'Asking the official server…'
                : zh
                  ? '这个玩法暂无等待玩家的公开房。'
                  : 'No public rooms are waiting in this mode right now.'}
            </p>
          ) : (
            <ul className="xs-rows xs-room-lobby">
              {room.lobbyRooms.map((item) => (
                <li className="xs-row xs-set-row" key={item.roomId}>
                  <div className="xs-row-main">
                    <span className="xs-row-title">
                      {item.name || (zh ? `房间 ${item.roomId}` : `Room ${item.roomId}`)}
                      <span className="xs-muted xs-small xs-room-count">
                        {item.playerCount}/{item.maxPlayers}
                      </span>
                      {item.hasPwd && <span className="xs-tag xs-tag--plain xs-room-flag">{zh ? '需密码' : 'Locked'}</span>}
                    </span>
                    <span className="xs-row-note">
                      {[
                        `#${item.roomId}`,
                        item.mapName,
                        item.difficultyName,
                        item.speedName ? (zh ? `${item.speedName}局` : item.speedName) : '',
                        item.roomLabelName && item.roomLabelName !== '无标签' ? item.roomLabelName : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </div>
                  <div className="xs-set-side">
                    <button type="button" className="xs-btn xs-btn--outline xs-btn--sm" onClick={() => copy(`lobby:${item.roomId}`, item.roomId)}>
                      {copied === `lobby:${item.roomId}` ? (zh ? '已复制' : 'Copied') : zh ? '复制房间号' : 'Copy number'}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="xs-muted xs-small">
            {zh ? '这里仅供查看。加入房间需复制房间号，在游戏中加入。' : 'Read-only. To join one, copy its number and join from inside the game.'}
          </p>
        </>
      )}
    </aside>
  );
}

/**
 * 星枢开房：在正在运行的游戏里直接建房、改规则、移人、开局。
 * 页面第一句话说现在卡在哪一步；没在房间里就先选规则，在房间里就先看人。
 */
export function RoomPage() {
  const launch = useLaunch();
  const { zh, installationId } = launch;
  const hasAccount = Boolean(launch.account);
  const room = useRoom(installationId, hasAccount, zh);
  const { error, conflict } = useLaunchNotes();
  const { state, snapshot, inLobby, inRoom, isHost, notice } = room;
  // 开房要靠游戏里的星枢插件。游戏已经连上星枢的，说明插件在起作用。
  const issue = state?.connected ? null : launch.pluginIssue;
  const running = launch.action === 'running' || Boolean(state?.connected);
  // 游戏开着，插件却还没装：这一次的游戏里没有星枢，等不到连接，要退出重开。
  const startedWithout = running && !state?.connected && launch.disk?.state === 'installable';
  // 进了大厅也开不了的，不能再说“先让游戏进入大厅”。
  const cannot = startedWithout || (issue !== null && issue.kind !== 'files');

  const people = snapshot ? `${snapshot.players.length}/${snapshot.maxPlayers || 4}` : '';
  const headline = !room.desktop
    ? zh
      ? '开房要在电脑上的星枢里用。'
      : 'Rooms are run from the desktop app.'
    : inRoom && snapshot
      ? isHost
        ? zh
          ? `你的房间 #${snapshot.roomId} 开着，现在 ${people} 人。`
          : `Your room #${snapshot.roomId} is open, ${people} players.`
        : zh
          ? `你在房间 #${snapshot.roomId} 里，现在 ${people} 人。`
          : `You are in room #${snapshot.roomId}, ${people} players.`
      : inLobby
        ? zh
          ? '游戏已经在大厅了，开个什么房？'
          : 'The game is in the lobby. What room shall we open?'
        : state?.connected
          ? zh
            ? '游戏现在不在大厅，回到大厅才能开房。'
            : 'The game is not in the lobby. Go back there to open a room.'
          : cannot
            ? zh
              ? '现在还不能开房。'
              : 'Rooms are not available right now.'
            : zh
              ? '先让游戏进入大厅，才能开房。'
              : 'Get the game to the lobby first.';
  const lead = !room.desktop
    ? ''
    : inRoom
      ? zh
        ? '将邀请发给朋友，人到齐后在此开始对局。'
        : 'Send the invite to friends and start here once everyone is in.'
      : zh
        ? '房间直接在游戏中创建：星枢将你选择的规则发送给正在运行的游戏，创建完成后这里会显示房间号和各个座位。'
        : 'Rooms are created inside the running game: XingShu sends your rules to it, then shows the room number and seats here.';

  const waiting = room.desktop && !inLobby;
  const launching = launch.busy;
  // 从这里启动能解决的才给启动按钮：版本或渠道不支持时，启动了也开不了房。
  const canLaunch = !running && (!issue || issue.kind === 'files' || issue.kind === 'resource');
  const failed = conflict ?? error;

  return (
    <div className="xs-page">
      <div className="xs-page-main xs-look-main">
        <header className="xs-look-head">
          <h1 className="xs-h-page">{headline}</h1>
          {lead && <p className="xs-muted">{lead}</p>}
          {waiting && (
            <div className="xs-chip-row xs-room-wait">
              {canLaunch && (
                <button
                  type="button"
                  className="xs-btn xs-btn--primary"
                  disabled={launching || (Boolean(installationId) && launch.action === 'checking')}
                  onClick={() => (installationId ? void launch.launch('both') : launch.setLocationOpen(true))}
                >
                  {!installationId ? (zh ? '选择游戏位置' : 'Pick the game folder') : launching ? (zh ? '正在启动…' : 'Launching…') : zh ? '启动游戏' : 'Launch game'}
                </button>
              )}
              <span className="xs-muted xs-small">
                {issue
                  ? pluginBlocks(issue, { zh: '开房', en: 'rooms' }, zh)
                  : startedWithout
                    ? zh
                      ? '正在运行的游戏没有安装星枢插件。请退出游戏，再从这里启动。'
                      : 'The running game does not have the XingShu plugin. Quit it, then launch it from here.'
                    : running
                      ? zh
                        ? '游戏正在运行。在游戏中登录并回到大厅后，这里会自动变为可开房。'
                        : 'The game is running. Sign in and return to the main lobby; this page will unlock by itself.'
                      : zh
                        ? '需带星枢插件启动，星枢才能向游戏发送指令。'
                        : 'It needs to start with the XingShu plugin so commands can reach the game.'}{' '}
                {issue && (
                  <Link className="xs-inline-link" to="/extensions/launcher">
                    {zh ? '前往模组页查看' : 'See the Mods page'}
                  </Link>
                )}
              </span>
            </div>
          )}
          {waiting && !running && !launching && failed && (
            <p className="xs-note xs-look-note" role="alert">
              {failed.line}{' '}
              <Link className="xs-look-note-link" to={conflict ? '/extensions/launcher' : '/dashboard'}>
                {conflict ? (zh ? '前往模组页处理' : 'Sort it out on the Mods page') : zh ? '前往主页处理' : 'Sort it out on the home page'}
              </Link>
            </p>
          )}
          {state?.playerId && state.playerId > 0 ? (
            <p className="xs-muted xs-small xs-look-facts">{zh ? `游戏当前登录的是 UID ${state.playerId}。` : `The game is signed in as UID ${state.playerId}.`}</p>
          ) : null}
          {notice && (
            <p className="xs-note xs-look-note xs-room-notice" role={notice.bad ? 'alert' : 'status'}>
              <span>{notice.text}</span>
              {notice.modeClosed && room.draft.modeId !== 4 && !inRoom && (
                <button
                  type="button"
                  className="xs-btn xs-btn--outline xs-btn--sm"
                  onClick={() => {
                    room.pickMode(4);
                    room.setNotice(null);
                  }}
                >
                  {zh ? '切换为合作挑战' : 'Switch to Co-op'}
                </button>
              )}
            </p>
          )}
        </header>

        {inRoom && <Current room={room} zh={zh} />}
        {room.desktop && <Rules room={room} zh={zh} blocked={cannot} />}
      </div>

      {room.desktop && <Others room={room} zh={zh} hasAccount={hasAccount} />}
    </div>
  );
}
