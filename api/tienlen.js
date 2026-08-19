import crypto from 'node:crypto';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getDatabase } from 'firebase-admin/database';
import {
  createDeck,
  createGame,
  calculateScores,
  calculateScoreBreakdown,
  passTurn,
  playCards,
  publicGame,
  timeoutTurn,
} from '../scripts/games/tienlen-engine.js';

const DATABASE_URL = 'https://ky-thuat-02-default-rtdb.asia-southeast1.firebasedatabase.app';
const TABLE_CONFIG = {
  'tienlen-binh-dan': { stake: 10, minBalance: 100 },
  'tienlen-pho-thi': { stake: 50, minBalance: 500 },
  'tienlen-cao-thu': { stake: 200, minBalance: 2000 },
  'tienlen-vip': { stake: 1000, minBalance: 10000 },
};
const TURN_MS = 30000;

// Leaving an active table can legitimately need two Firebase transactions
// (refund escrow + reset table). Fifteen seconds caused a 504 even when the
// cleanup completed successfully in Firebase.
export const config = { regions: ['sin1'], maxDuration: 30 };

function serviceAccount() {
  const raw = process.env.FIREBASE_GAME_SERVICE_ACCOUNT_JSON;
  if (!raw) throw new Error('Thiếu biến môi trường FIREBASE_GAME_SERVICE_ACCOUNT_JSON.');
  const parsed = JSON.parse(raw.trim().startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8'));
  if (parsed.private_key) parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
  return parsed;
}

function adminApp() {
  return getApps().find((app) => app.name === 'tienlen-game-admin') || initializeApp({
    credential: cert(serviceAccount()),
    databaseURL: DATABASE_URL,
  }, 'tienlen-game-admin');
}

function cleanId(value, min = 2, max = 100) {
  const text = String(value || '').trim();
  return new RegExp(`^[a-zA-Z0-9_-]{${min},${max}}$`).test(text) ? text : '';
}

function cleanText(value, max = 80) {
  return String(value || '').trim().slice(0, max);
}

function cleanAccountId(value, fallback) {
  return cleanText(value || fallback, 160).replace(/[\u0000-\u001F\u007F.#$[\]\/]/g, '_').replace(/_+/g, '_') || fallback;
}

function activePlayers(table) {
  return Object.entries(table?.players || {})
    .filter(([, player]) => !player.leftAt)
    .sort((a, b) => Number(a[1].joinedAt || 0) - Number(b[1].joinedAt || 0));
}

function secureDeck() {
  const deck = createDeck();
  for (let index = deck.length - 1; index > 0; index -= 1) {
    const swapIndex = crypto.randomInt(index + 1);
    [deck[index], deck[swapIndex]] = [deck[swapIndex], deck[index]];
  }
  return deck;
}

function trimEvents(game, limit = 80) {
  if (game.events?.length > limit) game.events = game.events.slice(-limit);
  if (game.processedActions && Object.keys(game.processedActions).length > limit) {
    const keep = Object.entries(game.processedActions).sort((a, b) => Number(a[1]) - Number(b[1])).slice(-limit);
    game.processedActions = Object.fromEntries(keep);
  }
}

function normalizeLegacyGame(game) {
  // Older deployed games did not persist every collection. The engine uses
  // push/includes on these values, so normalize them before every action.
  game.order = Array.isArray(game.order) ? game.order : [];
  game.events = Array.isArray(game.events) ? game.events : [];
  game.finishers = Array.isArray(game.finishers) ? game.finishers : [];
  game.hands ||= {};
  game.passed ||= {};
  game.playedCount ||= Object.fromEntries(game.order.map((uid) => [uid, 0]));
  game.processedActions ||= {};
  return game;
}

async function rebindStaleWalletSession(db, uid, accountId, playerName) {
  const walletRef = db.ref(`coinSystem/wallets/${accountId}`);
  const walletSnapshot = await walletRef.get();
  const wallet = walletSnapshot.val();
  if (!wallet || String(wallet.gameUid || '') === uid) return;
  if (String(wallet.accountId || '') !== accountId || String(wallet.name || '').trim() !== String(playerName || '').trim()) {
    throw Object.assign(new Error('Thông tin tài khoản không khớp với ví VisCoin.'), { status: 409 });
  }
  const oldUid = String(wallet.gameUid || '');
  const tables = (await db.ref('tienLenTables').get()).val() || {};
  const staleSeats = oldUid ? Object.entries(tables).filter(([, table]) => (
    table?.players?.[oldUid] && !table.players[oldUid].leftAt
  )) : [];
  const unsafeSeat = staleSeats.find(([, table]) => (
    table.status !== 'waiting'
    || table.currentGameId
    || String(table.players[oldUid]?.accountId || '') !== accountId
  ));
  if (unsafeSeat) {
    throw Object.assign(new Error('Ví VisCoin đang được dùng trong một ván Tiến Lên khác. Hãy kết thúc hoặc hủy ván cũ trước.'), { status: 409 });
  }
  let failure = '';
  const result = await walletRef.transaction((current) => {
    // Admin transactions can invoke the updater once with an empty local
    // cache. Reuse the snapshot already fetched instead of reporting a
    // non-existent wallet and aborting a valid reconnect.
    current ||= wallet;
    if (String(current.gameUid || '') !== oldUid) { failure = 'Phiên ví vừa thay đổi, vui lòng thử lại.'; return; }
    if (String(current.accountId || '') !== accountId || String(current.name || '').trim() !== String(playerName || '').trim()) {
      failure = 'Thông tin tài khoản không khớp với ví VisCoin.'; return;
    }
    current.gameUid = uid;
    current.updatedAt = Date.now();
    return current;
  }, undefined, false);
  if (!result.committed || failure) throw Object.assign(new Error(failure || 'Không thể nối lại phiên ví VisCoin.'), { status: 409 });
  // A browser storage reset creates a new anonymous Firebase UID. Remove only
  // the verified, idle seat belonging to this same account so it can rejoin.
  for (const [staleTableId, staleTable] of staleSeats) {
    const remaining = activePlayers(staleTable).filter(([playerUid]) => playerUid !== oldUid);
    const updates = {
      [`players/${oldUid}`]: null,
      updatedAt: Date.now(),
    };
    if (staleTable.hostUid === oldUid) updates.hostUid = remaining[0]?.[0] || '';
    await db.ref(`tienLenTables/${staleTableId}`).update(updates);
  }
}

async function authenticate(req) {
  const header = String(req.headers.authorization || '');
  if (!header.startsWith('Bearer ')) throw Object.assign(new Error('Phiên chơi chưa được xác thực.'), { status: 401 });
  return getAuth(adminApp()).verifyIdToken(header.slice(7));
}

function checkOrigin(req) {
  const origin = String(req.headers.origin || '');
  const host = String(req.headers.host || '');
  if (!origin) return;
  try {
    if (new URL(origin).host !== host) throw new Error();
  } catch {
    throw Object.assign(new Error('Nguồn yêu cầu không hợp lệ.'), { status: 403 });
  }
}

async function reserveEscrow(db, game, table, config) {
  const stake = config.stake;
  const reserve = config.minBalance;
  const accountMap = game.accountMap;
  let failure = '';
  const coinRef = db.ref('coinSystem');
  const result = await coinRef.transaction((system) => {
    if (system == null) return null;
    system.wallets ||= {};
    system.tienLenEscrows ||= {};
    system.transactions ||= {};
    if (system.tienLenEscrows[game.id]) return system;
    for (const uid of game.order) {
      const accountId = accountMap[uid];
      const wallet = system.wallets[accountId];
      if (!wallet) { failure = `Ví của ${table.players[uid]?.name || 'người chơi'} chưa được khởi tạo.`; return; }
      if (String(wallet.gameUid || '') !== uid) { failure = `Phiên chơi của ${table.players[uid]?.name || 'người chơi'} không khớp với ví VisCoin.`; return; }
      if (!wallet.unlimited && Number(wallet.balance || 0) < reserve) {
        failure = `${table.players[uid]?.name || 'Người chơi'} không đủ ${reserve.toLocaleString('vi-VN')} VisCoin giữ cược.`;
        return;
      }
    }
    const escrow = { id: game.id, tableId: table.id, stake, reserve, players: {}, status: 'held', createdAt: Date.now() };
    for (const uid of game.order) {
      const accountId = accountMap[uid];
      const wallet = system.wallets[accountId];
      const debit = wallet.unlimited ? 0 : reserve;
      wallet.balance = Math.max(0, Number(wallet.balance || 0) - debit);
      wallet.updatedAt = Date.now();
      escrow.players[uid] = { accountId, amount: debit };
      system.transactions[`tienlen_hold_${game.id}_${uid}`] = {
        id: `tienlen_hold_${game.id}_${uid}`, accountId, name: wallet.name || table.players[uid]?.name || accountId,
        type: 'tienlen_hold', gameType: 'tienlen', tableId: table.id, matchId: game.id,
        delta: -debit, balanceAfter: wallet.unlimited ? null : wallet.balance, createdAt: Date.now(),
      };
    }
    system.tienLenEscrows[game.id] = escrow;
    return system;
  }, undefined, false);
  if (!result.committed || failure) throw Object.assign(new Error(failure || 'Không thể giữ cược cho ván đấu.'), { status: 409 });
}

async function refundEscrow(db, gameId, reason = 'orphaned') {
  if (!gameId) return false;
  let refunded = false;
  await db.ref('coinSystem').transaction((system) => {
    if (!system) return system;
    const escrow = system.tienLenEscrows?.[gameId];
    if (!escrow || escrow.status !== 'held') return system;
    system.transactions ||= {};
    for (const [uid, held] of Object.entries(escrow.players || {})) {
      const wallet = system.wallets?.[held.accountId];
      const amount = Number(held.amount || 0);
      if (!wallet || amount <= 0) continue;
      wallet.balance = Number(wallet.balance || 0) + amount;
      wallet.updatedAt = Date.now();
      system.transactions[`tienlen_refund_${gameId}_${uid}`] = {
        id: `tienlen_refund_${gameId}_${uid}`, accountId: held.accountId, name: wallet.name || held.accountId,
        type: 'tienlen_refund', gameType: 'tienlen', tableId: escrow.tableId, matchId: gameId,
        delta: amount, balanceAfter: wallet.balance, reason, createdAt: Date.now(),
      };
    }
    escrow.status = 'refunded';
    escrow.refundReason = reason;
    escrow.refundedAt = Date.now();
    refunded = true;
    return system;
  }, undefined, false);
  return refunded;
}

async function refundOrphanEscrows(db, tableId, activeGameId = '') {
  const snapshot = await db.ref('coinSystem/tienLenEscrows').get();
  const candidates = Object.values(snapshot.val() || {}).filter((escrow) => (
    escrow?.tableId === tableId && escrow.status === 'held' && escrow.id !== activeGameId
  ));
  for (const escrow of candidates) await refundEscrow(db, escrow.id, 'orphaned_start');
  return candidates.length;
}

async function settleEscrow(db, game) {
  const rawScores = calculateScores(game, game.stake);
  const cap = Number(TABLE_CONFIG[game.tableId]?.minBalance || game.stake * 10);
  const scores = Object.fromEntries(Object.entries(rawScores).map(([uid, value]) => [uid, value < 0 ? Math.max(value, -cap) : value]));
  const lossTotal = -Object.values(scores).filter((value) => value < 0).reduce((sum, value) => sum + value, 0);
  const winners = Object.keys(scores).filter((uid) => scores[uid] > 0);
  const positiveTotal = winners.reduce((sum, uid) => sum + scores[uid], 0);
  let distributed = 0;
  winners.forEach((uid, index) => {
    const value = index === winners.length - 1
      ? lossTotal - distributed
      : Math.round((scores[uid] / positiveTotal) * lossTotal);
    scores[uid] = value;
    distributed += value;
  });
  let failure = '';
  const result = await db.ref('coinSystem').transaction((system) => {
    if (system == null) return null;
    const escrow = system.tienLenEscrows?.[game.id];
    if (!escrow) { failure = 'Không tìm thấy khoản giữ cược.'; return; }
    if (escrow.status === 'settled') return system;
    system.transactions ||= {};
    for (const uid of game.order) {
      const held = Number(escrow.players?.[uid]?.amount || 0);
      const accountId = game.accountMap[uid];
      const wallet = system.wallets?.[accountId];
      if (!wallet) { failure = 'Ví người chơi không còn tồn tại.'; return; }
      const payout = wallet.unlimited ? 0 : held + Number(scores[uid] || 0);
      wallet.balance = Math.max(0, Number(wallet.balance || 0) + payout);
      wallet.updatedAt = Date.now();
      system.transactions[`tienlen_result_${game.id}_${uid}`] = {
        id: `tienlen_result_${game.id}_${uid}`, accountId, name: wallet.name || accountId,
        type: Number(scores[uid]) > 0 ? 'tienlen_win' : Number(scores[uid]) < 0 ? 'tienlen_loss' : 'tienlen_draw',
        gameType: 'tienlen', tableId: game.tableId, matchId: game.id,
        stake: game.stake,
        delta: payout, netDelta: wallet.unlimited ? 0 : Number(scores[uid] || 0), rank: game.finishers.indexOf(uid) + 1,
        balanceAfter: wallet.unlimited ? null : wallet.balance, createdAt: Date.now(),
      };
    }
    escrow.status = 'settled';
    escrow.scores = scores;
    escrow.settledAt = Date.now();
    return system;
  }, undefined, false);
  if (!result.committed || failure) throw new Error(failure || 'Không thể thanh toán kết quả ván đấu.');
  return scores;
}

async function publishGame(db, tableId, game, tablePlayers, extra = {}) {
  const updates = {};
  updates[`tienLenTables/${tableId}/publicGame`] = { ...publicGame(game, tablePlayers), ...extra };
  updates[`tienLenTables/${tableId}/status`] = game.status === 'finished' ? 'waiting' : 'playing';
  updates[`tienLenTables/${tableId}/updatedAt`] = Date.now();
  for (const uid of game.order) {
    updates[`tienLenHands/${tableId}/${uid}`] = {
      gameId: game.id,
      // RTDB removes empty arrays when a transaction is stored. A player who
      // has just gone out therefore no longer has a key in game.hands; never
      // pass undefined into a multi-location update.
      cards: Array.isArray(game.hands?.[uid]) ? game.hands[uid] : [],
      updatedAt: Date.now(),
    };
  }
  await db.ref().update(updates);
}

function settlementDetails(game, scores) {
  const rows = calculateScoreBreakdown(game, game.stake);
  const rowTotals = {};
  rows.forEach((row) => { rowTotals[row.uid] = Number(rowTotals[row.uid] || 0) + Number(row.delta || 0); });
  for (const [uid, total] of Object.entries(scores || {})) {
    const adjustment = Number(total) - Number(rowTotals[uid] || 0);
    if (adjustment) rows.push({ type: 'limit', uid, delta: adjustment, label: 'Điều chỉnh theo số dư/quỹ cược' });
  }
  return rows;
}

async function startGame(db, uid, tableId) {
  const config = TABLE_CONFIG[tableId];
  if (!config) throw Object.assign(new Error('Bàn không tồn tại.'), { status: 404 });
  const tableRef = db.ref(`tienLenTables/${tableId}`);
  const tableSnap = await tableRef.get();
  if (!tableSnap.exists()) throw Object.assign(new Error('Bàn chưa sẵn sàng.'), { status: 404 });
  const gameId = `tl_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
  let claimError = '';
  const claim = await tableRef.transaction((value) => {
    const table = value || tableSnap.val();
    const entries = activePlayers(table);
    if (table.hostUid !== uid) { claimError = 'Chỉ chủ phòng mới được bắt đầu.'; return; }
    if (entries.length < 2 || entries.length > 4) { claimError = 'Cần từ 2 đến 4 người để bắt đầu.'; return; }
    if (table.status !== 'waiting' || table.currentGameId) { claimError = 'Bàn đang bắt đầu hoặc đã có một ván diễn ra.'; return; }
    table.status = 'starting';
    table.currentGameId = gameId;
    table.updatedAt = Date.now();
    return table;
  }, undefined, false);
  if (!claim.committed || claimError) throw Object.assign(new Error(claimError || 'Không thể khóa bàn để bắt đầu.'), { status: 409 });
  const table = claim.snapshot.val();
  const entries = activePlayers(table);
  const order = entries.map(([playerUid]) => playerUid);
  const game = createGame(order, { id: gameId, deck: secureDeck(), firstGame: Number(table.roundNo || 0) === 0, previousWinnerUid: table.previousWinnerUid });
  game.tableId = tableId;
  game.stake = config.stake;
  game.accountMap = Object.fromEntries(entries.map(([playerUid, player]) => [playerUid, cleanId(player.accountId) || playerUid]));
  game.processedActions = {};
  game.turnDeadline = Date.now() + TURN_MS;
  try {
    await refundOrphanEscrows(db, tableId, gameId);
    await reserveEscrow(db, game, table, config);
    await db.ref(`tienLenGames/${tableId}`).set(game);
    let scores = null;
    if (game.status === 'finished') scores = await settleEscrow(db, game);
    await tableRef.update({ status: game.status === 'finished' ? 'waiting' : 'playing', roundNo: Number(table.roundNo || 0) + 1, currentGameId: game.status === 'finished' ? null : game.id, previousWinnerUid: game.status === 'finished' ? game.finishers[0] : (table.previousWinnerUid || null), updatedAt: Date.now() });
    const extra = scores ? { scores, scoreDetails: settlementDetails(game, scores), settlementStatus: 'settled' } : {};
    await publishGame(db, tableId, game, table.players, extra);
    return { gameId: game.id, publicGame: { ...publicGame(game, table.players), ...extra }, hand: game.hands[uid] || [] };
  } catch (error) {
    await refundEscrow(db, gameId, 'start_failed').catch(() => {});
    const latest = (await tableRef.get()).val();
    if (latest?.currentGameId === gameId) await tableRef.update({ status: 'waiting', currentGameId: null, updatedAt: Date.now() }).catch(() => {});
    throw error;
  }
}

async function joinGame(db, uid, tableId, body) {
  const config = TABLE_CONFIG[tableId];
  const tableRef = db.ref(`tienLenTables/${tableId}`);
  const initialSnapshot = await tableRef.get();
  if (!initialSnapshot.exists()) {
    throw Object.assign(new Error('Bàn chưa được khởi tạo. Hãy tải lại sảnh.'), { status: 404 });
  }
  const accountId = cleanAccountId(body.accountId, uid);
  const playerName = cleanText(body.name || 'Người chơi');
  await rebindStaleWalletSession(db, uid, accountId, playerName);
  let failure = '';
  const result = await tableRef.transaction((table) => {
    // Admin SDK may invoke the updater once with an empty local cache before
    // retrying with server state. Reuse the fresh snapshot instead of aborting.
    table ||= initialSnapshot.val();
    table.players ||= {};
    const existing = table.players[uid];
    if (!existing && activePlayers(table).length >= 4) { failure = 'Bàn đã đủ 4 người.'; return; }
    if (!existing && table.status !== 'waiting') { failure = 'Bàn đang bắt đầu hoặc ván đang diễn ra. Bạn có thể tham gia sau.'; return; }
    table.players[uid] = {
      uid,
      accountId,
      name: playerName,
      avatar: /^https?:\/\//i.test(String(body.avatar || '')) ? cleanText(body.avatar, 1200) : (cleanText(body.avatar, 120) || '👤'),
      joinedAt: Number(existing?.joinedAt) || Date.now(),
    };
    if (!table.hostUid) table.hostUid = uid;
    table.updatedAt = Date.now();
    return table;
  }, undefined, false);
  if (!result.committed || failure) throw Object.assign(new Error(failure || 'Không thể đăng ký ghế chơi.'), { status: 409 });
  await db.ref(`tienLenSpectators/${tableId}/${uid}`).remove().catch(() => {});
  return { table: result.snapshot.val() };
}

async function leaveGame(db, uid, tableId) {
  const tableRef = db.ref(`tienLenTables/${tableId}`);
  const initialSnapshot = await tableRef.get();
  const initial = initialSnapshot.val();
  if (!initial?.players?.[uid]) return { left: true, table: initial || null };
  const leavingActiveGame = initial.publicGame?.status === 'playing';
  const gameId = initial.currentGameId || initial.publicGame?.id || '';
  // Rời giữa ván hủy ván cho cả bàn và hoàn toàn bộ tiền đang giữ; không để
  // người đã thoát nằm trong thứ tự lượt khiến ván chạy vô hạn.
  if (leavingActiveGame && gameId) await refundEscrow(db, gameId, 'player_left');
  const result = await tableRef.transaction((table) => {
    table ||= initial;
    if (!table?.players?.[uid]) return table;
    delete table.players[uid];
    const remaining = activePlayers(table);
    if (table.hostUid === uid) table.hostUid = remaining[0]?.[0] || '';
    if (!remaining.length || leavingActiveGame) {
      table.status = 'waiting';
      delete table.publicGame;
      delete table.currentGameId;
    }
    table.updatedAt = Date.now();
    return table;
  }, undefined, false);
  if (!result.committed) throw Object.assign(new Error('Không thể rời bàn lúc này.'), { status: 409 });
  if (leavingActiveGame) {
    await db.ref(`tienLenGames/${tableId}`).remove().catch(() => {});
    await db.ref(`tienLenHands/${tableId}`).remove().catch(() => {});
  } else {
    await db.ref(`tienLenHands/${tableId}/${uid}`).remove().catch(() => {});
  }
  return { left: true, table: result.snapshot.val() };
}

async function resetTable(db, uid, tableId) {
  const tableRef = db.ref(`tienLenTables/${tableId}`);
  const snapshot = await tableRef.get();
  const initial = snapshot.val();
  if (!initial || initial.hostUid !== uid) throw Object.assign(new Error('Chỉ chủ phòng mới được mở ván tiếp theo.'), { status: 403 });
  if (initial.publicGame?.status !== 'finished') throw Object.assign(new Error('Ván đấu chưa kết thúc.'), { status: 409 });
  await tableRef.update({ publicGame: null, status: 'waiting', updatedAt: Date.now() });
  return { reset: true };
}

async function cancelGame(db, uid, tableId) {
  const tableRef = db.ref(`tienLenTables/${tableId}`);
  const snapshot = await tableRef.get();
  const initial = snapshot.val();
  if (!initial || initial.hostUid !== uid) throw Object.assign(new Error('Chỉ chủ phòng mới được hủy ván.'), { status: 403 });
  if (initial.status === 'waiting' && !initial.currentGameId) throw Object.assign(new Error('Bàn đang ở trạng thái chờ, không cần hủy.'), { status: 409 });
  if (initial.publicGame?.status === 'finished') throw Object.assign(new Error('Ván đã kết thúc, dùng mở ván mới thay vì hủy.'), { status: 409 });
  const gameId = initial.currentGameId || '';
  // Hoàn tiền cược nếu có escrow đang giữ
  if (gameId) await refundEscrow(db, gameId, 'host_cancelled').catch(() => {});
  await tableRef.update({
    status: 'waiting',
    currentGameId: null,
    publicGame: null,
    updatedAt: Date.now(),
  });
  // Xóa dữ liệu game tồn đửng trên bàn
  if (gameId) await db.ref(`tienLenGames/${tableId}`).remove().catch(() => {});
  return { cancelled: true, gameId };
}

async function kickPlayer(db, uid, tableId, targetUid) {
  if (!targetUid || targetUid === uid) throw Object.assign(new Error('Không thể kick chính mình.'), { status: 400 });
  const tableRef = db.ref(`tienLenTables/${tableId}`);
  const initialSnapshot = await tableRef.get();
  const initial = initialSnapshot.val();
  if (!initial) throw Object.assign(new Error('Bàn không tồn tại.'), { status: 404 });
  const actor = initial.players?.[uid];
  const actorWallet = actor?.accountId ? (await db.ref(`coinSystem/wallets/${actor.accountId}`).get()).val() : null;
  const isAdmin = actorWallet?.unlimited === true && String(actorWallet.gameUid || '') === uid;
  if (initial.hostUid !== uid && !isAdmin) throw Object.assign(new Error('Chỉ chủ phòng hoặc Admin mới được kích người chơi.'), { status: 403 });
  if (initial.status === 'playing' && initial.publicGame?.status === 'playing') {
    throw Object.assign(new Error('Không thể kick người chơi khi ván đang diễn ra.'), { status: 409 });
  }
  if (!initial.players?.[targetUid]) throw Object.assign(new Error('Người chơi không có trong bàn.'), { status: 404 });
  let failure = '';
  const result = await tableRef.transaction((table) => {
    table ||= initial;
    if (!table?.players?.[targetUid]) return table;
    if (table.hostUid !== uid && !isAdmin) { failure = 'Bạn không còn quyền quản lý bàn.'; return; }
    delete table.players[targetUid];
    const remaining = activePlayers(table);
    if (!remaining.length) {
      table.status = 'waiting';
      delete table.publicGame;
      delete table.currentGameId;
    }
    table.updatedAt = Date.now();
    return table;
  }, undefined, false);
  if (!result.committed || failure) throw Object.assign(new Error(failure || 'Không thể kick người chơi lúc này.'), { status: 409 });
  await db.ref(`tienLenHands/${tableId}/${targetUid}`).remove().catch(() => {});
  return { kicked: true, targetUid, table: result.snapshot.val() };
}

async function repairTable(db, uid, tableId) {
  const tableRef = db.ref(`tienLenTables/${tableId}`);
  const snapshot = await tableRef.get();
  const initial = snapshot.val();
  if (!initial) return { repaired: false };
  const active = activePlayers(initial);
  if (!active.some(([playerUid]) => playerUid === uid)) {
    throw Object.assign(new Error('Bạn không còn ở trong bàn.'), { status: 403 });
  }
  const activeIds = new Set(active.map(([playerUid]) => playerUid));
  const missingDuringGame = initial.publicGame?.status === 'playing'
    && (initial.publicGame.order || []).some((playerUid) => !activeIds.has(playerUid));
  const gameId = initial.currentGameId || initial.publicGame?.id || '';
  if (missingDuringGame && gameId) await refundEscrow(db, gameId, 'player_disconnected');
  const result = await tableRef.transaction((table) => {
    table ||= initial;
    const remaining = activePlayers(table);
    const remainingIds = new Set(remaining.map(([playerUid]) => playerUid));
    const hasMissingPlayer = table.publicGame?.status === 'playing'
      && (table.publicGame.order || []).some((playerUid) => !remainingIds.has(playerUid));
    if (!remaining.some(([playerUid]) => playerUid === table.hostUid)) table.hostUid = remaining[0]?.[0] || '';
    if (hasMissingPlayer) {
      table.status = 'waiting';
      delete table.publicGame;
      delete table.currentGameId;
    }
    table.updatedAt = Date.now();
    return table;
  }, undefined, false);
  if (missingDuringGame) {
    await db.ref(`tienLenGames/${tableId}`).remove().catch(() => {});
    await db.ref(`tienLenHands/${tableId}`).remove().catch(() => {});
  }
  return { repaired: result.committed, cancelled: missingDuringGame, table: result.snapshot.val() };
}

async function applyAction(db, uid, tableId, action, body) {
  const actionId = cleanId(body.actionId, 12, 100);
  if (!actionId) throw Object.assign(new Error('Mã thao tác không hợp lệ.'), { status: 400 });
  const gameRef = db.ref(`tienLenGames/${tableId}`);
  const existingSnap = await gameRef.get();
  if (!existingSnap.exists()) throw Object.assign(new Error('Chưa có ván đấu tại bàn này.'), { status: 404 });
  await refundOrphanEscrows(db, tableId, existingSnap.val()?.id);
  let outcome = null;
  let failure = '';
  const result = await gameRef.transaction((game) => {
    game ||= existingSnap.val();
    normalizeLegacyGame(game);
    if (!game.order?.includes(uid)) { failure = 'Bạn không thuộc ván đấu này.'; return; }
    game.processedActions ||= {};
    if (game.processedActions[actionId]) { outcome = { game, event: game.events?.find((event) => event.actionId === actionId) || game.events?.at(-1), duplicate: true }; return game; }
    try {
      if (action === 'timeout') {
        if (Date.now() < Number(game.turnDeadline || 0)) throw new Error('Lượt chơi chưa hết thời gian.');
        outcome = timeoutTurn(game, game.turnUid);
      } else {
        if (game.turnUid !== uid) throw new Error('Chưa đến lượt của bạn.');
        outcome = action === 'play' ? playCards(game, uid, Array.isArray(body.cards) ? body.cards.slice(0, 13) : []) : passTurn(game, uid);
      }
      outcome.event.actionId = actionId;
      outcome.game.events[outcome.game.events.length - 1].actionId = actionId;
      outcome.game.processedActions[actionId] = outcome.game.actionNo;
      outcome.game.turnDeadline = outcome.game.status === 'playing' ? Date.now() + TURN_MS : 0;
      trimEvents(outcome.game);
      return outcome.game;
    } catch (error) {
      failure = error.message;
      return;
    }
  }, undefined, false);
  if (!result.committed || failure || !outcome) throw Object.assign(new Error(failure || 'Không thể xử lý lượt chơi.'), { status: 409 });
  const game = result.snapshot.val();
  let scores = null;
  if (game.status === 'finished') {
    scores = await settleEscrow(db, game);
    await db.ref(`tienLenTables/${tableId}`).update({ previousWinnerUid: game.finishers[0] || '', currentGameId: '', updatedAt: Date.now() });
  }
  const table = (await db.ref(`tienLenTables/${tableId}/players`).get()).val() || {};
  await publishGame(db, tableId, game, table, scores ? { scores, scoreDetails: settlementDetails(game, scores), settlementStatus: 'settled' } : {});
  return { event: outcome.event, publicGame: publicGame(game, table), hand: game.hands?.[uid] || [], scores, duplicate: !!outcome.duplicate };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'Chỉ hỗ trợ POST.' }); }
  try {
    checkOrigin(req);
    const decoded = await authenticate(req);
    const uid = decoded.uid;
    const tableId = cleanId(req.body?.tableId);
    const action = String(req.body?.action || '');
    if (!tableId || !TABLE_CONFIG[tableId]) return res.status(400).json({ error: 'Bàn chơi không hợp lệ.' });
    const db = getDatabase(adminApp());
    const payload = action === 'join'
      ? await joinGame(db, uid, tableId, req.body || {})
      : action === 'leave'
      ? await leaveGame(db, uid, tableId)
      : action === 'reset'
      ? await resetTable(db, uid, tableId)
      : action === 'start'
      ? await startGame(db, uid, tableId)
      : action === 'kick'
      ? await kickPlayer(db, uid, tableId, cleanId(req.body?.targetUid))
      : action === 'cancel'
      ? await cancelGame(db, uid, tableId)
      : action === 'repair'
      ? await repairTable(db, uid, tableId)
      : ['play', 'pass', 'timeout'].includes(action)
        ? await applyAction(db, uid, tableId, action, req.body || {})
        : (() => { throw Object.assign(new Error('Thao tác không được hỗ trợ.'), { status: 400 }); })();
    return res.status(200).json({ ok: true, ...payload });
  } catch (error) {
    console.error('Tien Len API error:', error);
    const status = Number(error.status) || (String(error.message).includes('FIREBASE_GAME_SERVICE') ? 503 : 500);
    return res.status(status).json({ error: status >= 500 ? 'Máy chủ chưa thể xử lý ván đấu lúc này.' : error.message });
  }
}
