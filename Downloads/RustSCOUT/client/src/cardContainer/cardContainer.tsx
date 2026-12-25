import { useState, useEffect } from 'react';
import { cardKey, type PlayerData } from './player';
import { PlayerModal } from './playerModal';
import { PlayerAvatar } from '../playerAvatar/playerAvatar';
import type { SearchMode } from '../search/searchModes';
import { TrackJournal } from '../tracking/trackJournal';
import type { NotifEvent } from '../notifications/notification';
import { useLang } from '../i18n/LanguageContext';
import { GroupsBar } from '../groups/groupsBar';
import { groupHas, isSamePlayer, memberFromPlayer, MAX_GROUPS, type GroupMember, type GroupsApi } from '../groups/groups';
import { LuDownload, LuX } from 'react-icons/lu';
import './cardContainer.css';

const API = '';
const TRACK_SECONDS = 6000; // для кольцевого прогресса на карточке
export const MAX_CARDS = 20; // максимум карточек одновременно

export interface SearchData {
  steamId?: string;
  bmId?: string;
  serverId?: string;
  // Для истории поиска: каким режимом и что вводили (для ника — сам ник, хотя ищем по bmId)
  mode?: SearchMode;
  query?: string;
  serverName?: string | null;
  timestamp: number;
}

interface CardContainerProps {
  searchQuery: SearchData | null;
  cards: PlayerData[];
  setCards: React.Dispatch<React.SetStateAction<PlayerData[]>>;
  trackingMap: Record<string, number>;
  setSearchQuery: React.Dispatch<React.SetStateAction<SearchData | null>>;
  setSearchError: React.Dispatch<React.SetStateAction<string | null>>;
  onToggleTracking: (player: PlayerData) => void;
  onDeleteCard: (steamId: string) => void;
  trackEvents: NotifEvent[];
  onClearTrackEvents: () => void;
  isAddingCard: boolean;
  setIsAddingCard: React.Dispatch<React.SetStateAction<boolean>>;
  onSearchDone: (search: SearchData, player: PlayerData | null) => void; // запись в историю
  groupsApi: GroupsApi;
}

const CardContainer = ({
  searchQuery,
  cards,
  setCards,
  trackingMap,
  setSearchQuery,
  setSearchError,
  onToggleTracking,
  onDeleteCard,
  trackEvents,
  onClearTrackEvents,
  isAddingCard,
  setIsAddingCard,
  onSearchDone,
  groupsApi,
}: CardContainerProps) => {
  const { t } = useLang();

  const [selectedPlayer, setSelectedPlayer] = useState<PlayerData | null>(null);
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);
  const activeGroup = groupsApi.groups.find((g) => g.id === activeGroupId) ?? null;
  const visibleCards = activeGroup ? cards.filter((c) => groupHas(activeGroup, c)) : cards;
  // Участники открытой папки без карточки — показываем заглушкой, данные по клику «Запросить»
  const stubs = activeGroup ? activeGroup.members.filter((m) => !cards.some((c) => isSamePlayer(m, c))) : [];
  const [requestingKey, setRequestingKey] = useState<string | null>(null);
  useEffect(() => { if (!isAddingCard) setRequestingKey(null); }, [isAddingCard]);

  // Один игрок — обычный поиск, тот же лимит, что и у ручного поиска. Никаких пакетных запросов.
  const requestMember = (m: GroupMember) => {
    if (isAddingCard) return;
    if (cards.length >= MAX_CARDS) { setSearchError('card_limit'); return; }
    setSearchError(null);
    setRequestingKey(m.key);
    setSearchQuery(m.bmId
      ? { bmId: m.bmId, mode: 'bm', query: m.bmId, timestamp: Date.now() }
      : { steamId: m.steamId!, mode: 'steam', query: m.steamId!, timestamp: Date.now() });
  };

  const formatTimer = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  // Запрос данных игрока по SteamID + выбранному серверу
  useEffect(() => {
    if (!searchQuery) return;
    const { steamId, bmId, serverId = '' } = searchQuery;
    if (!steamId && !bmId) return;

    // Уже есть такая карточка? По Steam сверяем steamId, по BM — bmId
    const existingPlayer = cards.find((card) => steamId ? card.steamId === steamId : card.bmId === bmId);
    if (existingPlayer) {
      onSearchDone(searchQuery, existingPlayer);
      setSelectedPlayer(existingPlayer);
      setSearchQuery(null);
      return;
    }

    // Лимит карточек
    if (cards.length >= MAX_CARDS) {
      setSearchError('card_limit');
      setSearchQuery(null);
      return;
    }

    setIsAddingCard(true);
    setSearchError(null);

    const hasServer = serverId && serverId !== 'undefined' && serverId.trim() !== '';
    const queryUrl = bmId
      ? `${API}/api/player/bm/${bmId}`
      : hasServer
      ? `${API}/api/player/${steamId}?server=${encodeURIComponent(serverId.trim())}`
      : `${API}/api/player/${steamId}`;


    fetch(queryUrl)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok || data.matched === false) {
          throw new Error(data.reason || 'unknown_error');
        }
        return data as PlayerData;
      })
      .then((playerData: PlayerData) => {
        const searchedId = hasServer && /^\d+$/.test(serverId.trim()) ? serverId.trim() : null;
        const enriched: PlayerData = {
          ...playerData,
          initialServerId: searchedId || playerData.currentServer?.id || null,
        };
        setCards((prevCards) => [enriched, ...prevCards]);
        onSearchDone(searchQuery, enriched);
        setIsAddingCard(false);
        setSearchQuery(null);
      })
      .catch((err: Error) => {
        console.error('Ошибка добавления карточки:', err.message);
        setSearchError(err.message);
        // Упёрлись в лимит — это не результат поиска, в историю не пишем
        if (err.message !== 'rate_limited') onSearchDone(searchQuery, null);
        setIsAddingCard(false);
        setSearchQuery(null);
      });
  }, [searchQuery]);

  // Модалка должна показывать свежие данные (текущий сервер обновляется опросом),
  // поэтому берём актуальную карточку из cards, а не замороженный selectedPlayer.
  const activePlayer = selectedPlayer
    ? cards.find((c) => cardKey(c) === cardKey(selectedPlayer))
    : null;

  const cardCount = cards.length + (isAddingCard ? 1 : 0);

  return (
    <>
      <div className="cardWrapper">
        <div className="cardLayout">
          <div className="cardMain">
            {/* Папки и сетка карточек — один блок: полоса папок всегда ровно по ширине зоны игроков */}
            <div className="cardZone">
            <GroupsBar
              api={groupsApi}
              cards={cards}
              active={activeGroup ? activeGroup.id : null}
              onSelect={setActiveGroupId}
            />
            <div className="cardContainer">
          <span
            className={`cardCount ${cardCount >= MAX_CARDS ? 'full' : ''}`}
            title={t('cardContainer.cardsAddedTitle')}
          >
            {cardCount}/{MAX_CARDS}
          </span>

          {isAddingCard && !requestingKey && (
            <div className="card skeletonCard">
              <div className="cardImage skeletonImage skeletonShimmer" />
              <div className="cardInfo skeletonInfo">
                <div className="skeletonLine skeletonName skeletonShimmer" />
                <div className="skeletonLine skeletonStatus skeletonShimmer" />
              </div>
            </div>
          )}

          {visibleCards.map((player) => {
            const folders = groupsApi.groupsOf(player);
            const playerTimer = trackingMap[cardKey(player)] || 0;
            const isTracked = playerTimer > 0;

            // Кружок в левом верхнем углу: зелёный — на сервере, жёлтый — сменил
            // сервер, красный — оффлайн.
            const statusColor = !player.isOnline
              ? '#ef4444'
              : player.hasLeftInitialServer
              ? '#eab308'
              : '#22c55e';

            return (
              <div
                key={cardKey(player)}
                className="card"
                onClick={() => setSelectedPlayer(player)}
              >
                <span
                  className="cardStatusCorner"
                  title={
                    !player.isOnline
                      ? t('cardContainer.offline')
                      : player.hasLeftInitialServer
                      ? t('cardContainer.switchedServer')
                      : t('cardContainer.onServer')
                  }
                  style={{ background: statusColor, boxShadow: `0 0 6px ${statusColor}` }}
                />

                <div className="cardImage">
                  <PlayerAvatar src={player.steam?.avatarfull} alt={player.steam?.personaname} />
                </div>

                <div className="cardInfo">
                  <p className="cardPlayerName">
                    { player.steam?.personaname || player.bmName || t('cardContainer.bmFallback', { id: player.bmId ?? '' })}
                  </p>

                  <div className="cardStatusRow">
                    <span
                      className="cardStatusDot"
                      style={{
                        backgroundColor: player.isOnline
                          ? '#22c55e'
                          : player.steam?.personastate === 1
                          ? '#38bdf8'
                          : '#64748b',
                      }}
                    ></span>
                    <span className="cardStatusLabel">
                      {player.isOnline
                        ? t('playerModal.statusInGame')
                        : player.steam?.personastate === 1
                        ? t('playerModal.statusOnlineSteam')
                        : t('playerModal.statusOffline')}
                    </span>
                  </div>
                </div>

                {folders.length > 0 && (
                  <span className="cardFolders" title={folders.map((g) => g.name).join(', ')}>
                    {folders.slice(0, 4).map((g) => <span key={g.id} style={{ background: g.color }} />)}
                  </span>
                )}

                {isTracked && (
                  <div className="cardCircularTimer" title={t('playerModal.trackingLabel', { time: formatTimer(playerTimer) })}>
                    <svg className="cardTimerSvg" viewBox="0 0 36 36">
                      <circle className="cardCircleBg" cx="18" cy="18" r="15" />
                      <circle
                        className="cardCircleProgress"
                        cx="18"
                        cy="18"
                        r="15"
                        style={{
                          strokeDasharray: 94.25,
                          strokeDashoffset: 94.25 * (1 - playerTimer / TRACK_SECONDS),
                        }}
                      />
                    </svg>
                    <span className="cardTimerText">{formatTimer(playerTimer)}</span>
                  </div>
                )}
              </div>
            );
          })}

          {activeGroup && stubs.map((m) => {
            const busy = requestingKey === m.key;
            return (
              <div
                key={`stub-${m.key}`}
                className={`card cardStub ${busy ? 'isBusy' : ''}`}
                role="button"
                tabIndex={0}
                onClick={() => requestMember(m)}
                onKeyDown={(e) => { if (e.key === 'Enter') requestMember(m); }}
                title={t('groups.requestTitle')}
              >
                <div className="cardImage">
                  <PlayerAvatar src={m.avatar} alt={m.name} />
                </div>
                <div className="cardInfo">
                  <p className="cardPlayerName">{m.name}</p>
                  <span className="cardStubAction">
                    <LuDownload /> {busy ? t('groups.requesting') : t('groups.request')}
                  </span>
                </div>
                <button
                  type="button"
                  className="cardStubRemove"
                  onClick={(e) => { e.stopPropagation(); groupsApi.removeMember(activeGroup.id, m.key); }}
                  aria-label={t('groups.removeFromFolder')}
                  title={t('groups.removeFromFolder')}
                >
                  <LuX />
                </button>
              </div>
            );
          })}

          {!isAddingCard && cards.length === 0 && stubs.length === 0 && (!activeGroup || activeGroup.members.length === 0) && (
            <p className="cardEmpty">{t('cardContainer.emptyHint')}</p>
          )}
            </div>
            </div>
          </div>

          <aside className="cardJournal">
            <TrackJournal events={trackEvents} onClear={onClearTrackEvents} />
          </aside>
        </div>
      </div>

      {activePlayer && (
        <PlayerModal
          player={activePlayer}
          onClose={() => setSelectedPlayer(null)}
          onDelete={(steamId) => { onDeleteCard(steamId); setSelectedPlayer(null); }}
          isTracking={(trackingMap[cardKey(activePlayer)] || 0) > 0}
          trackingTimer={trackingMap[cardKey(activePlayer)] || 0}
          trackTotalSeconds={TRACK_SECONDS}
          onToggleTracking={onToggleTracking}
          trackEvents={trackEvents.filter((e) => e.steamId === cardKey(activePlayer))}
          groups={groupsApi.groups}
          onToggleGroup={(id) => groupsApi.togglePlayer(id, activePlayer)}
          onCreateGroup={(name) => groupsApi.createGroup(name, [memberFromPlayer(activePlayer)])}
          canCreateGroup={groupsApi.groups.length < MAX_GROUPS}
        />
      )}
    </>
  );
};

export default CardContainer;
