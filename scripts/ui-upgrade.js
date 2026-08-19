    /* ============================================================
       Bổ sung Grid 2 cột cho khu vực Đổi Ca (không đổi logic gốc)
       Cách hoạt động: sau mỗi lần renderSwapPanel() gốc chạy xong,
       ta bọc các .swap-card / .swap-open-card liên tiếp trong 1
       div.swap-grid-2col để hiển thị dạng lưới 2 cột hiện đại.
       ============================================================ */
    (function () {
      function wrapIntoGrid(containerId) {
        const container = document.getElementById(containerId);
        if (!container) return;
        // Với mỗi "khối" (div con trực tiếp chứa nhiều card), gom card lại thành grid
        container.querySelectorAll(':scope > div').forEach(block => {
          const cards = Array.from(block.children).filter(el =>
            el.classList && (el.classList.contains('swap-card') || el.classList.contains('swap-open-card'))
          );
          if (cards.length >= 2 && !block.classList.contains('swap-grid-2col')) {
            // Tạo grid wrapper, giữ lại tiêu đề section-title đứng trước card đầu tiên
            const grid = document.createElement('div');
            grid.className = 'swap-grid-2col';
            cards.forEach(c => grid.appendChild(c));
            block.appendChild(grid);
          }
        });
      }

      function enhanceSwapAndArrows() {
        wrapIntoGrid('swapIncoming');
        wrapIntoGrid('swapOutgoing');
        wrapIntoGrid('swapHistory');
        // Chèn mũi tên hoán đổi vào giữa .swap-shift-grid nếu có đúng 2 hộp con
        document.querySelectorAll('.swap-shift-grid').forEach(grid => {
          if (grid.dataset.arrowed) return;
          const boxes = grid.querySelectorAll(':scope > .swap-shift-box');
          if (boxes.length === 2 && !grid.querySelector('.swap-shift-arrow')) {
            const arrow = document.createElement('div');
            arrow.className = 'swap-shift-arrow';
            arrow.textContent = '➔';
            boxes[0].after(arrow);
            grid.dataset.arrowed = '1';
          }
        });
      }

      // Hook vào hàm renderSwapPanel gốc (nếu tồn tại) mà không sửa file gốc
      const trySetup = () => {
        if (typeof window.renderSwapPanel === 'function' && !window.renderSwapPanel.__uiPatched) {
          const original = window.renderSwapPanel;
          window.renderSwapPanel = function (...args) {
            const r = original.apply(this, args);
            requestAnimationFrame(enhanceSwapAndArrows);
            return r;
          };
          window.renderSwapPanel.__uiPatched = true;
        } else if (typeof window.renderSwapPanel !== 'function') {
          setTimeout(trySetup, 300);
        }
      };
      trySetup();

      // Cũng chạy 1 lần khi DOM sẵn sàng, phòng khi panel đã render trước khi patch load
      document.addEventListener('DOMContentLoaded', () => setTimeout(enhanceSwapAndArrows, 600));
    })();
