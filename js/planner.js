import {
  JALALI_MONTH_NAMES, PERSIAN_WEEKDAYS, PERSIAN_DAYS_SHORT,
  getTodayISO, isoToDateObj, isoToJalaliObj, jalaliToISO,
  getJalaliMonthDays, dateObjToISO, formatJalaliFull, formatJalaliShort,
  toPersianDigits, escapeHtml, formatMinutesReadable, calcSleepDurationMinutes
} from './jalali.js';
import { store, CATEGORIES, GRADE12_MATH_SUBJECTS } from './storage.js';
import { getStudentData, recalcDayStudyMinutes, renderStudySection } from './study.js';
import { bindGeminiEvents } from './gemini.js';

let selectedDateISO = getTodayISO();
let calDrawerYM = (() => {
  const j = isoToJalaliObj(getTodayISO());
  return { jy: j.jy, jm: j.jm };
})();

let uiState = { activeTab: 'dashboard', catFilter: 'all', focusTaskId: null };
let focusSeconds = 25 * 60;
let focusInterval = null;
let studySeconds = 0;
let studyInterval = null;

function playChimeSound() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.16, now + idx * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.14 + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.48);
    });
  } catch (e) {}
}

export function ensureDayEntry(dateStr = selectedDateISO) {
  const pd = getStudentData();
  if (!pd.dailyLogs[dateStr]) {
    pd.dailyLogs[dateStr] = {
      school: null, sleepTime: '', wakeTime: '', sleepMinutes: 0,
      studyMinutes: 0, studySessions: [], freeHours: 0, tasks: []
    };
  }
  if (!Array.isArray(pd.dailyLogs[dateStr].tasks)) pd.dailyLogs[dateStr].tasks = [];
  if (!Array.isArray(pd.dailyLogs[dateStr].studySessions)) pd.dailyLogs[dateStr].studySessions = [];
  return pd.dailyLogs[dateStr];
}

export function saveStudentState(onToast, immediatePush = false) {
  if (!store.currentUser || store.currentUser.role !== 'student') return Promise.resolve();
  store.currentUser.plannerData.lastUpdated = Date.now();
  store.accountsDB.users[store.currentUser.username] = store.currentUser;
  if (immediatePush) {
    return store.saveAndSync(onToast);
  }
  store.scheduleBackgroundPush(onToast);
  return Promise.resolve();
}

export function pushNotification(title, playAudio = true, onToast) {
  if (!store.currentUser || store.currentUser.role !== 'student') return;
  const pd = getStudentData();
  const now = new Date();
  const timeStr = `${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`;
  pd.notifications.unshift({
    id: `nt-${Date.now()}-${Math.random().toString(36).slice(2,6)}`,
    title, time: timeStr, jalaliDate: formatJalaliShort(getTodayISO()), read: false
  });
  if (pd.notifications.length > 40) pd.notifications.length = 40;

  document.getElementById('liveReminderText').textContent = title;
  document.getElementById('liveReminderBanner').classList.remove('hidden');
  if (playAudio) playChimeSound();
  saveStudentState(onToast);
  renderNotifications();
}

export function tickClockAndReminders(onToast) {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  const clockEl = document.getElementById('liveClockHeader');
  const dateEl = document.getElementById('headerJalaliDate');
  if (clockEl) clockEl.textContent = toPersianDigits(`${hh}:${mm}:${ss}`);
  if (dateEl) dateEl.textContent = formatJalaliFull(getTodayISO());

  if (!store.currentUser || store.currentUser.role !== 'student') return;
  const pd = getStudentData();
  if (now.getSeconds() === 0 || now.getSeconds() === 30) {
    const dayOfWeek = now.getDay();
    const currentHHMM = `${hh}:${mm}`;
    const nowMs = Date.now();
    (pd.reminders || []).forEach(rem => {
      if (!rem.enabled || !Array.isArray(rem.days) || !rem.days.includes(dayOfWeek)) return;
      if (rem.type === 'time') {
        if (rem.exactTime === currentHHMM && (nowMs - (rem.lastTriggeredAt || 0) > 65000)) {
          rem.lastTriggeredAt = nowMs;
          pushNotification(rem.title, true, onToast);
        }
      } else if (rem.type === 'interval') {
        const intervalMs = (Number(rem.intervalHours) || 2) * 3600 * 1000;
        if (!rem.lastTriggeredAt) rem.lastTriggeredAt = nowMs;
        else if (nowMs - rem.lastTriggeredAt >= intervalMs) {
          rem.lastTriggeredAt = nowMs;
          pushNotification(rem.title, true, onToast);
        }
      }
    });
  }
}

export function selectPlannerDate(iso) {
  selectedDateISO = iso;
  ensureDayEntry(selectedDateISO);
  const j = isoToJalaliObj(iso);
  calDrawerYM = { jy: j.jy, jm: j.jm };
  uiState.focusTaskId = null;
  renderAllStudent();
}

function renderDaySwitcherAndCalDrawer() {
  const pd = getStudentData();
  const isToday = selectedDateISO === getTodayISO();
  const label = formatJalaliFull(selectedDateISO);
  document.getElementById('selectedDayBannerLabel').textContent = isToday ? `امروز — ${label}` : `در حال ویرایش: ${label}`;
  document.getElementById('tasksTabDateTitle').textContent = isToday ? 'امروز' : label;
  document.getElementById('studyTabDateLabel').textContent = isToday ? 'امروز' : label;

  const { jy, jm } = calDrawerYM;
  document.getElementById('calDrawerMonthTitle').textContent = `${JALALI_MONTH_NAMES[jm]} ${toPersianDigits(jy)}`;
  const grid = document.getElementById('calDrawerDaysGrid');
  grid.innerHTML = '';

  const firstDayISO = jalaliToISO(jy, jm, 1);
  const startOffset = (isoToDateObj(firstDayISO).getDay() + 1) % 7;
  for (let i = 0; i < startOffset; i++) grid.appendChild(document.createElement('div'));

  const daysCount = getJalaliMonthDays(jy, jm);
  const todayISO = getTodayISO();
  for (let d = 1; d <= daysCount; d++) {
    const dISO = jalaliToISO(jy, jm, d);
    const entry = pd.dailyLogs[dISO];
    const hasActivity = entry && ((entry.tasks && entry.tasks.length > 0) || entry.school !== null || entry.studyMinutes > 0 || entry.sleepMinutes > 0);
    const isSelected = dISO === selectedDateISO;
    const isCurrentToday = dISO === todayISO;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `py-1.5 rounded-xl text-xs font-bold flex flex-col items-center justify-center cursor-pointer transition-all ${
      isSelected
        ? 'bg-indigo-600 text-white shadow-md'
        : (isCurrentToday ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40' : 'hover:bg-slate-100 dark:hover:bg-slate-800')
    }`;
    btn.innerHTML = `
      <span>${toPersianDigits(d)}</span>
      <span class="w-1.5 h-1.5 rounded-full mt-0.5 ${hasActivity ? (isSelected ? 'bg-white' : 'bg-emerald-400') : 'bg-transparent'}"></span>
    `;
    btn.addEventListener('click', () => selectPlannerDate(dISO));
    grid.appendChild(btn);
  }
}

function renderFocusTimer() {
  const m = String(Math.floor(focusSeconds / 60)).padStart(2, '0');
  const s = String(focusSeconds % 60).padStart(2, '0');
  document.getElementById('focusTimerDisplay').textContent = toPersianDigits(`${m}:${s}`);
}

function renderStudyStopwatch() {
  const h = String(Math.floor(studySeconds / 3600)).padStart(2, '0');
  const m = String(Math.floor((studySeconds % 3600) / 60)).padStart(2, '0');
  const s = String(studySeconds % 60).padStart(2, '0');
  document.getElementById('studyStopwatchDisplay').textContent = toPersianDigits(`${h}:${m}:${s}`);
}

function renderNowFocus() {
  const box = document.getElementById('currentFocusContent');
  const dayEntry = ensureDayEntry(selectedDateISO);
  const pending = dayEntry.tasks.filter(t => !t.completed);
  if (pending.length === 0) {
    box.innerHTML = '<p class="text-xs sm:text-sm font-bold text-emerald-400">همه کارهای این روز انجام شد یا کاری ثبت نشده است.</p>';
    return;
  }
  const task = pending.find(t => t.id === uiState.focusTaskId) || pending[0];
  uiState.focusTaskId = task.id;
  const cat = CATEGORIES[task.category] || CATEGORIES.general;

  box.innerHTML = `
    <div class="flex flex-wrap items-center gap-2 mb-1.5">
      <span class="text-[11px] font-bold px-2.5 py-0.5 rounded-full ${cat.badge}">${cat.label}</span>
      ${task.estMinutes ? `<span class="text-xs text-slate-400">~${toPersianDigits(task.estMinutes)} دقیقه</span>` : ''}
    </div>
    <h3 class="text-base sm:text-lg font-black text-slate-900 dark:text-white mb-2.5">${escapeHtml(task.title)}</h3>
    <button type="button" data-complete-focus="${task.id}"
      class="px-4 py-2 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold shadow-lg cursor-pointer">
      ✓ انجام شد!
    </button>
  `;
}

function renderSchoolCard(onToast) {
  const pd = getStudentData();
  const log = ensureDayEntry(selectedDateISO);
  const badge = document.getElementById('schoolTodayBadge');

  if (log.school === true) {
    badge.textContent = 'می‌رم ✓';
    badge.className = 'text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400';
  } else if (log.school === false) {
    badge.textContent = 'نمی‌رم';
    badge.className = 'text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-400';
  } else {
    badge.textContent = 'نامشخص';
    badge.className = 'text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-400';
  }

  const strip = document.getElementById('schoolWeekStrip');
  strip.innerHTML = '';
  const baseDate = isoToDateObj(selectedDateISO);
  const diffToSaturday = (baseDate.getDay() + 1) % 7;
  const saturday = new Date(baseDate);
  saturday.setDate(baseDate.getDate() - diffToSaturday);

  const weekLabels = ['ش', '۱ش', '۲ش', '۳ش', '۴ش', '۵ش', 'ج'];
  for (let i = 0; i < 7; i++) {
    const d = new Date(saturday);
    d.setDate(saturday.getDate() + i);
    const iso = dateObjToISO(d);
    const dLog = pd.dailyLogs[iso] || { school: null };
    const isSel = iso === selectedDateISO;

    let statusIcon = '—';
    let cellStyle = 'bg-slate-100 dark:bg-slate-800 text-slate-400';
    if (dLog.school === true) {
      statusIcon = '✓';
      cellStyle = 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40';
    } else if (dLog.school === false) {
      statusIcon = '✕';
      cellStyle = 'bg-amber-500/20 text-amber-400 border border-amber-500/40';
    }

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `p-1 rounded-xl flex flex-col items-center text-[10px] font-bold cursor-pointer ${cellStyle} ${isSel ? 'ring-2 ring-indigo-500' : ''}`;
    btn.innerHTML = `<span>${weekLabels[i]}</span><span class="text-xs font-black">${statusIcon}</span>`;
    btn.addEventListener('click', () => {
      const targetLog = ensureDayEntry(iso);
      targetLog.school = targetLog.school === null ? true : (targetLog.school === true ? false : null);
      targetLog.schoolUpdatedAt = Date.now();
      renderSchoolCard(onToast);
      if (uiState.activeTab === 'logs') renderCalendarView();
      saveStudentState(onToast);
    });
    strip.appendChild(btn);
  }
}

function renderSleepAndFreeTime() {
  const log = ensureDayEntry(selectedDateISO);
  const sleepBadge = document.getElementById('todaySleepDurationBadge');
  const sleepSummary = document.getElementById('sleepSummaryLine');

  document.getElementById('manualSleepTime').value = log.sleepTime || '';
  document.getElementById('manualWakeTime').value = log.wakeTime || '';

  if (log.sleepTime && log.wakeTime) {
    const mins = calcSleepDurationMinutes(log.sleepTime, log.wakeTime);
    log.sleepMinutes = mins;
    sleepBadge.textContent = formatMinutesReadable(mins);
    sleepSummary.textContent = `از ${toPersianDigits(log.sleepTime)} تا ${toPersianDigits(log.wakeTime)} (${formatMinutesReadable(mins)})`;
  } else if (log.sleepTime) {
    sleepBadge.textContent = 'در حال خواب...';
    sleepSummary.textContent = `ساعت خواب: ${toPersianDigits(log.sleepTime)}`;
  } else {
    sleepBadge.textContent = 'ثبت نشده';
    sleepSummary.textContent = 'هنوز ثبت نشده است.';
  }

  document.getElementById('freeTimeHoursInput').value = log.freeHours || '';
}

function renderTasks() {
  const dayEntry = ensureDayEntry(selectedDateISO);
  const tasks = dayEntry.tasks;

  const dashUl = document.getElementById('dashTasksPreviewList');
  dashUl.innerHTML = '';
  if (tasks.length === 0) {
    dashUl.innerHTML = '<p class="text-xs text-slate-400 py-3 text-center">کاری برای این روز ثبت نشده است.</p>';
  } else {
    tasks.slice(0, 5).forEach(task => {
      const cat = CATEGORIES[task.category] || CATEGORIES.general;
      const li = document.createElement('li');
      li.className = 'flex items-center justify-between gap-2 p-2 rounded-xl bg-slate-100/70 dark:bg-slate-800/60 text-xs';
      li.innerHTML = `
        <div class="flex items-center gap-2 min-w-0 flex-1">
          <button type="button" data-toggle-task="${task.id}"
            class="w-5 h-5 rounded-md border flex items-center justify-center shrink-0 cursor-pointer ${
              task.completed ? 'bg-emerald-500 border-emerald-500 text-white' : 'border-slate-400'
            }">${task.completed ? '✓' : ''}</button>
          <span class="truncate font-bold ${task.completed ? 'task-done-text' : ''}">${escapeHtml(task.title)}</span>
        </div>
        <span class="text-[10px] px-2 py-0.5 rounded-full ${cat.badge} shrink-0">${cat.label}</span>
      `;
      dashUl.appendChild(li);
    });
  }

  const ul = document.getElementById('taskListContainer');
  ul.innerHTML = '';
  const total = tasks.length;
  const done = tasks.filter(t => t.completed).length;
  const pct = total === 0 ? 0 : Math.round((done / total) * 100);
  document.getElementById('todayProgressBadge').textContent = `${toPersianDigits(pct)}٪`;

  const filtered = tasks.filter(t => uiState.catFilter === 'all' || t.category === uiState.catFilter);
  if (filtered.length === 0) {
    ul.innerHTML = '<p class="text-center py-6 text-xs text-slate-400">کاری در این دسته ثبت نشده است.</p>';
    return;
  }

  filtered.forEach(task => {
    const cat = CATEGORIES[task.category] || CATEGORIES.general;
    const li = document.createElement('li');
    li.className = `flex items-center justify-between gap-3 p-3 rounded-2xl border ${
      task.completed
        ? 'bg-slate-100/50 dark:bg-slate-800/30 border-slate-200/40 dark:border-slate-800/50'
        : 'bg-white dark:bg-slate-800/75 border-slate-200/80 dark:border-slate-700/70'
    }`;
    li.innerHTML = `
      <div class="flex items-center gap-2.5 min-w-0 flex-1">
        <button type="button" data-toggle-task="${task.id}"
          class="w-6 h-6 rounded-lg border-2 flex items-center justify-center shrink-0 cursor-pointer ${
            task.completed ? 'bg-emerald-500 border-emerald-500 text-white' : 'border-slate-300 dark:border-slate-600'
          }">${task.completed ? '✓' : ''}</button>
        <div class="min-w-0 flex-1">
          <p class="text-xs sm:text-sm font-bold truncate ${task.completed ? 'task-done-text' : ''}">${escapeHtml(task.title)}</p>
          <div class="flex items-center gap-2 mt-1">
            <span class="text-[10px] font-bold px-2 py-0.5 rounded-full ${cat.badge}">${cat.label}</span>
            ${task.estMinutes ? `<span class="text-[10px] text-slate-400">~${toPersianDigits(task.estMinutes)} د</span>` : ''}
          </div>
        </div>
      </div>
      <button type="button" data-del-task="${task.id}" class="text-slate-400 hover:text-rose-400 text-xs px-2 py-1 cursor-pointer">✕</button>
    `;
    ul.appendChild(li);
  });
}

function renderIdeas() {
  const pd = getStudentData();
  const dashUl = document.getElementById('dashIdeasPreviewList');
  dashUl.innerHTML = '';
  if (pd.ideas.length === 0) {
    dashUl.innerHTML = '<p class="text-xs text-slate-400 text-center py-3">ایده‌ای ثبت نشده.</p>';
  } else {
    pd.ideas.slice(0, 4).forEach(idea => {
      const li = document.createElement('li');
      li.className = 'p-2 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs font-medium truncate';
      li.textContent = `💡 ${idea.text}`;
      dashUl.appendChild(li);
    });
  }

  const ul = document.getElementById('ideaListContainer');
  ul.innerHTML = '';
  if (pd.ideas.length === 0) {
    ul.innerHTML = '<p class="text-xs text-slate-400 text-center py-6 col-span-full">هنوز ایده‌ای در بانک ایده‌ها ذخیره نشده است.</p>';
    return;
  }
  pd.ideas.forEach(idea => {
    const jDate = idea.createdAtISO ? formatJalaliShort(idea.createdAtISO) : '';
    const li = document.createElement('li');
    li.className = 'p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 flex items-start justify-between gap-2';
    li.innerHTML = `
      <div class="space-y-1">
        <p class="text-xs sm:text-sm leading-6 font-bold">${escapeHtml(idea.text)}</p>
        <div class="flex items-center gap-2 text-[10px] text-slate-400">
          ${idea.tag ? `<span class="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-bold">${escapeHtml(idea.tag)}</span>` : ''}
          ${jDate ? `<span>${jDate}</span>` : ''}
        </div>
      </div>
      <button type="button" data-del-idea="${idea.id}" class="text-xs text-slate-400 hover:text-rose-400 px-1.5 py-0.5 cursor-pointer">✕</button>
    `;
    ul.appendChild(li);
  });
}

export function initJalaliCountdownSelects() {
  const ySel = document.getElementById('cdJalaliYear');
  const mSel = document.getElementById('cdJalaliMonth');
  const dSel = document.getElementById('cdJalaliDay');
  const nowJ = isoToJalaliObj(getTodayISO());

  ySel.innerHTML = '';
  for (let y = nowJ.jy; y <= nowJ.jy + 3; y++) {
    const opt = document.createElement('option');
    opt.value = y;
    opt.textContent = toPersianDigits(y);
    ySel.appendChild(opt);
  }

  mSel.innerHTML = '';
  for (let m = 1; m <= 12; m++) {
    const opt = document.createElement('option');
    opt.value = m;
    opt.textContent = JALALI_MONTH_NAMES[m];
    if (m === nowJ.jm) opt.selected = true;
    mSel.appendChild(opt);
  }

  function populateDays() {
    const days = getJalaliMonthDays(Number(ySel.value), Number(mSel.value));
    const prev = Number(dSel.value) || nowJ.jd;
    dSel.innerHTML = '';
    for (let d = 1; d <= days; d++) {
      const opt = document.createElement('option');
      opt.value = d;
      opt.textContent = toPersianDigits(d);
      if (d === Math.min(prev, days)) opt.selected = true;
      dSel.appendChild(opt);
    }
  }
  ySel.addEventListener('change', populateDays);
  mSel.addEventListener('change', populateDays);
  populateDays();
}

function renderCountdowns() {
  const pd = getStudentData();
  const today = isoToDateObj(getTodayISO());

  const dashCd = document.getElementById('dashCountdownsPreview');
  dashCd.innerHTML = '';
  if (pd.countdowns.length === 0) {
    dashCd.innerHTML = '<p class="text-[11px] text-slate-400">روزشماری نیست.</p>';
  } else {
    pd.countdowns.slice(0, 2).forEach(cd => {
      const diff = Math.ceil((isoToDateObj(cd.targetDate) - today) / (1000 * 60 * 60 * 24));
      const div = document.createElement('div');
      div.className = 'flex items-center justify-between text-xs p-2 rounded-xl bg-indigo-500/10';
      div.innerHTML = `<span class="font-bold truncate">${escapeHtml(cd.title)}</span><span class="font-black text-indigo-400 shrink-0">${diff >= 0 ? toPersianDigits(diff) + ' روز' : 'گذشت'}</span>`;
      dashCd.appendChild(div);
    });
  }

  const grid = document.getElementById('countdownGrid');
  grid.innerHTML = '';
  if (pd.countdowns.length === 0) {
    grid.innerHTML = '<p class="text-xs text-slate-400 col-span-full">روزشماری ثبت نشده است.</p>';
    return;
  }
  pd.countdowns.forEach(cd => {
    const diffDays = Math.ceil((isoToDateObj(cd.targetDate) - today) / (1000 * 60 * 60 * 24));
    const label = diffDays > 0
      ? `${toPersianDigits(diffDays)} روز باقی‌مانده`
      : (diffDays === 0 ? 'امروز روز موعود است!' : `${toPersianDigits(Math.abs(diffDays))} روز گذشته`);

    const card = document.createElement('div');
    card.className = 'p-4 rounded-2xl bg-gradient-to-br from-indigo-500/15 to-emerald-500/10 border border-indigo-500/30 flex flex-col justify-between gap-2';
    card.innerHTML = `
      <div class="flex items-start justify-between gap-2">
        <h3 class="text-xs sm:text-sm font-extrabold">${escapeHtml(cd.title)}</h3>
        <button type="button" data-del-cd="${cd.id}" class="text-xs text-slate-400 hover:text-rose-400 cursor-pointer">✕</button>
      </div>
      <p class="text-lg font-black text-indigo-400">${label}</p>
      <p class="text-[11px] text-slate-400">${formatJalaliFull(cd.targetDate)}</p>
    `;
    grid.appendChild(card);
  });
}

function renderCalendarView() {
  const pd = getStudentData();
  const monthSelect = document.getElementById('calendarMonthSelect');
  const container = document.getElementById('calendarWeeksContainer');

  const allDates = new Set([getTodayISO(), selectedDateISO, ...Object.keys(pd.dailyLogs)]);
  const jalaliMonthsSet = new Set();
  allDates.forEach(iso => {
    const { jy, jm } = isoToJalaliObj(iso);
    jalaliMonthsSet.add(`${jy}-${String(jm).padStart(2, '0')}`);
  });
  const months = Array.from(jalaliMonthsSet).sort().reverse();

  const prevSelected = monthSelect.value;
  monthSelect.innerHTML = '';
  months.forEach(ym => {
    const [jy, jm] = ym.split('-').map(Number);
    const opt = document.createElement('option');
    opt.value = ym;
    opt.textContent = `${JALALI_MONTH_NAMES[jm]} ${toPersianDigits(jy)}`;
    monthSelect.appendChild(opt);
  });
  if (prevSelected && months.includes(prevSelected)) monthSelect.value = prevSelected;

  const selectedYM = monthSelect.value || months[0];
  const [selJY, selJM] = selectedYM.split('-').map(Number);
  const daysInMonth = getJalaliMonthDays(selJY, selJM);

  const weeks = [];
  let currentWeek = [];
  for (let jd = 1; jd <= daysInMonth; jd++) {
    const iso = jalaliToISO(selJY, selJM, jd);
    const dateObj = isoToDateObj(iso);
    currentWeek.push({ iso, dateObj, jd });
    if (dateObj.getDay() === 5 || jd === daysInMonth) {
      weeks.push(currentWeek);
      currentWeek = [];
    }
  }

  container.innerHTML = '';
  weeks.forEach((weekDays, wIdx) => {
    let weekStudyMins = 0;
    let weekSleepMins = 0;
    let sleepDaysCount = 0;
    let schoolGoCount = 0;

    weekDays.forEach(wd => {
      const lg = pd.dailyLogs[wd.iso];
      if (lg) {
        weekStudyMins += Number(lg.studyMinutes || 0);
        if (lg.sleepMinutes > 0) {
          weekSleepMins += Number(lg.sleepMinutes);
          sleepDaysCount++;
        }
        if (lg.school === true) schoolGoCount++;
      }
    });

    const avgSleep = sleepDaysCount > 0 ? formatMinutesReadable(weekSleepMins / sleepDaysCount) : '—';
    const weekCard = document.createElement('div');
    weekCard.className = 'rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-3';
    weekCard.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/60 dark:border-slate-700/60">
        <h3 class="text-sm font-extrabold text-indigo-400">هفته ${toPersianDigits(wIdx + 1)} ${JALALI_MONTH_NAMES[selJM]}</h3>
        <div class="flex flex-wrap gap-3 text-[11px] font-bold text-slate-400">
          <span>📚 جمع درس: <strong class="text-emerald-400">${formatMinutesReadable(weekStudyMins)}</strong></span>
          <span>🌙 میانگین خواب: <strong class="text-indigo-300">${avgSleep}</strong></span>
          <span>🏫 مدرسه: <strong class="text-slate-200">${toPersianDigits(schoolGoCount)} روز</strong></span>
        </div>
      </div>
      <div class="overflow-x-auto">
        <table class="w-full text-right text-xs">
          <thead>
            <tr class="text-[11px] text-slate-400 border-b border-slate-200/50 dark:border-slate-700/50">
              <th class="py-1.5 px-2">روز شمسی</th>
              <th class="py-1.5 px-2">مدرسه</th>
              <th class="py-1.5 px-2">خواب و بیداری</th>
              <th class="py-1.5 px-2">درس</th>
              <th class="py-1.5 px-2">تایم آزاد</th>
              <th class="py-1.5 px-2">کارها</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-200/30 dark:divide-slate-800">
            ${weekDays.map(wd => {
              const lg = pd.dailyLogs[wd.iso] || {};
              const wName = PERSIAN_WEEKDAYS[wd.dateObj.getDay()];
              const sch = lg.school === true ? '✅ رفتم' : (lg.school === false ? '❌ نرفتم' : '—');
              const slp = (lg.sleepTime && lg.wakeTime)
                ? `${toPersianDigits(lg.sleepTime)} تا ${toPersianDigits(lg.wakeTime)} (${formatMinutesReadable(lg.sleepMinutes)})`
                : (lg.sleepTime ? `خواب: ${toPersianDigits(lg.sleepTime)}` : '—');
              const std = lg.studyMinutes ? formatMinutesReadable(lg.studyMinutes) : '—';
              const fr = lg.freeHours ? `${toPersianDigits(lg.freeHours)} ساعت` : '—';
              const tCount = Array.isArray(lg.tasks) ? lg.tasks.length : 0;
              const tDone = Array.isArray(lg.tasks) ? lg.tasks.filter(t => t.completed).length : 0;
              const isSelRow = wd.iso === selectedDateISO;

              return `
                <tr data-jump-date="${wd.iso}" class="cursor-pointer hover:bg-indigo-500/10 ${isSelRow ? 'bg-indigo-500/15 font-bold' : ''}">
                  <td class="py-2 px-2 whitespace-nowrap">${wName} ${toPersianDigits(wd.jd)} ${JALALI_MONTH_NAMES[selJM]}</td>
                  <td class="py-2 px-2 whitespace-nowrap">${sch}</td>
                  <td class="py-2 px-2 whitespace-nowrap">${slp}</td>
                  <td class="py-2 px-2 whitespace-nowrap text-emerald-400">${std}</td>
                  <td class="py-2 px-2 whitespace-nowrap">${fr}</td>
                  <td class="py-2 px-2 whitespace-nowrap">${tCount > 0 ? `${toPersianDigits(tDone)}/${toPersianDigits(tCount)}` : '—'}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;
    container.appendChild(weekCard);
  });
}

function renderReminders() {
  const pd = getStudentData();
  const dashRem = document.getElementById('dashRemindersPreview');
  dashRem.innerHTML = '';
  const activeRems = pd.reminders.filter(r => r.enabled);
  if (activeRems.length === 0) {
    dashRem.innerHTML = '<p class="text-[11px] text-slate-400">ریمایندر فعالی نیست.</p>';
  } else {
    activeRems.slice(0, 2).forEach(rem => {
      const div = document.createElement('div');
      div.className = 'flex items-center justify-between text-xs p-2 rounded-xl bg-slate-100 dark:bg-slate-800/70';
      div.innerHTML = `<span class="truncate font-bold">${escapeHtml(rem.title)}</span><span class="text-[10px] text-indigo-400 shrink-0">${rem.type === 'interval' ? 'هر ' + toPersianDigits(rem.intervalHours) + 'س' : toPersianDigits(rem.exactTime)}</span>`;
      dashRem.appendChild(div);
    });
  }

  const ul = document.getElementById('reminderListContainer');
  ul.innerHTML = '';
  if (pd.reminders.length === 0) {
    ul.innerHTML = '<p class="text-xs text-slate-400 text-center py-4">ریمایندری ثبت نشده است.</p>';
    return;
  }
  pd.reminders.forEach(rem => {
    const scheduleText = rem.type === 'interval'
      ? `هر ${toPersianDigits(rem.intervalHours)} ساعت یک‌بار`
      : `ساعت ${toPersianDigits(rem.exactTime)}`;
    const daysNames = (rem.days || []).map(d => PERSIAN_DAYS_SHORT[d]).join('، ');

    const li = document.createElement('li');
    li.className = 'p-3.5 rounded-2xl bg-slate-100/80 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3';
    li.innerHTML = `
      <div class="min-w-0 flex-1">
        <p class="text-xs sm:text-sm font-extrabold ${rem.enabled ? '' : 'opacity-40'}">${escapeHtml(rem.title)}</p>
        <p class="text-[11px] text-indigo-400 mt-0.5">${scheduleText}</p>
        <p class="text-[10px] text-slate-400 mt-0.5">روزها: ${daysNames || 'هیچ روزی'}</p>
      </div>
      <div class="flex items-center gap-2 shrink-0">
        <button type="button" data-toggle-rem="${rem.id}" class="px-2.5 py-1 rounded-xl text-[11px] font-bold cursor-pointer ${rem.enabled ? 'bg-emerald-500/20 text-emerald-400' : 'bg-slate-700 text-slate-400'}">
          ${rem.enabled ? 'فعال' : 'خاموش'}
        </button>
        <button type="button" data-del-rem="${rem.id}" class="text-xs text-slate-400 hover:text-rose-400 px-1 cursor-pointer">✕</button>
      </div>
    `;
    ul.appendChild(li);
  });
}

function renderNotifications() {
  const pd = getStudentData();
  const ul = document.getElementById('notifListContainer');
  const badge = document.getElementById('notifBadgeCount');
  const unread = pd.notifications.filter(n => !n.read).length;

  if (unread > 0) {
    badge.classList.remove('hidden');
    badge.textContent = toPersianDigits(unread);
  } else {
    badge.classList.add('hidden');
  }

  ul.innerHTML = '';
  if (pd.notifications.length === 0) {
    ul.innerHTML = '<p class="text-xs text-slate-400 text-center py-6">نوتیفیکیشنی وجود ندارد.</p>';
    return;
  }

  pd.notifications.forEach(nt => {
    const li = document.createElement('li');
    li.className = `p-3 rounded-2xl border flex items-start justify-between gap-2 ${
      nt.read
        ? 'bg-slate-100/40 dark:bg-slate-800/30 border-slate-200/40 dark:border-slate-800'
        : 'bg-indigo-500/10 border-indigo-500/30'
    }`;
    li.innerHTML = `
      <div>
        <p class="text-xs font-bold">${escapeHtml(nt.title)}</p>
        <p class="text-[10px] text-slate-400 mt-0.5">${toPersianDigits(nt.time)} — ${nt.jalaliDate || ''}</p>
      </div>
      <button type="button" data-del-notif="${nt.id}" class="text-xs text-slate-400 hover:text-rose-400 cursor-pointer">✕</button>
    `;
    ul.appendChild(li);
  });
}

export function switchMainTab(tabName) {
  uiState.activeTab = tabName;
  document.querySelectorAll('.main-tab-panel').forEach(p => p.classList.add('hidden'));
  document.getElementById(`tab-${tabName}`)?.classList.remove('hidden');

  document.querySelectorAll('.main-tab-btn').forEach(b => {
    b.className = b.dataset.mainTab === tabName
      ? 'main-tab-btn px-4 py-1.5 rounded-xl text-xs font-extrabold bg-indigo-600 text-white shadow-sm cursor-pointer shrink-0'
      : 'main-tab-btn px-4 py-1.5 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer shrink-0';
  });
}

export function renderAllStudent(onToast) {
  if (!store.currentUser || store.currentUser.role !== 'student') return;
  window.__plannerCurrentUser = store.currentUser;
  document.getElementById('studentWelcomeTitle').textContent = `پلنر ${store.currentUser.fullName}`;
  document.getElementById('studentShareCodeDisplay').textContent = store.currentUser.shareCode || '';

  const dayEntry = ensureDayEntry(selectedDateISO);
  renderDaySwitcherAndCalDrawer();
  renderNowFocus();
  renderSchoolCard(onToast);
  renderSleepAndFreeTime();
  renderStudySection(dayEntry);
  renderTasks();
  renderIdeas();
  renderCountdowns();
  if (uiState.activeTab === 'logs') renderCalendarView();
  renderReminders();
  renderNotifications();
}

export function bindPlannerEvents({ onToast, onOpenSettings }) {
  renderFocusTimer();
  renderStudyStopwatch();

  document.getElementById('prevDayBtn').addEventListener('click', () => {
    const d = isoToDateObj(selectedDateISO);
    d.setDate(d.getDate() - 1);
    selectPlannerDate(dateObjToISO(d));
  });
  document.getElementById('nextDayBtn').addEventListener('click', () => {
    const d = isoToDateObj(selectedDateISO);
    d.setDate(d.getDate() + 1);
    selectPlannerDate(dateObjToISO(d));
  });
  document.getElementById('goTodayBtn').addEventListener('click', () => selectPlannerDate(getTodayISO()));
  document.getElementById('toggleMiniJalaliCalBtn').addEventListener('click', () => {
    document.getElementById('miniJalaliCalendarDrawer').classList.toggle('hidden');
  });
  document.getElementById('calPrevMonthBtn').addEventListener('click', () => {
    calDrawerYM.jm--;
    if (calDrawerYM.jm < 1) { calDrawerYM.jm = 12; calDrawerYM.jy--; }
    renderDaySwitcherAndCalDrawer();
  });
  document.getElementById('calNextMonthBtn').addEventListener('click', () => {
    calDrawerYM.jm++;
    if (calDrawerYM.jm > 12) { calDrawerYM.jm = 1; calDrawerYM.jy++; }
    renderDaySwitcherAndCalDrawer();
  });

  document.querySelectorAll('.main-tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      switchMainTab(btn.dataset.mainTab);
      if (btn.dataset.mainTab === 'logs') renderCalendarView();
    });
  });
  document.querySelectorAll('[data-jump-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      switchMainTab(btn.dataset.jumpTab);
      if (btn.dataset.jumpTab === 'logs') renderCalendarView();
    });
  });

  document.getElementById('calendarWeeksContainer').addEventListener('click', e => {
    const tr = e.target.closest('[data-jump-date]');
    if (!tr) return;
    selectPlannerDate(tr.dataset.jumpDate);
    switchMainTab('dashboard');
    onToast(`پلنر ${formatJalaliShort(tr.dataset.jumpDate)} باز شد`, 'info');
  });

  document.getElementById('openNotifDrawerBtn').addEventListener('click', () => {
    getStudentData().notifications.forEach(n => n.read = true);
    saveStudentState(onToast);
    renderNotifications();
    switchMainTab('reminders');
  });

  document.getElementById('manualSyncNowBtn').addEventListener('click', async () => {
    saveStudentState(onToast, false);
    const ok = await store.syncWithSupabase(onToast, true);
    renderAllStudent(onToast);
    if (ok) {
      onToast('تغییرات شما با Supabase همگام‌سازی شد ✓', 'success');
    }
  });

  // تایمر فوکوس
  document.querySelectorAll('.preset-min').forEach(b => {
    b.addEventListener('click', () => {
      if (focusInterval) { clearInterval(focusInterval); focusInterval = null; }
      document.getElementById('focusStartPauseBtn').textContent = 'شروع تایمر';
      focusSeconds = Number(b.dataset.minutes) * 60;
      renderFocusTimer();
    });
  });

  document.getElementById('setCustomTimerBtn').addEventListener('click', () => {
    const val = Number(document.getElementById('customTimerMinInput').value);
    if (!val || val < 1) { onToast('عدد دقیقه معتبر وارد کن.', 'error'); return; }
    if (focusInterval) { clearInterval(focusInterval); focusInterval = null; }
    document.getElementById('focusStartPauseBtn').textContent = 'شروع تایمر';
    focusSeconds = Math.round(val) * 60;
    renderFocusTimer();
    onToast(`تایمر روی ${toPersianDigits(Math.round(val))} دقیقه تنظیم شد.`, 'info');
  });

  document.getElementById('focusStartPauseBtn').addEventListener('click', () => {
    const btn = document.getElementById('focusStartPauseBtn');
    if (focusInterval) {
      clearInterval(focusInterval); focusInterval = null; btn.textContent = 'ادامه';
    } else {
      btn.textContent = 'توقف';
      focusInterval = setInterval(() => {
        if (focusSeconds > 0) { focusSeconds--; renderFocusTimer(); }
        else {
          clearInterval(focusInterval); focusInterval = null;
          btn.textContent = 'شروع تایمر';
          pushNotification('⏱️ تایمر فوکوس تمام شد!', true, onToast);
        }
      }, 1000);
    }
  });

  document.getElementById('focusResetBtn').addEventListener('click', () => {
    if (focusInterval) { clearInterval(focusInterval); focusInterval = null; }
    document.getElementById('focusStartPauseBtn').textContent = 'شروع تایمر';
    focusSeconds = 25 * 60;
    renderFocusTimer();
  });

  document.getElementById('currentFocusContent').addEventListener('click', e => {
    const taskId = e.target.closest('[data-complete-focus]')?.dataset.completeFocus;
    if (!taskId) return;
    const t = ensureDayEntry(selectedDateISO).tasks.find(x => x.id === taskId);
    if (!t) return;
    t.completed = true;
    if (uiState.focusTaskId === taskId) uiState.focusTaskId = null;
    saveStudentState(onToast);
    renderAllStudent(onToast);
    onToast('انجام شد 👏', 'success');
  });

  document.getElementById('skipCurrentTaskBtn').addEventListener('click', () => {
    const pending = ensureDayEntry(selectedDateISO).tasks.filter(t => !t.completed);
    if (pending.length <= 1) return;
    const idx = pending.findIndex(t => t.id === uiState.focusTaskId);
    uiState.focusTaskId = pending[(idx + 1) % pending.length].id;
    renderNowFocus();
  });

  // مدرسه
  document.getElementById('schoolGoBtn').addEventListener('click', () => {
    const log = ensureDayEntry(selectedDateISO);
    log.school = true;
    log.schoolUpdatedAt = Date.now();
    renderSchoolCard(onToast);
    if (uiState.activeTab === 'logs') renderCalendarView();
    saveStudentState(onToast);
  });
  document.getElementById('schoolSkipBtn').addEventListener('click', () => {
    const log = ensureDayEntry(selectedDateISO);
    log.school = false;
    log.schoolUpdatedAt = Date.now();
    renderSchoolCard(onToast);
    if (uiState.activeTab === 'logs') renderCalendarView();
    saveStudentState(onToast);
  });

  // خواب و بیداری + دکمه ریست
  document.getElementById('sleepNowBtn').addEventListener('click', () => {
    const now = new Date();
    const hhmm = `${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`;
    ensureDayEntry(selectedDateISO).sleepTime = hhmm;
    saveStudentState(onToast); renderSleepAndFreeTime(); if (uiState.activeTab === 'logs') renderCalendarView();
    onToast(`ساعت خواب ثبت شد: ${toPersianDigits(hhmm)}`, 'info');
  });

  document.getElementById('wakeNowBtn').addEventListener('click', () => {
    const now = new Date();
    const hhmm = `${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`;
    const log = ensureDayEntry(selectedDateISO);
    log.wakeTime = hhmm;
    if (log.sleepTime) log.sleepMinutes = calcSleepDurationMinutes(log.sleepTime, log.wakeTime);
    saveStudentState(onToast); renderSleepAndFreeTime(); if (uiState.activeTab === 'logs') renderCalendarView();
    onToast(`ساعت بیداری ثبت شد: ${toPersianDigits(hhmm)}`, 'success');
  });

  document.getElementById('saveManualSleepBtn').addEventListener('click', () => {
    const s = document.getElementById('manualSleepTime').value;
    const w = document.getElementById('manualWakeTime').value;
    const log = ensureDayEntry(selectedDateISO);
    log.sleepTime = s; log.wakeTime = w;
    log.sleepMinutes = calcSleepDurationMinutes(s, w);
    saveStudentState(onToast); renderSleepAndFreeTime(); if (uiState.activeTab === 'logs') renderCalendarView();
    onToast('ساعت خواب و بیداری ذخیره شد.', 'success');
  });

  document.getElementById('resetSleepBtn').addEventListener('click', () => {
    const log = ensureDayEntry(selectedDateISO);
    log.sleepTime = ''; log.wakeTime = ''; log.sleepMinutes = 0;
    saveStudentState(onToast); renderSleepAndFreeTime(); if (uiState.activeTab === 'logs') renderCalendarView();
    onToast('ساعت خواب و بیداری این روز ریست شد ↺', 'info');
  });

  // درس دوازدهم ریاضی
  document.getElementById('saveDailyStudyGoalBtn').addEventListener('click', () => {
    const val = Number(document.getElementById('dailyStudyGoalInput').value);
    if (!val || val < 10) return;
    getStudentData().dailyStudyGoalMinutes = val;
    saveStudentState(onToast);
    renderStudySection(ensureDayEntry(selectedDateISO));
    onToast('هدف مطالعه روزانه به‌روز شد ✓', 'success');
  });

  document.getElementById('dashQuickStudyLogForm').addEventListener('submit', e => {
    e.preventDefault();
    const sub = GRADE12_MATH_SUBJECTS.find(s => s.id === document.getElementById('dashStudySubjectSelect').value) || GRADE12_MATH_SUBJECTS[0];
    const studyType = document.getElementById('dashStudyTypeSelect').value;
    const minutes = Number(document.getElementById('dashStudyMinutesInput').value);
    const topic = document.getElementById('dashStudyTopicInput').value.trim();
    if (!minutes || minutes < 1) return;

    const log = ensureDayEntry(selectedDateISO);
    log.studySessions.unshift({ id: `st-${Date.now()}`, subjectId: sub.id, subjectName: sub.name, studyType, minutes, testCount: 0, topic });
    recalcDayStudyMinutes(log);
    document.getElementById('dashStudyMinutesInput').value = '';
    document.getElementById('dashStudyTopicInput').value = '';
    saveStudentState(onToast); renderStudySection(log); if (uiState.activeTab === 'logs') renderCalendarView();
    onToast(`${toPersianDigits(minutes)} دقیقه ${sub.name} ثبت شد 📚`, 'success');
  });

  document.getElementById('fullStudyLogForm').addEventListener('submit', e => {
    e.preventDefault();
    const sub = GRADE12_MATH_SUBJECTS.find(s => s.id === document.getElementById('fullStudySubjectSelect').value) || GRADE12_MATH_SUBJECTS[0];
    const studyType = document.getElementById('fullStudyTypeSelect').value;
    const minutes = Number(document.getElementById('fullStudyMinutesInput').value);
    const testCount = Number(document.getElementById('fullStudyCountInput').value) || 0;
    const topic = document.getElementById('fullStudyTopicInput').value.trim();
    if (!minutes || minutes < 1) return;

    const log = ensureDayEntry(selectedDateISO);
    log.studySessions.unshift({ id: `st-${Date.now()}`, subjectId: sub.id, subjectName: sub.name, studyType, minutes, testCount, topic });
    recalcDayStudyMinutes(log);
    document.getElementById('fullStudyMinutesInput').value = '';
    document.getElementById('fullStudyCountInput').value = '';
    document.getElementById('fullStudyTopicInput').value = '';
    saveStudentState(onToast); renderStudySection(log); if (uiState.activeTab === 'logs') renderCalendarView();
    onToast(`پارت درسی ${sub.name} ثبت شد ✓`, 'success');
  });

  document.getElementById('studyToggleBtn').addEventListener('click', () => {
    const btn = document.getElementById('studyToggleBtn');
    if (studyInterval) {
      clearInterval(studyInterval); studyInterval = null; btn.textContent = 'شروع کرنومتر درس';
    } else {
      btn.textContent = 'توقف موقت';
      studyInterval = setInterval(() => { studySeconds++; renderStudyStopwatch(); }, 1000);
    }
  });

  document.getElementById('studySaveSessionBtn').addEventListener('click', () => {
    const mins = Math.round(studySeconds / 60);
    if (mins < 1) { onToast('حداقل ۱ دقیقه با کرنومتر مطالعه کن.', 'error'); return; }
    if (studyInterval) { clearInterval(studyInterval); studyInterval = null; }
    document.getElementById('studyToggleBtn').textContent = 'شروع کرنومتر درس';
    studySeconds = 0; renderStudyStopwatch();

    const sub = GRADE12_MATH_SUBJECTS.find(s => s.id === document.getElementById('swSubjectSelect').value) || GRADE12_MATH_SUBJECTS[0];
    const studyType = document.getElementById('swTypeSelect').value;
    const topic = document.getElementById('swTopicInput').value.trim();

    const log = ensureDayEntry(selectedDateISO);
    log.studySessions.unshift({ id: `st-${Date.now()}`, subjectId: sub.id, subjectName: sub.name, studyType, minutes: mins, testCount: 0, topic });
    recalcDayStudyMinutes(log);
    document.getElementById('swTopicInput').value = '';
    saveStudentState(onToast); renderStudySection(log); if (uiState.activeTab === 'logs') renderCalendarView();
    onToast(`${toPersianDigits(mins)} دقیقه ${sub.name} ثبت شد ✓`, 'success');
  });

  document.getElementById('studySessionsListContainer').addEventListener('click', e => {
    const delId = e.target.closest('[data-del-study-ses]')?.dataset.delStudySes;
    if (!delId) return;
    const log = ensureDayEntry(selectedDateISO);
    log.studySessions = log.studySessions.filter(s => s.id !== delId);
    recalcDayStudyMinutes(log);
    saveStudentState(onToast); renderStudySection(log); if (uiState.activeTab === 'logs') renderCalendarView();
  });

  document.getElementById('saveFreeTimeBtn').addEventListener('click', () => {
    const val = Number(document.getElementById('freeTimeHoursInput').value);
    if (isNaN(val) || val < 0) return;
    ensureDayEntry(selectedDateISO).freeHours = val;
    saveStudentState(onToast); if (uiState.activeTab === 'logs') renderCalendarView();
    onToast('تایم آزاد ثبت شد.', 'success');
  });

  // کارها
  document.getElementById('quickDashTaskForm').addEventListener('submit', e => {
    e.preventDefault();
    const title = document.getElementById('quickDashTaskTitle').value.trim();
    if (!title) return;
    const category = document.getElementById('quickDashTaskCat').value;
    const dayEntry = ensureDayEntry(selectedDateISO);
    const item = { id: `m-${Date.now()}`, title, category, estMinutes: 30, completed: false };
    dayEntry.tasks.unshift(item);
    if (!uiState.focusTaskId) uiState.focusTaskId = item.id;
    document.getElementById('quickDashTaskTitle').value = '';
    saveStudentState(onToast); renderAllStudent(onToast);
  });

  document.getElementById('manualTaskForm').addEventListener('submit', e => {
    e.preventDefault();
    const title = document.getElementById('newTaskTitle').value.trim();
    if (!title) return;
    const category = document.getElementById('newTaskCategory').value;
    const estMinutes = Number(document.getElementById('newTaskEstMin').value) || 30;
    const dayEntry = ensureDayEntry(selectedDateISO);
    const item = { id: `m-${Date.now()}`, title, category, estMinutes, completed: false };
    dayEntry.tasks.unshift(item);
    if (!uiState.focusTaskId) uiState.focusTaskId = item.id;
    document.getElementById('newTaskTitle').value = '';
    document.getElementById('newTaskEstMin').value = '';
    saveStudentState(onToast); renderAllStudent(onToast);
  });

  function handleTaskClick(e) {
    const toggleId = e.target.closest('[data-toggle-task]')?.dataset.toggleTask;
    const delId = e.target.closest('[data-del-task]')?.dataset.delTask;
    const dayEntry = ensureDayEntry(selectedDateISO);
    if (toggleId) {
      const t = dayEntry.tasks.find(x => x.id === toggleId);
      if (t) {
        t.completed = !t.completed;
        if (t.completed && uiState.focusTaskId === t.id) uiState.focusTaskId = null;
        saveStudentState(onToast); renderAllStudent(onToast);
      }
    } else if (delId) {
      dayEntry.tasks = dayEntry.tasks.filter(x => x.id !== delId);
      if (uiState.focusTaskId === delId) uiState.focusTaskId = null;
      saveStudentState(onToast); renderAllStudent(onToast);
    }
  }
  document.getElementById('taskListContainer').addEventListener('click', handleTaskClick);
  document.getElementById('dashTasksPreviewList').addEventListener('click', handleTaskClick);

  document.querySelectorAll('.cat-filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      uiState.catFilter = btn.dataset.catFilter;
      document.querySelectorAll('.cat-filter-btn').forEach(b => {
        b.className = b.dataset.catFilter === uiState.catFilter
          ? 'cat-filter-btn px-2.5 py-1 rounded-xl text-[11px] font-bold bg-indigo-600 text-white cursor-pointer'
          : 'cat-filter-btn px-2.5 py-1 rounded-xl text-[11px] font-bold bg-slate-200 dark:bg-slate-800 text-slate-400 cursor-pointer';
      });
      renderTasks();
    });
  });

  document.getElementById('clearCompletedBtn').addEventListener('click', () => {
    const dayEntry = ensureDayEntry(selectedDateISO);
    dayEntry.tasks = dayEntry.tasks.filter(t => !t.completed);
    saveStudentState(onToast); renderAllStudent(onToast);
  });

  document.getElementById('copyUnfinishedToTomorrowBtn').addEventListener('click', () => {
    const dayEntry = ensureDayEntry(selectedDateISO);
    const unfinished = dayEntry.tasks.filter(t => !t.completed);
    if (unfinished.length === 0) { onToast('کار انجام‌نشده‌ای وجود ندارد.', 'info'); return; }
    const nextD = isoToDateObj(selectedDateISO);
    nextD.setDate(nextD.getDate() + 1);
    const nextEntry = ensureDayEntry(dateObjToISO(nextD));
    unfinished.forEach((t, idx) => nextEntry.tasks.unshift({ ...t, id: `cp-${Date.now()}-${idx}` }));
    saveStudentState(onToast);
    onToast(`${toPersianDigits(unfinished.length)} کار به روز بعد کپی شد.`, 'success');
  });

  // پارکینگ ایده‌ها
  document.getElementById('quickDashIdeaForm').addEventListener('submit', e => {
    e.preventDefault();
    const inp = document.getElementById('quickDashIdeaInput');
    const text = inp.value.trim();
    if (!text) return;
    getStudentData().ideas.unshift({ id: `id-${Date.now()}`, text, tag: '', createdAtISO: getTodayISO() });
    inp.value = '';
    saveStudentState(onToast); renderIdeas();
    onToast('ایده در پارکینگ ایده‌ها ذخیره شد 💡', 'info');
  });

  document.getElementById('ideaForm').addEventListener('submit', e => {
    e.preventDefault();
    const inp = document.getElementById('ideaInput');
    const tagInp = document.getElementById('ideaTagInput');
    const text = inp.value.trim();
    if (!text) return;
    getStudentData().ideas.unshift({ id: `id-${Date.now()}`, text, tag: tagInp.value.trim(), createdAtISO: getTodayISO() });
    inp.value = ''; tagInp.value = '';
    saveStudentState(onToast); renderIdeas();
    onToast('ایده ثبت شد 💡', 'info');
  });

  document.getElementById('ideaListContainer').addEventListener('click', e => {
    const delId = e.target.closest('[data-del-idea]')?.dataset.delIdea;
    if (!delId) return;
    const pd = getStudentData();
    pd.ideas = pd.ideas.filter(i => i.id !== delId);
    saveStudentState(onToast); renderIdeas();
  });

  // روزشمارها و تقویم
  document.getElementById('countdownForm').addEventListener('submit', e => {
    e.preventDefault();
    const title = document.getElementById('countdownTitleInput').value.trim();
    if (!title) return;
    const jy = Number(document.getElementById('cdJalaliYear').value);
    const jm = Number(document.getElementById('cdJalaliMonth').value);
    const jd = Number(document.getElementById('cdJalaliDay').value);
    getStudentData().countdowns.unshift({ id: `cd-${Date.now()}`, title, targetDate: jalaliToISO(jy, jm, jd) });
    document.getElementById('countdownTitleInput').value = '';
    saveStudentState(onToast); renderCountdowns();
  });

  document.getElementById('countdownGrid').addEventListener('click', e => {
    const delId = e.target.closest('[data-del-cd]')?.dataset.delCd;
    if (!delId) return;
    const pd = getStudentData();
    pd.countdowns = pd.countdowns.filter(c => c.id !== delId);
    saveStudentState(onToast); renderCountdowns();
  });

  document.getElementById('calendarMonthSelect').addEventListener('change', renderCalendarView);

  // ریمایندرها و نوتیفیکیشن‌ها
  document.getElementById('remTypeSelect').addEventListener('change', e => {
    const isInterval = e.target.value === 'interval';
    document.getElementById('remIntervalBox').classList.toggle('hidden', !isInterval);
    document.getElementById('remTimeBox').classList.toggle('hidden', isInterval);
  });

  document.getElementById('testSoundBtn').addEventListener('click', () => {
    playChimeSound(); onToast('صدای یادآور پخش شد 🔔', 'info');
  });

  document.getElementById('reminderForm').addEventListener('submit', e => {
    e.preventDefault();
    const title = document.getElementById('remTitleInput').value.trim();
    if (!title) return;
    const type = document.getElementById('remTypeSelect').value;
    const intervalHours = Number(document.getElementById('remIntervalHours').value) || 2;
    const exactTime = document.getElementById('remExactTime').value || '18:00';
    const days = Array.from(document.querySelectorAll('#remDaysSelector input:checked')).map(c => Number(c.value));

    getStudentData().reminders.unshift({
      id: `rem-${Date.now()}`, title, type, intervalHours, exactTime, days, enabled: true, lastTriggeredAt: Date.now()
    });
    document.getElementById('remTitleInput').value = '';
    saveStudentState(onToast); renderReminders();
    onToast('ریمایندر ثبت شد.', 'success');
  });

  document.getElementById('reminderListContainer').addEventListener('click', e => {
    const togId = e.target.closest('[data-toggle-rem]')?.dataset.toggleRem;
    const delId = e.target.closest('[data-del-rem]')?.dataset.delRem;
    const pd = getStudentData();
    if (togId) {
      const r = pd.reminders.find(x => x.id === togId);
      if (r) { r.enabled = !r.enabled; saveStudentState(onToast); renderReminders(); }
    } else if (delId) {
      pd.reminders = pd.reminders.filter(x => x.id !== delId);
      saveStudentState(onToast); renderReminders();
    }
  });

  document.getElementById('notifListContainer').addEventListener('click', e => {
    const delId = e.target.closest('[data-del-notif]')?.dataset.delNotif;
    if (!delId) return;
    const pd = getStudentData();
    pd.notifications = pd.notifications.filter(n => n.id !== delId);
    saveStudentState(onToast); renderNotifications();
  });

  document.getElementById('clearAllNotifsBtn').addEventListener('click', () => {
    getStudentData().notifications = [];
    saveStudentState(onToast); renderNotifications();
  });

  document.getElementById('dismissLiveBannerBtn').addEventListener('click', () => {
    document.getElementById('liveReminderBanner').classList.add('hidden');
  });

  bindGeminiEvents({
    getSelectedDateISO: () => selectedDateISO,
    ensureDayEntry,
    saveStudent: () => saveStudentState(onToast),
    renderAll: () => renderAllStudent(onToast),
    onToast,
    onOpenSettings
  });
}
