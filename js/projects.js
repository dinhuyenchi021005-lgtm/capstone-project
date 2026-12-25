/* ==========================================================
   GIAO DIỆN & LOGIC QUẢN LÝ DỰ ÁN (KANBAN, TIẾN ĐỘ, DEADLINE)
   ========================================================== */

import { DEFAULT_LABELS, KANBAN_STATUSES, PRIORITY_LEVELS, RECURRENCE_OPTIONS } from './config.js';
import { persistTaskCloud } from './firebase.js';
import { getProjectStats, saveCurrentStateToLocal, state, triggerRenderAll } from './store.js';
import {
  escapeHtml,
  formatLocalDateKey,
  formatShortDateKey,
  getDeadlineInfo,
  showToast
} from './utils.js';
import { addQuickTask, cycleTaskPriority, deleteTaskWithUndo, spawnNextRecurrenceIfNeeded } from './weekly.js';

let openEditTaskCallback = () => {};
let openProjectModalCallback = () => {};

export function registerProjectsCallbacks({ onEditTask, onOpenProjectModal }) {
  openEditTaskCallback = onEditTask;
  openProjectModalCallback = onOpenProjectModal;
}

export function renderProjectsView() {
  renderProjectsStrip();
  renderKanbanBoard();
}

function renderProjectsStrip() {
  const strip = document.getElementById('projectsStrip');
  if (!strip) return;
  strip.innerHTML = '';

  const activeProjects = state.projects.filter(p => !p.archived);
  const totalTasks = state.tasks.length;
  const totalDone = state.tasks.filter(t => t.done || t.status === 'done').length;
  const totalPct = totalTasks === 0 ? 0 : Math.round((totalDone / totalTasks) * 100);

  // Thẻ "Tất cả dự án"
  const allCard = document.createElement('button');
  allCard.type = 'button';
  const isAll = state.activeProjectId === 'ALL';
  allCard.className = `project-card text-left min-w-[205px] max-w-[230px] shrink-0 rounded-2xl p-3 border-2 bg-white/95 ${
    isAll ? 'active-project border-petalRouge' : 'border-pinkMist/45'
  }`;
  allCard.innerHTML = `
    <div class="flex items-center justify-between gap-2 mb-1.5">
      <div class="font-mali font-bold text-sm text-ink flex items-center gap-1.5 truncate">
        <span>🌈</span><span>Tất cả công việc</span>
      </div>
      <span class="font-mali text-xs font-bold text-petalRouge">${totalPct}%</span>
    </div>
    <div class="w-full h-1.5 bg-petalFrost/60 rounded-full overflow-hidden mb-1.5">
      <div class="progress-fill h-full rounded-full" style="width:${totalPct}%"></div>
    </div>
    <div class="text-[11px] font-mali text-inkLight">${totalDone}/${totalTasks} việc đã xong · ${activeProjects.length} dự án</div>
  `;
  allCard.addEventListener('click', () => {
    state.activeProjectId = 'ALL';
    triggerRenderAll();
  });
  strip.appendChild(allCard);

  // Các thẻ từng Dự Án
  activeProjects.forEach(proj => {
    const stats = getProjectStats(proj.id);
    const dl = getDeadlineInfo(proj.deadline, stats.total > 0 && stats.done === stats.total);
    const isSel = state.activeProjectId === proj.id;

    const card = document.createElement('div');
    card.className = `project-card min-w-[225px] max-w-[260px] shrink-0 rounded-2xl p-3 border-2 cursor-pointer relative ${
      isSel ? 'active-project border-petalRouge' : 'border-white shadow-sm'
    }`;
    card.style.backgroundColor = proj.bg || '#efcfe3';
    card.addEventListener('click', () => {
      state.activeProjectId = proj.id;
      triggerRenderAll();
    });

    card.innerHTML = `
      <div class="flex items-start justify-between gap-2 mb-1.5">
        <div class="font-mali font-bold text-sm text-ink flex items-center gap-1.5 min-w-0">
          <span>${escapeHtml(proj.icon || '🗂️')}</span>
          <span class="truncate">${escapeHtml(proj.name)}</span>
        </div>
        <button type="button" data-edit-proj="${escapeHtml(proj.id)}" title="Sửa dự án"
          class="w-6 h-6 rounded-full bg-white/75 hover:bg-white text-xs flex items-center justify-center shrink-0 transition">✏️</button>
      </div>
      <div class="w-full h-1.5 bg-white/70 rounded-full overflow-hidden mb-1.5">
        <div class="h-full rounded-full transition-all duration-300" style="width:${stats.pct}%; background-color:${escapeHtml(proj.accent || '#e27396')}"></div>
      </div>
      <div class="flex items-center justify-between gap-1.5 text-[11px] font-mali">
        <span class="text-ink font-semibold">${stats.done}/${stats.total} (${stats.pct}%)</span>
        ${dl.status !== 'none' ? `<span class="px-1.5 py-0.5 rounded-full text-[10px] ${dl.badgeClass}">${escapeHtml(dl.text)}</span>` : '<span class="text-inkLight">Chưa đặt hạn</span>'}
      </div>
    `;

    card.querySelector('[data-edit-proj]').addEventListener('click', (e) => {
      e.stopPropagation();
      openProjectModalCallback(proj.id);
    });

    strip.appendChild(card);
  });

  // Nút "+ Tạo dự án mới"
  const addProjBtn = document.createElement('button');
  addProjBtn.type = 'button';
  addProjBtn.className = 'min-w-[155px] shrink-0 rounded-2xl p-3 border-2 border-dashed border-pinkMist/80 hover:border-petalRouge bg-white/60 hover:bg-white/95 text-inkLight hover:text-petalRouge font-mali font-bold text-sm flex flex-col items-center justify-center gap-1 transition active:scale-95';
  addProjBtn.innerHTML = `<span class="text-xl">+</span><span>Tạo dự án mới</span>`;
  addProjBtn.addEventListener('click', () => openProjectModalCallback(null));
  strip.appendChild(addProjBtn);
}

function renderKanbanBoard() {
  const board = document.getElementById('kanbanBoard');
  if (!board) return;
  board.innerHTML = '';

  const q = state.searchQuery.trim().toLowerCase();

  KANBAN_STATUSES.forEach(colInfo => {
    const colTasks = state.tasks
      .filter(t => (t.status || (t.done ? 'done' : 'todo')) === colInfo.id)
      .filter(t => state.activeProjectId === 'ALL' || t.projectId === state.activeProjectId)
      .filter(t => state.filterLabelId === 'ALL' || t.categoryId === state.filterLabelId)
      .filter(t => !q || (t.title || '').toLowerCase().includes(q) || (t.note || '').toLowerCase().includes(q))
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

    const col = document.createElement('div');
    col.className = 'kanban-column';
    col.style.backgroundColor = colInfo.bg;
    col.style.borderColor = colInfo.border;

    const tape = document.createElement('div');
    tape.className = 'washi-tape';
    tape.style.backgroundColor = colInfo.tape;
    tape.style.width = '74px';
    col.appendChild(tape);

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
        moveTaskToStatus(taskId, colInfo.id);
        state.draggedTaskId = null;
      }
    });

    const header = document.createElement('div');
    header.className = 'day-col-header';
    header.innerHTML = `
      <div class="font-mali font-bold text-sm text-ink flex items-center gap-1.5">
        <span>${colInfo.icon}</span><span>${colInfo.label}</span>
      </div>
      <span class="font-mali text-xs font-bold bg-white text-inkLight px-2 py-0.5 rounded-full border border-pinkMist/45">
        ${colTasks.length}
      </span>
    `;
    col.appendChild(header);

    const body = document.createElement('div');
    body.className = 'kanban-col-body';

    if (colTasks.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'text-center text-xs text-inkLight/60 font-mali py-8 select-none pointer-events-none';
      empty.textContent = 'Kéo thả thẻ vào đây';
      body.appendChild(empty);
    } else {
      colTasks.forEach(task => {
        const cat = state.labels.find(l => l.id === task.categoryId) || state.labels[0] || DEFAULT_LABELS[0];
        body.appendChild(createKanbanCard(task, cat));
      });
    }
    col.appendChild(body);

    // Quick Add trong cột Kanban
    const footer = document.createElement('div');
    footer.className = 'day-col-footer';
    const quickForm = document.createElement('div');
    quickForm.className = 'flex items-center gap-1.5';

    const input = document.createElement('input');
    input.type = 'text';
    input.placeholder = `+ Thêm vào "${colInfo.label}"...`;
    input.className = 'w-full min-w-0 bg-white border border-dashed border-pinkMist/75 focus:border-petalRouge rounded-xl px-2.5 py-1.5 text-sm text-ink placeholder:text-inkLight/70 outline-none transition';

    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'w-8 h-8 shrink-0 rounded-xl bg-petalRouge hover:bg-[#cf5b80] text-white font-mali font-bold text-base flex items-center justify-center shadow-sm transition active:scale-95';
    addBtn.textContent = '+';

    const submitAdd = () => {
      const val = input.value.trim();
      if (!val) return;
      const projId = state.activeProjectId === 'ALL' ? '' : state.activeProjectId;
      addQuickTask(val, '', { projectId: projId, status: colInfo.id });
      input.value = '';
    };

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        submitAdd();
      }
    });
    addBtn.addEventListener('click', submitAdd);

    quickForm.appendChild(input);
    quickForm.appendChild(addBtn);
    footer.appendChild(quickForm);
    col.appendChild(footer);

    board.appendChild(col);
  });
}

function createKanbanCard(task, cat) {
  const card = document.createElement('div');
  card.className = `sticky-note ${task.status === 'done' ? 'opacity-80' : ''}`;
  card.style.backgroundColor = cat.bg;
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
    document.querySelectorAll('.kanban-column.drag-over').forEach(c => c.classList.remove('drag-over'));
  });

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
  delBtn.title = 'Xoá việc này';
  delBtn.textContent = '✕';
  delBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    deleteTaskWithUndo(task.id);
  });

  topActions.appendChild(prioBtn);
  topActions.appendChild(delBtn);
  card.appendChild(topActions);

  const titleEl = document.createElement('div');
  titleEl.className = `font-mali text-[13.5px] leading-snug break-words pr-12 ${
    task.status === 'done' ? 'line-through text-inkLight' : 'text-ink font-semibold'
  }`;
  titleEl.textContent = task.title;
  card.appendChild(titleEl);

  const proj = task.projectId ? state.projects.find(p => p.id === task.projectId) : null;
  const subtasks = Array.isArray(task.subtasks) ? task.subtasks : [];
  const subDone = subtasks.filter(s => s.done).length;
  const dlInfo = getDeadlineInfo(task.dueDate, task.status === 'done');
  const recOpt = task.recurrence ? RECURRENCE_OPTIONS.find(r => r.id === task.recurrence) : null;

  const meta = document.createElement('div');
  meta.className = 'flex flex-wrap items-center gap-1 mt-2';
  meta.innerHTML = `
    <span class="inline-flex items-center gap-0.5 bg-white/75 px-1.5 py-0.5 rounded-full text-[10.5px] font-mali" style="color:${escapeHtml(cat.accent || '#4a3f46')}">
      ${escapeHtml(cat.icon)} ${escapeHtml(cat.name)}
    </span>
    ${proj && state.activeProjectId === 'ALL' ? `<span class="inline-flex items-center gap-0.5 bg-white/85 px-1.5 py-0.5 rounded-full text-[10.5px] font-mali font-semibold" style="color:${escapeHtml(proj.accent || '#4a3f46')}">${escapeHtml(proj.icon)} ${escapeHtml(proj.name)}</span>` : ''}
    ${recOpt ? `<span class="inline-flex items-center gap-0.5 bg-white/85 px-1.5 py-0.5 rounded-full text-[10px] font-mali font-semibold text-ink">🔁 ${escapeHtml(recOpt.label)}</span>` : ''}
    ${subtasks.length > 0 ? `<span class="inline-flex items-center gap-0.5 bg-white/85 px-1.5 py-0.5 rounded-full text-[10.5px] font-mali font-semibold text-ink">☑️ ${subDone}/${subtasks.length}</span>` : ''}
    ${dlInfo.status !== 'none' ? `<span class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-mali ${dlInfo.badgeClass}">⏳ ${escapeHtml(dlInfo.text)}</span>` : ''}
  `;
  card.appendChild(meta);

  // Dòng dưới: Ngày trên Lịch Tuần hoặc nút Gán vào Hôm nay
  const schedRow = document.createElement('div');
  schedRow.className = 'flex items-center justify-between gap-2 mt-2 pt-1.5 border-t border-dashed border-ink/15 text-[11px] font-mali';

  if (task.date) {
    schedRow.innerHTML = `<span class="text-ink font-semibold">📅 Lịch tuần: ${escapeHtml(formatShortDateKey(task.date))}</span>`;
  } else {
    schedRow.innerHTML = `<span class="text-inkLight">Chưa lên lịch tuần</span>`;
    const todayBtn = document.createElement('button');
    todayBtn.type = 'button';
    todayBtn.className = 'bg-white/90 hover:bg-petalRouge hover:text-white text-ink font-bold px-2 py-0.5 rounded-full border border-pinkMist/60 transition';
    todayBtn.textContent = '+ Hôm nay';
    todayBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      task.date = formatLocalDateKey(new Date());
      task.updatedAt = Date.now();
      saveCurrentStateToLocal();
      persistTaskCloud(task);
      triggerRenderAll();
      showToast('Đã đưa việc vào cột Hôm nay trên Lịch Tuần!', '📅');
    });
    schedRow.appendChild(todayBtn);
  }
  card.appendChild(schedRow);

  card.addEventListener('click', () => openEditTaskCallback(task.id));
  return card;
}

export function moveTaskToStatus(taskId, targetStatus) {
  const task = state.tasks.find(t => t.id === taskId);
  if (!task || task.status === targetStatus) return;
  task.status = targetStatus;
  task.done = targetStatus === 'done';
  task.updatedAt = Date.now();
  if (task.done) {
    spawnNextRecurrenceIfNeeded(task);
  }
  saveCurrentStateToLocal();
  persistTaskCloud(task);
  triggerRenderAll();
}
