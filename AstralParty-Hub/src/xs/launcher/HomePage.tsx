import { Link, useNavigate } from 'react-router-dom';
import updateBuild from '../../../src-tauri/src/update_build.json';
import { useAppUpdateState } from '../../shared/appUpdateStore';
import { openPlatformAuthModal, usePlatformAccount } from '../../shared/platformAccountClient';
import { isLauncherPreview } from '../../shared/runtime';
import { CareerBlock } from './CareerBlock';
import { useLaunch } from './launchController';
import { ModsNotices, useNoticeScope } from './ModActions';
import { PRESETS_PATH, PresetChips, presetSummary } from './ModPresets';
import { useMods } from './modsController';
import { useCareer } from './useHomeStats';

/**
 * 启动器主页（第二版）。
 * 左边：一句话说清现在的状态，下面只在真有事时列出“等你处理”的事。
 * 右边：我的战绩（胜率），和一键换一整套开关的模组方案。启动按钮在窗口底部的启动栏里。
 */

interface Todo {
  key: string;
  title: string;
  note: string;
  action: string;
  run: () => void;
}

export function HomePage() {
  const launch = useLaunch();
  const mods = useMods();
  useNoticeScope();
  const { zh, installationId, disk, session, account } = launch;
  const navigate = useNavigate();
  const update = useAppUpdateState();
  const { user } = usePlatformAccount();
  const career = useCareer(account ? Number(account.uid) || null : null);
  const count = mods.enabledCount;

  // -- 标题：一句完整的话说现在的状态 --------------------------------------
  const headline: [string, string?] = !installationId
    ? launch.target.busy
      ? zh ? ['正在找游戏，', '稍等一下。'] : ['Looking for the game.']
      : zh ? ['先告诉星枢，', '游戏装在哪。'] : ['First, tell XingShu', 'where the game lives.']
    : launch.activeError
      ? zh ? ['有件事', '需要你看一下。'] : ['Something needs', 'your attention.']
      : launch.busy
        ? zh ? ['正在启动，', '马上就好。'] : ['Launching,', 'almost there.']
        : session?.runtimeVersion
          ? zh ? ['游戏正在运行，', '星枢已经连上。'] : ['The game is running', 'and XingShu is connected.']
          : session?.running
            ? zh ? ['游戏正在运行。'] : ['The game is running.']
            : launch.action === 'checking' || (!mods.ready && mods.loading)
              ? zh ? ['正在检查游戏，', '稍等一下。'] : ['Checking the game.']
              : count > 0
                ? zh ? ['一切就绪，', `${count} 个模组已经待命。`] : ['All set.', `${count} mods are standing by.`]
                : zh ? ['一切就绪，', '这次不带模组。'] : ['All set', 'for a vanilla launch.'];

  const facts = [
    launch.installedComponentVersion && (zh ? `星枢插件 ${launch.installedComponentVersion}` : `Plugin ${launch.installedComponentVersion}`),
    disk?.gameVersion && (zh ? `吉星派对 ${disk.gameVersion}` : `Astral Party ${disk.gameVersion}`),
    launch.channelShort,
    isLauncherPreview ? (zh ? '本地预览' : 'Local preview') : zh ? `启动器 ${updateBuild.version}` : `Launcher ${updateBuild.version}`,
  ].filter(Boolean);

  // -- 等你处理的事：只有真有事才出现，而且能当场办的就当场办 ----------------
  const todos: Todo[] = [];
  if (!installationId && !launch.target.busy) {
    todos.push({
      key: 'game',
      title: zh ? '还没找到游戏' : 'Game not found yet',
      note: zh ? '星枢需要知道《吉星派对》装在哪，选一次以后就记住了。' : 'XingShu needs to know where Astral Party is installed.',
      action: zh ? '选择游戏位置' : 'Pick the folder',
      run: () => launch.setLocationOpen(true),
    });
  }
  if (launch.activeError) {
    todos.push({
      key: 'error',
      title: launch.conflict
        ? zh ? '游戏目录里有会和星枢冲突的文件' : 'Files in the game folder conflict with XingShu'
        : zh ? '检查或启动时出了问题' : 'Checking or launching failed',
      note: launch.conflict
        ? zh ? `${launch.activeError} 星枢可以先把它们备份起来再安装，以后随时能还原。` : `${launch.activeError} XingShu can back them up first.`
        : launch.activeError,
      action: launch.conflict ? (zh ? '备份后安装' : 'Back up and install') : zh ? '重新检测' : 'Rescan',
      run: () => (launch.conflict ? void mods.installCore(true) : void launch.refresh()),
    });
  }
  if (launch.uidMismatch) {
    todos.push({
      key: 'uid',
      title: zh ? '游戏里登录的账号和星枢账号不是同一个' : 'Game and XingShu accounts differ',
      note: zh ? '想看自己的战绩和云端资料，要换成同一个游戏账号。' : 'Use the same account to see your stats.',
      action: zh ? '查看账号' : 'View accounts',
      run: () => navigate(`/player/accounts?platform=${launch.target.channel}`),
    });
  }
  if (launch.componentUpdate) {
    todos.push({
      key: 'plugin-update',
      title: zh
        ? `星枢插件有新版本${launch.availableComponentVersion ? ` ${launch.availableComponentVersion}` : ''}`
        : `Plugin update${launch.availableComponentVersion ? ` ${launch.availableComponentVersion}` : ''} available`,
      note: zh ? `现在装的是 ${launch.installedComponentVersion ?? '旧版'}，升级大约半分钟。` : `Installed: ${launch.installedComponentVersion ?? 'older'}.`,
      action: zh ? '现在升级' : 'Upgrade now',
      run: () => void mods.installCore(),
    });
  }
  if (mods.updatableCount > 0) {
    todos.push({
      key: 'mod-updates',
      title: zh ? `${mods.updatableCount} 个模组有新版本` : `${mods.updatableCount} mods have updates`,
      note: zh ? '在模组页点开带“有新版本”的那几个，按“更新”就行。' : 'Open the ones tagged “Update” on the Mods page.',
      action: zh ? '去模组页' : 'Open Mods',
      run: () => navigate('/extensions/launcher'),
    });
  }
  if (mods.adaptCount > 0) {
    todos.push({
      key: 'mod-adapt',
      title: zh ? `${mods.adaptCount} 个模组要重新适配` : `${mods.adaptCount} mods need re-adapting`,
      note: zh ? '游戏更新后资源变了。在模组页找带“要重新适配”的那几个，看它写的原因。' : 'Game resources changed. Look for the ones tagged “Needs re-adapting” on the Mods page.',
      action: zh ? '去模组页' : 'Open Mods',
      run: () => navigate('/extensions/launcher'),
    });
  }
  if (!isLauncherPreview && update.result?.available && update.result.release) {
    todos.push({
      key: 'app-update',
      title: zh ? `启动器有新版本 ${update.result.release.version}` : `Launcher ${update.result.release.version} is available`,
      note: zh ? `现在是 ${update.result.currentVersion}，更新大约一分钟。` : `You are on ${update.result.currentVersion}.`,
      action: zh ? '更新启动器' : 'Update',
      run: () => navigate('/settings'),
    });
  }

  const todoTitle = zh
    ? todos.length === 1 ? '有一件事等你处理' : todos.length === 2 ? '有两件事等你处理' : `有 ${todos.length} 件事等你处理`
    : todos.length === 1 ? 'One thing needs you' : `${todos.length} things need you`;

  return (
    <div className="xs-home">
      <div className="xs-home-main">
        <div className="xs-home-hero">
          <h1 className="xs-h1">
            {headline[0]}
            {headline[1] && (
              <>
                <br />
                {headline[1]}
              </>
            )}
          </h1>
          <p className="xs-muted xs-home-facts">
            {facts.join(' · ')}
            {installationId && (
              <button type="button" className="xs-link xs-home-change" disabled={launch.busy} onClick={() => launch.setLocationOpen(true)}>
                {zh ? '换渠道或游戏位置' : 'Change edition or folder'}
              </button>
            )}
          </p>
        </div>

        <section aria-label={zh ? '待处理' : 'To do'}>
          <h2 className="xs-h-section xs-home-section-title">
            {todos.length ? todoTitle : zh ? '没有需要你处理的事' : 'Nothing needs your attention'}
          </h2>
          {todos.length > 0 && (
            <div className="xs-rows">
              {todos.map((todo) => (
                <div key={todo.key} className="xs-row">
                  <div className="xs-row-main">
                    <span className="xs-row-title">{todo.title}</span>
                    <span className="xs-row-note">{todo.note}</span>
                  </div>
                  <button type="button" className="xs-btn xs-btn--outline" disabled={Boolean(mods.pendingKey) || launch.busy} onClick={todo.run}>
                    {todo.action}
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <div className="xs-home-side">
        <section className="xs-home-block" aria-label={zh ? '我的战绩' : 'My record'}>
          <div className="xs-home-block-head">
            <h2 className="xs-h-section">{zh ? '我的战绩' : 'My record'}</h2>
            <Link to="/data" className="xs-link">
              {zh ? '完整数据' : 'All data'}
            </Link>
          </div>
          {career ? (
            <CareerBlock career={career} zh={zh} />
          ) : (
            <>
              <div className="xs-cells" aria-hidden="true">
                {Array.from({ length: 12 }, (_, index) => (
                  <span key={index} />
                ))}
              </div>
              <span className="xs-muted">
                {!user
                  ? zh ? '登录星枢并绑定游戏账号，这里就会显示你打了多少局、胜率多少。' : 'Sign in and link your game account to see your matches and win rate here.'
                  : !account
                    ? zh ? '启动一次游戏，星枢认出你的游戏账号后，这里就会显示你的胜率。' : 'Launch the game once so XingShu can recognise your account.'
                    : zh ? '还没读到这个账号的战绩，打完一局再回来看看。' : 'No record for this account yet. Check back after a match.'}
              </span>
              {!user && (
                <button type="button" className="xs-btn xs-btn--outline xs-home-side-btn" onClick={() => openPlatformAuthModal('login')}>
                  {zh ? '登录星枢' : 'Sign in'}
                </button>
              )}
            </>
          )}
        </section>

        <section className="xs-home-block" aria-label={zh ? '模组方案' : 'Mod presets'}>
          <div className="xs-home-block-head">
            <h2 className="xs-h-section">{zh ? '模组方案' : 'Mod presets'}</h2>
            {mods.presets.length > 0 && (
              <Link to={PRESETS_PATH} className="xs-link">
                {zh ? '管理方案' : 'Manage'}
              </Link>
            )}
          </div>
          {mods.presets.length > 0 ? (
            <>
              <div className="xs-chip-row">
                <PresetChips disabled={launch.busy} />
              </div>
              <div className="xs-mods-status xs-home-preset-result" aria-live="polite">
                <ModsNotices />
              </div>
              <span className="xs-muted">
                {mods.presetDrift.length > 0
                  ? zh
                    ? `${presetSummary(mods)}可在“管理方案”中保存或撤销。`
                    : `${presetSummary(mods)} Save or undo them under Manage.`
                  : zh
                    ? '选择方案即可切换整套模组开关，下次启动游戏时生效。'
                    : 'One click swaps the whole set of switches.'}
              </span>
            </>
          ) : (
            <>
              <span className="xs-muted">
                {zh
                  ? '可将常用的模组开关组合保存为方案，例如“日常对局”“直播”，之后在此一键切换。'
                  : 'Save sets of switches as presets, like “Casual” or “Streaming”, and swap them here in one click.'}
              </span>
              <Link to={PRESETS_PATH} className="xs-btn xs-btn--outline xs-home-side-btn">
                {zh ? '新建方案' : 'Create a preset'}
              </Link>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
