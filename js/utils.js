/* ==========================================================
   TIỆN ÍCH NGÀY THÁNG (GIỜ ĐỊA PHƯƠNG), BẢO MẬT & THÔNG BÁO
   ========================================================== */

export function formatLocalDateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getMondayOfWeek(date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = d.getDay(); // 0 = CN, 1 = T2 ... 6 = T7
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function addDays(date, days) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() + days);
  return d;
}

export function formatShortDate(date) {
  const d = String(date.getDate()).padStart(2, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${d}/${m}`;
}

export function formatShortDateKey(dateKey) {
  if (!dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return dateKey || '';
  const [, m, d] = dateKey.split('-');
  return `${d}/${m}`;
}

export function formatFullDate(date) {
  return `${formatShortDate(date)}/${date.getFullYear()}`;
}

export function getWeekDates(monday) {
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

/**
 * Đánh giá trạng thái hạn chót (deadline) so với hôm nay.
 * Trả về { status: 'overdue'|'today'|'soon'|'ok'|'none', diffDays, text, badgeClass }
 */
export function getDeadlineInfo(dueDateKey, isDone = false) {
  if (!dueDateKey) return { status: 'none', diffDays: null, text: '', badgeClass: '' };
  const todayKey = formatLocalDateKey(new Date());
  const [ty, tm, td] = todayKey.split('-').map(Number);
  const [dy, dm, dd] = dueDateKey.split('-').map(Number);
  if (!dy || !dm || !dd) return { status: 'none', diffDays: null, text: '', badgeClass: '' };

  const todayMs = new Date(ty, tm - 1, td).getTime();
  const dueMs = new Date(dy, dm - 1, dd).getTime();
  const diffDays = Math.round((dueMs - todayMs) / 86400000);

  if (isDone) {
    return {
      status: 'ok',
      diffDays,
      text: `Hạn ${formatShortDateKey(dueDateKey)}`,
      badgeClass: 'bg-white/75 text-inkLight'
    };
  }
  if (diffDays < 0) {
    return {
      status: 'overdue',
      diffDays,
      text: `Quá hạn ${Math.abs(diffDays)} ngày`,
      badgeClass: 'bg-rose-100 text-rose-700 border border-rose-300 font-bold'
    };
  }
  if (diffDays === 0) {
    return {
      status: 'today',
      diffDays: 0,
      text: 'Hạn hôm nay!',
      badgeClass: 'bg-amber-100 text-amber-800 border border-amber-300 font-bold'
    };
  }
  if (diffDays <= 2) {
    return {
      status: 'soon',
      diffDays,
      text: `Còn ${diffDays} ngày`,
      badgeClass: 'bg-amber-50 text-amber-700 border border-amber-200 font-semibold'
    };
  }
  return {
    status: 'ok',
    diffDays,
    text: `Hạn ${formatShortDateKey(dueDateKey)}`,
    badgeClass: 'bg-white/80 text-inkLight'
  };
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function safeGetStorage(key) {
  try {
    return localStorage.getItem(key);
  } catch (e) {
    return null;
  }
}

export function safeSetStorage(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (e) {
    return false;
  }
}

export function safeRemoveStorage(key) {
  try {
    localStorage.removeItem(key);
  } catch (e) {
    // Bỏ qua lỗi trình duyệt chặn storage
  }
}

export function showToast(message, emoji = '✨', options = {}) {
  const { duration = 3000, actionLabel = null, onAction = null } = options;
  const container = document.getElementById('toastContainer');
  if (!container) return;
  const toast = document.createElement('div');
  toast.className = 'toast-anim pointer-events-auto bg-white/95 border-2 border-pinkMist text-ink font-mali text-xs sm:text-sm font-semibold px-3.5 py-2.5 rounded-2xl shadow-lg flex items-center gap-2';
  toast.innerHTML = `<span>${emoji}</span><span class="flex-1">${escapeHtml(message)}</span>`;

  if (actionLabel && typeof onAction === 'function') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ml-1 bg-petalRouge hover:bg-[#cf5b80] text-white text-xs font-bold px-2.5 py-1 rounded-full transition active:scale-95 shrink-0';
    btn.textContent = actionLabel;
    btn.addEventListener('click', () => {
      onAction();
      toast.remove();
    });
    toast.appendChild(btn);
  }

  container.appendChild(toast);
  setTimeout(() => {
    if (!toast.isConnected) return;
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(8px)';
    toast.style.transition = 'all 0.22s ease';
    setTimeout(() => toast.remove(), 240);
  }, duration);
}
