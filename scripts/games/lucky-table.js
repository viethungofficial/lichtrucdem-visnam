import { LuckyTableDB, LUCKY_SYMBOLS } from './lucky-table-db.js?v=20260810-bet-limit-1';

const $ = (id) => document.getElementById(id);
const MAX_CUSTOM_STAKE = 10000;
const esc = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (char) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[char]
  );
const profile = () => {
  const player = window.getGamePlayerProfile?.();
  return {
    accountId: player?.accountId || '',
    name: player?.name || 'KTV',
    avatar: player?.avatar || '',
    isAdmin: player?.isAdmin === true,
  };
};
const formatCoin = (value) =>
  wallet?.unlimited
    ? '∞ VisCoin'
    : value === null || value === undefined
      ? 'Đang tải...'
      : `${Math.max(0, Number(value) || 0).toLocaleString('vi-VN')} VisCoin`;

let active = false;
let state = null;
let bets = {};
let history = {};
let chats = {};
let presence = {};
let wallet = null;
let draft = {};
let selectedStake = 10;
let stopState = null;
let stopBets = null;
let stopWallet = null;
let stopHistory = null;
let stopChat = null;
let stopPresence = null;
let stopLobbyHistory = null;
let timer = null;
let advancing = false;
let subscribedRoundId = '';
let notifiedRoundId = '';
let modalRoundId = '';
let resultModalDelayTimer = null;
let scheduledModalRoundId = '';
let chatOpen = true;
let unreadCount = 0;
let chatInitialized = false;

function syncWalletUi() {
  const walletEl = $('luckyWallet');
  if (walletEl) walletEl.textContent = formatCoin(wallet?.balance);
}

function myBet() {
  const accountId = String(profile().accountId);
  return (
    Object.values(bets || {}).find(
      (item) => String(item?.accountId || '') === accountId
    ) || null
  );
}

function canPlay() {
  return window.canPlayGameType?.('lucky') === true;
}

function phaseLabel() {
  if (!state) return 'Đang kết nối bàn…';
  if (state.phase === 'betting') return 'Đang nhận cược';
  if (state.phase === 'revealing') return 'Đang lắc & mở Tô';
  return 'Tổng kết & Trả thưởng';
}

function secondsRemaining() {
  if (!state) return 0;
  const maxSeconds =
    state.phase === 'betting' ? 40 : state.phase === 'revealing' ? 5 : 15;
  const target =
    state.phase === 'betting'
      ? state.bettingEndsAt
      : state.phase === 'revealing'
        ? state.revealEndsAt
        : state.nextRoundAt;
  return Math.max(
    0,
    Math.min(maxSeconds, Math.ceil((Number(target || 0) - Date.now()) / 1000))
  );
}

function symbolById(id) {
  return LUCKY_SYMBOLS.find((symbol) => symbol.id === id);
}

function toggleChat(forceState) {
  chatOpen = typeof forceState === 'boolean' ? forceState : !chatOpen;
  if (chatOpen) unreadCount = 0;
  const grid = $('luckyContentGrid');
  if (grid) grid.classList.toggle('chat-collapsed', !chatOpen);
  const sidebar = $('luckySidebar');
  if (sidebar) sidebar.style.display = chatOpen ? 'flex' : 'none';
  const badge = $('luckyChatBadge');
  if (badge) {
    badge.textContent = unreadCount > 99 ? '99+' : String(unreadCount);
    badge.style.display = unreadCount > 0 && !chatOpen ? 'inline-grid' : 'none';
  }
}

function closeResultModal() {
  const modal = $('luckyResultModal');
  if (modal) modal.remove();
}

function cancelScheduledResultModal() {
  if (resultModalDelayTimer) clearTimeout(resultModalDelayTimer);
  resultModalDelayTimer = null;
  scheduledModalRoundId = '';
}

function scheduleResultModal() {
  if (!state || state.phase !== 'settled' || modalRoundId === state.roundId)
    return;
  if (scheduledModalRoundId === state.roundId) return;

  cancelScheduledResultModal();
  scheduledModalRoundId = state.roundId;
  // Mở Tô trên bàn trước để mọi người nhìn rõ ba mặt kết quả, sau đó popup mới xuất hiện.
  const revealPreviewMs = 2800;
  const elapsed = Math.max(
    0,
    Date.now() - Number(state.settledAt || Date.now())
  );
  const waitMs = Math.max(0, revealPreviewMs - elapsed);
  resultModalDelayTimer = setTimeout(() => {
    resultModalDelayTimer = null;
    scheduledModalRoundId = '';
    if (!active || state?.phase !== 'settled') return;
    showResultModal();
  }, waitMs);
}

function showResultModal() {
  if (!state || modalRoundId === state.roundId) return;
  modalRoundId = state.roundId;
  closeResultModal();

  const myResult = myBet();
  const counts = (state.results || []).reduce((acc, sym) => {
    acc[sym] = (acc[sym] || 0) + 1;
    return acc;
  }, {});

  const getMult = (hits) =>
    hits === 1 ? 2 : hits === 2 ? 4 : hits === 3 ? 10 : 0;
  const totalWager = Number(myResult?.total) || 0;
  const payout = myResult
    ? Object.entries(myResult.selections || {}).reduce(
        (sum, [symbol, amount]) => {
          const hits = Number(counts[symbol]) || 0;
          return sum + Number(amount) * getMult(hits);
        },
        0
      )
    : 0;
  const net = payout - totalWager;

  const headerClass = !myResult
    ? ''
    : net > 0
      ? 'win'
      : net === 0
        ? 'win'
        : 'lose';
  const titleText = !myResult
    ? '🎲 3 MẶT XÚC XẮC VỪA RA'
    : net > 0
      ? '🎉 CHÚC MỪNG CHIẾN THẮNG!'
      : net === 0
        ? '⚖ HÒA VỐN!'
        : '💸 RẤT TIẾC! VÒNG NÀY CHƯA MAY MẮN';

  const modalHtml = `
    <div class="lucky-modal-backdrop" id="luckyResultModal">
      <div class="lucky-result-dialog">
        <header class="lucky-result-header ${headerClass}">
          <h3>${titleText}</h3>
          <button type="button" class="lucky-result-close-btn" id="luckyModalCloseBtn" aria-label="Đóng popup">✕</button>
        </header>

        <div class="lucky-result-body">
          <div class="lucky-result-dice-row">
            ${(state.results || [])
              .map((id) => {
                const s = symbolById(id);
                return s
                  ? `<div class="lucky-result-die-item">
                <img src="${s.image}" alt="">
                <span>${esc(s.name)}</span>
              </div>`
                  : '';
              })
              .join('')}
          </div>

          <div class="lucky-result-details">
            ${
              myResult
                ? `
              <div class="lucky-result-row">
                <span>Tổng VisCoin cược:</span>
                <strong>Ⓥ ${totalWager} VisCoin</strong>
              </div>
              <div class="lucky-result-row">
                <span>Tiền thưởng nhận được:</span>
                <strong>Ⓥ ${payout} VisCoin</strong>
              </div>
              <div class="lucky-result-row ${net >= 0 ? 'net-win' : 'net-lose'}">
                <span>Kết quả vòng này:</span>
                <strong>${net >= 0 ? `+${net}` : net} VisCoin</strong>
              </div>
              ${
                payout > 0 && net < 0
                  ? `
                <div class="lucky-result-note" style="margin-top:8px; padding:8px 12px; background:rgba(255,193,7,0.15); border:1px solid #ffc107; border-radius:6px; font-size:12px; color:#e0e0e0; text-align:left;">
                  💡 <i>Lưu ý:</i> Bạn đã trúng ô <strong>${Object.entries(
                    myResult.selections || {}
                  )
                    .filter(([s]) => (counts[s] || 0) > 0)
                    .map(([s]) => symbolById(s)?.name || s)
                    .join(
                      ', '
                    )}</strong> (+${payout} VisCoin), nhưng do tổng cược ${Object.keys(myResult.selections || {}).length} ô là ${totalWager} VisCoin nên tổng kết vòng này là ${net} VisCoin.
                </div>
              `
                  : ''
              }
            `
                : `
              <div class="lucky-result-row">
                <span>Trạng thái:</span>
                <strong>Bạn không cược vòng này</strong>
              </div>
            `
            }
            <div class="lucky-result-row">
              <span>Ví VisCoin hiện có:</span>
              <strong>Ⓥ ${formatCoin(wallet?.balance)}</strong>
            </div>
          </div>
        </div>

        <div class="lucky-result-footer">
          <button type="button" class="lucky-result-action-btn" id="luckyModalActionBtn">
            ✓ ĐÃ HIỂU (Tự đóng sau <span id="luckyModalTimer">15</span>s)
          </button>
        </div>
      </div>
    </div>`;

  document.body.insertAdjacentHTML('beforeend', modalHtml);

  $('luckyModalCloseBtn')?.addEventListener('click', closeResultModal);
  $('luckyModalActionBtn')?.addEventListener('click', closeResultModal);
}

function renderShell() {
  const root = $('gamesRoot');
  if (!root) return;
  document.body.classList.add('lucky-table-active');
  root.innerHTML = `
    <main class="lucky-shell">
      <header class="lucky-topbar">
        <div>
          <small>🎲 BÀN CHUNG DUY NHẤT • CHỌN TEAM HỖ TRỢ</small>
          <h2>Chọn Team hỗ trợ</h2>
        </div>
        <div class="lucky-top-actions">
          <button class="lucky-chat-toggle-btn" id="luckyChatToggleBtn" type="button">
            💬 Chat KTV <span class="lucky-chat-badge" id="luckyChatBadge" style="display:none">0</span>
          </button>
          <span class="lucky-wallet">Ⓥ <b id="luckyWallet">${formatCoin(wallet?.balance)}</b></span>
          <button class="btn" id="luckyBackBtn">← Về sảnh</button>
        </div>
      </header>

      <div class="lucky-content-grid" id="luckyContentGrid">
        <!-- LEFT: GAME BOARD -->
        <section class="lucky-board">
          <div>
            <div class="lucky-round-head">
              <div><span class="lucky-live-dot"></span><strong id="luckyPhase">${phaseLabel()}</strong></div>
              <div class="lucky-clock"><span id="luckyClock">${secondsRemaining()}</span><small>giây</small></div>
              <div><small id="luckyRoundCode">Vòng —</small></div>
            </div>
            <div class="lucky-clock-track"><i id="luckyClockBar"></i></div>

            <!-- DĨA & TÔ LẮC XÚC XẮC -->
            <div class="lucky-dice-stage" id="luckyDiceStage">
              <div class="lucky-bowl-stage">
                <div class="lucky-plate-base">
                  <div class="lucky-dice-tray">
                    ${[0, 1, 2]
                      .map(
                        (index) => `<div class="lucky-die" data-die="${index}">
                      <div class="lucky-die-placeholder">?</div>
                    </div>`
                      )
                      .join('')}
                  </div>
                </div>
                <div class="lucky-bowl-lid" id="luckyBowlLid">
                  <div class="lucky-bowl-knob"></div>
                  <div class="lucky-bowl-pattern">TEAM HỖ TRỢ</div>
                </div>
              </div>
            </div>

            <!-- BÀN BẦU CUA 6 SẢN PHẨM TRUYỀN THỐNG -->
            <div class="lucky-products" id="luckyProducts">
              ${LUCKY_SYMBOLS.map(
                (symbol) => `
                <button class="lucky-product" data-symbol="${symbol.id}">
                  <span class="lucky-product-check">✓</span>
                  <div class="lucky-product-frame">
                    <span class="lucky-product-wreath"></span>
                    <img src="${symbol.image}" alt="${esc(symbol.name)}">
                  </div>
                  <strong>Team ${esc(symbol.name)}</strong>
                  <small data-bet-label="${symbol.id}">Chạm để chọn</small>
                  <div class="lucky-my-bet-tag" data-my-tag="${symbol.id}" style="display:none"></div>
                  <div class="lucky-slot-bets" data-slot-bets="${symbol.id}">
                    <span class="lucky-slot-total" data-slot-total="${symbol.id}">Cược: 0</span>
                    <div class="lucky-slot-players" data-slot-players="${symbol.id}"></div>
                  </div>
                </button>`
              ).join('')}
          </div>

          <div>
            <div class="lucky-controls">
              <label>Mức cược mỗi ô
                <select id="luckyStake">
                  ${LuckyTableDB.allowedBets
                    .map((value) => {
                      const isSelected = value === selectedStake;
                      return value === 'custom'
                        ? `<option value="custom" ${isSelected ? 'selected' : ''}>✏ Tự nhập số xu...</option>`
                        : `<option value="${value}" ${isSelected ? 'selected' : ''}>Ⓥ ${value} VisCoin</option>`;
                    })
                    .join('')}
                </select>
                <input type="number" id="luckyCustomStakeInput" placeholder="Tối đa 10.000 VisCoin..." min="1" max="10000" style="display:none; margin-top: 4px; height: 32px; padding: 0 8px; border: 1.5px solid var(--lucky-gold-dark); border-radius: 8px; font-weight: 900; font-size: 12px; width: 100%; box-sizing: border-box; background: #fff; color: #333;" />
              </label>
              <div class="lucky-draft-total">Đã chọn <b id="luckySelectedCount">0/3</b> ô · Tổng <strong id="luckyDraftTotal">0 VisCoin</strong></div>
              <button class="lucky-confirm" id="luckyConfirmBtn">✓ Xác nhận cược</button>
            </div>

            <!-- DẢI THỐNG KÊ CẦU (20 VÒNG) -->
            <div class="lucky-stats-bar" id="luckyStatsBar">
              <span class="lucky-stats-title">📊 Thống kê 20 vòng:</span>
              <div class="lucky-stats-list" id="luckyStatsList"></div>
            </div>
            <div id="luckyTableRecent" class="lucky-table-recent">
              <strong>🎲 Kết quả 3 ván gần nhất</strong>
              <div class="lucky-lobby-history-list"><i>Đang tải kết quả…</i></div>
            </div>
          </div>
        </section>

        <!-- RIGHT SIDEBAR: CHAT KTV & TAB KẾT QUẢ -->
        <aside class="lucky-sidebar" id="luckySidebar">
          <!-- BẢNG CHAT KTV REALTIME -->
          <article class="lucky-chat-panel">
            <header class="lucky-chat-head">
              <span>💬 CHAT SÒNG BÀI KTV</span>
              <small style="color:#81c784">🟢 Trực tiếp</small>
            </header>
            <div class="lucky-chat-messages" id="luckyChatMessages">
              <div class="game-chat-empty">Chào các KTV! Nhắn tin cùng thảo luận bàn cược nhé 👋</div>
            </div>
            <div class="lucky-chat-emoji-bar" id="luckyChatEmojiBar">
              <button type="button" data-emoji="🎲">🎲</button>
              <button type="button" data-emoji="Ⓥ">Ⓥ</button>
              <button type="button" data-emoji="🔥">🔥</button>
              <button type="button" data-emoji="🏆">🏆</button>
              <button type="button" data-emoji="🎉">🎉</button>
              <button type="button" data-emoji="😊">😊</button>
              <button type="button" data-emoji="👏">👏</button>
            </div>
            <form class="lucky-chat-form" id="luckyChatForm">
              <input type="text" class="lucky-chat-input" id="luckyChatInput" placeholder="Nhập tin nhắn..." maxlength="300" autocomplete="off">
              <button type="submit" class="lucky-chat-send">Gửi</button>
            </form>
          </article>

          <!-- TAB NGƯỜI CHƠI -->
          <article class="lucky-panel">
            <header><strong>👥 Đang trong bàn</strong><span id="luckyPlayerCount">0 người</span></header>
            <div id="luckyPlayers" class="lucky-player-list"><div class="game-empty">Chưa có ai trong bàn.</div></div>
          </article>
        </aside>
      </div>
    </main>`;

  $('luckyBackBtn')?.addEventListener('click', () => window.leaveLuckyTable());
  $('luckyChatToggleBtn')?.addEventListener('click', () => toggleChat());

  const updateSelectedStakeFromUI = () => {
    const selectVal = $('luckyStake')?.value;
    const customInput = $('luckyCustomStakeInput');

    if (selectVal === 'custom') {
      if (customInput) customInput.style.display = 'block';
      const enteredAmount = Math.floor(Number(customInput?.value) || 10);
      if (enteredAmount > MAX_CUSTOM_STAKE) {
        if (customInput) customInput.value = String(MAX_CUSTOM_STAKE);
        window.showToast?.(
          'Mức cược tự do tối đa là 10.000 VisCoin.',
          'warn'
        );
      }
      const customNum = Math.min(
        MAX_CUSTOM_STAKE,
        Math.max(1, enteredAmount)
      );
      selectedStake = customNum;
    } else {
      if (customInput) customInput.style.display = 'none';
      selectedStake = Math.max(1, Number(selectVal) || 10);
    }

    // Fix bug: Cập nhật lại số xu cược cho tất cả các ô đã được chọn trong nháp (Draft)
    Object.keys(draft).forEach((symbolId) => {
      draft[symbolId] = selectedStake;
    });
    renderBetState();
  };

  $('luckyStake')?.addEventListener('change', updateSelectedStakeFromUI);
  $('luckyCustomStakeInput')?.addEventListener(
    'input',
    updateSelectedStakeFromUI
  );
  $('luckyProducts')?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-symbol]');
    if (button) toggleSymbol(button.dataset.symbol);
  });
  $('luckyConfirmBtn')?.addEventListener('click', confirmBet);

  // Chat Form & Quick Emoji submit
  $('luckyChatForm')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const input = $('luckyChatInput');
    const text = input?.value?.trim();
    if (!text) return;
    input.value = '';
    try {
      await LuckyTableDB.sendChat(text, profile());
    } catch (err) {
      window.showToast?.(err.message, 'error');
    }
  });

  $('luckyChatEmojiBar')?.addEventListener('click', async (event) => {
    const btn = event.target.closest('[data-emoji]');
    if (!btn) return;
    const emoji = btn.dataset.emoji;
    try {
      await LuckyTableDB.sendChat(emoji, profile());
    } catch (err) {
      window.showToast?.(err.message, 'error');
    }
  });
}

function renderChatMessages() {
  const container = $('luckyChatMessages');
  if (!container) return;
  const list = Object.values(chats || {})
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))
    .slice(-50);
  const myUid = String(profile().accountId);

  if (!list.length) {
    container.innerHTML = `<div class="game-chat-empty">Chào các KTV! Nhắn tin cùng thảo luận bàn cược nhé 👋</div>`;
    return;
  }

  container.innerHTML = list
    .map((msg) => {
      const isOwn = String(msg.accountId || msg.uid) === myUid;
      const timeStr = msg.createdAt
        ? new Date(msg.createdAt).toLocaleTimeString('vi-VN', {
            hour: '2-digit',
            minute: '2-digit',
          })
        : '';
      return `<div class="lucky-chat-msg ${isOwn ? 'own' : ''}">
      <span class="lucky-chat-msg-author">${esc(msg.name || 'KTV')}</span>
      <div class="lucky-chat-msg-body">${esc(msg.text || '')}</div>
      <span class="lucky-chat-time">${timeStr}</span>
    </div>`;
    })
    .join('');

  container.scrollTop = container.scrollHeight;
}

function subscribeBets(roundId) {
  if (!roundId || roundId === subscribedRoundId) return;
  stopBets?.();
  bets = {};
  draft = {};
  subscribedRoundId = roundId;
  stopBets = LuckyTableDB.listenBets(roundId, (next, error) => {
    if (error) return window.showToast?.(error.message, 'error');
    bets = next || {};
    renderBetState();
  });
}

function toggleSymbol(symbolId) {
  if (
    !state ||
    state.phase !== 'betting' ||
    Date.now() >= Number(state.bettingEndsAt || 0)
  ) {
    return window.showToast?.('Vòng cược đang khóa.', 'warn');
  }
  if (myBet())
    return window.showToast?.('Bạn đã xác nhận cược vòng này rồi.', 'warn');
  if (draft[symbolId]) {
    delete draft[symbolId];
  } else {
    if (Object.keys(draft).length >= 3)
      return window.showToast?.('Bạn chỉ được chọn tối đa 3 ô.', 'warn');
    draft[symbolId] = selectedStake;
  }
  renderBetState();
}

async function confirmBet() {
  if (!state?.roundId || !Object.keys(draft).length) {
    return window.showToast?.('Hãy chọn ít nhất một sản phẩm.', 'warn');
  }
  if (myBet()) return;
  const button = $('luckyConfirmBtn');
  if (button) button.disabled = true;
  try {
    const total = Object.values(draft).reduce((a, b) => a + Number(b), 0);
    await LuckyTableDB.confirmBet(state.roundId, draft, profile());
    draft = {};
    window.showToast?.(
      `Đã khóa cược thành công (${total} VisCoin)!`,
      'success'
    );
  } catch (error) {
    window.showToast?.(error.message || String(error), 'error');
  } finally {
    if (button) button.disabled = false;
  }
}

function renderBetState() {
  if (!active) return;
  const confirmed = myBet();
  const selections = confirmed?.selections || draft;

  const bowlIsOpen = state?.phase === 'settled';

  document.querySelectorAll('.lucky-product').forEach((button) => {
    const symbolId = button.dataset.symbol;
    const isDraftSelected = !!draft[symbolId];
    const confirmedAmount = Number(confirmed?.selections?.[symbolId]) || 0;
    const draftAmount = Number(draft[symbolId]) || 0;

    button.classList.toggle('selected', isDraftSelected || confirmedAmount > 0);
    button.disabled = !!confirmed || state?.phase !== 'betting';

    const label = button.querySelector('[data-bet-label]');
    if (label)
      label.textContent = confirmedAmount
        ? `✓ Cược ${confirmedAmount}`
        : draftAmount
          ? `⏳ Chọn ${draftAmount}`
          : 'Chạm để chọn';

    const myTagEl = button.querySelector(`[data-my-tag="${symbolId}"]`);
    if (myTagEl) {
      if (confirmedAmount > 0) {
        myTagEl.style.display = 'block';
        myTagEl.className = 'lucky-my-bet-tag confirmed';
        myTagEl.textContent = `✓ Bạn cược: ${confirmedAmount} VisCoin`;
      } else if (draftAmount > 0) {
        myTagEl.style.display = 'block';
        myTagEl.className = 'lucky-my-bet-tag draft';
        myTagEl.textContent = `⏳ Bạn chọn: ${draftAmount} VisCoin`;
      } else {
        myTagEl.style.display = 'none';
      }
    }

    const isWinner =
      Array.isArray(state?.results) && state.results.includes(symbolId);
    button.classList.toggle('is-winner', isWinner && bowlIsOpen);

    const slotTotalEl = button.querySelector(`[data-slot-total="${symbolId}"]`);
    const slotPlayersEl = button.querySelector(
      `[data-slot-players="${symbolId}"]`
    );
    let slotTotal = 0;
    const slotChips = [];

    Object.values(bets || {}).forEach((player) => {
      const playerBet = Number(player.selections?.[symbolId]) || 0;
      if (playerBet > 0) {
        slotTotal += playerBet;
        const firstName = esc(
          player.name?.split(' ')?.pop() || player.name || 'KTV'
        );
        slotChips.push(`<span class="lucky-slot-chip" title="${esc(player.name)}: ${playerBet} VisCoin">
          ${player.avatar ? `<img src="${esc(player.avatar)}" alt="">` : ''}
          ${firstName}: ${playerBet}
        </span>`);
      }
    });

    if (slotTotalEl)
      slotTotalEl.textContent =
        slotTotal > 0 ? `Tổng cược: ${slotTotal} VisCoin` : 'Chưa có cược';
    if (slotPlayersEl) slotPlayersEl.innerHTML = slotChips.join('');
  });

  const count = Object.keys(selections || {}).length;
  const total = Object.values(selections || {}).reduce(
    (sum, amount) => sum + Number(amount || 0),
    0
  );
  if ($('luckySelectedCount'))
    $('luckySelectedCount').textContent = `${count}/3`;
  if ($('luckyDraftTotal'))
    $('luckyDraftTotal').textContent = formatCoin(total);

  const confirmButton = $('luckyConfirmBtn');
  if (confirmButton) {
    const hasUnconfirmedDraft =
      !confirmed && Object.keys(draft).length > 0 && state?.phase === 'betting';
    confirmButton.disabled =
      !!confirmed || state?.phase !== 'betting' || !count;
    confirmButton.classList.toggle('is-ready-to-confirm', hasUnconfirmedDraft);
    confirmButton.textContent = confirmed
      ? '✓ Cược đã được khóa'
      : hasUnconfirmedDraft
        ? `⚡ BẤM ĐỂ XÁC NHẬN CƯỢC (${total} VisCoin)`
        : '✓ Xác nhận cược';
  }
  if ($('luckyStake'))
    $('luckyStake').disabled = !!confirmed || state?.phase !== 'betting';
  if ($('luckyCustomStakeInput'))
    $('luckyCustomStakeInput').disabled =
      !!confirmed || state?.phase !== 'betting';

  // MERGE PRESENCE & BETS TO DISPLAY ONLINE ROOM PARTICIPANTS
  const allParticipantsMap = {};

  // Track online users currently sitting in room
  Object.values(presence || {}).forEach((p) => {
    const uid = p.uid || p.accountId;
    if (uid) {
      allParticipantsMap[uid] = {
        uid,
        name: p.name || 'KTV',
        avatar: p.avatar || '',
        online: true,
        bet: null,
      };
    }
  });

  // Attach bet details if available
  Object.values(bets || {}).forEach((b) => {
    const uid = b.uid || b.accountId;
    if (uid) {
      if (!allParticipantsMap[uid]) {
        allParticipantsMap[uid] = {
          uid,
          name: b.name || 'KTV',
          avatar: b.avatar || '',
          online: true,
          bet: b,
        };
      } else {
        allParticipantsMap[uid].bet = b;
      }
    }
  });

  const participantsList = Object.values(allParticipantsMap);
  if ($('luckyPlayerCount'))
    $('luckyPlayerCount').textContent = `${participantsList.length} người`;

  if ($('luckyPlayers')) {
    $('luckyPlayers').innerHTML = participantsList.length
      ? participantsList
          .map((p) => {
            const b = p.bet;
            const details =
              b && b.selections
                ? Object.entries(b.selections)
                    .map(
                      ([id, amount]) =>
                        `${symbolById(id)?.name || id}: ${amount} VisCoin`
                    )
                    .join(' · ')
                : '🟢 Đang xem bàn · ⏳ Chưa cược';
            const totalAmount = b ? Number(b.total) || 0 : 0;

            return `<div class="lucky-player">
        <span class="lucky-avatar">${p.avatar ? `<img src="${esc(p.avatar)}" alt="">` : esc(p.name?.charAt(0) || 'K')}</span>
        <div><strong>${esc(p.name || 'KTV')}</strong><small>${esc(details)}</small></div>
        <b>${totalAmount ? `Ⓥ ${totalAmount}` : "<small style='color:#21c46b;font-weight:800'>Online</small>"}</b>
      </div>`;
          })
          .join('')
      : `<div class="game-empty">Chưa có ai trong bàn.</div>`;
  }
}

function renderDice() {
  const bowlLid = $('luckyBowlLid');
  if (state?.phase === 'betting') {
    bowlLid?.classList.remove('shaking', 'open');
  } else if (state?.phase === 'revealing') {
    bowlLid?.classList.add('shaking');
    bowlLid?.classList.remove('open');
  } else if (state?.phase === 'settled') {
    bowlLid?.classList.remove('shaking');
    bowlLid?.classList.add('open');
  }

  const bowlIsOpen = state?.phase === 'settled';

  document.querySelectorAll('.lucky-die').forEach((die, index) => {
    const symbol = symbolById(state?.results?.[index]);
    const visible = !!symbol && bowlIsOpen;
    die.classList.toggle('revealed', visible);
    die.innerHTML = visible
      ? `<img src="${symbol.image}" alt="${esc(symbol.name)}"><strong>${esc(symbol.name)}</strong>`
      : `<div class="lucky-die-placeholder">✦</div>`;
  });
}

function renderStats() {
  if (!$('luckyStatsList')) return;
  const counts = {};
  LUCKY_SYMBOLS.forEach((s) => {
    counts[s.id] = 0;
  });
  let totalHits = 0;

  Object.values(history || {}).forEach((item) => {
    (item.results || []).forEach((symbolId) => {
      if (counts[symbolId] !== undefined) {
        counts[symbolId]++;
        totalHits++;
      }
    });
  });

  $('luckyStatsList').innerHTML = LUCKY_SYMBOLS.map((symbol) => {
    const hitCount = counts[symbol.id] || 0;
    const percent =
      totalHits > 0 ? Math.round((hitCount / totalHits) * 100) : 0;
    return `<div class="lucky-stat-item" title="${esc(symbol.name)}: ${hitCount} lần (${percent}%)">
      <img src="${symbol.image}" alt="">
      <span>${percent}%</span>
    </div>`;
  }).join('');
}

function renderState() {
  if (!active || !state) return;
  syncWalletUi();
  subscribeBets(state.roundId);

  // Tự động đảm bảo ví của bản thân được trả thưởng nếu chẳng may bị bỏ sót do phòng đông người
  const myB = myBet();
  if (
    myB &&
    state.phase === 'settled' &&
    Array.isArray(state.results) &&
    wallet?.lastLuckyPayoutRound !== state.roundId
  ) {
    LuckyTableDB.settleUserBet(state.roundId, myB, state.results).catch(
      () => {}
    );
  }

  if ($('luckyPhase')) $('luckyPhase').textContent = phaseLabel();
  if ($('luckyRoundCode'))
    $('luckyRoundCode').textContent = `Vòng ${String(state.roundId || '')
      .slice(-6)
      .toUpperCase()}`;
  document
    .querySelector('.lucky-board')
    ?.setAttribute('data-phase', state.phase);
  renderDice();
  renderBetState();

  if (state.phase === 'betting') {
    cancelScheduledResultModal();
    closeResultModal();
  }

  if (state.phase === 'settled') {
    scheduleResultModal();
  }
}

function renderHistory() {
  const rows = Object.values(history || {}).sort(
    (a, b) => (b.createdAt || 0) - (a.createdAt || 0)
  );
  renderStats();
  renderLobbyHistory('luckyTableRecent', history);
}

function renderLobbyHistory(containerId, items) {
  const container = $(containerId);
  if (!container) return;
  const rows = Object.values(items || {})
    .filter((item) => Array.isArray(item?.results) && item.results.length)
    .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
    .slice(0, 3);
  const list = container.querySelector('.lucky-lobby-history-list');
  if (!list) return;
  list.innerHTML = rows.length
    ? rows
        .map(
          (row, index) => `
        <span class="lucky-lobby-round" title="Ván ${String(row.id || '')
          .slice(-6)
          .toUpperCase()}">
          <b>${index + 1}</b>
          ${row.results
            .slice(0, 3)
            .map((id) => {
              const symbol = symbolById(id);
              return symbol
                ? `<img src="${esc(symbol.image)}" alt="${esc(symbol.name)}" title="${esc(symbol.name)}">`
                : '';
            })
            .join('')}
        </span>`
        )
        .join('')
    : '<i>Chưa có kết quả</i>';
}

function mountLobbyHistory(containerId = 'luckyLobbyHistory') {
  stopLobbyHistory?.();
  stopLobbyHistory = (
    containerId
      ? LuckyTableDB.listenRecentHistory
      : LuckyTableDB.listenStatsHistory
  )((items, error) => {
    const container = containerId ? $(containerId) : null;
    if (error) {
      const list = container?.querySelector('.lucky-lobby-history-list');
      if (list) list.innerHTML = '<i>Không tải được lịch sử</i>';
      return;
    }
    if (container) renderLobbyHistory(containerId, items);
    window.updateLuckyLobbyStats?.(items || {});
  }, 3);
}

function cleanupLobbyHistory() {
  stopLobbyHistory?.();
  stopLobbyHistory = null;
}

function tick() {
  if (!active || !state) return;
  const seconds = secondsRemaining();
  if ($('luckyClock')) $('luckyClock').textContent = String(seconds);
  const duration =
    state.phase === 'betting' ? 40 : state.phase === 'revealing' ? 5 : 15;
  if ($('luckyClockBar'))
    $('luckyClockBar').style.width =
      `${Math.max(0, Math.min(100, (seconds / duration) * 100))}%`;

  if ($('luckyModalTimer')) {
    $('luckyModalTimer').textContent = String(seconds);
  }

  if (
    state.phase === 'betting' &&
    seconds <= 2 &&
    Object.keys(draft).length > 0 &&
    !myBet()
  ) {
    confirmBet();
  }

  if (state.phase === 'revealing' || state.phase === 'settled') {
    renderDice();
    renderBetState();
  }
  if (seconds <= 0 && !advancing) {
    advancing = true;
    LuckyTableDB.advance()
      .catch((error) => window.showToast?.(error.message, 'error'))
      .finally(() => {
        advancing = false;
      });
  }
}

async function open() {
  if (!canPlay()) {
    return window.showToast?.(
      'Bạn chưa được cấp quyền chơi Chọn Team hỗ trợ.',
      'warn'
    );
  }
  window.closeGamesTab?.();
  active = true;
  chatInitialized = false;
  unreadCount = 0;
  modalRoundId = '';
  renderShell();
  try {
    await LuckyTableDB.enterPresence(profile()).catch(() => {});
    state = await LuckyTableDB.ensure(profile());
    wallet = await window.GameDB?.ensureWallet?.(profile());
    syncWalletUi();
    renderState();
    stopState = LuckyTableDB.listenState((next, error) => {
      if (error) return window.showToast?.(error.message, 'error');
      state = next;
      renderState();
    });
    stopWallet = LuckyTableDB.listenWallet(
      profile().accountId,
      (next, error) => {
        if (!error && next) {
          wallet = next;
          syncWalletUi();
          window.dispatchEvent(
            new CustomEvent('viscoin:wallet-updated', { detail: { wallet: next } })
          );
        } else if (error) {
          window.showToast?.(
            `Không tải được số dư VisCoin: ${error.message || error}`,
            'error'
          );
        }
      }
    );
    stopHistory = LuckyTableDB.listenHistory((next, error) => {
      if (!error) {
        history = next || {};
        renderHistory();
      }
    });
    stopPresence = LuckyTableDB.listenPresence((next, error) => {
      if (!error) {
        presence = next || {};
        renderBetState();
      }
    });
    stopChat = LuckyTableDB.listenChat((next, error) => {
      if (!error) {
        const nextChats = next || {};
        if (chatInitialized) {
          const prevKeys = new Set(Object.keys(chats || {}));
          const incoming = Object.entries(nextChats).filter(
            ([k]) => !prevKeys.has(k)
          );
          if (incoming.length && !chatOpen) {
            unreadCount += incoming.length;
            const badge = $('luckyChatBadge');
            if (badge) {
              badge.textContent =
                unreadCount > 99 ? '99+' : String(unreadCount);
              badge.style.display = 'inline-grid';
            }
          }
        }
        chats = nextChats;
        chatInitialized = true;
        renderChatMessages();
      }
    });
    timer = setInterval(tick, 200);
    await LuckyTableDB.cleanup().catch(() => {});
    await LuckyTableDB.advance();
  } catch (error) {
    window.showToast?.(error.message || String(error), 'error');
    window.openGamesTab?.();
  }
}

function close() {
  if (!active) return;
  active = false;
  cancelScheduledResultModal();
  closeResultModal();
  LuckyTableDB.leavePresence().catch(() => {});
  document.body.classList.remove('lucky-table-active');
  stopState?.();
  stopState = null;
  stopBets?.();
  stopBets = null;
  stopWallet?.();
  stopWallet = null;
  stopHistory?.();
  stopHistory = null;
  stopChat?.();
  stopChat = null;
  stopPresence?.();
  stopPresence = null;
  clearInterval(timer);
  timer = null;
  subscribedRoundId = '';
  state = null;
  bets = {};
  history = {};
  draft = {};
  chats = {};
  presence = {};
  chatInitialized = false;
  unreadCount = 0;
  modalRoundId = '';
}

window.openLuckyTable = open;
window.leaveLuckyTable = () => {
  close();
  window.openGamesTab?.();
};
window.LuckyTable = { open, close, mountLobbyHistory, cleanupLobbyHistory };
