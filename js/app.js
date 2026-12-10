import { store, SESSION_KEY, createDefaultStudentPlannerData } from './storage.js';
import { getTodayISO } from './jalali.js';
import { showMainView, openAuthScreen, renderCounselorDashboard, bindAuthEvents, migrateLegacyIntoStudent, openAccountModal, getSavedSession } from './auth.js';
import { renderAdminDashboard, bindAdminEvents } from './admin.js';
import { populateSubjectDropdowns } from './study.js';
import { initJalaliCountdownSelects, renderAllStudent, bindPlannerEvents, tickClockAndReminders, ensureDayEntry } from './planner.js';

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
  const modal = document.getElementById('accountModal');
  if (modal) {
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }
  showMainView('landing');
}

function applyActiveSessionView() {
  const session = getSavedSession();
  const savedUsername = session?.username;
  if (savedUsername && store.accountsDB.users[savedUsername]) {
    const user = store.accountsDB.users[savedUsername];
    if (user.status === 'disabled' || user.disabled) {
      logoutSession();
      showToast('این حساب کاربری توسط مدیر غیرفعال شده است.', 'error');
      return;
    }
    store.currentUser = user;
    window.__plannerCurrentUser = user;
    if (user.role === 'admin') {
      showMainView('admin');
      renderAdminDashboard();
    } else if (user.role === 'counselor') {
      showMainView('counselor');
      renderCounselorDashboard();
    } else {
      if (!user.plannerData) {
        user.plannerData = createDefaultStudentPlannerData(
          store.accountsDB.systemConfig?.defaultStudyGoalMinutes || 180,
          user.gradeTrack || '12_math'
        );
      }
      migrateLegacyIntoStudent(user, showToast);
      renderSystemBroadcast();
      showMainView('student');
      ensureDayEntry(getTodayISO());
      renderAllStudent(showToast);
    }
  } else {
    showMainView('landing');
  }
}

document.addEventListener('DOMContentLoaded', () => {
  store.load();
  populateSubjectDropdowns();
  initJalaliCountdownSelects();

  window.addEventListener('planner:force-logout', () => {
    logoutSession();
    showToast('حساب کاربری شما غیرفعال شده است.', 'error');
  });

  bindAuthEvents({
    onStudentLoginSuccess: () => {
      renderSystemBroadcast();
      ensureDayEntry(getTodayISO());
      renderAllStudent(showToast);
    },
    onAdminLoginSuccess: () => {
      renderAdminDashboard();
    },
    onStudentTrackChanged: () => {
      populateSubjectDropdowns();
      renderAllStudent(showToast);
    },
    onToast: showToast
  });

  bindAdminEvents({ onToast: showToast });

  bindPlannerEvents({
    onToast: showToast
  });

  tickClockAndReminders(showToast);
  setInterval(() => tickClockAndReminders(showToast), 1000);

  applyActiveSessionView();

  store.syncWithSupabase(showToast, false).then(synced => {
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
  document.getElementById('accModalLogoutBtn')?.addEventListener('click', logoutSession);

  // دکمه‌های باز کردن پنل مدیریت حساب کاربری در تمام نقش‌ها
  document.getElementById('openStudentAccountBtn')?.addEventListener('click', () => openAccountModal(showToast));
  document.getElementById('openCounselorAccountBtn')?.addEventListener('click', () => openAccountModal(showToast));
  document.getElementById('openAdminAccountBtn')?.addEventListener('click', () => openAccountModal(showToast));

  const accountModal = document.getElementById('accountModal');
  document.getElementById('closeAccountModalBtn')?.addEventListener('click', () => {
    accountModal.classList.add('hidden');
    accountModal.classList.remove('flex');
  });

  document.getElementById('copyStudentCodeBtn')?.addEventListener('click', () => {
    const code = store.currentUser?.shareCode || '';
    navigator.clipboard?.writeText(code);
    showToast(`کد اتصال ${code} کپی شد ✓`, 'success');
  });
});
