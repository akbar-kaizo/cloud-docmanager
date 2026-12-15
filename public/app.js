const TOKEN_KEY = 'cdm_access_token';

const state = {
  token: localStorage.getItem(TOKEN_KEY) || null,
  user: null,
  activeView: 'documents',
};

const els = {
  configWarning: document.getElementById('config-warning'),
  alertBox: document.getElementById('alert-box'),
  userNav: document.getElementById('user-nav'),
  navUserEmail: document.getElementById('nav-user-email'),
  navRoleBadge: document.getElementById('nav-role-badge'),
  logoutBtn: document.getElementById('logout-btn'),

  authSection: document.getElementById('auth-section'),
  tabLogin: document.getElementById('tab-login'),
  tabRegister: document.getElementById('tab-register'),
  loginForm: document.getElementById('login-form'),
  registerForm: document.getElementById('register-form'),

  dashboardSection: document.getElementById('dashboard-section'),
  uploadForm: document.getElementById('upload-form'),
  uploadBtn: document.getElementById('upload-btn'),
  docTitle: document.getElementById('doc-title'),
  docFile: document.getElementById('doc-file'),

  viewDocsBtn: document.getElementById('view-docs-btn'),
  viewVirtualBtn: document.getElementById('view-virtual-btn'),
  refreshBtn: document.getElementById('refresh-btn'),

  documentsPanel: document.getElementById('documents-panel'),
  docsPanelTitle: document.getElementById('docs-panel-title'),
  docsCount: document.getElementById('docs-count'),
  documentsTbody: document.getElementById('documents-tbody'),
  documentsEmpty: document.getElementById('documents-empty'),

  virtualizedPanel: document.getElementById('virtualized-panel'),
  vTotal: document.getElementById('v-total'),
  vSynced: document.getElementById('v-synced'),
  vMissing: document.getElementById('v-missing'),
  vBytes: document.getElementById('v-bytes'),
  virtualizedTbody: document.getElementById('virtualized-tbody'),
  virtualizedEmpty: document.getElementById('virtualized-empty'),
};

function showAlert(message, type = 'info') {
  const styles = {
    success: 'border-emerald-300 bg-emerald-50 text-emerald-900',
    error: 'border-rose-300 bg-rose-50 text-rose-900',
    info: 'border-sky-300 bg-sky-50 text-sky-900',
  };
  els.alertBox.className = `mb-6 rounded-xl border p-3.5 text-sm ${styles[type] || styles.info}`;
  els.alertBox.textContent = message;
  els.alertBox.classList.remove('hidden');
}

function hideAlert() {
  els.alertBox.classList.add('hidden');
}

function formatBytes(bytes) {
  if (bytes === null || bytes === undefined) return '-';
  const num = Number(bytes);
  if (num === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.floor(Math.log(num) / Math.log(1024));
  return `${(num / Math.pow(1024, idx)).toFixed(idx === 0 ? 0 : 2)} ${units[idx]}`;
}

function formatDate(iso) {
  if (!iso) return '-';
  return new Date(iso).toLocaleString('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str ?? '';
  return div.innerHTML;
}

async function apiRequest(url, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (state.token) {
    headers.Authorization = `Bearer ${state.token}`;
  }
  const response = await fetch(url, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(data.error || 'Terjadi kesalahan pada server.');
    err.status = response.status;
    throw err;
  }
  return data;
}

function switchAuthTab(mode) {
  hideAlert();
  if (mode === 'login') {
    els.tabLogin.className = 'rounded-md bg-white py-2 text-sm font-medium text-slate-900 shadow-sm transition';
    els.tabRegister.className = 'rounded-md py-2 text-sm font-medium text-slate-600 hover:text-slate-900 transition';
    els.loginForm.classList.remove('hidden');
    els.registerForm.classList.add('hidden');
  } else {
    els.tabRegister.className = 'rounded-md bg-white py-2 text-sm font-medium text-slate-900 shadow-sm transition';
    els.tabLogin.className = 'rounded-md py-2 text-sm font-medium text-slate-600 hover:text-slate-900 transition';
    els.registerForm.classList.remove('hidden');
    els.loginForm.classList.add('hidden');
  }
}

function renderAuthState() {
  if (state.user) {
    els.authSection.classList.add('hidden');
    els.dashboardSection.classList.remove('hidden');
    els.userNav.classList.remove('hidden');
    els.userNav.classList.add('flex');

    els.navUserEmail.textContent = state.user.email;
    const isAdmin = state.user.role === 'admin';
    els.navRoleBadge.textContent = isAdmin ? 'ADMIN' : 'USER';
    els.navRoleBadge.className = isAdmin
      ? 'rounded-full bg-purple-100 px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-purple-800'
      : 'rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-sky-800';

    els.docsPanelTitle.textContent = isAdmin ? 'Semua Dokumen (Mode Admin)' : 'Dokumen Saya';
  } else {
    els.authSection.classList.remove('hidden');
    els.dashboardSection.classList.add('hidden');
    els.userNav.classList.add('hidden');
    els.userNav.classList.remove('flex');
  }
}

function switchDashboardView(view) {
  state.activeView = view;
  if (view === 'documents') {
    els.viewDocsBtn.className = 'rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition';
    els.viewVirtualBtn.className = 'rounded-lg px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 transition';
    els.documentsPanel.classList.remove('hidden');
    els.virtualizedPanel.classList.add('hidden');
    loadDocuments();
  } else {
    els.viewVirtualBtn.className = 'rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition';
    els.viewDocsBtn.className = 'rounded-lg px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 transition';
    els.virtualizedPanel.classList.remove('hidden');
    els.documentsPanel.classList.add('hidden');
    loadVirtualizedDocuments();
  }
}

async function checkHealth() {
  try {
    const data = await apiRequest('/api/health');
    if (!data.supabaseConfigured) {
      els.configWarning.classList.remove('hidden');
    }
  } catch {
    // Ignore health check errors on boot
  }
}

async function restoreSession() {
  if (!state.token) {
    renderAuthState();
    return;
  }

  try {
    const data = await apiRequest('/api/auth/me');
    state.user = data.user;
    renderAuthState();
    await loadDocuments();
  } catch {
    localStorage.removeItem(TOKEN_KEY);
    state.token = null;
    state.user = null;
    renderAuthState();
  }
}

async function loadDocuments() {
  try {
    const data = await apiRequest('/api/documents');
    const docs = data.documents || [];
    els.docsCount.textContent = `${docs.length} file`;

    if (docs.length === 0) {
      els.documentsTbody.innerHTML = '';
      els.documentsEmpty.classList.remove('hidden');
      return;
    }

    els.documentsEmpty.classList.add('hidden');
    els.documentsTbody.innerHTML = docs
      .map(
        (doc) => `
      <tr class="hover:bg-slate-50/70">
        <td class="px-5 py-3.5">
          <div class="font-medium text-slate-900">${escapeHtml(doc.title)}</div>
          <div class="text-xs text-slate-400 font-mono truncate max-w-xs">${escapeHtml(doc.file_path)}</div>
        </td>
        <td class="px-5 py-3.5 text-xs text-slate-600">${escapeHtml(doc.owner_email)}</td>
        <td class="px-5 py-3.5">
          <span class="inline-block rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
            ${escapeHtml(doc.mime_type)}
          </span>
          <div class="mt-1 text-xs text-slate-500">${formatBytes(doc.file_size)}</div>
        </td>
        <td class="px-5 py-3.5 text-xs text-slate-500">${formatDate(doc.created_at)}</td>
        <td class="px-5 py-3.5 text-right space-x-2 whitespace-nowrap">
          <button
            type="button"
            onclick="handleDownload('${doc.id}')"
            class="rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 transition"
          >
            Buka / Download
          </button>
          <button
            type="button"
            onclick="handleDelete('${doc.id}')"
            class="rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition"
          >
            Hapus
          </button>
        </td>
      </tr>
    `
      )
      .join('');
  } catch (err) {
    showAlert(err.message, 'error');
  }
}

async function loadVirtualizedDocuments() {
  try {
    const data = await apiRequest('/api/documents/virtualized');
    const summary = data.summary || {};
    const docs = data.documents || [];

    els.vTotal.textContent = summary.total_documents ?? 0;
    els.vSynced.textContent = summary.synced_count ?? 0;
    els.vMissing.textContent = summary.missing_count ?? 0;
    els.vBytes.textContent = formatBytes(summary.total_storage_bytes ?? 0);

    if (docs.length === 0) {
      els.virtualizedTbody.innerHTML = '';
      els.virtualizedEmpty.classList.remove('hidden');
      return;
    }

    els.virtualizedEmpty.classList.add('hidden');
    els.virtualizedTbody.innerHTML = docs
      .map((doc) => {
        const isSynced = doc.storage_status === 'SYNCED';
        const statusBadge = isSynced
          ? '<span class="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">SYNCED</span>'
          : '<span class="rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-800">MISSING IN STORAGE</span>';

        return `
        <tr class="hover:bg-slate-50/70">
          <td class="px-5 py-3.5">
            <div class="font-medium text-slate-900">${escapeHtml(doc.title)}</div>
            <div class="text-xs text-slate-500">${escapeHtml(doc.owner_email)}</div>
          </td>
          <td class="px-5 py-3.5 text-xs font-mono text-slate-600 max-w-xs truncate">
            ${escapeHtml(doc.file_path)}
          </td>
          <td class="px-5 py-3.5 text-xs">
            <div>DB: <span class="font-medium">${formatBytes(doc.db_file_size)}</span></div>
            <div>Storage: <span class="font-medium">${formatBytes(doc.storage_file_size)}</span></div>
          </td>
          <td class="px-5 py-3.5">
            ${statusBadge}
            <div class="mt-1 text-[11px] text-slate-400">
              ${doc.size_match ? 'Ukuran cocok' : 'Perlu cek ukuran'}
            </div>
          </td>
          <td class="px-5 py-3.5 text-xs text-slate-500">${formatDate(doc.storage_updated_at)}</td>
        </tr>
      `;
      })
      .join('');
  } catch (err) {
    showAlert(err.message, 'error');
  }
}

window.handleDownload = async function handleDownload(id) {
  hideAlert();
  try {
    const data = await apiRequest(`/api/documents/${id}/download`);
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
  } catch (err) {
    showAlert(err.message, 'error');
  }
};

window.handleDelete = async function handleDelete(id) {
  if (!confirm('Yakin ingin menghapus dokumen ini dari Storage dan Database?')) return;
  hideAlert();
  try {
    await apiRequest(`/api/documents/${id}`, { method: 'DELETE' });
    showAlert('Dokumen berhasil dihapus.', 'success');
    if (state.activeView === 'documents') {
      await loadDocuments();
    } else {
      await loadVirtualizedDocuments();
    }
  } catch (err) {
    showAlert(err.message, 'error');
  }
};

els.tabLogin.addEventListener('click', () => switchAuthTab('login'));
els.tabRegister.addEventListener('click', () => switchAuthTab('register'));

els.loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  hideAlert();
  const email = document.getElementById('login-email').value;
  const password = document.getElementById('login-password').value;

  try {
    const data = await apiRequest('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    state.token = data.session.access_token;
    state.user = data.user;
    localStorage.setItem(TOKEN_KEY, state.token);
    renderAuthState();
    switchDashboardView('documents');
    showAlert('Login berhasil.', 'success');
  } catch (err) {
    showAlert(err.message, 'error');
  }
});

els.registerForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  hideAlert();
  const fullName = document.getElementById('register-name').value;
  const email = document.getElementById('register-email').value;
  const password = document.getElementById('register-password').value;

  try {
    const data = await apiRequest('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fullName, email, password }),
    });

    if (data.session?.access_token) {
      state.token = data.session.access_token;
      state.user = data.user;
      localStorage.setItem(TOKEN_KEY, state.token);
      renderAuthState();
      switchDashboardView('documents');
      showAlert(data.message, 'success');
    } else {
      switchAuthTab('login');
      showAlert(data.message, 'info');
    }
  } catch (err) {
    showAlert(err.message, 'error');
  }
});

els.logoutBtn.addEventListener('click', async () => {
  hideAlert();
  try {
    await apiRequest('/api/auth/logout', { method: 'POST' });
  } catch {
    // Clear local session regardless
  }
  localStorage.removeItem(TOKEN_KEY);
  state.token = null;
  state.user = null;
  renderAuthState();
  showAlert('Anda telah logout.', 'info');
});

els.uploadForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  hideAlert();

  const file = els.docFile.files[0];
  if (!file) {
    showAlert('Silakan pilih file terlebih dahulu.', 'error');
    return;
  }

  const formData = new FormData();
  formData.append('title', els.docTitle.value.trim() || file.name);
  formData.append('file', file);

  els.uploadBtn.disabled = true;
  els.uploadBtn.textContent = 'Mengupload...';

  try {
    await apiRequest('/api/documents/upload', {
      method: 'POST',
      body: formData,
    });
    els.uploadForm.reset();
    showAlert('Dokumen berhasil diupload ke Supabase Storage & PostgreSQL.', 'success');
    if (state.activeView === 'documents') {
      await loadDocuments();
    } else {
      await loadVirtualizedDocuments();
    }
  } catch (err) {
    showAlert(err.message, 'error');
  } finally {
    els.uploadBtn.disabled = false;
    els.uploadBtn.textContent = 'Upload';
  }
});

els.viewDocsBtn.addEventListener('click', () => switchDashboardView('documents'));
els.viewVirtualBtn.addEventListener('click', () => switchDashboardView('virtualized'));
els.refreshBtn.addEventListener('click', () => switchDashboardView(state.activeView));

checkHealth();
restoreSession();
