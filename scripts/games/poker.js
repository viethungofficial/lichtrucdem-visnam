import {
  getDatabase,
  ref,
  set,
  update,
  remove,
  onValue,
  get,
  runTransaction,
  query,
  orderByChild,
  endAt,
  limitToLast,
  onDisconnect,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js';
import {
  gameDb,
  ensureAuth,
  ensureWallet,
  safeKey,
} from '../../game-firebase.js?v=20260810-rules-audit-2';

const TABLE_IDS = ['to-hay-bo-1', 'to-hay-bo-2', 'poker-thuong-luu'];
const MAX_PLAYERS = 6;
const SMALL_BLIND = 5;
const BIG_BLIND = 10;
const MIN_BALANCE = 100;
const MAX_BUY_IN = 1000;
const ELITE_TABLE_ID = 'poker-thuong-luu';
const tableLimits = (tableOrId) => {
  const id = typeof tableOrId === 'string' ? tableOrId : tableOrId?.id;
  return id === ELITE_TABLE_ID
    ? { name: 'Bàn Poker Thượng Lưu', smallBlind: 50, bigBlind: 100, minBuyIn: 1000, maxBuyIn: 10000 }
    : { name: '', smallBlind: SMALL_BLIND, bigBlind: BIG_BLIND, minBuyIn: MIN_BALANCE, maxBuyIn: MAX_BUY_IN };
};
const TURN_MS = 30000;
const RUNOUT_FLOP_DELAY = 1200;
const RUNOUT_CARD_DELAY = 1400;
const RUNOUT_SHOWDOWN_DELAY = 4800;
let stops = [],
  activeTableId = '',
  currentTable = null,
  timer = null,
  chatStop = null;
let unread = 0,
  chatOpen = false,
  chatInitialized = false;
let chatDraft = '',
  chatMessages = [];
let actionBusy = false;
let raiseDraft = BIG_BLIND;
let raisePanelOpen = false;
let renderTimer = null;
let renderVersion = 0;
let pendingRenderTable = null;
let runoutRenderKey = '';
let runoutRenderTimers = [];
let firebaseTimeOffset = 0;
let observedTurnKey = '';
let observedTurnAt = 0;
let localTurnDeadline = 0;
const settlingHands = new Set();
const deferredSettlementTimers = new Map();
const esc = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ]
  );
const now = () => Date.now() + firebaseTimeOffset;
// Mọi máy phải dùng cùng một mốc giờ. Nếu dùng Date.now() thuần, đồng hồ một
// người lệch có thể khiến lượt kế tiếp bị coi là hết hạn và tự Qua/Bỏ bài ngay.
onValue(
  ref(gameDb, '.info/serverTimeOffset'),
  (snapshot) => {
    const offset = Number(snapshot.val());
    firebaseTimeOffset = Number.isFinite(offset) ? offset : 0;
  },
  () => {
    firebaseTimeOffset = 0;
  }
);
function trimPokerSettlements(wallet, max = 80) {
  const records = wallet?.pokerSettlements;
  if (!records || typeof records !== 'object') return;
  const entries = Object.entries(records);
  if (entries.length <= max) return;
  entries
    .sort(([, a], [, b]) => Number(a?.settledAt || 0) - Number(b?.settledAt || 0))
    .slice(0, entries.length - max)
    .forEach(([id]) => delete records[id]);
}
const profile = () => window.getGamePlayerProfile?.() || {};
async function actorId() {
  const current = profile();
  return current.accountId
    ? safeKey(current.accountId)
    : (await ensureAuth()).uid;
}
const toast = (message, type = 'error') => window.showToast?.(message, type);
const activePlayers = (table) =>
  Object.entries(table?.players || {}).filter(
    ([, p]) => !p.leftAt && !p.spectating
  );
const readyPlayers = (table) =>
  activePlayers(table).filter(([, p]) => p.ready && !p.sittingOut);
const allReady = (table) => {
  const active = activePlayers(table);
  return active.length >= 2 && readyPlayers(table).length === active.length;
};
function ensurePokerHost(table) {
  const active = activePlayers(table).sort((a, b) =>
    Number(a[1].joinedAt || 0) - Number(b[1].joinedAt || 0)
  );
  if (!active.some(([uid]) => uid === table.hostUid))
    table.hostUid = active[0]?.[0] || '';
}
// Hồ sơ đầy đủ đã nằm ở table.players. Không nhân đôi ảnh base64 vào trạng
// thái ván vì mỗi thao tác Poker transaction và phát lại toàn bộ table.
function compactGamePlayers(table) {
  Object.values(table?.game?.players || {}).forEach((player) => {
    if (player && Object.prototype.hasOwnProperty.call(player, 'avatar')) {
      delete player.avatar;
    }
  });
  return table;
}
const waitingReadyText = (table) => {
  const active = activePlayers(table).length,
    rdy = readyPlayers(table).length;
  return active < 2
    ? 'Chờ thêm KTV vào bàn'
    : `Chờ tất cả sẵn sàng (${rdy}/${active})`;
};
function migratePokerPlayerKey(table, oldKey, newKey) {
  if (!table?.players?.[oldKey] || !newKey || oldKey === newKey) return;
  table.players[newKey] = {
    ...table.players[oldKey],
    ...table.players[newKey],
    uid: newKey,
  };
  delete table.players[oldKey];
  if (table.game?.players?.[oldKey]) {
    table.game.players[newKey] = {
      ...table.game.players[oldKey],
      ...table.game.players[newKey],
      uid: newKey,
    };
    delete table.game.players[oldKey];
  }
  for (const field of ['dealerUid', 'sbUid', 'bbUid', 'turnUid'])
    if (table.game?.[field] === oldKey) table.game[field] = newKey;
}
const tableTemplate = (id, index) => {
  const limits = tableLimits(id);
  return ({
  id,
  name: limits.name || `Bàn Tố Hay Bỏ ${index + 1}`,
  type: 'poker',
  status: 'waiting',
  maxPlayers: MAX_PLAYERS,
  smallBlind: limits.smallBlind,
  bigBlind: limits.bigBlind,
  minBuyIn: limits.minBuyIn,
  maxBuyIn: limits.maxBuyIn,
  handNo: 0,
  dealerSeat: 0,
  hostUid: '',
  players: {},
  createdAt: now(),
  updatedAt: now(),
  });
};

function shuffledDeck() {
  const cards = [];
  for (const suit of ['S', 'H', 'D', 'C'])
    for (const rank of [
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
      'A',
    ])
      cards.push(`${rank}${suit}`);
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}
const rankValue = (r) => ({ J: 11, Q: 12, K: 13, A: 14 })[r] || Number(r);
const parseCard = (card) => ({
  rank: String(card).slice(0, -1),
  suit: String(card).slice(-1),
});
function fiveValue(cards) {
  const parsed = cards.map(parseCard),
    values = parsed.map((c) => rankValue(c.rank)).sort((a, b) => b - a);
  const counts = {};
  values.forEach((v) => (counts[v] = (counts[v] || 0) + 1));
  const groups = Object.entries(counts)
    .map(([v, c]) => [Number(v), c])
    .sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const flush = parsed.every((c) => c.suit === parsed[0].suit);
  const unique = [...new Set(values)],
    wheel = unique.join(',') === '14,5,4,3,2';
  const straightHigh = wheel
    ? 5
    : unique.length === 5 && unique[0] - unique[4] === 4
      ? unique[0]
      : 0;
  if (flush && straightHigh) return [8, straightHigh];
  if (groups[0][1] === 4) return [7, groups[0][0], groups[1][0]];
  if (groups[0][1] === 3 && groups[1][1] === 2)
    return [6, groups[0][0], groups[1][0]];
  if (flush) return [5, ...values];
  if (straightHigh) return [4, straightHigh];
  if (groups[0][1] === 3)
    return [
      3,
      groups[0][0],
      ...groups
        .slice(1)
        .map((g) => g[0])
        .sort((a, b) => b - a),
    ];
  if (groups[0][1] === 2 && groups[1][1] === 2) {
    const pairs = [groups[0][0], groups[1][0]].sort((a, b) => b - a);
    return [2, ...pairs, groups[2][0]];
  }
  if (groups[0][1] === 2)
    return [
      1,
      groups[0][0],
      ...groups
        .slice(1)
        .map((g) => g[0])
        .sort((a, b) => b - a),
    ];
  return [0, ...values];
}
function compareValue(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] || 0) - (b[i] || 0);
    if (d) return d;
  }
  return 0;
}
function bestHand(cards) {
  let best = null;
  for (let a = 0; a < cards.length - 4; a++)
    for (let b = a + 1; b < cards.length - 3; b++)
      for (let c = b + 1; c < cards.length - 2; c++)
        for (let d = c + 1; d < cards.length - 1; d++)
          for (let e = d + 1; e < cards.length; e++) {
            const value = fiveValue([
              cards[a],
              cards[b],
              cards[c],
              cards[d],
              cards[e],
            ]);
            if (!best || compareValue(value, best) > 0) best = value;
          }
  return best || [0];
}
const HAND_NAMES = [
  'Bài cao',
  'Một đôi',
  'Hai đôi',
  'Bộ ba',
  'Sảnh',
  'Thùng',
  'Cù lũ',
  'Tứ quý',
  'Thùng phá sảnh',
];
const rankText = (value) =>
  ({ 11: 'J', 12: 'Q', 13: 'K', 14: 'A' })[value] || String(value || '');
const suitText = (suit) => ({ S: '♠', H: '♥', D: '♦', C: '♣' })[suit] || suit;
function currentHandValue(cards) {
  const clean = (cards || []).filter(Boolean);
  if (clean.length >= 5) return bestHand(clean);
  const values = clean.map(parseCard).map((card) => rankValue(card.rank));
  const counts = values.reduce((all, value) => {
    all[value] = (all[value] || 0) + 1;
    return all;
  }, {});
  const groups = Object.entries(counts)
    .map(([value, count]) => [Number(value), count])
    .sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  if (groups[0]?.[1] === 4) return [7, groups[0][0]];
  if (groups[0]?.[1] === 3) return [3, groups[0][0]];
  if (groups[0]?.[1] === 2 && groups[1]?.[1] === 2)
    return [2, groups[0][0], groups[1][0]];
  if (groups[0]?.[1] === 2) return [1, groups[0][0]];
  return [0, ...values.sort((a, b) => b - a)];
}
function handName(cards) {
  const clean = (cards || []).filter(Boolean),
    value = currentHandValue(clean),
    category = value[0] || 0;
  if (!clean.length) return 'Chưa có bài';
  if (category === 8) return `Thùng phá sảnh đến ${rankText(value[1])}`;
  if (category === 7) return `Tứ quý ${rankText(value[1])}`;
  if (category === 6)
    return `Cù lũ ${rankText(value[1])} trên ${rankText(value[2])}`;
  if (category === 5) {
    const suits = clean.map(parseCard).reduce((all, card) => {
      all[card.suit] = (all[card.suit] || 0) + 1;
      return all;
    }, {});
    const flushSuit = Object.entries(suits).sort((a, b) => b[1] - a[1])[0]?.[0];
    return `Thùng ${suitText(flushSuit)}`;
  }
  if (category === 4) return `Sảnh đến ${rankText(value[1])}`;
  if (category === 3) return `Bộ ba ${rankText(value[1])}`;
  if (category === 2)
    return `Hai đôi ${rankText(value[1])} và ${rankText(value[2])}`;
  if (category === 1) return `Đôi ${rankText(value[1])}`;
  return `Bài cao ${rankText(value[1])}`;
}
function handDrawAdvice(cards) {
  const clean = (cards || []).filter(Boolean);
  if (clean.length < 2) return { outs: [], text: '' };
  const value = currentHandValue(clean),
    category = value[0] || 0;
  const knownCards = new Set(clean);
  const suits = ['S', 'H', 'D', 'C'];
  const cardsForRanks = (ranks) =>
    ranks.flatMap((value) =>
      suits
        .map((suit) => `${rankText(value)}${suit}`)
        .filter((card) => !knownCards.has(card))
    );
  const ranks = new Set(
    clean.map(parseCard).map((card) => rankValue(card.rank))
  );
  const sequences = [[14, 2, 3, 4, 5]];
  for (let low = 2; low <= 10; low++)
    sequences.push([low, low + 1, low + 2, low + 3, low + 4]);
  const straightOuts = new Map();
  if (category < 4) {
    sequences.forEach((sequence) => {
      const missing = sequence.filter((rank) => !ranks.has(rank));
      if (missing.length === 1) {
        const low = sequence[0] === 14 ? 'A' : rankText(sequence[0]);
        const high = rankText(sequence[sequence.length - 1]);
        const targets = straightOuts.get(missing[0]) || [];
        targets.push(`${low}–${high}`);
        straightOuts.set(missing[0], targets);
      }
    });
  }
  if (straightOuts.size) {
    const missingRanks = [...straightOuts.keys()].sort((a, b) => a - b);
    const labels = missingRanks.map(rankText);
    const details = missingRanks.map(
      (rank) => `ra ${rankText(rank)} → Sảnh ${straightOuts.get(rank)[0]}`
    );
    return { outs: cardsForRanks(missingRanks), text: `${details.join('; ')}` };
  }
  const suitCounts = clean.map(parseCard).reduce((all, card) => {
    all[card.suit] = (all[card.suit] || 0) + 1;
    return all;
  }, {});
  const flushDraw = Object.entries(suitCounts).find(([, count]) => count === 4);
  if (category < 5 && flushDraw) {
    const flushSuit = flushDraw[0];
    const outs = [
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
      'A',
    ]
      .map((rank) => `${rank}${flushSuit}`)
      .filter((card) => !knownCards.has(card));
    return {
      outs,
      text: `Thêm 1 lá ${suitText(flushSuit)} để đủ 5 lá ${suitText(flushSuit)} và thành Thùng`,
    };
  }
  if (category === 1)
    return {
      outs: cardsForRanks([value[1]]),
      text: `Thêm ${rankText(value[1])} sẽ lên Bộ ba`,
    };
  if (category === 2)
    return {
      outs: cardsForRanks([value[1], value[2]]),
      text: `Thêm ${rankText(value[1])} hoặc ${rankText(value[2])} sẽ thành Cù lũ`,
    };
  return { outs: [], text: '' };
}
function adviceCardHtml(card) {
  const parsed = parseCard(card),
    red = ['H', 'D'].includes(parsed.suit);
  return `<b class="${red ? 'red' : ''}"><i>${esc(parsed.rank)}</i><em>${suitText(parsed.suit)}</em></b>`;
}
function nextSeatUid(table, fromSeat, predicate = () => true) {
  const entries = activePlayers(table)
    .filter(([, p]) => predicate(p))
    .sort((a, b) => a[1].seat - b[1].seat);
  if (!entries.length) return '';
  for (let step = 1; step <= MAX_PLAYERS; step++) {
    const seat = ((fromSeat - 1 + step) % MAX_PLAYERS) + 1;
    const found = entries.find(([, p]) => p.seat === seat);
    if (found) return found[0];
  }
  return entries[0][0];
}
function contribute(game, uid, amount) {
  const player = game.players[uid],
    pay = Math.max(0, Math.min(Number(amount) || 0, player.stack));
  player.stack -= pay;
  player.roundBet = (player.roundBet || 0) + pay;
  player.totalBet = (player.totalBet || 0) + pay;
  game.pot = (game.pot || 0) + pay;
  if (player.stack <= 0) player.allIn = true;
  return pay;
}
function setLastAction(player, type, amount = 0) {
  if (!player) return;
  const labels = { fold: 'Bỏ bài', check: 'Qua', call: 'Theo', raise: 'Tố', allin: 'Tất tay', sb: 'Mù nhỏ', bb: 'Mù lớn' };
  player.lastAction = {
    type,
    label: labels[type] || type,
    amount: Math.max(0, Number(amount) || 0),
    at: now(),
  };
}
function bettingComplete(game) {
  return Object.values(game.players || {})
    .filter((p) => !p.folded && !p.allIn)
    .every((p) => p.acted && Number(p.roundBet) === Number(game.currentBet));
}
function remaining(game) {
  return Object.entries(game.players || {}).filter(([, p]) => !p.folded);
}
function firstToAct(table, game, seat) {
  return nextSeatUid(
    { ...table, players: game.players },
    seat,
    (p) => !p.folded && !p.allIn
  );
}
function advanceStreet(table) {
  const game = table.game,
    deck = game.deck;
  const canStillAct = Object.values(game.players).filter(
    (p) => !p.folded && !p.allIn
  ).length;
  if (remaining(game).length > 1 && canStillAct <= 1)
    game.runoutStartedAt ||= now();
  Object.values(game.players).forEach((p) => {
    p.roundBet = 0;
    p.acted = false;
    if (p.lastAction?.type !== 'allin') delete p.lastAction;
  });
  game.currentBet = 0;
  if (game.street === 'preflop') {
    game.street = 'flop';
    game.community = deck.slice(game.deckPos, game.deckPos + 3);
    game.deckPos += 3;
  } else if (game.street === 'flop') {
    game.street = 'turn';
    game.community.push(deck[game.deckPos++]);
  } else if (game.street === 'turn') {
    game.street = 'river';
    game.community.push(deck[game.deckPos++]);
  } else return settleTable(table);
  const uid = firstToAct(table, game, table.dealerSeat);
  game.turnUid = uid;
  game.turnStartedAt = now();
  game.deadline = now() + TURN_MS;
  const actionablePlayers = Object.values(game.players).filter(
    (p) => !p.folded && !p.allIn
  ).length;
  // Khi tất cả (hoặc chỉ còn một người) có thể hành động đã all-in, không còn
  // vòng cược nào nữa nhưng vẫn phải chạy đủ flop, turn và river trước showdown.
  if (remaining(game).length > 1 && actionablePlayers <= 1)
    return advanceStreet(table);
  if (!uid) return settleTable(table);
}
function settleTable(table) {
  const game = table.game,
    contenders = remaining(game);
  const wonByFold = contenders.length === 1;
  // Chốt an toàn cho mọi đường gọi settle: so bài từ hai người trở lên luôn
  // phải có đủ 5 lá chung. Điều này cũng bảo vệ các bàn cũ đang dở dang.
  if (!wonByFold && (game.community || []).length < 5) {
    game.runoutStartedAt ||= now();
    game.community ||= [];
    while (game.community.length < 5 && game.deckPos < game.deck.length)
      game.community.push(game.deck[game.deckPos++]);
  }
  const payouts = {};
  if (contenders.length === 1) payouts[contenders[0][0]] = game.pot;
  else {
    const levels = [
      ...new Set(
        Object.values(game.players)
          .map((p) => p.totalBet || 0)
          .filter(Boolean)
      ),
    ].sort((a, b) => a - b);
    let previous = 0;
    for (const level of levels) {
      const contributors = Object.entries(game.players).filter(
        ([, p]) => (p.totalBet || 0) >= level
      );
      const pot = (level - previous) * contributors.length;
      previous = level;
      const eligible = contributors.filter(([, p]) => !p.folded);
      let winners = [],
        best = null;
      for (const [uid, p] of eligible) {
        const value = bestHand([...(p.cards || []), ...(game.community || [])]);
        const cmp = best ? compareValue(value, best) : 1;
        if (cmp > 0) {
          best = value;
          winners = [uid];
        } else if (cmp === 0) winners.push(uid);
      }
      if (winners.length) {
        const share = Math.floor(pot / winners.length);
        winners.forEach((uid) => (payouts[uid] = (payouts[uid] || 0) + share));
        let rem = pot - share * winners.length;
        for (const uid of winners) {
          if (rem-- <= 0) break;
          payouts[uid]++;
        }
      }
    }
  }
  Object.entries(payouts).forEach(([uid, value]) => {
    if (game.players[uid]) game.players[uid].stack += value;
  });
  game.payouts = payouts;
  game.showdown = Object.entries(game.players || {}).reduce((all, [uid, p]) => {
    const payout = Number(payouts[uid]) || 0;
    all[uid] = {
      name: p.name || table.players?.[uid]?.name || 'KTV',
      hand: p.folded
        ? 'Đã bỏ bài'
        : wonByFold && payout > 0
          ? 'Thắng do đối thủ bỏ bài'
          : handName([...(p.cards || []), ...(game.community || [])]),
      payout,
      net: payout - (Number(p.totalBet) || 0),
      winner: payout > 0,
    };
    return all;
  }, {});
  game.turnUid = '';
  game.finishedAt = now();
  delete game.nextHandAt;
  game.street = 'showdown';
  table.status = 'finished';
  table.updatedAt = now();
  Object.entries(table.players || {}).forEach(([uid, p]) => {
    const gp = game.players[uid];
    if (gp) {
      p.lastStack = gp.stack;
      // Kết thúc ván chỉ reset trạng thái sẵn sàng, không đẩy toàn bộ bàn sang
      // chế độ ngồi ngoài. Người hết chip sẽ được xử lý riêng khi thanh toán.
      p.sittingOut = false;
      p.spectating = false;
    }
    p.ready = false;
  });
  return table;
}
async function ensureTables() {
  await ensureAuth();
  await Promise.all(
    TABLE_IDS.map(async (id, index) => {
      const snap = await get(ref(gameDb, `pokerTables/${id}`));
      if (!snap.exists())
        await set(ref(gameDb, `pokerTables/${id}`), tableTemplate(id, index));
      else
        await runTransaction(ref(gameDb, `pokerTables/${id}`), (table) => {
          if (!table) return table;
          const limits = tableLimits(id);
          Object.assign(table, {
            id,
            name: limits.name || `Bàn Tố Hay Bỏ ${index + 1}`,
            type: 'poker',
            maxPlayers: MAX_PLAYERS,
            smallBlind: limits.smallBlind,
            bigBlind: limits.bigBlind,
            minBuyIn: limits.minBuyIn,
            maxBuyIn: limits.maxBuyIn,
          });
          ensurePokerHost(table);
          compactGamePlayers(table);
          return table;
        });
    })
  );
}
function listenTable(id, cb) {
  return onValue(
    ref(gameDb, `pokerTables/${id}`),
    (snap) => {
      const val = snap.val();
      if (val) val.id = id;
      cb(val);
    },
    (err) => console.warn('listenTable error:', err)
  );
}
async function joinTable(id) {
  const user = await ensureAuth(),
    p = profile(),
    playerId = await actorId(),
    wallet = await ensureWallet(p);
  const limits = tableLimits(id);
  if (!wallet.unlimited && (wallet.balance || 0) < limits.minBuyIn)
    throw new Error(`Bạn cần ít nhất ${limits.minBuyIn.toLocaleString('vi-VN')} VisCoin để vào bàn.`);
  for (const otherTableId of TABLE_IDS) {
    if (otherTableId === id) continue;
    try {
      await runTransaction(
        ref(gameDb, `pokerTables/${otherTableId}`),
        (table) => {
          if (!table?.players) return table;
          const keysToRemove = Object.keys(table.players).filter(
            (k) =>
              k === playerId ||
              (p.accountId &&
                table.players[k]?.accountId &&
                String(table.players[k].accountId) === String(p.accountId))
          );
          if (keysToRemove.length > 0) {
            keysToRemove.forEach((k) => {
              if (
                table.status === 'playing' &&
                table.game?.players?.[k] &&
                !table.game.players[k].folded
              ) {
                table.game.players[k].folded = true;
                if (remaining(table.game).length === 1) settleTable(table);
              }
              delete table.players[k];
            });
            ensurePokerHost(table);
            table.updatedAt = now();
          }
          return table;
        }
      );
    } catch (e) {}
  }
  let message = '';
  const tableRef = ref(gameDb, `pokerTables/${id}`);
  const tableSnapshot = await get(tableRef);
  let serverTable = tableSnapshot.val();
  if (!serverTable) {
    const tableIndex = Math.max(0, TABLE_IDS.indexOf(id));
    serverTable = tableTemplate(id, tableIndex);
    await set(tableRef, serverTable);
  }
  const result = await runTransaction(
    tableRef,
    (table) => {
      // Firebase đôi khi gọi callback transaction lần đầu với cache local null.
      // Dùng snapshot server vừa đọc để không hủy nhầm yêu cầu vào bàn.
      table ||= JSON.parse(JSON.stringify(serverTable));
      table.players ||= {};
      Object.keys(table.players).forEach((uid) => {
        if (table.players[uid]?.leftAt && table.status !== 'playing')
          delete table.players[uid];
      });
      Object.entries({ ...table.players }).forEach(([key, item]) => {
        if (item?.accountId)
          migratePokerPlayerKey(table, key, safeKey(item.accountId));
      });
      const existing = table.players[playerId];
      if (!existing && activePlayers(table).length >= MAX_PLAYERS) {
        message = 'Bàn đã đủ 6 người.';
        return;
      }
      const used = new Set(activePlayers(table).map(([, x]) => Number(x.seat)));
      let seat = existing?.seat;
      if (!seat)
        for (let i = 1; i <= MAX_PLAYERS; i++)
          if (!used.has(i)) {
            seat = i;
            break;
          }
      const walletBalance = wallet.unlimited
        ? limits.maxBuyIn
        : Math.max(0, Number(wallet.balance) || 0);
      const buyIn = Math.min(Number(table.maxBuyIn) || limits.maxBuyIn, walletBalance);
      table.players[playerId] = {
        ...existing,
        uid: playerId,
        authUid: user.uid,
        accountId: p.accountId,
        name: p.name || 'KTV',
        avatar: p.avatar || '',
        seat,
        ready: existing?.ready || false,
        sittingOut: false,
        spectating: false,
        joinedAt: existing?.joinedAt || now(),
        enteredAt: existing?.enteredAt || now(),
        online: true,
        walletBalance,
        lastStack:
          table.status === 'playing' ? (existing?.lastStack ?? buyIn) : buyIn,
        unlimited: !!wallet.unlimited,
      };
      const currentHostIsActive = activePlayers(table).some(
        ([uid]) => uid === table.hostUid
      );
      if (!currentHostIsActive) table.hostUid = playerId;
      delete table.players[playerId].leftAt;
      table.updatedAt = now();
      return table;
    }
  );
  if (!result.committed) {
    const latestTable = (await get(tableRef)).val();
    const joined = Object.entries(latestTable?.players || {}).some(
      ([uid, item]) =>
        !item?.leftAt &&
        (uid === playerId ||
          (item?.accountId &&
            String(item.accountId) === String(p.accountId)))
    );
    if (!joined) {
      const activeCount = activePlayers(latestTable).length;
      throw new Error(
        message ||
          (activeCount >= MAX_PLAYERS
            ? 'Bàn đã đủ 6 người.'
            : latestTable
              ? 'Firebase chưa xác nhận yêu cầu vào bàn Poker. Vui lòng thử lại sau vài giây.'
              : 'Bàn Poker chưa được khởi tạo hoặc đang mất kết nối.')
      );
    }
  }
  const presence = ref(gameDb, `pokerTables/${id}/players/${playerId}`);
  await onDisconnect(presence)
    .update({ online: false, ready: false, leftAt: now() })
    .catch(() => {});
  openTable(id);
}
async function setReady(value = true) {
  const playerId = await actorId();
  const latestWallet = value ? await ensureWallet(profile()) : null;
  const limits = tableLimits(activeTableId);
  if (value && !latestWallet?.unlimited && Number(latestWallet?.balance || 0) < limits.minBuyIn)
    throw new Error(`Bạn cần ít nhất ${limits.minBuyIn.toLocaleString('vi-VN')} VisCoin để rời chế độ xem và chơi.`);
  await runTransaction(ref(gameDb, `pokerTables/${activeTableId}`), (table) => {
    if (!table?.players?.[playerId]) return;
    table.players[playerId].ready = !!value;
    table.players[playerId].sittingOut = !value;
    if (value) {
      table.players[playerId].spectating = false;
      table.players[playerId].walletBalance = latestWallet.unlimited
        ? limits.maxBuyIn
        : Math.max(0, Number(latestWallet.balance) || 0);
      table.players[playerId].lastStack = Math.min(limits.maxBuyIn, table.players[playerId].walletBalance);
    }
    table.players[playerId].online = true;
    delete table.players[playerId].leftAt;
    table.updatedAt = now();
    return table;
  });
}
async function autoKickAfk(table) {
  if (!table || table.status !== 'waiting') return;
  const FIVE_MIN = 5 * 60 * 1000;
  const nowMs = now();
  const afkUids = Object.entries(table.players || {})
    .filter(([uid, p]) => {
      if (p.ready || p.leftAt) return false;
      const stayTime = nowMs - Number(p.enteredAt || p.joinedAt || nowMs);
      return stayTime >= FIVE_MIN;
    })
    .map(([uid]) => uid);

  if (afkUids.length > 0) {
    await runTransaction(ref(gameDb, `pokerTables/${table.id}`), (t) => {
      if (!t || t.status !== 'waiting') return;
      afkUids.forEach((uid) => {
        if (t.players?.[uid] && !t.players[uid].ready) {
          delete t.players[uid];
        }
      });
      t.updatedAt = now();
      return t;
    }).catch(() => {});
  }
}

async function kickPlayer(targetUid) {
  const p = profile();
  const isAdmin = Boolean(
    window.isGameAdmin?.() ||
    p.role === 'admin' ||
    p.isAdmin ||
    p.role === 'superadmin'
  );
  if (!isAdmin) {
    toast('Chỉ Quản trị viên mới có quyền kích người chơi.');
    return;
  }
  if (!targetUid || !activeTableId) return;
  if (
    !confirm('Bạn có chắc chắn muốn kích người chơi này ra khỏi bàn Tố Hay Bỏ?')
  )
    return;

  try {
    const result = await runTransaction(
      ref(gameDb, `pokerTables/${activeTableId}`),
      (table) => {
        if (!table?.players?.[targetUid]) return table;
        const target = table.players[targetUid];
        if (
          table.status === 'playing' &&
          table.game?.players?.[targetUid] &&
          !table.game.players[targetUid].folded
        ) {
          table.game.players[targetUid].folded = true;
          target.ready = false;
          target.leftAt = now();
          if (remaining(table.game).length === 1) settleTable(table);
        } else {
          delete table.players[targetUid];
        }
        ensurePokerHost(table);
        table.updatedAt = now();
        return table;
      }
    );
    if (result?.committed)
      toast('Đã kích người chơi ra khỏi bàn thành công.', 'success');
  } catch (err) {
    toast(err.message || 'Không thể kích người chơi.');
  }
}

async function startHand(id) {
  const playerId = await actorId();
  let startError = '';
  const result = await runTransaction(ref(gameDb, `pokerTables/${id}`), (table) => {
    if (!table || !['waiting', 'finished'].includes(table.status)) return;
    if (table.hostUid !== playerId) {
      startError = 'Chỉ chủ phòng mới được bắt đầu ván.';
      return;
    }
    if (!allReady(table)) {
      startError = 'Cần ít nhất 2 người và tất cả phải sẵn sàng.';
      return;
    }
    if (table.status === 'finished' && !table.game?.settlementComplete) {
      startError = 'Đang hoàn tất thanh toán ván trước.';
      return;
    }
    Object.keys(table.players || {}).forEach((uid) => {
      if (table.players[uid].leftAt) delete table.players[uid];
    });
    const limits = tableLimits(table);
    const ready = readyPlayers(table).filter(
      ([, p]) => (p.lastStack ?? p.walletBalance ?? limits.minBuyIn) >= limits.bigBlind
    );
    if (ready.length < 2) {
      table.status = 'waiting';
      delete table.startAt;
      return table;
    }
    const deck = shuffledDeck(),
      players = {};
    ready.forEach(([uid, p]) => {
      const available = p.unlimited
        ? limits.maxBuyIn
        : Math.max(0, Number(p.walletBalance) || 0);
      const previous = Math.max(0, Number(p.lastStack) || 0);
      const stack = previous > 0 ? previous : Math.min(limits.maxBuyIn, available);
      players[uid] = {
        ...p,
        startStack: stack,
        stack,
        roundBet: 0,
        totalBet: 0,
        folded: false,
        allIn: false,
        acted: false,
        cards: [deck.shift(), deck.shift()],
      };
      delete players[uid].avatar;
    });
    table.dealerSeat = Number(
      nextSeatUid({ ...table, players }, table.dealerSeat || 0, (p) => true)
        ? players[
            nextSeatUid(
              { ...table, players },
              table.dealerSeat || 0,
              (p) => true
            )
          ]?.seat
        : ready[0][1].seat
    );
    const dealerUid =
      Object.keys(players).find(
        (uid) => players[uid].seat === table.dealerSeat
      ) || ready[0][0];
    const sbUid = nextSeatUid(
        { ...table, players },
        players[dealerUid].seat,
        (p) => true
      ),
      bbUid = nextSeatUid(
        { ...table, players },
        players[sbUid].seat,
        (p) => true
      );
    const game = {
      handId: `${now()}_${table.handNo + 1}`,
      deck,
      deckPos: 0,
      community: [],
      players,
      pot: 0,
      currentBet: 0,
      street: 'preflop',
      dealerUid,
      sbUid,
      bbUid,
      startedAt: now(),
    };
    contribute(game, sbUid, limits.smallBlind);
    contribute(game, bbUid, limits.bigBlind);
    setLastAction(players[sbUid], 'sb', Math.min(limits.smallBlind, players[sbUid].totalBet));
    setLastAction(players[bbUid], 'bb', Math.min(limits.bigBlind, players[bbUid].totalBet));
    game.currentBet = Math.max(
      ...Object.values(players).map((p) => p.roundBet)
    );
    game.turnUid = firstToAct(table, game, players[bbUid].seat);
    game.turnStartedAt = now();
    game.deadline = now() + TURN_MS;
    table.game = game;
    table.handNo = (table.handNo || 0) + 1;
    table.status = 'playing';
    delete table.startAt;
    table.updatedAt = now();
    return table;
  });
  if (startError) throw new Error(startError);
  if (!result.committed) throw new Error('Không thể bắt đầu ván lúc này.');
}
async function act(type, amount = 0) {
  if (actionBusy) return;
  actionBusy = true;
  document
    .querySelectorAll('.poker-actions-console button')
    .forEach((button) => (button.disabled = true));
  try {
    const playerId = await actorId();
    const result = await runTransaction(
      ref(gameDb, `pokerTables/${activeTableId}`),
      (table) => {
        const game = table?.game,
          p = game?.players?.[playerId];
        if (
          !game ||
          table.status !== 'playing' ||
          game.turnUid !== playerId ||
          !p
        )
          return;
        const diff = Math.max(0, game.currentBet - (p.roundBet || 0));
        if (type === 'fold') {
          p.folded = true;
          setLastAction(p, 'fold');
        }
        else if (type === 'check') {
          if (diff > 0) return;
          p.acted = true;
          setLastAction(p, 'check');
        } else if (type === 'call') {
          const paid = contribute(game, playerId, diff);
          p.acted = true;
          setLastAction(p, 'call', paid);
        } else if (type === 'raise') {
          const bigBlind = tableLimits(table).bigBlind;
          const availableRaise = Math.max(0, (Number(p.stack) || 0) - diff);
          if (availableRaise <= 0) return;
          const requested = Math.max(
            1,
            Math.floor(Number(amount) || bigBlind)
          );
          const raiseBy = Math.min(
            availableRaise,
            Math.max(Math.min(bigBlind, availableRaise), requested)
          );
          const target = game.currentBet + raiseBy;
          const paid = contribute(game, playerId, target - (p.roundBet || 0));
          if ((p.roundBet || 0) > game.currentBet) game.currentBet = p.roundBet;
          p.acted = true;
          setLastAction(p, 'raise', paid);
        } else if (type === 'allin') {
          const paid = contribute(game, playerId, p.stack);
          if (p.roundBet > game.currentBet) game.currentBet = p.roundBet;
          p.acted = true;
          setLastAction(p, 'allin', paid);
        }
        if (remaining(game).length === 1) return settleTable(table);
        if (bettingComplete(game)) advanceStreet(table);
        else {
          game.turnUid = firstToAct(table, game, p.seat);
          game.turnStartedAt = now();
          game.deadline = now() + TURN_MS;
          if (!game.turnUid) advanceStreet(table);
        }
        table.updatedAt = now();
        return table;
      }
    );
    if (!result.committed) toast('Thao tác chưa hợp lệ hoặc đã hết lượt.');
    else raisePanelOpen = false;
  } finally {
    actionBusy = false;
    document
      .querySelectorAll(
        '.poker-actions-console button:not([data-static-disabled])'
      )
      .forEach((button) => (button.disabled = false));
  }
}
function syncRaiseControl(value) {
  const range = document.getElementById('pokerRaiseRange');
  const input = document.getElementById('pokerRaiseInput');
  if (!range || !input) return;
  const min = Math.max(1, Number(range.min) || 1);
  const max = Math.max(min, Number(range.max) || min);
  const parsed = Number(value);
  raiseDraft = Math.min(
    max,
    Math.max(min, Number.isFinite(parsed) ? Math.round(parsed) : min)
  );
  range.value = String(raiseDraft);
  input.value = String(raiseDraft);
  const output = document.getElementById('pokerRaiseOutput');
  const button = document.getElementById('pokerRaiseSubmit');
  if (output) output.textContent = `+${raiseDraft} VisCoin`;
  if (button) button.textContent = `XÁC NHẬN TỐ +${raiseDraft}`;
}
function submitRaise() {
  const input = document.getElementById('pokerRaiseInput');
  syncRaiseControl(input?.value ?? raiseDraft);
  return act('raise', raiseDraft);
}
async function sendReaction(emoji) {
  const playerId = await actorId();
  if (!activeTableId || !currentTable?.players?.[playerId]) return;
  await update(
    ref(gameDb, `pokerTables/${activeTableId}/players/${playerId}`),
    {
      reaction: String(emoji || '').slice(0, 4),
      reactionAt: now(),
    }
  );
  document.getElementById('pokerReactionPicker')?.classList.remove('open');
}
async function leave() {
  const playerId = await actorId(),
    id = activeTableId;
  if (!id) return;
  if (currentTable?.status === 'finished' && !currentTable.game?.settlementComplete)
    await processSettlement(currentTable);
  await runTransaction(ref(gameDb, `pokerTables/${id}`), (table) => {
    const p = table?.players?.[playerId];
    if (!p) return table;
    if (
      table.status === 'playing' &&
      table.game?.players?.[playerId] &&
      !table.game.players[playerId].folded
    ) {
      table.game.players[playerId].folded = true;
      p.leftAt = now();
      p.ready = false;
      if (remaining(table.game).length === 1) settleTable(table);
    } else delete table.players[playerId];
    ensurePokerHost(table);
    table.updatedAt = now();
    return table;
  });
  closeTable();
}
async function watchTable(id) {
  await ensureAuth();
  openTable(id);
}
const seenCards = new Set();

function cardHtml(card, hidden = false, cardKey = '', delayMs = 0) {
  // BẢO MẬT: khi hidden=true (bài úp của người khác), TUYỆT ĐỐI không được
  // đưa giá trị lá bài thật (rank/suit) hay data-card-key chứa lá bài thật
  // vào DOM — trước đây chỉ ẩn bằng CSS xoay 3D nên F12 vẫn đọc được text
  // thật bên trong. Nhánh này trả về khung bài úp rỗng, không chứa dữ liệu.
  if (hidden) {
    const isNew = cardKey && !seenCards.has(cardKey);
    if (cardKey && isNew) seenCards.add(cardKey);
    const dealAnimClass = isNew ? 'deal-anim' : '';
    const dealStyle = isNew ? `style="animation-delay: ${delayMs}ms;"` : '';
    return `<div class="poker-card ${dealAnimClass}" ${dealStyle} data-card-key="${esc(cardKey)}">
    <div class="poker-card-inner">
      <div class="poker-card-back"></div>
      <div class="poker-card-front"></div>
    </div>
  </div>`;
  }
  if (!card) return '';
  const isRed = ['H', 'D'].includes(String(card).slice(-1));
  const { rank, suit } = parseCard(card);
  const symbol = { S: '♠', H: '♥', D: '♦', C: '♣' }[suit] || '♠';

  const isNew = cardKey && !seenCards.has(cardKey);
  if (cardKey && isNew) {
    seenCards.add(cardKey);
  }

  const dealAnimClass = isNew ? 'deal-anim' : '';
  const dealStyle = isNew ? `style="animation-delay: ${delayMs}ms;"` : '';

  return `<div class="poker-card flipped ${dealAnimClass}" ${dealStyle} data-card-key="${esc(cardKey)}">
    <div class="poker-card-inner">
      <div class="poker-card-back"></div>
      <div class="poker-card-front ${isRed ? 'red' : ''}">
        <div class="rank"><span>${esc(rank)}</span><span class="suit-icon">${symbol}</span></div>
        <div class="center-suit">${symbol}</div>
        <div class="bottom-rank">${esc(rank)}</div>
      </div>
    </div>
  </div>`;
}

function dealerHtml(table, myTurn) {
  const game = table?.game;
  let speech = 'Chào mừng bạn đến bàn Tố Hay Bỏ!';
  if (table?.status === 'waiting') {
    speech = allReady(table)
      ? `Tất cả đã sẵn sàng. Mời <span>CHỦ PHÒNG</span> bắt đầu!`
      : `Hãy bấm <span>SẴN SÀNG</span> để chủ phòng bắt đầu bàn chơi.`;
  } else if (table?.status === 'finished') {
    speech = `Ván bài đã kết thúc! Đang so bài xem ai thắng... 🏆`;
  } else if (game) {
    if (myTurn) {
      speech = `🎯 Đến lượt bạn kìa! <span>Tố</span>, <span>Theo</span> hay <span>Bỏ bài</span>?`;
    } else if (game.turnUid) {
      const activeName = table.players?.[game.turnUid]?.name || 'đối thủ';
      speech = `Đang chờ <span>${esc(activeName)}</span> suy nghĩ lượt chơi...`;
    } else if (game.street === 'preflop') {
      speech = `Đang chia bài tẩy cho các KTV... 🃏`;
    } else if (game.street === 'flop') {
      speech = `Chia 3 lá bài chung <span>Flop</span>!`;
    } else if (game.street === 'turn') {
      speech = `Lá bài chung <span>Turn</span> đã ra!`;
    } else if (game.street === 'river') {
      speech = `Lá bài <span>River</span> cuối cùng! Tố hết mình nào! 🔥`;
    }
  }
  const cardsLeft = Array.isArray(game?.deck)
    ? Math.max(0, game.deck.length - Number(game.deckPos || 0))
    : 52;
  return `<div class="poker-dealer-area" id="pokerCardShoe" aria-label="Hộp bài">
    <div class="poker-dealer-shoe"></div>
    <strong>${cardsLeft} LÁ</strong>
  </div>`;
}

function avatarHtml(p) {
  const fallback = String(p.name || 'K')
    .trim()
    .charAt(0)
    .toUpperCase();
  return p.avatar
    ? `<img class="poker-avatar" src="${esc(p.avatar)}" onerror="this.outerHTML='<span class=&quot;poker-avatar poker-empty&quot;>${esc(fallback)}</span>'">`
    : `<span class="poker-avatar poker-empty">${esc(fallback)}</span>`;
}

function seatHtml(
  table,
  visualSeat,
  myUid,
  myActualSeat,
  viewerCanSeeFinished
) {
  const actualSeat = myActualSeat
    ? ((myActualSeat - 1 + visualSeat - 1) % MAX_PLAYERS) + 1
    : visualSeat;
  const displayPlayers =
    table.status === 'finished'
      ? Object.entries(table?.players || {}).filter(([, player]) => !player.leftAt)
      : activePlayers(table);
  const entry = displayPlayers.find(
    ([, p]) => Number(p.seat) === actualSeat
  );
  if (!entry)
    return `<div class="poker-seat s${visualSeat}"><div class="poker-empty">Ghế trống</div></div>`;
  const [uid, p] = entry,
    game = table.game,
    gp = game?.players?.[uid],
    me = uid === myUid;
  const canShowHand =
    table.status === 'playing' ||
    (table.status === 'finished' && viewerCanSeeFinished);
  const visibleStack = gp && table.status === 'finished' && !viewerCanSeeFinished
    ? Math.max(0, Number(gp.startStack || 0) - Number(gp.totalBet || 0))
    : Number(gp?.stack || 0);
  const show = canShowHand && (me || table.status === 'finished');
  const cards = canShowHand ? gp?.cards || [] : [];
  const handId = game?.handId || 'no_hand';

  const isDealer = uid === game?.dealerUid;
  const isSB = uid === game?.sbUid;
  const isBB = uid === game?.bbUid;

  let badge = '';
  if (isDealer)
    badge = `<span class="poker-badge-dealer" title="Dealer">D</span>`;
  else if (isSB)
    badge = `<span class="poker-badge-dealer" style="background:linear-gradient(135deg,#f97316,#c2410c);color:#fff;" title="Small Blind">SB</span>`;
  else if (isBB)
    badge = `<span class="poker-badge-dealer" style="background:linear-gradient(135deg,#3b82f6,#1d4ed8);color:#fff;" title="Big Blind">BB</span>`;
  const hostBadge = uid === table.hostUid
    ? `<span class="poker-badge-host" title="Chủ phòng">👑</span>`
    : '';

  let stateClass = '';
  let stateText = p.leftAt
    ? 'Đã rời bàn'
    : gp?.folded
      ? 'Đã bỏ bài'
      : gp?.allIn
        ? 'Tất tay 🔥'
        : game?.turnUid === uid
          ? 'Đang suy nghĩ…'
          : p.ready
            ? 'Sẵn sàng ✓'
            : 'Chưa sẵn sàng';
  if (gp?.folded) stateClass = 'folded';
  if (gp?.allIn) stateClass = 'allin';

  const cardElements = cards
    .map((card, i) => {
      const cardKey = show
        ? `${handId}_seat${actualSeat}_card${i}_${card}`
        : `${handId}_seat${actualSeat}_card${i}_hidden`;
      const delay = (i * MAX_PLAYERS + Math.max(0, visualSeat - 1)) * 165;
      return cardHtml(card, !show, cardKey, delay);
    })
    .join('');
  const showdownResult = game?.showdown?.[uid];
  const visibleHand =
    gp && canShowHand && (me || table.status === 'finished')
      ? showdownResult?.hand ||
        (gp.folded
          ? 'Đã bỏ bài'
          : handName([...(gp.cards || []), ...(game?.community || [])]))
      : '';
  const handHintBadge =
    me && gp && !gp.folded && (gp.cards || []).length === 2
      ? `<div class="poker-hand-hint">🃏 Bài hiện tại: ${esc(visibleHand)}</div>`
      : '';
  const advice =
    me &&
    gp &&
    !gp.folded &&
    table.status === 'playing' &&
    (game?.community || []).length < 5
      ? handDrawAdvice([...(gp.cards || []), ...(game?.community || [])])
      : { outs: [], text: '' };
  const adviceHtml = advice.text
    ? `<div class="poker-hand-advice">
    <span class="poker-advice-text">💡 Gợi ý: ${esc(advice.text)}</span>
    <span class="poker-advice-cards">${advice.outs.map(adviceCardHtml).join('')}</span>
  </div>`
    : '';

  const resultClass =
    table.status === 'finished' && showdownResult
      ? showdownResult.winner
        ? 'result-win'
        : Number(showdownResult.net) < 0
          ? 'result-loss'
          : ''
      : '';
  const reaction =
    p.reaction && now() - Number(p.reactionAt || 0) < 8000
      ? `<div class="poker-reaction-bubble">${esc(p.reaction)}</div>`
      : '';
  const readyControl =
    me && table.status !== 'playing'
      ? p.spectating
        ? `<button class="poker-seat-ready-btn" type="button" onclick="PokerGame.ready()">↩ THAM GIA LẠI · CẦN ${tableLimits(table).minBuyIn.toLocaleString('vi-VN')} VISCOIN</button>`
        : p.ready
        ? `<button class="poker-seat-ready-btn is-ready" type="button" onclick="PokerGame.pause()">✓ ĐÃ SẴN SÀNG · BẤM ĐỂ TẠM NGHỈ</button>`
        : `<button class="poker-seat-ready-btn" type="button" onclick="PokerGame.ready()">✓ SẴN SÀNG CHƠI VÁN MỚI</button>`
      : '';

  const myProfile = profile();
  const isAdmin = Boolean(
    window.isGameAdmin?.() ||
    myProfile.role === 'admin' ||
    myProfile.isAdmin ||
    myProfile.role === 'superadmin'
  );
  const kickBtn =
    isAdmin && !me
      ? `<button type="button" class="poker-seat-kick-btn" onclick="event.stopPropagation();PokerGame.kickPlayer('${uid}')" title="Kích người chơi này khỏi bàn">🚪 Kích</button>`
      : '';
  const lastAction = gp?.lastAction;
  const actionChip =
    lastAction && (lastAction.amount > 0 || ['check', 'fold'].includes(lastAction.type))
      ? `<div class="poker-bet-chip ${esc(lastAction.type)}"><span>Ⓥ</span><b>${esc(lastAction.label)}${lastAction.amount > 0 ? ` ${Number(lastAction.amount).toLocaleString('vi-VN')}` : ''}</b></div>`
      : '';

  return `<div class="poker-seat s${visualSeat} ${me ? 'me' : ''} ${game?.turnUid === uid ? 'turn' : ''} ${resultClass}">
    ${kickBtn}
    ${reaction}
    ${actionChip}
    <div class="poker-player-head">
      <div class="poker-avatar-wrap">
        ${avatarHtml(p)}
        ${badge}${hostBadge}
      </div>
      <span>
        <strong>${esc(p.name)}</strong>
          <small>🪙 ${gp ? `${visibleStack.toLocaleString('vi-VN')} VisCoin` : p.ready ? 'Sẵn sàng' : 'Chưa sẵn sàng'}</small>
      </span>
    </div>
    <div class="poker-seat-cards">${cardElements}</div>
    ${handHintBadge}
    ${visibleHand && !handHintBadge ? `<div class="poker-hand-name ${showdownResult?.winner ? 'winner' : ''}">🃏 Bài hiện tại: ${esc(visibleHand)}</div>` : ''}
    ${adviceHtml}
    <div class="poker-seat-state ${stateClass}">${stateText}${gp?.roundBet ? ` · Cược ${gp.roundBet}` : ''}</div>
    ${readyControl}
  </div>`;
}

function renderTable(table) {
  currentTable = table;
  if (!table) return;
  const version = ++renderVersion;
  scheduleRunoutRenders(table);
  if (table.status === 'finished' && !table.game?.settlementComplete)
    processSettlement(table).catch((error) => toast(error.message));
  actorId().then((playerId) => {
    const root = document.getElementById('gamesRoot');
    if (!root || activeTableId !== table.id || version !== renderVersion) return;
    const previousInput = document.getElementById('pokerChatInput');
    const restoreChatFocus = document.activeElement === previousInput;
    if (previousInput) chatDraft = previousInput.value;
    const me = table.players?.[playerId],
      gp = table.game?.players?.[playerId],
      myTurn = table.status === 'playing' && table.game?.turnUid === playerId;
    const myActualSeat = me && !me.spectating ? Number(me.seat) || 0 : 0;
    const viewerCanSeeFinished = true;
    const diff = Math.max(
      0,
      (table.game?.currentBet || 0) - (gp?.roundBet || 0)
    );
    const maxRaise = Math.max(0, (Number(gp?.stack) || 0) - diff);
    const bigBlind = tableLimits(table).bigBlind;
    const minRaise = Math.max(1, Math.min(bigBlind, maxRaise || bigBlind));
    const raiseValue = Math.min(
      Math.max(minRaise, Number(raiseDraft) || bigBlind),
      Math.max(minRaise, maxRaise)
    );
    raiseDraft = raiseValue;
    const status =
      table.status === 'waiting'
        ? allReady(table)
          ? 'Tất cả đã sẵn sàng · Chờ chủ phòng bắt đầu'
          : waitingReadyText(table)
        : table.status === 'finished'
          ? allReady(table)
            ? 'Tất cả đã sẵn sàng · Chờ chủ phòng bắt đầu'
            : 'Bấm Sẵn sàng để chơi ván mới'
          : myTurn
            ? '⚡ ĐẾN LƯỢT BẠN'
            : `Đang chờ ${esc(table.players?.[table.game?.turnUid]?.name || 'đối thủ')}`;
    const turnRemaining =
      table.status === 'playing'
        ? Math.max(0, Math.ceil((Number(table.game?.deadline) - now()) / 1000))
        : 0;
    const turnProgress = Math.max(
      0,
      Math.min(100, (turnRemaining / (TURN_MS / 1000)) * 100)
    );

    const hasStartCountdown = false;
    const runoutStartedAt = Number(table.game?.runoutStartedAt || 0);
    const runoutElapsed = runoutStartedAt ? now() - runoutStartedAt : Infinity;
    const visibleCommunityCount = !runoutStartedAt
      ? 5
      : runoutElapsed < RUNOUT_FLOP_DELAY
        ? 0
        : runoutElapsed < RUNOUT_FLOP_DELAY + RUNOUT_CARD_DELAY
          ? 3
          : runoutElapsed < RUNOUT_FLOP_DELAY + RUNOUT_CARD_DELAY * 2
            ? 4
            : 5;
    const runoutRevealDone = !runoutStartedAt || runoutElapsed >= RUNOUT_SHOWDOWN_DELAY;
    const communityCards = (
      viewerCanSeeFinished
        ? (table.game?.community || []).slice(0, visibleCommunityCount)
        : []
    )
      .map((c, i) => {
        const cardKey = `${table.game?.handId || 'hand'}_comm_${i}_${c}`;
        const delay = i * 220;
        return cardHtml(c, false, cardKey, delay);
      })
      .join('');
    const showdownEntries = Object.entries(table.game?.showdown || {});
    const winners = showdownEntries.filter(([, result]) => result?.winner);
    const myShowdownResult = table.game?.showdown?.[playerId];
    const resultTitle = myShowdownResult?.winner
      ? '🏆 BẠN CHIẾN THẮNG!'
      : myShowdownResult
        ? '🏁 KẾT QUẢ VÁN ĐẤU'
        : '🏆 KẾT QUẢ BÀN';

    const victoryOverlayHtml =
      table.status === 'finished' && viewerCanSeeFinished && runoutRevealDone && winners.length
        ? `
      <div class="poker-victory-overlay">
        <div class="poker-victory-title">${resultTitle}</div>
        ${myShowdownResult ? `<div class="poker-personal-result ${myShowdownResult.winner ? 'winner' : 'loser'}">${myShowdownResult.winner ? `Bạn nhận ${Number(myShowdownResult.payout) || 0} VisCoin · ${esc(myShowdownResult.hand)}` : `${esc(myShowdownResult.hand)} · ${Number(myShowdownResult.net) >= 0 ? '+' : ''}${Number(myShowdownResult.net) || 0} VisCoin`}</div>` : ''}
        <div class="poker-victory-detail">${winners.map(([, r]) => `<strong>${esc(r.name)}</strong> nhận +${Number(r.payout) || 0} VisCoin<br>(${esc(r.hand)})`).join('<br>')}</div>
      </div>`
        : '';

    const showdownHtml =
      table.status === 'finished' &&
      viewerCanSeeFinished &&
      runoutRevealDone &&
      showdownEntries.length
        ? `
      <div class="poker-showdown-panel">
        <div class="poker-showdown-title">🏆 KẾT QUẢ VÁN ĐẤU</div>
        <div class="poker-showdown-winners">${
          winners
            .map(
              ([, result]) =>
                `<strong>${esc(result.name)} thắng với ${esc(result.hand)} · Nhận ${Number(result.payout) || 0} VisCoin</strong>`
            )
            .join('') || '<strong>Ván đấu đã kết thúc</strong>'
        }</div>
        <div class="poker-showdown-list">${showdownEntries
          .map(
            ([, result]) =>
              `<span class="${result.winner ? 'winner' : ''}">${esc(result.name)}: ${esc(result.hand)} · ${Number(result.net) >= 0 ? '+' : ''}${Number(result.net) || 0}</span>`
          )
          .join('')}</div>
        <small id="pokerNextHandHint">Kết quả được giữ lại · ${allReady(table) ? 'Chờ chủ phòng bắt đầu' : waitingReadyText(table)}</small>
      </div>`
        : '';

    const actionsHtml = !me
      ? ''
      : myTurn
        ? `<div class="poker-actions-console ${raisePanelOpen ? 'raise-open' : ''}">
          <div class="poker-main-btn-row">
            <button class="poker-btn-fold" ${actionBusy ? 'disabled' : ''} onclick="PokerGame.act('fold')">BỎ BÀI</button>
            ${diff === 0 ? `<button class="poker-btn-check" ${actionBusy ? 'disabled' : ''} onclick="PokerGame.act('check')">QUA</button>` : `<button class="poker-btn-check" ${actionBusy ? 'disabled' : ''} onclick="PokerGame.act('call')">THEO ${diff}</button>`}
            ${maxRaise > 0 ? `<button class="poker-btn-raise" ${actionBusy ? 'disabled' : ''} onclick="PokerGame.toggleRaise()">TỐ</button>` : ''}
            <button class="poker-btn-allin" ${actionBusy ? 'disabled' : ''} onclick="PokerGame.act('allin')" title="Đặt toàn bộ số xu còn lại">TẤT TAY ${Number(gp?.stack || 0).toLocaleString('vi-VN')} 🔥</button>
          </div>
          ${
            maxRaise > 0 && raisePanelOpen
              ? `<div class="poker-raise-control">
            <label for="pokerRaiseRange">MỨC TỐ <output id="pokerRaiseOutput">+${raiseValue} VisCoin</output></label>
            <div class="poker-raise-fields">
              <input id="pokerRaiseRange" type="range" min="${minRaise}" max="${maxRaise}" step="1" value="${raiseValue}" oninput="PokerGame.setRaise(this.value)">
              <input id="pokerRaiseInput" type="number" inputmode="numeric" min="${minRaise}" max="${maxRaise}" step="1" value="${raiseValue}" onchange="PokerGame.setRaise(this.value)" onkeydown="if(event.key==='Enter'){event.preventDefault();PokerGame.raiseCustom()}">
              <button id="pokerRaiseSubmit" class="poker-raise-confirm" ${actionBusy ? 'disabled' : ''} onclick="PokerGame.raiseCustom()">XÁC NHẬN TỐ +${raiseValue}</button>
            </div>
          </div>`
              : ''
          }
        </div>`
        : '';
    const tableIsFull = activePlayers(table).length >= MAX_PLAYERS;
    const spectatorHtml = !me || me.spectating
      ? `<div class="poker-spectator-banner">👁 ĐANG XEM BÀN${!me ? ` · <button type="button" ${tableIsFull ? 'disabled' : ''} onclick="PokerGame.join('${esc(table.id)}')">${tableIsFull ? 'BÀN ĐÃ ĐỦ' : 'THAM GIA CHƠI'}</button>` : ''}</div>`
      : '';
    const hostStartHtml =
      table.hostUid === playerId &&
      !me?.spectating &&
      table.status !== 'playing'
        ? `<button class="poker-host-start" type="button" ${allReady(table) && (table.status !== 'finished' || table.game?.settlementComplete) ? '' : 'disabled'} onclick="PokerGame.start()">▶ BẮT ĐẦU VÁN</button>`
        : '';

    const isEliteTable = table.id === ELITE_TABLE_ID;
    root.innerHTML = `<div class="poker-screen ${isEliteTable ? 'poker-elite' : ''} ${table.status === 'finished' ? 'is-finished' : ''}">
      <div class="poker-toolbar">
        <h2>${isEliteTable ? '<span class="poker-elite-crown">👑</span>' : '♠'} ${esc(table.name)} · ${isEliteTable ? 'VIP CASINO' : 'Tố Hay Bỏ'}</h2>
        <div class="poker-toolbar-actions">
          ${hostStartHtml}
          <button onclick="PokerGame.toggleChat()">💬 Chat <span class="poker-unread" ${unread ? '' : 'hidden'}>${unread}</span></button>
          <button onclick="PokerGame.copyTable()">📋 Chép mã</button>
          <button class="danger" onclick="PokerGame.leave()">🚪 Rời bàn</button>
        </div>
      </div>
      <div class="poker-stage">
        <div class="poker-felt ${table.status === 'finished' ? 'is-finished' : ''}">
          ${dealerHtml(table, myTurn)}
          <div class="poker-community-container">
            <div class="poker-center-status ${table.status === 'finished' ? 'is-finished' : ''} ${hasStartCountdown ? 'has-countdown' : ''}" id="pokerCenterStatus">${status}</div>
            ${
              table.status === 'playing'
                ? `<div class="poker-turn-timer ${turnRemaining <= 5 ? 'urgent' : ''}" id="pokerTurnTimer">
              <span>⏱ <b id="pokerTurnSeconds">${turnRemaining}</b>s</span>
              <i><em id="pokerTurnProgress" style="width:${turnProgress}%"></em></i>
            </div>`
                : ''
            }
            <div class="poker-community">${communityCards}</div>
            <div class="poker-pot-badge">Ⓥ QUỸ CƯỢC: ${Number(table.game?.pot || 0).toLocaleString('vi-VN')} VISCOIN</div>
          </div>
          ${[1, 2, 3, 4, 5, 6].map((s) => seatHtml(table, s, playerId, myActualSeat, viewerCanSeeFinished && runoutRevealDone)).join('')}
          ${actionsHtml}
          ${spectatorHtml}
        </div>
        ${showdownHtml}
        ${victoryOverlayHtml}
      </div>
    </div>
    <button class="poker-floating-chat" onclick="PokerGame.toggleChat()">💬 Chat <span class="poker-unread" ${unread ? '' : 'hidden'}>${unread}</span></button>
    ${chatPanelHtml()}`;

    setTopOffset();
    syncPokerTableLayout();
    syncPokerDealOffsets();
    if (restoreChatFocus) {
      const input = document.getElementById('pokerChatInput');
      input?.focus();
      input?.setSelectionRange(input.value.length, input.value.length);
    }
  });
}

function schedulePokerRender(table, immediate = false) {
  if (!table) return;
  const nextTurnKey = table.status === 'playing'
    ? `${table.game?.handId || ''}:${table.game?.turnUid || ''}:${Number(table.game?.deadline || 0)}`
    : '';
  if (nextTurnKey !== observedTurnKey) {
    observedTurnKey = nextTurnKey;
    observedTurnAt = now();
    localTurnDeadline = nextTurnKey
      ? Math.max(Number(table.game?.deadline || 0), observedTurnAt + TURN_MS)
      : 0;
  }
  currentTable = table;
  pendingRenderTable = table;
  clearTimeout(renderTimer);
  renderTimer = setTimeout(() => {
    renderTimer = null;
    const latest = pendingRenderTable;
    pendingRenderTable = null;
    if (latest && activeTableId === latest.id) renderTable(latest);
  }, immediate ? 0 : 80);
}

function clearRunoutRenderTimers() {
  runoutRenderTimers.forEach(clearTimeout);
  runoutRenderTimers = [];
}

function scheduleRunoutRenders(table) {
  const startedAt = Number(table?.game?.runoutStartedAt || 0);
  const key = startedAt ? `${table.game?.handId || ''}:${startedAt}` : '';
  if (key === runoutRenderKey) return;
  runoutRenderKey = key;
  clearRunoutRenderTimers();
  if (!startedAt) return;
  const elapsed = now() - startedAt;
  [RUNOUT_FLOP_DELAY, RUNOUT_FLOP_DELAY + RUNOUT_CARD_DELAY, RUNOUT_FLOP_DELAY + RUNOUT_CARD_DELAY * 2, RUNOUT_SHOWDOWN_DELAY]
    .filter((point) => point > elapsed)
    .forEach((point) => {
      runoutRenderTimers.push(setTimeout(() => {
        if (currentTable?.game?.runoutStartedAt === startedAt)
          schedulePokerRender(currentTable, true);
      }, point - elapsed + 30));
    });
}
async function processSettlement(table) {
  const handId = table?.game?.handId;
  if (!handId || settlingHands.has(handId) || table.game?.settlementComplete)
    return;
  const settlementOwner = [table.hostUid, ...Object.keys(table.game?.players || {}).sort()]
    .find((uid) => uid && table.players?.[uid] && !table.players[uid].leftAt && table.players[uid].online !== false);
  if (settlementOwner && (await actorId()) !== settlementOwner) return;
  const runoutStartedAt = Number(table.game?.runoutStartedAt || 0);
  const settlementUnlockAt = runoutStartedAt
    ? runoutStartedAt + RUNOUT_SHOWDOWN_DELAY + 150
    : 0;
  const waitMs = settlementUnlockAt - now();
  if (waitMs > 0) {
    if (!deferredSettlementTimers.has(handId)) {
      const timeoutId = setTimeout(async () => {
        deferredSettlementTimers.delete(handId);
        try {
          const latest = await get(ref(gameDb, `pokerTables/${table.id}`));
          if (latest.exists()) await processSettlement({ id: table.id, ...latest.val() });
        } catch (error) {
          console.warn('deferred poker settlement failed:', error);
        }
      }, waitMs);
      deferredSettlementTimers.set(handId, timeoutId);
    }
    return;
  }
  const pendingTimer = deferredSettlementTimers.get(handId);
  if (pendingTimer) clearTimeout(pendingTimer);
  deferredSettlementTimers.delete(handId);
  const safeHandKey =
    String(handId)
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_+|_+$/g, '') || `hand_${now()}`;
  settlingHands.add(handId);
  try {
    // Thanh toán toàn bộ người chơi trong một transaction duy nhất. Marker
    // pokerSettlements khiến thao tác an toàn khi nhiều máy cùng xử lý hoặc
    // một máy thoát/reload giữa chừng.
    const legacySettlement = await get(ref(gameDb, `coinSystem/pokerSettlements/${safeHandKey}`));
    const settledWallets = {};
    await Promise.all(Object.entries(table.game.players || {}).map(async ([uid, gp]) => {
      const accountId = String(gp.accountId || uid);
      const key = safeKey(accountId);
      const walletRef = ref(gameDb, `coinSystem/wallets/${key}`);
      if (legacySettlement.exists()) {
        settledWallets[key] = (await get(walletRef)).val() || {};
        return;
      }
      const result = await runTransaction(walletRef, (wallet) => {
        const isUnlimited = accountId === 'admin' || accountId === 'acc_admin';
        wallet ||= {
          accountId,
          name: gp.name || 'KTV',
          unlimited: isUnlimited,
          balance: isUnlimited ? 999999 : 0,
          pokerSettlements: {},
          createdAt: now(),
        };
        const delta = (Number(gp.stack) || 0) - (Number(gp.startStack) || 0);
        wallet.pokerSettlements ||= {};
        if (!wallet.pokerSettlements[safeHandKey]) {
          if (!wallet.unlimited)
            wallet.balance = Math.max(0, (Number(wallet.balance) || 0) + delta);
          wallet.pokerSettlements[safeHandKey] = { delta, settledAt: now() };
        }
        trimPokerSettlements(wallet);
        wallet.updatedAt = now();
        return wallet;
      });
      if (!result.committed) throw new Error(`Không thể thanh toán ví của ${gp.name || 'người chơi'}.`);
      settledWallets[key] = result.snapshot.val() || {};
    }));
    const coinUpdates = {}, settledAt = now(), deltas = {};
    const playerUpdates = {};
    const limits = tableLimits(table);
    for (const [uid, gp] of Object.entries(table.game.players || {})) {
      const accountId = gp.accountId || uid,
        key = safeKey(accountId),
        settledWallet =
          settledWallets[key] ||
          Object.values(settledWallets).find(
            (item) => String(item?.accountId || '') === String(accountId)
          ) ||
          {};
      const delta = Number(settledWallet.pokerSettlements?.[safeHandKey]?.delta ?? ((Number(gp.stack) || 0) - (Number(gp.startStack) || 0)));
      deltas[uid] = delta;
      coinUpdates[`transactions/poker_${safeHandKey}_${key}`] = { id: `poker_${safeHandKey}_${key}`, accountId, name: gp.name || 'KTV', gameType: 'poker', type: delta > 0 ? 'poker_win' : delta < 0 ? 'poker_loss' : 'poker_draw', delta: settledWallet.unlimited ? 0 : delta, balanceAfter: settledWallet.unlimited ? null : settledWallet.balance, createdAt: settledAt };
      const remainingBalance = settledWallet.unlimited
        ? limits.maxBuyIn
        : Math.max(0, Number(settledWallet.balance) || 0);
      const busted = (Number(gp.stack) || 0) <= 0;
      const refill = busted
        ? Math.min(limits.maxBuyIn, remainingBalance)
        : Number(gp.stack) || 0;
      playerUpdates[`players/${uid}/walletBalance`] = remainingBalance;
      playerUpdates[`players/${uid}/lastStack`] = refill;
      // Luôn reset ready=false sau mỗi ván: bắt mọi người phải bấm "Sẵn sàng"
      // lại từ đầu, tránh trường hợp 1 người còn ready=true từ ván trước bị
      // tính là "đã sẵn sàng" mà không cần xác nhận, khiến ván mới tự đếm
      // ngược khi chưa đủ tất cả mọi người trong bàn chủ động bấm nút.
      playerUpdates[`players/${uid}/ready`] = false;
      if (busted && refill < limits.minBuyIn) {
        playerUpdates[`players/${uid}/sittingOut`] = true;
        playerUpdates[`players/${uid}/spectating`] = true;
      } else {
        // Đồng thời sửa các bàn cũ đã bị đánh dấu ngồi ngoài sau ván trước.
        playerUpdates[`players/${uid}/sittingOut`] = false;
        playerUpdates[`players/${uid}/spectating`] = false;
      }
    }
    coinUpdates[`pokerSettlements/${safeHandKey}`] = { handId, tableId: table.id, deltas, settledAt, createdAt: settledAt };
    await update(ref(gameDb, 'coinSystem'), coinUpdates);
    const hostStillPlaying =
      table.hostUid &&
      Number(table.game.players?.[table.hostUid]?.stack || 0) > 0 &&
      !table.players?.[table.hostUid]?.leftAt;
    if (!hostStillPlaying) {
      const nextHost = Object.entries(table.players || {})
        .filter(
          ([uid, player]) =>
            !player.leftAt && Number(table.game.players?.[uid]?.stack || 0) > 0
        )
        .sort((a, b) => Number(a[1].joinedAt || 0) - Number(b[1].joinedAt || 0))[0]?.[0];
      playerUpdates.hostUid = nextHost || '';
    }
    playerUpdates['game/settlementComplete'] = true;
    playerUpdates['game/settledAt'] = now();
    await update(ref(gameDb, `pokerTables/${table.id}`), playerUpdates);
  } finally {
    settlingHands.delete(handId);
  }
}
function chatRowsHtml() {
  return (
    chatMessages
      .map(
        (m) =>
          `<div class="poker-chat-message"><b>${esc(m.name)}</b>${esc(m.text)}</div>`
      )
      .join('') || `<div class="poker-empty">Chưa có tin nhắn.</div>`
  );
}
function chatPanelHtml() {
  const reactions = [
    '😂',
    '😆',
    '😎',
    '😮',
    '😭',
    '😡',
    '🥳',
    '🤔',
    '👏',
    '👍',
    '👎',
    '🔥',
    '❤️',
    '💯',
    '😴',
    '🤡',
  ];
  return `<aside class="poker-chat-panel ${chatOpen ? 'open' : ''}" id="pokerChatPanel"><div class="poker-chat-head"><span>Chat ${esc(currentTable?.name || '')}</span><button onclick="PokerGame.toggleChat()">×</button></div><div class="poker-chat-list" id="pokerChatList">${chatRowsHtml()}</div><div class="poker-chat-reactions"><span>Thả cảm xúc</span><div>${reactions.map((emoji) => `<button type="button" title="${emoji}" onclick="PokerGame.react('${emoji}')">${emoji}</button>`).join('')}</div></div><form class="poker-chat-form" onsubmit="PokerGame.sendChat(event)"><input id="pokerChatInput" maxlength="160" value="${esc(chatDraft)}" placeholder="Nhập tin nhắn…"><button>Gửi</button></form></aside>`;
}
function startChat() {
  chatStop?.();
  chatInitialized = false;
  cleanupPokerChat(activeTableId).catch(() => {});
  const q = query(
    ref(gameDb, `pokerChats/${activeTableId}`),
    orderByChild('createdAt'),
    limitToLast(80)
  );
  chatStop = onValue(q, (snap) => {
    chatMessages = Object.values(snap.val() || {}).sort(
      (a, b) => a.createdAt - b.createdAt
    );
    if (chatInitialized && !chatOpen) unread++;
    chatInitialized = true;
    const list = document.getElementById('pokerChatList');
    if (list) {
      list.innerHTML = chatRowsHtml();
      list.scrollTop = list.scrollHeight;
    }
    updateUnreadBadges();
  });
}
function updateUnreadBadges() {
  document.querySelectorAll('.poker-unread').forEach((badge) => {
    badge.textContent = String(unread);
    badge.hidden = !unread;
  });
}
async function sendChat(event) {
  event.preventDefault();
  const input = document.getElementById('pokerChatInput'),
    text = String(input?.value || '')
      .trim()
      .slice(0, 160);
  if (!text) return;
  const playerId = await actorId(),
    key = `${now()}_${playerId.slice(0, 12)}`;
  await set(ref(gameDb, `pokerChats/${activeTableId}/${key}`), {
    uid: playerId,
    name: profile().name || 'KTV',
    text,
    createdAt: now(),
  });
  chatDraft = '';
  input.value = '';
  cleanupPokerChat(activeTableId).catch(() => {});
}
async function cleanupPokerChat(tableId) {
  if (!tableId) return;
  const cutoff = now() - 5 * 60 * 1000;
  const oldChat = query(
    ref(gameDb, `pokerChats/${tableId}`),
    orderByChild('createdAt'),
    endAt(cutoff)
  );
  const snap = await get(oldChat);
  const updates = {};
  Object.keys(snap.val() || {}).forEach((key) => {
    updates[key] = null;
  });
  if (Object.keys(updates).length)
    await update(ref(gameDb, `pokerChats/${tableId}`), updates);
}
function setTopOffset() {
  requestAnimationFrame(() => {
    const screen = document.querySelector('.poker-screen'),
      header = document.querySelector('header'),
      nav = document.querySelector('nav');
    if (screen)
      screen.style.setProperty(
        '--poker-top',
        `${(header?.offsetHeight || 0) + (nav?.offsetHeight || 0)}px`
      );
  });
}
function syncPokerTableLayout() {
  requestAnimationFrame(() => {
    const stage = document.querySelector('.poker-stage'),
      felt = document.querySelector('.poker-felt');
    if (!stage || !felt) return;
    const availableWidth = Math.max(280, stage.clientWidth - 8);
    const mobile = window.matchMedia('(max-width: 850px)').matches;
    if (mobile) {
      felt.style.setProperty('--poker-fit-scale', '1');
      felt.style.transform = 'none';
      felt.style.transformOrigin = 'top left';
      stage.style.removeProperty('height');
      stage.style.removeProperty('min-height');
      return;
    }
    const baseWidth = mobile ? 660 : 1180;
    const baseHeight = mobile ? 450 : 560;
    const scale = Math.min(mobile ? 0.85 : 1, availableWidth / baseWidth);
    const safeScale = Math.max(0.28, scale);
    felt.style.setProperty('--poker-fit-scale', String(safeScale));
    felt.style.transform = `scale(${safeScale})`;
    felt.style.transformOrigin = 'top center';
    stage.style.height = 'auto';
    stage.style.minHeight = `${Math.ceil(baseHeight * safeScale) + 12}px`;
  });
}
function syncPokerDealOffsets() {
  requestAnimationFrame(() => {
    const shoe = document.getElementById('pokerCardShoe');
    if (!shoe) return;
    const from = shoe.getBoundingClientRect();
    const felt = document.querySelector('.poker-felt');
    const scale = Math.max(
      0.01,
      Number(getComputedStyle(felt).getPropertyValue('--poker-fit-scale')) || 1
    );
    document.querySelectorAll('.poker-card.deal-anim').forEach((card) => {
      const to = card.getBoundingClientRect();
      card.style.setProperty(
        '--deal-from-x',
        `${(from.left + from.width / 2 - (to.left + to.width / 2)) / scale}px`
      );
      card.style.setProperty(
        '--deal-from-y',
        `${(from.top + from.height / 2 - (to.top + to.height / 2)) / scale}px`
      );
    });
  });
}
window.addEventListener('resize', () => {
  if (activeTableId) syncPokerTableLayout();
});
function openTable(id) {
  const btn = document.getElementById('tabGames');
  const alreadyOnGames = document
    .getElementById('tGames')
    ?.classList.contains('active');
  if (btn && !alreadyOnGames && typeof window.switchTab === 'function') {
    window.switchTab('tGames', btn);
  }
  stops.forEach((stop) => stop());
  stops = [];
  activeTableId = id;
  document.body.classList.remove('poker-game-active');
  window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  document.documentElement.scrollTop = 0;
  document.body.scrollTop = 0;
  document.body.classList.add('poker-game-active');
  window.suspendOnlineGameLobby?.();
  stops.push(listenTable(id, schedulePokerRender));
  startChat();
  clearInterval(timer);
  timer = setInterval(() => {
    refreshPokerCountdown();
    if (
      currentTable?.status === 'playing' &&
      Math.max(Number(currentTable.game?.deadline || 0), localTurnDeadline) <= now() &&
      now() - observedTurnAt >= TURN_MS
    )
      timeoutTurn();
  }, 1000);
}
function refreshPokerCountdown() {
  const status = document.getElementById('pokerCenterStatus'),
    table = currentTable;
  if (!status || !table) return;
  if (table.status === 'waiting') {
    status.textContent = allReady(table)
      ? 'Tất cả đã sẵn sàng · Chờ chủ phòng bắt đầu'
      : waitingReadyText(table);
  } else if (table.status === 'finished') {
    status.textContent = allReady(table)
      ? 'Tất cả đã sẵn sàng · Chờ chủ phòng bắt đầu'
      : 'Bấm Sẵn sàng để chơi ván mới';
    const hint = document.getElementById('pokerNextHandHint');
    if (hint)
      hint.textContent = `Kết quả được giữ lại · ${allReady(table) ? 'Chờ chủ phòng bắt đầu' : waitingReadyText(table)}`;
  } else if (table.status === 'playing') {
    const effectiveDeadline = observedTurnKey
      ? Math.max(Number(table.game?.deadline || 0), localTurnDeadline)
      : Number(table.game?.deadline || 0);
    const seconds = Math.max(
      0,
      Math.ceil((effectiveDeadline - now()) / 1000)
    );
    const timerEl = document.getElementById('pokerTurnTimer');
    const secondsEl = document.getElementById('pokerTurnSeconds');
    const progressEl = document.getElementById('pokerTurnProgress');
    if (secondsEl) secondsEl.textContent = String(seconds);
    if (progressEl)
      progressEl.style.width = `${Math.max(0, Math.min(100, (seconds / (TURN_MS / 1000)) * 100))}%`;
    timerEl?.classList.toggle('urgent', seconds <= 5);
  }
}
async function timeoutTurn() {
  const playerId = await actorId();
  if (currentTable?.game?.turnUid !== playerId) return;
  act(
    (currentTable.game.currentBet || 0) >
      (currentTable.game.players[playerId]?.roundBet || 0)
      ? 'fold'
      : 'check'
  );
}
function closeTable() {
  const wasActive = !!activeTableId;
  stops.forEach((stop) => stop());
  stops = [];
  chatStop?.();
  chatStop = null;
  clearInterval(timer);
  clearTimeout(renderTimer);
  renderTimer = null;
  pendingRenderTable = null;
  clearRunoutRenderTimers();
  runoutRenderKey = '';
  observedTurnKey = '';
  observedTurnAt = 0;
  localTurnDeadline = 0;
  timer = null;
  activeTableId = '';
  currentTable = null;
  chatDraft = '';
  chatMessages = [];
  document.body.classList.remove('poker-game-active');
  if (wasActive) window.returnToOnlineGameLobby?.();
}
async function mountLobby() {
  const mount = document.getElementById('pokerLobbyMount');
  if (!mount) return;
  try {
    await ensureTables();
  } catch (error) {
    mount.innerHTML = `<article class="poker-lobby-card"><div class="poker-lobby-title"><div class="poker-logo"><span>TỐ</span></div><div><h3>Tố Hay Bỏ</h3><p>Chưa thể khởi tạo hai bàn Poker.</p></div></div><div class="poker-table-preview"><div><strong>⚠️ Firebase từ chối quyền tạo bàn</strong><small>Hãy cập nhật lại file firebase-game-rules.json vào Realtime Database → Rules rồi bấm Publish.</small></div><button type="button" onclick="openGamesTab()">THỬ LẠI</button></div></article>`;
    throw error;
  }
  const render = async () => {
    const snaps = await Promise.all(
      TABLE_IDS.map((id) => get(ref(gameDb, `pokerTables/${id}`)))
    );
    const can = window.canPlayGameType?.('poker') !== false;
    if (!can) {
      mount.innerHTML = '';
      return;
    }
    mount.innerHTML = `<article class="poker-lobby-card"><div class="poker-lobby-title"><div class="poker-logo"><span>TỐ</span></div><div><h3>Tố Hay Bỏ</h3><p>2 bàn thường 100–1.000 VisCoin · 1 bàn Thượng Lưu 1.000–10.000 VisCoin · tối đa 6 KTV/bàn.</p></div></div><div class="poker-fixed-tables">${snaps
      .map((snap, i) => {
        const t = snap.val() || tableTemplate(TABLE_IDS[i], i),
          count = activePlayers(t).length;
        const limits = tableLimits(t);
        return `<div class="poker-table-preview ${t.id === ELITE_TABLE_ID ? 'elite' : ''}"><div><strong>${t.id === ELITE_TABLE_ID ? '👑' : '♠'} ${esc(t.name)}</strong><small>${count}/6 người · Mù ${limits.smallBlind}/${limits.bigBlind} · Vào ${limits.minBuyIn.toLocaleString('vi-VN')}–${limits.maxBuyIn.toLocaleString('vi-VN')} · ${t.status === 'playing' ? 'Đang chơi' : 'Đang chờ'}</small></div><div class="poker-lobby-actions"><button type="button" class="poker-watch-btn" onclick="PokerGame.watch('${TABLE_IDS[i]}')">👁 XEM</button><button ${count >= 6 ? 'disabled' : ''} onclick="PokerGame.join('${TABLE_IDS[i]}')">${count >= 6 ? 'ĐÃ ĐỦ' : 'VÀO BÀN'}</button></div></div>`;
      })
      .join('')}</div></article>`;
  };
  await render();
  // Sảnh chỉ cần số người/trạng thái tổng quát. Không nghe realtime toàn bộ
  // deck, bài và lịch sử hành động của cả hai bàn vì mỗi nước đi sẽ làm mọi
  // người ngoài sảnh tải lại toàn bộ bàn.
  const lobbyRefresh = setInterval(() => {
    if (document.visibilityState === 'visible') render().catch(() => {});
  }, 5 * 60 * 1000);
  stops.push(() => clearInterval(lobbyRefresh));
}
window.PokerGame = {
  mountLobby,
  join: (id) => joinTable(id).catch((e) => toast(e.message)),
  watch: (id) => watchTable(id).catch((e) => toast(e.message)),
  start: () => startHand(activeTableId).catch((e) => toast(e.message)),
  ready: () => setReady(true),
  pause: () => setReady(false),
  act: (type, amount) => act(type, amount).catch((e) => toast(e.message)),
  leave: () => leave().catch((e) => toast(e.message)),
  close: closeTable,
  kickPlayer: (targetUid) =>
    kickPlayer(targetUid).catch((e) => toast(e.message)),
  toggleChat() {
    chatOpen = !chatOpen;
    unread = 0;
    updateUnreadBadges();
    const panel = document.getElementById('pokerChatPanel');
    if (panel) panel.classList.toggle('open', chatOpen);
    if (chatOpen) document.getElementById('pokerChatInput')?.focus();
  },
  toggleReactions() {
    document.getElementById('pokerReactionPicker')?.classList.toggle('open');
  },
  setRaise: (value) => syncRaiseControl(value),
  toggleRaise() {
    raisePanelOpen = !raisePanelOpen;
    if (currentTable) renderTable(currentTable);
  },
  raiseCustom: () => submitRaise().catch((e) => toast(e.message)),
  react: (emoji) => sendReaction(emoji).catch((e) => toast(e.message)),
  sendChat,
  copyTable() {
    navigator.clipboard?.writeText(activeTableId);
    toast('Đã chép mã bàn.', 'success');
  },
};
