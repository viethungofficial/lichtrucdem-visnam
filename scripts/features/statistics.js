// ============================================================
    // STAT
    // ============================================================
    function renderStat() {
      const m = gM2(), y = gY2(), std = gStd2();
      document.getElementById('statTitle').textContent = `Bảng công tháng ${m}/${y}`;
      let totH = 0, totC = 0, totCa = 0, totHLNight = 0, totHLDay = 0;
      const rows = window._staff
        .filter(n => !isStaffLocked(n))
        .map((n, i) => { const r = calcP(n, m, y, std); totH += r.h; totC += r.cong; totCa += r.tot; totHLNight += r.nHLNight; totHLDay += r.nHLDay; return { n, r, i }; });
      document.getElementById('kpiRow').innerHTML = `
    <div class="kpi"><div class="kpi-lbl">Tổng ca trực</div><div class="kpi-val">${totCa}</div><div class="kpi-sub">tháng ${m}/${y}</div></div>
    <div class="kpi a"><div class="kpi-lbl">Tổng giờ làm</div><div class="kpi-val">${totH.toFixed(1)}</div><div class="kpi-sub">giờ hiệu lực</div></div>
    <div class="kpi g"><div class="kpi-lbl">Công quy đổi</div><div class="kpi-val">${totC.toFixed(2)}</div><div class="kpi-sub">÷ ${std}h/ngày</div></div>
    <div class="kpi r"><div class="kpi-lbl">Trực lễ ngày/đêm</div><div class="kpi-val">${totHLDay}/${totHLNight}</div><div class="kpi-sub">lượt đăng ký</div></div>`;

      const badgeCards = rows.map(({ n }) => {
        const badges = getStaffBadges(n);
        const encoded = encodeURIComponent(n);
        return `<div class="badge-profile-row" onclick="openAvatarView(decodeURIComponent('${encoded}'))" title="Bấm để xem hồ sơ">
      ${avatarHtml(n, getAvatarForStaff(n), 38, '')}
      <div class="badge-profile-info">
        <div class="badge-profile-name">${n} <span style="color:var(--amber)">· ${badges.length} huy hiệu</span></div>
        <div class="profile-badge-list" style="justify-content:flex-start">
          ${badges.map(b => `<span class="profile-badge ${b.cls}" title="${badgeText(b.tip)}">${badgeText(b.icon)} ${badgeText(b.name)}</span>`).join('') || '<span style="font-size:11px;color:var(--text3)">Chưa được trao huy hiệu</span>'}
          ${badges.length > 5 ? `<span class="profile-badge">+${badges.length - 5}</span>` : ''}
        </div>
      </div>
    </div>`;
      }).join('');
      document.getElementById('funStatsWrap').innerHTML = `
    <div class="fun-zone">
      <div class="fun-zone-title">🏅 Huy Hiệu cá nhân</div>
      <div class="fun-zone-sub">Huy hiệu do Admin trao cho từng thành viên kỹ thuật.</div>
      <div class="badge-collection">${badgeCards}</div>
    </div>`;
      let tbody = '';
      const avgTot = rows.length ? (totCa / rows.length) : 0;
      const maxTot = rows.length ? Math.max(...rows.map(x => x.r.tot)) : 0;
      rows.forEach(({ n, r, i }) => {
        let workloadTag = '';
        if (r.tot === maxTot && maxTot > 0) workloadTag = '<span class="workload-tag top1">🥇 Top 1</span>';
        else if (r.tot > avgTot * 1.35 && r.tot > 3) workloadTag = '<span class="workload-tag overload">🔥 Quá tải</span>';
        else if (r.tot < avgTot * 0.4 && totCa > 5) workloadTag = '<span class="workload-tag underload">⚠️ Trực ít</span>';

        tbody += `<tr>
      <td style="color:var(--text3);font-weight:700">${i + 1}</td>
      <td style="font-weight:700">${n}${workloadTag}</td>
      <td>${r.nT ? `<span class="pill ptoi">${r.nT} ca</span>` : '<span style="color:var(--text3)">—</span>'}</td>
      <td>${r.n7 ? `<span class="pill pt7">${r.n7} ca</span>` : '<span style="color:var(--text3)">—</span>'}</td>
      <td>${r.nC ? `<span class="pill pcn">${r.nC} ca</span>` : '<span style="color:var(--text3)">—</span>'}</td>
      <td>${r.nTC ? `<span class="pill ptoicn">${r.nTC} ca</span>` : '<span style="color:var(--text3)">—</span>'}</td>
      <td>${r.nHLDay ? `<span class="pill phl">${r.nHLDay} ca (${r.hlDayH.toFixed(0)}h×hệ số)</span>` : '<span style="color:var(--text3)">—</span>'}</td>
      <td>${r.nHLNight ? `<span class="pill phl">${r.nHLNight} ca (${r.hlNightH.toFixed(1)}h×hệ số)</span>` : '<span style="color:var(--text3)">—</span>'}</td>
      <td class="mono">${r.tot}</td><td class="mono">${r.h.toFixed(1)}h</td>
      <td><span class="big">${r.cong.toFixed(2)}</span></td></tr>`;
      });
      document.getElementById('stBody').innerHTML = tbody || `<tr><td colspan="11" style="text-align:center;padding:32px;color:var(--text3)">Chưa có dữ liệu</td></tr>`;
      document.getElementById('stFoot').innerHTML = `<tr><td colspan="2">Tổng cộng</td><td></td><td></td><td></td><td></td><td></td><td></td><td class="mono">${totCa}</td><td class="mono">${totH.toFixed(1)}h</td><td class="mono" style="font-size:16px">${totC.toFixed(2)}</td></tr>`;
      let fls = [];
      rows.filter(r => r.r.tot > 0).forEach(({ n, r }) => {
        let p = [];
        if (r.nT) p.push(`${r.nT}×4,5h`);
        if (r.n7) p.push(`${r.n7}×6h`);
        if (r.nC) p.push(`${r.nC}×${std}h`);
        if (r.nTC) p.push(`${r.nTC}×4,5h`);
        if (r.nHLDay) p.push(`${r.nHLDay} ca lễ ngày (8h×hệ số)`);
        if (r.nHLNight) p.push(`${r.nHLNight} ca lễ đêm (4,5h×hệ số)`);
        if (p.length) fls.push(`<strong>${n}</strong>: ${p.join(' + ')} = ${r.h.toFixed(1)}h ÷ ${std} = <strong style="color:var(--green)">${r.cong.toFixed(2)} công</strong>`);
      });
      document.getElementById('fBox').innerHTML = `
    <strong>Công thức:</strong><br>
    • Tối T2–T6 = 4,5h &nbsp;|&nbsp; Tối T7 = 6h &nbsp;|&nbsp; Tối CN = 4,5h &nbsp;|&nbsp; Ngày CN = ${std}h<br>
    • <strong>Trực lễ ngày</strong> (07:30–17:30) = 8h × Hệ số &nbsp;|&nbsp; <strong>Trực lễ đêm</strong> (17:30–22:00) = 4,5h × Hệ số<br>
    • Ngày công = Tổng giờ hiệu lực ÷ ${std}h<br><br>
    ${fls.join('<br>') || '<em style="color:var(--text3)">Chưa có dữ liệu.</em>'}`;
    }
