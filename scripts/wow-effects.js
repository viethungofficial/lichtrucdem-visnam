    (function () {
      function spawnSparks(container, x, y) {
        const colors = ['#fde68a', '#fff8dd', '#f4a31d'];
        for (let i = 0; i < 7; i++) {
          const s = document.createElement('span');
          s.className = 'wow-spark';
          const angle = (Math.PI * 2 * i / 7) + Math.random() * 0.5;
          const dist = 22 + Math.random() * 18;
          s.style.setProperty('--sx', Math.cos(angle) * dist + 'px');
          s.style.setProperty('--sy', Math.sin(angle) * dist + 'px');
          s.style.left = x + 'px';
          s.style.top = y + 'px';
          s.style.background = colors[i % colors.length];
          container.appendChild(s);
          setTimeout(() => s.remove(), 550);
        }
      }

      function initWowEffects() {
        const wrap = document.getElementById('mxWrap');
        if (!wrap) return;

        const beamH = document.createElement('div');
        beamH.className = 'wow-beam';
        const beamV = document.createElement('div');
        beamV.className = 'wow-beam wow-beam-v';
        const dot = document.createElement('div');
        dot.className = 'wow-crosshair-dot';
        wrap.appendChild(beamH);
        wrap.appendChild(beamV);
        wrap.appendChild(dot);
        wrap._wowBeamH = beamH;
        wrap._wowBeamV = beamV;
        wrap._wowDot = dot;

        if (wrap.dataset.wowBound) return;
        wrap.dataset.wowBound = '1';

        wrap.addEventListener('click', function (e) {
          const td = e.target.closest('td.dc');
          if (!td || td.classList.contains('no-edit')) return;

          const rect = td.getBoundingClientRect();
          const cx = e.clientX - rect.left, cy = e.clientY - rect.top;

          const ripple = document.createElement('span');
          ripple.className = 'wow-ripple';
          const size = Math.max(rect.width, rect.height) * 1.6;
          ripple.style.width = ripple.style.height = size + 'px';
          ripple.style.left = (cx - size / 2) + 'px';
          ripple.style.top = (cy - size / 2) + 'px';
          td.style.overflow = 'visible';
          td.appendChild(ripple);
          setTimeout(() => ripple.remove(), 700);

          spawnSparks(td, cx, cy);

          td.classList.add('wow-pop');
          setTimeout(() => td.classList.remove('wow-pop'), 500);

          const tr = td.closest('tr');
          if (!tr) return;
          tr.classList.add('wow-flash-row');
          setTimeout(() => tr.classList.remove('wow-flash-row'), 800);

          const allTds = Array.from(tr.querySelectorAll('td'));
          const colIdx = allTds.indexOf(td);
          const tbody = wrap.querySelector('tbody.rows');
          if (tbody && colIdx >= 0) {
            tbody.querySelectorAll('tr').forEach(row => {
              const cell = row.querySelectorAll('td')[colIdx];
              if (cell) {
                cell.classList.add('wow-flash-col');
                setTimeout(() => cell.classList.remove('wow-flash-col'), 800);
              }
            });
          }
        });

        wrap.addEventListener('mousemove', function (e) {
          const td = e.target.closest('td.dc, td.nm');
          const bH = wrap._wowBeamH, bV = wrap._wowBeamV, dot = wrap._wowDot;
          if (!td || !bH || !bV) {
            bH && bH.classList.remove('show');
            bV && bV.classList.remove('show');
            dot && dot.classList.remove('show');
            return;
          }
          const table = wrap.querySelector('table.mx');
          if (!table) return;
          const wrapRect = wrap.getBoundingClientRect();
          const tdRect = td.getBoundingClientRect();

          bH.style.top = (tdRect.top - wrapRect.top) + 'px';
          bH.style.left = '0px';
          bH.style.width = table.offsetWidth + 'px';
          bH.style.height = tdRect.height + 'px';
          bH.classList.add('show');

          bV.style.left = (tdRect.left - wrapRect.left + wrap.scrollLeft) + 'px';
          bV.style.top = '0px';
          bV.style.width = tdRect.width + 'px';
          bV.style.height = table.offsetHeight + 'px';
          bV.classList.add('show');

          if (td.classList.contains('dc')) {
            dot.style.left = (tdRect.left - wrapRect.left + wrap.scrollLeft + tdRect.width / 2) + 'px';
            dot.style.top = (tdRect.top - wrapRect.top + tdRect.height / 2) + 'px';
            dot.classList.add('show');
          } else {
            dot.classList.remove('show');
          }
        });

        wrap.addEventListener('mouseleave', function () {
          wrap._wowBeamH && wrap._wowBeamH.classList.remove('show');
          wrap._wowBeamV && wrap._wowBeamV.classList.remove('show');
          wrap._wowDot && wrap._wowDot.classList.remove('show');
        });
      }

      function patchRenderMatrix() {
        if (typeof window.renderMatrix === 'function' && !window.renderMatrix.__wowPatched) {
          const orig = window.renderMatrix;
          window.renderMatrix = function (...args) {
            const r = orig.apply(this, args);
            requestAnimationFrame(initWowEffects);
            return r;
          };
          window.renderMatrix.__wowPatched = true;
        } else if (typeof window.renderMatrix !== 'function') {
          setTimeout(patchRenderMatrix, 300);
        }
      }
      patchRenderMatrix();
    })();
