    import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
    import { getFirestore, doc, getDoc, setDoc, updateDoc, onSnapshot, collection, getDocs, deleteDoc, addDoc, query, orderBy, limit, where, runTransaction } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

    const firebaseConfig = {
      apiKey: "AIzaSyDBgdQjwmjHO1_r5eVXr30LbmkXSXZsGmA",
      authDomain: "kythuat-8ad95.firebaseapp.com",
      projectId: "kythuat-8ad95",
      storageBucket: "kythuat-8ad95.firebasestorage.app",
      messagingSenderId: "238442313814",
      appId: "1:238442313814:web:95c533e5f38731c1d1a3f7",
      measurementId: "G-MKED4BDJL6"
    };

    const app = initializeApp(firebaseConfig);
    const db = getFirestore(app);
    window._db = db;

    async function fbGet(col, docId) {
      const snap = await getDoc(doc(db, col, docId));
      return snap.exists() ? snap.data() : null;
    }
    async function fbSet(col, docId, data) {
      await setDoc(doc(db, col, docId), data, { merge: true });
    }
    async function fbSetFull(col, docId, data) {
      await setDoc(doc(db, col, docId), data);
    }
    async function fbDel(col, docId) {
      await deleteDoc(doc(db, col, docId));
    }
    async function fbGetAll(col) {
      const snap = await getDocs(collection(db, col));
      const out = {};
      snap.forEach(d => out[d.id] = d.data());
      return out;
    }

    const UI_CACHE_KEY = '_lichtruc_ui_cache_v2';
    function persistUiCache() {
      try {
        localStorage.setItem(UI_CACHE_KEY, JSON.stringify({
          savedAt: Date.now(),
          staff: window._staff || [], accounts: window._accounts || [],
          att: window._att || {}, attMeta: window._attMeta || {}, attDay: window._attDay || {},
          holidays: window._holidays || [], lockedStaff: window._lockedStaff || [],
          hlReg: window._hlReg || {}, hlDayReg: window._hlDayReg || {}, iconMap: window._iconMap || {},
          manualBadges: window._manualBadges || {}
        }));
      } catch (e) { console.warn('UI cache unavailable:', e); }
    }
    function hydrateUiCache() {
      try {
        const cached = JSON.parse(localStorage.getItem(UI_CACHE_KEY) || 'null');
        if (!cached || !cached.savedAt) return false;
        window._staff = cached.staff || []; window._accounts = cached.accounts || [];
        window._att = cached.att || {}; window._attMeta = cached.attMeta || {}; window._attDay = cached.attDay || {};
        window._holidays = cached.holidays || []; window._lockedStaff = cached.lockedStaff || [];
        window._hlReg = cached.hlReg || {}; window._hlDayReg = cached.hlDayReg || {};
        window._iconMap = cached.iconMap || {}; window._manualBadges = cached.manualBadges || {};
        return true;
      } catch (e) { return false; }
    }

    window._fbGet = fbGet;
    window._fbSet = fbSet;
    window._fbSetFull = fbSetFull;
    window._fbDel = fbDel;
    window._fbGetAll = fbGetAll;

    async function bootstrapIfNeeded() {
      showSyncStatus('checking');
      try {
        // FIX: nếu đã từng khởi tạo rồi thì KHÔNG BAO GIỜ tự tạo lại dữ liệu mặc định nữa,
        // dù collection accounts có bị rỗng vì lý do gì đi nữa.
        const flag = await fbGet('config', '_bootstrapped');
        if (flag) { showSyncStatus('online'); return; }

        const accSnap = await getDocs(collection(db, 'accounts'));
        if (accSnap.empty) {
          const DEF_ACCOUNTS = [
            { id: 'acc_admin', username: 'admin', password: 'admin123', name: 'Quản Trị Viên', role: 'admin', staffLink: null },
            { id: 'acc_q1', username: 'quang', password: '123456', name: 'Lê Hồng Quang', role: 'staff', staffLink: 'Lê Hồng Quang' },
            { id: 'acc_v2', username: 'viet', password: '123456', name: 'Trương Anh Việt', role: 'staff', staffLink: 'Trương Anh Việt' },
            { id: 'acc_h3', username: 'hau', password: '123456', name: 'Nguyễn Vĩnh Hậu', role: 'staff', staffLink: 'Nguyễn Vĩnh Hậu' },
            { id: 'acc_n4', username: 'nguyen', password: '123456', name: 'Nguyễn Trung Nguyên', role: 'staff', staffLink: 'Nguyễn Trung Nguyên' },
            { id: 'acc_h5', username: 'hai', password: '123456', name: 'Nguyễn Quang Hải', role: 'staff', staffLink: 'Nguyễn Quang Hải' },
            { id: 'acc_t6', username: 'tuan', password: '123456', name: 'Nguyễn Văn Anh Tuấn', role: 'staff', staffLink: 'Nguyễn Văn Anh Tuấn' },
            { id: 'acc_d7', username: 'dong', password: '123456', name: 'Phan Duy Đồng', role: 'staff', staffLink: 'Phan Duy Đồng' },
            { id: 'acc_h8', username: 'hung', password: '123456', name: 'Phan Việt Hưng', role: 'staff', staffLink: 'Phan Việt Hưng' },
            { id: 'acc_k9', username: 'khang', password: '123456', name: 'Nguyễn Hữu Khang', role: 'staff', staffLink: 'Nguyễn Hữu Khang' },
            { id: 'acc_d10', username: 'dung', password: '123456', name: 'Nguyễn Văn Dũng', role: 'staff', staffLink: 'Nguyễn Văn Dũng' },
          ];
          for (const acc of DEF_ACCOUNTS) {
            await setDoc(doc(db, 'accounts', acc.id), acc);
          }
        }
        const staffDoc = await fbGet('config', 'staff');
        if (!staffDoc) {
          const DEF_STAFF = ['Lê Hồng Quang', 'Trương Anh Việt', 'Nguyễn Vĩnh Hậu', 'Nguyễn Trung Nguyên',
            'Nguyễn Quang Hải', 'Nguyễn Văn Anh Tuấn', 'Phan Duy Đồng', 'Phan Việt Hưng', 'Nguyễn Hữu Khang', 'Nguyễn Văn Dũng'];
          await fbSet('config', 'staff', { list: DEF_STAFF });
        }

        // FIX: đánh dấu đã khởi tạo xong — từ nay bootstrap sẽ luôn thoát sớm ở trên
        await fbSet('config', '_bootstrapped', { at: Date.now() });

        showSyncStatus('online');
      } catch (e) {
        console.error('Bootstrap error:', e);
        showSyncStatus('error');
      }
    }

    async function loadAllFromFirebase(m = new Date().getMonth() + 1, y = new Date().getFullYear()) {
      try {
        const key = m + '_' + y;
        // Tải song song để att, attMeta và attDay sẵn sàng cùng lúc trước lần render đầu.
        const [staffDoc, allAcc, attDoc, attMetaDoc, attDayDoc, holidaysDoc, lockedDoc,
          hlRegDoc, hlDayRegDoc, iconMapDoc, manualBadgesDoc] = await Promise.all([
            fbGet('config', 'staff'),
            fbGetAll('accounts'),
            fbGet('att', key),
            fbGet('attMeta', key),
            fbGet('attDay', key),
            fbGet('config', 'holidays'),
            fbGet('config', 'lockedStaff'),
            fbGet('hlReg', key),
            fbGet('hlDayReg', key),
            fbGet('config', 'iconMap'),
            fbGet('config', 'manualBadges')
          ]);
        window._staff = staffDoc ? staffDoc.list : [];
        window._accounts = Object.values(allAcc);
        window._att = window._att || {};
        window._attMeta = window._attMeta || {};
        window._attDay = window._attDay || {};
        window._hlReg = window._hlReg || {};
        window._hlDayReg = window._hlDayReg || {};
        if (attDoc) window._att[key] = attDoc; else delete window._att[key];
        if (attMetaDoc) window._attMeta[key] = attMetaDoc; else delete window._attMeta[key];
        if (attDayDoc) window._attDay[key] = attDayDoc; else delete window._attDay[key];
        if (hlRegDoc) window._hlReg[key] = hlRegDoc; else delete window._hlReg[key];
        if (hlDayRegDoc) window._hlDayReg[key] = hlDayRegDoc; else delete window._hlDayReg[key];
        window._holidays = holidaysDoc ? holidaysDoc.list : [];
        window._lockedStaff = lockedDoc ? lockedDoc.list : [];
        window._iconMap = iconMapDoc ? iconMapDoc.map : {};
        window._manualBadges = manualBadgesDoc ? (manualBadgesDoc.map || {}) : {};
        window._scheduleDataReady = true;
        persistUiCache();
        return true;
      } catch (e) {
        console.error('Load error:', e);
        showSyncStatus('error');
        return false;
      }
    }

    let _unsubAtt = null, _unsubAttMeta = null, _unsubAttDay = null, _unsubHlReg = null, _unsubHlDayReg = null, _unsubIconMap = null, _unsubAccounts = null, _unsubManualBadges = null;
    let _localWriteAtt = false, _localWriteAttMeta = false, _localWriteAttDay = false, _localWriteHlReg = false, _localWriteHlDayReg = false, _localWriteIconMap = false, _localWriteAccounts = false;

    function startRealtimeListeners(m, y, onUpdate) {
      if (_unsubAtt) _unsubAtt();
      if (_unsubAttMeta) _unsubAttMeta();
      if (_unsubAttDay) _unsubAttDay();
      if (_unsubHlReg) _unsubHlReg();
      if (_unsubHlDayReg) _unsubHlDayReg();

      // Realtime tài khoản (avatar, tên, vai trò...) - cập nhật ma trận ngay khi có thay đổi,
      // không cần tải lại trang, kể cả khi thay đổi đến từ thiết bị/người dùng khác.
      if (!_unsubAccounts) _unsubAccounts = onSnapshot(collection(db, 'accounts'), snap => {
        window._accounts = snap.docs.map(d => d.data());
        const cu = (typeof window._getCurrentUser === 'function') ? window._getCurrentUser() : null;
        if (cu) {
          const me = window._accounts.find(a => a.id === cu.id);
          if (me) {
            const oldPermissions = Array.isArray(cu.permissions) ? [...cu.permissions] : null;
            window._setCurrentUserAvatarEtc({
              avatar: me.avatar || null, name: me.name, role: me.role,
              staffLink: me.staffLink, phone: me.phone || '',
              permissions: Array.isArray(me.permissions) ? [...me.permissions] : null
            });
            if (typeof updateHeaderAvatar === 'function') updateHeaderAvatar();
            if (JSON.stringify(oldPermissions) !== JSON.stringify(me.permissions || null) &&
              typeof refreshPermissionUi === 'function') refreshPermissionUi();
          }
        }
        if (!_localWriteAccounts) {
          if (typeof renderAll === 'function') renderAll();
          const t4 = document.getElementById('t4');
          if (t4 && t4.classList.contains('active') && typeof renderAccounts === 'function') renderAccounts();
          const tc = document.getElementById('tCheckin');
          if (tc && tc.classList.contains('active') && typeof ckPrepareTab === 'function') ckPrepareTab();
        }
        _localWriteAccounts = false;
      });

      const key = m + '_' + y;
      // Ba lớp này cùng tạo nên một ô hoàn chỉnh: ca, nguồn người tick và ca ngày CN.
      // Chỉ render realtime lần đầu khi cả ba snapshot đã về để tránh icon/chấm xuất hiện trễ từng phần.
      const corePending = new Set(['att', 'attMeta', 'attDay']);
      let coreRenderTimer = null;
      const coreUpdated = type => {
        corePending.delete(type);
        persistUiCache();
        if (corePending.size) return;
        clearTimeout(coreRenderTimer);
        coreRenderTimer = setTimeout(() => { if (onUpdate) onUpdate(); }, 30);
      };

      _unsubAtt = onSnapshot(doc(db, 'att', key), snap => {
        if (snap.exists()) window._att[key] = snap.data();
        else delete window._att[key];
        if (!_localWriteAtt) coreUpdated('att'); else { corePending.delete('att'); persistUiCache(); }
        _localWriteAtt = false;
      });
      _unsubAttMeta = onSnapshot(doc(db, 'attMeta', key), snap => {
        if (snap.exists()) window._attMeta[key] = snap.data();
        else delete window._attMeta[key];
        if (!_localWriteAttMeta) coreUpdated('attMeta'); else { corePending.delete('attMeta'); persistUiCache(); }
        _localWriteAttMeta = false;
      });
      _unsubAttDay = onSnapshot(doc(db, 'attDay', key), snap => {
        if (snap.exists()) window._attDay[key] = snap.data();
        else delete window._attDay[key];
        if (!_localWriteAttDay) coreUpdated('attDay'); else { corePending.delete('attDay'); persistUiCache(); }
        _localWriteAttDay = false;
      });
      _unsubHlReg = onSnapshot(doc(db, 'hlReg', key), snap => {
        if (snap.exists()) window._hlReg[key] = snap.data();
        else delete window._hlReg[key];
        if (!_localWriteHlReg) { if (onUpdate) onUpdate(); }
        _localWriteHlReg = false;
      });
      _unsubHlDayReg = onSnapshot(doc(db, 'hlDayReg', key), snap => {
        if (snap.exists()) window._hlDayReg[key] = snap.data();
        else delete window._hlDayReg[key];
        if (!_localWriteHlDayReg) { if (onUpdate) onUpdate(); }
        _localWriteHlDayReg = false;
      });
      if (!window._unsubSwap) window._unsubSwap = onSnapshot(collection(db, 'swapRequests'), snap => {
        window._swapRequests = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        if (window._onSwapUpdate) window._onSwapUpdate(window._swapRequests);
      });
      if (!_unsubIconMap) _unsubIconMap = onSnapshot(doc(db, 'config', 'iconMap'), snap => {
        if (snap.exists()) window._iconMap = snap.data().map || {};
        else window._iconMap = {};
        if (!_localWriteIconMap) {
          if (window._staff) {
            window._staff.forEach(n => {
              if (window._patchAllCellsIconFn) window._patchAllCellsIconFn(n);
            });
          }
          if (window._updateMyIconBtnFn) window._updateMyIconBtnFn();
          if (window._renderStaffFn) window._renderStaffFn();
        }
        _localWriteIconMap = false;
      });
      if (!_unsubManualBadges) _unsubManualBadges = onSnapshot(doc(db, 'config', 'manualBadges'), snap => {
        window._manualBadges = snap.exists() ? (snap.data().map || {}) : {};
        persistUiCache();
        const cu = (typeof window._getCurrentUser === 'function') ? window._getCurrentUser() : null;
        if (cu?.id && cu?.staffLink) {
          const badges = window._manualBadges[cu.staffLink] || [];
          const seenKey = `_lichtruc_seen_badges_${cu.id}`;
          let seen = [];
          try { seen = JSON.parse(localStorage.getItem(seenKey) || '[]'); } catch (_) { }
          const newBadges = badges.filter(b => b.id && !seen.includes(b.id));
          if (newBadges.length) {
            localStorage.setItem(seenKey, JSON.stringify([...new Set([...seen, ...badges.map(b => b.id).filter(Boolean)])]));
            setTimeout(() => {
              const latest = newBadges[newBadges.length - 1];
              const safe = value => String(value || '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
              if (typeof showToast === 'function') showToast(`Bạn vừa nhận huy hiệu ${latest.icon || '🏅'} ${latest.name}!`, 'success', 6000);
              if (typeof dlgAlert === 'function') dlgAlert(
                `<strong>${safe(latest.icon || '🏅')} ${safe(latest.name)}</strong>${latest.description ? `<br><span style="color:var(--text3)">${safe(latest.description)}</span>` : ''}`,
                { title: newBadges.length > 1 ? `Bạn có ${newBadges.length} huy hiệu mới!` : 'Bạn có huy hiệu mới!', icon: '🎉', iconCls: 'ic-success' }
              );
            }, 250);
          }
        }
        const t2 = document.getElementById('t2');
        if (t2 && t2.classList.contains('active') && typeof renderStat === 'function') renderStat();
        const t4 = document.getElementById('t4');
        if (t4 && t4.classList.contains('active') && typeof renderAccounts === 'function') renderAccounts();
      });
    }
    window._setLocalWrite = (type) => {
      if (type === 'att') _localWriteAtt = true;
      if (type === 'attMeta') _localWriteAttMeta = true;
      if (type === 'attDay') _localWriteAttDay = true;
      if (type === 'hlReg') _localWriteHlReg = true;
      if (type === 'hlDayReg') _localWriteHlDayReg = true;
      if (type === 'iconMap') _localWriteIconMap = true;
    };

    async function saveAtt(m, y) {
      const key = m + '_' + y;
      showSyncStatus('saving');
      try {
        _localWriteAtt = true;
        const data = window._att[key] || {};
        if (Object.keys(data).length === 0) await fbDel('att', key);
        else await setDoc(doc(db, 'att', key), data);
        showSyncStatus('online');
      } catch (e) { showSyncStatus('error'); }
    }
    async function saveAttMeta(m, y) {
      const key = m + '_' + y;
      try {
        showSyncStatus('saving');
        if (window._setLocalWrite) window._setLocalWrite('attMeta');
        await fbSetFull('attMeta', key, window._attMeta[key] || {});
        showSyncStatus('online');
      } catch (e) { console.error(e); showSyncStatus('error'); }
    }
    async function saveAttDay(m, y) {
      const key = m + '_' + y;
      showSyncStatus('saving');
      try {
        _localWriteAttDay = true;
        const data = window._attDay[key] || {};
        if (Object.keys(data).length === 0) await fbDel('attDay', key);
        else await setDoc(doc(db, 'attDay', key), data);
        showSyncStatus('online');
      } catch (e) { showSyncStatus('error'); }
    }
    async function saveHlReg(m, y) {
      const key = m + '_' + y;
      showSyncStatus('saving');
      try {
        _localWriteHlReg = true;
        const data = window._hlReg[key] || {};
        if (Object.keys(data).length === 0) await fbDel('hlReg', key);
        else await setDoc(doc(db, 'hlReg', key), data);
        showSyncStatus('online');
      } catch (e) { showSyncStatus('error'); }
    }
    async function saveHlDayReg(m, y) {
      const key = m + '_' + y;
      showSyncStatus('saving');
      try {
        _localWriteHlDayReg = true;
        const data = window._hlDayReg[key] || {};
        if (Object.keys(data).length === 0) await fbDel('hlDayReg', key);
        else await setDoc(doc(db, 'hlDayReg', key), data);
        showSyncStatus('online');
      } catch (e) { showSyncStatus('error'); }
    }
    async function saveStaffList() {
      showSyncStatus('saving');
      try { await fbSet('config', 'staff', { list: window._staff }); showSyncStatus('online'); }
      catch (e) { showSyncStatus('error'); }
    }
    async function saveManualBadges() {
      showSyncStatus('saving');
      try {
        await fbSetFull('config', 'manualBadges', { map: window._manualBadges || {} });
        persistUiCache();
        showSyncStatus('online');
      } catch (e) { console.error(e); showSyncStatus('error'); }
    }
    async function saveAccountDoc(acc) {
      showSyncStatus('saving');
      try {
        _localWriteAccounts = true;
        await setDoc(doc(db, 'accounts', acc.id), acc);
        persistUiCache();
        showSyncStatus('online');
        return true;
      }
      catch (e) {
        _localWriteAccounts = false;
        showSyncStatus('error');
        console.error('Save account failed:', e);
        throw e;
      }
    }
    async function deleteAccountDoc(id) {
      showSyncStatus('saving');
      try { _localWriteAccounts = true; await fbDel('accounts', id); showSyncStatus('online'); }
      catch (e) { showSyncStatus('error'); }
    }
    async function saveHolidays() {
      showSyncStatus('saving');
      try { await fbSet('config', 'holidays', { list: window._holidays }); showSyncStatus('online'); }
      catch (e) { showSyncStatus('error'); }
    }
    async function saveIconMap() {
      showSyncStatus('saving');
      try {
        _localWriteIconMap = true;
        await fbSet('config', 'iconMap', { map: window._iconMap });
        showSyncStatus('online');
      } catch (e) { showSyncStatus('error'); }
    }
    window._saveIconMap = saveIconMap;

    window._saveAtt = saveAtt;
    window._saveAttMeta = saveAttMeta;
    window._saveAttDay = saveAttDay;
    window._saveHlReg = saveHlReg;
    window._saveHlDayReg = saveHlDayReg;
    window._saveManualBadges = saveManualBadges;
    window._saveStaffList = saveStaffList;
    window._saveAccountDoc = saveAccountDoc;
    window._deleteAccountDoc = deleteAccountDoc;
    window._saveHolidays = saveHolidays;
    async function writeLog(logObj) {
      try {
        await addDoc(collection(db, 'changelog'), { ...logObj, ts: Date.now() });
      } catch (e) { console.warn('Log error:', e); }
    }
    async function fetchLogs(limitN = 200) {
      try {
        const q = query(collection(db, 'changelog'), orderBy('ts', 'desc'), limit(limitN));
        const snap = await getDocs(q);
        return snap.docs.map(d => ({ id: d.id, ...d.data() }));
      } catch (e) { return []; }
    }
    async function deleteLogDoc(id) {
      await deleteDoc(doc(db, 'changelog', id));
    }
    async function saveSwapRequest(req) {
      await setDoc(doc(db, 'swapRequests', req.id), req);
    }
    async function updateSwapRequest(id, data) {
      await setDoc(doc(db, 'swapRequests', id), data, { merge: true });
    }
    async function fetchSwapRequests() {
      const snap = await getDocs(collection(db, 'swapRequests'));
      return snap.docs.map(d => ({ id: d.id, ...d.data() }));
    }
    async function deleteSwapRequest(id) {
      await deleteDoc(doc(db, 'swapRequests', id));
    }
    async function fetchBulletinPosts(limitN = 12) {
      const q = query(collection(db, 'bulletinPosts'), orderBy('createdAt', 'desc'), limit(limitN));
      const snap = await getDocs(q);
      return snap.docs.map(d => ({ id: d.id, ...d.data() }));
    }
    async function saveBulletinPost(post) {
      await setDoc(doc(db, 'bulletinPosts', post.id), post);
    }
    async function updateBulletinPost(id, data) {
      await setDoc(doc(db, 'bulletinPosts', id), data, { merge: true });
    }
    async function updateBulletinFields(id, data) {
      await updateDoc(doc(db, 'bulletinPosts', id), data);
    }
    async function deleteBulletinPost(id) {
      await deleteDoc(doc(db, 'bulletinPosts', id));
    }
    async function cleanupExpiredBulletinPosts() {
      const q = query(collection(db, 'bulletinPosts'), where('expiresAt', '<=', Date.now()), limit(30));
      const snap = await getDocs(q);
      await Promise.all(snap.docs.map(item => deleteDoc(item.ref)));
      return snap.size;
    }
    let _unsubBulletinFeed = null;
    let _unsubBulletinLatest = null;
    function listenBulletinPosts(onUpdate) {
      if (_unsubBulletinFeed) _unsubBulletinFeed();
      const q = query(collection(db, 'bulletinPosts'), orderBy('createdAt', 'desc'), limit(12));
      _unsubBulletinFeed = onSnapshot(q, snap => {
        onUpdate(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      }, error => console.warn('Bulletin realtime error:', error));
      return () => {
        if (_unsubBulletinFeed) _unsubBulletinFeed();
        _unsubBulletinFeed = null;
      };
    }
    function listenLatestBulletin(onUpdate) {
      if (_unsubBulletinLatest) _unsubBulletinLatest();
      const q = query(collection(db, 'bulletinPosts'), orderBy('createdAt', 'desc'), limit(1));
      _unsubBulletinLatest = onSnapshot(q, snap => {
        const item = snap.docs[0];
        if (item) onUpdate({ id: item.id, ...item.data() });
      }, error => console.warn('Latest bulletin listener error:', error));
      return () => {
        if (_unsubBulletinLatest) _unsubBulletinLatest();
        _unsubBulletinLatest = null;
      };
    }
    async function claimOpenSwapRequest(id, staffName, userName) {
      const requestRef = doc(db, 'swapRequests', id);
      try {
        return await runTransaction(db, async transaction => {
          const snap = await transaction.get(requestRef);
          if (!snap.exists()) return { ok: false, reason: 'missing' };
          const request = { id: snap.id, ...snap.data() };
          if (request.status !== 'pending' || (!request.isOpen && request.targetStaff)) {
            return { ok: false, reason: 'claimed' };
          }
          const claimed = {
            targetStaff: staffName, isOpen: false, claimedBy: staffName,
            claimedByUser: userName || '', claimedAt: Date.now(), updatedAt: Date.now()
          };
          transaction.update(requestRef, claimed);
          return { ok: true, request: { ...request, ...claimed } };
        }, { maxAttempts: 1 });
      } catch (error) {
        // Gói miễn phí có thể hết quota đọc (429). Dùng dữ liệu realtime đang có
        // để tránh transaction tự retry liên tục và làm nút Nhận ca bị treo.
        const code = String(error?.code || error?.message || '');
        if (!/resource-exhausted|quota|429/i.test(code)) throw error;
        const localRequest = (window._swapRequests || []).find(r => r.id === id);
        if (!localRequest || localRequest.status !== 'pending' ||
          (!localRequest.isOpen && localRequest.targetStaff)) {
          return { ok: false, reason: 'claimed' };
        }
        const claimed = {
          targetStaff: staffName, isOpen: false, claimedBy: staffName,
          claimedByUser: userName || '', claimedAt: Date.now(), updatedAt: Date.now()
        };
        await setDoc(requestRef, claimed, { merge: true });
        return { ok: true, fallback: true, request: { ...localRequest, ...claimed } };
      }
    }

    // Trạng thái online tối giản: không lưu hoặc phát vị trí con trỏ.
    let _unsubPresence = null;
    async function setPresence(userId, data) {
      if (!userId) return;
      const { cursor, ...onlineData } = data || {};
      await setDoc(doc(db, 'presence', userId), onlineData);
    }
    async function removePresence(userId) {
      if (!userId) return;
      await deleteDoc(doc(db, 'presence', userId));
    }
    function listenPresence(onUpdate) {
      if (_unsubPresence) _unsubPresence();
      _unsubPresence = onSnapshot(collection(db, 'presence'), snap => {
        if (onUpdate) onUpdate(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      }, err => {
        console.warn('Presence listener error:', err);
        if (onUpdate) onUpdate([]);
      });
      return () => { if (_unsubPresence) { _unsubPresence(); _unsubPresence = null; } };
    }

    window._saveSwapRequest = saveSwapRequest;
    window._updateSwapRequest = updateSwapRequest;
    window._fetchSwapRequests = fetchSwapRequests;
    window._deleteSwapRequest = deleteSwapRequest;
    window._claimOpenSwapRequest = claimOpenSwapRequest;
    window._fetchBulletinPosts = fetchBulletinPosts;
    window._saveBulletinPost = saveBulletinPost;
    window._updateBulletinPost = updateBulletinPost;
    window._updateBulletinFields = updateBulletinFields;
    window._deleteBulletinPost = deleteBulletinPost;
    window._cleanupExpiredBulletinPosts = cleanupExpiredBulletinPosts;
    window._listenBulletinPosts = listenBulletinPosts;
    window._listenLatestBulletin = listenLatestBulletin;
    window._setPresence = setPresence;
    window._removePresence = removePresence;
    window._listenPresence = listenPresence;
    window._writeLog = writeLog;
    window._fetchLogs = fetchLogs;
    window._deleteLogDoc = deleteLogDoc;
    window._startRealtimeListeners = startRealtimeListeners;
    window.showSyncStatus = (state) => {
      const el = document.getElementById('syncStatus');
      const lbl = document.getElementById('syncLabel');
      if (!el || !lbl) return;
      el.className = 'show ' + state;
      const msgs = { checking: 'Kiểm tra...', saving: 'Đang lưu...', online: 'Đã đồng bộ', error: 'Lỗi kết nối!' };
      lbl.textContent = msgs[state] || '';
    };
    window._bootstrapIfNeeded = bootstrapIfNeeded;
    window._loadAllFromFirebase = loadAllFromFirebase;

    window.addEventListener('DOMContentLoaded', async () => {
      const hasCache = hydrateUiCache();
      let appShown = false;
      const showAppOnce = () => {
        if (appShown) return;
        appShown = true;
        window._firebaseReady = true;
        if (window._onFirebaseReady) window._onFirebaseReady();
      };

      // Có cache thì mở màn hình đăng nhập ngay, không để Firebase chậm làm kẹt ở loading.
      if (hasCache && window._accounts?.length) showAppOnce();

      try {
        const timeout = new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Firebase startup timeout')), 12000)
        );
        const onlineLoad = (async () => {
          await bootstrapIfNeeded();
          return loadAllFromFirebase();
        })();
        const ok = await Promise.race([onlineLoad, timeout]);
        if (ok) showAppOnce();
        else if (!appShown) showAppOnce();
      } catch (e) {
        console.error('Startup error:', e);
        if (!appShown) showAppOnce();
        setTimeout(() => {
          if (typeof showToast === 'function') showToast(
            hasCache ? 'Firebase đang chậm — tạm dùng dữ liệu đã lưu trên máy.' : 'Không thể kết nối Firebase. Hãy kiểm tra mạng rồi tải lại trang.',
            'warn', 6500
          );
        }, 700);
      }
    });
