// ============================================================
    // REALTIME PRESENCE & COLLABORATIVE CURSORS
    // ============================================================
    window._presence = [];
    let _presenceUnsub = null, _presenceHeartbeat = null, _presenceMoveTimer = null;
    let _presencePendingCursor = null, _presenceLastCursorKey = '';

    function presenceColor(id) {
      let hash = 0; for (const ch of String(id || '')) hash = ((hash << 5) - hash) + ch.charCodeAt(0);
      return `hsl(${Math.abs(hash) % 360} 68% 43%)`;
    }
    function presenceInitial(name) {
      const parts = String(name || '?').trim().split(/\s+/); return (parts[parts.length - 1] || '?').charAt(0).toUpperCase();
    }
    async function publishPresence(cursor = null) {
      if (!currentUser || !window._setPresence) return;
      try {
        await window._setPresence(currentUser.id, {
          userId: currentUser.id, userName: currentUser.name || currentUser.username || 'Người dùng',
          staffLink: myStaffLink(), role: currentUser.role || 'staff', lastSeen: Date.now(),
          month: gM(), year: gY(), cursor
        });
      } catch (e) { console.warn('Presence write error:', e); }
    }
    function initRealtimePresence() {
      cleanupRealtimePresence(false);
      if (!currentUser || !window._listenPresence) return;
      _presenceUnsub = window._listenPresence(list => {
        window._presence = list || [];
        renderPresenceBar();
      });
      publishPresence(null);
      _presenceHeartbeat = setInterval(() => publishPresence(null), 4 * 60 * 1000);
    }
    function cleanupRealtimePresence(removeDoc = true) {
      if (_presenceUnsub) { _presenceUnsub(); _presenceUnsub = null; }
      if (_presenceHeartbeat) { clearInterval(_presenceHeartbeat); _presenceHeartbeat = null; }
      if (_presenceMoveTimer) { clearTimeout(_presenceMoveTimer); _presenceMoveTimer = null; }
      const uid = currentUser?.id;
      if (removeDoc && uid && window._removePresence) window._removePresence(uid).catch(() => { });
      window._presence = [];
    }
    function activePresence() {
      const cutoff = Date.now() - 6 * 60 * 1000;
      return (window._presence || []).filter(p => Number(p.lastSeen || 0) >= cutoff);
    }
    function renderPresenceBar() {
      const host = document.getElementById('presenceUsers'); if (!host) return;
      host.innerHTML = '';
      const list = activePresence();
      if (!list.length) { const e = document.createElement('span'); e.className = 'presence-empty'; e.textContent = 'Chưa có ai online'; host.appendChild(e); return; }
      list.sort((a, b) => (a.userName || '').localeCompare(b.userName || '')).forEach(p => {
        const item = document.createElement('span'); item.className = 'presence-user';
        const av = document.createElement('span'); av.className = 'presence-avatar'; av.style.background = presenceColor(p.id); av.textContent = presenceInitial(p.userName);
        const name = document.createElement('span'); name.textContent = (p.id === currentUser?.id ? 'Bạn' : (p.staffLink || p.userName));
        const dot = document.createElement('span'); dot.className = 'presence-dot';
        item.append(av, name, dot); host.appendChild(item);
      });
    }
    function bindPresenceCursor() {
      const wrap = document.getElementById('mxWrap'); if (!wrap) return;
      if (wrap._presenceMove) wrap.removeEventListener('mousemove', wrap._presenceMove);
      if (wrap._presenceLeave) wrap.removeEventListener('mouseleave', wrap._presenceLeave);
      if (wrap._presenceScroll) wrap.removeEventListener('scroll', wrap._presenceScroll);
      wrap._presenceMove = e => {
        const td = e.target.closest('td.dc'); if (!td) return;
        const rect = td.getBoundingClientRect();
        const rx = Math.max(0, Math.min(1, Math.round(((e.clientX - rect.left) / rect.width) * 10) / 10));
        const ry = Math.max(0, Math.min(1, Math.round(((e.clientY - rect.top) / rect.height) * 10) / 10));
        const cursor = { staff: decodeURIComponent(td.dataset.name || ''), day: Number(td.dataset.d || 0), rx, ry };
        const key = `${gM()}|${gY()}|${cursor.staff}|${cursor.day}|${rx}|${ry}`;
        if (key === _presenceLastCursorKey) return;
        _presenceLastCursorKey = key; _presencePendingCursor = cursor;
      };
      wrap._presenceLeave = () => {
        _presencePendingCursor = null; _presenceLastCursorKey = '';
        if (_presenceMoveTimer) { clearTimeout(_presenceMoveTimer); _presenceMoveTimer = null; }
      };
      wrap._presenceScroll = () => renderRemoteCursors();
      wrap.addEventListener('mousemove', wrap._presenceMove);
      wrap.addEventListener('mouseleave', wrap._presenceLeave);
      wrap.addEventListener('scroll', wrap._presenceScroll, { passive: true });
    }
    function renderRemoteCursors() {
      const wrap = document.getElementById('mxWrap'); if (!wrap) return;
      wrap.querySelectorAll('.remote-cursor').forEach(el => el.remove());
      const m = gM(), y = gY(), wrapRect = wrap.getBoundingClientRect();
      activePresence().filter(p => p.id !== currentUser?.id && Number(p.month) === m && Number(p.year) === y && p.cursor).forEach(p => {
        const c = p.cursor || {}; if (!c.staff || !c.day) return;
        const td = document.getElementById(cellId(c.staff, Number(c.day))); if (!td) return;
        const rect = td.getBoundingClientRect();
        const el = document.createElement('div'); el.className = 'remote-cursor'; el.style.setProperty('--cursor-color', presenceColor(p.id));
        el.style.left = `${rect.left - wrapRect.left + wrap.scrollLeft + (Number(c.rx) || 0) * rect.width}px`;
        el.style.top = `${rect.top - wrapRect.top + wrap.scrollTop + (Number(c.ry) || 0) * rect.height}px`;
        const arrow = document.createElement('div'); arrow.className = 'remote-cursor-arrow'; arrow.textContent = '↖';
        const label = document.createElement('div'); label.className = 'remote-cursor-label'; label.textContent = p.staffLink || p.userName || 'KTV';
        el.append(arrow, label); wrap.appendChild(el);
      });
    }
    window.addEventListener('beforeunload', () => {
      const uid = currentUser?.id;
      if (uid && window._removePresence) window._removePresence(uid).catch(() => { });
    });
    document.addEventListener('visibilitychange', () => {
      if (!currentUser) return;
      if (document.hidden) { _presencePendingCursor = null; }
      else publishPresence(null);
    });

    function renderScheduleAlerts(m, y) {
      const host = document.getElementById('scheduleAlerts');
      if (!host) return;
      const issues = [];
      const days = daysIn(y, m);
      let unknownCount = 0;
      window._staff.filter(n => !isStaffLocked(n)).forEach(n => {
        for (let d = 1; d <= days; d++) {
          const night = getC(m, y, n, d);
          if (night && getAssignmentSource(m, y, n, d) === 'unknown') unknownCount++;
          if (night && getCDay(m, y, n, d)) issues.push(`${n}: trực ngày CN và ca tối cùng ngày ${d}/${m}`);
          if (night && d < days && getC(m, y, n, d + 1)) issues.push(`${n}: trực 2 đêm liên tiếp (${d}–${d + 1}/${m})`);
        }
      });
      const legacyHtml = isAdmin() && unknownCount
        ? `<div style="margin-top:6px;padding:8px 12px;border:1px solid var(--border);border-radius:8px;background:var(--surface);font-size:12px;color:var(--text2)">● <strong>${unknownCount} ca dữ liệu cũ chưa rõ nguồn.</strong> Bấm vào ca có chấm xám để chọn “KTV tự đăng ký” hoặc “Admin phân công”.</div>` : '';
      if (!issues.length) { host.innerHTML = '<div style="font-size:12px;color:var(--green);font-weight:700">✅ Không phát hiện ca trực trùng hoặc trực đêm liên tiếp trong tháng.</div>' + legacyHtml; return; }
      host.innerHTML = `<details class="schedule-alerts"><summary>⚠️ ${issues.length} cảnh báo lịch — bấm để xem chi tiết</summary><ul>${issues.map(x => `<li>${x}</li>`).join('')}</ul></details>${legacyHtml}`;
    }
