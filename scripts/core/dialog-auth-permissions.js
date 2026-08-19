// ============================================================
// DIALOG & TOAST
// ============================================================
let _dialogResolve = null;

function _showDialog({
  icon = 'ℹ️',
  iconCls = 'ic-info',
  title = '',
  msg = '',
  actions = [],
  inputLabel = '',
  inputDefault = '',
  inputType = 'text',
}) {
  return new Promise((resolve) => {
    _dialogResolve = resolve;
    document.getElementById('dialogIcon').textContent = icon;
    document.getElementById('dialogIcon').className = 'dialog-icon ' + iconCls;
    document.getElementById('dialogTitle').textContent = title;
    document.getElementById('dialogMsg').innerHTML = msg;
    const iw = document.getElementById('dialogInputWrap');
    const inp = document.getElementById('dialogInput');
    if (inputLabel) {
      iw.style.display = '';
      document.getElementById('dialogInputLabel').textContent = inputLabel;
      inp.type = inputType;
      inp.value = inputDefault;
      setTimeout(() => inp.focus(), 200);
    } else {
      iw.style.display = 'none';
      inp.value = '';
    }
    const actEl = document.getElementById('dialogActions');
    actEl.innerHTML = '';
    actions.forEach((a) => {
      const btn = document.createElement('button');
      btn.className = 'btn ' + (a.cls || '');
      btn.textContent = a.label;
      btn.onclick = () =>
        _closeDialog(a.value !== undefined ? a.value : a.label);
      actEl.appendChild(btn);
    });
    document.getElementById('dialogOverlay').classList.add('show');
  });
}
function _closeDialog(val) {
  document.getElementById('dialogOverlay').classList.remove('show');
  if (_dialogResolve) {
    _dialogResolve(val);
    _dialogResolve = null;
  }
}
document.getElementById('dialogOverlay').addEventListener('click', (e) => {
  if (e.target === document.getElementById('dialogOverlay'))
    _closeDialog(false);
});
function dlgAlert(
  msg,
  { title = 'Thông báo', icon = 'ℹ️', iconCls = 'ic-info' } = {}
) {
  return _showDialog({
    icon,
    iconCls,
    title,
    msg,
    actions: [{ label: 'OK', cls: 'btn-primary', value: true }],
  });
}
function dlgConfirm(
  msg,
  {
    title = 'Xác nhận',
    icon = '⚠️',
    iconCls = 'ic-warn',
    okLabel = 'Xác nhận',
    okCls = 'btn-primary',
    cancelLabel = 'Hủy',
  } = {}
) {
  return _showDialog({
    icon,
    iconCls,
    title,
    msg,
    actions: [
      { label: cancelLabel, cls: '', value: false },
      { label: okLabel, cls: okCls, value: true },
    ],
  });
}
function dlgConfirmDanger(
  msg,
  { title = 'Cảnh báo', okLabel = 'Xóa', cancelLabel = 'Hủy' } = {}
) {
  return dlgConfirm(msg, {
    title,
    icon: '🗑️',
    iconCls: 'ic-danger',
    okLabel,
    okCls: 'btn-red',
    cancelLabel,
  });
}
function dlgPrompt(
  msg,
  {
    title = 'Nhập thông tin',
    inputLabel = '',
    inputDefault = '',
    inputType = 'text',
    okLabel = 'OK',
    cancelLabel = 'Hủy',
  } = {}
) {
  return new Promise((resolve) => {
    _showDialog({
      icon: '✏️',
      iconCls: 'ic-info',
      title,
      msg,
      inputLabel,
      inputDefault,
      inputType,
      actions: [
        { label: cancelLabel, cls: '', value: '__cancel__' },
        { label: okLabel, cls: 'btn-primary', value: '__ok__' },
      ],
    }).then((val) => {
      if (val === '__ok__')
        resolve(document.getElementById('dialogInput').value);
      else resolve(null);
    });
    document.getElementById('dialogInput').onkeydown = (e) => {
      if (e.key === 'Enter') _closeDialog('__ok__');
      if (e.key === 'Escape') _closeDialog('__cancel__');
    };
  });
}
function showToast(msg, type = 'info', duration = 3200) {
  const wrap = document.getElementById('toastWrap');
  const icons = { success: '✅', error: '❌', info: 'ℹ️', warn: '⚠️' };
  const t = document.createElement('div');
  t.className = `toast t-${type}`;
  t.innerHTML = `<span class="toast-icon">${icons[type] || 'ℹ️'}</span><span>${msg}</span>`;
  wrap.appendChild(t);
  requestAnimationFrame(() => {
    requestAnimationFrame(() => t.classList.add('show'));
  });
  setTimeout(() => {
    t.classList.remove('show');
    setTimeout(() => t.remove(), 350);
  }, duration);
}

// ============================================================
// CONSTANTS
// ============================================================
const MN = [
  'Tháng 1',
  'Tháng 2',
  'Tháng 3',
  'Tháng 4',
  'Tháng 5',
  'Tháng 6',
  'Tháng 7',
  'Tháng 8',
  'Tháng 9',
  'Tháng 10',
  'Tháng 11',
  'Tháng 12',
];
const DOW_LBL = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

const VIP_ACCOUNT_ID = 'acc_admin';
function isVipAccount(id) {
  return id === VIP_ACCOUNT_ID || id === 'admin';
}
function canManageAccount(targetId) {
  if (isVipAccount(targetId)) return isVipUser();
  return typeof canManageAccounts === 'function'
    ? canManageAccounts()
    : isAdmin();
}

window._staff = [];
window._accounts = [];
window._att = {};
window._attMeta = {};
window._attDay = {};
window._holidays = [];
window._lockedStaff = [];
window._hlReg = {};
window._hlDayReg = {};
window._firebaseReady = false;
window._scheduleDataReady = false;
window._iconMap = {};
window._manualBadges = {};

let currentUser = null;
window._getCurrentUser = function () {
  return currentUser;
};
window._setCurrentUserAvatarEtc = function (patch) {
  if (currentUser && patch) Object.assign(currentUser, patch);
};
let editAccId = null,
  pwdAccId = null,
  editHolidayId = null;
let _selectedMult = '1.5';

// ── Sync status ──────────────────────────────────────────────
let _syncTimer = null;
function showSyncStatus(state) {
  const el = document.getElementById('syncStatus');
  const lbl = document.getElementById('syncLabel');
  el.className = 'show ' + state;
  const msgs = {
    checking: 'Kiểm tra...',
    saving: 'Đang lưu...',
    online: 'Đã đồng bộ',
    error: 'Lỗi kết nối!',
  };
  lbl.textContent = msgs[state] || '';
  if (_syncTimer) clearTimeout(_syncTimer);
  if (state === 'online')
    _syncTimer = setTimeout(() => el.classList.remove('show'), 2800);
}

window._onFirebaseReady = function () {
  document.getElementById('loadMsg').textContent = 'Sẵn sàng!';
  setTimeout(() => {
    document.getElementById('loadingOverlay').classList.add('hidden');
    const savedSession = sessionStorage.getItem('_lichtruc_user');
    if (savedSession) {
      try {
        const saved = JSON.parse(savedSession);
        const acc = window._accounts.find(
          (a) => a.id === saved.id && a.username === saved.username
        );
        if (acc) {
          currentUser = { ...acc };
          document.getElementById('appScreen').classList.add('visible');
          initApp();
          return;
        }
      } catch (e) {}
    }
    document.getElementById('loginScreen').classList.add('active');
  }, 450);
};

// ============================================================
// PERMISSION SYSTEM & HELPERS
// ============================================================
const PERMISSIONS_DEF = [
  {
    category: '🗓️ Ca Trực & Ma Trận',
    items: [
      {
        key: 'matrix.view',
        label: 'Xem bảng ma trận & lịch trực',
        defaultRoles: ['admin', 'staff', 'hncs'],
      },
      {
        key: 'matrix.edit_own',
        label: 'Tự đăng ký / hủy ca trực đêm bản thân',
        defaultRoles: ['admin', 'staff'],
      },
      {
        key: 'matrix.edit_all',
        label: 'Phân công / sửa ca trực đêm cho tất cả KTV',
        defaultRoles: ['admin'],
      },
      {
        key: 'matrix.edit_sunday_own',
        label: 'Tự đăng ký / bỏ ca Chủ Nhật bản thân',
        defaultRoles: ['admin', 'staff'],
      },
      {
        key: 'matrix.edit_sunday_all',
        label: 'Phân công / sửa ca Chủ Nhật cho tất cả KTV',
        defaultRoles: ['admin'],
      },
      {
        key: 'matrix.edit_holiday_own',
        label: 'Tự đăng ký / bỏ ca Lễ bản thân',
        defaultRoles: ['admin', 'staff'],
      },
      {
        key: 'matrix.edit_holiday_all',
        label: 'Phân công / sửa ca Lễ cho tất cả KTV',
        defaultRoles: ['admin'],
      },
      {
        key: 'matrix.clear_month',
        label: 'Xóa toàn bộ dữ liệu trực tháng',
        defaultRoles: ['admin'],
      },
    ],
  },
  {
    category: '👥 Quản Lý Kỹ Thuật Viên',
    items: [
      {
        key: 'staff.view',
        label: 'Xem danh sách KTV',
        defaultRoles: ['admin', 'staff', 'hncs'],
      },
      {
        key: 'staff.add',
        label: 'Thêm KTV mới vào danh sách',
        defaultRoles: ['admin'],
      },
      {
        key: 'staff.edit',
        label: 'Sửa tên KTV & đổi Icon đại diện',
        defaultRoles: ['admin'],
      },
      {
        key: 'staff.lock',
        label: 'Khóa / Mở khóa trạng thái KTV',
        defaultRoles: ['admin'],
      },
      {
        key: 'staff.delete',
        label: 'Xóa KTV khỏi danh sách',
        defaultRoles: ['admin'],
      },
      {
        key: 'staff.award_badge',
        label: 'Trao & thu hồi huy hiệu KTV',
        defaultRoles: ['admin'],
      },
    ],
  },
  {
    category: '🔑 Tài Khoản & Trao Quyền',
    items: [
      {
        key: 'account.view',
        label: 'Xem danh sách tài khoản hệ thống',
        defaultRoles: ['admin'],
      },
      {
        key: 'account.create_edit',
        label: 'Thêm mới & sửa thông tin tài khoản',
        defaultRoles: ['admin'],
      },
      {
        key: 'account.grant_perm',
        label: '🔑 Trao / phân quyền chi tiết cho KTV khác',
        defaultRoles: [],
      },
      {
        key: 'account.reset_pwd',
        label: 'Đổi mật khẩu tài khoản khác',
        defaultRoles: ['admin'],
      },
      {
        key: 'account.delete',
        label: 'Xóa tài khoản',
        defaultRoles: ['admin'],
      },
    ],
  },
  {
    category: '🎌 Quản Lý Ngày Lễ',
    items: [
      {
        key: 'holiday.view',
        label: 'Xem danh sách ngày lễ',
        defaultRoles: ['admin', 'staff', 'hncs'],
      },
      {
        key: 'holiday.manage',
        label: 'Thêm, sửa, xóa Ngày Lễ & hệ số thưởng',
        defaultRoles: ['admin'],
      },
    ],
  },
  {
    category: '🔄 Quản Lý Đổi Ca',
    items: [
      {
        key: 'swap.own',
        label: 'Tạo / nhận yêu cầu đổi ca cá nhân',
        defaultRoles: ['admin', 'staff'],
      },
      {
        key: 'swap.manage',
        label: 'Xem, duyệt & xóa lịch đổi ca người khác',
        defaultRoles: ['admin'],
      },
    ],
  },
  {
    category: '🎮 Khu Giải Trí',
    items: [
      {
        key: 'game.play_caro',
        label: 'Chơi game Caro 15×15',
        defaultRoles: ['admin', 'staff'],
      },
      {
        key: 'game.play_xiangqi',
        label: 'Chơi game Cờ Tướng',
        defaultRoles: ['admin', 'staff'],
      },
      {
        key: 'game.play_battleship',
        label: 'Chơi game Hải Chiến 12×12',
        defaultRoles: ['admin', 'staff'],
      },
      {
        key: 'game.play_twentyone',
        label: 'Chơi game 21 Điểm',
        defaultRoles: ['admin'],
      },
      {
        key: 'game.play_lucky',
        label: 'Chơi Bầu Cua Sản Phẩm Visnam',
        defaultRoles: ['admin', 'staff'],
      },
      {
        key: 'game.play_poker',
        label: 'Chơi game Tố Hay Bỏ',
        defaultRoles: ['admin', 'staff'],
      },
      {
        key: 'game.play_tienlen',
        label: 'Chơi game Tiến Lên Visnam',
        defaultRoles: ['admin'],
      },
      {
        key: 'game.play_noitu',
        label: 'Chơi game Nối Từ',
        defaultRoles: ['admin', 'staff'],
      },
      {
        key: 'game.play_gheptu',
        label: 'Chơi game Ghép Từ',
        defaultRoles: ['admin', 'staff'],
      },
      {
        key: 'game.spin_wheel',
        label: 'Quay Vòng Xoay May Mắn VisCoin',
        defaultRoles: ['admin', 'staff'],
      },
      {
        key: 'game.manage',
        label: 'Quản lý và xóa các phòng trò chơi',
        defaultRoles: ['admin'],
      },
    ],
  },
  {
    category: '📢 Bảng Tin & Thông Báo',
    items: [
      {
        key: 'bulletin.post',
        label: 'Đăng bài viết, bình luận trên Bảng tin',
        defaultRoles: ['admin', 'staff', 'hncs'],
      },
      {
        key: 'bulletin.official',
        label: 'Đăng "Thông báo chính thức" & ghim vĩnh viễn',
        defaultRoles: ['admin'],
      },
      {
        key: 'bulletin.admin',
        label: 'Xóa bài viết / bình luận của người khác',
        defaultRoles: ['admin'],
      },
    ],
  },
  {
    category: '⏱️ Chấm Công HRM',
    items: [
      {
        key: 'hrm.checkin_own',
        label: 'Chấm công HRM cá nhân',
        defaultRoles: ['admin', 'staff'],
      },
      {
        key: 'hrm.manage_others',
        label: 'Quản lý & chấm công HRM cho KTV khác',
        defaultRoles: ['admin'],
      },
    ],
  },
  {
    category: '📊 Báo Cáo & Nhật Ký',
    items: [
      {
        key: 'report.export',
        label: 'Xuất Báo cáo Excel / HTML',
        defaultRoles: ['admin', 'hncs'],
      },
      {
        key: 'account.manage',
        label: 'Quản lý Tài Khoản & Phân Quyền',
        defaultRoles: ['admin'],
      },
      {
        key: 'log.view',
        label: 'Xem Nhật ký hệ thống (Tab Lịch Sử)',
        defaultRoles: ['admin'],
      },
    ],
  },
];

const ALL_PERM_KEYS = PERMISSIONS_DEF.flatMap((cat) =>
  cat.items.map((i) => i.key)
);
const INTERN_GAME_PERMISSIONS = [
  'game.play_caro',
  'game.play_xiangqi',
  'game.play_battleship',
  'game.play_twentyone',
  'game.play_lucky',
  'game.play_poker',
  'game.play_tienlen',
  'game.play_noitu',
  'game.play_gheptu',
  'game.spin_wheel',
];

function getDefaultPermissionsForRole(role) {
  // Hai quyền nhạy cảm phải được Super Admin bật chủ động, không tự kế thừa
  // từ role Admin cũ hoặc preset mặc định.
  if (role === 'admin')
    return ALL_PERM_KEYS.filter(
      (key) => key !== 'account.grant_perm' && key !== 'game.play_twentyone'
    );
  if (role === 'hncs')
    return [
      'report.export',
      'bulletin.post',
      'matrix.view',
      'staff.view',
      'holiday.view',
    ];
  if (role === 'intern') return [...INTERN_GAME_PERMISSIONS];
  return PERMISSIONS_DEF.flatMap((cat) =>
    cat.items.filter((i) => i.defaultRoles.includes('staff')).map((i) => i.key)
  );
}

function isVipUser() {
  if (!currentUser) return false;
  const u = (currentUser.username || '').trim().toLowerCase();
  const id = (currentUser.id || '').trim();
  return (
    id === VIP_ACCOUNT_ID ||
    id === 'admin' ||
    u === 'admin' ||
    currentUser.isVip === true
  );
}

function canManageAccounts() {
  if (!currentUser) return false;
  if (isVipUser()) return true;
  return (
    hasPerm('account.manage') ||
    hasPerm('account.grant_perm') ||
    hasPerm('account.view') ||
    hasPerm('account.create_edit')
  );
}

function canGrantPermissions() {
  if (!currentUser) return false;
  // Phân quyền là đặc quyền của Super Admin. Không tin role "admin" hoặc
  // mảng quyền cũ vì các tài khoản Admin đời trước từng được cấp mặc định toàn quyền.
  return isVipUser();
}

function hasPerm(permKey) {
  if (!currentUser) return false;
  if (isVipUser()) return true;
  // Role này là whitelist cứng để dữ liệu quyền cũ cũng không thể mở tính năng khác.
  if (currentUser.role === 'intern')
    return INTERN_GAME_PERMISSIONS.includes(permKey);
  let perms = currentUser.permissions;
  if (!perms || !Array.isArray(perms)) {
    perms = getDefaultPermissionsForRole(currentUser.role || 'staff');
  }
  // Tương thích các chỗ cũ từng dùng một quyền gộp không còn nằm trong danh sách checkbox.
  if (permKey === 'staff.manage') {
    return [
      'staff.view',
      'staff.add',
      'staff.edit',
      'staff.lock',
      'staff.delete',
      'staff.award_badge',
    ].some((key) => perms.includes(key));
  }
  return perms.includes(permKey);
}
function hasAnyPerm(...keys) {
  return keys.some((key) => hasPerm(key));
}
function canViewStaffManagement() {
  return hasAnyPerm(
    'staff.view',
    'staff.add',
    'staff.edit',
    'staff.lock',
    'staff.delete',
    'staff.award_badge',
    'account.grant_perm'
  );
}
function canViewHolidayManagement() {
  return hasAnyPerm('holiday.view', 'holiday.manage');
}
function canViewMatrix() {
  return hasAnyPerm(
    'matrix.view',
    'matrix.edit_own',
    'matrix.edit_all',
    'matrix.edit_sunday_own',
    'matrix.edit_sunday_all',
    'matrix.edit_holiday_own',
    'matrix.edit_holiday_all',
    'matrix.clear_month'
  );
}
function refreshPermissionUi() {
  const setTab = (id, show) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.style.display = show ? 'flex' : 'none';
    el.classList.toggle('show', !!show);
  };
  setTab('tabStaff', canViewStaffManagement());
  setTab('tabSchedule', canViewMatrix());
  setTab('tabAcc', canManageAccounts());
  setTab('tabHoliday', canViewHolidayManagement());
  setTab('tabLog', hasPerm('log.view'));
  setTab('tabCheckin', hasAnyPerm('hrm.checkin_own', 'hrm.manage_others'));
  setTab('tabSwap', hasAnyPerm('swap.own', 'swap.manage'));
  const isIntern = currentUser?.role === 'intern';
  setTab('tabOverview', !isIntern);
  setTab('tabStats', !isIntern);
  setTab('tabBulletin', !isIntern);
  setTab('tabGames', hasAnyPerm(...INTERN_GAME_PERMISSIONS));
  const notificationBell = document.getElementById('notificationBell');
  if (notificationBell) notificationBell.style.display = isIntern ? 'none' : '';
  const userBadgeBtn = document.getElementById('userBadgeBtn');
  if (userBadgeBtn) {
    userBadgeBtn.disabled = isIntern;
    userBadgeBtn.title = isIntern
      ? 'Tài khoản Thực tập sinh chỉ được sử dụng mục Giải trí'
      : 'Tài khoản của tôi';
  }
  document
    .querySelectorAll('#headerActions button:not(.logout), #headerActions a')
    .forEach((el) => {
      el.style.display = isIntern ? 'none' : '';
    });
  const btnClear = document.getElementById('btnClear');
  if (btnClear)
    btnClear.style.display = hasPerm('matrix.clear_month') ? '' : 'none';
  const addStaffBox = document
    .getElementById('newStaffName')
    ?.closest('.card-head');
  if (addStaffBox) {
    const input = document.getElementById('newStaffName');
    if (input) input.disabled = !hasPerm('staff.add');
    const addBtn = [...addStaffBox.querySelectorAll('button')].find((b) =>
      (b.getAttribute('onclick') || '').includes('addStaff')
    );
    if (addBtn) addBtn.style.display = hasPerm('staff.add') ? '' : 'none';
  }
  document
    .querySelectorAll('button[onclick*="openAddHoliday"]')
    .forEach((btn) => {
      btn.style.display = hasPerm('holiday.manage') ? '' : 'none';
    });
  document
    .querySelectorAll(
      'button[onclick*="exportExcel"],button[onclick*="exportHTMLReport"]'
    )
    .forEach((btn) => {
      btn.style.display = hasPerm('report.export') ? '' : 'none';
    });
  if (
    !canViewMatrix() &&
    document.getElementById('t1')?.classList.contains('active')
  ) {
    const overviewBtn = [...document.querySelectorAll('.tab')].find((btn) =>
      (btn.getAttribute('onclick') || '').includes("'t0'")
    );
    if (overviewBtn) setTimeout(() => switchTab('t0', overviewBtn), 0);
  }
}

function isAdmin() {
  if (!currentUser) return false;
  return isVipUser() || currentUser.role === 'admin';
}
function myStaffLink() {
  return currentUser ? currentUser.staffLink || null : null;
}
function isHNCS() {
  return currentUser && currentUser.role === 'hncs';
}
function isKTV() {
  return !!currentUser && (currentUser.role === 'staff' || !!myStaffLink());
}
function canEditOwnPhone() {
  return !!currentUser && !isVipUser() && !!myStaffLink();
}

function todayInfo() {
  const t = new Date();
  return {
    todayY: t.getFullYear(),
    todayM: t.getMonth() + 1,
    todayD: t.getDate(),
  };
}

function isPastDay(m, y, d) {
  const { todayY, todayM, todayD } = todayInfo();
  if (y < todayY) return true;
  if (y === todayY && m < todayM) return true;
  if (y === todayY && m === todayM && d < todayD) return true;
  return false;
}
function isTodayDay(m, y, d) {
  const { todayY, todayM, todayD } = todayInfo();
  return y === todayY && m === todayM && d === todayD;
}

function canEditMonth(m, y) {
  if (isVipUser() || hasPerm('matrix.edit_all')) return true;
  const { todayY, todayM, todayD } = todayInfo();
  if (y < todayY || (y === todayY && m < todayM)) return false;
  if (y === todayY && m === todayM) return true;
  const nextM = todayM === 12 ? 1 : todayM + 1;
  const nextY = todayM === 12 ? todayY + 1 : todayY;
  if (y === nextY && m === nextM) {
    const daysInCurMonth = new Date(todayY, todayM, 0).getDate();
    return todayD >= daysInCurMonth - 6;
  }
  return false;
}

// Kiểm tra ngày cuối tháng (từ ngày 20 trở đi): từ ngày 15 mỗi tháng KTV mới được tick
function isLateMonthOpen(m, y, d) {
  if (d < 20) return true; // Trước ngày 20 thì tick được
  const { todayY, todayM, todayD } = todayInfo();
  if (y < todayY || (y === todayY && m < todayM)) return false;
  if (y === todayY && m === todayM) return todayD >= 15; // Ngày 15 trở đi trong tháng
  return false;
}

// FIX: canEditCell — Phân quyền chi tiết ca tối ma trận
function canEditCell(n, m, y, d) {
  if (isVipUser() || hasPerm('matrix.edit_all')) return true;
  if (!hasPerm('matrix.edit_own')) return false;
  if (isPastDay(m, y, d)) return false;
  if (!canEditMonth(m, y)) return false;
  if (!isLateMonthOpen(m, y, d)) return false;
  const link = myStaffLink();
  if (!link) return false;
  if (n.trim() !== link.trim()) return false;
  const currentShift = getC(m, y, n, d);
  if (!currentShift) return true;
  return getAssignmentSource(m, y, n, d) === 'self';
}
function canEditSunDay(n, m, y, d) {
  if (isVipUser() || hasPerm('matrix.edit_sunday_all')) return true;
  if (!hasPerm('matrix.edit_sunday_own')) return false;
  if (isPastDay(m, y, d)) return false;
  if (!canEditMonth(m, y)) return false;
  if (!isLateMonthOpen(m, y, d)) return false;
  const link = myStaffLink();
  if (!link) return false;
  return n.trim() === link.trim();
}
function canEditHlReg(n, m, y, d) {
  if (isVipUser() || hasPerm('matrix.edit_holiday_all')) return true;
  if (!hasPerm('matrix.edit_holiday_own')) return false;
  if (isPastDay(m, y, d)) return false;
  if (!canEditMonth(m, y)) return false;
  if (!isLateMonthOpen(m, y, d)) return false;
  const link = myStaffLink();
  if (!link) return false;
  return n.trim() === link.trim();
}

function getPermBannerHtml(m, y) {
  if (isVipUser())
    return `<div class="perm-banner vip">👑 <strong>Tài khoản VIP</strong> – Toàn quyền chỉnh sửa mọi tháng, kể cả ngày đã qua.</div>`;
  if (hasPerm('matrix.edit_all'))
    return `<div class="perm-banner vip" style="background:var(--blue-l);border-color:var(--blue-m);color:var(--blue)">🔑 <strong>Quyền Admin</strong> – Có thể chỉnh sửa và phân công lịch cho tất cả KTV.</div>`;
  if (isHNCS())
    return `<div class="perm-banner" style="background:var(--purple-l);border:1.5px solid var(--purple-m);color:var(--purple)">📊 <strong>Hành chính nhân sự</strong> – Chỉ xem lịch trực và xuất báo cáo.</div>`;
  if (!canEditMonth(m, y)) {
    const { todayY, todayM, todayD } = todayInfo();
    if (y < todayY || (y === todayY && m < todayM))
      return `<div class="perm-banner locked">🔒 Tháng ${m}/${y} đã qua – Chỉ xem.</div>`;
    const last = new Date(todayY, todayM, 0).getDate();
    const openDay = last - 6;
    return `<div class="perm-banner warn">⏳ Đăng ký tháng ${m}/${y} mở từ ngày <strong>${openDay}/${todayM}/${todayY}</strong> (7 ngày cuối tháng).</div>`;
  }
  const link = myStaffLink();
  if (!link)
    return `<div class="perm-banner warn">⚠️ Tài khoản chưa được liên kết với KTV. Liên hệ Admin.</div>`;
  const { todayY, todayM, todayD } = todayInfo();
  if (y === todayY && m === todayM && todayD < 15) {
    return `<div class="perm-banner ok">✅ Đăng ký ca trực cho bản thân: <strong>${link}</strong> (Ngày 1–19). ⏳ Các ngày 20 trở đi sẽ mở đăng ký vào <strong>ngày 15/${m}</strong>.</div>`;
  }
  return `<div class="perm-banner ok">✅ Đăng ký ca trực cho bản thân: <strong>${link}</strong></div>`;
}

// ── Holiday helpers ──────────────────────────────────────────
function getHolidayForDate(y, m, d) {
  const ds = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return (
    window._holidays.find((h) => {
      if (!h.endDate || h.endDate === '' || h.endDate === h.startDate)
        return h.startDate === ds;
      return ds >= h.startDate && ds <= h.endDate;
    }) || null
  );
}
function getHolidayTrucDatesInMonth(m, y) {
  const days = daysIn(y, m);
  const result = [];
  for (let d = 1; d <= days; d++) {
    const h = getHolidayForDate(y, m, d);
    if (h) {
      const ds = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      result.push({ d, ds, dw: dowOf(y, m, d), h });
    }
  }
  return result;
}
function getHlNightRegForDate(m, y, ds) {
  const k = m + '_' + y;
  return window._hlReg[k] && window._hlReg[k][ds] ? window._hlReg[k][ds] : [];
}
function isHlNightReg(m, y, ds, n) {
  return getHlNightRegForDate(m, y, ds).includes(n);
}

function toggleHlNightReg(n, ds) {
  const m = gM(),
    y = gY();
  const d = parseInt(ds.split('-')[2]);
  if (!canEditHlReg(n, m, y, d)) return;
  const k = m + '_' + y;
  if (!window._hlReg[k]) window._hlReg[k] = {};
  const arr = (window._hlReg[k][ds] || []).slice(); // clone array
  const idx = arr.indexOf(n);
  if (idx >= 0) arr.splice(idx, 1);
  else arr.push(n);
  window._hlReg[k][ds] = arr;
  if (window._saveHlReg) window._saveHlReg(m, y);
  if (window._writeLog)
    window._writeLog({
      userId: currentUser.id,
      userName: currentUser.name,
      action: 'le_dem',
      target: n,
      detail: `${ds} – ${arr.includes(n) ? 'Đăng ký' : 'Hủy'} trực lễ đêm`,
      before: null,
      after: arr.includes(n) || null,
      month: m,
      year: y,
    });
  // FIX: Chỉ cập nhật UI cần thiết, không re-render toàn bộ
  _updateHlRegUI(ds, 'night', m, y);
  _updateMatrixHlCell(n, d, m, y);
}
function getHlDayRegForDate(m, y, ds) {
  const k = m + '_' + y;
  return window._hlDayReg[k] && window._hlDayReg[k][ds]
    ? window._hlDayReg[k][ds]
    : [];
}
function isHlDayReg(m, y, ds, n) {
  return getHlDayRegForDate(m, y, ds).includes(n);
}

function toggleHlDayReg(n, ds) {
  const m = gM(),
    y = gY();
  const d = parseInt(ds.split('-')[2]);
  if (!canEditHlReg(n, m, y, d)) return;
  const k = m + '_' + y;
  if (!window._hlDayReg[k]) window._hlDayReg[k] = {};
  const arr = (window._hlDayReg[k][ds] || []).slice(); // clone array
  const idx = arr.indexOf(n);
  if (idx >= 0) arr.splice(idx, 1);
  else arr.push(n);
  window._hlDayReg[k][ds] = arr;
  if (window._saveHlDayReg) window._saveHlDayReg(m, y);
  if (window._writeLog)
    window._writeLog({
      userId: currentUser.id,
      userName: currentUser.name,
      action: 'le_ngay',
      target: n,
      detail: `${ds} – ${arr.includes(n) ? 'Đăng ký' : 'Hủy'} trực lễ ngày`,
      before: null,
      after: arr.includes(n) || null,
      month: m,
      year: y,
    });
  _updateHlRegUI(ds, 'day', m, y);
}

// FIX: Cập nhật UI cho holiday registration block mà không rebuild toàn bộ
function _updateHlRegUI(ds, shiftType, m, y) {
  const wrap = document.getElementById('hlRegWrap');
  if (!wrap) return;
  // Tìm staff row tương ứng
  const staffRow = wrap.querySelector(
    `.hl-staff-row[data-ds="${ds}"][data-type="${shiftType}"]`
  );
  if (!staffRow) return;
  // Lấy danh sách đã đăng ký
  const registered =
    shiftType === 'day'
      ? getHlDayRegForDate(m, y, ds)
      : getHlNightRegForDate(m, y, ds);
  // Cập nhật từng button
  staffRow.querySelectorAll('.hl-s-btn').forEach((btn) => {
    const name = decodeURIComponent(btn.dataset.name || '');
    const isReg = registered.includes(name);
    if (isReg) {
      btn.classList.add('active');
      btn.textContent = name + ' ✓';
    } else {
      btn.classList.remove('active');
      btn.textContent = name;
    }
  });
  // Cập nhật count badge
  const header = staffRow
    .closest('.hl-shift-section')
    ?.querySelector('.hl-shift-count');
  if (header) {
    header.textContent = registered.length
      ? `👥 ${registered.length} người`
      : 'Chưa có đăng ký';
    header.className = 'hl-shift-count' + (registered.length ? ' has-ppl' : '');
  }
}

// FIX: Cập nhật ô ngày lễ trong matrix sau khi toggle
function _updateMatrixHlCell(n, d, m, y) {
  const cellid = cellId(n, d);
  const td = document.getElementById(cellid);
  if (!td) return;
  const dw = parseInt(td.dataset.dw || '0');
  const ds = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const isNightHl = isHlNightReg(m, y, ds, n);
  if (isNightHl) {
    td.innerHTML = `<div class="chk toicn" style="font-size:10px">🌙✓</div>`;
  } else {
    td.innerHTML = `<div class="chk hl">🎌</div>`;
  }
}

// ============================================================
// LOGIN
// ============================================================
function doLogin() {
  const u = document.getElementById('loginUser').value.trim();
  const p = document.getElementById('loginPass').value;
  const acc = window._accounts.find(
    (a) => a.username === u && a.password === p
  );
  if (!acc) {
    document.getElementById('loginErr').classList.add('show');
    return;
  }
  document.getElementById('loginErr').classList.remove('show');
  currentUser = { ...acc };
  sessionStorage.setItem(
    '_lichtruc_user',
    JSON.stringify({ id: acc.id, username: acc.username })
  );
  document.getElementById('loginScreen').classList.add('fade-out');
  setTimeout(() => {
    document
      .getElementById('loginScreen')
      .classList.remove('active', 'fade-out');
    document.getElementById('appScreen').classList.add('visible');
    initApp();
  }, 350);
}
function doLogout() {
  cleanupRealtimePresence(true);
  if (typeof cleanupAppNotifications === 'function') cleanupAppNotifications();
  if (typeof closeGamesTab === 'function') closeGamesTab();
  currentUser = null;
  sessionStorage.removeItem('_lichtruc_user');
  document.getElementById('appScreen').classList.remove('visible');
  document.getElementById('loginScreen').classList.add('active');
  document.getElementById('loginUser').value = '';
  document.getElementById('loginPass').value = '';
  document
    .querySelectorAll('.panel')
    .forEach((p) => p.classList.remove('active'));
  document.getElementById('t1').classList.add('active');
  document
    .querySelectorAll('.tab')
    .forEach((b) => b.classList.remove('active'));
  document.querySelector('.tab').classList.add('active');
}
document.addEventListener('click', function (e) {
  const menu = document.getElementById('headerActions');
  if (
    menu &&
    menu.classList.contains('open') &&
    !e.target.closest('#headerActions') &&
    !e.target.closest('.mobile-tools-btn')
  ) {
    menu.classList.remove('open');
  }
});
function initApp() {
  const isVip = isVipUser();
  const roleLabel = isVip
    ? ' 👑'
    : currentUser.role === 'admin'
      ? ' (Admin)'
      : currentUser.role === 'hncs'
        ? ' (HNCS)'
        : currentUser.role === 'intern'
          ? ' (Thực tập sinh)'
          : '';
  document.getElementById('userBadgeName').textContent =
    currentUser.name + roleLabel;
  updateHeaderAvatar();
  const dot = document.getElementById('roleDot');
  dot.className =
    'role-dot' +
    (isVip
      ? ' vip'
      : currentUser.role === 'admin'
        ? ' admin'
        : currentUser.role === 'hncs'
          ? ' hncs'
          : currentUser.role === 'intern'
            ? ' intern'
            : '');
  // Cập nhật hiển thị Tab theo Phân quyền chi tiết (bổ sung cờ class 'show' để đè CSS .tab[data-admin-only])
  if (document.getElementById('tabStaff')) {
    const show = hasPerm('staff.manage');
    document.getElementById('tabStaff').style.display = show ? 'flex' : 'none';
    document.getElementById('tabStaff').classList.toggle('show', show);
  }
  if (document.getElementById('tabAcc')) {
    const show = canManageAccounts();
    document.getElementById('tabAcc').style.display = show ? 'flex' : 'none';
    document.getElementById('tabAcc').classList.toggle('show', show);
  }
  if (document.getElementById('tabHoliday')) {
    const show = hasPerm('holiday.manage');
    document.getElementById('tabHoliday').style.display = show
      ? 'flex'
      : 'none';
    document.getElementById('tabHoliday').classList.toggle('show', show);
  }
  if (document.getElementById('tabLog')) {
    const show = hasPerm('log.view');
    document.getElementById('tabLog').style.display = show ? 'flex' : 'none';
    document.getElementById('tabLog').classList.toggle('show', show);
  }
  if (document.getElementById('tabCheckin'))
    document.getElementById('tabCheckin').style.display =
      hasPerm('hrm.checkin_own') || hasPerm('hrm.manage_others')
        ? 'flex'
        : 'none';
  if (document.getElementById('tabSwap')) {
    const show = hasPerm('swap.own') || hasPerm('swap.manage');
    document.getElementById('tabSwap').style.display = show ? 'flex' : 'none';
    document.getElementById('tabSwap').classList.toggle('show', show);
  }
  if (document.getElementById('tabGames')) {
    const show = [
      'game.play_caro',
      'game.play_xiangqi',
      'game.play_battleship',
      'game.play_twentyone',
      'game.play_lucky',
      'game.play_poker',
      'game.play_tienlen',
      'game.play_noitu',
      'game.play_gheptu',
    ].some((key) => hasPerm(key));
    document.getElementById('tabGames').style.display = show ? 'flex' : 'none';
    document.getElementById('tabGames').classList.toggle('show', show);
  }
  if (document.getElementById('btnClear'))
    document.getElementById('btnClear').style.display =
      isVipUser() || hasPerm('matrix.clear_month') ? '' : 'none';
  refreshPermissionUi();
  const now = new Date(),
    cm = now.getMonth() + 1,
    cy = now.getFullYear();
  fillSel('sM', cm);
  fillSel('sM2', cm);
  document.getElementById('sY').value = cy;
  document.getElementById('sY2').value = cy;
  const isIntern = currentUser.role === 'intern';
  if (!isIntern && window._startRealtimeListeners)
    window._startRealtimeListeners(cm, cy, () => renderAll());
  if (!hasPerm('matrix.edit_all')) {
    var ssEl = document.getElementById('sS');
    ssEl.disabled = true;
    ssEl.title = 'Chỉ Admin mới được thay đổi';
    ssEl.style.opacity = '0.5';
    ssEl.style.cursor = 'not-allowed';
  }
  updateMyIconBtn();
  if (!isIntern) renderAll();
  initRealtimePresence();
  if (isIntern) {
    const gamesBtn = document.getElementById('tabGames');
    setTimeout(() => switchTab('tGames', gamesBtn), 0);
    return;
  }
  // Swap feature
  window._swapRequests = [];
  initSwapListener();
  startSwapExpiryChecker();
  if (window._fetchSwapRequests) {
    window._fetchSwapRequests().then((reqs) => {
      window._swapRequests = reqs || [];
      updateSwapBadge();
      if (typeof processSwapNotifications === 'function')
        processSwapNotifications(window._swapRequests);
      cleanupExpiredSwapHistory();
    });
  }
  if (isVipUser()) cleanupExpiredAdminLogs();
  // Kiểm tra swap mới sau khi load xong
  setTimeout(() => {
    const link2 = myStaffLink();
    if (!link2) return;
    const pending = (window._swapRequests || []).filter(
      (r) =>
        r.status === 'pending' &&
        (r.responderStaff || r.targetStaff) === link2 &&
        !r.isOpen
    );
    if (pending.length > 0) {
      const names = pending
        .map((r) => `• ${r.fromStaff}: ${r.myShiftLabel || r.myDate}`)
        .join('\n');
      dlgAlert(
        `Bạn có <strong>${pending.length}</strong> yêu cầu đổi ca đang chờ xác nhận:<br><br>` +
          pending
            .map(
              (r) =>
                `• <strong>${r.fromStaff}</strong>: ${r.myShiftLabel || r.myDate}`
            )
            .join('<br>'),
        { title: '🔔 Thông báo đổi ca', icon: '🔄', iconCls: 'ic-info' }
      );
    }
  }, 1500); // Đợi 1.5s để Firebase load xong
  if (typeof ckPrepareTab === 'function') ckPrepareTab();
  if (typeof initAppNotifications === 'function') initAppNotifications();
  setTimeout(() => {
    if (typeof addUpcomingShiftNotifications === 'function')
      addUpcomingShiftNotifications();
    if (typeof restoreSavedTab === 'function') restoreSavedTab();
  }, 700);
}
