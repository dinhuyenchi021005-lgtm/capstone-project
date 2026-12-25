/* ==========================================================
   ĐIỂM KHỞI CHẠY CHÍNH CỦA ỨNG DỤNG (ENTRY POINT)
   ========================================================== */

import {
  initFirebaseWithConfig,
  persistLabelsCloud,
  persistProjectCloud,
  persistTaskCloud,
  renderAuthArea,
  resolveActiveFirebaseConfig
} from './firebase.js';
import { initInboxAndBulk, registerInboxEditCallback, renderInbox } from './inbox.js';
import {
  hideModal,
  initModals,
  openEditTaskModal,
  openProjectModal
} from './modals.js';
import { initPomodoro } from './pomodoro.js';
import { registerProjectsCallbacks, renderProjectsView } from './projects.js';
import {
  loadLocalStateForCurrentScope,
  normalizeProject,
  normalizeTask,
  registerRenderCallback,
  saveCurrentStateToLocal,
  state
} from './store.js';
import {
  addDays,
  formatLocalDateKey,
  getMondayOfWeek,
  showToast
} from './utils.js';
import {
  registerOpenEditTask,
  renderCategoryBar,
  renderFilterBanner,
  renderProgressBar,
  renderProjectFilterSelect,
  renderWeekHeader,
  renderWeeklyBoard
} from './weekly.js';

function switchView(view) {
  state.currentView = view;
  const weeklySection = document.getElementById('weeklyViewSection');
  const projectsSection = document.getElementById('projectsViewSection');
  const weekNavGroup = document.getElementById('weekNavGroup');
  const weeklyToolsGroup = document.getElementById('weeklyToolsGroup');
  const weeklyProjFilterWrap = document.getElementById('weeklyProjectFilterWrap');

  const tabWeekly = document.getElementById('tabWeeklyBtn');
  const tabProjects = document.getElementById('tabProjectsBtn');

  if (view === 'projects') {
    weeklySection?.classList.add('hidden');
    projectsSection?.classList.remove('hidden');
    weekNavGroup?.classList.add('hidden');
    weeklyToolsGroup?.classList.add('hidden');
    weeklyProjFilterWrap?.classList.add('hidden');

    tabProjects.className = 'px-3.5 py-1.5 rounded-full bg-petalRouge text-white font-mali font-bold text-xs sm:text-sm shadow-sm transition';
    tabWeekly.className = 'px-3.5 py-1.5 rounded-full text-inkLight hover:text-ink font-mali font-semibold text-xs sm:text-sm transition';
  } else {
    projectsSection?.classList.add('hidden');
    weeklySection?.classList.remove('hidden');
    weekNavGroup?.classList.remove('hidden');
    weeklyToolsGroup?.classList.remove('hidden');
    weeklyProjFilterWrap?.classList.remove('hidden');

    tabWeekly.className = 'px-3.5 py-1.5 rounded-full bg-petalRouge text-white font-mali font-bold text-xs sm:text-sm shadow-sm transition';
    tabProjects.className = 'px-3.5 py-1.5 rounded-full text-inkLight hover:text-ink font-mali font-semibold text-xs sm:text-sm transition';
  }

  renderAll();
}

function renderAll() {
  renderWeekHeader();
  renderCategoryBar();
  renderProjectFilterSelect();
  renderFilterBanner();
  renderProgressBar();
  renderInbox();

  if (state.currentView === 'projects') {
    renderProjectsView();
  } else {
    renderWeeklyBoard();
  }
}

function scrollToTodayColumn() {
  const todayCol = document.querySelector(`[data-day-col="${formatLocalDateKey(new Date())}"]`);
  if (todayCol) todayCol.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
}

function initNavigationAndToolbar() {
  document.getElementById('tabWeeklyBtn')?.addEventListener('click', () => switchView('weekly'));
  document.getElementById('tabProjectsBtn')?.addEventListener('click', () => switchView('projects'));

  document.getElementById('prevWeekBtn')?.addEventListener('click', () => {
    state.currentWeekStart = addDays(state.currentWeekStart, -7);
    renderAll();
  });
  document.getElementById('thisWeekBtn')?.addEventListener('click', () => {
    state.currentWeekStart = getMondayOfWeek(new Date());
    renderAll();
    scrollToTodayColumn();
  });
  document.getElementById('nextWeekBtn')?.addEventListener('click', () => {
    state.currentWeekStart = addDays(state.currentWeekStart, 7);
    renderAll();
  });

  document.getElementById('weeklyProjectFilter')?.addEventListener('change', (e) => {
    state.filterProjectId = e.target.value;
    renderAll();
  });

  const searchInput = document.getElementById('searchTaskInput');
  const clearSearchBtn = document.getElementById('clearSearchBtn');
  searchInput?.addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    clearSearchBtn?.classList.toggle('hidden', !state.searchQuery);
    renderAll();
  });
  clearSearchBtn?.addEventListener('click', () => {
    state.searchQuery = '';
    if (searchInput) searchInput.value = '';
    clearSearchBtn.classList.add('hidden');
    renderAll();
  });

  document.getElementById('resetFilterBtn')?.addEventListener('click', () => {
    state.filterLabelId = 'ALL';
    state.filterProjectId = 'ALL';
    state.searchQuery = '';
    if (searchInput) searchInput.value = '';
    clearSearchBtn?.classList.add('hidden');
    renderAll();
  });

  const focusBtn = document.getElementById('focusModeBtn');
  focusBtn?.addEventListener('click', () => {
    state.focusMode = !state.focusMode;
    if (state.focusMode) {
      state.currentWeekStart = getMondayOfWeek(new Date());
      focusBtn.classList.add('bg-petalRouge', 'text-white', 'border-white');
      focusBtn.classList.remove('bg-paper', 'text-ink', 'border-pinkMist/65');
      renderAll();
      setTimeout(scrollToTodayColumn, 60);
      showToast('Đang bật chế độ Tập trung hôm nay!', '🎯');
    } else {
      focusBtn.classList.remove('bg-petalRouge', 'text-white', 'border-white');
      focusBtn.classList.add('bg-paper', 'text-ink', 'border-pinkMist/65');
      renderAll();
    }
  });

  // Xuất JSON (bao gồm tasks, projects, labels)
  document.getElementById('exportJsonBtn')?.addEventListener('click', () => {
    const payload = {
      app: 'SoTayLichTuan',
      version: 4,
      exportedAt: new Date().toISOString(),
      labels: state.labels,
      projects: state.projects,
      tasks: state.tasks
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `so-tay-du-an-${formatLocalDateKey(new Date())}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Đã xuất file sao lưu (.json)!', '💾');
  });

  // Nhập JSON (hỗ trợ cả v3 cũ và v4 có projects)
  const importInput = document.getElementById('importJsonInput');
  document.getElementById('importJsonBtn')?.addEventListener('click', () => importInput?.click());
  importInput?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const data = JSON.parse(ev.target.result);
        if (!data || !Array.isArray(data.tasks)) throw new Error('Sai định dạng');

        state.tasks = data.tasks
          .filter(t => t && typeof t.title === 'string')
          .map(normalizeTask)
          .filter(Boolean);

        if (Array.isArray(data.projects)) {
          state.projects = data.projects.map(normalizeProject).filter(Boolean);
          state.projects.forEach(p => persistProjectCloud(p));
        }

        if (Array.isArray(data.labels) && data.labels.length > 0) {
          state.labels = data.labels;
          state.activeAddLabelId = state.labels[0].id;
          persistLabelsCloud();
        }

        saveCurrentStateToLocal();
        state.tasks.forEach(t => persistTaskCloud(t));
        renderAll();
        showToast(`Đã khôi phục ${state.tasks.length} việc & ${state.projects.length} dự án!`, '📂');
      } catch (err) {
        showToast('File sao lưu không đúng định dạng .json hợp lệ!', '⚠️');
      } finally {
        importInput.value = '';
      }
    };
    reader.readAsText(file);
  });

  // Đóng popover & modal bằng Escape
  document.addEventListener('click', () => {
    if (state.openQuickLabelPopoverDate) {
      state.openQuickLabelPopoverDate = null;
      renderWeeklyBoard();
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      ['editTaskModal', 'projectModal', 'labelsModal', 'rolloverModal', 'firebaseModal', 'migrateModal', 'bulkImportModal'].forEach(hideModal);
      if (state.openQuickLabelPopoverDate) {
        state.openQuickLabelPopoverDate = null;
        renderWeeklyBoard();
      }
    }
  });
}

// Khởi chạy ứng dụng
registerRenderCallback(renderAll);
registerOpenEditTask(openEditTaskModal);
registerInboxEditCallback(openEditTaskModal);
registerProjectsCallbacks({
  onEditTask: openEditTaskModal,
  onOpenProjectModal: openProjectModal
});

loadLocalStateForCurrentScope();
state.activeConfig = resolveActiveFirebaseConfig();
renderAuthArea();
initNavigationAndToolbar();
initInboxAndBulk();
initModals();
initPomodoro();
renderAll();

if (state.activeConfig) {
  initFirebaseWithConfig(state.activeConfig);
}
setTimeout(scrollToTodayColumn, 120);
