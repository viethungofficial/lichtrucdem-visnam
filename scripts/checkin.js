    // ============================================================
    // ĐIỂM DANH VISNAM HRM — HTML/CSS/JS thuần
    // ============================================================
    const ckState = {
      targetAccountId: null, token: '', shiftId: '',
      tokenUpdatedAt: '', shiftUpdatedAt: '', actualIn: '', actualOut: '', endTime: '',
      accuracy: Math.floor(Math.random() * 21) + 20, loading: null, logs: [], preparedForUserId: null,
      authVerified: false, connectionError: ''
    };
    let ckLoginPromise = null;
    function ckEsc(v) { return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
    function ckRandomLng() { return Number((Math.random() * .00015 + 108.2199).toFixed(7)); }
    function ckIsPhanDuyDong(acc) { return (acc?.staffLink || acc?.name || '').trim().toLocaleLowerCase('vi') === 'phan duy đông'; }
    function ckDefaultLocation(acc) {
      return ckIsPhanDuyDong(acc)
        ? { latitude: 16.0637641, longitude: ckRandomLng() }
        : { latitude: 16.0787352, longitude: 108.2148217 };
    }
    function ckFormatDateTime(value) {
      if (!value) return '';
      const clean = String(value).split('.')[0].replace('T', ' ').trim(), parts = clean.split(' ');
      if (parts.length === 2) {
        const p = parts[0].split('-');
        if (p.length === 3) return `${parts[1]} - ${p[2]}/${p[1]}/${p[0]}`;
      }
      const d = new Date(String(value).replace(/-/g, '/').replace('T', ' '));
      return isNaN(d) ? String(value) : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')} - ${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
    }
    function ckLocalDateKey(date = new Date()) {
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    }
    function ckAddLog(type, message, data = null, ok = true) {
      ckState.logs.push({ time: new Date().toLocaleTimeString(), type, message, data, ok });
      ckRenderLogs();
    }
    function ckRenderLogs() {
      const host = document.getElementById('ckLogs'); if (!host) return;
      host.innerHTML = ckState.logs.map(l => `<div class="ck-log-entry ${l.ok ? 'ok' : 'err'}"><span class="time">[${ckEsc(l.time)}]</span><span class="tag">${ckEsc(l.type)}</span><span class="msg">${ckEsc(l.message)}</span>${l.data ? `<pre>${ckEsc(JSON.stringify(l.data, null, 2))}</pre>` : ''}</div>`).join('');
      host.scrollTop = host.scrollHeight;
    }
    function ckClearLogs() { ckState.logs = []; ckAddLog('system', 'Logs Cleared'); }
    function ckStorageKey(type) { return `visnam_${type}_${ckState.targetAccountId || 'none'}`; }
    function ckCredentialSignature(acc) {
      const raw = `${acc?.hrmUsername || ''}\u0000${acc?.hrmPassword || ''}`;
      let hash = 2166136261;
      for (let i = 0; i < raw.length; i++) { hash ^= raw.charCodeAt(i); hash = Math.imul(hash, 16777619); }
      return (hash >>> 0).toString(36);
    }
    function ckHasMatchingCredentialCache(acc) {
      const token = localStorage.getItem(ckStorageKey('token')) || '';
      if (!token) return true;
      return localStorage.getItem(ckStorageKey('credential_sig')) === ckCredentialSignature(acc);
    }
    function ckClearMismatchedCredentialCache(acc) {
      if (ckHasMatchingCredentialCache(acc)) return false;
      ['token', 'shift_id', 'actual_checkin', 'actual_checkout', 'end_datetime', 'status_date', 'credential_sig']
        .forEach(key => localStorage.removeItem(ckStorageKey(key)));
      Object.assign(ckState, { token: '', shiftId: '', actualIn: '', actualOut: '', endTime: '', authVerified: false });
      return true;
    }
    function ckResetAuth(log = true) {
      Object.assign(ckState, { token: '', shiftId: '', tokenUpdatedAt: '', shiftUpdatedAt: '', actualIn: '', actualOut: '', endTime: '', authVerified: false });
      ['token', 'shift_id', 'actual_checkin', 'actual_checkout', 'end_datetime', 'status_date'].forEach(k => localStorage.removeItem(ckStorageKey(k)));
      if (log) ckAddLog('system', 'Authentication status reset. Local tokens cleared.');
      ckRender();
    }
    function ckClearExpiredToken(render = true) {
      ckState.token = '';
      ckState.authVerified = false;
      ckState.tokenUpdatedAt = '';
      localStorage.removeItem(ckStorageKey('token'));
      if (render) ckRender();
    }
    function ckTargetAccount() { return (window._accounts || []).find(a => a.id === ckState.targetAccountId) || null; }
    function ckManagedAccounts() {
      if (!currentUser) return [];
      if (!hasPerm('hrm.manage_others')) {
        return hasPerm('hrm.checkin_own') ? window._accounts.filter(a => a.id === currentUser.id) : [];
      }
      return window._accounts
        .filter(a => a.staffLink && !isStaffLocked(a.staffLink))
        .sort((a, b) => {
          if (a.id === currentUser.id) return -1;
          if (b.id === currentUser.id) return 1;
          return (a.staffLink || a.name).localeCompare(b.staffLink || b.name, 'vi');
        });
    }
    function openHrmForAccount(accountId) {
      if (!hasPerm('account.create_edit')) return;
      openEditAccount(accountId);
      setTimeout(() => document.getElementById('mAccHrmUser')?.focus(), 80);
    }
    function ckPrepareTab(preferOwnAccount = false) {
      const select = document.getElementById('ckTargetAccount'); if (!select) return;
      const accounts = ckManagedAccounts();
      const old = ckState.targetAccountId;
      const firstPrepareForThisUser = ckState.preparedForUserId !== currentUser?.id;
      ckState.preparedForUserId = currentUser?.id || null;
      select.innerHTML = accounts.map(a => `<option value="${ckEsc(a.id)}">${ckEsc(a.staffLink || a.name)}${a.id === currentUser?.id ? ' (Bạn)' : ''}</option>`).join('');
      document.getElementById('ckTargetWrap').style.display = hasPerm('hrm.manage_others') ? '' : 'none';
      const ownAccount = accounts.find(a => a.id === currentUser?.id);
      const next = (preferOwnAccount || firstPrepareForThisUser)
        ? (ownAccount?.id || accounts[0]?.id || null)
        : (accounts.some(a => a.id === old) ? old : (ownAccount?.id || accounts[0]?.id || null));
      select.value = next || '';
      const selectedAccount = accounts.find(a => a.id === next);
      const credentialsChanged = next === ckState.targetAccountId && selectedAccount
        ? ckClearMismatchedCredentialCache(selectedAccount) : false;
      if (next !== ckState.targetAccountId) ckLoadTarget(next);
      else {
        ckRender();
        // Chỉ tự kết nối khi người dùng vừa mở tab. Snapshot tài khoản từ
        // Firebase chỉ render lại giao diện, tránh tạo vòng lặp lấy ca -> lưu -> lấy ca.
        if ((preferOwnAccount || firstPrepareForThisUser) && document.getElementById('tCheckin')?.classList.contains('active')) {
          setTimeout(() => ckConnectAndToday(true), 80);
        } else if (credentialsChanged && document.getElementById('tCheckin')?.classList.contains('active')) {
          setTimeout(() => ckConnectAndToday(true), 80);
        }
      }
    }
    function ckSelectTarget() { ckLoadTarget(document.getElementById('ckTargetAccount').value); }
    function ckLoadTarget(accountId) {
      ckState.targetAccountId = accountId || null;
      const acc = ckTargetAccount();
      ckClearMismatchedCredentialCache(acc);
      const todayKey = ckLocalDateKey();
      const localIsToday = localStorage.getItem(ckStorageKey('status_date')) === todayKey;
      const sharedIsToday = acc?.hrmStatusDate === todayKey;
      ckState.token = localStorage.getItem(ckStorageKey('token')) || '';
      ckState.authVerified = false;
      ckState.shiftId = (localIsToday ? localStorage.getItem(ckStorageKey('shift_id')) : '') || (sharedIsToday ? acc?.hrmLastShiftId : '') || '';
      ckState.actualIn = (localIsToday ? localStorage.getItem(ckStorageKey('actual_checkin')) : '') || (sharedIsToday ? acc?.hrmActualCheckIn : '') || '';
      ckState.actualOut = (localIsToday ? localStorage.getItem(ckStorageKey('actual_checkout')) : '') || (sharedIsToday ? acc?.hrmActualCheckOut : '') || '';
      ckState.endTime = (localIsToday ? localStorage.getItem(ckStorageKey('end_datetime')) : '') || (sharedIsToday ? acc?.hrmEndTime : '') || '';
      ckState.accuracy = Number(acc?.hrmAccuracy) || Math.floor(Math.random() * 21) + 20;
      ckAddLog('system', `Đã chuyển sang KTV: ${acc?.staffLink || acc?.name || 'Chưa xác định'}`, null, true);
      ckRender();
      if (document.getElementById('tCheckin')?.classList.contains('active')) setTimeout(() => ckConnectAndToday(true), 80);
    }
    async function ckPersistHrmStatus() {
      const acc = ckTargetAccount(); if (!acc || !window._saveAccountDoc) return;
      const nextStatus = {
        hrmLastShiftId: ckState.shiftId || '',
        hrmActualCheckIn: ckState.actualIn || '',
        hrmActualCheckOut: ckState.actualOut || '',
        hrmEndTime: ckState.endTime || '',
        hrmStatusDate: ckLocalDateKey()
      };
      const unchanged = Object.entries(nextStatus).every(([key, value]) => String(acc[key] ?? '') === String(value));
      if (unchanged) return;
      Object.assign(acc, nextStatus, { hrmStatusUpdatedAt: Date.now() });
      await window._saveAccountDoc(acc);
    }
    function ckSetBusy(name) {
      ckState.loading = name;
      ckRender();
    }
    function ckRender() {
      const token = ckState.token, shift = ckState.shiftId, busy = !!ckState.loading;
      const connected = !!token && ckState.authVerified;
      const target = ckTargetAccount();
      const dot = document.getElementById('ckAuthDot'); if (!dot) return;
      dot.classList.toggle('on', connected);
      const authText = busy
        ? (ckState.loading === 'refresh' ? 'Đang làm mới phiên...' : 'Đang kết nối...')
        : connected ? 'Đã kết nối' : ckState.connectionError ? 'Kết nối lỗi' : token ? 'Chưa xác minh' : 'Chưa kết nối';
      document.getElementById('ckAuthText').textContent = authText;
      document.getElementById('ckBtnIn').disabled = !connected || !shift || busy;
      document.getElementById('ckBtnOut').disabled = !connected || !shift || busy;
      ['ckBtnIn', 'ckBtnOut'].forEach(id => document.getElementById(id).classList.toggle('ck-busy', busy));
      const hint = document.getElementById('ckConnectionHint');
      if (target && !target.hrmUsername) {
        hint.style.display = '';
        hint.className = 'perm-banner pb-view';
        hint.innerHTML = '⚠️ Tài khoản này chưa được Admin cấu hình HRM. Vui lòng liên hệ Admin.';
      } else if (ckState.connectionError && !connected) {
        hint.style.display = '';
        hint.className = 'perm-banner pb-view';
        hint.innerHTML = `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap"><span>⚠️ ${ckEsc(ckState.connectionError)}</span><button class="btn" style="padding:4px 10px;font-size:12px;font-weight:700" onclick="ckConnectAndToday(false)">↻ Thử lại</button></div>`;
      } else {
        hint.style.display = 'none';
        hint.innerHTML = '';
      }
      document.getElementById('ckInfo').innerHTML = `
    <div class="ck-info-row"><span>KTV đang thao tác:</span><strong>${ckEsc(target?.staffLink || target?.name || 'Chưa chọn')}</strong></div>
    <div class="ck-info-row"><span>Trạng thái HRM:</span><strong class="${connected ? 'ck-good' : ''}">${authText}</strong></div>
    <div class="ck-info-row"><span>Ca hôm nay:</span><strong class="${shift ? 'ck-good' : ''}">${shift ? 'Đã lấy thông tin ca' : 'Chưa có thông tin ca'}</strong></div>
    ${ckState.endTime ? `<div class="ck-info-row"><span>Giờ kết thúc ca:</span><strong>${ckEsc(ckFormatDateTime(ckState.endTime))}</strong></div>` : ''}
    <div class="ck-info-row"><span>Giờ Check-in:</span><strong class="${ckState.actualIn ? 'ck-good' : ''}">${ckState.actualIn ? ckEsc(ckFormatDateTime(ckState.actualIn)) : 'Chưa check-in'}</strong></div>
    <div class="ck-info-row"><span>Giờ Check-out:</span><strong style="${ckState.actualOut ? 'color:var(--red)' : ''}">${ckState.actualOut ? ckEsc(ckFormatDateTime(ckState.actualOut)) : 'Chưa check-out'}</strong></div>`;
    }
    async function ckEnsureFirebaseAuth(timeoutMs = 30000) {
      const start = Date.now();
      while (!window.GameDB?.ensureAuth && (Date.now() - start < timeoutMs)) {
        await new Promise(r => setTimeout(r, 100));
      }
      if (typeof window.GameDB?.ensureAuth !== 'function') {
        throw new Error('Chưa khởi động được phiên bảo mật Firebase (đang tải). Vui lòng thử lại.');
      }
      const firebaseUser = await window.GameDB.ensureAuth();
      if (!firebaseUser) throw new Error('Không xác thực được phiên Firebase để kết nối HRM.');
      return await firebaseUser.getIdToken();
    }
    async function ckApi(url, { method = 'GET', body, token = ckState.token, timeoutMs = 15000 } = {}) {
      const headers = { Accept: 'application/json' };
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      if (token) headers.Authorization = /^Bearer\s/i.test(String(token)) ? String(token) : `Bearer ${token}`;
      // Proxy authentication is intentionally separate from the HRM bearer
      // token above. Using one header for both made every HRM login return 401.
      const firebaseIdToken = await ckEnsureFirebaseAuth();
      headers['X-Visnam-Firebase-Token'] = `Bearer ${firebaseIdToken}`;
      const requestUrl = url.startsWith('/api/') && !url.startsWith('/api/hrm')
        ? `/api/hrm?path=${encodeURIComponent(url.slice('/api/'.length))}`
        : url;
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
      let response;
      try {
        response = await fetch(requestUrl, {
          method, headers, cache: 'no-store', signal: controller.signal,
          body: body === undefined ? undefined : JSON.stringify(body)
        });
      } catch (error) {
        const isLocalLiveServer = ['127.0.0.1', 'localhost'].includes(location.hostname) && location.port !== '5501';
        const isGithubPages = location.hostname.endsWith('.github.io');
        let message = 'Không kết nối được máy chủ HRM.';
        if (isLocalLiveServer) message += ' Hãy mở web bằng file run-local.bat thay cho Live Server.';
        else if (isGithubPages) message += ' GitHub Pages không hỗ trợ proxy API; hãy deploy bản này lên Vercel.';
        else message += ' Vui lòng kiểm tra proxy /api hoặc kết nối mạng.';
        if (error?.name === 'AbortError') message = 'Máy chủ HRM phản hồi quá lâu. Vui lòng thử lại.';
        const wrapped = new Error(message); wrapped.cause = error; throw wrapped;
      } finally {
        clearTimeout(timeoutId);
      }
      const raw = await response.text().catch(() => '');
      let data = {}; try { data = raw ? JSON.parse(raw) : {}; } catch (_) { data = { message: raw || response.statusText }; }
      if (!response.ok) {
        const e = new Error(data?.message || data?.error?.message || data?.error || response.statusText);
        e.data = data; e.status = response.status; e.url = requestUrl;
        throw e;
      }
      return data;
    }
    function ckIsAuthError(error) {
      const message = String(error?.message || '').toLowerCase();
      return error?.status === 401 || error?.status === 403
        || message.includes('unauthorized') || message.includes('token expired')
        || message.includes('jwt expired') || message.includes('chưa xác thực')
        || message.includes('xác thực thất bại');
    }
    function ckExtractToken(data) {
      const direct = data?.accessToken || data?.access_token || data?.token || data?.jwtToken || data?.jwt
        || data?.result?.accessToken || data?.result?.access_token || data?.result?.token
        || data?.data?.accessToken || data?.data?.access_token || data?.data?.token
        || data?.result?.data?.accessToken || data?.result?.data?.access_token || data?.result?.data?.token || '';
      return String(direct || '').replace(/^Bearer\s+/i, '').trim();
    }
    async function ckLoginCore(silent = false) {
      if (ckLoginPromise) return ckLoginPromise;
      const target = ckTargetAccount();
      if (!target) {
        if (!silent) dlgAlert('Không tìm thấy tài khoản KTV để kết nối HRM!', { icon: '⚠️', iconCls: 'ic-warn' });
        return false;
      }
      const userName = target.hrmUsername || '', password = target.hrmPassword || '';
      if (!userName || !password) {
        ckRender();
        if (!silent) dlgAlert('Tài khoản HRM chưa được Admin cấu hình!', { icon: '⚠️', iconCls: 'ic-warn' });
        return false;
      }
      const targetId = ckState.targetAccountId;
      ckLoginPromise = (async () => {
        const body = { userName, password, fcmToken: null, isPeristant: false };
        ckSetBusy('login');
        ckAddLog('post', 'Initiating Login request...', { url: '/api/auth/login', userName });
        try {
          const data = await ckApi('/api/auth/login', { method: 'POST', body, token: '' });
          if (targetId !== ckState.targetAccountId) return false;
          const token = ckExtractToken(data);
          if (!token) throw Object.assign(new Error('Đăng nhập thành công nhưng HRM không trả về token.'), { data });
          Object.assign(ckState, {
            token, authVerified: true, tokenUpdatedAt: new Date().toLocaleTimeString(),
            accuracy: Math.floor(Math.random() * 21) + 20, connectionError: ''
          });
          localStorage.setItem(ckStorageKey('token'), token);
          localStorage.setItem(ckStorageKey('credential_sig'), ckCredentialSignature(target));
          ckAddLog('post', 'Login Successful. HRM session refreshed.', null, true);
          return true;
        } catch (e) {
          ckState.connectionError = e.message || 'Không kết nối được HRM';
          ckClearExpiredToken(false);
          ckAddLog('error', `Login Failed: ${e.message}`, e.data || { message: e.message }, false);
          if (!silent) dlgAlert(`Đăng nhập HRM thất bại: ${ckEsc(e.message)}`, { icon: '❌', iconCls: 'ic-danger' });
          return false;
        } finally {
          if (ckState.loading === 'login') ckState.loading = null;
          ckRender();
        }
      })();
      try { return await ckLoginPromise; }
      finally { ckLoginPromise = null; }
    }
    async function ckAuthorizedApi(url, options = {}) {
      try {
        const data = await ckApi(url, options);
        ckState.authVerified = true;
        return data;
      } catch (error) {
        if (!ckIsAuthError(error)) throw error;
        ckAddLog('system', 'Phiên HRM đã hết hạn. Đang tự động đăng nhập lại...', { url }, false);
        ckClearExpiredToken(false);
        ckState.loading = 'refresh';
        ckRender();
        const loggedIn = await ckLoginCore(true);
        if (!loggedIn) {
          const authError = new Error('Phiên HRM đã hết hạn và không thể tự đăng nhập lại. Vui lòng kiểm tra mật khẩu HRM trong trang Tài khoản.');
          authError.status = 401;
          throw authError;
        }
        try {
          const data = await ckApi(url, { ...options, token: ckState.token });
          ckState.authVerified = true;
          ckAddLog('system', 'Đã làm mới phiên HRM và tải lại dữ liệu thành công.', null, true);
          return data;
        } catch (retryError) {
          if (ckIsAuthError(retryError)) ckClearExpiredToken(false);
          throw retryError;
        }
      }
    }
    async function ckConnectAndToday(silent = false) {
      if (ckState.loading) return;
      const target = ckTargetAccount();
      if (!target?.hrmUsername || !target?.hrmPassword) {
        ckRender();
        if (!silent) dlgAlert('Tài khoản HRM chưa được Admin cấu hình trong trang Tài khoản!', { icon: '⚠️', iconCls: 'ic-warn' });
        return;
      }
      if (ckState.token) await ckToday(silent);
      else await ckLogin(true);
    }
    async function ckLogin(autoToday = false) {
      const ok = await ckLoginCore(autoToday);
      if (!ok) return false;
      if (autoToday) await ckToday(true);
      else showToast('Đăng nhập HRM thành công', 'success');
      return true;
    }
    function ckFirstValue(obj, keys) {
      for (const key of keys) {
        const value = obj?.[key];
        if (value !== undefined && value !== null && value !== '') return value;
      }
      return '';
    }
    function ckShiftId(shift) {
      return ckFirstValue(shift, ['employeeShiftId', 'shiftId', 'employee_shift_id', 'id']);
    }
    async function ckToday(silent = false) {
      const requestTargetId = ckState.targetAccountId;
      ckSetBusy('today'); ckAddLog('get', "Fetching shifts for today...", { url: '/api/Attendance/today' });
      try {
        const data = await ckAuthorizedApi('/api/Attendance/today');
        ckState.connectionError = '';
        if (requestTargetId !== ckState.targetAccountId) return;
        const shifts = data?.shifts || data?.result?.shifts || data?.data?.shifts || data?.result?.data?.shifts || [];
        if (!shifts.length) throw Object.assign(new Error('Không có ca làm việc nào hôm nay.'), { data });
        const target = ckTargetAccount(), todayKey = ckLocalDateKey();
        const preferredShiftId = ckState.shiftId || (target?.hrmStatusDate === todayKey ? target?.hrmLastShiftId : '') || localStorage.getItem(ckStorageKey('shift_id')) || '';
        const s = shifts.find(item => String(ckShiftId(item)) === String(preferredShiftId)) || shifts[0];
        const shiftId = ckShiftId(s);
        if (!shiftId) throw Object.assign(new Error('Không tìm thấy Employee Shift ID.'), { data });
        const sameKnownShift = String(preferredShiftId) === String(shiftId);
        const knownIn = ckState.actualIn || (target?.hrmStatusDate === todayKey && sameKnownShift ? target?.hrmActualCheckIn : '') || localStorage.getItem(ckStorageKey('actual_checkin')) || '';
        const knownOut = ckState.actualOut || (target?.hrmStatusDate === todayKey && sameKnownShift ? target?.hrmActualCheckOut : '') || localStorage.getItem(ckStorageKey('actual_checkout')) || '';
        const actualIn = ckFirstValue(s, ['actualCheckInTime', 'actualCheckinTime', 'checkInTime', 'checkinTime', 'actualIn']) || (sameKnownShift ? knownIn : '');
        const actualOut = ckFirstValue(s, ['actualCheckOutTime', 'actualCheckoutTime', 'checkOutTime', 'checkoutTime', 'actualOut']) || (sameKnownShift ? knownOut : '');
        const endTime = ckFirstValue(s, ['endDateTime', 'endTime', 'shiftEndTime']) || (sameKnownShift ? ckState.endTime : '');
        Object.assign(ckState, { shiftId, actualIn, actualOut, endTime, shiftUpdatedAt: new Date().toLocaleTimeString() });
        localStorage.setItem(ckStorageKey('shift_id'), shiftId);
        localStorage.setItem(ckStorageKey('status_date'), todayKey);
        if (ckState.actualIn) localStorage.setItem(ckStorageKey('actual_checkin'), ckState.actualIn); else localStorage.removeItem(ckStorageKey('actual_checkin'));
        if (ckState.actualOut) localStorage.setItem(ckStorageKey('actual_checkout'), ckState.actualOut); else localStorage.removeItem(ckStorageKey('actual_checkout'));
        if (ckState.endTime) localStorage.setItem(ckStorageKey('end_datetime'), ckState.endTime); else localStorage.removeItem(ckStorageKey('end_datetime'));
        await ckPersistHrmStatus();
        ckAddLog('get', `Today's Shifts Fetched Successfully! Saved Shift ID: ${shiftId}`, data, true);
        if (!silent) showToast('Đã lấy ca làm việc hôm nay', 'success');
      } catch (e) {
        ckState.connectionError = e.message || 'Không lấy được ca làm việc';
        ckAddLog('error', `Today API Failed: ${e.message}`, e.data || { message: e.message }, false);
        if (!silent) dlgAlert(ckEsc(e.message), { title: 'Lỗi lấy ca làm việc', icon: '❌', iconCls: 'ic-danger' });
      }
      finally { ckState.loading = null; ckRender(); }
    }
    function ckLocationBody(accuracy = ckState.accuracy) {
      const target = ckTargetAccount(), loc = ckDefaultLocation(target);
      return { latitude: Number(target?.hrmLatitude ?? loc.latitude), longitude: Number(target?.hrmLongitude ?? loc.longitude), accuracy, employeeShiftId: ckState.shiftId };
    }
    async function ckCheckin() {
      const targetName = ckTargetAccount()?.staffLink || ckTargetAccount()?.name || 'KTV đang chọn';
      const checkinMessage = ckState.actualIn
        ? `Bạn đã check-in lúc <strong>${ckEsc(ckFormatDateTime(ckState.actualIn))}</strong> rồi.<br>Bạn có chắc muốn check-in lại cho <strong>${ckEsc(targetName)}</strong>?`
        : `Xác nhận thực hiện <strong>Check-in</strong> cho <strong>${ckEsc(targetName)}</strong>?<br><span style="font-size:12px;color:var(--text3)">Thao tác sẽ được gửi ngay lên hệ thống HRM.</span>`;
      if (!await dlgConfirm(checkinMessage, { title: ckState.actualIn ? 'Cảnh báo Check-in' : 'Xác nhận Check-in', okLabel: ckState.actualIn ? 'Check-in lại' : 'Xác nhận Check-in' })) return;
      const body = ckLocationBody(); ckSetBusy('checkin'); ckAddLog('post', 'Sending Check-in Request...', { url: '/api/Attendance/check-in', headers: { Authorization: 'Bearer ...' }, body });
      try {
        const data = await ckAuthorizedApi('/api/Attendance/check-in', { method: 'POST', body });
        ckState.actualIn = ckFirstValue(data, ['time', 'actualCheckInTime', 'actualCheckinTime', 'checkInTime', 'checkinTime'])
          || ckFirstValue(data?.result, ['time', 'actualCheckInTime', 'actualCheckinTime', 'checkInTime', 'checkinTime'])
          || ckFirstValue(data?.data, ['time', 'actualCheckInTime', 'actualCheckinTime', 'checkInTime', 'checkinTime'])
          || new Date().toISOString();
        localStorage.setItem(ckStorageKey('actual_checkin'), ckState.actualIn);
        await ckPersistHrmStatus();
        ckAddLog('post', 'Check-in Successfully Processed!', data, true); dlgAlert('Thao tác check-in đã được hệ thống ghi nhận.', { title: 'Check-in thành công', icon: '✅', iconCls: 'ic-success' });
      } catch (e) { ckAddLog('error', `Check-in Failed: ${e.message}`, e.data || { message: e.message }, false); dlgAlert(ckEsc(e.message), { title: 'Lỗi Check-in', icon: '❌', iconCls: 'ic-danger' }); }
      finally { ckState.loading = null; ckRender(); }
    }
    function ckParseEndTime(value) {
      if (!value) return null; let d = new Date(value); if (!isNaN(d)) return d;
      const m = String(value).match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/); if (!m) return null;
      d = new Date(); d.setHours(Number(m[1]), Number(m[2]), Number(m[3] || 0), 0); return d;
    }
    async function ckCheckout() {
      const targetName = ckTargetAccount()?.staffLink || ckTargetAccount()?.name || 'KTV đang chọn';
      if (ckState.actualOut && !await dlgConfirm(`Bạn đã check-out lúc <strong>${ckEsc(ckFormatDateTime(ckState.actualOut))}</strong> rồi.<br>Bạn có chắc muốn check-out lại cho <strong>${ckEsc(targetName)}</strong>?`, { title: 'Cảnh báo Check-out', okLabel: 'Check-out lại' })) return;
      const end = ckParseEndTime(ckState.endTime);
      if (end && Date.now() < end.getTime()) {
        const mins = Math.floor((end - Date.now()) / 60000), remain = mins >= 60 ? `${Math.floor(mins / 60)} giờ ${mins % 60} phút` : `${mins} phút`;
        if (!await dlgConfirm(`Còn khoảng <strong>${remain}</strong> mới đến giờ ra ca.<br>Bạn có chắc muốn check-out sớm cho <strong>${ckEsc(targetName)}</strong>?`, { title: 'Cảnh báo Check-out sớm', okLabel: 'Vẫn check-out' })) return;
      } else if (!ckState.actualOut) {
        if (!await dlgConfirm(`Xác nhận thực hiện <strong>Check-out</strong> cho <strong>${ckEsc(targetName)}</strong>?<br><span style="font-size:12px;color:var(--text3)">Thao tác sẽ được gửi ngay lên hệ thống HRM.</span>`, { title: 'Xác nhận Check-out', okLabel: 'Xác nhận Check-out' })) return;
      }
      ckState.accuracy = Math.floor(Math.random() * 21) + 20;
      const body = ckLocationBody(ckState.accuracy); ckSetBusy('checkout'); ckAddLog('post', `Sending Check-out Request (accuracy random: ${ckState.accuracy})...`, { url: '/api/Attendance/check-out', headers: { Authorization: 'Bearer ...' }, body });
      try {
        const data = await ckAuthorizedApi('/api/Attendance/check-out', { method: 'POST', body });
        ckState.actualOut = ckFirstValue(data, ['time', 'actualCheckOutTime', 'actualCheckoutTime', 'checkOutTime', 'checkoutTime'])
          || ckFirstValue(data?.result, ['time', 'actualCheckOutTime', 'actualCheckoutTime', 'checkOutTime', 'checkoutTime'])
          || ckFirstValue(data?.data, ['time', 'actualCheckOutTime', 'actualCheckoutTime', 'checkOutTime', 'checkoutTime'])
          || new Date().toISOString();
        localStorage.setItem(ckStorageKey('actual_checkout'), ckState.actualOut);
        await ckPersistHrmStatus();
        ckAddLog('post', 'Check-out Successfully Processed!', data, true); dlgAlert('Thao tác check-out đã được hệ thống ghi nhận.', { title: 'Check-out thành công', icon: '✅', iconCls: 'ic-success' });
      } catch (e) { ckAddLog('error', `Check-out Failed: ${e.message}`, e.data || { message: e.message }, false); dlgAlert(ckEsc(e.message), { title: 'Lỗi Check-out', icon: '❌', iconCls: 'ic-danger' }); }
      finally { ckState.loading = null; ckRender(); }
    }
    function ckInit() {
      if (!document.getElementById('ckTargetAccount')) return;
      ckAddLog('system', 'System Initialized', { message: 'Welcome to Visnam HR Portal integration console. Ready to perform check-in operations.' });
      ckPrepareTab();
    }
    ckInit();
