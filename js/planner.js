import {
  JALALI_MONTH_NAMES, PERSIAN_WEEKDAYS, PERSIAN_DAYS_SHORT,
  getTodayISO, isoToDateObj, isoToJalaliObj, jalaliToISO,
  getJalaliMonthDays, dateObjToISO, formatJalaliFull, formatJalaliShort,
  toPersianDigits, escapeHtml, formatMinutesReadable, calcSleepDurationMinutes
} from './jalali.js';
import { store, CATEGORIES, getActiveItems } from './storage.js';
import { getStudentData, getCurrentStudentSubjects, recalcDayStudyMinutes, renderStudySection } from './study.js';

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

function timeToMinutes(hhmm = '') {
  if (!hhmm || !hhmm.includes(':')) return null;
  const [h, m] = hhmm.split(':').map(Number);
  if (isNaN(h) || isNaN(m)) return null;
  return h * 60 + m;
}

export function ensureDayEntry(dateStr = selectedDateISO) {
  const pd = getStudentData();
  if (!pd.dailyLogs[dateStr]) {
    pd.dailyLogs[dateStr] = {
      school: null,
      schoolUpdatedAt: 0,
      sleepTime: '',
      wakeTime: '',
      sleepMinutes: 0,
      sleepUpdatedAt: 0,
      studyMinutes: 0,
      studySessions: [],
      freeHours: 0,
      tasks: [],
      scheduleBlocks: []
    };
  }
  const entry = pd.dailyLogs[dateStr];
  if (!Array.isArray(entry.tasks)) entry.tasks = [];
  if (!Array.isArray(entry.studySessions)) entry.studySessions = [];
  if (!Array.isArray(entry.scheduleBlocks)) entry.scheduleBlocks = [];
  return entry;
}

export function saveStudentState(onToast, immediatePush = false) {
  if (!store.currentUser || store.currentUser.role !== 'student') return Promise.resolve();
  const now = Date.now();
  store.currentUser.updatedAt = now;
  store.currentUser.plannerData.lastUpdated = now;
  store.accountsDB.users[store.currentUser.username] = store.currentUser;
  if (immediatePush) {
    return store.saveAndSync(onToast);
  }
  store.scheduleBackgroundPush(onToast);
  return Promise.resolve();
}

// ساختن بازه‌های زمانی ۲۴ ساعته روز شامل بلوک خودکار مدرسه، خواب و برنامه‌های سفارشی
function buildComputedTimelineBlocks(dayEntry) {
  const pd = getStudentData();
  const schoolStart = pd.schoolStartTime || '07:00';
  const schoolEnd = pd.schoolEndTime || '15:00';
  const blocks = [];

  // ۱. بلوک خودکار خواب
  if (dayEntry.sleepTime && dayEntry.wakeTime) {
    const sMin = timeToMinutes(dayEntry.sleepTime);
    const wMin = timeToMinutes(dayEntry.wakeTime);
    if (sMin !== null && wMin !== null && sMin !== wMin) {
      if (wMin < sMin) {
        // خواب شب قبل تا بیداری امروز (مثلاً 00:00 تا 06:30) و شروع خواب امشب (مثلاً 23:30 تا 24:00)
        if (wMin > 0) {
          blocks.push({
            id: 'auto-sleep-morning',
            start: '00:00',
            end: dayEntry.wakeTime,
            startMin: 0,
            endMin: wMin,
            title: '😴 خواب (بیداری صبح)',
            type: 'sleep',
            auto: true
          });
        }
        blocks.push({
          id: 'auto-sleep-night',
          start: dayEntry.sleepTime,
          end: '24:00',
          startMin: sMin,
          endMin: 1440,
          title: '😴 خواب شب',
          type: 'sleep',
          auto: true
        });
      } else {
        blocks.push({
          id: 'auto-sleep-day',
          start: dayEntry.sleepTime,
          end: dayEntry.wakeTime,
          startMin: sMin,
          endMin: wMin,
          title: '😴 خواب',
          type: 'sleep',
          auto: true
        });
      }
    }
  } else if (dayEntry.sleepTime) {
    const sMin = timeToMinutes(dayEntry.sleepTime);
    if (sMin !== null) {
      blocks.push({
        id: 'auto-sleep-start',
        start: dayEntry.sleepTime,
        end: '24:00',
        startMin: sMin,
        endMin: 1440,
        title: `😴 شروع خواب از ${toPersianDigits(dayEntry.sleepTime)}`,
        type: 'sleep',
        auto: true
      });
    }
  }

  // ۲. بلوک خودکار مدرسه (پیش‌فرض ۰۷:۰۰ تا ۱۵:۰۰ و قابل تغییر)
  if (dayEntry.school === true) {
    const scStartMin = timeToMinutes(schoolStart) ?? 420;
    const scEndMin = timeToMinutes(schoolEnd) ?? 900;
    if (scEndMin > scStartMin) {
      blocks.push({
        id: 'auto-school',
        start: schoolStart,
        end: schoolEnd,
        startMin: scStartMin,
        endMin: scEndMin,
        title: '🏫 مدرسه',
        type: 'school',
        auto: true
      });
    }
  }

  // ۳. بلوک‌های سفارشی کاربر برای همان روز
  getActiveItems(dayEntry.scheduleBlocks).forEach(b => {
    const bStart = timeToMinutes(b.start);
    const bEnd = timeToMinutes(b.end);
    if (bStart !== null && bEnd !== null && bEnd > bStart) {
      blocks.push({
        id: b.id,
        start: b.start,
        end: b.end,
        startMin: bStart,
        endMin: bEnd,
        title: b.title,
        type: b.type || 'custom',
        auto: false
      });
    }
  });

  blocks.sort((a, b) => a.startMin - b.startMin);
  return blocks;
}

function renderDailyScheduleView() {
  const pd = getStudentData();
  const dayEntry = ensureDayEntry(selectedDateISO);
  const schoolStart = pd.schoolStartTime || '07:00';
  const schoolEnd = pd.schoolEndTime || '15:00';

  const startInp = document.getElementById('schoolStartTimeInput');
  const endInp = document.getElementById('schoolEndTimeInput');
  if (startInp) startInp.value = schoolStart;
  if (endInp) endInp.value = schoolEnd;

  const dateLabel = selectedDateISO === getTodayISO() ? 'امروز' : formatJalaliFull(selectedDateISO);
  const tabTitle = document.getElementById('scheduleTabDateLabel');
  if (tabTitle) tabTitle.textContent = dateLabel;

  const blocks = buildComputedTimelineBlocks(dayEntry);

  // محاسبه مجموع ساعات پر و خالی در ۲۴ ساعت
  const occupied = new Uint8Array(1440);
  blocks.forEach(b => {
    const s = Math.max(0, Math.min(1440, b.startMin));
    const e = Math.max(0, Math.min(1440, b.endMin));
    for (let m = s; m < e; m++) occupied[m] = 1;
  });
  let busyMins = 0;
  for (let m = 0; m < 1440; m++) if (occupied[m]) busyMins++;
  const freeMins = 1440 - busyMins;

  const busySummaryEl = document.getElementById('scheduleBusySummaryText');
  const freeSummaryEl = document.getElementById('scheduleFreeSummaryText');
  if (busySummaryEl) busySummaryEl.textContent = formatMinutesReadable(busyMins);
  if (freeSummaryEl) freeSummaryEl.textContent = formatMinutesReadable(freeMins);

  // پیش‌نمایش در داشبورد
  const dashPreview = document.getElementById('dashSchedulePreviewList');
  if (dashPreview) {
    if (blocks.length === 0) {
      dashPreview.innerHTML = '<p class="text-[11px] text-slate-400">هنوز بازه‌ای برای امروز پر نشده است.</p>';
    } else {
      dashPreview.innerHTML = blocks.slice(0, 4).map(b => {
        const badgeCls = b.type === 'school'
          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
          : (b.type === 'sleep'
            ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30'
            : 'bg-amber-500/15 text-amber-300 border-amber-500/30');
        return `
          <div class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border text-xs ${badgeCls}">
            <span class="font-bold truncate">${escapeHtml(b.title)}</span>
            <span class="font-black tabular-nums shrink-0" dir="ltr">${toPersianDigits(b.start)} - ${toPersianDigits(b.end)}</span>
          </div>
        `;
      }).join('');
    }
  }

  // لیست بلوک‌های فعال امروز در تب برنامه ۲۴ ساعته
  const blocksListEl = document.getElementById('scheduleBlocksListContainer');
  if (blocksListEl) {
    if (blocks.length === 0) {
      blocksListEl.innerHTML = '<p class="text-xs text-slate-400 text-center py-4">کل ۲۴ ساعت این روز فعلاً خالی است.</p>';
    } else {
      blocksListEl.innerHTML = blocks.map(b => {
        const styleMap = {
          school: 'bg-emerald-500/10 border-emerald-500/35 text-emerald-300',
          sleep: 'bg-indigo-500/10 border-indigo-500/35 text-indigo-300',
          study: 'bg-sky-500/10 border-sky-500/35 text-sky-300',
          custom: 'bg-amber-500/10 border-amber-500/35 text-amber-300'
        };
        const cls = styleMap[b.type] || styleMap.custom;
        return `
          <li class="p-3 rounded-2xl border ${cls} flex items-center justify-between gap-3">
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-2">
                <span class="text-xs sm:text-sm font-extrabold">${escapeHtml(b.title)}</span>
                ${b.auto ? '<span class="text-[10px] px-2 py-0.5 rounded-full bg-white/10 text-slate-300 font-bold">خودکار</span>' : ''}
              </div>
              <p class="text-[11px] opacity-80 mt-0.5" dir="ltr">
                ${toPersianDigits(b.start)} تا ${toPersianDigits(b.end)} (${formatMinutesReadable(b.endMin - b.startMin)})
              </p>
            </div>
            ${!b.auto ? `
              <button type="button" data-del-schedule-block="${b.id}" class="text-xs text-slate-400 hover:text-rose-400 px-2 py-1 cursor-pointer">✕</button>
            ` : ''}
          </li>
        `;
      }).join('');
    }
  }

  // جدول ۲۴ ساعته ساعت‌به‌ساعت (۰۰:۰۰ تا ۲۴:۰۰)
  const hourlyGrid = document.getElementById('hourly24TimelineContainer');
  if (hourlyGrid) {
    const rowsHtml = [];
    for (let hour = 0; hour < 24; hour++) {
      const hStart = hour * 60;
      const hEnd = (hour + 1) * 60;
      const hLabel = `${String(hour).padStart(2, '0')}:00`;
      const overlapping = blocks.filter(b => b.startMin < hEnd && b.endMin > hStart);

      let slotContent = '<span class="text-[11px] text-slate-500">آزاد</span>';
      let rowBg = 'bg-slate-100/40 dark:bg-slate-800/30 border-slate-200/40 dark:border-slate-800/70';

      if (overlapping.length > 0) {
        const primary = overlapping[0];
        if (primary.type === 'school') {
          rowBg = 'bg-emerald-500/12 border-emerald-500/35';
        } else if (primary.type === 'sleep') {
          rowBg = 'bg-indigo-500/12 border-indigo-500/35';
        } else if (primary.type === 'study') {
          rowBg = 'bg-sky-500/12 border-sky-500/35';
        } else {
          rowBg = 'bg-amber-500/12 border-amber-500/35';
        }

        slotContent = overlapping.map(b => `
          <span class="inline-flex items-center gap-1.5 text-xs font-extrabold">
            <span>${escapeHtml(b.title)}</span>
            <span class="text-[10px] opacity-75" dir="ltr">(${toPersianDigits(b.start)} - ${toPersianDigits(b.end)})</span>
          </span>
        `).join(' • ');
      }

      rowsHtml.push(`
        <div class="flex items-center gap-3 px-3 py-2 rounded-xl border ${rowBg}">
          <span dir="ltr" class="w-14 text-xs font-black tabular-nums text-slate-400 shrink-0">${toPersianDigits(hLabel)}</span>
          <div class="flex-1 min-w-0 truncate">${slotContent}</div>
        </div>
      `);
    }
    hourlyGrid.innerHTML = rowsHtml.join('');
  }
}

export function pushNotification(title, playAudio = true, onToast) {
  if (!store.currentUser || store.currentUser.role !== 'student') return;
  const pd = getStudentData();
  const now = new Date();
  const timeStr = `${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`;
  pd.notifications.unshift({
    id: `nt-${Date.now()}-${Math.random().toString(36).slice(2,6)}`,
    title, time: timeStr, jalaliDate: formatJalaliShort(getTodayISO()), read: false, updatedAt: Date.now()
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
  if (now.seconds === 0 || now.getSeconds() === 30) {
    const dayOfWeek = now.getDay();
    const currentHHMM = `${hh}:${mm}`;
    const nowMs = Date.now();
    getActiveItems(pd.reminders).forEach(rem => {
      if (!rem.enabled || !Array.isArray(rem.days) || !rem.days.includes(dayOfWeek)) return;
      if (rem.type === 'time') {
        if (rem.exactTime === currentHHMM && (nowMs - (rem.lastTriggeredAt || 0) > 65000)) {
          rem.lastTriggeredAt = nowMs;
          rem.updatedAt = nowMs;
          pushNotification(rem.title, true, onToast);
        }
      } else if (rem.type === 'interval') {
        const intervalMs = (Number(rem.intervalHours) || 2) * 3600 * 1000;
        if (!rem.lastTriggeredAt) rem.lastTriggeredAt = nowMs;
        else if (nowMs - rem.lastTriggeredAt >= intervalMs) {
          rem.lastTriggeredAt = nowMs;
          rem.updatedAt = nowMs;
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
    const hasTasks = entry && getActiveItems(entry.tasks).length > 0;
    const hasActivity = entry && (hasTasks || entry.school !== null || entry.studyMinutes > 0 || entry.sleepMinutes > 0);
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
  const pending = getActiveItems(dayEntry.tasks).filter(t => !t.completed);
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
    badge.textContent = `می‌رم (${toPersianDigits(pd.schoolStartTime || '07:00')} تا ${toPersianDigits(pd.schoolEndTime || '15:00')})`;
    badge.className = 'text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400';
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
      renderDailyScheduleView();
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
  const tasks = getActiveItems(dayEntry.tasks);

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
  const activeIdeas = getActiveItems(pd.ideas);
  const dashUl = document.getElementById('dashIdeasPreviewList');
  dashUl.innerHTML = '';
  if (activeIdeas.length === 0) {
    dashUl.innerHTML = '<p class="text-xs text-slate-400 text-center py-3">ایده‌ای ثبت نشده.</p>';
  } else {
    activeIdeas.slice(0, 4).forEach(idea => {
      const li = document.createElement('li');
      li.className = 'p-2 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs font-medium truncate';
      li.textContent = `💡 ${idea.text}`;
      dashUl.appendChild(li);
    });
  }

  const ul = document.getElementById('ideaListContainer');
  ul.innerHTML = '';
  if (activeIdeas.length === 0) {
    ul.innerHTML = '<p class="text-xs text-slate-400 text-center py-6 col-span-full">هنوز ایده‌ای در بانک ایده‌ها ذخیره نشده است.</p>';
    return;
  }
  activeIdeas.forEach(idea => {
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
  const activeCds = getActiveItems(pd.countdowns);
  const today = isoToDateObj(getTodayISO());

  const dashCd = document.getElementById('dashCountdownsPreview');
  dashCd.innerHTML = '';
  if (activeCds.length === 0) {
    dashCd.innerHTML = '<p class="text-[11px] text-slate-400">روزشماری نیست.</p>';
  } else {
    activeCds.slice(0, 2).forEach(cd => {
      const diff = Math.ceil((isoToDateObj(cd.targetDate) - today) / (1000 * 60 * 60 * 24));
      const div = document.createElement('div');
      div.className = 'flex items-center justify-between text-xs p-2 rounded-xl bg-indigo-500/10';
      div.innerHTML = `<span class="font-bold truncate">${escapeHtml(cd.title)}</span><span class="font-black text-indigo-400 shrink-0">${diff >= 0 ? toPersianDigits(diff) + ' روز' : 'گذشت'}</span>`;
      dashCd.appendChild(div);
    });
  }

  const grid = document.getElementById('countdownGrid');
  grid.innerHTML = '';
  if (activeCds.length === 0) {
    grid.innerHTML = '<p class="text-xs text-slate-400 col-span-full">روزشماری ثبت نشده است.</p>';
    return;
  }
  activeCds.forEach(cd => {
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
              const activeT = getActiveItems(lg.tasks);
              const tCount = activeT.length;
              const tDone = activeT.filter(t => t.completed).length;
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
  const activeReminders = getActiveItems(pd.reminders);
  const dashRem = document.getElementById('dashRemindersPreview');
  dashRem.innerHTML = '';
  const enabledRems = activeReminders.filter(r => r.enabled);
  if (enabledRems.length === 0) {
    dashRem.innerHTML = '<p class="text-[11px] text-slate-400">ریمایندر فعالی نیست.</p>';
  } else {
    enabledRems.slice(0, 2).forEach(rem => {
      const div = document.createElement('div');
      div.className = 'flex items-center justify-between text-xs p-2 rounded-xl bg-slate-100 dark:bg-slate-800/70';
      div.innerHTML = `<span class="truncate font-bold">${escapeHtml(rem.title)}</span><span class="text-[10px] text-indigo-400 shrink-0">${rem.type === 'interval' ? 'هر ' + toPersianDigits(rem.intervalHours) + 'س' : toPersianDigits(rem.exactTime)}</span>`;
      dashRem.appendChild(div);
    });
  }

  const ul = document.getElementById('reminderListContainer');
  ul.innerHTML = '';
  if (activeReminders.length === 0) {
    ul.innerHTML = '<p class="text-xs text-slate-400 text-center py-4">ریمایندری ثبت نشده است.</p>';
    return;
  }
  activeReminders.forEach(rem => {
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
  const activeNotifs = getActiveItems(pd.notifications);
  const ul = document.getElementById('notifListContainer');
  const badge = document.getElementById('notifBadgeCount');
  const unread = activeNotifs.filter(n => !n.read).length;

  if (unread > 0) {
    badge.classList.remove('hidden');
    badge.textContent = toPersianDigits(unread);
  } else {
    badge.classList.add('hidden');
  }

  ul.innerHTML = '';
  if (activeNotifs.length === 0) {
    ul.innerHTML = '<p class="text-xs text-slate-400 text-center py-6">نوتیفیکیشنی وجود ندارد.</p>';
    return;
  }

  activeNotifs.forEach(nt => {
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
  const shareEl = document.getElementById('studentShareCodeDisplay');
  if (shareEl) shareEl.textContent = store.currentUser.shareCode || '';

  const dayEntry = ensureDayEntry(selectedDateISO);
  renderDaySwitcherAndCalDrawer();
  renderNowFocus();
  renderSchoolCard(onToast);
  renderSleepAndFreeTime();
  renderDailyScheduleView();
  renderStudySection(dayEntry);
  renderTasks();
  renderIdeas();
  renderCountdowns();
  if (uiState.activeTab === 'logs') renderCalendarView();
  renderReminders();
  renderNotifications();
}

export function bindPlannerEvents({ onToast }) {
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
      if (btn.dataset.mainTab === 'schedule') renderDailyScheduleView();
    });
  });
  document.querySelectorAll('[data-jump-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      switchMainTab(btn.dataset.jumpTab);
      if (btn.dataset.jumpTab === 'logs') renderCalendarView();
      if (btn.dataset.jumpTab === 'schedule') renderDailyScheduleView();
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
    const now = Date.now();
    getStudentData().notifications.forEach(n => {
      n.read = true;
      n.updatedAt = now;
    });
    saveStudentState(onToast);
    renderNotifications();
    switchMainTab('reminders');
  });

  document.getElementById('manualSyncNowBtn').addEventListener('click', async () => {
    saveStudentState(onToast, false);
    const ok = await store.syncWithSupabase(onToast, true);
    renderAllStudent(onToast);
    if (ok) {
      onToast('تغییرات شما ذخیره و همگام‌سازی شد ✓', 'success');
    }
  });

  // سیستم برنامه ۲۴ ساعته روزانه (تنظیم ساعات مدرسه + افزودن/حذف بلوک زمانی)
  document.getElementById('schoolHoursConfigForm')?.addEventListener('submit', e => {
    e.preventDefault();
    const sTime = document.getElementById('schoolStartTimeInput').value || '07:00';
    const eTime = document.getElementById('schoolEndTimeInput').value || '15:00';
    const sMin = timeToMinutes(sTime);
    const eMin = timeToMinutes(eTime);
    if (sMin === null || eMin === null || eMin <= sMin) {
      onToast('ساعت پایان مدرسه باید بعد از ساعت شروع باشد.', 'error');
      return;
    }
    const pd = getStudentData();
    pd.schoolStartTime = sTime;
    pd.schoolEndTime = eTime;
    saveStudentState(onToast);
    renderSchoolCard(onToast);
    renderDailyScheduleView();
    onToast(`ساعات مدرسه روی ${toPersianDigits(sTime)} تا ${toPersianDigits(eTime)} تنظیم شد ✓`, 'success');
  });

  document.getElementById('addScheduleBlockForm')?.addEventListener('submit', e => {
    e.preventDefault();
    const title = document.getElementById('schedBlockTitleInput').value.trim();
    const start = document.getElementById('schedBlockStartInput').value;
    const end = document.getElementById('schedBlockEndInput').value;
    const type = document.getElementById('schedBlockTypeSelect').value || 'custom';

    const sMin = timeToMinutes(start);
    const eMin = timeToMinutes(end);
    if (!title) return;
    if (sMin === null || eMin === null || eMin <= sMin) {
      onToast('ساعت پایان باید بزرگ‌تر از ساعت شروع باشد.', 'error');
      return;
    }

    const dayEntry = ensureDayEntry(selectedDateISO);
    const now = Date.now();
    dayEntry.scheduleBlocks.push({
      id: `sb-${now}-${Math.random().toString(36).slice(2,5)}`,
      title,
      start,
      end,
      type,
      updatedAt: now
    });
    document.getElementById('schedBlockTitleInput').value = '';
    saveStudentState(onToast);
    renderDailyScheduleView();
    onToast('بازه زمانی به برنامه امروز اضافه شد ✓', 'success');
  });

  document.getElementById('scheduleBlocksListContainer')?.addEventListener('click', e => {
    const delId = e.target.closest('[data-del-schedule-block]')?.dataset.delScheduleBlock;
    if (!delId) return;
    const dayEntry = ensureDayEntry(selectedDateISO);
    const now = Date.now();
    const target = dayEntry.scheduleBlocks.find(b => b.id === delId);
    if (target) {
      target.deleted = true;
      target.deletedAt = now;
      target.updatedAt = now;
    }
    saveStudentState(onToast);
    renderDailyScheduleView();
    onToast('بازه زمانی حذف شد.', 'info');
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
    const t = getActiveItems(ensureDayEntry(selectedDateISO).tasks).find(x => x.id === taskId);
    if (!t) return;
    t.completed = true;
    t.updatedAt = Date.now();
    if (uiState.focusTaskId === taskId) uiState.focusTaskId = null;
    saveStudentState(onToast);
    renderAllStudent(onToast);
    onToast('انجام شد 👏', 'success');
  });

  document.getElementById('skipCurrentTaskBtn').addEventListener('click', () => {
    const pending = getActiveItems(ensureDayEntry(selectedDateISO).tasks).filter(t => !t.completed);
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
    renderDailyScheduleView();
    if (uiState.activeTab === 'logs') renderCalendarView();
    saveStudentState(onToast);
  });
  document.getElementById('schoolSkipBtn').addEventListener('click', () => {
    const log = ensureDayEntry(selectedDateISO);
    log.school = false;
    log.schoolUpdatedAt = Date.now();
    renderSchoolCard(onToast);
    renderDailyScheduleView();
    if (uiState.activeTab === 'logs') renderCalendarView();
    saveStudentState(onToast);
  });

  // خواب و بیداری + همگام‌سازی خودکار با برنامه ۲۴ ساعته
  document.getElementById('sleepNowBtn').addEventListener('click', () => {
    const now = new Date();
    const hhmm = `${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`;
    const log = ensureDayEntry(selectedDateISO);
    log.sleepTime = hhmm;
    log.sleepUpdatedAt = Date.now();
    saveStudentState(onToast); renderSleepAndFreeTime(); renderDailyScheduleView(); if (uiState.activeTab === 'logs') renderCalendarView();
    onToast(`ساعت خواب ثبت شد: ${toPersianDigits(hhmm)}`, 'info');
  });

  document.getElementById('wakeNowBtn').addEventListener('click', () => {
    const now = new Date();
    const hhmm = `${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`;
    const log = ensureDayEntry(selectedDateISO);
    log.wakeTime = hhmm;
    if (log.sleepTime) log.sleepMinutes = calcSleepDurationMinutes(log.sleepTime, log.wakeTime);
    log.sleepUpdatedAt = Date.now();
    saveStudentState(onToast); renderSleepAndFreeTime(); renderDailyScheduleView(); if (uiState.activeTab === 'logs') renderCalendarView();
    onToast(`ساعت بیداری ثبت شد: ${toPersianDigits(hhmm)}`, 'success');
  });

  document.getElementById('saveManualSleepBtn').addEventListener('click', () => {
    const s = document.getElementById('manualSleepTime').value;
    const w = document.getElementById('manualWakeTime').value;
    const log = ensureDayEntry(selectedDateISO);
    log.sleepTime = s; log.wakeTime = w;
    log.sleepMinutes = calcSleepDurationMinutes(s, w);
    log.sleepUpdatedAt = Date.now();
    saveStudentState(onToast); renderSleepAndFreeTime(); renderDailyScheduleView(); if (uiState.activeTab === 'logs') renderCalendarView();
    onToast('ساعت خواب و بیداری ذخیره شد.', 'success');
  });

  document.getElementById('resetSleepBtn').addEventListener('click', () => {
    const log = ensureDayEntry(selectedDateISO);
    log.sleepTime = ''; log.wakeTime = ''; log.sleepMinutes = 0;
    log.sleepUpdatedAt = Date.now();
    saveStudentState(onToast); renderSleepAndFreeTime(); renderDailyScheduleView(); if (uiState.activeTab === 'logs') renderCalendarView();
    onToast('ساعت خواب و بیداری این روز ریست شد ↺', 'info');
  });

  // درس و مطالعه (متناسب با پایه تحصیلی کاربر)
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
    const subjects = getCurrentStudentSubjects();
    const sub = subjects.find(s => s.id === document.getElementById('dashStudySubjectSelect').value) || subjects[0];
    const studyType = document.getElementById('dashStudyTypeSelect').value;
    const minutes = Number(document.getElementById('dashStudyMinutesInput').value);
    const topic = document.getElementById('dashStudyTopicInput').value.trim();
    if (!minutes || minutes < 1) return;

    const now = Date.now();
    const log = ensureDayEntry(selectedDateISO);
    log.studySessions.unshift({ id: `st-${now}`, subjectId: sub.id, subjectName: sub.name, studyType, minutes, testCount: 0, topic, updatedAt: now });
    recalcDayStudyMinutes(log);
    document.getElementById('dashStudyMinutesInput').value = '';
    document.getElementById('dashStudyTopicInput').value = '';
    saveStudentState(onToast); renderStudySection(log); if (uiState.activeTab === 'logs') renderCalendarView();
    onToast(`${toPersianDigits(minutes)} دقیقه ${sub.name} ثبت شد 📚`, 'success');
  });

  document.getElementById('fullStudyLogForm').addEventListener('submit', e => {
    e.preventDefault();
    const subjects = getCurrentStudentSubjects();
    const sub = subjects.find(s => s.id === document.getElementById('fullStudySubjectSelect').value) || subjects[0];
    const studyType = document.getElementById('fullStudyTypeSelect').value;
    const minutes = Number(document.getElementById('fullStudyMinutesInput').value);
    const testCount = Number(document.getElementById('fullStudyCountInput').value) || 0;
    const topic = document.getElementById('fullStudyTopicInput').value.trim();
    if (!minutes || minutes < 1) return;

    const now = Date.now();
    const log = ensureDayEntry(selectedDateISO);
    log.studySessions.unshift({ id: `st-${now}`, subjectId: sub.id, subjectName: sub.name, studyType, minutes, testCount, topic, updatedAt: now });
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

    const subjects = getCurrentStudentSubjects();
    const sub = subjects.find(s => s.id === document.getElementById('swSubjectSelect').value) || subjects[0];
    const studyType = document.getElementById('swTypeSelect').value;
    const topic = document.getElementById('swTopicInput').value.trim();

    const now = Date.now();
    const log = ensureDayEntry(selectedDateISO);
    log.studySessions.unshift({ id: `st-${now}`, subjectId: sub.id, subjectName: sub.name, studyType, minutes: mins, testCount: 0, topic, updatedAt: now });
    recalcDayStudyMinutes(log);
    document.getElementById('swTopicInput').value = '';
    saveStudentState(onToast); renderStudySection(log); if (uiState.activeTab === 'logs') renderCalendarView();
    onToast(`${toPersianDigits(mins)} دقیقه ${sub.name} ثبت شد ✓`, 'success');
  });

  document.getElementById('studySessionsListContainer').addEventListener('click', e => {
    const delId = e.target.closest('[data-del-study-ses]')?.dataset.delStudySes;
    if (!delId) return;
    const log = ensureDayEntry(selectedDateISO);
    const now = Date.now();
    const ses = log.studySessions.find(s => s.id === delId);
    if (ses) {
      ses.deleted = true;
      ses.deletedAt = now;
      ses.updatedAt = now;
    }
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

  // کارها (با حفظ حذف و تغییر پس از رفرش)
  document.getElementById('quickDashTaskForm').addEventListener('submit', e => {
    e.preventDefault();
    const title = document.getElementById('quickDashTaskTitle').value.trim();
    if (!title) return;
    const category = document.getElementById('quickDashTaskCat').value;
    const dayEntry = ensureDayEntry(selectedDateISO);
    const now = Date.now();
    const item = { id: `m-${now}`, title, category, estMinutes: 30, completed: false, updatedAt: now };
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
    const now = Date.now();
    const item = { id: `m-${now}`, title, category, estMinutes, completed: false, updatedAt: now };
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
    const now = Date.now();
    if (toggleId) {
      const t = dayEntry.tasks.find(x => x.id === toggleId && !x.deleted);
      if (t) {
        t.completed = !t.completed;
        t.updatedAt = now;
        if (t.completed && uiState.focusTaskId === t.id) uiState.focusTaskId = null;
        saveStudentState(onToast); renderAllStudent(onToast);
      }
    } else if (delId) {
      const t = dayEntry.tasks.find(x => x.id === delId);
      if (t) {
        t.deleted = true;
        t.deletedAt = now;
        t.updatedAt = now;
      }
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
    const now = Date.now();
    dayEntry.tasks.forEach(t => {
      if (t.completed && !t.deleted) {
        t.deleted = true;
        t.deletedAt = now;
        t.updatedAt = now;
      }
    });
    saveStudentState(onToast); renderAllStudent(onToast);
  });

  document.getElementById('copyUnfinishedToTomorrowBtn').addEventListener('click', () => {
    const dayEntry = ensureDayEntry(selectedDateISO);
    const unfinished = getActiveItems(dayEntry.tasks).filter(t => !t.completed);
    if (unfinished.length === 0) { onToast('کار انجام‌نشده‌ای وجود ندارد.', 'info'); return; }
    const nextD = isoToDateObj(selectedDateISO);
    nextD.setDate(nextD.getDate() + 1);
    const nextEntry = ensureDayEntry(dateObjToISO(nextD));
    const now = Date.now();
    unfinished.forEach((t, idx) => nextEntry.tasks.unshift({ ...t, id: `cp-${now}-${idx}`, updatedAt: now }));
    saveStudentState(onToast);
    onToast(`${toPersianDigits(unfinished.length)} کار به روز بعد کپی شد.`, 'success');
  });

  // پارکینگ ایده‌ها (با حفظ افزودن و حذف پس از رفرش)
  document.getElementById('quickDashIdeaForm').addEventListener('submit', e => {
    e.preventDefault();
    const inp = document.getElementById('quickDashIdeaInput');
    const text = inp.value.trim();
    if (!text) return;
    const now = Date.now();
    getStudentData().ideas.unshift({ id: `id-${now}`, text, tag: '', createdAtISO: getTodayISO(), updatedAt: now });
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
    const now = Date.now();
    getStudentData().ideas.unshift({ id: `id-${now}`, text, tag: tagInp.value.trim(), createdAtISO: getTodayISO(), updatedAt: now });
    inp.value = ''; tagInp.value = '';
    saveStudentState(onToast); renderIdeas();
    onToast('ایده ثبت شد 💡', 'info');
  });

  document.getElementById('ideaListContainer').addEventListener('click', e => {
    const delId = e.target.closest('[data-del-idea]')?.dataset.delIdea;
    if (!delId) return;
    const pd = getStudentData();
    const now = Date.now();
    const target = pd.ideas.find(i => i.id === delId);
    if (target) {
      target.deleted = true;
      target.deletedAt = now;
      target.updatedAt = now;
    }
    saveStudentState(onToast); renderIdeas();
  });

  // روزشمارها (با حفظ افزودن و حذف پس از رفرش)
  document.getElementById('countdownForm').addEventListener('submit', e => {
    e.preventDefault();
    const title = document.getElementById('countdownTitleInput').value.trim();
    if (!title) return;
    const jy = Number(document.getElementById('cdJalaliYear').value);
    const jm = Number(document.getElementById('cdJalaliMonth').value);
    const jd = Number(document.getElementById('cdJalaliDay').value);
    const now = Date.now();
    getStudentData().countdowns.unshift({ id: `cd-${now}`, title, targetDate: jalaliToISO(jy, jm, jd), updatedAt: now });
    document.getElementById('countdownTitleInput').value = '';
    saveStudentState(onToast); renderCountdowns();
  });

  document.getElementById('countdownGrid').addEventListener('click', e => {
    const delId = e.target.closest('[data-del-cd]')?.dataset.delCd;
    if (!delId) return;
    const pd = getStudentData();
    const now = Date.now();
    const target = pd.countdowns.find(c => c.id === delId);
    if (target) {
      target.deleted = true;
      target.deletedAt = now;
      target.updatedAt = now;
    }
    saveStudentState(onToast); renderCountdowns();
  });

  document.getElementById('calendarMonthSelect').addEventListener('change', renderCalendarView);

  // ریمایندرها و نوتیفیکیشن‌ها (با حفظ افزودن، تغییر وضعیت و حذف پس از رفرش)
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
    const now = Date.now();

    getStudentData().reminders.unshift({
      id: `rem-${now}`, title, type, intervalHours, exactTime, days, enabled: true, lastTriggeredAt: now, updatedAt: now
    });
    document.getElementById('remTitleInput').value = '';
    saveStudentState(onToast); renderReminders();
    onToast('ریمایندر ثبت شد.', 'success');
  });

  document.getElementById('reminderListContainer').addEventListener('click', e => {
    const togId = e.target.closest('[data-toggle-rem]')?.dataset.toggleRem;
    const delId = e.target.closest('[data-del-rem]')?.dataset.delRem;
    const pd = getStudentData();
    const now = Date.now();
    if (togId) {
      const r = pd.reminders.find(x => x.id === togId && !x.deleted);
      if (r) {
        r.enabled = !r.enabled;
        r.updatedAt = now;
        saveStudentState(onToast); renderReminders();
      }
    } else if (delId) {
      const r = pd.reminders.find(x => x.id === delId);
      if (r) {
        r.deleted = true;
        r.deletedAt = now;
        r.updatedAt = now;
      }
      saveStudentState(onToast); renderReminders();
    }
  });

  document.getElementById('notifListContainer').addEventListener('click', e => {
    const delId = e.target.closest('[data-del-notif]')?.dataset.delNotif;
    if (!delId) return;
    const pd = getStudentData();
    const now = Date.now();
    const n = pd.notifications.find(x => x.id === delId);
    if (n) {
      n.deleted = true;
      n.deletedAt = now;
      n.updatedAt = now;
    }
    saveStudentState(onToast); renderNotifications();
  });

  document.getElementById('clearAllNotifsBtn').addEventListener('click', () => {
    const pd = getStudentData();
    const now = Date.now();
    pd.notifications.forEach(n => {
      if (!n.deleted) {
        n.deleted = true;
        n.deletedAt = now;
        n.updatedAt = now;
      }
    });
    saveStudentState(onToast); renderNotifications();
  });

  document.getElementById('dismissLiveBannerBtn').addEventListener('click', () => {
    document.getElementById('liveReminderBanner').classList.add('hidden');
  });
}
