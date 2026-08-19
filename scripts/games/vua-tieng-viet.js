(function () {
  'use strict';

  const PUZZLES = [
    ['tử tế', 'Cách sống tốt đẹp'],
    ['khôn ngoan', 'Biết suy xét đúng đắn'],
    ['thâm thúy', 'Sâu sắc, kín đáo'],
    ['uyên bác', 'Hiểu biết sâu rộng'],
    ['quật cường', 'Không chịu khuất phục'],
    ['chính trực', 'Ngay thẳng, công bằng'],
    ['khoan dung', 'Rộng lượng, biết tha thứ'],
    ['tinh tế', 'Khéo léo và nhạy cảm'],
    ['bền bỉ', 'Kiên trì lâu dài'],
    ['nhân hậu', 'Có lòng thương người'],
    ['điềm đạm', 'Bình tĩnh, nhẹ nhàng'],
    ['can đảm', 'Không sợ nguy hiểm'],
    ['kiên cường', 'Vững vàng trước khó khăn'],
    ['minh mẫn', 'Sáng suốt, tỉnh táo'],
    ['mộc mạc', 'Giản dị, tự nhiên'],
    ['chân thành', 'Thật lòng, không giả dối'],
    ['hào hiệp', 'Rộng rãi, sẵn lòng giúp người'],
    ['nhẫn nại', 'Bền lòng chịu đựng'],
    ['lanh lợi', 'Nhanh nhẹn, thông minh'],
    ['khiêm tốn', 'Không tự đề cao mình'],
    ['đoàn kết', 'Cùng chung sức một lòng'],
    ['sáng tạo', 'Làm ra điều mới mẻ'],
    ['trách nhiệm', 'Ý thức làm tròn bổn phận'],
    ['bao dung', 'Biết cảm thông và tha thứ'],
    ['lạc quan', 'Luôn nhìn vào mặt tích cực'],
    ['cần cù', 'Siêng năng, chăm chỉ'],
    ['thẳng thắn', 'Nói rõ ràng, không quanh co'],
    ['chu đáo', 'Quan tâm đầy đủ mọi việc'],
    ['dũng cảm', 'Gan dạ trước nguy hiểm'],
    ['hiếu thảo', 'Kính yêu, chăm sóc cha mẹ'],
    ['nhạy bén', 'Nắm bắt vấn đề nhanh chóng'],
    ['tận tụy', 'Hết lòng với công việc'],
    ['hòa nhã', 'Ôn hòa, lịch thiệp'],
    ['quảng đại', 'Rộng lượng, không nhỏ nhen'],
    ['thận trọng', 'Cân nhắc kỹ trước khi làm'],
    ['quả quyết', 'Dứt khoát trong quyết định'],
    ['kiên định', 'Giữ vững ý chí, lập trường'],
    ['tự trọng', 'Coi trọng phẩm giá của mình'],
    ['trung thực', 'Tôn trọng sự thật'],
    ['đôn hậu', 'Hiền lành và nhân hậu'],
    ['cởi mở', 'Dễ dàng chia sẻ, tiếp nhận'],
    ['nhiệt tình', 'Hăng hái và có trách nhiệm'],
    ['tế nhị', 'Khéo léo trong cách ứng xử'],
    ['đĩnh đạc', 'Đàng hoàng, chững chạc'],
    ['chín chắn', 'Suy nghĩ cẩn thận, trưởng thành'],
    ['linh hoạt', 'Biết thay đổi cho phù hợp'],
    ['giản dị', 'Không cầu kỳ, phô trương'],
    ['hóm hỉnh', 'Vui vẻ và có duyên'],
    ['sắc sảo', 'Nhanh nhạy, nhìn nhận tinh tường'],
    ['đồng cảm', 'Hiểu và chia sẻ cảm xúc'],
    ['vị tha', 'Biết nghĩ và tha thứ cho người khác'],
    ['công bằng', 'Không thiên vị'],
    ['tự tin', 'Tin vào khả năng của mình'],
    ['ham học', 'Có tinh thần tìm tòi kiến thức'],
    ['siêng năng', 'Chăm chỉ làm việc'],
    ['tháo vát', 'Nhanh nhẹn, giỏi xoay xở'],
    ['bình dị', 'Mộc mạc, gần gũi'],
    ['quý trọng', 'Coi trọng và yêu mến'],
    ['nhường nhịn', 'Chịu phần thiệt để giữ hòa khí'],
    ['kỷ luật', 'Tuân theo quy tắc chung'],
    ['sống tử tế', 'Cư xử tốt đẹp với mọi người'],
    ['luôn lạc quan', 'Luôn nhìn vào mặt tích cực'],
    ['giữ chữ tín', 'Tôn trọng điều đã hứa'],
    ['có trách nhiệm', 'Làm tròn phần việc của mình'],
    ['biết sẻ chia', 'Sẵn lòng san sẻ với người khác'],
    ['sống khiêm tốn', 'Không tự đề cao bản thân'],
    ['luôn trung thực', 'Luôn tôn trọng sự thật'],
    ['không bỏ cuộc', 'Kiên trì đến cùng'],
    ['dám nghĩ làm', 'Mạnh dạn biến ý tưởng thành hành động'],
    ['yêu quê hương', 'Gắn bó với nơi mình sinh ra'],
    ['giữ lời hứa', 'Thực hiện điều đã cam kết'],
    ['biết lắng nghe', 'Chú ý tiếp nhận ý kiến người khác'],
    ['sống giản dị', 'Không cầu kỳ hay phô trương'],
    ['học hỏi mãi', 'Không ngừng tiếp thu kiến thức'],
    ['lòng tự trọng', 'Ý thức coi trọng phẩm giá'],
    ['tính kỷ luật', 'Ý thức tuân thủ quy tắc'],
    ['chí công vô tư', 'Hoàn toàn công bằng, không thiên vị'],
    ['tận tâm tận lực', 'Dốc hết lòng và sức lực'],
    ['đồng cam cộng khổ', 'Cùng chia sẻ vui buồn, gian khó'],
    ['ăn ngay nói thật', 'Sống thật thà, không gian dối'],
    ['một lòng một dạ', 'Trước sau tận tâm, không thay đổi'],
    ['có trước có sau', 'Cư xử trọn vẹn, biết điều'],
    ['trên kính dưới nhường', 'Tôn trọng người trên, nhường nhịn người dưới'],
    ['lá lành đùm lá rách', 'Người có điều kiện giúp người khó khăn'],
    ['uống nước nhớ nguồn', 'Biết ơn người tạo ra thành quả'],
    ['ăn quả nhớ kẻ trồng', 'Biết ơn người làm ra thành quả'],
    ['học ăn học nói', 'Rèn cách cư xử đúng mực'],
    ['gần gũi thân thiện', 'Tạo cảm giác dễ mến và cởi mở'],
    ['siêng làm ham học', 'Chăm chỉ lao động và học tập'],
    ['dám nghĩ dám làm', 'Mạnh dạn biến ý tưởng thành hành động'],
    ['sống có trách nhiệm', 'Có ý thức làm tròn bổn phận'],
    ['luôn luôn cố gắng', 'Không ngừng nỗ lực tiến bộ'],
    ['yêu thương con người', 'Có tình cảm tốt đẹp với mọi người'],
    ['giữ gìn phẩm chất', 'Bảo vệ những đức tính tốt đẹp'],
    ['tôn trọng lẫn nhau', 'Biết coi trọng quyền và ý kiến của nhau'],
    ['chia ngọt sẻ bùi', 'Cùng san sẻ niềm vui và khó khăn'],
  ].map((item, id) => ({ id, answer: item[0], clue: item[1] }));

  let wordBankReady = false;
  function ensureWordBank() {
    if (wordBankReady) return;
    wordBankReady = true;
    const existing = new Set(PUZZLES.map(q => normalized(q.answer)));
    const words = window.NoiTuDict?.getAllWords?.(10000) || [];
    for (const answer of words) {
      const clean = normalized(answer);
      if (!existing.has(clean) && clean.split(' ').length >= 2 && clean.split(' ').length <= 4) {
        existing.add(clean);
        PUZZLES.push({ id: PUZZLES.length, answer: clean, clue: '' });
      }
      if (PUZZLES.length >= 10000) break;
    }
  }

  async function lookupMeaning(q) {
    if (q.clue) return q.clue;
    const cacheKey = `gheptu_meaning_${q.answer}`;
    const cached = localStorage.getItem(cacheKey);
    if (cached) return cached;
    try {
      const url = `https://vi.wiktionary.org/api/rest_v1/page/summary/${encodeURIComponent(q.answer.replace(/ /g, '_'))}`;
      const response = await fetch(url, { headers: { accept: 'application/json' } });
      if (response.ok) {
        const data = await response.json();
        const meaning = String(data.extract || '').split(/\n|\.(?:\s|$)/)[0].trim().slice(0, 180);
        if (meaning) { localStorage.setItem(cacheKey, meaning); return meaning; }
      }
    } catch (_) {}
    const words = q.answer.split(' ');
    const initials = words.map(word => [...word][0]?.toLocaleUpperCase('vi') || '?').join(' – ');
    const patterns = words.map(word => [...word].map((char, index) => index === 0 ? char.toLocaleUpperCase('vi') : '_').join(' ')).join('   ');
    return `Gợi ý chữ đầu: ${initials} · Khuôn từ: ${patterns}`;
  }

  function helpfulHint(q) {
    const words = q.answer.split(' ');
    const initials = words.map(word => [...word][0]?.toLocaleUpperCase('vi') || '?').join(' – ');
    const patterns = words.map(word => [...word].map((char, index) => index === 0 ? char.toLocaleUpperCase('vi') : '_').join(' ')).join(' / ');
    const meaning = String(q.clue || '').trim();
    if (meaning.startsWith('Gợi ý chữ đầu:')) return meaning;
    return `Nghĩa: ${meaning} · Chữ đầu: ${initials} · Khuôn: ${patterns}`;
  }

  function showLightHint(container, q) {
    const tiles = container?.querySelector('.vtv-tiles');
    if (!tiles || !q) return;
    const words = q.answer.split(' ');
    const initials = words.map(word => [...word][0]?.toLocaleUpperCase('vi') || '?').join(' – ');
    const lengths = words.map(word => [...word].length).join(' / ');
    const hint = document.createElement('div');
    hint.className = 'vtv-light-hint';
    hint.textContent = `✨ Gợi ý nhẹ: chữ đầu ${initials} · độ dài ${lengths} chữ`;
    tiles.insertAdjacentElement('afterend', hint);
  }

  let state = null;
  let timer = null;
  let pvpPick = [];
  let pvpPuzzleId = -1;
  let pvpHintsLeft = 5;
  const pvpHinted = new Set();
  let pvpSessionKey = '';
  let pvpTimer = null;
  let pvpExpiring = false;
  const root = () => document.getElementById('gamesRoot');
  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const shuffle = (items, seed = Math.random()) => {
    const copy = [...items];
    let n = Math.abs(Math.floor(seed * 2147483647)) || 1;
    for (let i = copy.length - 1; i > 0; i--) {
      n = (n * 48271) % 2147483647;
      const j = n % (i + 1);
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };
  const piecesFor = (answer, difficulty, seed) => {
    const units = [...answer.replace(/ /g, '')];
    return shuffle(units.map((text, id) => ({ id, text })), seed);
  };
  const normalized = value => String(value || '').normalize('NFC').toLocaleLowerCase('vi').replace(/\s+/g, ' ').trim();
  const selectedText = (pieces, picked, answer) => {
    const raw = picked.map(id => pieces.find(piece => piece.id === id)?.text || '').join('');
    return answer.includes(' ') ? raw : raw;
  };
  const compact = value => normalized(value).replace(/ /g, '');
  const answerSlots = (answer, pickedText = '') => {
    let offset = 0;
    return answer.split(' ').map(word => {
      const chars = [...word];
      const filled = [...pickedText].slice(offset, offset + chars.length);
      offset += chars.length;
      return `<span class="vtv-answer-word">${chars.map((_, index) => `<i>${esc(filled[index] || '')}</i>`).join('')}</span>`;
    }).join('<b class="vtv-word-gap" aria-hidden="true"></b>');
  };
  const stageRoadmap = (index, pvp = false) => {
    const stages = pvp
      ? [
          { from: 0, to: 7, label: 'CHẶNG 1', detail: '8 câu · 2 âm tiết', icon: '🌱' },
          { from: 8, to: 11, label: 'CHẶNG 2', detail: '4 câu · 3 âm tiết', icon: '🔥' },
          { from: 12, to: 14, label: 'CHẶNG 3', detail: '3 câu · 4 âm tiết', icon: '👑' },
        ]
      : [
          { from: 0, to: 5, label: 'DỄ', detail: '6 câu · 2 âm tiết', reward: '300Ⓥ', icon: '🌱' },
          { from: 6, to: 8, label: 'VỪA', detail: '3 câu · 3 âm tiết', reward: '500Ⓥ', icon: '🔥' },
          { from: 9, to: 9, label: 'KHÓ', detail: '1 câu · 4 âm tiết', reward: '700Ⓥ', icon: '👑' },
        ];
    return `<div class="vtv-roadmap">${stages.map((stage, position) => `<div class="${index > stage.to ? 'done' : index >= stage.from ? 'active' : ''}"><i>${stage.icon}</i><span><b>${stage.label}</b><small>${stage.detail}</small></span>${stage.reward ? `<strong>${stage.reward}</strong>` : ''}${position < stages.length - 1 ? '<em>›</em>' : ''}</div>`).join('')}</div>`;
  };

  function gamePuzzleIds(difficulty) {
    ensureWordBank();
    const qualityPuzzles = PUZZLES.filter(q => String(q.clue || '').trim());
    const twoSyllables = shuffle(qualityPuzzles.filter(q => q.answer.split(' ').length === 2)).slice(0, 6);
    const threePool = shuffle(qualityPuzzles.filter(q => q.answer.split(' ').length === 3));
    const threeSyllables = threePool.slice(0, 3);
    const fourPool = shuffle(qualityPuzzles.filter(q => q.answer.split(' ').length === 4));
    const finalChallenge = fourPool[0] || threePool.find(q => !threeSyllables.includes(q) && compact(q.answer).length >= 10) || threePool[3];
    return [...twoSyllables, ...threeSyllables, finalChallenge].map(q => q.id);
  }

  function buildGame(difficulty, mode, match = null) {
    return {
      difficulty, mode, match, puzzleIds: gamePuzzleIds(difficulty), index: 0,
      score: 0, aiScore: 0, correct: 0, combo: 0, bestCombo: 0,
      remaining: 60, picked: [], locked: false,
      hintsLeft: 5, hintedIds: [],
    };
  }

  function currentPuzzle() { return PUZZLES[state?.puzzleIds[state.index]]; }
  function currentPieces() { const q = currentPuzzle(); return piecesFor(q.answer, state.difficulty, q.id + state.index + .37); }
  function stopTimer() { clearInterval(timer); timer = null; }
  function startTimer() {
    stopTimer();
    timer = setInterval(() => {
      if (!state || state.locked) return;
      state.remaining--;
      const el = document.getElementById('vtvTimer');
      if (el) { el.textContent = `${state.remaining}s`; el.classList.toggle('urgent', state.remaining <= 5); }
      if (state.remaining <= 0) submitAnswer(true);
    }, 1000);
  }

  function render() {
    const q = currentPuzzle();
    if (!state || !root()) return;
    if (!q) return renderResult();
    const pieces = currentPieces();
    const progress = Math.round(state.index / state.puzzleIds.length * 100);
    const answerPreview = state.picked.map(id => pieces.find(p => p.id === id)?.text || '').join('');
    root().innerHTML = `<div class="vtv-shell">
      <header class="vtv-topbar"><div class="vtv-brand"><div class="vtv-mini-logo">G<span>◆</span></div><div><strong>GHÉP TỪ</strong><small>🧩 Xếp chữ · ${state.difficulty === 'hard' ? 'Khó' : state.difficulty === 'easy' ? 'Dễ' : 'Vừa'}</small></div></div>
      <div class="vtv-stats"><span>Điểm <b>${state.score}</b></span><span>Combo <b>×${state.combo}</b></span><span id="vtvTimer">${state.remaining}s</span><button onclick="VuaTiengViet.close()">✕</button></div></header>
      <div class="vtv-progress"><i style="width:${progress}%"></i></div>
      ${stageRoadmap(state.index)}
      <main class="vtv-stage"><div class="vtv-versus"><span>BẠN <b>${state.score}</b></span><em>VS</em><span>MÁY <b>${state.aiScore}</b></span></div>
        <section class="vtv-question-card"><small>THỬ THÁCH ${state.index + 1}/${state.puzzleIds.length}</small><h2>GHÉP THÀNH TỪ TIẾNG VIỆT</h2>
          <p class="vtv-instruction">Sắp xếp các chữ bị đảo vào khung đáp án</p>
          <div class="vtv-answer-line ${state.locked ? (state.lastCorrect ? 'correct' : 'wrong') : ''}">${answerSlots(q.answer, answerPreview)}</div>
          <div class="vtv-tiles">${pieces.map(piece => `<button ${state.picked.includes(piece.id) || state.locked ? 'disabled' : ''} onclick="VuaTiengViet.pick(${piece.id})">${esc(piece.text)}</button>`).join('')}</div>
          ${state.hintedIds.includes(q.id) ? `<div class="vtv-meaning-hint">💡 ${esc(helpfulHint(q))}</div>` : `<button class="vtv-hint" onclick="VuaTiengViet.hint()" ${state.hintsLeft <= 0 || state.locked ? 'disabled' : ''}>💡 Gợi ý nghĩa + khuôn chữ · còn ${state.hintsLeft}/5</button>`}
          <div class="vtv-compose-actions"><button onclick="VuaTiengViet.undo()" ${!state.picked.length || state.locked ? 'disabled' : ''}>↶ Bỏ mảnh cuối</button><button class="primary" onclick="VuaTiengViet.submit()" ${!state.picked.length || state.locked ? 'disabled' : ''}>CHỐT ĐÁP ÁN</button></div>
          ${state.locked ? `<div class="vtv-explain">${state.lastCorrect ? '✅ Chính xác!' : `❌ Đáp án: <b>${esc(q.answer)}</b>`}</div>` : ''}
        </section></main></div>`;
    showLightHint(root(), q);
    if (!state.locked) startTimer();
  }

  function pick(id) { if (!state?.locked && !state.picked.includes(id)) { state.picked.push(id); render(); } }
  function undo() { if (!state?.locked) { state.picked.pop(); render(); } }
  async function hint() {
    const q = currentPuzzle();
    if (!state || state.locked || !q || state.hintsLeft <= 0 || state.hintedIds.includes(q.id)) return;
    state.hintsLeft--;
    q.clue = await lookupMeaning(q);
    state.hintedIds.push(q.id);
    render();
  }
  function submitAnswer(timeout = false) {
    if (!state || state.locked) return;
    stopTimer();
    const q = currentPuzzle(), pieces = currentPieces();
    const correct = !timeout && compact(selectedText(pieces, state.picked, q.answer)) === compact(q.answer);
    state.locked = true; state.lastCorrect = correct;
    if (correct) {
      state.correct++; state.combo++; state.bestCombo = Math.max(state.bestCombo, state.combo);
      state.score += 120 + state.remaining * 4 + Math.min(100, (state.combo - 1) * 20);
    } else state.combo = 0;
    const aiRate = { easy: .45, normal: .68, hard: .82 }[state.difficulty];
    if (Math.random() < aiRate) state.aiScore += 120 + Math.floor(Math.random() * 90);
    render();
    setTimeout(() => { if (!state) return; state.index++; state.picked = []; state.locked = false; state.remaining = 60; render(); }, 1400);
  }

  async function renderResult() {
    stopTimer();
    const earned = state.correct >= 10 ? 700 : state.correct >= 9 ? 500 : state.correct >= 6 ? 300 : 0;
    const won = earned > 0;
    const outcome = won ? 'win' : 'loss';
    if (state.mode === 'paid' && state.match?.matchId && !state.settled) {
      state.settled = true;
      try { await window.GameDB.settleAiMatch(state.match.matchId, outcome, earned); } catch (error) { window.showToast?.(error.message, 'error'); }
    }
    const accuracy = Math.round(state.correct / state.puzzleIds.length * 100);
    root().innerHTML = `<div class="vtv-shell vtv-result"><div class="vtv-result-crown">◆</div><small>KẾT QUẢ GHÉP TỪ</small><h1>${state.correct >= 10 ? 'BẬC THẦY GHÉP TỪ' : state.correct >= 9 ? 'CAO THỦ NGÔN TỪ' : state.correct >= 6 ? 'VƯỢT QUA THỬ THÁCH' : 'THỬ THÁCH CHƯA XONG'}</h1><p>${state.mode === 'paid' ? (earned ? `Bạn vượt mốc ${state.correct}/10 và nhận ${earned} VisCoin.` : 'Bạn chưa qua mốc 6 câu để nhận thưởng.') : 'Ván luyện tập không cộng hoặc trừ VisCoin.'}</p><div class="vtv-result-grid"><span><b>${state.correct}/10</b>Câu đúng</span><span><b>${accuracy}%</b>Chính xác</span><span><b>×${state.bestCombo}</b>Combo tốt nhất</span><span><b>${earned}Ⓥ</b>Thưởng</span></div><div class="vtv-result-actions"><button onclick="startVuaTiengViet('${state.difficulty}','${state.mode}')">Chơi lại</button><button onclick="VuaTiengViet.close()">Về sảnh game</button></div></div>`;
  }

  async function start(difficulty = 'normal', mode = 'free') {
    difficulty = ['easy', 'normal', 'hard'].includes(difficulty) ? difficulty : 'normal';
    mode = mode === 'paid' ? 'paid' : 'free';
    try {
      const match = mode === 'paid' ? await window.GameDB.startAiMatch('vuatiengviet', window.getGamePlayerProfile?.()) : null;
      window.suspendOnlineGameLobby?.();
      state = buildGame(difficulty, mode, match);
      document.body.classList.add('standard-game-active', 'vtv-game-active');
      render();
    } catch (error) { window.showToast?.(error.message, 'error'); }
  }

  function racePuzzleIds() {
    ensureWordBank();
    const qualityPuzzles = PUZZLES.filter(q => String(q.clue || '').trim());
    return [
      ...shuffle(qualityPuzzles.filter(q => q.answer.split(' ').length === 2)).slice(0, 8),
      ...shuffle(qualityPuzzles.filter(q => q.answer.split(' ').length === 3)).slice(0, 4),
      ...shuffle(qualityPuzzles.filter(q => q.answer.split(' ').length === 4)).slice(0, 3),
    ].map(q => q.id);
  }
  function pvpPieces(game) { const q = PUZZLES[game.puzzleIds[game.index]]; return piecesFor(q.answer, 'hard', q.id + game.index + .73); }
  function renderPvp(room, mount, uid) {
    clearInterval(pvpTimer);
    pvpTimer = null;
    window.VuaTiengViet.rerender = () => renderPvp(room, mount, uid);
    const players = Object.values(room.players || {}).filter(p => !p.leftAt).sort((a, b) => a.seat - b.seat);
    const me = room.players?.[uid], game = room.game, q = game ? PUZZLES[game.puzzleIds?.[game.index]] : null;
    const sessionKey = `${room.id}:${(game?.puzzleIds || []).join('-')}`;
    if (sessionKey !== pvpSessionKey) { pvpSessionKey = sessionKey; pvpHintsLeft = 5; pvpHinted.clear(); }
    if (q && pvpPuzzleId !== q.id) { pvpPuzzleId = q.id; pvpPick = []; }
    const pieces = q ? pvpPieces(game) : [];
    const isTurn = room.status === 'playing' && !!me;
    const score = id => Number(game?.scores?.[id]) || 0;
    mount.innerHTML = `<div class="vtv-shell vtv-pvp"><header class="vtv-topbar"><div class="vtv-brand"><div class="vtv-mini-logo">G<span>◆</span></div><div><strong>GHÉP TỪ · ĐUA 15 CÂU</strong><small>Phòng ${esc(room.code)} · Cược ${Number(room.stake) || 0} VisCoin</small></div></div><div class="vtv-stats">${room.status === 'playing' ? '<span id="pvpVtvTimer">60s</span>' : ''}<button class="btn btn-red" onclick="leaveGameRoom()">🚪 Rời phòng</button></div></header>
      <main class="vtv-stage"><div class="vtv-pvp-score">${players.map(p => `<div class="${p.uid === uid ? 'me' : ''} ${room.status === 'playing' ? 'turn' : ''}"><strong>${esc(p.name)}${p.uid === uid ? ' (Bạn)' : ''}</strong><b>${score(p.uid)}/15</b><small>${room.status === 'playing' ? 'ĐANG ĐUA GHÉP TỪ' : 'SẴN SÀNG'}</small></div>`).join('<em>VS</em>')}</div>${game ? stageRoadmap(game.index, true) : ''}
      ${room.status === 'waiting'
        ? `<section class="vtv-question-card vtv-waiting"><h2>${players.length < 2 ? 'Đang chờ đối thủ…' : 'Đã đủ 2 người chơi'}</h2><p>Máy phát cùng một đề cho cả hai. Ai ghép đúng trước lấy 1 điểm.</p><p>Gửi mã <b>${esc(room.code)}</b> cho đối thủ.</p>${room.hostUid === uid && players.length === 2 ? `<button class="vtv-start-pvp" onclick="startGameRoom()">▶ BẮT ĐẦU ĐUA 15 CÂU</button>` : ''}</section>`
        : q
          ? `<section class="vtv-question-card"><small>CÂU ${game.index + 1}/${game.puzzleIds.length} · NGƯỜI ĐÚNG TRƯỚC LẤY ĐIỂM</small><h2>GHÉP THÀNH TỪ TIẾNG VIỆT</h2><p class="vtv-instruction">Sắp xếp các chữ bị đảo vào khung đáp án</p><div class="vtv-answer-line">${answerSlots(q.answer, pvpPick.map(id => pieces.find(p => p.id === id)?.text || '').join(''))}</div><div class="vtv-tiles">${pieces.map(p => `<button ${!isTurn || pvpPick.includes(p.id) ? 'disabled' : ''} onclick="VuaTiengViet.pvpPick(${p.id})">${esc(p.text)}</button>`).join('')}</div>${pvpHinted.has(q.id) ? `<div class="vtv-meaning-hint">💡 ${esc(helpfulHint(q))}</div>` : `<button class="vtv-hint" onclick="VuaTiengViet.pvpHint()" ${!isTurn || pvpHintsLeft <= 0 ? 'disabled' : ''}>💡 Gợi ý nghĩa + khuôn chữ · còn ${pvpHintsLeft}/5</button>`}<div class="vtv-compose-actions"><button onclick="VuaTiengViet.pvpUndo()" ${!isTurn || !pvpPick.length ? 'disabled' : ''}>↶ Bỏ mảnh cuối</button><button class="primary" onclick="VuaTiengViet.pvpSubmit('${esc(room.id)}')" ${!isTurn || !pvpPick.length ? 'disabled' : ''}>CHỐT ĐÁP ÁN</button></div></section>`
          : `<section class="vtv-question-card vtv-waiting"><h2>${game?.draw ? '🤝 HÒA!' : game?.winnerUid === uid ? '🏆 BẠN THẮNG!' : '💔 BẠN THUA!'}</h2><p>Tỉ số sau 15 câu: ${players.map(p => `${esc(p.name)}: ${score(p.uid)}`).join(' · ')}</p><button class="vtv-start-pvp" onclick="rematchGameRoom()">↻ Chơi lại</button></section>`}</main></div>`;
    showLightHint(mount, q);
    if (room.status === 'playing' && game) {
      const tick = async () => {
        const seconds = Math.max(0, 60 - Math.floor((Date.now() - Number(game.roundStartedAt || room.updatedAt || Date.now())) / 1000));
        const timerEl = document.getElementById('pvpVtvTimer');
        if (timerEl) { timerEl.textContent = `${seconds}s`; timerEl.classList.toggle('urgent', seconds <= 10); }
        if (seconds <= 0 && !pvpExpiring) {
          pvpExpiring = true;
          try { await window.GameDB.expireVtvRound(room.id, game.index); }
          catch (_) {}
          finally { pvpExpiring = false; }
        }
      };
      tick();
      pvpTimer = setInterval(tick, 500);
    }
  }

  window.startVuaTiengViet = start;
  window.VuaTiengViet = {
    pick, undo, hint, submit: () => submitAnswer(false),
    getWordBankCount() { ensureWordBank(); return PUZZLES.length; },
    createPvpState(seed = Date.now()) { return { turn: 0, moves: 0, index: 0, puzzleIds: racePuzzleIds(), scores: {}, winnerUid: '', draw: false, roundStartedAt: Date.now() }; },
    gradePvp(game, pickedIds) { const q = PUZZLES[game.puzzleIds[game.index]], pieces = pvpPieces(game); return compact(pickedIds.map(id => pieces.find(p => p.id === id)?.text || '').join('')) === compact(q.answer); },
    renderPvp,
    pvpPick(id) { if (!pvpPick.includes(id)) { pvpPick.push(id); window.VuaTiengViet.rerender?.(); } },
    pvpUndo() { pvpPick.pop(); window.VuaTiengViet.rerender?.(); },
    async pvpHint() { if (pvpHintsLeft > 0 && pvpPuzzleId >= 0 && !pvpHinted.has(pvpPuzzleId)) { pvpHintsLeft--; const q = PUZZLES[pvpPuzzleId]; q.clue = await lookupMeaning(q); pvpHinted.add(pvpPuzzleId); window.VuaTiengViet.rerender?.(); } },
    async pvpSubmit(roomId) { try { const result = await window.GameDB.playVtvAnswer(roomId, pvpPick); pvpPick = []; if (result && !result.correct) window.showToast?.('Chưa đúng, ghép lại thật nhanh!', 'warn'); window.VuaTiengViet.rerender?.(); } catch (error) { window.showToast?.(error.message, 'error'); } },
    close() { stopTimer(); clearInterval(pvpTimer); state = null; document.body.classList.remove('vtv-game-active', 'standard-game-active'); window.returnToOnlineGameLobby?.(); },
    closeSilently() { stopTimer(); clearInterval(pvpTimer); state = null; document.body.classList.remove('vtv-game-active'); },
  };
})();
