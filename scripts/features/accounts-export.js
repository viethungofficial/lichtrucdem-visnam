// ============================================================
    // ACCOUNT MANAGEMENT
    // ============================================================
    // ============================================================
    // AVATAR — upload, resize, render
    // ============================================================
    let _pendingAvatarMy = undefined;
    let _pendingAvatarAcc = undefined;

    function avatarHtml(name, url, size, extraClass) {
      extraClass = extraClass || '';
      if (url) {
        return `<img src="${url}" class="avatar-circle ${extraClass}" style="width:${size}px;height:${size}px" alt="avatar">`;
      }
      const parts = (name || '?').trim().split(/\s+/);
      const letter = ((parts[parts.length - 1] || '?').charAt(0) || '?').toUpperCase();
      const fs = Math.round(size * 0.42);
      return `<div class="avatar-fallback ${extraClass}" style="width:${size}px;height:${size}px;font-size:${fs}px">${letter}</div>`;
    }
    function getStaffCareerStats(name) {
      const stats = { total: 0, night: 0, sunday: 0, holiday: 0, self: 0, swaps: 0, rescues: 0, activeMonths: 0 };
      const months = new Set();
      Object.entries(window._att || {}).forEach(([key, people]) => {
        const [m, y] = key.split('_').map(Number);
        const shifts = people?.[name] || {};
        Object.entries(shifts).forEach(([d, type]) => {
          if (!type) return; stats.total++; stats.night++; months.add(key);
          if (dowOf(y, m, +d) === 0) stats.sunday++;
          if (getAssignmentSource(m, y, name, +d) === 'self') stats.self++;
        });
      });
      Object.entries(window._attDay || {}).forEach(([key, people]) => {
        const shifts = people?.[name] || {};
        Object.entries(shifts).forEach(([, v]) => { if (v) { stats.total++; stats.sunday++; months.add(key); } });
      });
      const countHolidayRegs = source => {
        Object.entries(source || {}).forEach(([key, dates]) => {
          const [m, y] = key.split('_').map(Number);
          Object.entries(dates || {}).forEach(([ds, names]) => {
            if ((names || []).includes(name)) {
              stats.total++; stats.holiday++; months.add(key);
              const d = +ds.split('-')[2]; if (dowOf(y, m, d) === 0) stats.sunday++;
            }
          });
        });
      };
      countHolidayRegs(window._hlReg); countHolidayRegs(window._hlDayReg);
      (window._swapRequests || []).filter(r => r.status === 'accepted').forEach(r => {
        const involved = r.fromStaff === name || r.targetStaff === name || r.requestedByStaff === name;
        if (involved) stats.swaps++;
        if (r.targetStaff === name && r.fromStaff !== name) stats.rescues++;
      });
      stats.activeMonths = months.size;
      return stats;
    }
    function getStaffBadges(name) {
      const manual = (window._manualBadges?.[name] || []).map(b => ({
        ...b, cls: b.cls || 'gold', tip: b.description || `Admin trao bởi ${b.awardedBy || 'Admin'}`, manual: true
      }));
      return manual.slice(0, 3);
    }
    function badgeText(v) {
      return String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    }
    function staffBadgesHtml(name) {
      const badges = getStaffBadges(name);
      return `<div style="font-size:10px;font-weight:900;color:var(--text3);text-align:center;text-transform:uppercase;letter-spacing:.6px;margin-bottom:8px">Huy hiệu (${badges.length})</div>
    <div class="profile-badge-list">${badges.map(b => `<span class="profile-badge ${b.cls}" title="${badgeText(b.tip)}">${badgeText(b.icon)} ${badgeText(b.name)}</span>`).join('') || '<span style="font-size:11px;color:var(--text3)">Chưa có huy hiệu</span>'}</div>`;
    }
    let _editingManualBadge = null;
    function openAwardBadgeModal(preselect = '') {
      if (!hasPerm('staff.award_badge')) return;
      _editingManualBadge = null;
      const sel = document.getElementById('awardStaff');
      sel.innerHTML = (window._staff || []).filter(n => !isStaffLocked(n)).map(n => `<option value="${badgeText(n)}">${badgeText(n)}</option>`).join('');
      if (preselect) sel.value = preselect;
      renderAwardExistingBadges();
      document.getElementById('awardIcon').value = '🏅';
      document.getElementById('awardName').value = '';
      document.getElementById('awardDescription').value = '';
      document.getElementById('awardColor').value = 'gold';
      document.getElementById('awardStaff').disabled = false;
      document.getElementById('awardModalTitle').textContent = '🏅 Trao Huy Hiệu Cho KTV';
      document.getElementById('awardSaveBtn').textContent = '🏅 Trao huy hiệu';
      document.getElementById('modalAwardBadge').classList.remove('hidden');
    }
    function renderAwardExistingBadges() {
      const host = document.getElementById('awardExistingBadges');
      if (!host) return;
      const staff = document.getElementById('awardStaff').value;
      const badges = (window._manualBadges?.[staff] || []);
      host.innerHTML = badges.length
        ? `<div style="font-size:10px;font-weight:900;color:var(--text3);text-transform:uppercase;margin-bottom:7px">Huy hiệu hiện có (${badges.length}/3)</div>
       <div class="profile-badge-list" style="justify-content:flex-start">${badges.map(b => `<span class="profile-badge ${b.cls || 'gold'}">${badgeText(b.icon)} ${badgeText(b.name)}
       <button onclick="editManualBadge(decodeURIComponent('${encodeURIComponent(staff)}'),'${b.id}')" title="Sửa" style="border:0;background:none;color:inherit;cursor:pointer">✎</button>
       <button onclick="revokeManualBadge(decodeURIComponent('${encodeURIComponent(staff)}'),'${b.id}')" title="Thu hồi" style="border:0;background:none;color:inherit;cursor:pointer;font-weight:900">×</button></span>`).join('')}</div>`
        : '<div style="padding:9px 11px;background:var(--surface);border-radius:8px;font-size:11.5px;color:var(--text3)">KTV này chưa có huy hiệu.</div>';
    }
    function editManualBadge(staff, badgeId) {
      if (!isAdmin()) return;
      const badge = (window._manualBadges?.[staff] || []).find(b => b.id === badgeId);
      if (!badge) return;
      openAwardBadgeModal(staff);
      _editingManualBadge = { staff, badgeId };
      document.getElementById('awardStaff').value = staff;
      document.getElementById('awardStaff').disabled = true;
      document.getElementById('awardIcon').value = badge.icon || '🏅';
      document.getElementById('awardName').value = badge.name || '';
      document.getElementById('awardDescription').value = badge.description || '';
      document.getElementById('awardColor').value = badge.cls || 'gold';
      document.getElementById('awardModalTitle').textContent = '✏️ Chỉnh Sửa Huy Hiệu';
      document.getElementById('awardSaveBtn').textContent = '💾 Lưu thay đổi';
    }
    async function saveAwardBadge() {
      if (!isAdmin()) return;
      const staff = document.getElementById('awardStaff').value;
      const icon = document.getElementById('awardIcon').value.trim() || '🏅';
      const name = document.getElementById('awardName').value.trim();
      const description = document.getElementById('awardDescription').value.trim();
      const cls = document.getElementById('awardColor').value;
      if (!staff || !name) { await dlgAlert('Vui lòng chọn KTV và nhập tên huy hiệu!', { icon: '🏅', iconCls: 'ic-warn' }); return; }
      if (!_editingManualBadge && (window._manualBadges?.[staff] || []).length >= 3) {
        await dlgAlert('Mỗi KTV chỉ được tối đa 3 huy hiệu do Admin trao. Hãy sửa hoặc thu hồi một huy hiệu cũ trước!', { title: 'Đã đủ 3 huy hiệu', icon: '🏅', iconCls: 'ic-warn' });
        return;
      }
      if (_editingManualBadge) {
        const target = (window._manualBadges?.[_editingManualBadge.staff] || []).find(b => b.id === _editingManualBadge.badgeId);
        if (!target) { await dlgAlert('Không tìm thấy huy hiệu cần sửa!', { icon: '⚠️', iconCls: 'ic-warn' }); return; }
        Object.assign(target, { icon, name, description, cls, updatedAt: Date.now(), updatedBy: currentUser.name });
      } else {
        if (!window._manualBadges[staff]) window._manualBadges[staff] = [];
        window._manualBadges[staff].push({
          id: 'badge_' + Date.now(), icon, name, description, cls,
          awardedAt: Date.now(), awardedBy: currentUser.name
        });
      }
      if (window._saveManualBadges) await window._saveManualBadges();
      const wasEditing = !!_editingManualBadge;
      _editingManualBadge = null;
      closeModal('modalAwardBadge'); renderStat();
      showToast(wasEditing ? `Đã cập nhật huy hiệu ${icon} ${name}!` : `Đã trao huy hiệu ${icon} ${name} cho ${staff}!`, 'success');
    }
    async function revokeManualBadge(staff, badgeId) {
      if (!isAdmin()) return;
      const badge = (window._manualBadges?.[staff] || []).find(b => b.id === badgeId);
      if (!badge) return;
      const ok = await dlgConfirmDanger(`Thu hồi huy hiệu <strong>${badgeText(badge.icon)} ${badgeText(badge.name)}</strong> của ${badgeText(staff)}?`, { title: 'Thu hồi huy hiệu', okLabel: 'Thu hồi' });
      if (!ok) return;
      window._manualBadges[staff] = (window._manualBadges[staff] || []).filter(b => b.id !== badgeId);
      if (window._saveManualBadges) await window._saveManualBadges();
      renderAwardExistingBadges();
      const t2 = document.getElementById('t2'); if (t2 && t2.classList.contains('active')) renderStat();
      showToast('Đã thu hồi huy hiệu', 'info');
    }
    function openAvatarView(name) {
      if (!name) return;
      const acc = getAccountByStaff(name);
      const url = acc ? (acc.avatar || null) : null;
      const isSelf = myStaffLink() && name.trim() === myStaffLink().trim();
      const body = document.getElementById('avatarViewBody');
      body.innerHTML = avatarHtml(name, url, 140, 'avatar-view-img');
      document.getElementById('avatarViewName').textContent = (isSelf ? '⭐ ' : '') + name;
      document.getElementById('avatarViewPhone').textContent = acc && acc.phone
        ? '📞 ' + acc.phone
        : '📞 Chưa cập nhật SĐT';
      document.getElementById('avatarViewBadges').innerHTML = staffBadgesHtml(name);
      document.getElementById('avatarViewOverlay').classList.add('show');
    }
    function closeAvatarView() {
      document.getElementById('avatarViewOverlay').classList.remove('show');
    }
    function getAccountByStaff(staffName) {
      const s = (staffName || '').trim();
      return (window._accounts || []).find(a => a.staffLink && a.staffLink.trim() === s);
    }
    function getAvatarForStaff(staffName) {
      const acc = getAccountByStaff(staffName);
      return acc ? (acc.avatar || null) : null;
    }
    function resizeImageToDataUrl(file, maxDim, cb) {
      const reader = new FileReader();
      reader.onload = e => {
        const img = new Image();
        img.onload = () => {
          let w = img.width, h = img.height;
          if (w >= h) { if (w > maxDim) { h = Math.round(h * maxDim / w); w = maxDim; } }
          else { if (h > maxDim) { w = Math.round(w * maxDim / h); h = maxDim; } }
          const canvas = document.createElement('canvas');
          canvas.width = w; canvas.height = h;
          canvas.getContext('2d').drawImage(img, 0, 0, w, h);
          cb(canvas.toDataURL('image/jpeg', 0.82));
        };
        img.onerror = () => dlgAlert('Không đọc được ảnh này, thử ảnh khác nhé.', { title: 'Lỗi ảnh', icon: '⚠️', iconCls: 'ic-warn' });
        img.src = e.target.result;
      };
      reader.readAsDataURL(file);
    }
    function onAvatarFileChosen(evt, target) {
      const file = evt.target.files[0]; if (!file) return;
      if (!file.type.startsWith('image/')) { dlgAlert('Vui lòng chọn file ảnh (JPG/PNG).', { title: 'Sai định dạng', icon: '⚠️', iconCls: 'ic-warn' }); return; }
      if (file.size > 8 * 1024 * 1024) { dlgAlert('Ảnh quá lớn, vui lòng chọn ảnh dưới 8MB.', { title: 'Ảnh quá lớn', icon: '⚠️', iconCls: 'ic-warn' }); return; }
      resizeImageToDataUrl(file, 160, dataUrl => {
        if (target === 'my') { _pendingAvatarMy = dataUrl; renderAvatarPreview('my'); }
        else { _pendingAvatarAcc = dataUrl; renderAvatarPreview('acc'); }
      });
    }
    function renderAvatarPreview(target) {
      if (target === 'my') {
        const wrap = document.getElementById('myAvatarPreviewWrap');
        if (wrap) wrap.innerHTML = avatarHtml(currentUser ? currentUser.name : '?', _pendingAvatarMy, 64, 'avatar-upload-preview');
      } else {
        const nameEl = document.getElementById('mAccName');
        const nm = nameEl && nameEl.value ? nameEl.value : '?';
        const wrap = document.getElementById('mAccAvatarPreviewWrap');
        if (wrap) wrap.innerHTML = avatarHtml(nm, _pendingAvatarAcc, 64, 'avatar-upload-preview');
      }
    }
    function updateHeaderAvatar() {
      const wrap = document.getElementById('userAvatarWrap');
      if (wrap) wrap.innerHTML = avatarHtml(currentUser ? currentUser.name : '?', currentUser ? currentUser.avatar : null, 30);
    }
    function openMyAccountModal() {
      if (!currentUser) return;
      const acc = window._accounts.find(a => a.id === currentUser.id) || currentUser;
      _pendingAvatarMy = currentUser.avatar || null;
      renderAvatarPreview('my');
      document.getElementById('myPhone').value = currentUser.phone || '';
      document.getElementById('myPhoneField').style.display = canEditOwnPhone() ? '' : 'none';
      const canEditOwnHrm = !!acc.staffLink;
      document.getElementById('myHrmSection').style.display = canEditOwnHrm ? '' : 'none';
      document.getElementById('myHrmUser').value = canEditOwnHrm ? (acc.hrmUsername || '') : '';
      document.getElementById('myHrmPass').value = canEditOwnHrm ? (acc.hrmPassword || '') : '';
      document.getElementById('myHrmPass').disabled = canEditOwnHrm && !acc.hrmUsername;
      document.getElementById('myHrmPass').placeholder = acc.hrmUsername ? 'Nhập mật khẩu HRM' : 'Liên hệ Admin gán tài khoản HRM trước';
      const badgesWrap = document.getElementById('myProfileBadges');
      if (badgesWrap) {
        badgesWrap.style.display = myStaffLink() ? '' : 'none';
        badgesWrap.innerHTML = myStaffLink() ? staffBadgesHtml(myStaffLink()) : '';
      }
      document.getElementById('myAvatarFile').value = '';
      document.getElementById('modalMyAccount').classList.remove('hidden');
    }
    async function saveMyAvatar() {
      const acc = window._accounts.find(a => a.id === currentUser.id); if (!acc) return;
      const phone = canEditOwnPhone() ? document.getElementById('myPhone').value.trim() : (acc.phone || '');
      const canEditOwnHrm = !!acc.staffLink;
      // Username HRM được Admin gán cố định; KTV chỉ được đổi mật khẩu.
      const hrmUsername = acc.hrmUsername || '';
      const hrmPassword = canEditOwnHrm && hrmUsername ? document.getElementById('myHrmPass').value : (acc.hrmPassword || '');
      if (phone && !/^[0-9+().\s-]{7,20}$/.test(phone)) {
        await dlgAlert('Số điện thoại không hợp lệ.', { title: 'SĐT không hợp lệ', icon: '⚠️', iconCls: 'ic-warn' });
        return;
      }
      acc.avatar = (_pendingAvatarMy === undefined) ? (acc.avatar || null) : _pendingAvatarMy;
      acc.phone = phone;
      if (canEditOwnHrm) {
        Object.assign(acc, { hrmUsername, hrmPassword, hrmUpdatedAt: Date.now(), hrmUpdatedBy: currentUser.name });
      }
      currentUser.avatar = acc.avatar;
      currentUser.phone = acc.phone;
      currentUser.hrmUsername = acc.hrmUsername;
      currentUser.hrmPassword = acc.hrmPassword;
      if (window._saveAccountDoc) await window._saveAccountDoc(acc);
      if (canEditOwnHrm && typeof ckState !== 'undefined' && ckState.targetAccountId === acc.id) {
        ckState.token = '';
        localStorage.removeItem(ckStorageKey('token'));
        if (typeof ckRender === 'function') ckRender();
      }
      updateHeaderAvatar();
      if (typeof renderAll === 'function') renderAll();
      const t4 = document.getElementById('t4');
      if (t4 && t4.classList.contains('active')) renderAccounts();
      closeModal('modalMyAccount');
      showToast('Đã cập nhật thông tin của bạn!', 'success');
    }

    function renderPermCheckboxes(selectedPerms = []) {
      const container = document.getElementById('mAccPermContainer');
      if (!container) return;
      let html = '';
      PERMISSIONS_DEF.forEach(group => {
        html += `<div style="margin-bottom:12px">
          <div style="font-size:11px;font-weight:800;color:var(--blue-dd,#1e293b);text-transform:uppercase;letter-spacing:.5px;margin-bottom:6px;padding-bottom:4px;border-bottom:1px dashed #cbd5e1">${group.category}</div>
          <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:6px">`;
        group.items.forEach(item => {
          const checked = selectedPerms.includes(item.key) ? 'checked' : '';
          html += `<label style="display:flex;align-items:center;gap:6px;font-size:11.5px;cursor:pointer;padding:4px 6px;border-radius:6px;background:#fff;border:1px solid #e2e8f0">
            <input type="checkbox" class="perm-chk" value="${item.key}" ${checked} style="accent-color:var(--blue,#2563eb);width:15px;height:15px;cursor:pointer">
            <span>${item.label}</span>
          </label>`;
        });
        html += `</div></div>`;
      });
      container.innerHTML = html;
    }

    function getSelectedPermCheckboxes() {
      const chks = document.querySelectorAll('#mAccPermContainer input.perm-chk:checked');
      return Array.from(chks).map(c => c.value);
    }

    function applyPermPreset(preset) {
      if (!canGrantPermissions()) return;
      let targetKeys = [];
      if (preset === 'all' || preset === 'admin') targetKeys = ALL_PERM_KEYS;
      else if (preset === 'none') targetKeys = [];
      else if (preset === 'ktv') targetKeys = getDefaultPermissionsForRole('staff');
      else if (preset === 'intern') targetKeys = getDefaultPermissionsForRole('intern');
      else if (preset === 'hncs') targetKeys = getDefaultPermissionsForRole('hncs');

      renderPermCheckboxes(targetKeys);
    }

    let _grantTargetAccId = null;
    let _grantModalSelectedPerms = [];

    function openGrantPermModal(accId) {
      if (!canGrantPermissions()) {
        showToast('Bạn không có quyền trao/phân quyền cho tài khoản khác.', 'warn');
        return;
      }
      const acc = window._accounts.find(a => a.id === accId);
      if (!acc) return;
      if (isVipAccount(accId) && !isVipUser()) {
        dlgAlert('Không thể phân quyền cho Tài khoản VIP Super Admin!', { title: 'Không thể chỉnh sửa', icon: '👑', iconCls: 'ic-warn' });
        return;
      }
      _grantTargetAccId = accId;
      _grantModalSelectedPerms = acc.role === 'intern'
        ? getDefaultPermissionsForRole('intern')
        : (acc.permissions && Array.isArray(acc.permissions) ? [...acc.permissions] : getDefaultPermissionsForRole(acc.role));

      const header = document.getElementById('grantUserHeader');
      if (header) {
        header.innerHTML = `
          <div style="width:42px;height:42px;border-radius:50%;background:var(--blue,#2563eb);color:#fff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:16px;overflow:hidden">${acc.avatar ? `<img src="${acc.avatar}" style="width:100%;height:100%;object-fit:cover">` : (acc.name || '?').charAt(0).toUpperCase()}</div>
          <div style="flex:1">
            <div style="font-size:14px;font-weight:800;color:var(--text,#1e293b)">${acc.name} <span style="font-size:11.5px;color:var(--text3,#64748b);font-weight:600">(@${acc.username})</span></div>
            <div style="font-size:11.5px;color:var(--text2,#475569);margin-top:2px">Vai trò: <strong>${acc.role === 'admin' ? '🔑 Admin' : acc.role === 'hncs' ? '📊 Hành chính NS' : acc.role === 'intern' ? '🎮 Thực tập sinh' : '👤 KTV / Nhân viên'}</strong> ${acc.staffLink ? `• KTV: <strong>${acc.staffLink}</strong>` : ''}</div>
          </div>
          <div style="text-align:right">
            <span class="pill ptoi" style="font-size:11px;font-weight:700">${_grantModalSelectedPerms.length}/${ALL_PERM_KEYS.length} quyền được cấp</span>
          </div>
        `;
      }
      const searchInput = document.getElementById('permSearchInput');
      if (searchInput) searchInput.value = '';
      renderGrantPermModalContainer(_grantModalSelectedPerms, '');
      document.getElementById('modalGrantPerm').classList.remove('hidden');
    }

    function openGrantPermModalForStaff(staffName) {
      let acc = getAccountByStaff(staffName);
      if (!acc) {
        dlgAlert(`KTV <strong>"${staffName}"</strong> chưa có tài khoản đăng nhập trên hệ thống.<br><span style="font-size:12px;color:var(--text3)">Vui lòng sang tab "Tài Khoản" tạo tài khoản và liên kết với KTV này trước khi phân quyền.</span>`, { title: 'Chưa có tài khoản', icon: '⚠️', iconCls: 'ic-warn' });
        return;
      }
      openGrantPermModal(acc.id);
    }

    function renderGrantPermModalContainer(selectedPerms, filterText = '') {
      const container = document.getElementById('grantPermContainer');
      if (!container) return;
      const query = (filterText || '').trim().toLowerCase();
      let html = '';
      PERMISSIONS_DEF.forEach(group => {
        const matchingItems = group.items.filter(i => !query || i.label.toLowerCase().includes(query) || i.key.toLowerCase().includes(query) || group.category.toLowerCase().includes(query));
        if (matchingItems.length === 0) return;

        const groupSelectedCount = matchingItems.filter(i => selectedPerms.includes(i.key)).length;

        html += `<div style="margin-bottom:14px;background:#fff;border:1px solid #e2e8f0;border-radius:10px;padding:10px;box-shadow:0 1px 3px rgba(0,0,0,0.03)">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;padding-bottom:6px;border-bottom:1px solid #f1f5f9">
            <div style="font-size:12px;font-weight:800;color:var(--blue-dd,#1e293b)">${group.category} <span style="font-size:11px;color:var(--blue,#2563eb);font-weight:700">(${groupSelectedCount}/${matchingItems.length})</span></div>
            <div style="display:flex;gap:4px">
              <button type="button" class="btn btn-sm" onclick="togglePermGroupModal('${group.category}', true)" style="font-size:9.5px;padding:1px 5px">Chọn nhóm</button>
              <button type="button" class="btn btn-sm" onclick="togglePermGroupModal('${group.category}', false)" style="font-size:9.5px;padding:1px 5px">Bỏ nhóm</button>
            </div>
          </div>
          <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:6px">`;
        matchingItems.forEach(item => {
          const checked = selectedPerms.includes(item.key) ? 'checked' : '';
          html += `<label style="display:flex;align-items:center;gap:8px;font-size:11.5px;cursor:pointer;padding:6px 8px;border-radius:6px;background:${checked ? '#eff6ff' : '#f8fafc'};border:1px solid ${checked ? '#bfdbfe' : '#e2e8f0'};transition:all .15s ease">
            <input type="checkbox" class="modal-perm-chk" value="${item.key}" ${checked} onchange="onModalPermChkChange(this)" style="accent-color:var(--blue,#2563eb);width:16px;height:16px;cursor:pointer">
            <span style="font-weight:${checked ? '700' : '500'};color:${checked ? '#1e3a8a' : '#334155'}">${item.label}</span>
          </label>`;
        });
        html += `</div></div>`;
      });
      if (!html) html = '<div style="text-align:center;padding:30px;color:var(--text3);font-size:12.5px">Không tìm thấy quyền nào phù hợp từ khóa.</div>';
      container.innerHTML = html;
    }

    function filterPermList() {
      const q = document.getElementById('permSearchInput').value;
      renderGrantPermModalContainer(_grantModalSelectedPerms, q);
    }

    function onModalPermChkChange(el) {
      if (!canGrantPermissions()) return;
      if (el.checked) {
        if (!_grantModalSelectedPerms.includes(el.value)) _grantModalSelectedPerms.push(el.value);
      } else {
        _grantModalSelectedPerms = _grantModalSelectedPerms.filter(key => key !== el.value);
      }
      const parentLabel = el.closest('label');
      if (parentLabel) {
        if (el.checked) {
          parentLabel.style.background = '#eff6ff';
          parentLabel.style.borderColor = '#bfdbfe';
        } else {
          parentLabel.style.background = '#f8fafc';
          parentLabel.style.borderColor = '#e2e8f0';
        }
      }
    }

    function getSelectedModalPerms() {
      return [..._grantModalSelectedPerms];
    }

    function togglePermGroupModal(categoryName, selectAll) {
      if (!canGrantPermissions()) return;
      const group = PERMISSIONS_DEF.find(g => g.category === categoryName);
      if (!group) return;
      let current = [..._grantModalSelectedPerms];
      group.items.forEach(item => {
        if (selectAll) {
          if (!current.includes(item.key)) current.push(item.key);
        } else {
          current = current.filter(k => k !== item.key);
        }
      });
      _grantModalSelectedPerms = current;
      filterPermList();
    }

    function applyPermPresetModal(preset) {
      if (!canGrantPermissions()) return;
      let targetKeys = [];
      if (preset === 'all' || preset === 'admin') targetKeys = ALL_PERM_KEYS;
      else if (preset === 'none') targetKeys = [];
      else if (preset === 'ktv') targetKeys = getDefaultPermissionsForRole('staff');
      else if (preset === 'intern') targetKeys = getDefaultPermissionsForRole('intern');
      else if (preset === 'hncs') targetKeys = getDefaultPermissionsForRole('hncs');
      else if (preset === 'lead') targetKeys = ['matrix.view', 'matrix.edit_own', 'matrix.edit_all', 'matrix.edit_sunday_own', 'matrix.edit_sunday_all', 'swap.own', 'swap.manage', 'bulletin.post', 'hrm.checkin_own', 'report.export'];

      _grantModalSelectedPerms = targetKeys;
      filterPermList();
    }

    async function saveTargetAccountPermissions() {
      if (!canGrantPermissions()) {
        _grantTargetAccId = null;
        closeModal('modalGrantPerm');
        showToast('Chỉ Super Admin mới có thể phân quyền tài khoản.', 'warn');
        return;
      }
      if (!_grantTargetAccId) return;
      const acc = window._accounts.find(a => a.id === _grantTargetAccId);
      if (!acc) return;
      const newPerms = acc.role === 'intern'
        ? getDefaultPermissionsForRole('intern')
        : [...new Set(getSelectedModalPerms())].filter(key => ALL_PERM_KEYS.includes(key));
      const oldPerms = Array.isArray(acc.permissions) ? [...acc.permissions] : null;
      acc.permissions = newPerms;
      if (currentUser.id === acc.id) {
        currentUser.permissions = newPerms;
      }
      try {
        if (window._saveAccountDoc) await window._saveAccountDoc(acc);
      } catch (e) {
        acc.permissions = oldPerms;
        if (currentUser.id === acc.id) currentUser.permissions = oldPerms;
        await dlgAlert('Không thể lưu phân quyền lên hệ thống. Vui lòng kiểm tra kết nối và thử lại.', {
          title: 'Lưu phân quyền thất bại', icon: '❌', iconCls: 'ic-danger'
        });
        return;
      }
      closeModal('modalGrantPerm');
      refreshPermissionUi();
      renderAccounts();
      if (typeof renderStaff === 'function') renderStaff();
      showToast(`Đã cập nhật ${newPerms.length} quyền cho tài khoản "${acc.name}"`, 'success');
      if (window._writeLog) window._writeLog({
        userId: currentUser.id, userName: currentUser.name,
        action: 'trao_quyen', target: acc.name,
        detail: `Gán ${newPerms.length} quyền hạn chi tiết`,
        before: null, after: newPerms.length
      });
    }

    function renderAccounts() {
      const canGrant = canGrantPermissions();
      document.getElementById('accGrid').innerHTML = window._accounts.map(a => {
        const isVip = isVipAccount(a.id);
        const isSelf = a.id === currentUser.id;
        const canManage = canManageAccount(a.id);
        const perms = a.permissions && Array.isArray(a.permissions) ? a.permissions : getDefaultPermissionsForRole(a.role);
        const permCountText = isVip ? '👑 Tất cả quyền (Super Admin)' : `🔒 ${perms.length}/${ALL_PERM_KEYS.length} quyền được cấp`;

        if (isVip) {
          return `<div class="acc-card vip-card">
        <div class="acc-header">
          <div class="acc-avatar av-vip">${a.avatar ? `<img src="${a.avatar}" alt="avatar">` : '👑'}</div>
          <div class="acc-info">
            <div class="acc-name">${a.name}${isSelf ? ' <span style="font-size:11px;color:var(--blue)">(Bạn)</span>' : ''}</div>
            <div class="acc-role r-vip">👑 VIP – Quản Trị Viên Cao Cấp</div>
          </div>
        </div>
        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
          <span class="vip-crown">👑 Tài khoản VIP</span>
        </div>
        <div class="acc-meta">
          <div class="acc-meta-item"><span class="acc-meta-label">Tài khoản</span><span class="acc-meta-value">👤 ${a.username}</span></div>
          ${a.phone ? `<div class="acc-meta-item"><span class="acc-meta-label">Số điện thoại</span><span class="acc-meta-value">📞 ${a.phone}</span></div>` : ''}
          ${a.staffLink ? `<div class="acc-meta-item full"><span class="acc-meta-label">KTV liên kết</span><span class="acc-meta-value">🔗 ${a.staffLink}</span></div>` : ''}
        </div>
        <div class="acc-actions">
          ${canManage ? `
            <button class="btn btn-sm btn-gold" onclick="openEditAccount('${a.id}')">✏️ Sửa</button>
            <button class="btn btn-sm" onclick="openPwdModal('${a.id}')">🔒 MK</button>
          `: `<div class="acc-protected">🔒 Chỉ tài khoản VIP mới có thể chỉnh sửa</div>`}
        </div>
      </div>`;
        }
        return `<div class="acc-card ${a.role === 'admin' ? 'admin-card' : a.role === 'hncs' ? 'hncs-card' : a.role === 'intern' ? 'intern-card' : 'staff-card'}">
      <div class="acc-header">
        <div class="acc-avatar ${a.role === 'admin' ? 'av-admin' : a.role === 'hncs' ? 'av-hncs' : a.role === 'intern' ? 'av-intern' : 'av-staff'}">${a.avatar ? `<img src="${a.avatar}" alt="avatar">` : (() => { const p = (a.name || '?').trim().split(/\s+/); return (p[p.length - 1] || '?').charAt(0).toUpperCase(); })()}</div>
        <div class="acc-info">
          <div class="acc-name">${a.name}${isSelf ? ' <span style="font-size:11px;color:var(--blue)">(Bạn)</span>' : ''}</div>
          <div class="acc-role ${a.role === 'admin' ? 'r-admin' : a.role === 'hncs' ? 'r-hncs' : a.role === 'intern' ? 'r-intern' : 'r-staff'}">${a.role === 'admin' ? '🔑 Admin' : a.role === 'hncs' ? '📊 Hành chính NS' : a.role === 'intern' ? '🎮 Thực tập sinh' : '👤 Nhân viên'}</div>
        </div>
      </div>
      <div class="acc-meta">
        <div class="acc-meta-item"><span class="acc-meta-label">Tài khoản</span><span class="acc-meta-value">👤 ${a.username}</span></div>
        ${a.phone ? `<div class="acc-meta-item"><span class="acc-meta-label">Số điện thoại</span><span class="acc-meta-value">📞 ${a.phone}</span></div>` : ''}
        ${a.staffLink ? `<div class="acc-meta-item"><span class="acc-meta-label">KTV liên kết</span><span class="acc-meta-value">🔗 ${a.staffLink}</span></div>` : ''}
        <div class="acc-meta-item full"><span class="acc-meta-label">Quyền truy cập</span><span class="acc-meta-value" style="font-weight:700;color:var(--blue,#2563eb)">${permCountText}</span></div>
      </div>
      <div class="acc-actions">
        ${canGrant ? `<button class="btn btn-sm btn-primary" onclick="openGrantPermModal('${a.id}')">🔑 Phân Quyền</button>` : ''}
        ${hasPerm('account.create_edit') && a.staffLink ? `<button class="btn btn-sm btn-green" onclick="openHrmForAccount('${a.id}')">📍 HRM</button>` : ''}
        ${hasPerm('staff.award_badge') && a.staffLink ? `<button class="btn btn-sm btn-gold" onclick="openAwardBadgeModal(decodeURIComponent('${encodeURIComponent(a.staffLink)}'))">🏅 Huy hiệu (${(window._manualBadges?.[a.staffLink] || []).length}/3)</button>` : ''}
        ${hasPerm('account.create_edit') && (isVipUser() || a.role !== 'admin' || isSelf) ?
            `<button class="btn btn-sm btn-gold" onclick="openEditAccount('${a.id}')">✏️ Sửa</button>` : ''}
        ${(hasPerm('account.reset_pwd') || isSelf) && (isVipUser() || a.role !== 'admin' || isSelf) ?
            `<button class="btn btn-sm" onclick="openPwdModal('${a.id}')">🔒 MK</button>` : ''}
        ${(!isSelf && hasPerm('account.delete')) ? `<button class="btn btn-sm btn-red" onclick="deleteAccount('${a.id}')">🗑</button>` : ''}
        ${(!isVipUser() && a.role === 'admin' && !isSelf) ?
            `<div class="acc-protected">🔒 Chỉ Super Admin mới có thể chỉnh sửa</div>` : ''}
      </div>
    </div>`;
      }).join('');
    }
    function updateRoleUI() {
      const role = document.getElementById('mAccRole').value;
      const isIntern = role === 'intern';
      document.getElementById('mAccStaffField').style.display = isIntern ? 'none' : '';
      document.getElementById('mAccHrmSection').style.display = isIntern ? 'none' : '';
      if (isIntern) {
        document.getElementById('mAccStaff').value = '';
        if (canGrantPermissions()) renderPermCheckboxes(getDefaultPermissionsForRole('intern'));
      }
    }
    function populateStaffSelect() {
      document.getElementById('mAccStaff').innerHTML =
        `<option value="">-- Không liên kết --</option>` +
        window._staff.map(s => `<option value="${s}">${s}</option>`).join('');
    }
    function openAddAccount() {
      if (!hasPerm('account.create_edit')) return;
      document.getElementById('mAccPermSection').style.display = canGrantPermissions() ? '' : 'none';
      editAccId = null;
      document.getElementById('modalAccTitle').textContent = '➕ Thêm Tài Khoản';
      ['mAccName', 'mAccPhone', 'mAccUser', 'mAccPass'].forEach(id => document.getElementById(id).value = '');
      document.getElementById('mAccRole').value = 'staff';
      document.getElementById('mAccUser').disabled = false;
      document.getElementById('mAccRoleField').style.display = '';
      document.getElementById('mAccPhoneField').style.display = '';
      populateStaffSelect();
      document.getElementById('mAccStaff').value = '';
      document.getElementById('mAccHrmUser').value = '';
      document.getElementById('mAccHrmPass').value = '';
      document.getElementById('mAccHrmUser').disabled = !isVipUser();
      document.getElementById('mAccHrmPass').disabled = !isVipUser();
      document.getElementById('mAccHrmPass').placeholder = isVipUser() ? 'Nhập mật khẩu HRM' : 'Chỉ Super Admin được thay đổi';
      updateAccountHrmDefaults(true);
      updateRoleUI();
      renderPermCheckboxes(getDefaultPermissionsForRole('staff'));
      _pendingAvatarAcc = null;
      document.getElementById('mAccAvatarFile').value = '';
      renderAvatarPreview('acc');
      document.getElementById('modalAcc').classList.remove('hidden');
    }
    function openEditAccount(id) {
      if (!hasPerm('account.create_edit') && id !== currentUser.id) return;
      document.getElementById('mAccPermSection').style.display = canGrantPermissions() ? '' : 'none';
      if (isVipAccount(id) && !isVipUser()) {
        dlgAlert('Tài khoản VIP chỉ có thể được chỉnh sửa bởi chính chủ tài khoản đó!', { title: 'Không có quyền', icon: '🔒', iconCls: 'ic-danger' });
        return;
      }
      const acc = window._accounts.find(a => a.id === id); if (!acc) return;
      editAccId = id;
      document.getElementById('modalAccTitle').textContent = '✏️ Sửa Tài Khoản';
      document.getElementById('mAccName').value = acc.name;
      document.getElementById('mAccPhone').value = acc.phone || '';
      document.getElementById('mAccPhoneField').style.display = isVipAccount(id) ? 'none' : '';
      document.getElementById('mAccUser').value = acc.username;
      document.getElementById('mAccUser').disabled = true;
      document.getElementById('mAccPass').value = '';
      const roleField = document.getElementById('mAccRoleField');
      if (isVipAccount(id)) { roleField.style.display = 'none'; }
      else { roleField.style.display = ''; document.getElementById('mAccRole').value = acc.role; }
      populateStaffSelect();
      document.getElementById('mAccStaff').value = acc.staffLink || '';
      document.getElementById('mAccHrmUser').value = acc.hrmUsername || '';
      document.getElementById('mAccHrmPass').value = isVipUser() ? (acc.hrmPassword || '') : '';
      document.getElementById('mAccHrmUser').disabled = !isVipUser();
      document.getElementById('mAccHrmPass').disabled = !isVipUser();
      document.getElementById('mAccHrmPass').placeholder = isVipUser() ? 'Nhập mật khẩu HRM' : 'Chỉ Super Admin được thay đổi';
      const hrmDefault = ckDefaultLocation(acc);
      const useStored = ckIsPhanDuyDong(acc) || acc.hrmLocationCustomized === true;
      document.getElementById('mAccHrmLat').value = useStored ? (acc.hrmLatitude ?? hrmDefault.latitude) : hrmDefault.latitude;
      document.getElementById('mAccHrmLng').value = useStored ? (acc.hrmLongitude ?? hrmDefault.longitude) : hrmDefault.longitude;
      updateRoleUI();
      const perms = acc.permissions && Array.isArray(acc.permissions) ? acc.permissions : getDefaultPermissionsForRole(acc.role);
      renderPermCheckboxes(perms);
      _pendingAvatarAcc = acc.avatar || null;
      document.getElementById('mAccAvatarFile').value = '';
      renderAvatarPreview('acc');
      document.getElementById('modalAcc').classList.remove('hidden');
    }
    function updateAccountHrmDefaults(force = false) {
      const staffLink = document.getElementById('mAccStaff').value || document.getElementById('mAccName').value.trim();
      const lat = document.getElementById('mAccHrmLat'), lng = document.getElementById('mAccHrmLng');
      if (!lat || !lng) return;
      if (!force && (lat.value || lng.value)) return;
      const loc = ckDefaultLocation({ staffLink, name: staffLink });
      lat.value = loc.latitude; lng.value = loc.longitude;
    }
    async function saveAccount() {
      if (!hasPerm('account.create_edit') && editAccId !== currentUser.id) return;
      const name = document.getElementById('mAccName').value.trim();
      const phoneInput = document.getElementById('mAccPhone').value.trim();
      const username = document.getElementById('mAccUser').value.trim();
      const pass = document.getElementById('mAccPass').value;
      const isEditingVip = editAccId && isVipAccount(editAccId);
      const vipAcc = isEditingVip ? window._accounts.find(a => a.id === editAccId) : null;
      const phone = isEditingVip ? (vipAcc?.phone || '') : phoneInput;
      const role = isEditingVip ? 'admin' : document.getElementById('mAccRole').value;
      const staffLink = role === 'intern' ? null : (document.getElementById('mAccStaff').value || null);
      const existingAcc = editAccId ? window._accounts.find(a => a.id === editAccId) : null;
      const hrmUsername = isVipUser() ? document.getElementById('mAccHrmUser').value.trim() : (existingAcc?.hrmUsername || '');
      const hrmPassword = isVipUser() ? document.getElementById('mAccHrmPass').value : (existingAcc?.hrmPassword || '');
      const hrmDefault = ckDefaultLocation({ staffLink, name });
      const hrmLatitude = Number(document.getElementById('mAccHrmLat').value) || hrmDefault.latitude;
      const hrmLongitude = Number(document.getElementById('mAccHrmLng').value) || hrmDefault.longitude;
      const permissions = role === 'intern'
        ? getDefaultPermissionsForRole('intern')
        : (canGrantPermissions()
          ? getSelectedPermCheckboxes()
          : (existingAcc?.permissions || getDefaultPermissionsForRole(role)));

      if (phone && !/^[0-9+().\s-]{7,20}$/.test(phone)) {
        await dlgAlert('Số điện thoại không hợp lệ.', { title: 'SĐT không hợp lệ', icon: '⚠️', iconCls: 'ic-warn' });
        return;
      }

      // Kiểm tra quyền: admin thường không được sửa role của admin khác (trừ chính mình)
      if (editAccId && !isVipUser()) {
        const targetAcc = window._accounts.find(a => a.id === editAccId);
        if (targetAcc && targetAcc.role === 'admin' && targetAcc.id !== currentUser.id) {
          await dlgAlert('Bạn không có quyền chỉnh sửa tài khoản Admin khác!', { title: 'Không có quyền', icon: '🔒', iconCls: 'ic-danger' });
          closeModal('modalAcc');
          return;
        }
      }

      if (!name || !username) { await dlgAlert('Vui lòng nhập đầy đủ họ tên và tên đăng nhập!', { title: 'Thiếu thông tin', icon: '⚠️', iconCls: 'ic-warn' }); return; }
      if (!editAccId && !pass) { await dlgAlert('Vui lòng nhập mật khẩu!', { title: 'Thiếu mật khẩu', icon: '🔒', iconCls: 'ic-warn' }); return; }
      if (!editAccId && window._accounts.find(a => a.username === username)) { await dlgAlert(`Tên đăng nhập <strong>"${username}"</strong> đã tồn tại!`, { title: 'Trùng username', icon: '⚠️', iconCls: 'ic-warn' }); return; }
      if (editAccId) {
        const acc = window._accounts.find(a => a.id === editAccId); if (!acc) return;
        acc.name = name; acc.phone = phone; acc.role = role; acc.staffLink = staffLink; acc.permissions = permissions; if (pass) acc.password = pass;
        Object.assign(acc, { hrmUsername, hrmPassword, hrmLatitude, hrmLongitude, hrmLocationCustomized: true, hrmUpdatedAt: Date.now(), hrmUpdatedBy: currentUser.name });
        acc.avatar = (_pendingAvatarAcc === undefined) ? (acc.avatar || null) : _pendingAvatarAcc;
        if (currentUser.id === editAccId) {
          currentUser.name = name; currentUser.phone = phone; currentUser.role = role; currentUser.staffLink = staffLink; currentUser.permissions = permissions; currentUser.avatar = acc.avatar;
          document.getElementById('userBadgeName').textContent = name + (isVipUser() ? ' 👑' : (role === 'admin' ? ' (Admin)' : role === 'hncs' ? ' (HNCS)' : role === 'intern' ? ' (Thực tập sinh)' : ''));
          updateHeaderAvatar();
        }
        if (window._saveAccountDoc) await window._saveAccountDoc(acc);
      } else {
        const newAcc = { id: 'acc_' + Date.now(), username, password: pass, name, phone, role, staffLink, permissions, avatar: (_pendingAvatarAcc || null), hrmUsername, hrmPassword, hrmLatitude, hrmLongitude, hrmLocationCustomized: true, hrmUpdatedAt: Date.now(), hrmUpdatedBy: currentUser.name };
        window._accounts.push(newAcc);
        if (window._saveAccountDoc) await window._saveAccountDoc(newAcc);
      }
      closeModal('modalAcc'); renderAccounts();
      if (typeof renderAll === 'function') renderAll();
      showToast(editAccId ? 'Đã cập nhật tài khoản' : 'Đã thêm tài khoản mới', 'success');
    }
    async function deleteAccount(id) {
      if (!hasPerm('account.delete')) return;
      if (isVipAccount(id)) { await dlgAlert('Tài khoản VIP không thể bị xóa!', { title: 'Không thể xóa', icon: '👑', iconCls: 'ic-danger' }); return; }
      if (id === currentUser.id) { await dlgAlert('Không thể xóa tài khoản đang đăng nhập!', { title: 'Không thể xóa', icon: '🚫', iconCls: 'ic-danger' }); return; }
      const acc = window._accounts.find(a => a.id === id); if (!acc) return;
      const ok = await dlgConfirmDanger(`Xóa tài khoản <strong>"${acc.name}"</strong>?<br><span style="font-size:12px;color:var(--text3)">Thao tác này không thể hoàn tác.</span>`, { title: 'Xóa tài khoản', okLabel: 'Xóa' });
      if (ok) {
        window._accounts = window._accounts.filter(a => a.id !== id);
        if (window._deleteAccountDoc) await window._deleteAccountDoc(id);
        renderAccounts(); showToast('Đã xóa tài khoản', 'success');
      }
    }
    function closeModal(id) { document.getElementById(id).classList.add('hidden'); }
    function openPwdModal(id) {
      if (!hasPerm('account.reset_pwd') && id !== currentUser.id) return;
      if (isVipAccount(id) && !isVipUser()) {
        dlgAlert('Chỉ tài khoản VIP mới có thể đổi mật khẩu của mình!', { title: 'Không có quyền', icon: '🔒', iconCls: 'ic-danger' });
        return;
      }
      pwdAccId = id;
      const acc = window._accounts.find(a => a.id === id);
      const vipLabel = isVipAccount(id) ? ' 👑 VIP' : '';
      document.getElementById('pwdTarget').textContent = acc ? `${acc.name}${vipLabel} (${acc.username})` : '';
      ['newPwd1', 'newPwd2'].forEach(i => document.getElementById(i).value = '');
      document.getElementById('pwdErr').classList.remove('show');
      document.getElementById('modalPwd').classList.remove('hidden');
    }
    async function savePwd() {
      if (!hasPerm('account.reset_pwd') && pwdAccId !== currentUser.id) return;
      const p1 = document.getElementById('newPwd1').value;
      const p2 = document.getElementById('newPwd2').value;
      if (!p1 || p1 !== p2) { document.getElementById('pwdErr').classList.add('show'); return; }
      const acc = window._accounts.find(a => a.id === pwdAccId); if (!acc) return;
      acc.password = p1;
      if (window._saveAccountDoc) await window._saveAccountDoc(acc);
      closeModal('modalPwd');
      showToast('Đổi mật khẩu thành công! 🔒', 'success');
    }

    // ============================================================
    // CLEAR MONTH
    // ============================================================
    async function clearMonth() {
      if (!isAdmin()) return;
      const ok = await dlgConfirmDanger(
        `Xóa toàn bộ dữ liệu trực tháng <strong>${gM()}/${gY()}</strong>?<br><span style="font-size:12px;color:var(--text3)">Tất cả ca trực, đăng ký lễ tháng này sẽ bị xóa vĩnh viễn.</span>`,
        { title: 'Xóa tháng', okLabel: 'Xóa hết' }
      );
      if (!ok) return;
      const m = gM(), y = gY(), k = mk(m, y);
      delete window._att[k]; delete window._attDay[k];
      delete window._hlReg[k]; delete window._hlDayReg[k];
      if (window._saveAtt) await window._saveAtt(m, y);
      if (window._saveAttDay) await window._saveAttDay(m, y);
      if (window._saveHlReg) await window._saveHlReg(m, y);
      if (window._saveHlDayReg) await window._saveHlDayReg(m, y);
      renderAll();
      showToast(`Đã xóa dữ liệu tháng ${m}/${y}`, 'info');
    }

    // ============================================================
    // EXPORT
    // ============================================================
    function exportExcel() {
      if (!hasPerm('report.export')) return;
      const m = gM2() || gM(), y = gY2() || gY(), std = gStd2() || gStd();
      const es = (isAdmin() || isHNCS())
        ? window._staff.filter(n => !isStaffLocked(n))
        : window._staff.filter(n => n === myStaffLink() && !isStaffLocked(n));
      const now = new Date();
      const MN_VN = ['Tháng 1', 'Tháng 2', 'Tháng 3', 'Tháng 4', 'Tháng 5', 'Tháng 6',
        'Tháng 7', 'Tháng 8', 'Tháng 9', 'Tháng 10', 'Tháng 11', 'Tháng 12'];
      const wb = XLSX.utils.book_new();

      // ── STYLE helpers ─────────────────────────────────────────
      const S = (bold, sz, color, bg, align, border, wrap) => ({
        font: { name: 'Arial', bold: !!bold, sz: sz || 10, color: { rgb: color || '1A2D4A' } },
        fill: { patternType: 'solid', fgColor: { rgb: bg || 'FFFFFF' } },
        alignment: { horizontal: align || 'center', vertical: 'center', wrapText: !!wrap },
        border: border ? {
          top: { style: 'thin', color: { rgb: 'D5DFF0' } }, bottom: { style: 'thin', color: { rgb: 'D5DFF0' } },
          left: { style: 'thin', color: { rgb: 'D5DFF0' } }, right: { style: 'thin', color: { rgb: 'D5DFF0' } }
        } : {}
      });

      // ══════════════════════════════════════════════════════════
      // SHEET 1 — TỔNG HỢP CÔNG
      // ══════════════════════════════════════════════════════════
      const ws1_data = [];
      // Tiêu đề
      ws1_data.push([`BẢNG TỔNG HỢP CÔNG KỸ THUẬT VIÊN — ${MN_VN[m - 1].toUpperCase()} ${y}`, '', '', '', '', '', '', '', '', '', '', '']);
      ws1_data.push([`Giờ chuẩn: ${std}h = 1 ngày công`, '', '', '', '', '', '',
      `Xuất: ${now.getDate()}/${now.getMonth() + 1}/${now.getFullYear()} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
        '', '', '', '']);
      ws1_data.push(['']);
      ws1_data.push(['STT', 'Họ và Tên', 'Tối T2-T6\n(ca)', 'Tối T7\n(ca)', 'Ngày CN\n(ca)', 'Tối CN\n(ca)', 'Lễ Ngày\n(ca)', 'Lễ Đêm\n(ca)', 'Tổng Ca', 'Tổng Giờ', 'Ngày Công', 'Ghi Chú']);

      let totT = 0, tot7 = 0, totC = 0, totTC = 0, totHLD = 0, totHLN = 0, totH = 0, totCong = 0;
      es.forEach((n, i) => {
        const r = calcP(n, m, y, std);
        totT += r.nT; tot7 += r.n7; totC += r.nC; totTC += r.nTC;
        totHLD += r.nHLDay; totHLN += r.nHLNight; totH += r.h; totCong += r.cong;
        ws1_data.push([i + 1, n, r.nT, r.n7, r.nC, r.nTC, r.nHLDay, r.nHLNight,
        r.tot, +r.h.toFixed(1), +r.cong.toFixed(2), '']);
      });
      ws1_data.push(['']);
      ws1_data.push(['', 'TỔNG CỘNG', totT, tot7, totC, totTC, totHLD, totHLN,
        totT + tot7 + totC + totTC + totHLD + totHLN, +totH.toFixed(1), +totCong.toFixed(2), '']);
      ws1_data.push(['']);
      ws1_data.push(['Ghi chú công thức:', '', '', '', '', '', '', '', '', '', '', '']);
      ws1_data.push([`• Tối T2-T6 = 4,5h   |   Tối T7 = 6h   |   Tối CN = 4,5h   |   Ngày CN = ${std}h`, '', '', '', '', '', '', '', '', '', '', '']);
      ws1_data.push(['• Trực lễ ngày (07:30–17:30) = 8h × Hệ số   |   Trực lễ đêm (17:30–22:00) = 4,5h × Hệ số', '', '', '', '', '', '', '', '', '', '', '']);
      ws1_data.push([`• Ngày công = Tổng giờ hiệu lực ÷ ${std}h/ngày`, '', '', '', '', '', '', '', '', '', '', '']);

      const ws1 = XLSX.utils.aoa_to_sheet(ws1_data);

      // Styling sheet 1
      const ncols = 12;
      const colWidths = [6, 26, 11, 11, 11, 11, 11, 11, 10, 12, 13, 16];
      ws1['!cols'] = colWidths.map(w => ({ wch: w }));
      ws1['!rows'] = [{ hpt: 36 }, { hpt: 18 }, { hpt: 8 }, { hpt: 32 }];
      ws1['!merges'] = [
        { s: { r: 0, c: 0 }, e: { r: 0, c: 11 } },
        { s: { r: 1, c: 0 }, e: { r: 1, c: 6 } },
        { s: { r: 1, c: 7 }, e: { r: 1, c: 11 } },
      ];

      // Apply styles
      if (!ws1['!styles']) ws1['!styles'] = {};

      // Tiêu đề row 1
      ws1['A1'].s = S(true, 15, 'FFFFFF', '1E3A5F', 'center', false, false);
      ws1['A2'].s = S(false, 10, 'FFFFFF', '2A5AA4', 'left', false, false);
      ws1['H2'].s = S(false, 10, 'FFFFFF', '2A5AA4', 'right', false, false);

      // Header row 4
      'ABCDEFGHIJKL'.split('').forEach(col => {
        const addr = col + '4';
        if (ws1[addr]) ws1[addr].s = S(true, 10, 'FFFFFF', '2A5AA4', 'center', true, true);
      });

      // Data rows
      es.forEach((_, i) => {
        const row = i + 5;
        const bg = i % 2 === 0 ? 'FFFFFF' : 'F7F9FD';
        for (let c = 0; c < ncols; c++) {
          const addr = XLSX.utils.encode_cell({ r: row - 1, c });
          if (ws1[addr]) {
            const isName = c === 1;
            ws1[addr].s = S(isName, 10, isName ? '1E3A5F' : '1A2D4A', bg, isName ? 'left' : 'center', true, false);
          }
        }
        // Ngày công màu xanh lá
        const congAddr = XLSX.utils.encode_cell({ r: row - 1, c: 10 });
        if (ws1[congAddr]) ws1[congAddr].s = S(true, 11, '15803D', i % 2 === 0 ? 'FFFFFF' : 'F7F9FD', 'center', true, false);
      });

      // Tổng cộng row
      const totRow = es.length + 6;
      for (let c = 0; c < ncols; c++) {
        const addr = XLSX.utils.encode_cell({ r: totRow - 1, c });
        if (ws1[addr]) ws1[addr].s = S(true, 10, 'FFFFFF', '2A5AA4', 'center', true, false);
      }

      XLSX.utils.book_append_sheet(wb, ws1, '📊 Tổng Hợp Công');

      // ══════════════════════════════════════════════════════════
      // SHEET 2 — LỊCH TRỰC CHI TIẾT
      // ══════════════════════════════════════════════════════════
      const days = daysIn(y, m);
      const ws2_data = [];
      ws2_data.push([`LỊCH TRỰC CHI TIẾT — ${MN_VN[m - 1].toUpperCase()} ${y}`]);
      ws2_data.push(['']);
      const hdRow2 = ['Ngày', 'Thứ', 'Loại', 'Ca Tối / Trực Đêm', 'Ca Ngày (CN/Lễ)', 'Tổng Người', 'Ghi Chú'];
      ws2_data.push(hdRow2);

      for (let d = 1; d <= days; d++) {
        const dw = dowOf(y, m, d);
        const hl = getHolidayForDate(y, m, d);
        const ds = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const nightStaff = es.filter(n => hl ? isHlNightReg(m, y, ds, n) : !!getC(m, y, n, d));
        const dayStaff = hl ? es.filter(n => isHlDayReg(m, y, ds, n)) : (dw === 0 ? es.filter(n => getCDay(m, y, n, d)) : []);
        const loai = hl ? `🎌 ${hl.name}` : dw === 0 ? '🌟 CN' : dw === 6 ? '🗓️ T7' : '📋 Thường';
        const note = hl ? `Hệ số ×${hl.mult || 1.5}` : (dw === 0 ? 'Ca ngày +1 công' : '');
        ws2_data.push([
          `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`,
          DOW_LBL[dw], loai,
          nightStaff.length ? nightStaff.join(', ') : '—',
          dayStaff.length ? dayStaff.join(', ') : '—',
          nightStaff.length + dayStaff.length,
          note
        ]);
      }

      const ws2 = XLSX.utils.aoa_to_sheet(ws2_data);
      ws2['!cols'] = [{ wch: 14 }, { wch: 8 }, { wch: 22 }, { wch: 50 }, { wch: 35 }, { wch: 12 }, { wch: 20 }];
      ws2['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 6 } }];
      if (ws2['A1']) ws2['A1'].s = S(true, 14, 'FFFFFF', '1E3A5F', 'center', false, false);
      hdRow2.forEach((_, i) => {
        const addr = XLSX.utils.encode_cell({ r: 2, c: i });
        if (ws2[addr]) ws2[addr].s = S(true, 10, 'FFFFFF', '2A5AA4', 'center', true, true);
      });
      for (let d = 1; d <= days; d++) {
        const dw = dowOf(y, m, d);
        const hl = getHolidayForDate(y, m, d);
        const row = d + 2;
        const bg = hl ? 'FFF0EE' : dw === 0 ? 'F0FDF4' : dw === 6 ? 'FFFBEB' : 'FFFFFF';
        for (let c = 0; c < 7; c++) {
          const addr = XLSX.utils.encode_cell({ r: row, c });
          if (ws2[addr]) ws2[addr].s = S(false, 10, '1A2D4A', bg, 'left', true, c === 3 || c === 4);
        }
      }
      XLSX.utils.book_append_sheet(wb, ws2, '📅 Lịch Chi Tiết');

      // ══════════════════════════════════════════════════════════
      // SHEET 3 — THỐNG KÊ TỪNG NGƯỜI
      // ══════════════════════════════════════════════════════════
      const ws3_data = [];
      ws3_data.push([`THỐNG KÊ CHI TIẾT TỪNG KTV — ${MN_VN[m - 1].toUpperCase()} ${y}`]);
      ws3_data.push(['']);
      ws3_data.push(['Họ và Tên', 'Ca Tối T2-T6', 'Giờ (T2-T6)', 'Ca Tối T7', 'Giờ (T7)',
        'Ca Ngày CN', 'Giờ (CN)', 'Ca Tối CN', 'Giờ (tối CN)',
        'Lễ Ngày (ca)', 'Giờ Lễ Ngày', 'Lễ Đêm (ca)', 'Giờ Lễ Đêm',
        'Tổng Ca', 'Tổng Giờ Thô', 'Giờ Hiệu Lực', 'Ngày Công']);

      es.forEach(n => {
        const r = calcP(n, m, y, std);
        ws3_data.push([
          n,
          r.nT, +(r.nT * 4.5).toFixed(1),
          r.n7, +(r.n7 * 6).toFixed(1),
          r.nC, +(r.nC * std).toFixed(1),
          r.nTC, +(r.nTC * 4.5).toFixed(1),
          r.nHLDay, +(r.hlDayH).toFixed(1),
          r.nHLNight, +(r.hlNightH).toFixed(1),
          r.tot, +(r.nT * 4.5 + r.n7 * 6 + r.nC * std + r.nTC * 4.5).toFixed(1),
          +r.h.toFixed(1), +r.cong.toFixed(2)
        ]);
      });
      const ws3 = XLSX.utils.aoa_to_sheet(ws3_data);
      ws3['!cols'] = [{ wch: 24 }, ...Array(16).fill({ wch: 12 })];
      ws3['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 16 } }];
      if (ws3['A1']) ws3['A1'].s = S(true, 14, 'FFFFFF', '1E3A5F', 'center', false, false);
      for (let c = 0; c < 17; c++) {
        const addr = XLSX.utils.encode_cell({ r: 2, c });
        if (ws3[addr]) ws3[addr].s = S(true, 9, 'FFFFFF', '2A5AA4', 'center', true, true);
      }
      es.forEach((_, i) => {
        const row = i + 3;
        const bg = i % 2 === 0 ? 'FFFFFF' : 'F7F9FD';
        for (let c = 0; c < 17; c++) {
          const addr = XLSX.utils.encode_cell({ r: row, c });
          if (ws3[addr]) {
            const isCong = c === 16;
            ws3[addr].s = S(isCong, isCong ? 11 : 10, isCong ? '15803D' : '1A2D4A', bg, c === 0 ? 'left' : 'center', true, false);
          }
        }
      });
      XLSX.utils.book_append_sheet(wb, ws3, '📈 Chi Tiết KTV');

      // ══════════════════════════════════════════════════════════
      // SHEET 4 — NGÀY LỄ
      // ══════════════════════════════════════════════════════════
      const hlDates = getHolidayTrucDatesInMonth(m, y);
      if (hlDates.length) {
        const ws4_data = [];
        ws4_data.push([`ĐĂNG KÝ TRỰC NGÀY LỄ — ${MN_VN[m - 1].toUpperCase()} ${y}`]);
        ws4_data.push(['']);
        ws4_data.push(['Ngày', 'Tên Ngày Lễ', 'Hệ Số', 'Trực Ngày (☀️)', 'Trực Đêm (🌙)', 'Tổng Người']);
        hlDates.forEach(({ d, dw, ds, h: hl }) => {
          const nd = es.filter(n => isHlDayReg(m, y, ds, n));
          const nn = es.filter(n => isHlNightReg(m, y, ds, n));
          ws4_data.push([
            `${DOW_LBL[dw]}, ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`,
            hl.name, `×${hl.mult || 1.5}`,
            nd.length ? nd.join(', ') : '—',
            nn.length ? nn.join(', ') : '—',
            nd.length + nn.length
          ]);
        });
        const ws4 = XLSX.utils.aoa_to_sheet(ws4_data);
        ws4['!cols'] = [{ wch: 20 }, { wch: 28 }, { wch: 10 }, { wch: 45 }, { wch: 45 }, { wch: 12 }];
        ws4['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 5 } }];
        if (ws4['A1']) ws4['A1'].s = S(true, 14, 'FFFFFF', 'C0392B', 'center', false, false);
        for (let c = 0; c < 6; c++) {
          const addr = XLSX.utils.encode_cell({ r: 2, c });
          if (ws4[addr]) ws4[addr].s = S(true, 10, 'FFFFFF', 'E74C3C', 'center', true, true);
        }
        XLSX.utils.book_append_sheet(wb, ws4, '🎌 Ngày Lễ');
      }

      // ── Xuất file ─────────────────────────────────────────────
      XLSX.writeFile(wb, `CongKyThuat_T${m}_${y}.xlsx`);
      showToast('Đã xuất file Excel chi tiết 📊', 'success');
    }

    function exportHTMLReport() {
      if (!hasPerm('report.export')) return;
      const m = gM2() || gM(), y = gY2() || gY(), std = gStd2() || gStd();
      const es = (isAdmin() || isHNCS())
        ? window._staff.filter(n => !isStaffLocked(n))
        : window._staff.filter(n => n === myStaffLink() && !isStaffLocked(n));
      const now = new Date();
      const MN_VN = ['Tháng 1', 'Tháng 2', 'Tháng 3', 'Tháng 4', 'Tháng 5', 'Tháng 6', 'Tháng 7', 'Tháng 8', 'Tháng 9', 'Tháng 10', 'Tháng 11', 'Tháng 12'];
      let totH = 0, totC = 0, totCa = 0, totHLD = 0, totHLN = 0;
      const rows = es.map((n, i) => { const r = calcP(n, m, y, std); totH += r.h; totC += r.cong; totCa += r.tot; totHLD += r.nHLDay; totHLN += r.nHLNight; return { n, r, i }; });
      const days = daysIn(y, m);
      const calRows = [];
      for (let d = 1; d <= days; d++) {
        const dw = dowOf(y, m, d);
        const hl = getHolidayForDate(y, m, d);
        const ds = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const nightStaff = es.filter(n => hl ? isHlNightReg(m, y, ds, n) : !!getC(m, y, n, d));
        const dayStaff = hl ? es.filter(n => isHlDayReg(m, y, ds, n)) : [];
        const sunDayStaff = (!hl && dw === 0) ? es.filter(n => getCDay(m, y, n, d)) : [];
        if (nightStaff.length || dayStaff.length || sunDayStaff.length) calRows.push({ d, dw, ds, hl, nightStaff, dayStaff, sunDayStaff });
      }
      const printDate = `${now.getDate()}/${now.getMonth() + 1}/${now.getFullYear()} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const html = `<!DOCTYPE html><html lang="vi"><head><meta charset="UTF-8"><title>Báo cáo công – ${MN_VN[m - 1]} ${y}</title>
<link href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;600;700;800;900&family=IBM+Plex+Mono:wght@500;700&display=swap" rel="stylesheet">
<style>*{box-sizing:border-box;margin:0;padding:0}body{font-family:'Be Vietnam Pro',sans-serif;background:#f0f4fb;color:#1a2d4a;font-size:13px;padding:24px}.page{max-width:960px;margin:0 auto}.rpt-header{background:linear-gradient(135deg,#152f60 0%,#2a5aa4 60%,#1a6e7a 100%);border-radius:18px;padding:32px 36px;margin-bottom:24px;color:#fff;display:flex;align-items:center;justify-content:space-between;gap:20px;flex-wrap:wrap}.rpt-title{font-size:22px;font-weight:900}.rpt-period{background:rgba(255,255,255,0.18);border:1.5px solid rgba(255,255,255,0.3);border-radius:10px;padding:6px 16px;font-size:15px;font-weight:900;margin-bottom:6px;display:inline-block}.kpi-row{display:grid;grid-template-columns:repeat(5,1fr);gap:12px;margin-bottom:20px}.kpi{background:#fff;border:1px solid #d5dff0;border-radius:14px;padding:14px 16px}.kpi-lbl{font-size:10px;font-weight:800;text-transform:uppercase;color:#8ea5c0;margin-bottom:8px}.kpi-val{font-size:26px;font-weight:900;font-family:'IBM Plex Mono',monospace}.kpi.blue .kpi-val{color:#2a5aa4}.kpi.green .kpi-val{color:#16a34a}.kpi.gold .kpi-val{color:#d97706}.kpi.red .kpi-val{color:#dc2626}.kpi.teal .kpi-val{color:#0d9488}.card{background:#fff;border:1px solid #d5dff0;border-radius:14px;overflow:hidden;margin-bottom:20px}.sec-title{font-size:15px;font-weight:900;color:#1a2d4a;margin-bottom:12px;padding-bottom:8px;border-bottom:2px solid #d5dff0}table{width:100%;border-collapse:collapse}th{background:#2a5aa4;color:#fff;padding:10px 12px;font-size:10.5px;font-weight:800;text-align:left}td{padding:10px 12px;border-bottom:1px solid #eef3fb;color:#1a2d4a}tr:last-child td{border-bottom:none}tr:nth-child(even) td{background:#f7f9fd}.num{font-family:'IBM Plex Mono',monospace;font-size:12px;font-weight:700;text-align:center}.cong-big{font-family:'IBM Plex Mono',monospace;font-size:15px;font-weight:900;color:#16a34a}.pill{display:inline-flex;padding:2px 8px;border-radius:12px;font-size:10.5px;font-weight:700;margin:1px}.ptoi{background:#eef3fb;color:#2a5aa4}.pt7{background:#fffbeb;color:#d97706}.pcn{background:#f0fdf4;color:#16a34a}.ptoicn{background:#ccfbf1;color:#0d9488}.phl-d{background:#fffbeb;color:#b45309}.phl-n{background:#eef3fb;color:#2a5aa4}.tfoot-row td{background:#eef3fb!important;font-weight:800;color:#2a5aa4;border-top:2px solid #b8cef0}.formula-box{background:#f7f9fd;border:1.5px solid #d5dff0;border-left:4px solid #2a5aa4;border-radius:10px;padding:14px 18px;font-size:12px;color:#4a6080;line-height:2;margin-bottom:20px}.shift-night{background:#eef3fb;border:1px solid #b8cef0;border-radius:6px;padding:3px 8px;display:inline-flex;font-size:11.5px;font-weight:700;color:#2a5aa4;margin:2px}.shift-day{background:#fffbeb;border:1px solid #fde68a;border-radius:6px;padding:3px 8px;display:inline-flex;font-size:11.5px;font-weight:700;color:#b45309;margin:2px}.shift-cn{background:#f0fdf4;border:1px solid #86efac;border-radius:6px;padding:3px 8px;display:inline-flex;font-size:11.5px;font-weight:700;color:#16a34a;margin:2px}.no-data{color:#8ea5c0;font-style:italic;padding:24px;text-align:center}.rpt-footer{text-align:center;color:#8ea5c0;font-size:11px;padding:16px 0 4px;line-height:2}
@media print{body{background:#fff;padding:12px}.card{box-shadow:none}th{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
</style></head><body><div class="page">
<div class="rpt-header">
  <div><div style="font-size:12px;opacity:.7;margin-bottom:4px">PHÒNG KỸ THUẬT</div><div class="rpt-title">🔧 Báo Cáo Công Tháng</div><div style="opacity:.75;font-size:13px">Lịch trực đêm & ngày – Kỹ Thuật Viên</div></div>
  <div style="text-align:right"><div class="rpt-period">${MN_VN[m - 1]} / ${y}</div><div style="font-size:12px;opacity:.7">Giờ chuẩn: ${std}h = 1 ngày công<br>Xuất: ${printDate}</div></div>
</div>
<div class="kpi-row">
  <div class="kpi blue"><div class="kpi-lbl">Tổng ca trực</div><div class="kpi-val">${totCa}</div></div>
  <div class="kpi gold"><div class="kpi-lbl">Tổng giờ làm</div><div class="kpi-val">${totH.toFixed(1)}</div></div>
  <div class="kpi green"><div class="kpi-lbl">Công quy đổi</div><div class="kpi-val">${totC.toFixed(2)}</div></div>
  <div class="kpi red"><div class="kpi-lbl">Trực lễ ngày</div><div class="kpi-val">${totHLD}</div></div>
  <div class="kpi teal"><div class="kpi-lbl">Trực lễ đêm</div><div class="kpi-val">${totHLN}</div></div>
</div>
<div class="formula-box"><strong>Quy tắc:</strong> Tối T2–T6=4,5h | Tối T7=6h | Tối CN=4,5h | Ngày CN=${std}h | Lễ ngày=8h×hệ số | Lễ đêm=4,5h×hệ số | Ngày công=Tổng giờ÷${std}h</div>
<div class="sec-title">📊 Bảng Tổng Hợp Công – ${MN_VN[m - 1]} ${y}</div>
<div class="card"><table>
<thead><tr><th>#</th><th>Họ và tên</th><th style="text-align:center">Tối T2–T6</th><th style="text-align:center">Tối T7</th><th style="text-align:center">Ngày CN</th><th style="text-align:center">Tối CN</th><th style="text-align:center">Lễ ngày</th><th style="text-align:center">Lễ đêm</th><th style="text-align:center">Tổng ca</th><th style="text-align:center">Tổng giờ</th><th style="text-align:center">Ngày công</th></tr></thead>
<tbody>${rows.map(({ n, r, i }) => `<tr><td style="color:#8ea5c0;font-weight:700">${i + 1}</td><td style="font-weight:800">${n}</td>
<td class="num">${r.nT ? `<span class="pill ptoi">${r.nT} ca</span>` : '<span style="color:#c0cfe0">—</span>'}</td>
<td class="num">${r.n7 ? `<span class="pill pt7">${r.n7} ca</span>` : '<span style="color:#c0cfe0">—</span>'}</td>
<td class="num">${r.nC ? `<span class="pill pcn">${r.nC} ca</span>` : '<span style="color:#c0cfe0">—</span>'}</td>
<td class="num">${r.nTC ? `<span class="pill ptoicn">${r.nTC} ca</span>` : '<span style="color:#c0cfe0">—</span>'}</td>
<td class="num">${r.nHLDay ? `<span class="pill phl-d">${r.nHLDay} ca</span>` : '<span style="color:#c0cfe0">—</span>'}</td>
<td class="num">${r.nHLNight ? `<span class="pill phl-n">${r.nHLNight} ca</span>` : '<span style="color:#c0cfe0">—</span>'}</td>
<td class="num" style="font-weight:800">${r.tot}</td><td class="num">${r.h.toFixed(1)}h</td>
<td class="num"><span class="cong-big">${r.cong.toFixed(2)}</span></td></tr>`).join('')}</tbody>
<tfoot><tr class="tfoot-row"><td colspan="2">TỔNG CỘNG (${rows.length} KTV)</td><td class="num">${rows.reduce((s, r) => s + r.r.nT, 0)}</td><td class="num">${rows.reduce((s, r) => s + r.r.n7, 0)}</td><td class="num">${rows.reduce((s, r) => s + r.r.nC, 0)}</td><td class="num">${rows.reduce((s, r) => s + r.r.nTC, 0)}</td><td class="num">${totHLD}</td><td class="num">${totHLN}</td><td class="num">${totCa}</td><td class="num">${totH.toFixed(1)}h</td><td class="num" style="font-size:15px;color:#16a34a">${totC.toFixed(2)}</td></tr></tfoot>
</table></div>
<div class="sec-title">📅 Lịch Trực Chi Tiết Theo Ngày</div>
<div class="card">${calRows.length ? `<table><thead><tr><th style="width:120px">Ngày</th><th style="width:80px">Loại</th><th>Ca trực</th></tr></thead><tbody>
${calRows.map(({ d, dw, ds, hl, nightStaff, dayStaff, sunDayStaff }) => {
        let shifts = '';
        if (dayStaff.length) shifts += `<div style="margin-bottom:4px"><span style="font-size:10.5px;font-weight:800;color:#b45309;margin-right:4px">☀️ Trực ngày:</span>${dayStaff.map(n => `<span class="shift-day">${n}</span>`).join('')}</div>`;
        if (sunDayStaff.length) shifts += `<div style="margin-bottom:4px"><span style="font-size:10.5px;font-weight:800;color:#16a34a;margin-right:4px">☀️ Ngày CN:</span>${sunDayStaff.map(n => `<span class="shift-cn">${n}</span>`).join('')}</div>`;
        if (nightStaff.length) shifts += `<div><span style="font-size:10.5px;font-weight:800;color:#2a5aa4;margin-right:4px">${hl ? '🌙 Trực đêm lễ:' : '🌙 Ca tối:'}</span>${nightStaff.map(n => `<span class="shift-night">${n}</span>`).join('')}</div>`;
        return `<tr><td style="font-weight:800">${DOW_LBL[dw]}, ${d}/${m}/${y}${hl ? `<br><span style="font-size:10px;color:#c0392b">${hl.name}</span>` : ''}</td><td style="font-size:11.5px;font-weight:700">${hl ? '🎌 Lễ' : dw === 0 ? '🌟 CN' : dw === 6 ? '🗓️ T7' : '📋 Thường'}</td><td>${shifts}</td></tr>`;
      }).join('')}</tbody></table>` : '<div class="no-data">Chưa có ca trực nào.</div>'}</div>
<div class="rpt-footer">Báo cáo tự động – Hệ thống Lịch Trực Đêm Kỹ Thuật | ${printDate}<br>Tài liệu nội bộ – Lưu hành nội bộ phòng Kỹ Thuật</div>
</div>
<!-- Mention Autocomplete Menu -->
<div id="mentionMenu" class="mention-autocomplete-menu" style="display:none"></div>
</body>
</html>`;
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = `BaoCaoCong_KyThuat_T${m}_${y}.html`; a.click(); URL.revokeObjectURL(url);
      showToast('Đã xuất báo cáo HTML 📊', 'success');
    }
    // ── Crosshair hover cho matrix ──
    function initCrosshair() {
      const wrap = document.getElementById('mxWrap');
      if (!wrap) return;
      if (wrap._crosshairOver) wrap.removeEventListener('mouseover', wrap._crosshairOver);
      if (wrap._crosshairOut) wrap.removeEventListener('mouseout', wrap._crosshairOut);
      if (wrap._crosshairLeave) wrap.removeEventListener('mouseleave', wrap._crosshairLeave);

      wrap._crosshairOver = function (e) {
        const td = e.target.closest('td.dc');
        if (!td) return;
        clearCrosshair();
        const tr = td.closest('tr');
        if (tr) tr.classList.add('row-hover');
        const allTds = Array.from(tr.querySelectorAll('td'));
        const colIdx = allTds.indexOf(td);
        if (colIdx < 0) return;
        const tbody = wrap.querySelector('tbody.rows');
        if (!tbody) return;
        tbody.querySelectorAll('tr').forEach(row => {
          const cells = row.querySelectorAll('td');
          if (cells[colIdx]) cells[colIdx].classList.add('col-hover');
        });
        td.classList.add('cell-active');
        // Hiển thị tooltip swap nếu ngày đó có swap
        const ds2 = `${gY()}-${String(parseInt(td.dataset.d)).padStart(2, '0').substring(0, 2)}`;
        // đây dùng helper riêng bên dưới
        _showSwapTooltip(td);
        td.classList.remove('col-hover');
      };

      wrap._crosshairOut = function (e) {
        const related = e.relatedTarget;
        if (related && wrap.contains(related)) return;
        clearCrosshair();
      };

      wrap._crosshairLeave = function () { clearCrosshair(); };

      wrap.addEventListener('mouseover', wrap._crosshairOver);
      wrap.addEventListener('mouseout', wrap._crosshairOut);
      wrap.addEventListener('mouseleave', wrap._crosshairLeave);
    }

    function clearCrosshair() {
      const wrap = document.getElementById('mxWrap');
      if (!wrap) return;
      wrap.querySelectorAll('tr.row-hover').forEach(r => r.classList.remove('row-hover'));
      wrap.querySelectorAll('.col-hover').forEach(c => c.classList.remove('col-hover'));
      wrap.querySelectorAll('.cell-active').forEach(c => c.classList.remove('cell-active'));
      // XÓA TOOLTIP
      document.querySelectorAll('.swap-tooltip').forEach(el => el.remove());
    }
    function stepMonth(delta) {
      let m = gM() + delta, y = gY();
      if (m > 12) { m = 1; y++; }
      if (m < 1) { m = 12; y--; }
      document.getElementById('sM').value = m;
      document.getElementById('sY').value = y;
      onMonthYearChange();
    }
    function stepMonth2(delta) {
      let m = gM2() + delta, y = gY2();
      if (m > 12) { m = 1; y++; }
      if (m < 1) { m = 12; y--; }
      document.getElementById('sM2').value = m;
      document.getElementById('sY2').value = y;
      renderStat();
    }
