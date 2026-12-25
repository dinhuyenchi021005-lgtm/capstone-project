/* ==========================================================
   HỘP NHÁP NHANH (INBOX / BACKLOG) & NHẬP HÀNG LOẠT (CSV / TEXT)
   ========================================================== */

import { DEFAULT_LABELS } from './config.js';
import { persistTaskCloud } from './firebase.js';
import { hideModal, showModal } from './modals.js';
import { normalizeTask, saveCurrentStateToLocal, state, triggerRenderAll } from './store.js';
import { escapeHtml, formatLocalDateKey, showToast } from './utils.js';
import { addQuickTask, deleteTaskWithUndo } from './weekly.js';

let openEditTaskCallback = () => {};
export function registerInboxEditCallback(fn) {
  openEditTaskCallback = fn;
}

export function getInboxTasks() {
  const q = state.searchQuery.trim().toLowerCase();
  return state.tasks
    .filter(t => !t.date && !t.projectId && !t.done)
    .filter(t => state.filterLabelId === 'ALL' || t.categoryId === state.filterLabelId)
    .filter(t => !q || (t.title || '').toLowerCase().includes(q) || (t.note || '').toLowerCase().includes(q))
    .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
}

export function renderInbox() {
  const allInboxCount = state.tasks.filter(t => !t.date && !t.projectId && !t.done).length;
  const countEl = document.getElementById('inboxCountBadge');
  if (countEl) countEl.textContent = String(allInboxCount);

  const toggleBtn = document.getElementById('inboxToggleBtn');
  if (toggleBtn) {
    if (state.inboxOpen) {
      toggleBtn.classList.add('bg-petalRouge', 'text-white', 'border-white');
      toggleBtn.classList.remove('bg-paper', 'text-ink', 'border-pinkMist/65');
    } else {
      toggleBtn.classList.remove('bg-petalRouge', 'text-white', 'border-white');
      toggleBtn.classList.add('bg-paper', 'text-ink', 'border-pinkMist/65');
    }
  }

  const drawer = document.getElementById('inboxDrawer');
  if (!drawer) return;
  drawer.classList.toggle('hidden', !state.inboxOpen);
  if (!state.inboxOpen) return;

  const listEl = document.getElementById('inboxItemsList');
  if (!listEl) return;
  listEl.innerHTML = '';

  const items = getInboxTasks();
  if (items.length === 0) {
    listEl.innerHTML = `<div class="text-xs font-mali text-inkLight/75 py-2 italic">Hộp nháp đang trống — ghi nhanh ý tưởng ở ô bên cạnh hoặc kéo thả vào cột ngày!</div>`;
    return;
  }

  items.forEach(task => {
    const cat = state.labels.find(l => l.id === task.categoryId) || state.labels[0] || DEFAULT_LABELS[0];
    const chip = document.createElement('div');
    chip.className = 'flex items-center gap-2 rounded-2xl px-3 py-1.5 border border-ink/10 shadow-sm cursor-grab active:cursor-grabbing shrink-0 max-w-[280px]';
    chip.style.backgroundColor = cat.bg;
    chip.draggable = true;

    chip.addEventListener('dragstart', (e) => {
      state.draggedTaskId = task.id;
      e.dataTransfer.setData('text/plain', task.id);
      e.dataTransfer.effectAllowed = 'move';
    });

    chip.addEventListener('click', () => openEditTaskCallback(task.id));

    const title = document.createElement('span');
    title.className = 'font-mali text-xs font-semibold text-ink truncate';
    title.textContent = `${cat.icon} ${task.title}`;
    title.title = task.title;

    const todayBtn = document.createElement('button');
    todayBtn.type = 'button';
    todayBtn.title = 'Đưa vào hôm nay';
    todayBtn.className = 'text-[10.5px] font-mali font-bold bg-white/85 hover:bg-petalRouge hover:text-white text-ink px-2 py-0.5 rounded-full transition shrink-0';
    todayBtn.textContent = '+ Hôm nay';
    todayBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      task.date = formatLocalDateKey(new Date());
      task.updatedAt = Date.now();
      saveCurrentStateToLocal();
      persistTaskCloud(task);
      triggerRenderAll();
      showToast('Đã chuyển từ Hộp nháp sang Hôm nay!', '📅');
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.title = 'Xoá';
    delBtn.className = 'text-xs text-rose-500 hover:bg-white/80 w-5 h-5 rounded-full flex items-center justify-center font-bold shrink-0';
    delBtn.textContent = '✕';
    delBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      deleteTaskWithUndo(task.id);
    });

    chip.appendChild(title);
    chip.appendChild(todayBtn);
    chip.appendChild(delBtn);
    listEl.appendChild(chip);
  });
}

/* ==========================================================
   NHẬP HÀNG LOẠT (NHIỀU DÒNG HOẶC FILE CSV)
   ========================================================== */

function parseCsvLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseBulkLines(rawText) {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return [];

  // Bỏ qua dòng header nếu là CSV có tiêu đề phổ biến
  const firstLower = lines[0].toLowerCase();
  const hasHeader = /^(title|tên|công việc|task|name)\s*(,|$)/i.test(firstLower);
  const dataLines = hasHeader ? lines.slice(1) : lines;

  return dataLines.map(line => {
    if (line.includes(',')) {
      const cols = parseCsvLine(line);
      const title = (cols[0] || '').trim();
      const date = /^\d{4}-\d{2}-\d{2}$/.test(cols[1] || '') ? cols[1] : '';
      const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(cols[2] || '') ? cols[2] : '';
      const note = (cols[3] || '').trim();
      return title ? { title, date, dueDate, note } : null;
    }
    return { title: line, date: '', dueDate: '', note: '' };
  }).filter(Boolean);
}

function populateBulkModalSelects() {
  const projSel = document.getElementById('bulkProjectSelect');
  if (projSel) {
    projSel.innerHTML = `<option value="">-- Không gắn dự án (hoặc vào Hộp nháp) --</option>`;
    state.projects
      .filter(p => !p.archived)
      .forEach(p => {
        const opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = `${p.icon} ${p.name}`;
        projSel.appendChild(opt);
      });
  }

  const labelSel = document.getElementById('bulkLabelSelect');
  if (labelSel) {
    labelSel.innerHTML = '';
    state.labels.forEach(l => {
      const opt = document.createElement('option');
      opt.value = l.id;
      opt.textContent = `${l.icon} ${l.name}`;
      labelSel.appendChild(opt);
    });
    labelSel.value = state.activeAddLabelId || state.labels[0]?.id || '';
  }
}

function updateBulkPreviewCount() {
  const text = document.getElementById('bulkTextInput')?.value || '';
  const items = parseBulkLines(text);
  const countEl = document.getElementById('bulkPreviewCount');
  if (countEl) {
    countEl.textContent = `Sẽ thêm ${items.length} công việc`;
  }
}

export function initInboxAndBulk() {
  // Toggle Hộp Nháp Nhanh
  document.getElementById('inboxToggleBtn')?.addEventListener('click', () => {
    state.inboxOpen = !state.inboxOpen;
    renderInbox();
  });

  // Quick Add trong Hộp Nháp Nhanh
  const inboxInput = document.getElementById('inboxQuickInput');
  const inboxAddBtn = document.getElementById('inboxQuickAddBtn');
  const submitInboxAdd = () => {
    const val = inboxInput?.value.trim();
    if (!val) return;
    addQuickTask(val, '', { projectId: '', status: 'todo' });
    inboxInput.value = '';
    showToast('Đã lưu vào Hộp nháp!', '📥');
  };
  inboxAddBtn?.addEventListener('click', submitInboxAdd);
  inboxInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      submitInboxAdd();
    }
  });

  // Mở Modal Nhập hàng loạt / CSV
  document.getElementById('openBulkImportBtn')?.addEventListener('click', () => {
    populateBulkModalSelects();
    document.getElementById('bulkTextInput').value = '';
    document.getElementById('bulkDefaultDateInput').value = '';
    updateBulkPreviewCount();
    showModal('bulkImportModal');
  });

  document.getElementById('closeBulkImportModal')?.addEventListener('click', () => hideModal('bulkImportModal'));
  document.getElementById('cancelBulkImportBtn')?.addEventListener('click', () => hideModal('bulkImportModal'));
  document.getElementById('bulkImportModal')?.addEventListener('click', (e) => {
    if (e.target.id === 'bulkImportModal') hideModal('bulkImportModal');
  });

  document.getElementById('bulkTextInput')?.addEventListener('input', updateBulkPreviewCount);

  const csvInput = document.getElementById('bulkCsvFileInput');
  document.getElementById('bulkPickCsvBtn')?.addEventListener('click', () => csvInput?.click());
  csvInput?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      document.getElementById('bulkTextInput').value = String(ev.target.result || '');
      updateBulkPreviewCount();
      showToast(`Đã đọc file ${file.name}!`, '📄');
      csvInput.value = '';
    };
    reader.readAsText(file, 'UTF-8');
  });

  document.getElementById('confirmBulkImportBtn')?.addEventListener('click', () => {
    const raw = document.getElementById('bulkTextInput')?.value || '';
    const parsed = parseBulkLines(raw);
    if (parsed.length === 0) {
      showToast('Chưa có dòng công việc nào để nhập!', '📋');
      return;
    }

    const defaultProj = document.getElementById('bulkProjectSelect')?.value || '';
    const defaultDate = document.getElementById('bulkDefaultDateInput')?.value || '';
    const defaultLabel = document.getElementById('bulkLabelSelect')?.value || state.activeAddLabelId;

    parsed.forEach((item, idx) => {
      const targetDate = item.date || defaultDate;
      const newTask = normalizeTask({
        id: 'task-' + Date.now() + '-' + idx + '-' + Math.random().toString(36).slice(2, 5),
        title: item.title,
        date: targetDate,
        dueDate: item.dueDate || '',
        note: item.note || '',
        projectId: defaultProj,
        categoryId: defaultLabel,
        status: 'todo',
        done: false,
        tilt: idx % 2 === 0 ? 0.7 : -0.7,
        order: state.tasks.length + idx + 1,
        createdAt: Date.now() + idx,
        updatedAt: Date.now()
      });
      state.tasks.push(newTask);
      persistTaskCloud(newTask);
    });

    saveCurrentStateToLocal();
    if (!defaultProj && !defaultDate) {
      state.inboxOpen = true;
    }
    hideModal('bulkImportModal');
    triggerRenderAll();
    showToast(`Đã nhập thành công ${parsed.length} công việc!`, '🎉');
  });
}
