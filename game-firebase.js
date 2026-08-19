import {
  initializeApp,
  getApps,
  getApp,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {
  getAuth,
  signInAnonymously,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {
  getDatabase,
  ref,
  push,
  set,
  update,
  remove,
  onValue,
  get,
  runTransaction,
  serverTimestamp,
  query,
  orderByChild,
  startAt,
  endAt,
  equalTo,
  limitToLast,
  onDisconnect,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js';

const config = {
  apiKey: 'AIzaSyAhuF_XAHPpnVrgnXsQdCtnXz1LMUV47vA',
  authDomain: 'ky-thuat-02.firebaseapp.com',
  databaseURL:
    'https://ky-thuat-02-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: 'ky-thuat-02',
  storageBucket: 'ky-thuat-02.firebasestorage.app',
  messagingSenderId: '1066815924478',
  appId: '1:1066815924478:web:866ff51688da8ad7a25daf',
};

const gameApp = getApps().some((app) => app.name === 'visnamGames')
  ? getApp('visnamGames')
  : initializeApp(config, 'visnamGames');
const gameAuth = getAuth(gameApp);
const gameDb = getDatabase(gameApp);
let authPromise;

function ensureAuth() {
  if (gameAuth.currentUser) return Promise.resolve(gameAuth.currentUser);
  if (!authPromise)
    authPromise = signInAnonymously(gameAuth)
      .then((r) => r.user)
      .catch((err) => {
        authPromise = null;
        throw new Error(
          err?.code === 'auth/admin-restricted-operation'
            ? 'Chưa bật đăng nhập Ẩn danh trong Firebase game.'
            : `Không kết nối được Firebase game: ${err?.message || err}`
        );
      });
  return authPromise;
}

// Cấp cầu nối Firebase Auth ngay khi module khởi tạo,
// không phải chờ toàn bộ game-firebase.js chạy xong.
window.GameDB = window.GameDB || {};
window.GameDB.ensureAuth = ensureAuth;

const safeText = (value, max = 80) =>
  String(value || '')
    .trim()
    .slice(0, max);
const safeKey = (value) =>
  safeText(value, 160)
    // Realtime Database rejects these characters (including control chars)
    // anywhere inside a path segment.
    .replace(/[\u0000-\u001F\u007F.#$[\]/]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '') || 'unknown';
function trimWalletMarkers(wallet, field, max = 80) {
  const records = wallet?.[field];
  if (!records || typeof records !== 'object') return;
  const entries = Object.entries(records);
  if (entries.length <= max) return;
  entries
    .sort(([, a], [, b]) =>
      Number(a?.settledAt || a?.refundedAt || a?.reservedAt || a?.createdAt || 0) -
      Number(b?.settledAt || b?.refundedAt || b?.reservedAt || b?.createdAt || 0)
    )
    .slice(0, entries.length - max)
    .forEach(([id]) => delete records[id]);
}
// Match IDs are used both as Firebase path segments and object property names.
// Keep them strictly ASCII-safe because some HRM/account IDs contain characters
// that Firebase accepts as text but rejects inside a database path.
const safeMatchKey = (value) =>
  safeText(value, 220)
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '') || `match_${Date.now()}`;
const roomCode = () => Math.random().toString(36).slice(2, 7).toUpperCase();
const emptyCaro = () => '0'.repeat(225);
const WEEKLY_VISCOIN = 200;
const ALLOWED_STAKES = [1, 5, 10, 20, 30, 40, 50, 100, 200, 500, 1000];
const initialXiangqi = () =>
  [
    'rheakaehr',
    '.........',
    '.c.....c.',
    'p.p.p.p.p',
    '.........',
    '.........',
    'P.P.P.P.P',
    '.C.....C.',
    '.........',
    'RHEAKAEHR',
  ].join('');
const BATTLE_SIZE = 12;
const BATTLE_SHIPS = [2, 3, 4, 5];
const TWENTY_ONE_MAX_PLAYERS = 5;
const GAME_HISTORY_TTL = 7 * 24 * 60 * 60 * 1000;
const DATA_CLEANUP_TTL = 1 * 24 * 60 * 60 * 1000;
const CLEANUP_INTERVAL = 4 * 60 * 60 * 1000;
const CHAT_MESSAGE_LIMIT = 100;
const CLEANUP_STORAGE_KEY = 'visnam_game_cleanup_at_v3';
// Tăng mã này khi cần mở lại lượt đấu thưởng ngay cho toàn bộ KTV.
// Lượt sau đó tự làm mới vào 07:30, 13:30 và 17:30 (giờ Việt Nam).
const AI_ATTEMPT_RESET_REVISION = 3;
const disconnectHandles = new Map();

function aiAttemptWindow(timestamp = Date.now()) {
  const vietnam = new Date(timestamp + 7 * 60 * 60 * 1000);
  const date = vietnam.toISOString().slice(0, 10);
  const minutes = vietnam.getUTCHours() * 60 + vietnam.getUTCMinutes();
  const boundary =
    minutes >= 17 * 60 + 30
      ? '1730'
      : minutes >= 13 * 60 + 30
        ? '1330'
        : minutes >= 7 * 60 + 30
          ? '0730'
          : '1730-prev';
  let windowDate = date;
  if (boundary === '1730-prev') {
    const previous = new Date(vietnam.getTime() - 24 * 60 * 60 * 1000);
    windowDate = previous.toISOString().slice(0, 10);
  }
  const slot = boundary === '1730-prev' ? '1730' : boundary;
  const nextLabel =
    minutes < 7 * 60 + 30
      ? '07:30 hôm nay'
      : minutes < 13 * 60 + 30
        ? '13:30 hôm nay'
        : minutes < 17 * 60 + 30
          ? '17:30 hôm nay'
          : '07:30 ngày mai';
  return {
    key: `r${AI_ATTEMPT_RESET_REVISION}_${windowDate}_${slot}`,
    date,
    slot,
    nextLabel,
  };
}

async function registerRoomDisconnect(roomId, user, room, destroyRoom = false) {
  const oldHandles = disconnectHandles.get(roomId) || [];
  await Promise.all(
    oldHandles.map((handle) => handle.cancel().catch(() => {}))
  );
  const handles = [];
  if (destroyRoom) {
    handles.push(onDisconnect(ref(gameDb, `rooms/${roomId}`)));
    handles.push(onDisconnect(ref(gameDb, `roomSummaries/${roomId}`)));
    handles.push(onDisconnect(ref(gameDb, `roomChats/${roomId}`)));
    await Promise.all(handles.map((handle) => handle.remove()));
  } else {
    const departure = {
      leftAt: serverTimestamp(),
      ready: false,
      waitingNext: false,
    };
    handles.push(
      onDisconnect(ref(gameDb, `rooms/${roomId}/players/${user.uid}`))
    );
    handles.push(
      onDisconnect(ref(gameDb, `roomSummaries/${roomId}/players/${user.uid}`))
    );
    await Promise.all(handles.map((handle) => handle.update(departure)));
  }
  disconnectHandles.set(roomId, handles);
}

async function cancelRoomDisconnect(roomId) {
  const handles = disconnectHandles.get(roomId) || [];
  await Promise.all(handles.map((handle) => handle.cancel().catch(() => {})));
  disconnectHandles.delete(roomId);
}
const twentyOneDeck = () => {
  const cards = [];
  for (const suit of ['S', 'H', 'D', 'C'])
    for (const rank of [
      'A',
      '2',
      '3',
      '4',
      '5',
      '6',
      '7',
      '8',
      '9',
      '10',
      'J',
      'Q',
      'K',
    ])
      cards.push(`${rank}${suit}`);
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
};
function twentyOneValue(cards = []) {
  let total = 0,
    aces = 0;
  for (const card of cards) {
    const rank = String(card).slice(0, -1);
    if (rank === 'A') {
      total += 1;
      aces++;
    } else total += ['J', 'Q', 'K'].includes(rank) ? 10 : Number(rank) || 0;
  }
  // Luật Xì Dách Việt Nam: Át có thể là 1, 10 hoặc 11; chọn tổng cao nhất không quá 21.
  for (let i = 0; i < aces; i++) {
    if (total + 10 <= 21) total += 10;
    else if (total + 9 <= 21) total += 9;
  }
  return total;
}
function twentyOneHand(cards = []) {
  const ranks = cards.map((card) => String(card).slice(0, -1));
  const score = twentyOneValue(cards);
  const xiBan = cards.length === 2 && ranks.every((rank) => rank === 'A');
  const xiDach =
    cards.length === 2 &&
    ranks.includes('A') &&
    ranks.some((rank) => ['10', 'J', 'Q', 'K'].includes(rank));
  const nguLinh = cards.length === 5 && score <= 21;
  return {
    score,
    xiBan,
    xiDach,
    nguLinh,
    bust: score > 21,
    rank: xiBan ? 5 : xiDach ? 4 : nguLinh ? 3 : score <= 21 ? 2 : 0,
  };
}
function compareTwentyOne(playerCards, dealerCards) {
  const player = twentyOneHand(playerCards),
    dealer = twentyOneHand(dealerCards);
  // Luật của bàn 21 hiện tại: nếu cả người chơi và nhà cái đều Quắc thì hòa cược.
  // Trước đây kiểm tra người chơi Quắc trước nên trường hợp cả hai cùng Quắc vẫn bị xử thua.
  if (player.bust && dealer.bust) return 0;
  if (player.bust) return -1;
  if (dealer.bust) return 1;
  if (player.rank !== dealer.rank) return player.rank > dealer.rank ? 1 : -1;
  if (player.rank > 3) return 0;
  return player.score === dealer.score
    ? 0
    : player.score > dealer.score
      ? 1
      : -1;
}
function battleReefs(seedText) {
  let seed = [...String(seedText)].reduce(
    (a, c) => (a * 31 + c.charCodeAt(0)) >>> 0,
    2166136261
  );
  const cells = [];
  while (cells.length < 8) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const cell = seed % (BATTLE_SIZE * BATTLE_SIZE);
    if (!cells.includes(cell)) cells.push(cell);
  }
  return cells;
}
function validBattleFleet(ships, reefs = []) {
  if (!Array.isArray(ships) || ships.length !== BATTLE_SHIPS.length)
    return false;
  const occupied = new Set(),
    reefSet = new Set(reefs);
  const lengths = ships.map((s) => Number(s.length)).sort((a, b) => a - b);
  if (lengths.join(',') !== BATTLE_SHIPS.join(',')) return false;
  for (const ship of ships) {
    const cells = Array.isArray(ship.cells) ? ship.cells.map(Number) : [];
    if (
      cells.length !== Number(ship.length) ||
      new Set(cells).size !== cells.length
    )
      return false;
    const rows = cells.map((i) => Math.floor(i / BATTLE_SIZE)),
      cols = cells.map((i) => i % BATTLE_SIZE);
    const straight = new Set(rows).size === 1 || new Set(cols).size === 1;
    const sorted = [...cells].sort((a, b) => a - b);
    const step = new Set(rows).size === 1 ? 1 : BATTLE_SIZE;
    if (!straight || sorted.some((v, i) => i && v - sorted[i - 1] !== step))
      return false;
    for (const cell of cells) {
      if (
        cell < 0 ||
        cell >= BATTLE_SIZE * BATTLE_SIZE ||
        occupied.has(cell) ||
        reefSet.has(cell)
      )
        return false;
      occupied.add(cell);
    }
  }
  return true;
}

function normalizeProfile(profile, uid) {
  const avatar = safeText(profile?.avatar || '', 1200);
  return {
    uid,
    accountId: safeText(profile?.accountId || uid),
    name: safeText(profile?.name || 'KTV'),
    isAdmin: profile?.isAdmin === true,
    // Không lưu ảnh Base64 vào database game: mỗi nước đi sẽ phải tải lại
    // toàn bộ ảnh, vừa tốn băng thông vừa dễ bị cắt hỏng.
    avatar: /^https?:\/\//i.test(avatar) ? avatar : '',
  };
}

function compactRoom(room) {
  if (!room) return null;
  const compactPlayers = {};
  Object.entries(room.players || {}).forEach(([uid, player]) => {
    compactPlayers[uid] = {
      uid,
      accountId: safeText(player?.accountId || uid),
      name: safeText(player?.name || 'KTV'),
      avatar: /^https?:\/\//i.test(player?.avatar || '')
        ? safeText(player.avatar, 1200)
        : '',
      seat: Number(player?.seat) || 0,
      ready: !!player?.ready,
      leftAt: Number(player?.leftAt) || 0,
    };
  });
  const compactSpectators = {};
  Object.entries(room.spectators || {}).forEach(([uid, spectator]) => {
    compactSpectators[uid] = {
      uid,
      accountId: safeText(spectator?.accountId || uid),
      name: safeText(spectator?.name || 'KTV'),
    };
  });
  return {
    id: room.id,
    code: room.code,
    type: room.type,
    status: room.status,
    hostUid: room.hostUid,
    players: compactPlayers,
    spectators: compactSpectators,
    stake: Number(room.stake) || 0,
    turnSeconds: Number(room.turnSeconds) || 0,
    createdAt: Number(room.createdAt) || Date.now(),
    updatedAt: Number(room.updatedAt) || Date.now(),
    expiresAt: Number(room.expiresAt) || Date.now() + GAME_HISTORY_TTL,
  };
}

async function syncRoomSummary(roomId, room) {
  const summaryRef = ref(gameDb, `roomSummaries/${roomId}`);
  if (!room) return remove(summaryRef);
  return set(summaryRef, compactRoom(room));
}

function currentWeekStartedAt() {
  const now = new Date();
  const day = (now.getDay() + 6) % 7;
  now.setDate(now.getDate() - day);
  now.setHours(0, 0, 0, 0);
  return now.getTime();
}

function weekKey(timestamp = Date.now()) {
  const date = new Date(timestamp);
  const day = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - day);
  date.setHours(0, 0, 0, 0);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

async function ensureWallet(profile) {
  const user = await ensureAuth();
  const player = normalizeProfile(profile, user.uid);
  const key = safeKey(player.accountId);
  const currentWeek = weekKey();
  let granted = false;
  const result = await runTransaction(
    ref(gameDb, `coinSystem/wallets/${key}`),
    (wallet) => {
      const now = Date.now();
      wallet ||= {
        accountId: player.accountId,
        name: player.name,
        avatar: player.avatar,
        balance: 0,
        createdAt: now,
      };
      wallet.accountId = player.accountId;
      wallet.name = player.name;
      wallet.avatar = player.avatar;
      // Bind the game wallet to the authenticated Firebase session. Server-side
      // game APIs use this immutable binding instead of trusting accountId sent
      // by a modified browser request.
      if (!wallet.gameUid) wallet.gameUid = user.uid;
      // A profile comes from browser state and is not proof of admin access.
      // Never let it promote an arbitrary wallet to unlimited mode.
      // Chỉ backend/quản trị dữ liệu mới có thể cấp unlimited; client chỉ bảo
      // toàn trạng thái đã có và không được tự nâng quyền qua profile.
      wallet.unlimited = wallet.unlimited === true;
      wallet.balance = Math.max(0, Number(wallet.balance) || 0);
      if (!wallet.unlimited && wallet.weekKey !== currentWeek) {
        wallet.balance += WEEKLY_VISCOIN;
        wallet.weekKey = currentWeek;
        wallet.lastWeeklyGrantAt = now;
        granted = true;
      }
      wallet.updatedAt = now;
      return wallet;
    }
  );
  if (!result.committed) throw new Error('Không thể khởi tạo ví VisCoin.');
  if (granted) {
    const weeklyTransactionRef = ref(
      gameDb,
      `coinSystem/transactions/weekly_${currentWeek}_${key}`
    );
    // Weekly ledger IDs are deterministic and transaction records are
    // immutable. Do not overwrite an existing record on a repeated visit.
    const existingWeeklyTransaction = await get(weeklyTransactionRef).catch(
      () => null
    );
    if (!existingWeeklyTransaction?.exists()) {
      await set(weeklyTransactionRef, {
        id: `weekly_${currentWeek}_${key}`,
        accountId: player.accountId,
        name: player.name,
        type: 'weekly_grant',
        delta: WEEKLY_VISCOIN,
        balanceAfter: result.snapshot.val()?.balance || WEEKLY_VISCOIN,
        createdAt: Date.now(),
      }).catch((error) => {
        // The wallet credit already committed. A ledger race or a stricter
        // Rules deployment must not make the whole entertainment page fail.
        console.warn('Weekly VisCoin ledger write skipped:', error);
      });
    }
  }
  return result.snapshot.val();
}

async function walletBalance(accountId) {
  const snap = await get(
    ref(gameDb, `coinSystem/wallets/${safeKey(accountId)}`)
  );
  return snap.val()?.unlimited
    ? Number.MAX_SAFE_INTEGER
    : Math.max(0, Number(snap.val()?.balance) || 0);
}

async function settleVisCoin(roomId, room) {
  const matchId = room?.game?.matchId;
  const stake = ALLOWED_STAKES.includes(Number(room?.stake))
    ? Number(room.stake)
    : 0;
  if (!matchId || stake <= 0) return;
  const entries = Object.entries(room.players || {});
  if (entries.length !== 2) return;
  if ((await get(ref(gameDb, `coinSystem/settlements/${matchId}`))).exists()) return;
  const winnerEntry = entries.find(([uid]) => uid === room.game.winnerUid);
  const loserEntry = entries.find(([uid]) => uid !== room.game.winnerUid);
  const result = await runTransaction(ref(gameDb, 'coinSystem/wallets'), (wallets) => {
    wallets ||= {};
    const now = Date.now();
    if (room.game.draw || !winnerEntry || !loserEntry) return wallets;
    const winner = winnerEntry[1],
      loser = loserEntry[1];
    const winnerKey = safeKey(winner.accountId || winner.uid);
    const loserKey = safeKey(loser.accountId || loser.uid);
    const winnerWallet = (wallets[winnerKey] ||= {
      accountId: winner.accountId || winner.uid,
      name: winner.name || 'KTV',
      balance: 0,
      createdAt: now,
    });
    const loserWallet = (wallets[loserKey] ||= {
      accountId: loser.accountId || loser.uid,
      name: loser.name || 'KTV',
      balance: 0,
      createdAt: now,
    });
    winnerWallet.gameSettlements ||= {};
    loserWallet.gameSettlements ||= {};
    if (winnerWallet.gameSettlements[matchId] || loserWallet.gameSettlements[matchId])
      return wallets;
    const transfer = loserWallet.unlimited
      ? stake
      : Math.min(stake, Math.max(0, Number(loserWallet.balance) || 0));
    if (!winnerWallet.unlimited)
      winnerWallet.balance =
        Math.max(0, Number(winnerWallet.balance) || 0) + transfer;
    if (!loserWallet.unlimited)
      loserWallet.balance = Math.max(
        0,
        (Number(loserWallet.balance) || 0) - transfer
      );
    winnerWallet.updatedAt = loserWallet.updatedAt = now;
    const marker = { transfer, settledAt: now };
    winnerWallet.gameSettlements[matchId] = marker;
    loserWallet.gameSettlements[matchId] = marker;
    trimWalletMarkers(winnerWallet, 'gameSettlements');
    trimWalletMarkers(loserWallet, 'gameSettlements');
    return wallets;
  });
  if (!result.committed)
    throw new Error('Không thể thanh toán VisCoin cho ván đấu.');
  const wallets = result.snapshot.val() || {};
  const now = Date.now();
  if (room.game.draw || !winnerEntry || !loserEntry) {
    await set(ref(gameDb, `coinSystem/settlements/${matchId}`), { matchId, roomId, stake, draw: true, createdAt: now });
    return;
  }
  const winner = winnerEntry[1], loser = loserEntry[1];
  const winnerKey = safeKey(winner.accountId || winner.uid), loserKey = safeKey(loser.accountId || loser.uid);
  const winnerWallet = wallets[winnerKey] || {}, loserWallet = wallets[loserKey] || {};
  const transfer = Number(winnerWallet.gameSettlements?.[matchId]?.transfer) || 0;
  const updates = {};
  updates[`settlements/${matchId}`] = { matchId, roomId, stake, transfer, winnerAccountId: winnerWallet.accountId, loserAccountId: loserWallet.accountId, createdAt: now };
  updates[`transactions/${matchId}_${winnerKey}`] = { id: `${matchId}_${winnerKey}`, accountId: winnerWallet.accountId, name: winnerWallet.name, opponentId: loserWallet.accountId, type: 'game_win', gameType: room.type, roomId, matchId, delta: winnerWallet.unlimited ? 0 : transfer, balanceAfter: winnerWallet.unlimited ? null : winnerWallet.balance, createdAt: now };
  updates[`transactions/${matchId}_${loserKey}`] = { id: `${matchId}_${loserKey}`, accountId: loserWallet.accountId, name: loserWallet.name, opponentId: winnerWallet.accountId, type: 'game_loss', gameType: room.type, roomId, matchId, delta: loserWallet.unlimited ? 0 : -transfer, balanceAfter: loserWallet.unlimited ? null : loserWallet.balance, createdAt: now };
  await update(ref(gameDb, 'coinSystem'), updates);
}

async function reserveTwentyOneBets(roomId, roundId, players, stake) {
  const safeStake = ALLOWED_STAKES.includes(Number(stake)) ? Number(stake) : 0;
  if (!roundId || safeStake <= 0 || !players.length)
    throw new Error('Mức cược hoặc người chơi không hợp lệ.');
  if ((await get(ref(gameDb, `coinSystem/twentyOneEscrows/${roundId}`))).exists()) return;
  // Làm nóng cache trước khi chạy transaction. Nếu transaction chạm coinSystem lần đầu,
  // SDK có thể gọi callback với dữ liệu local rỗng và gây báo nhầm "không đủ VisCoin".
  const coinSnapshot = await get(ref(gameDb, 'coinSystem/wallets'));
  const serverWallets = coinSnapshot.val() || {};
  for (const player of players) {
    const accountId = String(player.accountId || player.uid);
    const wallet =
      serverWallets[safeKey(accountId)] ||
      Object.values(serverWallets).find(
        (item) => String(item?.accountId || '') === accountId
      );
    if (!wallet)
      throw new Error(
        `Không tìm thấy ví VisCoin của ${player.name || 'người chơi'}. Hãy về sảnh game rồi mở lại để đồng bộ ví.`
      );
    if (!wallet.twentyOneBets?.[roundId] && !wallet.unlimited && Number(wallet.balance || 0) < safeStake) {
      throw new Error(
        `${player.name || 'Người chơi'} hiện có ${Number(wallet.balance || 0)} VisCoin, không đủ mức cược ${safeStake}.`
      );
    }
  }
  let reserveError = '';
  const result = await runTransaction(ref(gameDb, 'coinSystem/wallets'), (wallets) => {
    wallets ||= JSON.parse(JSON.stringify(serverWallets));
    const walletEntry = (player) => {
      const accountId = String(player.accountId || player.uid);
      const directKey = safeKey(accountId);
      if (wallets[directKey])
        return [directKey, wallets[directKey]];
      return (
        Object.entries(wallets).find(
          ([, wallet]) => String(wallet?.accountId || '') === accountId
        ) || [directKey, null]
      );
    };
    for (const player of players) {
      const [, wallet] = walletEntry(player);
      if (
        !wallet ||
        (!wallet.twentyOneBets?.[roundId] && !wallet.unlimited && Number(wallet.balance || 0) < safeStake)
      ) {
        reserveError = `${player.name || 'Người chơi'} không đủ ${safeStake} VisCoin.`;
        return;
      }
    }
    const now = Date.now(),
      bets = {};
    for (const player of players) {
      const [key, wallet] = walletEntry(player);
      wallet.twentyOneBets ||= {};
      if (wallet.twentyOneBets[roundId]) {
        bets[player.uid] = wallet.twentyOneBets[roundId];
        continue;
      }
      if (!wallet.unlimited)
        wallet.balance = Math.max(0, Number(wallet.balance || 0) - safeStake);
      wallet.updatedAt = now;
      bets[player.uid] = {
        accountId: player.accountId || player.uid,
        name: player.name || 'KTV',
        amount: safeStake,
      };
      wallet.twentyOneBets[roundId] = { ...bets[player.uid], reservedAt: now };
      trimWalletMarkers(wallet, 'twentyOneBets');
    }
    return wallets;
  });
  if (!result.committed)
    throw new Error(reserveError || 'Không thể giữ tiền cược cho ván 21 Điểm.');
  const wallets = result.snapshot.val() || {}, bets = {}, updates = {};
  for (const player of players) {
    const key = safeKey(player.accountId || player.uid), wallet = wallets[key] || {};
    const bet = wallet.twentyOneBets?.[roundId] || { accountId: player.accountId || player.uid, name: player.name || 'KTV', amount: safeStake };
    bets[player.uid] = bet;
    updates[`transactions/${roundId}_bet_${key}`] = { id: `${roundId}_bet_${key}`, accountId: wallet.accountId || bet.accountId, name: wallet.name || bet.name, type: 'twentyone_bet', gameType: 'twentyone', roomId, matchId: roundId, delta: wallet.unlimited ? 0 : -safeStake, balanceAfter: wallet.unlimited ? null : wallet.balance, createdAt: Date.now() };
  }
  updates[`twentyOneEscrows/${roundId}`] = { roundId, roomId, stake: safeStake, bets, status: 'reserved', createdAt: Date.now() };
  await update(ref(gameDb, 'coinSystem'), updates);
}

async function refundTwentyOneBets(roundId) {
  const escrowRef = ref(gameDb, `coinSystem/twentyOneEscrows/${roundId}`);
  const escrow = (await get(escrowRef)).val();
  if (!escrow || escrow.status !== 'reserved') return;
  const result = await runTransaction(ref(gameDb, 'coinSystem/wallets'), (wallets) => {
    wallets ||= {};
    const now = Date.now();
    for (const [uid, bet] of Object.entries(escrow.bets || {})) {
      const key = safeKey(bet.accountId || uid),
        wallet = wallets[key];
      if (!wallet) continue;
      wallet.twentyOneRefunds ||= {};
      if (wallet.twentyOneRefunds[roundId]) continue;
      if (!wallet.unlimited)
        wallet.balance = Number(wallet.balance || 0) + Number(bet.amount || 0);
      wallet.updatedAt = now;
      wallet.twentyOneRefunds[roundId] = { amount: Number(bet.amount || 0), refundedAt: now };
      trimWalletMarkers(wallet, 'twentyOneRefunds');
    }
    return wallets;
  });
  if (!result.committed) throw new Error('Không thể hoàn tiền ván 21 Điểm.');
  const wallets = result.snapshot.val() || {}, updates = {};
  for (const [uid, bet] of Object.entries(escrow.bets || {})) {
    const key = safeKey(bet.accountId || uid), wallet = wallets[key] || {};
    updates[`transactions/${roundId}_refund_${key}`] = { id: `${roundId}_refund_${key}`, accountId: wallet.accountId || bet.accountId, name: wallet.name || bet.name, type: 'twentyone_refund', gameType: 'twentyone', matchId: roundId, delta: wallet.unlimited ? 0 : Number(bet.amount || 0), balanceAfter: wallet.unlimited ? null : wallet.balance, createdAt: Date.now() };
  }
  updates[`twentyOneEscrows/${roundId}/status`] = 'refunded';
  updates[`twentyOneEscrows/${roundId}/refundedAt`] = Date.now();
  await update(ref(gameDb, 'coinSystem'), updates);
}

async function settleTwentyOne(roomId, room) {
  const roundId = room?.game?.roundId;
  if (!roundId || room?.game?.phase !== 'settled') return;
  const escrowRef = ref(gameDb, `coinSystem/twentyOneEscrows/${roundId}`);
  const escrow = (await get(escrowRef)).val();
  if (!escrow || escrow.status !== 'reserved') return;
  const result = await runTransaction(ref(gameDb, 'coinSystem/wallets'), (wallets) => {
    wallets ||= {};
    const now = Date.now(),
      results = room.game.results || {};
    for (const [uid, bet] of Object.entries(escrow.bets || {})) {
      const migratedUid = Object.entries(room.game?.escrowUidMap || {}).find(
        ([, escrowUid]) => escrowUid === uid
      )?.[0];
      const resultInfo = results[migratedUid || uid] || {
        outcome: 'loss',
        payout: 0,
      };
      const payout = Math.max(0, Number(resultInfo.payout) || 0);
      const key = safeKey(bet.accountId || uid),
        wallet = wallets[key];
      if (!wallet) continue;
      wallet.twentyOneSettlements ||= {};
      if (wallet.twentyOneSettlements[roundId]) continue;
      if (!wallet.unlimited)
        wallet.balance = Number(wallet.balance || 0) + payout;
      wallet.updatedAt = now;
      wallet.twentyOneSettlements[roundId] = { outcome: resultInfo.outcome || 'loss', payout, settledAt: now };
      trimWalletMarkers(wallet, 'twentyOneSettlements');
    }
    return wallets;
  });
  if (!result.committed) throw new Error('Không thể thanh toán ván 21 Điểm.');
  const wallets = result.snapshot.val() || {}, txUpdates = {};
  for (const [uid, bet] of Object.entries(escrow.bets || {})) {
    const migratedUid = Object.entries(room.game?.escrowUidMap || {}).find(([, escrowUid]) => escrowUid === uid)?.[0];
    const resultInfo = room.game.results?.[migratedUid || uid] || { outcome: 'loss', payout: 0 };
    const payout = Math.max(0, Number(resultInfo.payout) || 0), key = safeKey(bet.accountId || uid), wallet = wallets[key] || {};
    txUpdates[`transactions/${roundId}_result_${key}`] = { id: `${roundId}_result_${key}`, accountId: wallet.accountId || bet.accountId, name: wallet.name || bet.name, type: `twentyone_${resultInfo.outcome || 'loss'}`, gameType: 'twentyone', roomId, matchId: roundId, delta: wallet.unlimited ? 0 : payout, netDelta: wallet.unlimited ? 0 : payout - Number(bet.amount || 0), balanceAfter: wallet.unlimited ? null : wallet.balance, createdAt: Date.now() };
  }
  txUpdates[`twentyOneEscrows/${roundId}/status`] = 'settled';
  txUpdates[`twentyOneEscrows/${roundId}/results`] = room.game.results || {};
  txUpdates[`twentyOneEscrows/${roundId}/settledAt`] = Date.now();
  try {
    await update(ref(gameDb, 'coinSystem'), txUpdates);
  } catch (error) {
    // Several connected clients can observe the finished round and attempt
    // settlement at the same time. Transaction rows are append-only, so the
    // later duplicate is correctly rejected by Rules. If another client has
    // already marked the escrow settled, this is a successful idempotent
    // replay and must not surface a false permission error to the player.
    const permissionError = String(error?.code || error?.message || '')
      .toLowerCase()
      .includes('permission');
    const latestEscrow = permissionError ? (await get(escrowRef)).val() : null;
    if (!permissionError || latestEscrow?.status !== 'settled') throw error;
  }
  // 21 Điểm chỉ lưu một bản tổng hợp tạm cho cả phòng. appliedRounds chống
  // cộng trùng khi nhiều máy cùng gọi quyết toán và sẽ bị xóa khi phòng đóng.
  await runTransaction(
    ref(gameDb, `twentyOneRoomSummaries/${roomId}`),
    (summary) => {
      summary ||= {
        id: `twentyone_room_${roomId}`,
        roomId,
        type: 'twentyone',
        roomSummary: true,
        createdAt: room.createdAt || Date.now(),
        roundCount: 0,
        players: {},
        appliedRounds: {},
      };
      summary.appliedRounds ||= {};
      if (summary.appliedRounds[roundId]) return summary;
      summary.appliedRounds[roundId] = true;
      summary.roundCount = Number(summary.roundCount || 0) + 1;
      summary.lastRoundAt = room.game.endedAt || Date.now();
      for (const uid of room.game.activeUids || []) {
        const player = room.players?.[uid];
        if (!player) continue;
        const accountId = String(player.accountId || uid);
        const key = safeKey(accountId);
        const resultInfo = room.game.results?.[uid] || {
          outcome: 'loss',
          payout: 0,
        };
        const stake = Number(room.stake) || 0;
        const payout = Number(resultInfo.payout) || 0;
        const stats = (summary.players[key] ||= {
          accountId,
          name: player.name || 'KTV',
          avatar: player.avatar || '',
          rounds: 0,
          wins: 0,
          losses: 0,
          pushes: 0,
          netVisCoin: 0,
        });
        stats.name = player.name || stats.name;
        stats.avatar = player.avatar || stats.avatar || '';
        stats.rounds++;
        if (resultInfo.outcome === 'win') stats.wins++;
        else if (resultInfo.outcome === 'push') stats.pushes++;
        else stats.losses++;
        stats.netVisCoin += payout - stake;
      }
      return summary;
    }
  );
}

async function finalizeTwentyOneRoomHistory(roomId) {
  const summaryRef = ref(gameDb, `twentyOneRoomSummaries/${roomId}`);
  const summary = (await get(summaryRef)).val();
  if (!summary || !Number(summary.roundCount || 0)) {
    await remove(summaryRef);
    return;
  }
  const endedAt = Date.now();
  const history = {
    ...summary,
    appliedRounds: null,
    id: `twentyone_room_${roomId}`,
    draw: false,
    moves: Number(summary.roundCount || 0),
    endedAt,
    expiresAt: endedAt + 7 * 24 * 60 * 60 * 1000,
  };
  await set(ref(gameDb, `matches/${history.id}`), history);
  await remove(summaryRef);
}

function twentyOneCardsRevealed(game, uid) {
  const cards = game?.hands?.[uid] || [];
  const revealed = game?.revealedCards?.[uid] || {};
  return cards.every((card, index) => index === 0 || revealed[index] === true);
}

function revealAllTwentyOneCards(game, uid) {
  game.revealedCards ||= {};
  game.revealedCards[uid] ||= { 0: true };
  (game.hands?.[uid] || []).forEach((card, index) => {
    game.revealedCards[uid][index] = true;
  });
}

function completeTwentyOneRound(room) {
  const game = room.game,
    deck = game.deck || [];
  if (
    (game.activeUids || []).some((uid) => !twentyOneCardsRevealed(game, uid))
  ) {
    game.phase = 'awaiting_reveal';
    game.turnUid = '';
    room.updatedAt = Date.now();
    return false;
  }
  // Khi ván đã đủ điều kiện chốt, lưu trạng thái mở của toàn bộ bài để mọi
  // người chơi và khán giả đều nhìn thấy bài các ghế 1–5 giống nhau.
  for (const uid of game.activeUids || []) revealAllTwentyOneCards(game, uid);
  let pos = Number(game.deckPos) || 0;
  let dealerCards = game.dealerCards || [];
  while (dealerCards.length < 5) {
    const hand = twentyOneHand(dealerCards);
    if (
      hand.xiBan ||
      hand.xiDach ||
      hand.nguLinh ||
      hand.bust ||
      hand.score >= 17
    )
      break;
    dealerCards.push(deck[pos++]);
  }
  game.dealerCards = dealerCards;
  game.deckPos = pos;
  game.results = {};
  const stake = Number(room.stake) || 0;
  for (const uid of game.activeUids || []) {
    const cards = game.hands?.[uid] || [];
    const hand = twentyOneHand(cards);
    const comparison = compareTwentyOne(cards, dealerCards);
    const outcome = comparison > 0 ? 'win' : comparison === 0 ? 'push' : 'loss';
    let payout = 0;
    if (outcome === 'push') payout = stake;
    else if (outcome === 'win')
      payout = hand.xiBan
        ? stake * 3
        : hand.xiDach
          ? Math.floor(stake * 2.5)
          : stake * 2;
    game.results[uid] = { outcome, payout, score: hand.score, rank: hand.rank };
  }
  game.phase = 'settled';
  game.turnUid = '';
  game.endedAt = Date.now();
  // Chừa thời gian lật từng lá của nhà cái, sau đó đếm ngược thêm 3 giây
  // trước khi tự động bắt đầu ván kế tiếp.
  game.nextRoundAt =
    game.endedAt + 750 + Math.max(0, dealerCards.length - 1) * 900 + 3000;
  room.status = 'finished';
  room.updatedAt = Date.now();
  room.expiresAt = Date.now() + 2 * 60 * 60 * 1000;
  return true;
}

function advanceTwentyOneTurn(room, currentUid) {
  const game = room.game,
    order = game.activeUids || [];
  const currentIndex = Math.max(-1, order.indexOf(currentUid));
  const nextUid = order
    .slice(currentIndex + 1)
    .find((uid) => game.handStatus?.[uid] === 'playing');
  if (nextUid) {
    game.turnUid = nextUid;
    game.turnStartedAt = Date.now();
  } else completeTwentyOneRound(room);
}

function checkCaro(board, index, mark) {
  const row = Math.floor(index / 15),
    col = index % 15;
  return [
    [1, 0],
    [0, 1],
    [1, 1],
    [1, -1],
  ].some(([dr, dc]) => {
    let backward = 0,
      forward = 0;
    for (let n = 1; n < 15; n++) {
      const r = row - dr * n,
        c = col - dc * n;
      if (r < 0 || r >= 15 || c < 0 || c >= 15 || board[r * 15 + c] !== mark)
        break;
      backward++;
    }
    for (let n = 1; n < 15; n++) {
      const r = row + dr * n,
        c = col + dc * n;
      if (r < 0 || r >= 15 || c < 0 || c >= 15 || board[r * 15 + c] !== mark)
        break;
      forward++;
    }
    if (backward + 1 + forward < 5) return false;
    const ends = [
      [row - dr * (backward + 1), col - dc * (backward + 1)],
      [row + dr * (forward + 1), col + dc * (forward + 1)],
    ];
    const blocked = ends.map(
      ([r, c]) =>
        r < 0 ||
        r >= 15 ||
        c < 0 ||
        c >= 15 ||
        (board[r * 15 + c] !== '0' && board[r * 15 + c] !== mark)
    );
    return !(blocked[0] && blocked[1]);
  });
}

const rc = (i) => [Math.floor(i / 9), i % 9];
function clearPath(board, from, to) {
  const [fr, fc] = rc(from),
    [tr, tc] = rc(to);
  const dr = Math.sign(tr - fr),
    dc = Math.sign(tc - fc);
  let r = fr + dr,
    c = fc + dc,
    count = 0;
  while (r !== tr || c !== tc) {
    if (board[r * 9 + c] !== '.') count++;
    r += dr;
    c += dc;
  }
  return count;
}
function pieceCanMove(board, from, to, seat) {
  if (from === to || from < 0 || to < 0 || from >= 90 || to >= 90) return false;
  const p = board[from],
    target = board[to];
  if (p === '.') return false;
  const red = p === p.toUpperCase();
  if (
    (seat === 1) !== red ||
    (target !== '.' && (target === target.toUpperCase()) === red)
  )
    return false;
  const [fr, fc] = rc(from),
    [tr, tc] = rc(to),
    dr = tr - fr,
    dc = tc - fc;
  switch (p.toUpperCase()) {
    case 'R':
      return (dr === 0 || dc === 0) && clearPath(board, from, to) === 0;
    case 'C': {
      if (dr !== 0 && dc !== 0) return false;
      const blockers = clearPath(board, from, to);
      return target === '.' ? blockers === 0 : blockers === 1;
    }
    case 'H': {
      if (
        !(
          (Math.abs(dr) === 2 && Math.abs(dc) === 1) ||
          (Math.abs(dr) === 1 && Math.abs(dc) === 2)
        )
      )
        return false;
      const leg =
        Math.abs(dr) === 2
          ? (fr + Math.sign(dr)) * 9 + fc
          : fr * 9 + fc + Math.sign(dc);
      return board[leg] === '.';
    }
    case 'E': {
      if (Math.abs(dr) !== 2 || Math.abs(dc) !== 2) return false;
      if (red ? tr < 5 : tr > 4) return false;
      return board[(fr + dr / 2) * 9 + fc + dc / 2] === '.';
    }
    case 'A':
      return (
        Math.abs(dr) === 1 &&
        Math.abs(dc) === 1 &&
        fc + dc >= 3 &&
        fc + dc <= 5 &&
        (red ? tr >= 7 : tr <= 2)
      );
    case 'K': {
      if (
        target.toUpperCase() === 'K' &&
        fc === tc &&
        clearPath(board, from, to) === 0
      )
        return true;
      return (
        Math.abs(dr) + Math.abs(dc) === 1 &&
        tc >= 3 &&
        tc <= 5 &&
        (red ? tr >= 7 : tr <= 2)
      );
    }
    case 'P':
      if (red)
        return (
          (dr === -1 && dc === 0) || (fr <= 4 && dr === 0 && Math.abs(dc) === 1)
        );
      return (
        (dr === 1 && dc === 0) || (fr >= 5 && dr === 0 && Math.abs(dc) === 1)
      );
    default:
      return false;
  }
}
function inCheck(board, seat) {
  const king = board.findIndex((p) => p === (seat === 1 ? 'K' : 'k'));
  if (king < 0) return true;
  for (let i = 0; i < 90; i++)
    if (pieceCanMove(board, i, king, seat === 1 ? 2 : 1)) return true;
  return false;
}
function legalXiangqi(board, from, to, seat) {
  if (!pieceCanMove(board, from, to, seat)) return false;
  const next = [...board];
  next[to] = next[from];
  next[from] = '.';
  return !inCheck(next, seat);
}
function hasLegalMove(board, seat) {
  for (let from = 0; from < 90; from++)
    for (let to = 0; to < 90; to++)
      if (legalXiangqi(board, from, to, seat)) return true;
  return false;
}

async function saveFinishedMatch(roomId, room) {
  if (!room?.game?.matchId) return;
  const players = {};
  Object.values(room.players || {}).forEach((player) => {
    players[player.seat] = {
      accountId: player.accountId || player.uid,
      name: player.name || 'KTV',
      avatar: player.avatar || '',
      seat: player.seat,
    };
  });
  await set(ref(gameDb, `matches/${room.game.matchId}`), {
    id: room.game.matchId,
    roomId,
    type: room.type,
    players,
    winnerAccountId: room.game.winnerUid
      ? room.players?.[room.game.winnerUid]?.accountId || room.game.winnerUid
      : '',
    draw: !!room.game.draw,
    reason: room.game.finishReason || 'normal',
    stake: Number(room.stake) || 0,
    moves: room.game.moves || 0,
    endedAt: room.game.endedAt,
    expiresAt: room.game.endedAt + 7 * 24 * 60 * 60 * 1000,
  });
  await settleVisCoin(roomId, room);
}

window.GameDB = {
  ensureAuth,
  async uid() {
    return (await ensureAuth()).uid;
  },
  ensureWallet,
  async submitNoituFeedback(payload = {}) {
    await ensureAuth();
    const kind = payload.kind === 'suggest' ? 'suggest' : 'report';
    const word = safeText(payload.word || '', 60).toLowerCase().replace(/\s+/g, ' ').trim();
    if (word.length < 3) throw new Error('Từ phản hồi không hợp lệ.');
    const accountId = safeKey(payload.accountId || 'anonymous');
    const feedbackRef = push(ref(gameDb, 'noituFeedback'));
    await set(feedbackRef, {
      kind,
      word,
      accountId,
      name: safeText(payload.name || 'KTV', 80),
      context: safeText(payload.context || '', 240),
      createdAt: Date.now(),
    });
    return feedbackRef.key;
  },
  async grantVisCoin(target, amount, actor) {
    void target;
    void amount;
    void actor;
    throw new Error(
      'Đã khóa cấp VisCoin từ trình duyệt. Chỉ backend xác thực mới được phép cấp Coin.'
    );
    /* istanbul ignore next -- legacy body kept temporarily for rollback */
    await ensureAuth();
    if (actor?.isAdmin !== true)
      throw new Error('Chỉ Admin mới được cấp VisCoin.');
    const cleanAmount = Math.floor(Number(amount) || 0);
    if (cleanAmount < 1 || cleanAmount > 1000000)
      throw new Error('Số Coin cấp phải từ 1 đến 1.000.000.');
    const accountId = safeText(target?.accountId || target?.id || '');
    if (!accountId) throw new Error('Chưa chọn KTV nhận Coin.');
    const key = safeKey(accountId);
    const now = Date.now();
    const result = await runTransaction(
      ref(gameDb, `coinSystem/wallets/${key}`),
      (wallet) => {
        wallet ||= {
          accountId,
          name: safeText(target?.name || 'KTV'),
          avatar: '',
          balance: 0,
          createdAt: now,
        };
        wallet.accountId = accountId;
        wallet.name = safeText(target?.name || wallet.name || 'KTV');
        wallet.avatar = /^https?:\/\//i.test(target?.avatar || '')
          ? safeText(target.avatar, 1200)
          : wallet.avatar || '';
        if (!wallet.unlimited)
          wallet.balance =
            Math.max(0, Number(wallet.balance) || 0) + cleanAmount;
        wallet.updatedAt = now;
        return wallet;
      }
    );
    if (!result.committed) throw new Error('Không thể cấp VisCoin.');
    const txId = `admin_grant_${now}_${key}`;
    const grantedWallet = result.snapshot.val() || {};
    await set(ref(gameDb, `coinSystem/transactions/${txId}`), {
      id: txId,
      accountId,
      name: safeText(target?.name || 'KTV'),
      type: 'admin_grant',
      delta: grantedWallet.unlimited ? 0 : cleanAmount,
      balanceAfter: grantedWallet.unlimited
        ? null
        : Number(grantedWallet.balance) || 0,
      grantedById: safeText(actor?.accountId || ''),
      grantedByName: safeText(actor?.name || 'Admin'),
      createdAt: now,
    });
    return result.snapshot.val();
  },
  async createRoom(type, profile, turnSeconds = 30, stake = 10) {
    const user = await ensureAuth(),
      player = normalizeProfile(profile, user.uid);
    const wallet = await ensureWallet(profile);
    const roomRef = push(ref(gameDb, 'rooms'));
    const now = Date.now();
    const allowedTimes = [0, 15, 30, 60, 90, 120, 180];
    const defaultTurnSeconds = type === 'twentyone' ? 90 : 30;
    const safeTurnSeconds = allowedTimes.includes(Number(turnSeconds))
      ? Number(turnSeconds)
      : defaultTurnSeconds;
    const safeStake = ALLOWED_STAKES.includes(Number(stake))
      ? Number(stake)
      : 10;
    if (!wallet.unlimited && (wallet.balance || 0) < safeStake)
      throw new Error(`Bạn cần tối thiểu ${safeStake} VisCoin để tạo bàn này.`);
    const room = {
      id: roomRef.key,
      code: roomCode(),
      type: ['xiangqi', 'battleship', 'twentyone', 'noitu', 'vuatiengviet'].includes(type)
        ? type
        : 'caro',
      turnSeconds: safeTurnSeconds,
      stake: safeStake,
      status: 'waiting',
      hostUid: user.uid,
      createdAt: now,
      updatedAt: now,
      expiresAt: now + 2 * 60 * 60 * 1000,
      maxPlayers: type === 'twentyone' ? TWENTY_ONE_MAX_PLAYERS : 2,
      players: {
        [user.uid]: {
          ...player,
          seat: 1,
          joinedAt: now,
          ready: false,
          waitingNext: false,
        },
      },
    };
    await set(roomRef, room);
    await syncRoomSummary(roomRef.key, room).catch(() => {});
    await registerRoomDisconnect(roomRef.key, user, room, true).catch(() => {});
    return roomRef.key;
  },
  async joinRoom(roomId, profile) {
    const user = await ensureAuth(),
      player = normalizeProfile(profile, user.uid);
    const roomBefore = (await get(ref(gameDb, `rooms/${roomId}`))).val();
    if (!roomBefore) {
      await remove(ref(gameDb, `roomSummaries/${roomId}`)).catch(() => {});
      throw new Error(
        'Phòng vừa đóng hoặc đã bị xóa. Danh sách phòng đã được làm mới.'
      );
    }
    const wallet = await ensureWallet(profile);
    if (
      !wallet.unlimited &&
      (wallet.balance || 0) < (Number(roomBefore.stake) || 0)
    ) {
      throw new Error(
        `Bạn cần tối thiểu ${Number(roomBefore.stake) || 0} VisCoin để vào bàn này.`
      );
    }
    let joinError = '';
    const result = await runTransaction(
      ref(gameDb, `rooms/${roomId}`),
      (room) => {
        if (room === null) return room;
        const isTwentyOne = room?.type === 'twentyone';
        if (
          (!isTwentyOne && room.status !== 'waiting') ||
          (isTwentyOne &&
            !['waiting', 'playing', 'finished'].includes(room.status))
        ) {
          joinError = 'Trạng thái phòng không cho phép vào lúc này.';
          return;
        }
        room.players ||= {};

        // Dọn dẹp người chơi cũ đã rời bàn (có leftAt) và không còn trong ván bài hiện tại
        Object.keys(room.players).forEach((uid) => {
          const existing = room.players[uid];
          const isReturningAccount =
            existing?.accountId &&
            player.accountId &&
            String(existing.accountId) === String(player.accountId);
          const isActiveInGame =
            isTwentyOne &&
            room.status === 'playing' &&
            room.game?.activeUids?.includes(uid);
          if (existing?.leftAt && !isReturningAccount && !isActiveInGame) {
            delete room.players[uid];
          }
        });

        const sameAccountEntry = Object.entries(room.players).find(
          ([uid, existing]) =>
            uid !== user.uid &&
            existing.accountId &&
            player.accountId &&
            String(existing.accountId) === String(player.accountId)
        );
        if (sameAccountEntry) {
          const [oldUid, existing] = sameAccountEntry;
          room.players[user.uid] = { ...existing, ...player, uid: user.uid };
          delete room.players[oldUid];
          if (room.hostUid === oldUid) room.hostUid = user.uid;
          if (room.game?.turnUid === oldUid) room.game.turnUid = user.uid;
          if (room.game?.activeUids)
            room.game.activeUids = room.game.activeUids.map((uid) =>
              uid === oldUid ? user.uid : uid
            );
          if (room.status === 'playing' && room.type === 'twentyone') {
            room.game.escrowUidMap ||= {};
            room.game.escrowUidMap[user.uid] =
              room.game.escrowUidMap[oldUid] || oldUid;
            delete room.game.escrowUidMap[oldUid];
          }
          if (room.game?.hands?.[oldUid]) {
            room.game.hands[user.uid] = room.game.hands[oldUid];
            delete room.game.hands[oldUid];
          }
          if (room.game?.handStatus?.[oldUid]) {
            room.game.handStatus[user.uid] = room.game.handStatus[oldUid];
            delete room.game.handStatus[oldUid];
          }
          if (room.game?.results?.[oldUid]) {
            room.game.results[user.uid] = room.game.results[oldUid];
            delete room.game.results[oldUid];
          }
        }

        if (room.status === 'finished' && !isTwentyOne) {
          room.status = 'waiting';
          room.game = null;
          room.rematch = null;
          room.drawOfferUid = null;
          room.drawOfferedAt = null;
        }

        const limit = isTwentyOne ? TWENTY_ONE_MAX_PLAYERS : 2;
        const activePlayerCount = Object.values(room.players).filter(
          (p) => !p.leftAt
        ).length;
        if (!room.players[user.uid] && activePlayerCount >= limit) {
          joinError = 'Phòng đã đủ người chơi.';
          return;
        }

        const usedSeats = new Set(
          Object.values(room.players)
            .filter((p) => !p.leftAt)
            .map((item) => Number(item.seat))
        );
        let seat = room.players[user.uid]?.seat;
        if (!seat)
          for (let candidate = 1; candidate <= limit; candidate++)
            if (!usedSeats.has(candidate)) {
              seat = candidate;
              break;
            }
        const existingPlayer = room.players[user.uid];
        const isActiveRoundPlayer = room.game?.activeUids?.includes(user.uid);
        room.players[user.uid] = {
          ...existingPlayer,
          ...player,
          seat: seat || 2,
          joinedAt: existingPlayer?.joinedAt || Date.now(),
          ready: existingPlayer?.ready || false,
          waitingNext:
            isTwentyOne && room.status === 'playing'
              ? !isActiveRoundPlayer
              : false,
        };
        delete room.players[user.uid].leftAt;
        room.updatedAt = Date.now();
        return room;
      }
    );
    if (!result.committed) {
      const roomAfter = (await get(ref(gameDb, `rooms/${roomId}`))).val();
      if (!roomAfter)
        await remove(ref(gameDb, `roomSummaries/${roomId}`)).catch(() => {});
      const joinedEntry = Object.entries(roomAfter?.players || {}).find(
        ([uid, existing]) =>
          uid === user.uid ||
          (existing?.accountId &&
            String(existing.accountId) === String(player.accountId))
      );
      if (joinedEntry && !joinedEntry[1]?.leftAt) {
        await syncRoomSummary(roomId, roomAfter).catch(() => {});
        await registerRoomDisconnect(roomId, user, roomAfter, false).catch(
          () => {}
        );
        return;
      }
      const isTwentyOne = roomAfter?.type === 'twentyone';
      const activeCount = Object.values(roomAfter?.players || {}).filter(
        (item) => !item.leftAt
      ).length;
      const limit = isTwentyOne ? TWENTY_ONE_MAX_PLAYERS : 2;
      throw new Error(
        joinError ||
          (roomAfter
            ? activeCount >= limit
              ? 'Phòng đã đủ người chơi.'
              : 'Firebase chưa xác nhận yêu cầu vào phòng. Vui lòng thử lại sau vài giây.'
            : 'Phòng vừa đóng hoặc đã bị xóa.')
      );
    }
    await syncRoomSummary(roomId, result.snapshot.val()).catch(() => {});
    await registerRoomDisconnect(
      roomId,
      user,
      result.snapshot.val(),
      false
    ).catch(() => {});
  },
  async startRoom(roomId) {
    const user = await ensureAuth();
    const roomBefore = (await get(ref(gameDb, `rooms/${roomId}`))).val();
    for (const player of Object.values(roomBefore?.players || {})) {
      if (
        (await walletBalance(player.accountId || player.uid)) <
        (Number(roomBefore.stake) || 0)
      ) {
        throw new Error(
          `${player.name || 'Người chơi'} không còn đủ VisCoin để bắt đầu.`
        );
      }
    }
    const result = await runTransaction(
      ref(gameDb, `rooms/${roomId}`),
      (room) => {
        if (room === null) return room;
        const activePlayers = Object.values(room.players || {}).filter(
          (p) => !p.leftAt
        );
        if (
          room.hostUid !== user.uid ||
          room.status !== 'waiting' ||
          activePlayers.length !== 2
        )
          return;
        room.status = room.type === 'battleship' ? 'placing' : 'playing';
        room.updatedAt = Date.now();
        room.expiresAt = Date.now() + 4 * 60 * 60 * 1000;
        room.game =
          room.type === 'battleship'
            ? {
                turn: 1,
                moves: 0,
                winnerUid: '',
                draw: false,
                reefs: battleReefs(roomId),
                fleets: {},
                shots: {},
                ready: {},
                lastMove: null,
                turnStartedAt: Date.now(),
              }
            : room.type === 'vuatiengviet'
              ? window.VuaTiengViet.createPvpState(Date.now())
            : room.type === 'noitu'
              ? (() => {
                  const dict = window.NoiTuDict;
                  const starter = dict ? dict.getRandomStarterWord() : 'hoạt động';
                  const syls = dict ? dict.getSyllables(starter) : starter.split(' ');
                  return {
                    turn: 1,
                    moves: 1,
                    history: [{ word: starter, uid: 'system', name: '🎲 Từ khởi đầu', timestamp: Date.now() }],
                    usedWords: { [starter]: true },
                    lastWord: starter,
                    lastSyllable: syls ? syls[1] : 'động',
                    winnerUid: '',
                    draw: false,
                    turnStartedAt: Date.now(),
                  };
                })()
              : {
                  board: room.type === 'caro' ? emptyCaro() : initialXiangqi(),
                  turn: 1,
                  moves: 0,
                  winnerUid: '',
                  draw: false,
                  lastMove: null,
                  turnStartedAt: Date.now(),
                };
        return room;
      }
    );
    if (!result.committed)
      throw new Error('Cần đủ 2 người và chỉ chủ phòng mới được bắt đầu.');
  },
  async setTwentyOneReady(roomId, ready = true) {
    const user = await ensureAuth();
    const result = await runTransaction(
      ref(gameDb, `rooms/${roomId}`),
      (room) => {
        if (room === null) return room;
        const player = room?.players?.[user.uid];
        if (!player || room.type !== 'twentyone' || room.status === 'playing')
          return;
        const hadReadyPlayer = Object.values(room.players || {}).some(
          (item) => item.ready
        );
        player.ready = !!ready;
        player.waitingNext = false;
        if (
          ready &&
          room.status === 'finished' &&
          !hadReadyPlayer &&
          room.game
        ) {
          room.game.nextRoundAt = Date.now() + 3000;
        }
        room.updatedAt = Date.now();
        return room;
      }
    );
    if (!result.committed)
      throw new Error('Không thể đổi trạng thái sẵn sàng lúc này.');
  },
  async startTwentyOne(roomId) {
    const user = await ensureAuth();
    const roomRef = ref(gameDb, `rooms/${roomId}`);
    const before = (await get(roomRef)).val();
    if (
      !before ||
      before.type !== 'twentyone' ||
      before.hostUid !== user.uid ||
      !['waiting', 'finished'].includes(before.status)
    ) {
      throw new Error('Chỉ chủ bàn mới có thể bắt đầu ván 21 Điểm.');
    }
    const readyEntries = Object.entries(before.players || {})
      .filter(([, player]) => player.ready && !player.leftAt)
      .sort(([, a], [, b]) => a.seat - b.seat);
    // Chỉ đọc ví của những người đã sẵn sàng, không tải toàn bộ coinSystem.
    const walletPairs = await Promise.all(readyEntries.map(async ([uid, player]) => {
      const accountId = String(player.accountId || uid);
      const snap = await get(ref(gameDb, `coinSystem/wallets/${safeKey(accountId)}`));
      return [accountId, snap.val() || null];
    }));
    const serverWallets = Object.fromEntries(walletPairs);
    const balanceOf = (player) => {
      const accountId = String(player.accountId || player.uid);
      const wallet = serverWallets[accountId];
      if (!wallet) return 0;
      return wallet.unlimited
        ? Number.MAX_SAFE_INTEGER
        : Math.max(0, Number(wallet.balance) || 0);
    };
    const activeEntries = readyEntries.filter(
      ([, player]) => balanceOf(player) >= (Number(before.stake) || 0)
    );
    if (!activeEntries.length) {
      await runTransaction(roomRef, (room) => {
        if (!room || !['waiting', 'finished'].includes(room.status)) return room;
        Object.values(room.players || {}).forEach((player) => {
          if (player.ready && balanceOf(player) < Number(room.stake || 0)) {
            player.ready = false;
            player.waitingNext = true;
          }
        });
        if (room.game) delete room.game.nextRoundAt;
        room.updatedAt = Date.now();
        return room;
      });
      throw new Error(
        'Không còn KTV sẵn sàng nào đủ VisCoin cho ván tiếp theo.'
      );
    }
    const roundId = `twentyone_${roomId}_${Date.now()}`;
    const activePlayers = activeEntries.map(([uid, player]) => ({
      ...player,
      uid,
    }));
    await reserveTwentyOneBets(roomId, roundId, activePlayers, before.stake);
    const deck = twentyOneDeck();
    const result = await runTransaction(roomRef, (room) => {
      if (room === null) return room;
      if (
        room.type !== 'twentyone' ||
        room.hostUid !== user.uid ||
        !['waiting', 'finished'].includes(room.status)
      )
        return;
      const stillReady = activeEntries.every(
        ([uid]) => room.players?.[uid]?.ready && !room.players?.[uid]?.leftAt
      );
      if (!stillReady) return;
      const hands = {},
        handStatus = {},
        revealedCards = {};
      let deckPos = 0;
      for (const [uid] of activeEntries) {
        hands[uid] = [deck[deckPos++], deck[deckPos++]];
        revealedCards[uid] = { 0: true };
      }
      const dealerCards = [deck[deckPos++], deck[deckPos++]];
      const activeUids = activeEntries.map(([uid]) => uid);
      for (const uid of activeUids) {
        const hand = twentyOneHand(hands[uid]);
        handStatus[uid] =
          hand.xiBan || hand.xiDach || hand.nguLinh
            ? 'reveal_pending'
            : 'playing';
      }
      const firstUid =
        activeUids.find((uid) => handStatus[uid] === 'playing') || '';
      Object.entries(room.players || {}).forEach(([uid, player]) => {
        // Sẵn sàng chỉ cần xác nhận một lần khi mới vào bàn. Người đã tham
        // gia ván này tiếp tục được đưa vào các ván sau cho đến khi rời bàn.
        const hasEnoughCoin = balanceOf(player) >= Number(room.stake || 0);
        player.ready = activeUids.includes(uid)
          ? true
          : !!player.ready && hasEnoughCoin;
        player.waitingNext = !activeUids.includes(uid);
      });
      room.status = 'playing';
      room.game = {
        roundId,
        phase: 'players',
        deck,
        deckPos,
        dealerCards,
        hands,
        handStatus,
        revealedCards,
        activeUids,
        turnUid: firstUid,
        turnStartedAt: Date.now(),
        results: {},
      };
      room.updatedAt = Date.now();
      room.expiresAt = Date.now() + 2 * 60 * 60 * 1000;
      if (!firstUid) completeTwentyOneRound(room);
      return room;
    });
    if (!result.committed) {
      await refundTwentyOneBets(roundId);
      throw new Error(
        'Trạng thái bàn vừa thay đổi. Tiền cược đã được hoàn lại.'
      );
    }
    const room = result.snapshot.val();
    if (room?.status === 'finished') await settleTwentyOne(roomId, room);
  },
  async twentyOneAction(roomId, action) {
    const user = await ensureAuth();
    let actionError = 'Không thể thực hiện thao tác.';
    const result = await runTransaction(
      ref(gameDb, `rooms/${roomId}`),
      (room) => {
        if (room === null) return room;
        const game = room?.game,
          cards = game?.hands?.[user.uid];
        if (
          room.type !== 'twentyone' ||
          room.status !== 'playing' ||
          !['players', 'awaiting_reveal'].includes(game?.phase) ||
          !cards
        )
          return;
        if (
          game.turnUid !== user.uid ||
          game.handStatus?.[user.uid] !== 'playing'
        ) {
          actionError = 'Chưa đến lượt của bạn.';
          return;
        }
        if (!twentyOneCardsRevealed(game, user.uid)) {
          actionError = 'Bạn hãy nặn hoặc lật hết các lá bài úp trước.';
          return;
        }
        const hand = twentyOneHand(cards);
        if (action === 'stand') {
          if (
            hand.score < 16 &&
            cards.length < 5 &&
            !hand.xiBan &&
            !hand.xiDach
          ) {
            actionError = 'Bài chưa đủ 16 điểm nên chưa thể dằn.';
            return;
          }
          game.handStatus[user.uid] = 'stand';
          advanceTwentyOneTurn(room, user.uid);
        } else if (action === 'hit') {
          if (
            cards.length >= 5 ||
            hand.xiBan ||
            hand.xiDach ||
            hand.nguLinh ||
            hand.bust
          ) {
            actionError = 'Bài này không thể rút thêm.';
            return;
          }
          cards.push(game.deck[game.deckPos++]);
          const nextHand = twentyOneHand(cards);
          if (
            nextHand.bust ||
            cards.length >= 5 ||
            nextHand.xiBan ||
            nextHand.xiDach ||
            nextHand.nguLinh
          ) {
            game.handStatus[user.uid] = 'reveal_pending';
          }
          game.turnStartedAt = Date.now();
        } else {
          actionError = 'Thao tác không hợp lệ.';
          return;
        }
        room.updatedAt = Date.now();
        return room;
      }
    );
    if (!result.committed) throw new Error(actionError);
    const room = result.snapshot.val();
    if (room?.status === 'finished') await settleTwentyOne(roomId, room);
  },
  async revealTwentyOneCard(roomId, cardIndex) {
    const user = await ensureAuth();
    const result = await runTransaction(
      ref(gameDb, `rooms/${roomId}`),
      (room) => {
        if (room === null) return room;
        const game = room?.game;
        const cards = game?.hands?.[user.uid];
        const index = Number(cardIndex);
        if (
          room.type !== 'twentyone' ||
          room.status !== 'playing' ||
          !cards ||
          index < 1 ||
          index >= cards.length
        )
          return;

        game.revealedCards ||= {};
        game.revealedCards[user.uid] ||= { 0: true };
        game.revealedCards[user.uid][index] = true;

        if (
          twentyOneCardsRevealed(game, user.uid) &&
          game.handStatus?.[user.uid] === 'reveal_pending'
        ) {
          const hand = twentyOneHand(cards);
          game.handStatus[user.uid] = hand.bust ? 'bust' : 'stand';
          if (game.turnUid === user.uid) advanceTwentyOneTurn(room, user.uid);
        }

        const hasPlayingHand = (game.activeUids || []).some(
          (uid) => game.handStatus?.[uid] === 'playing'
        );
        const hasPendingReveal = (game.activeUids || []).some(
          (uid) => !twentyOneCardsRevealed(game, uid)
        );
        if (!hasPlayingHand && !hasPendingReveal) completeTwentyOneRound(room);
        else if (!hasPlayingHand) {
          game.phase = 'awaiting_reveal';
          game.turnUid = '';
        }
        room.updatedAt = Date.now();
        return room;
      }
    );
    if (!result.committed) throw new Error('Không thể lật lá bài này.');
    const room = result.snapshot.val();
    if (room?.status === 'finished') await settleTwentyOne(roomId, room);
  },
  async ensureTwentyOneSettlement(roomId) {
    const room = (await get(ref(gameDb, `rooms/${roomId}`))).val();
    if (room?.type === 'twentyone' && room?.game?.phase === 'settled')
      await settleTwentyOne(roomId, room);
  },
  async move(roomId, from, to = null) {
    const user = await ensureAuth();
    let moveError = 'Nước đi không hợp lệ.';
    const result = await runTransaction(
      ref(gameDb, `rooms/${roomId}`),
      (room) => {
        if (room === null) return room;
        if (room.status !== 'playing' || !room.game) return;
        const player = room.players?.[user.uid];
        if (!player || player.seat !== room.game.turn) {
          moveError = 'Chưa tới lượt của bạn.';
          return;
        }
        if (
          room.turnSeconds > 0 &&
          Date.now() - (room.game.turnStartedAt || room.updatedAt || 0) >
            room.turnSeconds * 1000 + 1500
        ) {
          moveError = 'Đã hết thời gian suy nghĩ.';
          return;
        }
        room.game.lastMoveAuto = false;
        if (room.type === 'battleship') {
          const index = Number(from);
          const opponentEntry = Object.entries(room.players || {}).find(
            ([uid]) => uid !== user.uid
          );
          if (
            !opponentEntry ||
            !Number.isInteger(index) ||
            index < 0 ||
            index >= BATTLE_SIZE * BATTLE_SIZE
          )
            return;
          room.game.shots ||= {};
          room.game.shots[user.uid] ||= {};
          if (room.game.shots[user.uid][index] !== undefined) {
            moveError = 'Ô này đã được bắn rồi.';
            return;
          }
          const opponentUid = opponentEntry[0],
            fleet = room.game.fleets?.[opponentUid] || [];
          const ship = fleet.find((s) =>
            (s.cells || []).map(Number).includes(index)
          );
          const hit = !!ship;
          room.game.shots[user.uid][index] = hit ? 'hit' : 'miss';
          room.game.lastMove = { index, uid: user.uid, hit };
          room.game.moves++;
          if (hit) {
            if (
              (ship.cells || []).every(
                (cell) => room.game.shots[user.uid][cell] === 'hit'
              )
            )
              room.game.lastMove.sunkLength = Number(ship.length);
            const allCells = fleet.flatMap((s) => s.cells || []).map(Number);
            if (
              allCells.every(
                (cell) => room.game.shots[user.uid][cell] === 'hit'
              )
            )
              room.game.winnerUid = user.uid;
          }
        } else if (room.type === 'caro') {
          const index = Number(from),
            chars = room.game.board.split('');
          if (!Number.isInteger(index) || chars[index] !== '0') return;
          const mark = String(player.seat);
          chars[index] = mark;
          room.game.board = chars.join('');
          room.game.lastMove = index;
          room.game.moves++;
          if (checkCaro(chars, index, mark)) room.game.winnerUid = user.uid;
          else if (room.game.moves >= 225) room.game.draw = true;
        } else {
          const chars = room.game.board.split('');
          if (!legalXiangqi(chars, Number(from), Number(to), player.seat))
            return;
          const captured = chars[to];
          chars[to] = chars[from];
          chars[from] = '.';
          room.game.board = chars.join('');
          room.game.lastMove = { from: Number(from), to: Number(to) };
          room.game.moves++;
          const other = player.seat === 1 ? 2 : 1;
          if (captured.toUpperCase() === 'K' || !hasLegalMove(chars, other))
            room.game.winnerUid = user.uid;
          else room.game.check = inCheck(chars, other);
        }
        if (room.game.winnerUid || room.game.draw) {
          room.status = 'finished';
          room.game.endedAt = Date.now();
          room.game.matchId = `${roomId}_${room.game.endedAt}`;
          room.expiresAt = Date.now() + 7 * 24 * 60 * 60 * 1000;
        } else {
          // Hải Chiến: bắn trúng được giữ lượt, chỉ bắn trượt mới đổi bên.
          room.game.turn =
            room.type === 'battleship' && room.game.lastMove?.hit
              ? player.seat
              : player.seat === 1
                ? 2
                : 1;
          room.game.turnStartedAt = Date.now();
          room.pauseRequest = null;
          room.resumeApprovals = null;
        }
        room.updatedAt = Date.now();
        return room;
      }
    );
    if (!result.committed) throw new Error(moveError);
    const finishedRoom = result.snapshot.val();
    if (finishedRoom?.status === 'finished')
      await saveFinishedMatch(roomId, finishedRoom);
  },
  async rematch(roomId) {
    const user = await ensureAuth();
    const roomBefore = (await get(ref(gameDb, `rooms/${roomId}`))).val();
    const myAccountId = roomBefore?.players?.[user.uid]?.accountId || user.uid;
    if ((await walletBalance(myAccountId)) < (Number(roomBefore?.stake) || 0)) {
      throw new Error('Bạn không đủ VisCoin để chơi lại mức cược này.');
    }
    const result = await runTransaction(
      ref(gameDb, `rooms/${roomId}`),
      (room) => {
        if (room === null) return room;
        if (room.status !== 'finished' || !room.players?.[user.uid]) return;
        room.rematch ||= {};
        room.rematch[user.uid] = true;
        if (Object.keys(room.rematch).length === 2) {
          Object.values(room.players).forEach(
            (p) => (p.seat = p.seat === 1 ? 2 : 1)
          );
          room.status = room.type === 'battleship' ? 'placing' : 'playing';
          room.game =
            room.type === 'battleship'
              ? {
                  turn: 1,
                  moves: 0,
                  winnerUid: '',
                  draw: false,
                  reefs: battleReefs(`${roomId}_${Date.now()}`),
                  fleets: {},
                  shots: {},
                  ready: {},
                  lastMove: null,
                  turnStartedAt: Date.now(),
                }
              : room.type === 'vuatiengviet'
                ? window.VuaTiengViet.createPvpState(Date.now())
              : room.type === 'noitu'
                ? (() => {
                    const dict = window.NoiTuDict;
                    const starter = dict ? dict.getRandomStarterWord() : 'hoạt động';
                    const syls = dict ? dict.getSyllables(starter) : starter.split(' ');
                    return {
                      turn: 1,
                      moves: 1,
                      history: [{ word: starter, uid: 'system', name: '🎲 Từ khởi đầu', timestamp: Date.now() }],
                      usedWords: { [starter]: true },
                      lastWord: starter,
                      lastSyllable: syls ? syls[1] : 'động',
                      winnerUid: '',
                      draw: false,
                      turnStartedAt: Date.now(),
                    };
                  })()
                : {
                    board: room.type === 'caro' ? emptyCaro() : initialXiangqi(),
                    turn: 1,
                    moves: 0,
                    winnerUid: '',
                    draw: false,
                    lastMove: null,
                    turnStartedAt: Date.now(),
                  };
          room.rematch = null;
          room.drawOfferUid = null;
          room.drawOfferedAt = null;
          Object.values(room.players).forEach((p) => delete p.leftAt);
          room.expiresAt = Date.now() + 4 * 60 * 60 * 1000;
        }
        room.updatedAt = Date.now();
        return room;
      }
    );
    if (!result.committed) throw new Error('Không thể xin chơi lại.');
  },
  async watchRoom(roomId, profile) {
    const user = await ensureAuth(),
      spectator = normalizeProfile(profile, user.uid);
    const result = await runTransaction(
      ref(gameDb, `rooms/${roomId}`),
      (room) => {
        if (room === null) return room;
        if (room.status === 'waiting' || room.players?.[user.uid]) return;
        room.spectators ||= {};
        if (
          !room.spectators[user.uid] &&
          Object.keys(room.spectators).length >= 5
        )
          return;
        room.spectators[user.uid] = { ...spectator, joinedAt: Date.now() };
        room.updatedAt = Date.now();
        return room;
      }
    );
    if (!result.committed)
      throw new Error(
        'Không thể theo dõi: phòng chưa bắt đầu hoặc đã đủ 5 khán giả.'
      );
    await syncRoomSummary(roomId, result.snapshot.val()).catch(() => {});
  },
  async placeBattleFleet(roomId, ships) {
    const user = await ensureAuth();
    const result = await runTransaction(
      ref(gameDb, `rooms/${roomId}`),
      (room) => {
        if (room === null) return room;
        if (
          room.type !== 'battleship' ||
          room.status !== 'placing' ||
          !room.players?.[user.uid]
        )
          return;
        if (!validBattleFleet(ships, room.game?.reefs || [])) return;
        room.game.fleets ||= {};
        room.game.ready ||= {};
        room.game.fleets[user.uid] = ships.map((s) => ({
          length: Number(s.length),
          cells: s.cells.map(Number),
        }));
        room.game.ready[user.uid] = true;
        if (Object.keys(room.game.ready).length === 2) {
          room.status = 'playing';
          room.game.turn = 1;
          room.game.turnStartedAt = Date.now();
        }
        room.updatedAt = Date.now();
        return room;
      }
    );
    if (!result.committed)
      throw new Error(
        'Đội hình tàu không hợp lệ hoặc phòng không còn ở bước bố trí.'
      );
  },
  async offerDraw(roomId) {
    const user = await ensureAuth();
    const result = await runTransaction(
      ref(gameDb, `rooms/${roomId}`),
      (room) => {
        if (
          !room ||
          room.type === 'caro' ||
          room.status !== 'playing' ||
          !room.players?.[user.uid]
        )
          return;
        if (room.drawOfferUid && room.drawOfferUid !== user.uid) {
          room.status = 'finished';
          room.game.draw = true;
          room.game.finishReason = 'draw_agreed';
          room.game.endedAt = Date.now();
          room.game.matchId = `${roomId}_${room.game.endedAt}`;
          room.drawOfferUid = null;
          room.expiresAt = Date.now() + 7 * 24 * 60 * 60 * 1000;
        } else {
          room.drawOfferUid = user.uid;
          room.drawOfferedAt = Date.now();
        }
        room.updatedAt = Date.now();
        return room;
      }
    );
    if (!result.committed) throw new Error('Không thể gửi đề nghị hòa.');
    const room = result.snapshot.val();
    if (room?.status === 'finished') await saveFinishedMatch(roomId, room);
  },
  async declineDraw(roomId) {
    const user = await ensureAuth();
    await runTransaction(ref(gameDb, `rooms/${roomId}`), (room) => {
      if (
        !room ||
        !room.players?.[user.uid] ||
        !room.drawOfferUid ||
        room.drawOfferUid === user.uid
      )
        return;
      room.drawOfferUid = null;
      room.drawOfferedAt = null;
      room.updatedAt = Date.now();
      return room;
    });
  },
  async resign(roomId) {
    const user = await ensureAuth();
    const result = await runTransaction(
      ref(gameDb, `rooms/${roomId}`),
      (room) => {
        if (
          !room ||
          room.status !== 'playing' ||
          !room.players?.[user.uid]
        )
          return;
        const winner = Object.keys(room.players).find(
          (uid) => uid !== user.uid
        );
        if (!winner) return;
        room.status = 'finished';
        room.game.winnerUid = winner;
        room.game.finishReason = 'resign';
        room.game.endedAt = Date.now();
        room.game.matchId = `${roomId}_${room.game.endedAt}`;
        room.expiresAt = Date.now() + 7 * 24 * 60 * 60 * 1000;
        room.updatedAt = Date.now();
        return room;
      }
    );
    if (!result.committed) throw new Error('Không thể đầu hàng lúc này.');
    await saveFinishedMatch(roomId, result.snapshot.val());
  },
  async claimTimeout(roomId) {
    const user = await ensureAuth();
    const result = await runTransaction(
      ref(gameDb, `rooms/${roomId}`),
      (room) => {
        if (
          !room ||
          room.status !== 'playing' ||
          !room.game ||
          !(room.turnSeconds > 0)
        )
          return;
        if (!room.players?.[user.uid] || room.players[user.uid].leftAt) return;
        const started = room.game.turnStartedAt || room.updatedAt || 0;
        if (Date.now() - started < room.turnSeconds * 1000 + 1500) return;
        if (room.type === 'noitu') {
          const currentSeat = room.game.turn;
          const winnerEntry = Object.entries(room.players || {}).find(
            ([, p]) => p.seat !== currentSeat && !p.leftAt
          );
          if (winnerEntry) {
            room.game.winnerUid = winnerEntry[0];
            room.game.finishReason = 'timeout';
            room.status = 'finished';
            room.game.endedAt = Date.now();
            room.game.matchId = `${roomId}_${room.game.endedAt}`;
            room.expiresAt = Date.now() + 7 * 24 * 60 * 60 * 1000;
          }
          room.updatedAt = Date.now();
          return room;
        }
        if (room.type === 'twentyone') {
          const turnUid = room.game.turnUid,
            cards = room.game.hands?.[turnUid];
          if (
            !turnUid ||
            !cards ||
            room.game.handStatus?.[turnUid] !== 'playing'
          )
            return;
          if (!twentyOneCardsRevealed(room.game, turnUid)) {
            room.game.turnStartedAt = Date.now();
            room.updatedAt = Date.now();
            return room;
          }
          const hand = twentyOneHand(cards);
          if (hand.score >= 16 || cards.length >= 5) {
            room.game.handStatus[turnUid] = 'stand';
            advanceTwentyOneTurn(room, turnUid);
          } else {
            cards.push(room.game.deck[room.game.deckPos++]);
            const nextHand = twentyOneHand(cards);
            if (nextHand.bust || cards.length >= 5 || nextHand.nguLinh) {
              room.game.handStatus[turnUid] = 'reveal_pending';
            }
            room.game.turnStartedAt = Date.now();
          }
          room.game.lastMoveAuto = true;
          room.updatedAt = Date.now();
          return room;
        }
        const seat = room.game.turn;
        if (room.type === 'battleship') {
          const shooterEntry = Object.entries(room.players || {}).find(
            ([, p]) => p.seat === seat
          );
          const targetEntry = Object.entries(room.players || {}).find(
            ([, p]) => p.seat !== seat
          );
          if (!shooterEntry || !targetEntry) return;
          const shooterUid = shooterEntry[0],
            targetUid = targetEntry[0];
          room.game.shots ||= {};
          room.game.shots[shooterUid] ||= {};
          const available = Array.from(
            { length: BATTLE_SIZE * BATTLE_SIZE },
            (_, i) => i
          ).filter((i) => room.game.shots[shooterUid][i] === undefined);
          if (!available.length) return;
          const index =
            available[(room.game.turnStartedAt || 0) % available.length];
          const fleet = room.game.fleets?.[targetUid] || [];
          const hit = fleet.some((s) =>
            (s.cells || []).map(Number).includes(index)
          );
          room.game.shots[shooterUid][index] = hit ? 'hit' : 'miss';
          room.game.lastMove = { index, uid: shooterUid, hit };
          room.game.moves = (room.game.moves || 0) + 1;
          room.game.lastMoveAuto = true;
          if (hit) {
            const sunk = fleet.find((s) =>
              (s.cells || []).map(Number).includes(index)
            );
            if (
              sunk &&
              (sunk.cells || []).every(
                (cell) => room.game.shots[shooterUid][cell] === 'hit'
              )
            )
              room.game.lastMove.sunkLength = Number(sunk.length);
            if (
              fleet
                .flatMap((s) => s.cells || [])
                .map(Number)
                .every((cell) => room.game.shots[shooterUid][cell] === 'hit')
            )
              room.game.winnerUid = shooterUid;
          }
        } else if (room.type === 'caro') {
          const board = room.game.board.split('');
          const empty = board
            .map((value, index) => (value === '0' ? index : -1))
            .filter((index) => index >= 0);
          if (!empty.length) return;
          const pick = empty[(room.game.turnStartedAt || 0) % empty.length];
          const mark = String(seat);
          board[pick] = mark;
          room.game.board = board.join('');
          room.game.lastMove = pick;
          room.game.moves = (room.game.moves || 0) + 1;
          room.game.lastMoveAuto = true;
          if (checkCaro(board, pick, mark)) {
            const winner = Object.entries(room.players || {}).find(
              ([, player]) => player.seat === seat
            )?.[0];
            room.game.winnerUid = winner || '';
          } else if (room.game.moves >= 225) room.game.draw = true;
        } else {
          const board = room.game.board.split(''),
            legal = [];
          for (let from = 0; from < 90; from++) {
            for (let to = 0; to < 90; to++)
              if (legalXiangqi(board, from, to, seat)) legal.push([from, to]);
          }
          if (!legal.length) return;
          const [from, to] =
            legal[(room.game.turnStartedAt || 0) % legal.length];
          const captured = board[to];
          board[to] = board[from];
          board[from] = '.';
          room.game.board = board.join('');
          room.game.lastMove = { from, to };
          room.game.moves = (room.game.moves || 0) + 1;
          room.game.lastMoveAuto = true;
          const other = seat === 1 ? 2 : 1;
          if (captured.toUpperCase() === 'K' || !hasLegalMove(board, other)) {
            room.game.winnerUid =
              Object.entries(room.players || {}).find(
                ([, player]) => player.seat === seat
              )?.[0] || '';
          } else room.game.check = inCheck(board, other);
        }
        if (room.game.winnerUid || room.game.draw) {
          room.status = 'finished';
          room.game.finishReason = 'auto_move';
          room.game.endedAt = Date.now();
          room.game.matchId = `${roomId}_${room.game.endedAt}`;
          room.expiresAt = Date.now() + 7 * 24 * 60 * 60 * 1000;
        } else {
          room.game.turn =
            room.type === 'battleship' && room.game.lastMove?.hit
              ? seat
              : seat === 1
                ? 2
                : 1;
          room.game.turnStartedAt = Date.now();
        }
        room.updatedAt = Date.now();
        return room;
      }
    );
    if (
      result.committed &&
      result.snapshot.val()?.type === 'twentyone' &&
      result.snapshot.val()?.game?.phase === 'settled'
    ) {
      await settleTwentyOne(roomId, result.snapshot.val());
    } else if (result.committed && result.snapshot.val()?.status === 'finished')
      await saveFinishedMatch(roomId, result.snapshot.val());
    return { committed: result.committed, requestedBy: user.uid };
  },
  async playVtvAnswer(roomId, pickedIds) {
    const user = await ensureAuth();
    let moveError = 'Đáp án không hợp lệ.';
    const safeIds = Array.isArray(pickedIds) ? pickedIds.map(Number).filter(Number.isInteger).slice(0, 80) : [];
    const result = await runTransaction(ref(gameDb, `rooms/${roomId}`), (room) => {
      if (!room || room.type !== 'vuatiengviet' || room.status !== 'playing') return;
      const player = room.players?.[user.uid], game = room.game;
      if (!player || !game) { moveError = 'Bạn không ở trong cuộc đua này.'; return; }
      if (!safeIds.length) return;
      const correct = !!window.VuaTiengViet?.gradePvp?.(game, safeIds);
      game.scores ||= {};
      game.lastMove = { uid: user.uid, correct, timestamp: Date.now() };
      game.moves = (Number(game.moves) || 0) + 1;
      if (!correct) { room.updatedAt = Date.now(); return room; }
      game.scores[user.uid] = (Number(game.scores[user.uid]) || 0) + 1;
      game.index = (Number(game.index) || 0) + 1;
      if (game.index >= (game.puzzleIds || []).length) {
        const entries = Object.keys(room.players || {}).filter(uid => !room.players[uid].leftAt);
        const scores = entries.map(uid => Number(game.scores[uid]) || 0);
        game.draw = scores[0] === scores[1];
        game.winnerUid = game.draw ? '' : entries[scores[0] > scores[1] ? 0 : 1];
        game.endedAt = Date.now(); game.matchId = `${roomId}_${game.endedAt}`;
        room.status = 'finished'; room.expiresAt = Date.now() + 7 * 86400000;
      } else {
        game.roundStartedAt = Date.now();
      }
      room.updatedAt = Date.now();
      return room;
    });
    if (!result.committed) throw new Error(moveError);
    const room = result.snapshot.val();
    if (room?.status === 'finished') await saveFinishedMatch(roomId, room);
    return { correct: !!room?.game?.lastMove?.correct };
  },
  async expireVtvRound(roomId, expectedIndex) {
    await ensureAuth();
    const result = await runTransaction(ref(gameDb, `rooms/${roomId}`), (room) => {
      const game = room?.game;
      if (!room || room.type !== 'vuatiengviet' || room.status !== 'playing' || !game) return;
      if (Number(game.index) !== Number(expectedIndex)) return;
      if (Date.now() - Number(game.roundStartedAt || room.updatedAt || 0) < 60000) return;
      game.lastMove = { uid: 'system', correct: false, timeout: true, timestamp: Date.now() };
      game.moves = (Number(game.moves) || 0) + 1;
      game.index = (Number(game.index) || 0) + 1;
      if (game.index >= (game.puzzleIds || []).length) {
        const entries = Object.keys(room.players || {}).filter(uid => !room.players[uid].leftAt);
        const scores = entries.map(uid => Number(game.scores?.[uid]) || 0);
        game.draw = scores[0] === scores[1];
        game.winnerUid = game.draw ? '' : entries[scores[0] > scores[1] ? 0 : 1];
        game.endedAt = Date.now();
        game.matchId = `${roomId}_${game.endedAt}`;
        room.status = 'finished';
        room.expiresAt = Date.now() + 7 * 86400000;
      } else game.roundStartedAt = Date.now();
      room.updatedAt = Date.now();
      return room;
    });
    const room = result.snapshot?.val?.();
    if (result.committed && room?.status === 'finished') await saveFinishedMatch(roomId, room);
    return { advanced: !!result.committed };
  },
  async playNoituMove(roomId, rawWord) {
    const user = await ensureAuth();
    let moveError = 'Nước đi không hợp lệ.';
    const result = await runTransaction(
      ref(gameDb, `rooms/${roomId}`),
      (room) => {
        if (!room || room.status !== 'playing' || !room.game || room.type !== 'noitu') return;
        const player = room.players?.[user.uid];
        if (!player || player.seat !== room.game.turn) {
          moveError = 'Chưa tới lượt của bạn.';
          return;
        }
        if (
          room.turnSeconds > 0 &&
          Date.now() - (room.game.turnStartedAt || room.updatedAt || 0) >
            room.turnSeconds * 1000 + 1500
        ) {
          moveError = 'Đã hết thời gian suy nghĩ.';
          return;
        }

        const dict = window.NoiTuDict;
        if (!dict) {
          moveError = 'Lỗi hệ thống: Không tải được từ điển tiếng Việt.';
          return;
        }
        const word = dict.normalize(rawWord);
        const syls = dict.getSyllables(word);

        if (!syls || syls.length !== 2) {
          moveError = 'Từ nhập phải gồm đúng 2 âm tiết.';
          return;
        }

        if (syls[0] === syls[1]) {
          moveError = 'Không được chơi từ có hai âm tiết giống nhau (ví dụ: gì gì, đi đi).';
          return;
        }

        if (room.game.lastSyllable) {
          const expected = dict.normalize(room.game.lastSyllable);
          if (syls[0] !== expected) {
            moveError = `Từ phải bắt đầu bằng âm "${room.game.lastSyllable.toUpperCase()}".`;
            return;
          }
        }

        if (room.game.lastWord) {
          const lastSyls = dict.getSyllables(room.game.lastWord);
          if (lastSyls && syls[1] === lastSyls[0]) {
            moveError = `Không được chơi từ đảo ngược của từ trước đó ("${room.game.lastWord}").`;
            return;
          }
        }

        room.game.usedWords ||= {};
        if (room.game.usedWords[word]) {
          moveError = `Từ "${word}" đã được sử dụng trong ván này.`;
          return;
        }

        if (!dict.isValidWord(word)) {
          moveError = `Từ "${word}" không có trong từ điển tiếng Việt.`;
          return;
        }

        room.game.usedWords[word] = true;
        room.game.lastWord = word;
        room.game.lastSyllable = syls[1];
        room.game.moves = (room.game.moves || 0) + 1;
        
        const moveRecord = {
          word,
          uid: user.uid,
          seat: player.seat,
          name: player.name || 'KTV',
          timestamp: Date.now()
        };

        room.game.history ||= [];
        room.game.history.push(moveRecord);
        room.game.lastMove = moveRecord;

        room.game.turn = player.seat === 1 ? 2 : 1;
        room.game.turnStartedAt = Date.now();
        room.updatedAt = Date.now();
        return room;
      }
    );
    if (!result.committed) throw new Error(moveError);
    const finishedRoom = result.snapshot.val();
    if (finishedRoom?.status === 'finished') {
      await saveFinishedMatch(roomId, finishedRoom);
    }
  },
  async requestPause(roomId) {
    const user = await ensureAuth();
    const result = await runTransaction(
      ref(gameDb, `rooms/${roomId}`),
      (room) => {
        if (!room || room.status !== 'playing' || !room.players?.[user.uid])
          return;
        room.pauseRequest ||= {
          requestedBy: user.uid,
          approvals: {},
          requestedAt: Date.now(),
        };
        room.pauseRequest.approvals ||= {};
        room.pauseRequest.approvals[user.uid] = true;
        if (Object.keys(room.pauseRequest.approvals).length >= 2) {
          const total = (room.turnSeconds || 0) * 1000;
          room.pausedRemainingMs =
            total > 0
              ? Math.max(
                  0,
                  total - (Date.now() - (room.game.turnStartedAt || Date.now()))
                )
              : 0;
          room.status = 'paused';
          room.pausedAt = Date.now();
          room.resumeApprovals = {};
          room.pauseRequest = null;
        }
        room.updatedAt = Date.now();
        return room;
      }
    );
    if (!result.committed)
      throw new Error('Không thể yêu cầu tạm dừng lúc này.');
  },
  async declinePause(roomId) {
    const user = await ensureAuth();
    await runTransaction(ref(gameDb, `rooms/${roomId}`), (room) => {
      if (
        !room ||
        room.status !== 'playing' ||
        !room.players?.[user.uid] ||
        room.pauseRequest?.requestedBy === user.uid
      )
        return;
      room.pauseRequest = null;
      room.updatedAt = Date.now();
      return room;
    });
  },
  async resumeGame(roomId) {
    const user = await ensureAuth();
    const result = await runTransaction(
      ref(gameDb, `rooms/${roomId}`),
      (room) => {
        if (!room || room.status !== 'paused' || !room.players?.[user.uid])
          return;
        room.resumeApprovals ||= {};
        room.resumeApprovals[user.uid] = true;
        if (Object.keys(room.resumeApprovals).length >= 2) {
          const total = (room.turnSeconds || 0) * 1000;
          room.status = 'playing';
          room.game.turnStartedAt =
            total > 0
              ? Date.now() -
                Math.max(0, total - (room.pausedRemainingMs || total))
              : Date.now();
          room.pausedRemainingMs = null;
          room.pausedAt = null;
          room.resumeApprovals = null;
        }
        room.updatedAt = Date.now();
        return room;
      }
    );
    if (!result.committed)
      throw new Error('Không thể tiếp tục ván đấu lúc này.');
  },
  async leave(roomId) {
    const user = await ensureAuth();
    await cancelRoomDisconnect(roomId).catch(() => {});
    const roomBefore = (await get(ref(gameDb, `rooms/${roomId}`))).val();
    const result = await runTransaction(
      ref(gameDb, `rooms/${roomId}`),
      (room) => {
        if (!room) return room;
        if (room.spectators?.[user.uid]) {
          delete room.spectators[user.uid];
          room.updatedAt = Date.now();
          return room;
        }
        if (room.players?.[user.uid]) {
          if (room.type === 'twentyone' && room.status === 'playing') {
            room.players[user.uid].leftAt = Date.now();
            revealAllTwentyOneCards(room.game, user.uid);
            if (
              ['playing', 'reveal_pending'].includes(
                room.game?.handStatus?.[user.uid]
              )
            ) {
              room.game.handStatus[user.uid] = 'stand';
              if (room.game.turnUid === user.uid)
                advanceTwentyOneTurn(room, user.uid);
            }
            const hasPlayingHand = (room.game?.activeUids || []).some(
              (uid) => room.game?.handStatus?.[uid] === 'playing'
            );
            const hasPendingReveal = (room.game?.activeUids || []).some(
              (uid) => !twentyOneCardsRevealed(room.game, uid)
            );
            if (
              !hasPlayingHand &&
              !hasPendingReveal &&
              room.status === 'playing'
            )
              completeTwentyOneRound(room);
            const remaining = Object.entries(room.players).filter(
              ([, player]) => !player.leftAt
            );
            if (room.players?.[room.hostUid]?.leftAt && remaining.length)
              room.hostUid = remaining[0][0];
            room.updatedAt = Date.now();
            return room;
          }
          if (room.type === 'twentyone') {
            // Giữ lại ghế và trạng thái ready của người đã tham gia. Khi họ vào
            // lại cùng bàn sẽ không phải xác nhận sẵn sàng thêm lần nữa.
            room.players[user.uid].leftAt = Date.now();
            const remaining = Object.entries(room.players).filter(
              ([, player]) => !player.leftAt
            );
            if (!remaining.length) return null;
            if (room.hostUid === user.uid)
              room.hostUid = remaining.sort(
                ([, a], [, b]) => a.seat - b.seat
              )[0][0];
            room.updatedAt = Date.now();
            return room;
          }
          room.players[user.uid].leftAt = Date.now();
          const activePlayers = Object.entries(room.players).filter(
            ([, p]) => !p.leftAt
          );
          if (!activePlayers.length) return null;
          if (room.status === 'playing' || room.status === 'paused') {
            room.status = 'finished';
            room.game.winnerUid = activePlayers[0][0];
            room.game.finishReason = 'opponent_left';
            room.game.endedAt = Date.now();
            room.game.matchId = `${roomId}_${room.game.endedAt}`;
            room.expiresAt = Date.now() + 7 * 24 * 60 * 60 * 1000;
          } else if (room.status === 'finished' && room.type !== 'twentyone') {
            delete room.players[user.uid];
            const remaining = Object.entries(room.players).filter(
              ([, p]) => !p.leftAt
            );
            if (!remaining.length) return null;
            const [remUid, remPlayer] = remaining[0];
            remPlayer.seat = 1;
            remPlayer.ready = false;
            delete remPlayer.leftAt;
            room.players = { [remUid]: remPlayer };
            room.hostUid = remUid;
            room.status = 'waiting';
            room.game = null;
            room.rematch = null;
            room.drawOfferUid = null;
            room.drawOfferedAt = null;
          }
          if (room.players?.[room.hostUid]?.leftAt)
            room.hostUid = activePlayers[0][0];
        }
        room.updatedAt = Date.now();
        return room;
      }
    );
    const roomAfter = result.snapshot.val();
    if (result.committed && !result.snapshot.exists()) {
      if (
        roomBefore?.type === 'twentyone' &&
        roomBefore?.game?.phase === 'settled'
      ) {
        await settleTwentyOne(roomId, roomBefore);
      }
      await finalizeTwentyOneRoomHistory(roomId);
      await remove(ref(gameDb, `roomChats/${roomId}`));
      await syncRoomSummary(roomId, null).catch(() => {});
    } else if (roomAfter?.type === 'twentyone') {
      const everyoneLeft = Object.values(roomAfter.players || {}).every(
        (player) => !!player.leftAt
      );
      if (roomAfter?.game?.phase === 'settled')
        await settleTwentyOne(roomId, roomAfter);
      if (everyoneLeft) {
        if (roomAfter?.game?.roundId && roomAfter?.game?.phase !== 'settled') {
          await refundTwentyOneBets(roomAfter.game.roundId);
        }
        await remove(ref(gameDb, `rooms/${roomId}`));
        await finalizeTwentyOneRoomHistory(roomId);
        await remove(ref(gameDb, `roomChats/${roomId}`));
        await syncRoomSummary(roomId, null).catch(() => {});
      } else {
        await syncRoomSummary(roomId, roomAfter).catch(() => {});
      }
    } else {
      await syncRoomSummary(roomId, roomAfter).catch(() => {});
      if (roomAfter?.status === 'finished' && roomAfter?.type !== 'twentyone') {
        await saveFinishedMatch(roomId, roomAfter);
      }
    }
  },
  async deleteRoom(roomId) {
    await ensureAuth();
    const room = (await get(ref(gameDb, `rooms/${roomId}`))).val();
    if (
      room?.type === 'twentyone' &&
      room?.game?.roundId &&
      room?.game?.phase !== 'settled'
    ) {
      await refundTwentyOneBets(room.game.roundId);
    } else if (room?.type === 'twentyone' && room?.game?.phase === 'settled') {
      await settleTwentyOne(roomId, room);
    }
    await remove(ref(gameDb, `rooms/${roomId}`));
    if (room?.type === 'twentyone') await finalizeTwentyOneRoomHistory(roomId);
    await remove(ref(gameDb, `roomChats/${roomId}`));
    await syncRoomSummary(roomId, null).catch(() => {});
  },
  async sendChat(roomId, text, profile) {
    const user = await ensureAuth(),
      clean = safeText(text, 240);
    if (!clean) return;
    const roomSnap = await get(ref(gameDb, `rooms/${roomId}`));
    const room = roomSnap.val();
    if (!room?.players?.[user.uid] && !room?.spectators?.[user.uid])
      throw new Error('Bạn không còn ở trong phòng này.');
    const messageRef = push(ref(gameDb, `roomChats/${roomId}`));
    await set(messageRef, {
      id: messageRef.key,
      uid: user.uid,
      accountId: safeText(profile?.accountId || user.uid),
      name: safeText(profile?.name || 'KTV'),
      text: clean,
      createdAt: Date.now(),
    });
  },
  async deleteExpired() {
    const user = await ensureAuth();
    const lastCleanup = Number(localStorage.getItem(CLEANUP_STORAGE_KEY)) || 0;
    if (Date.now() - lastCleanup < CLEANUP_INTERVAL) return user.uid;

    const snap = await get(ref(gameDb, 'rooms')),
      rooms = snap.val() || {},
      updates = {};
    const summaryUpdates = {};
    const expiredRoomIds = [];
    for (const [id, room] of Object.entries(rooms)) {
      const staleFinished =
        room.status === 'finished' &&
        (Number(room.updatedAt) || 0) < Date.now() - 15 * 60 * 1000;
      const staleWaiting =
        room.status === 'waiting' &&
        (Number(room.updatedAt) || 0) < Date.now() - 45 * 60 * 1000;
      const noActivePlayers =
        Object.values(room.players || {}).length > 0 &&
        Object.values(room.players || {}).every((player) => !!player.leftAt);
      if (
        (room.expiresAt || 0) < Date.now() ||
        staleFinished ||
        staleWaiting ||
        noActivePlayers
      ) {
        if (
          room.type === 'twentyone' &&
          room.game?.roundId &&
          room.game?.phase !== 'settled'
        ) {
          await refundTwentyOneBets(room.game.roundId).catch(() => {});
        } else if (
          room.type === 'twentyone' &&
          room.game?.phase === 'settled'
        ) {
          await settleTwentyOne(id, room).catch(() => {});
        }
        updates[id] = null;
        summaryUpdates[id] = null;
        expiredRoomIds.push(id);
      } else {
        summaryUpdates[id] = compactRoom(room);
      }
    }
    if (Object.keys(updates).length)
      await update(ref(gameDb, 'rooms'), updates);
    if (Object.keys(summaryUpdates).length) {
      await update(ref(gameDb, 'roomSummaries'), summaryUpdates).catch(
        () => {}
      );
    }
    for (const id of expiredRoomIds) {
      await finalizeTwentyOneRoomHistory(id).catch(() => {});
      await remove(ref(gameDb, `roomChats/${id}`)).catch(() => {});
    }
    // Rules cũ có thể chưa có nhánh matches. Không để việc dọn lịch sử
    // làm khóa toàn bộ sảnh game trong lúc quản trị viên cập nhật Rules.
    try {
      const matchSnap = await get(
        query(
          ref(gameDb, 'matches'),
          orderByChild('expiresAt'),
          endAt(Date.now())
        )
      );
      const matchUpdates = {};
      Object.keys(matchSnap.val() || {}).forEach((id) => {
        matchUpdates[id] = null;
      });
      if (Object.keys(matchUpdates).length)
        await update(ref(gameDb, 'matches'), matchUpdates);
    } catch (error) {
      if (
        !String(error?.code || error?.message || '')
          .toLowerCase()
          .includes('permission')
      )
        throw error;
    }

    const cutoff = Date.now() - DATA_CLEANUP_TTL;
    const cleanupBranch = async (path, shouldDelete = () => true) => {
      const oldSnap = await get(
        query(ref(gameDb, path), orderByChild('createdAt'), endAt(cutoff))
      );
      const oldItems = oldSnap.val() || {};
      const oldUpdates = {};
      Object.entries(oldItems).forEach(([id, item]) => {
        if (shouldDelete(item)) oldUpdates[id] = null;
      });
      if (Object.keys(oldUpdates).length)
        await update(ref(gameDb, path), oldUpdates);
    };
    await cleanupBranch('coinSystem/transactions').catch(() => {});
    await cleanupBranch('coinSystem/settlements').catch(() => {});
    await cleanupBranch('coinSystem/pokerSettlements').catch(() => {});
    await cleanupBranch('coinSystem/aiMatches').catch(() => {});
    await cleanupBranch(
      'coinSystem/twentyOneEscrows',
      (item) => item?.status !== 'reserved'
    ).catch(() => {});
    localStorage.setItem(CLEANUP_STORAGE_KEY, String(Date.now()));
    return user.uid;
  },
  listenRooms(callback) {
    let stop = () => {};
    ensureAuth()
      .then(() => {
        const activeSummaries = query(
          ref(gameDb, 'roomSummaries'),
          orderByChild('expiresAt'),
          startAt(Date.now())
        );
        const fallbackToRooms = () => {
          const activeRooms = query(
            ref(gameDb, 'rooms'),
            orderByChild('expiresAt'),
            startAt(Date.now())
          );
          stop = onValue(
            activeRooms,
            (snap) => callback(snap.val() || {}),
            (error) => callback(null, error)
          );
        };
        stop = onValue(
          activeSummaries,
          (snap) => callback(snap.val() || {}),
          () => fallbackToRooms()
        );
      })
      .catch((error) => callback(null, error));
    return () => stop();
  },
  listenRoom(roomId, callback) {
    let stop = () => {};
    let lastSummaryUpdate = 0;
    ensureAuth()
      .then((user) => {
        stop = onValue(
          ref(gameDb, `rooms/${roomId}`),
          (snap) => {
            const room = snap.val();
            callback(room);
            if (
              room?.hostUid === user.uid &&
              Number(room.updatedAt) !== lastSummaryUpdate
            ) {
              lastSummaryUpdate = Number(room.updatedAt) || Date.now();
              syncRoomSummary(roomId, room).catch(() => {});
            }
          },
          (error) => callback(null, error)
        );
      })
      .catch((error) => callback(null, error));
    return () => stop();
  },
  listenMatches(callback, intervalMs = 60000) {
    let stopped = false,
      timer = null;
    ensureAuth()
      .then(() => {
        const fetchOnce = async () => {
          if (stopped) return;
          try {
            const recentMatches = query(
              ref(gameDb, 'matches'),
              orderByChild('endedAt'),
              startAt(Date.now() - GAME_HISTORY_TTL)
            );
            const snap = await get(recentMatches);
            if (!stopped) callback(snap.val() || {});
          } catch (error) {
            if (!stopped) callback(null, error);
          }
        };
        fetchOnce();
        timer = setInterval(fetchOnce, intervalMs);
      })
      .catch((error) => callback(null, error));
    return () => {
      stopped = true;
      if (timer) clearInterval(timer);
    };
  },
  listenAiMatches(callback) {
    let stopActive = () => {},
      stopRecent = () => {},
      refreshTimer = null;
    ensureAuth()
      .then(() => {
        const state = { active: {}, recent: {} };
        const emit = () => callback({ ...state.active, ...state.recent });
        const activeQuery = query(
          ref(gameDb, 'coinSystem/aiMatches'),
          orderByChild('lastActiveAt'),
          startAt(Date.now() - 2 * 60 * 1000)
        );
        const recentQuery = query(
          ref(gameDb, 'coinSystem/aiMatches'),
          orderByChild('settledAt'),
          startAt(Date.now() - 24 * 60 * 60 * 1000)
        );
        stopActive = onValue(
          activeQuery,
          (snap) => {
            state.active = snap.val() || {};
            emit();
          },
          (err) => {
            console.warn('listenAiMatches active error:', err);
            callback(null, err);
          }
        );
        stopRecent = onValue(
          recentQuery,
          (snap) => {
            state.recent = snap.val() || {};
            emit();
          },
          (err) => {
            console.warn('listenAiMatches recent error:', err);
            callback(null, err);
          }
        );
        refreshTimer = setInterval(emit, 30000);
      })
      .catch((err) => console.warn('listenAiMatches auth error:', err));
    return () => {
      stopActive();
      stopRecent();
      clearInterval(refreshTimer);
    };
  },
  listenWallet(accountId, callback) {
    let stop = () => {};
    ensureAuth()
      .then(() => {
        stop = onValue(
          ref(gameDb, `coinSystem/wallets/${safeKey(accountId)}`),
          (snap) => callback(snap.val() || null),
          (err) => console.warn('listenWallet error:', err)
        );
      })
      .catch((err) => console.warn('listenWallet auth error:', err));
    return () => stop();
  },
  listenCoinSystem(callback, intervalMs = 30 * 60 * 1000) {
    let stopped = false,
      timer = null;
    ensureAuth()
      .then(() => {
        const fetchOnce = async () => {
          if (stopped) return;
          try {
            const recentTransactions = query(
              ref(gameDb, 'coinSystem/transactions'),
              orderByChild('createdAt'),
              limitToLast(1500)
            );
            const recentTransfers = query(
              ref(gameDb, 'coinSystem/transfers'),
              orderByChild('createdAt'),
              limitToLast(500)
            );
            const [walletsSnap, txSnap, transfersSnap] = await Promise.all([
              get(ref(gameDb, 'coinSystem/wallets')),
              get(recentTransactions),
              get(recentTransfers),
            ]);
            if (!stopped)
              callback(
                {
                  wallets: walletsSnap.val() || {},
                  transactions: txSnap.val() || {},
                  transfers: transfersSnap.val() || {},
                },
                null
              );
          } catch (error) {
            if (!stopped) callback(null, error);
          }
        };
        fetchOnce();
        timer = setInterval(() => {
          if (typeof document === 'undefined' || document.visibilityState === 'visible')
            fetchOnce();
        }, Math.max(5 * 60 * 1000, intervalMs));
      })
      .catch((error) => callback(null, error));
    return () => {
      stopped = true;
      if (timer) clearInterval(timer);
    };
  },
  listenIncomingTransfers(accountId, callback) {
    let stop = () => {};
    ensureAuth()
      .then(() => {
        const incoming = query(
          ref(gameDb, 'coinSystem/transfers'),
          orderByChild('recipientId'),
          equalTo(String(accountId)),
          limitToLast(25)
        );
        stop = onValue(
          incoming,
          (snap) => callback(Object.values(snap.val() || {}), null),
          (error) => callback([], error)
        );
      })
      .catch((error) => callback([], error));
    return () => stop();
  },
  async getCoinTransactions(accountId) {
    await ensureAuth();
    const safeAcc = safeKey(accountId);
    const accountTransactions = query(
      ref(gameDb, 'coinSystem/transactions'),
      orderByChild('accountId'),
      equalTo(String(accountId))
    );
    const snap = await get(accountTransactions).catch(() => null);
    return Object.values(snap?.val() || {})
      .filter(
        (item) =>
          safeKey(item.accountId) === safeAcc ||
          String(item.accountId) === String(accountId)
      )
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
      .slice(0, 30);
  },
  async startAiMatch(type, profile) {
    const user = await ensureAuth();
    const gameType = ['caro', 'xiangqi', 'battleship', 'noitu', 'vuatiengviet'].includes(type)
      ? type
      : 'caro';
    const rewards = { caro: 300, xiangqi: 550, battleship: 400, noitu: 500, vuatiengviet: 700 };
    const dailyLimits = { caro: 5, xiangqi: 3, battleship: 5, noitu: 5, vuatiengviet: 6 };
    const fee = 20;
    const rawAccountId = profile?.accountId || user.uid;
    const accountId = safeKey(rawAccountId);
    if (!accountId || accountId === 'unknown')
      throw new Error('Không xác định được tài khoản KTV.');

    const ensuredWallet = await ensureWallet(profile);
    const walletKey = safeKey(accountId);
    const walletRef = ref(gameDb, `coinSystem/wallets/${walletKey}`);
    const matchId = safeMatchKey(
      `ai_${gameType}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`
    );
    const now = Date.now();
    const attemptWindow = aiAttemptWindow(now);
    const vietnamDay = attemptWindow.date;
    let startError = '';
    const result = await runTransaction(walletRef, (current) => {
      const wallet = current || {
        ...ensuredWallet,
        accountId,
        balance: Number(ensuredWallet?.balance) || 0,
      };
      if (!wallet.aiDaily || wallet.aiDaily.windowKey !== attemptWindow.key) {
        wallet.aiDaily = {
          date: vietnamDay,
          windowKey: attemptWindow.key,
          windowSlot: attemptWindow.slot,
          caro: 0,
          xiangqi: 0,
          battleship: 0,
          noitu: 0,
        };
      }
      if (gameType === 'vuatiengviet' && wallet.vtvDaily?.date !== vietnamDay)
        wallet.vtvDaily = { date: vietnamDay, count: 0 };
      const playedToday = gameType === 'vuatiengviet'
        ? Number(wallet.vtvDaily?.count) || 0
        : Number(wallet.aiDaily[gameType]) || 0;
      if (!wallet.unlimited && playedToday >= dailyLimits[gameType]) {
        const gameName =
          gameType === 'xiangqi'
            ? 'Cờ tướng'
            : gameType === 'battleship'
              ? 'Hải chiến'
              : gameType === 'vuatiengviet'
                ? 'Ghép Từ'
              : gameType === 'noitu'
                ? 'Nối từ'
                : 'Caro';
        startError = gameType === 'vuatiengviet'
          ? `Bạn đã chơi đủ ${dailyLimits[gameType]} lượt ${gameName} có thưởng hôm nay. Lượt mới mở vào ngày mai.`
          : `Bạn đã chơi đủ ${dailyLimits[gameType]} lượt ${gameName} có thưởng trong khung này. Lượt sẽ mở lại lúc ${attemptWindow.nextLabel}.`;
        return;
      }
      if (!wallet.unlimited && (Number(wallet.balance) || 0) < fee) {
        startError = 'Bạn cần ít nhất 20 VisCoin để chơi với máy.';
        return;
      }
      if (!wallet.unlimited)
        wallet.balance = Math.max(0, Number(wallet.balance) || 0) - fee;
      if (gameType === 'vuatiengviet') wallet.vtvDaily.count = playedToday + 1;
      else wallet.aiDaily[gameType] = playedToday + 1;
      wallet.updatedAt = now;
      return wallet;
    });
    if (!result.committed)
      throw new Error(startError || 'Không thể bắt đầu ván đấu với máy.');

    const chargedWallet = result.snapshot.val() || {};
    const match = {
      id: matchId,
      type: gameType,
      accountId,
      name: safeText(profile?.name || 'KTV'),
      avatar: /^https?:\/\//i.test(profile?.avatar || '')
        ? safeText(profile.avatar, 1200)
        : '',
      fee,
      reward: rewards[gameType],
      status: 'active',
      dailyAttempt: gameType === 'vuatiengviet'
        ? Number(chargedWallet.vtvDaily?.count) || 1
        : Number(chargedWallet.aiDaily?.[gameType]) || 1,
      dailyLimit: dailyLimits[gameType],
      vietnamDay,
      attemptWindow: attemptWindow.key,
      attemptWindowSlot: attemptWindow.slot,
      createdAt: now,
      lastActiveAt: now,
      expiresAt: now + 24 * 60 * 60 * 1000,
    };
    const transaction = {
      id: safeMatchKey(`ai_fee_${matchId}`),
      accountId,
      name: safeText(profile?.name || 'KTV'),
      gameType,
      type: 'ai_entry',
      delta: chargedWallet.unlimited ? 0 : -fee,
      balanceAfter: chargedWallet.unlimited
        ? null
        : Number(chargedWallet.balance) || 0,
      createdAt: now,
    };
    try {
      await set(ref(gameDb, `coinSystem/aiMatches/${matchId}`), match);
      await set(
        ref(gameDb, `coinSystem/transactions/ai_fee_${matchId}`),
        transaction
      ).catch(() => {});
    } catch (error) {
      await runTransaction(walletRef, (wallet) => {
        if (!wallet) return wallet;
        if (!wallet.unlimited)
          wallet.balance = (Number(wallet.balance) || 0) + fee;
        if (gameType === 'vuatiengviet' && wallet.vtvDaily?.date === vietnamDay) {
          wallet.vtvDaily.count = Math.max(0, (Number(wallet.vtvDaily.count) || 0) - 1);
        } else if (wallet.aiDaily?.windowKey === attemptWindow.key) {
          wallet.aiDaily[gameType] = Math.max(
            0,
            (Number(wallet.aiDaily[gameType]) || 0) - 1
          );
        }
        wallet.updatedAt = Date.now();
        return wallet;
      }).catch(() => {});
      throw error;
    }
    return {
      matchId,
      fee,
      reward: rewards[gameType],
      dailyAttempt: gameType === 'vuatiengviet'
        ? Number(chargedWallet.vtvDaily?.count) || 1
        : Number(chargedWallet.aiDaily?.[gameType]) || 1,
      dailyLimit: dailyLimits[gameType],
    };
  },
  async touchAiMatch(matchId) {
    await ensureAuth();
    if (!matchId) return;
    const matchKey = safeMatchKey(matchId);
    await update(ref(gameDb, `coinSystem/aiMatches/${matchKey}`), {
      lastActiveAt: Date.now(),
    }).catch(() => {});
  },
  async settleAiMatch(matchId, outcome, requestedPayout = null) {
    await ensureAuth();
    if (!matchId) return null;
    const resultName = ['win', 'draw', 'loss'].includes(outcome)
      ? outcome
      : 'loss';
    const matchKey = safeMatchKey(matchId);
    const matchRef = ref(gameDb, `coinSystem/aiMatches/${matchKey}`);
    const matchSnap = await get(matchRef).catch(() => null);
    if (!matchSnap?.exists()) return null;
    const match = matchSnap.val();
    if (!match) return null;
    if (match.status === 'settled') return match;

    const now = Date.now();
    const milestonePayout = match.type === 'vuatiengviet' && [0, 300, 500, 700].includes(Number(requestedPayout))
      ? Number(requestedPayout)
      : null;
    const payout = milestonePayout !== null
      ? milestonePayout
      :
      resultName === 'win'
        ? Number(match.reward) || 0
        : resultName === 'draw'
          ? Number(match.fee) || 0
          : 0;
    const targetAccountId = safeKey(match.accountId || '');
    const walletRef = ref(gameDb, `coinSystem/wallets/${targetAccountId}`);
    
    const walletSnap = await get(walletRef).catch(() => null);
    if (!walletSnap || !walletSnap.exists()) {
      throw new Error('Ví VisCoin không tồn tại.');
    }

    let walletError = '';
    const walletResult = await runTransaction(walletRef, (wallet) => {
      if (!wallet) {
        return {
          accountId: targetAccountId,
          balance: 0,
          createdAt: now,
          updatedAt: now,
          aiSettlements: {}
        };
      }
      wallet.aiSettlements ||= {};
      if (wallet.aiSettlements[matchKey]) return wallet;
      if (!wallet.unlimited)
        wallet.balance = Math.max(0, Number(wallet.balance) || 0) + payout;
      wallet.updatedAt = now;
      wallet.aiSettlements[matchKey] = {
        outcome: resultName,
        payout,
        settledAt: now,
      };
      return wallet;
    });
    if (!walletResult?.committed)
      throw new Error(walletError || 'Không thể cập nhật ví VisCoin.');

    const settledWallet = walletResult.snapshot.val() || {};
    const settled = {
      ...match,
      status: 'settled',
      outcome: resultName,
      payout,
      settledAt: now,
      expiresAt: now + 7 * 24 * 60 * 60 * 1000,
    };
    const transaction = {
      id: safeMatchKey(`ai_result_${matchKey}`),
      accountId: targetAccountId,
      name: match.name || 'KTV',
      gameType: match.type,
      type:
        resultName === 'win'
          ? 'ai_win'
          : resultName === 'draw'
            ? 'ai_draw'
            : 'ai_loss',
      delta: settledWallet.unlimited ? 0 : payout,
      balanceAfter: settledWallet.unlimited
        ? null
        : Number(settledWallet.balance) || 0,
      createdAt: now,
    };
    await set(ref(gameDb, `coinSystem/aiMatches/${matchKey}`), settled).catch(
      () => {}
    );
    await set(
      ref(gameDb, `coinSystem/transactions/ai_result_${matchKey}`),
      transaction
    ).catch(() => {});
    return settled;
  },
  xiangqiMoves(board, seat) {
    const chars = Array.isArray(board)
      ? [...board]
      : String(board || '').split('');
    const moves = [];
    for (let from = 0; from < 90; from++) {
      for (let to = 0; to < 90; to++) {
        if (legalXiangqi(chars, from, to, Number(seat) || 1))
          moves.push({ from, to });
      }
    }
    return moves;
  },
  listenChat(roomId, callback) {
    let stop = () => {};
    ensureAuth()
      .then(() => {
        const recentChat = query(
          ref(gameDb, `roomChats/${roomId}`),
          orderByChild('createdAt'),
          limitToLast(CHAT_MESSAGE_LIMIT)
        );
        stop = onValue(
          recentChat,
          (snap) => callback(snap.val() || {}),
          (error) => callback(null, error)
        );
      })
      .catch((error) => callback(null, error));
    return () => stop();
  },
  legalXiangqi,
};

// Các game mới import lớp dùng chung này thay vì khởi tạo thêm một Firebase app.
// Nhờ vậy từng game có thể nằm ở file riêng mà vẫn dùng chung ví VisCoin và phiên đăng nhập.
export { gameDb, ensureAuth, ensureWallet, safeKey, normalizeProfile };
