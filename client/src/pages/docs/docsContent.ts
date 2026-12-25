// Содержимое страницы «Документация». Отдельно от translations.ts: здесь длинные
// структурированные тексты (списки, таблицы зависимостей), а не короткие подписи.
//
// Правило для текста: объясняем пользователю, ЧТО происходит и ОТ ЧЕГО зависит
// результат, но не описываем внутреннюю кухню (источники, ключи, алгоритмы
// сопоставления, точные интервалы и лимиты сверх того, что уже сказано в FAQ).

import type { Lang } from '../../i18n/translations';

export type DocBlock =
  | { type: 'p'; text: string }
  | { type: 'steps'; items: string[] }
  | { type: 'terms'; items: { term: string; text: string }[] }
  | { type: 'deps'; head: [string, string]; rows: [string, string][] }
  | { type: 'legend'; items: { color: string; term: string; text: string }[] }
  | { type: 'note'; text: string };

export interface DocSection {
  id: string;
  title: string;
  blocks: DocBlock[];
}

export interface DocsCopy {
  title: string;
  lead: string;
  tocLabel: string;
  badge: string;
  ctaSearch: string;
  ctaSession: string;
  sections: DocSection[];
}

const ru: DocsCopy = {
  title: 'Как устроен RustScout',
  lead: 'Короткое руководство: что делает каждая функция, что нужно ввести, чтобы она сработала, и почему иногда результат не тот, что ожидался. Без технических подробностей — только то, что влияет на ваш поиск.',
  tocLabel: 'Разделы',
  badge: 'Документация',
  ctaSearch: 'Открыть поиск',
  ctaSession: 'Открыть сессию',
  sections: [
    {
      id: 'quickstart',
      title: 'Быстрый старт',
      blocks: [
        { type: 'steps', items: [
          'Откройте вкладку «Поиск».',
          'Выберите режим: BM ID, Steam + сервер или никнейм. Не уверены — начните с BM ID, он самый надёжный.',
          'Введите данные и нажмите стрелку (или Enter). Найденный игрок появится карточкой ниже.',
          'Нажмите на карточку — откроется профиль: статус, наигранные часы, сервера, никнеймы и активность.',
          'Включите отслеживание в профиле игрока — смена сервера и уход начнут появляться в журнале справа.',
        ] },
        { type: 'note', text: 'Входить через Steam для поиска не обязательно. Аккаунт нужен для сессий с друзьями и для расширенной истории.' },
      ],
    },
    {
      id: 'modes',
      title: 'Режимы поиска',
      blocks: [
        { type: 'p', text: 'Три режима решают одну задачу — найти игрока, — но опираются на разные данные. Поэтому один и тот же человек может находиться в одном режиме и не находиться в другом.' },
        { type: 'terms', items: [
          { term: 'BM ID', text: 'ID игрока в BattleMetrics или ссылка на его страницу. Сервер указывать не нужно, закрытый профиль Steam не мешает. Самый предсказуемый режим: если игрок есть в BattleMetrics — он найдётся.' },
          { term: 'Steam + сервер', text: 'SteamID64 (17 цифр, начинается с 7656…) и сервер, где игрок находится прямо сейчас. Мы сверяем текущий ник в Steam с теми, кто сейчас на этом сервере. Удобно, когда у вас есть только Steam-профиль.' },
          { term: 'Никнейм', text: 'Увидели ник в игре — начните вводить (от 3 символов). Подсказки показывают совпадения среди тех, кто сейчас или совсем недавно был онлайн на отслеживаемых серверах. Выберите игрока из списка — дальше поиск идёт как по BM ID.' },
        ] },
        { type: 'deps', head: ['Если…', '…то'], rows: [
          ['Ник в игре отличается от ника в Steam', 'Режим «Steam + сервер» может не найти игрока. Используйте BM ID или поиск по нику.'],
          ['Игрок сейчас не на выбранном сервере', '«Steam + сервер» ответит, что игрок не в сети на этом сервере, — даже если он играет в другом месте.'],
          ['Игрок давно не заходил на наши сервера', 'В подсказках по нику его не будет. BM ID найдёт его всё равно.'],
          ['Сервер не из списка', 'Можно ввести название вручную, но данных об онлайне по нему может не оказаться.'],
          ['Игрок уже однажды был найден по Steam', 'Повторные поиски этого игрока проходят увереннее и быстрее.'],
        ] },
      ],
    },
    {
      id: 'cards',
      title: 'Карточки и статусы',
      blocks: [
        { type: 'p', text: 'Каждый найденный игрок — это карточка. Одновременно их может быть до 20; счётчик в левом верхнем углу блока. Повторный поиск того же игрока не создаёт дубль, а открывает его карточку.' },
        { type: 'legend', items: [
          { color: '#22c55e', term: 'Зелёный угол', text: 'Игрок на сервере, с которого началось отслеживание.' },
          { color: '#eab308', term: 'Жёлтый угол', text: 'Игрок сменил сервер.' },
          { color: '#ef4444', term: 'Красный угол', text: 'Игрок не в игре.' },
        ] },
        { type: 'terms', items: [
          { term: 'В игре (Rust)', text: 'Игрок сейчас на одном из серверов.' },
          { term: 'В сети (Steam)', text: 'Steam онлайн, но в Rust игрок не замечен. Видно только при открытом профиле Steam.' },
          { term: 'Не в сети', text: 'Ни в игре, ни в Steam.' },
        ] },
        { type: 'note', text: 'Карточки живут в текущей вкладке браузера: после перезагрузки страницы их нужно найти заново. История поиска при этом сохраняется — повторить поиск можно в один клик.' },
      ],
    },
    {
      id: 'folders',
      title: 'Папки',
      blocks: [
        { type: 'p', text: 'Папка — это именованная группа игроков: клан, соседи по базе, друзья. В отличие от карточек, папки не пропадают после перезагрузки. Без входа они хранятся в этом браузере, а со входом через Steam — в аккаунте и одинаковые на всех устройствах.' },
        { type: 'terms', items: [
          { term: 'Создать', text: 'Кнопка «+ Папка» в полосе над карточками.' },
          { term: 'Добавить игрока', text: 'Откройте профиль игрока и отметьте нужные папки.' },
          { term: 'Фильтр', text: 'Нажмите на папку над карточками — останутся только её игроки. Цветные точки на карточке показывают, в каких папках игрок.' },
          { term: 'Запросить', text: 'Игроки папки без карточки (например, после перезагрузки страницы) видны бледными плашками. Нажмите на плашку — данные игрока загрузятся, как при обычном поиске. Крестик на плашке убирает игрока из папки.' },
          { term: 'Синхронизация', text: 'При первом входе через Steam папки из браузера переносятся в аккаунт. Справа в полосе папок видно, сохранены ли изменения.' },
        ] },
        { type: 'note', text: 'Удаление папки не трогает карточки, а удаление карточки не убирает игрока из папки.' },
      ],
    },
    {
      id: 'tracking',
      title: 'Отслеживание и журнал',
      blocks: [
        { type: 'p', text: 'Отслеживание включается в профиле игрока (вкладка «Обзор»). Пока оно активно, на карточке крутится кольцо с таймером, а события попадают в журнал справа от карточек и во вкладку «Активность» профиля.' },
        { type: 'terms', items: [
          { term: 'Смена', text: 'Игрок перешёл на другой сервер.' },
          { term: 'Покинул', text: 'Игрок вышел с сервера и пока нигде не появился.' },
          { term: 'Возвращение', text: 'Игрок вернулся на исходный сервер — тот, с которого началось отслеживание.' },
          { term: 'Онлайн', text: 'Игрок снова зашёл в игру.' },
        ] },
        { type: 'deps', head: ['От чего зависит', 'Как это влияет'], rows: [
          ['Популярность сервера', 'Чем популярнее сервер, тем чаще он обновляется и тем быстрее приходит событие. На небольших серверах задержка больше.'],
          ['Открытая вкладка', 'События собираются, пока открыта страница. Закрыли вкладку — отслеживание остановится по истечении окна.'],
          ['Окно отслеживания', 'Отслеживание ограничено по времени — оставшееся время видно на кольце карточки. Можно выключить раньше.'],
          ['Разрешение на звук', 'Браузер разрешает звук только после действия пользователя. Клик по кнопке отслеживания его разблокирует.'],
        ] },
        { type: 'note', text: 'Выход из игры фиксируется не мгновенно: сервер должен обновить список онлайна. Пара минут задержки — это нормально.' },
      ],
    },
    {
      id: 'profile',
      title: 'Активность, сервера, никнеймы',
      blocks: [
        { type: 'terms', items: [
          { term: 'Наиграно', text: 'Часы по данным BattleMetrics. Сервера Facepunch, китайские и малопопулярные в эту цифру не входят, поэтому она обычно меньше, чем в Steam.' },
          { term: 'Активность', text: 'Тепловая карта за 7 дней по часам, в вашем часовом поясе. Учитывается только время на отслеживаемых серверах — чем дольше мы видим игрока, тем точнее картина.' },
          { term: 'Сервера', text: 'Где игрок проводит больше всего времени и когда был там последний раз.' },
          { term: 'Никнеймы', text: 'Ники, под которыми игрок встречался раньше, с поиском по ним.' },
        ] },
        { type: 'note', text: 'Если активность пустая — значит, игрок не попадался на наших серверах последние дни. Это не ошибка.' },
      ],
    },
    {
      id: 'session',
      title: 'Сессии — общая комната с друзьями',
      blocks: [
        { type: 'p', text: 'Сессия — это комната, где у всей группы один общий список игроков. Кто-то из друзей нашёл игрока — он сразу появляется у всех, вместе со статусом и лентой событий.' },
        { type: 'steps', items: [
          'Войдите через Steam — сессии доступны только авторизованным пользователям.',
          'Создайте комнату: получите код из 8 символов и ссылку-приглашение.',
          'Отправьте друзьям ссылку или продиктуйте код в войсе — это одно и то же.',
          'Добавляйте игроков через общий поиск в комнате или одной кнопкой из своих карточек.',
        ] },
        { type: 'terms', items: [
          { term: 'Карточка игрока', text: 'Нажмите на игрока в списке комнаты — откроется та же карточка, что на главной: статистика, активность, сервера, ники. Оттуда можно положить игрока в папку (или создать новую), поставить на отслеживание или добавить в свои карточки.' },
          { term: 'Поиск по клану', text: 'Есть только в комнатах. Режим «Клан»: введите тег из ника (2–8 символов) — покажем всех на наших серверах с этой припиской: в скобках, отдельным словом или через разделитель. Отметьте нужных — они попадут в общий список.' },
        ] },
        { type: 'terms', items: [
          { term: 'Владелец', text: 'Тот, кто создал комнату. Может закрыть вход, сменить код и выгнать участника. Если владелец уходит, права переходят к тому, кто в комнате дольше всех.' },
          { term: 'Закрыть вход', text: 'Новые участники не смогут войти, даже со ссылкой. Те, кто уже внутри, остаются.' },
          { term: 'Сменить код', text: 'Старая ссылка и код перестают работать. Полезно, если приглашение ушло не туда.' },
          { term: 'Выгнать', text: 'Участник покидает комнату и больше не сможет в неё войти.' },
        ] },
        { type: 'deps', head: ['Ограничение', 'Значение'], rows: [
          ['Участников в комнате', 'до 8'],
          ['Игроков в общем списке', 'до 20'],
          ['Комнат на человека', 'одна одновременно — вход в новую выводит из старой'],
          ['Срок жизни', 'комната исчезает через сутки без активности'],
        ] },
        { type: 'note', text: 'Статус игрока в комнате (онлайн и сервер) виден, пока он на одном из отслеживаемых серверов. Убрать игрока из списка может тот, кто его добавил, или владелец.' },
      ],
    },
    {
      id: 'history',
      title: 'История поиска',
      blocks: [
        { type: 'p', text: 'Каждый поиск — успешный или нет — попадает в историю под карточками. Оттуда его можно повторить или удалить.' },
        { type: 'terms', items: [
          { term: 'Без входа', text: 'Видно 5 последних записей. Хранятся только в этом браузере.' },
          { term: 'С входом через Steam', text: 'На главной — 10 последних записей, а в профиле, в разделе «История поиска», — все последние 100, с поиском и фильтром. История привязана к аккаунту и одинакова на всех устройствах.' },
        ] },
        { type: 'note', text: 'Без входа очистка данных браузера удаляет и историю. При первом входе через Steam история из браузера переносится в аккаунт.' },
      ],
    },
    {
      id: 'account',
      title: 'Вход через Steam',
      blocks: [
        { type: 'p', text: 'Вход идёт через официальную страницу Steam. Мы получаем только публичный профиль: ник, аватар и SteamID. Пароль, почта и платёжные данные сайту недоступны.' },
        { type: 'terms', items: [
          { term: 'Что даёт аккаунт', text: 'Сессии с друзьями, расширенную историю и настройки в профиле. Дальше — интеграция с Rust+ и уведомления.' },
          { term: 'Выход', text: 'Кнопка «Выйти» в профиле. Сессия входа и так истекает сама через некоторое время.' },
        ] },
      ],
    },
    {
      id: 'limits',
      title: 'Свежесть данных и лимиты',
      blocks: [
        { type: 'deps', head: ['Что', 'Как работает'], rows: [
          ['Список онлайна', 'Популярные сервера обновляются примерно раз в минуту, остальные — реже. Старых снимков не показываем.'],
          ['Количество поисков', 'Есть лимит в минуту на одно подключение. Упёрлись — подождите минуту.'],
          ['Подсказки по нику', 'Отдельный, более мягкий лимит — набор текста его почти не расходует.'],
          ['Отслеживаемые сервера', 'Топ серверов Rust по реальной активности. Нужного нет — напишите нам.'],
        ] },
      ],
    },
    {
      id: 'troubleshooting',
      title: 'Если что-то не работает',
      blocks: [
        { type: 'deps', head: ['Сообщение', 'Что делать'], rows: [
          ['Профиль Steam не найден', 'Проверьте SteamID64: 17 цифр. Ссылка вида /id/name не подходит — нужен числовой ID.'],
          ['Игрок не в сети на выбранном сервере', 'Игрок не на этом сервере или его ник в игре отличается от Steam. Попробуйте BM ID или поиск по нику.'],
          ['Нет данных об онлайне на этом сервере', 'Сервер пока не обновился или его нет среди отслеживаемых. Попробуйте позже.'],
          ['Ошибка при обращении к BattleMetrics', 'Временная проблема на стороне источника. Повторите через минуту.'],
          ['Достигнут лимит карточек', 'Удалите ненужную карточку в профиле игрока.'],
          ['Слишком много поисков', 'Сработал лимит. Подождите минуту.'],
        ] },
        { type: 'note', text: 'Не нашли ответа — напишите в Telegram, Discord или на почту внизу главной страницы.' },
      ],
    },
  ],
};

const en: DocsCopy = {
  title: 'How RustScout works',
  lead: "A short guide: what each feature does, what it needs from you to work, and why a result sometimes isn't what you expected. No technical deep-dives — only what affects your search.",
  tocLabel: 'Sections',
  badge: 'Documentation',
  ctaSearch: 'Open search',
  ctaSession: 'Open session',
  sections: [
    {
      id: 'quickstart',
      title: 'Quick start',
      blocks: [
        { type: 'steps', items: [
          'Open the "Search" tab.',
          'Pick a mode: BM ID, Steam + server, or nickname. Not sure? Start with BM ID — it is the most reliable.',
          'Enter the data and press the arrow (or Enter). The player shows up as a card below.',
          'Click the card to open the profile: status, hours played, servers, nicknames, and activity.',
          'Turn on tracking in the player profile — server switches and leaves will start showing up in the journal on the right.',
        ] },
        { type: 'note', text: "You don't need to log in to search. An account is needed for sessions with friends and for extended history." },
      ],
    },
    {
      id: 'modes',
      title: 'Search modes',
      blocks: [
        { type: 'p', text: 'All three modes find a player, but each relies on different data. That is why the same person can be found in one mode and not in another.' },
        { type: 'terms', items: [
          { term: 'BM ID', text: "A BattleMetrics player ID or a link to their page. No server needed, and a private Steam profile doesn't matter. The most predictable mode: if the player is on BattleMetrics, they'll be found." },
          { term: 'Steam + server', text: "A SteamID64 (17 digits, starts with 7656…) and the server the player is on right now. We match their current Steam nickname against who's on that server. Handy when all you have is a Steam profile." },
          { term: 'Nickname', text: 'Saw a nickname in-game? Start typing (3+ characters). Suggestions show matches among players who are, or very recently were, online on tracked servers. Pick one — from there it works like a BM ID search.' },
        ] },
        { type: 'deps', head: ['If…', '…then'], rows: [
          ['In-game name differs from the Steam name', '"Steam + server" may not find the player. Use BM ID or nickname search.'],
          ["The player isn't on the selected server", '"Steam + server" will say the player is not online there — even if they are playing elsewhere.'],
          ["The player hasn't been on our servers lately", "They won't appear in nickname suggestions. BM ID will still find them."],
          ["The server isn't in the list", 'You can type its name manually, but there may be no online data for it.'],
          ['The player was already found via Steam once', 'Repeat searches for that player are faster and more reliable.'],
        ] },
      ],
    },
    {
      id: 'cards',
      title: 'Cards and statuses',
      blocks: [
        { type: 'p', text: "Every player you find becomes a card. You can have up to 20 at once — the counter is in the top-left corner. Searching for the same player again doesn't create a duplicate, it opens their card." },
        { type: 'legend', items: [
          { color: '#22c55e', term: 'Green corner', text: 'The player is on the server tracking started from.' },
          { color: '#eab308', term: 'Yellow corner', text: 'The player switched servers.' },
          { color: '#ef4444', term: 'Red corner', text: 'The player is not in-game.' },
        ] },
        { type: 'terms', items: [
          { term: 'In-game (Rust)', text: 'The player is on one of the servers right now.' },
          { term: 'Online (Steam)', text: "Online in Steam, but not seen in Rust. Only visible with a public Steam profile." },
          { term: 'Offline', text: 'Neither in-game nor in Steam.' },
        ] },
        { type: 'note', text: 'Cards live in the current browser tab: after a page reload you need to find them again. Search history is kept — repeat a search in one click.' },
      ],
    },
    {
      id: 'folders',
      title: 'Folders',
      blocks: [
        { type: 'p', text: 'A folder is a named group of players: a clan, base neighbours, friends. Unlike cards, folders survive a reload. Without logging in they live in this browser; logged in with Steam, they are stored in your account and the same on every device.' },
        { type: 'terms', items: [
          { term: 'Create', text: 'The "+ Folder" button in the bar above the cards.' },
          { term: 'Add a player', text: 'Open the player profile and tick the folders you want.' },
          { term: 'Filter', text: 'Click a folder above the cards to show only its players. Coloured dots on a card show which folders the player is in.' },
          { term: 'Request', text: 'Folder players without a card (for example after a page reload) show as faded tiles. Click a tile to load that player, just like a normal search. The cross on a tile removes the player from the folder.' },
          { term: 'Sync', text: 'The first time you log in with Steam, your browser folders move into your account. The right side of the folder bar shows whether changes are saved.' },
        ] },
        { type: 'note', text: "Deleting a folder doesn't touch cards, and deleting a card doesn't remove the player from a folder." },
      ],
    },
    {
      id: 'tracking',
      title: 'Tracking and the journal',
      blocks: [
        { type: 'p', text: 'Tracking is turned on in the player profile (Overview tab). While it is active, a ring timer spins on the card and events go to the journal next to the cards and to the profile\'s Activity tab.' },
        { type: 'terms', items: [
          { term: 'Switched', text: 'The player moved to another server.' },
          { term: 'Left', text: "The player left the server and hasn't shown up anywhere yet." },
          { term: 'Returned', text: 'The player came back to the original server — the one tracking started from.' },
          { term: 'Online', text: 'The player is back in the game.' },
        ] },
        { type: 'deps', head: ['Depends on', 'How it affects you'], rows: [
          ['Server popularity', 'The more popular the server, the more often it refreshes and the sooner events arrive. Smaller servers lag a bit more.'],
          ['An open tab', 'Events are collected while the page is open. Close the tab and tracking stops when the window runs out.'],
          ['Tracking window', 'Tracking is time-limited — the remaining time is shown on the card ring. You can turn it off earlier.'],
          ['Sound permission', 'Browsers only allow sound after a user action. Clicking the tracking button unlocks it.'],
        ] },
        { type: 'note', text: "Leaving the game isn't detected instantly: the server has to refresh its online list first. A couple of minutes of delay is normal." },
      ],
    },
    {
      id: 'profile',
      title: 'Activity, servers, nicknames',
      blocks: [
        { type: 'terms', items: [
          { term: 'Playtime', text: "Hours according to BattleMetrics. Facepunch, Chinese, and low-population servers aren't counted, so it is usually lower than in Steam." },
          { term: 'Activity', text: 'A 7-day hourly heatmap in your time zone. Only time on tracked servers counts — the longer we see a player, the more accurate it gets.' },
          { term: 'Servers', text: 'Where the player spends the most time and when they were last there.' },
          { term: 'Nicknames', text: 'Names the player has used before, with search.' },
        ] },
        { type: 'note', text: "Empty activity just means the player hasn't been on our servers in the last few days. It's not an error." },
      ],
    },
    {
      id: 'session',
      title: 'Sessions — a shared room with friends',
      blocks: [
        { type: 'p', text: 'A session is a room where the whole group shares one player list. When a friend finds a player, everyone sees it right away, along with status and an event feed.' },
        { type: 'steps', items: [
          'Log in with Steam — sessions are for signed-in users only.',
          'Create a room: you get an 8-character code and an invite link.',
          'Send friends the link or read the code out in voice chat — they are the same thing.',
          'Add players through the shared search in the room, or with one click from your own cards.',
        ] },
        { type: 'terms', items: [
          { term: 'Player card', text: 'Click a player in the room list to open the same card as on the main page: stats, activity, servers, names. From there you can put the player in a folder (or create one), start tracking, or add them to your own cards.' },
          { term: 'Clan search', text: 'Rooms only. In Clan mode, type the tag from a nickname (2–8 characters) — we list everyone on our servers wearing it: in brackets, as a separate word, or behind a separator. Tick the ones you want and they go to the shared list.' },
        ] },
        { type: 'terms', items: [
          { term: 'Owner', text: 'Whoever created the room. Can close entry, change the code, and kick members. If the owner leaves, the longest-standing member takes over.' },
          { term: 'Close entry', text: "New members can't join, even with the link. Those already inside stay." },
          { term: 'Change code', text: 'The old link and code stop working. Useful if an invite ended up in the wrong place.' },
          { term: 'Kick', text: "The member leaves the room and can't join it again." },
        ] },
        { type: 'deps', head: ['Limit', 'Value'], rows: [
          ['Members per room', 'up to 8'],
          ['Players in the shared list', 'up to 20'],
          ['Rooms per person', 'one at a time — joining a new one leaves the old one'],
          ['Lifetime', 'a room disappears after a day without activity'],
        ] },
        { type: 'note', text: "A player's status in the room (online and server) is visible while they are on one of the tracked servers. A player can be removed by whoever added them, or by the owner." },
      ],
    },
    {
      id: 'history',
      title: 'Search history',
      blocks: [
        { type: 'p', text: 'Every search — successful or not — goes into the history below the cards. You can repeat or remove it from there.' },
        { type: 'terms', items: [
          { term: 'Not logged in', text: 'The last 5 entries are shown. Stored only in this browser.' },
          { term: 'Logged in with Steam', text: 'The main page shows the last 10 entries; your profile, under "Search history", has the last 100 with search and filters. History is tied to your account and the same on every device.' },
        ] },
        { type: 'note', text: 'Without logging in, clearing browser data clears the history too. The first time you log in with Steam, your browser history moves into your account.' },
      ],
    },
    {
      id: 'account',
      title: 'Logging in with Steam',
      blocks: [
        { type: 'p', text: "Login goes through the official Steam page. We only receive the public profile: name, avatar, and SteamID. Your password, email, and payment details are never available to the site." },
        { type: 'terms', items: [
          { term: 'What an account gives you', text: 'Sessions with friends, extended history, and profile settings. Next up: Rust+ integration and notifications.' },
          { term: 'Logging out', text: 'The "Log out" button in your profile. The login session also expires on its own after a while.' },
        ] },
      ],
    },
    {
      id: 'limits',
      title: 'Data freshness and limits',
      blocks: [
        { type: 'deps', head: ['What', 'How it works'], rows: [
          ['Online lists', 'Popular servers refresh roughly once a minute, the rest less often. No stale snapshots.'],
          ['Number of searches', 'There is a per-minute limit per connection. Hit it — wait a minute.'],
          ['Nickname suggestions', 'A separate, softer limit — typing barely uses it.'],
          ['Tracked servers', "The top Rust servers by real activity. Missing one? Let us know."],
        ] },
      ],
    },
    {
      id: 'troubleshooting',
      title: "If something doesn't work",
      blocks: [
        { type: 'deps', head: ['Message', 'What to do'], rows: [
          ['Steam profile not found', "Check the SteamID64: 17 digits. A /id/name link won't work — you need the numeric ID."],
          ['The player is not online on the selected server', "They aren't on that server, or their in-game name differs from Steam. Try BM ID or nickname search."],
          ['No online data for this server yet', "The server hasn't refreshed yet or isn't tracked. Try again later."],
          ['Error reaching BattleMetrics', 'A temporary issue on the source side. Retry in a minute.'],
          ['Card limit reached', "Delete a card you don't need from the player profile."],
          ['Too many searches', 'The limit kicked in. Wait a minute.'],
        ] },
        { type: 'note', text: "Didn't find an answer? Message us on Telegram, Discord, or email at the bottom of the home page." },
      ],
    },
  ],
};

export const DOCS: Record<Lang, DocsCopy> = { ru, en };
