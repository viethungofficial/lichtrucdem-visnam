import {
  gameDb,
  ensureAuth,
  ensureWallet,
  safeKey,
  normalizeProfile,
} from '../../game-firebase.js?v=20260810-rules-audit-2';
import {
  ref,
  get,
  set,
  runTransaction,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js';

const COOLDOWN_MS = 4 * 60 * 60 * 1000;
const FREE_SPIN_WINDOW_MS = 24 * 60 * 60 * 1000;
const DAILY_FREE_SPINS = 3;
// Tổng trọng số = 1.000 để mỗi đơn vị tương ứng chính xác 0,1%.
const REWARDS = [
  { value: 50, weight: 150 },
  { value: 100, weight: 140 },
  { value: 200, weight: 130 },
  { value: 300, weight: 120 },
  { value: 500, weight: 110 },
  { value: 800, weight: 105 },
  { value: 1000, weight: 100 },
  { value: 2000, weight: 90 },
  { value: 5000, weight: 55, jackpot: true },
];
const COLORS = [
  '#f2a415',
  '#e75151',
  '#1a9ad6',
  '#38a96b',
  '#8755c7',
  '#ef7625',
  '#1479c9',
  '#d0559d',
  '#e5b514',
];
let mountedId = '';
let timer = null;
let wallet = null;
let spinning = false;
let rotation = 0;
let lastResult = null;
let serverOffsetMs = 0;
let serverClockReady = false;

const $ = (id) => document.getElementById(id);
const serverNow = () => Date.now() + serverOffsetMs;
const canSpinWheel = () => window.canSpinVisCoinWheel?.() === true;

async function syncServerClock() {
  try {
    const snapshot = await get(ref(gameDb, '.info/serverTimeOffset'));
    serverOffsetMs = Number(snapshot.val()) || 0;
  } catch (error) {
    // Some stricter RTDB deployments deny reads from the special .info path.
    // Falling back here is safe because the wallet write is still validated
    // against Firebase Rules' server-side `now` value.
    serverOffsetMs = 0;
    console.warn('Firebase server clock unavailable; using local clock:', error);
  }
  serverClockReady = true;
  return serverNow();
}
const profile = () => {
  const player = window.getGamePlayerProfile?.();
  return {
    accountId: player?.accountId || '',
    name: player?.name || 'KTV',
    avatar: player?.avatar || '',
    isAdmin: player?.isAdmin === true,
  };
};

function formatWait(ms) {
  if (ms <= 0) return 'Sẵn sàng quay';
  const total = Math.ceil(ms / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return `Còn ${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function dayKey(timestamp = serverNow()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(timestamp));
  const values = Object.fromEntries(
    parts.map((part) => [part.type, part.value])
  );
  return `${values.year}-${values.month}-${values.day}`;
}

function dailyFreeSpinsLeft(current = wallet) {
  const windowStartedAt = Number(current?.rescueWindowStartedAt || 0);
  if (
    !current ||
    !windowStartedAt ||
    serverNow() >= windowStartedAt + FREE_SPIN_WINDOW_MS
  )
    return DAILY_FREE_SPINS;
  return Math.max(
    0,
    DAILY_FREE_SPINS - (Number(current.rescueWindowSpinsUsed) || 0)
  );
}

function remainingMs() {
  if (dailyFreeSpinsLeft() > 0) return 0;
  return Math.max(
    0,
    Number(wallet?.lastRescueSpinAt || 0) + COOLDOWN_MS - serverNow()
  );
}

function updateStatus() {
  const remaining = remainingMs();
  const freeSpins = dailyFreeSpinsLeft();
  const status = $('viscoinWheelStatus');
  const button = $('viscoinWheelSpinBtn');
  if (status) {
    status.textContent = spinning
      ? 'Vòng quay đang chạy…'
      : lastResult && serverNow() - lastResult.at < 10000
        ? `✓ Đã cộng +${lastResult.reward.toLocaleString('vi-VN')} VisCoin · Số dư ${lastResult.balance.toLocaleString('vi-VN')}`
      : freeSpins > 0
        ? `Sẵn sàng quay • Còn ${freeSpins}/${DAILY_FREE_SPINS} lượt miễn phí/24 giờ`
        : formatWait(remaining);
  }
  if (button) {
    button.disabled = spinning || remaining > 0;
    button.textContent =
      remaining > 0
        ? '⏳ Chờ lượt kế tiếp'
        : freeSpins > 0
          ? `QUAY NGAY (${freeSpins} LƯỢT)`
          : 'QUAY NGAY';
  }
}

function render(container) {
  const segmentAngle = 360 / REWARDS.length;
  const gradient = REWARDS.map((_, index) => {
    const start = index * segmentAngle;
    return `${COLORS[index]} ${start}deg ${start + segmentAngle}deg`;
  }).join(',');
  container.innerHTML = `
    <section class="viscoin-wheel-event">
      <div class="viscoin-wheel-copy">
        <span class="viscoin-event-kicker">🎉 SỰ KIỆN CỨU TRỢ VISCOIN</span>
        <h3>Vòng Xoay May Mắn</h3>
        <p>Mỗi chu kỳ 24 giờ có 3 lượt miễn phí. Dùng hết thì cứ sau 4 giờ sẽ được quay thêm 1 lần.</p>
        <div class="viscoin-reward-list">${REWARDS.map((reward) => `<span class="${reward.jackpot ? 'jackpot' : ''}">${reward.jackpot ? '💎 JACKPOT' : 'Ⓥ'} ${reward.value}</span>`).join('')}</div>
      </div>
      <div class="viscoin-wheel-area">
        <div class="viscoin-wheel-pointer">▼</div>
        <div class="viscoin-wheel" id="viscoinWheelDisc" style="background:conic-gradient(${gradient})">
          ${REWARDS.map((reward, index) => {
            // conic-gradient lấy 0° ở đỉnh vòng tròn, còn transform:rotate()
            // lấy 0° ở hướng 3 giờ. Trừ 90° để nhãn nằm đúng lát thưởng.
            const labelAngle = index * segmentAngle + segmentAngle / 2 - 90;
            return `<span class="${reward.jackpot ? 'jackpot' : ''}" style="--wheel-rot:${labelAngle}deg"><b>${reward.value}</b></span>`;
          }).join('')}
          <i><small>VIS</small><b>COIN</b></i>
        </div>
      </div>
      <div class="viscoin-wheel-action">
        <strong id="viscoinWheelStatus">Đang kiểm tra lượt quay…</strong>
        <button type="button" id="viscoinWheelSpinBtn" disabled>QUAY NGAY</button>
        <small>Phần thưởng cộng thẳng vào ví · Jackpot 5.000 Coin</small>
      </div>
    </section>`;
  $('viscoinWheelSpinBtn')?.addEventListener('click', spin);
}

function randomIndex() {
  const bytes = new Uint32Array(1);
  crypto.getRandomValues(bytes);
  const totalWeight = REWARDS.reduce((sum, reward) => sum + reward.weight, 0);
  let roll = bytes[0] % totalWeight;
  for (let index = 0; index < REWARDS.length; index++) {
    roll -= REWARDS[index].weight;
    if (roll < 0) return index;
  }
  return 0;
}

async function claimReward(index) {
  if (!canSpinWheel())
    throw new Error('Bạn chưa được cấp quyền quay Vòng Xoay May Mắn.');
  const user = await ensureAuth();
  const player = normalizeProfile(profile(), user.uid);
  const walletKey = safeKey(player.accountId);
  // Cooldown and day boundaries must follow Firebase's clock. Using the
  // device clock allowed a player to move time forward and receive spins
  // that had not actually become available yet.
  const now = await syncServerClock();
  const today = dayKey(now);
  const reward = REWARDS[index].value;
  let errorMessage = '';
  const result = await runTransaction(
    ref(gameDb, `coinSystem/wallets/${walletKey}`),
    (current) => {
      if (!current) {
        errorMessage = 'Không tìm thấy ví VisCoin.';
        return;
      }
      const previousSpinAt = Number(current.lastRescueSpinAt || 0);
      if (previousSpinAt > now + 10000) {
        errorMessage = 'Dữ liệu lượt quay có thời gian tương lai. Vui lòng báo quản trị viên.';
        return;
      }
      const previousWindowAt = Number(current.rescueWindowStartedAt || 0);
      const windowExpired =
        !previousWindowAt || now >= previousWindowAt + FREE_SPIN_WINDOW_MS;
      const usedInWindow = windowExpired
        ? 0
        : Math.max(0, Number(current.rescueWindowSpinsUsed) || 0);
      const isDailyFreeSpin = usedInWindow < DAILY_FREE_SPINS;
      const nextAt = Number(current.lastRescueSpinAt || 0) + COOLDOWN_MS;
      if (!isDailyFreeSpin && nextAt > now) {
        errorMessage = `Chưa đến lượt quay. ${formatWait(nextAt - now)}.`;
        return;
      }
      if (!current.unlimited)
        current.balance = Math.max(0, Number(current.balance) || 0) + reward;
      current.lastRescueSpinAt = now;
      current.lastRescueReward = reward;
      current.rescueWindowStartedAt = windowExpired ? now : previousWindowAt;
      current.rescueWindowSpinsUsed = usedInWindow + 1;
      // Keep legacy fields for older clients during the rollout. Security no
      // longer relies on the device-derived calendar day.
      current.rescueSpinDay = today;
      current.rescueDailySpinsUsed = usedInWindow + 1;
      current.name = player.name;
      current.avatar = player.avatar;
      current.updatedAt = now;
      return current;
    }
  );
  if (!result.committed)
    throw new Error(errorMessage || 'Không thể nhận lượt quay lúc này.');
  wallet = result.snapshot.val();
  document.querySelectorAll('[data-viscoin-balance]').forEach((element) => {
    element.textContent = wallet.unlimited
      ? '∞ VisCoin'
      : `${Math.max(0, Number(wallet.balance) || 0).toLocaleString('vi-VN')} VisCoin`;
  });
  window.dispatchEvent(
    new CustomEvent('viscoin:wallet-updated', { detail: { wallet } })
  );
  const spinId = `rescue_${walletKey}_${now}`;
  await set(ref(gameDb, `coinSystem/transactions/${spinId}`), {
    id: spinId,
    accountId: player.accountId,
    name: player.name,
    type: 'rescue_wheel',
    gameType: 'event',
    delta: wallet.unlimited ? 0 : reward,
    balanceAfter: wallet.unlimited ? null : Number(wallet.balance) || 0,
    createdAt: now,
  }).catch(() => {});
  return reward;
}

async function spin() {
  if (!serverClockReady) {
    try {
      await syncServerClock();
    } catch {
      window.showToast?.('Không đồng bộ được thời gian máy chủ.', 'error');
      return;
    }
  }
  if (spinning || remainingMs() > 0) return updateStatus();
  spinning = true;
  lastResult = null;
  updateStatus();
  const index = randomIndex();
  const disc = $('viscoinWheelDisc');
  try {
    const reward = await claimReward(index);
    const segmentAngle = 360 / REWARDS.length;
    const segmentCenter = index * segmentAngle + segmentAngle / 2;
    const normalized = ((rotation % 360) + 360) % 360;
    const target = 360 - segmentCenter;
    rotation += 5 * 360 + ((target - normalized + 360) % 360);
    if (disc) disc.style.transform = `rotate(${rotation}deg)`;
    await new Promise((resolve) => setTimeout(resolve, 4200));
    lastResult = {
      reward,
      balance: Math.max(0, Number(wallet?.balance) || 0),
      at: serverNow(),
    };
    window.showToast?.(
      reward === 5000
        ? '💎 JACKPOT! Bạn đã trúng 5.000 VisCoin!'
        : `🎉 Bạn nhận được ${reward} VisCoin từ Vòng Xoay May Mắn!`,
      'success'
    );
  } catch (error) {
    window.showToast?.(error.message || String(error), 'error');
  } finally {
    spinning = false;
    updateStatus();
  }
}

async function mount(containerId = 'visCoinWheelEvent') {
  const container = $(containerId);
  if (!container) return;
  if (!canSpinWheel()) {
    container.remove();
    return;
  }
  mountedId = containerId;
  clearInterval(timer);
  render(container);
  try {
    await syncServerClock();
    // The lobby has already loaded and validated this wallet before mounting
    // the wheel. Reuse it to avoid a second, unnecessary wallet transaction
    // that stricter Firebase Rules may reject.
    wallet = window.getCurrentGameWallet?.() || null;
    if (!wallet) wallet = await ensureWallet(profile());
    updateStatus();
    timer = setInterval(() => {
      if (!$(mountedId)) {
        clearInterval(timer);
        timer = null;
        return;
      }
      updateStatus();
    }, 1000);
  } catch (error) {
    console.warn('VisCoin wheel initialization failed:', error);
    const status = $('viscoinWheelStatus');
    if (status) status.textContent = 'Không tải được lượt quay';
  }
}

window.VisCoinWheel = { mount };
if ($('visCoinWheelEvent')) mount('visCoinWheelEvent');
