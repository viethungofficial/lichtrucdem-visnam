// ============================================================
// HELPERS
// ============================================================
function gStd() {
  return Math.max(1, +document.getElementById('sS').value || 8);
}
function gStd2() {
  return Math.max(1, +document.getElementById('sS2').value || 8);
}
function gM() {
  return +document.getElementById('sM').value;
}
function gY() {
  return +document.getElementById('sY').value;
}
function gM2() {
  return +document.getElementById('sM2').value;
}
function gY2() {
  return +document.getElementById('sY2').value;
}
function daysIn(y, m) {
  return new Date(y, m, 0).getDate();
}
function dowOf(y, m, d) {
  return new Date(y, m - 1, d).getDay();
}
function mk(m, y) {
  return m + '_' + y;
}
function fillSel(id, curM) {
  const el = document.getElementById(id);
  el.innerHTML = '';
  MN.forEach((mn, i) => {
    const o = document.createElement('option');
    o.value = i + 1;
    o.textContent = mn;
    if (i + 1 === curM) o.selected = true;
    el.appendChild(o);
  });
}
function onMonthYearChange() {
  const m = gM(),
    y = gY();
  if (window._startRealtimeListeners)
    window._startRealtimeListeners(m, y, () => renderAll());
  renderAll();
  publishPresence(null);
}

function getC(m, y, n, d) {
  const k = mk(m, y);
  return window._att[k] && window._att[k][n]
    ? window._att[k][n][d] || null
    : null;
}
function getAssignmentMeta(m, y, n, d) {
  const k = mk(m, y);
  return window._attMeta[k] && window._attMeta[k][n]
    ? window._attMeta[k][n][d] || null
    : null;
}
function getAssignmentSource(m, y, n, d) {
  return getAssignmentMeta(m, y, n, d)?.source || 'unknown';
}
function assignmentLabel(source) {
  return source === 'admin'
    ? 'Admin phân công'
    : source === 'self'
      ? 'KTV tự đăng ký'
      : 'Chưa xác định nguồn';
}
function assignmentDot(source) {
  return `<span style="font-size:8px;vertical-align:super;margin-left:1px;color:${source === 'admin' ? 'var(--amber)' : source === 'self' ? 'var(--green)' : 'var(--text3)'}">●</span>`;
}
function setAssignmentMeta(m, y, n, d, meta) {
  const k = mk(m, y);
  if (!window._attMeta[k]) window._attMeta[k] = {};
  if (!window._attMeta[k][n]) window._attMeta[k][n] = {};
  if (meta) window._attMeta[k][n][d] = meta;
  else delete window._attMeta[k][n][d];
  if (window._saveAttMeta) window._saveAttMeta(m, y);
}
function setC(m, y, n, d, v, assignmentMeta = null) {
  const k = mk(m, y);
  if (!window._att[k]) window._att[k] = {};
  if (!window._att[k][n]) window._att[k][n] = {};
  if (v) window._att[k][n][d] = v;
  else delete window._att[k][n][d];
  if (v) {
    const ownLink = myStaffLink();
    const isOwnShift = !!ownLink && n.trim() === ownLink.trim();
    const source =
      assignmentMeta?.source || (isAdmin() && !isOwnShift ? 'admin' : 'self');
    setAssignmentMeta(
      m,
      y,
      n,
      d,
      assignmentMeta || {
        source,
        assignedBy: currentUser?.name || 'Hệ thống',
        assignedAt: Date.now(),
      }
    );
  } else setAssignmentMeta(m, y, n, d, null);
  if (window._saveAtt) window._saveAtt(m, y);
}
function getCDay(m, y, n, d) {
  const k = mk(m, y);
  return window._attDay[k] && window._attDay[k][n]
    ? window._attDay[k][n][d] || false
    : false;
}

// FIX: toggleSunDay — chỉ update UI của button được nhấn, không rebuild toàn bộ
function toggleSunDay(n, d) {
  if (!canEditSunDay(n, gM(), gY(), d)) return;
  const m = gM(),
    y = gY(),
    k = mk(m, y);
  if (!window._attDay[k]) window._attDay[k] = {};
  if (!window._attDay[k][n]) window._attDay[k][n] = {};
  if (window._attDay[k][n][d]) delete window._attDay[k][n][d];
  else window._attDay[k][n][d] = true;
  if (window._saveAttDay) window._saveAttDay(m, y);
  if (window._writeLog)
    window._writeLog({
      userId: currentUser.id,
      userName: currentUser.name,
      action: 'ca_ngay_cn',
      target: n,
      detail: `${d}/${m}/${y} – ${getCDay(m, y, n, d) ? 'Thêm' : 'Bỏ'} ca ngày CN`,
      before: null,
      after: getCDay(m, y, n, d) || null,
      month: m,
      year: y,
    });
  // FIX: Chỉ update button tương ứng thay vì rebuild toàn bộ sunWrap
  const sunWrap = document.getElementById('sunWrap');
  const btn = sunWrap.querySelector(
    `button.s-btn[data-name="${encodeURIComponent(n)}"][data-d="${d}"]`
  );
  if (btn) {
    const isNow = getCDay(m, y, n, d);
    btn.classList.toggle('active', isNow);
  }
  // Ma trận là màn hình tổng quan: cập nhật huy hiệu ☀ ngay khi thay đổi ca ngày CN.
  renderMatrix();
}

// ============================================================
// TÍNH CÔNG
// ============================================================
function calcP(n, m, y, std) {
  const days = daysIn(y, m);
  let h = 0,
    nT = 0,
    n7 = 0,
    nC = 0,
    nTC = 0;
  let nHLNight = 0,
    hlNightH = 0,
    hlNightCong = 0;
  let nHLDay = 0,
    hlDayH = 0,
    hlDayCong = 0;
  for (let d = 1; d <= days; d++) {
    const hl = getHolidayForDate(y, m, d);
    const t = getC(m, y, n, d);
    if (t && !hl) {
      h += t === 'toi' ? 4.5 : t === 't7' ? 6 : 4.5;
      if (t === 'toi') nT++;
      else if (t === 't7') n7++;
      else if (t === 'toicn') nTC++;
    }
    if (getCDay(m, y, n, d)) {
      nC++;
      h += std;
    }
  }
  const hlDates = getHolidayTrucDatesInMonth(m, y);
  hlDates.forEach(({ d, ds, h: hl }) => {
    const mult = parseFloat(hl.mult || '1.5');
    const stdH = parseFloat(hl.stdHours || '8');
    if (isHlNightReg(m, y, ds, n)) {
      nHLNight++;
      const effH = 4.5 * mult;
      hlNightH += 4.5;
      hlNightCong += effH / stdH;
      h += effH;
    }
    if (isHlDayReg(m, y, ds, n)) {
      nHLDay++;
      const effH = 8 * mult;
      hlDayH += 8;
      hlDayCong += effH / stdH;
    }
  });
  const cong = h / std + hlNightCong + hlDayCong;
  const nHL = nHLNight + nHLDay;
  return {
    h,
    nT,
    n7,
    nC,
    nTC,
    nHLNight,
    nHLDay,
    nHL,
    hlNightH,
    hlDayH,
    hlNightCong,
    hlDayCong,
    tot: nT + n7 + nC + nTC + nHL,
    cong,
  };
}

// ============================================================
// TAB SWITCH
// ============================================================
function switchTab(id, btn) {
  document.querySelectorAll('.swap-tooltip').forEach((el) => el.remove());
  if (currentUser?.role === 'intern' && id !== 'tGames') {
    showToast('Tài khoản Thực tập sinh chỉ được sử dụng mục Giải trí', 'warn');
    return;
  }
  if (id === 't1' && !canViewMatrix()) {
    showToast('Bạn không có quyền xem lịch trực', 'warn');
    return;
  }
  if (id === 't3' && !hasPerm('staff.manage')) {
    showToast('Bạn không có quyền quản lý KTV', 'warn');
    return;
  }
  if (id === 't4' && !canManageAccounts()) {
    showToast('Bạn không có quyền Quản lý Tài khoản', 'warn');
    return;
  }
  if (id === 't5' && !hasPerm('holiday.manage')) {
    showToast('Bạn không có quyền quản lý Ngày Lễ', 'warn');
    return;
  }
  if (id === 't6' && !hasPerm('log.view')) {
    showToast('Bạn không có quyền xem Nhật ký hệ thống', 'warn');
    return;
  }
  if (
    id === 'tCheckin' &&
    !hasPerm('hrm.checkin_own') &&
    !hasPerm('hrm.manage_others')
  ) {
    showToast('Bạn không có quyền dùng Điểm danh HRM', 'warn');
    return;
  }
  if (typeof onAppTabChange === 'function') onAppTabChange(id);
  if (window.innerWidth <= 700)
    setTimeout(
      () =>
        btn?.scrollIntoView({
          behavior: 'smooth',
          block: 'nearest',
          inline: 'center',
        }),
      0
    );
  if (id === 't0') {
    document
      .querySelectorAll('.panel')
      .forEach((p) => p.classList.remove('active'));
    document
      .querySelectorAll('.tab')
      .forEach((b) => b.classList.remove('active'));
    document.getElementById('t0').classList.add('active');
    btn.classList.add('active');
    renderDashboard();
    return;
  }
  if (id === 'tSwap') {
    document
      .querySelectorAll('.panel')
      .forEach((p) => p.classList.remove('active'));
    document
      .querySelectorAll('.tab')
      .forEach((b) => b.classList.remove('active'));
    document.getElementById('tSwap').classList.add('active');
    btn.classList.add('active');
    renderSwapPanel();
    return;
  }
  if (id === 't6') loadAndRenderLog();
  document
    .querySelectorAll('.panel')
    .forEach((p) => p.classList.remove('active'));
  document
    .querySelectorAll('.tab')
    .forEach((b) => b.classList.remove('active'));
  document.getElementById(id).classList.add('active');
  btn.classList.add('active');
  if (id === 't1') renderAll();
  if (id === 't2') {
    document.getElementById('sM2').value = gM();
    document.getElementById('sY2').value = gY();
    document.getElementById('sS2').value = gStd();
    renderStat();
  }
  if (id === 't3') renderStaff();
  if (id === 't4') renderAccounts();
  if (id === 't5') renderHolidays();
  if (id === 'tBulletin' && typeof openBulletinTab === 'function')
    openBulletinTab();
  if (id === 'tGames' && typeof openGamesTab === 'function') openGamesTab();
  if (id === 'tCheckin' && typeof ckPrepareTab === 'function')
    ckPrepareTab(true);
}

// ============================================================
// TOGGLE CA TỐI
// ============================================================
async function toggle(n, d, dw) {
  if (!canEditCell(n, gM(), gY(), d)) return;
  const m = gM(),
    y = gY();
  const hl = getHolidayForDate(y, m, d);
  if (hl) {
    // Ngày lễ: toggle đăng ký đêm lễ
    const ds = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    toggleHlNightReg(n, ds);
    return;
  }
  const cur = getC(m, y, n, d);
  const curSource = cur ? getAssignmentSource(m, y, n, d) : null;
  // Dữ liệu trước bản cập nhật không có attMeta. Super Admin phân loại thủ công
  // để tránh hệ thống tự đoán sai người đã tạo ca.
  if (cur && curSource === 'unknown' && isAdmin()) {
    const source = await _showDialog({
      icon: '●',
      iconCls: 'ic-info',
      title: 'Phân loại ca dữ liệu cũ',
      msg: `Ca của <strong>${n}</strong> ngày <strong>${d}/${m}/${y}</strong> chưa có thông tin người tạo.<br><span style="font-size:12px;color:var(--text3)">Chọn đúng nguồn để lưu vào database. Thao tác này không xóa ca.</span>`,
      actions: [
        { label: 'Hủy', value: null },
        { label: 'KTV tự đăng ký', cls: 'btn-green', value: 'self' },
        { label: 'Admin phân công', cls: 'btn-primary', value: 'admin' },
      ],
    });
    if (!source) return;
    const k = mk(m, y);
    if (!window._attMeta[k]) window._attMeta[k] = {};
    if (!window._attMeta[k][n]) window._attMeta[k][n] = {};
    window._attMeta[k][n][d] = {
      source,
      assignedBy: currentUser.name,
      assignedAt: Date.now(),
      classifiedLegacy: true,
    };
    if (window._saveAttMeta) await window._saveAttMeta(m, y);
    if (window._writeLog)
      window._writeLog({
        userId: currentUser.id,
        userName: currentUser.name,
        action: 'phan_loai_ca_cu',
        target: n,
        detail: `${d}/${m}/${y} – ${assignmentLabel(source)}`,
        before: 'unknown',
        after: source,
        month: m,
        year: y,
      });
    renderMatrix();
    showToast(`Đã lưu nguồn ca: ${assignmentLabel(source)}`, 'success');
    return;
  }
  let next;
  if (dw === 0) next = cur === 'toicn' ? null : 'toicn';
  else if (dw === 6) next = cur === 't7' ? null : 't7';
  else next = cur === 'toi' ? null : 'toi';
  setC(m, y, n, d, next);
  const nextSource = next ? getAssignmentSource(m, y, n, d) : null;
  // Render lại ma trận để giữ đồng thời icon ca đêm và huy hiệu trực ngày CN.
  renderMatrix();
  if (window._writeLog)
    window._writeLog({
      userId: currentUser.id,
      userName: currentUser.name,
      action: 'ca_toi',
      target: n,
      detail: `${d}/${m}/${gY()} – ${next ? 'Thêm ' + next : 'Bỏ ca'} (${assignmentLabel(next ? nextSource : curSource)})`,
      before: cur || null,
      after: next || null,
      month: m,
      year: gY(),
    });
  patchCntRow(m, y);
}

function cellId(n, d) {
  return (
    'cell__' +
    btoa(encodeURIComponent(n)).replace(/[^a-zA-Z0-9]/g, '') +
    '__' +
    d
  );
}
function cntId(d) {
  return 'cnt__' + d;
}

function patchCell(n, d, dw, type, m, y) {
  const el = document.getElementById(cellId(n, d));
  if (!el) return;
  const hl = getHolidayForDate(y, m, d);
  const ds = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const isNightHl = hl && isHlNightReg(m, y, ds, n);
  const past = isPastDay(m, y, d);
  const adminEditable = isAdmin() && past;
  el.className = 'dc';
  if (dw === 0) el.classList.add('vcn');
  if (dw === 6) el.classList.add('vt7');
  if (hl) el.classList.add('c-holiday-truc');
  if (!hl) {
    if (type === 'toi') el.classList.add('c-toi');
    else if (type === 't7') el.classList.add('c-t7');
    else if (type === 'toicn') el.classList.add('c-toicn');
    else el.classList.add('off');
  }
  if (past) {
    if (adminEditable) el.classList.add('past', 'admin-editable');
    else el.classList.add('past', 'no-edit');
  } else if (isTodayDay(m, y, d)) {
    el.classList.add('today-col');
  }
  if (!canEditCell(n, m, y, d)) el.classList.add('no-edit');
  let inner = '';
  if (hl) {
    if (isNightHl)
      inner = `<div class="chk toicn" style="font-size:10px">🌙✓</div>`;
    else inner = `<div class="chk hl">🎌</div>`;
  } else if (type) {
    const ktvIcon = window._iconMap?.[n] || '✓';
    const src = getAssignmentSource(m, y, n, d);
    inner = `<div class="chk ${type}" title="${assignmentLabel(src)}">${ktvIcon}${assignmentDot(src)}</div>`;
  }
  el.innerHTML = inner;
}

function patchCntRow(m, y) {
  const days = daysIn(y, m);
  for (let d = 1; d <= days; d++) {
    const el = document.getElementById(cntId(d));
    if (!el) continue;
    let cnt = 0;
    window._staff.forEach((n) => {
      if (!isStaffLocked(n) && getC(m, y, n, d)) cnt++;
    });
    el.textContent = cnt > 0 ? cnt : '';
    el.className = cnt >= window._staff.length ? 'full' : cnt > 0 ? 'has' : '';
  }
}

// ============================================================
// RENDER MATRIX
// FIX CHÍNH: Xóa listener cũ trước khi gắn listener mới
// ============================================================
let _mxClickHandler = null;

function renderMatrix() {
  const m = gM(),
    y = gY();
  const days = daysIn(y, m);
  document.getElementById('hdrSub').textContent = `Tháng ${m}/${y}`;
  const dates = [];
  for (let d = 1; d <= days; d++) dates.push({ d, dw: dowOf(y, m, d) });

  let h = '<div style="width:100%"><table class="mx"><thead>';
  h += `<tr class="mx-r1"><th class="col-name th-nm">Họ và tên</th>`;
  dates.forEach(({ d, dw }) => {
    const hl = getHolidayForDate(y, m, d);
    const todayCls = isTodayDay(m, y, d) ? ' today-th' : '';
    const hlCls = hl ? ' holiday-th' : '';
    const dowCls = dw === 0 ? ' dcn2' : dw === 6 ? ' dt72' : '';
    const pastStyle = isPastDay(m, y, d) ? 'opacity:.5' : '';
    h += `<th class="col-d${dowCls}${todayCls}${hlCls}" style="${pastStyle}" title="${hl ? hl.name : ''}">${d}</th>`;
  });
  h += '</tr><tr class="mx-r2">';
  h += `<th class="th-nm2 col-name" style="text-align:left;padding-left:14px;font-size:10px;color:rgba(255,255,255,0.85)">17:30–22:00 / 16:00–22:00(T7) | 🎌=click đăng ký đêm lễ</th>`;
  dates.forEach(({ d, dw }) => {
    const hl = getHolidayForDate(y, m, d);
    const dowCls = dw === 0 ? ' dcn' : dw === 6 ? ' dt7' : '';
    const pastStyle = isPastDay(m, y, d) ? 'opacity:.5' : '';
    h += `<th class="col-d${dowCls}${hl ? ' dhl' : ''}" style="${pastStyle}">${hl ? '🎌' : DOW_LBL[dw]}</th>`;
  });
  h += '</tr></thead><tbody class="rows">';

  window._staff.forEach((n) => {
    if (isStaffLocked(n)) return;
    const isSelf = myStaffLink() && n.trim() === myStaffLink().trim();
    const nmAvatar = avatarHtml(n, getAvatarForStaff(n), 20, 'nm-avatar');
    h += `<td class="nm" data-name="${encodeURIComponent(n)}" title="${n} – bấm để xem ảnh đại diện" style="${isSelf ? 'background:linear-gradient(90deg,#fef7e8,#fff);color:var(--amber);font-weight:900;border-right:3px solid var(--gold);' : ''}">${nmAvatar}${isSelf ? '⭐ ' + n : n}</td>`;
    dates.forEach(({ d, dw }) => {
      const hl = getHolidayForDate(y, m, d);
      const ds = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const type = !hl ? getC(m, y, n, d) : null;
      const isNightHl = hl && isHlNightReg(m, y, ds, n);
      const editable = canEditCell(n, m, y, d);
      const past = isPastDay(m, y, d);
      const today = isTodayDay(m, y, d);
      const adminEditable = isAdmin() && past;
      let cls = 'dc';
      if (dw === 0) cls += ' vcn';
      if (dw === 6) cls += ' vt7';
      if (hl) cls += ' c-holiday-truc';
      if (!hl) {
        if (type === 'toi') cls += ' c-toi';
        else if (type === 't7') cls += ' c-t7';
        else if (type === 'toicn') cls += ' c-toicn';
        else cls += ' off';
      }
      if (past) {
        if (adminEditable) cls += ' past admin-editable';
        else cls += ' past no-edit';
      } else if (today) {
        cls += ' today-col';
      }
      if (!editable) cls += ' no-edit';
      const ktvIcon = window._iconMap?.[n] || '✓';
      let inner = '';
      if (hl) {
        if (isNightHl)
          inner = `<div class="chk toicn" style="font-size:14px">🌙${ktvIcon}</div>`;
        else inner = `<div class="chk hl" title="${hl.name}">🎌</div>`;
      } else if (type) {
        const source = getAssignmentSource(m, y, n, d);
        inner = `<div class="chk ${type}" style="font-size:16px" title="${assignmentLabel(source)}">${ktvIcon}${assignmentDot(source)}</div>`;
      }
      // Trực ngày Chủ nhật chỉ hiện khi đã được phân công, để icon KTV của ca đêm luôn là trọng tâm.
      if (dw === 0) {
        const isDay = getCDay(m, y, n, d);
        if (isDay)
          inner += `<span class="sun-day-badge" title="Trực ngày Chủ nhật">☀</span>`;
      }
      const cellid = cellId(n, d);
      h += `<td id="${cellid}" class="${cls}" data-name="${encodeURIComponent(n)}" data-d="${d}" data-dw="${dw}">${inner}</td>`;
    });
    h += '</tr>';
  });

  h += '</tbody><tbody><tr class="cnt-row">';
  h += `<td class="nm col-name" style="font-weight:800;color:var(--text3)">Số người trực tối</td>`;
  dates.forEach(({ d }) => {
    let cnt = 0;
    window._staff.forEach((n) => {
      if (!isStaffLocked(n) && getC(m, y, n, d)) cnt++;
    });
    const cls = cnt >= window._staff.length ? 'full' : cnt > 0 ? 'has' : '';
    h += `<td id="${cntId(d)}" class="${cls}">${cnt > 0 ? cnt : ''}</td>`;
  });
  h += '</tr></tbody></table></div>';

  const mxWrap = document.getElementById('mxWrap');
  // FIX: Xóa listener cũ trước khi gán innerHTML mới
  if (_mxClickHandler) {
    mxWrap.removeEventListener('click', _mxClickHandler);
    _mxClickHandler = null;
  }
  mxWrap.innerHTML = h;

  // FIX: Gán listener mới một lần duy nhất
  _mxClickHandler = function (e) {
    const nmTd = e.target.closest('td.nm');
    if (nmTd && nmTd.dataset.name) {
      openAvatarView(decodeURIComponent(nmTd.dataset.name));
      return;
    }
    const td = e.target.closest('td.dc');
    if (!td) return;
    const name = decodeURIComponent(td.dataset.name || '');
    const d = parseInt(td.dataset.d || '0');
    const dw = parseInt(td.dataset.dw || '0');
    const m = gM(),
      y = gY();
    if (td.classList.contains('no-edit')) {
      if (isKTV() && d >= 20 && !isLateMonthOpen(m, y, d)) {
        showToast(
          'Các ngày từ 20 trở đi chỉ được đăng ký từ ngày 15 hàng tháng.',
          'warning'
        );
      }
      return;
    }
    if (!name || !d) return;
    toggle(name, d, dw);
  };
  mxWrap.addEventListener('click', _mxClickHandler);
  initCrosshair();
}

// ============================================================
// RENDER SUN LIST
// FIX CHÍNH: Xóa listener cũ, gán mới một lần duy nhất
// ============================================================
let _sunClickHandler = null;

function renderSunList() {
  const m = gM(),
    y = gY();
  const days = daysIn(y, m);
  let html = '',
    countSun = 0;
  for (let d = 1; d <= days; d++) {
    if (dowOf(y, m, d) === 0) {
      countSun++;
      const past = isPastDay(m, y, d);
      const today = isTodayDay(m, y, d);
      const hl = getHolidayForDate(y, m, d);
      const rowCls = today ? 'today-sun' : '';
      const pastLabel =
        past && !isAdmin()
          ? `<span style="font-size:10px;color:var(--text3);font-weight:600">(đã qua)</span>`
          : past && isAdmin()
            ? `<span style="font-size:10px;color:var(--amber);font-weight:700">(đã qua – Admin)</span>`
            : '';
      const todayLabel = today
        ? `<span style="font-size:10px;color:var(--gold);font-weight:800">● Hôm nay</span>`
        : '';
      const rowStyle = past && !isAdmin() ? 'opacity:.55' : '';
      html += `<div class="sun-row ${rowCls}" style="${rowStyle}">
        <div class="sun-date">
          <span class="badge">CN, ${d}/${m}</span>
          ${todayLabel}${pastLabel}
          ${hl ? `<span class="holiday-tag">🎌 ${hl.name}</span>` : ''}
        </div>
        <div class="sun-staff">`;
      window._staff.forEach((n) => {
        if (isStaffLocked(n)) return;
        const isDay = getCDay(m, y, n, d);
        const editable = canEditSunDay(n, m, y, d);
        html += `<button class="s-btn ${isDay ? 'active' : ''} ${editable ? '' : 'no-edit'}" data-name="${encodeURIComponent(n)}" data-d="${d}">${n}</button>`;
      });
      html += `</div></div>`;
    }
  }
  if (!countSun)
    html = `<div style="padding:20px;color:var(--text3);font-style:italic">Không có ngày Chủ Nhật trong tháng này.</div>`;

  const sunWrap = document.getElementById('sunWrap');
  // FIX: Xóa listener cũ
  if (_sunClickHandler) {
    sunWrap.removeEventListener('click', _sunClickHandler);
    _sunClickHandler = null;
  }
  sunWrap.innerHTML = html;

  // FIX: Gán listener mới một lần duy nhất
  _sunClickHandler = function (e) {
    const btn = e.target.closest('button.s-btn');
    if (!btn || btn.classList.contains('no-edit')) return;
    const name = decodeURIComponent(btn.dataset.name || '');
    const d = parseInt(btn.dataset.d || '0');
    if (!name || !d) return;
    toggleSunDay(name, d);
  };
  sunWrap.addEventListener('click', _sunClickHandler);
}

// ============================================================
// RENDER HOLIDAY REGISTRATION
// FIX CHÍNH: Xóa listener cũ, gán mới một lần duy nhất
// ============================================================
let _hlClickHandler = null;

function renderHlReg() {
  const m = gM(),
    y = gY();
  const hlDates = getHolidayTrucDatesInMonth(m, y);
  const card = document.getElementById('hlRegCard');
  if (!hlDates.length) {
    card.style.display = 'none';
    return;
  }
  card.style.display = '';

  const multLabel = { 1: '×1', 1.5: '×1.5', 2: '×2' };
  const multCls = { 1: 'mult-x1', 1.5: 'mult-x15', 2: 'mult-x2' };
  let html = '';

  hlDates.forEach(({ d, ds, dw, h: hl }) => {
    const past = isPastDay(m, y, d);
    const rowStyle = past && !isAdmin() ? 'opacity:.55' : '';
    const pastNote =
      past && isAdmin()
        ? `<span style="font-size:10.5px;color:var(--amber);font-weight:700;margin-left:8px">⚠️ Ngày đã qua – Admin chỉnh sửa</span>`
        : '';
    const mult = hl.mult || '1.5';
    const stdH = parseFloat(hl.stdHours || '8');
    const multVal = parseFloat(mult);
    const dayEffH = (8 * multVal).toFixed(1);
    const dayCong = ((8 * multVal) / stdH).toFixed(2);
    const nightEffH = (4.5 * multVal).toFixed(1);
    const nightCong = ((4.5 * multVal) / stdH).toFixed(2);
    const registeredNight = getHlNightRegForDate(m, y, ds);
    const registeredDay = getHlDayRegForDate(m, y, ds);

    html += `<div class="hl-day-block" style="${rowStyle}">
      <div class="hl-day-meta">
        <div class="hl-day-date">${DOW_LBL[dw]}, ${d}/${m}/${y}</div>
        <div class="hl-day-info">
          <div class="hl-day-name">🎌 ${hl.name}${pastNote}</div>
          <div class="hl-day-time">
            <span class="hl-mult-badge ${multCls[mult] || 'mult-x15'}">💰 Hệ số ${multLabel[mult] || '×' + mult}</span>
            <span style="font-size:12px;color:var(--text2);font-weight:600">Quy đổi: ${stdH}h = 1 công</span>
          </div>
        </div>
      </div>
      <div class="hl-shift-section">
        <div class="hl-shift-header day-shift">
          <div class="hl-shift-info">
            <span>☀️ Trực ngày &nbsp;07:30 – 17:30</span>
            <span class="hl-time-badge">8h × ${mult} = ${dayEffH}h = <strong>${dayCong} công</strong></span>
          </div>
          <span class="hl-shift-count ${registeredDay.length ? 'has-ppl' : ''}">
            ${registeredDay.length ? `👥 ${registeredDay.length} người` : 'Chưa có đăng ký'}
          </span>
        </div>
        <div class="hl-staff-row" data-type="day" data-ds="${ds}">`;

    window._staff.forEach((n) => {
      if (isStaffLocked(n)) return;
      const isReg = registeredDay.includes(n);
      const editable = canEditHlReg(n, m, y, d);
      html += `<button class="hl-s-btn ${isReg ? 'active' : ''} ${editable ? '' : 'no-edit'}" data-name="${encodeURIComponent(n)}" data-ds="${ds}" data-type="day">${n}${isReg ? ' ✓' : ''}</button>`;
    });

    html += `</div></div>
      <div class="hl-shift-section" style="margin-top:8px">
        <div class="hl-shift-header night-shift">
          <div class="hl-shift-info">
            <span>🌙 Trực đêm &nbsp;17:30 – 22:00</span>
            <span class="hl-time-badge" style="background:var(--blue-l);border-color:var(--blue-m);color:var(--blue)">4,5h × ${mult} = ${nightEffH}h = <strong>${nightCong} công</strong></span>
          </div>
          <span class="hl-shift-count ${registeredNight.length ? 'has-ppl' : ''}">
            ${registeredNight.length ? `👥 ${registeredNight.length} người` : 'Chưa có đăng ký'}
          </span>
        </div>
        <div class="hl-staff-row" data-type="night" data-ds="${ds}">`;

    window._staff.forEach((n) => {
      if (isStaffLocked(n)) return;
      const isReg = registeredNight.includes(n);
      const editable = canEditHlReg(n, m, y, d);
      html += `<button class="hl-s-btn ${isReg ? 'active' : ''} ${editable ? '' : 'no-edit'}" data-name="${encodeURIComponent(n)}" data-ds="${ds}" data-type="night">${n}${isReg ? ' ✓' : ''}</button>`;
    });

    html += `</div></div></div>`;
  });

  const hlRegWrap = document.getElementById('hlRegWrap');
  // FIX: Xóa listener cũ
  if (_hlClickHandler) {
    hlRegWrap.removeEventListener('click', _hlClickHandler);
    _hlClickHandler = null;
  }
  hlRegWrap.innerHTML = html;

  // FIX: Gán listener mới một lần duy nhất
  _hlClickHandler = function (e) {
    const btn = e.target.closest('button.hl-s-btn');
    if (!btn || btn.classList.contains('no-edit')) return;
    const name = decodeURIComponent(btn.dataset.name || '');
    const ds = btn.dataset.ds || '';
    const type = btn.dataset.type || '';
    if (!name || !ds) return;
    if (type === 'day') toggleHlDayReg(name, ds);
    else toggleHlNightReg(name, ds);
  };
  hlRegWrap.addEventListener('click', _hlClickHandler);
}

function renderAll() {
  const m = gM(),
    y = gY();
  document.getElementById('permBanner1').innerHTML = getPermBannerHtml(m, y);
  renderScheduleAlerts(m, y);
  renderMatrix();
  renderSunList();
  renderHlReg();
}
