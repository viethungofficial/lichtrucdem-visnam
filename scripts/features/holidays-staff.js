// ============================================================
    // HOLIDAY MANAGEMENT
    // ============================================================
    function selectMult(v) {
      _selectedMult = v;
      ['1', '15', '2'].forEach(k => {
        const btn = document.getElementById('mBtn' + k);
        if (btn) { btn.className = 'mult-btn'; if (k === v.replace('.', '')) btn.classList.add('sel-x' + k); }
      });
      updateHlPreview();
    }
    function updateHlPreview() {
      const mult = parseFloat(_selectedMult);
      const stdH = parseFloat(document.getElementById('hlStdHours').value || 8);
      const dayEffH = (8 * mult).toFixed(1);
      const nightEffH = (4.5 * mult).toFixed(1);
      const dayCong = (8 * mult / stdH).toFixed(2);
      const nightCong = (4.5 * mult / stdH).toFixed(2);
      const multLbl = { '1': '×1', '1.5': '×1.5', '2': '×2' }[_selectedMult] || '×' + _selectedMult;
      document.getElementById('hlCalcPreview').innerHTML =
        `☀️ <strong>Trực ngày</strong>: 8h × ${multLbl} = <strong>${dayEffH}h</strong> = <strong style="color:var(--green)">${dayCong} công</strong><br>
     🌙 <strong>Trực đêm</strong>: 4,5h × ${multLbl} = <strong>${nightEffH}h</strong> = <strong style="color:var(--blue)">${nightCong} công</strong>`;
    }
    function renderHolidays() {
      const years = new Set();
      window._holidays.forEach(h => years.add(h.startDate ? h.startDate.substring(0, 4) : ''));
      const hlYear = document.getElementById('hlYear');
      const curVal = hlYear.value;
      hlYear.innerHTML = '<option value="0">-- Tất cả --</option>' +
        [...years].sort().reverse().map(y => `<option value="${y}" ${curVal === y ? 'selected' : ''}>${y}</option>`).join('');
      const filterY = hlYear.value;
      let list = window._holidays.slice().sort((a, b) => a.startDate.localeCompare(b.startDate));
      if (filterY && filterY !== '0') list = list.filter(h => h.startDate && h.startDate.startsWith(filterY));
      const colorMap = { red: '#c0392b', orange: '#d35400', purple: '#7c3aed' };
      const multLabel = { '1': '×1 Lương thường', '1.5': '×1.5 Tăng 50%', '2': '×2 Gấp đôi' };
      const multCls = { '1': 'x1', '1.5': 'x15', '2': 'x2' };
      if (!list.length) {
        document.getElementById('holidayList').innerHTML = `<div class="hl-empty">🎌 Chưa có ngày nghỉ lễ nào. Nhấn "Thêm ngày nghỉ" để bắt đầu.</div>`;
        return;
      }
      document.getElementById('holidayList').innerHTML = list.map(h => {
        const fmtDate = (ds) => { if (!ds) return ''; const [y, m, d] = ds.split('-'); return `${d}/${m}/${y}`; };
        const dateStr = h.endDate && h.endDate !== h.startDate ? `${fmtDate(h.startDate)} → ${fmtDate(h.endDate)}` : fmtDate(h.startDate);
        const col = colorMap[h.color || 'red'];
        const mult = h.mult || '1.5';
        const stdH = h.stdHours || 8;
        const multVal = parseFloat(mult);
        const dayEffH = (8 * multVal).toFixed(1);
        const dayCong = (8 * multVal / parseFloat(stdH)).toFixed(2);
        const nightEffH = (4.5 * multVal).toFixed(1);
        const nightCong = (4.5 * multVal / parseFloat(stdH)).toFixed(2);
        return `<div class="holiday-item">
      <div style="width:5px;min-height:50px;background:${col};border-radius:3px;flex-shrink:0;align-self:stretch"></div>
      <div class="hl-date">${dateStr}</div>
      <div class="hl-body">
        <div class="hl-name">${h.name}</div>
        <div class="hl-tags">
          <span class="hl-tag hl-tag-mult ${multCls[mult] || 'x15'}">💰 ${multLabel[mult] || '×' + mult}</span>
          <span class="hl-tag" style="background:#fffbeb;border:1px solid #fde68a;color:#b45309">☀️ ngày: ${dayEffH}h = ${dayCong} công</span>
          <span class="hl-tag" style="background:var(--blue-l);border:1px solid var(--blue-m);color:var(--blue)">🌙 đêm: ${nightEffH}h = ${nightCong} công</span>
          ${h.note ? `<span class="hl-tag hl-tag-note">📝 ${h.note}</span>` : ''}
        </div>
      </div>
      <div class="action-btns">
        ${hasPerm('holiday.manage') ? `<button class="btn btn-sm btn-gold" onclick="openEditHoliday('${h.id}')">✏️</button>
        <button class="btn btn-sm btn-red" onclick="deleteHoliday('${h.id}')">🗑</button>` : ''}
      </div>
    </div>`;
      }).join('');
    }
    function openAddHoliday() {
      if (!hasPerm('holiday.manage')) return;
      editHolidayId = null;
      document.getElementById('modalHolidayTitle').textContent = '🎌 Thêm Ngày Nghỉ Lễ';
      document.getElementById('hlStartDate').value = '';
      document.getElementById('hlEndDate').value = '';
      document.getElementById('hlName').value = '';
      document.getElementById('hlColor').value = 'red';
      document.getElementById('hlNote').value = '';
      document.getElementById('hlStdHours').value = '8';
      selectMult('1.5'); updateHlPreview();
      document.getElementById('modalHoliday').classList.remove('hidden');
    }
    function openEditHoliday(id) {
      if (!hasPerm('holiday.manage')) return;
      const h = window._holidays.find(x => x.id === id); if (!h) return;
      editHolidayId = id;
      document.getElementById('modalHolidayTitle').textContent = '✏️ Sửa Ngày Nghỉ Lễ';
      document.getElementById('hlStartDate').value = h.startDate || '';
      document.getElementById('hlEndDate').value = h.endDate || '';
      document.getElementById('hlName').value = h.name || '';
      document.getElementById('hlColor').value = h.color || 'red';
      document.getElementById('hlNote').value = h.note || '';
      document.getElementById('hlStdHours').value = h.stdHours || 8;
      selectMult(h.mult || '1.5'); updateHlPreview();
      document.getElementById('modalHoliday').classList.remove('hidden');
    }
    async function saveHoliday() {
      if (!hasPerm('holiday.manage')) return;
      const startDate = document.getElementById('hlStartDate').value;
      const endDate = document.getElementById('hlEndDate').value;
      const name = document.getElementById('hlName').value.trim();
      const color = document.getElementById('hlColor').value;
      const note = document.getElementById('hlNote').value.trim();
      const mult = _selectedMult;
      const stdHours = parseFloat(document.getElementById('hlStdHours').value) || 8;
      if (!startDate) { await dlgAlert('Vui lòng chọn ngày bắt đầu!', { title: 'Thiếu ngày', icon: '📅', iconCls: 'ic-warn' }); return; }
      if (!name) { await dlgAlert('Vui lòng nhập tên ngày nghỉ!', { title: 'Thiếu tên', icon: '📝', iconCls: 'ic-warn' }); return; }
      const obj = { startDate, endDate, name, color, note, mult, stdHours };
      if (editHolidayId) {
        const h = window._holidays.find(x => x.id === editHolidayId); if (!h) return;
        Object.assign(h, obj);
      } else {
        window._holidays.push({ id: 'hl_' + Date.now(), ...obj });
      }
      if (window._saveHolidays) await window._saveHolidays();
      closeModal('modalHoliday');
      renderHolidays(); renderAll();
      showToast(editHolidayId ? `Đã cập nhật: ${name}` : `Đã thêm ngày lễ: ${name}`, 'success');
    }
    async function deleteHoliday(id) {
      if (!hasPerm('holiday.manage')) return;
      const h = window._holidays.find(x => x.id === id); if (!h) return;
      const ok = await dlgConfirmDanger(
        `Xóa ngày lễ <strong>"${h.name}"</strong>?<br><span style="font-size:12px;color:var(--text3)">Đăng ký trực ngày lễ này cũng sẽ bị ảnh hưởng.</span>`,
        { title: 'Xóa ngày lễ', okLabel: 'Xóa' }
      );
      if (!ok) return;
      window._holidays = window._holidays.filter(x => x.id !== id);
      if (window._saveHolidays) await window._saveHolidays();
      renderHolidays(); renderAll();
      showToast(`Đã xóa: ${h.name}`, 'info');
    }

    // ============================================================
    // STAFF MANAGEMENT
    // ============================================================
    function isStaffLocked(name) { return (window._lockedStaff || []).includes(name); }
    async function toggleLockStaff(name) {
      if (!hasPerm('staff.lock')) return;
      if (!window._lockedStaff) window._lockedStaff = [];
      const idx = window._lockedStaff.indexOf(name);
      if (idx >= 0) window._lockedStaff.splice(idx, 1); else window._lockedStaff.push(name);
      if (window._fbSet) await window._fbSet('config', 'lockedStaff', { list: window._lockedStaff });
      renderStaff(); renderAll();
    }
    function renderStaff() {
      let html = '';
      const canGrant = canGrantPermissions();
      window._staff.forEach((s, idx) => {
        const locked = isStaffLocked(s);
        const sEsc = encodeURIComponent(s);
        const acc = getAccountByStaff(s);
        html += `<tr class="${locked ? 'staff-locked' : ''}">
      <td style="color:var(--text3);font-weight:700">${idx + 1}</td>
      <td style="font-weight:700">${s}${locked ? `<span class="lock-badge">🔒 Đã khóa</span>` : `<span class="unlock-badge">✅ Hoạt động</span>`}</td>
      <td><div class="action-btns" style="justify-content:flex-end">
        ${canGrant && acc ? `<button class="btn btn-sm btn-primary" onclick="openGrantPermModal('${acc.id}')" title="Phân quyền cho KTV này">🔑 Phân Quyền</button>` : ''}
        ${hasPerm('staff.edit') ? `<button class="btn btn-sm btn-gold" onclick="editStaff(${idx})">✏️ Sửa</button>` : ''}
        ${hasPerm('staff.edit') ? `<button class="btn btn-sm" onclick="openIconPicker(${idx})" 
        title="Chọn icon" style="font-size:15px">
        ${window._iconMap?.[s] || '✓'} Icon
        </button>` : ''}
        ${hasPerm('staff.lock') ? `<button class="btn btn-sm btn-amber" onclick="toggleLockStaff(decodeURIComponent('${sEsc}'))">
          ${locked ? '🔓 Mở khóa' : '🔒 Khóa'}
        </button>` : ''}
        ${hasPerm('staff.delete') ? `<button class="btn btn-sm btn-red" onclick="deleteStaff(${idx})">🗑</button>` : ''}
      </div></td></tr>`;
      });
      document.getElementById('staffTbody').innerHTML = html;
    }
    function addStaff() {
      if (!hasPerm('staff.add')) return;
      const input = document.getElementById('newStaffName');
      const val = input.value.trim();
      if (!val) { dlgAlert('Vui lòng nhập tên KTV!', { title: 'Thiếu tên', icon: '👤', iconCls: 'ic-warn' }); return; }
      if (window._staff.includes(val)) { dlgAlert(`KTV <strong>"${val}"</strong> đã tồn tại!`, { title: 'Trùng tên', icon: '⚠️', iconCls: 'ic-warn' }); return; }
      window._staff.push(val);
      if (window._saveStaffList) window._saveStaffList();
      input.value = ''; renderStaff(); renderAll();
      showToast(`Đã thêm KTV: ${val}`, 'success');
    }
    async function editStaff(idx) {
      if (!hasPerm('staff.edit')) return;
      const oldName = window._staff[idx];
      const newName = await dlgPrompt(`Sửa tên cho KTV <strong>"${oldName}"</strong>`, {
        title: 'Sửa tên KTV', inputLabel: 'Tên mới', inputDefault: oldName, okLabel: 'Lưu'
      });
      if (!newName || !newName.trim() || newName.trim() === oldName) return;
      const fn = newName.trim();
      if (window._staff.includes(fn)) { dlgAlert(`Tên <strong>"${fn}"</strong> đã tồn tại!`, { title: 'Trùng tên', icon: '⚠️', iconCls: 'ic-warn' }); return; }
      for (let k in window._att) { if (window._att[k][oldName]) { window._att[k][fn] = window._att[k][oldName]; delete window._att[k][oldName]; } }
      for (let k in window._attDay) { if (window._attDay[k][oldName]) { window._attDay[k][fn] = window._attDay[k][oldName]; delete window._attDay[k][oldName]; } }
      window._accounts.forEach(a => { if (a.staffLink === oldName) { a.staffLink = fn; if (window._saveAccountDoc) window._saveAccountDoc(a); } });
      window._staff[idx] = fn;
      if (window._saveStaffList) window._saveStaffList();
      const m = gM(), y = gY();
      if (window._saveAtt) window._saveAtt(m, y);
      if (window._saveAttDay) window._saveAttDay(m, y);
      renderStaff(); renderAll();
      showToast(`Đã đổi tên: ${oldName} → ${fn}`, 'success');
    }
    async function deleteStaff(idx) {
      if (!hasPerm('staff.delete')) return;
      const name = window._staff[idx];
      const ok = await dlgConfirmDanger(
        `Xóa KTV <strong>"${name}"</strong> khỏi danh sách?<br><span style="font-size:12px;color:var(--text3)">Dữ liệu trực của KTV này sẽ không còn hiển thị.</span>`,
        { title: 'Xóa KTV', okLabel: 'Xóa' }
      );
      if (ok) {
        window._staff.splice(idx, 1);
        if (window._saveStaffList) window._saveStaffList();
        renderStaff(); renderAll();
        showToast(`Đã xóa KTV: ${name}`, 'info');
      }
    }
