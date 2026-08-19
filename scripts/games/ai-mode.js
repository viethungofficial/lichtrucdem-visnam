(function () {
  'use strict';

  const FEES = { caro: 20, xiangqi: 20, battleship: 20, noitu: 20 };
  const REWARDS = { caro: 300, xiangqi: 550, battleship: 400, noitu: 500 };
  const DAILY_LIMITS = { caro: 5, xiangqi: 3, battleship: 5, noitu: 5 };
  const NAMES = {
    caro: 'Caro 15×15',
    xiangqi: 'Cờ Tướng',
    battleship: 'Hải Chiến 12×12',
    noitu: 'Nối Từ',
  };
  const PIECES = {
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
  const XQ_START = [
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
  const STORE_PREFIX = 'visnam_ai_match_v2_';
  let state = null;
  let busy = false;
  let selected = null;
  let aiHeartbeat = null;
  let aiStopWallet = null;

  const root = () => document.getElementById('gamesRoot');
  const profile = () =>
    window.getGamePlayerProfile?.() || {
      accountId: '',
      name: 'KTV',
      avatar: '',
    };
  const wallet = () => window.getCurrentGameWallet?.() || {};
  const toast = (text, type = 'info') => window.showToast?.(text, type);
  const normalizeMode = (mode) => (mode === 'free' ? 'free' : 'paid');
  const normalizeNoituDifficulty = (value) =>
    ['easy', 'normal', 'hard'].includes(value) ? value : 'normal';
  const noituDifficultyLabel = (value) =>
    ({ easy: 'Dễ · Học từ', normal: 'Vừa · Cân bằng', hard: 'Khó · Gài từ bí' })[
      normalizeNoituDifficulty(value)
    ];
  const safeStr = (str) =>
    String(str || '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_+|_+$/g, '') || 'unknown';
  const key = (type, mode = 'paid') =>
    `${STORE_PREFIX}${safeStr(profile().accountId)}_${type}_${normalizeMode(mode)}`;
  const sessionKey = (type, mode = 'paid') =>
    `${STORE_PREFIX}tab_${safeStr(profile().accountId)}_${type}_${normalizeMode(mode)}`;
  const save = () =>
    state &&
    localStorage.setItem(key(state.type, state.mode), JSON.stringify(state));
  const clear = (type, mode = 'paid') =>
    localStorage.removeItem(key(type, mode));

  function extractDefinitions(html) {
    const definitions = [];
    const olRegex = /<ol>([\s\S]*?)<\/ol>/g;
    let olMatch;
    while ((olMatch = olRegex.exec(html)) !== null) {
      const olContent = olMatch[1];
      const liParts = olContent.split(/<li>/i);
      for (let i = 1; i < liParts.length; i++) {
        let liContent = liParts[i].split(/<\/li>/i)[0];
        liContent = liContent.replace(/<dl>[\s\S]*?<\/dl>/gi, '');
        liContent = liContent.replace(/<ul[\s\S]*?<\/ul>/gi, '');
        liContent = liContent.replace(/<ol[\s\S]*?<\/ol>/gi, '');
        let text = liContent.replace(/<[^>]*>/g, '').trim();
        text = text.replace(/\s+/g, ' ');
        if (text && text.length >= 6) {
          // Skip Roman numerals and abbreviations (e.g. "I. D.", "II. Đ.")
          if (/^[IVXLCDM\s\.\,\-]+[a-zA-ZĐđ]?$/i.test(text)) continue;
          definitions.push(text);
        }
      }
    }
    return definitions;
  }

  function fetchAiWordDefinition(historyItem) {
    if (!historyItem || !historyItem.word || historyItem.definition || historyItem.fetching) return;
    historyItem.fetching = true;
    const word = historyItem.word;
    const url = `https://vi.wiktionary.org/w/api.php?action=parse&format=json&page=${encodeURIComponent(word)}&prop=text&redirects=1&origin=*`;

    fetch(url)
      .then(res => {
        if (!res.ok) throw new Error('Mạng không ổn định');
        return res.json();
      })
      .then(json => {
        if (json && json.parse && json.parse.text) {
          const html = json.parse.text['*'];
          const defs = extractDefinitions(html);
          if (defs && defs.length > 0) {
            historyItem.definition = defs[0];
            historyItem.fetching = false;
            save();
            render();
            return;
          }
        }
        // Fallback to Wikipedia if Wiktionary doesn't have it
        fetchWikipediaDefinition(word, historyItem);
      })
      .catch(err => {
        console.error('Lỗi lấy định nghĩa Wiktionary:', word, err);
        fetchWikipediaDefinition(word, historyItem);
      });
  }

  function extractWpDefinition(html) {
    const pRegex = /<p>([\s\S]*?)<\/p>/gi;
    let match;
    let firstParagraph = '';
    while ((match = pRegex.exec(html)) !== null) {
      let pText = match[1];
      pText = pText.replace(/<[^>]*>/g, '');
      pText = pText.replace(/\[\d+\]/g, '');
      pText = pText.trim();
      if (pText.length > 20) {
        firstParagraph = pText;
        break;
      }
    }
    if (!firstParagraph) return '';
    let cleaned = firstParagraph.replace(/\s*\([^)]*\)/g, (parenMatch) => {
      if (parenMatch.length > 50 || parenMatch.includes(';') || parenMatch.includes(':') || parenMatch.includes('danh pháp')) {
        return '';
      }
      return parenMatch;
    });
    cleaned = cleaned.replace(/\s+/g, ' ').trim();
    const dotIdx = cleaned.indexOf('.');
    if (dotIdx > 30 && dotIdx < 150) {
      cleaned = cleaned.substring(0, dotIdx + 1);
    } else if (cleaned.length > 150) {
      cleaned = cleaned.substring(0, 150) + '...';
    }
    return cleaned;
  }

  function fetchWikipediaDefinition(word, historyItem) {
    const url = `https://vi.wikipedia.org/w/api.php?action=parse&format=json&page=${encodeURIComponent(word)}&prop=text&redirects=1&origin=*`;

    fetch(url)
      .then(res => {
        if (!res.ok) throw new Error('Mạng không ổn định');
        return res.json();
      })
      .then(json => {
        if (json && json.parse && json.parse.text) {
          const html = json.parse.text['*'];
          const def = extractWpDefinition(html);
          if (def) {
            historyItem.definition = def;
            historyItem.fetching = false;
            save();
            render();
            return;
          }
        }
        fetchWikipediaSearchFallback(word, historyItem);
      })
      .catch(err => {
        console.error('Lỗi lấy định nghĩa Wikipedia:', word, err);
        fetchWikipediaSearchFallback(word, historyItem);
      });
  }

  function fetchWikipediaSearchFallback(word, historyItem) {
    const searchUrl = `https://vi.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(word)}&format=json&origin=*`;

    fetch(searchUrl)
      .then(r => r.json())
      .then(json => {
        if (json && json.query && json.query.search && json.query.search.length > 0) {
          const matched = json.query.search.find(res =>
            res.title.toLowerCase().startsWith(word.toLowerCase())
          );

          if (matched) {
            const parseUrl = `https://vi.wikipedia.org/w/api.php?action=parse&format=json&page=${encodeURIComponent(matched.title)}&prop=text&redirects=1&origin=*`;
            return fetch(parseUrl)
              .then(r => r.json())
              .then(parseJson => {
                if (parseJson && parseJson.parse && parseJson.parse.text) {
                  const html = parseJson.parse.text['*'];
                  const def = extractWpDefinition(html);
                  if (def) {
                    historyItem.definition = def;
                    historyItem.fetching = false;
                    save();
                    render();
                    return true;
                  }
                }
                return false;
              });
          }
        }
        return false;
      })
      .then(success => {
        if (!success) {
          historyItem.definition = 'Không tìm thấy giải nghĩa.';
          historyItem.fetching = false;
          save();
          render();
        }
      })
      .catch(err => {
        console.error('Lỗi tìm kiếm Wikipedia fallback:', word, err);
        historyItem.definition = 'Không tìm thấy giải nghĩa.';
        historyItem.fetching = false;
        save();
        render();
      });
  }

  const waitDb = async () => {
    for (let i = 0; i < 80; i++) {
      if (window.GameDB?.startAiMatch) return window.GameDB;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error('Chưa tải được hệ thống game.');
  };
  const randomId = () => Math.random().toString(36).slice(2, 8);
  const stopHeartbeat = () => {
    clearInterval(aiHeartbeat);
    aiHeartbeat = null;
  };
  const startHeartbeat = () => {
    stopHeartbeat();
    if (!state?.id || state.result || state.mode === 'free') return;
    const touch = () =>
      waitDb()
        .then((db) => db.touchAiMatch?.(state.id))
        .catch(() => { });
    touch();
    aiHeartbeat = setInterval(touch, 30000);
  };
  const startWalletSync = async () => {
    aiStopWallet?.();
    aiStopWallet = null;
    const db = await waitDb();
    const accountId = profile().accountId;
    if (!accountId) return;
    aiStopWallet = db.listenWallet(accountId, (next, error) => {
      if (error || !next) return;
      window.dispatchEvent(
        new CustomEvent('viscoin:wallet-updated', { detail: { wallet: next } })
      );
      if (state) render();
    });
  };
  const avatar = (p) => {
    const initial = String(p.name || 'K')
      .trim()
      .charAt(0)
      .toUpperCase();
    return p.avatar
      ? `<img src="${String(p.avatar).replace(/"/g, '&quot;')}" alt="" onerror="this.style.display='none';this.nextElementSibling.style.display='grid'"><span style="display:none">${initial}</span>`
      : `<span>${initial}</span>`;
  };

  function randomFleet(reefs = []) {
    const fleet = [],
      blocked = new Set(reefs);
    for (const length of [5, 4, 3, 2]) {
      let placed = false;
      for (let tries = 0; tries < 1000 && !placed; tries++) {
        const horizontal = Math.random() > 0.5;
        const row = Math.floor(Math.random() * 12),
          col = Math.floor(Math.random() * 12);
        if (
          (horizontal && col + length > 12) ||
          (!horizontal && row + length > 12)
        )
          continue;
        const start = row * 12 + col;
        const cells = Array.from(
          { length },
          (_, n) => start + (horizontal ? n : n * 12)
        );
        if (cells.some((c) => blocked.has(c))) continue;
        fleet.push({ length, cells });
        cells.forEach((c) => blocked.add(c));
        placed = true;
      }
    }
    return fleet;
  }

  function makeState(type, ticket, mode = 'paid') {
    const common = {
      id: ticket.matchId,
      type,
      status: type === 'battleship' ? 'placing' : 'playing',
      mode: normalizeMode(mode),
      fee: mode === 'free' ? 0 : FEES[type],
      reward: mode === 'free' ? 0 : REWARDS[type],
      turn: 1,
      moves: 0,
      result: '',
      createdAt: Date.now(),
      player: profile(),
    };
    if (type === 'caro') common.board = '0'.repeat(225);
    if (type === 'xiangqi') common.board = XQ_START;
    if (type === 'noitu') {
      const dict = window.NoiTuDict;
      const starter = dict ? dict.getRandomStarterWord() : 'hoạt động';
      const syls = dict ? dict.getSyllables(starter) : starter.split(' ');
      common.history = [{ word: starter, isAi: true, isStarter: true, timestamp: Date.now() }];
      common.usedWords = { [starter]: true };
      common.lastWord = starter;
      common.lastSyllable = syls ? syls[1] : 'động';
      common.targetCount = 30;
      common.difficulty = normalizeNoituDifficulty(
        document.getElementById('noituAiDifficulty')?.value
      );
      common.hintsUsed = 0;
    }
    if (type === 'battleship') {
      common.reefs = [13, 22, 48, 59, 96, 119];
      common.humanFleet = [];
      common.aiFleet = randomFleet(common.reefs);
      common.humanShots = {};
      common.aiShots = {};
      common.aiTargets = [];
      common.placingLength = 5;
      common.placingHorizontal = true;
    }
    return common;
  }

  window.startAiGame = async function (type, requestedMode = 'paid', skipConfirm = false) {
    if (!['caro', 'xiangqi', 'battleship', 'noitu'].includes(type)) return;
    if (!window.canPlayGameType?.(type))
      return toast('Bạn chưa được cấp quyền chơi game này.', 'warn');
    const mode = normalizeMode(requestedMode);
    try {
      let cached = JSON.parse(localStorage.getItem(key(type, mode)) || 'null');
      if (
        mode !== 'free' &&
        cached?.id &&
        !/^[a-zA-Z0-9_-]+$/.test(String(cached.id))
      ) {
        clear(type, mode);
        sessionStorage.removeItem(sessionKey(type, mode));
        cached = null;
      }
      const sameTabSession =
        cached?.sessionToken &&
        sessionStorage.getItem(sessionKey(type, mode)) === cached.sessionToken;
      if (cached?.id && cached.status !== 'settled' && sameTabSession) {
        state = cached;
        state.mode = normalizeMode(state.mode || mode);
        if (state.history) {
          state.history.forEach(item => {
            if (item.definition && item.definition.includes('•') && item.definition.includes('[')) {
              delete item.definition;
            }
          });
        }
      } else {
        if (cached?.id && cached.status !== 'settled' && !sameTabSession) {
          if (mode !== 'free')
            await (await waitDb())
              .settleAiMatch(cached.id, 'loss')
              .catch(() => null);
          clear(type, mode);
        }
        const message =
          mode === 'free'
            ? `Chơi ${NAMES[type]} ở chế độ luyện tập miễn phí?\n\nKhông trừ VisCoin, không nhận thưởng và không giới hạn số ván.`
            : `Chơi ${NAMES[type]} với máy?\n\nPhí vào ván: 20 VisCoin\nThắng nhận tổng: ${REWARDS[type]} VisCoin\nHòa được hoàn 20 VisCoin.\nGiới hạn ${DAILY_LIMITS[type]} ván thưởng mỗi khung; làm mới lúc 07:30, 13:30 và 17:30.`;
        const confirmed = skipConfirm
          ? true
          : typeof window.dlgConfirm === 'function'
            ? await window.dlgConfirm(message, {
              title:
                mode === 'free'
                  ? '🎮 Luyện tập miễn phí'
                  : '🤖 Đấu máy có thưởng',
              okLabel: 'Bắt đầu',
            })
            : confirm(message);
        if (!confirmed) return;
        const ticket =
          mode === 'free'
            ? { matchId: `free_${type}_${Date.now()}_${randomId()}` }
            : await (await waitDb()).startAiMatch(type, profile());
        state = makeState(type, ticket, mode);
        state.sessionToken = `${Date.now()}_${randomId()}`;
        sessionStorage.setItem(sessionKey(type, mode), state.sessionToken);
        save();
      }
      window.suspendOnlineGameLobby?.();
      document.body.classList.remove('twentyone-game-active');
      document.body.classList.add('standard-game-active', 'ai-game-active');
      await startWalletSync();
      if (state && state.type === 'noitu' && state.history) {
        state.history.forEach(item => {
          if (!item.definition) {
            fetchAiWordDefinition(item);
          }
        });
      }
      render();
      if (state && state.result) {
        syncResult();
      } else {
        startHeartbeat();
      }
    } catch (error) {
      toast(error?.message || String(error), 'error');
    }
  };

  async function syncResult() {
    if (!state || state.mode === 'free' || state.status === 'settled' || busy) return;
    busy = true;
    render();
    try {
      await (await waitDb()).settleAiMatch(state.id, state.result);
      state.status = 'settled';
      save();
      const label =
        state.result === 'win'
          ? `Thắng máy · nhận ${state.reward} VisCoin`
          : state.result === 'draw'
            ? 'Hòa · hoàn 20 VisCoin'
            : 'Thua máy · mất phí 20 VisCoin';
      toast(
        label,
        state.result === 'win' ? 'success' : state.result === 'loss' ? 'error' : 'info'
      );
    } catch (error) {
      toast(`Lỗi đồng bộ kết quả: ${error.message || error}`, 'warn');
    } finally {
      busy = false;
      render();
    }
  }

  async function finish(result) {
    if (!state || state.result || busy) return false;
    busy = true;
    stopHeartbeat();
    aiStopWallet?.();
    aiStopWallet = null;
    state.result = result;
    state.status = 'finished';
    save();
    render();
    if (state.mode === 'free') {
      state.status = 'settled';
      save();
      const label =
        result === 'win'
          ? 'Bạn thắng ván luyện tập!'
          : result === 'draw'
            ? 'Ván luyện tập hòa.'
            : 'Bạn thua ván luyện tập.';
      toast(
        label,
        result === 'win' ? 'success' : result === 'loss' ? 'error' : 'info'
      );
      busy = false;
      render();
      return true;
    }
    busy = false;
    await syncResult();
    return state.status === 'settled';
  }

  window.leaveAiGame = async function () {
    if (!state) return window.returnToOnlineGameLobby?.();
    if (!state.result && state.mode !== 'free') {
      const ok =
        typeof window.dlgConfirm === 'function'
          ? await window.dlgConfirm(
            'Rời lúc ván đang chơi sẽ tính là thua và không hoàn phí.',
            { title: 'Rời ván đấu?', okLabel: 'Rời ván' }
          )
          : confirm('Rời ván đang chơi sẽ tính thua. Tiếp tục?');
      if (!ok) return;
      const settled = await finish('loss');
      if (!settled) return;
    }
    if (state.mode !== 'free' && state.status !== 'settled') {
      toast('Đang thử đồng bộ lại kết quả...', 'info');
      await syncResult();
      if (state.status !== 'settled')
        return toast('Kết quả chưa đồng bộ xong, vui lòng thử lại.', 'warn');
    }
    const type = state.type,
      mode = state.mode || 'paid';
    stopHeartbeat();
    clear(type, mode);
    sessionStorage.removeItem(sessionKey(type, mode));
    state = null;
    selected = null;
    document.body.classList.remove('ai-game-active', 'standard-game-active');
    window.returnToOnlineGameLobby?.();
  };

  window.aiPlayAgain = async function () {
    const type = state?.type,
      mode = state?.mode || 'paid';
    if (!type) return;
    if (state && state.mode !== 'free' && state.status !== 'settled') {
      toast('Đang đồng bộ kết quả ván cũ, vui lòng đợi...', 'info');
      await syncResult();
      if (state.status !== 'settled') {
        return toast('Chưa đồng bộ xong kết quả ván cũ, không thể chơi tiếp.', 'warn');
      }
    }
    clear(type, mode);
    state = null;
    selected = null;
    sessionStorage.removeItem(sessionKey(type, mode));
    await window.startAiGame(type, mode, true);
  };

  function shell(boardHtml, status) {
    const p = state.player;
    const balance = wallet().unlimited
      ? '∞'
      : Number(wallet().balance || 0).toLocaleString('vi-VN');
    const arenaClass =
      state.type === 'caro'
        ? 'caro-arena caro-theme'
        : state.type === 'xiangqi'
          ? 'xiangqi-arena xiangqi-theme'
          : state.type === 'noitu'
            ? 'noitu-arena noitu-theme'
            : 'battleship-arena battleship-theme';
    const title =
      state.type === 'caro'
        ? '⭕ Caro 15×15'
        : state.type === 'xiangqi'
          ? '帥 Cờ Tướng Online'
          : state.type === 'noitu'
            ? '🔤 Nối Từ Trí Tuệ'
            : '🚢 Hải Chiến 12×12';
    const machineSymbol =
      state.type === 'caro'
        ? 'Quân O'
        : state.type === 'xiangqi'
          ? 'Quân Đen ⬛'
          : state.type === 'noitu'
            ? '🤖 AI Nối Từ'
            : '🚢 Hạm đội máy';
    const humanSymbol =
      state.type === 'caro'
        ? 'Quân X (Đi trước)'
        : state.type === 'xiangqi'
          ? 'Quân Đỏ 🔴 (Đi trước)'
          : state.type === 'noitu'
            ? '👤 Bạn'
            : '⚓ Hạm đội của bạn';
    const safeName = String(p.name || 'KTV').replace(
      /[&<>"']/g,
      (ch) =>
        ({
          '&': '&amp;',
          '<': '&lt;',
          '>': '&gt;',
          '"': '&quot;',
          "'": '&#39;',
        })[ch]
    );
    root().innerHTML = `<div class="games-shell g-arena-container ${arenaClass} ai-game-shell ai-${state.type}">
      <div class="g-arena-top-bar">
        <div class="g-arena-title"><span>${title}</span><span class="g-arena-code-pill">${state.mode === 'free' ? '🎮 LUYỆN TẬP' : '🤖 ĐẤU THƯỞNG'}</span><span class="g-arena-stake">${state.mode === 'free' ? 'MIỄN PHÍ · KHÔNG GIỚI HẠN' : `Ⓥ PHÍ ${state.fee} · THƯỞNG ${state.reward}`}</span></div>
        <div class="g-arena-actions"><span class="ai-wallet" data-viscoin-balance>${wallet().unlimited ? '∞ VisCoin' : `${balance} VisCoin`}</span><button class="btn btn-red" onclick="leaveAiGame()">🚪 Rời ván</button></div>
      </div>
      <div class="g-arena-status-strip"><div class="g-match-status-text">${status}</div></div>
      <div class="g-arena-grid"><div class="g-arena-main">
        <div class="g-player-card ${state.turn === 2 && !state.result ? 'turn' : ''}">
          <div class="g-player-info"><div class="ai-avatar">🤖</div><div class="g-player-name"><strong>${state.type === 'noitu' ? 'AI Nối Từ' : 'Máy Hải Hồ'}</strong><small>${state.turn === 2 && !state.result ? '👉 Đang suy nghĩ nước đi...' : '⏳ Chờ lượt'}</small></div></div>
          <div class="g-player-symbol-badge black">${machineSymbol}</div>
        </div>
        <div class="g-board-stage ai-board-stage">${boardHtml}</div>
        <div class="g-player-card ${state.turn === 1 && !state.result ? 'turn' : ''}">
          <div class="g-player-info"><div class="ai-avatar">${avatar(p)}</div><div class="g-player-name"><strong>${safeName} (BẠN)</strong><small>${state.turn === 1 && !state.result ? '👉 ĐẾN LƯỢT BẠN ĐI!' : '⏳ Đợi máy đi'}</small><span class="ai-player-balance" data-viscoin-balance>${wallet().unlimited ? '∞ VisCoin' : `${balance} VisCoin`}</span></div></div>
          <div class="g-player-symbol-badge red">${humanSymbol}</div>
        </div>
      </div></div>
      ${state.result
        ? `<div class="ai-result ${state.result}">
        <strong>${state.result === 'win' ? '🏆 BẠN THẮNG' : state.result === 'draw' ? '🤝 HÒA' : '💔 BẠN THUA'}</strong>
        <span>${state.mode === 'free' ? 'Ván luyện tập không cộng hoặc trừ VisCoin' : state.result === 'win' ? `Nhận tổng ${state.reward} VisCoin` : state.result === 'draw' ? 'Đã hoàn 20 VisCoin' : 'Phí ván đấu là 20 VisCoin'}</span>
        <div><button onclick="aiPlayAgain()">↻ Chơi ván mới</button><button onclick="leaveAiGame()">Về sảnh</button></div>
      </div>`
        : ''
      }
    </div>`;
  }

  function render() {
    if (!state || !root()) return;
    save();
    if (state.type === 'caro') renderCaro();
    else if (state.type === 'xiangqi') renderXiangqi();
    else if (state.type === 'noitu') renderNoitu();
    else renderBattle();
  }

  function renderNoitu() {
    const history = state.history || [];
    const humanCount = history.filter((h) => !h.isAi).length;
    const targetCount = state.targetCount || 30;
    const currentMilestone = humanCount >= 30 ? 500 : humanCount >= 20 ? 300 : humanCount >= 10 ? 100 : 0;
    const lastSyl = state.lastSyllable
      ? state.lastSyllable.toUpperCase()
      : 'TỰ DO';
    const difficulty = normalizeNoituDifficulty(state.difficulty);
    const hintsRemaining = Math.max(0, 3 - (Number(state.hintsUsed) || 0));

    const historyHtml = history
      ? history
        .map(
          (item) => {
            if (!item.definition && !item.fetching) {
              fetchAiWordDefinition(item);
            }
            return `
        <div class="noitu-feed-item ${item.isAi ? 'ai' : 'own'}">
          <div class="noitu-feed-header" style="display: flex; align-items: baseline; gap: 6px;">
            <span class="noitu-feed-user">${item.isStarter ? '🎲 Từ khởi đầu' : item.isAi ? '🤖 AI Nối Từ' : '👤 Bạn'}:</span>
            <b class="noitu-feed-word">${item.word}</b>
            <button class="noitu-word-report" onclick='reportAiNoituWord(${JSON.stringify(item.word)})' title="Báo từ chưa phù hợp">⚑</button>
          </div>
          ${item.definition ? `<div class="noitu-feed-definition">Nghĩa: ${item.definition}</div>` : ''}
        </div>
      `;
          }
        )
        .join('')
      : `<div class="game-empty">Chưa có từ nào. Nhập từ ghép 2 âm tiết để khởi đầu ván!</div>`;

    const body = `
      <div class="noitu-arena">
        <div class="noitu-status-strip">
          <div class="noitu-target-badge">
            <small>ÂM TIẾT CẦN NỐI TIẾP</small>
            <strong>${lastSyl}</strong>
          </div>
          <div class="noitu-progress-badge">
            <small>TIẾN ĐỘ & MỐC THƯỞNG</small>
            <strong>${humanCount}/${targetCount} từ • ${currentMilestone}Ⓥ</strong>
            <em>AI ${noituDifficultyLabel(difficulty)} · Còn ${hintsRemaining}/3 gợi ý</em>
          </div>
        </div>

        <div class="noitu-milestone-bar">
          <span class="${humanCount >= 10 ? 'achieved' : ''}">🎯 10 từ (+100Ⓥ)</span>
          <span class="${humanCount >= 20 ? 'achieved' : ''}">🎯 20 từ (+300Ⓥ)</span>
          <span class="${humanCount >= 30 ? 'achieved' : ''}">🏆 30 từ (+500Ⓥ MAX)</span>
        </div>

        ${state.result ? `<div class="noitu-result-summary">
          <strong>${state.result === 'win' ? '🏆 Chiến thắng' : state.result === 'draw' ? '🤝 Hòa' : '💪 Chưa chinh phục được'}</strong>
          <span>${humanCount} từ hợp lệ · ${history.length} mắt xích · AI ${noituDifficultyLabel(difficulty)} · ${Number(state.hintsUsed) || 0} gợi ý</span>
        </div>` : ''}

        <div class="noitu-feed-container" id="aiNoituFeed">
          ${historyHtml}
        </div>

        ${!state.result && state.turn === 1
        ? `
          <div class="noitu-input-box">
            <input type="text" id="aiNoituInput" placeholder="Nhập từ ghép 2 âm tiết..." onkeydown="if(event.key==='Enter')aiNoituSubmit()">
            <button class="btn btn-primary" onclick="aiNoituSubmit()">GỬI TỪ ➔</button>
            <button class="btn noitu-hint-btn" onclick="aiNoituHint()" ${hintsRemaining <= 0 ? 'disabled' : ''}>💡 GỢI Ý ${hintsRemaining}/3</button>
            <button class="btn btn-red" onclick="window.aiNoituResign()" style="margin-left: 6px; background: #e11d48 !important; border-color: #be185d !important; font-weight: 800">🏳️ CHỊU THUA</button>
          </div>
          <button class="noitu-suggest-btn" onclick="suggestAiNoituWord()">＋ Đề xuất từ còn thiếu</button>
        `
        : ''
      }
      </div>
    `;

    const oldFeed = document.getElementById('aiNoituFeed');
    let wasAtBottom = true;
    let oldScrollTop = 0;
    if (oldFeed) {
      wasAtBottom = oldFeed.scrollHeight - oldFeed.scrollTop - oldFeed.clientHeight < 50;
      oldScrollTop = oldFeed.scrollTop;
    }

    shell(
      body,
      state.result
        ? 'Ván đấu Nối Từ đã kết thúc'
        : state.turn === 1
          ? `👉 Đến lượt BẠN nhập từ bắt đầu bằng "${lastSyl}"`
          : '⏳ AI Nối Từ đang suy nghĩ tìm nước hóc đối đáp...'
    );

    const feed = document.getElementById('aiNoituFeed');
    if (feed) {
      if (wasAtBottom) {
        feed.scrollTop = feed.scrollHeight;
      } else {
        feed.scrollTop = oldScrollTop;
      }
    }

    const input = document.getElementById('aiNoituInput');
    if (input && document.activeElement !== input) {
      input.focus({ preventScroll: true });
    }
  }

  window.aiNoituSubmit = function () {
    if (!state || state.type !== 'noitu' || state.turn !== 1 || state.result)
      return;
    const input = document.getElementById('aiNoituInput');
    const rawWord = input ? input.value : '';
    if (!rawWord) return;

    const dict = window.NoiTuDict;
    if (!dict) {
      return toast('Lỗi hệ thống: Không tải được từ điển tiếng Việt!', 'error');
    }
    const word = dict.normalize(rawWord);
    const syls = dict.getSyllables(word);

    if (!syls || syls.length !== 2) {
      return toast('Từ phải bao gồm đúng 2 âm tiết!', 'warn');
    }

    if (syls[0] === syls[1]) {
      return toast('Không được chơi từ có hai âm tiết giống nhau (ví dụ: gì gì, đi đi)!', 'warn');
    }

    if (state.lastSyllable) {
      const expected = dict.normalize(state.lastSyllable);
      if (syls[0] !== expected) {
        return toast(
          `Từ phải bắt đầu bằng âm "${state.lastSyllable.toUpperCase()}"!`,
          'warn'
        );
      }
    }

    if (state.lastWord) {
      const lastSyls = dict.getSyllables(state.lastWord);
      if (lastSyls && syls[1] === lastSyls[0]) {
        return toast(
          `Không được chơi từ đảo ngược của từ trước đó ("${state.lastWord}")!`,
          'warn'
        );
      }
    }

    state.usedWords ||= {};
    if (state.usedWords[word]) {
      return toast(`Từ "${word}" đã được sử dụng trong ván này!`, 'warn');
    }

    if (!dict.isValidWord(word)) {
      return toast(`Từ "${word}" không có trong từ điển tiếng Việt!`, 'warn');
    }

    state.usedWords[word] = true;
    state.lastWord = word;
    state.lastSyllable = syls[1];
    state.moves++;
    state.history ||= [];
    state.history.push({ word, isAi: false, timestamp: Date.now() });

    const humanCount = state.history.filter((h) => !h.isAi).length;
    if (humanCount >= 30) {
      state.reward = 500;
      render();
      return finish('win');
    } else if (humanCount === 20) {
      toast('🎉 Xuất sắc! Đạt mốc 20 từ (Thưởng 300 VisCoin)!', 'success');
      state.reward = 300;
    } else if (humanCount === 10) {
      toast('🎉 Giỏi lắm! Đạt mốc 10 từ (Thưởng 100 VisCoin)!', 'success');
      state.reward = 100;
    }

    state.turn = 2;
    render();

    setTimeout(machineNoituTurn, 600 + Math.random() * 600);
  };

  window.aiNoituHint = function () {
    if (!state || state.type !== 'noitu' || state.turn !== 1 || state.result) return;
    if ((Number(state.hintsUsed) || 0) >= 3)
      return toast('Bạn đã dùng hết 3 lượt gợi ý trong ván này.', 'warn');
    const dict = window.NoiTuDict;
    if (!dict) return;
    const used = new Set(Object.keys(state.usedWords || {}));
    const candidates = dict
      .getValidNextWords(state.lastSyllable, used)
      .filter((word) => {
        const syls = dict.getSyllables(word);
        return syls && syls[0] !== syls[1] && !dict.isDeadEnd(syls[1]);
      })
      .slice(0, 3);
    if (!candidates.length) return toast('Không còn gợi ý an toàn cho âm này.', 'warn');
    state.hintsUsed = (Number(state.hintsUsed) || 0) + 1;
    save();
    toast(`Gợi ý: ${candidates.join(' · ')}`, 'info');
    render();
  };

  async function sendNoituFeedback(kind, word, context) {
    const normalized = window.NoiTuDict?.normalize(word);
    if (!normalized || window.NoiTuDict?.getSyllables(normalized)?.length !== 2)
      return toast('Vui lòng nhập đúng một từ gồm 2 âm tiết.', 'warn');
    try {
      const throttleKey = 'visnam_noitu_feedback_at';
      const lastSent = Number(localStorage.getItem(throttleKey) || 0);
      if (Date.now() - lastSent < 5000)
        return toast('Bạn vừa gửi phản hồi, vui lòng chờ vài giây.', 'warn');
      await (await waitDb()).submitNoituFeedback({
        kind,
        word: normalized,
        context,
        ...profile(),
      });
      localStorage.setItem(throttleKey, String(Date.now()));
      toast(kind === 'report' ? 'Đã ghi nhận báo cáo từ.' : 'Đã gửi từ đề xuất để duyệt.', 'success');
    } catch (error) {
      toast(error?.message || 'Không thể gửi phản hồi.', 'warn');
    }
  }

  window.reportAiNoituWord = async function (word) {
    const ok = typeof window.dlgConfirm === 'function'
      ? await window.dlgConfirm(`Báo từ “${word}” là chưa phù hợp?`, { title: '⚑ Báo từ sai' })
      : confirm(`Báo từ “${word}” là chưa phù hợp?`);
    if (ok) sendNoituFeedback('report', word, `ai:${state?.id || ''}`);
  };

  window.suggestAiNoituWord = function () {
    const word = prompt(`Đề xuất từ ghép 2 âm tiết bắt đầu bằng “${state?.lastSyllable || ''}”:`, '');
    if (word) sendNoituFeedback('suggest', word, `ai:${state?.id || ''}`);
  };

  window.aiNoituResign = async function () {
    if (!state || state.type !== 'noitu' || state.result) return;
    const confirmed = typeof window.dlgConfirm === 'function'
      ? await window.dlgConfirm('Bạn có chắc chắn muốn chịu thua và kết thúc ván đấu này?', { title: '🏳️ Chịu thua' })
      : confirm('Bạn có chắc chắn muốn chịu thua và kết thúc ván đấu này?');
    if (!confirmed) return;
    return finish('loss');
  };

  function machineNoituTurn() {
    if (!state || state.type !== 'noitu' || state.result) return;
    const dict = window.NoiTuDict;
    if (!dict) return;

    const usedSet = new Set(Object.keys(state.usedWords || {}));
    if (state.lastWord) {
      const lastSyls = dict.getSyllables(state.lastWord);
      if (lastSyls) {
        const reverseWord = `${lastSyls[1]} ${lastSyls[0]}`;
        usedSet.add(reverseWord);
      }
    }

    const candidates = dict.getValidNextWords(state.lastSyllable, usedSet).filter(word => {
      const syls = dict.getSyllables(word);
      return syls && syls[0] !== syls[1];
    });
    if (!candidates || !candidates.length) {
      toast('Máy AI bị gài vào thế bí! Bạn đã giành chiến thắng 🎉', 'success');
      return finish('win');
    }

    const evaluated = candidates.map(word => {
      const syls = dict.getSyllables(word);
      const nextOptions = syls ? dict.getValidNextWords(syls[1], usedSet) : [];
      return { word, count: nextOptions.length };
    });

    const humanCount = state.history.filter((h) => !h.isAi).length;
    const difficulty = normalizeNoituDifficulty(state.difficulty);
    let aiWord = null;

    if (difficulty === 'easy') {
      // DỄ (Dưới 10 từ): Tránh các từ bí (count === 0).
      // Ưu tiên chọn từ tạo ra nhiều lựa chọn tiếp theo cho người chơi (count >= 3).
      const easyPool = evaluated.filter(e => e.count >= 3);
      const fallbackPool = evaluated.filter(e => e.count > 0);
      const pool = easyPool.length ? easyPool : (fallbackPool.length ? fallbackPool : evaluated);
      aiWord = pool[Math.floor(Math.random() * pool.length)].word;
    }
    else if (difficulty === 'normal') {
      // KHÓ DẦN (Mốc 10 - 20 từ): Bắt đầu gài từ bí (35% cơ hội dùng từ bí count === 0).
      // Nếu không dùng từ bí, ưu tiên chọn các từ khó (ít hơn hoặc bằng 2 lựa chọn tiếp theo cho người chơi).
      const deadEnds = evaluated.filter(e => e.count === 0);
      if (deadEnds.length > 0 && Math.random() < Math.min(0.4, 0.12 + humanCount * 0.012)) {
        aiWord = deadEnds[Math.floor(Math.random() * deadEnds.length)].word;
      } else {
        const hardPool = evaluated.filter(e => e.count <= 2 && e.count > 0);
        const fallbackPool = evaluated.filter(e => e.count > 0);
        const pool = hardPool.length ? hardPool : (fallbackPool.length ? fallbackPool : evaluated);
        aiWord = pool[Math.floor(Math.random() * pool.length)].word;
      }
    }
    else {
      // KHÓ HƠN (Mốc 20 - 30 từ): Gài bí cực mạnh (70% cơ hội dùng từ bí count === 0).
      // Nếu không dùng từ bí, chọn từ có ít lựa chọn tiếp theo nhất (top 2 từ khó nhất).
      const deadEnds = evaluated.filter(e => e.count === 0);
      if (deadEnds.length > 0 && Math.random() < Math.min(0.85, 0.55 + humanCount * 0.01)) {
        aiWord = deadEnds[Math.floor(Math.random() * deadEnds.length)].word;
      } else {
        evaluated.sort((a, b) => a.count - b.count);
        const hardest = evaluated.slice(0, Math.min(2, evaluated.length));
        aiWord = hardest[Math.floor(Math.random() * hardest.length)].word;
      }
    }

    const syls = dict.getSyllables(aiWord);
    state.usedWords[aiWord] = true;
    state.lastWord = aiWord;
    state.lastSyllable = syls[1];
    state.moves++;
    state.history ||= [];
    const newItem = { word: aiWord, isAi: true, timestamp: Date.now() };
    state.history.push(newItem);

    state.turn = 1;
    render();
    fetchAiWordDefinition(newItem);
  }

  function caroWin(board, index, mark) {
    const r = Math.floor(index / 15),
      c = index % 15;
    return [
      [1, 0],
      [0, 1],
      [1, 1],
      [1, -1],
    ].some(([dr, dc]) => {
      let a = 0,
        b = 0;
      for (let n = 1; n < 15; n++) {
        const rr = r - dr * n,
          cc = c - dc * n;
        if (
          rr < 0 ||
          rr >= 15 ||
          cc < 0 ||
          cc >= 15 ||
          board[rr * 15 + cc] !== mark
        )
          break;
        a++;
      }
      for (let n = 1; n < 15; n++) {
        const rr = r + dr * n,
          cc = c + dc * n;
        if (
          rr < 0 ||
          rr >= 15 ||
          cc < 0 ||
          cc >= 15 ||
          board[rr * 15 + cc] !== mark
        )
          break;
        b++;
      }
      if (a + b + 1 < 5) return false;
      const ends = [
        [r - dr * (a + 1), c - dc * (a + 1)],
        [r + dr * (b + 1), c + dc * (b + 1)],
      ];
      const blocked = ends.map(
        ([rr, cc]) =>
          rr < 0 ||
          rr >= 15 ||
          cc < 0 ||
          cc >= 15 ||
          (board[rr * 15 + cc] !== '0' && board[rr * 15 + cc] !== mark)
      );
      return !(blocked[0] && blocked[1]);
    });
  }

  function caroLineScore(board, index, mark) {
    const r = Math.floor(index / 15),
      c = index % 15;
    return [
      [1, 0],
      [0, 1],
      [1, 1],
      [1, -1],
    ].reduce((sum, [dr, dc]) => {
      let count = 1,
        open = 0;
      for (const sign of [-1, 1]) {
        for (let n = 1; n < 5; n++) {
          const rr = r + dr * n * sign,
            cc = c + dc * n * sign;
          if (rr < 0 || rr >= 15 || cc < 0 || cc >= 15) break;
          const v = board[rr * 15 + cc];
          if (v === mark) count++;
          else {
            if (v === '0') open++;
            break;
          }
        }
      }
      return (
        sum +
        ([0, 8, 55, 700, 9000, 100000][Math.min(5, count)] || 0) *
        (open ? 1 : 0.25)
      );
    }, 0);
  }

  function chooseCaro() {
    const board = state.board.split('');
    const empty = board
      .map((v, i) => (v === '0' ? i : -1))
      .filter((i) => i >= 0);
    for (const mark of ['2', '1'])
      for (const i of empty) {
        board[i] = mark;
        const win = caroWin(board, i, mark);
        board[i] = '0';
        if (win) return i;
      }
    const occupied = board
      .map((v, i) => (v !== '0' ? i : -1))
      .filter((i) => i >= 0);
    const candidates = empty.filter(
      (i) =>
        !occupied.length ||
        occupied.some(
          (j) =>
            Math.max(
              Math.abs(Math.floor(i / 15) - Math.floor(j / 15)),
              Math.abs((i % 15) - (j % 15))
            ) <= 2
        )
    );
    return (candidates.length ? candidates : empty).sort((a, b) => {
      const score = (i) =>
        caroLineScore(board, i, '2') * 1.15 +
        caroLineScore(board, i, '1') +
        30 -
        Math.hypot(Math.floor(i / 15) - 7, (i % 15) - 7);
      return score(b) - score(a) + (Math.random() - 0.5) * 4;
    })[0];
  }

  function renderCaro() {
    const cells = state.board
      .split('')
      .map(
        (v, i) =>
          `<button class="caro-cell ${v === '1' ? 'p1' : v === '2' ? 'p2' : ''} ${state.lastMove === i ? 'last' : ''}" onclick="aiCaroCell(${i})" ${state.turn !== 1 || state.result || v !== '0' ? 'disabled' : ''}>${v === '1' ? '×' : v === '2' ? '○' : ''}</button>`
      )
      .join('');
    shell(
      `<div class="caro-board">${cells}</div>`,
      state.result
        ? 'Ván đấu đã kết thúc'
        : state.turn === 1
          ? '👉 Đến lượt BẠN đi!'
          : '⏳ Đợi Máy Hải Hồ suy nghĩ...'
    );
  }

  window.aiCaroCell = function (index) {
    if (!state || state.type !== 'caro' || state.turn !== 1 || state.result)
      return;
    const b = state.board.split('');
    if (b[index] !== '0') return;
    b[index] = '1';
    state.board = b.join('');
    state.lastMove = index;
    state.moves++;
    if (caroWin(b, index, '1')) return finish('win');
    if (!b.includes('0')) return finish('draw');
    state.turn = 2;
    render();
    setTimeout(() => {
      if (!state || state.result) return;
      const i = chooseCaro(),
        next = state.board.split('');
      next[i] = '2';
      state.board = next.join('');
      state.lastMove = i;
      state.moves++;
      if (caroWin(next, i, '2')) return finish('loss');
      if (!next.includes('0')) return finish('draw');
      state.turn = 1;
      render();
    }, 450);
  };

  function applyXq(board, move) {
    const b = board.split('');
    b[move.to] = b[move.from];
    b[move.from] = '.';
    return b.join('');
  }
  function xqValue(piece) {
    return (
      { K: 100000, R: 900, C: 470, H: 420, E: 210, A: 210, P: 120 }[
      String(piece).toUpperCase()
      ] || 0
    );
  }
  function xqEvaluate(board) {
    const b = board.split('');
    let score = 0;
    b.forEach((piece, index) => {
      if (piece === '.') return;
      const black = piece === piece.toLowerCase(),
        row = Math.floor(index / 9),
        col = index % 9;
      let value = xqValue(piece);
      const kind = piece.toLowerCase();
      if (kind === 'p') {
        const advance = black ? row : 9 - row;
        value +=
          advance * 7 + ((black && row >= 5) || (!black && row <= 4) ? 45 : 0);
      } else if (kind === 'h')
        value += (4 - Math.abs(col - 4)) * 7 + (4.5 - Math.abs(row - 4.5)) * 3;
      else if (kind === 'r') value += (4 - Math.abs(col - 4)) * 3;
      else if (kind === 'c') value += (4 - Math.abs(col - 4)) * 4;
      score += (black ? 1 : -1) * value;
    });
    return score;
  }
  function xqMoveRisk(board, move, replies) {
    const before = board.split('');
    const moving = before[move.from],
      captured = before[move.to];
    const movingValue = xqValue(moving),
      capturedValue = xqValue(captured);
    const canBeTaken = (replies || []).some((reply) => reply.to === move.to);
    if (!canBeTaken) return 0;

    // Lối chơi cẩn trọng: một quân vừa đi tới ô có thể bị bắt ngay được
    // xem là quân treo. Đổi quân chỉ được chấp nhận khi thực sự có lời.
    if (captured === '.') return movingValue * 4;
    const exchangeLoss = movingValue - capturedValue;
    if (exchangeLoss > 0) return movingValue * 1.8 + exchangeLoss * 14;
    if (exchangeLoss === 0) return movingValue * 0.35;
    return Math.max(0, movingValue * 0.12 + exchangeLoss * 2);
  }
  function xqThreatSummary(board, attackerMoves) {
    const pieces = String(board).split('');
    const threatened = new Map();
    for (const move of attackerMoves || []) {
      const target = pieces[move.to];
      if (target === '.' || target === target.toUpperCase()) continue;
      const value = xqValue(target);
      if (value > 0)
        threatened.set(move.to, Math.max(value, threatened.get(move.to) || 0));
    }
    const values = [...threatened.values()].sort((a, b) => b - a);
    return {
      max: values[0] || 0,
      total: values.reduce((sum, value) => sum + value, 0),
      count: values.length,
      cost:
        (values[0] || 0) * 2 +
        values.slice(1).reduce((sum, value) => sum + value * 0.35, 0),
    };
  }
  function chooseXq() {
    const moves = window.GameDB.xiangqiMoves(state.board, 2);
    if (!moves.length) return null;
    const b = state.board.split('');
    const dangerBefore = xqThreatSummary(
      state.board,
      window.GameDB.xiangqiMoves(state.board, 1)
    );
    const winning = moves.find((m) => b[m.to] === 'K');
    if (winning) return winning;
    return moves
      .map((m) => {
        const next = applyXq(state.board, m);
        const replies = window.GameDB.xiangqiMoves(next, 1);
        if (!replies.length) return { m, score: 1e8 };
        const dangerAfter = xqThreatSummary(next, replies);
        let score = Infinity;
        for (const reply of replies) {
          const after = applyXq(next, reply);
          score = Math.min(
            score,
            after.includes('k') ? xqEvaluate(after) : -1e9
          );
        }
        score -= xqMoveRisk(state.board, m, replies);
        // Tránh bỏ mặc quân đang bị bắt và tránh một nước đi làm hở thêm
        // Xe/Pháo/Mã ở nơi khác. Cứu được quân giá trị cao được ưu tiên rõ rệt.
        score -= dangerAfter.cost * 1.15 + dangerAfter.count * 18;
        score += Math.max(0, dangerBefore.cost - dangerAfter.cost) * 0.85;
        score += xqValue(b[m.to]) * 0.15;
        // Trong khai cuộc không cho Pháo lao sâu chỉ để đổi lấy Mã/Tượng.
        if (
          state.moves < 12 &&
          b[m.from].toLowerCase() === 'c' &&
          Math.floor(m.to / 9) >= 7 &&
          xqValue(b[m.to]) < xqValue(b[m.from])
        ) {
          score -= 1800;
        }
        if (b[m.from].toLowerCase() === 'k') score -= 8;
        score += (Math.random() - 0.5) * 1.5;
        return { m, score };
      })
      .sort((a, b) => b.score - a.score)[0].m;
  }

  function renderXiangqi() {
    const b = state.board.split('');
    const legal =
      selected === null
        ? new Set()
        : new Set(
          (window.GameDB.xiangqiMoves(state.board, 1) || [])
            .filter((m) => m.from === selected)
            .map((m) => m.to)
        );
    const cells = b
      .map(
        (p, i) =>
          `<button class="xiangqi-cell ${selected === i ? 'selected' : ''} ${legal.has(i) ? 'valid-move' : ''}" onclick="aiXqCell(${i})">${p === '.' ? '' : `<span class="xiangqi-piece ${p === p.toLowerCase() ? 'black' : ''}">${PIECES[p]}</span>`}</button>`
      )
      .join('');
    shell(
      `<div class="xiangqi-board-wrapper"><div class="xiangqi-board"><div class="xiangqi-line-layer"><div class="xiangqi-river-gap"><span>楚 河</span><span>漢 界</span></div><div class="xiangqi-palace top"></div><div class="xiangqi-palace bottom"></div></div><div class="xiangqi-nodes">${cells}</div></div></div>`,
      state.result
        ? 'Ván đấu đã kết thúc'
        : state.turn === 1
          ? '👉 Đến lượt BẠN đi quân Đỏ'
          : '⏳ Đợi Máy Hải Hồ suy nghĩ...'
    );
  }

  window.aiXqCell = function (index) {
    if (!state || state.type !== 'xiangqi' || state.turn !== 1 || state.result)
      return;
    const b = state.board.split(''),
      p = b[index];
    if (p !== '.' && p === p.toUpperCase()) {
      selected = index;
      return render();
    }
    if (selected === null) return;
    const move = (window.GameDB.xiangqiMoves(state.board, 1) || []).find(
      (m) => m.from === selected && m.to === index
    );
    if (!move) {
      selected = null;
      toast(
        'Không thể đi nước này: quân đang bị ghim, nước đi làm Tướng bị chiếu hoặc không đúng luật.',
        'warn'
      );
      return render();
    }
    state.board = applyXq(state.board, move);
    selected = null;
    state.moves++;
    if (!state.board.includes('k')) return finish('win');
    if (!window.GameDB.xiangqiMoves(state.board, 2).length)
      return finish('win');
    state.turn = 2;
    render();
    setTimeout(() => {
      if (!state || state.result) return;
      const ai = chooseXq();
      if (!ai) return finish('win');
      state.board = applyXq(state.board, ai);
      state.moves++;
      if (!state.board.includes('K')) return finish('loss');
      if (!window.GameDB.xiangqiMoves(state.board, 1).length)
        return finish('loss');
      state.turn = 1;
      render();
    }, 650);
  };

  function fleetCell(fleet, index) {
    return (fleet || []).find((s) => s.cells.includes(index));
  }
  function allSunk(fleet, shots) {
    return fleet.every((s) => s.cells.every((c) => shots[c] === 'hit'));
  }
  function battleShipsOverlay(fleet, visible) {
    if (!visible) return '';
    return (fleet || [])
      .map((ship) => {
        const first = Math.min(...ship.cells.map(Number));
        const row = Math.floor(first / 12),
          col = first % 12;
        const horizontal =
          ship.cells.length < 2 ||
          Math.floor(ship.cells[0] / 12) === Math.floor(ship.cells[1] / 12);
        return `<div class="battle-ship-slot ai-vector-ship ${horizontal ? 'horizontal' : 'vertical'}" style="--r:${row};--c:${col};--len:${ship.length}"><span>🚢</span></div>`;
      })
      .join('');
  }
  function battleGrid(target) {
    const shots = target ? state.humanShots : state.aiShots;
    const fleet = target ? state.aiFleet : state.humanFleet;
    const showFleet = !target || !!state.result;
    return `<div class="battle-grid-wrap"><div class="battle-grid">${Array.from(
      { length: 144 },
      (_, i) => {
        const shot = shots[i],
          ship = fleetCell(fleet, i),
          reef = state.reefs.includes(i);
        const visible = showFleet && !!ship;
        const placingClick = !target && state.status === 'placing';
        return `<button class="battle-cell ${shot || ''} ${reef ? 'reef' : ''} ${visible ? 'occupied' : ''}" onclick="${target ? `aiBattleShot(${i})` : placingClick ? `aiBattlePlace(${i})` : ''}" ${(target && state.turn === 1 && !state.result && !shot && !reef) || placingClick ? '' : 'disabled'}>${reef ? '🪨' : shot === 'hit' ? '💥' : shot === 'miss' ? '•' : ''}</button>`;
      }
    ).join('')}</div>${battleShipsOverlay(fleet, showFleet)}</div>`;
  }
  function renderBattle() {
    const board =
      state.status === 'placing'
        ? `<div class="battle-placement"><div class="battle-tools"><strong>⚓ BỐ TRÍ HẠM ĐỘI BÍ MẬT</strong><div class="battle-fleet-picker">${[2, 3, 4, 5].map((len) => `<button class="${Number(state.placingLength) === len ? 'active' : ''} ${(state.humanFleet || []).some((s) => Number(s.length) === len) ? 'done' : ''}" onclick="aiBattleSelect(${len})">🚢 Tàu ${len} ô ${(state.humanFleet || []).some((s) => Number(s.length) === len) ? '✓' : ''}</button>`).join('')}</div><div class="games-actions"><button class="btn" onclick="aiBattleRotate()">↻ Hướng: ${state.placingHorizontal ? 'Ngang' : 'Dọc'}</button><button class="btn" onclick="aiBattleShuffle()">🎲 Xếp ngẫu nhiên</button><button class="btn" onclick="aiBattleReset()">🗑 Xếp lại</button><button class="btn btn-primary" onclick="aiBattleReady()" ${(state.humanFleet || []).length === 4 ? '' : 'disabled'}>✓ SẴN SÀNG</button></div><small>Chọn tàu rồi bấm lên vùng biển để đặt, giống chế độ đấu người.</small></div>${battleGrid(false)}</div>`
        : `<div class="battle-fight-wrap"><div class="battle-dual"><div><h4>🛡 VÙNG BIỂN CỦA BẠN</h4>${battleGrid(false)}</div><div><h4>🎯 VÙNG BIỂN MÁY HẢI HỒ</h4>${battleGrid(true)}</div></div></div>`;
    shell(
      board,
      state.status === 'placing'
        ? '⚓ Hai bên đang bí mật bố trí hạm đội…'
        : state.result
          ? 'Trận hải chiến đã kết thúc'
          : state.turn === 1
            ? '👉 Đến lượt BẠN khai hỏa!'
            : '⏳ Đợi Máy Hải Hồ khai hỏa...'
    );
  }
  window.aiBattleSelect = (len) => {
    if (state?.status !== 'placing') return;
    state.placingLength = Number(len);
    render();
  };
  window.aiBattleRotate = () => {
    if (state?.status !== 'placing') return;
    state.placingHorizontal = !state.placingHorizontal;
    render();
  };
  window.aiBattleReset = () => {
    if (state?.status !== 'placing') return;
    state.humanFleet = [];
    render();
  };
  window.aiBattleShuffle = () => {
    if (state?.status !== 'placing') return;
    state.humanFleet = randomFleet(state.reefs);
    render();
  };
  window.aiBattlePlace = (index) => {
    if (state?.status !== 'placing') return;
    const clicked = fleetCell(state.humanFleet, index);
    if (clicked) {
      state.placingLength = clicked.length;
      state.humanFleet = state.humanFleet.filter((s) => s !== clicked);
      return render();
    }
    const len = Number(state.placingLength) || 5;
    const previous = state.humanFleet.find((s) => Number(s.length) === len);
    const remaining = state.humanFleet.filter((s) => Number(s.length) !== len);
    const row = Math.floor(index / 12),
      col = index % 12;
    const cells = Array.from(
      { length: len },
      (_, n) => index + (state.placingHorizontal ? n : n * 12)
    );
    const invalid =
      (state.placingHorizontal && col + len > 12) ||
      (!state.placingHorizontal && row + len > 12);
    const blocked = new Set([
      ...state.reefs,
      ...remaining.flatMap((s) => s.cells),
    ]);
    if (invalid || cells.some((c) => blocked.has(c)))
      return toast('Không thể đặt tàu tại vị trí này.', 'warn');
    state.humanFleet = [...remaining, { length: len, cells }];
    const next = [5, 4, 3, 2].find(
      (n) => !state.humanFleet.some((s) => Number(s.length) === n)
    );
    if (next) state.placingLength = next;
    render();
  };
  window.aiBattleReady = () => {
    if (state?.status !== 'placing' || (state.humanFleet || []).length !== 4)
      return;
    state.status = 'playing';
    state.turn = 1;
    render();
  };
  function chooseBattleShot() {
    const available = Array.from({ length: 144 }, (_, i) => i).filter(
      (i) => !state.aiShots[i] && !state.reefs.includes(i)
    );
    rebuildBattleTargets();
    const queued = (state.aiTargets || []).filter((i) => available.includes(i));
    if (queued.length) return queued[0];
    const sunkLengths = (state.humanFleet || [])
      .filter((ship) => ship.cells.every((c) => state.aiShots[c] === 'hit'))
      .map((ship) => Number(ship.length));
    const remaining = [5, 4, 3, 2].filter(
      (length) => !sunkLengths.includes(length)
    );
    const scores = new Map(available.map((i) => [i, 0]));
    for (const length of remaining) {
      for (const horizontal of [true, false]) {
        for (let row = 0; row < 12; row++)
          for (let col = 0; col < 12; col++) {
            if (
              (horizontal && col + length > 12) ||
              (!horizontal && row + length > 12)
            )
              continue;
            const cells = Array.from(
              { length },
              (_, n) =>
                (row + (horizontal ? 0 : n)) * 12 + col + (horizontal ? n : 0)
            );
            if (
              cells.some(
                (i) => state.reefs.includes(i) || state.aiShots[i] === 'miss'
              )
            )
              continue;
            cells.forEach((i) => {
              if (scores.has(i)) scores.set(i, scores.get(i) + 1);
            });
          }
      }
    }
    return available.sort(
      (a, b) =>
        (scores.get(b) || 0) -
        (scores.get(a) || 0) +
        (Math.random() - 0.5) * 0.2
    )[0];
  }
  function battleNeighbors(index) {
    const row = Math.floor(index / 12),
      col = index % 12,
      out = [];
    if (row > 0) out.push(index - 12);
    if (row < 11) out.push(index + 12);
    if (col > 0) out.push(index - 1);
    if (col < 11) out.push(index + 1);
    return out;
  }
  function rebuildBattleTargets() {
    const hunt = state.aiHunt;
    if (!hunt?.hits?.length) {
      state.aiTargets = [];
      return;
    }
    const hits = [...new Set(hunt.hits)].sort((a, b) => a - b);
    let targets = [];
    if (
      hits.length >= 2 &&
      hits.every((i) => Math.floor(i / 12) === Math.floor(hits[0] / 12))
    ) {
      const row = Math.floor(hits[0] / 12),
        min = Math.min(...hits),
        max = Math.max(...hits);
      if (min % 12 > 0) targets.push(min - 1);
      if (max % 12 < 11) targets.push(max + 1);
      targets = targets.filter((i) => Math.floor(i / 12) === row);
    } else if (hits.length >= 2 && hits.every((i) => i % 12 === hits[0] % 12)) {
      const min = Math.min(...hits),
        max = Math.max(...hits);
      if (min >= 12) targets.push(min - 12);
      if (max < 132) targets.push(max + 12);
    } else targets = battleNeighbors(hits[0]);
    state.aiTargets = targets.filter(
      (i) => !state.aiShots[i] && !state.reefs.includes(i)
    );
  }
  window.aiBattleShot = function (index) {
    if (
      !state ||
      state.type !== 'battleship' ||
      state.status !== 'playing' ||
      state.turn !== 1 ||
      state.humanShots[index] ||
      state.reefs.includes(index)
    )
      return;
    const hit = !!fleetCell(state.aiFleet, index);
    state.humanShots[index] = hit ? 'hit' : 'miss';
    state.moves++;
    if (allSunk(state.aiFleet, state.humanShots)) return finish('win');
    if (hit) {
      render();
      return;
    }
    state.turn = 2;
    render();
    setTimeout(machineBattleTurn, 500);
  };
  function machineBattleTurn() {
    if (!state || state.result) return;
    const index = chooseBattleShot(),
      hit = !!fleetCell(state.humanFleet, index);
    state.aiShots[index] = hit ? 'hit' : 'miss';
    state.moves++;
    if (hit) {
      const ship = fleetCell(state.humanFleet, index);
      const sunk = ship?.cells.every((c) => state.aiShots[c] === 'hit');
      if (sunk) {
        state.aiHunt = null;
        state.aiTargets = [];
      } else {
        const hits = state.aiHunt?.hits || [];
        state.aiHunt = { hits: [...new Set([...hits, index])] };
        rebuildBattleTargets();
      }
    }
    state.aiTargets = (state.aiTargets || []).filter((i) => !state.aiShots[i]);
    if (allSunk(state.humanFleet, state.aiShots)) return finish('loss');
    if (hit) {
      render();
      return setTimeout(machineBattleTurn, 420);
    }
    state.turn = 1;
    render();
  }
})();
