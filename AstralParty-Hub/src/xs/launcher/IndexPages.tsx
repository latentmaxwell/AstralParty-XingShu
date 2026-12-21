import { Link } from 'react-router-dom';
import { openPlatformAuthModal, usePlatformAccount } from '../../shared/platformAccountClient';
import { openExternalUrl } from '../../shared/runtime';
import { CareerBlock } from './CareerBlock';
import { useLaunch } from './launchController';
import { STATS_WEB_URL, useCareer, useHotHeroes, type HotHeroes } from './useHomeStats';

/**
 * “数据”和“工具与记录”两页：都是一张清单，每行一件事，说清点进去能做什么。
 * 具体的工具页面还是原来的，从这里进去。
 */

interface Entry {
  to?: string;
  run?: () => void;
  zh: string;
  en: string;
  noteZh: string;
  noteEn: string;
  actionZh?: string;
  actionEn?: string;
}

function EntryRows({ entries, zh }: { entries: Entry[]; zh: boolean }) {
  return (
    <div className="xs-rows">
      {entries.map((entry) => {
        const body = (
          <>
            <span className="xs-row-main">
              <span className="xs-row-title">{zh ? entry.zh : entry.en}</span>
              <span className="xs-row-note">{zh ? entry.noteZh : entry.noteEn}</span>
            </span>
            <span className="xs-entry-go" aria-hidden="true">
              {entry.actionZh ? (zh ? entry.actionZh : entry.actionEn) : '→'}
            </span>
          </>
        );
        return entry.to ? (
          <Link key={entry.zh} to={entry.to} className="xs-row xs-entry">
            {body}
          </Link>
        ) : (
          <button key={entry.zh} type="button" className="xs-row xs-entry" onClick={entry.run}>
            {body}
          </button>
        );
      })}
    </div>
  );
}

/** 数据页右栏下半：最近 7 天全服出场最多的五个角色。条的长短是和第一名比出来的。 */
function HotHeroesBlock({ hot, zh }: { hot: HotHeroes; zh: boolean }) {
  const top = Math.max(...hot.heroes.map((hero) => hero.pickRate), 0.1);
  const first = hot.heroes[0];
  return (
    <section className="xs-hot" aria-labelledby="xs-hot-title">
      <h2 className="xs-h-section" id="xs-hot-title">
        {zh ? '大家最近在玩谁' : 'Who everyone is playing'}
      </h2>
      <p className="xs-hot-lead">
        {zh
          ? `最近 ${hot.days} 天${hot.matches > 0 ? `全服 ${hot.matches.toLocaleString()} 局里` : '全服的对局里'}，${first.name} 出场最多。`
          : `${first.name} is the most picked across ${hot.matches > 0 ? `${hot.matches.toLocaleString()} matches` : 'all matches'} in the last ${hot.days} days.`}
      </p>
      <ol className="xs-hot-list">
        {hot.heroes.map((hero, index) => (
          <li key={hero.heroId} data-first={index === 0}>
            <span className="xs-hot-rank" aria-hidden="true">
              {index + 1}
            </span>
            <span className="xs-hot-name">{hero.name}</span>
            <span className="xs-hot-rate">{hero.pickRate.toFixed(1)}%</span>
            <span className="xs-hot-track" aria-hidden="true">
              <span style={{ width: `${Math.max(2, (hero.pickRate / top) * 100)}%` }} />
            </span>
          </li>
        ))}
      </ol>
      <span className="xs-muted xs-small">
        {zh ? '出场率：每 100 个上场的角色里有几个是它。' : 'Pick rate: how many of every 100 characters played were this one.'}{' '}
        <button type="button" className="xs-link xs-inline-link" onClick={() => void openExternalUrl(STATS_WEB_URL)}>
          {zh ? '在网页看全部角色的出场率和胜率' : 'See every character on the web'}
        </button>
      </span>
    </section>
  );
}

export function DataPage() {
  const launch = useLaunch();
  const { zh, account } = launch;
  const { user } = usePlatformAccount();
  const career = useCareer(account ? Number(account.uid) || null : null);
  const { hot, loading: hotLoading } = useHotHeroes();

  const mine: Entry[] = [
    { to: '/player/matches', zh: '对战记录', en: 'Match history', noteZh: '每一局的结果、对手和详细数据，还有你的胜率和常用角色', noteEn: 'Every match with details, plus your win rate and most-played characters' },
    { to: '/player/replay', zh: '回放分析', en: 'Replay analysis', noteZh: '输入对局编号或拖入回放文件，一轮一轮看', noteEn: 'Enter a match ID or drop a replay file and step through it' },
    { to: '/player/profile', zh: '玩家资料', en: 'Player profiles', noteZh: '你的账号和收藏，也能按 UID 查别的玩家', noteEn: 'Your account and collection, plus lookup of any player by UID' },
    {
      run: () => void openExternalUrl(STATS_WEB_URL),
      zh: '全服统计',
      en: 'Global stats',
      noteZh: '所有玩家近期的角色出场率和胜率，在网页里打开',
      noteEn: 'Pick and win rates across all players, opens in the browser',
      actionZh: '在网页打开',
      actionEn: 'Open in browser',
    },
  ];
  const codex: Entry[] = [
    { to: '/player/characters', zh: '角色', en: 'Characters', noteZh: '技能、成长、羁绊、皮肤和档案', noteEn: 'Skills, growth, bond, skins and profile' },
    { to: '/player/cards', zh: '卡牌', en: 'Cards', noteZh: '每张卡的效果、费用和异画', noteEn: 'Every card’s effect, cost and alternate art' },
    { to: '/player/chips', zh: '筹码', en: 'Chips', noteZh: '筹码的品质和效果', noteEn: 'Chip tiers and effects' },
    { to: '/player/maps', zh: '地图与场地', en: 'Maps', noteZh: '每张地图的玩法和场地效果', noteEn: 'Rules and field effects for each map' },
  ];

  return (
    <div className="xs-page">
      <div className="xs-page-main">
        <h1 className="xs-h-page">{zh ? '数据' : 'Data'}</h1>
        <section aria-label={zh ? '我的对局' : 'My matches'}>
          <h2 className="xs-h-section xs-page-section">{zh ? '对局' : 'Matches'}</h2>
          <EntryRows entries={mine} zh={zh} />
        </section>
        <section aria-label={zh ? '图鉴' : 'Codex'}>
          <h2 className="xs-h-section xs-page-section">{zh ? '图鉴' : 'Codex'}</h2>
          <EntryRows entries={codex} zh={zh} />
        </section>
      </div>

      <aside className="xs-page-side" aria-label={zh ? '我的战绩' : 'My record'}>
        <h2 className="xs-h-section">{zh ? '我的战绩' : 'My record'}</h2>
        {career ? (
          <>
            <CareerBlock career={career} zh={zh} />
            {career.name && <span className="xs-muted xs-small">{zh ? `游戏账号：${career.name}` : `Game account: ${career.name}`}</span>}
          </>
        ) : (
          <>
            <div className="xs-cells" aria-hidden="true">
              {Array.from({ length: 12 }, (_, index) => (
                <span key={index} />
              ))}
            </div>
            <span className="xs-muted">
              {!user
                ? zh ? '登录星枢并绑定游戏账号，就能在这里看到自己的胜率。' : 'Sign in and link your game account to see your win rate.'
                : zh ? '还没读到你的战绩。启动一次游戏、打完一局后再回来看。' : 'No record yet. Launch the game and finish a match first.'}
            </span>
            {!user && (
              <button type="button" className="xs-btn xs-btn--outline xs-home-side-btn" onClick={() => openPlatformAuthModal('login')}>
                {zh ? '登录星枢' : 'Sign in'}
              </button>
            )}
          </>
        )}
        {hot ? (
          <HotHeroesBlock hot={hot} zh={zh} />
        ) : (
          hotLoading && (
            <section className="xs-hot" aria-labelledby="xs-hot-title" aria-busy="true">
              <h2 className="xs-h-section" id="xs-hot-title">
                {zh ? '大家最近在玩谁' : 'Who everyone is playing'}
              </h2>
              <p className="xs-hot-lead" role="status">
                {zh ? '正在读全服最近 7 天的数据，要几秒钟…' : 'Reading the last 7 days across all players, a few seconds…'}
              </p>
              <ol className="xs-hot-list xs-hot-list--wait" aria-hidden="true">
                {Array.from({ length: 5 }, (_, index) => (
                  <li key={index}>
                    <span className="xs-hot-rank">{index + 1}</span>
                    <span className="xs-hot-name" />
                    <span className="xs-hot-rate" />
                    <span className="xs-hot-track" />
                  </li>
                ))}
              </ol>
            </section>
          )
        )}
      </aside>
    </div>
  );
}

export function ToolsPage() {
  const launch = useLaunch();
  const { zh } = launch;

  const online: Entry[] = [
    { to: '/room', zh: '星枢开房', en: 'Rooms', noteZh: '开一个房间，把邀请发给朋友', noteEn: 'Open a room and invite friends' },
    { to: '/spectator', zh: '星枢观战', en: 'Spectate', noteZh: '开小号观战自己的对局，看四家手牌', noteEn: 'Spectate your own match with an alt and see all four hands' },
    { to: '/bridge', zh: '星枢网桥', en: 'Bridge', noteZh: '看星枢和游戏连上没有，收发了什么消息', noteEn: 'See whether XingShu is connected to the game and what was exchanged' },
  ];
  const look: Entry[] = [
    { to: '/customize', zh: '游戏外观', en: 'Game look', noteZh: '把游戏大厅的背景换成自己的图片或视频', noteEn: 'Swap the game lobby background for your own picture or video' },
    { run: launch.openModulePanel, zh: '悬浮球', en: 'Floating ball', noteZh: '游戏开着的时候，用这个小窗口开关模组、调设置', noteEn: 'A small window to toggle and tune mods while the game runs', actionZh: '打开', actionEn: 'Open' },
  ];
  const upkeep: Entry[] = [
    { to: '/player/accounts', zh: '游戏账号', en: 'Game accounts', noteZh: '登录游戏号，记下观战用的主账号和小号', noteEn: 'Sign in a game account; set the main and alt for spectating' },
    { to: '/maintenance/transactions', zh: '安装记录', en: 'Install history', noteZh: '星枢往游戏里装过什么，每一次都能撤销', noteEn: 'Everything XingShu installed, each one reversible' },
    { to: '/maintenance/backups', zh: '备份与还原', en: 'Backups', noteZh: '安装前自动留的备份，可以整份还原', noteEn: 'Automatic pre-install backups you can restore' },
    { to: '/diagnostics', zh: '检查问题', en: 'Diagnostics', noteZh: '模组不生效、游戏起不来时，先来这里看哪一环出了问题', noteEn: 'Start here when mods do not load or the game will not start' },
    { to: '/extensions/android', zh: '安卓版', en: 'Android', noteZh: '连上手机，给手机上的《吉星派对》装星枢、开关功能', noteEn: 'Connect a phone, install XingShu into the game on it and switch features' },
    { to: '/tools/plugin-guide', zh: '接入别的插件', en: 'Other plugin loaders', noteZh: '已经在用 BepInEx 这类插件时，怎么和星枢一起用', noteEn: 'How to use XingShu alongside loaders such as BepInEx' },
  ];

  return (
    <div className="xs-page">
      <div className="xs-page-main">
        <h1 className="xs-h-page">{zh ? '工具与记录' : 'Tools & records'}</h1>
        <section>
          <h2 className="xs-h-section xs-page-section">{zh ? '一起玩' : 'Play together'}</h2>
          <EntryRows entries={online} zh={zh} />
        </section>
        <section>
          <h2 className="xs-h-section xs-page-section">{zh ? '游戏里的样子' : 'In-game look'}</h2>
          <EntryRows entries={look} zh={zh} />
        </section>
        <section>
          <h2 className="xs-h-section xs-page-section">{zh ? '记录和维护' : 'Records & upkeep'}</h2>
          <EntryRows entries={upkeep} zh={zh} />
        </section>
      </div>
    </div>
  );
}
