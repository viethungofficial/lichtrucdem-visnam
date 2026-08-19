(function () {
  let stopLobby = null,
    stopRoom = null,
    stopMatches = null,
    stopAiMatches = null,
    stopChat = null,
    stopWallet = null,
    stopCoinRanks = null,
    turnTimerInterval = null,
    gamesPresenceTimer = null,
    timeoutClaiming = false,
    activeRoomId = '',
    selectedXq = null,
    currentRoom = null,
    currentWallet = null,
    currentCoinSystem = {},
    currentChats = {},
    currentLobbyRooms = {};
  let currentGameUid = '';
  let observedTurnKey = '';
  let observedTurnAt = 0;
  let timeoutRetryAfter = 0;
  const joiningRoomIds = new Set();
  let battleDraft = [],
    battleShipLength = 5,
    battleHorizontal = true,
    gameResultHidden = false;
  let lastMovePlayed = null,
    lastStatusFinished = false,
    gameChatDraft = '';
  let currentMatchHistory = {};
  let currentLuckyHistory = {};
  let currentRankViews = {};
  let currentCoinAuditRange = 'week';
  let currentTransferAuditAccount = '';
  const ensuredTwentyOneRounds = new Set();
  const twentyOneDealerReveal = new Map();
  const twentyOneDealerTimers = new Map();
  const previousTwentyOneHandCounts = new Map();
  let previousTwentyOneRoundId = '';
  let roomRenderRequestId = 0;
  let queuedRoomRender = null,
    queuedRoomRenderTimer = null,
    gameUiInteractionUntil = 0;
  let twentyOneActionPending = false;
  let twentyOneAutoStartTimer = null,
    twentyOneCountdownTimer = null,
    twentyOneAutoStartKey = '';
  let twentyOneSqueezeCleanup = null;
  let twentyOneChatOpen = false;
  let twentyOneUnreadChats = 0,
    twentyOneChatInitialized = false;
  const twentyOneDealSoundTimers = new Set();
  let isMuted = localStorage.getItem('game_sound_muted') === 'true';

  const $ = (id) => document.getElementById(id);
  const esc = (value) =>
    String(value ?? '').replace(
      /[&<>"']/g,
      (c) =>
        ({
          '&': '&amp;',
          '<': '&lt;',
          '>': '&gt;',
          '"': '&quot;',
          "'": '&#39;',
        })[c]
    );
  const isCoinAdmin = () => {
    const role = String(currentUser?.role || '').toLowerCase();
    return role === 'admin' || (typeof isVipUser === 'function' && isVipUser());
  };
  const profile = () => ({
    accountId: currentUser?.id || '',
    name: currentUser?.name || 'KTV',
    avatar: currentUser?.avatar || '',
    isAdmin: isCoinAdmin(),
  });
  let lastNotifiedError = '';
  let lastNotifiedErrorAt = 0;
  const notifyError = (err) => {
    const message = err?.message || String(err);
    const timestamp = Date.now();
    if (message === lastNotifiedError && timestamp - lastNotifiedErrorAt < 2500)
      return;
    lastNotifiedError = message;
    lastNotifiedErrorAt = timestamp;
    showToast?.(message, 'error');
  };
  const pieceNames = {
    R: '車',
    H: '馬',
    E: '相',
    A: '仕',
    K: '帥',
    C: '炮',
    P: '兵',
    r: '車',
    h: '馬',
    e: '象',
    a: '士',
    k: '將',
    c: '砲',
    p: '卒',
  };
  const gamePermKey = (type) =>
    type === 'xiangqi'
      ? 'game.play_xiangqi'
      : type === 'battleship'
        ? 'game.play_battleship'
        : type === 'twentyone'
          ? 'game.play_twentyone'
          : type === 'lucky'
            ? 'game.play_lucky'
            : type === 'poker'
              ? 'game.play_poker'
              : type === 'tienlen'
                ? 'game.play_tienlen'
              : type === 'vuatiengviet'
                ? 'game.play_gheptu'
              : type === 'noitu'
                ? 'game.play_noitu'
                : 'game.play_caro';
  const canPlayGame = (type) =>
    typeof hasPerm === 'function' && hasPerm(gamePermKey(type));
  // Cầu nối tối thiểu cho các game được tách thành ES module.
  window.getGamePlayerProfile = profile;
  window.canPlayGameType = canPlayGame;
  window.canSpinVisCoinWheel = () =>
    typeof hasPerm === 'function' && hasPerm('game.spin_wheel');
  window.getCurrentGameWallet = () => currentWallet;
  window.addEventListener('viscoin:wallet-updated', (event) => {
    if (event.detail?.wallet) updateWalletUi(event.detail.wallet);
  });
  window.suspendOnlineGameLobby = () => {
    stopLobby?.();
    stopLobby = null;
  };
  window.returnToOnlineGameLobby = () => renderLobby();
  const gameLogoHtml = (type) =>
    ({
      caro: `<div class="g-game-logo caro-logo" aria-label="Logo Caro"><span>×</span><span>○</span><span>×</span><span>○</span></div>`,
      xiangqi: `<div class="g-game-logo xiangqi-logo" aria-label="Logo Cờ Tướng"><span>帥</span></div>`,
      battleship: `<div class="g-game-logo battleship-logo" aria-label="Logo Hải Chiến"><span class="ship-body">◆</span><span class="ship-wave">≈</span></div>`,
      twentyone: `<div class="g-game-logo twentyone-logo" aria-label="Logo 21 Điểm"><span class="card-back">A♠</span><span class="card-front">21</span></div>`,
      lucky: `<div class="g-game-logo lucky-logo" aria-label="Logo Chọn Team hỗ trợ">
      <span class="lucky-logo-dice lucky-logo-dice-one" aria-hidden="true"><i></i><i></i><i></i></span>
      <span class="lucky-logo-dice lucky-logo-dice-two" aria-hidden="true"><i></i><i></i><i></i></span>
      <span class="lucky-logo-bowl" aria-hidden="true"></span>
      <b>TEAM</b>
    </div>`,
      noitu: `<div class="g-game-logo noitu-logo" aria-label="Logo Nối Từ Việt">
        <span class="noitu-logo-crown" aria-hidden="true">♛</span>
        <span class="noitu-logo-tile tile-noi">NỐI</span>
        <span class="noitu-logo-knot" aria-hidden="true">∞</span>
        <span class="noitu-logo-tile tile-tu">TỪ</span>
        <small>TIẾNG VIỆT</small>
      </div>`,
      vuatiengviet: `<div class="g-game-logo vtv-logo" aria-label="Logo Ghép Từ">G<small>GHÉP TỪ</small></div>`,
    })[type] || '';
  const timeOptionsHtml = (selected) =>
    [
      [0, 'Không giới hạn'],
      [15, '15s / lượt'],
      [30, '30s / lượt'],
      [60, '60s / lượt'],
      [90, '90s / lượt'],
      [120, '2 phút / lượt'],
      [180, '3 phút / lượt'],
    ]
      .map(
        ([value, label]) =>
          `<option value="${value}" ${value === selected ? 'selected' : ''}>⏱ ${label}</option>`
      )
      .join('');
  const stakeOptionsHtml = (selected) =>
    [1, 5, 10, 20, 30, 40, 50, 100, 200, 500, 1000]
      .map(
        (value) =>
          `<option value="${value}" ${value === selected ? 'selected' : ''}>Ⓥ Cược ${value}</option>`
      )
      .join('');
  const visCoin = (value) =>
    currentWallet?.unlimited
      ? '∞ VisCoin'
      : `${Math.max(0, Number(value) || 0).toLocaleString('vi-VN')} VisCoin`;

  function queueRoomRender(room, extraDelay = 0) {
    queuedRoomRender = room;
    clearTimeout(queuedRoomRenderTimer);
    const interactionDelay = Math.max(0, gameUiInteractionUntil - Date.now());
    queuedRoomRenderTimer = setTimeout(
      () => {
        const latest = queuedRoomRender;
        if (document.getElementById('twentyOneSqueezeModal')) {
          queuedRoomRender = latest;
          queuedRoomRenderTimer = null;
          return;
        }
        queuedRoomRender = null;
        if (latest) renderRoom(latest);
      },
      Math.max(35, interactionDelay + 20, extraDelay)
    );
  }

  function clearTwentyOneAutoStart() {
    clearTimeout(twentyOneAutoStartTimer);
    clearInterval(twentyOneCountdownTimer);
    twentyOneAutoStartTimer = null;
    twentyOneCountdownTimer = null;
    twentyOneAutoStartKey = '';
  }

  function clearTwentyOneDealSounds() {
    twentyOneDealSoundTimers.forEach((timer) => clearTimeout(timer));
    twentyOneDealSoundTimers.clear();
  }

  function playTwentyOneDealSequence(delays = []) {
    for (const delaySec of delays) {
      const timer = setTimeout(
        () => {
          twentyOneDealSoundTimers.delete(timer);
          SoundFX.playCardDeal();
        },
        Math.max(0, Number(delaySec) || 0) * 1000
      );
      twentyOneDealSoundTimers.add(timer);
    }
  }

  function scheduleTwentyOneAutoStart(room, uid, dealerRevealDone) {
    const readyPlayers = roomPlayers(room).filter(
      (player) => player.ready && !player.leftAt
    );
    if (
      room.type !== 'twentyone' ||
      room.status !== 'finished' ||
      !dealerRevealDone ||
      !readyPlayers.length
    ) {
      if (room.status !== 'finished') clearTwentyOneAutoStart();
      return;
    }
    const roundKey = `${room.id}:${room.game?.roundId || ''}:${room.hostUid || ''}`;
    const nextRoundAt =
      Number(room.game?.nextRoundAt) ||
      (Number(room.game?.endedAt) || Date.now()) + 3000;
    const updateCountdown = () => {
      const el = $('twentyOneNextRoundCountdown');
      if (el)
        el.textContent = String(
          Math.max(1, Math.ceil((nextRoundAt - Date.now()) / 1000))
        );
    };
    updateCountdown();
    if (twentyOneAutoStartKey === roundKey) return;

    clearTwentyOneAutoStart();
    twentyOneAutoStartKey = roundKey;
    twentyOneCountdownTimer = setInterval(updateCountdown, 200);
    if (room.hostUid === uid) {
      twentyOneAutoStartTimer = setTimeout(
        async () => {
          clearInterval(twentyOneCountdownTimer);
          twentyOneCountdownTimer = null;
          try {
            await GameDB.startTwentyOne(room.id);
          } catch (error) {
            twentyOneAutoStartKey = '';
            notifyError(error);
          }
        },
        Math.max(0, nextRoundAt - Date.now())
      );
    }
  }

  document.addEventListener(
    'pointerdown',
    (event) => {
      if (
        event.target.closest?.(
          '#gamesRoot button, #gamesRoot input, #gamesRoot select'
        )
      ) {
        gameUiInteractionUntil = Date.now() + 650;
      }
    },
    true
  );
  document.addEventListener(
    'pointerup',
    (event) => {
      if (
        event.target.closest?.(
          '#gamesRoot button, #gamesRoot input, #gamesRoot select'
        )
      ) {
        gameUiInteractionUntil = Date.now() + 50;
        if (queuedRoomRender) queueRoomRender(queuedRoomRender, 60);
      }
    },
    true
  );
  const entertainmentTabIsActive = () =>
    document.getElementById('tGames')?.classList.contains('active') === true;
  let lastDevToolsWarningAt = 0;
  const warnDevToolsBlocked = () => {
    const now = Date.now();
    if (now - lastDevToolsWarningAt < 1500) return;
    lastDevToolsWarningAt = now;
    showToast?.(
      'Khu Giải trí không cho phép mở công cụ dành cho nhà phát triển.',
      'warn'
    );
  };
  document.addEventListener('keydown', (event) => {
    if (entertainmentTabIsActive()) {
      const key = String(event.key || '').toLowerCase();
      const inspectShortcut =
        event.key === 'F12' ||
        ((event.ctrlKey || event.metaKey) &&
          event.shiftKey &&
          ['i', 'j', 'c', 'k'].includes(key)) ||
        ((event.ctrlKey || event.metaKey) && key === 'u') ||
        (event.metaKey && event.altKey && ['i', 'j', 'c'].includes(key));
      if (inspectShortcut) {
        event.preventDefault();
        event.stopImmediatePropagation();
        warnDevToolsBlocked();
        return;
      }
    }
    if (event.key === 'Escape' && twentyOneChatOpen)
      window.toggleTwentyOneChat?.(false);
  }, true);
  document.addEventListener('contextmenu', (event) => {
    if (!entertainmentTabIsActive() || !event.target.closest?.('#tGames')) return;
    event.preventDefault();
    warnDevToolsBlocked();
  }, true);
  window.addEventListener('resize', () => {
    if (
      document.body.classList.contains('twentyone-game-active') ||
      document.body.classList.contains('standard-game-active')
    ) {
      syncTwentyOneViewport();
      requestAnimationFrame(fitStandardGameBoard);
    }
  });

  function syncTwentyOneViewport() {
    const header = document.querySelector('.hdr');
    const tabs = document.querySelector('.tabs');
    const mobileTabs = window.matchMedia('(max-width: 700px)').matches;
    const headerBottom = Math.max(
      0,
      header?.getBoundingClientRect().bottom || 0
    );
    const tabsRect = tabs?.getBoundingClientRect();
    const top = mobileTabs
      ? headerBottom
      : Math.max(headerBottom, tabsRect?.bottom || 0);
    const bottom =
      mobileTabs && tabsRect
        ? Math.max(0, window.innerHeight - tabsRect.top)
        : 0;
    document.documentElement.style.setProperty(
      '--twentyone-game-top',
      `${Math.round(top)}px`
    );
    document.documentElement.style.setProperty(
      '--twentyone-game-bottom',
      `${Math.round(bottom)}px`
    );
  }

  function fitStandardGameBoard() {
    // Mobile games intentionally use a long, scrollable document. Measuring
    // against the transient stage height on Safari can collapse the board.
    if (window.matchMedia('(max-width: 768px)').matches) return;
    const shell = document.querySelector('#gamesRoot .g-arena-container');
    const stage = shell?.querySelector('.g-board-stage');
    if (
      !shell ||
      !stage ||
      !document.body.classList.contains('standard-game-active')
    )
      return;

    const width = Math.max(0, stage.clientWidth - 24);
    const height = Math.max(0, stage.clientHeight - 24);
    if (!width || !height) return;

    if (shell.classList.contains('caro-arena')) {
      // Chừa đủ phần viền + padding của bàn; nếu chỉ đo 15 ô thì hàng cuối dễ bị cắt.
      const cell = Math.max(
        14,
        Math.min(
          50,
          Math.floor(Math.min((width - 28) / 15, (height - 28) / 15))
        )
      );
      shell
        .querySelector('.caro-board')
        ?.style.setProperty('--caro-cell', `${cell}px`);
      return;
    }

    if (shell.classList.contains('xiangqi-arena')) {
      // Wrapper Cờ tướng có cả padding và khung gỗ dày.
      const cell = Math.max(
        18,
        Math.min(54, Math.floor(Math.min((width - 36) / 9, (height - 36) / 10)))
      );
      shell
        .querySelector('.xiangqi-board')
        ?.style.setProperty('--xiangqi-cell', `${cell}px`);
      return;
    }

    if (shell.classList.contains('battleship-arena')) {
      const dual = !!stage.querySelector('.battle-dual');
      const placement = !!stage.querySelector('.battle-placement');
      const compactPlacement =
        placement && window.matchMedia('(max-width: 760px)').matches;
      const usableWidth = dual
        ? (width - 30) / 2
        : placement
          ? compactPlacement
            ? width
            : Math.max(260, width - 350)
          : width;
      // Chế độ hai bảng còn có ghi chú khán giả, tên hai vùng biển và thống kê
      // trúng/trượt phía trên. Trừ đúng vùng này để đủ cả 12 hàng trong viewport.
      const usableHeight = height - (dual ? 132 : 18);
      const cell = Math.max(
        14,
        Math.min(
          46,
          Math.floor(Math.min((usableWidth - 10) / 12, (usableHeight - 8) / 12))
        )
      );
      stage
        .querySelectorAll('.battle-grid-wrap')
        .forEach((board) => board.style.setProperty('--cell', `${cell}px`));
    }
  }

  function updateWalletUi(wallet) {
    currentWallet = wallet || currentWallet;
    document.querySelectorAll('[data-viscoin-balance]').forEach((el) => {
      el.textContent = visCoin(currentWallet?.balance);
    });
    updateRoomPlayerBalances();
  }

  function activeGamePresence() {
    const cutoff = Date.now() - 45000;
    return (window._presence || [])
      .filter((item) => Number(item.lastSeen || 0) >= cutoff)
      .sort((a, b) =>
        String(a.userName || '').localeCompare(String(b.userName || ''), 'vi')
      );
  }

  function gamesPresenceHtml() {
    const list = activeGamePresence();
    if (!list.length)
      return `<span class="g-online-empty">Chưa có KTV nào online</span>`;
    return list
      .map((item) => {
        const name =
          item.id === currentUser?.id
            ? 'Bạn'
            : item.staffLink || item.userName || 'KTV';
        const initial =
          String(item.userName || name)
            .trim()
            .split(/\s+/)
            .pop()
            ?.charAt(0)
            .toUpperCase() || '?';
        return `<span class="g-online-user" title="${esc(item.userName || name)}"><span class="g-online-avatar">${esc(initial)}</span><b>${esc(name)}</b><i></i></span>`;
      })
      .join('');
  }

  window.renderGamesPresence = function () {
    const host = $('gamesOnlineUsers');
    if (host) host.innerHTML = gamesPresenceHtml();
  };

  function playerWalletBalance(player) {
    const accountId = String(player?.accountId || '');
    if (!accountId) return null;
    if (String(currentWallet?.accountId || '') === accountId) {
      return currentWallet?.unlimited
        ? Infinity
        : Math.max(0, Number(currentWallet.balance) || 0);
    }
    const wallet = Object.values(currentCoinSystem?.wallets || {}).find(
      (item) => String(item?.accountId || '') === accountId
    );
    if (wallet?.unlimited) return Infinity;
    if (wallet) return Math.max(0, Number(wallet.balance) || 0);
    return null;
  }

  function playerBalanceHtml(player) {
    const accountId = String(player?.accountId || '');
    const balance = playerWalletBalance(player);
    return `<span class="g-player-balance" data-player-balance-id="${esc(accountId)}">Ⓥ ${balance === null ? 'Đang tải…' : balance === Infinity ? '∞ VisCoin' : `${balance.toLocaleString('vi-VN')} VisCoin`}</span>`;
  }

  function updateRoomPlayerBalances() {
    document.querySelectorAll('[data-player-balance-id]').forEach((element) => {
      const accountId = String(element.dataset.playerBalanceId || '');
      const wallet = Object.values(currentCoinSystem?.wallets || {}).find(
        (item) => String(item?.accountId || '') === accountId
      );
      const own =
        String(currentWallet?.accountId || '') === accountId
          ? currentWallet
          : null;
      const balance = own?.unlimited
        ? Infinity
        : own
          ? Math.max(0, Number(own.balance) || 0)
          : wallet?.unlimited
            ? Infinity
            : wallet
              ? Math.max(0, Number(wallet.balance) || 0)
              : null;
      element.textContent = `Ⓥ ${balance === null ? 'Đang tải…' : balance === Infinity ? '∞ VisCoin' : `${balance.toLocaleString('vi-VN')} VisCoin`}`;
    });
  }
  window.playerWalletBalance = playerWalletBalance;
  window.updateRoomPlayerBalances = updateRoomPlayerBalances;

  function coinRankRows(items, valueLabel, emptyText, limit = 5) {
    return items.length
      ? items
          .slice(0, limit)
          .map(
            (item, index) => `
      <div class="g-rank-item g-coin-rank-item">
        <span class="g-rank-badge">${index < 3 ? ['🥇', '🥈', '🥉'][index] : index + 1}</span>
        ${avatarHtml(item)}
        <div class="g-rank-info"><strong>${esc(item.name || 'KTV')}</strong><small>${esc(item.note || '')}</small></div>
        <span class="g-rank-wins">${valueLabel(item)}</span>
      </div>`
          )
          .join('')
      : `<div class="game-empty">${emptyText}</div>`;
  }

  function excludedFromGameStats(subject) {
    const accountId = String(subject?.accountId || subject?.id || '');
    const name = String(subject?.name || '')
      .trim()
      .toLocaleLowerCase('vi');
    const account = (window._accounts || []).find(
      (item) =>
        String(item?.id || '') === accountId ||
        (name &&
          String(item?.name || '')
            .trim()
            .toLocaleLowerCase('vi') === name)
    );
    const role = String(account?.role || subject?.role || '').toLowerCase();
    const username = String(account?.username || subject?.username || '')
      .trim()
      .toLowerCase();
    const id = String(account?.id || accountId)
      .trim()
      .toLowerCase();
    const isSuperAdmin =
      id === 'acc_admin' ||
      id === 'admin' ||
      username === 'admin' ||
      account?.isVip === true ||
      subject?.isVip === true;
    return isSuperAdmin || role === 'hncs' || role === 'hcns';
  }

  function localWeekStart(timestamp = Date.now()) {
    const date = new Date(timestamp);
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
    return date.getTime();
  }

  function matchEndedAt(match) {
    return Number(match?.endedAt || match?.lastRoundAt || 0);
  }

  const coinTxGroup = (tx) => {
    const type = String(tx?.type || '');
    if (type === 'admin_grant' || type === 'admin_reversal') return 'admin';
    if (type === 'weekly_grant') return 'weekly';
    if (type === 'rescue_wheel') return 'wheel';
    if (type === 'transfer_in' || type === 'transfer_out') return 'transfer';
    if (type === 'lucky_bet' || type === 'lucky_payout') return 'lucky';
    if (type.startsWith('twentyone_')) return 'twentyone';
    if (type.startsWith('poker_')) return 'poker';
    if (type.startsWith('tienlen_')) return 'tienlen';
    if (type === 'ai_entry' || type === 'ai_win' || type === 'ai_loss')
      return 'ai';
    if (type === 'game_win' || type === 'game_loss') return 'pvp';
    return 'other';
  };

  const signedCoin = (value) => {
    const number = Number(value) || 0;
    return `${number > 0 ? '+' : ''}${number.toLocaleString('vi-VN')}Ⓥ`;
  };

  function coinTxDescription(tx) {
    const labels = {
      admin_grant: 'Bản ghi cấp coin chưa xác thực',
      admin_reversal: 'Thu hồi/điều chỉnh coin',
      weekly_grant: 'Thưởng định kỳ đầu tuần',
      rescue_wheel: 'Phần thưởng vòng quay',
      transfer_in: `Nhận coin từ ${tx?.counterpartyName || 'KTV khác'}`,
      transfer_out: `Chuyển coin cho ${tx?.counterpartyName || 'KTV khác'}`,
      lucky_bet: 'Đặt cược Chọn Team',
      lucky_payout: 'Trả thưởng Chọn Team',
      twentyone_bet: 'Đặt cược 21 Điểm',
      twentyone_win: 'Trả thưởng thắng 21 Điểm',
      twentyone_loss: 'Kết quả thua 21 Điểm',
      twentyone_push: 'Hoàn cược hòa 21 Điểm',
      twentyone_refund: 'Hoàn cược 21 Điểm',
      poker_win: 'Thắng Poker',
      poker_loss: 'Thua Poker',
      poker_draw: 'Hòa Poker',
      tienlen_hold: 'Giữ cược Tiến Lên Visnam',
      tienlen_win: 'Thắng Tiến Lên Visnam',
      tienlen_loss: 'Thua Tiến Lên Visnam',
      tienlen_draw: 'Kết quả Tiến Lên Visnam',
      tienlen_refund: 'Hoàn cược Tiến Lên Visnam',
      ai_entry: 'Phí vào bàn đấu máy',
      ai_win: 'Thưởng thắng máy',
      ai_loss: 'Kết quả thua máy',
      game_win: 'Thắng đối kháng',
      game_loss: 'Thua đối kháng',
    };
    return labels[String(tx?.type || '')] || String(tx?.type || 'Giao dịch khác');
  }

  function coinAuditPeriod(range = currentCoinAuditRange) {
    const now = Date.now();
    const today = new Date(now);
    today.setHours(0, 0, 0, 0);
    const periods = {
      today: { since: today.getTime(), label: 'Hôm nay' },
      '24h': { since: now - 24 * 60 * 60 * 1000, label: '24 giờ gần nhất' },
      week: { since: localWeekStart(now), label: 'Từ đầu tuần' },
      '7d': { since: now - 7 * 24 * 60 * 60 * 1000, label: '7 ngày gần nhất' },
      all: { since: Number.NEGATIVE_INFINITY, label: 'Toàn bộ sổ còn lưu' },
    };
    return { ...(periods[range] || periods.week), until: now, key: range };
  }

  window.setCoinAuditRange = (range) => {
    currentCoinAuditRange = ['today', '24h', 'week', '7d', 'all'].includes(range)
      ? range
      : 'week';
    renderCoinAuditTable(currentCoinSystem);
    const label = $('gameCoinAuditPeriodLabel');
    if (label) label.textContent = coinAuditPeriod().label;
  };

  function buildCoinLedgerRows(
    system = currentCoinSystem,
    range = currentCoinAuditRange
  ) {
    const period = coinAuditPeriod(range);
    const wallets = Object.values(system?.wallets || {}).filter(
      (wallet) => !excludedFromGameStats(wallet)
    );
    const rows = {};
    wallets.forEach((wallet) => {
      const id = String(wallet.accountId || '');
      if (!id) return;
      rows[id] = {
        accountId: id,
        name: wallet.name || 'KTV',
        avatar: wallet.avatar || '',
        balance: Math.max(0, Number(wallet.balance) || 0),
        income: 0,
        spending: 0,
        gameNet: 0,
        grants: 0,
        wheel: 0,
        weekly: 0,
        ledgerNet: 0,
        openingBalance: 0,
        txCount: 0,
        futureCount: 0,
        discontinuities: 0,
        transactions: [],
        byGroup: {},
      };
    });
    Object.values(system?.transactions || {}).forEach((tx) => {
      const id = String(tx?.accountId || '');
      if (!id || excludedFromGameStats(rows[id] || tx)) return;
      const row = (rows[id] ||= {
        accountId: id,
        name: tx.name || 'KTV',
        avatar: '',
        balance: 0,
        income: 0,
        spending: 0,
        gameNet: 0,
        grants: 0,
        wheel: 0,
        weekly: 0,
        ledgerNet: 0,
        openingBalance: 0,
        txCount: 0,
        futureCount: 0,
        discontinuities: 0,
        transactions: [],
        byGroup: {},
      });
      const timestamp = Number(tx.createdAt || 0);
      if (timestamp > period.until + 10000) {
        row.futureCount++;
        return;
      }
      if (timestamp < period.since || timestamp > period.until) return;
      const delta = Number(tx.delta) || 0;
      const group = coinTxGroup(tx);
      row.txCount++;
      row.transactions.push(tx);
      row.ledgerNet += delta;
      if (delta > 0) row.income += delta;
      if (delta < 0) row.spending += Math.abs(delta);
      row.byGroup[group] = (row.byGroup[group] || 0) + delta;
      if (['lucky', 'twentyone', 'poker', 'tienlen', 'ai', 'pvp'].includes(group))
        row.gameNet += delta;
      if (group === 'admin') row.grants += delta;
      if (group === 'wheel') row.wheel += delta;
      if (group === 'weekly') row.weekly += delta;
    });
    Object.values(rows).forEach((row) => {
      row.transactions.sort(
        (a, b) => Number(a.createdAt || 0) - Number(b.createdAt || 0)
      );
      let previousBalance = null;
      row.transactions.forEach((tx) => {
        if (tx.balanceAfter == null) return;
        const balanceAfter = Number(tx.balanceAfter);
        if (
          previousBalance != null &&
          Math.abs(balanceAfter - (previousBalance + (Number(tx.delta) || 0))) > 1
        )
          row.discontinuities++;
        previousBalance = balanceAfter;
      });
      // Transactions are periodically cleaned. This is the balance that was
      // already present before the retained ledger, not automatically fraud.
      row.openingBalance = row.balance - row.ledgerNet;
    });
    return Object.values(rows).sort(
      (a, b) => b.spending - a.spending || b.balance - a.balance
    );
  }

  function coinAuditTable(rows) {
    if (!rows.length)
      return '<div class="game-empty">Chưa có dữ liệu thu chi VisCoin.</div>';
    return `<div class="g-coin-audit-scroll"><table class="g-coin-audit-table g-coin-source-table">
      <thead><tr><th>KTV</th><th>Dư đầu kỳ*</th><th>Bản ghi cấp/<br>điều chỉnh</th><th>Thưởng tuần</th><th>Vòng quay</th><th>Đấu máy</th><th>Chọn Team</th><th>21 Điểm</th><th>Tiến Lên</th><th>Poker/đối kháng</th><th>Tổng cộng</th><th>Tổng trừ</th><th>Ròng trong kỳ</th><th>Số dư hiện tại</th><th>Kiểm tra</th></tr></thead>
      <tbody>${rows
        .map((row) => {
          const alerts = row.futureCount + row.discontinuities;
          return `<tr onclick="openKtvCoinAudit('${esc(row.accountId)}')">
            <td><span class="g-coin-audit-person">${avatarHtml(row)}<span><strong>${esc(row.name)}</strong><small>${row.txCount} giao dịch</small></span></span></td>
            <td>${Number(row.openingBalance).toLocaleString('vi-VN')}</td>
            <td class="${(row.byGroup.admin || 0) < 0 ? 'negative' : 'positive'}">${signedCoin(row.byGroup.admin || 0)}</td>
            <td class="positive">${signedCoin(row.byGroup.weekly || 0)}</td>
            <td class="positive">${signedCoin(row.byGroup.wheel || 0)}</td>
            <td class="${(row.byGroup.ai || 0) < 0 ? 'negative' : 'positive'}">${signedCoin(row.byGroup.ai || 0)}</td>
            <td class="${(row.byGroup.lucky || 0) < 0 ? 'negative' : 'positive'}">${signedCoin(row.byGroup.lucky || 0)}</td>
            <td class="${(row.byGroup.twentyone || 0) < 0 ? 'negative' : 'positive'}">${signedCoin(row.byGroup.twentyone || 0)}</td>
            <td class="${(row.byGroup.tienlen || 0) < 0 ? 'negative' : 'positive'}">${signedCoin(row.byGroup.tienlen || 0)}</td>
            <td class="${((row.byGroup.poker || 0) + (row.byGroup.pvp || 0)) < 0 ? 'negative' : 'positive'}">${signedCoin((row.byGroup.poker || 0) + (row.byGroup.pvp || 0))}</td>
            <td class="positive">+${Number(row.income).toLocaleString('vi-VN')}</td>
            <td class="negative">-${Number(row.spending).toLocaleString('vi-VN')}</td>
            <td class="${row.ledgerNet < 0 ? 'negative' : 'positive'}">${signedCoin(row.ledgerNet)}</td>
            <td><b>${Number(row.balance).toLocaleString('vi-VN')}Ⓥ</b></td>
            <td>${alerts ? `<span class="g-audit-alert">⚠ ${alerts}</span>` : '<span class="g-audit-ok">✓ Khớp chuỗi</span>'}</td>
          </tr>`;
        })
        .join('')}</tbody>
    </table></div>`;
  }

  function renderCoinAuditTable(system = currentCoinSystem) {
    const target = $('gameCoinAuditTable');
    if (target) target.innerHTML = coinAuditTable(buildCoinLedgerRows(system));
  }

  window.setTransferAuditAccount = (accountId) => {
    currentTransferAuditAccount = String(accountId || '');
    renderTransferAudit(currentCoinSystem);
  };

  function renderTransferAudit(system = currentCoinSystem) {
    const target = $('gameTransferAuditTable');
    if (!target) return;
    const period = coinAuditPeriod();
    const transfers = Object.values(system?.transfers || {})
      .filter((item) => Number(item.createdAt || 0) >= period.since && Number(item.createdAt || 0) <= period.until)
      .filter((item) =>
        !currentTransferAuditAccount ||
        String(item.senderId) === currentTransferAuditAccount ||
        String(item.recipientId) === currentTransferAuditAccount
      )
      .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
    if (!transfers.length) {
      target.innerHTML = '<div class="game-empty">Chưa có giao dịch chuyển coin phù hợp.</div>';
      return;
    }
    const totalAmount = transfers.reduce((sum, item) => sum + Math.max(0, Number(item.amount) || 0), 0);
    const participants = new Set(transfers.flatMap(item => [String(item.senderId || ''), String(item.recipientId || '')]).filter(Boolean));
    const senderTotals = {};
    transfers.forEach(item => {
      const id = String(item.senderId || '');
      const row = (senderTotals[id] ||= { name: item.senderName || id, amount: 0 });
      row.amount += Math.max(0, Number(item.amount) || 0);
    });
    const topSender = Object.values(senderTotals).sort((a, b) => b.amount - a.amount)[0];
    target.innerHTML = `<div class="g-transfer-summary">
      <div><small>Số lượt chuyển</small><strong>${transfers.length.toLocaleString('vi-VN')}</strong></div>
      <div><small>Tổng coin luân chuyển</small><strong>${totalAmount.toLocaleString('vi-VN')} Ⓥ</strong></div>
      <div><small>KTV tham gia</small><strong>${participants.size}</strong></div>
      <div><small>Chuyển nhiều nhất</small><strong>${esc(topSender?.name || '—')}</strong><span>${Number(topSender?.amount || 0).toLocaleString('vi-VN')} Ⓥ</span></div>
    </div><div class="g-transfer-audit-scroll"><table class="g-transfer-audit-table">
      <thead><tr><th>Thời gian</th><th>Người gửi</th><th>Người nhận</th><th>Số coin</th><th>Số dư người gửi</th><th>Số dư người nhận</th><th>Mã giao dịch</th></tr></thead>
      <tbody>${transfers.map((item) => `<tr>
        <td>${new Date(Number(item.createdAt) || 0).toLocaleString('vi-VN')}</td>
        <td><strong>${esc(item.senderName || item.senderId)}</strong><small>${esc(item.senderId)}</small></td>
        <td><strong>${esc(item.recipientName || item.recipientId)}</strong><small>${esc(item.recipientId)}</small></td>
        <td class="g-transfer-amount">${Number(item.amount || 0).toLocaleString('vi-VN')} Ⓥ</td>
        <td>${Number(item.senderBalanceAfter || 0).toLocaleString('vi-VN')}</td>
        <td>${Number(item.recipientBalanceAfter || 0).toLocaleString('vi-VN')}</td>
        <td><code>${esc(item.id || '')}</code></td>
      </tr>`).join('')}</tbody>
    </table></div>`;
  }

  window.showIncomingCoinPopup = function (transfer) {
    const old = document.querySelector('.g-coin-received-popup');
    old?.remove();
    const popup = document.createElement('aside');
    popup.className = 'g-coin-received-popup';
    popup.innerHTML = `<button type="button" aria-label="Đóng">×</button>
      <div class="g-coin-received-icon">🪙</div>
      <div><small>VISCOIN VỪA NHẬN</small><strong>+${Number(transfer?.amount || 0).toLocaleString('vi-VN')} VisCoin</strong>
      <p>Từ <b>${esc(transfer?.senderName || 'Một KTV')}</b></p>
      <time>${new Date(Number(transfer?.createdAt || Date.now())).toLocaleString('vi-VN')}</time></div>`;
    document.body.appendChild(popup);
    requestAnimationFrame(() => popup.classList.add('show'));
    const close = () => { popup.classList.remove('show'); setTimeout(() => popup.remove(), 250); };
    popup.querySelector('button')?.addEventListener('click', close);
    setTimeout(close, 8000);
  };

  window.openKtvCoinAudit = (accountId) => {
    const row = buildCoinLedgerRows().find(
      (item) => String(item.accountId) === String(accountId)
    );
    if (!row) return;
    const groupLabels = {
      lucky: '🎲 Chọn Team',
      twentyone: '🃏 21 Điểm',
      poker: '♠ Tố Hay Bỏ',
      tienlen: '🂡 Tiến Lên Visnam',
      ai: '🤖 Đấu máy',
      pvp: '⚔ Đối kháng',
      wheel: '🎡 Vòng quay',
      transfer: '↔ Chuyển coin KTV',
      admin: '⚠ Bản ghi cấp (chưa xác thực)',
      weekly: '🎁 Thưởng tuần',
      other: '📦 Khác',
    };
    document.querySelector('.g-stats-modal-bg')?.remove();
    const modal = document.createElement('div');
    modal.className = 'g-stats-modal-bg';
    modal.onclick = (event) => {
      if (event.target === modal) modal.remove();
    };
    const groupRows = Object.entries(row.byGroup)
      .sort(([, a], [, b]) => Math.abs(b) - Math.abs(a))
      .map(
        ([group, value]) => `<div><span>${groupLabels[group] || group}</span><b class="${value < 0 ? 'negative' : 'positive'}">${signedCoin(value)}</b></div>`
      )
      .join('');
    const recentRows = row.transactions
      .slice()
      .reverse()
      .map((tx) => {
        const delta = Number(tx.delta) || 0;
        const time = new Date(Number(tx.createdAt) || 0).toLocaleString('vi-VN');
        const actor = tx.type === 'admin_grant'
          ? `<small class="g-audit-actor">Tự khai: ${esc(tx.grantedByName || '?')} (${esc(tx.grantedById || '?')})</small>`
          : '';
        const reference = tx.matchId || tx.roomId || tx.id || '';
        return `<tr><td>${time}</td><td>${esc(groupLabels[coinTxGroup(tx)] || tx.type)}${actor}</td><td><strong>${esc(coinTxDescription(tx))}</strong><small class="g-audit-reference">${esc(reference)}</small></td><td class="positive">${delta > 0 ? `+${delta.toLocaleString('vi-VN')}` : '—'}</td><td class="negative">${delta < 0 ? `-${Math.abs(delta).toLocaleString('vi-VN')}` : '—'}</td><td>${tx.balanceAfter == null ? '—' : Number(tx.balanceAfter).toLocaleString('vi-VN')}</td></tr>`;
      })
      .join('');
    modal.innerHTML = `<section class="g-stats-modal g-coin-audit-modal">
      <header><div><strong>Ⓥ Đối soát ${esc(row.name)}</strong><small>${coinAuditPeriod().label} · chỉ tính giao dịch không nằm trong tương lai</small></div><button onclick="this.closest('.g-stats-modal-bg').remove()">✕</button></header>
      <div class="g-coin-audit-modal-body"><div class="g-audit-summary">
        <div><small>Số dư hiện tại</small><strong>${Number(row.balance).toLocaleString('vi-VN')}Ⓥ</strong></div>
        <div><small>Tổng tiền vào</small><strong class="positive">+${Number(row.income).toLocaleString('vi-VN')}</strong></div>
        <div><small>Tổng chi/cược</small><strong class="negative">-${Number(row.spending).toLocaleString('vi-VN')}</strong></div>
        <div><small>Lãi/lỗ game</small><strong class="${row.gameNet < 0 ? 'negative' : 'positive'}">${signedCoin(row.gameNet)}</strong></div>
        <div><small>Dư đầu kỳ/chưa có sổ</small><strong>${Number(row.openingBalance).toLocaleString('vi-VN')}Ⓥ</strong></div>
      </div>
      <div class="g-audit-source-list">${groupRows}</div>
      <div class="g-audit-warning">${row.futureCount ? `⚠ ${row.futureCount} giao dịch mang thời gian tương lai. ` : ''}${row.discontinuities ? `⚠ ${row.discontinuities} điểm đứt chuỗi số dư.` : '✓ Không phát hiện điểm đứt chuỗi trong dữ liệu đang hiển thị.'}</div>
      <div class="g-coin-audit-scroll"><table class="g-coin-audit-table compact"><thead><tr><th>Thời gian</th><th>Nguồn</th><th>Nội dung/Tham chiếu</th><th>Cộng</th><th>Trừ</th><th>Số dư sau</th></tr></thead><tbody>${recentRows}</tbody></table></div></div>
    </section>`;
    document.body.appendChild(modal);
  };

  function recentMatches(matches, since) {
    return Object.values(matches || {}).filter(
      (match) => matchEndedAt(match) >= since
    );
  }

  function renderCoinRankings(system = currentCoinSystem) {
    currentCoinSystem = system || {};
    updateRoomPlayerBalances();
    const wallets = Object.values(currentCoinSystem.wallets || {}).filter(
      (wallet) => !excludedFromGameStats(wallet)
    );
    const weekStart = localWeekStart();
    const stats = {};
    Object.values(currentCoinSystem.transactions || {})
      .filter((tx) => (tx.createdAt || 0) >= weekStart)
      .forEach((tx) => {
        const id = String(tx.accountId || '');
        if (!id) return;
        const wallet = wallets.find((w) => String(w.accountId) === id);
        if (excludedFromGameStats(wallet || tx)) return;
        stats[id] ||= {
          accountId: id,
          name: wallet?.name || tx.name || 'KTV',
          avatar: wallet?.avatar || '',
          earned: 0,
          profit: 0,
          wagered: 0,
          wins: 0,
        };
        const delta = Number(tx.delta) || 0;
        if (tx.type === 'game_win') {
          stats[id].earned += Math.max(0, delta);
          stats[id].wins++;
        }
        if (tx.type === 'twentyone_win') {
          stats[id].earned += Math.max(0, Number(tx.netDelta) || 0);
          stats[id].wins++;
        }
        if (tx.type === 'lucky_payout' && Number(tx.netDelta) > 0) {
          stats[id].earned += Number(tx.netDelta);
          stats[id].wins++;
        }
        if (tx.type === 'poker_win' && delta > 0) {
          stats[id].earned += delta;
          stats[id].wins++;
        }
        if (tx.type === 'rescue_wheel' && delta > 0) {
          stats[id].earned += delta;
          stats[id].profit += delta;
        }
        if (
          tx.type === 'game_win' ||
          tx.type === 'game_loss' ||
          tx.type === 'twentyone_bet' ||
          tx.type === 'twentyone_win' ||
          tx.type === 'twentyone_loss' ||
          tx.type === 'twentyone_push' ||
          tx.type === 'twentyone_refund' ||
          tx.type === 'lucky_bet' ||
          tx.type === 'lucky_payout' ||
          tx.type === 'poker_win' ||
          tx.type === 'poker_loss' ||
          tx.type === 'poker_draw'
        ) {
          stats[id].profit += delta;
        }
        if (tx.type === 'game_win' || tx.type === 'game_loss') {
          stats[id].wagered += Math.abs(delta);
        }
        if (tx.type === 'twentyone_bet') stats[id].wagered += Math.abs(delta);
        if (tx.type === 'lucky_bet') stats[id].wagered += Math.abs(delta);
        if (tx.type === 'poker_loss') stats[id].wagered += Math.abs(delta);
      });
    const rich = wallets
      .map((w) => ({ ...w, note: 'Số dư hiện tại' }))
      .sort((a, b) => (b.balance || 0) - (a.balance || 0));
    const earned = Object.values(stats)
      .filter((x) => x.earned > 0)
      .sort((a, b) => b.earned - a.earned || b.wins - a.wins);
    const profit = Object.values(stats)
      .filter((x) => x.profit > 0)
      .sort((a, b) => b.profit - a.profit);
    const wagered = Object.values(stats)
      .filter((x) => x.wagered > 0)
      .sort((a, b) => b.wagered - a.wagered);
    currentRankViews = { ...currentRankViews, rich, earned, profit, wagered };
    const targets = {
      gameCoinRich: coinRankRows(
        rich,
        (x) => `Ⓥ ${Number(x.balance || 0).toLocaleString('vi-VN')}`,
        'Chưa có ví VisCoin nào.',
        3
      ),
      gameCoinEarned: coinRankRows(
        earned,
        (x) => `+${x.earned}`,
        'Tuần này chưa ai thắng Coin.'
      ),
      gameCoinProfit: coinRankRows(
        profit,
        (x) => `+${x.profit}`,
        'Chưa có lợi nhuận dương.'
      ),
      gameCoinWagered: coinRankRows(
        wagered,
        (x) => `🎲 ${x.wagered}`,
        'Chưa có lượt cược nào.'
      ),
    };
    Object.entries(targets).forEach(([id, html]) => {
      const el = $(id);
      if (el) el.innerHTML = html;
    });
    renderCoinAuditTable(currentCoinSystem);
    renderTransferAudit(currentCoinSystem);
    renderWeeklyHonor(currentMatchHistory);
  }

  // ============================================================
  // 🔊 WEB AUDIO API SOUND EFFECTS
  // ============================================================
  let audioCtx = null;
  function getAudioContext() {
    if (!audioCtx && typeof window.AudioContext !== 'undefined') {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume();
    }
    return audioCtx;
  }

  window.toggleGameSound = function () {
    isMuted = !isMuted;
    localStorage.setItem('game_sound_muted', isMuted ? 'true' : 'false');
    const btn = $('soundToggleBtn');
    if (btn) btn.innerHTML = isMuted ? '🔇 Tắt âm' : '🔊 Âm thanh';
    showToast?.(
      isMuted ? 'Đã tắt âm thanh game' : 'Đã bật âm thanh game',
      'info'
    );
  };

  const SoundFX = {
    playCardDeal: function () {
      if (isMuted) return;
      try {
        const ctx = getAudioContext();
        if (!ctx) return;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(750, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(140, ctx.currentTime + 0.08);
        gain.gain.setValueAtTime(0.25, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.08);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.08);
      } catch (e) {}
    },
    playMove: function () {
      if (isMuted) return;
      try {
        const ctx = getAudioContext();
        if (!ctx) return;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(440, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(120, ctx.currentTime + 0.08);
        gain.gain.setValueAtTime(0.3, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.08);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.08);
      } catch (e) {}
    },
    playCapture: function () {
      if (isMuted) return;
      try {
        const ctx = getAudioContext();
        if (!ctx) return;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(280, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(80, ctx.currentTime + 0.12);
        gain.gain.setValueAtTime(0.4, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.12);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.12);
      } catch (e) {}
    },
    playCheck: function () {
      if (isMuted) return;
      try {
        const ctx = getAudioContext();
        if (!ctx) return;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(523.25, ctx.currentTime);
        osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.1);
        gain.gain.setValueAtTime(0.3, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.25);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.25);
      } catch (e) {}
    },
    playVictory: function () {
      if (isMuted) return;
      try {
        const ctx = getAudioContext();
        if (!ctx) return;
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, ctx.currentTime + idx * 0.12);
          gain.gain.setValueAtTime(0.3, ctx.currentTime + idx * 0.12);
          gain.gain.exponentialRampToValueAtTime(
            0.01,
            ctx.currentTime + idx * 0.12 + 0.3
          );
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(ctx.currentTime + idx * 0.12);
          osc.stop(ctx.currentTime + idx * 0.12 + 0.3);
        });
      } catch (e) {}
    },
    playDefeat: function () {
      if (isMuted) return;
      try {
        const ctx = getAudioContext();
        if (!ctx) return;
        const notes = [400, 350, 300, 250];
        notes.forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(freq, ctx.currentTime + idx * 0.15);
          gain.gain.setValueAtTime(0.25, ctx.currentTime + idx * 0.15);
          gain.gain.exponentialRampToValueAtTime(
            0.01,
            ctx.currentTime + idx * 0.15 + 0.35
          );
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(ctx.currentTime + idx * 0.15);
          osc.stop(ctx.currentTime + idx * 0.15 + 0.35);
        });
      } catch (e) {}
    },
  };

  // ============================================================
  // 🎉 CONFETTI FIREWORKS ANIMATION
  // ============================================================
  function triggerConfetti() {
    let canvas = $('gameConfettiCanvas');
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.id = 'gameConfettiCanvas';
      document.body.appendChild(canvas);
    }
    const ctx = canvas.getContext('2d');
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    const particles = [];
    const colors = [
      '#f59e0b',
      '#ef4444',
      '#3b82f6',
      '#10b981',
      '#8b5cf6',
      '#ec4899',
    ];
    for (let i = 0; i < 90; i++) {
      particles.push({
        x: canvas.width / 2,
        y: canvas.height / 2,
        vx: (Math.random() - 0.5) * 18,
        vy: (Math.random() - 0.7) * 18,
        size: Math.random() * 8 + 4,
        color: colors[Math.floor(Math.random() * colors.length)],
        rotation: Math.random() * 360,
        rSpeed: (Math.random() - 0.5) * 10,
        opacity: 1,
      });
    }

    let start = null;
    function anim(time) {
      if (!start) start = time;
      const elapsed = time - start;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      let alive = false;
      particles.forEach((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.35;
        p.rotation += p.rSpeed;
        p.opacity -= 0.012;

        if (p.opacity > 0) {
          alive = true;
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate((p.rotation * Math.PI) / 180);
          ctx.globalAlpha = Math.max(0, p.opacity);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
          ctx.restore();
        }
      });

      if (alive && elapsed < 3000) {
        requestAnimationFrame(anim);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    }
    requestAnimationFrame(anim);
  }

  async function waitForGameDB() {
    for (let i = 0; i < 80; i++) {
      if (window.GameDB) return window.GameDB;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error(
      'Không tải được file game-firebase.js. Hãy kiểm tra file này đã được đưa lên GitHub/Vercel.'
    );
  }

  function localAvatar(player) {
    const account = (window._accounts || []).find(
      (item) =>
        String(item.id) === String(player?.accountId) ||
        (player?.staffLink && item.staffLink === player.staffLink)
    );
    return account?.avatar || player?.avatar || '';
  }

  function avatarHtml(player) {
    const avatar = localAvatar(player);
    return avatar
      ? `<img src="${esc(avatar)}" alt="" onerror="this.style.display='none';this.nextElementSibling.style.display='inline-block'"><span class="game-avatar" style="display:none"></span>`
      : `<span class="game-avatar"></span>`;
  }

  function roomPlayers(room) {
    return Object.values(room?.players || {})
      .filter((player) => !player.leftAt)
      .sort((a, b) => a.seat - b.seat);
  }
  async function myUid() {
    return await window.GameDB.uid();
  }

  const gameStatMeta = {
    caro: { icon: '⭕', name: 'Caro' },
    xiangqi: { icon: '帥', name: 'Cờ Tướng' },
    battleship: { icon: '🚢', name: 'Hải Chiến' },
    twentyone: { icon: '🃏', name: '21 Điểm' },
    lucky: { icon: '🎲', name: 'Chọn Team' },
    poker: { icon: '♠', name: 'Tố Hay Bỏ' },
    tienlen: { icon: '🂡', name: 'Tiến Lên Visnam' },
    noitu: { icon: '🔤', name: 'Nối Từ' },
  };

  function buildPokerStats(system = currentCoinSystem, gameType = 'poker') {
    const stats = {};
    const since = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const wallets = Object.values(system?.wallets || {});
    Object.values(system?.transactions || {})
      .filter(
        (tx) =>
          String(tx?.gameType || '') === gameType &&
          (gameType !== 'tienlen' || String(tx?.type || '') !== 'tienlen_hold') &&
          Number(tx?.createdAt || 0) >= since
      )
      .forEach((tx) => {
        const id = String(tx.accountId || '');
        if (!id) return;
        const wallet = wallets.find(
          (item) => String(item?.accountId || '') === id
        );
        if (excludedFromGameStats(wallet || tx)) return;
        const row = (stats[id] ||= {
          accountId: id,
          name: wallet?.name || tx.name || 'KTV',
          avatar: wallet?.avatar || '',
          games: 0,
          wins: 0,
          losses: 0,
          draws: 0,
          netVisCoin: 0,
          wagered: 0,
        });
        const delta = Number(gameType === 'tienlen' ? tx.netDelta : tx.delta) || 0;
        row.games++;
        row.netVisCoin += delta;
        row.wagered += gameType === 'tienlen' ? Number(tx.stake || 0) : delta < 0 ? Math.abs(delta) : 0;
        if (gameType === 'tienlen' ? Number(tx.rank) === 1 : tx.type === 'poker_win' || delta > 0) row.wins++;
        else if (gameType === 'tienlen' ? delta !== 0 : tx.type === 'poker_loss' || delta < 0) row.losses++;
        else row.draws++;
      });
    return Object.values(stats).sort(
      (a, b) =>
        b.netVisCoin - a.netVisCoin ||
        b.wins - a.wins ||
        a.losses - b.losses ||
        b.games - a.games ||
        a.name.localeCompare(b.name, 'vi')
    );
  }

  function buildLuckyStats(items = currentLuckyHistory) {
    const stats = {};
    const since = Date.now() - 7 * 24 * 60 * 60 * 1000;
    Object.values(items || {})
      .filter((round) => Number(round.createdAt || 0) >= since)
      .forEach((round) => {
        Object.values(round.players || {}).forEach((player) => {
          if (excludedFromGameStats(player)) return;
          const id = String(player.accountId || player.name || '');
          if (!id) return;
          const row = (stats[id] ||= {
            accountId: id,
            name: player.name || 'KTV',
            avatar: player.avatar || '',
            games: 0,
            wins: 0,
            losses: 0,
            draws: 0,
            netVisCoin: 0,
            wagered: 0,
          });
          const net = Number(player.net) || 0;
          row.name = player.name || row.name;
          row.avatar = player.avatar || row.avatar;
          row.games++;
          row.netVisCoin += net;
          row.wagered += Number(player.total) || 0;
          if (net > 0) row.wins++;
          else if (net < 0) row.losses++;
          else row.draws++;
        });
      });
    return Object.values(stats).sort(
      (a, b) =>
        b.wins - a.wins ||
        b.netVisCoin - a.netVisCoin ||
        b.games - a.games ||
        a.name.localeCompare(b.name, 'vi')
    );
  }

  function buildGameStats(matches, type) {
    const stats = {};
    const since = Date.now() - 7 * 24 * 60 * 60 * 1000;
    recentMatches(matches, since)
      .filter((match) => match.type === type)
      .forEach((match) => {
        Object.values(match.players || {}).forEach((player) => {
          if (excludedFromGameStats(player)) return;
          const id = String(player.accountId || player.name || '');
          if (!id) return;
          const item = (stats[id] ||= {
            accountId: id,
            name: player.name || 'KTV',
            avatar: player.avatar || '',
            games: 0,
            wins: 0,
            losses: 0,
            draws: 0,
            netVisCoin: 0,
          });
          item.name = player.name || item.name;
          item.avatar = player.avatar || item.avatar;
          if (type === 'twentyone' && match.roomSummary) {
            item.games += Number(player.rounds || 0);
            item.wins += Number(player.wins || 0);
            item.losses += Number(player.losses || 0);
            item.draws += Number(player.pushes || 0);
            item.netVisCoin += Number(player.netVisCoin || 0);
          } else {
            item.games++;
            const won =
              String(match.winnerAccountId || '') === id ||
              (type === 'twentyone' && player.outcome === 'win');
            if (won) item.wins++;
            else if (match.draw || player.outcome === 'push') item.draws++;
            else item.losses++;
            if (type === 'twentyone') {
              item.netVisCoin += Number(
                player.netVisCoin ??
                  (Number(player.payout) || 0) - (Number(match.stake) || 0)
              );
            }
          }
        });
      });
    const winRate = (row) => (row.games > 0 ? row.wins / row.games : 0);
    return Object.values(stats).sort(
      type === 'twentyone'
        ? (a, b) =>
            b.netVisCoin - a.netVisCoin ||
            b.wins - a.wins ||
            winRate(b) - winRate(a) ||
            a.losses - b.losses ||
            a.name.localeCompare(b.name)
        : (a, b) =>
            b.wins - a.wins ||
            winRate(b) - winRate(a) ||
            a.losses - b.losses ||
            b.games - a.games ||
            a.name.localeCompare(b.name)
    );
  }

  function gameChartHtml(type, rows, limit = 5) {
    const shown = rows.slice(0, limit);
    const isCoinGame =
      type === 'twentyone' || type === 'lucky' || type === 'poker' || type === 'tienlen';
    const max = Math.max(
      1,
      ...shown.map((row) => (isCoinGame ? Math.abs(row.netVisCoin) : row.wins))
    );
    if (!shown.length)
      return `<div class="game-empty">Chưa có dữ liệu trong 7 ngày qua.</div>`;
    return shown
      .map((row, index) => {
        const value = isCoinGame ? row.netVisCoin : row.wins;
        const width = Math.max(4, Math.round((Math.abs(value) / max) * 100));
        const valueText = isCoinGame
          ? `${value >= 0 ? '+' : ''}${value} Ⓥ`
          : `${row.wins} thắng`;
        return `<div class="g-game-chart-row">
        <span class="g-game-chart-rank">${index + 1}</span>
        ${avatarHtml(row)}
        <div class="g-game-chart-main">
          <div class="g-game-chart-label"><strong>${esc(row.name)}</strong><small>${row.games} ván • ${row.wins} thắng • ${row.draws} hòa • ${row.losses} thua${type === 'lucky' || type === 'poker' || type === 'tienlen' ? ` • cược ${row.wagered}Ⓥ` : ''}</small></div>
          <div class="g-game-chart-track"><span class="${value < 0 ? 'negative' : ''}" style="width:${width}%"></span></div>
        </div>
        <b class="${value < 0 ? 'negative' : ''}">${valueText}</b>
      </div>`;
      })
      .join('');
  }

  function renderGameCharts(matches) {
    currentMatchHistory = matches || {};
    Object.keys(gameStatMeta).forEach((type) => {
      const el = $(`gameChart_${type}`);
      const rows =
        type === 'lucky'
          ? buildLuckyStats()
          : type === 'poker'
            ? buildPokerStats()
            : type === 'tienlen'
              ? buildPokerStats(currentCoinSystem, 'tienlen')
            : buildGameStats(matches, type);
      if (el) el.innerHTML = gameChartHtml(type, rows);
    });
  }

  window.openAllGameStats = (type) => {
    const meta = gameStatMeta[type];
    if (!meta) return;
    const rows =
      type === 'lucky'
        ? buildLuckyStats()
        : type === 'poker'
          ? buildPokerStats()
          : type === 'tienlen'
            ? buildPokerStats(currentCoinSystem, 'tienlen')
          : buildGameStats(currentMatchHistory, type);
    document.querySelector('.g-stats-modal-bg')?.remove();
    const modal = document.createElement('div');
    modal.className = 'g-stats-modal-bg';
    modal.onclick = (event) => {
      if (event.target === modal) modal.remove();
    };
    modal.innerHTML = `<section class="g-stats-modal">
      <header><div><strong>${meta.icon} Thống kê ${meta.name}</strong><small>Toàn bộ dữ liệu còn lưu trong 7 ngày</small></div><button onclick="this.closest('.g-stats-modal-bg').remove()">✕</button></header>
      <div class="g-stats-modal-list">${gameChartHtml(type, rows, Number.MAX_SAFE_INTEGER)}</div>
    </section>`;
    document.body.appendChild(modal);
  };

  window.updateLuckyLobbyStats = (items) => {
    currentLuckyHistory = items || {};
    const el = $('gameChart_lucky');
    if (el) el.innerHTML = gameChartHtml('lucky', buildLuckyStats());
  };

  window.openAllGameRanking = (kind) => {
    const configs = {
      rich: [
        'Ⓥ Đại gia VisCoin',
        (row) => `Ⓥ ${Number(row.balance || 0).toLocaleString('vi-VN')}`,
      ],
      earned: ['🚀 Kiếm Coin nhiều nhất', (row) => `+${row.earned}`],
      profit: ['📈 Lợi nhuận cao nhất', (row) => `+${row.profit}`],
      wagered: ['🎲 Tay chơi lớn nhất', (row) => `🎲 ${row.wagered}`],
      weekly: ['👑 Top cao thủ tuần', (row) => `🏆 ${row.wins} thắng`],
    };
    const config = configs[kind];
    const rows = currentRankViews[kind] || [];
    if (!config) return;
    document.querySelector('.g-stats-modal-bg')?.remove();
    const modal = document.createElement('div');
    modal.className = 'g-stats-modal-bg';
    modal.onclick = (event) => {
      if (event.target === modal) modal.remove();
    };
    modal.innerHTML = `<section class="g-stats-modal">
      <header><div><strong>${config[0]}</strong><small>Toàn bộ dữ liệu hiện có</small></div><button onclick="this.closest('.g-stats-modal-bg').remove()">✕</button></header>
      <div class="g-stats-modal-list g-leaderboard-list">${coinRankRows(rows, config[1], 'Chưa có dữ liệu.', Number.MAX_SAFE_INTEGER)}</div>
    </section>`;
    document.body.appendChild(modal);
  };

  function renderWeeklyHonor(matches) {
    const list = recentMatches(matches, localWeekStart())
      .filter((match) =>
        Object.values(match.players || {}).some(
          (player) => !excludedFromGameStats(player)
        )
      )
      .sort((a, b) => matchEndedAt(b) - matchEndedAt(a));
    const scores = {};
    list.forEach((match) =>
      Object.values(match.players || {}).forEach((player) => {
        if (excludedFromGameStats(player)) return;
        const id = String(player.accountId || player.name);
        scores[id] ||= {
          accountId: id,
          name: player.name || 'KTV',
          avatar: player.avatar || '',
          games: 0,
          wins: 0,
          losses: 0,
          draws: 0,
          caro: 0,
          xiangqi: 0,
          battleship: 0,
          twentyone: 0,
          poker: 0,
        };
        scores[id].name = player.name || scores[id].name;
        scores[id].avatar = player.avatar || scores[id].avatar;
        const gameCount =
          match.type === 'twentyone' && match.roomSummary
            ? Number(player.rounds || 0)
            : 1;
        const winCount =
          match.type === 'twentyone' && match.roomSummary
            ? Number(player.wins || 0)
            : String(match.winnerAccountId || '') === id ||
                (match.type === 'twentyone' && player.outcome === 'win')
              ? 1
              : 0;
        const drawCount =
          match.type === 'twentyone' && match.roomSummary
            ? Number(player.pushes || 0)
            : match.draw || player.outcome === 'push'
              ? 1
              : 0;
        const lossCount = Math.max(0, gameCount - winCount - drawCount);
        scores[id].games += gameCount;
        scores[id].draws += drawCount;
        scores[id].losses += lossCount;
        if (winCount) {
          scores[id].wins += winCount;
          scores[id][
            match.type === 'xiangqi'
              ? 'xiangqi'
              : match.type === 'battleship'
                ? 'battleship'
                : match.type === 'twentyone'
                  ? 'twentyone'
                  : 'caro'
          ] += winCount;
        }
      })
    );
    const wallets = currentCoinSystem?.wallets || {};
    const walletList = Object.values(wallets);
    Object.values(currentCoinSystem?.transactions || {}).forEach((tx) => {
      if (
        !tx ||
        tx.gameType !== 'poker' ||
        !['poker_win', 'poker_loss', 'poker_draw'].includes(tx.type)
      )
        return;
      if (Number(tx.createdAt || 0) < localWeekStart()) return;
      const id = String(tx.accountId || '');
      if (!id) return;
      const wallet =
        wallets[id] ||
        walletList.find((item) => String(item?.accountId || '') === id) ||
        {};
      if (excludedFromGameStats(wallet) || excludedFromGameStats(tx)) return;
      scores[id] ||= {
        accountId: id,
        name: wallet.name || tx.name || 'KTV',
        avatar: wallet.avatar || '',
        games: 0,
        wins: 0,
        losses: 0,
        draws: 0,
        caro: 0,
        xiangqi: 0,
        battleship: 0,
        twentyone: 0,
        poker: 0,
      };
      scores[id].games++;
      if (tx.type === 'poker_win') {
        scores[id].wins++;
        scores[id].poker++;
      } else if (tx.type === 'poker_loss') {
        scores[id].losses++;
      } else {
        scores[id].draws++;
      }
    });
    const winRate = (player) =>
      player.games > 0 ? player.wins / player.games : 0;
    const ranking = Object.values(scores).sort(
      (a, b) =>
        b.wins - a.wins ||
        winRate(b) - winRate(a) ||
        a.losses - b.losses ||
        b.games - a.games ||
        a.name.localeCompare(b.name)
    );
    currentRankViews.weekly = ranking;
    const podium = ranking.slice(0, 3);
    const rankEl = $('gameWeeklyRanking'),
      historyEl = $('gameRecentMatches');

    if (rankEl)
      rankEl.innerHTML = podium.length
        ? podium
            .map(
              (player, index) =>
                `<div class="g-rank-item">
        <span class="g-rank-badge">${['🥇', '🥈', '🥉', '4', '5'][index]}</span>
        ${avatarHtml(player)}
        <div class="g-rank-info">
          <strong>${esc(player.name)}</strong>
          <small>${player.games} ván • ${player.wins} thắng • ${player.draws} hòa • ${player.losses} thua (${player.caro} Caro • ${player.xiangqi} Cờ Tướng • ${player.battleship} Hải Chiến • ${player.twentyone} 21 Điểm • ${player.poker || 0} Tố Hay Bỏ)</small>
        </div>
        <span class="g-rank-wins">🏆 ${player.wins} thắng</span>
      </div>`
            )
            .join('')
        : `<div class="game-empty">Chưa có trận đấu hoàn thành trong tuần này.</div>`;

    if (historyEl)
      historyEl.innerHTML = list.length
        ? list
            .slice(0, 4)
            .map((match) => {
              const players = Object.values(match.players || {}).sort(
                (a, b) => a.seat - b.seat
              );
              const winner = players.find(
                (player) =>
                  String(player.accountId) === String(match.winnerAccountId)
              );
              const when = new Date(match.endedAt).toLocaleString('vi-VN', {
                day: '2-digit',
                month: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
              });
              return `<div class="g-history-item">
        <span class="g-history-item-icon">${match.type === 'caro' ? '⭕' : match.type === 'battleship' ? '🚢' : match.type === 'twentyone' ? '🃏' : '帥'}</span>
        <div class="g-history-info">
          <strong>${match.type === 'twentyone' && match.roomSummary ? `Phòng 21 Điểm • ${Number(match.roundCount) || 0} ván • ${players.length} KTV` : match.type === 'twentyone' ? `${players.length} KTV đấu Nhà cái đến từ Hải Hồ` : `${esc(players[0]?.name || '?')} VS ${esc(players[1]?.name || '?')}`}</strong>
          <small>${
            match.type === 'twentyone' && match.roomSummary
              ? players
                  .map(
                    (player) =>
                      `${esc(player.name)} ${Number(player.netVisCoin || 0) >= 0 ? '+' : ''}${Number(player.netVisCoin || 0)}Ⓥ`
                  )
                  .join(' • ')
              : match.type === 'twentyone'
                ? `🏆 ${
                    players
                      .filter((player) => player.outcome === 'win')
                      .map((player) => esc(player.name))
                      .join(', ') || 'Nhà cái thắng'
                  }`
                : match.draw
                  ? '🤝 Ván đấu hòa'
                  : `🏆 Thắng: ${esc(winner?.name || '?')}`
          } • ${when}</small>
        </div>
      </div>`;
            })
            .join('')
        : `<div class="game-empty">Lịch sử ván đấu sẽ xuất hiện tại đây.</div>`;

    const weekGameCount = list.reduce(
      (total, match) =>
        total +
        (match.type === 'twentyone' && match.roomSummary
          ? Number(match.roundCount || 0)
          : 1),
      0
    );
    const countEl = $('gameWeekCount');
    if (countEl) countEl.textContent = `${weekGameCount} ván`;
    renderGameCharts(matches);
  }

  function chatMessagesHtml() {
    const messages = Object.values(currentChats || {})
      .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))
      .slice(-60);
    return messages.length
      ? messages
          .map((message) => {
            const own = String(message.accountId) === String(currentUser?.id);
            return `<div class="game-chat-message ${own ? 'own' : ''}"><strong>${esc(message.name)}</strong><span>${esc(message.text)}</span><small>${new Date(message.createdAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</small></div>`;
          })
          .join('')
      : `<div class="game-chat-empty">Chưa có tin nhắn nào. Chào đối thủ một tiếng nhé 👋</div>`;
  }

  function renderChatMessages() {
    const list = $('gameChatMessages');
    if (!list) return;
    list.innerHTML = chatMessagesHtml();
    list.scrollTop = list.scrollHeight;
    const badge = $('twentyOneChatBadge');
    if (badge) {
      const count = twentyOneUnreadChats;
      badge.textContent = count > 99 ? '99+' : String(count);
      badge.hidden = count === 0;
    }
  }
  function captureGameChatState() {
    const input = $('gameChatInput');
    if (!input) return { focused: false, cursor: null };
    gameChatDraft = input.value;
    return {
      focused: document.activeElement === input,
      cursor: input.selectionStart,
    };
  }
  function restoreGameChatState(state) {
    if (!state?.focused) return;
    const input = $('gameChatInput');
    if (!input) return;
    input.focus({ preventScroll: true });
    const position = Math.min(
      Number(state.cursor) || input.value.length,
      input.value.length
    );
    input.setSelectionRange(position, position);
  }
  function gameClockHtml(room) {
    if (room.status === 'paused') {
      const seconds =
        room.turnSeconds > 0
          ? Math.ceil((room.pausedRemainingMs || 0) / 1000)
          : null;
      return `<div class="game-clock paused">⏸ VÁN ĐẤU ĐANG TẠM DỪNG${seconds !== null ? ` • Còn ${seconds}s` : ''}</div>`;
    }
    if (!(room.turnSeconds > 0) || room.status !== 'playing') {
      return `<div class="game-clock unlimited">⏱ ${room.turnSeconds > 0 ? `${room.turnSeconds} giây / nước` : 'Không giới hạn thời gian'}</div>`;
    }
    return `<div class="game-clock" id="gameTurnClock"><div class="game-clock-line"><strong>⏱ Thời gian nước đi</strong><b id="gameClockText">${room.turnSeconds}s</b></div><div class="game-clock-track"><div id="gameClockBar" class="game-clock-bar" style="width:100%"></div></div></div>`;
  }
  function startGameClock() {
    clearInterval(turnTimerInterval);
    turnTimerInterval = null;
    timeoutClaiming = false;
    if (
      !currentRoom ||
      currentRoom.status !== 'playing' ||
      !(currentRoom.turnSeconds > 0)
    )
      return;
    const tick = () => {
      const room = currentRoom;
      if (!room || room.status !== 'playing') {
        clearInterval(turnTimerInterval);
        return;
      }
      const total = room.turnSeconds * 1000;
      const turnKey = `${room.id}:${room.type}:${room.game?.turnUid || room.game?.turn || ''}:${room.game?.turnStartedAt || ''}`;
      if (turnKey !== observedTurnKey) {
        observedTurnKey = turnKey;
        observedTurnAt = Date.now();
        timeoutRetryAfter = 0;
      }
      const serverRemaining = Math.max(
        0,
        total -
          (Date.now() -
            (room.game?.turnStartedAt || room.updatedAt || Date.now()))
      );
      const localRemaining = Math.max(0, total - (Date.now() - observedTurnAt));
      const remaining = Math.max(serverRemaining, localRemaining);
      const seconds = Math.ceil(remaining / 1000);
      const text = $('gameClockText'),
        bar = $('gameClockBar'),
        clock = $('gameTurnClock');
      if (text) text.textContent = `${seconds}s`;
      if (bar)
        bar.style.width = `${Math.max(0, Math.min(100, (remaining / total) * 100))}%`;
      clock?.classList.toggle('urgent', seconds <= 5);

      // Cập nhật Vòng tròn SVG đếm giờ quanh Avatar người chơi 21 điểm
      const ringProgress = $('twentyOneTurnRingProgress');
      const ringSvg = $('twentyOneTurnRingSvg');
      if (ringProgress) {
        const ratio = Math.max(0, Math.min(1, remaining / total));
        ringProgress.style.strokeDashoffset = (145 * (1 - ratio)).toFixed(1);
      }
      if (ringSvg) {
        ringSvg.classList.toggle('urgent', seconds <= 5);
      }

      const canClaimTimeout = Boolean(room.players?.[currentGameUid]);
      const locallyObservedFullTurn = Date.now() - observedTurnAt >= total + 2000;
      if (
        remaining <= 0 &&
        locallyObservedFullTurn &&
        canClaimTimeout &&
        Date.now() >= timeoutRetryAfter &&
        !timeoutClaiming
      ) {
        timeoutClaiming = true;
        timeoutRetryAfter = Date.now() + 5000;
        GameDB.claimTimeout(activeRoomId)
          .then((result) => {
            if (!result?.committed) timeoutClaiming = false;
          })
          .catch((error) => {
            timeoutClaiming = false;
            notifyError(error);
          });
      }
    };
    tick();
    turnTimerInterval = setInterval(tick, 500);
  }

  window.openGamesTab = async function () {
    const root = $('gamesRoot');
    if (!root) return;
    if (document.body.classList.contains('ai-game-active')) return;
    root.innerHTML = `<div class="game-empty">🎮 Đang kết nối Đấu trường Giải trí Kỹ thuật…</div>`;
    try {
      await waitForGameDB();
      await GameDB.uid();
      updateWalletUi(await GameDB.ensureWallet(profile()));
      stopWallet?.();
      stopWallet = GameDB.listenWallet(profile().accountId, (wallet, error) => {
        if (!error && wallet) updateWalletUi(wallet);
      });
      // Cleanup is maintenance only. A stricter Firebase Rules deployment can
      // legitimately deny deleting legacy rooms created under older schemas;
      // that must not prevent the entertainment lobby from opening.
      await GameDB.deleteExpired().catch((error) => {
        console.warn('Game cleanup skipped:', error);
      });
      renderLobby();
      clearInterval(gamesPresenceTimer);
      gamesPresenceTimer = setInterval(
        () => window.renderGamesPresence?.(),
        5000
      );
    } catch (err) {
      const authHint = String(err?.message || '').includes('Ẩn danh')
        ? '<br><small>Vào Firebase → Authentication → Sign-in method và bật Anonymous.</small>'
        : '';
      root.innerHTML = `<div class="game-empty">⚠️ ${esc(err.message)}${authHint}</div>`;
    }
  };

  window.quickJoinGameRoom = async function () {
    const input = $('gQuickJoinInput');
    if (!input) return;
    const code = input.value.trim().toUpperCase();
    if (!code) {
      showToast?.('Vui lòng nhập mã phòng 5 ký tự', 'warn');
      return;
    }
    try {
      const targetRoom = Object.values(currentLobbyRooms || {}).find(
        (r) =>
          (r.code || '').toUpperCase() === code &&
          (r.status === 'waiting' ||
            (r.type === 'twentyone' &&
              ['playing', 'finished'].includes(r.status) &&
              (roomPlayers(r).length < 5 ||
                roomPlayers(r).some(
                  (player) =>
                    String(player.accountId) === String(profile().accountId)
                ))))
      );
      if (targetRoom) {
        if (!canPlayGame(targetRoom.type)) {
          showToast?.('Bạn chưa được cấp quyền chơi trò này.', 'warn');
          return;
        }
        joinGameRoom(targetRoom.id);
      } else {
        showToast?.(`Không tìm thấy phòng chờ nào với mã "${code}"`, 'error');
      }
    } catch (e) {
      notifyError(e);
    }
  };

  window.grantVisCoinAdmin = async function () {
    showToast?.(
      'Đã khóa cấp VisCoin từ trình duyệt để ngăn giả mạo Admin.',
      'error'
    );
    return;
    if (!isCoinAdmin())
      return showToast?.('Chỉ Admin mới được cấp VisCoin.', 'error');
    const targetId = String($('adminCoinTarget')?.value || '');
    const amount = Math.floor(Number($('adminCoinAmount')?.value) || 0);
    const target = (window._accounts || []).find(
      (account) => String(account?.id || '') === targetId
    );
    if (!target) return showToast?.('Vui lòng chọn KTV nhận Coin.', 'warn');
    if (amount < 1 || amount > 1000000)
      return showToast?.('Số Coin phải từ 1 đến 1.000.000.', 'warn');
    const confirmed =
      typeof dlgConfirm === 'function'
        ? await dlgConfirm(
            `Cấp ${amount.toLocaleString('vi-VN')} VisCoin cho ${target.name || target.username}?`
          )
        : confirm(
            `Cấp ${amount.toLocaleString('vi-VN')} VisCoin cho ${target.name || target.username}?`
          );
    if (!confirmed) return;
    const button = document.querySelector('.g-coin-admin-panel button');
    if (button) {
      button.disabled = true;
      button.textContent = 'Đang cấp…';
    }
    try {
      await GameDB.grantVisCoin(
        {
          accountId: target.id,
          name: target.name || target.username || 'KTV',
          avatar: target.avatar || '',
        },
        amount,
        profile()
      );
      if ($('adminCoinAmount')) $('adminCoinAmount').value = '';
      showToast?.(
        `Đã cấp ${amount.toLocaleString('vi-VN')} VisCoin cho ${target.name || target.username}.`,
        'success'
      );
    } catch (error) {
      notifyError(error);
    } finally {
      if (button?.isConnected) {
        button.disabled = false;
        button.textContent = 'Cấp Coin';
      }
    }
  };

  function renderLobby() {
    window.VuaTiengViet?.closeSilently?.();
    window.PokerGame?.close?.();
    window.TienLenVisnam?.close?.();
    window.LuckyTable?.close?.();
    window.NoiTuGame?.close?.();
    window.closeTwentyOneSqueezeModal?.();
    twentyOneChatOpen = false;
    twentyOneUnreadChats = 0;
    twentyOneChatInitialized = false;
    document.body.classList.remove('twentyone-chat-visible');
    document.body.classList.remove('twentyone-game-active');
    document.body.classList.remove('standard-game-active');
    clearInterval(turnTimerInterval);
    turnTimerInterval = null;
    timeoutClaiming = false;
    clearTimeout(queuedRoomRenderTimer);
    queuedRoomRenderTimer = null;
    queuedRoomRender = null;
    activeRoomId = '';
    currentRoom = null;
    currentChats = {};
    selectedXq = null;
    gameChatDraft = '';
    stopRoom?.();
    stopRoom = null;
    stopChat?.();
    stopChat = null;
    lastMovePlayed = null;
    lastStatusFinished = false;
    twentyOneDealerTimers.forEach((timer) => clearTimeout(timer));
    twentyOneDealerTimers.clear();
    twentyOneDealerReveal.clear();
    clearTwentyOneAutoStart();
    clearTwentyOneDealSounds();
    const coinGrantAccounts = (window._accounts || [])
      .filter((account) => {
        const role = String(account?.role || '').toLowerCase();
        const username = String(account?.username || '').toLowerCase();
        return (
          account?.id &&
          role !== 'hcns' &&
          role !== 'hncs' &&
          account?.isVip !== true &&
          username !== 'admin'
        );
      })
      .sort((a, b) =>
        String(a.name || '').localeCompare(String(b.name || ''), 'vi')
      );
    const coinGrantOptions = coinGrantAccounts
      .map(
        (account) =>
          `<option value="${esc(account.id)}">${esc(account.name || account.username || 'KTV')}</option>`
      )
      .join('');

    $('gamesRoot').innerHTML = `
      <div class="games-shell">
        <!-- 1. TOP GAMING BANNER -->
        <div class="g-hero-banner">
          <div class="g-hero-title-wrap">
            <div class="g-hero-badge"><span class="live-dot"></span> KHU GIẢI TRÍ KỸ THUẬT VISNAM</div>
            <h1 class="g-hero-title">🎮 Đấu Trường Giao Lưu Online</h1>
            <div class="g-hero-sub">Không gian giải trí trực tuyến của đội kỹ thuật: đấu trí, hải chiến, 21 Điểm và săn VisCoin.</div>
          </div>
          <div class="g-hero-controls">
            <button class="g-wallet-pill" onclick="openVisCoinHistory()" title="Xem lịch sử VisCoin">
              <img src="assets/viscoin.png" alt="VisCoin">
              <span><small>SỐ DƯ CỦA BẠN</small><strong data-viscoin-balance>${visCoin(currentWallet?.balance)}</strong></span>
            </button>
            <button class="g-transfer-open-btn" onclick="openVisCoinTransfer()" title="Chuyển VisCoin cho KTV khác">↗ Chuyển Coin</button>
            <div class="g-quick-join-box">
              <input type="text" id="gQuickJoinInput" maxlength="6" placeholder="Mã phòng..." onkeydown="if(event.key==='Enter')quickJoinGameRoom()">
              <button class="g-quick-join-btn" onclick="quickJoinGameRoom()">Vào ➔</button>
            </div>
            <button class="sound-toggle-btn" id="soundToggleBtn" onclick="toggleGameSound()">${isMuted ? '🔇 Tắt âm' : '🔊 Âm thanh'}</button>
            <button class="btn" onclick="openGamesTab()" style="border-radius:10px;padding:6px 12px;font-weight:700">↻ Làm mới</button>
          </div>
        </div>

        <div class="g-online-strip">
          <strong><span class="live-dot"></span> KTV đang online</strong>
          <div id="gamesOnlineUsers" class="g-online-users">${gamesPresenceHtml()}</div>
        </div>

        ${
          false
            ? `
          <section class="g-coin-admin-panel">
            <div>
              <strong>Ⓥ Cấp VisCoin cho KTV</strong>
              <small>Ví Admin không giới hạn · Mọi lần cấp đều được lưu lịch sử</small>
            </div>
            <select id="adminCoinTarget">
              <option value="">Chọn KTV nhận Coin…</option>
              ${coinGrantOptions}
            </select>
            <input id="adminCoinAmount" type="number" min="1" max="1000000" step="1" placeholder="Số Coin">
            <button type="button" onclick="grantVisCoinAdmin()">Cấp Coin</button>
          </section>`
            : ''
        }

        ${window.canSpinVisCoinWheel() ? '<div id="visCoinWheelEvent"></div>' : ''}

        <!-- 2. MAIN 2-COLUMN GRID -->
        <div class="g-main-grid">
          <!-- LEFT COLUMN: GAMES & LIVE ROOMS -->
          <div class="g-left-col">
            <!-- GAME SELECTION HERO CARDS -->
            <div class="g-game-selector">
              ${
                canPlayGame('caro')
                  ? `<article class="g-hero-card caro">
                <span class="g-hero-card-tag">⭕ HOT • GAME ĐỐI KHÁNG</span>
                <div class="g-hero-card-body">
                  ${gameLogoHtml('caro')}
                  <h3>Caro 15 × 15</h3>
                  <p>Xếp 5 quân liên tiếp. Luật chuẩn kỹ thuật (chặn kín 2 đầu không tính thắng).</p>
                </div>
                <div class="g-hero-card-foot">
                  <span class="g-game-card-balance">Ví hiện có: <b data-viscoin-balance>${visCoin(currentWallet?.balance)}</b></span>
                  <select id="caroTurnTime" class="game-time-select">${timeOptionsHtml(30)}</select>
                  <select id="caroStake" class="game-stake-select">${stakeOptionsHtml(10)}</select>
                  <button class="g-btn-create" onclick="createGameRoom('caro')">＋ TẠO PHÒNG CARO</button>
                  <button class="g-btn-ai g-btn-ai-free" onclick="startAiGame('caro','free')">🎮 MIỄN PHÍ · CHƠI THẢ GA</button>
                  <button class="g-btn-ai g-btn-ai-paid" onclick="startAiGame('caro','paid')">🤖 PHÍ 20 · THƯỞNG 300 · 5 VÁN/KHUNG</button>
                </div>
              </article>`
                  : ''
              }

              ${
                canPlayGame('xiangqi')
                  ? `<article class="g-hero-card xiangqi">
                <span class="g-hero-card-tag">⚔️ ĐỈNH CAO TRÍ TUỆ</span>
                <div class="g-hero-card-body">
                  ${gameLogoHtml('xiangqi')}
                  <h3>Cờ Tướng Online</h3>
                  <p>Trải nghiệm Cờ Tướng chuẩn. Tự động gợi ý đường đi hợp lệ khi chọn quân.</p>
                </div>
                <div class="g-hero-card-foot">
                  <span class="g-game-card-balance">Ví hiện có: <b data-viscoin-balance>${visCoin(currentWallet?.balance)}</b></span>
                  <select id="xiangqiTurnTime" class="game-time-select">${timeOptionsHtml(60)}</select>
                  <select id="xiangqiStake" class="game-stake-select">${stakeOptionsHtml(10)}</select>
                  <button class="g-btn-create" onclick="createGameRoom('xiangqi')">＋ TẠO PHÒNG CỜ TƯỚNG</button>
                  <button class="g-btn-ai g-btn-ai-free" onclick="startAiGame('xiangqi','free')">🎮 MIỄN PHÍ · CHƠI THẢ GA</button>
                  <button class="g-btn-ai g-btn-ai-paid" onclick="startAiGame('xiangqi','paid')">🤖 PHÍ 20 · THƯỞNG 550 · 3 VÁN/KHUNG</button>
                </div>
              </article>`
                  : ''
              }

              ${
                canPlayGame('battleship')
                  ? `<article class="g-hero-card battleship">
                <span class="g-hero-card-tag">🚢 MỚI • CHIẾN THUẬT HẢI QUÂN</span>
                <div class="g-hero-card-body">
                  ${gameLogoHtml('battleship')}
                  <h3>Hải Chiến 12 × 12</h3>
                  <p>Bí mật bố trí hạm đội tàu dài 2–5 ô, săn tọa độ và đánh chìm toàn bộ tàu đối phương.</p>
                </div>
                <div class="g-hero-card-foot">
                  <span class="g-game-card-balance">Ví hiện có: <b data-viscoin-balance>${visCoin(currentWallet?.balance)}</b></span>
                  <select id="battleshipTurnTime" class="game-time-select">${timeOptionsHtml(30)}</select>
                  <select id="battleshipStake" class="game-stake-select">${stakeOptionsHtml(10)}</select>
                  <button class="g-btn-create" onclick="createGameRoom('battleship')">＋ TẠO PHÒNG HẢI CHIẾN</button>
                  <button class="g-btn-ai g-btn-ai-free" onclick="startAiGame('battleship','free')">🎮 MIỄN PHÍ · CHƠI THẢ GA</button>
                  <button class="g-btn-ai g-btn-ai-paid" onclick="startAiGame('battleship','paid')">🤖 PHÍ 20 · THƯỞNG 400 · 5 VÁN/KHUNG</button>
                </div>
              </article>`
                  : ''
              }

              ${
                canPlayGame('twentyone')
                  ? `<article class="g-hero-card twentyone">
                <span class="g-hero-card-tag">🃏 1–5 KTV • ĐẤU NHÀ CÁI ĐẾN TỪ HẢI HỒ</span>
                <div class="g-hero-card-body">
                  ${gameLogoHtml('twentyone')}
                  <h3>21 Điểm</h3>
                  <p>Xì bàn, Xì dách, Ngũ linh chuẩn luật bàn Việt Nam. Sẵn sàng, rút bài và đấu với Nhà cái đến từ Hải Hồ.</p>
                </div>
                <div class="g-hero-card-foot">
                  <span class="g-game-card-balance">Ví hiện có: <b data-viscoin-balance>${visCoin(currentWallet?.balance)}</b></span>
                  <select id="twentyoneTurnTime" class="game-time-select">${timeOptionsHtml(90)}</select>
                  <select id="twentyoneStake" class="game-stake-select">${stakeOptionsHtml(10)}</select>
                  <button class="g-btn-create" onclick="createGameRoom('twentyone')">＋ TẠO BÀN 21 ĐIỂM</button>
                </div>
              </article>`
                  : ''
              }

              ${
                canPlayGame('lucky')
                  ? `<article class="g-hero-card lucky">
                <div class="g-hero-card-body">
                  ${gameLogoHtml('lucky')}
                  <h3>Chọn Team hỗ trợ</h3>
                </div>
                <div class="g-hero-card-foot">
                  <span class="game-time-select" style="display:grid;place-items:center">⏱ 40s / vòng</span>
                  <span class="game-stake-select" style="display:grid;place-items:center">Ⓥ Cược trong bàn</span>
                  <button class="g-btn-create" onclick="openLuckyTable()">＋ VÀO BÀN CHỌN TEAM</button>
                </div>
              </article>`
                  : ''
              }
              ${
                canPlayGame('noitu')
                  ? `<article class="g-hero-card noitu">
                <span class="g-hero-card-tag">🔤 MỚI • GAME NỐI TỪ TIẾNG VIỆT</span>
                <div class="g-hero-card-body">
                  ${gameLogoHtml('noitu')}
                  <h3>Nối Từ Trí Tuệ</h3>
                  <p>Luân phiên nối từ ghép 2 âm tiết chuẩn tiếng Việt. Đấu PvP 30s/lượt hoặc Đấu máy săn thưởng VisCoin.</p>
                </div>
                <div class="g-hero-card-foot">
                  <span class="g-game-card-balance">Ví hiện có: <b data-viscoin-balance>${visCoin(currentWallet?.balance)}</b></span>
                  <select id="noituTurnTime" class="game-time-select">${timeOptionsHtml(30)}</select>
                  <select id="noituStake" class="game-stake-select">${stakeOptionsHtml(10)}</select>
                  <select id="noituAiDifficulty" class="game-time-select noitu-ai-difficulty" aria-label="Độ khó đấu máy">
                    <option value="easy">AI Dễ · Học từ</option>
                    <option value="normal" selected>AI Vừa · Cân bằng</option>
                    <option value="hard">AI Khó · Gài từ bí</option>
                  </select>
                  <button class="g-btn-create" onclick="createGameRoom('noitu')">＋ TẠO PHÒNG NỐI TỪ</button>
                  <button class="g-btn-ai g-btn-ai-free" onclick="startAiGame('noitu','free')">🎮 MIỄN PHÍ · CHƠI THẢ GA</button>
                  <button class="g-btn-ai g-btn-ai-paid" onclick="startAiGame('noitu','paid')">🤖 PHÍ 20 · THƯỞNG 500Ⓥ · 5 VÁN/KHUNG</button>
                </div>
              </article>`
                  : ''
              }
              ${canPlayGame('vuatiengviet') ? `<article class="g-hero-card vtv-card">
                <span class="g-hero-card-tag">👑 XẾP CHỮ · ĐẤU MÁY · PVP</span>
                <div class="g-hero-card-body">
                  ${gameLogoHtml('vuatiengviet')}
                  <h3>Ghép Từ</h3>
                  <p>Tăng dần theo chặng: 2 âm tiết → 3 âm tiết → 4 âm tiết. Mốc thưởng 300 → 500 → 700 VisCoin.</p>
                </div>
                <div class="g-hero-card-foot">
                  <select id="vtvDifficulty" class="game-time-select" style="grid-column:1/-1">
                    <option value="easy">Dễ · 60 giây/câu</option>
                    <option value="normal" selected>Vừa · 60 giây/câu</option>
                    <option value="hard">Khó · 60 giây/câu</option>
                  </select>
                  <select id="vuatiengvietTurnTime" class="game-time-select"><option value="0">PvP · 60 giây/câu</option></select>
                  <select id="vuatiengvietStake" class="game-stake-select">${stakeOptionsHtml(10)}</select>
                  <button class="g-btn-create" onclick="createGameRoom('vuatiengviet')">＋ TẠO BÀN GHÉP TỪ</button>
                  <button class="g-btn-ai g-btn-ai-free" onclick="startVuaTiengViet(document.getElementById('vtvDifficulty').value,'free')">🎮 LUYỆN XẾP CHỮ</button>
                  <button class="g-btn-ai g-btn-ai-paid" onclick="startVuaTiengViet(document.getElementById('vtvDifficulty').value,'paid')">🤖 6 LƯỢT/NGÀY · THƯỞNG 300–700Ⓥ</button>
                </div>
              </article>` : ''}
              <div id="pokerLobbyMount"></div>
              <div id="tienLenLobbyMount"></div>
            </div>

            <!-- LIVE ROOMS LIST -->
            <section class="g-section-card">
              <div class="g-section-header">
                <strong><span>🚪</span> Phòng Đang Chờ Đối Thủ</strong>
                <small id="gameRoomCount" style="color:var(--g-blue);font-weight:800"></small>
              </div>
              <div id="gameRoomList" class="g-room-grid">
                <div class="game-empty">Đang quét tìm phòng chơi…</div>
              </div>
            </section>

            <section class="g-section-card g-ai-activity-card">
              <div class="g-section-header">
                <strong><span>🤖</span> LỊCH SỬ ĐẤU MÁY · 24 GIỜ</strong>
                <small id="gameAiMatchCount" style="color:var(--g-blue);font-weight:800"></small>
              </div>
              <div id="gameAiMatchList" class="g-ai-match-list">
                <div class="game-empty">Đang tải hoạt động đấu máy…</div>
              </div>
            </section>
          </div>

          <!-- RIGHT COLUMN: LEADERBOARD & RECENT MATCHES -->
          <div class="g-sidebar">
            <section class="g-section-card g-coin-rank-card">
              <div class="g-section-header">
                <strong><span>Ⓥ</span> ĐẠI GIA VISCOIN</strong>
                <button class="g-view-all-btn" onclick="openAllGameRanking('rich')">Xem tất cả</button>
              </div>
              <div id="gameCoinRich" class="g-leaderboard-list"><div class="game-empty">Đang tải ví…</div></div>
            </section>

            <section class="g-section-card">
              <div class="g-section-header">
                <strong><span>👑</span> TOP CAO THỦ TUẦN</strong>
                <span><small id="gameWeekCount" style="color:var(--g-gold);font-weight:800"></small><button class="g-view-all-btn" onclick="openAllGameRanking('weekly')">Xem tất cả</button></span>
              </div>
              <div id="gameWeeklyRanking" class="g-leaderboard-list">
                <div class="game-empty">Đang tính thành tích…</div>
              </div>
            </section>

            <section class="g-section-card">
              <div class="g-section-header">
                <strong><span>📜</span> Ván Đấu Vừa Kết Thúc</strong>
              </div>
              <div id="gameRecentMatches" class="g-history-list">
                <div class="game-empty">Đang tải lịch sử ván đấu…</div>
              </div>
            </section>
          </div>
        </div>

        <section class="g-section-card g-coin-ranks-section">
          <div class="g-section-header">
            <strong><span>🏅</span> BẢNG XẾP HẠNG VISCOIN TUẦN NÀY</strong>
            <small>Không tính 200 Coin được tặng đầu tuần</small>
          </div>
          <div class="g-coin-rank-grid">
            <div><h4>🚀 Kiếm Coin nhiều nhất <button class="g-view-all-btn" onclick="openAllGameRanking('earned')">Xem tất cả</button></h4><div id="gameCoinEarned" class="g-leaderboard-list"></div></div>
            <div><h4>📈 Lợi nhuận cao nhất <button class="g-view-all-btn" onclick="openAllGameRanking('profit')">Xem tất cả</button></h4><div id="gameCoinProfit" class="g-leaderboard-list"></div></div>
            <div><h4>🎲 Tay chơi lớn nhất <button class="g-view-all-btn" onclick="openAllGameRanking('wagered')">Xem tất cả</button></h4><div id="gameCoinWagered" class="g-leaderboard-list"></div></div>
          </div>
        </section>

        <section class="g-section-card g-coin-audit-section">
          <div class="g-section-header">
            <div><strong><span>🧾</span> SỔ THU – CHI VISCOIN THEO NGUỒN</strong><small><span id="gameCoinAuditPeriodLabel">Từ đầu tuần</span> · nhấn vào KTV để xem từng giao dịch</small></div>
            <div class="g-coin-audit-controls">
              <label>Khoảng thời gian
                <select onchange="setCoinAuditRange(this.value)">
                  <option value="today">Hôm nay</option>
                  <option value="24h">24 giờ gần nhất</option>
                  <option value="week" selected>Từ đầu tuần</option>
                  <option value="7d">7 ngày gần nhất</option>
                  <option value="all">Toàn bộ sổ còn lưu</option>
                </select>
              </label>
              <small>* Dư đầu kỳ = số dư hiện tại − biến động ròng trong khoảng đã chọn</small>
            </div>
          </div>
          <div id="gameCoinAuditTable"><div class="game-empty">Đang tổng hợp thu chi…</div></div>
        </section>

        ${isCoinAdmin() ? `<section class="g-section-card g-transfer-audit-section">
          <div class="g-section-header">
            <div><strong><span>↔</span> LỊCH SỬ CHUYỂN COIN KTV</strong><small>Đối soát giao dịch đã hoàn tất bởi máy chủ</small></div>
            <label class="g-transfer-audit-filter">Lọc theo KTV
              <select onchange="setTransferAuditAccount(this.value)">
                <option value="">Tất cả KTV</option>
                ${Object.values(currentCoinSystem?.wallets || {}).filter((wallet) => !excludedFromGameStats(wallet)).sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'vi')).map((wallet) => `<option value="${esc(wallet.accountId)}">${esc(wallet.name || wallet.accountId)}</option>`).join('')}
              </select>
            </label>
          </div>
          <div id="gameTransferAuditTable"><div class="game-empty">Đang tải lịch sử chuyển coin…</div></div>
        </section>` : ''}

        <section class="g-section-card g-game-stats-section">
          <div class="g-section-header">
            <strong><span>📊</span> THỐNG KÊ RIÊNG TỪNG GAME</strong>
            <small>Dữ liệu 7 ngày gần nhất</small>
          </div>
          <div class="g-game-chart-grid">
            ${Object.entries(gameStatMeta)
              .map(
                ([type, meta]) => `<article class="g-game-chart-card ${type}">
              <header><strong>${meta.icon} ${meta.name}</strong><button onclick="openAllGameStats('${type}')">Xem tất cả</button></header>
              <div id="gameChart_${type}" class="g-game-chart-list"><div class="game-empty">Đang tổng hợp…</div></div>
            </article>`
              )
              .join('')}
          </div>
        </section>
      </div>`;

    window.VisCoinWheel?.mount?.('visCoinWheelEvent');
    window.LuckyTable?.mountLobbyHistory?.('');

    stopLobby?.();
    stopLobby = GameDB.listenRooms((rooms, error) => {
      if (error) {
        $('gameRoomList').innerHTML =
          `<div class="game-empty">⚠️ ${esc(error.message)}</div>`;
        return;
      }
      currentLobbyRooms = rooms || {};
      const visibleRooms = Object.values(rooms || {})
        .filter(
          (r) =>
            ['waiting', 'placing', 'playing', 'paused', 'finished'].includes(
              r.status
            ) && (r.expiresAt || 0) > Date.now()
        )
        .sort((a, b) => b.createdAt - a.createdAt);
      $('gameRoomCount').textContent = `${visibleRooms.length} phòng hoạt động`;
      const canManageGames =
        typeof hasPerm === 'function' && hasPerm('game.manage');
      $('gameRoomList').innerHTML = visibleRooms.length
        ? visibleRooms
            .map((room) => {
              const host = roomPlayers(room)[0];
              const isXiangqi = room.type === 'xiangqi';
              const isBattle = room.type === 'battleship';
              const isTwentyOne = room.type === 'twentyone';
              const isNoitu = room.type === 'noitu';
              const isVtv = room.type === 'vuatiengviet';
              const watching = Object.keys(room.spectators || {}).length;
              const roomStateText =
                room.status === 'playing'
                  ? '🔴 Đang chơi'
                  : room.status === 'finished'
                    ? '🏁 Chờ ván mới'
                    : room.status === 'placing'
                      ? '⚓ Đang xếp đội hình'
                      : room.status === 'paused'
                        ? '⏸ Tạm dừng'
                        : `🟢 ${roomPlayers(room).filter((player) => player.ready).length} sẵn sàng`;
              const alreadyAtTable = roomPlayers(room).some(
                (player) =>
                  String(player.accountId) === String(profile().accountId)
              );
              const canJoinTwentyOne =
                isTwentyOne && (alreadyAtTable || roomPlayers(room).length < 5);
              const action =
                room.status === 'waiting' || canJoinTwentyOne
                  ? canPlayGame(room.type)
                    ? `<button class="g-btn-join" data-join-room="${room.id}" onclick="joinGameRoom('${room.id}')">${isTwentyOne && room.status === 'playing' ? 'Chờ ván sau' : 'Vào phòng'} ➔</button>`
                    : `<button class="g-btn-join" disabled title="Bạn chưa được cấp quyền chơi trò này">🔒 Chưa có quyền</button>`
                  : `<button class="g-btn-join" onclick="watchGameRoom('${room.id}')">👁 ${['playing', 'paused'].includes(room.status) ? 'Theo dõi' : 'Xem kết quả'} (${watching}/5)</button>`;
              return `<div class="g-room-card-v2">
          <div class="g-room-host-info">
            <div class="g-room-type-badge ${isXiangqi ? 'xq' : isBattle ? 'naval' : isTwentyOne ? 'cards' : isNoitu ? 'noitu' : ''}">${isXiangqi ? '帥' : isBattle ? '🚢' : isTwentyOne ? '21' : isNoitu ? '🔤' : isVtv ? '♛' : '⭕'}</div>
            <div class="g-room-meta">
              <strong>${isXiangqi ? 'Cờ Tướng Online' : isBattle ? 'Hải Chiến 12×12' : isTwentyOne ? '21 Điểm' : isNoitu ? 'Nối Từ Trí Tuệ' : isVtv ? 'Ghép Từ · Đua 15 câu' : 'Caro 15×15'} <span class="g-room-code-tag">${esc(room.code)}</span></strong>
              <small>${roomStateText} • Chủ phòng: <strong>${esc(host?.name)}</strong> • ${roomPlayers(room).length}/${isTwentyOne ? 5 : 2} người • ${watching}/5 theo dõi • <b class="g-stake-text">Ⓥ ${Number(room.stake) || 0} VisCoin</b></small>
            </div>
          </div>
          <div class="games-actions">${action}${canManageGames ? `<button class="btn btn-red" onclick="deleteGameRoomAdmin('${room.id}')">🗑 Xóa</button>` : ''}</div>
        </div>`;
            })
            .join('')
        : `<div class="game-empty">Chưa có phòng nào hoạt động. Bạn hãy tạo phòng đầu tiên nhé! 🎉</div>`;
    });

    stopMatches?.();
    stopMatches = GameDB.listenMatches((matches, error) => {
      if (error) {
        const el = $('gameWeeklyRanking');
        if (el)
          el.innerHTML = `<div class="game-empty">⚠️ ${esc(error.message)}</div>`;
        return;
      }
      renderWeeklyHonor(matches);
    });
    stopAiMatches?.();
    stopAiMatches = GameDB.listenAiMatches((matches, error) => {
      const list = $('gameAiMatchList');
      const count = $('gameAiMatchCount');
      if (!list || !count) return;
      if (error) {
        list.innerHTML = `<div class="game-empty">⚠️ ${esc(error.message)}</div>`;
        return;
      }
      const now = Date.now();
      const values = Object.values(matches || {});
      const active = values
        .filter(
          (item) =>
            item.status === 'active' &&
            now - Number(item.lastActiveAt || item.createdAt || 0) < 90000
        )
        .sort(
          (a, b) => Number(b.lastActiveAt || 0) - Number(a.lastActiveAt || 0)
        );
      const recent = values
        .filter(
          (item) =>
            item.status === 'settled' &&
            now - Number(item.settledAt || 0) < 24 * 60 * 60 * 1000
        )
        .sort((a, b) => Number(b.settledAt || 0) - Number(a.settledAt || 0))
        .slice(0, 8);
      count.textContent = active.length
        ? `${active.length} đang chơi · ${recent.length} đã kết thúc`
        : `${recent.length} ván đã kết thúc`;
      const gameLabel = (type) =>
        type === 'xiangqi'
          ? 'Cờ Tướng'
          : type === 'battleship'
            ? 'Hải Chiến'
            : type === 'twentyone'
              ? '21 Điểm'
              : type === 'noitu'
                ? 'Nối Từ'
                : type === 'vuatiengviet'
                  ? 'Ghép Từ'
                : 'Caro';
      const gameIcon = (type) =>
        type === 'xiangqi' ? '帥' : type === 'battleship' ? '🚢' : type === 'twentyone' ? '🃏' : type === 'noitu' ? '📝' : type === 'vuatiengviet' ? '🧩' : '⭕';
      const card = (item, live) => {
        const outcome =
          item.outcome === 'win'
            ? `🏆 Thắng +${Number(item.payout) || 0}`
            : item.outcome === 'draw'
              ? '🤝 Hòa'
              : '💔 Thua';
        const initial = esc(
          String(item.name || 'K')
            .trim()
            .charAt(0)
            .toUpperCase()
        );
        const avatarUrl = localAvatar(item);
        const avatar = avatarUrl
          ? `<img src="${esc(avatarUrl)}" alt="" onerror="this.style.display='none';this.nextElementSibling.style.display='grid'"><span style="display:none">${initial}</span>`
          : `<span>${initial}</span>`;
        return `<div class="g-ai-match-item ${live ? 'is-live' : `is-${esc(item.outcome || 'loss')}`}">
          <div class="g-ai-match-avatar">${avatar}</div>
          <div class="g-ai-match-meta"><strong>${esc(item.name || 'KTV')}</strong><small>${gameIcon(item.type)} ${gameLabel(item.type)} · ${live ? `🔴 Đang chơi với ${item.type === 'vuatiengviet' ? 'Máy Ghép Từ' : 'Máy Hải Hồ'}` : outcome}</small></div>
          <span class="g-ai-match-state">${live ? 'TRỰC TIẾP' : outcome}</span>
        </div>`;
      };
      list.innerHTML =
        [
          ...active.map((item) => card(item, true)),
          ...recent.map((item) => card(item, false)),
        ].join('') ||
        `<div class="game-empty">Chưa có ai đấu máy gần đây.</div>`;
    });
    stopCoinRanks?.();
    stopCoinRanks = GameDB.listenCoinSystem((system, error) => {
      if (!error) renderCoinRankings(system);
    });
    window.PokerGame?.mountLobby?.().catch?.(notifyError);
    window.TienLenVisnam?.mountLobby?.().catch?.(notifyError);
  }

  window.closeGamesTab = function () {
    window.VuaTiengViet?.closeSilently?.();
    window.PokerGame?.close?.();
    window.TienLenVisnam?.close?.();
    window.LuckyTable?.close?.();
    window.LuckyTable?.cleanupLobbyHistory?.();
    stopLobby?.();
    stopLobby = null;
    stopAiMatches?.();
    stopAiMatches = null;
    stopMatches?.();
    stopMatches = null;
    stopWallet?.();
    stopWallet = null;
    stopCoinRanks?.();
    stopCoinRanks = null;
    clearInterval(gamesPresenceTimer);
    gamesPresenceTimer = null;
    document.body.classList.remove(
      'standard-game-active',
      'twentyone-game-active',
      'twentyone-chat-visible'
    );
    if (!activeRoomId) {
      stopRoom?.();
      stopRoom = null;
      stopChat?.();
      stopChat = null;
    }
  };

  window.createGameRoom = async (type) => {
    if (!canPlayGame(type)) {
      showToast?.('Bạn chưa được cấp quyền chơi trò này.', 'warn');
      return;
    }
    const prefix =
      type === 'xiangqi'
        ? 'xiangqi'
        : type === 'battleship'
          ? 'battleship'
          : type === 'twentyone'
            ? 'twentyone'
            : type === 'noitu'
              ? 'noitu'
              : type === 'vuatiengviet'
                ? 'vuatiengviet'
              : 'caro';
    const seconds = Number(
      $(`${prefix}TurnTime`)?.value ?? (type === 'twentyone' ? 90 : 30)
    );
    const stake = Number($(`${prefix}Stake`)?.value ?? 10);
    try {
      const id = await GameDB.createRoom(type, profile(), seconds, stake);
      enterRoom(id);
    } catch (err) {
      notifyError(err);
    }
  };

  window.openVisCoinHistory = async function () {
    try {
      const transactions = await GameDB.getCoinTransactions(
        profile().accountId
      );
      const rows = transactions.length
        ? transactions
            .map((item) => {
              const positive = Number(item.delta) >= 0;
              const gameName =
                item.gameType === 'xiangqi'
                  ? 'Cờ Tướng'
                  : item.gameType === 'battleship'
                    ? 'Hải Chiến'
                    : item.gameType === 'twentyone'
                      ? '21 Điểm'
                      : item.gameType === 'lucky'
                        ? 'Bầu Cua Sản Phẩm'
                        : item.gameType === 'vuatiengviet'
                          ? 'Ghép Từ'
                        : item.gameType === 'noitu'
                          ? 'Nối Từ'
                          : 'Caro';
              const label =
                item.type === 'weekly_grant'
                  ? 'Quà đầu tuần'
                  : item.type === 'admin_grant'
                    ? `Admin ${item.grantedByName || ''} cấp Coin`
                    : item.type === 'ai_entry'
                      ? `Phí đấu máy ${gameName}`
                      : item.type === 'ai_win'
                        ? `Thắng máy ${gameName}`
                        : item.type === 'ai_draw'
                          ? `Hoàn phí hòa máy ${gameName}`
                          : item.type === 'ai_loss'
                            ? `Thua máy ${gameName}`
                            : item.type === 'game_win'
                              ? `Thắng ${gameName}`
                              : item.type === 'twentyone_bet'
                                ? 'Đặt cược 21 Điểm'
                                : item.type === 'twentyone_refund'
                                  ? 'Hoàn cược 21 Điểm'
                                  : item.type === 'twentyone_win'
                                    ? 'Nhận thưởng 21 Điểm'
                                    : item.type === 'twentyone_push'
                                      ? 'Hoàn tiền hòa 21 Điểm'
                                      : item.type === 'twentyone_loss'
                                        ? 'Kết quả thua 21 Điểm'
                                        : item.type === 'lucky_bet'
                                          ? 'Đặt cược Bầu Cua Sản Phẩm'
                                          : item.type === 'lucky_payout'
                                            ? 'Trả thưởng Bầu Cua Sản Phẩm'
                                            : item.type === 'rescue_wheel'
                                              ? 'Thưởng Vòng Xoay May Mắn'
                                              : item.type === 'transfer_out'
                                                ? `Chuyển cho ${item.counterpartyName || 'KTV khác'}`
                                                : item.type === 'transfer_in'
                                                  ? `Nhận từ ${item.counterpartyName || 'KTV khác'}`
                                                  : `Thua ${gameName}`;
              const when = new Date(item.createdAt).toLocaleString('vi-VN', {
                day: '2-digit',
                month: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
              });
              return `<div class="g-coin-history-row"><span>${positive ? '＋' : '−'}</span><div><strong>${esc(label)}</strong><small>${when}</small></div><b class="${positive ? 'plus' : 'minus'}">${positive ? '+' : ''}${Number(item.delta) || 0}</b></div>`;
            })
            .join('')
        : `<div class="game-empty">Chưa có giao dịch VisCoin.</div>`;
      const html = `<div class="g-coin-dialog-head"><img src="assets/viscoin.png" alt=""><div><small>SỐ DƯ HIỆN TẠI</small><strong>${visCoin(currentWallet?.balance)}</strong></div></div><div class="g-coin-note">🎁 Mỗi đầu tuần, mỗi KTV tự động nhận thêm 200 VisCoin.</div><div class="g-coin-history">${rows}</div>`;
      if (typeof dlgAlert === 'function')
        await dlgAlert(html, { title: 'Ⓥ Ví VisCoin', html: true });
      else showToast?.(`Số dư: ${visCoin(currentWallet?.balance)}`, 'info');
    } catch (error) {
      notifyError(error);
    }
  };

  window.openVisCoinTransfer = function () {
    if (!currentWallet || currentWallet.unlimited) {
      showToast?.('Ví này không được phép chuyển coin.', 'warn');
      return;
    }
    const senderId = String(profile().accountId || '');
    const accounts = Array.isArray(window._accounts) ? window._accounts : [];
    const accountById = new Map(accounts.map((item) => [String(item.id), item]));
    const recipients = Object.values(currentCoinSystem?.wallets || {})
      .filter((wallet) => {
        const id = String(wallet?.accountId || '');
        return id && id !== senderId && !excludedFromGameStats(wallet);
      })
      .map((wallet) => {
        const account = accountById.get(String(wallet.accountId));
        return {
          id: String(wallet.accountId),
          name: account?.name || wallet.name || 'KTV',
          avatar: account?.avatar || wallet.avatar || '',
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'vi'));
    if (!recipients.length) {
      showToast?.('Chưa có ví KTV khác để nhận coin.', 'warn');
      return;
    }

    document.querySelector('.g-transfer-modal-bg')?.remove();
    const modal = document.createElement('div');
    modal.className = 'g-transfer-modal-bg';
    modal.onclick = (event) => {
      if (event.target === modal) modal.remove();
    };
    modal.innerHTML = `
      <form class="g-transfer-modal" id="visCoinTransferForm">
        <header>
          <div><strong>↗ Chuyển VisCoin</strong><small>Chuyển trực tiếp cho ví KTV khác</small></div>
          <button type="button" class="g-transfer-close" aria-label="Đóng">×</button>
        </header>
        <div class="g-transfer-balance"><span>Số dư hiện tại</span><strong>${visCoin(currentWallet.balance)}</strong></div>
        <label>KTV nhận
          <select id="visCoinTransferRecipient" required>
            <option value="">Chọn người nhận…</option>
            ${recipients.map((item) => `<option value="${esc(item.id)}">${esc(item.name)}</option>`).join('')}
          </select>
        </label>
        <label>Số coin chuyển
          <input id="visCoinTransferAmount" type="number" min="10" max="10000" step="1" placeholder="Từ 10 đến 10.000" required>
          <small>Tối đa 10.000 coin/lần · 50.000 coin/ngày · 10 lần/ngày</small>
        </label>
        <label>Mật khẩu xác nhận
          <input id="visCoinTransferPassword" type="password" maxlength="120" autocomplete="current-password" placeholder="Nhập lại mật khẩu đăng nhập" required>
        </label>
        <div class="g-transfer-warning">🔒 Giao dịch được máy chủ xác thực và không thể tự hoàn tác.</div>
        <div class="g-transfer-progress" aria-live="polite"></div>
        <button class="g-transfer-submit" type="submit"><span>Chuyển VisCoin</span><b>→</b></button>
      </form>`;
    document.body.appendChild(modal);
    modal.querySelector('.g-transfer-close')?.addEventListener('click', () => modal.remove());
    modal.querySelector('#visCoinTransferForm')?.addEventListener('submit', submitVisCoinTransfer);
  };

  async function submitVisCoinTransfer(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const recipientId = String(form.querySelector('#visCoinTransferRecipient')?.value || '');
    const amount = Number(form.querySelector('#visCoinTransferAmount')?.value);
    const passwordInput = form.querySelector('#visCoinTransferPassword');
    const password = String(passwordInput?.value || '');
    if (!recipientId) return showToast?.('Vui lòng chọn KTV nhận coin.', 'warn');
    if (!Number.isSafeInteger(amount) || amount < 10 || amount > 10000)
      return showToast?.('Số coin mỗi lần phải từ 10 đến 10.000.', 'warn');
    if (amount > Number(currentWallet?.balance || 0))
      return showToast?.('Số dư không đủ để chuyển coin.', 'warn');
    if (!password) return showToast?.('Vui lòng nhập mật khẩu xác nhận.', 'warn');
    const recipientName = form.querySelector('#visCoinTransferRecipient')?.selectedOptions?.[0]?.textContent || 'KTV';
    // Keep the confirmation owned by the browser so it always appears above
    // the transfer modal, independent of application overlay stacking.
    const confirmed = confirm(
      `Chuyển ${amount.toLocaleString('vi-VN')} VisCoin cho ${recipientName}?\n\nGiao dịch hoàn tất không thể tự hoàn tác.`
    );
    if (!confirmed) return;

    const submit = form.querySelector('.g-transfer-submit');
    const progress = form.querySelector('.g-transfer-progress');
    submit.disabled = true;
    submit.classList.add('is-loading');
    submit.querySelector('span').textContent = 'Đang xác thực giao dịch…';
    if (progress) progress.innerHTML = '<i></i><span>Đang kết nối máy chủ Singapore và cập nhật hai ví…</span>';
    try {
      const randomPart = globalThis.crypto?.randomUUID?.() || `${Date.now()}_${Math.random().toString(36).slice(2)}`;
      const response = await fetch('/api/viscoin-transfer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          requestId: `vt_${randomPart}`,
          senderId: String(profile().accountId || ''),
          recipientId,
          amount,
          password,
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Không thể chuyển coin.');
      if (passwordInput) passwordInput.value = '';
      updateWalletUi({ ...currentWallet, balance: Number(result.senderBalance) });
      form.closest('.g-transfer-modal-bg')?.remove();
      showToast?.(`Đã chuyển ${amount.toLocaleString('vi-VN')} VisCoin cho ${recipientName}.`, 'success');
    } catch (error) {
      showToast?.(error.message || String(error), 'error');
      submit.disabled = false;
      submit.classList.remove('is-loading');
      submit.querySelector('span').textContent = 'Thử chuyển lại';
      if (progress) progress.innerHTML = `<span class="error">${esc(error.message || String(error))}</span>`;
    }
  }

  window.joinGameRoom = async (id) => {
    if (!id || joiningRoomIds.has(id)) return;
    joiningRoomIds.add(id);
    const joinButton = document.querySelector(
      `[data-join-room="${CSS.escape(String(id))}"]`
    );
    if (joinButton) {
      joinButton.disabled = true;
      joinButton.dataset.originalText = joinButton.textContent;
      joinButton.textContent = 'Đang vào…';
    }
    try {
      const room = currentLobbyRooms?.[id];
      if (room && !canPlayGame(room.type)) {
        showToast?.('Bạn chưa được cấp quyền chơi trò này.', 'warn');
        return;
      }
      await GameDB.joinRoom(id, profile());
      enterRoom(id);
    } catch (err) {
      notifyError(err);
      renderLobby();
    } finally {
      joiningRoomIds.delete(id);
      if (joinButton?.isConnected) {
        joinButton.disabled = false;
        joinButton.textContent =
          joinButton.dataset.originalText || 'Vào phòng ➔';
      }
    }
  };
  window.watchGameRoom = async (id) => {
    try {
      await GameDB.watchRoom(id, profile());
      enterRoom(id);
    } catch (err) {
      notifyError(err);
    }
  };
  window.deleteGameRoomAdmin = async (id) => {
    if (typeof hasPerm !== 'function' || !hasPerm('game.manage')) return;
    const ok =
      typeof dlgConfirmDanger === 'function'
        ? await dlgConfirmDanger(
            'Xóa phòng trò chơi này? Người đang chơi sẽ bị ngắt kết nối.',
            { okLabel: 'Xóa phòng' }
          )
        : confirm('Xóa phòng trò chơi này?');
    if (!ok) return;
    try {
      await GameDB.deleteRoom(id);
      showToast?.('Đã xóa phòng', 'success');
    } catch (err) {
      notifyError(err);
    }
  };

  function enterRoom(id) {
    window.closeTwentyOneSqueezeModal?.();
    twentyOneChatOpen = false;
    twentyOneUnreadChats = 0;
    twentyOneChatInitialized = false;
    document.body.classList.remove('twentyone-chat-visible');
    document.body.classList.remove('twentyone-game-active');
    document.body.classList.remove('standard-game-active');
    clearInterval(turnTimerInterval);
    turnTimerInterval = null;
    timeoutClaiming = false;
    clearTimeout(queuedRoomRenderTimer);
    queuedRoomRenderTimer = null;
    queuedRoomRender = null;
    activeRoomId = id;
    currentChats = {};
    gameChatDraft = '';
    battleDraft = [];
    battleShipLength = 5;
    battleHorizontal = true;
    gameResultHidden = false;
    stopLobby?.();
    stopLobby = null;
    stopMatches?.();
    stopMatches = null;
    stopRoom?.();
    stopChat?.();
    lastMovePlayed = null;
    lastStatusFinished = false;
    twentyOneDealerTimers.forEach((timer) => clearTimeout(timer));
    twentyOneDealerTimers.clear();
    twentyOneDealerReveal.clear();
    clearTwentyOneAutoStart();
    clearTwentyOneDealSounds();
    if (!stopCoinRanks) {
      stopCoinRanks = GameDB.listenCoinSystem((system, error) => {
        if (!error) renderCoinRankings(system);
      });
    }
    $('gamesRoot').innerHTML =
      `<div class="game-empty">🎮 Đang kết nối phòng đấu…</div>`;

    stopRoom = GameDB.listenRoom(id, (room, error) => {
      if (error) {
        notifyError(error);
        renderLobby();
        return;
      }
      if (!room) {
        showToast?.('Phòng đấu đã đóng.', 'warn');
        renderLobby();
        return;
      }
      if (
        room.type === 'twentyone' &&
        room.game?.phase === 'settled' &&
        room.game?.roundId &&
        !ensuredTwentyOneRounds.has(room.game.roundId)
      ) {
        ensuredTwentyOneRounds.add(room.game.roundId);
        GameDB.ensureTwentyOneSettlement(room.id).catch((error) => {
          ensuredTwentyOneRounds.delete(room.game.roundId);
          notifyError(error);
        });
      }

      // Sound FX on moves and check
      if (room.status === 'playing' && room.game) {
        const curMove = room.game.lastMove;
        if (
          curMove &&
          JSON.stringify(curMove) !== JSON.stringify(lastMovePlayed)
        ) {
          lastMovePlayed = curMove;
          if (room.type === 'battleship' && curMove.hit) {
            SoundFX.playCapture();
          } else if (room.game.check) {
            SoundFX.playCheck();
          } else {
            SoundFX.playMove();
          }
        }
      }

      currentRoom = room;
      if (room.status !== 'finished') {
        gameResultHidden = false;
        lastStatusFinished = false;
      }
      queueRoomRender(room);
    });

    stopChat = GameDB.listenChat(id, (messages, error) => {
      if (error) return;
      const nextChats = messages || {};
      if (twentyOneChatInitialized) {
        const previousIds = new Set(Object.keys(currentChats || {}));
        const incoming = Object.entries(nextChats)
          .filter(
            ([messageId, message]) =>
              !previousIds.has(messageId) &&
              String(message?.accountId || '') !== String(currentUser?.id || '')
          )
          .map(([, message]) => message);
        if (incoming.length && !twentyOneChatOpen && currentRoom) {
          twentyOneUnreadChats += incoming.length;
          const latest = incoming[incoming.length - 1];
          showToast?.(
            `💬 ${latest.name || 'KTV'}: ${String(latest.text || '').slice(0, 80)}`,
            'info'
          );
        }
      }
      currentChats = nextChats;
      twentyOneChatInitialized = true;
      renderChatMessages();
    });
  }

  let prevTwentyOneTotalCards = 0;
  const locallyRevealedTwentyOneCards = new Set();
  const twentyOneCardMeta = new Map();

  function twentyOneCardFaceHtml(card, large = false) {
    const value = String(card || '');
    const suitCode = value.slice(-1);
    const rank = value.slice(0, -1);
    const suit = { S: '♠', H: '♥', D: '♦', C: '♣' }[suitCode] || '';
    const red = suitCode === 'H' || suitCode === 'D';
    const pipLayouts = {
      2: [
        [50, 22, 0],
        [50, 78, 180],
      ],
      3: [
        [50, 20, 0],
        [50, 50, 0],
        [50, 80, 180],
      ],
      4: [
        [30, 22, 0],
        [70, 22, 0],
        [30, 78, 180],
        [70, 78, 180],
      ],
      5: [
        [30, 20, 0],
        [70, 20, 0],
        [50, 50, 0],
        [30, 80, 180],
        [70, 80, 180],
      ],
      6: [
        [30, 18, 0],
        [70, 18, 0],
        [30, 50, 0],
        [70, 50, 0],
        [30, 82, 180],
        [70, 82, 180],
      ],
      7: [
        [30, 16, 0],
        [70, 16, 0],
        [50, 34, 0],
        [30, 50, 0],
        [70, 50, 0],
        [30, 82, 180],
        [70, 82, 180],
      ],
      8: [
        [30, 14, 0],
        [70, 14, 0],
        [50, 31, 0],
        [30, 43, 0],
        [70, 57, 180],
        [50, 69, 180],
        [30, 86, 180],
        [70, 86, 180],
      ],
      9: [
        [30, 14, 0],
        [70, 14, 0],
        [30, 36, 0],
        [70, 36, 0],
        [50, 50, 0],
        [30, 64, 180],
        [70, 64, 180],
        [30, 86, 180],
        [70, 86, 180],
      ],
      10: [
        [30, 12, 0],
        [70, 12, 0],
        [50, 25, 0],
        [30, 35, 0],
        [70, 35, 0],
        [30, 65, 180],
        [70, 65, 180],
        [50, 75, 180],
        [30, 88, 180],
        [70, 88, 180],
      ],
    };
    const corner = (side) =>
      `<span class="playing-card-corner ${side}"><b>${esc(rank)}</b><i>${suit}</i></span>`;
    let center = '';
    if (rank === 'A') {
      center = `<span class="playing-card-ace">${suit}</span>`;
    } else if (['J', 'Q', 'K'].includes(rank)) {
      const portrait = rank === 'J' ? '⚔' : rank === 'Q' ? '♛' : '♚';
      center = `<span class="playing-card-face-art">
        <span class="face-half top"><b>${portrait}</b><i>${suit}</i></span>
        <span class="face-rank">${rank}</span>
        <span class="face-half bottom"><b>${portrait}</b><i>${suit}</i></span>
      </span>`;
    } else {
      center = `<span class="playing-card-pips">${(pipLayouts[rank] || [])
        .map(
          ([x, y, rotate]) =>
            `<i style="left:${x}%;top:${y}%;transform:translate(-50%,-50%) rotate(${rotate}deg)">${suit}</i>`
        )
        .join('')}</span>`;
    }
    return `<span class="playing-card-face ${red ? 'red' : 'black'} ${large ? 'large' : ''}">
      ${corner('top-left')}${center}${corner('bottom-right')}
    </span>`;
  }

  function twentyOneCardHtml(
    card,
    hidden = false,
    isNew = false,
    isSpecial = false,
    delaySec = 0,
    isMine = false,
    cardKey = ''
  ) {
    if (
      hidden &&
      isMine &&
      cardKey &&
      locallyRevealedTwentyOneCards.has(cardKey)
    ) {
      hidden = false;
    }
    const animClass = isNew ? 'deal-anim' : '';
    const auraClass = isSpecial ? 'gold-aura' : '';
    const delayAttr = isNew
      ? `style="animation-delay:${delaySec.toFixed(2)}s"`
      : '';

    if (hidden) {
      const actions =
        isMine && cardKey
          ? `<div class="twentyone-card-back-actions">
        <button class="btn-card-squeeze" onclick="event.stopPropagation(); openTwentyOneSqueezeModal('${esc(card)}', '${esc(cardKey)}')">🔍 NẬN BÀI</button>
        <button class="btn-card-squeeze" style="background:#2563eb;border-color:#93c5fd" onclick="event.stopPropagation(); revealTwentyOneCardLocal('${esc(cardKey)}')">🔄 LẬT</button>
      </div>`
          : `<span>21</span>`;

      const clickHandler =
        isMine && cardKey
          ? `onclick="openTwentyOneSqueezeModal('${esc(card)}', '${esc(cardKey)}')" title="Bấm để Nặn bài 3D"`
          : '';
      return `<div class="twentyone-card back ${animClass}" ${delayAttr} ${clickHandler}>${actions}</div>`;
    }

    return `<div class="twentyone-card ${animClass} ${auraClass}" ${delayAttr}>${twentyOneCardFaceHtml(card)}</div>`;
  }

  async function publishTwentyOneCardReveal(key) {
    locallyRevealedTwentyOneCards.add(key);
    SoundFX.playCardDeal();
    if (currentRoom) queueRoomRender(currentRoom);
    const meta = twentyOneCardMeta.get(key);
    if (!meta || !activeRoomId || !window.GameDB?.revealTwentyOneCard) return;
    try {
      await GameDB.revealTwentyOneCard(activeRoomId, meta.index);
    } catch (error) {
      locallyRevealedTwentyOneCards.delete(key);
      notifyError(error);
      if (currentRoom) queueRoomRender(currentRoom);
    }
  }

  window.revealTwentyOneCardLocal = (key) => {
    publishTwentyOneCardReveal(key);
  };

  window.openTwentyOneSqueezeModal = (cardCode, cardKey) => {
    closeTwentyOneSqueezeModal();

    const modal = document.createElement('div');
    modal.className = 'squeeze-modal-bg';
    modal.id = 'twentyOneSqueezeModal';
    modal.innerHTML = `<div class="squeeze-modal-box">
      <div class="squeeze-title">🔍 NẶN BÀI 3D SÒNG BÀI</div>
      <div class="squeeze-desc">Giữ và kéo lá úp theo bất kỳ hướng nào để hé lộ lá bài bên dưới</div>
      <div class="squeeze-card-stage" id="squeezeStage">
        <div class="squeeze-card-under">${twentyOneCardFaceHtml(cardCode, true)}</div>
        <div class="squeeze-card-cover" id="squeezeCover">
          <div class="squeeze-cover-pattern">21</div>
          <div class="squeeze-hint" id="squeezeProgressHint">↔ Kéo từ từ để xem chân/nút trước</div>
        </div>
      </div>
      <div class="squeeze-actions">
        <button class="btn btn-primary" onclick="finishTwentyOneSqueeze('${esc(cardKey)}')">⚡ Lật Bài Ngay</button>
        <button class="btn btn-red" onclick="closeTwentyOneSqueezeModal()">Đóng</button>
      </div>
    </div>`;
    document.body.appendChild(modal);

    const cover = document.getElementById('squeezeCover');
    const stage = document.getElementById('squeezeStage');
    const progressHint = document.getElementById('squeezeProgressHint');
    if (!cover) return;
    twentyOneSqueezeCleanup?.();
    const controller = new AbortController();
    const eventOptions = { signal: controller.signal };
    let startX = 0,
      startY = 0,
      currentX = 0,
      currentY = 0,
      isDragging = false;

    const onStart = (e) => {
      e.preventDefault();
      isDragging = true;
      currentX = 0;
      currentY = 0;
      startX = e.clientX;
      startY = e.clientY;
      cover.classList.add('dragging');
      cover.setPointerCapture?.(e.pointerId);
    };
    const onMove = (e) => {
      if (!isDragging) return;
      e.preventDefault();
      currentX = e.clientX - startX;
      currentY = e.clientY - startY;
      const rotation = Math.max(
        -28,
        Math.min(28, currentX * 0.055 + currentY * 0.018)
      );
      cover.style.transform = `translate3d(${currentX}px, ${currentY}px, 0) rotate(${rotation}deg)`;

      const width = cover.offsetWidth || 190;
      const height = cover.offsetHeight || 270;
      const overlapWidth = Math.max(0, width - Math.abs(currentX));
      const overlapHeight = Math.max(0, height - Math.abs(currentY));
      const overlapRatio = (overlapWidth * overlapHeight) / (width * height);
      const revealedRatio = 1 - overlapRatio;
      stage?.classList.toggle('rank-revealed', revealedRatio >= 0.68);
      if (progressHint) {
        progressHint.textContent =
          revealedRatio >= 0.68
            ? '🔢 Đã hé số bài — kéo tiếp để lật hoàn toàn'
            : revealedRatio >= 0.2
              ? '👀 Nhìn chân/nút trước…'
              : '↔ Kéo từ từ để xem chân/nút trước';
      }
      if (overlapRatio <= 0.06) {
        isDragging = false;
        finishTwentyOneSqueeze(cardKey);
      }
    };
    const onEnd = () => {
      if (!isDragging) return;
      isDragging = false;
      stage?.classList.remove('rank-revealed');
      if (progressHint)
        progressHint.textContent = '↔ Kéo từ từ để xem chân/nút trước';
      cover.classList.remove('dragging');
      cover.style.transform = 'translate3d(0, 0, 0) rotate(0deg)';
    };

    cover.addEventListener('pointerdown', onStart, eventOptions);
    window.addEventListener('pointermove', onMove, eventOptions);
    window.addEventListener('pointerup', onEnd, eventOptions);
    window.addEventListener('pointercancel', onEnd, eventOptions);
    twentyOneSqueezeCleanup = () => {
      controller.abort();
      twentyOneSqueezeCleanup = null;
    };
  };

  window.finishTwentyOneSqueeze = (key) => {
    closeTwentyOneSqueezeModal();
    publishTwentyOneCardReveal(key);
  };

  window.closeTwentyOneSqueezeModal = () => {
    twentyOneSqueezeCleanup?.();
    const el = document.getElementById('twentyOneSqueezeModal');
    el?.remove();
    if (queuedRoomRender) queueRoomRender(queuedRoomRender, 0);
  };

  function twentyOneHandInfo(cards = []) {
    const ranks = cards.map((card) => String(card).slice(0, -1));
    let total = 0,
      aces = 0;
    for (const rank of ranks) {
      if (rank === 'A') {
        total++;
        aces++;
      } else total += ['J', 'Q', 'K'].includes(rank) ? 10 : Number(rank) || 0;
    }
    for (let i = 0; i < aces; i++) {
      if (total + 10 <= 21) total += 10;
      else if (total + 9 <= 21) total += 9;
    }
    const xiBan = cards.length === 2 && ranks.every((rank) => rank === 'A');
    const xiDach =
      cards.length === 2 &&
      ranks.includes('A') &&
      ranks.some((rank) => ['10', 'J', 'Q', 'K'].includes(rank));
    const nguLinh = cards.length === 5 && total <= 21;
    return {
      score: total,
      label: xiBan
        ? 'XÌ BÀN 🌟'
        : xiDach
          ? 'XÌ DÁCH 🃏'
          : nguLinh
            ? 'NGŨ LINH 👑'
            : total > 21
              ? 'QUẮC 💥'
              : `${total} điểm`,
      isSpecial: xiBan || xiDach || nguLinh,
    };
  }

  function scheduleTwentyOneDealerReveal(room) {
    const roundId = room.game?.roundId;
    const totalCards = room.game?.dealerCards?.length || 0;
    if (!roundId || totalCards < 2 || twentyOneDealerTimers.has(roundId))
      return;
    if (!twentyOneDealerReveal.has(roundId))
      twentyOneDealerReveal.set(roundId, 1);
    const revealNext = () => {
      const visible = twentyOneDealerReveal.get(roundId) || 1;
      if (visible >= totalCards) {
        twentyOneDealerTimers.delete(roundId);
        if (currentRoom?.game?.roundId === roundId)
          queueRoomRender(currentRoom);
        return;
      }
      twentyOneDealerReveal.set(roundId, visible + 1);
      if (currentRoom?.game?.roundId === roundId) queueRoomRender(currentRoom);
      const timer = setTimeout(revealNext, 900);
      twentyOneDealerTimers.set(roundId, timer);
    };
    const timer = setTimeout(revealNext, 750);
    twentyOneDealerTimers.set(roundId, timer);
  }

  async function renderTwentyOneRoom(room, uid) {
    const chatState = captureGameChatState();
    const stableChat = $('gamesRoot')?.querySelector('.g-arena-chat');
    const stableSeats = new Map(
      Array.from(
        $('gamesRoot')?.querySelectorAll(
          '.twentyone-seat-card[data-player-uid]'
        ) || []
      ).map((element) => [element.dataset.playerUid, element])
    );
    const me = room.players?.[uid],
      host = room.hostUid === uid;
    const players = roomPlayers(room).filter((player) => !player.leftAt);
    const game = room.game || {},
      active = new Set(game.activeUids || []);
    const isPlaying = room.status === 'playing',
      isFinished = room.status === 'finished';
    const dealerCards = game.dealerCards || [];
    if (isFinished) scheduleTwentyOneDealerReveal(room);
    const visibleDealerCards = isFinished
      ? Math.min(
          dealerCards.length,
          twentyOneDealerReveal.get(game.roundId) || 1
        )
      : 1;
    const dealerRevealDone =
      !isFinished || visibleDealerCards >= dealerCards.length;
    const dealerInfo = twentyOneHandInfo(dealerCards);
    const showDealerSpecialAura =
      isFinished && dealerRevealDone && dealerInfo.isSpecial;
    const myTurn = isPlaying && game.turnUid === uid;
    const myCards = game.hands?.[uid] || [];
    const myInfo = twentyOneHandInfo(myCards);
    const myCardsRevealed = myCards.every(
      (card, index) =>
        index === 0 ||
        game.revealedCards?.[uid]?.[index] === true ||
        locallyRevealedTwentyOneCards.has(`${game.roundId}_${uid}_${index}`)
    );
    const canStand =
      myInfo.score >= 16 ||
      myCards.length >= 5 ||
      myInfo.isSpecial ||
      myInfo.score > 21;
    const readyPlayers = players.filter((player) => player.ready);
    if (previousTwentyOneRoundId !== String(game.roundId || '')) {
      previousTwentyOneRoundId = String(game.roundId || '');
      previousTwentyOneHandCounts.clear();
      locallyRevealedTwentyOneCards.clear();
      twentyOneCardMeta.clear();
    }

    // Tính tổng số lá bài trên bàn để kích hoạt âm thanh chia bài
    let currentTotalCards = dealerCards.length;
    players.forEach((p) => {
      currentTotalCards += game.hands?.[p.uid]?.length || 0;
    });
    const isInitialDeal =
      isPlaying && prevTwentyOneTotalCards === 0 && currentTotalCards > 0;
    if (isPlaying && currentTotalCards > prevTwentyOneTotalCards) {
      if (isInitialDeal) clearTwentyOneDealSounds();
      const addedCards = isInitialDeal
        ? currentTotalCards
        : currentTotalCards - prevTwentyOneTotalCards;
      playTwentyOneDealSequence(
        Array.from({ length: addedCards }, (_, index) =>
          isInitialDeal ? index * 0.14 : index * 0.15
        )
      );
    }
    prevTwentyOneTotalCards = isPlaying ? currentTotalCards : 0;

    const remainingDeckCount = Math.max(0, 52 - currentTotalCards);

    // Mỗi người luôn thấy chính mình ở ghế chính giữa phía dưới. Việc xoay
    // bố cục chỉ diễn ra cục bộ; số ghế và thứ tự lượt trong Firebase giữ nguyên.
    const allSeatNumbers = [1, 2, 3, 4, 5];
    const focalSeat = Number(me?.seat || players[0]?.seat || 1);
    const surroundingSeats = allSeatNumbers.filter(
      (seat) => seat !== focalSeat
    );
    const displaySeatNumbers = [
      ...surroundingSeats.slice(0, 2),
      focalSeat,
      ...surroundingSeats.slice(2),
    ];
    const seatsHtml = displaySeatNumbers
      .map((seatNum) => {
        const player = players.find((p) => Number(p.seat) === seatNum);
        const isHeroSeat = seatNum === focalSeat;
        if (!player) {
          return `<article class="twentyone-open-seat ${isHeroSeat ? 'hero-seat' : 'opponent-seat'}">
          <div class="twentyone-open-seat-icon">🪑</div>
          <strong>GHẾ ${seatNum} TRỐNG</strong>
          <small>Chờ người chơi vào bàn</small>
        </article>`;
        }

        const cards = game.hands?.[player.uid] || [];
        const info = twentyOneHandInfo(cards);
        const result = dealerRevealDone ? game.results?.[player.uid] : null;
        const isTurn = game.turnUid === player.uid;
        const isMine = player.uid === uid;
        const playerOrder = Math.max(
          0,
          players.findIndex((item) => item.uid === player.uid)
        );
        const sharedCardsRevealed =
          isFinished ||
          cards
            .slice(1)
            .every(
              (card, index) =>
                game.revealedCards?.[player.uid]?.[index + 1] === true
            );
        const ownHiddenCardsRevealed =
          isMine &&
          cards
            .slice(1)
            .every(
              (card, index) =>
                game.revealedCards?.[player.uid]?.[index + 1] === true ||
                locallyRevealedTwentyOneCards.has(
                  `${game.roundId}_${player.uid}_${index + 1}`
                )
            );
        const concealHandInfo =
          cards.length > 1 && !sharedCardsRevealed && !ownHiddenCardsRevealed;
        const visibleHandLabel = concealHandInfo
          ? isMine
            ? 'Còn lá bài đang úp'
            : 'Bài bí mật'
          : info.label;
        const showSpecialAura = !concealHandInfo && info.isSpecial;
        const state = player.waitingNext
          ? 'Chờ ván sau'
          : game.handStatus?.[player.uid] === 'reveal_pending'
            ? '🔍 Đang nặn bài...'
            : isPlaying && active.has(player.uid)
              ? isTurn
                ? '👉 Đang rút bài...'
                : game.handStatus?.[player.uid] === 'playing'
                  ? 'Chờ lượt'
                  : '✋ Đã dằn'
              : player.ready
                ? '✓ Sẵn sàng'
                : isFinished && active.has(player.uid)
                  ? 'Đã xong'
                  : 'Chờ sẵn sàng';
        const resultText = result
          ? result.outcome === 'win'
            ? `+${result.payout - Number(room.stake || 0)}Ⓥ Win`
            : result.outcome === 'push'
              ? 'Hòa cược'
              : `-${Number(room.stake) || 0}Ⓥ Thua`
          : '';
        const previousCardCount = Number(
          previousTwentyOneHandCounts.get(player.uid) || 0
        );
        const renderKey = encodeURIComponent(
          JSON.stringify([
            cards,
            state,
            resultText,
            isTurn,
            isMine,
            player.ready,
            room.status,
            cards.map(
              (card, index) =>
                isFinished ||
                index === 0 ||
                game.revealedCards?.[player.uid]?.[index] === true ||
                (isMine &&
                  locallyRevealedTwentyOneCards.has(
                    `${game.roundId}_${player.uid}_${index}`
                  ))
            ),
            Array.from(locallyRevealedTwentyOneCards),
          ])
        );

        return `<article class="twentyone-seat-card ${isTurn ? 'turn' : ''} ${isMine ? 'mine' : ''} ${isHeroSeat ? 'hero-seat' : 'opponent-seat'}" data-player-uid="${esc(player.uid)}" data-render-key="${renderKey}">
        <header class="twentyone-seat-header">
          <div class="twentyone-avatar-container ${isTurn && isPlaying ? 'turn-active' : ''}">
            ${avatarHtml(player)}
            ${isTurn && isPlaying ? `<svg id="twentyOneTurnRingSvg" class="turn-timer-ring-svg" viewBox="0 0 54 54"><circle class="bg" cx="27" cy="27" r="23" stroke-width="4" fill="none"/><circle id="twentyOneTurnRingProgress" class="progress" cx="27" cy="27" r="23" stroke-width="4" fill="none"/></svg>` : ''}
          </div>
          <div class="twentyone-seat-info">
            <strong>${esc(player.name)}${isMine ? ' (Bạn)' : ''}</strong>
            <small>${esc(state)}</small>
            ${playerBalanceHtml(player)}
          </div>
          <span class="twentyone-seat-tag">GHẾ ${player.seat}</span>
        </header>

        <!-- 🪙 Ô PHỈNH CƯỢC 3D -->
        <div class="twentyone-chip-spot" title="Mức cược ${Number(room.stake || 0)} VisCoin">
          <div class="twentyone-chip-stack">Ⓥ</div>
          <span class="twentyone-chip-value">${Number(room.stake || 0)}</span>
        </div>

        <!-- 🃏 LÁ ĐẦU NGỬA; MỌI LÁ TỪ LÁ THỨ HAI TRỞ ĐI ĐỀU ÚP ĐỂ NẶN/LẬT -->
        <div class="twentyone-hand">
          ${
            cards.length
              ? cards
                  .map((card, idx) => {
                    const isFirstDeal = previousCardCount === 0;
                    const isNewCard =
                      isPlaying && (isFirstDeal || idx >= previousCardCount);
                    const delaySec = isFirstDeal
                      ? (idx * (players.length + 1) + playerOrder) * 0.14
                      : isNewCard
                        ? (idx - previousCardCount) * 0.15
                        : 0;
                    const cardKey = `${game.roundId}_${player.uid}_${idx}`;
                    if (isMine)
                      twentyOneCardMeta.set(cardKey, {
                        uid: player.uid,
                        index: idx,
                      });
                    const sharedRevealed =
                      game.revealedCards?.[player.uid]?.[idx] === true;
                    const defaultHidden =
                      idx >= 1 && !isFinished && !sharedRevealed;
                    return twentyOneCardHtml(
                      card,
                      defaultHidden,
                      isNewCard,
                      showSpecialAura,
                      delaySec,
                      isMine,
                      cardKey
                    );
                  })
                  .join('')
              : `<span class="twentyone-waiting">🃏 Đang đợi chia bài...</span>`
          }
        </div>

        <footer class="twentyone-seat-footer">
          <span class="twentyone-hand-label">${cards.length ? esc(visibleHandLabel) : ''}</span>
          ${resultText ? `<span class="twentyone-result-badge ${result.outcome}">${esc(resultText)}</span>` : ''}
        </footer>
      </article>`;
      })
      .join('');

    const statusText =
      isPlaying && game.phase === 'awaiting_reveal'
        ? '🔍 Đang chờ các tay chơi nặn và lật hết bài úp...'
        : isPlaying
          ? myTurn && !myCardsRevealed
            ? '🔍 ĐẾN LƯỢT BẠN • HÃY NẶN HOẶC LẬT HẾT BÀI ÚP TRƯỚC'
            : myTurn
              ? '👉 ĐẾN LƯỢT BẠN! HÃY CHỌN RÚT BÀI HOẶC DẰN BÀI'
              : me?.waitingNext
                ? '⏳ Bạn đang chờ ván đấu tiếp theo...'
                : `⏳ Đang chờ lượt của ${esc(room.players?.[game.turnUid]?.name || 'nhà cái')}...`
          : isFinished && !dealerRevealDone
            ? '🎴 Nhà cái đến từ Hải Hồ đang rút bài mở kết quả...'
            : isFinished
              ? `<div class="twentyone-auto-start-banner"><span>⏳ VÁN MỚI TỰ ĐỘNG BẮT ĐẦU SAU</span><span class="twentyone-auto-start-count" id="twentyOneNextRoundCountdown">3</span><span>GIÂY</span></div>`
              : me?.ready
                ? `✅ BẠN ĐÃ SẴN SÀNG ĐỂ BẮT ĐẦU • Chờ chủ bàn chia bài (${readyPlayers.length}/${players.length} người)`
                : `🪑 Đang chờ các tay chơi sẵn sàng (${readyPlayers.length}/${players.length} người)`;
    const chatCount = twentyOneUnreadChats;

    const roomMarkup = `<div class="games-shell twentyone-room ${twentyOneChatOpen ? 'chat-open' : ''}">
      <div class="g-arena-top-bar">
        <div class="g-arena-title"><span>🃏 21 ĐIỂM CASINO</span><span class="g-arena-code-pill">MÃ: ${esc(room.code)}</span><span class="g-arena-stake">Ⓥ CƯỢC ${Number(room.stake) || 0} VisCoin</span></div>
        <div class="g-arena-actions">
          <button class="twentyone-chat-toggle" type="button" onclick="toggleTwentyOneChat()" aria-label="Mở chat ván đấu">
            💬 Chat <span id="twentyOneChatBadge" ${chatCount ? '' : 'hidden'}>${chatCount > 99 ? '99+' : chatCount}</span>
          </button>
          <button class="sound-toggle-btn" id="soundToggleBtn" onclick="toggleGameSound()">${isMuted ? '🔇 Tắt âm' : '🔊 Âm thanh'}</button>
          <button class="btn" style="border-radius:10px;font-weight:700;padding:5px 12px" onclick="copyGameCode('${esc(room.code)}')">📋 Chép mã</button>
          <button class="btn btn-red" style="border-radius:10px;font-weight:700;padding:5px 12px" onclick="leaveGameRoom()">🚪 Rời bàn</button>
        </div>
      </div>
      <div class="twentyone-layout">
        <main class="twentyone-table">
          <div class="twentyone-felt-watermark">
            <h4>♠ CASINO 21 ĐIỂM ♣</h4>
            <p>XÌ DÁCH 3:2 • XÌ BÀN 2:1 • NGŨ LINH 1:1 • CẦN ĐỦ 16 ĐỂ DẰN</p>
          </div>

          <!-- 🤖 DEALER ZONE & CARD SHOE -->
          <section class="twentyone-dealer-zone">
            <div class="twentyone-dealer-profile">
              <div class="twentyone-dealer-avatar-wrap">
                <div class="twentyone-dealer-avatar">🤖</div>
              </div>
              <div class="twentyone-dealer-meta">
                <strong>NHÀ CÁI HẢI HỒ</strong>
                <small>${isPlaying ? '🔴 Đang điều hành ván đấu' : '🟢 Sẵn sàng chia bài'}</small>
              </div>
            </div>

            <div class="twentyone-dealer-center">
              <div class="twentyone-hand">
                ${
                  dealerCards.length
                    ? dealerCards
                        .map((card, index) => {
                          const isDealerNew = isPlaying && isInitialDeal;
                          const dealerDelay = isInitialDeal
                            ? (index * (players.length + 1) + players.length) *
                              0.14
                            : 0;
                          return twentyOneCardHtml(
                            card,
                            isPlaying
                              ? index === 1
                              : index >= visibleDealerCards,
                            isDealerNew,
                            showDealerSpecialAura,
                            dealerDelay
                          );
                        })
                        .join('')
                    : `<span class="twentyone-waiting">Bài nhà cái xuất hiện khi chia bài</span>`
                }
              </div>
              ${dealerCards.length ? `<span class="twentyone-score-badge">${isPlaying || !dealerRevealDone ? '? điểm' : esc(dealerInfo.label)}</span>` : ''}
            </div>

            <!-- 🎴 HỘP CHÚA BÀI 3D (CARD SHOE) -->
            <div class="twentyone-card-shoe" title="Bộ bài sòng bài 52 lá">
              <div class="twentyone-card-shoe-deck">🎴</div>
              <span class="twentyone-card-shoe-count">${remainingDeckCount} LÁ</span>
            </div>
          </section>

          ${gameClockHtml(room)}
          <div class="twentyone-status-banner">${statusText}</div>

          <!-- 🪑 GHẾ CỦA TÔI Ở GIỮA; 4 GHẾ CÒN LẠI XẾP XUNG QUANH -->
          <section class="twentyone-seats-arc">
            ${seatsHtml}
          </section>

          <!-- 🎛 CASINO ACTION BUTTONS -->
          <div class="twentyone-controls">
            ${!isPlaying && !me?.ready && me ? `<button class="btn-casino btn-casino-ready" onclick="toggleTwentyOneReady(true)">✓ SẴN SÀNG THAM GIA</button>` : ''}
            ${room.status === 'waiting' && host ? `<button class="btn-casino btn-casino-start" onclick="startTwentyOneGame()" ${readyPlayers.length ? '' : 'disabled'}>▶ CHIA BÀI (${readyPlayers.length} người)</button>` : ''}
            ${myTurn && myCardsRevealed ? `<button class="btn-casino btn-casino-hit" onclick="twentyOneAction('hit')">＋ RÚT BÀI</button><button class="btn-casino btn-casino-stand" onclick="twentyOneAction('stand')" ${canStand ? '' : 'disabled'}>✋ DẰN BÀI${canStand ? '' : ' (Cần đủ 16)'}</button>` : ''}
          </div>
          ${!isPlaying && me ? `<div class="twentyone-ready-help ${me.ready ? 'is-ready' : ''}">${me.ready ? (isFinished ? '✅ Bạn vẫn đang tham gia – ván tiếp theo sẽ tự động bắt đầu' : '✅ Sẵn sàng để bắt đầu – đang chờ chủ bàn chia bài') : 'Nhấn Sẵn sàng một lần để tham gia các ván tại bàn này'}</div>` : ''}

          <details class="twentyone-rules">
            <summary>📖 Luật bàn sòng bài 21 Điểm (Xì Dách)</summary>
            <p>Át tính 1/10/11 điểm tối ưu • Cần đủ 16 điểm mới được dằn • Rút tối đa 5 lá bài • Thứ tự thắng: Xì Bàn &gt; Xì Dách &gt; Ngũ Linh &gt; Điểm cao hơn • Nhà cái dưới 17 điểm bắt buộc rút • Tỷ lệ trả thưởng: Thắng thường/Ngũ Linh 1:1, Xì Dách 3:2, Xì Bàn 2:1.</p>
          </details>
        </main>

        <button class="twentyone-chat-backdrop" type="button" onclick="toggleTwentyOneChat(false)" aria-label="Đóng chat"></button>
        <aside class="g-arena-chat twentyone-chat-drawer ${twentyOneChatOpen ? 'is-open' : ''}" data-room-id="${esc(room.id)}">
          <div class="g-arena-chat-head"><span>💬 CHAT SÒNG BÀI</span><span class="twentyone-chat-head-actions"><small style="color:var(--g-green)">🟢 Trực tiếp</small><button type="button" onclick="toggleTwentyOneChat(false)" aria-label="Đóng chat">✕</button></span></div>
          <div id="gameChatMessages" class="g-arena-chat-messages">${chatMessagesHtml()}</div>
          <div class="g-arena-chat-compose"><input id="gameChatInput" maxlength="240" value="${esc(gameChatDraft)}" placeholder="Nhập lời nhắn..." oninput="gameChatDraftChanged(this.value)" onkeydown="if(event.key==='Enter'&&!event.isComposing){event.preventDefault();sendGameChat()}"><button class="btn btn-primary" onclick="sendGameChat()">Gửi</button></div>
        </aside>
      </div>
    </div>`;

    const gamesRoot = $('gamesRoot');
    const currentShell = gamesRoot?.querySelector(
      '.games-shell.twentyone-room'
    );
    const canPatchWithoutChat =
      stableChat?.dataset.roomId === String(room.id) && currentShell;

    if (canPatchWithoutChat) {
      // Không tháo khung chat khỏi DOM khi bài/trạng thái ván 21 thay đổi.
      // Việc gán lại toàn bộ gamesRoot làm input mất focus và ngắt nội dung đang gõ.
      const template = document.createElement('template');
      template.innerHTML = roomMarkup.trim();
      const nextShell = template.content.firstElementChild;
      const nextTopBar = nextShell?.querySelector('.g-arena-top-bar');
      const nextTable = nextShell?.querySelector('.twentyone-table');
      const currentTopBar = currentShell.querySelector('.g-arena-top-bar');
      const currentTable = currentShell.querySelector('.twentyone-table');

      stableSeats.forEach((oldSeat, playerUid) => {
        const newSeat = Array.from(
          nextTable?.querySelectorAll(
            '.twentyone-seat-card[data-player-uid]'
          ) || []
        ).find((element) => element.dataset.playerUid === playerUid);
        if (newSeat && oldSeat.dataset.renderKey === newSeat.dataset.renderKey)
          newSeat.replaceWith(oldSeat);
      });
      if (nextTopBar && currentTopBar) currentTopBar.replaceWith(nextTopBar);
      if (nextTable && currentTable) currentTable.replaceWith(nextTable);
    } else if (gamesRoot) {
      gamesRoot.innerHTML = roomMarkup;
    }

    // Nút thao tác thuộc về ghế chính. Đưa nó ngay dưới bài của người đang chơi
    // để không thể phủ lên lá bài khi chiều cao màn hình bị thu hẹp.
    const renderedHeroSeat = gamesRoot?.querySelector(
      '.twentyone-seat-card.hero-seat'
    );
    const renderedControls = gamesRoot?.querySelector(
      '.twentyone-table > .twentyone-controls'
    );
    const renderedHeroHand = renderedHeroSeat?.querySelector('.twentyone-hand');
    if (renderedHeroHand && renderedControls) {
      renderedHeroSeat.querySelector('.twentyone-controls')?.remove();
      renderedHeroHand.after(renderedControls);
    }

    players.forEach((player) =>
      previousTwentyOneHandCounts.set(
        player.uid,
        game.hands?.[player.uid]?.length || 0
      )
    );
    if (!canPatchWithoutChat) {
      stableSeats.forEach((oldSeat, playerUid) => {
        const newSeat = Array.from(
          $('gamesRoot')?.querySelectorAll(
            '.twentyone-seat-card[data-player-uid]'
          ) || []
        ).find((element) => element.dataset.playerUid === playerUid);
        if (newSeat && oldSeat.dataset.renderKey === newSeat.dataset.renderKey)
          newSeat.replaceWith(oldSeat);
      });
      const newChat = $('gamesRoot')?.querySelector('.g-arena-chat');
      if (stableChat?.dataset.roomId === String(room.id) && newChat)
        newChat.replaceWith(stableChat);
    }

    function syncTwentyOneCardShoeOffsets() {
      const shoeEl = document.querySelector('.twentyone-card-shoe');
      if (!shoeEl) return;
      const shoeRect = shoeEl.getBoundingClientRect();
      document
        .querySelectorAll('.twentyone-card.deal-anim')
        .forEach((cardEl) => {
          const cardRect = cardEl.getBoundingClientRect();
          const offsetX =
            shoeRect.left +
            shoeRect.width / 2 -
            (cardRect.left + cardRect.width / 2);
          const offsetY =
            shoeRect.top +
            shoeRect.height / 2 -
            (cardRect.top + cardRect.height / 2);
          cardEl.style.setProperty('--shoe-offset-x', `${offsetX}px`);
          cardEl.style.setProperty('--shoe-offset-y', `${offsetY}px`);
          cardEl.classList.add('deal-ready');
        });
    }

    scheduleTwentyOneAutoStart(room, uid, dealerRevealDone);
    setTimeout(() => {
      syncTwentyOneCardShoeOffsets();
      if (!stableChat || stableChat.dataset.roomId !== String(room.id)) {
        renderChatMessages();
      }
      restoreGameChatState(chatState);
      startGameClock();
    }, 0);
  }

  async function renderRoom(room) {
    const requestId = ++roomRenderRequestId;
    const chatStateBeforeAuth = captureGameChatState();
    const uid = await myUid();
    currentGameUid = uid;
    if (requestId !== roomRenderRequestId) return;
    const stableArenaChat = $('gamesRoot')?.querySelector('.g-arena-chat');
    document.body.classList.toggle(
      'twentyone-game-active',
      room.type === 'twentyone'
    );
    document.body.classList.toggle(
      'standard-game-active',
      room.type !== 'twentyone'
    );
    syncTwentyOneViewport();
    if (room.players?.[uid] && !canPlayGame(room.type)) {
      $('gamesRoot').innerHTML =
        `<div class="game-empty">🔒 Bạn chưa được Super Admin cấp quyền chơi trò này.</div>`;
      return;
    }
    const players = roomPlayers(room),
      me = room.players?.[uid],
      spectator = room.spectators?.[uid],
      host = room.hostUid === uid;
    if (room.type === 'twentyone') return renderTwentyOneRoom(room, uid);
    if (room.type === 'noitu') return window.NoiTuGame?.render(room, $('gamesRoot'), uid);
    if (room.type === 'vuatiengviet') return window.VuaTiengViet?.renderPvp(room, $('gamesRoot'), uid);
    const isSpectator = !me && !!spectator;
    const spectators = Object.values(room.spectators || {});
    const isFinished = room.status === 'finished';

    // Play victory / defeat sound and confetti burst on finish
    if (isFinished && me && !lastStatusFinished) {
      lastStatusFinished = true;
      const isWinner = room.game?.winnerUid === uid;
      if (room.game?.draw) {
        // Draw
      } else if (isWinner) {
        SoundFX.playVictory();
        triggerConfetti();
      } else {
        SoundFX.playDefeat();
      }
    }

    const p1 = players.find((x) => x.seat === 1);
    const p2 = players.find((x) => x.seat === 2);
    const opponent = isSpectator ? p1 : me?.seat === 1 ? p2 : p1;
    const myPlayer = isSpectator ? p2 : me?.seat === 1 ? p1 : p2;

    const isMyTurn = room.game?.turn === me?.seat && room.status === 'playing';
    const isOpponentTurn =
      room.game?.turn === opponent?.seat && room.status === 'playing';

    const statusText =
      room.status === 'waiting'
        ? `⏳ Đang chờ đối thủ vào phòng...`
        : room.status === 'placing'
          ? `⚓ Hai bên đang bí mật bố trí hạm đội…`
          : room.status === 'paused'
            ? `⏸ Ván đấu đang tạm dừng theo thỏa thuận hai bên`
            : isFinished
              ? room.game?.draw
                ? '🤝 Ván đấu hòa!'
                : `🏆 ${esc(room.players?.[room.game?.winnerUid]?.name || 'Người chơi')} chiến thắng!`
              : room.type === 'battleship' && room.game?.lastMove
                ? `${room.game.lastMove.sunkLength ? `🔥 ĐÃ ĐÁNH CHÌM TÀU ${room.game.lastMove.sunkLength} Ô!` : room.game.lastMove.hit ? '💥 BẮN TRÚNG TÀU!' : '🌊 Bắn trượt.'} • ${isMyTurn ? 'Đến lượt BẠN khai hỏa!' : 'Đợi đối thủ khai hỏa…'}`
                : isSpectator
                  ? `👁 Bạn đang theo dõi trực tiếp${room.game?.check ? ' • ⚠️ CHIẾU TƯỚNG!' : ''}`
                  : `${room.game?.lastMoveAuto ? '🤖 Hệ thống vừa tự đánh do hết giờ • ' : ''}${isMyTurn ? '👉 Đến lượt BẠN đi!' : '⏳ Đợi đối thủ suy nghĩ...'}${room.game?.check ? ' • ⚠️ CHIẾU TƯỚNG!' : ''}`;
    const rematchMine = !!room.rematch?.[uid];
    const rematchOther =
      me && Object.keys(room.rematch || {}).some((id) => id !== uid);
    const drawFromOther = me && room.drawOfferUid && room.drawOfferUid !== uid;
    const pauseMine = me && room.pauseRequest?.requestedBy === uid;
    const pauseFromOther =
      me &&
      room.pauseRequest?.requestedBy &&
      room.pauseRequest.requestedBy !== uid;
    const resumeMine = !!room.resumeApprovals?.[uid];
    const resumeOther =
      me && Object.keys(room.resumeApprovals || {}).some((id) => id !== uid);

    const arenaClass =
      room.type === 'caro'
        ? 'caro-arena'
        : room.type === 'xiangqi'
          ? 'xiangqi-arena'
          : 'battleship-arena';

    $('gamesRoot').innerHTML = `
      <div class="games-shell g-arena-container ${arenaClass} status-${esc(room.status)} ${twentyOneChatOpen ? 'chat-open' : ''}">
        <!-- ARENA TOP BAR -->
        <div class="g-arena-top-bar">
          <div class="g-arena-title">
            <span>${room.type === 'caro' ? '⭕ Caro 15×15' : room.type === 'battleship' ? '🚢 Hải Chiến 12×12' : '帥 Cờ Tướng Online'}</span>
            <span class="g-arena-code-pill">MÃ: ${esc(room.code)}</span>
            <span class="g-arena-stake">Ⓥ CƯỢC ${Number(room.stake) || 0}</span>
          </div>
          <div class="g-arena-actions">
            <button class="sound-toggle-btn" id="soundToggleBtn" onclick="toggleGameSound()">${isMuted ? '🔇 Tắt âm' : '🔊 Âm thanh'}</button>
            <button class="btn" style="border-radius:10px;font-weight:700;padding:5px 12px" onclick="copyGameCode('${esc(room.code)}')">📋 Chép mã</button>
            <button class="twentyone-chat-toggle" type="button" onclick="toggleTwentyOneChat()" aria-label="Mở chat ván đấu">
              💬 Chat <span id="twentyOneChatBadge" ${twentyOneUnreadChats ? '' : 'hidden'}>${twentyOneUnreadChats > 99 ? '99+' : twentyOneUnreadChats}</span>
            </button>
            <span class="g-arena-code-pill">👁 ${spectators.length}/5</span>
            <button class="btn btn-red" style="border-radius:10px;font-weight:700;padding:5px 12px" onclick="leaveGameRoom()">🚪 Rời phòng</button>
          </div>
        </div>

        <!-- ARENA STATUS & QUICK ACTIONS STRIP -->
        <div class="g-arena-status-strip">
          ${gameClockHtml(room)}
          <div class="g-match-status-text">${statusText}</div>
          <div class="g-arena-quick-actions">
            ${isFinished && me ? `<button class="btn btn-primary" onclick="rematchGameRoom()" ${rematchMine ? 'disabled' : ''}>${rematchMine ? '✓ ĐÃ SẴN SÀNG' : rematchOther ? '🔥 CHƠI LẠI' : '↻ CHƠI LẠI VÁN MỚI'}</button>` : ''}
            ${room.status === 'playing' && me ? `${pauseFromOther ? `<button class="btn btn-primary" onclick="requestGamePause()">⏸ Tạm dừng</button><button class="btn" onclick="declineGamePause()">Tiếp tục</button>` : `<button class="btn" onclick="requestGamePause()" ${pauseMine ? 'disabled' : ''}>${pauseMine ? '⏳ Đợi đồng ý' : '⏸ Tạm dừng'}</button>`}` : ''}
            ${room.status === 'paused' && me ? `<button class="btn btn-primary" onclick="resumePausedGame()" ${resumeMine ? 'disabled' : ''}>${resumeMine ? '✓ ĐÃ SẴN SÀNG' : resumeOther ? '▶ TIẾP TỤC' : '▶ TIẾP TỤC VÁN ĐẤU'}</button>` : ''}
            ${room.type === 'xiangqi' && room.status === 'playing' && me ? `<button class="btn" onclick="offerGameDraw()" ${room.drawOfferUid === uid ? 'disabled' : ''}>${drawFromOther ? '🤝 Đồng ý hòa' : room.drawOfferUid === uid ? '⏳ Đợi đồng ý' : '🤝 Xin hòa'}</button>${drawFromOther ? `<button class="btn" onclick="declineGameDraw()">Tiếp tục</button>` : ''}<button class="btn btn-red" onclick="resignGame()">🏳 Đầu hàng</button>` : ''}
            ${room.type === 'battleship' && room.status === 'playing' && me ? `<button class="btn btn-red" onclick="resignGame()">🏳 Đầu hàng</button>` : ''}
          </div>
        </div>

        <!-- FULL MAXIMIZED ARENA GRID -->
        <div class="g-arena-grid">
          <div class="g-arena-main">
            <!-- TOP OPPONENT CARD -->
            <div class="g-player-card ${isOpponentTurn ? 'turn' : ''}">
              <div class="g-player-info">
                ${avatarHtml(opponent)}
                <div class="g-player-name">
                  <strong>${opponent ? esc(opponent.name) : 'Đang chờ đối thủ...'}</strong>
                  <small>${opponent ? (isOpponentTurn ? '👉 Đang suy nghĩ nước đi...' : '⏳ Chờ lượt') : 'Mời đồng nghiệp vào chơi'}</small>
                  ${opponent ? playerBalanceHtml(opponent) : ''}
                </div>
              </div>
              <div class="g-player-symbol-badge ${room.type === 'caro' ? (opponent?.seat === 1 ? 'red' : 'black') : opponent?.seat === 1 ? 'red' : 'black'}">
                ${room.type === 'caro' ? (opponent?.seat === 1 ? 'Quân X' : 'Quân O') : room.type === 'battleship' ? '🚢 Hạm đội đối phương' : room.type === 'noitu' ? '👤 Đối thủ' : opponent?.seat === 1 ? 'Quân Đỏ 🔴' : 'Quân Đen ⬛'}
              </div>
            </div>

            <!-- BOARD CONTAINER -->
            <div class="g-board-stage">
              ${room.status === 'waiting' ? `<div class="game-empty" style="width:100%;max-width:440px;padding:36px 20px">${players.length < 2 ? 'Gửi mã phòng <strong>' + esc(room.code) + '</strong> cho đồng nghiệp để vào chơi.' : host ? '<button class="btn btn-primary" style="padding:12px 28px;font-size:15px;font-weight:900;border-radius:12px" onclick="startGameRoom()">▶ BẮT ĐẦU VÁN ĐẤU</button>' : 'Đợi chủ phòng bấm Bắt đầu…'}</div>` : renderBoard(room, me)}
            </div>

            <!-- BOTTOM YOU CARD -->
            <div class="g-player-card ${isMyTurn ? 'turn' : ''}">
              <div class="g-player-info">
                ${avatarHtml(myPlayer)}
                <div class="g-player-name">
                  <strong>${myPlayer ? esc(myPlayer.name) : 'Người chơi'}${isSpectator ? '' : ' (BẠN)'}</strong>
                  <small>${isSpectator ? '👁 Bạn đang theo dõi' : isMyTurn ? '👉 ĐẾN LƯỢT BẠN ĐI!' : '⏳ Đợi đối thủ đi'}</small>
                  ${myPlayer ? playerBalanceHtml(myPlayer) : ''}
                </div>
              </div>
              <div class="g-player-symbol-badge ${room.type === 'caro' ? (myPlayer?.seat === 1 ? 'red' : 'black') : myPlayer?.seat === 1 ? 'red' : 'black'}">
                ${room.type === 'caro' ? (myPlayer?.seat === 1 ? 'Quân X (Đi trước)' : 'Quân O') : room.type === 'battleship' ? '⚓ Hạm đội của bạn' : room.type === 'noitu' ? '👤 Bạn' : myPlayer?.seat === 1 ? 'Quân Đỏ 🔴 (Đi trước)' : 'Quân Đen ⬛'}
              </div>
            </div>
          </div>
        </div>

        <!-- SLIDE-OUT CHAT DRAWER -->
        <button class="twentyone-chat-backdrop" type="button" onclick="toggleTwentyOneChat(false)" aria-label="Đóng chat"></button>
        <aside class="g-arena-chat twentyone-chat-drawer ${twentyOneChatOpen ? 'is-open' : ''}" data-room-id="${esc(room.id)}">
          <div class="g-arena-chat-head">
            <span>💬 CHAT VÁN ĐẤU</span>
            <span class="twentyone-chat-head-actions">
              <small style="color:var(--g-green)">🟢 Trực tiếp</small>
              <button type="button" onclick="toggleTwentyOneChat(false)" aria-label="Đóng chat">✕</button>
            </span>
          </div>
          <div id="gameChatMessages" class="g-arena-chat-messages">
            ${chatMessagesHtml()}
          </div>
          <div class="g-arena-chat-compose">
            <input id="gameChatInput" maxlength="240" value="${esc(gameChatDraft)}" placeholder="Nhập lời nhắn gửi đối thủ..." oninput="gameChatDraftChanged(this.value)" onkeydown="if(event.key==='Enter'&&!event.isComposing){event.preventDefault();sendGameChat()}">
            <button class="btn btn-primary" style="border-radius:8px;font-weight:800;padding:5px 12px" onclick="sendGameChat()">Gửi</button>
          </div>
        </aside>
      </div>
      ${isFinished && me && !gameResultHidden ? renderVictoryOverlay(room, uid) : ''}`;

    const newArenaChat = $('gamesRoot')?.querySelector('.g-arena-chat');
    if (stableArenaChat?.dataset.roomId === String(room.id) && newArenaChat) {
      newArenaChat.replaceWith(stableArenaChat);
    }
    setTimeout(() => {
      if (
        !stableArenaChat ||
        stableArenaChat.dataset.roomId !== String(room.id)
      ) {
        renderChatMessages();
      }
      restoreGameChatState(chatStateBeforeAuth);
      startGameClock();
      requestAnimationFrame(fitStandardGameBoard);
    }, 0);
  }

  function renderVictoryOverlay(room, meUid) {
    const isWinner = room.game?.winnerUid === meUid;
    const winnerName =
      room.players?.[room.game?.winnerUid]?.name || 'Người chơi';
    const isDraw = room.game?.draw;
    const rematchMine = !!room.rematch?.[meUid];
    const rematchOther = Object.keys(room.rematch || {}).some(
      (id) => id !== meUid
    );

    const icon = isDraw ? '🤝' : isWinner ? '🏆' : '💔';
    const title = isDraw
      ? 'VÁN ĐẤU HÒA!'
      : isWinner
        ? 'VICTORY - CHIẾN THẮNG!'
        : 'THUA TRẬN!';
    const stake = Number(room.stake) || 0;
    const sub = isDraw
      ? 'Hai cơ thủ thi đấu ngang tài ngang sức! VisCoin được giữ nguyên.'
      : isWinner
        ? `Chúc mừng! Bạn nhận <strong>+${stake} VisCoin</strong> từ đối thủ.`
        : `Rất tiếc! <strong>${esc(winnerName)}</strong> thắng và bạn mất <strong>${stake} VisCoin</strong>. Phục thù ngay!`;

    return `
      <div class="game-result-modal-bg">
        <div class="game-result-card ${isWinner ? 'win' : 'loss'}">
          <div class="game-result-icon">${icon}</div>
          <div class="game-result-title">${title}</div>
          <div class="game-result-sub">${sub}</div>
          <div class="game-result-actions">
            ${room.type === 'battleship' ? `<button class="btn" style="border-radius:10px" onclick="hideGameResult()">🗺 Xem đội hình hai bên</button>` : ''}
            <button class="btn" style="border-radius:10px" onclick="leaveGameRoom()">🚪 Về sảnh game</button>
            <button class="btn btn-primary" style="border-radius:10px;font-weight:800" onclick="rematchGameRoom()" ${rematchMine ? 'disabled' : ''}>${rematchMine ? '✓ Đã sẵn sàng – đợi đối thủ' : rematchOther ? '🔥 Đối thủ đã bấm – chơi lại' : '↻ Chơi lại ván mới'}</button>
          </div>
        </div>
      </div>
    `;
  }

  window.hideGameResult = function () {
    gameResultHidden = true;
    document.querySelector('.game-result-modal-bg')?.remove();
  };

  function renderVectorShip(length, horizontal) {
    const isH = horizontal;
    const w = isH ? length * 32 : 32;
    const h = isH ? 32 : length * 32;
    let shipBody = '';
    if (length === 5) {
      shipBody = `
        <rect x="2" y="2" width="${w - 4}" height="${h - 4}" rx="8" fill="url(#hull5)" stroke="#38bdf8" stroke-width="1.5"/>
        <line x1="${isH ? 8 : 16}" y1="${isH ? 16 : 8}" x2="${isH ? w - 12 : 16}" y2="${isH ? 16 : h - 12}" stroke="#fbbf24" stroke-width="1.5" stroke-dasharray="4 3"/>
        <rect x="${isH ? w - 28 : 6}" y="${isH ? 6 : h - 28}" width="16" height="12" rx="3" fill="#0284c7" stroke="#e0f2fe"/>
        <circle cx="${isH ? w - 20 : 14}" cy="${isH ? 12 : h - 22}" r="3" fill="#ef4444"/>
      `;
    } else if (length === 4) {
      shipBody = `
        <rect x="2" y="2" width="${w - 4}" height="${h - 4}" rx="9" fill="url(#hull4)" stroke="#60a5fa" stroke-width="1.5"/>
        <circle cx="${isH ? 16 : 16}" cy="${isH ? 16 : 16}" r="5" fill="#1e40af" stroke="#93c5fd"/>
        <circle cx="${isH ? w - 16 : 16}" cy="${isH ? 16 : h - 16}" r="5" fill="#1e40af" stroke="#93c5fd"/>
        <rect x="${isH ? w / 2 - 9 : 7}" y="${isH ? 7 : h / 2 - 9}" width="${isH ? 18 : 18}" height="${isH ? 18 : 18}" rx="4" fill="#1d4ed8" stroke="#93c5fd"/>
      `;
    } else if (length === 3) {
      shipBody = `
        <rect x="2" y="2" width="${w - 4}" height="${h - 4}" rx="7" fill="url(#hull3)" stroke="#38bdf8" stroke-width="1.5"/>
        <circle cx="${isH ? 14 : 16}" cy="${isH ? 16 : 14}" r="4" fill="#0284c7"/>
        <rect x="${isH ? w / 2 - 6 : 7}" y="${isH ? 7 : h / 2 - 6}" width="${isH ? 12 : 18}" height="${isH ? 18 : 12}" rx="3" fill="#0369a1"/>
      `;
    } else {
      shipBody = `
        <rect x="2" y="2" width="${w - 4}" height="${h - 4}" rx="10" fill="url(#hull2)" stroke="#34d399" stroke-width="1.5"/>
        <ellipse cx="${w / 2}" cy="${h / 2}" rx="${isH ? 9 : 5}" ry="${isH ? 5 : 9}" fill="#047857" stroke="#6ee7b7"/>
        <circle cx="${w / 2}" cy="${h / 2}" r="3" fill="#a7f3d0"/>
      `;
    }
    return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" class="ship-vector-svg">
      <defs>
        <linearGradient id="hull5" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#334155"/><stop offset="100%" stop-color="#0f172a"/></linearGradient>
        <linearGradient id="hull4" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#1e3a8a"/><stop offset="100%" stop-color="#0f172a"/></linearGradient>
        <linearGradient id="hull3" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#0369a1"/><stop offset="100%" stop-color="#082f49"/></linearGradient>
        <linearGradient id="hull2" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#065f46"/><stop offset="100%" stop-color="#022c22"/></linearGradient>
      </defs>
      ${shipBody}
    </svg>`;
  }

  function battleShipAt(fleet, index) {
    return (fleet || []).find((ship) =>
      (ship.cells || []).map(Number).includes(index)
    );
  }

  function battleGrid(room, me, target) {
    const uid = me?.uid,
      opponentUid = Object.keys(room.players || {}).find((id) => id !== uid);
    const shots = target
      ? room.game?.shots?.[uid] || {}
      : room.game?.shots?.[opponentUid] || {};
    const opponentFleet = room.game?.fleets?.[opponentUid] || [];
    const revealedFleet = opponentFleet.filter((ship) =>
      (ship.cells || []).every((cell) => shots[cell] === 'hit')
    );
    const fleet = target
      ? room.status === 'finished'
        ? opponentFleet
        : revealedFleet
      : room.status === 'placing'
        ? room.game?.ready?.[uid]
          ? room.game?.fleets?.[uid] || []
          : battleDraft
        : room.game?.fleets?.[uid] || [];
    const reefs = new Set((room.game?.reefs || []).map(Number));

    const shipsOverlay = (fleet || [])
      .map((ship) => {
        const first = Math.min(...ship.cells.map(Number)),
          row = Math.floor(first / 12),
          col = first % 12;
        const horizontal =
          ship.cells.length > 1 &&
          Math.floor(ship.cells[0] / 12) === Math.floor(ship.cells[1] / 12);
        return `<div class="battle-ship-slot ${horizontal ? 'horizontal' : 'vertical'}" style="--r:${row};--c:${col};--len:${ship.length}" onclick="pickPlacedShip(${ship.length})">${renderVectorShip(ship.length, horizontal)}</div>`;
      })
      .join('');

    const lastMove = room.game?.lastMove;

    const cells = Array.from({ length: 144 }, (_, index) => {
      const result = shots[index],
        reef = reefs.has(index),
        occupied = !!battleShipAt(fleet, index);
      const clickable =
        target &&
        room.status === 'playing' &&
        room.game?.turn === me?.seat &&
        result === undefined &&
        !reef;

      // Detect if this cell is the LAST SHOT (Highlight clearly with beacon)
      const isLastShot =
        lastMove &&
        Number(lastMove.index) === index &&
        (target ? lastMove.uid === uid : lastMove.uid !== uid);

      return `<button class="battle-cell ${reef ? 'reef' : ''} ${occupied ? 'occupied' : ''} ${result || ''} ${isLastShot ? 'last-shot' : ''}" onclick="${clickable ? `gameCell(${index})` : room.status === 'placing' ? `placeBattleShip(${index})` : ''}" title="Ô ${String.fromCharCode(65 + Math.floor(index / 12))}${(index % 12) + 1}">${reef ? '🪨' : result === 'hit' ? '💥' : result === 'miss' ? '•' : ''}</button>`;
    }).join('');

    return `<div class="battle-grid-wrap"><div class="battle-grid">${cells}</div>${shipsOverlay}</div>`;
  }

  function battleSpectatorGrid(room, shooterUid, defenderUid) {
    const shots = room.game?.shots?.[shooterUid] || {};
    const fullFleet = room.game?.fleets?.[defenderUid] || [];
    const visibleFleet =
      room.status === 'finished'
        ? fullFleet
        : fullFleet.filter((ship) =>
            (ship.cells || []).every((cell) => shots[cell] === 'hit')
          );
    const reefs = new Set((room.game?.reefs || []).map(Number));
    const lastMove = room.game?.lastMove;

    const shipsOverlay = visibleFleet
      .map((ship) => {
        const first = Math.min(...ship.cells.map(Number));
        const row = Math.floor(first / 12),
          col = first % 12;
        const horizontal =
          ship.cells.length > 1 &&
          Math.floor(ship.cells[0] / 12) === Math.floor(ship.cells[1] / 12);
        return `<div class="battle-ship-slot ${horizontal ? 'horizontal' : 'vertical'}" style="--r:${row};--c:${col};--len:${ship.length}">${renderVectorShip(ship.length, horizontal)}</div>`;
      })
      .join('');

    const cells = Array.from({ length: 144 }, (_, index) => {
      const result = shots[index],
        reef = reefs.has(index);
      const occupied = !!battleShipAt(visibleFleet, index);
      const isLastShot =
        lastMove &&
        lastMove.uid === shooterUid &&
        Number(lastMove.index) === index;
      return `<div class="battle-cell ${reef ? 'reef' : ''} ${occupied ? 'occupied' : ''} ${result || ''} ${isLastShot ? 'last-shot' : ''}" title="Ô ${String.fromCharCode(65 + Math.floor(index / 12))}${(index % 12) + 1}">${reef ? '🪨' : result === 'hit' ? '💥' : result === 'miss' ? '•' : ''}</div>`;
    }).join('');

    const results = Object.values(shots);
    const hits = results.filter((value) => value === 'hit').length;
    const misses = results.filter((value) => value === 'miss').length;
    return `<div class="battle-spectator-score"><span>💥 ${hits} trúng</span><span>🌊 ${misses} trượt</span></div>
      <div class="battle-grid-wrap"><div class="battle-grid">${cells}</div>${shipsOverlay}</div>`;
  }

  function renderBattleBoard(room, me) {
    if (!me) {
      const entries = Object.entries(room.players || {}).sort(
        ([, a], [, b]) => a.seat - b.seat
      );
      const [first, second] = entries;
      if (!first || !second || room.status === 'placing') {
        return `<div class="game-empty">👁 Khán giả đang theo dõi trận Hải Chiến.<br><small>Hai bên đang bí mật bố trí hạm đội, bảng chiến đấu sẽ hiện khi trận bắt đầu.</small></div>`;
      }
      const [uid1, player1] = first,
        [uid2, player2] = second;
      const revealNote =
        room.status === 'finished'
          ? `<div class="battle-reveal-note">🔓 Ván đấu đã kết thúc — toàn bộ vị trí hạm đội hai bên đã được mở.</div>`
          : `<div class="battle-reveal-note">👁 Chế độ khán giả — xem trực tiếp các phát bắn; tàu chưa bị đánh chìm vẫn được giữ bí mật.</div>`;
      return `<div class="battle-fight-wrap battle-spectator-view">${revealNote}<div class="battle-dual">
        <div><h4>🎯 ${esc(player1.name)} đang bắn ${esc(player2.name)}</h4>${battleSpectatorGrid(room, uid1, uid2)}</div>
        <div><h4>🎯 ${esc(player2.name)} đang bắn ${esc(player1.name)}</h4>${battleSpectatorGrid(room, uid2, uid1)}</div>
      </div></div>`;
    }
    if (room.status === 'placing') {
      if (room.game?.ready?.[me.uid])
        return `<div class="battle-placement"><div class="battle-tools"><strong>✅ ĐÃ KHÓA HẠM ĐỘI</strong><div class="game-empty">Đang chờ đối thủ hoàn tất bố trí…</div><small>Vị trí tàu của bạn đã được lưu an toàn và không thể thay đổi trong ván này.</small></div>${battleGrid(room, me, false)}</div>`;
      const placed = new Set(battleDraft.map((s) => Number(s.length)));
      return `<div class="battle-placement">
        <div class="battle-tools">
          <strong>⚓ BỐ TRÍ HẠM ĐỘI BÍ MẬT</strong>
          <div class="battle-fleet-picker">${[2, 3, 4, 5].map((len) => `<button class="${battleShipLength === len ? 'active' : ''} ${placed.has(len) ? 'done' : ''}" onclick="selectBattleShip(${len})">${renderVectorShip(len, false)} Tàu ${len} ô ${placed.has(len) ? '✓' : ''}</button>`).join('')}</div>
          <div class="games-actions"><button class="btn" onclick="rotateBattleShip()">↻ Hướng: ${battleHorizontal ? 'Ngang' : 'Dọc'}</button><button class="btn" onclick="randomBattleFleet()">🎲 Xếp ngẫu nhiên</button><button class="btn" onclick="resetBattleFleet()">🗑 Xếp lại</button><button class="btn btn-primary" onclick="confirmBattleFleet()" ${battleDraft.length === 4 ? '' : 'disabled'}>✓ SẴN SÀNG</button></div>
          <small>Bấm vào con tàu để chọn hoặc bấm vào tàu đã đặt trên bàn cờ để bốc tàu di chuyển lại.</small>
        </div>
        ${battleGrid(room, me, false)}
      </div>`;
    }
    const revealNote =
      room.status === 'finished'
        ? `<div class="battle-reveal-note">🔓 Ván đấu đã kết thúc — toàn bộ vị trí hạm đội hai bên đã được mở.</div>`
        : '';
    return `<div class="battle-fight-wrap">${revealNote}<div class="battle-dual">
      <div><h4>🛡 VÙNG BIỂN CỦA BẠN</h4>${battleGrid(room, me, false)}</div>
      <div><h4>🎯 VÙNG BIỂN ĐỐI PHƯƠNG</h4>${battleGrid(room, me, true)}</div>
    </div></div>`;
  }

  function renderBoard(room, me) {
    if (room.type === 'battleship') return renderBattleBoard(room, me);
    if (room.type === 'caro') {
      return `<div class="caro-board">${room.game.board
        .split('')
        .map(
          (v, i) =>
            `<button class="caro-cell ${v === '2' ? 'p2' : ''} ${room.game.lastMove === i ? 'last' : ''}" onclick="gameCell(${i})">${v === '1' ? '×' : v === '2' ? '○' : ''}</button>`
        )
        .join('')}</div>`;
    }
    const last = room.game.lastMove || {};
    const chars = room.game.board.split('');
    const isMyTurn = room.game?.turn === me?.seat && room.status === 'playing';
    // Người chơi quân Đen nhìn bàn xoay 180°, để quân của mình luôn ở phía dưới.
    const displayIndices =
      me?.seat === 2
        ? Array.from({ length: 90 }, (_, displayIndex) => 89 - displayIndex)
        : Array.from({ length: 90 }, (_, displayIndex) => displayIndex);
    const cellsHtml = displayIndices
      .map((i) => {
        const p = chars[i];
        const isSelected = selectedXq === i;
        const isLast = last.from === i || last.to === i;
        let isValidMove = false;
        if (selectedXq !== null && isMyTurn && window.GameDB?.legalXiangqi) {
          isValidMove = window.GameDB.legalXiangqi(
            chars,
            selectedXq,
            i,
            me?.seat || 1
          );
        }
        return `<button class="xiangqi-cell ${isSelected ? 'selected' : ''} ${isLast ? 'last' : ''} ${isValidMove ? 'valid-move' : ''}" onclick="gameCell(${i})">${p !== '.' ? `<span class="xiangqi-piece ${p === p.toLowerCase() ? 'black' : ''}">${pieceNames[p]}</span>` : ''}</button>`;
      })
      .join('');

    return `<div class="xiangqi-board-wrapper">
      <div class="xiangqi-board">
        <div class="xiangqi-line-layer">
          <div class="xiangqi-river-gap"><span>楚 河</span><span>漢 界</span></div>
          <div class="xiangqi-palace top"></div>
          <div class="xiangqi-palace bottom"></div>
        </div>
        <div class="xiangqi-nodes">${cellsHtml}</div>
      </div>
    </div>`;
  }

  window.selectBattleShip = (len) => {
    battleShipLength = Number(len);
    renderRoom(currentRoom);
  };
  window.rotateBattleShip = () => {
    battleHorizontal = !battleHorizontal;
    renderRoom(currentRoom);
  };
  window.resetBattleFleet = () => {
    battleDraft = [];
    renderRoom(currentRoom);
  };
  window.pickPlacedShip = (len) => {
    if (!currentRoom || currentRoom.status !== 'placing') return;
    const ship = battleDraft.find((s) => Number(s.length) === Number(len));
    if (ship) {
      battleShipLength = Number(ship.length);
      battleDraft = battleDraft.filter((s) => s !== ship);
      renderRoom(currentRoom);
    }
  };
  window.placeBattleShip = (index) => {
    if (!currentRoom || currentRoom.status !== 'placing') return;
    // Check if player clicked an existing placed ship cell to pick it back up!
    const clickedShip = battleShipAt(battleDraft, index);
    if (clickedShip) {
      battleShipLength = Number(clickedShip.length);
      battleDraft = battleDraft.filter((s) => s !== clickedShip);
      renderRoom(currentRoom);
      return;
    }
    const previous = battleDraft.find(
      (s) => Number(s.length) === battleShipLength
    );
    const draftWithout = battleDraft.filter(
      (s) => Number(s.length) !== battleShipLength
    );
    const row = Math.floor(index / 12),
      col = index % 12;
    const cells = Array.from(
      { length: battleShipLength },
      (_, n) => index + (battleHorizontal ? n : n * 12)
    );
    const invalid =
      (battleHorizontal && col + battleShipLength > 12) ||
      (!battleHorizontal && row + battleShipLength > 12);
    const occupied = new Set(draftWithout.flatMap((s) => s.cells)),
      reefs = new Set((currentRoom.game?.reefs || []).map(Number));
    if (invalid || cells.some((c) => occupied.has(c) || reefs.has(c))) {
      if (previous && !battleDraft.includes(previous))
        battleDraft.push(previous);
      showToast?.(
        'Vị trí này bị vướng tàu khác, đá ngầm hoặc vượt khỏi bản đồ.',
        'warn'
      );
      renderRoom(currentRoom);
      return;
    }
    battleDraft = [...draftWithout, { length: battleShipLength, cells }];
    const next = [5, 4, 3, 2].find(
      (len) => !battleDraft.some((s) => s.length === len)
    );
    if (next) battleShipLength = next;
    renderRoom(currentRoom);
  };
  window.randomBattleFleet = () => {
    if (!currentRoom) return;
    const reefs = new Set((currentRoom.game?.reefs || []).map(Number));
    battleDraft = [];
    for (const length of [5, 4, 3, 2]) {
      let placed = false;
      for (let tries = 0; tries < 500 && !placed; tries++) {
        const horizontal = Math.random() > 0.5,
          row = Math.floor(Math.random() * 12),
          col = Math.floor(Math.random() * 12);
        if (
          (horizontal && col + length > 12) ||
          (!horizontal && row + length > 12)
        )
          continue;
        const start = row * 12 + col,
          cells = Array.from(
            { length },
            (_, n) => start + (horizontal ? n : n * 12)
          );
        const occupied = new Set(battleDraft.flatMap((s) => s.cells));
        if (cells.some((c) => reefs.has(c) || occupied.has(c))) continue;
        battleDraft.push({ length, cells });
        placed = true;
      }
    }
    renderRoom(currentRoom);
  };
  window.confirmBattleFleet = async () => {
    if (battleDraft.length !== 4) return;
    const ok =
      typeof dlgConfirm === 'function'
        ? await dlgConfirm(
            'Khóa vị trí 4 tàu và sẵn sàng chiến đấu? Sau khi xác nhận bạn không thể xếp lại.',
            { title: '⚓ Xác nhận hạm đội', okLabel: 'Khóa đội hình' }
          )
        : confirm('Khóa đội hình và sẵn sàng?');
    if (!ok) return;
    try {
      await GameDB.placeBattleFleet(activeRoomId, battleDraft);
      showToast?.('Đã khóa đội hình. Đang chờ đối thủ…', 'success');
    } catch (error) {
      notifyError(error);
    }
  };

  window.gameCell = async (index) => {
    if (!currentRoom || currentRoom.status !== 'playing') return;
    try {
      if (currentRoom.type === 'battleship') {
        await GameDB.move(activeRoomId, index);
      } else if (currentRoom.type === 'caro') {
        await GameDB.move(activeRoomId, index);
      } else {
        const board = currentRoom.game.board.split('');
        const uid = await myUid();
        const seat = currentRoom.players?.[uid]?.seat;
        if (currentRoom.game?.turn !== seat) {
          showToast?.('Chưa tới lượt của bạn.', 'warn');
          return;
        }
        const piece = board[index];
        const isOwnPiece =
          piece !== '.' &&
          ((seat === 1 && piece === piece.toUpperCase()) ||
            (seat === 2 && piece === piece.toLowerCase()));
        if (selectedXq === null) {
          if (!isOwnPiece) return;
          selectedXq = index;
          renderRoom(currentRoom);
          return;
        }
        if (selectedXq === index) {
          selectedXq = null;
          renderRoom(currentRoom);
          return;
        }
        if (isOwnPiece) {
          selectedXq = index;
          renderRoom(currentRoom);
          return;
        }
        const from = selectedXq;
        if (
          !window.GameDB?.legalXiangqi?.(board, from, index, seat)
        ) {
          showToast?.('Ô này không phải nước đi hợp lệ.', 'warn');
          return;
        }
        selectedXq = null;
        await GameDB.move(activeRoomId, from, index);
      }
    } catch (err) {
      selectedXq = null;
      notifyError(err);
    }
  };

  window.startGameRoom = () =>
    GameDB.startRoom(activeRoomId).catch(notifyError);
  window.rematchGameRoom = () =>
    GameDB.rematch(activeRoomId).catch(notifyError);
  window.requestGamePause = async () => {
    const accepting =
      currentRoom?.pauseRequest?.requestedBy &&
      currentRoom.pauseRequest.requestedBy !== (await myUid());
    const text = accepting
      ? 'Đồng ý tạm dừng ván đấu?'
      : 'Gửi yêu cầu tạm dừng cho đối thủ?';
    const ok =
      typeof dlgConfirm === 'function' ? await dlgConfirm(text) : confirm(text);
    if (ok) GameDB.requestPause(activeRoomId).catch(notifyError);
  };
  window.declineGamePause = () =>
    GameDB.declinePause(activeRoomId).catch(notifyError);
  window.resumePausedGame = () =>
    GameDB.resumeGame(activeRoomId).catch(notifyError);
  window.offerGameDraw = async () => {
    const text =
      currentRoom?.drawOfferUid && currentRoom.drawOfferUid !== (await myUid())
        ? 'Đồng ý hòa ván cờ này?'
        : 'Gửi đề nghị hòa cho đối thủ?';
    const ok =
      typeof dlgConfirm === 'function' ? await dlgConfirm(text) : confirm(text);
    if (ok) GameDB.offerDraw(activeRoomId).catch(notifyError);
  };
  window.declineGameDraw = () =>
    GameDB.declineDraw(activeRoomId).catch(notifyError);
  window.resignGame = async () => {
    const ok =
      typeof dlgConfirmDanger === 'function'
        ? await dlgConfirmDanger(
            'Bạn chắc chắn muốn đầu hàng? Đối thủ sẽ được tính thắng.',
            { okLabel: 'Đầu hàng' }
          )
        : confirm('Bạn chắc chắn muốn đầu hàng?');
    if (ok) GameDB.resign(activeRoomId).catch(notifyError);
  };
  window.sendGameChat = async () => {
    const input = $('gameChatInput');
    if (!input) return;
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    gameChatDraft = '';
    input.focus({ preventScroll: true });
    try {
      if (typeof GameDB.sendChat !== 'function') {
        throw new Error(
          'File kết nối game đang là bản cũ. Hãy tải lại trang bằng Ctrl + F5.'
        );
      }
      await GameDB.sendChat(activeRoomId, text, profile());
    } catch (err) {
      input.value = text;
      gameChatDraft = text;
      input.focus({ preventScroll: true });
      notifyError(err);
    }
  };
  window.gameChatDraftChanged = (value) => {
    gameChatDraft = String(value ?? '').slice(0, 240);
  };
  window.toggleTwentyOneChat = (force) => {
    twentyOneChatOpen = typeof force === 'boolean' ? force : !twentyOneChatOpen;
    if (twentyOneChatOpen) twentyOneUnreadChats = 0;
    const shell = document.querySelector('#gamesRoot .games-shell');
    const drawer = shell?.querySelector('.twentyone-chat-drawer');
    shell?.classList.toggle('chat-open', twentyOneChatOpen);
    drawer?.classList.toggle('is-open', twentyOneChatOpen);
    document.body.classList.toggle('twentyone-chat-visible', twentyOneChatOpen);
    if (twentyOneChatOpen) {
      renderChatMessages();
      setTimeout(() => $('gameChatInput')?.focus({ preventScroll: true }), 180);
    } else {
      const badge = $('twentyOneChatBadge');
      if (badge) {
        badge.textContent = '0';
        badge.hidden = true;
      }
    }
  };
  async function runTwentyOneCommand(command) {
    if (twentyOneActionPending) return;
    twentyOneActionPending = true;
    const controls = document.querySelector('.twentyone-controls');
    controls?.classList.add('is-processing');
    gameUiInteractionUntil = Date.now() + 800;
    try {
      await command();
    } catch (error) {
      notifyError(error);
    } finally {
      twentyOneActionPending = false;
      controls?.classList.remove('is-processing');
      if (queuedRoomRender) queueRoomRender(queuedRoomRender, 20);
    }
  }
  window.toggleTwentyOneReady = async (ready) => {
    await runTwentyOneCommand(() =>
      GameDB.setTwentyOneReady(activeRoomId, !!ready)
    );
  };
  window.startTwentyOneGame = async () => {
    await runTwentyOneCommand(() => GameDB.startTwentyOne(activeRoomId));
  };
  window.twentyOneAction = async (action) => {
    await runTwentyOneCommand(() =>
      GameDB.twentyOneAction(activeRoomId, action)
    );
  };
  window.leaveGameRoom = async () => {
    try {
      await GameDB.leave(activeRoomId);
    } catch (e) {}
    stopRoom?.();
    stopChat?.();
    renderLobby();
  };
  window.copyGameCode = async (code) => {
    try {
      await navigator.clipboard.writeText(code);
      showToast?.('Đã chép mã phòng: ' + code, 'success');
    } catch (e) {
      showToast?.(`Mã phòng: ${code}`, 'info');
    }
  };

  // Native touch scrolling handles phones. Add mouse-drag support as well so
  // the mobile carousel remains usable while testing in a narrow desktop window.
  let gameSelectorDrag = null;
  document.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    const selector = event.target.closest?.('.g-game-selector');
    if (!selector || event.target.closest('button, select, input, a')) return;
    gameSelectorDrag = {
      selector,
      pointerId: event.pointerId,
      startX: event.clientX,
      startScrollLeft: selector.scrollLeft,
      moved: false,
    };
    selector.setPointerCapture?.(event.pointerId);
  });
  document.addEventListener('pointermove', (event) => {
    if (!gameSelectorDrag || event.pointerId !== gameSelectorDrag.pointerId) return;
    const delta = event.clientX - gameSelectorDrag.startX;
    if (Math.abs(delta) > 5) {
      gameSelectorDrag.moved = true;
      gameSelectorDrag.selector.classList.add('is-dragging');
      gameSelectorDrag.selector.scrollLeft = gameSelectorDrag.startScrollLeft - delta;
      event.preventDefault();
    }
  });
  const finishGameSelectorDrag = (event) => {
    if (!gameSelectorDrag || event.pointerId !== gameSelectorDrag.pointerId) return;
    const { selector, moved } = gameSelectorDrag;
    selector.releasePointerCapture?.(event.pointerId);
    selector.classList.remove('is-dragging');
    gameSelectorDrag = null;
    if (moved) {
      selector.addEventListener('click', (clickEvent) => {
        clickEvent.preventDefault();
        clickEvent.stopPropagation();
      }, { capture: true, once: true });
    }
  };
  document.addEventListener('pointerup', finishGameSelectorDrag);
  document.addEventListener('pointercancel', finishGameSelectorDrag);
})();
