/* ==========================================================
   QUẢN LÝ CÁC HỘP THOẠI (MODALS):
   1. Sửa công việc + Checklist việc con + Dự án + Deadline
   2. Tạo / Sửa Dự án
   3. Tuỳ chỉnh nhãn màu
   4. Dời việc trễ
   5. Cài đặt Firebase & Migrate dữ liệu
   ========================================================== */

import {
  FB_CONFIG_KEY,
  KANBAN_STATUSES,
  LABEL_SWATCHES,
  LOCAL_DATA_KEY,
  PRIORITY_LEVELS,
  PROJECT_SWATCHES,
  RECURRENCE_OPTIONS
} from './config.js';
import {
  clearFirebaseError,
  deleteProjectCloud,
  getFbRefs,
  handleGoogleSignIn,
  initFirebaseWithConfig,
  mapFirebaseError,
  parseFirebaseConfigInput,
  persistLabelsCloud,
  persistProjectCloud,
  persistTaskCloud,
  resolveActiveFirebaseConfig,
  showFirebaseError
} from './firebase.js';
import {
  normalizeProject,
  readDataFromStorageKey,
  saveCurrentStateToLocal,
  state,
  triggerRenderAll
} from './store.js';
import {
  addDays,
  escapeHtml,
  formatLocalDateKey,
  formatShortDate,
  safeRemoveStorage,
  safeSetStorage,
  showToast
} from './utils.js';
import { deleteTaskWithUndo, spawnNextRecurrenceIfNeeded } from './weekly.js';

export function showModal(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.remove('hidden');
  el.classList.add('flex');
}

export function hideModal(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.add('hidden');
  el.classList.remove('flex');
}

/* ----------------------------------------------------------
   1. MODAL SỬA NOTE / CÔNG VIỆC + SUBTASKS
   ---------------------------------------------------------- */
let draftSubtasks = [];

function renderSubtasksEditor() {
  const listEl = document.getElementById('editTaskSubtasksList');
  if (!listEl) return;
  listEl.innerHTML = '';

  if (draftSubtasks.length === 0) {
    listEl.innerHTML = `<div class="text-xs text-inkLight/70 font-mali italic px-1">Chưa có việc con nào.</div>`;
    return;
  }

  draftSubtasks.forEach((sub, idx) => {
    const row = document.createElement('div');
    row.className = 'flex items-center gap-2 bg-white border border-pinkMist/40 rounded-xl px-2.5 py-1.5';

    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.className = 'cute-checkbox';
    cb.checked = Boolean(sub.done);
    cb.addEventListener('change', () => {
      sub.done = cb.checked;
      renderSubtasksEditor();
    });

    const txt = document.createElement('span');
    txt.className = `flex-1 text-sm font-mali ${sub.done ? 'line-through text-inkLight' : 'text-ink'}`;
    txt.textContent = sub.title;

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'text-xs text-rose-500 hover:bg-rose-50 px-1.5 py-0.5 rounded-full font-bold';
    del.textContent = '✕';
    del.addEventListener('click', () => {
      draftSubtasks.splice(idx, 1);
      renderSubtasksEditor();
    });

    row.appendChild(cb);
    row.appendChild(txt);
    row.appendChild(del);
    listEl.appendChild(row);
  });
}

export function openEditTaskModal(taskId) {
  const task = state.tasks.find(t => t.id === taskId);
  if (!task) return;
  state.editingTaskId = taskId;

  document.getElementById('editTaskTitle').value = task.title || '';
  document.getElementById('editTaskDate').value = task.date || '';
  document.getElementById('editTaskDueDate').value = task.dueDate || '';
  document.getElementById('editTaskStartTime').value = task.startTime || '';
  document.getElementById('editTaskEndTime').value = task.endTime || '';
  document.getElementById('editTaskNote').value = task.note || '';

  // Dropdown Dự án
  const projSel = document.getElementById('editTaskProject');
  projSel.innerHTML = `<option value="">-- Không gắn dự án --</option>`;
  state.projects
    .filter(p => !p.archived || p.id === task.projectId)
    .forEach(p => {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = `${p.icon} ${p.name}`;
      projSel.appendChild(opt);
    });
  projSel.value = task.projectId || '';

  // Dropdown Trạng thái Kanban
  const statusSel = document.getElementById('editTaskStatus');
  statusSel.innerHTML = '';
  KANBAN_STATUSES.forEach(st => {
    const opt = document.createElement('option');
    opt.value = st.id;
    opt.textContent = `${st.icon} ${st.label}`;
    statusSel.appendChild(opt);
  });
  statusSel.value = task.status || (task.done ? 'done' : 'todo');

  // Dropdown Lặp lại định kỳ
  const recSel = document.getElementById('editTaskRecurrence');
  if (recSel) {
    recSel.innerHTML = '';
    RECURRENCE_OPTIONS.forEach(optData => {
      const opt = document.createElement('option');
      opt.value = optData.id;
      opt.textContent = optData.label;
      recSel.appendChild(opt);
    });
    recSel.value = task.recurrence || '';
  }

  // Subtasks
  draftSubtasks = Array.isArray(task.subtasks)
    ? task.subtasks.map(s => ({ ...s }))
    : [];
  renderSubtasksEditor();

  // Priority pills
  const prioList = document.getElementById('editTaskPriorityList');
  prioList.innerHTML = '';
  PRIORITY_LEVELS.forEach(p => {
    const isSel = (task.priority || '') === p.id;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.prioId = p.id;
    btn.className = `edit-prio-pill font-mali text-xs px-2.5 py-1 rounded-full border-2 transition flex items-center gap-1 ${
      isSel ? 'bg-petalFrost border-petalRouge font-bold text-ink shadow-sm' : 'bg-white border-pinkMist/40 text-inkLight'
    }`;
    btn.innerHTML = `<span>${p.icon}</span><span>${p.label}</span>`;
    btn.addEventListener('click', () => {
      prioList.querySelectorAll('.edit-prio-pill').forEach(b => {
        b.className = 'edit-prio-pill font-mali text-xs px-2.5 py-1 rounded-full border-2 transition flex items-center gap-1 bg-white border-pinkMist/40 text-inkLight';
      });
      btn.className = 'edit-prio-pill font-mali text-xs px-2.5 py-1 rounded-full border-2 transition flex items-center gap-1 bg-petalFrost border-petalRouge font-bold text-ink shadow-sm';
    });
    prioList.appendChild(btn);
  });

  // Label pills
  const catList = document.getElementById('editTaskCategoryList');
  catList.innerHTML = '';
  state.labels.forEach(cat => {
    const isSel = cat.id === task.categoryId;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.catId = cat.id;
    btn.className = `edit-cat-pill font-mali text-xs px-2.5 py-1 rounded-full border-2 transition flex items-center gap-1 ${
      isSel ? 'border-petalRouge font-bold shadow-sm' : 'border-white opacity-85'
    }`;
    btn.style.backgroundColor = cat.bg;
    btn.innerHTML = `<span>${escapeHtml(cat.icon)}</span><span>${escapeHtml(cat.name)}</span>`;
    btn.addEventListener('click', () => {
      catList.querySelectorAll('.edit-cat-pill').forEach(b => {
        b.classList.remove('border-petalRouge', 'font-bold', 'shadow-sm');
        b.classList.add('border-white', 'opacity-85');
      });
      btn.classList.add('border-petalRouge', 'font-bold', 'shadow-sm');
      btn.classList.remove('border-white', 'opacity-85');
    });
    catList.appendChild(btn);
  });

  showModal('editTaskModal');
}

/* ----------------------------------------------------------
   2. MODAL TẠO / SỬA DỰ ÁN
   ---------------------------------------------------------- */
function renderProjectSwatches() {
  const box = document.getElementById('projectColorSwatches');
  if (!box) return;
  box.innerHTML = '';
  PROJECT_SWATCHES.forEach((sw, idx) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `w-7 h-7 rounded-full border-2 transition ${idx === state.selectedProjectSwatchIdx ? 'border-petalRouge scale-110 shadow-sm' : 'border-white'}`;
    b.style.backgroundColor = sw.bg;
    b.addEventListener('click', () => {
      state.selectedProjectSwatchIdx = idx;
      renderProjectSwatches();
    });
    box.appendChild(b);
  });
}

export function openProjectModal(projectId = null) {
  state.editingProjectId = projectId;
  const proj = projectId ? state.projects.find(p => p.id === projectId) : null;

  document.getElementById('projectModalTitle').textContent = proj ? '✏️ Sửa dự án' : '🗂️ Tạo dự án mới';
  document.getElementById('projectEmojiInput').value = proj?.icon || '🗂️';
  document.getElementById('projectNameInput').value = proj?.name || '';
  document.getElementById('projectDeadlineInput').value = proj?.deadline || '';
  document.getElementById('projectDescInput').value = proj?.description || '';
  document.getElementById('deleteProjectBtn').classList.toggle('hidden', !proj);

  state.selectedProjectSwatchIdx = proj
    ? Math.max(0, PROJECT_SWATCHES.findIndex(s => s.bg === proj.bg))
    : 0;
  renderProjectSwatches();
  showModal('projectModal');
}

/* ----------------------------------------------------------
   3. MODAL QUẢN LÝ NHÃN
   ---------------------------------------------------------- */
function renderLabelsManager() {
  const container = document.getElementById('labelsListContainer');
  container.innerHTML = '';

  state.labels.forEach(l => {
    const row = document.createElement('div');
    row.className = 'flex items-center justify-between gap-2 bg-white border border-pinkMist/45 rounded-2xl px-3 py-2';
    row.innerHTML = `
      <div class="flex items-center gap-2 min-w-0">
        <span class="w-7 h-7 rounded-full flex items-center justify-center text-sm shrink-0 border border-white shadow-sm" style="background-color:${escapeHtml(l.bg)}">${escapeHtml(l.icon)}</span>
        <span class="font-mali text-sm font-semibold text-ink truncate">${escapeHtml(l.name)}</span>
      </div>
      <div class="flex items-center gap-1 shrink-0">
        <button type="button" data-edit-label="${escapeHtml(l.id)}" class="text-xs font-mali font-semibold text-inkLight hover:text-ink px-2 py-1 rounded-full hover:bg-creamNote">Sửa</button>
        <button type="button" data-del-label="${escapeHtml(l.id)}" class="text-xs font-mali font-semibold text-rose-500 hover:bg-rose-50 px-2 py-1 rounded-full ${state.labels.length <= 1 ? 'opacity-40 pointer-events-none' : ''}">Xoá</button>
      </div>
    `;
    row.querySelector('[data-edit-label]').addEventListener('click', () => {
      state.editingLabelId = l.id;
      document.getElementById('labelFormTitle').textContent = `✏️ Sửa nhãn: ${l.name}`;
      document.getElementById('labelEmojiInput').value = l.icon;
      document.getElementById('labelNameInput').value = l.name;
      state.selectedLabelSwatchIdx = Math.max(0, LABEL_SWATCHES.findIndex(s => s.bg === l.bg));
      renderLabelSwatches();
      document.getElementById('cancelLabelEditBtn').classList.remove('hidden');
    });
    row.querySelector('[data-del-label]').addEventListener('click', () => {
      if (state.labels.length <= 1) return;
      state.labels = state.labels.filter(x => x.id !== l.id);
      if (state.activeAddLabelId === l.id) state.activeAddLabelId = state.labels[0].id;
      if (state.filterLabelId === l.id) state.filterLabelId = 'ALL';
      saveCurrentStateToLocal();
      persistLabelsCloud();
      renderLabelsManager();
      triggerRenderAll();
      showToast('Đã xoá nhãn!', '🗑️');
    });
    container.appendChild(row);
  });

  renderLabelSwatches();
}

function renderLabelSwatches() {
  const box = document.getElementById('labelColorSwatches');
  box.innerHTML = '';
  LABEL_SWATCHES.forEach((sw, idx) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `w-6 h-6 rounded-full border-2 transition ${idx === state.selectedLabelSwatchIdx ? 'border-petalRouge scale-110 shadow-sm' : 'border-white'}`;
    b.style.backgroundColor = sw.bg;
    b.addEventListener('click', () => {
      state.selectedLabelSwatchIdx = idx;
      renderLabelSwatches();
    });
    box.appendChild(b);
  });
}

function resetLabelForm() {
  state.editingLabelId = null;
  document.getElementById('labelFormTitle').textContent = '➕ Thêm nhãn mới';
  document.getElementById('labelEmojiInput').value = '🌸';
  document.getElementById('labelNameInput').value = '';
  document.getElementById('cancelLabelEditBtn').classList.add('hidden');
}

/* ----------------------------------------------------------
   4. DỜI VIỆC TRỄ
   ---------------------------------------------------------- */
function executeRollover(targetDateKey, onlyStrictlyPast = false) {
  const todayKey = formatLocalDateKey(new Date());
  const list = onlyStrictlyPast
    ? state.pendingRolloverTasks.filter(t => t.date < todayKey)
    : state.pendingRolloverTasks;

  const existing = state.tasks.filter(t => t.date === targetDateKey);
  let maxOrder = existing.reduce((m, t) => Math.max(m, t.order ?? 0), 0);

  list.forEach(t => {
    maxOrder += 1;
    t.date = targetDateKey;
    t.order = maxOrder;
    t.updatedAt = Date.now();
    persistTaskCloud(t);
  });

  saveCurrentStateToLocal();
  hideModal('rolloverModal');
  triggerRenderAll();
  showToast(`Đã dời ${list.length} công việc chưa xong!`, '📌');
  state.pendingRolloverTasks = [];
}

/* ----------------------------------------------------------
   5. ĐĂNG KÝ SỰ KIỆN CHO TẤT CẢ MODALS
   ---------------------------------------------------------- */
export function initModals() {
  // Edit Task Modal
  document.getElementById('closeEditTaskModal')?.addEventListener('click', () => hideModal('editTaskModal'));
  document.getElementById('cancelEditTaskBtn')?.addEventListener('click', () => hideModal('editTaskModal'));
  document.getElementById('editTaskModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'editTaskModal') hideModal('editTaskModal');
  });

  const addSubInput = document.getElementById('addSubtaskInput');
  const addSubBtn = document.getElementById('addSubtaskBtn');
  const handleAddSubtask = () => {
    const val = addSubInput?.value.trim();
    if (!val) return;
    draftSubtasks.push({
      id: 'sub-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5),
      title: val,
      done: false
    });
    addSubInput.value = '';
    renderSubtasksEditor();
  };
  addSubBtn?.addEventListener('click', handleAddSubtask);
  addSubInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleAddSubtask();
    }
  });

  document.getElementById('saveEditTaskBtn')?.addEventListener('click', () => {
    const task = state.tasks.find(t => t.id === state.editingTaskId);
    if (!task) return;
    const newTitle = document.getElementById('editTaskTitle').value.trim();
    if (!newTitle) {
      showToast('Nội dung công việc không được để trống nhé!', '✏️');
      return;
    }

    task.title = newTitle;
    task.date = document.getElementById('editTaskDate').value || '';
    task.dueDate = document.getElementById('editTaskDueDate').value || '';
    task.startTime = document.getElementById('editTaskStartTime').value;
    task.endTime = document.getElementById('editTaskEndTime').value;
    task.note = document.getElementById('editTaskNote').value.trim();
    task.projectId = document.getElementById('editTaskProject').value || '';
    task.status = document.getElementById('editTaskStatus').value || 'todo';
    task.done = task.status === 'done';
    task.recurrence = document.getElementById('editTaskRecurrence')?.value || '';
    task.subtasks = draftSubtasks.map(s => ({ ...s }));
    if (task.done) {
      spawnNextRecurrenceIfNeeded(task);
    }

    const selPrio = document.querySelector('#editTaskPriorityList .border-petalRouge');
    if (selPrio) task.priority = selPrio.dataset.prioId;

    const selCat = document.querySelector('#editTaskCategoryList .border-petalRouge');
    if (selCat) task.categoryId = selCat.dataset.catId;

    task.updatedAt = Date.now();
    saveCurrentStateToLocal();
    persistTaskCloud(task);
    triggerRenderAll();
    hideModal('editTaskModal');
    showToast('Đã cập nhật công việc!', '✨');
  });

  document.getElementById('deleteTaskBtn')?.addEventListener('click', () => {
    if (!state.editingTaskId) return;
    const id = state.editingTaskId;
    hideModal('editTaskModal');
    deleteTaskWithUndo(id);
  });

  // Project Modal
  document.getElementById('closeProjectModal')?.addEventListener('click', () => hideModal('projectModal'));
  document.getElementById('cancelProjectBtn')?.addEventListener('click', () => hideModal('projectModal'));
  document.getElementById('projectModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'projectModal') hideModal('projectModal');
  });

  document.getElementById('saveProjectBtn')?.addEventListener('click', () => {
    const name = document.getElementById('projectNameInput').value.trim();
    if (!name) {
      showToast('Vui lòng nhập tên dự án!', '🗂️');
      return;
    }
    const icon = document.getElementById('projectEmojiInput').value.trim() || '🗂️';
    const deadline = document.getElementById('projectDeadlineInput').value || '';
    const description = document.getElementById('projectDescInput').value.trim();
    const sw = PROJECT_SWATCHES[state.selectedProjectSwatchIdx] || PROJECT_SWATCHES[0];

    if (state.editingProjectId) {
      const target = state.projects.find(p => p.id === state.editingProjectId);
      if (target) {
        target.name = name;
        target.icon = icon;
        target.deadline = deadline;
        target.description = description;
        target.bg = sw.bg;
        target.accent = sw.accent;
        target.updatedAt = Date.now();
        persistProjectCloud(target);
      }
      showToast('Đã cập nhật dự án!', '✨');
    } else {
      const newProj = normalizeProject({
        id: 'proj-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5),
        name,
        icon,
        bg: sw.bg,
        accent: sw.accent,
        deadline,
        description,
        archived: false,
        createdAt: Date.now(),
        updatedAt: Date.now()
      });
      state.projects.push(newProj);
      state.activeProjectId = newProj.id;
      persistProjectCloud(newProj);
      showToast('Đã tạo dự án mới!', '🎉');
    }

    saveCurrentStateToLocal();
    hideModal('projectModal');
    triggerRenderAll();
  });

  document.getElementById('deleteProjectBtn')?.addEventListener('click', () => {
    const id = state.editingProjectId;
    if (!id) return;
    state.projects = state.projects.filter(p => p.id !== id);
    state.tasks.forEach(t => {
      if (t.projectId === id) {
        t.projectId = '';
        t.updatedAt = Date.now();
        persistTaskCloud(t);
      }
    });
    if (state.activeProjectId === id) state.activeProjectId = 'ALL';
    if (state.filterProjectId === id) state.filterProjectId = 'ALL';

    saveCurrentStateToLocal();
    deleteProjectCloud(id);
    hideModal('projectModal');
    triggerRenderAll();
    showToast('Đã xoá dự án (các việc bên trong vẫn được giữ lại).', '🗑️');
  });

  // Labels Modal
  document.getElementById('manageLabelsBtn')?.addEventListener('click', () => {
    resetLabelForm();
    renderLabelsManager();
    showModal('labelsModal');
  });
  document.getElementById('closeLabelsModal')?.addEventListener('click', () => hideModal('labelsModal'));
  document.getElementById('cancelLabelEditBtn')?.addEventListener('click', resetLabelForm);
  document.getElementById('labelsModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'labelsModal') hideModal('labelsModal');
  });

  document.getElementById('saveLabelBtn')?.addEventListener('click', () => {
    const name = document.getElementById('labelNameInput').value.trim();
    const icon = document.getElementById('labelEmojiInput').value.trim() || '🏷️';
    if (!name) {
      showToast('Vui lòng nhập tên nhãn!', '🏷️');
      return;
    }
    const sw = LABEL_SWATCHES[state.selectedLabelSwatchIdx] || LABEL_SWATCHES[0];

    if (state.editingLabelId) {
      const target = state.labels.find(l => l.id === state.editingLabelId);
      if (target) {
        target.name = name;
        target.icon = icon;
        target.bg = sw.bg;
        target.tape = sw.tape;
        target.accent = sw.accent;
      }
      showToast('Đã cập nhật nhãn!', '✨');
    } else {
      state.labels.push({
        id: 'cat-' + Date.now(),
        name,
        icon,
        bg: sw.bg,
        tape: sw.tape,
        accent: sw.accent
      });
      showToast('Đã thêm nhãn mới!', '🎉');
    }

    resetLabelForm();
    saveCurrentStateToLocal();
    persistLabelsCloud();
    renderLabelsManager();
    triggerRenderAll();
  });

  // Rollover Modal
  document.getElementById('rolloverBtn')?.addEventListener('click', () => {
    const todayKey = formatLocalDateKey(new Date());
    const tomorrowDate = addDays(new Date(), 1);
    state.pendingRolloverTasks = state.tasks.filter(t => !t.done && t.date && t.date <= todayKey);

    if (state.pendingRolloverTasks.length === 0) {
      showToast('Tuyệt vời! Không có việc nào bị trễ cần dời.', '🎉');
      return;
    }

    const strictlyOverdueCount = state.pendingRolloverTasks.filter(t => t.date < todayKey).length;
    document.getElementById('rolloverSummaryText').textContent =
      `Tìm thấy ${state.pendingRolloverTasks.length} công việc chưa hoàn thành từ hôm nay và các ngày trước. Bạn muốn chuyển chúng sang ngày mai (${formatShortDate(tomorrowDate)}) hay dời các việc quá hạn về hôm nay?`;

    const listEl = document.getElementById('rolloverPreviewList');
    listEl.innerHTML = '';
    state.pendingRolloverTasks.slice(0, 12).forEach(t => {
      const item = document.createElement('div');
      item.className = 'flex items-center justify-between gap-2 text-xs font-mali text-ink bg-paper px-2.5 py-1.5 rounded-xl';
      item.innerHTML = `<span class="truncate">• ${escapeHtml(t.title)}</span><span class="text-inkLight shrink-0">${escapeHtml(t.date)}</span>`;
      listEl.appendChild(item);
    });

    document.getElementById('confirmRolloverTodayBtn').classList.toggle('hidden', strictlyOverdueCount === 0);
    showModal('rolloverModal');
  });

  document.getElementById('cancelRolloverBtn')?.addEventListener('click', () => hideModal('rolloverModal'));
  document.getElementById('confirmRolloverTodayBtn')?.addEventListener('click', () => {
    executeRollover(formatLocalDateKey(new Date()), true);
  });
  document.getElementById('confirmRolloverTomorrowBtn')?.addEventListener('click', () => {
    executeRollover(formatLocalDateKey(addDays(new Date(), 1)), false);
  });
  document.getElementById('rolloverModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'rolloverModal') hideModal('rolloverModal');
  });

  // Firebase Modal
  document.getElementById('closeFirebaseModal')?.addEventListener('click', () => hideModal('firebaseModal'));
  document.getElementById('firebaseModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'firebaseModal') hideModal('firebaseModal');
  });
  document.getElementById('retryRedirectLoginBtn')?.addEventListener('click', () => handleGoogleSignIn(true));

  document.getElementById('saveFirebaseConfigBtn')?.addEventListener('click', async () => {
    const raw = document.getElementById('firebaseConfigInput').value.trim();
    const parsed = parseFirebaseConfigInput(raw);
    if (!parsed) {
      showFirebaseError({
        message: 'Không tìm thấy đủ 4 trường bắt buộc (apiKey, authDomain, projectId, appId). Hãy copy nguyên đoạn firebaseConfig từ Firebase Console nhé!',
        showModal: true,
        offerRedirect: false
      });
      return;
    }
    clearFirebaseError();
    safeSetStorage(FB_CONFIG_KEY, JSON.stringify(parsed, null, 2));
    const ok = await initFirebaseWithConfig(parsed);
    if (ok) {
      showToast('Đã lưu cấu hình & kết nối Firebase!', '☁️');
      hideModal('firebaseModal');
    }
  });

  document.getElementById('clearFirebaseConfigBtn')?.addEventListener('click', async () => {
    safeRemoveStorage(FB_CONFIG_KEY);
    document.getElementById('firebaseConfigInput').value = '';
    clearFirebaseError();
    const { fbAuth, fbAuthMod } = getFbRefs();
    if (fbAuth && fbAuthMod && state.currentUser) {
      await fbAuthMod.signOut(fbAuth);
    }
    const nextCfg = resolveActiveFirebaseConfig();
    await initFirebaseWithConfig(nextCfg);
    showToast('Đã xoá cấu hình lưu tạm!', '🗑️');
    hideModal('firebaseModal');
  });

  // Migrate Modal
  document.getElementById('migrateSkipBtn')?.addEventListener('click', () => hideModal('migrateModal'));
  document.getElementById('migrateUploadBtn')?.addEventListener('click', async () => {
    const localData = readDataFromStorageKey(LOCAL_DATA_KEY);
    const { fbDb, fbStoreMod } = getFbRefs();
    if (localData && state.currentUser && fbDb && fbStoreMod) {
      const batch = fbStoreMod.writeBatch(fbDb);
      localData.tasks.forEach(t => {
        const ref = fbStoreMod.doc(fbDb, 'users', state.currentUser.uid, 'tasks', t.id);
        batch.set(ref, { ...t, updatedAt: Date.now() }, { merge: true });
      });
      (localData.projects || []).forEach(p => {
        const ref = fbStoreMod.doc(fbDb, 'users', state.currentUser.uid, 'projects', p.id);
        batch.set(ref, { ...p, updatedAt: Date.now() }, { merge: true });
      });
      const settingsRef = fbStoreMod.doc(fbDb, 'users', state.currentUser.uid, 'settings', 'app');
      batch.set(settingsRef, { labels: localData.labels, updatedAt: Date.now() }, { merge: true });
      try {
        await batch.commit();
        showToast(`Đã đẩy ${localData.tasks.length} công việc lên đám mây!`, '🎉');
      } catch (err) {
        showFirebaseError(mapFirebaseError(err));
      }
    }
    hideModal('migrateModal');
  });
}
