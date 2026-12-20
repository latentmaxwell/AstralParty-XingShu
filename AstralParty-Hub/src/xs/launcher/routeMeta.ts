/**
 * 根据当前地址判断：顶栏该高亮哪一项，以及这是不是一个带“返回”的具体页面。
 * 顶栏只有四个去处加设置；其余页面都归在其中一个下面，左上角显示“返回”。
 */

export type TabKey = 'home' | 'mods' | 'data' | 'tools' | 'settings';

export interface SubPageMeta {
  backTo: string;
  backZh: string;
  backEn: string;
  titleZh: string;
  titleEn: string;
}

const HOME: Record<TabKey, [string, string, string]> = {
  home: ['/dashboard', '返回主页', 'Back to home'],
  mods: ['/extensions/launcher', '返回模组', 'Back to mods'],
  data: ['/data', '返回数据', 'Back to data'],
  tools: ['/tools', '返回工具与记录', 'Back to tools'],
  settings: ['/settings', '返回设置', 'Back to settings'],
};

const TOP_LEVEL: Record<string, TabKey> = {
  '/dashboard': 'home',
  '/extensions/launcher': 'mods',
  '/data': 'data',
  '/tools': 'tools',
  '/settings': 'settings',
};

/** 地址前缀 → 归在哪一项下面、这一页叫什么。前面的优先。 */
const SUB_PAGES: Array<[prefix: string, tab: TabKey, titleZh: string, titleEn: string]> = [
  ['/extensions/import', 'mods', '从文件安装模组', 'Install from a file'],
  ['/mod/', 'mods', '模组介绍', 'Mod details'],
  ['/author/', 'mods', '作者主页', 'Author'],
  ['/player/replay', 'data', '回放分析', 'Replay analysis'],
  ['/player/profile', 'data', '玩家资料', 'Player profile'],
  ['/player/matches', 'data', '对战记录', 'Match history'],
  ['/player/characters', 'data', '角色', 'Characters'],
  ['/player/cards', 'data', '卡牌', 'Cards'],
  ['/player/chips', 'data', '筹码', 'Chips'],
  ['/player/maps', 'data', '地图与场地', 'Maps'],
  ['/player/card', 'home', '玩家名片', 'Player card'],
  ['/platform-account', 'home', '星枢账号', 'XingShu account'],
  ['/room', 'tools', '星枢开房', 'Rooms'],
  ['/spectator', 'tools', '星枢观战', 'Spectate'],
  ['/bridge', 'tools', '星枢网桥', 'Bridge'],
  ['/customize', 'tools', '游戏外观', 'Game look'],
  ['/player/accounts', 'tools', '游戏账号', 'Game accounts'],
  ['/account', 'tools', '游戏账号', 'Game accounts'],
  ['/maintenance/transactions', 'tools', '安装记录', 'Install history'],
  ['/maintenance/backups', 'tools', '备份与还原', 'Backups'],
  ['/diagnostics', 'tools', '检查问题', 'Diagnostics'],
  ['/extensions/android', 'tools', '安卓版模组', 'Android mods'],
  ['/extensions/packages', 'tools', '手机连接与安装', 'Phone install'],
  ['/tools/plugin-guide', 'tools', '接入别的插件', 'Other plugin loaders'],
];

export function resolveRouteMeta(pathname: string, _search = ''): { tab: TabKey; subPage: SubPageMeta | null } {
  const top = TOP_LEVEL[pathname];
  if (top) return { tab: top, subPage: null };
  const match = SUB_PAGES.find(([prefix]) => pathname === prefix || pathname.startsWith(prefix.endsWith('/') ? prefix : `${prefix}/`) || pathname === prefix);
  const [, tab, titleZh, titleEn] = match ?? ['', 'tools' as TabKey, '', ''];
  const [backTo, backZh, backEn] = HOME[tab];
  return { tab, subPage: { backTo, backZh, backEn, titleZh, titleEn } };
}
