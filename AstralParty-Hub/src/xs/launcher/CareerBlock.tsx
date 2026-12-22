import { Link } from 'react-router-dom';
import { useLaunch } from './launchController';
import type { Career, CareerReading } from './useHomeStats';

/** “8,104 局，赢了 7,423 局。”加十二个格子：胜率多高，就填满几格。主页和数据页共用。 */
export function CareerBlock({ career, zh }: { career: Career; zh: boolean }) {
  const rate = career.matches > 0 ? (career.wins / career.matches) * 100 : 0;
  const filled = Math.round((rate / 100) * 12);
  return (
    <>
      <p className="xs-figure-line">
        {zh
          ? `${career.matches.toLocaleString()} 局，赢了 ${career.wins.toLocaleString()} 局。`
          : `${career.matches.toLocaleString()} matches, ${career.wins.toLocaleString()} won.`}
      </p>
      <div
        className="xs-cells"
        role="img"
        aria-label={zh ? `胜率 ${rate.toFixed(1)}%，十二格中填满 ${filled} 格` : `Win rate ${rate.toFixed(1)}%, ${filled} of 12 cells filled`}
      >
        {Array.from({ length: 12 }, (_, index) => (
          <span key={index} data-on={index < filled} />
        ))}
      </div>
      <span className="xs-muted">{zh ? `胜率 ${rate.toFixed(1)}%` : `Win rate ${rate.toFixed(1)}%`}</span>
    </>
  );
}

/** 还没有战绩可看时，说清差哪一步。看的是在“游戏账号”页登录的那个账号，和星枢账号无关。 */
export function CareerEmpty({ reading }: { reading: CareerReading }) {
  const { zh, account, accountError } = useLaunch();
  return (
    <>
      <div className="xs-cells" aria-hidden="true">
        {Array.from({ length: 12 }, (_, index) => (
          <span key={index} />
        ))}
      </div>
      <span className="xs-muted">
        {account === undefined
          ? zh ? '正在读取游戏账号…' : 'Reading your game account…'
          : account
            ? reading === 'busy'
              ? zh ? '正在读取战绩…' : 'Reading your record…'
              : reading === 'failed'
                ? zh ? '未能读取战绩，请检查网络，稍后再来查看。' : 'Your record could not be read. Check your network and come back later.'
                : zh ? '暂无此账号的战绩。未启动游戏时，在“对战记录”页选择此账号并同步，这里就会显示对局数和胜率。' : 'No record for this account yet. With the game closed, pick this account on the Match history page and sync, and your matches and win rate show up here.'
            : accountError
              ? zh ? '未能读取游戏账号，请前往“游戏账号”页查看登录状态。' : 'Your game account could not be read. Check its sign-in on the Game accounts page.'
              : zh ? '在“游戏账号”页登录，再到“对战记录”页同步后，这里会显示你的对局数和胜率。' : 'Sign in on the Game accounts page, then sync on the Match history page, to see your matches and win rate here.'}
      </span>
      {(account === null || (account && reading === 'done')) && (
        <Link className="xs-btn xs-btn--outline xs-home-side-btn" to={account ? '/player/matches' : '/player/accounts'}>
          {account ? (zh ? '前往对战记录' : 'Open Match history') : zh ? '前往游戏账号' : 'Open Game accounts'}
        </Link>
      )}
    </>
  );
}
