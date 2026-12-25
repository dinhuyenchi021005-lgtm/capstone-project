/* ==========================================================
   KHO DỮ LIỆU TRUNG TÂM (STATE, LOCALSTORAGE & MIGRATION)
   Tương thích ngược hoàn toàn với dữ liệu Lịch Tuần cũ.
   ========================================================== */

import {
  DEFAULT_LABELS,
  LOCAL_DATA_KEY,
  PROJECT_SWATCHES,
  userDataKey
} from './config.js';
import {
  addDays,
  formatLocalDateKey,
  getMondayOfWeek,
  safeGetStorage,
  safeSetStorage
} from './utils.js';

export const state = {
  currentView: 'weekly', // 'weekly' | 'projects'
  currentWeekStart: getMondayOfWeek(new Date()),
  labels: [...DEFAULT_LABELS],
  projects: [],
  tasks: [],
  activeAddLabelId: DEFAULT_LABELS[0].id,
  filterLabelId: 'ALL',
  filterProjectId: 'ALL', // dùng cho bộ lọc ở Lịch Tuần
  activeProjectId: 'ALL', // dùng cho Kanban ở tab Dự Án ('ALL' hoặc project.id)
  searchQuery: '',
  focusMode: false,
  inboxOpen: false,

  editingTaskId: null,
  editingProjectId: null,
  editingLabelId: null,
  selectedLabelSwatchIdx: 0,
  selectedProjectSwatchIdx: 0,
  draggedTaskId: null,
  lastDeletedTask: null,
  pendingRolloverTasks: [],
  openQuickLabelPopoverDate: null,

  currentUser: null,
  activeConfig: null,
  configSource: 'none' // 'override' | 'default' | 'none'
};

// Đăng ký callback render để tránh circular import
let onRenderAll = () => {};
export function registerRenderCallback(fn) {
  onRenderAll = fn;
}
export function triggerRenderAll() {
  onRenderAll();
}

export function normalizeTask(t) {
  if (!t || typeof t !== 'object') return null;
  const done = Boolean(t.done);
  const validStatuses = new Set(['todo', 'in_progress', 'review', 'done']);
  let status = validStatuses.has(t.status) ? t.status : (done ? 'done' : 'todo');
  if (done && status !== 'done') status = 'done';

  const subtasks = Array.isArray(t.subtasks)
    ? t.subtasks
        .filter(s => s && typeof s.title === 'string')
        .map(s => ({
          id: s.id || ('sub-' + Math.random().toString(36).slice(2, 8)),
          title: s.title,
          done: Boolean(s.done)
        }))
    : [];

  return {
    id: t.id || ('task-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6)),
    title: String(t.title || ''),
    date: typeof t.date === 'string' ? t.date : '',
    dueDate: typeof t.dueDate === 'string' ? t.dueDate : '',
    startTime: typeof t.startTime === 'string' ? t.startTime : '',
    endTime: typeof t.endTime === 'string' ? t.endTime : '',
    note: typeof t.note === 'string' ? t.note : '',
    categoryId: t.categoryId || (state.labels[0]?.id || DEFAULT_LABELS[0].id),
    projectId: typeof t.projectId === 'string' ? t.projectId : '',
    status,
    priority: typeof t.priority === 'string' ? t.priority : '',
    recurrence: typeof t.recurrence === 'string' ? t.recurrence : '',
    recurrenceSpawned: Boolean(t.recurrenceSpawned),
    subtasks,
    done: status === 'done',
    tilt: typeof t.tilt === 'number' ? t.tilt : 0.7,
    order: typeof t.order === 'number' ? t.order : 0,
    createdAt: t.createdAt || Date.now(),
    updatedAt: t.updatedAt || Date.now()
  };
}

export function normalizeProject(p) {
  if (!p || typeof p !== 'object') return null;
  return {
    id: p.id || ('proj-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6)),
    name: String(p.name || 'Dự án mới'),
    icon: p.icon || '🗂️',
    bg: p.bg || PROJECT_SWATCHES[0].bg,
    accent: p.accent || PROJECT_SWATCHES[0].accent,
    deadline: typeof p.deadline === 'string' ? p.deadline : '',
    description: typeof p.description === 'string' ? p.description : '',
    archived: Boolean(p.archived),
    createdAt: p.createdAt || Date.now(),
    updatedAt: p.updatedAt || Date.now()
  };
}

export function getCurrentStorageKey() {
  return state.currentUser ? userDataKey(state.currentUser.uid) : LOCAL_DATA_KEY;
}

export function readDataFromStorageKey(key) {
  const raw = safeGetStorage(key);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.tasks)) {
      return {
        tasks: parsed.tasks.map(normalizeTask).filter(Boolean),
        projects: Array.isArray(parsed.projects)
          ? parsed.projects.map(normalizeProject).filter(Boolean)
          : [],
        labels: Array.isArray(parsed.labels) && parsed.labels.length > 0
          ? parsed.labels
          : [...DEFAULT_LABELS]
      };
    }
  } catch (e) {
    return null;
  }
  return null;
}

export function saveCurrentStateToLocal() {
  const payload = JSON.stringify({
    tasks: state.tasks,
    projects: state.projects,
    labels: state.labels,
    updatedAt: Date.now()
  });
  safeSetStorage(getCurrentStorageKey(), payload);
}

export function loadLocalStateForCurrentScope() {
  const data = readDataFromStorageKey(getCurrentStorageKey());
  if (data) {
    state.tasks = data.tasks;
    state.projects = data.projects;
    state.labels = data.labels;
    if (!state.labels.some(l => l.id === state.activeAddLabelId)) {
      state.activeAddLabelId = state.labels[0].id;
    }
  } else if (!state.currentUser) {
    state.labels = [...DEFAULT_LABELS];
    state.activeAddLabelId = state.labels[0].id;
    seedSampleData();
    saveCurrentStateToLocal();
  } else {
    state.tasks = [];
    state.projects = [];
    state.labels = [...DEFAULT_LABELS];
    state.activeAddLabelId = state.labels[0].id;
  }
}

function seedSampleData() {
  const todayKey = formatLocalDateKey(new Date());
  const tomorrowKey = formatLocalDateKey(addDays(new Date(), 1));
  const dayAfterKey = formatLocalDateKey(addDays(new Date(), 2));
  const nextWeekKey = formatLocalDateKey(addDays(new Date(), 6));

  state.projects = [
    {
      id: 'proj-capstone',
      name: 'Đồ án Capstone',
      icon: '🎓',
      bg: '#b3dee2',
      accent: '#23666e',
      deadline: nextWeekKey,
      description: 'Hoàn thiện slide, báo cáo & demo sản phẩm.',
      archived: false,
      createdAt: Date.now(),
      updatedAt: Date.now()
    },
    {
      id: 'proj-media',
      name: 'Kế hoạch Media',
      icon: '🎬',
      bg: '#efcfe3',
      accent: '#8f3b62',
      deadline: dayAfterKey,
      description: 'Sản xuất nội dung video ngắn & bài đăng tuần.',
      archived: false,
      createdAt: Date.now(),
      updatedAt: Date.now()
    }
  ];

  state.tasks = [
    {
      id: 'sample-1',
      title: 'Hoàn thành slide báo cáo đồ án chương 2',
      date: todayKey,
      dueDate: tomorrowKey,
      startTime: '09:30',
      endTime: '11:00',
      note: 'Nhớ chèn biểu đồ khảo sát.',
      categoryId: 'cat-study',
      projectId: 'proj-capstone',
      status: 'in_progress',
      priority: 'important',
      subtasks: [
        { id: 'sub-1', title: 'Tổng hợp số liệu khảo sát', done: true },
        { id: 'sub-2', title: 'Vẽ biểu đồ & xuất ảnh PNG', done: false },
        { id: 'sub-3', title: 'Chỉnh bố cục slide 5-10', done: false }
      ],
      done: false,
      tilt: -0.7,
      order: 1,
      createdAt: Date.now(),
      updatedAt: Date.now()
    },
    {
      id: 'sample-2',
      title: 'Lên kịch bản & quay video ngắn',
      date: todayKey,
      dueDate: todayKey,
      startTime: '14:00',
      endTime: '15:30',
      note: '',
      categoryId: 'cat-work',
      projectId: 'proj-media',
      status: 'done',
      priority: '',
      subtasks: [],
      done: true,
      tilt: 0.7,
      order: 2,
      createdAt: Date.now(),
      updatedAt: Date.now()
    },
    {
      id: 'sample-3',
      title: 'Nộp bài tập nhóm trước 23:59!',
      date: tomorrowKey,
      dueDate: tomorrowKey,
      startTime: '20:00',
      endTime: '',
      note: '',
      categoryId: 'cat-urgent',
      projectId: 'proj-capstone',
      status: 'review',
      priority: 'urgent',
      subtasks: [],
      done: false,
      tilt: -0.6,
      order: 1,
      createdAt: Date.now(),
      updatedAt: Date.now()
    },
    {
      id: 'sample-4',
      title: 'Đi dạo & uống trà sữa thư giãn',
      date: dayAfterKey,
      dueDate: '',
      startTime: '17:30',
      endTime: '',
      note: '',
      categoryId: 'cat-personal',
      projectId: '',
      status: 'todo',
      priority: 'chill',
      subtasks: [],
      done: false,
      tilt: 0.6,
      order: 1,
      createdAt: Date.now(),
      updatedAt: Date.now()
    }
  ];
}

export function getActiveAddLabel() {
  return state.labels.find(l => l.id === state.activeAddLabelId) || state.labels[0] || DEFAULT_LABELS[0];
}

export function getProjectStats(projectId) {
  const projTasks = state.tasks.filter(t => t.projectId === projectId);
  const total = projTasks.length;
  const done = projTasks.filter(t => t.done || t.status === 'done').length;
  const inProgress = projTasks.filter(t => t.status === 'in_progress').length;
  const review = projTasks.filter(t => t.status === 'review').length;
  const pct = total === 0 ? 0 : Math.round((done / total) * 100);
  return { total, done, inProgress, review, pct };
}
