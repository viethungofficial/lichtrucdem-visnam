// ============================================================
    // ĐỔI CA TRỰC — SWAP SHIFTS
    // ============================================================

    // ============================================================
    // ĐỔI CA TRỰC — SWAP SHIFTS (v2)
    // ============================================================
    window._swapRequests = [];
    let _swapMyDate = null;    // { date, type, label }
    let _swapTheirDate = null; // { date, type, label }
    let _swapMode = 'swap';    // swap = đổi/nhường, request = xin nhận ca
    const _swapProcessingIds = new Set();

    const MN_SHORT = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9', 'T10', 'T11', 'T12'];

    function startSwapExpiryChecker() {
      async function checkExpired() {
        const expired = (window._swapRequests || []).filter(r =>
          r.status === 'pending' &&
          (Date.now() - r.createdAt) >= 24 * 60 * 60 * 1000
        );
        for (const r of expired) {
          await window._updateSwapRequest(r.id, {
            status: 'cancelled',
            updatedAt: Date.now(),
            cancelReason: 'auto_expired'
          });
        }
        if (expired.length > 0) {
          showToast(`Đã tự hủy ${expired.length} yêu cầu hết hạn`, 'info');
        }
      }

      checkExpired();
      setInterval(checkExpired, 5 * 60 * 1000);
    }

    function initSwapListener() {
      window._onSwapUpdate = function (reqs) {
        window._swapRequests = reqs || [];
        updateSwapBadge();
        if (typeof processSwapNotifications === 'function') processSwapNotifications(window._swapRequests);
        if (document.getElementById('tSwap').classList.contains('active')) {
          renderSwapPanel();
        }
      };
    }

    function updateSwapBadge() {
      const link = myStaffLink();
      const badge = document.getElementById('swapBadge');
      if (!badge) return;
      const count = (window._swapRequests || []).filter(r =>
        r.status === 'pending' && (
          (r.responderStaff || r.targetStaff) === link ||
          (r.isOpen && r.fromStaff !== link)
        )
      ).length;
      if (count > 0) { badge.style.display = 'inline'; badge.textContent = count; }
      else badge.style.display = 'none';
    }
    function canSwapMonth(m, y) {
      if (isAdmin()) return true;
      const now = new Date();
      const todayY = now.getFullYear(), todayM = now.getMonth() + 1, todayD = now.getDate();
      // Tháng hiện tại: luôn cho phép
      if (y === todayY && m === todayM) return true;
      // Tháng trước: không cho phép
      if (y < todayY || (y === todayY && m < todayM)) return false;
      // Tháng sau: chỉ cho phép nếu còn <= 7 ngày trong tháng hiện tại
      const nextM = todayM === 12 ? 1 : todayM + 1;
      const nextY = todayM === 12 ? todayY + 1 : todayY;
      if (y === nextY && m === nextM) {
        const daysInCurMonth = new Date(todayY, todayM, 0).getDate();
        return todayD >= daysInCurMonth - 6; // 7 ngày cuối tháng
      }
      // Xa hơn: không cho phép
      return false;
    }
    // Lấy tất cả ca của một người trong tháng/năm — bao gồm cả ca ngày CN
    function getShiftsOfPerson(name, m, y) {
      const days = daysIn(y, m);
      const shifts = [];
      const today = new Date();
      const todayY = today.getFullYear(), todayM = today.getMonth() + 1, todayD = today.getDate();

      for (let d = 1; d <= days; d++) {
        // Chặn ngày quá khứ
        if (y < todayY) continue;
        if (y === todayY && m < todayM) continue;
        if (y === todayY && m === todayM && d < todayD) continue;

        const dw = dowOf(y, m, d);
        const hl = getHolidayForDate(y, m, d);
        const ds = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

        if (hl) {
          if (isHlDayReg(m, y, ds, name)) {
            shifts.push({ date: ds, d, dw, type: 'hl_day', label: `☀️ ${d}/${m} – Lễ ngày: ${hl.name}`, hl });
          }
          if (isHlNightReg(m, y, ds, name)) {
            shifts.push({ date: ds, d, dw, type: 'hl_night', label: `🌙 ${d}/${m} – Lễ đêm: ${hl.name}`, hl });
          }
        } else {
          // Ca ngày CN (sáng CN)
          if (dw === 0 && getCDay(m, y, name, d)) {
            shifts.push({ date: ds, d, dw, type: 'day_cn', label: `☀️ ${d}/${m} – Ngày CN (07:30–17:30)` });
          }
          // Ca tối
          const t = getC(m, y, name, d);
          if (t) {
            const lbl = t === 't7' ? `🌙 ${d}/${m} – Tối T7 (16:00–22:00)`
              : t === 'toicn' ? `🌙 ${d}/${m} – Tối CN (17:30–22:00)`
                : `🌙 ${d}/${m} – Tối ${['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'][dw]} (17:30–22:00)`;
            shifts.push({ date: ds, d, dw, type: t, label: lbl });
          }
        }
      }
      return shifts;
    }

    function shiftTypeColor(type) {
      if (type === 'day_cn') return { bg: 'var(--green-l)', border: 'var(--green-m)', color: 'var(--green)' };
      if (type === 'toicn' || type === 'toi') return { bg: 'var(--blue-l)', border: 'var(--blue-m)', color: 'var(--blue)' };
      if (type === 't7') return { bg: 'var(--amber-l)', border: 'var(--amber-m)', color: 'var(--amber)' };
      if (type === 'hl_day') return { bg: '#fffbeb', border: '#fde68a', color: '#b45309' };
      if (type === 'hl_night') return { bg: '#ffe4e1', border: '#fca5a5', color: '#c0392b' };
      return { bg: 'var(--surface)', border: 'var(--border2)', color: 'var(--text2)' };
    }

    function renderShiftBtns(shifts, selectedDate, containerId, onClickFn) {
      const el = document.getElementById(containerId);
      if (!el) return;
      if (!shifts.length) {
        el.innerHTML = '<span style="font-size:12px;color:var(--text3);font-weight:600;padding:4px 0">Không có ca nào trong tháng này</span>';
        return;
      }
      el.innerHTML = shifts.map(s => {
        const c = shiftTypeColor(s.type);
        const sel = selectedDate && selectedDate.date === s.date && selectedDate.type === s.type;
        // Kiểm tra ngày đã có swap pending
        const hasSwap = (window._swapRequests || []).some(r =>
          r.status === 'pending' && (r.myDate === s.date || r.theirDate === s.date)
        );
        return `<button onclick="${onClickFn}(${JSON.stringify(s).replace(/"/g, '&quot;')})"
      style="padding:6px 12px;border-radius:20px;font-size:12px;font-weight:700;cursor:pointer;
        border:1.5px solid ${sel ? c.color : c.border};
        background:${sel ? c.color : c.bg};
        color:${sel ? '#fff' : c.color};
        transition:all .12s;position:relative"
      title="${hasSwap ? '⚠️ Ngày này đang có yêu cầu đổi ca' : s.label}">
      ${s.label}${hasSwap ? ' ⚠️' : ''}
    </button>`;
      }).join('');
    }

    function loadMyShifts() {
      const link = myStaffLink();
      if (!link) return;
      const m = parseInt(document.getElementById('swapMyMonth').value);
      const y = parseInt(document.getElementById('swapMyYear').value);

      if (!canSwapMonth(m, y)) {
        document.getElementById('myShiftList').innerHTML =
          `<div style="padding:8px 12px;background:#fef2f2;border-radius:8px;font-size:12.5px;font-weight:700;color:#dc2626">
        🔒 Chưa được phép đổi ca tháng ${m}/${y}.<br>
        <span style="font-weight:600;color:var(--text3)">Tháng sau chỉ mở đăng ký trong 7 ngày cuối tháng này.</span>
      </div>`;
        return;
      }

      const shifts = getShiftsOfPerson(link, m, y);
      renderShiftBtns(shifts, _swapMyDate, 'myShiftList', 'selectMyShift');
      if (_swapMyDate && !_swapMyDate.date.startsWith(`${y}-${String(m).padStart(2, '0')}`)) {
        _swapMyDate = null;
        document.getElementById('swapMyDateHidden').style.display = 'none';
      }
    }

    function onSwapPeriodChange(syncYearFromMonth = true) {
      const monthEl = document.getElementById('swapMyMonth');
      const yearEl = document.getElementById('swapMyYear');
      if (syncYearFromMonth) {
        const option = monthEl.options[monthEl.selectedIndex];
        if (option?.dataset.year) yearEl.value = option.dataset.year;
      }
      _swapMyDate = null;
      _swapTheirDate = null;
      document.getElementById('swapMyDateHidden').style.display = 'none';
      document.getElementById('swapTheirDateHidden').style.display = 'none';
      loadMyShifts();
      loadTheirShifts();
    }

    function loadTheirShifts() {
      const target = document.getElementById('swapTargetPerson').value;
      if (!target) {
        document.getElementById('theirShiftList').innerHTML =
          '<span style="font-size:12px;color:var(--text3);font-weight:600">Chọn KTV để xem ca của họ...</span>';
        return;
      }
      const m = parseInt(document.getElementById('swapMyMonth').value);
      const y = parseInt(document.getElementById('swapMyYear').value);
      const shifts = getShiftsOfPerson(target, m, y);
      renderShiftBtns(shifts, _swapTheirDate, 'theirShiftList', 'selectTheirShift');
      updateSwapPreviewModal();
    }

    function selectMyShift(s) {
      _swapMyDate = s;
      const m = parseInt(document.getElementById('swapMyMonth').value);
      const y = parseInt(document.getElementById('swapMyYear').value);
      renderShiftBtns(getShiftsOfPerson(myStaffLink(), m, y), _swapMyDate, 'myShiftList', 'selectMyShift');
      const infoEl = document.getElementById('swapMySelectedInfo');
      infoEl.textContent = '✅ Đã chọn: ' + s.label;
      document.getElementById('swapMyDateHidden').style.display = '';
      updateSwapPreviewModal();
    }

    function selectTheirShift(s) {
      _swapTheirDate = s;
      const m = parseInt(document.getElementById('swapMyMonth').value);
      const y = parseInt(document.getElementById('swapMyYear').value);
      const target = document.getElementById('swapTargetPerson').value;
      renderShiftBtns(getShiftsOfPerson(target, m, y), _swapTheirDate, 'theirShiftList', 'selectTheirShift');
      const infoEl = document.getElementById('swapTheirSelectedInfo');
      infoEl.textContent = '✅ Đã chọn: ' + s.label;
      document.getElementById('swapTheirDateHidden').style.display = '';
      updateSwapPreviewModal();
    }

    function updateSwapPreviewModal() {
    }

    // Cập nhật hàm updateSwapPreview cũ (giữ để tương thích)
    function updateSwapPreview() { updateSwapPreviewModal(); }

    function setSwapMode(mode) {
      _swapMode = mode === 'request' ? 'request' : 'swap';
      const requesting = _swapMode === 'request';
      document.getElementById('swapModeSwap').classList.toggle('active', !requesting);
      document.getElementById('swapModeRequest').classList.toggle('active', requesting);
      document.getElementById('modalSwapTitle').textContent = requesting ? '🙋 Tạo Yêu Cầu Xin Ca' : '🔄 Tạo Yêu Cầu Đổi Ca';
      document.getElementById('myShiftList').style.display = requesting ? 'none' : 'flex';
      document.getElementById('swapMyDateHidden').style.display = requesting ? 'none' : (_swapMyDate ? '' : 'none');
      document.getElementById('swapTargetStepTitle').textContent = requesting
        ? '📥 Bước 2 — Chọn ca bạn muốn xin nhận'
        : '📥 Bước 2 — Chọn KTV để đổi';
      document.getElementById('swapTargetLabel').textContent = requesting ? 'KTV đang có ca' : 'KTV muốn đổi với';
      document.getElementById('swapTargetHint').textContent = requesting
        ? '* Chủ ca phải đồng ý thì ca mới được chuyển sang bạn.'
        : '* Không chọn ca của họ = nhường một chiều; có chọn ca = đổi hai chiều.';
      document.getElementById('swapReasonLabel').textContent = requesting ? 'Lý do xin nhận ca' : 'Lý do xin đổi ca';
      document.getElementById('swapReason').placeholder = requesting
        ? 'VD: Tôi muốn nhận thêm ca, có thể trực thay...'
        : 'VD: Bận việc gia đình, có hẹn bác sĩ...';
      if (requesting) _swapMyDate = null;
      _swapTheirDate = null;
      document.getElementById('swapTheirDateHidden').style.display = 'none';
      loadTheirShifts();
    }

    const SWAP_HISTORY_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
    async function cleanupExpiredSwapHistory() {
      if (!isAdmin() || !window._deleteSwapRequest) return;
      const throttleKey = '_lichtruc_swap_cleanup_30d';
      const last = Number(localStorage.getItem(throttleKey) || 0);
      if (Date.now() - last < 24 * 60 * 60 * 1000) return;
      const cutoff = Date.now() - SWAP_HISTORY_RETENTION_MS;
      const expired = (window._swapRequests || []).filter(r =>
        r.status !== 'pending' && (r.updatedAt || r.createdAt || 0) < cutoff
      );
      for (const req of expired) {
        try { await window._deleteSwapRequest(req.id); } catch (e) { }
      }
      localStorage.setItem(throttleKey, String(Date.now()));
    }

    function openSwapModal(mode = 'swap') {
      if (!hasPerm('swap.own')) return;
      const link = myStaffLink();
      if (!link) {
        dlgAlert('Tài khoản chưa liên kết KTV. Liên hệ Admin.', { title: 'Chưa liên kết', icon: '⚠️', iconCls: 'ic-warn' });
        return;
      }
      const myName = link;
      _swapMyDate = null;
      _swapTheirDate = null;

      // Điền tháng/năm hiện tại
      const now = new Date();
      const selM = document.getElementById('swapMyMonth');
      // Chỉ hiện tháng hiện tại và tháng sau (nếu đủ điều kiện)
      const todayM2 = now.getMonth() + 1, todayY2 = now.getFullYear();
      const nextM2 = todayM2 === 12 ? 1 : todayM2 + 1;
      const nextY2 = todayM2 === 12 ? todayY2 + 1 : todayY2;
      const months = [`<option value="${todayM2}" data-year="${todayY2}" selected>${MN_SHORT[todayM2 - 1]}/${todayY2}</option>`];
      if (canSwapMonth(nextM2, nextY2)) {
        months.push(`<option value="${nextM2}" data-year="${nextY2}">${MN_SHORT[nextM2 - 1]}/${nextY2}</option>`);
      }
      selM.innerHTML = months.join('');
      document.getElementById('swapMyYear').value = todayY2;

      // Điền danh sách KTV
      const sel = document.getElementById('swapTargetPerson');
      sel.innerHTML = '<option value="">📢 Nhường cho tất cả </option>' +
        window._staff.filter(n => !isStaffLocked(n) && n !== myName)
          .map(n => `<option value="${n}">${n}</option>`).join('');

      document.getElementById('swapMyDateHidden').style.display = 'none';
      document.getElementById('swapTheirDateHidden').style.display = 'none';

      document.getElementById('swapReason').value = '';

      // Load ca ngay
      loadMyShifts();
      document.getElementById('theirShiftList').innerHTML =
        '<span style="font-size:12px;color:var(--text3);font-weight:600">Chọn KTV để xem ca của họ...</span>';

      document.getElementById('modalSwap').classList.remove('hidden');
      setSwapMode(mode);
    }

    async function submitSwapRequest() {
      if (!hasPerm('swap.own')) return;
      const link = myStaffLink();
      const target = document.getElementById('swapTargetPerson').value;
      const reason = document.getElementById('swapReason').value.trim();

      if (!link) { await dlgAlert('Tài khoản chưa liên kết KTV!', { icon: '⚠️', iconCls: 'ic-warn' }); return; }
      if (_swapMode === 'request') {
        if (!target) { await dlgAlert('Chọn KTV đang có ca bạn muốn xin!', { icon: '👤', iconCls: 'ic-warn' }); return; }
        if (!_swapTheirDate) { await dlgAlert('Chọn ca bạn muốn xin nhận!', { icon: '📅', iconCls: 'ic-warn' }); return; }
        const duplicateRequest = (window._swapRequests || []).find(r =>
          r.status === 'pending' && r.requestType === 'request_shift' &&
          r.requestedByStaff === link && r.myDate === _swapTheirDate.date &&
          r.myShiftType === _swapTheirDate.type
        );
        if (duplicateRequest) {
          await dlgAlert('Bạn đã gửi yêu cầu xin ca này và đang chờ phản hồi!', { icon: '⚠️', iconCls: 'ic-warn' });
          return;
        }
        const [requestY, requestM] = _swapTheirDate.date.split('-').map(Number);
        const requestD = Number(_swapTheirDate.date.split('-')[2]);
        const requestIsNight = ['toi', 't7', 'toicn'].includes(_swapTheirDate.type);
        const requestSource = requestIsNight ? getAssignmentSource(requestM, requestY, target, requestD) : 'self';
        const requestReq = {
          id: 'swap_' + Date.now(), status: 'pending', createdAt: Date.now(), updatedAt: Date.now(),
          requestType: 'request_shift',
          requestedByStaff: link, requestedByUserId: currentUser.id, requestedByUserName: currentUser.name,
          responderStaff: target,
          fromStaff: target, targetStaff: link,
          fromUserId: currentUser.id, fromUserName: currentUser.name,
          myDate: _swapTheirDate.date, myShiftType: _swapTheirDate.type, myShiftLabel: _swapTheirDate.label,
          theirDate: null, theirShiftType: null, theirShiftLabel: null,
          isOpen: false, reason, assignmentSource: requestSource,
          // Xin ca chỉ cần chính chủ ca đồng ý, kể cả ca ban đầu do Admin phân công.
          requiresAdminApproval: false,
          month: requestM, year: requestY,
          myShift: requestIsNight ? _swapTheirDate.type : null,
          myDayCN: _swapTheirDate.type === 'day_cn', theirShift: null, theirDayCN: false
        };
        await window._saveSwapRequest(requestReq);
        closeModal('modalSwap');
        showToast(`Đã gửi yêu cầu xin ca đến ${target} ✉️`, 'success');
        if (window._writeLog) window._writeLog({
          userId: currentUser.id, userName: currentUser.name, action: 'shift_request', target,
          detail: `Xin nhận ca: ${_swapTheirDate.label} từ ${target}`, month: requestM, year: requestY
        });
        return;
      }
      if (!_swapMyDate) { await dlgAlert('Chọn ca của bạn muốn nhường!', { icon: '📅', iconCls: 'ic-warn' }); return; }
      // Kiểm tra trùng
      const dupCheck = (window._swapRequests || []).find(r =>
        r.status === 'pending' && r.fromStaff === link &&
        r.myDate === _swapMyDate.date && r.myShiftType === _swapMyDate.type
      );
      if (dupCheck) {
        await dlgAlert('Bạn đã có yêu cầu đổi ca đang chờ cho ca này!', { icon: '⚠️', iconCls: 'ic-warn' });
        return;
      }

      const [myY, myM] = _swapMyDate.date.split('-').map(Number);
      const myD = Number(_swapMyDate.date.split('-')[2]);
      const isNightShift = ['toi', 't7', 'toicn'].includes(_swapMyDate.type);
      const assignmentSource = isNightShift ? getAssignmentSource(myM, myY, link, myD) : 'self';
      const req = {
        id: 'swap_' + Date.now(),
        status: 'pending',
        createdAt: Date.now(),
        updatedAt: Date.now(),
        fromStaff: link,
        fromUserId: currentUser.id,
        fromUserName: currentUser.name,
        myDate: _swapMyDate.date,
        myShiftType: _swapMyDate.type,
        myShiftLabel: _swapMyDate.label,
        targetStaff: target || null,
        isOpen: !target,
        theirDate: _swapTheirDate ? _swapTheirDate.date : null,
        theirShiftType: _swapTheirDate ? _swapTheirDate.type : null,
        theirShiftLabel: _swapTheirDate ? _swapTheirDate.label : null,
        reason,
        assignmentSource,
        requiresAdminApproval: false,
        month: myM, year: myY,
        // Giữ tương thích với code cũ
        myShift: ['toi', 't7', 'toicn'].includes(_swapMyDate.type) ? _swapMyDate.type : null,
        myDayCN: _swapMyDate.type === 'day_cn',
        theirShift: _swapTheirDate && ['toi', 't7', 'toicn'].includes(_swapTheirDate.type) ? _swapTheirDate.type : null,
        theirDayCN: _swapTheirDate ? _swapTheirDate.type === 'day_cn' : false,
      };

      await window._saveSwapRequest(req);
      closeModal('modalSwap');
      showToast(`Đã gửi yêu cầu đổi ca đến ${target} ✉️`, 'success');

      if (window._writeLog) window._writeLog({
        userId: currentUser.id, userName: currentUser.name,
        action: 'swap_request', target,
        detail: `Gửi yêu cầu đổi: ${_swapMyDate.label} → ${target}`,
        month: myM, year: myY
      });
    }

    async function respondSwap(reqId, accept) {
      if (_swapProcessingIds.has(reqId)) return;
      const req = (window._swapRequests || []).find(r => r.id === reqId);
      if (!req || req.status !== 'pending') { showToast('Yêu cầu không còn hợp lệ', 'warn'); return; }
      if (getSwapExpiry(req)?.expired) {
        await window._updateSwapRequest(reqId, { status: 'expired', updatedAt: Date.now() });
        showToast('Yêu cầu đổi ca đã hết hạn', 'warn'); return;
      }
      const link = myStaffLink();
      const responder = req.responderStaff || req.targetStaff;
      if (!link || responder !== link) {
        await dlgAlert('Bạn không có quyền xử lý yêu cầu này!', { icon: '🔒', iconCls: 'ic-danger' }); return;
      }
      _swapProcessingIds.add(reqId);
      try {
        if (!accept) {
          const ok = await dlgConfirm(
            `Từ chối yêu cầu đổi ca từ <strong>${req.fromStaff}</strong>?`,
            { title: 'Từ chối', icon: '❌', iconCls: 'ic-danger', okLabel: 'Từ chối', okCls: 'btn-red' }
          );
          if (!ok) return;
          await window._updateSwapRequest(reqId, { status: 'rejected', updatedAt: Date.now() });
          showToast('Đã từ chối yêu cầu đổi ca', 'info');
          return;
        }
        const isShiftRequest = req.requestType === 'request_shift';
        const ok = await dlgConfirm(
          isShiftRequest
            ? `Đồng ý chuyển ca này cho <strong>${req.requestedByStaff}</strong>?<br>
       <span style="font-size:12px;color:var(--text2)">${req.myShiftLabel}</span>`
            : `Đồng ý đổi ca với <strong>${req.fromStaff}</strong>?<br>
     <span style="font-size:12px;color:var(--text2)">Ca sẽ được hoán đổi tự động trên lịch.</span>`,
          { title: isShiftRequest ? 'Xác nhận cho ca' : 'Xác nhận đổi ca', icon: isShiftRequest ? '🙋' : '🔄', iconCls: 'ic-info', okLabel: isShiftRequest ? '✅ Đồng ý cho ca' : '✅ Đồng ý & Đổi', okCls: 'btn-primary' }
        );
        if (!ok) return;
        await executeSwap(req);
      } finally {
        _swapProcessingIds.delete(reqId);
      }
    }

    async function executeSwap(req) {
      const [myY, myM, myD] = req.myDate.split('-').map(Number);

      // Xử lý ca của người GỬI
      const myDs2 = req.myDate;
      if (req.myShiftType === 'day_cn' || req.myDayCN) {
        const k = mk(myM, myY);
        if (!window._attDay[k]) window._attDay[k] = {};
        if (!window._attDay[k][req.fromStaff]) window._attDay[k][req.fromStaff] = {};
        delete window._attDay[k][req.fromStaff][myD];
        if (!window._attDay[k][req.targetStaff]) window._attDay[k][req.targetStaff] = {};
        window._attDay[k][req.targetStaff][myD] = true;
        if (window._saveAttDay) await window._saveAttDay(myM, myY);
      } else if (req.myShiftType === 'hl_day') {
        const k = myM + '_' + myY;
        if (!window._hlDayReg[k]) window._hlDayReg[k] = {};
        let arr = (window._hlDayReg[k][myDs2] || []).filter(x => x !== req.fromStaff);
        if (!arr.includes(req.targetStaff)) arr.push(req.targetStaff);
        window._hlDayReg[k][myDs2] = arr;
        if (window._saveHlDayReg) await window._saveHlDayReg(myM, myY);
      } else if (req.myShiftType === 'hl_night') {
        const k = myM + '_' + myY;
        if (!window._hlReg[k]) window._hlReg[k] = {};
        let arr = (window._hlReg[k][myDs2] || []).filter(x => x !== req.fromStaff);
        if (!arr.includes(req.targetStaff)) arr.push(req.targetStaff);
        window._hlReg[k][myDs2] = arr;
        if (window._saveHlReg) await window._saveHlReg(myM, myY);
      } else {
        const fromShift = req.myShiftType || req.myShift || getC(myM, myY, req.fromStaff, myD);
        const fromMeta = getAssignmentMeta(myM, myY, req.fromStaff, myD);
        setC(myM, myY, req.fromStaff, myD, null);
        if (fromShift) setC(myM, myY, req.targetStaff, myD, fromShift, fromMeta || { source: 'self', assignedBy: currentUser?.name || 'Hệ thống', assignedAt: Date.now() });
      }

      // Xử lý ca ngược lại nếu đổi 2 chiều
      if (req.theirDate) {
        const [theirY, theirM, theirD] = req.theirDate.split('-').map(Number);
        const theirDs2 = req.theirDate;
        if (req.theirShiftType === 'day_cn' || req.theirDayCN) {
          const k2 = mk(theirM, theirY);
          if (!window._attDay[k2]) window._attDay[k2] = {};
          if (!window._attDay[k2][req.targetStaff]) window._attDay[k2][req.targetStaff] = {};
          delete window._attDay[k2][req.targetStaff][theirD];
          if (!window._attDay[k2][req.fromStaff]) window._attDay[k2][req.fromStaff] = {};
          window._attDay[k2][req.fromStaff][theirD] = true;
          if (window._saveAttDay) await window._saveAttDay(theirM, theirY);
        } else if (req.theirShiftType === 'hl_day') {
          const k2 = theirM + '_' + theirY;
          if (!window._hlDayReg[k2]) window._hlDayReg[k2] = {};
          let arr = (window._hlDayReg[k2][theirDs2] || []).filter(x => x !== req.targetStaff);
          if (!arr.includes(req.fromStaff)) arr.push(req.fromStaff);
          window._hlDayReg[k2][theirDs2] = arr;
          if (window._saveHlDayReg) await window._saveHlDayReg(theirM, theirY);
        } else if (req.theirShiftType === 'hl_night') {
          const k2 = theirM + '_' + theirY;
          if (!window._hlReg[k2]) window._hlReg[k2] = {};
          let arr = (window._hlReg[k2][theirDs2] || []).filter(x => x !== req.targetStaff);
          if (!arr.includes(req.fromStaff)) arr.push(req.fromStaff);
          window._hlReg[k2][theirDs2] = arr;
          if (window._saveHlReg) await window._saveHlReg(theirM, theirY);
        } else {
          const targetShift = req.theirShiftType || req.theirShift || getC(theirM, theirY, req.targetStaff, theirD);
          const targetMeta = getAssignmentMeta(theirM, theirY, req.targetStaff, theirD);
          setC(theirM, theirY, req.targetStaff, theirD, null);
          if (targetShift) setC(theirM, theirY, req.fromStaff, theirD, targetShift, targetMeta || { source: 'self', assignedBy: currentUser?.name || 'Hệ thống', assignedAt: Date.now() });
        }
      }

      await window._updateSwapRequest(req.id, {
        status: 'accepted', updatedAt: Date.now(), acceptedBy: currentUser.name,
      });

      const isShiftRequest = req.requestType === 'request_shift';
      if (window._writeLog) window._writeLog({
        userId: currentUser.id, userName: currentUser.name,
        action: 'swap_accepted', target: req.fromStaff,
        detail: isShiftRequest
          ? `Cho ca: ${req.fromStaff} → ${req.targetStaff} | ${req.myDate}`
          : `Đổi ca: ${req.fromStaff} ↔ ${req.targetStaff} | ${req.myDate}`,
        month: req.month, year: req.year
      });

      renderAll();
      showToast(isShiftRequest
        ? `🎉 Đã chuyển ca từ ${req.fromStaff} sang ${req.targetStaff}!`
        : `🎉 Đổi ca thành công! ${req.fromStaff} ↔ ${req.targetStaff}`, 'success');
    }

    async function cancelSwap(reqId) {
      const req = (window._swapRequests || []).find(r => r.id === reqId);
      const link = myStaffLink();
      const isOwner = req && (req.requestType === 'request_shift'
        ? req.requestedByStaff === link
        : req.fromStaff === link);
      if (!req || req.status !== 'pending' || !isOwner) {
        await dlgAlert('Chỉ KTV tạo yêu cầu mới được hủy!', { icon: '🔒', iconCls: 'ic-danger' });
        return;
      }
      const ok = await dlgConfirmDanger('Hủy yêu cầu đổi ca này?', { title: 'Hủy yêu cầu', okLabel: 'Hủy' });
      if (!ok) return;
      await window._updateSwapRequest(reqId, { status: 'cancelled', updatedAt: Date.now() });
      showToast('Đã hủy yêu cầu', 'info');
    }

    async function deleteSwapReqAdmin(id) {
      if (!hasPerm('swap.manage')) return;
      const ok = await dlgConfirmDanger('Xóa record đổi ca này?', { okLabel: 'Xóa' });
      if (!ok) return;
      await window._deleteSwapRequest(id);
      showToast('Đã xóa', 'info');
    }

    // ── Hàm lấy thông tin swap của một ngày cụ thể ──
    function getSwapInfoForDate(ds) {
      const accepted = (window._swapRequests || []).filter(r =>
        r.status === 'accepted' && (r.myDate === ds || r.theirDate === ds)
      );
      const pending = (window._swapRequests || []).filter(r =>
        r.status === 'pending' && (r.myDate === ds || r.theirDate === ds)
      );
      return { accepted, pending };
    }
    function getSwapExpiry(req) {
      if (req.status !== 'pending') return null;
      const expireAt = req.createdAt + 24 * 60 * 60 * 1000;
      const remain = expireAt - Date.now();
      return { expireAt, remain, expired: remain <= 0 };
    }
    function renderSwapPanel() {
      const link = myStaffLink();
      const all = (window._swapRequests || []);
      const now = Date.now();

      function fmtDate(ds) {
        if (!ds) return '—';
        const [y, m, d] = ds.split('-').map(Number);
        return `${['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'][dowOf(y, m, d)]}, ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
      }
      function fmtTime(ts) {
        const dt = new Date(ts);
        return `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')} ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
      }
      function statusBadge(s) {
        const map = {
          pending: ['⏳ Chờ xác nhận', '#fef7e8', '#d97706'],
          accepted: ['✅ Đã đổi thành công', '#f0fdf4', '#16a34a'],
          rejected: ['❌ Từ chối', '#fef2f2', '#dc2626'],
          cancelled: ['🚫 Đã hủy', '#f7f9fd', '#8ea5c0'],
        };
        const [lbl, bg, col] = map[s] || ['?', '#fff', '#000'];
        return `<span class="swap-status" style="background:${bg};color:${col}">${lbl}</span>`;
      }
      function expiryBadge(req) {
        const exp = getSwapExpiry(req);
        if (!exp) return '';
        if (exp.expired) return `<span class="swap-expiry" style="background:#fef2f2;color:#dc2626">⌛ Đã hết hạn</span>`;
        const h = Math.floor(exp.remain / 3600000);
        const mn = Math.floor((exp.remain % 3600000) / 60000);
        const col = exp.remain < 3600000 ? '#dc2626' : exp.remain < 7200000 ? '#d97706' : '#16a34a';
        const bg = exp.remain < 3600000 ? '#fef2f2' : exp.remain < 7200000 ? '#fffbeb' : '#f0fdf4';
        return `<span class="swap-expiry" style="background:${bg};color:${col}">⏱ Còn ${h}h ${mn}p</span>`;
      }

      function makeCard(req) {
        const isShiftRequest = req.requestType === 'request_shift';
        const isMine = isShiftRequest ? req.requestedByStaff === link : req.fromStaff === link;
        const isTarget = (req.responderStaff || req.targetStaff) === link;
        const borderMap = { pending: 'var(--gold)', accepted: 'var(--green)', rejected: 'var(--red)', cancelled: 'var(--border2)' };
        const borderCol = borderMap[req.status] || 'var(--border2)';
        const canRespond = req.status === 'pending' && !isMine && isTarget;
        const canCancel = req.status === 'pending' && isMine;
        const myLabel = req.myShiftLabel || (req.myDayCN ? '☀️ Ca ngày CN' : req.myShift ? `🌙 Ca tối (${req.myShift})` : '?');
        const theirLabel = req.theirShiftLabel || (req.theirDayCN ? '☀️ Ca ngày CN' : req.theirShift ? `🌙 Ca tối (${req.theirShift})` : null);

        const flowLabel = isShiftRequest
          ? `🙋 ${req.requestedByStaff} xin ca của ${req.fromStaff}`
          : `${theirLabel ? '🔄' : '📤'} ${req.fromStaff} ${theirLabel ? '↔' : '→'} ${req.targetStaff || '📢 Tất cả'}`;
        const typeChip = isShiftRequest
          ? '<span class="swap-type-chip request">XIN CA</span>'
          : theirLabel
            ? '<span class="swap-type-chip exchange">ĐỔI 2 CHIỀU</span>'
            : '<span class="swap-type-chip handover">NHƯỜNG CA</span>';

        return `<div class="swap-card" style="border-left-color:${borderCol}">
      <div class="swap-card-head">
        <div>
          <div class="swap-card-title">${flowLabel}${typeChip}</div>
          <div class="swap-card-meta">
            <span>🕐 ${fmtTime(req.createdAt)}</span>
            ${req.updatedAt !== req.createdAt ? `<span>· cập nhật ${fmtTime(req.updatedAt)}</span>` : ''}
            ${expiryBadge(req)}
          </div>
        </div>
        ${statusBadge(req.status)}
      </div>
      <div class="swap-shift-grid">
        <div class="swap-shift-box" style="background:var(--blue-l)">
          <div class="swap-shift-box-label" style="color:var(--blue)">${isShiftRequest ? '👤 Chủ ca' : '📤 Người giao'}: ${req.fromStaff}</div>
          <div class="swap-shift-name">${myLabel}</div>
          <div class="swap-shift-date">📅 ${fmtDate(req.myDate)}</div>
        </div>
        <div class="swap-shift-arrow">${theirLabel ? '↔' : '→'}</div>
        ${theirLabel
            ? `<div class="swap-shift-box" style="background:var(--green-l)">
               <div class="swap-shift-box-label" style="color:var(--green)">📥 Người đổi: ${req.targetStaff}</div>
               <div class="swap-shift-name">${theirLabel}</div>
               <div class="swap-shift-date">📅 ${fmtDate(req.theirDate)}</div>
             </div>`
            : `<div class="swap-shift-box" style="background:var(--surface);border:1.5px dashed var(--border2)">
               <div style="font-size:12px;color:var(--text3);line-height:1.6">
                 ${isShiftRequest
              ? `🙋 ${req.requestedByStaff} muốn nhận ca này`
              : req.isOpen ? '📢 Ai nhận trước được' : `${req.targetStaff || '?'} trực thay, không đổi lại`}
               </div>
             </div>`
          }
      </div>
      ${req.reason ? `<div class="swap-reason">💬 ${req.reason}</div>` : ''}
      <div class="swap-actions">
        ${canRespond ? `
          <button class="btn btn-primary btn-sm respond-swap-btn" data-id="${req.id}" data-accept="true">${isShiftRequest ? '✅ Đồng ý cho ca' : '✅ Đồng ý & Đổi'}</button>
          <button class="btn btn-red btn-sm respond-swap-btn" data-id="${req.id}" data-accept="false">❌ Từ chối</button>` : ''}
        ${canCancel ? `<button class="btn btn-sm cancel-swap-btn" data-id="${req.id}">🚫 Hủy</button>` : ''}
        ${isAdmin() && req.status !== 'pending' ? `<button class="btn btn-sm btn-red delete-swap-btn" data-id="${req.id}">🗑</button>` : ''}
      </div>
    </div>`;
      }

      const openShifts = all.filter(r => r.status === 'pending' && r.requestType !== 'request_shift' && (!r.targetStaff || r.isOpen) && r.fromStaff !== link);
      const incoming = all.filter(r => r.status === 'pending' && !r.isOpen && (r.responderStaff || r.targetStaff) === link).sort((a, b) => b.createdAt - a.createdAt);
      const outgoing = all.filter(r => r.status === 'pending' && (r.requestType === 'request_shift' ? r.requestedByStaff === link : r.fromStaff === link)).sort((a, b) => b.createdAt - a.createdAt);
      const hist = all.filter(r => r.status !== 'pending' && (isAdmin() || r.fromStaff === link || r.targetStaff === link || r.requestedByStaff === link || r.responderStaff === link) && (now - (r.updatedAt || r.createdAt)) < SWAP_HISTORY_RETENTION_MS).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 30);

      // ── CA CẦN NGƯỜI NHẬN ──
      let openHtml = '';
      if (openShifts.length) {
        openHtml = `<div style="margin-bottom:18px">
      <div class="swap-section-title">📢 Ca cần người nhận <span class="cnt-badge gold">${openShifts.length}</span></div>` +
          openShifts.map(r => {
            const exp = getSwapExpiry(r);
            const expired = exp && exp.expired;
            return `<div class="swap-open-card">
          <div class="swap-open-info">
            <div class="swap-open-name">${r.fromStaff} nhường ca</div>
            <div class="swap-open-shift">${r.myShiftLabel || '?'} &nbsp;·&nbsp; 📅 ${fmtDate(r.myDate)}</div>
            ${r.reason ? `<div class="swap-open-reason">💬 ${r.reason}</div>` : ''}
          </div>
          <div class="swap-open-actions">
            ${expired
                ? `<span style="font-size:11.5px;color:#dc2626;font-weight:700">⌛ Hết hạn</span>`
                : `<button class="btn btn-primary btn-sm claim-open-btn" data-id="${r.id}">🙋 Nhận ca!</button>`
              }
            ${(r.fromStaff === link) ? `<button class="btn btn-sm cancel-swap-btn" data-id="${r.id}">Hủy</button>` : ''}
          </div>
        </div>`;
          }).join('') + '</div>';
      }

      // ── CHỜ XÁC NHẬN ──
      const incomingHtml = incoming.length
        ? `<div style="margin-bottom:18px">
        <div class="swap-section-title">📬 Chờ bạn xác nhận <span class="cnt-badge">${incoming.length}</span></div>
        ${incoming.map(makeCard).join('')}
      </div>`
        : (!openShifts.length
          ? `<div class="swap-empty">✅ Không có yêu cầu nào đang chờ bạn</div>`
          : '');

      // ── YÊU CẦU ĐÃ GỬI ──
      const outgoingHtml = outgoing.length
        ? `<div style="margin-bottom:18px;margin-top:4px">
        <div class="swap-section-title">📤 Yêu cầu bạn đã gửi</div>
        ${outgoing.map(makeCard).join('')}
      </div>`
        : '';

      // ── LỊCH SỬ ──
      const histHtml = hist.length
        ? `<div class="swap-hist-sep">
        <div class="swap-section-title">📋 Lịch sử 30 ngày gần nhất</div>
        ${hist.map(makeCard).join('')}
      </div>`
        : '';

      document.getElementById('swapIncoming').innerHTML = openHtml + incomingHtml;
      document.getElementById('swapOutgoing').innerHTML = outgoingHtml;
      document.getElementById('swapHistory').innerHTML = histHtml;

      // Gắn sự kiện
      document.getElementById('tSwap').querySelectorAll('.claim-open-btn').forEach(btn => { btn.onclick = () => claimOpenShift(btn.dataset.id); });
      document.getElementById('tSwap').querySelectorAll('.cancel-swap-btn').forEach(btn => { btn.onclick = () => cancelSwap(btn.dataset.id); });
      document.getElementById('tSwap').querySelectorAll('.respond-swap-btn').forEach(btn => { btn.onclick = () => respondSwap(btn.dataset.id, btn.dataset.accept === 'true'); });
      document.getElementById('tSwap').querySelectorAll('.delete-swap-btn').forEach(btn => { btn.onclick = () => deleteSwapReqAdmin(btn.dataset.id); });
    }
    function _showSwapTooltip(td) {
      const d = parseInt(td.dataset.d || '0');
      if (!d) return;
      const m = gM(), y = gY();
      const ds = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const { accepted, pending } = getSwapInfoForDate(ds);

      document.querySelectorAll('.swap-tooltip').forEach(el => el.remove());
      if (!accepted.length && !pending.length) return;

      const tip = document.createElement('div');
      tip.className = 'swap-tooltip';
      tip.style.cssText = `position:fixed;z-index:9999;background:#1a2d4a;color:#fff;
    border-radius:8px;padding:8px 12px;font-size:12px;font-weight:700;
    pointer-events:none;line-height:1.7;max-width:220px;box-shadow:0 4px 16px rgba(0,0,0,0.25)`;

      function directionForDate(r) {
        // Ngày thuộc ca người gửi: A → B. Ngày thuộc ca đổi lại: B → A.
        if (r.theirDate === ds) return `${r.targetStaff} → ${r.fromStaff}`;
        return `${r.fromStaff} → ${r.targetStaff}`;
      }
      let lines = [];
      accepted.forEach(r => lines.push(`✅ ${directionForDate(r)}`));
      pending.forEach(r => lines.push(`⏳ ${directionForDate(r)}`));
      tip.innerHTML = lines.join('<br>');
      document.body.appendChild(tip);

      // Tính vị trí sau khi đã thêm vào DOM để biết kích thước thật
      const rect = td.getBoundingClientRect();
      const tipW = tip.offsetWidth || 220;
      const tipH = tip.offsetHeight || 60;
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      // Mặc định: hiện bên dưới ô
      let left = rect.left;
      let top = rect.bottom + 6;

      // Nếu bị tràn phải → dịch sang trái
      if (left + tipW > vw - 8) left = vw - tipW - 8;
      if (left < 4) left = 4;

      // Nếu bị tràn xuống dưới → hiện bên trên ô
      if (top + tipH > vh - 8) top = rect.top - tipH - 6;
      if (top < 4) top = 4;

      tip.style.left = left + 'px';
      tip.style.top = top + 'px';
    }
    async function claimOpenShift(reqId) {
      if (_swapProcessingIds.has(reqId)) return;
      const req = (window._swapRequests || []).find(r => r.id === reqId);
      if (!req || req.status !== 'pending') {
        showToast('Ca này đã có người nhận rồi!', 'warn'); return;
      }
      if (getSwapExpiry(req)?.expired) {
        await window._updateSwapRequest(reqId, { status: 'expired', updatedAt: Date.now() });
        showToast('Yêu cầu đổi ca đã hết hạn', 'warn'); return;
      }
      const link = myStaffLink();
      if (!link) {
        await dlgAlert('Tài khoản chưa liên kết KTV!', { icon: '⚠️', iconCls: 'ic-warn' });
        return;
      }
      if (req.fromStaff === link) {
        await dlgAlert('Bạn không thể nhận ca của chính mình!', { icon: '⚠️', iconCls: 'ic-warn' });
        return;
      }
      const ok = await dlgConfirm(
        `Nhận ca từ <strong>${req.fromStaff}</strong>?<br>
     <span style="font-size:12px;color:var(--text2)">${req.myShiftLabel}</span><br>
     <span style="font-size:11.5px;color:var(--text3)">Ca sẽ chuyển sang tên bạn ngay lập tức.</span>`,
        { title: 'Nhận ca này', icon: '🙋', iconCls: 'ic-info', okLabel: '✅ Nhận ca', okCls: 'btn-primary' }
      );
      if (!ok) return;

      _swapProcessingIds.add(reqId);
      try {
        // Transaction bảo đảm chỉ KTV bấm nhận đầu tiên giành được ca.
        const result = await window._claimOpenSwapRequest(reqId, link, currentUser?.name);
        if (!result?.ok) {
          showToast('Ca này đã có người nhận rồi!', 'warn');
          return;
        }
        await executeSwap(result.request);
      } catch (error) {
        console.error('Claim open shift failed:', error);
        const quotaError = /resource-exhausted|quota|429/i.test(String(error?.code || error?.message || ''));
        await dlgAlert(
          quotaError
            ? 'Firebase đang tạm hết hạn mức truy cập. Vui lòng chờ vài phút rồi thử lại.'
            : `Không thể nhận ca: ${error?.message || 'Lỗi kết nối dữ liệu'}`,
          { title: 'Chưa nhận được ca', icon: '⚠️', iconCls: 'ic-warn' }
        );
      } finally {
        _swapProcessingIds.delete(reqId);
      }
    }
