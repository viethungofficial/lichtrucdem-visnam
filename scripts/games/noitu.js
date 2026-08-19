(function () {
  'use strict';

  let currentRoomId = null;

  function render(room, container, myUid) {
    currentRoomId = room.id;
    const isHost = room.hostUid === myUid;
    const myPlayer = room.players?.[myUid];
    const isSpectator = !myPlayer;
    const isPlaying = room.status === 'playing';
    const isFinished = room.status === 'finished';
    const isWaiting = room.status === 'waiting';

    const playersList = Object.values(room.players || {})
      .filter(p => !p.leftAt)
      .sort((a, b) => a.seat - b.seat);
    const p1 = playersList.find(p => p.seat === 1);
    const p2 = playersList.find(p => p.seat === 2);

    const isMyTurn = isPlaying && room.game?.turn === myPlayer?.seat;
    const turnUid = isPlaying
      ? (room.game?.turn === 1 ? p1?.uid : p2?.uid)
      : '';
    const turnPlayer = room.players?.[turnUid];

    const history = room.game?.history || [];
    const lastSyl = room.game?.lastSyllable
      ? room.game.lastSyllable.toUpperCase()
      : 'TỰ DO';

    const historyHtml = history.length
      ? history.map(item => {
          const isOwn = item.uid === myUid;
          return `
            <div class="noitu-feed-item ${isOwn ? 'own' : 'opponent'}">
              <div class="noitu-feed-header" style="display: flex; align-items: baseline; gap: 6px;">
                <span class="noitu-feed-user">${item.name || 'KTV'}:</span>
                <b class="noitu-feed-word">${item.word}</b>
                <button class="noitu-word-report" onclick='reportPvpNoituWord(${JSON.stringify(item.word)})' title="Báo từ chưa phù hợp">⚑</button>
              </div>
            </div>
          `;
        }).join('')
      : `<div class="game-empty">Ván đấu mới! Hãy gõ từ ghép 2 âm tiết để khởi đầu.</div>`;

    const winner = room.players?.[room.game?.winnerUid];
    const spectatorCount = Object.keys(room.spectators || {}).length;
    const statusText = isFinished
      ? isSpectator
        ? `🏁 Ván đấu kết thúc · ${winner?.name || 'Người thắng'} chiến thắng`
        : room.game?.winnerUid === myUid
          ? '🏆 BẠN ĐÃ CHIẾN THẮNG!'
          : '❌ BẠN ĐÃ THUA VÁN NÀY!'
      : isPlaying
        ? isSpectator
          ? `👁 Đang theo dõi trực tiếp · Lượt của ${turnPlayer?.name || 'người chơi'}`
          : isMyTurn
          ? `👉 Đến lượt BẠN gõ từ bắt đầu bằng "${lastSyl}"`
          : `⏳ Đang đợi ${turnPlayer?.name || 'Đối thủ'} nối từ...`
        : '⏳ Đang chờ người chơi sẵn sàng...';

    const renderAvatar = (p) => {
      if (p && p.avatar) {
        return `<img src="${p.avatar}" class="game-avatar" alt="Avatar">`;
      }
      return `<div class="game-avatar">${p ? p.name.charAt(0).toUpperCase() : '?'}</div>`;
    };

    const renderBalance = (p) => {
      if (!p) return '';
      const balance = window.playerWalletBalance ? window.playerWalletBalance(p) : null;
      return `<span class="g-player-balance" data-player-balance-id="${p.accountId}">Ⓥ ${balance === null || balance === undefined ? 'Đang tải…' : balance === Infinity ? '∞ VisCoin' : `${balance.toLocaleString('vi-VN')} VisCoin`}</span>`;
    };

    const oldFeed = document.getElementById('pvpNoituFeed');
    let wasAtBottom = true;
    let oldScrollTop = 0;
    if (oldFeed) {
      wasAtBottom = oldFeed.scrollHeight - oldFeed.scrollTop - oldFeed.clientHeight < 50;
      oldScrollTop = oldFeed.scrollTop;
    }

    container.innerHTML = `
      <div class="g-arena-container noitu-arena-wrap">
        <!-- TOP BAR -->
        <div class="g-arena-top-bar">
          <div class="g-arena-title">
            <span>Nối Từ Trí Tuệ</span>
            <span class="g-arena-code-pill">Phòng: ${room.code || ''}</span>
          </div>
          <div class="g-arena-actions">
            <span class="noitu-pvp-chain">🔗 ${history.length} từ</span>
            <span class="g-arena-code-pill">👁 ${spectatorCount}/5 khán giả</span>
            <span class="g-arena-stake">Cược ${room.stake} Ⓥ</span>
          </div>
        </div>

        <!-- STATUS STRIP -->
        <div class="g-arena-status-strip">
          <div class="g-match-status-text">${statusText}</div>
        </div>

        <!-- MAIN ARENA GRID -->
        <div class="g-arena-grid">
          <div class="g-arena-main">
            <!-- PLAYER 1 (Left Column) -->
            <div class="g-player-card noitu-pvp-player ${p1?.uid === myUid ? 'is-me' : 'is-rival'} ${room.game?.turn === 1 && !isFinished ? 'turn' : ''}">
              <div class="g-player-info">
                ${renderAvatar(p1)}
                <div class="g-player-name">
                  <strong>${p1 ? p1.name : 'Chờ đối thủ...'}</strong>
                  <small>${p1 ? (room.game?.turn === 1 && !isFinished ? '👉 Đang nối từ...' : '⏳ Chờ lượt') : 'Mời đồng nghiệp vào chơi'}</small>
                  ${renderBalance(p1)}
                </div>
              </div>
              <div class="g-player-symbol-badge red">
                👤 ${p1 ? (p1.uid === myUid ? 'Bạn' : isSpectator ? 'Người chơi 1' : 'Đối thủ') : 'Ghế 1'}
              </div>
            </div>

            <!-- BOARD STAGE (Center Column) -->
            <div class="g-board-stage noitu-board-stage">
              <div class="noitu-arena">
                <div class="noitu-status-strip">
                  <div class="noitu-target-badge" style="grid-column: 1 / -1;">
                    <small>ÂM TIẾT CẦN NỐI TIẾP</small>
                    <strong>${lastSyl}</strong>
                    <em>${isPlaying ? (isMyTurn ? 'Lượt của bạn' : `Lượt của ${turnPlayer?.name || 'đối thủ'}`) : isFinished ? 'Ván đấu đã kết thúc' : 'Sẵn sàng đối đầu'}</em>
                  </div>
                </div>

                <div class="noitu-feed-container" id="pvpNoituFeed">
                  ${historyHtml}
                </div>

                ${isPlaying && isMyTurn ? `
                  <div class="noitu-input-box">
                    <input type="text" id="pvpNoituInput" maxlength="40" autocomplete="off" placeholder="Nhập từ bắt đầu bằng ${lastSyl}..." onkeydown="if(event.key==='Enter')submitPvpNoituMove('${room.id}')">
                    <button class="btn btn-primary" onclick="submitPvpNoituMove('${room.id}')">GỬI TỪ ➔</button>
                  </div>
                  <button class="noitu-suggest-btn" onclick="suggestPvpNoituWord('${room.id}')">＋ Đề xuất từ còn thiếu</button>
                ` : ''}
              </div>
            </div>

            <!-- PLAYER 2 (Right Column) -->
            <div class="g-player-card noitu-pvp-player ${p2?.uid === myUid ? 'is-me' : 'is-rival'} ${room.game?.turn === 2 && !isFinished ? 'turn' : ''}">
              <div class="g-player-info">
                ${renderAvatar(p2)}
                <div class="g-player-name">
                  <strong>${p2 ? p2.name : 'Chờ đối thủ...'}</strong>
                  <small>${p2 ? (room.game?.turn === 2 && !isFinished ? '👉 Đang nối từ...' : '⏳ Chờ lượt') : 'Mời đồng nghiệp vào chơi'}</small>
                  ${renderBalance(p2)}
                </div>
              </div>
              <div class="g-player-symbol-badge black">
                👤 ${p2 ? (p2.uid === myUid ? 'Bạn' : isSpectator ? 'Người chơi 2' : 'Đối thủ') : 'Ghế 2'}
              </div>
            </div>
          </div>
        </div>

        <!-- CONTROL FOOTER -->
        <div class="g-arena-footer noitu-pvp-footer">
          <span class="g-status-pill">${statusText}</span>
          <div class="g-actions noitu-pvp-actions">
            ${isWaiting && isHost && playersList.length === 2 ? `
              <button class="btn btn-primary" onclick="startNoituGame('${room.id}')">▶ BẮT ĐẦU VÁN</button>
            ` : ''}
            ${isFinished ? `
              <button class="btn btn-primary" onclick="rematchNoituGame('${room.id}')">↻ RỦ CHƠI LẠI</button>
            ` : ''}
            ${isPlaying && !isSpectator ? `
              <button class="btn btn-red" onclick="resignNoituGame('${room.id}')" style="background:#e11d48 !important;border-color:#be185d !important;color:#fff !important;font-weight:800">🏳️ Xin thua</button>
            ` : ''}
            <button class="btn" onclick="leaveGameRoom('${room.id}')">🚪 Rời phòng</button>
          </div>
        </div>
      </div>
    `;

    const feed = document.getElementById('pvpNoituFeed');
    if (feed) {
      if (wasAtBottom) {
        feed.scrollTop = feed.scrollHeight;
      } else {
        feed.scrollTop = oldScrollTop;
      }
    }

    const input = document.getElementById('pvpNoituInput');
    if (input && document.activeElement !== input) {
      input.focus({ preventScroll: true });
    }
    window.updateRoomPlayerBalances?.();
  }

  window.submitPvpNoituMove = async function (roomId) {
    const input = document.getElementById('pvpNoituInput');
    const word = input ? input.value.trim() : '';
    if (!word) return;

    try {
      input.disabled = true;
      await window.GameDB.playNoituMove(roomId, word);
    } catch (err) {
      window.showToast?.(err.message || 'Không thể thực hiện nước đi', 'warn');
      if (input) {
        input.disabled = false;
        input.focus();
      }
    }
  };

  async function submitFeedback(kind, word, context) {
    const dict = window.NoiTuDict;
    const normalized = dict?.normalize(word);
    if (!normalized || !dict?.getSyllables(normalized)) {
      return window.showToast?.('Vui lòng nhập đúng một từ gồm 2 âm tiết.', 'warn');
    }
    try {
      const throttleKey = 'visnam_noitu_feedback_at';
      const lastSent = Number(localStorage.getItem(throttleKey) || 0);
      if (Date.now() - lastSent < 5000)
        return window.showToast?.('Bạn vừa gửi phản hồi, vui lòng chờ vài giây.', 'warn');
      const player = window.getGamePlayerProfile?.() || {};
      await window.GameDB.submitNoituFeedback({ kind, word: normalized, context, ...player });
      localStorage.setItem(throttleKey, String(Date.now()));
      window.showToast?.(kind === 'report' ? 'Đã ghi nhận báo cáo từ.' : 'Đã gửi từ đề xuất để duyệt.', 'success');
    } catch (error) {
      window.showToast?.(error?.message || 'Không thể gửi phản hồi.', 'warn');
    }
  }

  window.reportPvpNoituWord = async function (word) {
    const ok = typeof window.dlgConfirm === 'function'
      ? await window.dlgConfirm(`Báo từ “${word}” là chưa phù hợp?`, { title: '⚑ Báo từ sai' })
      : confirm(`Báo từ “${word}” là chưa phù hợp?`);
    if (ok) submitFeedback('report', word, `pvp:${currentRoomId || ''}`);
  };

  window.suggestPvpNoituWord = function (roomId) {
    const word = prompt('Đề xuất từ ghép 2 âm tiết còn thiếu:', '');
    if (word) submitFeedback('suggest', word, `pvp:${roomId || currentRoomId || ''}`);
  };

  window.startNoituGame = async function (roomId) {
    try {
      await window.GameDB.startRoom(roomId);
    } catch (err) {
      window.showToast?.(err.message, 'error');
    }
  };

  window.rematchNoituGame = async function (roomId) {
    try {
      await window.GameDB.rematch(roomId);
    } catch (err) {
      window.showToast?.(err.message, 'error');
    }
  };

  window.resignNoituGame = async function (roomId) {
    const confirmed = typeof window.dlgConfirm === 'function'
      ? await window.dlgConfirm('Bạn có chắc muốn đầu hàng/xin thua ván đấu này?', { title: '🏳️ Đầu hàng' })
      : confirm('Bạn có chắc muốn đầu hàng/xin thua ván đấu này?');
    if (!confirmed) return;
    try {
      await window.GameDB.resign(roomId);
    } catch (err) {
      window.showToast?.(err.message, 'warn');
    }
  };

  window.NoiTuGame = {
    render,
    close: () => { currentRoomId = null; }
  };
})();
