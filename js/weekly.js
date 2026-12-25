/* ==========================================================
   GIAO DIỆN & LOGIC LỊCH TUẦN 7 CỘT (T2 - CN)
   ========================================================== */

import { DAY_NAMES, DEFAULT_LABELS, PRIORITY_LEVELS, RECURRENCE_OPTIONS } from './config.js';
import { deleteTaskCloud, persistTaskCloud } from './firebase.js';
import {
  getActiveAddLabel,
  normalizeTask,
  saveCurrentStateToLocal,
  state,
  triggerRenderAll
} from './store.js';
import {
  addDays,
  escapeHtml,
  formatFullDate,
  formatLocalDateKey,
  formatShortDate,
  formatShortDateKey,
  getDeadlineInfo,
  getWeekDates,
  showToast
} from './utils.js';

let openEditTaskCallback = () => {};
export function registerOpenEditTask(fn) {
  openEditTaskCallback = fn;
}

export function renderWeekHeader() {
  const weekDates = getWeekDates(state.currentWeekStart);
  const el = document.getElementById('weekRangeLabel');
  if (el) {
    el.textContent = `${formatFullDate(weekDates[0])} – ${formatFullDate(weekDates[6])}`;
  }
}

export function renderProgressBar() {
  const weekKeys = new Set(getWeekDates(state.currentWeekStart).map(formatLocalDateKey));
  const weekTasks = state.tasks.filter(t => weekKeys.has(t.date));
  const total = weekTasks.length;
  const done = weekTasks.filter(t => t.done).length;
  const pct = total === 0 ? 0 : Math.round((done / total) * 100);

  const countEl = document.getElementById('progressCountText');
  const pctEl = document.getElementById('progressPercentText');
  const fillEl = document.getElementById('progressBarFill');
  if (countEl) countEl.textContent = `${done}/${total} việc`;
  if (pctEl) pctEl.textContent = `${pct}%`;
  if (fillEl) fillEl.style.width = `${pct}%`;
}

export function renderCategoryBar() {
  const bar = document.getElementById('categoryBar');
  if (!bar) return;
  bar.innerHTML = '';

  const allBtn = document.createElement('button');
  allBtn.type = 'button';
  const isAll = state.filterLabelId === 'ALL';
  allBtn.className = `font-mali text-xs sm:text-sm px-3 py-1 rounded-full transition flex items-center gap-1 border-2 ${
    isAll
      ? 'bg-petalRouge text-white font-bold shadow-sm border-white'
      : 'bg-paper text-inkLight hover:text-ink font-medium border-pinkMist/45'
  }`;
  allBtn.innerHTML = `<span>🌈</span><span>Tất cả</span>`;
  allBtn.addEventListener('click', () => {
    state.filterLabelId = 'ALL';
    triggerRenderAll();
  });
  bar.appendChild(allBtn);

  state.labels.forEach(cat => {
    const isFiltered = state.filterLabelId === cat.id;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `font-mali text-xs sm:text-sm px-3 py-1 rounded-full transition flex items-center gap-1 border-2 ${
      isFiltered ? 'font-bold shadow-md scale-[1.03]' : 'font-medium opacity-92 hover:opacity-100'
    }`;
    btn.style.backgroundColor = cat.bg;
    btn.style.borderColor = isFiltered ? '#e27396' : '#ffffff';
    btn.style.color = '#4a3f46';
    btn.title = 'Bấm để lọc theo nhãn này';
    btn.innerHTML = `<span>${escapeHtml(cat.icon)}</span><span>${escapeHtml(cat.name)}</span>`;
    btn.addEventListener('click', () => {
      state.filterLabelId = state.filterLabelId === cat.id ? 'ALL' : cat.id;
      triggerRenderAll();
    });
    bar.appendChild(btn);
  });
}

export function renderProjectFilterSelect() {
  const sel = document.getElementById('weeklyProjectFilter');
  if (!sel) return;
  const current = state.filterProjectId || 'ALL';
  sel.innerHTML = `<option value="ALL">🗂️ Tất cả dự án</option>`;
  state.projects
    .filter(p => !p.archived)
    .forEach(p => {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = `${p.icon} ${p.name}`;
      sel.appendChild(opt);
    });
  const unOpt = document.createElement('option');
  unOpt.value = 'NONE';
  unOpt.textContent = '📌 Việc lẻ (chưa gắn dự án)';
  sel.appendChild(unOpt);

  sel.value = Array.from(sel.options).some(o => o.value === current) ? current : 'ALL';
}

export function renderFilterBanner() {
  const banner = document.getElementById('filterNoticeBanner');
  const textEl = document.getElementById('filterNoticeText');
  if (!banner || !textEl) return;

  const hasCat = state.filterLabelId !== 'ALL';
  const hasProj = state.currentView === 'weekly' && state.filterProjectId !== 'ALL';
  const hasSearch = state.searchQuery.trim().length > 0;

  if (!hasCat && !hasProj && !hasSearch) {
    banner.classList.add('hidden');
    banner.classList.remove('flex');
    return;
  }

  const parts = [];
  if (hasCat) {
    const cat = state.labels.find(l => l.id === state.filterLabelId);
    if (cat) parts.push(`nhãn "${cat.icon} ${cat.name}"`);
  }
  if (hasProj) {
    if (state.filterProjectId === 'NONE') {
      parts.push('việc lẻ chưa gắn dự án');
    } else {
      const proj = state.projects.find(p => p.id === state.filterProjectId);
      if (proj) parts.push(`dự án "${proj.icon} ${proj.name}"`);
    }
  }
  if (hasSearch) parts.push(`từ khoá "${state.searchQuery.trim()}"`);

  textEl.textContent = `🔎 Đang lọc theo ${parts.join(' và ')} — các việc khác đang tạm ẩn.`;
  banner.classList.remove('hidden');
  banner.classList.add('flex');
}

export function renderWeeklyBoard() {
  const board = document.getElementById('weeklyBoard');
  if (!board) return;

  const weekDates = getWeekDates(state.currentWeekStart);
  const todayKey = formatLocalDateKey(new Date());
  const q = state.searchQuery.trim().toLowerCase();
  const addLabel = getActiveAddLabel();

  board.innerHTML = '';

  weekDates.forEach((date, idx) => {
    const dateKey = formatLocalDateKey(date);
    const isToday = dateKey === todayKey;

    const dayTasks = state.tasks
      .filter(t => t.date === dateKey)
      .filter(t => state.filterLabelId === 'ALL' || t.categoryId === state.filterLabelId)
      .filter(t => {
        if (state.filterProjectId === 'ALL') return true;
        if (state.filterProjectId === 'NONE') return !t.projectId;
        return t.projectId === state.filterProjectId;
      })
      .filter(t => !q || (t.title || '').toLowerCase().includes(q) || (t.note || '').toLowerCase().includes(q))
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

    const col = document.createElement('div');
    col.dataset.dayCol = dateKey;
    col.className = `day-column ${isToday ? 'today-highlight' : ''} ${state.focusMode && !isToday ? 'focus-dimmed' : ''}`;

    if (isToday) {
      const colTape = document.createElement('div');
      colTape.className = 'column-washi-tape';
      col.appendChild(colTape);
    }

    col.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      col.classList.add('drag-over');
    });
    col.addEventListener('dragleave', (e) => {
      if (!col.contains(e.relatedTarget)) col.classList.remove('drag-over');
    });
    col.addEventListener('drop', (e) => {
      e.preventDefault();
      col.classList.remove('drag-over');
      const taskId = state.draggedTaskId || e.dataTransfer.getData('text/plain');
      if (taskId) {
        moveTaskToDate(taskId, dateKey);
        state.draggedTaskId = null;
      }
    });

    const header = document.createElement('div');
    header.className = 'day-col-header';
    header.innerHTML = `
      <div>
        <div class="font-mali font-bold text-sm text-ink flex items-center gap-1.5 flex-wrap">
          <span>${DAY_NAMES[idx]}</span>
          ${isToday ? '<span class="text-[10px] bg-petalRouge text-white px-2 py-0.5 rounded-full shadow-sm">Hôm nay ✨</span>' : ''}
        </div>
        <div class="text-xs text-inkLight font-mali mt-0.5">${formatShortDate(date)}</div>
      </div>
      <span class="font-mali text-xs font-bold bg-white text-inkLight px-2 py-0.5 rounded-full border border-pinkMist/45 shrink-0">
        ${dayTasks.length}
      </span>
    `;
    col.appendChild(header);

    const body = document.createElement('div');
    body.className = 'day-col-body';

    if (dayTasks.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'text-center text-xs text-inkLight/60 font-mali py-8 select-none pointer-events-none';
      empty.textContent = 'Trống — thêm việc hoặc kéo thả vào đây';
      body.appendChild(empty);
    } else {
      dayTasks.forEach(task => {
        const cat = state.labels.find(l => l.id === task.categoryId) || state.labels[0] || DEFAULT_LABELS[0];
        body.appendChild(createStickyNoteElement(task, cat));
      });
    }
    col.appendChild(body);

    const footer = document.createElement('div');
    footer.className = 'day-col-footer';

    const quickForm = document.createElement('div');
    quickForm.className = 'flex items-center gap-1.5';

    const dotBtn = document.createElement('button');
    dotBtn.type = 'button';
    dotBtn.className = 'w-6 h-6 rounded-full border-2 border-white shadow-sm shrink-0 transition hover:scale-110 flex items-center justify-center text-[10px]';
    dotBtn.style.backgroundColor = addLabel.bg;
    dotBtn.title = `Màu note mặc định: ${addLabel.name} (bấm để đổi)`;
    dotBtn.textContent = addLabel.icon;
    dotBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      state.openQuickLabelPopoverDate = state.openQuickLabelPopoverDate === dateKey ? null : dateKey;
      renderWeeklyBoard();
    });

    const input = document.createElement('input');
    input.type = 'text';
    input.placeholder = '+ Thêm việc nhanh...';
    input.className = 'w-full min-w-0 bg-white border border-dashed border-pinkMist/75 focus:border-petalRouge rounded-xl px-2.5 py-1.5 text-sm text-ink placeholder:text-inkLight/70 outline-none transition';

    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.title = 'Thêm việc';
    addBtn.className = 'w-8 h-8 shrink-0 rounded-xl bg-petalRouge hover:bg-[#cf5b80] text-white font-mali font-bold text-base flex items-center justify-center shadow-sm transition active:scale-95';
    addBtn.textContent = '+';

    const submitQuickAdd = () => {
      const val = input.value.trim();
      if (!val) return;
      addQuickTask(val, dateKey);
      input.value = '';
    };

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        submitQuickAdd();
      }
    });
    addBtn.addEventListener('click', submitQuickAdd);

    quickForm.appendChild(dotBtn);
    quickForm.appendChild(input);
    quickForm.appendChild(addBtn);
    footer.appendChild(quickForm);

    if (state.openQuickLabelPopoverDate === dateKey) {
      const pop = document.createElement('div');
      pop.className = 'quick-label-popover space-y-1';
      pop.addEventListener('click', (e) => e.stopPropagation());
      const popTitle = document.createElement('div');
      popTitle.className = 'font-mali text-[10.5px] font-bold text-inkLight px-2 pb-1 border-b border-dashed border-pinkMist/40';
      popTitle.textContent = 'Màu note khi thêm nhanh:';
      pop.appendChild(popTitle);

      state.labels.forEach(l => {
        const opt = document.createElement('button');
        opt.type = 'button';
        const selected = l.id === state.activeAddLabelId;
        opt.className = `w-full text-left font-mali text-xs px-2 py-1 rounded-xl flex items-center gap-1.5 transition ${
          selected ? 'font-bold ring-1 ring-petalRouge' : 'hover:opacity-90'
        }`;
        opt.style.backgroundColor = l.bg;
        opt.innerHTML = `<span>${escapeHtml(l.icon)}</span><span class="truncate">${escapeHtml(l.name)}</span>`;
        opt.addEventListener('click', () => {
          state.activeAddLabelId = l.id;
          state.openQuickLabelPopoverDate = null;
          renderWeeklyBoard();
        });
        pop.appendChild(opt);
      });
      footer.appendChild(pop);
    }

    col.appendChild(footer);
    board.appendChild(col);
  });
}

function createStickyNoteElement(task, cat) {
  const card = document.createElement('div');
  const tilt = typeof task.tilt === 'number' ? task.tilt : 0.7;
  card.className = `sticky-note ${task.done ? 'opacity-78' : ''}`;
  card.style.backgroundColor = cat.bg;
  card.style.transform = `rotate(${tilt}deg)`;
  card.draggable = true;
  card.dataset.taskId = task.id;

  card.addEventListener('dragstart', (e) => {
    state.draggedTaskId = task.id;
    e.dataTransfer.setData('text/plain', task.id);
    e.dataTransfer.effectAllowed = 'move';
    card.classList.add('dragging');
  });
  card.addEventListener('dragend', () => {
    card.classList.remove('dragging');
    document.querySelectorAll('.day-column.drag-over').forEach(c => c.classList.remove('drag-over'));
  });
  card.addEventListener('dragover', (e) => e.preventDefault());
  card.addEventListener('drop', (e) => {
    e.preventDefault();
    e.stopPropagation();
    const sourceId = state.draggedTaskId || e.dataTransfer.getData('text/plain');
    if (sourceId && sourceId !== task.id) {
      reorderTaskBefore(sourceId, task.id, task.date);
      state.draggedTaskId = null;
    }
    document.querySelectorAll('.day-column.drag-over').forEach(c => c.classList.remove('drag-over'));
  });

  const tape = document.createElement('div');
  tape.className = 'washi-tape';
  tape.style.backgroundColor = cat.tape || '#ea9ab2';
  card.appendChild(tape);

  const topActions = document.createElement('div');
  topActions.className = 'note-actions-top';

  const currentPrio = PRIORITY_LEVELS.find(p => p.id === (task.priority || '')) || PRIORITY_LEVELS[0];
  const prioBtn = document.createElement('button');
  prioBtn.type = 'button';
  prioBtn.className = `priority-btn ${currentPrio.id ? 'opacity-100' : 'opacity-45 hover:opacity-100'}`;
  prioBtn.title = `Ưu tiên: ${currentPrio.label} (bấm để đổi)`;
  prioBtn.textContent = currentPrio.icon;
  prioBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    cycleTaskPriority(task.id);
  });

  const delBtn = document.createElement('button');
  delBtn.type = 'button';
  delBtn.className = 'quick-del-btn';
  delBtn.title = 'Xoá note này';
  delBtn.textContent = '✕';
  delBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    deleteTaskWithUndo(task.id);
  });

  topActions.appendChild(prioBtn);
  topActions.appendChild(delBtn);
  card.appendChild(topActions);

  const row = document.createElement('div');
  row.className = 'flex items-start gap-2 pr-10';

  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.className = 'cute-checkbox';
  checkbox.checked = Boolean(task.done);
  checkbox.addEventListener('click', (e) => e.stopPropagation());
  checkbox.addEventListener('change', () => toggleTaskDone(task.id));

  const body = document.createElement('div');
  body.className = 'flex-1 min-w-0';

  const titleEl = document.createElement('div');
  titleEl.className = `font-mali text-[13.5px] leading-snug break-words ${
    task.done ? 'line-through text-inkLight' : 'text-ink font-medium'
  }`;
  titleEl.textContent = task.title;
  body.appendChild(titleEl);

  const timeStr = task.startTime
    ? (task.endTime ? `${task.startTime}–${task.endTime}` : task.startTime)
    : '';

  const proj = task.projectId ? state.projects.find(p => p.id === task.projectId) : null;
  const subtasks = Array.isArray(task.subtasks) ? task.subtasks : [];
  const subDone = subtasks.filter(s => s.done).length;
  const dlInfo = getDeadlineInfo(task.dueDate, task.done);
  const recOpt = task.recurrence ? RECURRENCE_OPTIONS.find(r => r.id === task.recurrence) : null;

  const meta = document.createElement('div');
  meta.className = 'flex flex-wrap items-center gap-1 mt-1.5';
  meta.innerHTML = `
    <span class="inline-flex items-center gap-0.5 bg-white/75 px-1.5 py-0.5 rounded-full text-[10.5px] font-mali" style="color:${escapeHtml(cat.accent || '#4a3f46')}">
      ${escapeHtml(cat.icon)} ${escapeHtml(cat.name)}
    </span>
    ${proj ? `<span class="inline-flex items-center gap-0.5 bg-white/85 px-1.5 py-0.5 rounded-full text-[10.5px] font-mali font-semibold" style="color:${escapeHtml(proj.accent || '#4a3f46')}">${escapeHtml(proj.icon)} ${escapeHtml(proj.name)}</span>` : ''}
    ${timeStr ? `<span class="inline-flex items-center gap-0.5 bg-white/85 px-1.5 py-0.5 rounded-full text-[10.5px] font-mali font-bold text-ink">⏰ ${escapeHtml(timeStr)}</span>` : ''}
    ${recOpt ? `<span class="inline-flex items-center gap-0.5 bg-white/85 px-1.5 py-0.5 rounded-full text-[10px] font-mali font-semibold text-ink" title="Lặp lại: ${escapeHtml(recOpt.label)}">🔁 ${escapeHtml(recOpt.label)}</span>` : ''}
    ${subtasks.length > 0 ? `<span class="inline-flex items-center gap-0.5 bg-white/85 px-1.5 py-0.5 rounded-full text-[10.5px] font-mali font-semibold text-ink">☑️ ${subDone}/${subtasks.length}</span>` : ''}
    ${dlInfo.status !== 'none' ? `<span class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-mali ${dlInfo.badgeClass}">⏳ ${escapeHtml(dlInfo.text)}</span>` : ''}
    ${task.note ? `<span class="inline-flex items-center bg-white/75 px-1.5 py-0.5 rounded-full text-[10.5px]" title="${escapeHtml(task.note)}">📝</span>` : ''}
  `;
  body.appendChild(meta);

  row.appendChild(checkbox);
  row.appendChild(body);
  card.appendChild(row);

  if (task.done) {
    const stamp = document.createElement('div');
    stamp.className = 'done-stamp';
    stamp.textContent = 'DONE!';
    card.appendChild(stamp);
  }

  card.addEventListener('click', () => openEditTaskCallback(task.id));
  return card;
}

/* ==========================================================
   THAO TÁC CRUD CÔNG VIỆC DÙNG CHUNG
   ========================================================== */

export function addQuickTask(title, dateKey, extra = {}) {
  const dayTasks = state.tasks.filter(t => t.date === dateKey);
  const maxOrder = dayTasks.reduce((max, t) => Math.max(max, t.order ?? 0), 0);
  const tilt = Math.random() > 0.5 ? 0.8 : -0.8;

  const projectId = extra.projectId !== undefined
    ? extra.projectId
    : (state.filterProjectId !== 'ALL' && state.filterProjectId !== 'NONE' ? state.filterProjectId : '');

  const newTask = normalizeTask({
    id: 'task-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
    title,
    date: dateKey,
    dueDate: extra.dueDate || '',
    startTime: '',
    endTime: '',
    note: '',
    categoryId: extra.categoryId || state.activeAddLabelId,
    projectId,
    status: extra.status || 'todo',
    priority: '',
    subtasks: [],
    done: extra.status === 'done',
    tilt,
    order: maxOrder + 1,
    createdAt: Date.now(),
    updatedAt: Date.now()
  });

  state.tasks.push(newTask);
  saveCurrentStateToLocal();
  persistTaskCloud(newTask);
  triggerRenderAll();
}

export function computeNextRecurrenceDate(baseDateKey, recurrence) {
  const todayKey = formatLocalDateKey(new Date());
  const srcKey = baseDateKey && /^\d{4}-\d{2}-\d{2}$/.test(baseDateKey) ? baseDateKey : todayKey;
  const [y, m, d] = srcKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);

  if (recurrence === 'daily') {
    return formatLocalDateKey(addDays(dt, 1));
  }
  if (recurrence === 'weekdays') {
    let next = addDays(dt, 1);
    while (next.getDay() === 0 || next.getDay() === 6) {
      next = addDays(next, 1);
    }
    return formatLocalDateKey(next);
  }
  if (recurrence === 'weekly') {
    return formatLocalDateKey(addDays(dt, 7));
  }
  if (recurrence === 'monthly') {
    const targetMonth = dt.getMonth() + 1;
    const next = new Date(dt.getFullYear(), targetMonth, dt.getDate());
    return formatLocalDateKey(next);
  }
  return '';
}

export function spawnNextRecurrenceIfNeeded(task) {
  if (!task || !task.recurrence || task.recurrenceSpawned || !task.done) return;
  const nextDate = computeNextRecurrenceDate(task.date, task.recurrence);
  if (!nextDate) return;

  let nextDueDate = '';
  if (task.dueDate) {
    nextDueDate = computeNextRecurrenceDate(task.dueDate, task.recurrence);
  }

  const dayTasks = state.tasks.filter(t => t.date === nextDate);
  const maxOrder = dayTasks.reduce((max, t) => Math.max(max, t.order ?? 0), 0);

  const nextTask = normalizeTask({
    ...task,
    id: 'task-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
    date: nextDate,
    dueDate: nextDueDate,
    status: 'todo',
    done: false,
    recurrenceSpawned: false,
    subtasks: (task.subtasks || []).map(s => ({ ...s, id: 'sub-' + Math.random().toString(36).slice(2, 8), done: false })),
    order: maxOrder + 1,
    createdAt: Date.now(),
    updatedAt: Date.now()
  });

  task.recurrenceSpawned = true;
  state.tasks.push(nextTask);
  persistTaskCloud(nextTask);
  showToast(`Đã tạo lịch lặp tiếp theo (${formatShortDateKey(nextDate)})!`, '🔁');
}

export function toggleTaskDone(taskId) {
  const task = state.tasks.find(t => t.id === taskId);
  if (!task) return;
  task.done = !task.done;
  task.status = task.done ? 'done' : (task.status === 'done' ? 'todo' : task.status);
  task.updatedAt = Date.now();
  if (task.done) {
    spawnNextRecurrenceIfNeeded(task);
  }
  saveCurrentStateToLocal();
  persistTaskCloud(task);
  triggerRenderAll();
}

export function cycleTaskPriority(taskId) {
  const task = state.tasks.find(t => t.id === taskId);
  if (!task) return;
  const idx = PRIORITY_LEVELS.findIndex(p => p.id === (task.priority || ''));
  const next = PRIORITY_LEVELS[(idx + 1) % PRIORITY_LEVELS.length];
  task.priority = next.id;
  task.updatedAt = Date.now();
  saveCurrentStateToLocal();
  persistTaskCloud(task);
  triggerRenderAll();
}

export function moveTaskToDate(taskId, targetDateKey) {
  const task = state.tasks.find(t => t.id === taskId);
  if (!task || task.date === targetDateKey) return;
  const targetTasks = state.tasks.filter(t => t.date === targetDateKey);
  const maxOrder = targetTasks.reduce((max, t) => Math.max(max, t.order ?? 0), 0);
  task.date = targetDateKey;
  task.order = maxOrder + 1;
  task.updatedAt = Date.now();
  saveCurrentStateToLocal();
  persistTaskCloud(task);
  triggerRenderAll();
}

export function reorderTaskBefore(sourceId, targetId, targetDateKey) {
  const dragged = state.tasks.find(t => t.id === sourceId);
  if (!dragged) return;
  dragged.date = targetDateKey;

  const dayTasks = state.tasks
    .filter(t => t.date === targetDateKey && t.id !== sourceId)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  const targetIdx = dayTasks.findIndex(t => t.id === targetId);
  dayTasks.splice(targetIdx >= 0 ? targetIdx : dayTasks.length, 0, dragged);

  dayTasks.forEach((t, idx) => {
    t.order = idx + 1;
    t.updatedAt = Date.now();
    persistTaskCloud(t);
  });

  saveCurrentStateToLocal();
  triggerRenderAll();
}

export function deleteTaskWithUndo(taskId) {
  const taskCopy = state.tasks.find(t => t.id === taskId);
  if (!taskCopy) return;
  state.lastDeletedTask = { ...taskCopy };

  state.tasks = state.tasks.filter(t => t.id !== state.lastDeletedTask.id);
  saveCurrentStateToLocal();
  deleteTaskCloud(state.lastDeletedTask.id);
  triggerRenderAll();

  showToast('Đã xoá giấy note.', '🗑️', {
    duration: 5000,
    actionLabel: 'Hoàn tác',
    onAction: () => {
      if (!state.lastDeletedTask) return;
      state.tasks.push(state.lastDeletedTask);
      saveCurrentStateToLocal();
      persistTaskCloud(state.lastDeletedTask);
      triggerRenderAll();
      showToast('Đã khôi phục giấy note!', '↩️');
      state.lastDeletedTask = null;
    }
  });
}
