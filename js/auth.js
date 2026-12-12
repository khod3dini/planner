import {
  store, SESSION_KEY, SESSIONS_LOG_KEY, LEGACY_KEYS,
  GRADE_TRACKS, getSubjectsForTrack, getTrackLabel, getActiveItems,
  createDefaultStudentPlannerData, mergeDailyLogs, mergeById,
  validateUsernameOrEmail, createPasswordCredentials, verifyUserPassword
} from './storage.js';
import {
  formatJalaliFull, formatMinutesReadable, formatJalaliShort, formatTime24, formatDateTime24,
  toPersianDigits, escapeHtml, getTodayISO, dateObjToISO, isoToDateObj
} from './jalali.js';

let selectedCounselorStudentUsername = null;
let counselorEditingPlanId = null;

function detectDeviceLabel() {
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua)) return '📱 iOS / iPhone';
  if (/Android/i.test(ua)) return '📱 Android';
  if (/Windows/i.test(ua)) return '💻 Windows PC';
  if (/Mac/i.test(ua)) return '💻 Mac';
  return '🌐 مرورگر وب';
}

export function getSessionsHistory(username) {
  try {
    const raw = localStorage.getItem(SESSIONS_LOG_KEY);
    const all = raw ? JSON.parse(raw) : {};
    return Array.isArray(all[username]) ? all[username] : [];
  } catch (e) {
    return [];
  }
}

export function setSessionsHistory(username, list) {
  try {
    const raw = localStorage.getItem(SESSIONS_LOG_KEY);
    const all = raw ? JSON.parse(raw) : {};
    all[username] = list;
    localStorage.setItem(SESSIONS_LOG_KEY, JSON.stringify(all));
  } catch (e) {}
}

export function saveSession(user) {
  if (!user || !user.username) return;
  const statusVal = user.status || (user.disabled ? 'disabled' : 'active');
  const sessionObj = {
    username: user.username,
    role: user.role || 'student',
    status: statusVal,
    loggedInAt: Date.now(),
    device: detectDeviceLabel(),
    sessionId: `ses-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
  };
  localStorage.setItem(SESSION_KEY, JSON.stringify(sessionObj));

  const history = getSessionsHistory(user.username).filter(s => s.sessionId !== sessionObj.sessionId);
  history.unshift(sessionObj);
  if (history.length > 8) history.length = 8;
  setSessionsHistory(user.username, history);
}

export function getSavedSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    if (raw.startsWith('{')) {
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.username) return null;
      return {
        username: parsed.username,
        role: parsed.role || 'student',
        status: parsed.status || 'active',
        loggedInAt: Number(parsed.loggedInAt) || Date.now(),
        device: parsed.device || detectDeviceLabel(),
        sessionId: parsed.sessionId || 'ses-current'
      };
    }
    return {
      username: raw,
      role: 'student',
      status: 'active',
      loggedInAt: Date.now(),
      device: detectDeviceLabel(),
      sessionId: 'ses-legacy'
    };
  } catch (e) {
    return null;
  }
}

export function generateShareCode() {
  const num = Math.floor(100000 + Math.random() * 900000);
  return `STU-${num}`;
}

export function populateGradeTrackSelect(selectEl, selectedVal = '12_math') {
  if (!selectEl) return;
  selectEl.innerHTML = '';
  Object.values(GRADE_TRACKS).forEach(tr => {
    const opt = document.createElement('option');
    opt.value = tr.id;
    opt.textContent = tr.label;
    if (tr.id === selectedVal) opt.selected = true;
    selectEl.appendChild(opt);
  });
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
  const track = user.gradeTrack || '12_math';
  const pd = user.plannerData || createDefaultStudentPlannerData(store.accountsDB.systemConfig?.defaultStudyGoalMinutes || 180, track);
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

export function renderAccountSessionsList(user) {
  const container = document.getElementById('accSessionsListContainer');
  if (!container || !user) return;
  const currentSes = getSavedSession();
  const history = getSessionsHistory(user.username);

  if (history.length === 0) {
    container.innerHTML = '<p class="text-[11px] text-slate-400">نشست ثبت‌شده‌ای وجود ندارد.</p>';
    return;
  }

  container.innerHTML = history.map(ses => {
    const isCurrent = currentSes && ses.sessionId === currentSes.sessionId;
    const timeStr = formatDateTime24(ses.loggedInAt);
    return `
      <div class="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200/70 dark:border-slate-700/70 text-xs">
        <div class="min-w-0">
          <div class="flex items-center gap-1.5">
            <span class="font-bold truncate">${escapeHtml(ses.device || 'مرورگر')}</span>
            ${isCurrent
              ? '<span class="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 text-[10px] font-extrabold">نشست فعلی</span>'
              : '<span class="px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-400 text-[10px] font-bold">قبلی</span>'}
          </div>
          <p class="text-[10px] text-slate-400 mt-0.5" dir="ltr">${escapeHtml(ses.sessionId)} • ${timeStr}</p>
        </div>
        ${!isCurrent ? `
          <button type="button" data-revoke-session="${escapeHtml(ses.sessionId)}"
            class="px-2.5 py-1 rounded-lg bg-rose-500/15 text-rose-400 hover:bg-rose-500 hover:text-white text-[10px] font-bold cursor-pointer shrink-0">
            حذف نشست
          </button>
        ` : ''}
      </div>
    `;
  }).join('');
}

export function openAccountModal() {
  const user = store.currentUser;
  if (!user) return;

  const modal = document.getElementById('accountModal');
  if (!modal) return;

  const roleLabels = {
    student: '🎓 دانش‌آموز',
    counselor: '📊 مشاور تحصیلی',
    admin: '🛡️ مدیر کل (ادمین)'
  };

  const statusVal = user.status || (user.disabled ? 'disabled' : 'active');
  document.getElementById('accProfileFullNameInput').value = user.fullName || '';
  document.getElementById('accProfileUsernameText').textContent = user.username || '';
  document.getElementById('accProfileRoleBadge').textContent = roleLabels[user.role] || user.role;

  const statusBadge = document.getElementById('accProfileStatusBadge');
  if (statusBadge) {
    statusBadge.textContent = statusVal === 'active' ? '● فعال' : '● غیرفعال';
    statusBadge.className = statusVal === 'active'
      ? 'text-[11px] font-extrabold px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
      : 'text-[11px] font-extrabold px-2.5 py-1 rounded-full bg-rose-500/15 text-rose-400 border border-rose-500/30';
  }

  const session = getSavedSession();
  const loginTimeText = session?.loggedInAt ? formatDateTime24(session.loggedInAt) : 'نشست فعال';
  document.getElementById('accSessionInfoText').textContent = `شناسه نشست: ${session?.sessionId || '—'} • ورود (۲۴ ساعته): ${loginTimeText}`;

  const studentSection = document.getElementById('accStudentToolsSection');
  const counselorSection = document.getElementById('accCounselorToolsSection');

  if (user.role === 'student') {
    studentSection.classList.remove('hidden');
    counselorSection.classList.add('hidden');
    if (!user.shareCode) user.shareCode = generateShareCode();
    document.getElementById('studentShareCodeDisplay').textContent = user.shareCode;

    const currentTrack = user.gradeTrack || user.plannerData?.gradeTrack || '12_math';
    populateGradeTrackSelect(document.getElementById('accStudentGradeTrackSelect'), currentTrack);
  } else if (user.role === 'counselor') {
    studentSection.classList.add('hidden');
    counselorSection.classList.remove('hidden');
    renderAccountCounselorLinks();
  } else {
    studentSection.classList.add('hidden');
    counselorSection.classList.add('hidden');
  }

  renderAccountSessionsList(user);

  document.getElementById('accCurrentPassInput').value = '';
  document.getElementById('accNewPassInput').value = '';
  document.getElementById('accConfirmPassInput').value = '';

  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

function renderAccountCounselorLinks() {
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

export function getGlobalNotificationsForUser(user) {
  if (!user) return [];
  const broadcasts = getActiveItems(store.accountsDB.systemConfig?.broadcasts || []);
  const dismissed = new Set(user.plannerData?.dismissedBroadcastIds || user.dismissedBroadcastIds || []);
  return broadcasts
    .filter(bc => !dismissed.has(bc.id))
    .filter(bc => bc.targetRole === 'all' || bc.targetRole === user.role)
    .map(bc => ({
      id: bc.id,
      isBroadcast: true,
      title: `📢 ${bc.text}`,
      time: bc.createdAt ? formatTime24(bc.createdAt) : '',
      jalaliDate: bc.createdAt ? formatJalaliShort(dateObjToISO(new Date(bc.createdAt))) : 'اعلان مدیریت',
      read: false
    }));
}

function recalcStudentDayStudySummary(dayEntry) {
  const activePlan = getActiveItems(dayEntry.studyPlan);
  const completedPlanMins = activePlan
    .filter(p => p.status === 'completed')
    .reduce((acc, p) => acc + (Number(p.actualMinutes) || 0), 0);
  const activeLegacy = getActiveItems(dayEntry.studySessions);
  const legacyMins = activeLegacy.reduce((acc, s) => acc + (Number(s.minutes) || 0), 0);
  dayEntry.studyMinutes = completedPlanMins + legacyMins;
}

export function renderCounselorDashboard() {
  const counselor = store.currentUser;
  if (!counselor || counselor.role !== 'counselor') return;

  document.getElementById('counselorNameBadge').textContent = counselor.fullName;
  document.getElementById('counselorHeaderDate').textContent = formatJalaliFull(getTodayISO());

  const cBadge = document.getElementById('counselorNotifBadgeCount');
  const cBroadcasts = getGlobalNotificationsForUser(counselor);
  if (cBadge) {
    if (cBroadcasts.length > 0) {
      cBadge.classList.remove('hidden');
      cBadge.textContent = toPersianDigits(cBroadcasts.length);
    } else {
      cBadge.classList.add('hidden');
    }
  }

  const listEl = document.getElementById('counselorStudentsList');
  const linked = Array.isArray(counselor.linkedStudents) ? counselor.linkedStudents : [];

  if (linked.length === 0) {
    listEl.innerHTML = '<li class="text-xs text-slate-400 py-4 text-center">هنوز دانش‌آموزی به پنل شما متصل نشده است.</li>';
    document.getElementById('counselorStudentLogView').innerHTML =
      '<p class="text-xs text-slate-400 text-center py-10">کد اتصال دانش‌آموز را در کادر بالا وارد کنید تا گزارش درسی و خواب او نمایش داده شود.</p>';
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
    const trackLabel = getTrackLabel(stu.gradeTrack || stu.plannerData?.gradeTrack || '12_math');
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
            <p class="text-[10px] text-slate-400">${escapeHtml(trackLabel)} • <span dir="ltr">${escapeHtml(stu.shareCode || uname)}</span></p>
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

  if (!stu.plannerData) {
    stu.plannerData = createDefaultStudentPlannerData(180, stu.gradeTrack || '12_math');
  }
  const pd = stu.plannerData;
  const trackId = stu.gradeTrack || pd.gradeTrack || '12_math';
  const trackLabel = getTrackLabel(trackId);
  const subjects = getSubjectsForTrack(trackId);

  const todayISO = getTodayISO();
  if (!pd.dailyLogs[todayISO]) {
    pd.dailyLogs[todayISO] = {
      school: null, sleepTime: '', wakeTime: '', sleepMinutes: 0,
      studyMinutes: 0, studySessions: [], studyPlan: [], tasks: [], scheduleBlocks: []
    };
  }
  const todayLog = pd.dailyLogs[todayISO];
  if (!Array.isArray(todayLog.studyPlan)) todayLog.studyPlan = [];
  if (!Array.isArray(todayLog.tasks)) todayLog.tasks = [];

  const goalMins = Number(todayLog.studyGoalMinutes || pd.dailyStudyGoalMinutes) || 180;

  let weekStudyMins = 0;
  let weekTests = 0;
  let weekSleepMins = 0;
  let weekSleepDays = 0;
  const sleepRows = [];

  for (let i = 0; i < 7; i++) {
    const d = isoToDateObj(todayISO);
    d.setDate(d.getDate() - i);
    const iso = dateObjToISO(d);
    const lg = pd.dailyLogs[iso] || {};
    const mins = Number(lg.studyMinutes) || 0;
    const activePlan = getActiveItems(lg.studyPlan).filter(p => p.status === 'completed');
    const activeSes = getActiveItems(lg.studySessions);
    const tests = activePlan.reduce((s, x) => s + (Number(x.testCount) || 0), 0) +
                  activeSes.reduce((s, x) => s + (Number(x.testCount) || 0), 0);
    weekStudyMins += mins;
    weekTests += tests;

    if (lg.sleepMinutes > 0) {
      weekSleepMins += Number(lg.sleepMinutes);
      weekSleepDays++;
    }

    const sleepTimesStr = (lg.sleepTime || lg.wakeTime)
      ? `<span dir="ltr">${toPersianDigits(lg.sleepTime || '—')} تا ${toPersianDigits(lg.wakeTime || '—')}</span>`
      : 'ثبت نشده';
    const sleepDurStr = lg.sleepMinutes > 0 ? formatMinutesReadable(lg.sleepMinutes) : '—';

    sleepRows.push(`
      <tr class="border-b border-slate-200/30 dark:border-slate-800">
        <td class="py-2 px-2.5 whitespace-nowrap font-bold">${formatJalaliShort(iso)}</td>
        <td class="py-2 px-2.5 whitespace-nowrap">${sleepTimesStr}</td>
        <td class="py-2 px-2.5 whitespace-nowrap text-indigo-300 font-bold">${sleepDurStr}</td>
      </tr>
    `);
  }

  const avgSleep = weekSleepDays > 0 ? formatMinutesReadable(weekSleepMins / weekSleepDays) : '—';
  const todayPlanItems = getActiveItems(todayLog.studyPlan);
  const editingItem = counselorEditingPlanId ? todayPlanItems.find(p => p.id === counselorEditingPlanId) : null;

  container.innerHTML = `
    <div class="space-y-6">
      <div class="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200/60 dark:border-slate-800">
        <div>
          <h3 class="text-base font-black">${escapeHtml(stu.fullName)} <span class="text-xs font-bold text-indigo-400">(${escapeHtml(trackLabel)})</span></h3>
          <p class="text-[11px] text-slate-400">گزارش درسی و خواب • هدف مطالعه امروز: ${toPersianDigits(goalMins)} دقیقه</p>
        </div>
      </div>

      <!-- کارت‌های خلاصه فقط گزارش درسی و خواب -->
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
        <div class="p-3.5 rounded-2xl bg-sky-500/10 border border-sky-500/25">
          <span class="text-[11px] text-slate-400 block">میانگین خواب ۷ روز</span>
          <strong class="text-sm sm:text-base font-black text-sky-300">${avgSleep}</strong>
        </div>
      </div>

      <!-- مدیریت برنامه درسی دانش‌آموز توسط مشاور (افزودن، ویرایش، حذف) -->
      <div class="p-4 rounded-2xl bg-slate-100/80 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-3.5">
        <div class="flex items-center justify-between">
          <h4 class="text-xs sm:text-sm font-extrabold text-emerald-400">
            ${editingItem ? '✏️ ویرایش آیتم برنامه درسی دانش‌آموز' : '📚 افزودن / مدیریت برنامه درسی امروز دانش‌آموز'}
          </h4>
          ${editingItem ? `<button type="button" id="counselorCancelEditPlanBtn" class="text-xs text-rose-400 hover:underline cursor-pointer">انصراف از ویرایش</button>` : ''}
        </div>

        <form id="counselorStudyPlanForm" class="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <select id="counselorPlanSubjectSelect" class="sm:col-span-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-bold">
            ${subjects.map(s => `<option value="${s.id}" ${editingItem?.subjectId === s.id ? 'selected' : ''}>${s.icon} ${s.name}</option>`).join('')}
          </select>

          <select id="counselorPlanTypeSelect" class="sm:col-span-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2.5 py-2 text-xs font-bold">
            <option value="مطالعه" ${(editingItem?.studyType || 'مطالعه') === 'مطالعه' ? 'selected' : ''}>📖 مطالعه</option>
            <option value="تست/تمرین" ${editingItem?.studyType === 'تست/تمرین' ? 'selected' : ''}>✍️ تست/تمرین</option>
            <option value="مرور" ${editingItem?.studyType === 'مرور' ? 'selected' : ''}>🔁 مرور</option>
            <option value="آزمون" ${editingItem?.studyType === 'آزمون' ? 'selected' : ''}>📝 آزمون</option>
          </select>

          <input type="number" id="counselorPlanMinutesInput" min="5" max="600" required
            value="${editingItem ? (editingItem.plannedMinutes || 45) : 45}" placeholder="دقیقه"
            class="sm:col-span-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2.5 py-2 text-xs text-center" />

          <button type="submit" class="sm:col-span-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold cursor-pointer">
            ${editingItem ? '✓ ذخیره تغییرات' : '+ افزودن درس'}
          </button>

          <input type="text" id="counselorPlanTopicInput" value="${editingItem ? escapeHtml(editingItem.topic || '') : ''}"
            placeholder="مبحث یا توضیح پیشنهادی مشاور..."
            class="sm:col-span-12 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs" />
        </form>

        <ul id="counselorPlanItemsList" class="space-y-2">
          ${todayPlanItems.length === 0
            ? '<p class="text-xs text-slate-400 text-center py-3">برنامه درسی امروز این دانش‌آموز خالی است.</p>'
            : todayPlanItems.map(item => {
                const statusTxt = item.status === 'completed'
                  ? `<span class="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 font-bold">خوانده‌شده: ${formatMinutesReadable(item.actualMinutes || 0)}${item.testCount ? ` • ${toPersianDigits(item.testCount)} تست` : ''}</span>`
                  : (item.status === 'skipped'
                    ? '<span class="text-[10px] px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-400 font-bold">نخوانده</span>'
                    : '<span class="text-[10px] px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 font-bold">در برنامه</span>');
                return `
                  <li class="p-3 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200/70 dark:border-slate-700/70 flex items-center justify-between gap-2 text-xs">
                    <div class="min-w-0 flex-1 space-y-0.5">
                      <div class="flex flex-wrap items-center gap-2">
                        <span class="font-extrabold">${escapeHtml(item.subjectName)}</span>
                        <span class="text-[10px] text-slate-400">(${escapeHtml(item.studyType || 'مطالعه')} • ${formatMinutesReadable(item.plannedMinutes || 0)})</span>
                        ${statusTxt}
                      </div>
                      ${item.topic ? `<p class="text-[11px] text-slate-400 truncate">${escapeHtml(item.topic)}</p>` : ''}
                    </div>
                    <div class="flex items-center gap-1.5 shrink-0">
                      <button type="button" data-counselor-edit-plan="${escapeHtml(item.id)}"
                        class="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-300 hover:bg-amber-500 hover:text-slate-950 text-[11px] font-bold cursor-pointer">
                        ویرایش
                      </button>
                      <button type="button" data-counselor-del-plan="${escapeHtml(item.id)}"
                        class="px-2.5 py-1 rounded-lg bg-rose-500/15 text-rose-400 hover:bg-rose-500 hover:text-white text-[11px] font-bold cursor-pointer">
                        حذف
                      </button>
                    </div>
                  </li>
                `;
              }).join('')
          }
        </ul>
      </div>

      <!-- گزارش خواب ۷ روز اخیر دانش‌آموز -->
      <div class="space-y-2">
        <h4 class="text-xs font-extrabold text-slate-400">🌙 گزارش خواب ۷ روز اخیر (۲۴ ساعته)</h4>
        <div class="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
          <table class="w-full text-right text-xs">
            <thead class="bg-slate-100 dark:bg-slate-800/80 text-[11px] text-slate-400">
              <tr>
                <th class="py-2 px-2.5">تاریخ</th>
                <th class="py-2 px-2.5">بازه خواب و بیداری</th>
                <th class="py-2 px-2.5">مدت خواب</th>
              </tr>
            </thead>
            <tbody>${sleepRows.join('')}</tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  // اتصال رویدادهای فرم افزودن/ویرایش برنامه درسی توسط مشاور
  document.getElementById('counselorCancelEditPlanBtn')?.addEventListener('click', () => {
    counselorEditingPlanId = null;
    renderSelectedStudentForCounselor(username);
  });

  document.getElementById('counselorStudyPlanForm')?.addEventListener('submit', async e => {
    e.preventDefault();
    const subId = document.getElementById('counselorPlanSubjectSelect').value;
    const sub = subjects.find(s => s.id === subId) || subjects[0];
    const studyType = document.getElementById('counselorPlanTypeSelect').value || 'مطالعه';
    const plannedMinutes = Number(document.getElementById('counselorPlanMinutesInput').value) || 45;
    const topic = document.getElementById('counselorPlanTopicInput').value.trim();
    const now = Date.now();

    if (counselorEditingPlanId) {
      const target = todayLog.studyPlan.find(p => p.id === counselorEditingPlanId);
      if (target) {
        target.subjectId = sub.id;
        target.subjectName = sub.name;
        target.studyType = studyType;
        target.plannedMinutes = plannedMinutes;
        target.topic = topic;
        target.updatedAt = now;

        const linkedTask = todayLog.tasks.find(t => t.id === target.linkedTaskId);
        if (linkedTask) {
          linkedTask.subjectId = sub.id;
          linkedTask.subjectName = sub.name;
          linkedTask.title = `${sub.name} (${studyType})${topic ? ` — ${topic}` : ''}`;
          linkedTask.estMinutes = plannedMinutes;
          linkedTask.priority = 4;
          linkedTask.updatedAt = now;
        }
      }
      counselorEditingPlanId = null;
    } else {
      const planId = `sp-${now}-${Math.random().toString(36).slice(2, 5)}`;
      const taskId = `tk-${now}-${Math.random().toString(36).slice(2, 5)}`;

      todayLog.studyPlan.unshift({
        id: planId,
        linkedTaskId: taskId,
        subjectId: sub.id,
        subjectName: sub.name,
        studyType,
        plannedMinutes,
        actualMinutes: 0,
        testCount: 0,
        topic,
        status: 'pending',
        updatedAt: now
      });

      todayLog.tasks.unshift({
        id: taskId,
        linkedStudyPlanId: planId,
        subjectId: sub.id,
        subjectName: sub.name,
        title: `${sub.name} (${studyType})${topic ? ` — ${topic}` : ''}`,
        category: 'study',
        priority: 4,
        estMinutes: plannedMinutes,
        status: 'pending',
        completed: false,
        updatedAt: now
      });
    }

    recalcStudentDayStudySummary(todayLog);
    stu.updatedAt = now;
    pd.lastUpdated = now;
    store.accountsDB.users[stu.username] = stu;
    await store.pushSingleUserToSupabase(stu);
    renderSelectedStudentForCounselor(username);
    if (window.__plannerOnToast) window.__plannerOnToast('برنامه درسی دانش‌آموز ذخیره و همگام شد ✓', 'success');
  });

  document.getElementById('counselorPlanItemsList')?.addEventListener('click', async e => {
    const editId = e.target.closest('[data-counselor-edit-plan]')?.dataset.counselorEditPlan;
    const delId = e.target.closest('[data-counselor-del-plan]')?.dataset.counselorDelPlan;
    const now = Date.now();

    if (editId) {
      counselorEditingPlanId = editId;
      renderSelectedStudentForCounselor(username);
      return;
    }

    if (delId) {
      const target = todayLog.studyPlan.find(p => p.id === delId);
      if (target) {
        target.deleted = true;
        target.deletedAt = now;
        target.updatedAt = now;
        if (target.linkedTaskId) {
          const linkedTask = todayLog.tasks.find(t => t.id === target.linkedTaskId);
          if (linkedTask) {
            linkedTask.deleted = true;
            linkedTask.deletedAt = now;
            linkedTask.updatedAt = now;
          }
        }
      }
      if (counselorEditingPlanId === delId) counselorEditingPlanId = null;
      recalcStudentDayStudySummary(todayLog);
      stu.updatedAt = now;
      pd.lastUpdated = now;
      store.accountsDB.users[stu.username] = stu;
      await store.pushSingleUserToSupabase(stu);
      renderSelectedStudentForCounselor(username);
      if (window.__plannerOnToast) window.__plannerOnToast('آیتم برنامه درسی دانش‌آموز حذف شد.', 'info');
    }
  });
}

export function bindAuthEvents({ onStudentLoginSuccess, onAdminLoginSuccess, onStudentTrackChanged, onToast }) {
  window.__plannerOnToast = onToast;
  populateGradeTrackSelect(document.getElementById('regGradeTrackSelect'), '12_math');

  document.querySelectorAll('input[name="regRole"]').forEach(radio => {
    radio.addEventListener('change', () => {
      const isStudent = document.querySelector('input[name="regRole"]:checked')?.value === 'student';
      document.getElementById('regGradeTrackBox')?.classList.toggle('hidden', !isStudent);
    });
  });

  document.getElementById('registerForm').addEventListener('submit', async e => {
    e.preventDefault();
    const fullName = document.getElementById('regFullNameInput').value.trim();
    const userCheck = validateUsernameOrEmail(document.getElementById('regUsernameInput').value);
    const password = document.getElementById('regPasswordInput').value;
    const role = document.querySelector('input[name="regRole"]:checked')?.value || 'student';
    const gradeTrack = document.getElementById('regGradeTrackSelect')?.value || '12_math';

    if (!fullName || fullName.length < 2) {
      onToast('لطفاً نام و نام خانوادگی معتبر وارد کنید.', 'error');
      return;
    }
    if (!userCheck.valid) {
      onToast(userCheck.error, 'error');
      return;
    }
    if (!password || password.length < 4) {
      onToast('رمز عبور باید حداقل ۴ کاراکتر باشد.', 'error');
      return;
    }

    const username = userCheck.value;
    const btn = document.getElementById('registerSubmitBtn');
    btn.disabled = true;
    btn.textContent = 'در حال ساخت حساب...';

    try {
      await store.syncWithSupabase(onToast, false);

      if (store.accountsDB.users[username]) {
        onToast('این نام کاربری قبلاً ثبت شده است. وارد حساب شوید.', 'error');
        return;
      }

      const { passwordHash, passwordSalt } = await createPasswordCredentials(password);
      const defaultGoal = Number(store.accountsDB.systemConfig?.defaultStudyGoalMinutes) || 180;
      const newUser = {
        username,
        fullName,
        password: '',
        passwordHash,
        passwordSalt,
        role,
        status: 'active',
        disabled: false,
        gradeTrack: role === 'student' ? gradeTrack : '12_math',
        shareCode: role === 'student' ? generateShareCode() : '',
        linkedStudents: [],
        plannerData: role === 'student' ? createDefaultStudentPlannerData(defaultGoal, gradeTrack) : null,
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

  document.getElementById('loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    const userCheck = validateUsernameOrEmail(document.getElementById('loginUsernameInput').value);
    const password = document.getElementById('loginPasswordInput').value;

    if (!userCheck.valid) {
      onToast(userCheck.error, 'error');
      return;
    }
    if (!password) return;

    const username = userCheck.value;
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
      if (user.status === 'disabled' || user.disabled) {
        onToast('این حساب کاربری توسط مدیر سیستم غیرفعال شده است.', 'error');
        return;
      }

      const validPass = await verifyUserPassword(user, password);
      if (!validPass) {
        onToast('رمز عبور اشتباه است.', 'error');
        return;
      }

      if (!user.passwordHash || !user.passwordSalt) {
        const creds = await createPasswordCredentials(password);
        user.passwordHash = creds.passwordHash;
        user.passwordSalt = creds.passwordSalt;
        user.password = '';
        await store.pushSingleUserToSupabase(user);
      }

      user.status = 'active';
      user.disabled = false;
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
          user.plannerData = createDefaultStudentPlannerData(
            store.accountsDB.systemConfig?.defaultStudyGoalMinutes || 180,
            user.gradeTrack || '12_math'
          );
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
    counselorEditingPlanId = null;
    selectedCounselorStudentUsername = btn.dataset.selectCounselorStu;
    renderCounselorDashboard();
  });

  document.getElementById('counselorSyncBtn').addEventListener('click', async () => {
    await store.syncWithSupabase(onToast, true);
    renderCounselorDashboard();
    onToast('گزارش‌های دانش‌آموزان بروزرسانی شد ✓', 'success');
  });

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

    onToast('نام پروفایل به‌روز شد ✓', 'success');
  });

  document.getElementById('accSaveGradeTrackBtn')?.addEventListener('click', async () => {
    const user = store.currentUser;
    if (!user || user.role !== 'student') return;
    const newTrack = document.getElementById('accStudentGradeTrackSelect')?.value;
    if (!newTrack || !GRADE_TRACKS[newTrack]) return;

    user.gradeTrack = newTrack;
    if (user.plannerData) {
      user.plannerData.gradeTrack = newTrack;
    }
    store.accountsDB.users[user.username] = user;
    await store.pushSingleUserToSupabase(user);
    if (onStudentTrackChanged) onStudentTrackChanged();
    onToast(`پایه و رشته تحصیلی به «${getTrackLabel(newTrack)}» تغییر کرد ✓`, 'success');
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

    const creds = await createPasswordCredentials(newPass);
    user.passwordHash = creds.passwordHash;
    user.passwordSalt = creds.passwordSalt;
    user.password = '';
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
    renderAccountCounselorLinks();
    renderCounselorDashboard();
    onToast('اتصال دانش‌آموز قطع شد.', 'info');
  });

  document.getElementById('accSessionsListContainer')?.addEventListener('click', e => {
    const revokeId = e.target.closest('[data-revoke-session]')?.dataset.revokeSession;
    const user = store.currentUser;
    if (!revokeId || !user) return;
    const updated = getSessionsHistory(user.username).filter(s => s.sessionId !== revokeId);
    setSessionsHistory(user.username, updated);
    renderAccountSessionsList(user);
    onToast('نشست انتخاب‌شده حذف شد.', 'info');
  });

  document.getElementById('accClearOtherSessionsBtn')?.addEventListener('click', () => {
    const user = store.currentUser;
    if (!user) return;
    const cur = getSavedSession();
    setSessionsHistory(user.username, cur ? [cur] : []);
    renderAccountSessionsList(user);
    onToast('تمام نشست‌های دیگر پاک شدند ✓', 'success');
  });
}
