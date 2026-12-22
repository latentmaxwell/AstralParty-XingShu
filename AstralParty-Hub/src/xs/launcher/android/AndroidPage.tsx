import { useMemo, useState, type FormEvent } from 'react';
import officialModules from '../../../shared/launcherModules.json';
import { ConfirmButton } from '../account/parts';
import { SettingRow, formatBytes } from '../controls';
import { useLaunch } from '../launchController';
import { usePhone, type Phone } from './usePhone';
import './android.css';

/** 手机上不归这里开关的两项（要在手机上的星枢里开）。 */
const PHONE_ONLY = new Set(['original-artwork', 'native-anti-censor']);
const MODULES = officialModules.filter((item) => !PHONE_ONLY.has(item.id));

const shortVersion = (value?: string | null) => (value || '').replace(/^1\.0\.0-android-/, '');

function deviceStateText(state: string, zh: boolean): string {
  if (state === 'device') return zh ? '已连接' : 'connected';
  if (state === 'unauthorized') return zh ? '等待在手机上点击“允许”' : 'waiting for you to allow it on the phone';
  if (state === 'offline') return zh ? '已断开' : 'offline';
  if (state === 'no permissions') return zh ? '这台电脑无权访问' : 'this computer has no permission to reach it';
  return state;
}

function headline(phone: Phone, zh: boolean): string {
  const { status, device, inspection } = phone;
  if (!phone.desktop) return zh ? '给手机安装星枢，要在星枢启动器里连接手机。' : 'Installing on a phone needs the XingShu launcher.';
  if (!status) return zh ? '正在查找已连接的手机…' : 'Looking for connected phones…';
  if (!status.available) return zh ? '连接手机还缺一个工具。' : 'One tool is missing before a phone can connect.';
  if (!device) {
    if (status.devices.some((item) => item.state === 'unauthorized')) return zh ? '手机插上了，但还没允许这台电脑调试。' : 'The phone is plugged in but has not allowed this computer yet.';
    return zh ? '还没连接手机。' : 'No phone is connected yet.';
  }
  const name = device.model || device.serial;
  if (!inspection) return zh ? `已连接 ${name}，正在检查手机上的游戏…` : `Connected to ${name}; checking the game on it…`;
  switch (inspection.coreState) {
    case 'installed':
      return zh ? `${name} 上的游戏已安装星枢。` : `XingShu is installed in the game on ${name}.`;
    case 'upgrade':
      return zh ? `${name} 上的星枢可以更新了。` : `XingShu on ${name} can be updated.`;
    case 'vanilla':
      return zh ? `${name} 上的游戏还没安装星枢。` : `The game on ${name} does not have XingShu yet.`;
    case 'conflict':
      return zh ? `${name} 上的游戏里，有其他插件占用了星枢要用的位置。` : `Another plugin on ${name} occupies the files XingShu needs.`;
    case 'gameMissing':
      return zh ? `${name} 上没找到《吉星派对》。` : `Astral Party was not found on ${name}.`;
    case 'resourceMissing':
      return zh ? `${name} 上的游戏要先打开一次。` : `The game on ${name} has to be opened once first.`;
    case 'permissionDenied':
      return zh ? `星枢无法访问 ${name} 上游戏的文件夹。` : `XingShu cannot reach the game folder on ${name}.`;
    default:
      return zh ? `${name} 上的游戏版本和星枢不匹配。` : `The game version on ${name} does not match XingShu.`;
  }
}

function Feedback({ phone, zh }: { phone: Phone; zh: boolean }) {
  const { busy, error, result } = phone;
  if (!busy && !error && !result) return null;
  return (
    <div className="xs-phone-feedback">
      {busy && (
        <p className="xs-phone-busy" role="status" aria-live="polite">
          {busy}
        </p>
      )}
      {error && (
        <div className="xs-note xs-look-note" role="alert">
          <p className="xs-phone-raw">{error}</p>
          <div className="xs-phone-actions">
            <button type="button" className="xs-btn xs-btn--outline xs-btn--sm" onClick={() => void phone.saveLog()}>
              {zh ? '保存诊断记录' : 'Save a diagnostic log'}
            </button>
            <button type="button" className="xs-btn xs-btn--quiet xs-btn--sm" onClick={phone.dismissError}>
              {zh ? '知道了' : 'Dismiss'}
            </button>
          </div>
        </div>
      )}
      {!busy && result && (
        <div className="xs-phone-result" role="status" aria-live="polite">
          <p className="xs-phone-raw">{result}</p>
          <button type="button" className="xs-btn xs-btn--quiet xs-btn--sm" onClick={phone.dismissResult}>
            {zh ? '知道了' : 'Dismiss'}
          </button>
        </div>
      )}
    </div>
  );
}

function Wireless({ phone, zh }: { phone: Phone; zh: boolean }) {
  const [pairAddress, setPairAddress] = useState('');
  const [code, setCode] = useState('');
  const [address, setAddress] = useState('');
  const locked = Boolean(phone.busy);

  const pair = async (event: FormEvent) => {
    event.preventDefault();
    const done = await phone.run('pair', zh ? '正在与手机配对…' : 'Pairing with the phone…', { address: pairAddress.trim(), pairingCode: code.trim() });
    if (done) setCode('');
  };
  const connect = (event: FormEvent) => {
    event.preventDefault();
    void phone.run('connect', zh ? '正在连接手机…' : 'Connecting to the phone…', { address: address.trim() });
  };

  return (
    <div className="xs-phone-wifi">
      <p className="xs-muted">
        {zh
          ? '手机和电脑连接同一个 Wi-Fi，在手机的“开发者选项”中打开“无线调试”。首次需先配对，之后可直接连接。'
          : 'Put the phone and this computer on the same Wi-Fi and turn on Wireless debugging in Developer options. Pair once, then connect.'}
      </p>
      <form className="xs-phone-line" onSubmit={pair}>
        <label>
          <span>{zh ? '配对地址（手机“使用配对码配对”中显示的 IP:端口）' : 'Pairing address (IP:port shown under “Pair with pairing code”)'}</span>
          <input className="xs-input" value={pairAddress} onChange={(event) => setPairAddress(event.target.value)} placeholder="192.168.1.8:37123" disabled={locked} />
        </label>
        <label className="xs-phone-code">
          <span>{zh ? '6 位配对码' : '6-digit code'}</span>
          <input className="xs-input" value={code} onChange={(event) => setCode(event.target.value)} inputMode="numeric" maxLength={6} disabled={locked} />
        </label>
        <button type="submit" className="xs-btn xs-btn--outline xs-btn--sm" disabled={locked || !pairAddress.trim() || !code.trim()}>
          {zh ? '配对' : 'Pair'}
        </button>
      </form>
      <form className="xs-phone-line" onSubmit={connect}>
        <label>
          <span>{zh ? '连接地址（“无线调试”页面顶部的 IP:端口；模拟器也填在这里）' : 'Connection address (IP:port at the top of Wireless debugging; emulators go here too)'}</span>
          <input className="xs-input" value={address} onChange={(event) => setAddress(event.target.value)} placeholder="192.168.1.8:35001" disabled={locked} />
        </label>
        <button type="submit" className="xs-btn xs-btn--primary xs-btn--sm" disabled={locked || !address.trim()}>
          {zh ? '连接此手机' : 'Connect this phone'}
        </button>
      </form>
    </div>
  );
}

function Connection({ phone, zh }: { phone: Phone; zh: boolean }) {
  const { status, device } = phone;
  const [wifi, setWifi] = useState(false);
  const locked = Boolean(phone.busy);
  if (!status) return null;

  return (
    <section className="xs-page-section" aria-labelledby="xs-phone-link">
      <h2 className="xs-h-section" id="xs-phone-link">
        {zh ? '连接手机' : 'Connect a phone'}
      </h2>
      {!status.available ? (
        <div className="xs-rows">
          <SettingRow
            title={zh ? '电脑需要通过 ADB 工具与手机通信' : 'This computer talks to the phone through a tool called ADB'}
            note={status.message || (zh ? '星枢可以代为下载，存放在自己的文件夹中；如果电脑上已有，也可以直接指定。' : 'XingShu can download a copy into its own folder, or you can point it at one you already have.')}
            stack
          >
            <div className="xs-phone-actions">
              <button type="button" className="xs-btn xs-btn--primary xs-btn--sm" disabled={locked} onClick={() => void phone.run('download-adb', zh ? '正在下载 ADB 工具…' : 'Downloading ADB…')}>
                {zh ? '下载此工具' : 'Download the tool'}
              </button>
              <button type="button" className="xs-btn xs-btn--outline xs-btn--sm" disabled={locked} onClick={() => void phone.pickAdb()}>
                {zh ? '使用电脑上的 adb.exe' : 'Use adb.exe on this computer'}
              </button>
            </div>
          </SettingRow>
        </div>
      ) : (
        <div className="xs-rows">
          <SettingRow
            title={zh ? '要操作的手机' : 'Phone to work on'}
            note={
              device
                ? status.message || undefined
                : zh
                  ? '用数据线将手机连接到电脑，在手机的“开发者选项”中打开“USB 调试”；手机弹出询问时，点击“允许”。'
                  : 'Connect the phone with a cable, turn on USB debugging in Developer options, and tap Allow when the phone asks.'
            }
          >
            <div className="xs-phone-actions">
              {status.devices.length > 0 && (
                <select className="xs-select" aria-label={zh ? '选择手机' : 'Choose a phone'} value={phone.serial} disabled={locked} onChange={(event) => phone.selectDevice(event.target.value)}>
                  {!device && <option value="">{zh ? '暂无可用的手机' : 'No usable phone yet'}</option>}
                  {status.devices.map((item) => (
                    <option key={item.serial} value={item.serial} disabled={item.state !== 'device'}>
                      {`${item.model || item.serial}${zh ? '，' : ', '}${deviceStateText(item.state, zh)}`}
                    </option>
                  ))}
                </select>
              )}
              <button type="button" className="xs-btn xs-btn--outline xs-btn--sm" disabled={locked || phone.inspecting} onClick={() => void phone.refresh()}>
                {zh ? '重新查找手机' : 'Look again'}
              </button>
            </div>
          </SettingRow>
          <SettingRow title={zh ? '不用数据线，用 Wi-Fi 连接' : 'Connect over Wi-Fi instead of a cable'} note={zh ? '手机和电脑在同一个 Wi-Fi 下时可用。' : 'Works when the phone and this computer share a Wi-Fi network.'}>
            <button type="button" className="xs-btn xs-btn--outline xs-btn--sm" aria-expanded={wifi} onClick={() => setWifi((open) => !open)}>
              {wifi ? (zh ? '收起' : 'Hide') : zh ? '填写 Wi-Fi 连接地址' : 'Enter Wi-Fi details'}
            </button>
          </SettingRow>
          {wifi && <Wireless phone={phone} zh={zh} />}
        </div>
      )}
    </section>
  );
}

function coreNote(phone: Phone, zh: boolean): string {
  const { inspection } = phone;
  if (!inspection) return zh ? '正在检查手机上的游戏…' : 'Checking the game on the phone…';
  if (inspection.message) return inspection.message;
  switch (inspection.coreState) {
    case 'installed':
      return zh ? `已安装 ${shortVersion(inspection.installedVersion)}。` : `Installed: ${shortVersion(inspection.installedVersion)}.`;
    case 'upgrade':
      return zh ? `可以更新到 ${shortVersion(inspection.targetVersion)}。` : `Can be updated to ${shortVersion(inspection.targetVersion)}.`;
    case 'vanilla':
      return zh ? '当前是未修改的原版。安装前会先在电脑上保留一份原版备份。' : 'The game is untouched. A backup of the original is kept on this computer before installing.';
    case 'conflict':
      return zh ? '其他插件占用了同一位置，安装前需先将其备份并移开。' : 'Another plugin is in the same place and has to be backed up and moved first.';
    case 'gameMissing':
      return zh ? '请先在手机上安装《吉星派对》。' : 'Install Astral Party on the phone first.';
    case 'resourceMissing':
      return zh ? '在手机上打开游戏，等待资源更新完成并进入大厅，然后退出游戏再回来安装。' : 'Open the game on the phone, let it finish updating and reach the lobby, then quit and come back.';
    case 'permissionDenied':
      return zh ? '手机不允许电脑读写游戏的文件夹。' : 'The phone does not let this computer read or write the game folder.';
    default:
      return zh ? '手机上的游戏资源与这一版星枢不匹配，请先将游戏更新到最新。' : 'The game resources on the phone do not match this XingShu build. Update the game first.';
  }
}

function Game({ phone, zh }: { phone: Phone; zh: boolean }) {
  const { inspection } = phone;
  const locked = Boolean(phone.busy);
  const state = inspection?.coreState ?? '';
  const blocked = !inspection || inspection.gameRunning || ['gameMissing', 'resourceMissing', 'mismatch', 'permissionDenied'].includes(state);
  // 进行中的说法跟着按钮走：更新、重新核对、安装各说各的。
  const installBusy =
    state === 'upgrade'
      ? zh ? '正在更新游戏里的星枢…' : 'Updating XingShu in the game on the phone…'
      : state === 'installed'
        ? zh ? '正在重新核对游戏里的星枢…' : 'Verifying XingShu in the game on the phone…'
        : zh ? '正在为手机上的游戏安装星枢…' : 'Installing XingShu into the game on the phone…';
  const installLabel =
    state === 'upgrade'
      ? zh
        ? `更新到 ${shortVersion(inspection?.targetVersion)}`
        : `Update to ${shortVersion(inspection?.targetVersion)}`
      : state === 'installed'
        ? zh
          ? '重新核对'
          : 'Verify again'
        : zh
          ? '为游戏安装星枢'
          : 'Install XingShu into the game';
  const versions = inspection
    ? [inspection.gameVersion ? (zh ? `游戏版本 ${inspection.gameVersion}` : `game ${inspection.gameVersion}`) : '', inspection.resourceVersion ? (zh ? `资源 ${inspection.resourceVersion}` : `resources ${inspection.resourceVersion}`) : '']
        .filter(Boolean)
        .join(zh ? '，' : ', ')
    : '';

  return (
    <section className="xs-page-section" aria-labelledby="xs-phone-game">
      <h2 className="xs-h-section" id="xs-phone-game">
        {zh ? '手机上的游戏' : 'The game on the phone'}
      </h2>
      {phone.conflict && (
        <div className="xs-note xs-look-note xs-phone-conflict" role="alert">
          <p>{zh ? '游戏里有其他插件占用了星枢需要的文件。如果继续，星枢会先备份这些文件，再安装自己的文件。' : 'Another plugin holds files XingShu needs. If you continue, XingShu backs those files up first and then installs its own.'}</p>
          <p className="xs-phone-raw">{phone.conflict}</p>
          <div className="xs-phone-actions">
            <button
              type="button"
              className="xs-btn xs-btn--primary xs-btn--sm"
              disabled={locked}
              onClick={() => void phone.run('install', zh ? '正在备份这些文件并安装星枢…' : 'Backing those files up and installing XingShu…', { replaceConflicts: true })}
            >
              {zh ? '备份后安装星枢' : 'Back these up, then install XingShu'}
            </button>
            <button type="button" className="xs-btn xs-btn--quiet xs-btn--sm" onClick={phone.dismissConflict}>
              {zh ? '取消' : 'Not now'}
            </button>
          </div>
        </div>
      )}
      <div className="xs-rows">
        {inspection && (
          <SettingRow
            title={zh ? '安装到哪个渠道的游戏' : 'Which copy of the game'}
            note={
              inspection.gameRunning
                ? zh
                  ? '游戏正在运行。请先在手机上退出游戏，才能安装、还原和更改开关。'
                  : 'The game is running. Quit it on the phone before installing, restoring or changing switches.'
                : versions
                  ? `${versions}${zh ? '。' : '.'}`
                  : undefined
            }
          >
            {inspection.channels.length > 1 ? (
              <select className="xs-select" aria-label={zh ? '选择游戏渠道' : 'Choose the game channel'} value={phone.pkg || inspection.selectedPackage} disabled={locked} onChange={(event) => phone.selectChannel(event.target.value)}>
                {inspection.channels.map((channel) => (
                  <option key={channel.packageName} value={channel.packageName}>
                    {channel.label}
                  </option>
                ))}
              </select>
            ) : (
              <span className="xs-muted">{inspection.channels[0]?.label || inspection.selectedLabel || (zh ? '未找到已安装的游戏' : 'No installed game found')}</span>
            )}
          </SettingRow>
        )}
        <SettingRow title={zh ? '游戏里的星枢' : 'XingShu inside the game'} note={coreNote(phone, zh)} stack>
          <div className="xs-phone-actions">
            <button
              type="button"
              className="xs-btn xs-btn--primary xs-btn--sm"
              disabled={locked || blocked}
              onClick={() => void phone.run('install', installBusy, { replaceConflicts: false })}
            >
              {installLabel}
            </button>
            <button type="button" className="xs-btn xs-btn--outline xs-btn--sm" disabled={locked} onClick={() => void phone.run('check', zh ? '正在检查手机上的游戏…' : 'Checking the game on the phone…')}>
              {zh ? '重新检查' : 'Check again'}
            </button>
            {(state === 'installed' || state === 'upgrade' || state === 'conflict') && (
              <ConfirmButton
                label={zh ? '卸载星枢，还原为原版' : 'Remove XingShu and restore the original'}
                confirmLabel={zh ? '再次点击，还原为原版' : 'Click again to restore the original'}
                disabled={locked || Boolean(inspection?.gameRunning)}
                onConfirm={() => void phone.run('restore', zh ? '正在将手机上的游戏还原为原版…' : 'Restoring the original game on the phone…')}
              />
            )}
          </div>
        </SettingRow>
      </div>
    </section>
  );
}

function Switches({ phone, zh }: { phone: Phone; zh: boolean }) {
  const { inspection } = phone;
  const [query, setQuery] = useState('');
  const active = useMemo(() => new Set(inspection?.activeModules ?? []), [inspection]);
  const shown = useMemo(() => {
    const text = query.trim().toLowerCase();
    return text ? MODULES.filter((item) => `${item.name} ${item.description}`.toLowerCase().includes(text)) : MODULES;
  }, [query]);
  if (!inspection) return null;
  if (['vanilla', 'gameMissing', 'resourceMissing'].includes(inspection.coreState)) {
    return (
      <section className="xs-page-section" aria-labelledby="xs-phone-switches">
        <h2 className="xs-h-section" id="xs-phone-switches">
          {zh ? '功能开关' : 'Feature switches'}
        </h2>
        <p className="xs-look-empty">{zh ? `游戏安装星枢后，可在此启用或停用 ${MODULES.length} 个功能。` : `Once XingShu is in the game, ${MODULES.length} features can be switched here.`}</p>
      </section>
    );
  }
  const locked = Boolean(phone.busy) || inspection.gameRunning;
  const onCount = MODULES.filter((item) => active.has(item.id)).length;

  return (
    <section className="xs-page-section" aria-labelledby="xs-phone-switches">
      <div className="xs-look-section-head">
        <h2 className="xs-h-section" id="xs-phone-switches">
          {zh ? `手机上已启用 ${onCount} 个功能，共 ${MODULES.length} 个` : `${onCount} of ${MODULES.length} features are on`}
        </h2>
        <div className="xs-phone-actions">
          <button
            type="button"
            className="xs-btn xs-btn--outline xs-btn--sm"
            disabled={locked || onCount === MODULES.length}
            onClick={() => void phone.run('set-module', zh ? '正在启用全部功能…' : 'Turning every feature on…', { moduleId: 'all', enable: true })}
          >
            {zh ? '全部启用' : 'Turn all on'}
          </button>
          <button
            type="button"
            className="xs-btn xs-btn--quiet xs-btn--sm"
            disabled={locked || onCount === 0}
            onClick={() => void phone.run('set-module', zh ? '正在停用全部功能…' : 'Turning every feature off…', { moduleId: 'all', enable: false })}
          >
            {zh ? '全部停用' : 'Turn all off'}
          </button>
        </div>
      </div>
      <input
        className="xs-input xs-phone-search"
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={zh ? '搜索功能' : 'Find a feature'}
        aria-label={zh ? '在功能中搜索' : 'Search features'}
      />
      {shown.length === 0 ? (
        <p className="xs-look-empty">{zh ? '没有匹配的功能。' : 'No feature matches.'}</p>
      ) : (
        <ul className="xs-rows xs-phone-list">
          {shown.map((item) => {
            const on = active.has(item.id);
            return (
              <li className="xs-row" key={item.id}>
                <div className="xs-row-main">
                  <span className="xs-row-title">{item.name}</span>
                  <span className="xs-row-note" title={item.description}>
                    {item.description}
                  </span>
                </div>
                <button
                  type="button"
                  className="xs-switch"
                  role="switch"
                  aria-checked={on}
                  aria-label={zh ? `${on ? '停用' : '启用'}手机上的“${item.name}”` : `Turn ${item.name} ${on ? 'off' : 'on'} on the phone`}
                  disabled={locked}
                  onClick={() => void phone.run('set-module', zh ? `正在${on ? '停用' : '启用'}“${item.name}”…` : `Turning ${item.name} ${on ? 'off' : 'on'}…`, { moduleId: item.id, enable: !on })}
                >
                  <span className="xs-switch-track" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function PhoneApp({ phone, zh }: { phone: Phone; zh: boolean }) {
  const { status, inspection } = phone;
  if (!status) return null;
  const locked = Boolean(phone.busy);
  const installed = Boolean(inspection?.helperInstalled);
  const canUpdate = Boolean(installed && status.apkVersion && inspection?.helperVersion && inspection.helperVersion !== status.apkVersion);
  const size = status.apkSize ? formatBytes(status.apkSize) : '';
  const state = !inspection
    ? ''
    : !installed
      ? zh
        ? '这台手机上尚未安装。'
        : 'Not on this phone yet. '
      : canUpdate
        ? zh
          ? `手机上是 v${inspection.helperVersion}，可以更新到 v${status.apkVersion}。`
          : `The phone has v${inspection.helperVersion}; v${status.apkVersion} is available. `
        : inspection.helperVersion
          ? zh
            ? `手机上是 v${inspection.helperVersion}。`
            : `The phone has v${inspection.helperVersion}. `
          : zh
            ? '手机上已安装。'
            : 'Already on the phone. ';
  const packageInfo = status.apkVersion ? (zh ? `（v${status.apkVersion}${size ? `，${size}` : ''}）` : ` (v${status.apkVersion}${size ? `, ${size}` : ''})`) : '';
  const installLabel = canUpdate
    ? zh
      ? `更新到 v${status.apkVersion}`
      : `Update to v${status.apkVersion}`
    : installed
      ? zh
        ? '重新安装'
        : 'Install again'
      : zh
        ? `安装到手机${packageInfo}`
        : `Install on the phone${packageInfo}`;

  return (
    <section className="xs-page-section" aria-labelledby="xs-phone-app">
      <h2 className="xs-h-section" id="xs-phone-app">
        {zh ? '手机上的星枢 App' : 'The XingShu app for the phone'}
      </h2>
      <div className="xs-rows">
        <SettingRow
          title={zh ? '星枢手机版' : 'XingShu for Android'}
          note={
            <>
              {state}
              {zh ? '安装后，可直接在手机上管理功能、工坊模组和背景，无需再连接电脑。' : 'With it installed, features, workshop mods and backgrounds can be managed on the phone itself, without this computer.'}
              {!status.phoneHelperAvailable && (zh ? '目前无法获取安装包，可使用电脑上的 APK 文件安装。' : ' The package cannot be fetched right now; you can install from an APK file on this computer.')}
            </>
          }
          stack
        >
          <div className="xs-phone-actions">
            <button
              type="button"
              className="xs-btn xs-btn--primary xs-btn--sm"
              disabled={locked || !status.phoneHelperAvailable}
              onClick={() => void phone.run('install-apk', zh ? '正在下载星枢手机版并安装到手机…' : 'Downloading XingShu for Android and installing it…')}
            >
              {installLabel}
            </button>
            <button type="button" className="xs-btn xs-btn--outline xs-btn--sm" disabled={locked} onClick={() => void phone.pickApk()}>
              {zh ? '使用电脑上的 APK 文件' : 'Use an APK file on this computer'}
            </button>
          </div>
        </SettingRow>
      </div>
    </section>
  );
}

/** 安卓版：连手机 → 给手机上的游戏装星枢 → 开关功能 → 手机上的星枢 App。 */
export function AndroidPage() {
  const { zh } = useLaunch();
  const phone = usePhone(zh);

  return (
    <div className="xs-page">
      <div className="xs-page-main xs-look-main">
        <header className="xs-look-head">
          <h1 className="xs-h-page">{headline(phone, zh)}</h1>
          {!phone.desktop && <p className="xs-muted">{zh ? '网页版不支持这项操作。' : 'This cannot be done from the web page.'}</p>}
        </header>
        <Feedback phone={phone} zh={zh} />
        {phone.desktop && (
          <>
            <Connection phone={phone} zh={zh} />
            {phone.ready && (
              <>
                <Game phone={phone} zh={zh} />
                <Switches phone={phone} zh={zh} />
                <PhoneApp phone={phone} zh={zh} />
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
