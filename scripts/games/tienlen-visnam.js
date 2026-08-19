import {
  ref,
  get,
  set,
  onValue,
  onDisconnect,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js';
import {
  gameDb,
  ensureAuth,
  ensureWallet,
  safeKey,
} from '../../game-firebase.js?v=20260815-hrm-tienlen-session-fix-1';
import { classifyPlay, parseCard, sortCards } from './tienlen-engine.js';

const TABLES = [
  { id: 'tienlen-binh-dan', name: 'Bàn Bình Dân', stake: 10, minBalance: 100, icon: '🌿' },
  { id: 'tienlen-pho-thi', name: 'Bàn Phố Thị', stake: 50, minBalance: 500, icon: '🏮' },
  { id: 'tienlen-cao-thu', name: 'Bàn Cao Thủ', stake: 200, minBalance: 2000, icon: '🐉' },
  { id: 'tienlen-vip', name: 'Visnam Royal VIP', stake: 1000, minBalance: 10000, icon: '👑', vip: true },
];
const MAX_PLAYERS = 4;
let lobbyStops = [];
let roomStop = null;
let activeTableId = '';
let activeMode = '';
let privateHandStop = null;
let privateHand = [];
let currentTable = null;
let selectedCards = new Set();
let actionBusy = false;
let lastAnnouncedAction = 0;
let resultRevealTimer = null;
let gameTimer = null;
let timeoutClaiming = false;
let timeoutRetryAt = 0;
let timeoutDeadlineKey = 0;
let sessionUid = '';
let playerDisconnect = null;
let repairClaiming = false;
let forcedLeaving = false;
let myWallet = null;
let walletStop = null;

const profile = () => window.getGamePlayerProfile?.() || {};
const toast = (message, type = 'error') => window.showToast?.(message, type);
const money = (value) => Number(value || 0).toLocaleString('vi-VN');
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[c]);

const resolveAvatar = (player) => {
  // The application account store is exposed as _accounts. accountList was an
  // old name and made every Tiến Lên player fall back to the placeholder.
  const accounts = window._accounts || window.accountList || [];
  const account = accounts.find(
    (item) =>
      (player?.accountId && item.id === player.accountId) ||
      (player?.name && (item.staffLink === player.name || item.name === player.name))
  );
  return account?.avatar || player?.avatar || '';
};

const avatarHtml = (avatarVal, name = '') => {
  const avatar = String(avatarVal || '').trim();
  const isImage = /^data:image\/(?:png|jpe?g|webp|gif);base64,[a-z0-9+/=\s]+$/i.test(avatar)
    || /^https?:\/\/[^\s]+$/i.test(avatar);
  const fallback = name ? esc(name.trim().charAt(0).toUpperCase()) : '👤';
  if (isImage) {
    return `<span class="tlv-avatar-fallback">${fallback}</span><img src="${esc(avatar)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">`;
  }
  return `<span class="tlv-avatar-fallback">${esc(avatar || fallback)}</span>`;
};

function listenMyWallet() {
  walletStop?.();
  const currentProfile = profile();
  const accountId = currentProfile.accountId || '';
  if (!accountId) return;
  const walletRef = ref(gameDb, `coinSystem/wallets/${safeKey(accountId)}`);
  walletStop = onValue(walletRef, (snap) => {
    myWallet = snap.val() || null;
    if (activeTableId && currentTable) {
      playerId().then((uid) => renderRoom(currentTable, uid)).catch(() => {});
    } else {
      const el = document.getElementById('tlvLobbyMyBalance');
      if (el) el.textContent = myWallet ? (myWallet.unlimited ? '💰 Vô hạn' : `💰 ${money(myWallet.balance)} Ⓥ`) : '...';
    }
  });
}
const configFor = (id) => TABLES.find((table) => table.id === id);
const activePlayers = (table) => Object.entries(table?.players || {})
  .filter(([, player]) => !player.leftAt)
  .sort((a, b) => Number(a[1].joinedAt || 0) - Number(b[1].joinedAt || 0));

const rankLabel = (rank) => ({ 11: 'J', 12: 'Q', 13: 'K', 14: 'A', 15: '2' })[rank] || String(rank);
const suitLabel = (suit) => ({ S: '♠', C: '♣', D: '♦', H: '♥' })[suit] || suit;
const playLabel = (type) => ({ single: 'Bài lẻ', pair: 'Đôi', triple: 'Sám cô', straight: 'Sảnh', fourKind: 'Tứ quý', threePairs: 'Ba đôi thông', fourPairs: 'Bốn đôi thông' })[type] || 'Bộ bài';

function cardHtml(card, options = {}) {
  const parsed = parseCard(card);
  const red = ['D', 'H'].includes(parsed.suit);
  const selected = selectedCards.has(card);
  return `<button type="button" class="tlv-card ${red ? 'red' : ''} ${selected ? 'selected' : ''} ${options.small ? 'small' : ''} ${options.disabled ? 'disabled' : ''}" ${options.disabled ? 'disabled' : `onclick="TienLenVisnam.toggleCard('${card}')"`} data-card="${card}"><span>${rankLabel(parsed.rank)}</span><i>${suitLabel(parsed.suit)}</i><b>${suitLabel(parsed.suit)}</b></button>`;
}

function actionId() {
  return globalThis.crypto?.randomUUID?.() || `act_${Date.now()}_${Math.random().toString(36).slice(2)}`;
}

async function callGameApi(action, payload = {}) {
  const user = await ensureAuth();
  const token = await user.getIdToken();
  const response = await fetch('/api/tienlen', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ action, tableId: activeTableId, ...payload }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(result.error || 'Máy chủ không phản hồi.');
    error.status = response.status;
    throw error;
  }
  return result;
}

async function playerId() {
  return (await ensureAuth()).uid;
}

function tableTemplate(config) {
  return {
    id: config.id,
    name: config.name,
    type: 'tienlen',
    status: 'waiting',
    stake: config.stake,
    minBalance: config.minBalance,
    maxPlayers: MAX_PLAYERS,
    vip: !!config.vip,
    hostUid: '',
    players: {},
    roundNo: 0,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

function normalizeTable(table, config) {
  table ||= tableTemplate(config);
  table.name = config.name;
  table.type = 'tienlen';
  table.stake = config.stake;
  table.minBalance = config.minBalance;
  table.maxPlayers = MAX_PLAYERS;
  table.vip = !!config.vip;
  table.players ||= {};
  const players = activePlayers(table);
  if (!players.some(([uid]) => uid === table.hostUid)) table.hostUid = players[0]?.[0] || '';
  if (!players.length && table.status !== 'waiting') table.status = 'waiting';
  return table;
}

async function ensureTables() {
  await Promise.all(TABLES.map(async (config) => {
    const tableRef = ref(gameDb, `tienLenTables/${config.id}`);
    const snapshot = await get(tableRef);
    if (!snapshot.exists()) await set(tableRef, tableTemplate(config));
  }));
}

function tableCard(config, table, spectatorCount = 0) {
  const count = activePlayers(table).length;
  const state = table?.status === 'playing' ? 'Đang chơi' : count ? 'Đang chờ' : 'Bàn trống';
  return `<article class="tlv-table-card ${config.vip ? 'vip' : ''}">
    <div class="tlv-table-glow"></div>
    <header><span class="tlv-table-icon">${config.icon}</span><div><small>${config.vip ? 'PHÒNG ĐẶC QUYỀN' : 'TIẾN LÊN VISNAM'}</small><h4>${esc(config.name)}</h4></div></header>
    <div class="tlv-stake"><span>Mức cược</span><strong>${money(config.stake)} Ⓥ</strong></div>
    <div class="tlv-table-meta"><span>👥 ${count}/${MAX_PLAYERS}</span><span>👁 ${spectatorCount} đang xem</span><span>💰 Cần ${money(config.minBalance)} Ⓥ</span><span class="${table?.status === 'playing' ? 'playing' : ''}">● ${state}</span></div>
    <div class="tlv-table-actions"><button type="button" class="watch" onclick="TienLenVisnam.watch('${config.id}')">👁 XEM</button><button type="button" ${count >= MAX_PLAYERS ? 'disabled' : ''} onclick="TienLenVisnam.join('${config.id}')">${count >= MAX_PLAYERS ? 'BÀN ĐÃ ĐỦ' : table?.status === 'playing' ? 'CHỜ VÁN SAU' : 'VÀO BÀN'}</button></div>
  </article>`;
}

function renderLobby(tables = {}, spectators = {}) {
  const mount = document.getElementById('tienLenLobbyMount');
  if (!mount || activeTableId) return;
  const balanceText = myWallet ? (myWallet.unlimited ? '💰 Vô hạn' : `💰 ${money(myWallet.balance)} Ⓥ`) : '...';
  mount.innerHTML = `<section class="tlv-lobby">
    <div class="tlv-lobby-head">
      <div>
        <span class="tlv-brand-logo"><img src="assets/logo-tienlen-visnam.svg" alt="Logo Tiến Lên Visnam"></span>
        <div>
          <small>GAME BÀI DÂN GIAN</small>
          <h3>Tiến Lên Visnam</h3>
          <p>4 bàn cố định · Người vào đầu tiên làm chủ phòng · 2–4 người có thể bắt đầu</p>
        </div>
      </div>
      <div class="tlv-lobby-head-right">
        <div class="tlv-lobby-balance"><span>Ví của bạn:</span><strong id="tlvLobbyMyBalance">${balanceText}</strong></div>
        <strong>Không được về bằng Heo 🐷</strong>
      </div>
    </div>
    <div class="tlv-table-grid">${TABLES.map((config) => tableCard(config, tables[config.id], Object.keys(spectators[config.id] || {}).length)).join('')}</div>
  </section>`;
}

function playerBadge(uid, table, game, position) {
  const meId = game.myUid || '';
  const isHost = table.hostUid === meId;
  const canKick = isHost && uid !== meId && game.status !== 'playing';
  const player = table.players?.[uid] || {};
  const count = Number(game.handCounts?.[uid] || 0);
  const rank = game.finishers?.indexOf(uid) + 1;
  const passed = !!game.passed?.[uid];
  const active = game.turnUid === uid;
  const isMe = uid === meId;
  return `<div class="tlv-player tlv-player-${position} ${active ? 'active' : ''} ${rank ? 'finished' : ''}">
    <div class="tlv-player-avatar">${avatarHtml(resolveAvatar(player), player.name)} ${uid === table.hostUid ? '<em>♛</em>' : ''}</div>
    <div class="tlv-player-info">
      <strong>${esc(player.name || 'Người chơi')}${isMe ? ' (Bạn)' : ''}</strong>
      <small>${rank ? `🏆 Hạng ${rank}` : passed ? 'Đã bỏ lượt' : `${count} lá`}</small>
    </div>
    ${!rank ? `<div class="tlv-card-stack" aria-label="${count} lá bài">${Array.from({ length: Math.min(count, 8) }, (_, index) => `<i style="--i:${index}"></i>`).join('')}<b>${count}</b></div>` : ''}
    ${canKick ? `<button type="button" class="tlv-kick-btn" title="Kick ${esc(player.name || 'người chơi')}" onclick="TienLenVisnam.kick('${uid}')">✕</button>` : ''}
  </div>`;
}

function selectionHint(game, isMyTurn) {
  if (!selectedCards.size) return isMyTurn ? 'Chọn bài để đánh' : 'Đang chờ đối thủ…';
  const play = classifyPlay([...selectedCards]);
  return play ? `${playLabel(play.type)} · ${play.length} lá` : 'Bộ bài chưa hợp lệ';
}

function playChopSound() {
  if (localStorage.getItem('game_sound_muted') === 'true') return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') ctx.resume();

    // 1. Boom sound (low frequency punch)
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(180, ctx.currentTime);
    osc1.frequency.exponentialRampToValueAtTime(35, ctx.currentTime + 0.35);
    gain1.gain.setValueAtTime(0.7, ctx.currentTime);
    gain1.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.35);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start();
    osc1.stop(ctx.currentTime + 0.35);

    // 2. High slash / metallic slice
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'sawtooth';
    osc2.frequency.setValueAtTime(950, ctx.currentTime);
    osc2.frequency.exponentialRampToValueAtTime(240, ctx.currentTime + 0.22);
    gain2.gain.setValueAtTime(0.4, ctx.currentTime);
    gain2.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.22);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start();
    osc2.stop(ctx.currentTime + 0.22);

    // 3. Victory chord chime
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime + 0.07 * i);
      gain.gain.setValueAtTime(0.2, ctx.currentTime + 0.07 * i);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.07 * i + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + 0.07 * i);
      osc.stop(ctx.currentTime + 0.07 * i + 0.35);
    });
  } catch (e) {}
}

function triggerChopEffect(chopperName, victimName, isHeo = true) {
  const felt = document.querySelector('.tlv-game-felt');
  if (!felt) return;

  // Rung bàn tạo cảm giác lực chém
  felt.classList.remove('tlv-felt-shake');
  void felt.offsetWidth;
  felt.classList.add('tlv-felt-shake');
  setTimeout(() => felt.classList.remove('tlv-felt-shake'), 650);

  // Phát âm thanh chặt
  playChopSound();

  // Xóa hiệu ứng cũ nếu còn
  felt.querySelectorAll('.tlv-chop-overlay').forEach((el) => el.remove());

  // Tạo overlay hiệu ứng Chặt
  const overlay = document.createElement('div');
  overlay.className = 'tlv-chop-overlay';
  overlay.innerHTML = `
    <div class="tlv-chop-box">
      <div class="tlv-chop-slash"></div>
      <div class="tlv-chop-icon">${isHeo ? '🐷⚡⚔️' : '💥💣🔥'}</div>
      <div class="tlv-chop-title">${isHeo ? 'CHẶT HEO!' : 'CHẶT HÀNG!'}</div>
      <div class="tlv-chop-desc">
        <span class="chopper">${esc(chopperName)}</span>
        <em>⚔️ chặt ⚔️</em>
        <span class="victim">${esc(victimName || 'Đối thủ')}</span>
      </div>
    </div>
  `;
  felt.appendChild(overlay);

  setTimeout(() => {
    overlay.classList.add('fade-out');
    setTimeout(() => overlay.remove(), 400);
  }, 1800);
}

function announceResolvedEvent(game, table) {
  const event = game.lastEvent;
  if (!event || Number(event.no || 0) <= lastAnnouncedAction) return;
  lastAnnouncedAction = Number(event.no || 0);
  const name = table.players?.[event.uid]?.name || 'Người chơi';
  if (event.type === 'instantWin') {
    toast(`🐉 ${name} tới trắng SẢNH RỒNG 3–A!`, 'success');
    return;
  }
  if (event.type !== 'play') return;
  const victimName = event.victimUid ? (table.players?.[event.victimUid]?.name || 'Đối thủ') : '';
  if (event.chopped) {
    const isHeo = event.previousPlay && parseCard(event.previousPlay.cards?.[0] || '3S').rank === 15;
    setTimeout(() => {
      triggerChopEffect(name, victimName, isHeo);
      const gained = Number(event.coinEffects?.[event.uid] || 0);
      const lost = Number(event.coinEffects?.[event.victimUid] || 0);
      toast(`💥 ${name} ${gained >= 0 ? '+' : ''}${money(gained)} Ⓥ · ${victimName} ${lost >= 0 ? '+' : ''}${money(lost)} Ⓥ`, 'success');
    }, 150);
  }
  if (event.finishedRank) {
    clearTimeout(resultRevealTimer);
    resultRevealTimer = setTimeout(() => {
      const hasSettled = Object.prototype.hasOwnProperty.call(game.scores || {}, event.uid);
      const delta = hasSettled ? Number(game.scores[event.uid] || 0) : Number(event.rankDelta || 0);
      toast(`🏆 ${name} về hạng ${event.finishedRank}: ${delta >= 0 ? '+' : ''}${money(delta)} Ⓥ${hasSettled ? '' : ' (tạm tính)'}`, 'success');
      if (activeTableId) renderRoom(table, game.myUid || '');
    }, 950);
  }
}

function renderGame(table, meId) {
  const mount = document.getElementById('tienLenLobbyMount');
  if (!mount) return;
  const game = table.publicGame;
  game.myUid = meId;
  const order = game.order || [];
  const myIndex = order.indexOf(meId);
  const rotated = myIndex >= 0 ? [...order.slice(myIndex + 1), ...order.slice(0, myIndex)] : order.filter((uid) => uid !== meId);
  const positions = rotated.length === 1 ? ['top'] : rotated.length === 2 ? ['left', 'right'] : ['left', 'top', 'right'];
  const isMyTurn = game.status === 'playing' && game.turnUid === meId;
  const isSpectator = activeMode === 'spectator' || !order.includes(meId);
  const centerCards = game.currentPlay?.cards || [];
  const scores = game.scores || {};
  const scoreDetails = Array.isArray(game.scoreDetails) ? game.scoreDetails : [];
  const transferred = Object.values(scores).filter((value) => Number(value) > 0).reduce((sum, value) => sum + Number(value || 0), 0);
  const detailHtml = (uid) => scoreDetails.filter((row) => row.uid === uid).map((row) => `<li><span>${esc(row.label || 'Phát sinh')}</span><b class="${Number(row.delta || 0) >= 0 ? 'plus' : 'minus'}">${Number(row.delta || 0) > 0 ? '+' : ''}${money(row.delta || 0)}</b></li>`).join('');
  const revealResult = game.status === 'finished' && Date.now() - Number(game.lastEvent?.at || 0) >= 900;
  const instantTitle = game.instantWin?.type === 'dragonStraight' ? '<p class="tlv-instant-win">🐉 TỚI TRẮNG — SẢNH RỒNG 3–A</p>' : '';
  const result = revealResult ? `<div class="tlv-result-panel"><h4>QUYẾT TOÁN VÁN ĐẤU</h4>${instantTitle}${(game.finishers || []).map((uid, index) => `<div class="tlv-result-player"><div><span>${index + 1}. ${esc(table.players?.[uid]?.name || 'Người chơi')}</span><strong class="${Number(scores[uid] || 0) >= 0 ? 'plus' : 'minus'}">${Number(scores[uid] || 0) > 0 ? '+' : ''}${money(scores[uid] || 0)} ⓥ</strong></div>${detailHtml(uid) ? `<ul>${detailHtml(uid)}</ul>` : ''}</div>`).join('')}<div class="tlv-result-total"><span>Tổng coin luân chuyển</span><strong>${money(transferred)} ⓥ</strong></div><small>Tổng cộng/trừ toàn ván: 0 ⓥ</small>${table.hostUid === meId ? '<button type="button" onclick="TienLenVisnam.backToWaiting()">Tiếp tục tại bàn</button>' : '<small>Đang chờ chủ phòng mở ván tiếp theo…</small>'}</div>` : '';
  const myBalanceStr = myWallet ? (myWallet.unlimited ? 'Vô hạn' : `${money(myWallet.balance)} Ⓥ`) : '...';
  mount.innerHTML = `<section class="tlv-game ${table.vip ? 'vip' : ''}">
    <header>
      <button type="button" onclick="TienLenVisnam.leave()">← Rời bàn</button>
      <div><small>${table.vip ? 'ROYAL VIP' : 'TIẾN LÊN VISNAM'}</small><h3>${esc(table.name)}</h3></div>
      <div class="tlv-game-header-meta">
        <div class="tlv-game-wallet-tag"><small>Ví của bạn</small><strong>💰 ${myBalanceStr}</strong></div>
        <div class="tlv-game-stake"><small id="tlvTurnSeconds">30 GIÂY</small><strong>${money(table.stake)} Ⓥ</strong></div>
      </div>
    </header>
    <main class="tlv-game-felt">
      ${rotated.map((uid, index) => playerBadge(uid, table, game, positions[index])).join('')}
      <div class="tlv-play-zone ${game.lastEvent?.type === 'play' ? 'dealing' : ''}">
        ${centerCards.length ? `<small>${esc(table.players?.[game.currentPlay.playerUid]?.name || '')} · ${playLabel(game.currentPlay.type)}</small><div class="tlv-center-cards">${centerCards.map((card) => cardHtml(card, { small: true, disabled: true })).join('')}</div>` : '<div class="tlv-lead-prompt">Mở vòng mới</div>'}
      </div>
      ${result || ''}
    </main>
    <footer class="tlv-hand-area ${isSpectator ? 'spectator' : ''}">
      ${isSpectator ? `<div class="tlv-spectator-bar"><div><strong>👁 ĐANG XEM BÀN</strong><small>Bạn chỉ nhận bài công khai đã đánh, không nhận bài trên tay của người chơi.</small></div>${activePlayers(table).length < MAX_PLAYERS && table.status !== 'playing' ? `<button type="button" onclick="TienLenVisnam.join('${table.id}')">THAM GIA CHƠI</button>` : ''}</div>` : `
      <div class="tlv-self-line"><div><strong>${esc(table.players?.[meId]?.name || 'Bạn')}</strong><small>${game.finishers?.includes(meId) ? `Đã về hạng ${game.finishers.indexOf(meId) + 1}` : isMyTurn ? '● Đến lượt bạn' : 'Đang chờ lượt'}</small></div><span class="tlv-self-hand-count">${privateHand.length} lá bài</span></div>
      <div class="tlv-my-hand">${privateHand.length ? sortCards(privateHand).map((card) => cardHtml(card, { disabled: !isMyTurn })).join('') : '<div class="tlv-hand-empty">Bạn đã đánh hết bài</div>'}</div>
      <div class="tlv-controls"><span class="tlv-selection-hint ${selectedCards.size && !classifyPlay([...selectedCards]) ? 'invalid' : ''}">${selectionHint(game, isMyTurn)}</span><button type="button" class="pass" ${!isMyTurn || !game.currentPlay || actionBusy ? 'disabled' : ''} onclick="TienLenVisnam.pass()">BỎ LƯỢT</button><button type="button" class="play" ${!isMyTurn || !selectedCards.size || actionBusy ? 'disabled' : ''} onclick="TienLenVisnam.play()">${actionBusy ? 'ĐANG XỬ LÝ…' : 'ĐÁNH BÀI'}</button></div>`}
    </footer>
  </section>`;
  announceResolvedEvent(game, table);
  refreshTurnTimer();
  if (game.status === 'finished' && !revealResult) {
    clearTimeout(resultRevealTimer);
    resultRevealTimer = setTimeout(() => activeTableId && renderGame(table, meId), Math.max(50, 920 - (Date.now() - Number(game.lastEvent?.at || 0))));
  }
}

function refreshTurnTimer() {
  const element = document.getElementById('tlvTurnSeconds');
  const game = currentTable?.publicGame;
  if (!element || !game || game.status !== 'playing') return;
  const seconds = Math.max(0, Math.ceil((Number(game.turnDeadline || 0) - Date.now()) / 1000));
  element.textContent = `${seconds} GIÂY`;
  element.classList.toggle('urgent', seconds <= 5);
  const deadline = Number(game.turnDeadline || 0);
  if (deadline !== timeoutDeadlineKey) {
    timeoutDeadlineKey = deadline;
    timeoutRetryAt = 0;
  }
  // Chỉ một máy cố định trong bàn được quyền báo hết giờ. Trước đây mọi máy
  // cùng gửi `timeout`, tạo hàng loạt request 409 và có thể đẩy lượt đúng lúc
  // người chơi bấm lá cuối.
  const timeoutLeader = game.order?.[0];
  if (
    seconds === 0 &&
    activeMode === 'player' &&
    sessionUid &&
    sessionUid === timeoutLeader &&
    !timeoutClaiming &&
    Date.now() >= timeoutRetryAt
  ) {
    timeoutClaiming = true;
    // Avoid every 500 ms request loop when the client clock runs ahead of the
    // server or a stale table is being repaired.
    timeoutRetryAt = Date.now() + 2500;
    // ID ổn định khiến nhiều tab của cùng tài khoản trở thành retry idempotent
    // thay vì nhiều thao tác timeout cạnh tranh nhau.
    const timeoutActionId = `timeout_${String(game.id || '').slice(-48)}_${Number(game.actionNo || 0)}`;
    callGameApi('timeout', { actionId: timeoutActionId }).catch(() => {})
      .finally(() => { timeoutClaiming = false; });
  }
}

function renderRoom(table, meId) {
  const mount = document.getElementById('tienLenLobbyMount');
  if (!mount) return;
  if (table.publicGame?.id && (table.status === 'playing' || table.publicGame.status === 'finished')) {
    renderGame(table, meId);
    return;
  }
  const config = configFor(table.id);
  const players = activePlayers(table);
  const isHost = table.hostUid === meId;
  const isSpectator = activeMode === 'spectator';
  const seats = Array.from({ length: MAX_PLAYERS }, (_, index) => {
    const [uid, player] = players[index] || [];
    const canKick = (isHost || profile().isAdmin) && uid && uid !== meId && table.status !== 'playing';
    return `<div class="tlv-seat ${uid === table.hostUid ? 'host' : ''}">${player
      ? `<div class="tlv-avatar">${avatarHtml(resolveAvatar(player), player.name)}</div><strong>${esc(player.name || 'Người chơi')}</strong><small>${uid === table.hostUid ? '👑 Chủ phòng' : 'Đã vào bàn'}</small>${canKick ? `<button type="button" class="tlv-kick-btn" title="Kick ${esc(player.name || 'người chơi')}" onclick="TienLenVisnam.kick('${uid}')">✕ Kick</button>` : ''}`
      : '<div class="tlv-avatar empty"><span class="tlv-avatar-fallback">＋</span></div><strong>Ghế trống</strong><small>Đang chờ người chơi</small>'}</div>`;
  }).join('');
  const myBalanceStr = myWallet ? (myWallet.unlimited ? 'Vô hạn' : `${money(myWallet.balance)} Ⓥ`) : '...';
  mount.innerHTML = `<section class="tlv-room ${config?.vip ? 'vip' : ''}">
    <header>
      <button type="button" onclick="TienLenVisnam.leave()">← Rời bàn</button>
      <div class="tlv-room-brand">
        <img src="assets/logo-tienlen-visnam.svg" alt="Tiến Lên Visnam">
        <span><small>${config?.vip ? 'ROYAL VIP' : 'TIẾN LÊN VISNAM'}</small><h3>${esc(table.name)}</h3></span>
      </div>
      <div class="tlv-room-header-meta">
        <div class="tlv-my-balance-tag"><small>Ví của bạn</small><strong>💰 ${myBalanceStr}</strong></div>
        <div class="tlv-table-stake-tag"><small>Mức cược</small><strong>${money(table.stake)} Ⓥ / ván</strong></div>
      </div>
    </header>
    <div class="tlv-felt"><div class="tlv-seats">${seats}</div><div class="tlv-center-mark"><img src="assets/logo-tienlen-visnam.svg" alt=""><span>V</span><small>VISNAM</small></div></div>
    <footer><div><strong>${isSpectator ? '👁 Bạn đang xem bàn' : players.length < 2 ? 'Đang chờ thêm người…' : isHost ? 'Bạn có thể bắt đầu ván' : 'Đang chờ chủ phòng bắt đầu'}</strong><small>${isSpectator ? 'Chế độ xem không chiếm ghế và không được nhận bài riêng.' : 'Người vào bàn đầu tiên tự động trở thành chủ phòng.'}</small></div>${isSpectator ? `<button type="button" class="watch-join" ${players.length >= MAX_PLAYERS ? 'disabled' : ''} onclick="TienLenVisnam.join('${table.id}')">THAM GIA CHƠI</button>` : isHost && table.status === 'starting' ? `<button type="button" class="tlv-cancel-btn" ${actionBusy ? 'disabled' : ''} onclick="TienLenVisnam.cancel()">${actionBusy ? 'ĐANG HỦY…' : '⚠️ HỦY VÁN BỊ TREO'}</button>` : isHost ? `<button type="button" ${players.length < 2 || table.status !== 'waiting' || actionBusy ? 'disabled' : ''} onclick="TienLenVisnam.start()">${actionBusy ? 'ĐANG CHIA BÀI…' : '▶ BẮT ĐẦU'}</button>` : ''}</footer>
  </section>`;
}

async function joinTable(id) {
  const config = configFor(id);
  if (!config) throw new Error('Bàn không tồn tại.');
  const currentProfile = profile();
  const wallet = await ensureWallet(currentProfile);
  if (!wallet.unlimited && Number(wallet.balance || 0) < config.minBalance) {
    throw new Error(`Bạn cần ít nhất ${money(config.minBalance)} VisCoin để vào ${config.name}.`);
  }
  const uid = await playerId();
  sessionUid = uid;
  const tableRef = ref(gameDb, `tienLenTables/${id}`);
  const before = (await get(tableRef)).val();
  if (!before) throw new Error('Bàn chưa sẵn sàng. Vui lòng thử lại.');
  const existing = before.players?.[uid];
  if (!existing && activePlayers(before).length >= MAX_PLAYERS) throw new Error('Bàn đã đủ 4 người.');
  if (!existing && before.status !== 'waiting') throw new Error('Bàn đang bắt đầu hoặc ván đang diễn ra. Bạn có thể tham gia sau.');
  await callGameApi('join', {
    tableId: id,
    accountId: currentProfile.accountId || uid,
    name: currentProfile.name || currentProfile.username || 'Người chơi',
    avatar: currentProfile.avatar || '👤',
  });
  activeTableId = id;
  activeMode = 'player';
  document.body.classList.add('tienlen-game-active');
  lobbyStops.forEach((stop) => stop());
  lobbyStops = [];
  roomStop?.();
  roomStop = onValue(tableRef, (snapshot) => {
    const table = snapshot.val();
    if (table) {
      if (activeMode === 'player' && !table.players?.[uid] && !forcedLeaving) {
        forcedLeaving = true;
        toast('Bạn đã rời hoặc được đưa ra khỏi bàn.');
        leaveTable().finally(() => { forcedLeaving = false; });
        return;
      }
      currentTable = table;
      const hostMissing = table.hostUid && !table.players?.[table.hostUid];
      const gamePlayerMissing = table.publicGame?.status === 'playing'
        && (table.publicGame.order || []).some((playerUid) => !table.players?.[playerUid]);
      if ((hostMissing || gamePlayerMissing) && !repairClaiming) {
        repairClaiming = true;
        callGameApi('repair', { tableId: id }).catch(() => {}).finally(() => { repairClaiming = false; });
      }
      selectedCards = new Set([...selectedCards].filter((card) => privateHand.includes(card)));
      renderRoom(table, uid);
    }
  });
  privateHandStop?.();
  privateHandStop = onValue(ref(gameDb, `tienLenHands/${id}/${uid}`), (snapshot) => {
    const value = snapshot.val();
    privateHand = Array.isArray(value?.cards) ? value.cards : [];
    selectedCards = new Set([...selectedCards].filter((card) => privateHand.includes(card)));
    if (currentTable) renderRoom(currentTable, uid);
  });
  // Tự thoát khỏi bàn khi mất kết nối (Firebase xử lý phía server)
  const playerRef = ref(gameDb, `tienLenTables/${id}/players/${uid}`);
  playerDisconnect = onDisconnect(playerRef);
  await playerDisconnect.remove();
  clearInterval(gameTimer);
  gameTimer = setInterval(refreshTurnTimer, 500);
}

async function watchTable(id) {
  const config = configFor(id);
  if (!config) throw new Error('Bàn không tồn tại.');
  const uid = await playerId();
  sessionUid = uid;
  const currentProfile = profile();
  const spectatorRef = ref(gameDb, `tienLenSpectators/${id}/${uid}`);
  await set(spectatorRef, {
    uid,
    accountId: currentProfile.accountId || uid,
    name: currentProfile.name || currentProfile.username || 'Người xem',
    joinedAt: Date.now(),
  });
  onDisconnect(spectatorRef).remove().catch(() => {});
  activeTableId = id;
  activeMode = 'spectator';
  privateHand = [];
  selectedCards.clear();
  document.body.classList.add('tienlen-game-active');
  lobbyStops.forEach((stop) => stop());
  lobbyStops = [];
  roomStop?.();
  roomStop = onValue(ref(gameDb, `tienLenTables/${id}`), (snapshot) => {
    const table = snapshot.val();
    if (table) {
      currentTable = table;
      renderRoom(table, uid);
    }
  });
  clearInterval(gameTimer);
  gameTimer = setInterval(refreshTurnTimer, 500);
}

async function leaveTable() {
  if (!activeTableId) return;
  if (activeMode === 'spectator') {
    const id = activeTableId;
    const uid = await playerId();
    await set(ref(gameDb, `tienLenSpectators/${id}/${uid}`), null).catch(() => {});
    roomStop?.();
    roomStop = null;
    activeTableId = '';
    activeMode = '';
    sessionUid = '';
    currentTable = null;
    document.body.classList.remove('tienlen-game-active');
    clearInterval(gameTimer);
    gameTimer = null;
    await mountLobby();
    return;
  }
  const id = activeTableId;
  const uid = await playerId();
  await playerDisconnect?.cancel().catch(() => {});
  playerDisconnect = null;
  try {
    await callGameApi('leave', { tableId: id });
  } catch (error) {
    // A leave request may finish in Firebase just after Vercel returns 504.
    // Verify the authoritative seat before showing a misleading server error.
    let seatSnapshot;
    try {
      seatSnapshot = await get(ref(gameDb, `tienLenTables/${id}/players/${uid}`));
    } catch {
      throw error;
    }
    if (seatSnapshot.exists()) throw error;
  }
  roomStop?.();
  roomStop = null;
  privateHandStop?.();
  privateHandStop = null;
  privateHand = [];
  selectedCards.clear();
  currentTable = null;
  clearInterval(gameTimer);
  gameTimer = null;
  activeTableId = '';
  activeMode = '';
  sessionUid = '';
  playerDisconnect = null;
  document.body.classList.remove('tienlen-game-active');
  await mountLobby();
}

async function startTable() {
  if (!activeTableId || actionBusy) return;
  actionBusy = true;
  if (currentTable) renderRoom(currentTable, await playerId());
  try {
    await callGameApi('start');
    selectedCards.clear();
    toast('Đã chia bài. Ván đấu bắt đầu!', 'success');
  } finally {
    actionBusy = false;
  }
}

async function playSelected() {
  if (actionBusy || !selectedCards.size) return;
  actionBusy = true;
  const cards = [...selectedCards];
  if (currentTable) renderRoom(currentTable, await playerId());
  try {
    await callGameApi('play', { actionId: actionId(), cards });
    selectedCards.clear();
  } finally {
    actionBusy = false;
    if (currentTable) renderRoom(currentTable, await playerId());
  }
}

async function passSelected() {
  if (actionBusy) return;
  actionBusy = true;
  selectedCards.clear();
  if (currentTable) renderRoom(currentTable, await playerId());
  try {
    await callGameApi('pass', { actionId: actionId() });
  } finally {
    actionBusy = false;
    if (currentTable) renderRoom(currentTable, await playerId());
  }
}

function toggleCard(card) {
  if (!privateHand.includes(card)) return;
  if (selectedCards.has(card)) selectedCards.delete(card);
  else selectedCards.add(card);
  playerId().then((uid) => currentTable && renderRoom(currentTable, uid));
}

async function backToWaiting() {
  if (!currentTable || currentTable.publicGame?.status !== 'finished') return;
  selectedCards.clear();
  privateHand = [];
  await callGameApi('reset');
}

async function cancelStuckGame() {
  if (!activeTableId || actionBusy) return;
  actionBusy = true;
  const meId = await playerId();
  if (currentTable) renderRoom(currentTable, meId);
  try {
    await callGameApi('cancel');
    selectedCards.clear();
    privateHand = [];
    toast('Ván bị treo đã được hủy. Tiền cược được hoàn lại.', 'success');
  } finally {
    actionBusy = false;
    if (currentTable) renderRoom(currentTable, await playerId());
  }
}

async function kickTablePlayer(targetUid) {
  if (!targetUid || !activeTableId) return;
  await callGameApi('kick', { targetUid });
}

async function mountLobby() {
  const mount = document.getElementById('tienLenLobbyMount');
  if (!mount || activeTableId) return;
  if (window.canPlayGameType?.('tienlen') === false) {
    mount.innerHTML = '';
    return;
  }
  listenMyWallet();
  await ensureTables();
  lobbyStops.forEach((stop) => stop());
  lobbyStops = [];
  const tables = {};
  const spectators = {};
  TABLES.forEach((config) => {
    const stop = onValue(ref(gameDb, `tienLenTables/${config.id}`), (snapshot) => {
      tables[config.id] = snapshot.val() || tableTemplate(config);
      renderLobby(tables, spectators);
    });
    lobbyStops.push(stop);
    const spectatorStop = onValue(ref(gameDb, `tienLenSpectators/${config.id}`), (snapshot) => {
      spectators[config.id] = snapshot.val() || {};
      renderLobby(tables, spectators);
    });
    lobbyStops.push(spectatorStop);
  });
}

function close() {
  const leavingTableId = activeTableId;
  const leavingMode = activeMode;
  if (leavingMode === 'spectator' && leavingTableId) {
    playerId().then((uid) => set(ref(gameDb, `tienLenSpectators/${leavingTableId}/${uid}`), null)).catch(() => {});
  } else if (leavingMode === 'player' && leavingTableId) {
    // Switching away from Giải Trí previously detached only local listeners,
    // leaving a permanent occupied seat in Firebase. Release it server-side.
    playerDisconnect?.cancel().catch(() => {});
    playerDisconnect = null;
    callGameApi('leave', { tableId: leavingTableId }).catch((error) => {
      console.warn('Tiến Lên: không thể giải phóng ghế khi đóng màn hình', error);
    });
  }
  walletStop?.();
  walletStop = null;
  lobbyStops.forEach((stop) => stop());
  lobbyStops = [];
  roomStop?.();
  roomStop = null;
  privateHandStop?.();
  privateHandStop = null;
  privateHand = [];
  selectedCards.clear();
  currentTable = null;
  clearInterval(gameTimer);
  gameTimer = null;
  activeTableId = '';
  activeMode = '';
  sessionUid = '';
  document.body.classList.remove('tienlen-game-active');
}

window.TienLenVisnam = {
  mountLobby,
  close,
  join: (id) => joinTable(id).catch((error) => toast(error.message)),
  watch: (id) => watchTable(id).catch((error) => toast(error.message)),
  leave: () => leaveTable().catch((error) => toast(error.message)),
  start: () => startTable().catch((error) => toast(error.message)),
  play: () => playSelected().catch((error) => toast(error.message)),
  pass: () => passSelected().catch((error) => toast(error.message)),
  toggleCard,
  backToWaiting: () => backToWaiting().catch((error) => toast(error.message)),
  kick: (uid) => kickTablePlayer(uid).catch((error) => toast(error.message)),
  cancel: () => cancelStuckGame().catch((error) => toast(error.message)),
};
