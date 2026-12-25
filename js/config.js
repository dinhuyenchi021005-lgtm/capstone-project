/* ==========================================================
   CẤU HÌNH HỆ THỐNG & HẰNG SỐ DỮ LIỆU
   Bạn có thể dễ dàng chỉnh sửa nhãn mặc định, cột Kanban
   hoặc cấu hình Firebase ngay tại file này.
   ========================================================== */

export const DEFAULT_FIREBASE_CONFIG = {
  apiKey: "",
  authDomain: "",
  projectId: "",
  storageBucket: "",
  messagingSenderId: "",
  appId: ""
};

// Để trống [] = mở cho mọi tài khoản Google (mỗi người 1 sổ tay riêng).
export const ALLOWED_EMAILS = [];

export const FB_CONFIG_KEY = 'so_tay_firebase_config';
export const LOCAL_DATA_KEY = 'so_tay_data_local';
export const userDataKey = (uid) => `so_tay_data_${uid}`;

export const DAY_NAMES = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ Nhật'];

export const DEFAULT_LABELS = [
  { id: 'cat-study',    name: 'Học tập / Đồ án',   icon: '📚', bg: '#b3dee2', tape: '#8dc6cc', accent: '#23666e' },
  { id: 'cat-work',     name: 'Công việc / Media', icon: '✨', bg: '#efcfe3', tape: '#ea9ab2', accent: '#8f3b62' },
  { id: 'cat-personal', name: 'Cá nhân',           icon: '🌿', bg: '#eaf2d7', tape: '#bfd499', accent: '#486927' },
  { id: 'cat-urgent',   name: 'Gấp (Deadline)',    icon: '🔥', bg: '#fbd5dc', tape: '#e27396', accent: '#b8325f' }
];

export const LABEL_SWATCHES = [
  { bg: '#b3dee2', tape: '#8dc6cc', accent: '#23666e' },
  { bg: '#efcfe3', tape: '#ea9ab2', accent: '#8f3b62' },
  { bg: '#eaf2d7', tape: '#bfd499', accent: '#486927' },
  { bg: '#fbd5dc', tape: '#e27396', accent: '#b8325f' },
  { bg: '#fef4d4', tape: '#e9d38a', accent: '#806417' },
  { bg: '#e3def7', tape: '#b8ace6', accent: '#4b3b8c' }
];

export const PRIORITY_LEVELS = [
  { id: '',          icon: '☆',  label: 'Không gắn' },
  { id: 'urgent',    icon: '🔥', label: 'Gấp' },
  { id: 'important', icon: '⭐', label: 'Quan trọng' },
  { id: 'chill',     icon: '☕', label: 'Nhẹ nhàng' }
];

export const KANBAN_STATUSES = [
  { id: 'todo',        label: 'Cần làm',    icon: '📋', bg: '#fffdf9', border: '#e7ddd0', tape: '#b3dee2' },
  { id: 'in_progress', label: 'Đang làm',   icon: '⚡', bg: '#fffaf0', border: '#f0d890', tape: '#e9d38a' },
  { id: 'review',      label: 'Chờ duyệt',  icon: '👀', bg: '#fdf6fa', border: '#ea9ab2', tape: '#ea9ab2' },
  { id: 'done',        label: 'Hoàn thành', icon: '✅', bg: '#f6faf0', border: '#bfd499', tape: '#bfd499' }
];

export const PROJECT_SWATCHES = [
  { bg: '#efcfe3', accent: '#8f3b62' },
  { bg: '#b3dee2', accent: '#23666e' },
  { bg: '#eaf2d7', accent: '#486927' },
  { bg: '#fef4d4', accent: '#806417' },
  { bg: '#fbd5dc', accent: '#b8325f' },
  { bg: '#e3def7', accent: '#4b3b8c' }
];

export const RECURRENCE_OPTIONS = [
  { id: '',         label: 'Không lặp' },
  { id: 'daily',    label: 'Hàng ngày' },
  { id: 'weekdays', label: 'Thứ 2 – Thứ 6' },
  { id: 'weekly',   label: 'Hàng tuần' },
  { id: 'monthly',  label: 'Hàng tháng' }
];
