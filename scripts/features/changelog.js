// ============================================================
    // CHANGELOG – Super Admin only
    // ============================================================
    let _cachedLogs = [];
    const ADMIN_LOG_RETENTION_MS = 10 * 24 * 60 * 60 * 1000;

    async function cleanupExpiredAdminLogs(force = false) {
      if (!isVipUser() || !window._fetchLogs || !window._deleteLogDoc) return 0;
      const throttleKey = '_lichtruc_log_cleanup_10d';
      const last = Number(localStorage.getItem(throttleKey) || 0);
      if (!force && Date.now() - last < 24 * 60 * 60 * 1000) return 0;
      const logs = await window._fetchLogs(1000);
      const cutoff = Date.now() - ADMIN_LOG_RETENTION_MS;
      const expired = logs.filter(l => l.ts < cutoff);
      let deleted = 0;
      for (const log of expired) {
        try { await window._deleteLogDoc(log.id); deleted++; } catch (e) { }
      }
      localStorage.setItem(throttleKey, String(Date.now()));
      return deleted;
    }

    async function loadAndRenderLog() {
      if (!isVipUser()) return;
      document.getElementById('logBody').innerHTML =
        `<div style="text-align:center;padding:40px;color:var(--text3)">⏳ Đang tải lịch sử...</div>`;
      document.getElementById('logStats').innerHTML = '';
      _cachedLogs = await (window._fetchLogs ? window._fetchLogs(300) : Promise.resolve([]));

      // Populate staff filter
      const selStaff = document.getElementById('logFilterStaff');
      const curStaff = selStaff.value;
      selStaff.innerHTML = `<option value="">-- Tất cả KTV --</option>` +
        window._staff.map(s => `<option value="${s}" ${curStaff === s ? 'selected' : ''}>${s}</option>`).join('');

      // Populate user filter
      const users = [...new Set(_cachedLogs.map(l => l.userName))].filter(Boolean).sort();
      const selUser = document.getElementById('logFilterUser');
      const curUser = selUser.value;
      selUser.innerHTML = `<option value="">-- Tất cả --</option>` +
        users.map(u => `<option value="${u}" ${curUser === u ? 'selected' : ''}>${u}</option>`).join('');

      renderLog();
    }

    function renderLog() {
      if (!isVipUser()) return;
      const filterAction = document.getElementById('logFilterAction').value;
      const filterUser = document.getElementById('logFilterUser').value;
      const filterStaff = document.getElementById('logFilterStaff').value;
      let logs = _cachedLogs.slice();
      if (filterAction) logs = logs.filter(l => l.action === filterAction);
      if (filterUser) logs = logs.filter(l => l.userName === filterUser);
      if (filterStaff) logs = logs.filter(l => l.target === filterStaff);

      // Stats bar
      const byUser = {};
      logs.forEach(l => { byUser[l.userName] = (byUser[l.userName] || 0) + 1; });
      const topUser = Object.entries(byUser).sort((a, b) => b[1] - a[1])[0];
      document.getElementById('logStats').innerHTML = `
    <span>📊 Tổng: <strong style="color:var(--blue)">${logs.length}</strong> thao tác</span>
    ${topUser ? `<span>🏆 Nhiều nhất: <strong style="color:var(--amber)">${topUser[0]}</strong> (${topUser[1]} lần)</span>` : ''}`;

      if (!logs.length) {
        document.getElementById('logBody').innerHTML =
          `<div style="text-align:center;padding:40px;color:var(--text3);font-weight:600">Không có dữ liệu phù hợp</div>`;
        return;
      }

      const actionLabel = { ca_toi: '🌙 Ca tối', ca_ngay_cn: '☀️ Ngày CN', le_dem: '🎌 Lễ đêm', le_ngay: '🎌 Lễ ngày' };
      const actionCls = { ca_toi: 'ptoi', ca_ngay_cn: 'pcn', le_dem: 'phl', le_ngay: 'phl' };

      document.getElementById('logBody').innerHTML =
        `<div style="overflow-x:auto"><table class="st">
      <thead><tr>
        <th style="width:140px">Thời gian</th>
        <th>Người thực hiện</th>
        <th style="width:110px">Loại</th>
        <th>KTV</th>
        <th>Chi tiết</th>
        <th style="width:80px;text-align:center">Kết quả</th>
      </tr></thead>
      <tbody>${logs.map(l => {
          const dt = new Date(l.ts);
          const dtStr = `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}/${dt.getFullYear()}<br>
          <span style="font-size:11px;color:var(--text3)">${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}</span>`;
          const isAdd = l.after !== null && l.after !== undefined;
          const isSelf = l.userName === l.target;
          return `<tr>
          <td style="font-family:'IBM Plex Mono',monospace;font-size:11.5px">${dtStr}</td>
          <td style="font-weight:800">${l.userName || '?'}</td>
          <td><span class="pill ${actionCls[l.action] || ''}">${actionLabel[l.action] || l.action}</span></td>
          <td style="font-weight:700;color:${isSelf ? 'var(--text2)' : 'var(--blue)'}">${l.target || '—'}</td>
          <td style="font-size:12.5px;color:var(--text2)">${l.detail || '—'}</td>
          <td style="text-align:center">
            <span style="display:inline-flex;padding:2px 8px;border-radius:10px;font-size:11px;font-weight:800;
              background:${isAdd ? 'var(--green-l)' : 'var(--red-l)'};color:${isAdd ? 'var(--green)' : 'var(--red)'}">
              ${isAdd ? '+ Thêm' : '− Bỏ'}
            </span>
          </td>
        </tr>`;
        }).join('')}</tbody>
    </table></div>`;
    }

    async function clearOldLogs() {
      if (!isVipUser()) return;
      const cutoff = Date.now() - ADMIN_LOG_RETENTION_MS;
      const oldLogs = _cachedLogs.filter(l => l.ts < cutoff);
      if (!oldLogs.length) { showToast('Không có log nào cũ hơn 10 ngày', 'info'); return; }
      const ok = await dlgConfirmDanger(
        `Xóa <strong>${oldLogs.length}</strong> log cũ hơn 10 ngày?`,
        { title: 'Xóa log cũ', okLabel: 'Xóa' }
      );
      if (!ok) return;
      let deleted = 0;
      for (const l of oldLogs) {
        try { if (window._deleteLogDoc) await window._deleteLogDoc(l.id); deleted++; } catch (e) { }
      }
      showToast(`Đã xóa ${deleted} log cũ`, 'success');
      await loadAndRenderLog();
    }
