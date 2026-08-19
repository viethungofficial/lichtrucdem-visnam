export const SUITS = ['S', 'C', 'D', 'H'];
export const RANKS = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];

export function createDeck() {
  return RANKS.flatMap((rank) => SUITS.map((suit) => `${rank}${suit}`));
}

export function shuffleDeck(deck, random = Math.random) {
  const next = [...deck];
  for (let index = next.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [next[index], next[swapIndex]] = [next[swapIndex], next[index]];
  }
  return next;
}

export function parseCard(card) {
  const match = /^(3|4|5|6|7|8|9|10|11|12|13|14|15)(S|C|D|H)$/.exec(String(card));
  if (!match) throw new Error(`Lá bài không hợp lệ: ${card}`);
  return { id: card, rank: Number(match[1]), suit: match[2], suitValue: SUITS.indexOf(match[2]) };
}

export function cardValue(card) {
  const parsed = typeof card === 'string' ? parseCard(card) : card;
  return parsed.rank * 4 + parsed.suitValue;
}

export function sortCards(cards) {
  return [...cards].sort((left, right) => cardValue(left) - cardValue(right));
}

function rankGroups(cards) {
  const groups = new Map();
  cards.map(parseCard).forEach((card) => {
    if (!groups.has(card.rank)) groups.set(card.rank, []);
    groups.get(card.rank).push(card);
  });
  return [...groups.entries()].sort((a, b) => a[0] - b[0]);
}

function consecutive(values) {
  return values.every((value, index) => index === 0 || value === values[index - 1] + 1);
}

export function classifyPlay(input) {
  const cards = sortCards(input || []);
  if (!cards.length || new Set(cards).size !== cards.length) return null;
  let parsed;
  try { parsed = cards.map(parseCard); } catch { return null; }
  const groups = rankGroups(cards);
  const ranks = groups.map(([rank]) => rank);
  const highest = parsed.reduce((best, card) => cardValue(card) > cardValue(best) ? card : best);
  const result = { cards, length: cards.length, highestRank: highest.rank, highestSuit: highest.suitValue };
  if (cards.length === 1) return { ...result, type: 'single' };
  if (groups.length === 1 && cards.length === 2) return { ...result, type: 'pair' };
  if (groups.length === 1 && cards.length === 3) return { ...result, type: 'triple' };
  if (groups.length === 1 && cards.length === 4) return { ...result, type: 'fourKind' };
  if (cards.length >= 3 && groups.length === cards.length && !ranks.includes(15) && consecutive(ranks)) {
    return { ...result, type: 'straight', highestRank: ranks.at(-1), highestSuit: Math.max(...groups.at(-1)[1].map((card) => card.suitValue)) };
  }
  if ((cards.length === 6 || cards.length === 8) && groups.every(([, group]) => group.length === 2) && consecutive(ranks) && !ranks.includes(15)) {
    return { ...result, type: cards.length === 6 ? 'threePairs' : 'fourPairs', highestRank: ranks.at(-1), highestSuit: Math.max(...groups.at(-1)[1].map((card) => card.suitValue)) };
  }
  return null;
}

const naturalTypes = new Set(['single', 'pair', 'triple', 'straight', 'fourKind', 'threePairs', 'fourPairs']);
const isSingleTwo = (play) => play?.type === 'single' && play.highestRank === 15;
const isPairTwo = (play) => play?.type === 'pair' && play.highestRank === 15;

export function canBeat(candidateInput, previousInput) {
  const candidate = candidateInput?.type ? candidateInput : classifyPlay(candidateInput);
  const previous = previousInput?.type ? previousInput : classifyPlay(previousInput);
  if (!candidate || !previous || !naturalTypes.has(candidate.type)) return false;

  if (candidate.type === previous.type && candidate.length === previous.length) {
    return candidate.highestRank > previous.highestRank ||
      (candidate.highestRank === previous.highestRank && candidate.highestSuit > previous.highestSuit);
  }
  if (candidate.type === 'threePairs' && isSingleTwo(previous)) return true;
  if (candidate.type === 'fourKind' && (isSingleTwo(previous) || isPairTwo(previous) || previous.type === 'threePairs')) return true;
  if (candidate.type === 'fourPairs' && (isSingleTwo(previous) || isPairTwo(previous) || previous.type === 'threePairs' || previous.type === 'fourKind')) return true;
  return false;
}

export function isBombPlay(play) {
  return ['threePairs', 'fourKind', 'fourPairs'].includes(play?.type);
}

function nextPlayer(game, fromUid, predicate = () => true) {
  const index = game.order.indexOf(fromUid);
  for (let offset = 1; offset <= game.order.length; offset += 1) {
    const uid = game.order[(index + offset) % game.order.length];
    if (predicate(uid)) return uid;
  }
  return '';
}

function unfinished(game, uid) {
  return !game.finishers.includes(uid) && (game.hands[uid]?.length || 0) > 0;
}

function resetTrick(game, leadUid) {
  game.currentPlay = null;
  game.passed = {};
  game.turnUid = leadUid;
  game.trickNo += 1;
}

function settleRanks(game) {
  const remaining = game.order.filter((uid) => !game.finishers.includes(uid));
  if (remaining.length === 1) game.finishers.push(remaining[0]);
  if (game.finishers.length === game.order.length) {
    game.status = 'finished';
    game.turnUid = '';
    game.endedAt = Date.now();
  }
}

const rankScale = (count) => count === 4 ? [3, 1, -1, -3] : count === 3 ? [2, 0, -2] : [1, -1];

export function hasDragonStraight(hand) {
  const ranks = new Set((hand || []).map((card) => parseCard(card).rank));
  return Array.from({ length: 12 }, (_, index) => index + 3).every((rank) => ranks.has(rank));
}

function findLowestCard(hands, playerUids) {
  let lowestCard = null;
  let lowestValue = Infinity;
  let lowestUid = playerUids[0];
  for (const uid of playerUids) {
    for (const card of hands[uid] || []) {
      const val = cardValue(card);
      if (val < lowestValue) {
        lowestValue = val;
        lowestCard = card;
        lowestUid = uid;
      }
    }
  }
  return { lowestCard, lowestUid };
}

export function createGame(playerUids, options = {}) {
  if (!Array.isArray(playerUids) || playerUids.length < 2 || playerUids.length > 4) throw new Error('Tiến Lên cần từ 2 đến 4 người.');
  if (new Set(playerUids).size !== playerUids.length) throw new Error('Danh sách người chơi bị trùng.');
  const deck = options.deck ? [...options.deck] : shuffleDeck(createDeck(), options.random);
  const hands = Object.fromEntries(playerUids.map((uid) => [uid, []]));
  for (let round = 0; round < 13; round += 1) {
    playerUids.forEach((uid) => {
      const card = deck.shift();
      if (card) hands[uid].push(card);
    });
  }
  Object.keys(hands).forEach((uid) => { hands[uid] = sortCards(hands[uid]); });
  const firstGame = options.firstGame !== false;
  let firstUid = playerUids[0];
  let requiredFirstCard = null;
  if (firstGame) {
    const threeSpadesOwner = playerUids.find((uid) => hands[uid].includes('3S'));
    if (threeSpadesOwner) {
      firstUid = threeSpadesOwner;
      requiredFirstCard = '3S';
    } else {
      const { lowestCard, lowestUid } = findLowestCard(hands, playerUids);
      firstUid = lowestUid;
      requiredFirstCard = lowestCard;
    }
  } else {
    firstUid = (options.previousWinnerUid && playerUids.includes(options.previousWinnerUid))
      ? options.previousWinnerUid
      : playerUids[0];
  }
  const game = {
    id: options.id || `tl_${Date.now()}`,
    status: 'playing',
    order: [...playerUids],
    hands,
    turnUid: firstUid,
    currentPlay: null,
    passed: {},
    finishers: [],
    playedCount: Object.fromEntries(playerUids.map((uid) => [uid, 0])),
    firstGame,
    requiredFirstCard,
    firstPlayDone: false,
    trickNo: 1,
    actionNo: 0,
    events: [],
    startedAt: Date.now(),
  };
  const dragonUid = playerUids.find((uid) => hasDragonStraight(hands[uid]));
  if (dragonUid) {
    game.status = 'finished';
    game.finishers = [dragonUid, ...playerUids.filter((uid) => uid !== dragonUid)];
    game.turnUid = '';
    game.actionNo = 1;
    game.endedAt = Date.now();
    game.instantWin = { type: 'dragonStraight', uid: dragonUid };
    game.events.push({ no: 1, type: 'instantWin', uid: dragonUid, reason: 'Sảnh rồng 3-A', at: game.endedAt });
  }
  return game;
}

function validateOwnership(hand, cards) {
  const owned = new Set(hand);
  return cards.length && new Set(cards).size === cards.length && cards.every((card) => owned.has(card));
}

export function playCards(gameInput, uid, cardsInput, now = Date.now()) {
  const game = structuredClone(gameInput);
  if (game.status !== 'playing') throw new Error('Ván đấu không còn diễn ra.');
  if (game.turnUid !== uid) throw new Error('Chưa đến lượt của bạn.');
  const cards = sortCards(cardsInput || []);
  const hand = game.hands[uid] || [];
  if (!validateOwnership(hand, cards)) throw new Error('Bạn không sở hữu đầy đủ các lá đã chọn.');
  const play = classifyPlay(cards);
  if (!play) throw new Error('Bộ bài không hợp lệ.');
  if (!game.firstPlayDone && game.firstGame) {
    const req = game.requiredFirstCard || '3S';
    if (!cards.includes(req)) {
      const p = parseCard(req);
      const rName = ({ 11: 'J', 12: 'Q', 13: 'K', 14: 'A', 15: '2' })[p.rank] || String(p.rank);
      const sName = ({ S: 'Bích', C: 'Chuồn', D: 'Rô', H: 'Cơ' })[p.suit] || p.suit;
      throw new Error(`Lượt đầu tiên phải có ${rName} ${sName}.`);
    }
  }
  if (game.currentPlay && !canBeat(play, game.currentPlay)) throw new Error('Bộ bài phải cùng loại mạnh hơn hoặc là bộ chặt hợp lệ.');
  if (cards.length === hand.length && cards.some((card) => parseCard(card).rank === 15)) throw new Error('Không được về bằng Heo.');

  game.hands[uid] = hand.filter((card) => !cards.includes(card));
  game.playedCount[uid] = Number(game.playedCount[uid] || 0) + cards.length;
  game.firstPlayDone = true;
  game.actionNo += 1;
  const previous = game.currentPlay;
  game.currentPlay = { ...play, playerUid: uid, actionNo: game.actionNo };
  game.passed = {};
  let rank = 0;
  if (!game.hands[uid].length) {
    game.finishers.push(uid);
    rank = game.finishers.length;
    if (rank === 1) game.congUids = game.order.filter((candidate) => candidate !== uid && Number(game.playedCount[candidate] || 0) === 0);
  }
  const event = {
    no: game.actionNo,
    type: 'play',
    uid,
    cards,
    playType: play.type,
    chopped: !!previous && (isBombPlay(play) || parseCard(previous.cards?.[0] || '3S').rank === 15),
    previousPlay: previous ? { type: previous.type, cards: previous.cards, highestRank: previous.highestRank, highestSuit: previous.highestSuit, playerUid: previous.playerUid } : null,
    victimUid: previous?.playerUid || '',
    finishedRank: rank,
    at: now,
  };
  if (rank) event.rankDelta = (rankScale(game.order.length)[rank - 1] || 0) * Number(game.stake || 1);
  const chop = chopUnits(event) * Number(game.stake || 1);
  if (chop && event.victimUid) event.coinEffects = { [uid]: chop, [event.victimUid]: -chop };
  game.events.push(event);
  settleRanks(game);
  if (game.status === 'finished') return { game, event };
  game.turnUid = nextPlayer(game, uid, (candidate) => unfinished(game, candidate));
  return { game, event };
}

export function passTurn(gameInput, uid, now = Date.now()) {
  const game = structuredClone(gameInput);
  if (game.status !== 'playing') throw new Error('Ván đấu không còn diễn ra.');
  if (game.turnUid !== uid) throw new Error('Chưa đến lượt của bạn.');
  if (!game.currentPlay) throw new Error('Bạn đang giữ lượt và không thể bỏ qua.');
  game.passed[uid] = true;
  game.actionNo += 1;
  const eligible = game.order.filter((candidate) => unfinished(game, candidate) && candidate !== game.currentPlay.playerUid);
  const allPassed = eligible.every((candidate) => game.passed[candidate]);
  const event = { no: game.actionNo, type: 'pass', uid, at: now, trickReset: allPassed };
  game.events.push(event);
  if (allPassed) {
    const owner = game.currentPlay.playerUid;
    const lead = unfinished(game, owner) ? owner : nextPlayer(game, owner, (candidate) => unfinished(game, candidate));
    resetTrick(game, lead);
  } else {
    game.turnUid = nextPlayer(game, uid, (candidate) => unfinished(game, candidate) && !game.passed[candidate] && candidate !== game.currentPlay.playerUid);
  }
  return { game, event };
}

export function timeoutTurn(gameInput, uid, now = Date.now()) {
  const game = structuredClone(gameInput);
  if (game.status !== 'playing' || game.turnUid !== uid) throw new Error('Lượt này đã được xử lý.');
  if (game.currentPlay) return passTurn(game, uid, now);
  const hand = sortCards(game.hands[uid] || []);
  const required = !game.firstPlayDone && game.firstGame ? (game.requiredFirstCard || '3S') : '';
  // Tìm lá bài nhỏ nhất có thể đánh khi hết giờ:
  // – Ưu tiên lá bài bắt buộc (3 Bích / bài nhỏ nhất) nếu là lượt đầu tiên
  // – Bất kỳ lá không phải Heo, hoặc lá Heo khi tay vẫn còn lá khác
  const playable = (() => {
    if (required && hand.includes(required)) return required;
    return hand.find((card) => parseCard(card).rank !== 15 || hand.length > 1);
  })();
  if (playable) return playCards(game, uid, [playable], now);
  // Người chơi chỉ còn Heo và không thể đánh – chuyển lượt
  game.actionNo += 1;
  const event = { no: game.actionNo, type: 'blocked', uid, reason: 'Chỉ còn Heo, không được về', at: now };
  game.events.push(event);
  game.turnUid = nextPlayer(game, uid, (candidate) => unfinished(game, candidate));
  // Kiểm tra bế tắc: tất cả người còn lại đều chỉ có Heo → kết thúc ván bắt buộc
  const remainingUnfinished = game.order.filter((candidate) => unfinished(game, candidate));
  const allBlocked = remainingUnfinished.every((candidate) => {
    const h = game.hands[candidate] || [];
    return h.length > 0 && h.every((card) => parseCard(card).rank === 15);
  });
  if (allBlocked && remainingUnfinished.length > 0) {
    remainingUnfinished.forEach((candidate) => game.finishers.push(candidate));
    game.status = 'finished';
    game.turnUid = '';
    game.endedAt = Date.now();
  }
  return { game, event };
}

export function publicGame(game, players = {}) {
  const order = Array.isArray(game.order) ? game.order : [];
  return {
    id: game.id,
    status: game.status,
    order,
    turnUid: game.turnUid || '',
    currentPlay: game.currentPlay || null,
    passed: game.passed || {},
    finishers: Array.isArray(game.finishers) ? game.finishers : [],
    handCounts: Object.fromEntries(order.map((uid) => [uid, game.hands?.[uid]?.length || 0])),
    playedCount: game.playedCount || {},
    firstGame: game.firstGame !== false,
    requiredFirstCard: game.requiredFirstCard || null,
    firstPlayDone: game.firstPlayDone === true,
    trickNo: Number(game.trickNo || 1),
    actionNo: Number(game.actionNo || 0),
    turnDeadline: game.turnDeadline || 0,
    lastEvent: Array.isArray(game.events) ? game.events.at(-1) || null : null,
    startedAt: Number(game.startedAt || Date.now()),
    endedAt: game.endedAt || null,
    instantWin: game.instantWin || null,
    playerNames: Object.fromEntries(order.map((uid) => [uid, players[uid]?.name || 'Người chơi'])),
  };
}

export function scoreRanks(game, multiplier = 1) {
  if (game.status !== 'finished') throw new Error('Ván đấu chưa kết thúc.');
  const scale = rankScale(game.order.length);
  return Object.fromEntries(game.finishers.map((uid, index) => [uid, scale[index] * multiplier]));
}

export function calculateScoreBreakdown(game, multiplier = 1) {
  if (game.status !== 'finished') throw new Error('Ván đấu chưa kết thúc.');
  const rows = [];
  const scale = rankScale(game.order.length);
  game.finishers.forEach((uid, index) => rows.push({ type: 'rank', uid, delta: scale[index] * multiplier, label: `Hạng ${index + 1}` }));
  const first = game.finishers[0];
  for (const uid of game.congUids || []) {
    rows.push({ type: 'cong', uid, delta: -2 * multiplier, label: 'Bị cóng' });
    rows.push({ type: 'cong', uid: first, delta: 2 * multiplier, fromUid: uid, label: 'Thưởng cóng' });
  }
  const last = game.finishers.at(-1);
  const thoi = thoiUnits(game.hands[last]) * multiplier;
  if (thoi) {
    rows.push({ type: 'thoi', uid: last, delta: -thoi, label: 'Phạt thối Heo/hàng' });
    rows.push({ type: 'thoi', uid: first, delta: thoi, fromUid: last, label: 'Nhận phạt thối' });
  }
  for (const event of game.events || []) {
    const value = chopUnits(event) * multiplier;
    if (!value || !event.victimUid) continue;
    rows.push({ type: 'chop', uid: event.uid, delta: value, fromUid: event.victimUid, label: 'Thưởng chặt' });
    rows.push({ type: 'chop', uid: event.victimUid, delta: -value, fromUid: event.uid, label: 'Bị chặt' });
  }
  return rows;
}

function chopUnits(event) {
  if (!event?.chopped || !event.previousPlay) return 0;
  const play = event.previousPlay;
  if (play.type === 'single' && play.highestRank === 15) {
    const suit = parseCard(play.cards[0]).suit;
    return suit === 'H' ? 2 : suit === 'D' ? 1.5 : 1;
  }
  if (play.type === 'pair' && play.highestRank === 15) return 4;
  return ({ threePairs: 2, fourKind: 3, fourPairs: 4 })[play.type] || 0;
}

function thoiUnits(hand) {
  const parsed = (hand || []).map(parseCard);
  const twos = parsed.filter((card) => card.rank === 15);
  let units = twos.reduce((sum, card) => sum + (card.suit === 'H' ? 2 : card.suit === 'D' ? 1.5 : 1), 0);
  if (twos.length >= 2) units *= 2;
  const groups = rankGroups(hand || []);
  units += groups.filter(([rank, cards]) => rank !== 15 && cards.length === 4).length * 3;
  const pairRanks = groups.filter(([rank, cards]) => rank !== 15 && cards.length >= 2).map(([rank]) => rank);
  let longest = 0, run = 0, previous = -99;
  pairRanks.forEach((rank) => { run = rank === previous + 1 ? run + 1 : 1; longest = Math.max(longest, run); previous = rank; });
  if (longest >= 4) units += 4;
  else if (longest >= 3) units += 2;
  return units;
}

export function calculateScores(game, multiplier = 1) {
  const scores = scoreRanks(game, multiplier);
  const first = game.finishers[0];
  for (const uid of game.congUids || []) {
    scores[uid] -= 2 * multiplier;
    scores[first] += 2 * multiplier;
  }
  const last = game.finishers.at(-1);
  const thoi = thoiUnits(game.hands[last]) * multiplier;
  if (thoi) { scores[last] -= thoi; scores[first] += thoi; }
  for (const event of game.events || []) {
    const units = chopUnits(event);
    if (!units || !event.victimUid) continue;
    scores[event.uid] += units * multiplier;
    scores[event.victimUid] -= units * multiplier;
  }
  return scores;
}
