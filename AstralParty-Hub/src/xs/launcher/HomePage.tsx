import { useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import updateBuild from '../../../src-tauri/src/update_build.json';
import { useAppUpdateState } from '../../shared/appUpdateStore';
import { isLauncherPreview } from '../../shared/runtime';
import { CareerBlock, CareerEmpty } from './CareerBlock';
import { useLaunch } from './launchController';
import { useLaunchNotes, type LaunchNote } from './launchNotes';
import { ModsNotices, useNoticeScope } from './ModActions';
import { PRESETS_PATH, PresetChips, presetSummary } from './ModPresets';
import { CORE_KEY, useMods } from './modsController';
import { useCareer } from './useHomeStats';

/**
 * 启动器主页（第二版）。
 * 左边：一句话说清现在的状态，下面只在真有事时列出“等你处理”的事。
 * 右边：我的战绩（胜率），和一键换一整套开关的模组方案。启动按钮在窗口底部的启动栏里。
 */

export function HomePage() {
  const launch = useLaunch();
  const mods = useMods();
  useNoticeScope();
  const { zh, installationId, disk, session, account } = launch;
  const navigate = useNavigate();
  const update = useAppUpdateState();
  const { career, reading } = useCareer(account ? Number(account.uid) || null : null);
  const count = mods.enabledCount;
  const { error, conflict, plugin } = useLaunchNotes();
  // 星枢插件装不上时，已启用的模组里有几个会受影响。
  const blocked = mods.blockedCount;
  // 这个版本多半不能从星枢启动，没有受影响的模组也要说。游戏已经开着就不用了。
  const officialOnly = Boolean(launch.pluginIssue?.officialOnly) && !session?.running;
  // 没有启用要靠插件的模组时，启动不会去装插件，冲突就不碍事。
  const stuck = launch.conflict && blocked > 0;

  // -- 标题：一句完整的话说现在的状态 --------------------------------------
  const attention: [string, string] = zh ? ['有件事', '需要你看一下。'] : ['Something needs', 'your attention.'];
  const headline: [string, string?] = !installationId
    ? launch.target.busy
      ? zh ? ['正在找游戏，', '稍等一下。'] : ['Looking for the game.']
      : zh ? ['先告诉星枢，', '游戏装在哪。'] : ['First, tell XingShu', 'where the game lives.']
    : launch.busy
      ? zh ? ['正在启动，', '马上就好。'] : ['Launching,', 'almost there.']
      : error || stuck
        ? attention
        : session?.runtimeVersion
          ? zh ? ['游戏正在运行，', '星枢已经连上。'] : ['The game is running', 'and XingShu is connected.']
          : session?.running
            ? zh ? ['游戏正在运行。'] : ['The game is running.']
            : launch.action === 'checking' || (!mods.ready && mods.loading)
              ? zh ? ['正在检查游戏，', '稍等一下。'] : ['Checking the game.']
              : blocked > 0 && launch.pluginIssue
                ? zh ? [`有 ${blocked} 个模组`, `${launch.pluginIssue.effect}。`] : [`${blocked} of your mods`, `${launch.pluginIssue.effect}.`]
                : officialOnly
                  ? attention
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
  const todos: Array<Omit<LaunchNote, 'line'>> = [];
  if (!installationId && !launch.target.busy) {
    todos.push({
      key: 'game',
      title: zh ? '尚未找到游戏' : 'Game not found yet',
      note: zh ? '星枢需要知道《吉星派对》的安装位置，选择一次后会自动记住。' : 'XingShu needs to know where Astral Party is installed.',
      action: zh ? '选择游戏位置' : 'Pick the folder',
      run: () => launch.setLocationOpen(true),
    });
  }
  if (error) todos.push(error);
  if (conflict && stuck) todos.push(conflict);
  if (plugin && (blocked > 0 || officialOnly)) todos.push(plugin);
  if (launch.uidMismatch) {
    todos.push({
      key: 'uid',
      title: zh ? '游戏与星枢登录的游戏账号不一致' : 'Game and XingShu use different game accounts',
      note: zh ? '如需查看自己的战绩和云端资料，请切换为同一个游戏账号。' : 'Use the same account to see your stats.',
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
      note: zh ? `当前安装的是 ${launch.installedComponentVersion ?? '旧版'}，更新约需半分钟。` : `Installed: ${launch.installedComponentVersion ?? 'older'}.`,
      action: zh ? '立即更新' : 'Upgrade now',
      run: () => void mods.installCore(),
    });
  }
  if (mods.updatableCount > 0) {
    todos.push({
      key: 'mod-updates',
      title: zh ? `${mods.updatableCount} 个模组有新版本` : `${mods.updatableCount} mods have updates`,
      note: zh ? '在模组页找到标有“有新版本”的模组，点击“更新”即可。' : 'Open the ones tagged “Update” on the Mods page.',
      action: zh ? '前往模组页' : 'Open Mods',
      run: () => navigate('/extensions/launcher'),
    });
  }
  if (mods.adaptCount > 0) {
    todos.push({
      key: 'mod-adapt',
      title: zh ? `${mods.adaptCount} 个模组需重新适配` : `${mods.adaptCount} mods need re-adapting`,
      note: zh ? '在模组页找到标有“需重新适配”的模组，查看其中说明的原因。' : 'Look for the ones tagged “Needs re-adapting” on the Mods page. Each one says why.',
      action: zh ? '前往模组页' : 'Open Mods',
      run: () => navigate('/extensions/launcher'),
    });
  }
  if (!isLauncherPreview && update.result?.available && update.result.release) {
    todos.push({
      key: 'app-update',
      title: zh ? `启动器有新版本 ${update.result.release.version}` : `Launcher ${update.result.release.version} is available`,
      note: zh ? `当前版本 ${update.result.currentVersion}，更新约需一分钟。` : `You are on ${update.result.currentVersion}.`,
      action: zh ? '更新启动器' : 'Update',
      run: () => navigate('/settings'),
    });
  }

  // 更新插件、检查冲突文件是在左边点的，进度和结果也显示在左边；切换方案的显示在右边的方案下面。
  const aboutCore = (mods.progress ? mods.pendingKey : mods.notice?.about?.key) === CORE_KEY;
  const resultAtPresets = mods.presets.length > 0 && !aboutCore;
  // 事情多、窗口小的时候，左边的结果会落在看不见的地方，出来时滚过去。
  const resultRef = useRef<HTMLDivElement>(null);
  const working = Boolean(mods.progress);
  useEffect(() => {
    if (aboutCore) resultRef.current?.scrollIntoView({ block: 'nearest' });
  }, [aboutCore, mods.notice, working]);

  const todoTitle = zh
    ? todos.length === 1 ? '有一件事需要你处理' : todos.length === 2 ? '有两件事需要你处理' : `有 ${todos.length} 件事需要你处理`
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
                {zh ? '更改渠道或游戏位置' : 'Change edition or folder'}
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
                  <button type="button" className="xs-btn xs-btn--outline" disabled={Boolean(mods.pendingKey) || launch.busy || todo.waiting} onClick={todo.run}>
                    {todo.action}
                  </button>
                </div>
              ))}
            </div>
          )}
          <div className="xs-mods-status xs-home-result" aria-live="polite" ref={resultRef}>
            {!resultAtPresets && <ModsNotices />}
          </div>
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
          {career ? <CareerBlock career={career} zh={zh} /> : <CareerEmpty reading={reading} />}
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
                {resultAtPresets && <ModsNotices />}
              </div>
              <span className="xs-muted">
                {mods.presetDrift.length > 0
                  ? zh
                    ? `${presetSummary(mods)}可在“管理方案”中保存或撤销。`
                    : `${presetSummary(mods)} Save or undo them under Manage.`
                  : zh
                    ? `选择方案即可切换整套模组开关${launch.waitsForPlugin ? '' : '，下次启动游戏时生效'}。`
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
