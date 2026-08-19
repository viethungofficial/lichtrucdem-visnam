    const APP_LAST_TAB_KEY = '_lichtruc_last_tab_v1_';
    let appNotifications = [];
    let latestBulletinStop = null;
    let bulletinRealtimeStop = null;
    let incomingTransferStop = null;
    let incomingTransferConnectTimer = null;

    function notificationStorageKey() { return `_lichtruc_notifications_${currentUser?.id || 'guest'}`; }
    function loadAppNotifications() {
      try { appNotifications = JSON.parse(localStorage.getItem(notificationStorageKey()) || '[]'); }
      catch (e) { appNotifications = []; }
      appNotifications = appNotifications.filter(item => Date.now() - (item.createdAt || 0) < 7 * 24 * 60 * 60 * 1000).slice(0, 50);
    }
    function saveAppNotifications() {
      localStorage.setItem(notificationStorageKey(), JSON.stringify(appNotifications.slice(0, 50)));
    }
    function addAppNotification(item) {
      if (!currentUser?.id || !item?.id || appNotifications.some(old => old.id === item.id)) return;
      appNotifications.unshift({ ...item, createdAt: item.createdAt || Date.now(), read: false });
      appNotifications = appNotifications.slice(0, 50); saveAppNotifications(); renderNotificationUI();
      if (typeof showToast === 'function') showToast(`🔔 ${item.title}`, 'info', 4500);
    }
    function notificationIcon(type) {
      return ({ bulletin: '📣', swap: '🔄', request: '🙋', handover: '📤', shift: '🗓️', coin: '🪙' }[type] || '🔔');
    }
    function renderNotificationUI() {
      const unread = appNotifications.filter(item => !item.read).length;
      const badge = document.getElementById('notificationBadge');
      const summary = document.getElementById('notificationSummary');
      if (badge) { badge.textContent = unread > 99 ? '99+' : unread; badge.style.display = unread ? 'block' : 'none'; }
      if (summary) summary.textContent = unread ? `${unread} thông báo chưa đọc` : 'Không có thông báo mới';
      const list = document.getElementById('notificationList');
      if (list) list.innerHTML = appNotifications.length ? appNotifications.map(item => `
    <div class="notification-item ${item.read ? '' : 'unread'}" onclick="openAppNotification('${btEsc(item.id)}')">
      <div class="notification-icon">${notificationIcon(item.type)}</div>
      <div class="notification-copy"><div class="notification-title">${btEsc(item.title)}</div>
      <div class="notification-message">${btEsc(item.message)}</div>
      <div class="notification-time">${btFmtTime(item.createdAt)}</div></div>
    </div>`).join('') : '<div class="notification-empty">🔕 Chưa có thông báo nào</div>';
      updateNotificationFavicon(unread);
    }
    function updateNotificationFavicon(unread) {
      const links = document.querySelectorAll('link[rel="icon"]');
      if (!unread) { links.forEach(link => link.href = 'assets/favicon-visnam-round.png'); return; }
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas'); canvas.width = 64; canvas.height = 64;
        const ctx = canvas.getContext('2d'); ctx.drawImage(img, 0, 0, 64, 64);
        ctx.fillStyle = '#dc2626'; ctx.beginPath(); ctx.arc(52, 12, 11, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke();
        links.forEach(link => link.href = canvas.toDataURL('image/png'));
      };
      img.src = 'assets/favicon-visnam-round.png';
    }
    function toggleNotificationDrawer(event) {
      event?.stopPropagation();
      document.getElementById('notificationDrawer')?.classList.toggle('open');
    }
    function markAllNotificationsRead() {
      appNotifications.forEach(item => item.read = true); saveAppNotifications(); renderNotificationUI();
    }
    function openAppNotification(id) {
      const item = appNotifications.find(n => n.id === id); if (!item) return;
      item.read = true; saveAppNotifications(); renderNotificationUI();
      document.getElementById('notificationDrawer')?.classList.remove('open');
      if (item.tab) {
        const btn = Array.from(document.querySelectorAll('.tab')).find(button =>
          (button.getAttribute('onclick') || '').includes(`'${item.tab}'`));
        if (btn) switchTab(item.tab, btn);
      }
    }
    function initAppNotifications() {
      loadAppNotifications(); renderNotificationUI();
      if (!document.body.dataset.notificationBound) {
        document.body.dataset.notificationBound = '1';
        document.addEventListener('click', event => {
          const drawer = document.getElementById('notificationDrawer');
          if (drawer?.classList.contains('open') && !event.target.closest('#notificationDrawer') && !event.target.closest('#notificationBell')) {
            drawer.classList.remove('open');
          }
        });
      }
      latestBulletinStop?.();
      let firstSnapshot = true;
      const latestKey = `_lichtruc_latest_bulletin_${currentUser.id}`;
      latestBulletinStop = window._listenLatestBulletin?.(post => {
        const lastId = localStorage.getItem(latestKey);
        localStorage.setItem(latestKey, post.id);
        if (firstSnapshot) firstSnapshot = false;
        if (post.id !== lastId) {
          addAppNotification({
            id: `bulletin:${post.id}`, type: 'bulletin', title: 'Có bài viết mới',
            message: `${post.authorName || 'Một KTV'}: ${(post.content || 'Đã chia sẻ một đường dẫn').slice(0, 100)}`,
            createdAt: post.createdAt, tab: 'tBulletin'
          });
        }
      });
      startIncomingTransferNotifications();
    }
    function startIncomingTransferNotifications(attempt = 0) {
      incomingTransferStop?.(); incomingTransferStop = null;
      clearTimeout(incomingTransferConnectTimer); incomingTransferConnectTimer = null;
      if (!currentUser?.id) return;
      if (!window.GameDB?.listenIncomingTransfers) {
        if (attempt < 20)
          incomingTransferConnectTimer = setTimeout(() => startIncomingTransferNotifications(attempt + 1), 250);
        return;
      }
      const cursorKey = `_lichtruc_coin_transfer_cursor_${currentUser.id}`;
      let cursor = Number(localStorage.getItem(cursorKey) || 0);
      let firstSnapshot = true;
      incomingTransferStop = window.GameDB.listenIncomingTransfers(currentUser.id, (items, error) => {
        if (error) { console.warn('incoming transfer notifications:', error); return; }
        const sorted = (items || []).slice().sort((a, b) => Number(a.createdAt || 0) - Number(b.createdAt || 0));
        if (firstSnapshot && !cursor) {
          const recent = sorted.filter(item => Date.now() - Number(item.createdAt || 0) <= 24 * 60 * 60 * 1000);
          cursor = recent.length ? Number(recent[recent.length - 1].createdAt || 0) - 1 : Date.now();
        }
        firstSnapshot = false;
        sorted.filter(item => Number(item.createdAt || 0) > cursor).forEach(item => {
          addAppNotification({
            id: `coin:${item.id}`,
            type: 'coin',
            title: `Bạn nhận được ${Number(item.amount || 0).toLocaleString('vi-VN')} VisCoin`,
            message: `${item.senderName || 'Một KTV'} vừa chuyển coin cho bạn.`,
            createdAt: Number(item.createdAt || Date.now()),
            tab: 'tGames'
          });
          window.showIncomingCoinPopup?.(item);
        });
        const newest = sorted.reduce((max, item) => Math.max(max, Number(item.createdAt || 0)), cursor);
        cursor = Math.max(cursor, newest);
        localStorage.setItem(cursorKey, String(cursor));
      });
    }
    function cleanupAppNotifications() {
      latestBulletinStop?.(); latestBulletinStop = null;
      incomingTransferStop?.(); incomingTransferStop = null;
      clearTimeout(incomingTransferConnectTimer); incomingTransferConnectTimer = null;
      stopBulletinRealtime();
      document.getElementById('notificationDrawer')?.classList.remove('open');
    }
    function onAppTabChange(id) {
      localStorage.setItem(APP_LAST_TAB_KEY + (currentUser?.id || 'guest'), id);
      if (id !== 'tBulletin') stopBulletinRealtime();
      if (id !== 'tGames' && typeof closeGamesTab === 'function') closeGamesTab();
    }
    function restoreSavedTab() {
      const id = localStorage.getItem(APP_LAST_TAB_KEY + (currentUser?.id || 'guest'));
      const allowed = ['t0', 't1', 't2', 't3', 't4', 't5', 't6', 'tSwap', 'tCheckin', 'tBulletin', 'tGames'];
      if (!id || !allowed.includes(id) ||
        (id === 't1' && !canViewMatrix()) ||
        (id === 't3' && !canViewStaffManagement()) ||
        (id === 't4' && !canManageAccounts()) ||
        (id === 't5' && !canViewHolidayManagement()) ||
        (id === 't6' && !hasPerm('log.view')) ||
        (id === 'tSwap' && !hasAnyPerm('swap.own', 'swap.manage')) ||
        (id === 'tCheckin' && !hasAnyPerm('hrm.checkin_own', 'hrm.manage_others'))) return;
      const btn = Array.from(document.querySelectorAll('.tab')).find(button =>
        (button.getAttribute('onclick') || '').includes(`'${id}'`));
      if (btn) switchTab(id, btn);
    }
    function processSwapNotifications(requests) {
      if (!currentUser?.id) return;
      const link = myStaffLink(); if (!link) return;
      const now = Date.now();
      (requests || []).forEach(req => {
        const responder = req.responderStaff || req.targetStaff;
        if (req.status === 'pending' && now - (req.createdAt || 0) < 2 * 24 * 60 * 60 * 1000) {
          if (req.isOpen && req.fromStaff !== link) {
            addAppNotification({
              id: `swap-open:${req.id}`, type: 'handover', title: 'Có ca đang được nhường',
              message: `${req.fromStaff} đang nhường ${req.myShiftLabel || req.myDate}. Ai nhận trước được.`, createdAt: req.createdAt, tab: 'tSwap'
            });
          } else if (responder === link) {
            const requesting = req.requestType === 'request_shift';
            addAppNotification({
              id: `swap-pending:${req.id}`, type: requesting ? 'request' : 'swap',
              title: requesting ? 'Có người xin ca của bạn' : 'Có yêu cầu đổi ca',
              message: requesting ? `${req.requestedByStaff} muốn nhận ${req.myShiftLabel || req.myDate}` :
                `${req.fromStaff} gửi yêu cầu đổi/nhường ca cho bạn`, createdAt: req.createdAt, tab: 'tSwap'
            });
          }
        }
        if (['accepted', 'rejected'].includes(req.status) && now - (req.updatedAt || 0) < 24 * 60 * 60 * 1000 &&
          (req.fromStaff === link || req.requestedByStaff === link)) {
          addAppNotification({
            id: `swap-result:${req.id}:${req.status}`, type: 'swap',
            title: req.status === 'accepted' ? 'Yêu cầu ca đã được đồng ý' : 'Yêu cầu ca bị từ chối',
            message: `${req.myShiftLabel || req.myDate}`, createdAt: req.updatedAt, tab: 'tSwap'
          });
        }
      });
    }
    function addUpcomingShiftNotifications() {
      const link = myStaffLink(); if (!link || typeof getShiftsOfPerson !== 'function') return;
      const now = new Date(), today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const periods = [[now.getMonth() + 1, now.getFullYear()]];
      const next = new Date(now.getFullYear(), now.getMonth() + 1, 1);
      periods.push([next.getMonth() + 1, next.getFullYear()]);
      periods.flatMap(([m, y]) => getShiftsOfPerson(link, m, y)).forEach(shift => {
        const date = new Date(`${shift.date}T00:00:00`);
        const diff = Math.round((date - today) / (24 * 60 * 60 * 1000));
        if (diff < 0 || diff > 2) return;
        const when = diff === 0 ? 'hôm nay' : diff === 1 ? 'ngày mai' : 'sau 2 ngày';
        addAppNotification({
          id: `shift:${currentUser.id}:${shift.date}:${shift.type}`, type: 'shift',
          title: `Bạn có lịch trực ${when}`, message: shift.label, createdAt: Date.now(), tab: 't1'
        });
      });
    }

    let bulletinPosts = [];
    let bulletinLoaded = false;
    let bulletinLoading = false;
    let bulletinObserver = null;
    const BULLETIN_REACTIONS = ['👍', '❤️', '😊', '😂', '🤣', '😮', '😢', '😭', '😡', '🎉'];

    function btEsc(v) { return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
    function btUserKey() { return String(currentUser?.id || '').replace(/[~*/[\].]/g, '_'); }
    function btValidUrl(value) {
      try { const u = new URL(value); return /^https?:$/.test(u.protocol) ? u : null; } catch (e) { return null; }
    }
    function btYoutubeId(url) {
      if (!url) return '';
      const host = url.hostname.replace(/^www\./, '');
      if (host === 'youtu.be') return url.pathname.slice(1).split('/')[0];
      if (host.endsWith('youtube.com')) {
        if (url.pathname === '/watch') return url.searchParams.get('v') || '';
        const match = url.pathname.match(/^\/(?:shorts|embed)\/([^/?]+)/); return match?.[1] || '';
      }
      return '';
    }
    function btIsImageUrl(url) {
      return /\.(?:png|jpe?g|webp|gif|avif)(?:$|[?#])/i.test(url.pathname + url.search);
    }
    function btIsVideoUrl(url) {
      return /\.(?:mp4|webm|mov|m4v|avi)(?:$|[?#])/i.test(url.pathname + url.search);
    }
    function btFmtTime(ts) {
      const d = new Date(ts || Date.now());
      return d.toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    }
    function btAvatar(post) {
      const acc = (window._accounts || []).find(a => a.id === post.authorId);
      if (acc?.avatar) return `<img src="${btEsc(acc.avatar)}" alt="">`;
      return btEsc((post.authorName || '?').trim().charAt(0).toUpperCase());
    }
    function btCommentAvatar(comment) {
      const acc = (window._accounts || []).find(a => a.id === comment.authorId);
      if (acc?.avatar) return `<img src="${btEsc(acc.avatar)}" alt="">`;
      return btEsc((comment.authorName || '?').trim().charAt(0).toUpperCase());
    }
    function btMediaHtml(rawUrl) {
      const url = btValidUrl(rawUrl); if (!url) return '';
      const safe = btEsc(url.href);
      const yt = btYoutubeId(url);
      // YouTube và file video rõ ràng chỉ hiện thẻ mở ngoài.
      if (yt || btIsVideoUrl(url)) {
        const thumb = yt ? `https://i.ytimg.com/vi/${encodeURIComponent(yt)}/hqdefault.jpg` : '';
        return `<a class="bulletin-media bulletin-video-link" href="${safe}" target="_blank" rel="noopener noreferrer">
    ${thumb ? `<img class="bulletin-video-thumb" src="${thumb}" loading="lazy" alt="Video">` :
            `<div class="bulletin-video-thumb" style="display:grid;place-items:center;color:#fff;font-size:30px">▶</div>`}
    <div><div class="bulletin-video-play">▶ Mở video / đường dẫn</div>
    <div class="bulletin-video-url">${btEsc(url.hostname)}</div></div></a>`;
      }
      // Link ảnh thường không có đuôi file (Bing, Google Photos, CDN...).
      // Thử hiển thị ảnh trước; nếu máy chủ không cho nhúng thì mới hiện nút mở link.
      return `<div class="bulletin-media">
    <img src="${safe}" loading="lazy" decoding="async" alt="Ảnh đính kèm" class="bulletin-media-img"
      onclick="openBulletinLightbox('${safe}')"
      onerror="this.style.display='none';this.nextElementSibling.style.display='flex'">
    <a class="bulletin-video-link" href="${safe}" target="_blank" rel="noopener noreferrer" style="display:none">
      <div class="bulletin-video-thumb" style="display:grid;place-items:center;color:#fff;font-size:28px">🔗</div>
      <div><div class="bulletin-video-play">Mở ảnh / đường dẫn</div>
      <div class="bulletin-video-url">${btEsc(url.hostname)}</div></div>
    </a>
  </div>`;
    }
    function previewBulletinMedia() {
      const el = document.getElementById('bulletinMediaPreview');
      const raw = document.getElementById('bulletinMediaUrl')?.value.trim() || '';
      if (!el) return;
      if (!raw) { el.innerHTML = ''; return; }
      el.innerHTML = btValidUrl(raw) ? btMediaHtml(raw) : '<span style="font-size:11px;color:var(--red);font-weight:700">Link chưa hợp lệ</span>';
    }
    function btAutoResizeCompose() {
      const textarea = document.getElementById('bulletinContent'); if (!textarea) return;
      textarea.style.height = 'auto';
      const next = Math.max(120, Math.min(textarea.scrollHeight, 460));
      textarea.style.height = next + 'px';
      textarea.style.overflowY = textarea.scrollHeight > 460 ? 'auto' : 'hidden';
    }
    function openBulletinTab() {
      const official = document.getElementById('bulletinOfficialWrap');
      const keep = document.getElementById('bulletinKeepWrap');
      if (official) official.style.display = hasPerm('bulletin.official') ? 'flex' : 'none';
      if (keep) keep.style.display = hasPerm('bulletin.official') ? 'flex' : 'none';
      const media = document.getElementById('bulletinMediaUrl');
      if (media && !media.dataset.bound) {
        media.dataset.bound = '1'; media.addEventListener('input', () => { clearTimeout(media._timer); media._timer = setTimeout(previewBulletinMedia, 350); });
      }
      const content = document.getElementById('bulletinContent');
      if (content && !content.dataset.autoResize) {
        content.dataset.autoResize = '1';
        content.addEventListener('input', btAutoResizeCompose);
        btAutoResizeCompose();
      }
      startBulletinRealtime();
    }
    async function startBulletinRealtime(force = false) {
      if (bulletinRealtimeStop && !force) return;
      stopBulletinRealtime();
      const feed = document.getElementById('bulletinFeed');
      if (feed && !bulletinLoaded) feed.innerHTML = '<div class="bulletin-empty">Đang tải bảng tin…</div>';
      if (window._cleanupExpiredBulletinPosts) await window._cleanupExpiredBulletinPosts().catch(() => 0);
      if (!window._listenBulletinPosts) { loadBulletinPosts(force); return; }
      bulletinRealtimeStop = window._listenBulletinPosts(posts => {
        const now = Date.now(), sevenDays = 7 * 24 * 60 * 60 * 1000;
        bulletinPosts = posts.filter(post => post.keepForever || (post.expiresAt || (post.createdAt + sevenDays)) > now);
        bulletinLoaded = true; renderBulletinPosts();
      });
    }
    function stopBulletinRealtime() {
      if (bulletinRealtimeStop) bulletinRealtimeStop();
      bulletinRealtimeStop = null;
    }
    async function loadBulletinPosts(force = false) {
      if (window._listenBulletinPosts) {
        await startBulletinRealtime(true);
        return;
      }
      if (bulletinLoading || (!force && bulletinLoaded)) return;
      bulletinLoading = true;
      const feed = document.getElementById('bulletinFeed');
      if (feed) feed.innerHTML = '<div class="bulletin-empty">Đang tải bảng tin…</div>';
      try {
        if (window._cleanupExpiredBulletinPosts) {
          await window._cleanupExpiredBulletinPosts().catch(() => 0);
        }
        const loaded = await window._fetchBulletinPosts(12);
        const now = Date.now(), sevenDays = 7 * 24 * 60 * 60 * 1000;
        const expired = loaded.filter(post => !post.keepForever && (post.expiresAt || (post.createdAt + sevenDays)) <= now);
        if (expired.length) await Promise.allSettled(expired.map(post => window._deleteBulletinPost(post.id)));
        bulletinPosts = loaded.filter(post => !expired.some(old => old.id === post.id));
        bulletinLoaded = true; renderBulletinPosts();
      } catch (e) {
        console.error('Bulletin load failed', e);
        if (feed) feed.innerHTML = '<div class="bulletin-empty">⚠️ Chưa tải được bảng tin. Hãy thử lại sau.</div>';
      } finally { bulletinLoading = false; }
    }
    async function createBulletinPost() {
      if (!hasPerm('bulletin.post')) return;
      const content = document.getElementById('bulletinContent').value.trim();
      const mediaRaw = document.getElementById('bulletinMediaUrl').value.trim();
      const mediaUrl = mediaRaw ? (btValidUrl(mediaRaw)?.href || '') : '';
      if (!content && !mediaUrl) { await dlgAlert('Hãy nhập nội dung hoặc đính kèm một đường dẫn!', { icon: '⚠️', iconCls: 'ic-warn' }); return; }
      if (mediaRaw && !mediaUrl) { await dlgAlert('Đường dẫn ảnh/video chưa hợp lệ!', { icon: '🔗', iconCls: 'ic-warn' }); return; }
      const btn = document.getElementById('bulletinPostBtn'); btn.disabled = true; btn.textContent = 'Đang đăng…';
      const now = Date.now();
      const keepForever = hasPerm('bulletin.official') && document.getElementById('bulletinKeep').checked;
      const post = {
        id: 'post_' + now + '_' + Math.random().toString(36).slice(2, 7), content, mediaUrl,
        authorId: currentUser.id, authorName: currentUser.name || myStaffLink() || currentUser.username,
        authorStaff: myStaffLink() || '', official: hasPerm('bulletin.official') && document.getElementById('bulletinOfficial').checked,
        keepForever, expiresAt: keepForever ? null : now + 7 * 24 * 60 * 60 * 1000,
        createdAt: now, updatedAt: now, reactions: {}, comments: [], readBy: { [btUserKey()]: now }
      };
      try {
        await window._saveBulletinPost(post);
        addAppNotification({
          id: `bulletin:${post.id}`, type: 'bulletin', title: 'Đã đăng bài viết mới',
          message: `${post.authorName}: ${(post.content || 'Đã chia sẻ một đường dẫn').slice(0, 100)}`,
          createdAt: post.createdAt, tab: 'tBulletin'
        });
        bulletinPosts.unshift(post); bulletinPosts = bulletinPosts.slice(0, 12);
        document.getElementById('bulletinContent').value = '';
        document.getElementById('bulletinMediaUrl').value = '';
        document.getElementById('bulletinOfficial').checked = false;
        document.getElementById('bulletinKeep').checked = false;
        btAutoResizeCompose(); previewBulletinMedia(); renderBulletinPosts(); checkAndNotifyMentions(content || '', 'bài viết');
        showToast('Đã đăng bài lên bảng tin 📣', 'success');
      } catch (e) { await dlgAlert(`Không thể đăng bài: ${btEsc(e.message)}`, { icon: '❌', iconCls: 'ic-danger' }); }
      finally { btn.disabled = false; btn.textContent = 'Đăng bài'; }
    }
    function btReactionSummary(post, emoji) {
      const values = Object.values(post.reactions || {});
      return values.filter(v => v === emoji).length;
    }
    function btReactionDetails(post) {
      const reactions = post.reactions || {};
      const accounts = window._accounts || [];
      const rows = BULLETIN_REACTIONS.map(emoji => {
        const names = Object.entries(reactions).filter(([, value]) => value === emoji).map(([key]) => {
          const account = accounts.find(item => String(item.id).replace(/[~*/[\].]/g, '_') === key);
          return account?.staffLink || account?.name || 'KTV';
        });
        return names.length ? `<div class="bulletin-reaction-line"><strong>${emoji}</strong> ${names.map(btEsc).join(', ')}</div>` : '';
      }).filter(Boolean);
      return rows.length ? `<div class="bulletin-reaction-details">${rows.join('')}</div>` : '';
    }
    window._btReplyState = window._btReplyState || {};
    window._btEditingComments = window._btEditingComments || {};
    window._btCommentFilter = window._btCommentFilter || {};
    window._btActiveReplyForm = window._btActiveReplyForm || {};
    window._btCommentReactPopover = window._btCommentReactPopover || null;
    window.BULLETIN_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🔥', '👏', '🎉', '🙏', '💡', '🚀', '⭐', '✅', '💯', '📌', '🎯', '😍', '🤣', '😁', '😎', '🤝', '💪'];
    window.BULLETIN_COMMENT_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🔥'];

    function setBulletinCommentSort(postId, sortOrder) {
      window._btCommentFilter[postId] = window._btCommentFilter[postId] || {};
      window._btCommentFilter[postId].sort = sortOrder;
      renderBulletinPosts();
    }
    function toggleBulletinCommentsExpand(postId) {
      window._btCommentFilter[postId] = window._btCommentFilter[postId] || {};
      window._btCommentFilter[postId].expanded = !window._btCommentFilter[postId].expanded;
      renderBulletinPosts();
    }

    function replyBulletinCommentInline(postId, parentCommentId, authorName) {
      window._btActiveReplyForm[postId] = parentCommentId;
      window._btReplyState[postId] = { commentId: parentCommentId, authorName };
      renderBulletinPosts();
      setTimeout(() => {
        const input = document.getElementById('btInlineReply_' + postId + '_' + parentCommentId);
        if (input) {
          input.value = '@' + authorName + ' ';
          input.focus();
          input.setSelectionRange(input.value.length, input.value.length);
        }
      }, 50);
    }
    function cancelBulletinCommentInlineReply(postId) {
      delete window._btActiveReplyForm[postId];
      delete window._btReplyState[postId];
      renderBulletinPosts();
    }
    async function addBulletinInlineReply(postId, parentCommentId) {
      const post = bulletinPosts.find(p => p.id === postId);
      const input = document.getElementById('btInlineReply_' + postId + '_' + parentCommentId);
      const text = input?.value.trim();
      if (!post || !text) return;
      const comments = post.comments || [];
      comments.push({
        id: 'c_' + Date.now(),
        parentId: parentCommentId,
        authorId: currentUser.id,
        authorName: currentUser.name || myStaffLink(),
        text,
        reactions: {},
        createdAt: Date.now()
      });
      delete window._btActiveReplyForm[postId];
      delete window._btReplyState[postId];
      post.comments = comments;
      renderBulletinPosts();
      try {
        await window._updateBulletinPost(postId, { comments, updatedAt: Date.now() });
      } catch (e) {
        showToast('Chưa lưu được câu trả lời', 'warn');
      }
    }

    function toggleCommentReactPopover(commentId, event) {
      if (event) { event.preventDefault(); event.stopPropagation(); }
      if (window._btCommentReactPopover === commentId) window._btCommentReactPopover = null;
      else window._btCommentReactPopover = commentId;
      renderBulletinPosts();
    }

    function btCommentReactionDetails(reactions) {
      if (!reactions || !Object.keys(reactions).length) return 'Chưa có ai thả cảm xúc';
      const accounts = window._accounts || [];
      const rxList = window.BULLETIN_COMMENT_REACTIONS || ['👍', '❤️', '😂', '😮', '😢', '🔥'];
      const rows = rxList.map(emoji => {
        const names = Object.entries(reactions).filter(([, val]) => val === emoji).map(([key]) => {
          const acc = accounts.find(a => String(a.id).replace(/[~*/[\].]/g, '_') === key || a.id === key);
          return acc?.staffLink || acc?.name || 'KTV';
        });
        return names.length ? `<div style="margin-bottom:6px"><strong>${emoji} (${names.length}):</strong> ${names.map(btEsc).join(', ')}</div>` : '';
      }).filter(Boolean);

      return rows.length ? rows.join('') : 'Chưa có ai thả cảm xúc';
    }


    function showPostReactorsModal(postId, event) {
      event?.preventDefault();
      event?.stopPropagation();
      const post = (window.bulletinPosts || []).find(p => p.id === postId);
      if (!post) return;
      const reactions = post.reactions || {};
      const accounts = window._accounts || [];
      const rxList = window.BULLETIN_REACTIONS || ['👍', '❤️', '😂', '😮', '😢', '🔥'];
      const rows = rxList.map(emoji => {
        const names = Object.entries(reactions).filter(([, val]) => val === emoji).map(([key]) => {
          const acc = accounts.find(a => String(a.id).replace(/[~*/[\].]/g, '_') === key || a.id === key);
          return acc?.staffLink || acc?.name || 'KTV';
        });
        return names.length ? `<div style="margin-bottom:6px"><strong>${emoji} (${names.length}):</strong> ${names.map(btEsc).join(', ')}</div>` : '';
      }).filter(Boolean);

      const html = rows.length ? rows.join('') : 'Chưa có ai thả cảm xúc';
      dlgAlert(`<div style="text-align:left;line-height:1.8;font-size:13px">${html}</div>`, {
        title: 'Danh sách cảm xúc bài viết',
        icon: '❤️',
        iconCls: 'ic-info'
      });
    }

    function toggleFbFlyout(postId, event) {
      event?.preventDefault();
      event?.stopPropagation();
      const flyout = document.getElementById('fbFlyout_' + postId);
      if (!flyout) return;
      const isOpen = flyout.style.display !== 'none';
      document.querySelectorAll('.fb-react-flyout').forEach(el => el.style.display = 'none');
      flyout.style.display = isOpen ? 'none' : 'flex';
    }

    document.addEventListener('click', e => {
      if (!e.target.closest('.fb-react-wrapper')) {
        document.querySelectorAll('.fb-react-flyout').forEach(el => el.style.display = 'none');
      }
    });

    function showCommentReactorsModal(postId, commentId, event) {
      if (event) { event.preventDefault(); event.stopPropagation(); }
      const post = (window.bulletinPosts || []).find(p => p.id === postId);
      if (!post) return;

      const findC = list => {
        for (const c of list || []) {
          if (c.id === commentId) return c;
          if (c.replies?.length) {
            const found = findC(c.replies);
            if (found) return found;
          }
        }
        return null;
      };

      const comment = findC(post.comments);
      if (!comment || !comment.reactions || !Object.keys(comment.reactions).length) {
        dlgAlert('Chưa có ai thả cảm xúc cho bình luận này.', { title: 'Cảm xúc bình luận', icon: '💬', iconCls: 'ic-info' });
        return;
      }

      const accounts = window._accounts || [];
      const rxList = window.BULLETIN_COMMENT_REACTIONS || ['👍', '❤️', '😂', '😮', '😢', '🔥'];
      const rows = rxList.map(emoji => {
        const names = Object.entries(comment.reactions).filter(([, val]) => val === emoji).map(([key]) => {
          const acc = accounts.find(a => String(a.id).replace(/[~*/[].]/g, '_') === key || a.id === key);
          return acc?.staffLink || acc?.name || key;
        });
        return names.length ? `<div style="margin-bottom:6px"><strong>${emoji} (${names.length}):</strong> ${names.map(btEsc).join(', ')}</div>` : '';
      }).filter(Boolean);

      const html = rows.length ? rows.join('') : 'Chưa có ai thả cảm xúc';
      dlgAlert(`<div style="text-align:left;line-height:1.8;font-size:13px">${html}</div>`, {
        title: 'Danh sách cảm xúc bình luận',
        icon: '❤️',
        iconCls: 'ic-info'
      });
    }

    async function reactBulletinComment(postId, commentId, emoji, event) {
      if (event) { event.preventDefault(); event.stopPropagation(); }
      window._btCommentReactPopover = null;
      const post = bulletinPosts.find(p => p.id === postId);
      const comment = post?.comments?.find(c => c.id === commentId);
      if (!post || !comment) return;
      const key = btUserKey();
      comment.reactions = comment.reactions || {};
      if (comment.reactions[key] === emoji) delete comment.reactions[key];
      else comment.reactions[key] = emoji;
      renderBulletinPosts();
      try {
        await window._updateBulletinPost(postId, { comments: post.comments, updatedAt: Date.now() });
      } catch (e) {
        showToast('Chưa lưu được cảm xúc', 'warn');
      }
    }
    window._btEditingComments = window._btEditingComments || {};
    window.BULLETIN_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🔥', '👏', '🎉', '🙏', '💡', '🚀', '⭐', '✅', '💯', '📌', '🎯', '😍', '🤣', '😁', '😎', '🤝', '💪'];

    function openBulletinLightbox(imgUrl) {
      const lb = document.getElementById('bulletinLightbox');
      const img = document.getElementById('bulletinLightboxImg');
      const dl = document.getElementById('bulletinLightboxDownload');
      if (!lb || !img) return;
      img.src = imgUrl; if (dl) dl.href = imgUrl;
      lb.style.display = 'flex';
      requestAnimationFrame(() => lb.classList.add('show'));
    }
    function closeBulletinLightbox(e) {
      if (e && e.target && e.target.id !== 'bulletinLightbox' && !e.target.classList.contains('bulletin-lightbox-close')) return;
      const lb = document.getElementById('bulletinLightbox'); if (!lb) return;
      lb.classList.remove('show');
      setTimeout(() => { lb.style.display = 'none'; }, 250);
    }
    document.addEventListener('keydown', e => { if (e.key === 'Escape') closeBulletinLightbox(); });

    function replyBulletinComment(postId, commentId, authorName) {
      window._btReplyState[postId] = { commentId, authorName };
      renderBulletinPosts();
      setTimeout(() => {
        const input = document.getElementById(`btComment_${postId}`);
        if (input) input.focus();
      }, 50);
    }
    function cancelReplyBulletinComment(postId) {
      delete window._btReplyState[postId];
      renderBulletinPosts();
    }

    function startEditBulletinCommentInline(commentId) {
      window._btEditingComments[commentId] = true;
      renderBulletinPosts();
      setTimeout(() => {
        const input = document.getElementById(`btEditInput_${commentId}`);
        if (input) {
          input.focus();
          input.setSelectionRange(input.value.length, input.value.length);
        }
      }, 50);
    }
    function cancelEditBulletinCommentInline(commentId) {
      delete window._btEditingComments[commentId];
      renderBulletinPosts();
    }
    async function saveEditBulletinCommentInline(postId, commentId) {
      const post = bulletinPosts.find(p => p.id === postId);
      const comment = post?.comments?.find(c => c.id === commentId);
      if (!post || !comment || comment.authorId !== currentUser.id) return;
      const editInput = document.getElementById(`btEditInput_${commentId}`);
      const clean = editInput?.value.trim().slice(0, 160) || '';
      if (!clean) { await dlgAlert('Bình luận không được để trống.', { icon: '⚠️', iconCls: 'ic-warn' }); return; }
      const oldText = comment.text;
      comment.text = clean; comment.editedAt = Date.now();
      delete window._btEditingComments[commentId];
      renderBulletinPosts();
      try {
        await window._updateBulletinPost(postId, { comments: post.comments, updatedAt: Date.now() });
        showToast('Đã sửa bình luận', 'success');
      } catch (e) {
        comment.text = oldText; renderBulletinPosts(); showToast('Chưa lưu được bình luận', 'warn');
      }
    }

    function toggleBulletinEmojiPicker(postId, event) {
      if (event) { event.preventDefault(); event.stopPropagation(); }
      const popover = document.getElementById(`btEmojiPicker_${postId}`);
      if (!popover) return;
      const isOpen = popover.style.display !== 'none';
      document.querySelectorAll('.bulletin-emoji-popover').forEach(p => p.style.display = 'none');
      if (!isOpen) popover.style.display = 'grid';
    }
    function insertBulletinEmoji(postId, emoji) {
      const input = document.getElementById(`btComment_${postId}`);
      if (!input) return;
      const start = input.selectionStart || input.value.length;
      const end = input.selectionEnd || input.value.length;
      const val = input.value;
      input.value = val.substring(0, start) + emoji + val.substring(end);
      const nextPos = start + emoji.length;
      input.focus();
      try { input.setSelectionRange(nextPos, nextPos); } catch (e) { }
      const popover = document.getElementById(`btEmojiPicker_${postId}`);
      if (popover) popover.style.display = 'none';
    }
    document.addEventListener('click', e => {
      if (!e.target.closest('.bulletin-emoji-popover') && !e.target.closest('.bulletin-emoji-btn')) {
        document.querySelectorAll('.bulletin-emoji-popover').forEach(p => p.style.display = 'none');
      }
    });

    function checkAndNotifyMentions(text, sourceTitle) {
      if (!text || !currentUser?.id) return;
      const staffList = Array.from(new Set([
        ...(window._staff || []),
        ...(window._accounts || []).map(a => a.staffLink || a.name).filter(Boolean)
      ]));
      staffList.forEach(name => {
        if (!name || (currentUser.name || myStaffLink()) === name) return;
        if (text.includes('@' + name)) {
          const acc = (window._accounts || []).find(a => (a.staffLink || a.name) === name);
          if (acc?.id && acc.id !== currentUser.id) {
            addAppNotification({
              id: 'tag_' + Date.now() + '_' + acc.id + '_' + Math.random().toString(36).slice(2, 5),
              type: 'bulletin',
              title: (currentUser.name || myStaffLink()) + ' đã nhắc đến bạn',
              message: 'Trong ' + (sourceTitle || 'bài viết') + ': "' + text.slice(0, 80) + '"',
              createdAt: Date.now(),
              tab: 'tBulletin'
            });
          }
        }
      });
    }

    let activeMentionInput = null;
    function initMentionAutocomplete() {
      const menu = document.getElementById('mentionMenu');
      if (!menu) return;

      document.addEventListener('input', e => {
        const el = e.target;
        if (!el || !['INPUT', 'TEXTAREA'].includes(el.tagName)) return;
        if (el.id !== 'bulletinContent' && !el.id.startsWith('btComment_') && !el.id.startsWith('btInlineReply_')) return;

        activeMentionInput = el;
        const val = el.value;
        const pos = el.selectionStart || 0;
        const leftText = val.slice(0, pos);
        const match = leftText.match(/@([A-ZÀÁẢÃẠĂẮẰẲẴẶÂẤẦẨẪẬĐÈÉẺẼẸÊẾỀỂỄỆÌÍỈĨỊÒÓỎÕỌÔỐỒỔỖỘƠỚỜỞỠỢÙÚỦŨỤƯỨỪỬỮỰỲÝỶỸỴa-zàáảãạăắằẳẵặâấầẩẫậđèéẻẽẹêếềểễệìíỉĩịòóỏõọôốồổỗộơớờởỡợ0-9_]*)$/);

        if (match) {
          const query = match[1].toLowerCase();
          const staffList = Array.from(new Set([
            ...(window._staff || []),
            ...(window._accounts || []).map(a => a.staffLink || a.name).filter(Boolean)
          ]));
          const filtered = staffList.filter(name => name.toLowerCase().includes(query));

          if (filtered.length) {
            const rect = el.getBoundingClientRect();
            menu.style.top = (rect.bottom + window.scrollY + 4) + 'px';
            menu.style.left = (rect.left + window.scrollX) + 'px';
            menu.style.display = 'block';
            menu.innerHTML = filtered.map(name => {
              const acc = (window._accounts || []).find(a => (a.staffLink || a.name) === name);
              const avatar = acc?.avatar ? '<img src="' + btEsc(acc.avatar) + '">' : btEsc(name.charAt(0).toUpperCase());
              return '<div class="mention-item" data-name="' + btEsc(name) + '">' +
                '<div class="mention-avatar">' + avatar + '</div>' +
                '<span>' + btEsc(name) + '</span>' +
                '</div>';
            }).join('');

            menu.querySelectorAll('.mention-item').forEach(item => {
              item.onclick = ev => {
                ev.preventDefault();
                ev.stopPropagation();
                const selectedName = item.dataset.name;
                const beforeMatch = leftText.slice(0, leftText.length - match[0].length);
                const afterMatch = val.slice(pos);
                el.value = beforeMatch + '@' + selectedName + ' ' + afterMatch;
                const newCursor = beforeMatch.length + selectedName.length + 2;
                el.focus();
                try { el.setSelectionRange(newCursor, newCursor); } catch (_) { }
                menu.style.display = 'none';
              };
            });
            return;
          }
        }
        menu.style.display = 'none';
      });

      document.addEventListener('click', e => {
        if (!e.target.closest('#mentionMenu')) {
          if (menu) menu.style.display = 'none';
        }
      });
    }
    document.addEventListener('DOMContentLoaded', initMentionAutocomplete);
    setTimeout(initMentionAutocomplete, 600);

    function btFormatCommentText(text) {
      if (!text) return '';
      let safe = btEsc(text);
      const names = Array.from(new Set([
        ...(window._staff || []),
        ...(window._accounts || []).map(a => a.staffLink || a.name).filter(Boolean)
      ])).sort((a, b) => b.length - a.length);

      names.forEach(name => {
        if (!name) return;
        const escName = btEsc(name);
        const tagToken = '@' + escName;
        if (safe.includes(tagToken)) {
          safe = safe.split(tagToken).join('<span class="bulletin-reply-tag">@' + escName + '</span>');
        }
      });

      safe = safe.replace(/(^|\s)@([A-ZÀÁẢÃẠĂẮẰẲẴẶÂẤẦẨẪẬĐÈÉẺẼẸÊẾỀỂỄỆÌÍỈĨỊÒÓỎÕỌÔỐỒỔỖỘƠỚỜỞỠỢÙÚỦŨỤƯỨỪỬỮỰỲÝỶỸỴa-zàáảãạăắằẳẵặâấầẩẫậđèéẻẽẹêếềểễệìíỉĩịòóỏõọôốồổỗộơớờởỡợ0-9_]+)/g, '$1<span class="bulletin-reply-tag">@$2</span>');
      return safe;
    }

    function btExpiryLabel(post) {
      if (post.keepForever) return '♾️ Không tự xóa';
      const expires = post.expiresAt || (post.createdAt + 7 * 24 * 60 * 60 * 1000);
      const days = Math.max(1, Math.ceil((expires - Date.now()) / (24 * 60 * 60 * 1000)));
      return `🕒 Tự xóa sau ${days} ngày`;
    }
    function renderBulletinPosts() {
      const feed = document.getElementById('bulletinFeed'); if (!feed) return;

      // 1. Lưu giữ dữ liệu nháp ô nhập và focus state
      const activeEl = document.activeElement;
      const activeId = activeEl?.id?.startsWith('btComment_') || activeEl?.id?.startsWith('btInlineReply_') ? activeEl.id : null;
      const activeSelStart = activeId ? activeEl.selectionStart : null;
      const activeSelEnd = activeId ? activeEl.selectionEnd : null;
      const drafts = {};
      document.querySelectorAll('input[id^="btComment_"], input[id^="btInlineReply_"]').forEach(inp => {
        if (inp.value) drafts[inp.id] = inp.value;
      });

      const oldArticles = [...feed.querySelectorAll('.bulletin-post')];
      const anchor = oldArticles.find(el => el.getBoundingClientRect().bottom > 80);
      const anchorId = anchor?.dataset.postId || '';
      const anchorTop = anchor?.getBoundingClientRect().top;
      if (!bulletinPosts.length) { feed.innerHTML = '<div class="bulletin-empty">Chưa có bài viết nào. Hãy là người đầu tiên chia sẻ! 🎉</div>'; return; }
      const me = btUserKey();

      feed.innerHTML = bulletinPosts.map(post => {
        const mineReaction = post.reactions?.[me] || '';
        const allComments = post.comments || [];
        const canDelete = hasPerm('bulletin.admin') || post.authorId === currentUser.id;
        const readCount = Object.keys(post.readBy || {}).length;
        const filterState = window._btCommentFilter[post.id] || { sort: 'newest', expanded: false };
        const sortOrder = filterState.sort || 'newest';
        const isExpanded = !!filterState.expanded;

        // Phân loại comment gốc (root) và comment con (reply)
        const rootComments = allComments.filter(c => !c.parentId);
        const repliesMap = {};
        allComments.forEach(c => {
          if (c.parentId) {
            repliesMap[c.parentId] = repliesMap[c.parentId] || [];
            repliesMap[c.parentId].push(c);
          }
        });

        // Sắp xếp comment gốc
        const sortedRoots = [...rootComments].sort((a, b) => {
          return sortOrder === 'newest' ? (b.createdAt - a.createdAt) : (a.createdAt - b.createdAt);
        });

        // Cắt bớt hiển thị nếu chưa bấm Mở rộng
        const visibleRoots = isExpanded ? sortedRoots : sortedRoots.slice(0, 3);
        const hiddenCount = sortedRoots.length - visibleRoots.length;

        // Hàm render 1 comment card
        const renderSingleComment = (c, isReply = false) => {
          const ownComment = c.authorId === currentUser.id;
          const canDeleteComment = ownComment || hasPerm('bulletin.admin');
          const isEditing = !!window._btEditingComments?.[c.id];
          const isReplying = window._btActiveReplyForm?.[post.id] === c.id;
          const reactions = c.reactions || {};
          const rxSummary = window.BULLETIN_COMMENT_REACTIONS.map(emoji => {
            const matchingEntries = Object.entries(reactions).filter(([, v]) => v === emoji);
            const count = matchingEntries.length;
            if (!count) return '';
            const mine = reactions[me] === emoji;
            const namesList = matchingEntries.map(([k]) => {
              const acc = (window._accounts || []).find(a => String(a.id).replace(/[~*/[].]/g, '_') === k || a.id === k);
              return acc?.staffLink || acc?.name || k;
            }).join(', ');
            return '<span class="bulletin-comment-rx-pill ' + (mine ? 'mine' : '') + '" title="' + emoji + ' ' + btEsc(namesList) + ' (Bấm để xem danh sách)" onclick="showCommentReactorsModal(\'' + btEsc(post.id) + '\',\'' + btEsc(c.id) + '\',event)">' + emoji + ' ' + count + '</span>';
          }).filter(Boolean).join('');

          const childReplies = repliesMap[c.id] || [];

          return '<div class="bulletin-comment ' + (isReply ? 'reply-item' : '') + '" data-comment-id="' + btEsc(c.id) + '">' +
            '<div class="bulletin-comment-avatar">' + btCommentAvatar(c) + '</div>' +
            '<div class="bulletin-comment-main">' +
            (isEditing ? '<div>' +
              '<input id="btEditInput_' + btEsc(c.id) + '" class="bulletin-comment-edit-input" value="' + btEsc(c.text) + '" ' +
              'onkeydown="if(event.key===\'Enter\'){event.preventDefault();saveEditBulletinCommentInline(\'' + btEsc(post.id) + '\',\'' + btEsc(c.id) + '\')}else if(event.key===\'Escape\'){cancelEditBulletinCommentInline(\'' + btEsc(c.id) + '\')}">' +
              '<div class="bulletin-comment-edit-actions">' +
              '<button class="btn btn-xs btn-primary" onclick="saveEditBulletinCommentInline(\'' + btEsc(post.id) + '\',\'' + btEsc(c.id) + '\')">Lưu</button>' +
              '<button class="btn btn-xs btn-secondary" onclick="cancelEditBulletinCommentInline(\'' + btEsc(c.id) + '\')">Hủy</button>' +
              '</div>' +
              '</div>' : '<div class="bulletin-comment-bubble">' +
              '<div class="bulletin-comment-author">' + btEsc(c.authorName) + '</div>' +
              '<div class="bulletin-comment-text">' + btFormatCommentText(c.text) + (c.editedAt ? '<span class="bulletin-comment-edited">· đã sửa</span>' : '') + '</div>' +
              '</div>' +
              '<div class="bulletin-comment-actions" style="position:relative">' +
              '<button type="button" class="bulletin-comment-action" onclick="replyBulletinCommentInline(\'' + btEsc(post.id) + '\',\'' + btEsc(c.id) + '\',\'' + btEsc(c.authorName) + '\')">Trả lời</button>' +
              '<button type="button" class="bulletin-comment-action" onclick="toggleCommentReactPopover(\'' + btEsc(c.id) + '\',event)">Thích ❤️</button>' +
              (window._btCommentReactPopover === c.id ? '<div class="bulletin-comment-react-popover">' +
                window.BULLETIN_COMMENT_REACTIONS.map(e => '<button type="button" class="bulletin-comment-react-item" onclick="reactBulletinComment(\'' + btEsc(post.id) + '\',\'' + btEsc(c.id) + '\',\'' + e + '\',event)">' + e + '</button>').join('') +
                '</div>' : '') +
              (ownComment ? '<button type="button" class="bulletin-comment-action" onclick="startEditBulletinCommentInline(\'' + btEsc(c.id) + '\')">Sửa</button>' : '') +
              (canDeleteComment ? '<button type="button" class="bulletin-comment-action delete" onclick="deleteBulletinComment(\'' + btEsc(post.id) + '\',\'' + btEsc(c.id) + '\')">Xóa</button>' : '') +
              (rxSummary ? '<div class="bulletin-comment-rx-pills">' + rxSummary + '</div>' : '') +
            '</div>') +

            (isReplying ? '<div class="bulletin-inline-reply-form">' +
              '<div class="bulletin-comment-form-row">' +
              '<input id="btInlineReply_' + btEsc(post.id) + '_' + btEsc(c.id) + '" maxlength="160" placeholder="Viết câu trả lời cho @' + btEsc(c.authorName) + '…" ' +
              'onkeydown="if(event.key===\'Enter\'){event.preventDefault();addBulletinInlineReply(\'' + btEsc(post.id) + '\',\'' + btEsc(c.id) + '\')}else if(event.key===\'Escape\'){cancelBulletinCommentInlineReply(\'' + btEsc(post.id) + '\')}">' +
              '<button type="button" class="bulletin-comment-submit-btn" onclick="addBulletinInlineReply(\'' + btEsc(post.id) + '\',\'' + btEsc(c.id) + '\')">Gửi</button>' +
              '<button type="button" class="btn btn-xs btn-secondary" onclick="cancelBulletinCommentInlineReply(\'' + btEsc(post.id) + '\')">Hủy</button>' +
              '</div>' +
              '</div>' : '') +

            (childReplies.length ? '<div class="bulletin-replies-thread">' +
              childReplies.map(reply => renderSingleComment(reply, true)).join('') +
              '</div>' : '') +
            '</div>' +
            '</div>';
        };

        return '<article class="bulletin-post ' + (post.official ? 'official' : '') + '" data-post-id="' + btEsc(post.id) + '">' +
          '<div class="bulletin-post-head"><div class="bulletin-author">' +
          '<div class="bulletin-avatar">' + btAvatar(post) + '</div><div>' +
          '<div class="bulletin-author-name">' + btEsc(post.authorName) +
          (post.official ? '<span class="bulletin-official-badge">📌 CHÍNH THỨC</span>' : '') + '</div>' +
          '<div class="bulletin-time">' + btFmtTime(post.createdAt) + ' · ' + btExpiryLabel(post) + '</div>' +
          '</div></div>' +
          (canDelete ? '<button class="btn btn-sm btn-red" onclick="deleteBulletinPost(\'' + btEsc(post.id) + '\')">🗑</button>' : '') +
          '</div>' +
          (post.content ? '<div class="bulletin-content">' + btEsc(post.content) + '</div>' : '') +
          btMediaHtml(post.mediaUrl) +
          '<div class="bulletin-actions">' +
          (() => {
            const postRx = post.reactions || {};
            const totalRxCount = Object.keys(postRx).length;
            const myEmoji = postRx[me];
            const uniqueEmojis = Array.from(new Set(Object.values(postRx)));
            const summaryText = (uniqueEmojis.length ? uniqueEmojis.join('') : '👍') + ' ' + totalRxCount;

            const flyoutOptions = BULLETIN_REACTIONS.map(e =>
              '<button type="button" class="fb-emoji-btn" title="' + e + '" onclick="reactBulletinPost(\'' + btEsc(post.id) + '\',\'' + e + '\',this,event)">' + e + '</button>'
            ).join('');

            return '<div class="fb-react-wrapper">' +
              '<button type="button" class="fb-react-main-btn ' + (myEmoji ? 'mine' : '') + '">' +
              (myEmoji ? myEmoji + ' Thích' : '👍 Thích') +
              '</button>' +
              '<div id="fbFlyout_' + btEsc(post.id) + '" class="fb-react-flyout">' + flyoutOptions + '</div>' +
              '</div>' +
              (totalRxCount > 0 ? '<button type="button" class="fb-react-summary-pill" onclick="showPostReactorsModal(\'' + btEsc(post.id) + '\',event)" title="Xem danh sách thả cảm xúc">' + summaryText + '</button>' : '') +
              '<button class="bulletin-read" onclick="showBulletinReaders(\'' + btEsc(post.id) + '\')">👁 ' + readCount + ' người đã xem</button>' +
              btReactionDetails(post);
          })() +
          '</div>' +

          '<div class="bulletin-comments">' +
          (allComments.length ? '<div class="bulletin-comments-header">' +
            '<div class="bulletin-comments-count">💬 ' + allComments.length + ' bình luận</div>' +
            '<div class="bulletin-comments-sort">' +
            '<button type="button" class="' + (sortOrder === 'newest' ? 'active' : '') + '" onclick="setBulletinCommentSort(\'' + btEsc(post.id) + '\',\'newest\')">Mới nhất</button>' +
            '<button type="button" class="' + (sortOrder === 'oldest' ? 'active' : '') + '" onclick="setBulletinCommentSort(\'' + btEsc(post.id) + '\',\'oldest\')">Cũ nhất</button>' +
            '</div>' +
            '</div>' : '') +

          visibleRoots.map(rootC => renderSingleComment(rootC, false)).join('') +

          (hiddenCount > 0 ? '<button type="button" class="bulletin-comments-expand" onclick="toggleBulletinCommentsExpand(\'' + btEsc(post.id) + '\')">Xem thêm ' + hiddenCount + ' bình luận cũ hơn...</button>' : '') +
          (isExpanded && sortedRoots.length > 3 ? '<button type="button" class="bulletin-comments-expand" onclick="toggleBulletinCommentsExpand(\'' + btEsc(post.id) + '\')">Thu gọn bình luận ⌃</button>' : '') +
          '</div>' +

          '<div class="bulletin-comment-form-wrap">' +
          '<div class="bulletin-comment-form-row">' +
          '<input id="btComment_' + btEsc(post.id) + '" maxlength="160" placeholder="Viết bình luận bài viết…" ' +
          'onkeydown="if(event.key===\'Enter\'){event.preventDefault();addBulletinComment(\'' + btEsc(post.id) + '\')}">' +
          '<button type="button" class="bulletin-emoji-btn" title="Chèn biểu tượng cảm xúc" ' +
          'onclick="toggleBulletinEmojiPicker(\'' + btEsc(post.id) + '\',event)">😊</button>' +
          '<button type="button" class="bulletin-comment-submit-btn" onclick="addBulletinComment(\'' + btEsc(post.id) + '\')">' +
          '<span>Gửi</span> ✈️' +
          '</button>' +
          '<div id="btEmojiPicker_' + btEsc(post.id) + '" class="bulletin-emoji-popover" style="display:none">' +
          window.BULLETIN_EMOJIS.map(e => '<button type="button" class="bulletin-emoji-item" onclick="insertBulletinEmoji(\'' + btEsc(post.id) + '\',\'' + e + '\')">' + e + '</button>').join('') +
          '</div>' +
          '</div>' +
          '</div>' +
          '</article>';
      }).join('');

      // 2. Khôi phục lại dữ liệu nháp
      Object.entries(drafts).forEach(([id, val]) => {
        const el = document.getElementById(id);
        if (el) el.value = val;
      });
      if (activeId) {
        const el = document.getElementById(activeId);
        if (el) {
          el.focus();
          if (typeof activeSelStart === 'number' && typeof activeSelEnd === 'number') {
            try { el.setSelectionRange(activeSelStart, activeSelEnd); } catch (e) { }
          }
        }
      }

      if (anchorId && Number.isFinite(anchorTop)) {
        requestAnimationFrame(() => {
          const fresh = [...feed.querySelectorAll('.bulletin-post')].find(el => el.dataset.postId === anchorId);
          if (fresh) window.scrollBy(0, fresh.getBoundingClientRect().top - anchorTop);
        });
      }
      setupBulletinReadTracking();
    }
    function refreshBulletinReactionUi(post) {
      const article = [...document.querySelectorAll('.bulletin-post')].find(el => el.dataset.postId === post.id);
      if (!article) return;
      const mineReaction = post.reactions?.[btUserKey()] || '';
      article.querySelectorAll('.bulletin-react').forEach(button => {
        const itemEmoji = button.dataset.emoji || '';
        button.classList.toggle('mine', mineReaction === itemEmoji);
        button.textContent = `${itemEmoji} ${btReactionSummary(post, itemEmoji) || ''}`.trim();
      });
      const actions = article.querySelector('.bulletin-actions');
      actions?.querySelector('.bulletin-reaction-details')?.remove();
      if (actions) {
        const details = btReactionDetails(post);
        if (details) actions.insertAdjacentHTML('beforeend', details);
      }
    }
    async function reactBulletinPost(postId, emoji, button, event) {
      event?.preventDefault();
      event?.stopPropagation();
      button?.blur();
      const post = bulletinPosts.find(p => p.id === postId); if (!post) return;
      const key = btUserKey(), current = post.reactions?.[key] || '';
      post.reactions = { ...(post.reactions || {}) };
      if (current === emoji) delete post.reactions[key]; else post.reactions[key] = emoji;
      refreshBulletinReactionUi(post);
      try { await window._updateBulletinFields(postId, { [`reactions.${key}`]: current === emoji ? null : emoji, updatedAt: Date.now() }); }
      catch (e) { showToast('Chưa lưu được cảm xúc', 'warn'); }
    }
    async function addBulletinComment(postId) {
      if (!hasPerm('bulletin.post')) return;
      const post = bulletinPosts.find(p => p.id === postId);
      const input = document.getElementById('btComment_' + postId);
      let text = input?.value.trim(); if (!post || !text) return;

      const replyTarget = window._btReplyState?.[postId];
      if (replyTarget && !text.startsWith(`@${replyTarget.authorName}`)) {
        text = `@${replyTarget.authorName} ${text}`;
      }

      const comments = (post.comments || []).slice(-19);
      comments.push({ id: 'c_' + Date.now(), authorId: currentUser.id, authorName: currentUser.name || myStaffLink(), text, createdAt: Date.now() });
      input.value = '';
      delete window._btReplyState?.[postId];
      post.comments = comments; renderBulletinPosts();
      checkAndNotifyMentions(text || '', 'bình luận');
      try { await window._updateBulletinPost(postId, { comments, updatedAt: Date.now() }); }
      catch (e) { showToast('Chưa lưu được bình luận', 'warn'); }
    }
    async function editBulletinComment(postId, commentId) {
      const post = bulletinPosts.find(p => p.id === postId);
      const comment = post?.comments?.find(c => c.id === commentId);
      if (!post || !comment || comment.authorId !== currentUser.id) return;
      const text = await dlgPrompt('Chỉnh sửa nội dung bình luận:', {
        title: 'Sửa bình luận', inputDefault: comment.text || '', okLabel: 'Lưu'
      });
      if (text === null) return;
      const clean = String(text).trim().slice(0, 160);
      if (!clean) { await dlgAlert('Bình luận không được để trống.', { icon: '⚠️', iconCls: 'ic-warn' }); return; }
      const oldText = comment.text;
      comment.text = clean; comment.editedAt = Date.now(); renderBulletinPosts();
      try {
        await window._updateBulletinPost(postId, { comments: post.comments, updatedAt: Date.now() });
        showToast('Đã sửa bình luận', 'success');
      } catch (e) {
        comment.text = oldText; renderBulletinPosts(); showToast('Chưa lưu được bình luận', 'warn');
      }
    }
    async function deleteBulletinComment(postId, commentId) {
      const post = bulletinPosts.find(p => p.id === postId);
      const comment = post?.comments?.find(c => c.id === commentId);
      if (!post || !comment || (!hasPerm('bulletin.admin') && comment.authorId !== currentUser.id)) return;
      if (!await dlgConfirmDanger('Xóa bình luận này?', { title: 'Xóa bình luận', okLabel: 'Xóa' })) return;
      const oldComments = post.comments;
      post.comments = (post.comments || []).filter(c => c.id !== commentId); renderBulletinPosts();
      try {
        await window._updateBulletinPost(postId, { comments: post.comments, updatedAt: Date.now() });
        showToast('Đã xóa bình luận', 'info');
      } catch (e) {
        post.comments = oldComments; renderBulletinPosts(); showToast('Chưa xóa được bình luận', 'warn');
      }
    }
    async function deleteBulletinPost(postId) {
      const post = bulletinPosts.find(p => p.id === postId);
      if (!post || (!hasPerm('bulletin.admin') && post.authorId !== currentUser.id)) return;
      if (!await dlgConfirmDanger('Xóa bài viết này khỏi bảng tin?', { title: 'Xóa bài viết', okLabel: 'Xóa' })) return;
      try { await window._deleteBulletinPost(postId); bulletinPosts = bulletinPosts.filter(p => p.id !== postId); renderBulletinPosts(); showToast('Đã xóa bài viết', 'info'); }
      catch (e) { await dlgAlert('Không thể xóa bài viết', { icon: '❌', iconCls: 'ic-danger' }); }
    }
    function setupBulletinReadTracking() {
      bulletinObserver?.disconnect();
      const timers = new Map();
      bulletinObserver = new IntersectionObserver(entries => {
        entries.forEach(entry => {
          const id = entry.target.dataset.postId;
          if (entry.isIntersecting && entry.intersectionRatio >= .55) {
            if (!timers.has(id)) timers.set(id, setTimeout(() => markBulletinRead(id), 2000));
          } else if (timers.has(id)) { clearTimeout(timers.get(id)); timers.delete(id); }
        });
      }, { threshold: [.55] });
      document.querySelectorAll('.bulletin-post').forEach(el => bulletinObserver.observe(el));
    }
    async function markBulletinRead(postId) {
      const post = bulletinPosts.find(p => p.id === postId), key = btUserKey();
      if (!post || post.readBy?.[key]) return;
      const ts = Date.now(); post.readBy = { ...(post.readBy || {}), [key]: ts };
      const counter = document.querySelector(`[data-post-id="${CSS.escape(postId)}"] .bulletin-read`);
      if (counter) counter.textContent = `👁 ${Object.keys(post.readBy).length} người đã xem`;
      try { await window._updateBulletinFields(postId, { [`readBy.${key}`]: ts }); } catch (e) { }
    }
    async function showBulletinReaders(postId) {
      const post = bulletinPosts.find(p => p.id === postId); if (!post) return;
      const readBy = post.readBy || {};
      const accounts = (window._accounts || []).filter(a => a.staffLink || a.role === 'admin');
      const read = accounts.filter(a => readBy[String(a.id).replace(/[~*/[\].]/g, '_')]);
      const unread = accounts.filter(a => !readBy[String(a.id).replace(/[~*/[\].]/g, '_')]);
      const html = `<div style="text-align:left;font-size:12px;line-height:1.8">
    <strong style="color:var(--green)">Đã xem (${read.length})</strong><br>
    ${read.length ? read.map(a => `✅ ${btEsc(a.staffLink || a.name)} · ${btFmtTime(readBy[String(a.id).replace(/[~*/[\].]/g, '_')])}`).join('<br>') : 'Chưa có'}
    <br><br><strong style="color:var(--amber)">Chưa xem (${unread.length})</strong><br>
    ${unread.length ? unread.map(a => `• ${btEsc(a.staffLink || a.name)}`).join('<br>') : 'Không có'}
  </div>`;
      await dlgAlert(html, { title: 'Lượt xem bài viết', icon: '👁', iconCls: 'ic-info' });
    }
