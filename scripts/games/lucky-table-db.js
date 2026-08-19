import {
  gameDb,
  ensureAuth,
  ensureWallet,
  safeKey,
  normalizeProfile,
} from '../../game-firebase.js?v=20260810-rules-audit-2';
import {
  ref,
  get,
  set,
  remove,
  update,
  onValue,
  runTransaction,
  push,
  onDisconnect,
  query,
  orderByChild,
  limitToLast,
  endAt,
  startAt,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js';

export const LUCKY_SYMBOLS = [
  { id: 'invoice', name: 'Hóa đơn', image: 'assets/games/lucky/hoa-don.svg' },
  {
    id: 'insurance',
    name: 'Bảo hiểm',
    image: 'assets/games/lucky/bao-hiem.svg',
  },
  {
    id: 'signature',
    name: 'Chữ ký số',
    image: 'assets/games/lucky/chu-ky-so.svg',
  },
  { id: 'ticket', name: 'Tem vé', image: 'assets/games/lucky/tem-ve.svg' },
  { id: 'receipt', name: 'Biên lai', image: 'assets/games/lucky/bien-lai.svg' },
  {
    id: 'pos',
    name: 'Phần mềm bán hàng',
    image: 'assets/games/lucky/phan-mem-ban-hang.svg',
  },
];

const ROUND_SECONDS = 40;
const REVEAL_SECONDS = 5;
const RESULT_SECONDS = 15;
const HISTORY_TTL = 1 * 24 * 60 * 60 * 1000;
const ALLOWED_BETS = [1, 5, 10, 20, 50, 100, 200, 500, 1000, 'custom'];
const MAX_CUSTOM_STAKE = 10000;
const stateRef = () => ref(gameDb, 'luckyTable/state');
const roundBetsRef = (roundId) => ref(gameDb, `luckyTable/bets/${roundId}`);

function randomId() {
  const bytes = new Uint32Array(2);
  crypto.getRandomValues(bytes);
  return `${Date.now().toString(36)}_${bytes[0].toString(36)}${bytes[1].toString(36)}`;
}

function freshRound(now = Date.now()) {
  return {
    roundId: randomId(),
    phase: 'betting',
    bettingStartedAt: now,
    bettingEndsAt: now + ROUND_SECONDS * 1000,
    updatedAt: now,
  };
}

function getPayoutMultiplier(hits) {
  if (hits === 1) return 2; // 1 con x2
  if (hits === 2) return 4; // 2 con x4
  if (hits === 3) return 10; // 3 con x10 (Siêu thưởng Bão!)
  return 0;
}

function randomResults() {
  const bytes = new Uint32Array(3);
  crypto.getRandomValues(bytes);
  const res = [...bytes].map(
    (value) => LUCKY_SYMBOLS[value % LUCKY_SYMBOLS.length].id
  );

  // Nếu ngẫu nhiên xuất hiện 3 con giống hệt nhau (Bão), áp dụng 60% tỷ lệ reroll lại con thứ 3 để hiếm hơn
  if (res[0] === res[1] && res[1] === res[2]) {
    const rerollByte = new Uint32Array(1);
    crypto.getRandomValues(rerollByte);
    if (rerollByte[0] % 100 < 60) {
      const newDie = new Uint32Array(1);
      crypto.getRandomValues(newDie);
      res[2] = LUCKY_SYMBOLS[newDie[0] % LUCKY_SYMBOLS.length].id;
    }
  }
  return res;
}

function countResults(results = []) {
  return results.reduce((counts, symbol) => {
    counts[symbol] = (counts[symbol] || 0) + 1;
    return counts;
  }, {});
}

function normalizedSelections(selections) {
  const entries = Object.entries(selections || {})
    .map(([symbol, amount]) => [symbol, Math.floor(Number(amount))]);
  if (!entries.length || entries.length > 3)
    throw new Error('Bạn phải chọn từ 1 đến tối đa 3 ô.');
  for (const [symbol, amount] of entries) {
    if (!LUCKY_SYMBOLS.some((item) => item.id === symbol))
      throw new Error('Lựa chọn cược không hợp lệ.');
    if (!Number.isInteger(amount) || amount < 1)
      throw new Error('Mức cược phải là số nguyên lớn hơn 0.');
    if (amount > MAX_CUSTOM_STAKE)
      throw new Error('Mức cược tự do tối đa là 10.000 VisCoin mỗi ô.');
  }
  return Object.fromEntries(entries);
}

async function startFreshRound(expectedRoundId = '') {
  const now = Date.now();
  const result = await runTransaction(stateRef(), (state) => {
    if (!state) return freshRound(now);
    if (expectedRoundId && state.roundId !== expectedRoundId) return state;
    const canRestart =
      state.phase === 'settled' && Number(state.nextRoundAt || 0) <= now;
    const emptyExpired =
      state.phase === 'betting' && Number(state.bettingEndsAt || 0) <= now;
    if (!canRestart && !emptyExpired) return state;
    return freshRound(now);
  });
  const next = result.snapshot.val();
  if (expectedRoundId && next?.roundId !== expectedRoundId) {
    await remove(roundBetsRef(expectedRoundId)).catch(() => {});
  }
  return next;
}

async function writeCoinTransaction(id, payload) {
  await set(ref(gameDb, `coinSystem/transactions/${id}`), { id, ...payload });
}

async function settleUserBet(roundId, bet, results) {
  if (!roundId || !bet || !Array.isArray(results)) return null;
  const accountId = String(bet.accountId || bet.uid);
  const walletKey = safeKey(accountId);
  const counts = countResults(results);
  const total = Number(bet.total) || 0;
  const payout = Object.entries(bet.selections || {}).reduce(
    (sum, [symbol, amount]) => {
      const hits = Number(counts[symbol]) || 0;
      return sum + Number(amount) * getPayoutMultiplier(hits);
    },
    0
  );

  const walletResult = await runTransaction(
    ref(gameDb, `coinSystem/wallets/${walletKey}`),
    (wallet) => {
      wallet ||= {
        accountId,
        name: bet.name || 'KTV',
        avatar: bet.avatar || '',
        balance: 0,
        createdAt: Date.now(),
      };
      if (wallet.lastLuckyPayoutRound === roundId) return wallet;
      if (!wallet.unlimited)
        wallet.balance = Math.max(0, Number(wallet.balance) || 0) + payout;
      wallet.lastLuckyPayoutRound = roundId;
      wallet.lastLuckyPayoutAmount = payout;
      wallet.updatedAt = Date.now();
      return wallet;
    }
  );

  const settledWallet = walletResult.snapshot.val() || {};
  const balanceAfter = settledWallet.unlimited
    ? null
    : Number(settledWallet.balance) || 0;
  await writeCoinTransaction(`lucky_${roundId}_payout_${walletKey}`, {
    accountId,
    name: bet.name || 'KTV',
    type: 'lucky_payout',
    gameType: 'lucky',
    matchId: roundId,
    delta: settledWallet.unlimited ? 0 : payout,
    netDelta: settledWallet.unlimited ? 0 : payout - total,
    balanceAfter,
    createdAt: Date.now(),
  });

  return { walletKey, accountId, total, payout, net: payout - total };
}

async function settleRound(state, bets) {
  if (!state?.roundId || !Array.isArray(state.results)) return;
  const roundId = state.roundId;
  const summaries = {};
  let totalWager = 0;
  let totalPayout = 0;

  for (const [uid, bet] of Object.entries(bets || {})) {
    const res = await settleUserBet(roundId, bet, state.results);
    if (res) {
      totalWager += res.total;
      totalPayout += res.payout;
      summaries[res.walletKey] = {
        accountId: res.accountId,
        name: bet.name || 'KTV',
        avatar: bet.avatar || '',
        selections: bet.selections || {},
        total: res.total,
        payout: res.payout,
        net: res.net,
      };
    }
  }

  const now = Date.now();
  await set(ref(gameDb, `luckyTable/history/${roundId}`), {
    id: roundId,
    results: state.results,
    playerCount: Object.keys(bets || {}).length,
    players: summaries,
    totalWager,
    totalPayout,
    createdAt: now,
    expiresAt: now + HISTORY_TTL,
  });
  await runTransaction(stateRef(), (current) => {
    if (!current || current.roundId !== roundId || current.phase === 'settled')
      return current;
    current.phase = 'settled';
    current.settledAt = now;
    current.nextRoundAt = now + RESULT_SECONDS * 1000;
    current.totalWager = totalWager;
    current.totalPayout = totalPayout;
    current.updatedAt = now;
    return current;
  });
}

export const LuckyTableDB = {
  symbols: LUCKY_SYMBOLS,
  allowedBets: ALLOWED_BETS,
  settleUserBet,

  async ensure(profile) {
    await ensureAuth();
    await ensureWallet(profile);
    const result = await runTransaction(
      stateRef(),
      (state) => state || freshRound()
    );
    return result.snapshot.val();
  },

  async confirmBet(roundId, selections, profile) {
    const user = await ensureAuth();
    const player = normalizeProfile(profile, user.uid);
    const cleanSelections = normalizedSelections(selections);
    const total = Object.values(cleanSelections).reduce(
      (sum, amount) => sum + Number(amount),
      0
    );
    const state = (await get(stateRef())).val();
    if (
      !state ||
      state.roundId !== roundId ||
      state.phase !== 'betting' ||
      Date.now() >= state.bettingEndsAt
    ) {
      throw new Error('Vòng cược đã khóa. Vui lòng chờ vòng tiếp theo.');
    }
    if (
      (
        await get(ref(gameDb, `luckyTable/bets/${roundId}/${user.uid}`))
      ).exists()
    ) {
      throw new Error('Bạn đã xác nhận cược trong vòng này.');
    }

    const walletKey = safeKey(player.accountId);
    let debitError = '';
    const walletResult = await runTransaction(
      ref(gameDb, `coinSystem/wallets/${walletKey}`),
      (wallet) => {
        wallet ||= {
          accountId: player.accountId,
          name: player.name,
          avatar: player.avatar,
          balance: 0,
          createdAt: Date.now(),
        };
        if (wallet.lastLuckyBetRound === roundId) {
          if (Number(wallet.lastLuckyBetAmount) === total) return wallet;
          debitError = 'Cược của vòng này đã được ghi nhận.';
          return;
        }
        if (!wallet.unlimited && Number(wallet.balance || 0) < total) {
          debitError = `Bạn không đủ ${total} VisCoin.`;
          return;
        }
        if (!wallet.unlimited)
          wallet.balance = Number(wallet.balance || 0) - total;
        wallet.lastLuckyBetRound = roundId;
        wallet.lastLuckyBetAmount = total;
        wallet.updatedAt = Date.now();
        return wallet;
      }
    );
    if (!walletResult.committed)
      throw new Error(debitError || 'Không thể trừ tiền cược.');

    const bet = {
      uid: user.uid,
      accountId: player.accountId,
      name: player.name,
      avatar: player.avatar,
      selections: cleanSelections,
      total,
      confirmedAt: Date.now(),
    };
    try {
      const confirmedWallet = walletResult.snapshot.val() || {};
      const transactionId = `lucky_${roundId}_bet_${walletKey}`;
      const transaction = {
        id: transactionId,
        accountId: player.accountId,
        name: player.name,
        type: 'lucky_bet',
        gameType: 'lucky',
        matchId: roundId,
        delta: confirmedWallet.unlimited ? 0 : -total,
        balanceAfter: confirmedWallet.unlimited
          ? null
          : Number(confirmedWallet.balance) || 0,
        createdAt: Date.now(),
      };
      // Bet and audit record must be committed atomically. Previously a user
      // could block only the transaction request in DevTools: the bet stayed
      // active while the catch block refunded its debit.
      await update(ref(gameDb), {
        [`luckyTable/bets/${roundId}/${user.uid}`]: bet,
        [`coinSystem/transactions/${transactionId}`]: transaction,
      });
    } catch (error) {
      await runTransaction(
        ref(gameDb, `coinSystem/wallets/${walletKey}`),
        (wallet) => {
          if (!wallet || wallet.lastLuckyBetRound !== roundId) return wallet;
          if (!wallet.unlimited)
            wallet.balance = Number(wallet.balance || 0) + total;
          wallet.lastLuckyBetRound = null;
          wallet.lastLuckyBetAmount = null;
          wallet.updatedAt = Date.now();
          return wallet;
        }
      );
      throw error;
    }
    return bet;
  },

  async advance() {
    let state = (await get(stateRef())).val();
    if (!state) return startFreshRound();
    let now = Date.now();
    const phaseDurationMs =
      state.phase === 'betting'
        ? ROUND_SECONDS * 1000
        : state.phase === 'revealing'
          ? REVEAL_SECONDS * 1000
          : RESULT_SECONDS * 1000;
    const phaseDeadline = Number(
      state.phase === 'betting'
        ? state.bettingEndsAt
        : state.phase === 'revealing'
          ? state.revealEndsAt
          : state.nextRoundAt
    );
    // Tự phục hồi deadline cũ bị lệch múi giờ hoặc sai đơn vị thời gian.
    if (!Number.isFinite(phaseDeadline) || phaseDeadline > now + phaseDurationMs + 5000) {
      const repaired = await runTransaction(stateRef(), (current) => {
        if (!current || current.roundId !== state.roundId || current.phase !== state.phase)
          return current;
        const repairedNow = Date.now();
        if (current.phase === 'betting') {
          current.bettingStartedAt = repairedNow;
          current.bettingEndsAt = repairedNow + ROUND_SECONDS * 1000;
        } else if (current.phase === 'revealing') {
          current.revealStartedAt = repairedNow;
          current.revealEndsAt = repairedNow + REVEAL_SECONDS * 1000;
        } else {
          current.nextRoundAt = repairedNow + RESULT_SECONDS * 1000;
        }
        current.updatedAt = repairedNow;
        return current;
      });
      state = repaired.snapshot.val() || state;
      now = Date.now();
    }

    if (state.phase === 'betting' && now >= Number(state.bettingEndsAt || 0)) {
      const bets = (await get(roundBetsRef(state.roundId))).val() || {};
      // Không quay/kết toán một vòng trống. Việc này giữ đúng luật bàn và
      // tránh tạo lịch sử, giao dịch cùng lượt đọc/ghi Firebase không cần thiết.
      if (!Object.keys(bets).length) {
        return startFreshRound(state.roundId);
      }
      const proposedResults = randomResults();
      const claim = await runTransaction(stateRef(), (current) => {
        if (
          !current ||
          current.roundId !== state.roundId ||
          current.phase !== 'betting' ||
          Date.now() < Number(current.bettingEndsAt || 0)
        )
          return current;
        current.phase = 'revealing';
        current.results = proposedResults;
        current.revealStartedAt = Date.now();
        current.revealEndsAt = Date.now() + REVEAL_SECONDS * 1000;
        current.playerCount = Object.keys(bets).length;
        current.updatedAt = Date.now();
        return current;
      });
      state = claim.snapshot.val();
    }

    if (
      state?.phase === 'revealing' &&
      now >= Number(state.revealEndsAt || 0)
    ) {
      const bets = (await get(roundBetsRef(state.roundId))).val() || {};
      await settleRound(state, bets);
      state = (await get(stateRef())).val();
    }
    if (state?.phase === 'settled' && now >= Number(state.nextRoundAt || 0)) {
      state = await startFreshRound(state.roundId);
    }
    return state;
  },

  listenState(callback) {
    let stop = () => {};
    ensureAuth()
      .then(() => {
        stop = onValue(
          stateRef(),
          (snap) => callback(snap.val(), null),
          (err) => console.warn('listenState error:', err)
        );
      })
      .catch((err) => console.warn('listenState auth error:', err));
    return () => stop();
  },

  listenBets(roundId, callback) {
    let stop = () => {};
    ensureAuth()
      .then(() => {
        stop = onValue(
          roundBetsRef(roundId),
          (snap) => callback(snap.val() || {}, null),
          (err) => console.warn('listenBets error:', err)
        );
      })
      .catch((err) => console.warn('listenBets auth error:', err));
    return () => stop();
  },

  listenWallet(accountId, callback) {
    let stop = () => {};
    ensureAuth()
      .then(() => {
        stop = onValue(
          ref(gameDb, `coinSystem/wallets/${safeKey(accountId)}`),
          (snap) => callback(snap.val(), null),
          (err) => console.warn('listenWallet error:', err)
        );
      })
      .catch((err) => console.warn('listenWallet auth error:', err));
    return () => stop();
  },

  listenHistory(callback) {
    let stop = () => {};
    ensureAuth()
      .then(() => {
        const recent = query(
          ref(gameDb, 'luckyTable/history'),
          orderByChild('createdAt'),
          limitToLast(20)
        );
        stop = onValue(
          recent,
          (snap) => callback(snap.val() || {}, null),
          (err) => console.warn('listenHistory error:', err)
        );
      })
      .catch((err) => console.warn('listenHistory auth error:', err));
    return () => stop();
  },

  listenRecentHistory(callback, count = 3) {
    let stop = () => {};
    ensureAuth()
      .then(() => {
        const recent = query(
          ref(gameDb, 'luckyTable/history'),
          orderByChild('createdAt'),
          limitToLast(Math.max(1, Math.min(10, Number(count) || 3)))
        );
        stop = onValue(
          recent,
          (snap) => callback(snap.val() || {}, null),
          (err) => console.warn('listenRecentHistory error:', err)
        );
      })
      .catch((err) => console.warn('listenRecentHistory auth error:', err));
    return () => stop();
  },

  listenStatsHistory(callback, intervalMs = 60000) {
    let stopped = false,
      timer = null;
    ensureAuth()
      .then(() => {
        const fetchOnce = async () => {
          if (stopped) return;
          try {
            const sevenDaysAgo = Date.now() - HISTORY_TTL;
            const recent = query(
              ref(gameDb, 'luckyTable/history'),
              orderByChild('createdAt'),
              startAt(sevenDaysAgo)
            );
            const snap = await get(recent);
            if (!stopped) callback(snap.val() || {}, null);
          } catch (error) {
            if (!stopped) callback(null, error);
          }
        };
        fetchOnce();
        timer = setInterval(fetchOnce, intervalMs);
      })
      .catch((err) => callback(null, err));
    return () => {
      stopped = true;
      if (timer) clearInterval(timer);
    };
  },

  async cleanup() {
    await ensureAuth();
    const now = Date.now();
    const oldHistory = await get(
      query(
        ref(gameDb, 'luckyTable/history'),
        orderByChild('expiresAt'),
        endAt(now)
      )
    );
    const historyUpdates = {};
    Object.keys(oldHistory.val() || {}).forEach((id) => {
      historyUpdates[id] = null;
    });
    if (Object.keys(historyUpdates).length)
      await update(ref(gameDb, 'luckyTable/history'), historyUpdates).catch(
        () => {}
      );

    // Dọn dẹp tin nhắn Chat KTV quá 5 phút
    const chatCutoff = now - 5 * 60 * 1000;
    const oldChats = await get(
      query(
        ref(gameDb, 'luckyTable/chats'),
        orderByChild('createdAt'),
        endAt(chatCutoff)
      )
    );
    const chatUpdates = {};
    Object.keys(oldChats.val() || {}).forEach((id) => {
      chatUpdates[id] = null;
    });
    if (Object.keys(chatUpdates).length)
      await update(ref(gameDb, 'luckyTable/chats'), chatUpdates).catch(
        () => {}
      );
  },

  listenChat(callback) {
    let stop = () => {};
    ensureAuth()
      .then(() => {
        const recentChat = query(
          ref(gameDb, 'luckyTable/chats'),
          orderByChild('createdAt'),
          limitToLast(50)
        );
        stop = onValue(
          recentChat,
          (snap) => {
            const raw = snap.val() || {};
            const now = Date.now();
            const cutoff = now - 5 * 60 * 1000;
            const filtered = {};
            Object.entries(raw).forEach(([id, msg]) => {
              if (Number(msg.createdAt || 0) >= cutoff) {
                filtered[id] = msg;
              }
            });
            callback(filtered, null);
          },
          (error) => callback(null, error)
        );
      })
      .catch((error) => callback(null, error));
    return () => stop();
  },

  async sendChat(text, profile) {
    const user = await ensureAuth();
    const player = normalizeProfile(profile, user.uid);
    const cleanText = String(text || '').trim();
    if (!cleanText) return;
    const now = Date.now();
    const msgRef = push(ref(gameDb, 'luckyTable/chats'));
    await set(msgRef, {
      id: msgRef.key,
      uid: user.uid,
      accountId: player.accountId,
      name: player.name || 'KTV',
      avatar: player.avatar || '',
      text: cleanText.slice(0, 300),
      createdAt: now,
      expiresAt: now + 5 * 60 * 1000,
    });
    // Kích hoạt dọn dẹp tin nhắn cũ
    this.cleanup().catch(() => {});
  },

  async enterPresence(profile) {
    const user = await ensureAuth();
    const player = normalizeProfile(profile, user.uid);
    const pRef = ref(gameDb, `luckyTable/presence/${user.uid}`);
    await set(pRef, {
      uid: user.uid,
      accountId: player.accountId,
      name: player.name || 'KTV',
      avatar: player.avatar || '',
      lastSeen: Date.now(),
    });
    try {
      onDisconnect(pRef).remove();
    } catch (_) {}
  },

  async leavePresence() {
    try {
      const user = await ensureAuth();
      await remove(ref(gameDb, `luckyTable/presence/${user.uid}`));
    } catch (_) {}
  },

  listenPresence(callback) {
    let stop = () => {};
    ensureAuth()
      .then(() => {
        stop = onValue(
          ref(gameDb, 'luckyTable/presence'),
          (snap) => {
            const raw = snap.val() || {};
            const now = Date.now();
            const activeOnline = {};
            Object.entries(raw).forEach(([uid, p]) => {
              if (now - Number(p.lastSeen || 0) < 120000) {
                activeOnline[uid] = p;
              }
            });
            callback(activeOnline, null);
          },
          (error) => callback(null, error)
        );
      })
      .catch((error) => callback(null, error));
    return () => stop();
  },
};
