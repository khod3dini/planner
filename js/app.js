import { store, SESSION_KEY, createDefaultStudentPlannerData, mergeDailyLogs, mergeById } from './storage.js';
import { getTodayISO } from './jalali.js';
import { showMainView, openAuthScreen, renderCounselorDashboard, bindAuthEvents, migrateLegacyIntoStudent } from './auth.js';
import { renderAdminDashboard, bindAdminEvents } from './admin.js';
import { populateSubjectDropdowns } from './study.js';
import { initJalaliCountdownSelects, renderAllStudent, bindPlannerEvents, tickClockAndReminders, saveStudentState, ensureDayEntry } from './planner.js';

function showToast(msg, type = 'info') {
  const colors = {
    success: 'bg-emerald-600 text-white',
    error: 'bg-rose-600 text-white',
    info: 'bg-indigo-600 text-white'
  };
  const el = document.createElement('div');
  el.className = `pointer-events-auto px-4 py-3 rounded-2xl text-xs font-bold shadow-xl ${colors[type] || colors.info}`;
  el.textContent = msg;
  document.getElementById('toastContainer').appendChild(el);
  setTimeout(() => el.remove(), 3000);
}

function renderSystemBroadcast() {
  const banner = document.getElementById('adminBroadcastBanner');
  const textEl = document.getElementById('adminBroadcastText');
  const msg = (store.accountsDB.systemConfig?.broadcastMessage || '').trim();
  if (!banner || !textEl) return;
  if (msg) {
    textEl.textContent = msg;
    banner.classList.remove('hidden');
  } else {
    banner.classList.add('hidden');
  }
}

function logoutSession() {
  store.currentUser = null;
  localStorage.removeItem(SESSION_KEY);
  showMainView('landing');
}

function openSettingsModal() {
  if (!store.currentUser || store.currentUser.role !== 'student') return;
  const pd = store.currentUser.plannerData || createDefaultStudentPlannerData();
  document.getElementById('geminiKeyInput').value = pd.geminiApiKey || '';
  document.getElementById('studentShareCodeDisplay').textContent = store.currentUser.shareCode || '';
  const modal = document.getElementById('settingsModal');
  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

function applyActiveSessionView() {
  const savedUsername = localStorage.getItem(SESSION_KEY);
  if (savedUsername && store.accountsDB.users[savedUsername]) {
    const user = store.accountsDB.users[savedUsername];
    if (user.disabled) {
      logoutSession();
      return;
    }
    store.currentUser = user;
    if (user.role === 'admin') {
      showMainView('admin');
      renderAdminDashboard();
    } else if (user.role === 'counselor') {
      showMainView('counselor');
      renderCounselorDashboard();
    } else {
      if (!user.plannerData) user.plannerData = createDefaultStudentPlannerData();
      migrateLegacyIntoStudent(user, showToast);
      renderSystemBroadcast();
      showMainView('student');
      ensureDayEntry(getTodayISO());
      renderAllStudent();
    }
  } else {
    showMainView('landing');
  }
}

document.addEventListener('DOMContentLoaded', () => {
  store.load();
  populateSubjectDropdowns();
  initJalaliCountdownSelects();

  bindAuthEvents({
    onStudentLoginSuccess: () => {
      renderSystemBroadcast();
      ensureDayEntry(getTodayISO());
      renderAllStudent();
    },
    onAdminLoginSuccess: () => {
      renderAdminDashboard();
    },
    onToast: showToast
  });

  bindAdminEvents({ onToast: showToast });

  bindPlannerEvents({
    onToast: showToast,
    onOpenSettings: openSettingsModal
  });

  tickClockAndReminders(showToast);
  setInterval(() => tickClockAndReminders(showToast), 1000);

  // رندر فوری از کش محلی برای جلوگیری از کندی اولیه
  applyActiveSessionView();

  // همگام‌سازی پس‌زمینه با سرور بدون قفل کردن صفحه
  store.pullFromWorker().then(synced => {
    if (synced) applyActiveSessionView();
  });

  document.querySelectorAll('[data-open-auth]').forEach(btn => {
    btn.addEventListener('click', () => openAuthScreen(btn.dataset.openAuth));
  });
  document.getElementById('backToLandingBtn').addEventListener('click', () => showMainView('landing'));
  document.getElementById('authTabLoginBtn').addEventListener('click', () => openAuthScreen('login'));
  document.getElementById('authTabRegisterBtn').addEventListener('click', () => openAuthScreen('register'));

  document.getElementById('landingThemeBtn').addEventListener('click', () => {
    store.globalConfig.theme = store.globalConfig.theme === 'dark' ? 'light' : 'dark';
    store.saveGlobalConfig();
  });
  document.getElementById('themeToggleBtn').addEventListener('click', () => {
    store.globalConfig.theme = store.globalConfig.theme === 'dark' ? 'light' : 'dark';
    store.saveGlobalConfig();
  });

  document.getElementById('adminLogoutBtn').addEventListener('click', logoutSession);
  document.getElementById('counselorLogoutBtn').addEventListener('click', logoutSession);
  document.getElementById('studentLogoutBtn').addEventListener('click', logoutSession);

  const modal = document.getElementById('settingsModal');
  document.getElementById('openSettingsBtn').addEventListener('click', openSettingsModal);
  document.getElementById('closeSettingsBtn').addEventListener('click', () => {
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  });

  document.getElementById('copyStudentCodeBtn').addEventListener('click', () => {
    const code = store.currentUser?.shareCode || '';
    navigator.clipboard?.writeText(code);
    showToast(`کد اتصال ${code} کپی شد ✓`, 'success');
  });

  document.getElementById('exportBackupBtn').addEventListener('click', () => {
    const pd = store.currentUser?.plannerData || {};
    const blob = new Blob([JSON.stringify(pd, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `planner-${store.currentUser?.username || 'backup'}-${getTodayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('فایل پشتیبان دانلود شد ✓', 'success');
  });

  document.getElementById('importBackupInput').addEventListener('change', e => {
    const file = e.target.files?.[0];
    if (!file || !store.currentUser) return;
    const reader = new FileReader();
    reader.onload = ev => {
      try {
        const imported = JSON.parse(ev.target.result);
        const pd = store.currentUser.plannerData;
        if (imported.dailyLogs) pd.dailyLogs = mergeDailyLogs(pd.dailyLogs, imported.dailyLogs);
        if (Array.isArray(imported.ideas)) pd.ideas = mergeById(pd.ideas, imported.ideas);
        if (Array.isArray(imported.countdowns)) pd.countdowns = mergeById(pd.countdowns, imported.countdowns);
        if (Array.isArray(imported.reminders)) pd.reminders = mergeById(pd.reminders, imported.reminders);
        if (imported.dailyStudyGoalMinutes) pd.dailyStudyGoalMinutes = Number(imported.dailyStudyGoalMinutes);
        saveStudentState(showToast, true);
        renderAllStudent();
        showToast('فایل پشتیبان بازیابی و ادغام شد ✓', 'success');
      } catch (err) {
        showToast('فایل پشتیبان معتبر نیست.', 'error');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  });

  document.getElementById('saveSettingsBtn').addEventListener('click', () => {
    if (!store.currentUser || store.currentUser.role !== 'student') return;
    store.currentUser.plannerData.geminiApiKey = document.getElementById('geminiKeyInput').value.trim();
    modal.classList.add('hidden');
    modal.classList.remove('flex');
    saveStudentState(showToast, true);
    renderAllStudent();
    showToast('تنظیمات ذخیره شد ✓', 'success');
  });
});
