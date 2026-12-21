import { useMemo, useState } from 'react';
import { hasCompleteRoster, replayMissions } from '../../../../shared/replayEvidence';
import { individualRank } from '../../../../pages/player/replay/replayExports';
import { buildReplayShare } from '../../../../pages/player/replay/replayLink';
import {
  cooperativeContributions,
  momentBreakdown,
  momentParticipants,
  unplacedHit,
  type ReplayMoment,
} from '../../../../pages/player/replay/replayMoments';
import { replayRoundPositionLabel } from '../../../../pages/player/replay/replayNavigation';
import {
  bossContribution,
  bossFinisher,
  contributionStats,
  formatBossDamage,
  missionProgress,
  replayOverview,
} from '../../../../pages/player/replay/replayOverview';
import { replayReview, reviewText } from '../../../../pages/player/replay/replayReview';
import {
  formatInt,
  formatSignedInt,
  heroDisplayName,
  isCooperativeReplay,
  playerSeatColor,
  replayActor,
  replayMode,
} from '../../../../pages/player/replay/replayShared';
import { Choice } from '../../controls';
import { TREND_METRICS, TrendChart, type TrendMetric } from './Charts';
import { momentFocus } from './focus';
import { CopyLink, HeldChips, JumpButton, SeatDot, type Jump, type Report } from './parts';

/** 一个名场面说的是谁、发生了什么，写成一两行字。 */
function MomentText({ moment, report }: { moment: ReplayMoment; report: Report }) {
  const { player, funding } = moment;
  if (funding && player) {
    return (
      <>
        <b>{replayActor(player, report.players)}</b>
        {funding.paid}
        {funding.recipients.map(({ player: to, upgrades }) => (
          <span key={to.id}>
            {' → '}
            <b>{replayActor(to, report.players)}</b>
            {upgrades.map(({ round, stars }) => ` 第 ${round} 轮升到 ${stars} 星`).join('，')}
          </span>
        ))}
      </>
    );
  }
  const rows = momentBreakdown(moment, report.players);
  if (rows.length) {
    return (
      <>
        {moment.detail}
        {moment.kind === 'turning' && '，任务伤害'}：
        {rows.map(({ player: member, name, value }, index) => (
          <span key={member.id}>
            {index > 0 && '，'}
            {name} <b>{value}</b>
          </span>
        ))}
      </>
    );
  }
  const names = momentParticipants(moment, report.players);
  return (
    <>
      {names && <b>{names} </b>}
      {moment.detail}
    </>
  );
}

/** 总览：这局怎么样、名场面、每个人打得如何、逐轮走势。 */
export function Overview({
  report,
  moments,
  canShare,
  onJump,
}: {
  report: Report;
  moments: ReplayMoment[];
  canShare: boolean;
  onJump: Jump;
}) {
  const [metric, setMetric] = useState<TrendMetric>('totalDamage');
  const complete = hasCompleteRoster(report);
  const overview = useMemo(() => replayOverview(report.meta.modeId, report.players, complete), [report, complete]);
  const cooperative = isCooperativeReplay(report.meta.modeId, report.players.length);
  const mode = replayMode(report.meta.modeId, report.players.length);
  const missions = replayMissions(report);
  const finisher = bossFinisher(report);
  const observations = useMemo(() => replayReview(report), [report]);
  const settlement = cooperativeContributions(report);
  const hit = !complete || cooperative || moments.some((moment) => moment.kind === 'damage') ? undefined : unplacedHit(report);
  const momentsHeading = !complete ? '有记录的成员的名场面' : cooperative ? '团队名场面' : mode === 'pvp' ? '竞技名场面' : '这局的名场面';

  return (
    <div className="xs-page xs-replay-view">
      <div className="xs-page-main">
        <section aria-labelledby="xs-replay-moments">
          <h2 className="xs-h-section" id="xs-replay-moments">
            {momentsHeading}
          </h2>
          {moments.length > 0 ? (
            <ul className="xs-rows">
              {moments.map((moment) => {
                const share = canShare ? buildReplayShare(report, moment.stepIndex, moment.precision === 'round', moment.kind) : null;
                const position = `第 ${moment.round} 轮，${
                  moment.precision === 'step' ? `第 ${moment.stepIndex + 1} 步` : replayRoundPositionLabel(report.steps[moment.stepIndex])
                }`;
                return (
                  <li key={moment.kind} className="xs-row xs-replay-moment">
                    <span className="xs-tile" aria-hidden="true">
                      {moment.round}
                    </span>
                    <span className="xs-row-main">
                      <span className="xs-row-title">{moment.title}</span>
                      <span className="xs-row-note">
                        <MomentText moment={moment} report={report} />
                      </span>
                      <span className="xs-muted xs-small">{moment.series ? `从${position}看起` : position}</span>
                    </span>
                    <span className="xs-replay-actions">
                      <JumpButton precise={moment.precision === 'step'} onClick={() => onJump(moment.stepIndex, momentFocus(report, moment))} />
                      {share && (
                        <CopyLink url={share.url} context={`${moment.title}，${position}`} label={share.roundOnly ? '复制这一轮的链接' : '复制链接'} />
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="xs-muted">这局没有能定位到具体哪一步的关键事件，往下看结算数据。</p>
          )}
          {hit && (
            <p className="xs-muted xs-small">
              单次最高伤害是 {replayActor(hit.player, report.players)} 的 {hit.value} 点，结算数据里看不出是哪一轮打的。
            </p>
          )}
        </section>

        <section aria-labelledby="xs-replay-players">
          <h2 className="xs-h-section xs-page-section" id="xs-replay-players">
            {overview.heading}
          </h2>
          {overview.summary && <p className="xs-muted xs-small">{overview.summary}</p>}
          <ul className="xs-replay-players">
            {report.players.map((player, index) => {
              const color = playerSeatColor(player, index + 1);
              const rank = individualRank(report, player);
              const boss = bossContribution(player.bossDamage, overview.bossTotal);
              const figures: Array<[string, string]> = overview.cooperative
                ? contributionStats(player).map((stat): [string, string] => [stat.label, stat.value])
                : [['输出伤害', formatInt(player.totalDamage)]];
              figures.push(['有效伤害', formatInt(player.realDamage)]);
              if (overview.mode === 'pvp') figures.push(['净经济', formatSignedInt(player.netEconomy)]);
              if (overview.mode !== 'pvp' || player.taskMonsterDamage > 0) figures.push(['任务怪', formatInt(player.taskMonsterDamage)]);
              if (!boss && (overview.mode !== 'pvp' || player.bossDamage > 0)) figures.push(['Boss', formatBossDamage(player.bossDamage)]);
              figures.push(['击倒', formatInt(player.killCount)], ['倒下', formatInt(player.totalDie)]);
              figures.push(overview.cooperative ? ['收到星币', formatInt(player.transferIn)] : ['结算治疗', formatInt(player.treatmentScore)]);
              return (
                <li key={player.id}>
                  <div className="xs-replay-player-head">
                    <span className="xs-tile xs-replay-seat" style={{ borderColor: color }}>
                      {player.label}
                    </span>
                    <span className="xs-row-main">
                      <span className="xs-row-title">
                        {heroDisplayName(player)}
                        {rank != null && <span className="xs-tag xs-replay-inline-tag">第 {rank} 名</span>}
                        {player === finisher && <span className="xs-tag xs-tag--plain xs-replay-inline-tag">Boss 最后一击</span>}
                      </span>
                      <span className="xs-row-note">
                        {player.nick}
                        {player.level != null && `，${player.level} 级`}
                      </span>
                    </span>
                  </div>
                  <dl className="xs-replay-figures">
                    {figures.map(([label, value]) => (
                      <div key={label}>
                        <dt>{label}</dt>
                        <dd>{value}</dd>
                      </div>
                    ))}
                  </dl>
                  {boss && (
                    <div className="xs-replay-share" title={`个人 ${formatInt(player.bossDamage)} 点，全队 ${formatInt(overview.bossTotal)} 点`}>
                      <span className="xs-small">
                        Boss 伤害 {formatInt(player.bossDamage)} 点，占全队 <b>{boss.label}</b>
                      </span>
                      <span className="xs-data-track" aria-hidden="true">
                        <span style={{ width: `${boss.percent}%`, background: color }} />
                      </span>
                    </div>
                  )}
                  <HeldChips key={report.replayId} relics={player.relics} seat={player.label} />
                </li>
              );
            })}
          </ul>
        </section>

        <section aria-labelledby="xs-replay-trend">
          <div className="xs-replay-section-head xs-page-section">
            <h2 className="xs-h-section" id="xs-replay-trend">
              一轮一轮的走势
            </h2>
            <span className="xs-muted xs-small">都是累计值</span>
          </div>
          <Choice label="看哪一项" value={metric} options={TREND_METRICS} onChange={setMetric} />
          <TrendChart report={report} metric={metric} />
        </section>
      </div>

      <aside className="xs-page-side xs-data-side xs-replay-side">
        <section aria-labelledby="xs-replay-review">
          <h2 className="xs-h-section" id="xs-replay-review">
            {overview.analysis}
          </h2>
          {observations.length === 0 ? (
            <p className="xs-muted">这局没有自动整理出的要点。</p>
          ) : overview.cooperative && complete ? (
            <ul className="xs-replay-points">
              {observations.map((item) => (
                <li key={item.kind}>
                  <b>{item.heading}</b>
                  {item.detail && <span className="xs-muted">{item.detail}</span>}
                </li>
              ))}
            </ul>
          ) : (
            <ul className="xs-replay-points">
              {observations.map((item, index) => (
                <li key={index}>{reviewText(item)}</li>
              ))}
            </ul>
          )}
        </section>

        {settlement.length > 0 && (
          <section aria-labelledby="xs-replay-settle">
            <h2 className="xs-h-section" id="xs-replay-settle">
              {complete ? '整局贡献' : '有记录的成员的贡献'}
            </h2>
            <ul className="xs-replay-points">
              {settlement.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          </section>
        )}

        {(overview.mode !== 'pvp' || missions.length > 0) && (
          <section aria-labelledby="xs-replay-missions">
            <h2 className="xs-h-section" id="xs-replay-missions">
              {overview.cooperative && complete ? '团队任务' : '地图任务'}
            </h2>
            {missions.length === 0 ? (
              <p className="xs-muted">这局没记录到地图任务。</p>
            ) : (
              <ul className="xs-replay-missions">
                {missions.map((mission, index) => {
                  const { status, completed, percent } = missionProgress(mission, report.meta.rounds);
                  return (
                    <li key={`${mission.id}-${index}`}>
                      <span className="xs-replay-mission-head">
                        <b>{mission.title}</b>
                        <span className={completed ? 'xs-tag' : 'xs-tag xs-tag--plain'}>
                          {completed && percent == null
                            ? '完成了'
                            : `${formatInt(mission.progress)}/${formatInt(mission.total)}${percent != null ? `（${percent}%）` : ''}`}
                        </span>
                      </span>
                      <span className="xs-muted xs-small">{status}</span>
                      {percent != null && (
                        <span className="xs-data-track" aria-hidden="true">
                          <span style={{ width: `${percent}%` }} />
                        </span>
                      )}
                      {report.players.some((player) => mission.damageByPlayer?.[player.id] != null) && (
                        <span className="xs-replay-mission-damage xs-small">
                          {report.players.map((player) => (
                            <span key={player.id}>
                              <SeatDot color={playerSeatColor(player)} />
                              {player.label} <b>{formatInt(mission.damageByPlayer?.[player.id])}</b>
                            </span>
                          ))}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}
      </aside>
    </div>
  );
}
