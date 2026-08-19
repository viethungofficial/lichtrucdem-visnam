// ============================================================
    // DASHBOARD
    // ============================================================
    function renderDashboard() {
      const now = new Date();
      const todayY = now.getFullYear(), todayM = now.getMonth() + 1, todayD = now.getDate(), todayDow = now.getDay();
      const m = todayM, y = todayY, std = gStd();
      const activeStaff = window._staff.filter(n => !isStaffLocked(n));
      const days = daysIn(y, m);
      const DOW_FULL = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
      const MN_VN = ['Tháng 1', 'Tháng 2', 'Tháng 3', 'Tháng 4', 'Tháng 5', 'Tháng 6', 'Tháng 7', 'Tháng 8', 'Tháng 9', 'Tháng 10', 'Tháng 11', 'Tháng 12'];

      // Hôm nay
      const todayDs = `${y}-${String(m).padStart(2, '0')}-${String(todayD).padStart(2, '0')}`;
      const todayHl = getHolidayForDate(y, m, todayD);
      let nightToday = [], dayToday = [], sunDayToday = [];
      activeStaff.forEach(n => {
        if (todayHl) { if (isHlNightReg(m, y, todayDs, n)) nightToday.push(n); if (isHlDayReg(m, y, todayDs, n)) dayToday.push(n); }
        else { if (getC(m, y, n, todayD)) nightToday.push(n); if (todayDow === 0 && getCDay(m, y, n, todayD)) sunDayToday.push(n); }
      });

      // Tuần này
      const weekDays = [];
      for (let i = 0; i < 7; i++) {
        const dd = new Date(now); dd.setDate(todayD - todayDow + i);
        if (dd.getMonth() + 1 !== m || dd.getFullYear() !== y) continue;
        const d2 = dd.getDate(), dw2 = dd.getDay();
        const ds2 = `${y}-${String(m).padStart(2, '0')}-${String(d2).padStart(2, '0')}`;
        const hl2 = getHolidayForDate(y, m, d2);
        weekDays.push({
          d: d2, dw: dw2, hl: hl2, isToday: d2 === todayD,
          night: activeStaff.filter(n => hl2 ? isHlNightReg(m, y, ds2, n) : !!getC(m, y, n, d2)),
          day: hl2 ? activeStaff.filter(n => isHlDayReg(m, y, ds2, n)) : [],
          sun: (!hl2 && dw2 === 0) ? activeStaff.filter(n => getCDay(m, y, n, d2)) : []
        });
      }

      // Thống kê tháng
      let totCa = 0, daysWithShift = 0, totNight = 0, totDay = 0, totSun = 0, totHL = 0;
      const staffCounts = {};
      activeStaff.forEach(n => staffCounts[n] = 0);
      for (let d = 1; d <= days; d++) {
        const hl = getHolidayForDate(y, m, d);
        const ds = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        let cnt = 0;
        activeStaff.forEach(n => {
          if (hl) {
            if (isHlNightReg(m, y, ds, n)) { cnt++; totHL++; staffCounts[n]++; }
            if (isHlDayReg(m, y, ds, n)) { cnt++; totHL++; staffCounts[n]++; }
          } else {
            const t = getC(m, y, n, d);
            if (t) { cnt++; totNight++; staffCounts[n]++; }
            if (dowOf(y, m, d) === 0 && getCDay(m, y, n, d)) { cnt++; totSun++; staffCounts[n]++; }
          }
        });
        totCa += cnt; if (cnt > 0) daysWithShift++;
      }
      const pctFilled = Math.round(daysWithShift / days * 100);
      const sortedStaff = [...activeStaff].sort((a, b) => staffCounts[b] - staffCounts[a]);
      const maxCount = Math.max(...Object.values(staffCounts), 1);

      // Ngày còn lại và lễ sắp tới
      const upcomingHL = [];
      for (let d = todayD; d <= days; d++) {
        const hl = getHolidayForDate(y, m, d);
        if (hl && d > todayD) upcomingHL.push({ d, hl });
      }

      const nowStr = `${String(todayD).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
      const daysLeft = days - todayD;

      // Thông tin vận hành: ngày sắp tới chưa có người và lịch của chính người dùng.
      const coverageAlerts = [];
      const myUpcoming = [];
      const myLink = myStaffLink();
      for (let d = todayD; d <= days; d++) {
        const dw = dowOf(y, m, d);
        const ds = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const hl = getHolidayForDate(y, m, d);
        const nightNames = activeStaff.filter(n => hl ? isHlNightReg(m, y, ds, n) : !!getC(m, y, n, d));
        const dayNames = hl
          ? activeStaff.filter(n => isHlDayReg(m, y, ds, n))
          : (dw === 0 ? activeStaff.filter(n => getCDay(m, y, n, d)) : []);
        if (!nightNames.length) {
          coverageAlerts.push({ d, dw, hl, label: hl ? 'Ca đêm lễ' : 'Ca tối', level: 'danger' });
        } else if (nightNames.length === 1) {
          coverageAlerts.push({ d, dw, hl, label: `Chỉ có ${nightNames[0]}`, level: 'warn' });
        }
        if (hl && !dayNames.length) {
          coverageAlerts.push({ d, dw, hl, label: 'Ca ngày lễ', level: 'danger' });
        }
        if (myLink && (nightNames.includes(myLink) || dayNames.includes(myLink))) {
          const types = [];
          if (dayNames.includes(myLink)) types.push(hl ? 'Ngày lễ' : 'Ngày CN');
          if (nightNames.includes(myLink)) types.push(hl ? 'Đêm lễ' : 'Ca tối');
          myUpcoming.push({ d, dw, hl, types });
        }
      }
      const countValues = Object.values(staffCounts);
      const avgCa = activeStaff.length ? (totCa / activeStaff.length) : 0;
      const minCa = countValues.length ? Math.min(...countValues) : 0;
      const maxCaActual = countValues.length ? Math.max(...countValues) : 0;
      const noShiftStaff = activeStaff.filter(n => staffCounts[n] === 0);
      const sundayCounts = Object.fromEntries(activeStaff.map(n => [n, 0]));
      for (let d = 1; d <= days; d++) {
        if (dowOf(y, m, d) !== 0) continue;
        const ds = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const hl = getHolidayForDate(y, m, d);
        activeStaff.forEach(n => {
          if (hl) {
            if (isHlNightReg(m, y, ds, n)) sundayCounts[n]++;
            if (isHlDayReg(m, y, ds, n)) sundayCounts[n]++;
          } else {
            if (getC(m, y, n, d)) sundayCounts[n]++;
            if (getCDay(m, y, n, d)) sundayCounts[n]++;
          }
        });
      }
      const monthSwaps = (window._swapRequests || []).filter(r => {
        if (r.status !== 'accepted') return false;
        if (r.month && r.year) return +r.month === m && +r.year === y;
        return String(r.myDate || '').startsWith(`${y}-${String(m).padStart(2, '0')}-`);
      });
      const swapCounts = Object.fromEntries(activeStaff.map(n => [n, 0]));
      const pairCounts = {};
      monthSwaps.forEach(r => {
        [r.fromStaff, r.targetStaff].forEach(n => { if (n && swapCounts[n] !== undefined) swapCounts[n]++; });
        if (r.theirDate && r.fromStaff && r.targetStaff) {
          const pair = [r.fromStaff, r.targetStaff].sort();
          const key = pair.join('|||'); pairCounts[key] = (pairCounts[key] || 0) + 1;
        }
      });
      const topEntry = obj => Object.entries(obj).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0] || ['Chưa có', 0];
      const [sundayWinner, sundayWinnerCount] = topEntry(sundayCounts);
      const [swapWinner, swapWinnerCount] = topEntry(swapCounts);
      const [bestPairKey, bestPairCount] = topEntry(pairCounts);
      const bestPair = bestPairCount ? bestPairKey.split('|||').join(' ↔ ') : 'Chưa có cặp đổi ca';

      // Biểu đồ bar theo từng người (inline SVG)
      const barW = 320, barH = activeStaff.length * 32 + 40;
      let svgBars = '';
      sortedStaff.forEach((n, i) => {
        const cnt = staffCounts[n];
        const pct = Math.round(cnt / maxCount * 100);
        const bw = Math.round(pct / 100 * (barW - 130));
        const y0 = i * 32 + 8;
        const barColor = cnt === 0 ? '#e2e8f0' : cnt >= maxCount ? '#16a34a' : cnt >= maxCount * 0.6 ? '#2a5aa4' : '#93c5fd';
        const shortName = n.split(' ').slice(-2).join(' ');
        svgBars += `<g>
      <text x="0" y="${y0 + 18}" font-size="11" font-family="Be Vietnam Pro,sans-serif" fill="#4a6080" font-weight="600" dominant-baseline="auto">${shortName}</text>
      <rect x="118" y="${y0 + 4}" width="${Math.max(bw, cnt === 0 ? 0 : 4)}" height="18" rx="4" fill="${barColor}"/>
      <text x="${118 + Math.max(bw, 4) + 6}" y="${y0 + 18}" font-size="11" font-family="IBM Plex Mono,monospace" fill="${cnt === 0 ? '#c0392b' : cnt >= maxCount ? '#16a34a' : '#2a5aa4'}" font-weight="700">${cnt === 0 ? '0' : cnt}</text>
    </g>`;
      });

      // Vòng tròn tiến độ tháng
      const r = 44, cx = 56, cy = 56, circ = 2 * Math.PI * r;
      const dash = circ * pctFilled / 100;
      const pctColor = pctFilled >= 80 ? '#16a34a' : pctFilled >= 50 ? '#2a5aa4' : '#f4a31d';


      const tonightNamesStr = nightToday.length ? nightToday.join(', ') : 'Chưa phân công ca tối';

      document.getElementById('dashWrap').innerHTML = `
  <div class="dsh-tonight-hero">
    <div>
      <div class="dsh-tonight-badge">🌙 CA TRỰC TỐI NAY (17:30 – 22:00)</div>
      <div class="dsh-tonight-names">${btEsc(tonightNamesStr)}</div>
      <div class="dsh-tonight-meta">📌 Đơn vị: Kỹ Thuật Visnam &nbsp;|&nbsp; 🕒 Ca đêm 4.5 giờ &nbsp;|&nbsp; ☀️ Trực CN: ${sunDayToday.length ? sunDayToday.join(', ') : 'Không có'}</div>
    </div>
    <button class="btn btn-primary" onclick="switchTab('t1', document.querySelector('.tab'))">🗓️ Xem lịch trực</button>
  </div>

<style>
.dsh-section{margin-bottom:20px}
.dsh-row{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:16px}
.dsh-row-3{display:grid;grid-template-columns:1fr 1fr 1fr;gap:16px;margin-bottom:16px}
@media(max-width:700px){.dsh-row,.dsh-row-3{grid-template-columns:1fr}}
.dsh-card{background:var(--white);border:1px solid var(--border);border-radius:14px;box-shadow:var(--sh);overflow:hidden}
.dsh-card-title{font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:.7px;color:var(--text3);padding:14px 18px 0}
.dsh-today-head{background:var(--blue-dd);padding:16px 20px;display:flex;align-items:flex-start;gap:14px}
.dsh-today-date{color:#fff}
.dsh-today-day{font-size:13px;font-weight:700;opacity:.75}
.dsh-today-num{font-size:38px;font-weight:900;line-height:1;font-family:'IBM Plex Mono',monospace}
.dsh-today-month{font-size:13px;font-weight:700;opacity:.75}
.dsh-today-info{color:#fff;flex:1}
.dsh-today-title{font-size:15px;font-weight:900;margin-bottom:4px}
.dsh-today-sub{font-size:12px;opacity:.7}
.dsh-today-body{padding:14px 18px}
.dsh-name-tag{display:inline-flex;align-items:center;gap:5px;border-radius:20px;padding:5px 13px;font-size:12.5px;font-weight:700;margin:3px}
.dsh-name-tag.night{background:var(--blue-l);color:var(--blue);border:1.5px solid var(--blue-m)}
.dsh-name-tag.day{background:var(--green-l);color:var(--green);border:1.5px solid var(--green-m)}
.dsh-name-tag.hl{background:#ffe4e1;color:#c0392b;border:1.5px solid #fca5a5}
.dsh-name-tag.empty{background:var(--surface);color:var(--text3);border:1.5px dashed var(--border2)}
.dsh-week-item{display:flex;align-items:center;gap:10px;padding:8px 18px;border-bottom:1px solid var(--border)}
.dsh-week-item:last-child{border-bottom:none}
.dsh-week-item.today-row{background:linear-gradient(90deg,#fef9ee,#fff);border-left:3px solid var(--gold)}
.dsh-week-item.today-row .dsh-week-label{color:var(--gold-d);font-weight:900}
.dsh-week-label{min-width:72px;font-size:12px;font-weight:700;color:var(--text2)}
.dsh-week-tags{display:flex;flex-wrap:wrap;gap:4px;flex:1}
.dsh-mini-tag{font-size:11px;font-weight:600;padding:2px 8px;border-radius:12px}
.dsh-mini-night{background:var(--blue-l);color:var(--blue)}
.dsh-mini-day{background:var(--green-l);color:var(--green)}
.dsh-mini-none{background:var(--surface);color:var(--text3)}
.dsh-kpi-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;padding:14px 18px}
@media(max-width:600px){.dsh-kpi-grid{grid-template-columns:repeat(2,1fr)}}
.dsh-kpi{text-align:center}
.dsh-kpi-val{font-size:24px;font-weight:900;font-family:'IBM Plex Mono',monospace;line-height:1.1}
.dsh-kpi-lbl{font-size:10px;font-weight:700;color:var(--text3);text-transform:uppercase;letter-spacing:.5px;margin-top:3px}
.dsh-staff-bar{padding:4px 18px 14px}
.dsh-bar-row{display:flex;align-items:center;gap:8px;margin-bottom:6px}
.dsh-bar-name{min-width:110px;font-size:12px;font-weight:700;color:var(--text2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dsh-bar-track{flex:1;height:12px;background:var(--border);border-radius:6px;overflow:hidden}
.dsh-bar-fill{height:100%;border-radius:6px;transition:width .4s}
.dsh-bar-count{min-width:28px;font-size:11.5px;font-weight:800;font-family:'IBM Plex Mono',monospace;text-align:right}
.dsh-hl-item{display:flex;align-items:center;gap:10px;padding:8px 18px;border-bottom:1px solid var(--border)}
.dsh-hl-item:last-child{border-bottom:none}
.dsh-hl-badge{background:#c0392b;color:#fff;border-radius:7px;padding:3px 9px;font-size:11.5px;font-weight:800;white-space:nowrap}
.dsh-ring-wrap{display:flex;align-items:center;gap:20px;padding:14px 18px}
.dsh-alert{display:flex;align-items:flex-start;gap:10px;padding:10px 18px;border-bottom:1px solid var(--border)}
.dsh-alert:last-child{border-bottom:none}
.dsh-alert-date{min-width:72px;font-size:11.5px;font-weight:900;color:var(--text2)}
.dsh-alert-main{flex:1;font-size:12.5px;font-weight:700;color:var(--text)}
.dsh-alert-badge{font-size:10px;font-weight:800;padding:3px 8px;border-radius:10px;white-space:nowrap}
.dsh-alert-badge.danger{background:var(--red-l);color:var(--red)}
.dsh-alert-badge.warn{background:var(--gold-l);color:var(--amber)}
.dsh-my-shift{display:flex;align-items:center;gap:12px;padding:11px 18px;border-bottom:1px solid var(--border)}
.dsh-my-shift:last-child{border-bottom:none}
.dsh-my-date{width:42px;height:42px;border-radius:10px;background:var(--blue-l);color:var(--blue);display:flex;flex-direction:column;align-items:center;justify-content:center;font-weight:900}
.dsh-my-date strong{font-size:17px;line-height:1}.dsh-my-date span{font-size:9px}
.dsh-balance{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;padding:14px 18px;border-top:1px solid var(--border)}
.dsh-balance-item{background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:10px;text-align:center}
.dsh-balance-val{font:900 18px 'IBM Plex Mono',monospace;color:var(--blue)}
.dsh-balance-lbl{font-size:9px;font-weight:800;color:var(--text3);text-transform:uppercase;margin-top:3px}
.dsh-fun-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-bottom:16px}
.dsh-fun-card{position:relative;overflow:hidden;background:linear-gradient(145deg,var(--white),var(--surface));
  border:1px solid var(--border);border-radius:14px;padding:16px;box-shadow:var(--sh)}
.dsh-fun-icon{font-size:28px;margin-bottom:7px}.dsh-fun-title{font-size:10px;font-weight:900;color:var(--text3);
  text-transform:uppercase;letter-spacing:.6px}.dsh-fun-name{font-size:14px;font-weight:900;color:var(--text);margin-top:5px}
.dsh-fun-count{font-size:11.5px;font-weight:700;color:var(--blue);margin-top:3px}
@media(max-width:700px){.dsh-fun-grid{grid-template-columns:1fr}.dsh-fun-card{padding:13px 15px}}
@media(max-width:600px){.dsh-balance{grid-template-columns:repeat(2,1fr)}}
</style>

<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:16px;flex-wrap:wrap;gap:10px">
  <div>
    <div style="font-size:20px;font-weight:900;color:var(--text);letter-spacing:-.3px">Tổng Quan Tháng ${m}/${y}</div>
    <div style="font-size:12.5px;color:var(--text3);font-weight:600;margin-top:2px">${DOW_FULL[todayDow]}, ${nowStr} — còn ${daysLeft} ngày trong tháng</div>
  </div>
  <button class="btn btn-primary" onclick="switchTab('t1',document.querySelector('.tab'))">Đến Lịch Trực</button>
</div>

<!-- ROW 1: Hôm nay + Tuần này -->
<div class="dsh-row">

  <!-- HÔM NAY -->
  <div class="dsh-card">
    <div class="dsh-today-head">
      <div class="dsh-today-date">
        <div class="dsh-today-day">${DOW_FULL[todayDow]}</div>
        <div class="dsh-today-num">${todayD}</div>
        <div class="dsh-today-month">${MN_VN[m - 1]} ${y}</div>
      </div>
      <div class="dsh-today-info">
        <div class="dsh-today-title">${todayHl ? `Ngày lễ: ${todayHl.name}` : 'Trực ca tối hôm nay'}</div>
        <div class="dsh-today-sub">${nightToday.length + dayToday.length > 0 ? (nightToday.length + dayToday.length) + ' người đăng ký' : 'Chưa có ai đăng ký'}</div>
      </div>
    </div>
    <div class="dsh-today-body">
      ${todayHl ? `
        <div style="font-size:11px;font-weight:800;color:#b45309;text-transform:uppercase;letter-spacing:.5px;margin-bottom:6px">Trực ngày lễ (07:30–17:30)</div>
        <div style="margin-bottom:10px">${dayToday.length ? dayToday.map(n => `<span class="dsh-name-tag hl">${n}</span>`).join('') : '<span class="dsh-name-tag empty">Chưa có</span>'}</div>
        <div style="font-size:11px;font-weight:800;color:var(--blue);text-transform:uppercase;letter-spacing:.5px;margin-bottom:6px">Trực đêm lễ (17:30–22:00)</div>
        <div>${nightToday.length ? nightToday.map(n => `<span class="dsh-name-tag hl">${n}</span>`).join('') : '<span class="dsh-name-tag empty">Chưa có</span>'}</div>
      `: `
        ${todayDow === 0 && sunDayToday.length ? `<div style="font-size:11px;font-weight:800;color:var(--green);text-transform:uppercase;letter-spacing:.5px;margin-bottom:6px">Trực ngày CN (07:30–17:30)</div><div style="margin-bottom:10px">${sunDayToday.map(n => `<span class="dsh-name-tag day">${n}</span>`).join('')}</div>` : ''}
        <div style="font-size:11px;font-weight:800;color:var(--blue);text-transform:uppercase;letter-spacing:.5px;margin-bottom:6px">Ca tối (17:30–22:00)</div>
        <div>${nightToday.length ? nightToday.map(n => `<span class="dsh-name-tag night">${n}</span>`).join('') : '<span class="dsh-name-tag empty">Chưa có ai đăng ký</span>'}</div>
      `}
    </div>
  </div>

  <!-- TUẦN NÀY -->
  <div class="dsh-card">
    <div class="dsh-card-title">Lịch trực tuần này</div>
    <div style="margin-top:10px">
      ${weekDays.length ? weekDays.map(({ d, dw, hl, night, day, sun, isToday }) => {
        const all = [...new Set([...day, ...sun, ...night])];
        const label = `${DOW_LBL[dw]} ${d}/${m}`;
        return `<div class="dsh-week-item${isToday ? ' today-row' : ''}">
          <div class="dsh-week-label">${label}${hl ? ` <span style="font-size:9px;background:#ffd6d6;color:#c0392b;border-radius:4px;padding:1px 4px;vertical-align:middle">Lễ</span>` : ''}</div>
          <div class="dsh-week-tags">${!all.length
            ? '<span class="dsh-mini-tag dsh-mini-none">Chưa có</span>'
            : [...day.map(n => `<span class="dsh-mini-tag dsh-mini-day">${n.split(' ').pop()}</span>`),
            ...sun.map(n => `<span class="dsh-mini-tag dsh-mini-day">${n.split(' ').pop()}</span>`),
            ...night.map(n => `<span class="dsh-mini-tag dsh-mini-night">${n.split(' ').pop()}</span>`)
            ].join('')
          }</div>
        </div>`;
      }).join('') : '<div style="padding:20px;text-align:center;color:var(--text3);font-size:12px">Không có dữ liệu</div>'}
    </div>
  </div>

</div>

<!-- ROW 2: KPI + Tiến độ -->
<div class="dsh-row">

  <!-- KPI -->
  <div class="dsh-card">
    <div class="dsh-card-title">Thống kê tháng ${m}/${y}</div>
    <div class="dsh-kpi-grid">
      <div class="dsh-kpi">
        <div class="dsh-kpi-val" style="color:var(--blue)">${totCa}</div>
        <div class="dsh-kpi-lbl">Tổng ca</div>
      </div>
      <div class="dsh-kpi">
        <div class="dsh-kpi-val" style="color:var(--teal)">${totNight}</div>
        <div class="dsh-kpi-lbl">Ca tối</div>
      </div>
      <div class="dsh-kpi">
        <div class="dsh-kpi-val" style="color:var(--green)">${totSun}</div>
        <div class="dsh-kpi-lbl">Ngày CN</div>
      </div>
      <div class="dsh-kpi">
        <div class="dsh-kpi-val" style="color:#c0392b">${totHL}</div>
        <div class="dsh-kpi-lbl">Trực lễ</div>
      </div>
    </div>
    <div style="border-top:1px solid var(--border);padding:12px 18px;display:flex;align-items:center;gap:16px">
      <div>
        <svg width="112" height="112" viewBox="0 0 112 112">
          <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#e2e8f0" stroke-width="10"/>
          <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${pctColor}" stroke-width="10"
            stroke-dasharray="${dash.toFixed(1)} ${(circ - dash).toFixed(1)}"
            stroke-dashoffset="${(circ / 4).toFixed(1)}" stroke-linecap="round"/>
          <text x="${cx}" y="${cy - 6}" text-anchor="middle" font-size="18" font-weight="900" fill="${pctColor}" font-family="IBM Plex Mono,monospace">${pctFilled}%</text>
          <text x="${cx}" y="${cy + 12}" text-anchor="middle" font-size="9" fill="#8ea5c0" font-family="Be Vietnam Pro,sans-serif" font-weight="700">PHỦ LỊCH</text>
        </svg>
      </div>
      <div>
        <div style="font-size:13px;font-weight:700;color:var(--text);margin-bottom:4px">${daysWithShift}/${days} ngày có trực</div>
        <div style="font-size:12px;color:var(--text3);font-weight:600">${days - daysWithShift} ngày chưa có người đăng ký</div>
        <div style="font-size:12px;color:var(--text3);font-weight:600;margin-top:4px">${daysLeft} ngày còn lại trong tháng</div>
        ${upcomingHL.length ? `<div style="margin-top:8px;font-size:11.5px;font-weight:700;color:#c0392b">Lễ sắp tới: ${upcomingHL[0].hl.name} (${upcomingHL[0].d}/${m})</div>` : ''}
      </div>
    </div>
  </div>

  <!-- SỐ CA TỪNG NGƯỜI -->
  <div class="dsh-card">
    <div class="dsh-card-title">Số ca đã đăng ký</div>
    <div class="dsh-staff-bar" style="margin-top:10px">
      ${sortedStaff.map(n => {
        const cnt = staffCounts[n];
        const pct = Math.round(cnt / maxCount * 100);
        const color = cnt === 0 ? '#e2e8f0' : cnt >= maxCount ? '#16a34a' : cnt >= maxCount * 0.6 ? '#2a5aa4' : '#93c5fd';
        const textColor = cnt === 0 ? 'var(--red)' : cnt >= maxCount ? 'var(--green)' : 'var(--blue)';
        const shortName = n.split(' ').slice(-2).join(' ');
        return `<div class="dsh-bar-row">
          <div class="dsh-bar-name" title="${n}">${shortName}</div>
          <div class="dsh-bar-track"><div class="dsh-bar-fill" style="width:${pct}%;background:${color}"></div></div>
          <div class="dsh-bar-count" style="color:${textColor}">${cnt || '—'}</div>
        </div>`;
      }).join('')}
    </div>
  </div>

</div>

<!-- THỐNG KÊ VUI TRONG THÁNG -->
<div class="dsh-fun-grid">
  <div class="dsh-fun-card">
    <div class="dsh-fun-icon">☀️</div>
    <div class="dsh-fun-title">Vua Chủ nhật</div>
    <div class="dsh-fun-name">${sundayWinnerCount ? sundayWinner : 'Chưa có dữ liệu'}</div>
    <div class="dsh-fun-count">${sundayWinnerCount ? sundayWinnerCount + ' ca Chủ nhật' : 'Chưa có ca Chủ nhật'}</div>
  </div>
  <div class="dsh-fun-card">
    <div class="dsh-fun-icon">🔄</div>
    <div class="dsh-fun-title">Linh hoạt nhất tháng</div>
    <div class="dsh-fun-name">${swapWinnerCount ? swapWinner : 'Chưa có dữ liệu'}</div>
    <div class="dsh-fun-count">${swapWinnerCount ? swapWinnerCount + ' lần đổi/xin/nhận ca' : 'Chưa có giao dịch ca'}</div>
  </div>
  <div class="dsh-fun-card">
    <div class="dsh-fun-icon">🤝</div>
    <div class="dsh-fun-title">Cặp đổi ca ăn ý</div>
    <div class="dsh-fun-name">${bestPair}</div>
    <div class="dsh-fun-count">${bestPairCount ? bestPairCount + ' lần đổi hai chiều' : 'Chưa có lượt đổi hai chiều'}</div>
  </div>
</div>

<!-- ROW 3: CẢNH BÁO VẬN HÀNH + LỊCH CỦA TÔI -->
<div class="dsh-row">
  <div class="dsh-card">
    <div class="dsh-card-title" style="padding-bottom:10px;border-bottom:1px solid var(--border)">
      Cần xử lý sớm
      <span style="float:right;color:${coverageAlerts.length ? 'var(--red)' : 'var(--green)'}">${coverageAlerts.length} cảnh báo</span>
    </div>
    ${coverageAlerts.length
          ? coverageAlerts.slice(0, 8).map(a => `<div class="dsh-alert">
          <div class="dsh-alert-date">${DOW_LBL[a.dw]}, ${a.d}/${m}</div>
          <div class="dsh-alert-main">${a.hl ? `🎌 ${a.hl.name} — ` : ''}${a.label}</div>
          <span class="dsh-alert-badge ${a.level}">${a.level === 'danger' ? 'CHƯA CÓ NGƯỜI' : 'ÍT NGƯỜI'}</span>
        </div>`).join('')
          : '<div class="dash-empty">✅ Các ca sắp tới đều đã có người đăng ký.</div>'}
    ${coverageAlerts.length > 8 ? `<div style="padding:9px 18px;font-size:11.5px;color:var(--text3);font-weight:700">Còn ${coverageAlerts.length - 8} cảnh báo khác trong tháng.</div>` : ''}
  </div>

  <div class="dsh-card">
    <div class="dsh-card-title" style="padding-bottom:10px;border-bottom:1px solid var(--border)">Lịch sắp tới của tôi</div>
    ${!myLink
          ? '<div class="dash-empty">Tài khoản chưa liên kết với KTV.</div>'
          : myUpcoming.length
            ? myUpcoming.slice(0, 6).map(s => `<div class="dsh-my-shift">
            <div class="dsh-my-date"><strong>${s.d}</strong><span>THÁNG ${m}</span></div>
            <div style="flex:1">
              <div style="font-size:12.5px;font-weight:800;color:var(--text)">${DOW_FULL[s.dw]}${s.hl ? ` — ${s.hl.name}` : ''}</div>
              <div style="font-size:11.5px;color:var(--text3);font-weight:700;margin-top:3px">${s.types.join(' • ')}</div>
            </div>
          </div>`).join('')
            : '<div class="dash-empty">Bạn chưa có ca nào từ hôm nay đến cuối tháng.</div>'}
  </div>
</div>

<!-- CÂN BẰNG PHÂN CA -->
<div class="dsh-card dsh-section">
  <div class="dsh-card-title">Cân bằng tải trong đội</div>
  <div class="dsh-balance">
    <div class="dsh-balance-item"><div class="dsh-balance-val">${avgCa.toFixed(1)}</div><div class="dsh-balance-lbl">Ca trung bình/KTV</div></div>
    <div class="dsh-balance-item"><div class="dsh-balance-val" style="color:var(--green)">${minCa}</div><div class="dsh-balance-lbl">Ít ca nhất</div></div>
    <div class="dsh-balance-item"><div class="dsh-balance-val" style="color:var(--amber)">${maxCaActual}</div><div class="dsh-balance-lbl">Nhiều ca nhất</div></div>
    <div class="dsh-balance-item"><div class="dsh-balance-val" style="color:${noShiftStaff.length ? 'var(--red)' : 'var(--green)'}">${noShiftStaff.length}</div><div class="dsh-balance-lbl">KTV chưa có ca</div></div>
  </div>
  ${noShiftStaff.length ? `<div style="padding:0 18px 14px;font-size:12px;color:var(--red);font-weight:700">Chưa có ca: ${noShiftStaff.join(', ')}</div>` : ''}
</div>

${upcomingHL.length ? `
<!-- NGÀY LỄ SẮP TỚI -->
<div class="dsh-card dsh-section">
  <div class="dsh-card-title" style="padding-bottom:10px;border-bottom:1px solid var(--border)">Ngày lễ trong tháng</div>
  ${upcomingHL.slice(0, 4).map(({ d, hl }) => `
    <div class="dsh-hl-item">
      <span class="dsh-hl-badge">${DOW_LBL[dowOf(y, m, d)]}, ${d}/${m}</span>
      <div style="flex:1">
        <div style="font-size:13px;font-weight:800;color:var(--text)">${hl.name}</div>
        <div style="font-size:11.5px;color:var(--text3);font-weight:600;margin-top:2px">Hệ số ×${hl.mult || 1.5} — Trực ngày: 8h×${hl.mult || 1.5} / Trực đêm: 4,5h×${hl.mult || 1.5}</div>
      </div>
      <span style="font-size:11px;font-weight:700;padding:3px 9px;border-radius:6px;background:${hl.mult === '2' ? 'var(--red-l)' : hl.mult === '1' ? 'var(--green-l)' : 'var(--gold-l)'};color:${hl.mult === '2' ? 'var(--red)' : hl.mult === '1' ? 'var(--green)' : 'var(--amber)'}">×${hl.mult || 1.5}</span>
    </div>
  `).join('')}
</div>`: ''}
`;
    }

    const ICON_CATS = {
      'Ký hiệu': ['💯', '🎯', '🏆', '👑', '💎', '🌟', '⭐', '✨', '🔥', '⚡', '💥', '🌀',
        '💠', '🎪', '🎭', '🎲', '🃏', '🔑', '🛡️', '🎖️', '🏅', '🎗️', '🔮', '🧿'],
      'Kỹ thuật': ['🔧', '🔩', '🔌', '💡', '⚙️', '🛠️', '📡', '🔬', '💻', '🖥️', '📟', '🔋',
        '🖨️', '⌨️', '🖱️', '📺', '📷', '🎥', '📻', '🔭', '🧪', '🧲', '⚗️', '🔐'],
      'Thiên nhiên': ['🌸', '🌺', '🌻', '🌹', '🍀', '🌿', '🍃', '🌊', '🌙', '☀️', '⛅', '🌈',
        '❄️', '🌴', '🌵', '🍁', '🌾', '🌋', '⛰️', '🌏', '🌍', '☁️', '🌤️', '🌦️'],
      'Động vật': ['🐢', '🦁', '🐯', '🐻', '🦊', '🐺', '🦅', '🦉', '🐉', '🦋', '🐬', '🦈', '🦎',
        '🦚', '🦜', '🐧', '🦝', '🦔', '🦕', '🦖', '🐊', '🦂', '🐙', '🦑', '🐲'],
      'Hình học': ['⬛', '⬜', '🔷', '🔶', '🔹', '🔸', '🟥', '🟧', '🟨', '🟩', '🟦', '🟪',
        '🔴', '🟠', '🟡', '🔲', '🔳', '▪️', '◾', '💠', '🔵', '🟤', '⚫', '⚪'],
      'Thể thao': ['⚽', '🏀', '🏈', '⚾', '🎾', '🏐', '🎱', '🏓', '🏸', '🥊', '🥋', '🎽',
        '🛹', '🏋️', '🤸', '⛷️', '🏊', '🚴', '🤺', '🥇', '🥈', '🥉', '🏆', '🎿'],
      'Mặt & người': ['😎', '🤩', '😈', '👿', '🤖', '👾', '🎃', '💀', '👻', '🤡', '🦸', '🦹',
        '🧙', '🧟', '🧛', '🥷', '🤠', '🫡', '🦄', '🐲', '🎅', '🧑‍🚀', '👨‍🔧', '🧑‍🔬'],
      'Du lịch': ['✈️', '🚀', '🛸', '🚗', '🏎️', '🚂', '⛵', '🚁', '🏝️', '🗼', '🗽', '🏰',
        '🎡', '🎢', '🌃', '🌆', '🌉', '🧭', '🗺️', '⛺', '🏕️', '🌄', '🎑', '🏔️'],
      'Haha': ['🇻🇳', '🇺🇸', '🇯🇵', '🇰🇷', '🇨🇳', '🇫🇷', '🇩🇪', '🇬🇧', '🇦🇺', '🇹🇭', '🇸🇬', '🇮🇹',
        '😂', '🤣', '😹', '🙈', '🙉', '🙊', '🤪', '🥸', '🤡', '👽', '🐸', '🦆'],
    };
    let _iconPickerStaff = null;
    let _iconActiveCat = 'Ký hiệu';

    function openIconPicker(idx) {
      const targetStaff = window._staff[idx];
      const isOwnIcon = !!targetStaff && targetStaff === myStaffLink();
      if (!isOwnIcon && !hasPerm('staff.edit')) {
        showToast('Bạn chỉ có thể thay icon của chính mình.', 'warn');
        return;
      }
      _iconPickerStaff = targetStaff;
      document.getElementById('modalIconTitle').textContent =
        'Chọn icon cho: ' + _iconPickerStaff;
      _iconActiveCat = 'Ký hiệu';
      renderIconCatTabs();
      renderIconGrid();
      document.getElementById('modalIcon').classList.remove('hidden');
    }

    function renderIconCatTabs() {
      document.getElementById('iconCatTabs').innerHTML =
        Object.keys(ICON_CATS).map(cat => `
      <button class="btn btn-sm ${_iconActiveCat === cat ? 'btn-primary' : ''}" 
        onclick="switchIconCat('${cat}')">${cat}</button>
    `).join('');
    }

    function switchIconCat(cat) {
      _iconActiveCat = cat;
      renderIconCatTabs();
      renderIconGrid();
    }

    function renderIconGrid() {
      const current = window._iconMap?.[_iconPickerStaff] || null;
      document.getElementById('iconCurrentPreview').textContent = current || '✓ (mặc định)';
      const grid = document.getElementById('iconPickerGrid');
      grid.innerHTML = '';

      // Ô reset về mặc định
      const resetDiv = document.createElement('div');
      resetDiv.title = 'Về mặc định ✓';
      resetDiv.style.cssText = `width:44px;height:44px;display:flex;align-items:center;
    justify-content:center;font-size:14px;font-weight:900;border-radius:8px;cursor:pointer;
    transition:all .12s;color:var(--text2);
    border:${!current ? '2px solid var(--blue)' : '1px solid var(--border2)'};
    background:${!current ? 'var(--blue-l)' : 'var(--surface)'}`;
      resetDiv.textContent = '✓';
      resetDiv.onclick = () => resetIcon();
      resetDiv.onmouseenter = () => { resetDiv.style.background = 'var(--blue-l)'; };
      resetDiv.onmouseleave = () => { resetDiv.style.background = !current ? 'var(--blue-l)' : 'var(--surface)'; };
      grid.appendChild(resetDiv);

      ICON_CATS[_iconActiveCat].forEach(ic => {
        const div = document.createElement('div');
        div.textContent = ic;
        div.title = ic;
        const isActive = ic === current;
        div.style.cssText = `width:44px;height:44px;display:flex;align-items:center;
      justify-content:center;font-size:22px;border-radius:8px;cursor:pointer;
      transition:all .12s;
      border:${isActive ? '2px solid var(--blue)' : '1px solid var(--border2)'};
      background:${isActive ? 'var(--blue-l)' : 'var(--surface)'}`;
        div.onmouseenter = () => { div.style.background = 'var(--blue-l)'; div.style.transform = 'scale(1.1)'; };
        div.onmouseleave = () => { div.style.background = isActive ? 'var(--blue-l)' : 'var(--surface)'; div.style.transform = 'scale(1)'; };
        div.onclick = () => selectIcon(ic);
        grid.appendChild(div);
      });
    }

    function selectIcon(ic) {
      if (!_iconPickerStaff) return;
      if (_iconPickerStaff !== myStaffLink() && !hasPerm('staff.edit')) return;
      if (!window._iconMap) window._iconMap = {};
      window._iconMap[_iconPickerStaff] = ic;
      if (window._saveIconMap) window._saveIconMap();
      renderIconGrid();
      renderStaff();
      // Cập nhật matrix real-time không cần rebuild toàn bộ
      _patchAllCellsIcon(_iconPickerStaff);
      updateMyIconBtn();
      showToast(`Đã đặt icon ${ic} cho ${_iconPickerStaff}`, 'success');
    }

    function resetIcon() {
      if (!_iconPickerStaff) return;
      if (_iconPickerStaff !== myStaffLink() && !hasPerm('staff.edit')) return;
      if (window._iconMap) delete window._iconMap[_iconPickerStaff];
      if (window._saveIconMap) window._saveIconMap();
      renderIconGrid();
      renderStaff();
      _patchAllCellsIcon(_iconPickerStaff);
      updateMyIconBtn();
      showToast('Đã về icon mặc định ✓', 'info');
    }

    function _patchAllCellsIcon(name) {
      const m = gM(), y = gY();
      const days = daysIn(y, m);
      const icon = window._iconMap?.[name] || '✓';

      for (let d = 1; d <= days; d++) {
        const td = document.getElementById(cellId(name, d));
        if (!td) continue;

        const hl = getHolidayForDate(y, m, d);
        const ds = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

        if (hl) {
          // Ngày lễ: kiểm tra có đăng ký trực đêm không
          const isNightHl = isHlNightReg(m, y, ds, name);
          if (isNightHl) {
            td.innerHTML = `<div class="chk toicn" style="font-size:14px">🌙${icon}</div>`;
          }
          // Nếu không đăng ký thì giữ 🎌, không thay đổi
        } else {
          // Ngày thường: lấy type từ data
          const type = getC(m, y, name, d);
          if (type) {
            td.innerHTML = `<div class="chk ${type}">${icon}</div>`;
          }
          // Nếu không có ca thì ô trống, không thay đổi
        }
      }
    }

    function openMyIconPicker() {
      const link = myStaffLink();
      if (!link) {
        dlgAlert('Tài khoản chưa liên kết KTV. Liên hệ Admin.',
          { title: 'Chưa liên kết', icon: '⚠️', iconCls: 'ic-warn' });
        return;
      }
      const idx = window._staff.indexOf(link);
      if (idx < 0) {
        dlgAlert('Không tìm thấy KTV trong danh sách.',
          { title: 'Lỗi', icon: '❌', iconCls: 'ic-danger' });
        return;
      }
      openIconPicker(idx);
    }

    function updateMyIconBtn() {
      const link = myStaffLink();
      const btn = document.getElementById('btnMyIcon');
      const preview = document.getElementById('myIconPreview');
      if (!btn) return;
      if (link) {
        btn.style.display = '';
        if (preview) preview.textContent = window._iconMap?.[link] || '✓';
      } else {
        btn.style.display = 'none';
      }
    }
    window._patchAllCellsIconFn = _patchAllCellsIcon;
    window._updateMyIconBtnFn = updateMyIconBtn;
    window._renderStaffFn = renderStaff;
