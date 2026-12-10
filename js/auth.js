import {
  store, SESSION_KEY, LEGACY_KEYS,
  createDefaultStudentPlannerData, mergeDailyLogs, mergeById,
  normalizeUsername, createPasswordCredentials, verifyUserPassword
} from './storage.js';
import {
  formatJalaliFull, formatMinutesReadable, formatJalaliShort,
  toPersianDigits, escapeHtml, getTodayISO, dateObjToISO, isoToDateObj
} from './jalali.js';

let selectedCounselorStudentUsername = null;

export function saveSession(user) {
  if (!user || !user.username) return;
  const sessionObj = {
    username: user.username,
    role: user.role || 'student',
    loggedInAt: Date.now(),
    sessionId: `ses-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  };
  localStorage.setItem(SESSION_KEY, JSON.stringify(sessionObj));
}

export function getSavedSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    if (raw.startsWith('{')) {
      const parsed = JSON.parse(raw);
      return parsed && parsed.username ? parsed : null;
    }
    return { username: raw, loggedInAt: Date.now(), sessionId: 'legacy' };
  } catch (e) {
    return null;
  }
}

export function generateShareCode() {
  const num = Math.floor(100000 + Math.random() * 900000);
  return `STU-${num}`;
}

export function showMainView(viewName) {
  ['landing', 'auth', 'admin', 'counselor', 'student'].forEach(v => {
    const el = document.getElementById(`view-${v}`);
    if (el) el.classList.toggle('hidden', v !== viewName);
  });
}

export function openAuthScreen(tab = 'login') {
  showMainView('auth');
  const loginForm = document.getElementById('loginForm');
  const regForm = document.getElementById('registerForm');
  const tabLogin = document.getElementById('authTabLoginBtn');
  const tabReg = document.getElementById('authTabRegisterBtn');

  if (tab === 'register') {
    loginForm.classList.add('hidden');
    regForm.classList.remove('hidden');
    tabReg.className = 'py-2 rounded-xl text-xs font-extrabold bg-emerald-500 text-slate-950 cursor-pointer';
    tabLogin.className = 'py-2 rounded-xl text-xs font-bold text-slate-500 dark:text-slate-300 cursor-pointer';
  } else {
    regForm.classList.add('hidden');
    loginForm.classList.remove('hidden');
    tabLogin.className = 'py-2 rounded-xl text-xs font-extrabold bg-indigo-600 text-white cursor-pointer';
    tabReg.className = 'py-2 rounded-xl text-xs font-bold text-slate-500 dark:text-slate-300 cursor-pointer';
  }
}

export function migrateLegacyIntoStudent(user, onToast) {
  if (!user || user.role !== 'student') return;
  const pd = user.plannerData || createDefaultStudentPlannerData(store.accountsDB.systemConfig?.defaultStudyGoalMinutes || 180);
  let migrated = false;

  LEGACY_KEYS.forEach(k => {
    try {
      const raw = localStorage.getItem(k);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.dailyLogs) {
        pd.dailyLogs = mergeDailyLogs(pd.dailyLogs, parsed.dailyLogs);
        migrated = true;
      }
      if (Array.isArray(parsed?.ideas)) {
        pd.ideas = mergeById(pd.ideas, parsed.ideas);
        migrated = true;
      }
      if (Array.isArray(parsed?.countdowns)) {
        pd.countdowns = mergeById(pd.countdowns, parsed.countdowns);
        migrated = true;
      }
      localStorage.removeItem(k);
    } catch (e) {}
  });

  user.plannerData = pd;
  if (migrated) {
    store.accountsDB.users[user.username] = user;
    store.saveAccountsLocal();
    if (onToast) onToast('داده‌های محلی قبلی به حساب شما منتقل شد ✓', 'success');
  }
}

export function openAccountModal(onToast) {
  const user = store.currentUser;
  if (!user) return;

  const modal = document.getElementById('accountModal');
  if (!modal) return;

  const roleLabels = {
    student: '🎓 دانش‌آموز',
    counselor: '📊 مشاور تحصیلی',
    admin: '🛡️ مدیر کل (ادمین)'
  };

  document.getElementById('accProfileFullNameInput').value = user.fullName || '';
  document.getElementById('accProfileUsernameText').textContent = user.username || '';
  document.getElementById('accProfileRoleBadge').textContent = roleLabels[user.role] || user.role;

  const session = getSavedSession();
  const loginTimeText = session?.loggedInAt
    ? new Date(session.loggedInAt).toLocaleString('fa-IR', { dateStyle: 'short', timeStyle: 'short' })
    : 'نشست فعال فعلی';
  document.getElementById('accSessionInfoText').textContent = `ورود فعال: ${loginTimeText}`;

  const studentSection = document.getElementById('accStudentToolsSection');
  const counselorSection = document.getElementById('accCounselorToolsSection');

  if (user.role === 'student') {
    studentSection.classList.remove('hidden');
    counselorSection.classList.add('hidden');
    if (!user.shareCode) user.shareCode = generateShareCode();
    document.getElementById('studentShareCodeDisplay').textContent = user.shareCode;
  } else if (user.role === 'counselor') {
    studentSection.classList.add('hidden');
    counselorSection.classList.remove('hidden');
    renderAccountCounselorLinks(onToast);
  } else {
    studentSection.classList.add('hidden');
    counselorSection.classList.add('hidden');
  }

  document.getElementById('accCurrentPassInput').value = '';
  document.getElementById('accNewPassInput').value = '';
  document.getElementById('accConfirmPassInput').value = '';

  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

function renderAccountCounselorLinks(onToast) {
  const user = store.currentUser;
  const listEl = document.getElementById('accCounselorLinkedList');
  if (!listEl || !user || user.role !== 'counselor') return;

  const linked = Array.isArray(user.linkedStudents) ? user.linkedStudents : [];
  if (linked.length === 0) {
    listEl.innerHTML = '<p class="text-[11px] text-slate-400">هنوز دانش‌آموزی به حساب شما متصل نشده است.</p>';
    return;
  }

  listEl.innerHTML = linked.map(uname => {
    const stu = store.accountsDB.users[uname];
    const name = stu ? stu.fullName : uname;
    return `
      <div class="flex items-center justify-between gap-2 p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs">
        <span class="font-bold truncate">${escapeHtml(name)} <span class="text-[10px] text-slate-400" dir="ltr">(${escapeHtml(uname)})</span></span>
        <button type="button" data-acc-unlink-stu="${escapeHtml(uname)}" class="px-2 py-0.5 rounded-lg bg-rose-500/15 text-rose-400 hover:bg-rose-500 hover:text-white text-[10px] font-bold cursor-pointer">
          قطع اتصال
        </button>
      </div>
    `;
  }).join('');
}

export function renderCounselorDashboard() {
  const counselor = store.currentUser;
  if (!counselor || counselor.role !== 'counselor') return;

  document.getElementById('counselorNameBadge').textContent = counselor.fullName;
  document.getElementById('counselorHeaderDate').textContent = formatJalaliFull(getTodayISO());

  const listEl = document.getElementById('counselorStudentsList');
  const linked = Array.isArray(counselor.linkedStudents) ? counselor.linkedStudents : [];

  if (linked.length === 0) {
    listEl.innerHTML = '<li class="text-xs text-slate-400 py-4 text-center">هنوز دانش‌آموزی به پنل شما متصل نشده است.</li>';
    document.getElementById('counselorStudentLogView').innerHTML =
      '<p class="text-xs text-slate-400 text-center py-10">کد اتصال دانش‌آموز را در کادر بالا وارد کنید تا لاگ‌های او نمایش داده شود.</p>';
    return;
  }

  if (!selectedCounselorStudentUsername || !linked.includes(selectedCounselorStudentUsername)) {
    selectedCounselorStudentUsername = linked[0];
  }

  listEl.innerHTML = linked.map(uname => {
    const stu = store.accountsDB.users[uname];
    const isSel = uname === selectedCounselorStudentUsername;
    if (!stu) {
      return `<li class="p-3 rounded-2xl bg-slate-100 dark:bg-slate-800 text-xs text-slate-400">${escapeHtml(uname)} (در انتظار همگام‌سازی)</li>`;
    }
    return `
      <li>
        <button type="button" data-select-counselor-stu="${escapeHtml(uname)}"
          class="w-full text-right p-3 rounded-2xl border transition-all cursor-pointer flex items-center justify-between ${
            isSel
              ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300 font-extrabold'
              : 'bg-slate-100/70 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 hover:border-emerald-500/40'
          }">
          <div>
            <p class="text-xs sm:text-sm font-bold">${escapeHtml(stu.fullName)}</p>
            <p class="text-[10px] text-slate-400" dir="ltr">${escapeHtml(stu.shareCode || uname)}</p>
          </div>
          <span class="text-xs">←</span>
        </button>
      </li>
    `;
  }).join('');

  renderSelectedStudentForCounselor(selectedCounselorStudentUsername);
}

function renderSelectedStudentForCounselor(username) {
  const container = document.getElementById('counselorStudentLogView');
  const stu = store.accountsDB.users[username];
  if (!stu || stu.role !== 'student') {
    container.innerHTML = '<p class="text-xs text-slate-400 text-center py-8">اطلاعات این دانش‌آموز در دسترس نیست.</p>';
    return;
  }

  const pd = stu.plannerData || createDefaultStudentPlannerData();
  const todayISO = getTodayISO();
  const todayLog = pd.dailyLogs[todayISO] || {};
  const goalMins = Number(pd.dailyStudyGoalMinutes) || 180;

  let weekStudyMins = 0;
  let weekTests = 0;
  const recentRows = [];

  for (let i = 0; i < 7; i++) {
    const d = isoToDateObj(todayISO);
    d.setDate(d.getDate() - i);
    const iso = dateObjToISO(d);
    const lg = pd.dailyLogs[iso] || {};
    const mins = Number(lg.studyMinutes) || 0;
    const tests = Array.isArray(lg.studySessions)
      ? lg.studySessions.reduce((s, x) => s + (Number(x.testCount) || 0), 0)
      : 0;
    weekStudyMins += mins;
    weekTests += tests;

    const tasksTotal = Array.isArray(lg.tasks) ? lg.tasks.length : 0;
    const tasksDone = Array.isArray(lg.tasks) ? lg.tasks.filter(t => t.completed).length : 0;
    const schText = lg.school === true ? '✅ رفت' : (lg.school === false ? '❌ نرفت' : '—');
    const sleepText = lg.sleepMinutes > 0 ? formatMinutesReadable(lg.sleepMinutes) : '—';

    recentRows.push(`
      <tr class="border-b border-slate-200/30 dark:border-slate-800">
        <td class="py-2 px-2 whitespace-nowrap font-bold">${formatJalaliShort(iso)}</td>
        <td class="py-2 px-2 whitespace-nowrap text-emerald-400 font-bold">${mins > 0 ? formatMinutesReadable(mins) : '—'}</td>
        <td class="py-2 px-2 whitespace-nowrap">${tests > 0 ? toPersianDigits(tests) : '—'}</td>
        <td class="py-2 px-2 whitespace-nowrap">${sleepText}</td>
        <td class="py-2 px-2 whitespace-nowrap">${schText}</td>
        <td class="py-2 px-2 whitespace-nowrap">${tasksTotal > 0 ? `${toPersianDigits(tasksDone)}/${toPersianDigits(tasksTotal)}` : '—'}</td>
      </tr>
    `);
  }

  const todaySessions = Array.isArray(todayLog.studySessions) ? todayLog.studySessions : [];

  container.innerHTML = `
    <div class="space-y-5">
      <div class="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200/60 dark:border-slate-800">
        <div>
          <h3 class="text-base font-black">${escapeHtml(stu.fullName)}</h3>
          <p class="text-[11px] text-slate-400">کد اتصال: <span dir="ltr" class="font-bold">${escapeHtml(stu.shareCode || '')}</span> • هدف مطالعه روزانه: ${toPersianDigits(goalMins)} دقیقه</p>
        </div>
      </div>

      <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div class="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/25">
          <span class="text-[11px] text-slate-400 block">مطالعه امروز</span>
          <strong class="text-sm sm:text-base font-black text-emerald-400">${formatMinutesReadable(todayLog.studyMinutes || 0)}</strong>
        </div>
        <div class="p-3.5 rounded-2xl bg-indigo-500/10 border border-indigo-500/25">
          <span class="text-[11px] text-slate-400 block">مطالعه ۷ روز اخیر</span>
          <strong class="text-sm sm:text-base font-black text-indigo-400">${formatMinutesReadable(weekStudyMins)}</strong>
        </div>
        <div class="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/25">
          <span class="text-[11px] text-slate-400 block">تست ۷ روز اخیر</span>
          <strong class="text-sm sm:text-base font-black text-amber-400">${toPersianDigits(weekTests)} تست</strong>
        </div>
        <div class="p-3.5 rounded-2xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700">
          <span class="text-[11px] text-slate-400 block">خواب دیشب</span>
          <strong class="text-sm sm:text-base font-black">${todayLog.sleepMinutes ? formatMinutesReadable(todayLog.sleepMinutes) : 'ثبت نشده'}</strong>
        </div>
      </div>

      <div class="space-y-2">
        <h4 class="text-xs font-extrabold text-slate-400">📚 ریز پارت‌های درسی امروز</h4>
        ${todaySessions.length === 0
          ? '<p class="text-xs text-slate-400">امروز پارت درسی ثبت نشده است.</p>'
          : `<ul class="space-y-1.5">${todaySessions.map(s => `
              <li class="p-2.5 rounded-xl bg-slate-100/70 dark:bg-slate-800/60 text-xs flex flex-wrap items-center justify-between gap-2">
                <span class="font-bold">${escapeHtml(s.subjectName)} — <span class="text-indigo-400">${escapeHtml(s.studyType || 'مطالعه')}</span> ${s.topic ? `(${escapeHtml(s.topic)})` : ''}</span>
                <span class="font-extrabold text-emerald-400">${toPersianDigits(s.minutes)} دقیقه ${s.testCount ? `• ${toPersianDigits(s.testCount)} تست` : ''}</span>
              </li>
            `).join('')}</ul>`
        }
      </div>

      <div class="space-y-2">
        <h4 class="text-xs font-extrabold text-slate-400">📅 گزارش ۷ روز اخیر</h4>
        <div class="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
          <table class="w-full text-right text-xs">
            <thead class="bg-slate-100 dark:bg-slate-800/80 text-[11px] text-slate-400">
              <tr>
                <th class="py-2 px-2">تاریخ</th>
                <th class="py-2 px-2">مطالعه</th>
                <th class="py-2 px-2">تست</th>
                <th class="py-2 px-2">خواب</th>
                <th class="py-2 px-2">مدرسه</th>
                <th class="py-2 px-2">کارها</th>
              </tr>
            </thead>
            <tbody>${recentRows.join('')}</tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}

export function bindAuthEvents({ onStudentLoginSuccess, onAdminLoginSuccess, onToast }) {
  // ثبت‌نام
  document.getElementById('registerForm').addEventListener('submit', async e => {
    e.preventDefault();
    const fullName = document.getElementById('regFullNameInput').value.trim();
    const username = normalizeUsername(document.getElementById('regUsernameInput').value);
    const password = document.getElementById('regPasswordInput').value;
    const role = document.querySelector('input[name="regRole"]:checked')?.value || 'student';

    if (!fullName || fullName.length < 2) {
      onToast('لطفاً نام و نام خانوادگی معتبر وارد کنید.', 'error');
      return;
    }
    if (!username || username.length < 3) {
      onToast('نام کاربری یا ایمیل باید حداقل ۳ کاراکتر باشد.', 'error');
      return;
    }
    if (!password || password.length < 4) {
      onToast('رمز عبور باید حداقل ۴ کاراکتر باشد.', 'error');
      return;
    }

    const btn = document.getElementById('registerSubmitBtn');
    btn.disabled = true;
    btn.textContent = 'در حال ساخت حساب...';

    try {
      await store.syncWithSupabase(onToast, false);

      if (store.accountsDB.users[username]) {
        onToast('این نام کاربری قبلاً ثبت شده است. وارد حساب شوید.', 'error');
        return;
      }

      const passwordCred = await createPasswordCredentials(password);
      const defaultGoal = Number(store.accountsDB.systemConfig?.defaultStudyGoalMinutes) || 180;
      const newUser = {
        username,
        fullName,
        password: passwordCred,
        role,
        disabled: false,
        shareCode: role === 'student' ? generateShareCode() : '',
        linkedStudents: [],
        plannerData: role === 'student' ? createDefaultStudentPlannerData(defaultGoal) : null,
        updatedAt: Date.now()
      };

      store.accountsDB.users[username] = newUser;
      store.currentUser = newUser;
      saveSession(newUser);
      store.saveAccountsLocal();
      await store.pushSingleUserToSupabase(newUser);

      onToast(`حساب کاربری ${fullName} ساخته شد ✓`, 'success');

      if (role === 'counselor') {
        showMainView('counselor');
        renderCounselorDashboard();
      } else {
        migrateLegacyIntoStudent(newUser, onToast);
        showMainView('student');
        onStudentLoginSuccess();
      }
    } finally {
      btn.disabled = false;
      btn.textContent = 'ساخت حساب کاربری';
    }
  });

  // ورود
  document.getElementById('loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    const username = normalizeUsername(document.getElementById('loginUsernameInput').value);
    const password = document.getElementById('loginPasswordInput').value;

    if (!username || !password) return;

    const btn = document.getElementById('loginSubmitBtn');
    btn.disabled = true;
    btn.textContent = 'در حال بررسی...';

    try {
      await store.syncWithSupabase(onToast, false);

      const user = store.accountsDB.users[username];
      if (!user) {
        onToast('حسابی با این نام کاربری یافت نشد.', 'error');
        return;
      }
      if (user.disabled) {
        onToast('این حساب کاربری توسط مدیر سیستم غیرفعال شده است.', 'error');
        return;
      }

      const validPass = await verifyUserPassword(user, password);
      if (!validPass) {
        onToast('رمز عبور اشتباه است.', 'error');
        return;
      }

      // ارتقای خودکار رمزهای قدیمی به فرمت هش‌شده
      if (!String(user.password || '').startsWith('sha256$')) {
        user.password = await createPasswordCredentials(password);
        await store.pushSingleUserToSupabase(user);
      }

      store.currentUser = user;
      saveSession(user);
      onToast(`خوش آمدی ${user.fullName} 👋`, 'success');

      if (user.role === 'admin') {
        showMainView('admin');
        if (onAdminLoginSuccess) onAdminLoginSuccess();
      } else if (user.role === 'counselor') {
        showMainView('counselor');
        renderCounselorDashboard();
      } else {
        if (!user.plannerData) {
          user.plannerData = createDefaultStudentPlannerData(store.accountsDB.systemConfig?.defaultStudyGoalMinutes || 180);
        }
        migrateLegacyIntoStudent(user, onToast);
        showMainView('student');
        onStudentLoginSuccess();
      }
    } finally {
      btn.disabled = false;
      btn.textContent = 'ورود به حساب';
    }
  });

  // اتصال دانش‌آموز در پنل مشاور
  document.getElementById('addStudentToCounselorForm').addEventListener('submit', async e => {
    e.preventDefault();
    if (!store.currentUser || store.currentUser.role !== 'counselor') return;
    const codeInput = document.getElementById('studentConnectCodeInput').value.trim().toUpperCase();
    if (!codeInput) return;

    await store.syncWithSupabase(onToast, false);

    const foundEntry = Object.values(store.accountsDB.users).find(
      u => u.role === 'student' && (String(u.shareCode || '').toUpperCase() === codeInput || u.username.toUpperCase() === codeInput)
    );

    if (!foundEntry) {
      onToast('دانش‌آموزی با این کد اتصال پیدا نشد.', 'error');
      return;
    }

    if (!Array.isArray(store.currentUser.linkedStudents)) store.currentUser.linkedStudents = [];
    if (!store.currentUser.linkedStudents.includes(foundEntry.username)) {
      store.currentUser.linkedStudents.push(foundEntry.username);
      await store.pushSingleUserToSupabase(store.currentUser);
    }

    selectedCounselorStudentUsername = foundEntry.username;
    document.getElementById('studentConnectCodeInput').value = '';
    renderCounselorDashboard();
    onToast(`دانش‌آموز ${foundEntry.fullName} به لیست شما اضافه شد ✓`, 'success');
  });

  document.getElementById('counselorStudentsList').addEventListener('click', e => {
    const btn = e.target.closest('[data-select-counselor-stu]');
    if (!btn) return;
    selectedCounselorStudentUsername = btn.dataset.selectCounselorStu;
    renderCounselorDashboard();
  });

  document.getElementById('counselorSyncBtn').addEventListener('click', async () => {
    await store.syncWithSupabase(onToast, true);
    renderCounselorDashboard();
    onToast('اطلاعات دانش‌آموزان بروزرسانی شد ✓', 'success');
  });

  // رویدادهای بخش مدیریت حساب کاربری (پروفایل، تغییر رمز، بازتولید کد، قطع اتصال دانش‌آموز)
  document.getElementById('accProfileForm')?.addEventListener('submit', async e => {
    e.preventDefault();
    const user = store.currentUser;
    if (!user) return;
    const newName = document.getElementById('accProfileFullNameInput').value.trim();
    if (!newName || newName.length < 2) {
      onToast('نام نمایشی باید حداقل ۲ کاراکتر باشد.', 'error');
      return;
    }
    user.fullName = newName;
    store.accountsDB.users[user.username] = user;
    await store.pushSingleUserToSupabase(user);

    if (user.role === 'student') {
      const titleEl = document.getElementById('studentWelcomeTitle');
      if (titleEl) titleEl.textContent = `پلنر ${user.fullName}`;
    } else if (user.role === 'counselor') {
      const badgeEl = document.getElementById('counselorNameBadge');
      if (badgeEl) badgeEl.textContent = user.fullName;
    } else if (user.role === 'admin') {
      const badgeEl = document.getElementById('adminNameBadge');
      if (badgeEl) badgeEl.textContent = user.fullName;
    }

    onToast('نام پروفایل با موفقیت به‌روز شد ✓', 'success');
  });

  document.getElementById('accPasswordForm')?.addEventListener('submit', async e => {
    e.preventDefault();
    const user = store.currentUser;
    if (!user) return;

    const currentPass = document.getElementById('accCurrentPassInput').value;
    const newPass = document.getElementById('accNewPassInput').value;
    const confirmPass = document.getElementById('accConfirmPassInput').value;

    if (!currentPass || !newPass) {
      onToast('رمز عبور فعلی و جدید را وارد کنید.', 'error');
      return;
    }
    if (newPass.length < 4) {
      onToast('رمز عبور جدید باید حداقل ۴ کاراکتر باشد.', 'error');
      return;
    }
    if (newPass !== confirmPass) {
      onToast('تکرار رمز عبور جدید مطابقت ندارد.', 'error');
      return;
    }

    const ok = await verifyUserPassword(user, currentPass);
    if (!ok) {
      onToast('رمز عبور فعلی اشتباه است.', 'error');
      return;
    }

    user.password = await createPasswordCredentials(newPass);
    store.accountsDB.users[user.username] = user;
    await store.pushSingleUserToSupabase(user);

    document.getElementById('accCurrentPassInput').value = '';
    document.getElementById('accNewPassInput').value = '';
    document.getElementById('accConfirmPassInput').value = '';
    onToast('رمز عبور حساب شما با موفقیت تغییر کرد ✓', 'success');
  });

  document.getElementById('regenerateStudentCodeBtn')?.addEventListener('click', async () => {
    const user = store.currentUser;
    if (!user || user.role !== 'student') return;
    user.shareCode = generateShareCode();
    document.getElementById('studentShareCodeDisplay').textContent = user.shareCode;
    store.accountsDB.users[user.username] = user;
    await store.pushSingleUserToSupabase(user);
    onToast(`کد اتصال جدید ساخته شد: ${user.shareCode}`, 'success');
  });

  document.getElementById('accCounselorLinkedList')?.addEventListener('click', async e => {
    const targetUsername = e.target.closest('[data-acc-unlink-stu]')?.dataset.accUnlinkStu;
    if (!targetUsername || !store.currentUser || store.currentUser.role !== 'counselor') return;
    store.currentUser.linkedStudents = (store.currentUser.linkedStudents || []).filter(u => u !== targetUsername);
    await store.pushSingleUserToSupabase(store.currentUser);
    renderAccountCounselorLinks(onToast);
    renderCounselorDashboard();
    onToast('اتصال دانش‌آموز قطع شد.', 'info');
  });
}
