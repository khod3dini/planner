import { store, SESSION_KEY, createDefaultStudentPlannerData, mergeDailyLogs, mergeById, LEGACY_KEYS } from './storage.js';
import { formatJalaliFull, formatMinutesReadable, formatJalaliShort, toPersianDigits, escapeHtml, getTodayISO, dateObjToISO } from './jalali.js';

let selectedCounselorStudentUsername = null;

export function migrateLegacyIntoStudent(studentUser, onToast) {
  let recovered = false;
  LEGACY_KEYS.forEach(k => {
    try {
      const raw = localStorage.getItem(k);
      if (!raw) return;
      const old = JSON.parse(raw);
      if (!old || typeof old !== 'object') return;
      const pd = studentUser.plannerData;
      if (old.dailyLogs) pd.dailyLogs = mergeDailyLogs(pd.dailyLogs, old.dailyLogs);
      if (Array.isArray(old.ideas)) pd.ideas = mergeById(pd.ideas, old.ideas);
      if (Array.isArray(old.countdowns)) pd.countdowns = mergeById(pd.countdowns, old.countdowns);
      if (Array.isArray(old.reminders)) pd.reminders = mergeById(pd.reminders, old.reminders);
      if (old.settings?.geminiApiKey && !pd.geminiApiKey) pd.geminiApiKey = old.settings.geminiApiKey;
      if (old.dailyStudyGoalMinutes) pd.dailyStudyGoalMinutes = Number(old.dailyStudyGoalMinutes);
      if (k !== 'adhd_planner_github_accounts_db_v1') localStorage.removeItem(k);
      recovered = true;
    } catch (e) {}
  });
  if (recovered) {
    store.saveAccountsLocal();
    if (onToast) onToast('داده‌های قبلی شما به حساب کاربری منتقل شدند ✓', 'success');
  }
}

export function showMainView(viewName) {
  ['view-landing', 'view-auth', 'view-counselor', 'view-student'].forEach(id => {
    document.getElementById(id).classList.add('hidden');
  });
  document.getElementById(`view-${viewName}`).classList.remove('hidden');
}

export function openAuthScreen(mode = 'login') {
  showMainView('auth');
  document.getElementById('authGistIdInput').value = store.globalConfig.gistId || '';
  document.getElementById('authGithubTokenInput').value = store.globalConfig.githubToken || '';

  const isLogin = mode === 'login';
  document.getElementById('loginForm').classList.toggle('hidden', !isLogin);
  document.getElementById('registerForm').classList.toggle('hidden', isLogin);
  document.getElementById('authTabLoginBtn').className = isLogin
    ? 'py-2 rounded-xl text-xs font-extrabold bg-indigo-600 text-white cursor-pointer'
    : 'py-2 rounded-xl text-xs font-bold text-slate-500 dark:text-slate-300 cursor-pointer';
  document.getElementById('authTabRegisterBtn').className = !isLogin
    ? 'py-2 rounded-xl text-xs font-extrabold bg-indigo-600 text-white cursor-pointer'
    : 'py-2 rounded-xl text-xs font-bold text-slate-500 dark:text-slate-300 cursor-pointer';
}

export function renderCounselorDashboard() {
  const user = store.currentUser;
  if (!user || user.role !== 'counselor') return;
  if (!Array.isArray(user.linkedStudents)) user.linkedStudents = [];

  document.getElementById('counselorNameBadge').textContent = `مشاور: ${user.fullName}`;
  document.getElementById('counselorHeaderDate').textContent = formatJalaliFull(getTodayISO());

  const listEl = document.getElementById('counselorStudentsList');
  listEl.innerHTML = '';

  if (user.linkedStudents.length === 0) {
    listEl.innerHTML = '<p class="text-xs text-slate-400 py-4 text-center">هنوز دانش‌آموزی متصل نشده است. کد اتصال دانش‌آموز را وارد کنید.</p>';
    document.getElementById('counselorStudentLogView').innerHTML = '<p class="text-xs text-slate-400 text-center py-10">دانش‌آموزی برای نمایش لاگ وجود ندارد.</p>';
    return;
  }

  if (!selectedCounselorStudentUsername || !user.linkedStudents.includes(selectedCounselorStudentUsername)) {
    selectedCounselorStudentUsername = user.linkedStudents[0];
  }

  user.linkedStudents.forEach(stuUsername => {
    const stuObj = store.accountsDB.users[stuUsername];
    const isSelected = stuUsername === selectedCounselorStudentUsername;
    const li = document.createElement('li');
    li.className = `p-3 rounded-2xl border flex items-center justify-between gap-2 cursor-pointer transition-all ${
      isSelected
        ? 'bg-emerald-500/15 border-emerald-500/50 font-extrabold'
        : 'bg-slate-100/70 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700'
    }`;
    li.innerHTML = `
      <div class="min-w-0 flex-1">
        <p class="text-xs sm:text-sm truncate">${stuObj ? escapeHtml(stuObj.fullName) : escapeHtml(stuUsername)}</p>
        <p class="text-[10px] text-slate-400" dir="ltr">${stuObj ? stuObj.shareCode : stuUsername}</p>
      </div>
      <button type="button" data-remove-stu="${stuUsername}" class="text-xs text-slate-400 hover:text-rose-400 px-1.5 cursor-pointer" title="حذف از لیست">✕</button>
    `;
    li.addEventListener('click', e => {
      if (e.target.closest('[data-remove-stu]')) return;
      selectedCounselorStudentUsername = stuUsername;
      renderCounselorDashboard();
    });
    listEl.appendChild(li);
  });

  renderSelectedStudentLog(selectedCounselorStudentUsername);
}

function renderSelectedStudentLog(stuUsername) {
  const container = document.getElementById('counselorStudentLogView');
  const stu = store.accountsDB.users[stuUsername];
  if (!stu || stu.role !== 'student' || !stu.plannerData) {
    container.innerHTML = '<p class="text-xs text-rose-400 text-center py-8">اطلاعات این دانش‌آموز یافت نشد.</p>';
    return;
  }

  const pd = stu.plannerData;
  const todayISO = getTodayISO();
  const todayLog = pd.dailyLogs?.[todayISO] || { studyMinutes: 0, studySessions: [], sleepMinutes: 0, school: null, tasks: [] };

  const totalStudyToday = Number(todayLog.studyMinutes || 0);
  const goalStudy = Number(pd.dailyStudyGoalMinutes || 180);
  const totalTestsToday = (todayLog.studySessions || []).reduce((acc, s) => acc + (Number(s.testCount) || 0), 0);
  const tasksTotal = (todayLog.tasks || []).length;
  const tasksDone = (todayLog.tasks || []).filter(t => t.completed).length;

  let last7DaysStudy = 0;
  for (let i = 0; i < 7; i++) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    last7DaysStudy += Number(pd.dailyLogs?.[dateObjToISO(d)]?.studyMinutes || 0);
  }

  const recentDates = Object.keys(pd.dailyLogs || {}).sort().reverse().slice(0, 14);

  container.innerHTML = `
    <div class="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200/70 dark:border-slate-800">
      <div>
        <h3 class="text-base sm:text-lg font-black text-emerald-400">گزارش عملکرد: ${escapeHtml(stu.fullName)}</h3>
        <p class="text-xs text-slate-400">نمای فقط‌خواندنی برای مشاور — ${formatJalaliFull(todayISO)}</p>
      </div>
      <span class="text-xs font-bold px-3 py-1 rounded-full bg-indigo-500/15 text-indigo-400" dir="ltr">${stu.shareCode}</span>
    </div>

    <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
      <div class="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30">
        <p class="text-[11px] text-slate-400">مطالعه امروز</p>
        <p class="text-sm sm:text-base font-black text-emerald-400 mt-1">${formatMinutesReadable(totalStudyToday)}</p>
        <p class="text-[10px] text-slate-400 mt-0.5">هدف: ${toPersianDigits(goalStudy)} د</p>
      </div>
      <div class="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30">
        <p class="text-[11px] text-slate-400">تست‌های امروز</p>
        <p class="text-sm sm:text-base font-black text-amber-400 mt-1">${toPersianDigits(totalTestsToday)} تست</p>
        <p class="text-[10px] text-slate-400 mt-0.5">جمع ۷ روز: ${formatMinutesReadable(last7DaysStudy)}</p>
      </div>
      <div class="p-3.5 rounded-2xl bg-indigo-500/10 border border-indigo-500/30">
        <p class="text-[11px] text-slate-400">خواب و مدرسه امروز</p>
        <p class="text-xs sm:text-sm font-black text-indigo-300 mt-1">${todayLog.sleepMinutes ? formatMinutesReadable(todayLog.sleepMinutes) : 'خواب نامشخص'}</p>
        <p class="text-[10px] text-slate-400 mt-0.5">مدرسه: ${todayLog.school === true ? 'رفت ✅' : (todayLog.school === false ? 'نرفت ❌' : 'ثبت نشده')}</p>
      </div>
      <div class="p-3.5 rounded-2xl bg-slate-100 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
        <p class="text-[11px] text-slate-400">تسک‌های روزانه</p>
        <p class="text-sm sm:text-base font-black mt-1">${toPersianDigits(tasksDone)} از ${toPersianDigits(tasksTotal)}</p>
        <p class="text-[10px] text-slate-400 mt-0.5">تکمیل‌شده امروز</p>
      </div>
    </div>

    <div class="space-y-2">
      <h4 class="text-xs sm:text-sm font-extrabold">📚 ریز پارت‌های درسی ثبت‌شده امروز:</h4>
      ${(todayLog.studySessions && todayLog.studySessions.length > 0) ? `
        <ul class="space-y-2">
          ${todayLog.studySessions.map(s => `
            <li class="p-3 rounded-2xl bg-slate-100/70 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div class="flex items-center gap-2">
                <span class="font-extrabold text-emerald-400">${escapeHtml(s.subjectName)}</span>
                <span class="px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 text-[10px]">${escapeHtml(s.studyType)}</span>
                ${s.topic ? `<span class="text-slate-400">— ${escapeHtml(s.topic)}</span>` : ''}
              </div>
              <div class="font-bold">
                <span>${formatMinutesReadable(s.minutes)}</span>
                ${s.testCount ? `<span class="text-amber-400 mr-2">(${toPersianDigits(s.testCount)} تست)</span>` : ''}
              </div>
            </li>
          `).join('')}
        </ul>
      ` : '<p class="text-xs text-slate-400">امروز پارت درسی ثبت نشده است.</p>'}
    </div>

    <div class="space-y-2">
      <h4 class="text-xs sm:text-sm font-extrabold">📅 لاگ روزهای اخیر دانش‌آموز:</h4>
      <div class="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
        <table class="w-full text-right text-xs">
          <thead class="bg-slate-100 dark:bg-slate-800/80 text-slate-400 text-[11px]">
            <tr>
              <th class="py-2 px-3">تاریخ شمسی</th>
              <th class="py-2 px-3">جمع مطالعه</th>
              <th class="py-2 px-3">تعداد تست</th>
              <th class="py-2 px-3">خواب</th>
              <th class="py-2 px-3">مدرسه</th>
              <th class="py-2 px-3">کارها</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-200/40 dark:divide-slate-800">
            ${recentDates.map(iso => {
              const lg = pd.dailyLogs[iso] || {};
              const tests = (lg.studySessions || []).reduce((a, b) => a + (Number(b.testCount) || 0), 0);
              const tAll = (lg.tasks || []).length;
              const tOk = (lg.tasks || []).filter(t => t.completed).length;
              return `
                <tr>
                  <td class="py-2 px-3 whitespace-nowrap font-bold">${formatJalaliShort(iso)}</td>
                  <td class="py-2 px-3 whitespace-nowrap text-emerald-400 font-bold">${formatMinutesReadable(lg.studyMinutes || 0)}</td>
                  <td class="py-2 px-3 whitespace-nowrap text-amber-400">${tests ? toPersianDigits(tests) : '—'}</td>
                  <td class="py-2 px-3 whitespace-nowrap">${lg.sleepMinutes ? formatMinutesReadable(lg.sleepMinutes) : '—'}</td>
                  <td class="py-2 px-3 whitespace-nowrap">${lg.school === true ? '✅' : (lg.school === false ? '❌' : '—')}</td>
                  <td class="py-2 px-3 whitespace-nowrap">${tAll ? `${toPersianDigits(tOk)}/${toPersianDigits(tAll)}` : '—'}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

export function bindAuthEvents({ onStudentLoginSuccess, onToast }) {
  document.getElementById('registerForm').addEventListener('submit', async e => {
    e.preventDefault();
    const fullName = document.getElementById('regFullNameInput').value.trim();
    const username = document.getElementById('regUsernameInput').value.trim().toLowerCase();
    const password = document.getElementById('regPasswordInput').value;
    const role = document.querySelector('input[name="regRole"]:checked')?.value || 'student';

    const gistId = document.getElementById('authGistIdInput').value.trim();
    const githubToken = document.getElementById('authGithubTokenInput').value.trim();
    if (gistId || githubToken) {
      store.globalConfig.gistId = gistId;
      store.globalConfig.githubToken = githubToken;
      store.saveGlobalConfig();
      await store.pullFromGithubGist(onToast);
    }

    if (!fullName || !username || password.length < 4) {
      onToast('نام، نام کاربری و رمز عبور (حداقل ۴ کاراکتر) را کامل وارد کنید.', 'error');
      return;
    }
    if (store.accountsDB.users[username]) {
      onToast('این نام کاربری قبلاً ثبت شده است. وارد شوید.', 'error');
      return;
    }

    const newUser = {
      username,
      fullName,
      password,
      role,
      shareCode: role === 'student' ? `STU-${Math.floor(100000 + Math.random() * 900000)}` : '',
      linkedStudents: role === 'counselor' ? [] : undefined,
      plannerData: role === 'student' ? createDefaultStudentPlannerData() : undefined
    };

    store.accountsDB.users[username] = newUser;
    store.currentUser = newUser;
    localStorage.setItem(SESSION_KEY, username);
    await store.saveAndSync(onToast);

    onToast('حساب کاربری با موفقیت ساخته شد ✓', 'success');
    if (role === 'counselor') {
      showMainView('counselor');
      renderCounselorDashboard();
    } else {
      migrateLegacyIntoStudent(newUser, onToast);
      showMainView('student');
      onStudentLoginSuccess();
    }
  });

  document.getElementById('loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    const username = document.getElementById('loginUsernameInput').value.trim().toLowerCase();
    const password = document.getElementById('loginPasswordInput').value;

    const gistId = document.getElementById('authGistIdInput').value.trim();
    const githubToken = document.getElementById('authGithubTokenInput').value.trim();
    if (gistId || githubToken) {
      store.globalConfig.gistId = gistId;
      store.globalConfig.githubToken = githubToken;
      store.saveGlobalConfig();
      await store.pullFromGithubGist(onToast);
    }

    const user = store.accountsDB.users[username];
    if (!user || user.password !== password) {
      onToast('نام کاربری یا رمز عبور اشتباه است.', 'error');
      return;
    }

    store.currentUser = user;
    localStorage.setItem(SESSION_KEY, username);
    onToast(`خوش آمدی ${user.fullName} 👋`, 'success');

    if (user.role === 'counselor') {
      showMainView('counselor');
      renderCounselorDashboard();
    } else {
      if (!user.plannerData) user.plannerData = createDefaultStudentPlannerData();
      migrateLegacyIntoStudent(user, onToast);
      showMainView('student');
      onStudentLoginSuccess();
    }
  });

  document.getElementById('counselorSyncBtn').addEventListener('click', async () => {
    await store.pullFromGithubGist(onToast);
    renderCounselorDashboard();
    onToast('لاگ‌های دانش‌آموزان به‌روزرسانی شد ✓', 'info');
  });

  document.getElementById('addStudentToCounselorForm').addEventListener('submit', async e => {
    e.preventDefault();
    const user = store.currentUser;
    if (!user || user.role !== 'counselor') return;
    await store.pullFromGithubGist(onToast);

    const inputVal = document.getElementById('studentConnectCodeInput').value.trim();
    const foundUser = Object.values(store.accountsDB.users).find(
      u => u.role === 'student' && (u.shareCode?.toLowerCase() === inputVal.toLowerCase() || u.username === inputVal.toLowerCase())
    );

    if (!foundUser) {
      onToast('دانش‌آموزی با این کد اتصال یا نام کاربری یافت نشد.', 'error');
      return;
    }
    if (!Array.isArray(user.linkedStudents)) user.linkedStudents = [];
    if (!user.linkedStudents.includes(foundUser.username)) {
      user.linkedStudents.push(foundUser.username);
      store.accountsDB.users[user.username] = user;
      await store.saveAndSync(onToast);
    }
    selectedCounselorStudentUsername = foundUser.username;
    document.getElementById('studentConnectCodeInput').value = '';
    renderCounselorDashboard();
    onToast(`دانش‌آموز «${foundUser.fullName}» به لیست شما اضافه شد ✓`, 'success');
  });

  document.getElementById('counselorStudentsList').addEventListener('click', async e => {
    const remUsername = e.target.closest('[data-remove-stu]')?.dataset.removeStu;
    if (!remUsername || !store.currentUser) return;
    store.currentUser.linkedStudents = (store.currentUser.linkedStudents || []).filter(u => u !== remUsername);
    store.accountsDB.users[store.currentUser.username] = store.currentUser;
    await store.saveAndSync(onToast);
    renderCounselorDashboard();
  });
}
