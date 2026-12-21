import { useMemo, useState } from 'react';
import { hasCompleteRoster } from '../../../../shared/replayEvidence';
import { formatPre6Counts, formatPre6Rate, pre6Rate } from '../../../../pages/player/replay/replayExports';
import {
  recordedTransfers,
  replayEventTargets,
  transferParticipants,
  transferSummaryNotice,
} from '../../../../pages/player/replay/replayNavigation';
import { economyTotals, opportunityStatus, recordedOpportunities, replayOverview } from '../../../../pages/player/replay/replayOverview';
import { analyzeReplayTransfers } from '../../../../pages/player/replay/replayTransfers';
import { formatInt, formatRatio, formatSignedInt, replayActor } from '../../../../pages/player/replay/replayShared';
import { Choice } from '../../controls';
import { EconomyChart } from './Charts';
import { focusAround } from './focus';
import { JumpButton, SeatDot, SortHead, Who, useSort, type Jump, type Report } from './parts';

type LedgerKey = 'slot' | 'totalDamage' | 'netEconomy' | 'totalGold' | 'starSpend' | 'conversionRatio' | 'movePoint' | 'pre6Willingness';

/** 经济与转账：谁给谁转了钱、每轮赚亏多少、整局的经济表。 */
export function Economy({ report, onJump }: { report: Report; onJump: Jump }) {
  const [view, setView] = useState<'actual' | 'opportunities'>('actual');
  const [who, setWho] = useState('all');
  const [round, setRound] = useState('all');
  const sort = useSort<LedgerKey>('slot');

  const complete = hasCompleteRoster(report);
  const overview = useMemo(() => replayOverview(report.meta.modeId, report.players, complete), [report, complete]);
  const targets = useMemo(() => replayEventTargets(report), [report]);
  const transfers = useMemo(() => recordedTransfers(report), [report]);
  const participants = useMemo(() => transferParticipants(report), [report]);
  const summaryNotice = transferSummaryNotice(report.transferSummary, transfers);
  const { roles, reviews, best, incompletePayments } = useMemo(() => analyzeReplayTransfers(report), [report]);
  const opportunities = useMemo(() => recordedOpportunities(report.transferSummary, report.meta.rounds), [report]);
  const totals = useMemo(() => economyTotals(report), [report]);
  const rounds = useMemo(() => Array.from({ length: Math.max(0, report.meta.rounds) }, (_, i) => i + 1), [report.meta.rounds]);

  const shownTransfers = transfers.rows.filter(
    (row) => (who === 'all' || row.fromPid === who || row.toPid === who) && (round === 'all' || String(row.round) === round),
  );
  const shownOpportunities = opportunities.rows.filter((row) => (who === 'all' || row.pid === who) && (round === 'all' || String(row.round) === round));

  const ledger = useMemo(() => {
    const value = (player: Report['players'][number]) =>
      sort.key === 'pre6Willingness' ? pre6Rate(player, report.meta.rounds) : player[sort.key];
    return [...report.players].sort((a, b) => {
      const av = value(a);
      const bv = value(b);
      if (av === bv || (av == null && bv == null)) return a.slot - b.slot;
      if (av == null) return 1;
      if (bv == null) return -1;
      return sort.dir === 'asc' ? av - bv : bv - av;
    });
  }, [report.players, report.meta.rounds, sort.key, sort.dir]);

  return (
    <div className="xs-replay-view xs-replay-wide">
      <section aria-labelledby="xs-replay-transfers">
        <h2 className="xs-h-section" id="xs-replay-transfers">
          {overview.transfers}
        </h2>
        <p className="xs-figure-line">
          记下了 {formatInt(transfers.count)} 笔，一共 {formatInt(transfers.total)} 星币。
        </p>
        <p className="xs-muted xs-small">
          能走到商店却没去的：{opportunities.missed}
          {transfers.omitted > 0 && `；另有 ${transfers.omitted} 条记录核实不了，没算进实际转账`}
          {transfers.duplicates ? `；合并了 ${transfers.duplicates} 条重复记录` : ''}。
        </p>
        {summaryNotice && <p className="xs-note">{summaryNotice}</p>}
        {opportunities.incomplete && <p className="xs-note">有些到店记录缺了或者互相对不上，机会只列能核实的。</p>}

        <div className="xs-replay-table-wrap">
          <table className="xs-replay-table">
            <thead>
              <tr>
                <th>谁</th>
                <th className="is-num">转出</th>
                <th className="is-num">收到</th>
                <th className="is-num">前 6 轮代付率</th>
                <th>能到店却没去的轮次</th>
                {roles.size > 0 && <th>推测的分工</th>}
              </tr>
            </thead>
            <tbody>
              {report.players.map((player, index) => {
                const role = roles.get(player.id);
                return (
                  <tr key={player.id}>
                    <td>
                      <Who player={player} fallbackSlot={index + 1} />
                    </td>
                    <td className="is-num">{formatInt(player.transferOut)}</td>
                    <td className="is-num">{formatInt(player.transferIn)}</td>
                    <td className="is-num">
                      <b>{formatPre6Rate(player, report.meta.rounds)}</b>
                      <span className="xs-muted xs-small xs-replay-sub">{formatPre6Counts(player, report.meta.rounds)}</span>
                    </td>
                    <td>{player.missedShopRounds.length > 0 ? player.missedShopRounds.map((r) => `第 ${r} 轮`).join('、') : '没有'}</td>
                    {roles.size > 0 && (
                      <td>
                        {role && (
                          <details className="xs-replay-role">
                            <summary>{role.label}</summary>
                            <span className="xs-muted xs-small">
                              {role.reason}
                              {role.weights &&
                                `（筹码倾向：攻击 ${role.weights.attack}，卡牌 ${role.weights.card}，辅助 ${role.weights.support}，坦克 ${role.weights.tank}）`}
                            </span>
                          </details>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="xs-muted xs-small">
          代付率 = 前 6 轮里代付的轮数 ÷ 有机会的轮数。手里有星币、按掷出的点数能走到商店，就算一次机会；同一轮可以有好几个人有机会。
          {roles.size > 0 && '分工是照筹码倾向、角色技能和这局的表现猜的，只作参考，点开能看依据。'}
        </p>

        {best?.funding && (
          <div className="xs-note xs-replay-funding">
            <span>
              <b>这局的升星支援：{replayActor(best.from, report.players)}</b>
              <span>{best.funding.detail}</span>
            </span>
            <span className="xs-chip-row">
              {Array.from(best.funding.items, ([transfer, { play, stars, round: starRound }]) => (
                <button
                  key={play.target.position}
                  type="button"
                  className="xs-btn xs-btn--outline xs-btn--sm"
                  title={`${replayActor(play.to, report.players)} 在第 ${starRound} 轮升到 ${stars} 星`}
                  onClick={() =>
                    onJump(
                      play.target.position,
                      focusAround(
                        report.steps,
                        play.target.position,
                        play.target.precision === 'step',
                        `${replayActor(best.from, report.players)} 的升星支援`,
                        `${replayActor(play.to, report.players)} 在第 ${starRound} 轮升到 ${stars} 星`,
                      ),
                    )
                  }
                >
                  第 {transfer.round} 轮，第 {play.target.position + 1} 步
                </button>
              ))}
            </span>
          </div>
        )}

        <div className="xs-data-filters xs-replay-filters">
          <Choice
            label="看什么"
            value={view}
            options={[
              ['actual', `实际转账 ${transfers.rows.length}`],
              ['opportunities', `转账机会 ${opportunities.total}`],
            ]}
            onChange={setView}
          />
          <select className="xs-select" aria-label="和谁有关" value={who} onChange={(event) => setWho(event.target.value)}>
            <option value="all">所有人</option>
            {Array.from(participants, ([id, player]) => (
              <option key={id} value={id}>
                {player.name}
              </option>
            ))}
          </select>
          <select className="xs-select" aria-label="哪一轮" value={round} onChange={(event) => setRound(event.target.value)}>
            <option value="all">所有轮</option>
            {rounds.map((r) => (
              <option key={r} value={String(r)}>
                第 {r} 轮
              </option>
            ))}
          </select>
        </div>
        {view === 'actual' && incompletePayments && <p className="xs-note">有些转账记录缺了，或者和回放对不上。</p>}

        {view === 'actual' ? (
          shownTransfers.length === 0 ? (
            <p className="xs-look-empty xs-muted">这样筛下来没有转账记录。</p>
          ) : (
            <ul className="xs-rows">
              {shownTransfers.map((transfer, index) => {
                const from = participants.get(transfer.fromPid);
                const to = participants.get(transfer.toPid);
                const target = targets.get(transfer);
                const review = reviews.get(transfer);
                const featured = best?.funding ? best.funding.items.has(transfer) : best?.event === transfer;
                return (
                  <li key={`${transfer.index}-${transfer.stepIndex}-${index}`} className="xs-row xs-replay-transfer">
                    <span className={`xs-tile${featured ? ' xs-tile--on' : ''}`} aria-hidden="true">
                      {transfer.round}
                    </span>
                    <span className="xs-row-main">
                      <span className="xs-row-title">
                        {from && <SeatDot color={from.color} />}
                        {from?.name ?? '没列名的玩家'} → {to && <SeatDot color={to.color} />}
                        {to?.name ?? '没列名的玩家'}
                        {featured && <span className="xs-tag xs-replay-inline-tag">{best?.funding ? '支援片段' : '这局最值得看'}</span>}
                      </span>
                      <span className="xs-row-note">
                        第 {transfer.round} 轮，{transfer.source}
                        {review && (
                          <>
                            。<b>{review.title}</b> {review.reason}
                          </>
                        )}
                      </span>
                    </span>
                    <span className="xs-replay-amount">{transfer.amount} 星币</span>
                    {target && (
                      <JumpButton
                        precise={target.precision === 'step'}
                        onClick={() =>
                          onJump(
                            target.position,
                            focusAround(
                              report.steps,
                              target.position,
                              target.precision === 'step',
                              `${from?.name ?? '没列名的玩家'} 给 ${to?.name ?? '没列名的玩家'} 转了 ${transfer.amount} 星币`,
                              `第 ${transfer.round} 轮，${transfer.source}`,
                            ),
                          )
                        }
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          )
        ) : shownOpportunities.length === 0 ? (
          <p className="xs-look-empty xs-muted">这样筛下来没有转账机会。</p>
        ) : (
          <ul className="xs-rows">
            {shownOpportunities.map((opportunity, index) => {
              const target = targets.get(opportunity);
              const took = opportunity.paid && !opportunity.missedShop;
              return (
                <li key={`${opportunity.round}-${opportunity.pid}-${index}`} className="xs-row xs-replay-transfer">
                  <span className="xs-tile" aria-hidden="true">
                    {opportunity.round}
                  </span>
                  <span className="xs-row-main">
                    <span className="xs-row-title">
                      {participants.get(opportunity.pid)?.name ?? '没列名的玩家'}
                      <span className={`xs-tag xs-replay-inline-tag${took ? '' : ' xs-tag--plain'}`}>{opportunityStatus(opportunity)}</span>
                    </span>
                    <span className="xs-row-note">
                      第 {opportunity.round} 轮，{opportunity.isRemote ? '远程商店' : `掷出 ${formatInt(opportunity.roll)}`}，带着 {formatInt(opportunity.gold)}{' '}
                      星币；能到的商店格：
                      {opportunity.reachableShops.length > 0 ? opportunity.reachableShops.join('、') : opportunity.isRemote ? '远程' : '没有'}
                    </span>
                  </span>
                  {target && (
                    <JumpButton
                      precise={target.precision === 'step'}
                      onClick={() =>
                        onJump(
                          target.position,
                          focusAround(
                            report.steps,
                            target.position,
                            target.precision === 'step',
                            `${participants.get(opportunity.pid)?.name ?? '没列名的玩家'} 的转账机会`,
                            `第 ${opportunity.round} 轮，${opportunityStatus(opportunity)}`,
                          ),
                        )
                      }
                    />
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="xs-replay-economy">
        <h2 className="xs-h-section xs-page-section" id="xs-replay-economy">
          每一轮赚了多少
        </h2>
        <p className="xs-muted xs-small">
          {!complete && '只算有记录的成员。'}开局星币 {totals.opening}，正式轮净经济 {totals.net}
          {totals.coverage && `（${totals.coverage}）`}。其中打怪 {totals.monster}，转账收入 {totals.transfer}，筹码 {totals.chip}，其他 {totals.other}，流出{' '}
          {totals.out}。
        </p>
        <EconomyChart report={report} rows={totals.rows} />
      </section>

      <section aria-labelledby="xs-replay-ledger">
        <div className="xs-replay-section-head xs-page-section">
          <h2 className="xs-h-section" id="xs-replay-ledger">
            {overview.ledger}
          </h2>
          <span className="xs-muted xs-small">点表头可以排序</span>
        </div>
        <div className="xs-replay-table-wrap">
          <table className="xs-replay-table">
            <thead>
              <tr>
                <SortHead id="slot" sort={sort} num={false}>
                  谁
                </SortHead>
                <SortHead id="totalDamage" sort={sort}>
                  总伤害 / 有效
                </SortHead>
                <SortHead id="netEconomy" sort={sort}>
                  净经济
                </SortHead>
                <SortHead id="totalGold" sort={sort}>
                  累计星币
                </SortHead>
                <SortHead id="starSpend" sort={sort}>
                  升星花费
                </SortHead>
                <th className="is-num">转出 / 收到</th>
                <SortHead id="conversionRatio" sort={sort}>
                  转化比
                </SortHead>
                <SortHead id="movePoint" sort={sort}>
                  行动点
                </SortHead>
                <SortHead id="pre6Willingness" sort={sort}>
                  前 6 轮代付率
                </SortHead>
              </tr>
            </thead>
            <tbody>
              {ledger.map((player) => (
                <tr key={player.id}>
                  <td>
                    <Who player={player} />
                    <span className="xs-muted xs-small xs-replay-sub">{player.nick}</span>
                  </td>
                  <td className="is-num">
                    <b>{formatInt(player.totalDamage)}</b> / {formatInt(player.realDamage)}
                  </td>
                  <td className="is-num">
                    <b>{formatSignedInt(player.netEconomy)}</b>
                  </td>
                  <td className="is-num">{formatInt(player.totalGold)}</td>
                  <td className="is-num">{formatInt(player.starSpend)}</td>
                  <td className="is-num">
                    {formatInt(player.transferOut)} / {formatInt(player.transferIn)}
                  </td>
                  <td className="is-num">{formatRatio(player.conversionRatio)}</td>
                  <td className="is-num">{formatInt(player.movePoint)}</td>
                  <td className="is-num">{formatPre6Rate(player, report.meta.rounds)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
