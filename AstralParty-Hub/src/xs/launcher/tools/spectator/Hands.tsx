import { groupCardsForDisplay } from '../../../../shared/cardRegistry';
import { assetUrl } from '../../../../shared/runtime';
import type { PlayerHandSummary } from '../../../../shared/types';
import type { SpectatorLifecycleState, SpectatorRoomState } from '../../../../pages/spectator/spectatorTransition';
import { handsText } from './words';

const SEATS = 4;

function Hand({ seat, player, mine, stale, zh }: { seat: number; player: PlayerHandSummary | null; mine: boolean; stale: boolean; zh: boolean }) {
  const cards = player ? groupCardsForDisplay(player.cardIds) : [];
  return (
    <li className="xs-spec-seat" data-empty={!player} data-stale={stale}>
      <div className="xs-spec-seat-head">
        <span className="xs-tile xs-spec-seat-tile" aria-hidden="true">
          {seat}
        </span>
        <span className="xs-spec-seat-name">
          {player ? (zh ? `玩家 ${player.playerId}` : `Player ${player.playerId}`) : zh ? `${seat} 号位没人` : `Seat ${seat} is empty`}
          {mine && <span className="xs-tag xs-tag--plain">{zh ? '你' : 'You'}</span>}
        </span>
        {player && <span className="xs-spec-seat-count">{zh ? `${player.handSize} 张` : `${player.handSize} cards`}</span>}
      </div>
      {player &&
        (cards.length > 0 ? (
          <ul className="xs-spec-cards">
            {cards.map((item) => (
              <li className="xs-spec-card" key={item.cardId} title={item.card.category}>
                <img
                  src={assetUrl(item.card.icon)}
                  alt=""
                  loading="lazy"
                  onError={(event) => {
                    const img = event.currentTarget;
                    const fallback = assetUrl('/cards/card_fallback.svg');
                    if (!img.src.endsWith('card_fallback.svg')) img.src = fallback;
                  }}
                />
                <span className="xs-spec-card-name">{item.card.name}</span>
                {item.count > 1 && <span className="xs-spec-card-count">×{item.count}</span>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="xs-muted xs-small">{player.handSize === 0 ? (zh ? '手里没有牌。' : 'No cards in hand.') : zh ? '牌的内容还没同步过来。' : 'The cards have not synced yet.'}</p>
        ))}
    </li>
  );
}

/** 四家手牌。只显示小号在观战里真实收到的数据。 */
export function Hands({ room, lifecycle, connected, mainPlayerId, zh }: { room: SpectatorRoomState; lifecycle: SpectatorLifecycleState; connected: boolean; mainPlayerId: number | null; zh: boolean }) {
  const players = Object.values(room.roomPlayers || {});
  return (
    <section aria-labelledby="xs-spec-hands" id="spectator-hand-grid">
      <div className="xs-look-section-head">
        <h2 className="xs-h-section" id="xs-spec-hands">
          {zh ? '四家手牌' : 'All four hands'}
        </h2>
        <span className="xs-muted xs-small" role="status">
          {handsText(lifecycle, connected, zh)}
        </span>
      </div>
      <ul className="xs-spec-seats">
        {Array.from({ length: SEATS }, (_, index) => (
          <Hand key={index} seat={index + 1} player={players[index] ?? null} mine={mainPlayerId !== null && players[index]?.playerId === mainPlayerId} stale={!connected} zh={zh} />
        ))}
      </ul>
    </section>
  );
}
