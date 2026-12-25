/* ==========================================================
   ĐỒNG BỘ FIREBASE AUTH & FIRESTORE (DYNAMIC IMPORT)
   Hỗ trợ đồng bộ Tasks, Projects và Labels đa thiết bị.
   ========================================================== */

import {
  ALLOWED_EMAILS,
  DEFAULT_FIREBASE_CONFIG,
  FB_CONFIG_KEY,
  LOCAL_DATA_KEY
} from './config.js';
import {
  loadLocalStateForCurrentScope,
  normalizeProject,
  normalizeTask,
  readDataFromStorageKey,
  saveCurrentStateToLocal,
  state,
  triggerRenderAll
} from './store.js';
import { escapeHtml, safeGetStorage, showToast } from './utils.js';

let fbAppMod = null;
let fbAuthMod = null;
let fbStoreMod = null;
let fbApp = null;
let fbAuth = null;
let fbDb = null;
let googleProvider = null;
let unsubTasks = null;
let unsubProjects = null;
let unsubSettings = null;
let hasCheckedMigrationForUid = null;

export function getFbRefs() {
  return { fbAuth, fbAuthMod, fbDb, fbStoreMod };
}

export function isValidFirebaseConfig(cfg) {
  return Boolean(
    cfg &&
    typeof cfg === 'object' &&
    typeof cfg.apiKey === 'string' && cfg.apiKey.trim().length > 5 &&
    typeof cfg.authDomain === 'string' && cfg.authDomain.trim().length > 3 &&
    typeof cfg.projectId === 'string' && cfg.projectId.trim().length > 2 &&
    typeof cfg.appId === 'string' && cfg.appId.trim().length > 5
  );
}

export function parseFirebaseConfigInput(rawText) {
  const text = String(rawText || '').trim();
  if (!text) return null;

  try {
    const parsed = JSON.parse(text);
    if (isValidFirebaseConfig(parsed)) {
      return {
        apiKey: parsed.apiKey.trim(),
        authDomain: parsed.authDomain.trim(),
        projectId: parsed.projectId.trim(),
        storageBucket: (parsed.storageBucket || '').trim(),
        messagingSenderId: (parsed.messagingSenderId || '').trim(),
        appId: parsed.appId.trim()
      };
    }
  } catch (e) {
    // Fallback regex
  }

  const fields = ['apiKey', 'authDomain', 'projectId', 'storageBucket', 'messagingSenderId', 'appId'];
  const result = {};
  for (const field of fields) {
    const re = new RegExp(`["']?${field}["']?\\s*:\\s*["']([^"']+)["']`);
    const match = text.match(re);
    result[field] = match ? match[1].trim() : '';
  }
  return isValidFirebaseConfig(result) ? result : null;
}

export function resolveActiveFirebaseConfig() {
  const overrideRaw = safeGetStorage(FB_CONFIG_KEY);
  if (overrideRaw) {
    const parsedOverride = parseFirebaseConfigInput(overrideRaw);
    if (parsedOverride) {
      state.configSource = 'override';
      return parsedOverride;
    }
  }
  if (isValidFirebaseConfig(DEFAULT_FIREBASE_CONFIG)) {
    state.configSource = 'default';
    return DEFAULT_FIREBASE_CONFIG;
  }
  state.configSource = 'none';
  return null;
}

export function updateSyncStatus(statusState, text) {
  const dot = document.getElementById('syncDot');
  const label = document.getElementById('syncStatusText');
  if (!dot || !label) return;
  label.textContent = text;
  dot.className = 'w-2 h-2 rounded-full inline-block ';
  if (statusState === 'synced') dot.className += 'bg-emerald-400';
  else if (statusState === 'syncing') dot.className += 'bg-amber-400 animate-pulse';
  else if (statusState === 'error') dot.className += 'bg-rose-500';
  else dot.className += 'bg-pinkMist';
}

function getUserInitials(user) {
  const base = (user?.displayName || user?.email || 'U').trim();
  return base.charAt(0).toUpperCase();
}

export function renderAuthArea() {
  let html = '';
  if (state.currentUser) {
    const initials = escapeHtml(getUserInitials(state.currentUser));
    const name = escapeHtml(state.currentUser.displayName || state.currentUser.email || 'Người dùng');
    const avatarHtml = state.currentUser.photoURL
      ? `<img src="${escapeHtml(state.currentUser.photoURL)}" alt="Avatar" class="w-6 h-6 rounded-full border border-pinkMist object-cover" onerror="this.style.display='none';this.nextElementSibling.style.display='flex';" />
         <span class="w-6 h-6 rounded-full bg-petalFrost text-ink font-mali font-bold text-xs items-center justify-center hidden">${initials}</span>`
      : `<span class="w-6 h-6 rounded-full bg-petalFrost text-ink font-mali font-bold text-xs flex items-center justify-center">${initials}</span>`;

    html = `
      <div class="flex items-center gap-1.5 bg-white border border-pinkMist/60 rounded-full pl-1.5 pr-2.5 py-1 shadow-sm">
        ${avatarHtml}
        <span class="font-mali font-semibold text-xs text-ink max-w-[92px] truncate" title="${escapeHtml(state.currentUser.email || '')}">${name}</span>
        <button type="button" data-action="open-fb-modal" title="Thông tin Firebase"
          class="w-6 h-6 rounded-full hover:bg-petalFrost/60 text-xs flex items-center justify-center transition">⚙️</button>
        <button type="button" data-action="logout"
          class="text-xs font-mali font-bold text-petalRouge hover:underline pl-0.5">Đăng xuất</button>
      </div>
    `;
  } else {
    const isConfigured = Boolean(state.activeConfig);
    html = `
      <button type="button" data-action="${isConfigured ? 'login-google' : 'open-fb-modal'}"
        class="font-mali font-bold text-xs bg-white hover:bg-petalFrost/60 text-ink border border-pinkMist/65 px-3 py-1.5 rounded-full shadow-sm transition active:scale-95 flex items-center gap-1.5">
        <span>🔑</span> <span>Đăng nhập Google</span>
      </button>
      ${isConfigured ? `
        <button type="button" data-action="open-fb-modal" title="Cài đặt Firebase"
          class="w-8 h-8 rounded-full bg-white hover:bg-petalFrost/60 border border-pinkMist/60 shadow-sm flex items-center justify-center text-sm transition">⚙️</button>
      ` : ''}
    `;
  }

  const desktop = document.getElementById('authContainerDesktop');
  const mobile = document.getElementById('authContainerMobile');
  if (desktop) desktop.innerHTML = html;
  if (mobile) mobile.innerHTML = html;

  [desktop, mobile].filter(Boolean).forEach(root => {
    root.querySelectorAll('[data-action="open-fb-modal"]').forEach(b => b.addEventListener('click', openFirebaseModal));
    root.querySelectorAll('[data-action="login-google"]').forEach(b => b.addEventListener('click', () => handleGoogleSignIn(false)));
    root.querySelectorAll('[data-action="logout"]').forEach(b => b.addEventListener('click', handleSignOut));
  });
}

export function unsubscribeCloud() {
  if (typeof unsubTasks === 'function') { unsubTasks(); unsubTasks = null; }
  if (typeof unsubProjects === 'function') { unsubProjects(); unsubProjects = null; }
  if (typeof unsubSettings === 'function') { unsubSettings(); unsubSettings = null; }
}

export function mapFirebaseError(err) {
  const code = err?.code || '';
  const host = window.location.hostname || '(trống - file nội bộ)';
  if (code === 'auth/unauthorized-domain') {
    return {
      message: `Tên miền "${host}" chưa được phép đăng nhập Google. Hãy vào Firebase Console → Authentication → Settings → Authorized domains và thêm "${host}".`,
      showModal: true,
      offerRedirect: false
    };
  }
  if (code === 'auth/popup-blocked') {
    return {
      message: 'Trình duyệt đã chặn cửa sổ popup đăng nhập. Bạn có thể bấm nút chuyển trang bên dưới để tiếp tục.',
      showModal: true,
      offerRedirect: true
    };
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return { message: 'Bạn đã đóng cửa sổ đăng nhập.', showModal: false, toastOnly: true };
  }
  if (code === 'auth/operation-not-allowed') {
    return {
      message: 'Phương thức Google chưa được bật. Hãy vào Firebase Console → Authentication → Sign-in method và bật Google.',
      showModal: true,
      offerRedirect: false
    };
  }
  if (code === 'auth/invalid-api-key' || code === 'auth/invalid-app-id' || code.includes('invalid-credential')) {
    return {
      message: 'Mã cấu hình firebaseConfig không hợp lệ. Vui lòng kiểm tra lại apiKey, authDomain, projectId và appId.',
      showModal: true,
      offerRedirect: false
    };
  }
  if (code === 'permission-denied') {
    return {
      message: 'Firestore từ chối quyền truy cập (permission-denied). Hãy kiểm tra lại Security Rules cho đường dẫn users/{userId}/{document=**}.',
      showModal: true,
      offerRedirect: false
    };
  }
  return {
    message: err?.message ? `Lỗi kết nối: ${err.message}` : 'Không thể kết nối Firebase lúc này.',
    showModal: true,
    offerRedirect: false
  };
}

export function showFirebaseError(info) {
  if (info.toastOnly) {
    showToast(info.message, '💡');
    return;
  }
  const box = document.getElementById('firebaseErrorBox');
  const text = document.getElementById('firebaseErrorText');
  const redirectBtn = document.getElementById('retryRedirectLoginBtn');
  if (text) text.textContent = info.message;
  if (box) box.classList.remove('hidden');
  if (redirectBtn) redirectBtn.classList.toggle('hidden', !info.offerRedirect);
  if (info.showModal) openFirebaseModal();
}

export function clearFirebaseError() {
  document.getElementById('firebaseErrorBox')?.classList.add('hidden');
  document.getElementById('retryRedirectLoginBtn')?.classList.add('hidden');
}

export function openFirebaseModal() {
  const isFileProto = window.location.protocol === 'file:';
  document.getElementById('fileProtocolWarning')?.classList.toggle('hidden', !isFileProto);

  const statusBox = document.getElementById('firebaseStatusBox');
  if (statusBox) {
    if (state.currentUser) {
      statusBox.innerHTML = `
        <div><b>Trạng thái:</b> Đã đăng nhập Google (${escapeHtml(state.currentUser.email || '')})</div>
        <div class="mt-0.5 text-inkLight">Project: <code>${escapeHtml(state.activeConfig?.projectId || '')}</code> · UID: <code>${escapeHtml(state.currentUser.uid)}</code></div>
      `;
    } else if (state.activeConfig) {
      statusBox.innerHTML = `
        <div><b>Trạng thái:</b> Đã cấu hình Firebase (<code>${escapeHtml(state.activeConfig.projectId)}</code>), hiện chưa đăng nhập.</div>
        <div class="mt-0.5 text-inkLight">Nguồn cấu hình: ${state.configSource === 'override' ? 'Lưu tạm trên trình duyệt' : 'Mặc định trong file config.js'}.</div>
      `;
    } else {
      statusBox.innerHTML = `
        <div><b>Trạng thái:</b> Đang chạy an toàn ở <b>chế độ máy (offline localStorage)</b>.</div>
        <div class="mt-0.5 text-inkLight">Dán <code>firebaseConfig</code> của bạn bên dưới để bật Đăng nhập Google & đồng bộ đa thiết bị.</div>
      `;
    }
  }

  const overrideRaw = safeGetStorage(FB_CONFIG_KEY);
  document.getElementById('clearFirebaseConfigBtn')?.classList.toggle('hidden', !overrideRaw);
  if (overrideRaw) {
    const input = document.getElementById('firebaseConfigInput');
    if (input) input.value = overrideRaw;
  }

  const modal = document.getElementById('firebaseModal');
  if (modal) {
    modal.classList.remove('hidden');
    modal.classList.add('flex');
  }
}

function openMigrateModal(count) {
  const txt = document.getElementById('migrateSummaryText');
  if (txt) {
    txt.textContent = `Phát hiện ${count} công việc đang lưu trên máy này. Bạn có muốn đồng bộ chúng lên tài khoản Google này không?`;
  }
  const modal = document.getElementById('migrateModal');
  if (modal) {
    modal.classList.remove('hidden');
    modal.classList.add('flex');
  }
}

export async function initFirebaseWithConfig(cfg) {
  if (!cfg) {
    state.activeConfig = null;
    updateSyncStatus('local', 'Chế độ máy');
    renderAuthArea();
    return false;
  }

  state.activeConfig = cfg;
  updateSyncStatus('syncing', 'Đang kết nối...');

  try {
    if (!fbAppMod) {
      const [appMod, authMod, storeMod] = await Promise.all([
        import('https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js'),
        import('https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js'),
        import('https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js')
      ]);
      fbAppMod = appMod;
      fbAuthMod = authMod;
      fbStoreMod = storeMod;
    }

    const existingApps = fbAppMod.getApps();
    if (existingApps.length > 0) {
      unsubscribeCloud();
      for (const existing of existingApps) {
        await fbAppMod.deleteApp(existing);
      }
    }

    fbApp = fbAppMod.initializeApp(cfg);
    fbAuth = fbAuthMod.getAuth(fbApp);
    fbDb = fbStoreMod.getFirestore(fbApp);
    googleProvider = new fbAuthMod.GoogleAuthProvider();
    googleProvider.setCustomParameters({ prompt: 'select_account' });

    try {
      await fbAuthMod.getRedirectResult(fbAuth);
    } catch (redirectErr) {
      if (redirectErr?.code) showFirebaseError(mapFirebaseError(redirectErr));
    }

    fbAuthMod.onAuthStateChanged(fbAuth, async (user) => {
      unsubscribeCloud();
      if (!user) {
        state.currentUser = null;
        hasCheckedMigrationForUid = null;
        loadLocalStateForCurrentScope();
        updateSyncStatus('local', 'Chế độ máy');
        renderAuthArea();
        triggerRenderAll();
        return;
      }

      if (ALLOWED_EMAILS.length > 0) {
        const email = (user.email || '').toLowerCase();
        const allowed = ALLOWED_EMAILS.map(e => e.toLowerCase());
        if (!allowed.includes(email)) {
          await fbAuthMod.signOut(fbAuth);
          state.currentUser = null;
          showToast('Tài khoản này chưa được cấp quyền truy cập sổ tay.', '🚫', { duration: 4500 });
          return;
        }
      }

      state.currentUser = user;
      renderAuthArea();
      updateSyncStatus('syncing', 'Đang đồng bộ...');
      loadLocalStateForCurrentScope();
      triggerRenderAll();

      try {
        const userRef = fbStoreMod.doc(fbDb, 'users', user.uid);
        await fbStoreMod.setDoc(userRef, {
          email: user.email || '',
          displayName: user.displayName || '',
          photoURL: user.photoURL || '',
          lastLoginAt: fbStoreMod.serverTimestamp(),
          updatedAt: fbStoreMod.serverTimestamp()
        }, { merge: true });
      } catch (profileErr) {
        updateSyncStatus('error', 'Lỗi đồng bộ');
        showFirebaseError(mapFirebaseError(profileErr));
      }

      subscribeUserCloudData(user.uid);
    });

    updateSyncStatus('local', 'Sẵn sàng đăng nhập');
    renderAuthArea();
    return true;
  } catch (err) {
    updateSyncStatus('error', 'Lỗi cấu hình');
    showFirebaseError(mapFirebaseError(err));
    renderAuthArea();
    return false;
  }
}

function subscribeUserCloudData(uid) {
  unsubscribeCloud();
  try {
    const tasksCol = fbStoreMod.collection(fbDb, 'users', uid, 'tasks');
    unsubTasks = fbStoreMod.onSnapshot(
      tasksCol,
      (snapshot) => {
        const cloudTasks = snapshot.docs.map(d => normalizeTask({ id: d.id, ...d.data() })).filter(Boolean);
        cloudTasks.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        state.tasks = cloudTasks;
        saveCurrentStateToLocal();
        triggerRenderAll();
        updateSyncStatus('synced', 'Đã đồng bộ ☁️');

        if (cloudTasks.length === 0 && hasCheckedMigrationForUid !== uid) {
          hasCheckedMigrationForUid = uid;
          const localData = readDataFromStorageKey(LOCAL_DATA_KEY);
          if (localData && localData.tasks.length > 0) {
            openMigrateModal(localData.tasks.length);
          }
        }
      },
      (err) => {
        updateSyncStatus('error', 'Lỗi đồng bộ');
        showFirebaseError(mapFirebaseError(err));
      }
    );

    const projectsCol = fbStoreMod.collection(fbDb, 'users', uid, 'projects');
    unsubProjects = fbStoreMod.onSnapshot(
      projectsCol,
      (snapshot) => {
        const cloudProjects = snapshot.docs.map(d => normalizeProject({ id: d.id, ...d.data() })).filter(Boolean);
        cloudProjects.sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));
        state.projects = cloudProjects;
        saveCurrentStateToLocal();
        triggerRenderAll();
      },
      () => {
        updateSyncStatus('error', 'Lỗi đồng bộ');
      }
    );

    const settingsRef = fbStoreMod.doc(fbDb, 'users', uid, 'settings', 'app');
    unsubSettings = fbStoreMod.onSnapshot(
      settingsRef,
      (docSnap) => {
        if (docSnap.exists()) {
          const data = docSnap.data();
          if (Array.isArray(data.labels) && data.labels.length > 0) {
            state.labels = data.labels;
            if (!state.labels.some(l => l.id === state.activeAddLabelId)) {
              state.activeAddLabelId = state.labels[0].id;
            }
            saveCurrentStateToLocal();
            triggerRenderAll();
          }
        }
      },
      () => {
        updateSyncStatus('error', 'Lỗi đồng bộ');
      }
    );
  } catch (err) {
    updateSyncStatus('error', 'Lỗi đồng bộ');
    showFirebaseError(mapFirebaseError(err));
  }
}

export async function handleGoogleSignIn(useRedirect = false) {
  if (!state.activeConfig || !fbAuth || !fbAuthMod || window.location.protocol === 'file:') {
    openFirebaseModal();
    return;
  }
  clearFirebaseError();
  try {
    if (useRedirect) {
      await fbAuthMod.signInWithRedirect(fbAuth, googleProvider);
    } else {
      await fbAuthMod.signInWithPopup(fbAuth, googleProvider);
      showToast('Đăng nhập Google thành công!', '🎉');
    }
  } catch (err) {
    showFirebaseError(mapFirebaseError(err));
  }
}

export async function handleSignOut() {
  if (!fbAuth || !fbAuthMod) return;
  try {
    await fbAuthMod.signOut(fbAuth);
    showToast('Đã đăng xuất. Dữ liệu trên máy vẫn được giữ an toàn.', '👋');
  } catch (err) {
    showFirebaseError(mapFirebaseError(err));
  }
}

export async function persistTaskCloud(task) {
  if (!state.currentUser || !fbDb || !fbStoreMod) return;
  try {
    updateSyncStatus('syncing', 'Đang đồng bộ...');
    const ref = fbStoreMod.doc(fbDb, 'users', state.currentUser.uid, 'tasks', task.id);
    await fbStoreMod.setDoc(ref, { ...task, updatedAt: Date.now() }, { merge: true });
    updateSyncStatus('synced', 'Đã đồng bộ ☁️');
  } catch (err) {
    updateSyncStatus('error', 'Lỗi đồng bộ');
    showFirebaseError(mapFirebaseError(err));
  }
}

export async function deleteTaskCloud(taskId) {
  if (!state.currentUser || !fbDb || !fbStoreMod) return;
  try {
    updateSyncStatus('syncing', 'Đang đồng bộ...');
    const ref = fbStoreMod.doc(fbDb, 'users', state.currentUser.uid, 'tasks', taskId);
    await fbStoreMod.deleteDoc(ref);
    updateSyncStatus('synced', 'Đã đồng bộ ☁️');
  } catch (err) {
    updateSyncStatus('error', 'Lỗi đồng bộ');
    showFirebaseError(mapFirebaseError(err));
  }
}

export async function persistProjectCloud(project) {
  if (!state.currentUser || !fbDb || !fbStoreMod) return;
  try {
    updateSyncStatus('syncing', 'Đang đồng bộ...');
    const ref = fbStoreMod.doc(fbDb, 'users', state.currentUser.uid, 'projects', project.id);
    await fbStoreMod.setDoc(ref, { ...project, updatedAt: Date.now() }, { merge: true });
    updateSyncStatus('synced', 'Đã đồng bộ ☁️');
  } catch (err) {
    updateSyncStatus('error', 'Lỗi đồng bộ');
    showFirebaseError(mapFirebaseError(err));
  }
}

export async function deleteProjectCloud(projectId) {
  if (!state.currentUser || !fbDb || !fbStoreMod) return;
  try {
    updateSyncStatus('syncing', 'Đang đồng bộ...');
    const ref = fbStoreMod.doc(fbDb, 'users', state.currentUser.uid, 'projects', projectId);
    await fbStoreMod.deleteDoc(ref);
    updateSyncStatus('synced', 'Đã đồng bộ ☁️');
  } catch (err) {
    updateSyncStatus('error', 'Lỗi đồng bộ');
    showFirebaseError(mapFirebaseError(err));
  }
}

export async function persistLabelsCloud() {
  if (!state.currentUser || !fbDb || !fbStoreMod) return;
  try {
    updateSyncStatus('syncing', 'Đang đồng bộ...');
    const ref = fbStoreMod.doc(fbDb, 'users', state.currentUser.uid, 'settings', 'app');
    await fbStoreMod.setDoc(ref, { labels: state.labels, updatedAt: Date.now() }, { merge: true });
    updateSyncStatus('synced', 'Đã đồng bộ ☁️');
  } catch (err) {
    updateSyncStatus('error', 'Lỗi đồng bộ');
    showFirebaseError(mapFirebaseError(err));
  }
}
