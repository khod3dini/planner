import {
  JALALI_MONTH_NAMES, PERSIAN_WEEKDAYS, PERSIAN_DAYS_SHORT,
  getTodayISO, isoToDateObj, isoToJalaliObj, jalaliToISO,
  getJalaliMonthDays, dateObjToISO, formatJalaliFull, formatJalaliShort,
  toPersianDigits, escapeHtml, formatMinutesReadable, calcSleepDurationMinutes
} from './jalali.js';
import {
  store, BASE_CATEGORIES, EMOJI_CHOICES, COLOR_PALETTES, PRIORITY_LEVELS,
  getActiveItems
} from './storage.js';
import {
  getStudentData, getCurrentStudentSubjects, getDayStudyGoalMinutes,
  recalcDayStudyMinutes, renderStudySection
} from './study.js';
import { getGlobalNotificationsForUser } from './auth.js';

let selectedDateISO = getTodayISO();
let calDrawerYM = (() => {
  const j = isoToJalaliObj(getTodayISO());
  return { jy: j.jy, jm: j.jm };
})();

let annualLogState = (() => {
  const j = isoToJalaliObj(getTodayISO());
  return { jy: j.jy, selectedJm: null };
})();

let uiState = {
  activeTab: 'dashboard',
  catFilter: 'all',
  studySubFilter: 'all',
  taskSortBy: 'priority',
  focusTaskId: null,
  completingStudyPlanId: null,
  selectedScheduleTaskId: null,
  selectedEmoji: '🎯',
  pendingDeleteTask: null
};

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

export function getAllUserCategoriesMap() {
  const pd = getStudentData();
  const map = { ...BASE_CATEGORIES };
  getActiveItems(pd.customCategories).forEach(cc => {
    const pal = COLOR_PALETTES[cc.color] || COLOR_PALETTES.indigo;
    map[cc.id] = {
      id: cc.id,
      name: cc.name,
      icon: cc.icon || '🎯',
      color: cc.color || 'indigo',
      badge: pal.badge,
      isCustom: true
    };
  });
  return map;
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
      plannedSleepStart: '',
      plannedSleepEnd: '',
      plannedSleepUpdatedAt: 0,
      studyGoalMinutes: null,
      studyGoalUpdatedAt: 0,
      studyMinutes: 0,
      studySessions: [],
      studyPlan: [],
      freeHours: 0,
      tasks: [],
      scheduleBlocks: []
    };
  }
  const entry = pd.dailyLogs[dateStr];
  if (!Array.isArray(entry.tasks)) entry.tasks = [];
  if (!Array.isArray(entry.studySessions)) entry.studySessions = [];
  if (!Array.isArray(entry.studyPlan)) entry.studyPlan = [];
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

function addStudyPlanAndLinkedTask(dayEntry, { subjectId, subjectName, studyType, plannedMinutes, topic }) {
  const now = Date.now();
  const planId = `sp-${now}-${Math.random().toString(36).slice(2, 5)}`;
  const taskId = `tk-${now}-${Math.random().toString(36).slice(2, 5)}`;
  const minsVal = Number(plannedMinutes) || 0;

  const planItem = {
    id: planId,
    linkedTaskId: taskId,
    subjectId,
    subjectName,
    studyType: studyType || 'مطالعه',
    plannedMinutes: minsVal,
    actualMinutes: 0,
    testCount: 0,
    topic: topic || '',
    status: 'pending',
    updatedAt: now
  };

  const taskTitle = `${subjectName} (${studyType || 'مطالعه'})${topic ? ` — ${topic}` : ''}`;
  const taskItem = {
    id: taskId,
    linkedStudyPlanId: planId,
    subjectId,
    subjectName,
    title: taskTitle,
    category: 'study',
    priority: 4,
    estMinutes: minsVal,
    status: 'pending',
    completed: false,
    updatedAt: now
  };

  dayEntry.studyPlan.unshift(planItem);
  dayEntry.tasks.unshift(taskItem);
  return { planItem, taskItem };
}

function addDailyTaskToDay(dayEntry, { title, category, priority, estMinutes, repeatDaily = false, recurrenceId = '' }) {
  const now = Date.now();
  const item = {
    id: `m-${now}-${Math.random().toString(36).slice(2, 5)}`,
    title,
    category,
    priority: Number(priority) || 2,
    estMinutes: Number(estMinutes) || 0,
    repeatDaily: Boolean(repeatDaily),
    recurrenceId: recurrenceId || '',
    status: 'pending',
    completed: false,
    updatedAt: now
  };
  dayEntry.tasks.unshift(item);
  return item;
}

// ==================== سیستم برنامه روزمره (جدول ۲۴ ساعته جمع‌وجور و دقیق با ۵ زمان) ====================
function buildComputedDailySchedule(dayEntry) {
  const pd = getStudentData();
  const schoolStart = pd.schoolStartTime || '07:00';
  const schoolEnd = pd.schoolEndTime || '15:00';
  const blocks = [];

  if (dayEntry.plannedSleepStart && dayEntry.plannedSleepEnd) {
    const sMin = timeToMinutes(dayEntry.plannedSleepStart);
    const eMin = timeToMinutes(dayEntry.plannedSleepEnd);
    if (sMin !== null && eMin !== null && sMin !== eMin) {
      if (eMin < sMin) {
        if (eMin > 0) {
          blocks.push({
            id: 'plan-sleep-morning',
            start: '00:00',
            end: dayEntry.plannedSleepEnd,
            startMin: 0,
            endMin: eMin,
            title: '😴 خواب برنامه',
            type: 'sleep',
            auto: true
          });
        }
        blocks.push({
          id: 'plan-sleep-night',
          start: dayEntry.plannedSleepStart,
          end: '24:00',
          startMin: sMin,
          endMin: 1440,
          title: '😴 خواب برنامه',
          type: 'sleep',
          auto: true
        });
      } else {
        blocks.push({
          id: 'plan-sleep-day',
          start: dayEntry.plannedSleepStart,
          end: dayEntry.plannedSleepEnd,
          startMin: sMin,
          endMin: eMin,
          title: '😴 خواب برنامه',
          type: 'sleep',
          auto: true
        });
      }
    }
  }

  if (dayEntry.school === true) {
    const scStartMin = timeToMinutes(schoolStart) ?? 420;
    const scEndMin = timeToMinutes(schoolEnd) ?? 900;
    if (scEndMin > scStartMin) {
      blocks.push({
        id: 'plan-school',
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
        type: b.type === 'study' ? 'study' : 'task',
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

  const schedSchoolBadge = document.getElementById('schedSchoolTodayBadge');
  if (schedSchoolBadge) {
    if (dayEntry.school === true) {
      schedSchoolBadge.textContent = `می‌رم (${toPersianDigits(schoolStart)} - ${toPersianDigits(schoolEnd)})`;
      schedSchoolBadge.className = 'text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400';
    } else if (dayEntry.school === false) {
      schedSchoolBadge.textContent = 'نمی‌رم';
      schedSchoolBadge.className = 'text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-400';
    } else {
      schedSchoolBadge.textContent = 'نامشخص';
      schedSchoolBadge.className = 'text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-400';
    }
  }

  const schedSchoolStart = document.getElementById('schedSchoolStartInput');
  const schedSchoolEnd = document.getElementById('schedSchoolEndInput');
  if (schedSchoolStart) schedSchoolStart.value = schoolStart;
  if (schedSchoolEnd) schedSchoolEnd.value = schoolEnd;

  const pSleepStart = document.getElementById('plannedSleepStartInput');
  const pSleepEnd = document.getElementById('plannedSleepEndInput');
  if (pSleepStart) pSleepStart.value = dayEntry.plannedSleepStart || '';
  if (pSleepEnd) pSleepEnd.value = dayEntry.plannedSleepEnd || '';

  const dateLabel = selectedDateISO === getTodayISO() ? 'امروز' : formatJalaliFull(selectedDateISO);
  const tabTitle = document.getElementById('scheduleTabDateLabel');
  if (tabTitle) tabTitle.textContent = dateLabel;

  // شورتکات لیست کارهای روزانه (دقیقاً شبیه شورتکات روزانه + زیرش انتخاب از ساعت چند تا چند)
  const activeTasks = getActiveItems(dayEntry.tasks);
  const catMap = getAllUserCategoriesMap();
  const shortcutTasksEl = document.getElementById('schedTasksShortcutList');

  if (shortcutTasksEl) {
    if (activeTasks.length === 0) {
      shortcutTasksEl.innerHTML = '<p class="text-xs text-slate-400 text-center py-3">کاری برای این روز ثبت نشده است.</p>';
    } else {
      if (!uiState.selectedScheduleTaskId || !activeTasks.some(t => t.id === uiState.selectedScheduleTaskId)) {
        uiState.selectedScheduleTaskId = activeTasks[0].id;
      }

      shortcutTasksEl.innerHTML = activeTasks.map(t => {
        const cat = catMap[t.category] || BASE_CATEGORIES.general;
        const prio = PRIORITY_LEVELS[t.priority || 2] || PRIORITY_LEVELS[2];
        const isSel = t.id === uiState.selectedScheduleTaskId;
        const timeTag = Number(t.estMinutes) > 0 ? `~${toPersianDigits(t.estMinutes)} د` : 'بدون تایم';
        return `
          <button type="button" data-pick-task-for-schedule="${escapeHtml(t.id)}"
            class="w-full text-right flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs transition-all cursor-pointer ${
              isSel
                ? 'bg-indigo-600/15 border-indigo-500 text-white'
                : 'bg-slate-100/70 dark:bg-slate-800/60 border-transparent hover:border-slate-600'
            }">
            <div class="min-w-0 flex-1">
              <p class="truncate font-bold">${escapeHtml(t.title)}</p>
              <div class="flex flex-wrap items-center gap-1 mt-0.5">
                <span class="text-[10px] px-1.5 py-0.5 rounded-full ${cat.badge}">${cat.icon} ${escapeHtml(cat.name)}</span>
                <span class="text-[10px] px-1.5 py-0.5 rounded-full ${prio.badge}">${prio.short}</span>
                <span class="text-[10px] text-slate-400">${timeTag}</span>
              </div>
            </div>
            <span class="text-[11px] font-extrabold ${isSel ? 'text-indigo-300' : 'text-slate-400'} shrink-0">
              ${isSel ? '✓ انتخاب‌شده' : 'انتخاب'}
            </span>
          </button>
        `;
      }).join('');
    }
  }

  const selectedTaskObj = activeTasks.find(t => t.id === uiState.selectedScheduleTaskId);
  const selectedTaskLabelEl = document.getElementById('schedSelectedTaskNameLabel');
  if (selectedTaskLabelEl) {
    selectedTaskLabelEl.textContent = selectedTaskObj
      ? `تنظیم ساعت برای: ${selectedTaskObj.title}`
      : 'یک کار را انتخاب یا با + اضافه کن';
  }

  // محاسبه دقیق ۵ زمان
  const blocks = buildComputedDailySchedule(dayEntry);
  const minuteOwner = new Array(1440).fill('free');
  blocks.forEach(b => {
    const s = Math.max(0, Math.min(1440, b.startMin));
    const e = Math.max(0, Math.min(1440, b.endMin));
    for (let m = s; m < e; m++) {
      minuteOwner[m] = b.type;
    }
  });

  const minsByType = { school: 0, study: 0, sleep: 0, task: 0, free: 0 };
  for (let m = 0; m < 1440; m++) {
    const owner = minuteOwner[m];
    if (minsByType[owner] !== undefined) minsByType[owner]++;
    else minsByType.free++;
  }

  const fiveTimesEl = document.getElementById('scheduleFiveTimesGrid');
  if (fiveTimesEl) {
    fiveTimesEl.innerHTML = `
      <div class="p-2 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-center">
        <span class="text-[10px] text-slate-400 block">مدرسه</span>
        <strong class="text-[11px] font-black text-emerald-400">${formatMinutesReadable(minsByType.school)}</strong>
      </div>
      <div class="p-2 rounded-xl bg-sky-500/10 border border-sky-500/25 text-center">
        <span class="text-[10px] text-slate-400 block">درس</span>
        <strong class="text-[11px] font-black text-sky-400">${formatMinutesReadable(minsByType.study)}</strong>
      </div>
      <div class="p-2 rounded-xl bg-indigo-500/10 border border-indigo-500/25 text-center">
        <span class="text-[10px] text-slate-400 block">خواب برنامه</span>
        <strong class="text-[11px] font-black text-indigo-300">${formatMinutesReadable(minsByType.sleep)}</strong>
      </div>
      <div class="p-2 rounded-xl bg-amber-500/10 border border-amber-500/25 text-center">
        <span class="text-[10px] text-slate-400 block">کارها</span>
        <strong class="text-[11px] font-black text-amber-400">${formatMinutesReadable(minsByType.task)}</strong>
      </div>
      <div class="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-300/40 dark:border-slate-700 text-center col-span-2 sm:col-span-1">
        <span class="text-[10px] text-slate-400 block">آزاد</span>
        <strong class="text-[11px] font-black text-slate-200">${formatMinutesReadable(minsByType.free)}</strong>
      </div>
    `;
  }

  const dashPreview = document.getElementById('dashSchedulePreviewList');
  if (dashPreview) {
    if (blocks.length === 0) {
      dashPreview.innerHTML = '<p class="text-xs text-slate-400 py-3 text-center">هنوز بازه‌ای برای امروز چیده نشده است.</p>';
    } else {
      dashPreview.innerHTML = blocks.slice(0, 4).map(b => {
        const badgeCls = b.type === 'school'
          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
          : (b.type === 'sleep'
            ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30'
            : (b.type === 'study'
              ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
              : 'bg-amber-500/15 text-amber-300 border-amber-500/30'));
        return `
          <div class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border text-xs ${badgeCls}">
            <span class="font-bold truncate">${escapeHtml(b.title)}</span>
            <span class="font-black tabular-nums shrink-0" dir="ltr">${toPersianDigits(b.start)} - ${toPersianDigits(b.end)}</span>
          </div>
        `;
      }).join('');
    }
  }

  const blocksListEl = document.getElementById('scheduleBlocksListContainer');
  if (blocksListEl) {
    if (blocks.length === 0) {
      blocksListEl.innerHTML = '<p class="text-[11px] text-slate-400 text-center py-2">بازه‌ای در جدول ثبت نشده است.</p>';
    } else {
      blocksListEl.innerHTML = blocks.map(b => {
        const styleMap = {
          school: 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300',
          sleep: 'bg-indigo-500/10 border-indigo-500/30 text-indigo-300',
          study: 'bg-sky-500/10 border-sky-500/30 text-sky-300',
          task: 'bg-amber-500/10 border-amber-500/30 text-amber-300'
        };
        const cls = styleMap[b.type] || styleMap.task;
        return `
          <li class="px-3 py-2 rounded-xl border ${cls} flex items-center justify-between gap-2 text-xs">
            <span class="font-bold truncate">${escapeHtml(b.title)}</span>
            <div class="flex items-center gap-2 shrink-0">
              <span class="font-black tabular-nums" dir="ltr">${toPersianDigits(b.start)} - ${toPersianDigits(b.end)}</span>
              ${!b.auto ? `<button type="button" data-del-schedule-block="${b.id}" class="text-slate-400 hover:text-rose-400 cursor-pointer">✕</button>` : ''}
            </div>
          </li>
        `;
      }).join('');
    }
  }

  // جدول ۲۴ ساعته جمع‌وجور و دقیق (۰۰:۰۰ تا ۲۴:۰۰)
  const hourlyGrid = document.getElementById('hourly24TimelineContainer');
  if (hourlyGrid) {
    const rowsHtml = [];
    for (let hour = 0; hour < 24; hour++) {
      const hStart = hour * 60;
      const hEnd = (hour + 1) * 60;
      const hLabel = `${String(hour).padStart(2, '0')}:00`;
      const overlapping = blocks.filter(b => b.startMin < hEnd && b.endMin > hStart);

      let slotContent = '<span class="text-[10px] text-slate-500">آزاد</span>';
      let rowBg = 'bg-slate-100/35 dark:bg-slate-800/25 border-slate-200/40 dark:border-slate-800/60';

      if (overlapping.length > 0) {
        const activeTypesInHour = new Set();
        for (let m = hStart; m < hEnd; m++) {
          if (minuteOwner[m] !== 'free') activeTypesInHour.add(minuteOwner[m]);
        }
        const primaryType = activeTypesInHour.has('school') ? 'school'
          : (activeTypesInHour.has('study') ? 'study'
          : (activeTypesInHour.has('task') ? 'task' : 'sleep'));

        if (primaryType === 'school') rowBg = 'bg-emerald-500/12 border-emerald-500/35';
        else if (primaryType === 'sleep') rowBg = 'bg-indigo-500/12 border-indigo-500/35';
        else if (primaryType === 'study') rowBg = 'bg-sky-500/12 border-sky-500/35';
        else rowBg = 'bg-amber-500/12 border-amber-500/35';

        slotContent = overlapping.map(b => {
          const clipStart = Math.max(hStart, b.startMin);
          const clipEnd = Math.min(hEnd, b.endMin);
          const csStr = `${String(Math.floor(clipStart / 60)).padStart(2, '0')}:${String(clipStart % 60).padStart(2, '0')}`;
          const ceStr = clipEnd === 1440
            ? '24:00'
            : `${String(Math.floor(clipEnd / 60)).padStart(2, '0')}:${String(clipEnd % 60).padStart(2, '0')}`;
          return `<span class="text-[11px] font-extrabold">${escapeHtml(b.title)} <span class="opacity-75 font-bold" dir="ltr">(${toPersianDigits(csStr)}–${toPersianDigits(ceStr)})</span></span>`;
        }).join(' | ');
      }

      rowsHtml.push(`
        <div class="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg border ${rowBg}">
          <span dir="ltr" class="w-12 text-[11px] font-black tabular-nums text-slate-400 shrink-0">${toPersianDigits(hLabel)}</span>
          <div class="flex-1 min-w-0 truncate">${slotContent}</div>
        </div>
      `);
    }
    hourlyGrid.innerHTML = rowsHtml.join('');
  }
}

// ==================== صندوق نوتیفیکیشن‌ها ====================
export function renderNotifications() {
  const user = store.currentUser;
  if (!user) return;

  const globalNotifs = getGlobalNotificationsForUser(user);
  const personalNotifs = user.role === 'student' ? getActiveItems(getStudentData().notifications) : [];
  const allNotifs = [...globalNotifs, ...personalNotifs];
  const totalCount = allNotifs.length;

  ['notifBadgeCount', 'counselorNotifBadgeCount'].forEach(badgeId => {
    const badge = document.getElementById(badgeId);
    if (!badge) return;
    if (totalCount > 0) {
      badge.classList.remove('hidden');
      badge.textContent = toPersianDigits(totalCount);
    } else {
      badge.classList.add('hidden');
    }
  });

  const ul = document.getElementById('notifListContainer');
  if (!ul) return;
  ul.innerHTML = '';
  if (allNotifs.length === 0) {
    ul.innerHTML = '<p class="text-xs text-slate-400 text-center py-8">نوتیفیکیشنی وجود ندارد.</p>';
    return;
  }

  allNotifs.forEach(nt => {
    const li = document.createElement('li');
    li.className = `p-3.5 rounded-2xl border flex items-start justify-between gap-2 ${
      nt.isBroadcast
        ? 'bg-amber-500/15 border-amber-500/35'
        : 'bg-indigo-500/10 border-indigo-500/30'
    }`;
    li.innerHTML = `
      <div>
        <p class="text-xs sm:text-sm font-bold">${escapeHtml(nt.title)}</p>
        <p class="text-[10px] text-slate-400 mt-1" dir="ltr">${nt.time ? `${toPersianDigits(nt.time)} — ` : ''}${nt.jalaliDate || ''}</p>
      </div>
      <button type="button" ${nt.isBroadcast ? `data-dismiss-broadcast="${escapeHtml(nt.id)}"` : `data-del-notif="${escapeHtml(nt.id)}"`}
        class="text-xs text-slate-400 hover:text-rose-400 px-1.5 py-0.5 cursor-pointer">✕</button>
    `;
    ul.appendChild(li);
  });
}

export function openNotificationsModal(onToast) {
  const user = store.currentUser;
  if (!user) return;
  if (user.role === 'student') {
    const now = Date.now();
    getStudentData().notifications.forEach(n => {
      if (!n.read) {
        n.read = true;
        n.updatedAt = now;
      }
    });
    saveStudentState(onToast);
  }
  renderNotifications();
  const modal = document.getElementById('notificationsModal');
  if (modal) {
    modal.classList.remove('hidden');
    modal.classList.add('flex');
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
  annualLogState.jy = j.jy;
  uiState.focusTaskId = null;
  uiState.studySubFilter = 'all';
  uiState.selectedScheduleTaskId = null;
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
    const hasPlan = entry && getActiveItems(entry.studyPlan).length > 0;
    const hasActivity = entry && (hasTasks || hasPlan || entry.school !== null || entry.studyMinutes > 0 || entry.sleepMinutes > 0);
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
  const catMap = getAllUserCategoriesMap();
  const pending = getActiveItems(dayEntry.tasks)
    .filter(t => (t.status || (t.completed ? 'completed' : 'pending')) === 'pending')
    .sort((a, b) => (Number(b.priority) || 2) - (Number(a.priority) || 2));

  if (pending.length === 0) {
    box.innerHTML = '<p class="text-xs sm:text-sm font-bold text-emerald-400">همه کارهای این روز انجام شد یا کاری در انتظار نیست.</p>';
    return;
  }
  const task = pending.find(t => t.id === uiState.focusTaskId) || pending[0];
  uiState.focusTaskId = task.id;
  const cat = catMap[task.category] || BASE_CATEGORIES.general;
  const prio = PRIORITY_LEVELS[task.priority || 2] || PRIORITY_LEVELS[2];
  const timeBadge = Number(task.estMinutes) > 0 ? `<span class="text-xs text-slate-400">~${toPersianDigits(task.estMinutes)} دقیقه</span>` : '<span class="text-xs text-slate-400">بدون تایم</span>';

  box.innerHTML = `
    <div class="flex flex-wrap items-center gap-2 mb-1.5">
      <span class="text-[11px] font-bold px-2.5 py-0.5 rounded-full ${cat.badge}">${cat.icon} ${escapeHtml(cat.name)}</span>
      <span class="text-[11px] font-bold px-2 py-0.5 rounded-full ${prio.badge}">${prio.short}</span>
      ${timeBadge}
    </div>
    <h3 class="text-base sm:text-lg font-black text-slate-900 dark:text-white mb-2.5">${escapeHtml(task.title)}</h3>
    <button type="button" data-complete-focus="${task.id}"
      class="px-4 py-2 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold shadow-lg cursor-pointer">
      ${task.category === 'study' ? '📚 رفتن به ثبت گزارش درس' : '✓ انجام شد!'}
    </button>
  `;
}

function renderSchoolCard(onToast) {
  const pd = getStudentData();
  const log = ensureDayEntry(selectedDateISO);
  const badge = document.getElementById('schoolTodayBadge');

  const sStart = pd.schoolStartTime || '07:00';
  const sEnd = pd.schoolEndTime || '15:00';
  const scStartInp = document.getElementById('dashSchoolStartInput');
  const scEndInp = document.getElementById('dashSchoolEndInput');
  if (scStartInp) scStartInp.value = sStart;
  if (scEndInp) scEndInp.value = sEnd;

  if (log.school === true) {
    badge.textContent = `می‌رم (${toPersianDigits(sStart)} - ${toPersianDigits(sEnd)})`;
    badge.className = 'text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400';
  } else if (log.school === false) {
    badge.textContent = 'نمی‌رم';
    badge.className = 'text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-400';
  } else {
    badge.textContent = 'نامشخص';
    badge.className = 'text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-400';
  }

  const strip = document.getElementById('schoolWeekStrip');
  if (!strip) return;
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
      saveStudentState(onToast);
    });
    strip.appendChild(btn);
  }
}

function renderSleepCard() {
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
}

function getTaskStatus(task) {
  if (task.status === 'completed' || task.status === 'skipped' || task.status === 'pending') {
    return task.status;
  }
  return task.completed ? 'completed' : 'pending';
}

function renderTaskCheckboxHtml(task) {
  const st = getTaskStatus(task);
  if (st === 'completed') {
    return `<button type="button" data-toggle-task="${task.id}" title="انجام شد (کلیک بعدی: خط زدن)"
      class="w-6 h-6 rounded-lg border-2 bg-emerald-500 border-emerald-500 text-white flex items-center justify-center shrink-0 cursor-pointer font-black text-xs">✓</button>`;
  }
  if (st === 'skipped') {
    return `<button type="button" data-toggle-task="${task.id}" title="انجام ندادم و نمی‌دهم (کلیک بعدی: خالی)"
      class="w-6 h-6 rounded-lg border-2 bg-rose-500 border-rose-500 text-white flex items-center justify-center shrink-0 cursor-pointer font-black text-xs">✕</button>`;
  }
  return `<button type="button" data-toggle-task="${task.id}" title="در انتظار انجام"
    class="w-6 h-6 rounded-lg border-2 border-slate-300 dark:border-slate-600 flex items-center justify-center shrink-0 cursor-pointer"></button>`;
}

function renderTasks() {
  const dayEntry = ensureDayEntry(selectedDateISO);
  const allTasks = getActiveItems(dayEntry.tasks);
  const catMap = getAllUserCategoriesMap();

  const sortedTasks = [...allTasks].sort((a, b) => {
    if (uiState.taskSortBy === 'priority') {
      return (Number(b.priority) || 2) - (Number(a.priority) || 2);
    }
    if (uiState.taskSortBy === 'category') {
      return String(a.category || '').localeCompare(String(b.category || ''));
    }
    if (uiState.taskSortBy === 'time') {
      return (Number(b.estMinutes) || 0) - (Number(a.estMinutes) || 0);
    }
    return 0;
  });

  const dashUl = document.getElementById('dashTasksPreviewList');
  dashUl.innerHTML = '';
  if (sortedTasks.length === 0) {
    dashUl.innerHTML = '<p class="text-xs text-slate-400 py-3 text-center">کاری برای این روز ثبت نشده است.</p>';
  } else {
    sortedTasks.slice(0, 4).forEach(task => {
      const cat = catMap[task.category] || BASE_CATEGORIES.general;
      const st = getTaskStatus(task);
      const li = document.createElement('li');
      li.className = 'flex items-center justify-between gap-2 p-2 rounded-xl bg-slate-100/70 dark:bg-slate-800/60 text-xs';
      li.innerHTML = `
        <div class="flex items-center gap-2 min-w-0 flex-1">
          ${renderTaskCheckboxHtml(task)}
          <span class="truncate font-bold ${st !== 'pending' ? 'task-done-text' : ''}">${escapeHtml(task.title)}</span>
        </div>
        <span class="text-[10px] px-2 py-0.5 rounded-full ${cat.badge} shrink-0">${cat.icon} ${escapeHtml(cat.name)}</span>
      `;
      dashUl.appendChild(li);
    });
  }

  const filterBar = document.getElementById('tasksCategoryFilterBar');
  if (filterBar) {
    const usedCatIds = new Set(allTasks.map(t => t.category).filter(c => c && c !== 'study'));
    if (uiState.catFilter !== 'all' && uiState.catFilter !== 'study' && !usedCatIds.has(uiState.catFilter)) {
      uiState.catFilter = 'all';
    }

    const pills = [
      { id: 'all', label: 'همه' },
      { id: 'study', label: '📚 درس' }
    ];
    usedCatIds.forEach(cid => {
      const c = catMap[cid];
      if (c) pills.push({ id: cid, label: `${c.icon} ${c.name}` });
    });

    filterBar.innerHTML = pills.map(p => `
      <button type="button" data-cat-filter="${escapeHtml(p.id)}"
        class="cat-filter-btn px-3 py-1 rounded-xl text-[11px] font-bold cursor-pointer shrink-0 ${
          uiState.catFilter === p.id
            ? 'bg-indigo-600 text-white'
            : 'bg-slate-200 dark:bg-slate-800 text-slate-400 hover:text-white'
        }">${escapeHtml(p.label)}</button>
    `).join('');
  }

  const studySubBar = document.getElementById('tasksStudySubjectsBar');
  if (studySubBar) {
    if (uiState.catFilter === 'study') {
      const activePlan = getActiveItems(dayEntry.studyPlan);
      const uniqueSubjects = [];
      const seenSub = new Set();
      activePlan.forEach(p => {
        if (p.subjectId && !seenSub.has(p.subjectId)) {
          seenSub.add(p.subjectId);
          uniqueSubjects.push({ id: p.subjectId, name: p.subjectName });
        }
      });

      if (uniqueSubjects.length > 0) {
        studySubBar.classList.remove('hidden');
        studySubBar.innerHTML = `
          <button type="button" data-study-sub-filter="all"
            class="px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${uiState.studySubFilter === 'all' ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-300'}">
            همه دروس امروز
          </button>
          ${uniqueSubjects.map(s => `
            <button type="button" data-study-sub-filter="${escapeHtml(s.id)}"
              class="px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${uiState.studySubFilter === s.id ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-300'}">
              ${escapeHtml(s.name)}
            </button>
          `).join('')}
        `;
      } else {
        studySubBar.classList.remove('hidden');
        studySubBar.innerHTML = '<span class="text-[11px] text-slate-400">درسی در برنامه درسی امروز ثبت نشده است.</span>';
      }
    } else {
      studySubBar.classList.add('hidden');
      uiState.studySubFilter = 'all';
    }
  }

  const total = sortedTasks.length;
  const done = sortedTasks.filter(t => getTaskStatus(t) === 'completed').length;
  const pct = total === 0 ? 0 : Math.round((done / total) * 100);
  document.getElementById('todayProgressBadge').textContent = `${toPersianDigits(pct)}٪`;

  const filtered = sortedTasks.filter(t => {
    if (uiState.catFilter !== 'all' && t.category !== uiState.catFilter) return false;
    if (uiState.catFilter === 'study' && uiState.studySubFilter !== 'all') {
      return t.subjectId === uiState.studySubFilter;
    }
    return true;
  });

  const ul = document.getElementById('taskListContainer');
  ul.innerHTML = '';
  if (filtered.length === 0) {
    ul.innerHTML = '<p class="text-center py-6 text-xs text-slate-400">کاری در این بخش ثبت نشده است.</p>';
    return;
  }

  filtered.forEach(task => {
    const cat = catMap[task.category] || BASE_CATEGORIES.general;
    const prio = PRIORITY_LEVELS[task.priority || 2] || PRIORITY_LEVELS[2];
    const st = getTaskStatus(task);
    const timeLabel = Number(task.estMinutes) > 0
      ? `<span class="text-[10px] text-slate-400">~${toPersianDigits(task.estMinutes)} د</span>`
      : '<span class="text-[10px] px-2 py-0.5 rounded-full bg-slate-700/60 text-slate-300 font-bold">بدون تایم</span>';
    const repeatBadge = (task.repeatDaily || task.recurrenceId)
      ? '<span class="text-[10px] px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 font-bold">↻ هر روز</span>'
      : '';

    const li = document.createElement('li');
    li.className = `flex items-center justify-between gap-3 p-3 rounded-2xl border ${
      st === 'completed'
        ? 'bg-emerald-500/5 border-emerald-500/20'
        : (st === 'skipped'
          ? 'bg-rose-500/5 border-rose-500/20 opacity-65'
          : 'bg-white dark:bg-slate-800/75 border-slate-200/80 dark:border-slate-700/70')
    }`;

    li.innerHTML = `
      <div class="flex items-center gap-2.5 min-w-0 flex-1">
        ${renderTaskCheckboxHtml(task)}
        <div class="min-w-0 flex-1">
          <p class="text-xs sm:text-sm font-bold truncate ${st !== 'pending' ? 'task-done-text' : ''}">${escapeHtml(task.title)}</p>
          <div class="flex flex-wrap items-center gap-1.5 mt-1">
            <span class="text-[10px] font-bold px-2 py-0.5 rounded-full ${cat.badge}">${cat.icon} ${escapeHtml(cat.name)}</span>
            <span class="text-[10px] font-bold px-2 py-0.5 rounded-full ${prio.badge}">${prio.short}</span>
            ${timeLabel}
            ${repeatBadge}
            ${st === 'skipped' ? '<span class="text-[10px] text-rose-400 font-bold">(انجام نشد)</span>' : ''}
          </div>
        </div>
      </div>
      <button type="button" data-del-task="${task.id}" class="text-slate-400 hover:text-rose-400 text-xs px-2 py-1 cursor-pointer">✕</button>
    `;
    ul.appendChild(li);
  });
}

function populateAddTaskModalCategories(selectedCat = 'general') {
  const catMap = getAllUserCategoriesMap();
  const sel = document.getElementById('modalTaskCategorySelect');
  if (!sel) return;
  sel.innerHTML = '';
  Object.values(catMap).forEach(c => {
    const opt = document.createElement('option');
    opt.value = c.id;
    opt.textContent = `${c.icon} ${c.name}`;
    if (c.id === selectedCat) opt.selected = true;
    sel.appendChild(opt);
  });
  syncAddTaskModalCategoryState();
}

function syncAddTaskModalCategoryState() {
  const catId = document.getElementById('modalTaskCategorySelect')?.value || 'general';
  const isStudy = catId === 'study';

  const titleTextBox = document.getElementById('modalTaskTitleInput');
  const titleStudySelect = document.getElementById('modalTaskStudySubjectSelect');
  const studyTypeBox = document.getElementById('modalTaskStudyTypeBox');
  const prioSelect = document.getElementById('modalTaskPrioritySelect');
  const prioLockHint = document.getElementById('modalTaskPriorityLockHint');

  if (isStudy) {
    titleTextBox.classList.add('hidden');
    titleTextBox.required = false;
    titleStudySelect.classList.remove('hidden');
    studyTypeBox.classList.remove('hidden');

    const subjects = getCurrentStudentSubjects();
    titleStudySelect.innerHTML = '';
    subjects.forEach(s => {
      const opt = document.createElement('option');
      opt.value = s.id;
      opt.textContent = `${s.icon} ${s.name}`;
      titleStudySelect.appendChild(opt);
    });

    prioSelect.value = '4';
    prioSelect.disabled = true;
    prioLockHint.classList.remove('hidden');
  } else {
    titleTextBox.classList.remove('hidden');
    titleTextBox.required = true;
    titleStudySelect.classList.add('hidden');
    studyTypeBox.classList.add('hidden');

    prioSelect.disabled = false;
    prioLockHint.classList.add('hidden');
  }
}

export function openAddTaskModal(defaultCategory = 'general') {
  populateAddTaskModalCategories(defaultCategory);
  document.getElementById('modalTaskTitleInput').value = '';
  // تایم پیش‌فرض خالی است تا کاربر بتواند بدون تایم ثبت کند
  document.getElementById('modalTaskEstMinInput').value = '';
  document.getElementById('modalTaskNoTimeCheckbox').checked = false;
  document.getElementById('modalTaskRepeatDailyCheckbox').checked = false;
  if (defaultCategory !== 'study') {
    document.getElementById('modalTaskPrioritySelect').value = '2';
  }
  const modal = document.getElementById('addTaskModal');
  if (modal) {
    modal.classList.remove('hidden');
    modal.classList.add('flex');
  }
}

function renderEmojiPickerGrid() {
  const grid = document.getElementById('emojiChoicesGrid');
  if (!grid) return;
  grid.innerHTML = EMOJI_CHOICES.map(em => {
    const active = uiState.selectedEmoji === em;
    return `
      <button type="button" data-pick-emoji="${escapeHtml(em)}"
        class="h-9 rounded-xl border text-base flex items-center justify-center cursor-pointer transition-all ${
          active
            ? 'bg-indigo-600 border-indigo-400 text-white scale-105 shadow'
            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
        }">
        ${em}
      </button>
    `;
  }).join('');
}

function renderCategoryManagerModal() {
  const pd = getStudentData();
  const customList = getActiveItems(pd.customCategories);
  renderEmojiPickerGrid();

  const customContainer = document.getElementById('customCategoriesList');
  if (customContainer) {
    if (customList.length === 0) {
      customContainer.innerHTML = '<p class="text-[11px] text-slate-400">هنوز دسته‌بندی سفارشی اضافه نکرده‌اید.</p>';
    } else {
      customContainer.innerHTML = customList.map(cc => {
        const pal = COLOR_PALETTES[cc.color] || COLOR_PALETTES.indigo;
        return `
          <div class="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs ${pal.badge}">
            <span class="font-bold">${escapeHtml(cc.icon || '🎯')} ${escapeHtml(cc.name)}</span>
            <button type="button" data-del-custom-cat="${escapeHtml(cc.id)}" class="text-rose-400 hover:text-white text-xs cursor-pointer">✕</button>
          </div>
        `;
      }).join('');
    }
  }
}

function openCategoryManagerModal() {
  uiState.selectedEmoji = '🎯';
  renderCategoryManagerModal();
  const modal = document.getElementById('categoryManagerModal');
  if (modal) {
    modal.classList.remove('hidden');
    modal.classList.add('flex');
  }
}

function openStudyCompleteModal(planId) {
  const dayEntry = ensureDayEntry(selectedDateISO);
  const item = getActiveItems(dayEntry.studyPlan).find(p => p.id === planId);
  if (!item) return;

  uiState.completingStudyPlanId = planId;
  document.getElementById('studyCompleteModalSubject').textContent =
    `${item.subjectName} (${item.studyType || 'مطالعه'})${item.topic ? ` — ${item.topic}` : ''}`;
  document.getElementById('studyCompleteMinutesInput').value = item.actualMinutes > 0 ? item.actualMinutes : '';
  document.getElementById('studyCompleteTestsInput').value = item.testCount > 0 ? item.testCount : '';

  const modal = document.getElementById('studyCompleteModal');
  if (modal) {
    modal.classList.remove('hidden');
    modal.classList.add('flex');
  }
}

// ==================== چرتکه روزهای سال (مینیمال) ====================
function renderAnnualJalaliLogsView() {
  const pd = getStudentData();
  const nowJ = isoToJalaliObj(getTodayISO());
  const yearSel = document.getElementById('annualLogYearSelect');
  const monthsGrid = document.getElementById('annualMonthsMatrixGrid');
  const daysPanel = document.getElementById('annualMonthDaysPanel');
  if (!yearSel || !monthsGrid || !daysPanel) return;

  const yearsSet = new Set([nowJ.jy - 1, nowJ.jy, nowJ.jy + 1]);
  Object.keys(pd.dailyLogs || {}).forEach(iso => {
    yearsSet.add(isoToJalaliObj(iso).jy);
  });
  const yearsList = Array.from(yearsSet).sort((a, b) => b - a);

  yearSel.innerHTML = yearsList.map(y =>
    `<option value="${y}" ${y === annualLogState.jy ? 'selected' : ''}>${toPersianDigits(y)}</option>`
  ).join('');

  const seasonRows = [
    { months: [1, 2, 3], cls: 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/20' },
    { months: [4, 5, 6], cls: 'bg-amber-500/10 border-amber-500/30 text-amber-300 hover:bg-amber-500/20' },
    { months: [7, 8, 9], cls: 'bg-orange-500/10 border-orange-500/30 text-orange-300 hover:bg-orange-500/20' },
    { months: [10, 11, 12], cls: 'bg-sky-500/10 border-sky-500/30 text-sky-300 hover:bg-sky-500/20' }
  ];

  monthsGrid.innerHTML = seasonRows.map(row => `
    <div class="grid grid-cols-3 gap-2.5">
      ${row.months.map(m => {
        const isCurrentMonth = annualLogState.jy === nowJ.jy && m === nowJ.jm;
        const isSelectedMonth = annualLogState.selectedJm === m;
        return `
          <button type="button" data-select-annual-month="${m}"
            class="py-3.5 px-2 rounded-2xl border text-center transition-all cursor-pointer ${row.cls} ${
              isSelectedMonth ? 'ring-2 ring-white font-black' : 'font-extrabold'
            } ${isCurrentMonth ? 'ring-2 ring-indigo-400' : ''}">
            <span class="text-xs sm:text-sm">${JALALI_MONTH_NAMES[m]}</span>
            ${isCurrentMonth ? '<span class="block text-[9px] text-indigo-300 mt-0.5">جاری</span>' : ''}
          </button>
        `;
      }).join('')}
    </div>
  `).join('');

  if (!annualLogState.selectedJm) {
    daysPanel.classList.add('hidden');
    return;
  }

  const selJm = annualLogState.selectedJm;
  const daysCount = getJalaliMonthDays(annualLogState.jy, selJm);
  document.getElementById('annualSelectedMonthTitle').textContent =
    `${JALALI_MONTH_NAMES[selJm]} ${toPersianDigits(annualLogState.jy)}`;

  const daysGrid = document.getElementById('annualMonthDaysNumbersGrid');
  daysGrid.innerHTML = '';
  for (let d = 1; d <= daysCount; d++) {
    const iso = jalaliToISO(annualLogState.jy, selJm, d);
    const lg = pd.dailyLogs[iso];
    const hasLog = lg && (
      lg.studyMinutes > 0 ||
      lg.sleepMinutes > 0 ||
      lg.school !== null ||
      getActiveItems(lg.tasks).length > 0 ||
      getActiveItems(lg.studyPlan).length > 0
    );
    const isToday = iso === getTodayISO();

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.openDayLogModal = iso;
    btn.className = `h-10 rounded-xl border text-xs sm:text-sm font-black flex items-center justify-center cursor-pointer transition-all ${
      isToday
        ? 'bg-indigo-600 text-white border-indigo-400'
        : (hasLog
          ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300 hover:bg-emerald-500/25'
          : 'bg-slate-100/60 dark:bg-slate-800/50 border-slate-200/60 dark:border-slate-700/60 hover:border-indigo-500')
    }`;
    btn.textContent = toPersianDigits(d);
    daysGrid.appendChild(btn);
  }
  daysPanel.classList.remove('hidden');
}

function openDayLogDetailModal(iso) {
  const pd = getStudentData();
  const lg = pd.dailyLogs[iso] || {};
  document.getElementById('dayLogModalTitle').textContent = formatJalaliFull(iso);

  const jumpBtn = document.getElementById('dayLogJumpToPlannerBtn');
  if (jumpBtn) jumpBtn.dataset.jumpIso = iso;

  const schoolStr = lg.school === true ? 'رفتم' : (lg.school === false ? 'نرفتم' : '—');
  const sleepStr = (lg.sleepTime && lg.wakeTime)
    ? `${toPersianDigits(lg.sleepTime)} - ${toPersianDigits(lg.wakeTime)} (${formatMinutesReadable(lg.sleepMinutes)})`
    : (lg.sleepTime ? `${toPersianDigits(lg.sleepTime)} - —` : '—');

  const activePlan = getActiveItems(lg.studyPlan);
  const completedPlan = activePlan.filter(p => p.status === 'completed');
  const totalTests = completedPlan.reduce((s, p) => s + (Number(p.testCount) || 0), 0);
  const activeTasks = getActiveItems(lg.tasks);
  const doneTasks = activeTasks.filter(t => getTaskStatus(t) === 'completed').length;

  document.getElementById('dayLogModalBody').innerHTML = `
    <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
      <div class="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25">
        <span class="text-[10px] text-slate-400 block">مطالعه</span>
        <strong class="text-xs font-black text-emerald-400">${formatMinutesReadable(lg.studyMinutes || 0)}</strong>
      </div>
      <div class="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25">
        <span class="text-[10px] text-slate-400 block">تست</span>
        <strong class="text-xs font-black text-amber-400">${toPersianDigits(totalTests)}</strong>
      </div>
      <div class="p-2.5 rounded-xl bg-indigo-500/10 border border-indigo-500/25">
        <span class="text-[10px] text-slate-400 block">خواب</span>
        <strong class="text-xs font-black text-indigo-300" dir="ltr">${sleepStr}</strong>
      </div>
      <div class="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-700">
        <span class="text-[10px] text-slate-400 block">کارها / مدرسه</span>
        <strong class="text-xs font-black">${toPersianDigits(doneTasks)}/${toPersianDigits(activeTasks.length)} • ${schoolStr}</strong>
      </div>
    </div>

    ${activePlan.length > 0 ? `
      <div class="space-y-1">
        <p class="text-[11px] font-bold text-slate-400">دروس</p>
        <ul class="space-y-1">${activePlan.map(p => `
          <li class="px-3 py-2 rounded-xl bg-slate-100/60 dark:bg-slate-800/60 text-xs flex items-center justify-between">
            <span>${escapeHtml(p.subjectName)} ${p.topic ? `(${escapeHtml(p.topic)})` : ''}</span>
            <span class="font-bold ${p.status === 'completed' ? 'text-emerald-400' : 'text-slate-400'}">
              ${p.status === 'completed' ? formatMinutesReadable(p.actualMinutes || 0) : '—'}
            </span>
          </li>
        `).join('')}</ul>
      </div>
    ` : ''}

    ${activeTasks.length > 0 ? `
      <div class="space-y-1">
        <p class="text-[11px] font-bold text-slate-400">کارهای روزانه</p>
        <ul class="space-y-1">${activeTasks.map(t => {
          const st = getTaskStatus(t);
          const mark = st === 'completed' ? '✓' : (st === 'skipped' ? '✕' : '•');
          return `<li class="px-3 py-1.5 rounded-xl bg-slate-100/40 dark:bg-slate-800/40 text-xs">${mark} ${escapeHtml(t.title)}</li>`;
        }).join('')}</ul>
      </div>
    ` : ''}
  `;

  const modal = document.getElementById('dayLogDetailModal');
  if (modal) {
    modal.classList.remove('hidden');
    modal.classList.add('flex');
  }
}

function renderIdeas() {
  const pd = getStudentData();
  const activeIdeas = getActiveItems(pd.ideas);
  const dashUl = document.getElementById('dashIdeasPreviewList');
  dashUl.innerHTML = '';
  if (activeIdeas.length === 0) {
    dashUl.innerHTML = '<p class="text-xs text-slate-400 text-center py-3">ایده‌ای ثبت نشده است.</p>';
  } else {
    activeIdeas.slice(0, 3).forEach(idea => {
      const li = document.createElement('li');
      li.className = 'p-2 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs font-medium truncate';
      li.textContent = `💡 ${idea.text}`;
      dashUl.appendChild(li);
    });
  }

  const ul = document.getElementById('ideaListContainer');
  ul.innerHTML = '';
  if (activeIdeas.length === 0) {
    ul.innerHTML = '<p class="text-xs text-slate-400 text-center py-6 col-span-full">هنوز ایده‌ای در پارکینگ ایده‌ها ذخیره نشده است.</p>';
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
      div.innerHTML = `<span class="truncate font-bold">${escapeHtml(rem.title)}</span><span class="text-[10px] text-indigo-400 shrink-0" dir="ltr">${rem.type === 'interval' ? 'هر ' + toPersianDigits(rem.intervalHours) + 'س' : toPersianDigits(rem.exactTime)}</span>`;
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
      : `ساعت ${toPersianDigits(rem.exactTime)} (۲۴ ساعته)`;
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
  renderSleepCard();
  renderDailyScheduleView();
  renderStudySection(dayEntry);
  renderTasks();
  renderIdeas();
  renderCountdowns();
  renderAnnualJalaliLogsView();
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
      if (btn.dataset.mainTab === 'logs') renderAnnualJalaliLogsView();
      if (btn.dataset.mainTab === 'schedule') renderDailyScheduleView();
    });
  });
  document.querySelectorAll('[data-jump-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      switchMainTab(btn.dataset.jumpTab);
      if (btn.dataset.jumpTab === 'logs') renderAnnualJalaliLogsView();
      if (btn.dataset.jumpTab === 'schedule') renderDailyScheduleView();
    });
  });

  document.getElementById('openNotifDrawerBtn')?.addEventListener('click', () => openNotificationsModal(onToast));
  document.getElementById('openCounselorNotifBtn')?.addEventListener('click', () => openNotificationsModal(onToast));
  document.getElementById('closeNotifModalBtn')?.addEventListener('click', () => {
    const m = document.getElementById('notificationsModal');
    m.classList.add('hidden');
    m.classList.remove('flex');
  });

  document.getElementById('manualSyncNowBtn').addEventListener('click', async () => {
    saveStudentState(onToast, false);
    const ok = await store.syncWithSupabase(onToast, true);
    renderAllStudent(onToast);
    if (ok) {
      onToast('تغییرات شما ذخیره و همگام‌سازی شد ✓', 'success');
    }
  });

  // ==================== برنامه روزمره ====================
  document.getElementById('schedSchoolGoBtn')?.addEventListener('click', () => {
    const log = ensureDayEntry(selectedDateISO);
    log.school = true;
    log.schoolUpdatedAt = Date.now();
    renderSchoolCard(onToast);
    renderDailyScheduleView();
    saveStudentState(onToast);
  });

  document.getElementById('schedSchoolSkipBtn')?.addEventListener('click', () => {
    const log = ensureDayEntry(selectedDateISO);
    log.school = false;
    log.schoolUpdatedAt = Date.now();
    renderSchoolCard(onToast);
    renderDailyScheduleView();
    saveStudentState(onToast);
  });

  document.getElementById('schedSaveSchoolTimeBtn')?.addEventListener('click', () => {
    const sTime = document.getElementById('schedSchoolStartInput').value || '07:00';
    const eTime = document.getElementById('schedSchoolEndInput').value || '15:00';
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
    onToast(`ساعات مدرسه روی ${toPersianDigits(sTime)} - ${toPersianDigits(eTime)} تنظیم شد ✓`, 'success');
  });

  document.getElementById('dashSaveSchoolTimeBtn')?.addEventListener('click', () => {
    const sTime = document.getElementById('dashSchoolStartInput').value || '07:00';
    const eTime = document.getElementById('dashSchoolEndInput').value || '15:00';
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
    onToast(`تایم مدرسه (${toPersianDigits(sTime)} - ${toPersianDigits(eTime)}) ذخیره شد ✓`, 'success');
  });

  document.getElementById('plannedSleepForm')?.addEventListener('submit', e => {
    e.preventDefault();
    const s = document.getElementById('plannedSleepStartInput').value;
    const end = document.getElementById('plannedSleepEndInput').value;
    const dayEntry = ensureDayEntry(selectedDateISO);
    dayEntry.plannedSleepStart = s;
    dayEntry.plannedSleepEnd = end;
    dayEntry.plannedSleepUpdatedAt = Date.now();
    saveStudentState(onToast);
    renderDailyScheduleView();
    onToast('خواب برنامه‌ریزی‌شده در جدول ثبت شد ✓', 'success');
  });

  document.getElementById('clearPlannedSleepBtn')?.addEventListener('click', () => {
    const dayEntry = ensureDayEntry(selectedDateISO);
    dayEntry.plannedSleepStart = '';
    dayEntry.plannedSleepEnd = '';
    dayEntry.plannedSleepUpdatedAt = Date.now();
    saveStudentState(onToast);
    renderDailyScheduleView();
    onToast('خواب برنامه‌ریزی‌شده پاک شد.', 'info');
  });

  document.getElementById('schedTasksShortcutList')?.addEventListener('click', e => {
    const taskId = e.target.closest('[data-pick-task-for-schedule]')?.dataset.pickTaskForSchedule;
    if (!taskId) return;
    uiState.selectedScheduleTaskId = taskId;
    renderDailyScheduleView();
  });

  document.getElementById('schedOpenAddTaskModalBtn')?.addEventListener('click', () => {
    openAddTaskModal('general');
  });

  document.getElementById('addScheduleBlockForm')?.addEventListener('submit', e => {
    e.preventDefault();
    const dayEntry = ensureDayEntry(selectedDateISO);
    const activeTasks = getActiveItems(dayEntry.tasks);
    const task = activeTasks.find(t => t.id === uiState.selectedScheduleTaskId);
    if (!task) {
      onToast('ابتدا یک کار از لیست بالا انتخاب کن.', 'error');
      return;
    }

    const start = document.getElementById('schedBlockStartInput').value;
    const end = document.getElementById('schedBlockEndInput').value;
    const sMin = timeToMinutes(start);
    const eMin = timeToMinutes(end);
    if (sMin === null || eMin === null || eMin <= sMin) {
      onToast('ساعت پایان باید بزرگ‌تر از ساعت شروع باشد.', 'error');
      return;
    }

    const now = Date.now();
    dayEntry.scheduleBlocks.push({
      id: `sb-${now}-${Math.random().toString(36).slice(2,5)}`,
      linkedTaskId: task.id,
      title: task.title,
      start,
      end,
      type: task.category === 'study' ? 'study' : 'task',
      updatedAt: now
    });
    saveStudentState(onToast);
    renderDailyScheduleView();
    onToast(`«${task.title}» (${toPersianDigits(start)} - ${toPersianDigits(end)}) در جدول قرار گرفت ✓`, 'success');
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

  // ==================== تایمر فوکوس ====================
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
    if (t.category === 'study') {
      switchMainTab('study');
      onToast('برای ثبت گزارش انجام درس، از اینجا انتخابش کن 📚', 'info');
      return;
    }
    t.status = 'completed';
    t.completed = true;
    t.updatedAt = Date.now();
    if (uiState.focusTaskId === taskId) uiState.focusTaskId = null;
    saveStudentState(onToast);
    renderAllStudent(onToast);
    onToast('انجام شد 👏', 'success');
  });

  document.getElementById('skipCurrentTaskBtn').addEventListener('click', () => {
    const pending = getActiveItems(ensureDayEntry(selectedDateISO).tasks)
      .filter(t => getTaskStatus(t) === 'pending');
    if (pending.length <= 1) return;
    const idx = pending.findIndex(t => t.id === uiState.focusTaskId);
    uiState.focusTaskId = pending[(idx + 1) % pending.length].id;
    renderNowFocus();
  });

  // ==================== مدرسه و ثبت واقعی خواب ====================
  document.getElementById('schoolGoBtn').addEventListener('click', () => {
    const log = ensureDayEntry(selectedDateISO);
    log.school = true;
    log.schoolUpdatedAt = Date.now();
    renderSchoolCard(onToast);
    renderDailyScheduleView();
    saveStudentState(onToast);
  });
  document.getElementById('schoolSkipBtn').addEventListener('click', () => {
    const log = ensureDayEntry(selectedDateISO);
    log.school = false;
    log.schoolUpdatedAt = Date.now();
    renderSchoolCard(onToast);
    renderDailyScheduleView();
    saveStudentState(onToast);
  });

  document.getElementById('sleepNowBtn').addEventListener('click', () => {
    const now = new Date();
    const hhmm = `${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`;
    const log = ensureDayEntry(selectedDateISO);
    log.sleepTime = hhmm;
    log.sleepUpdatedAt = Date.now();
    saveStudentState(onToast); renderSleepCard();
    onToast(`ساعت خواب واقعی ثبت شد: ${toPersianDigits(hhmm)}`, 'info');
  });

  document.getElementById('wakeNowBtn').addEventListener('click', () => {
    const now = new Date();
    const hhmm = `${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`;
    const log = ensureDayEntry(selectedDateISO);
    log.wakeTime = hhmm;
    if (log.sleepTime) log.sleepMinutes = calcSleepDurationMinutes(log.sleepTime, log.wakeTime);
    log.sleepUpdatedAt = Date.now();
    saveStudentState(onToast); renderSleepCard();
    onToast(`ساعت بیداری واقعی ثبت شد: ${toPersianDigits(hhmm)}`, 'success');
  });

  document.getElementById('saveManualSleepBtn').addEventListener('click', () => {
    const s = document.getElementById('manualSleepTime').value;
    const w = document.getElementById('manualWakeTime').value;
    const log = ensureDayEntry(selectedDateISO);
    log.sleepTime = s; log.wakeTime = w;
    log.sleepMinutes = calcSleepDurationMinutes(s, w);
    log.sleepUpdatedAt = Date.now();
    saveStudentState(onToast); renderSleepCard();
    onToast('ساعت خواب و بیداری واقعی ذخیره شد.', 'success');
  });

  document.getElementById('resetSleepBtn').addEventListener('click', () => {
    const log = ensureDayEntry(selectedDateISO);
    log.sleepTime = ''; log.wakeTime = ''; log.sleepMinutes = 0;
    log.sleepUpdatedAt = Date.now();
    saveStudentState(onToast); renderSleepCard();
    onToast('ساعت خواب و بیداری این روز ریست شد ↺', 'info');
  });

  // ==================== برنامه درسی امروز ====================
  document.getElementById('saveDailyStudyGoalBtn').addEventListener('click', () => {
    const val = Number(document.getElementById('dailyStudyGoalInput').value);
    if (!val || val < 10) return;
    const log = ensureDayEntry(selectedDateISO);
    log.studyGoalMinutes = val;
    log.studyGoalUpdatedAt = Date.now();
    saveStudentState(onToast);
    renderStudySection(log);
    onToast(`هدف مطالعه ${formatJalaliShort(selectedDateISO)} روی ${toPersianDigits(val)} دقیقه تنظیم شد ✓`, 'success');
  });

  document.getElementById('dashQuickStudyLogForm').addEventListener('submit', e => {
    e.preventDefault();
    const subjects = getCurrentStudentSubjects();
    const sub = subjects.find(s => s.id === document.getElementById('dashStudySubjectSelect').value) || subjects[0];
    const studyType = document.getElementById('dashStudyTypeSelect').value;
    const minutes = Number(document.getElementById('dashStudyMinutesInput').value) || 0;
    const topic = document.getElementById('dashStudyTopicInput').value.trim();

    const log = ensureDayEntry(selectedDateISO);
    addStudyPlanAndLinkedTask(log, {
      subjectId: sub.id,
      subjectName: sub.name,
      studyType,
      plannedMinutes: minutes,
      topic
    });
    document.getElementById('dashStudyMinutesInput').value = '';
    document.getElementById('dashStudyTopicInput').value = '';
    saveStudentState(onToast);
    renderAllStudent(onToast);
    onToast(`${sub.name} به برنامه درسی و کارهای امروز اضافه شد 📚`, 'success');
  });

  document.getElementById('fullStudyLogForm').addEventListener('submit', e => {
    e.preventDefault();
    const subjects = getCurrentStudentSubjects();
    const sub = subjects.find(s => s.id === document.getElementById('fullStudySubjectSelect').value) || subjects[0];
    const studyType = document.getElementById('fullStudyTypeSelect').value;
    const minutes = Number(document.getElementById('fullStudyMinutesInput').value) || 0;
    const topic = document.getElementById('fullStudyTopicInput').value.trim();

    const log = ensureDayEntry(selectedDateISO);
    addStudyPlanAndLinkedTask(log, {
      subjectId: sub.id,
      subjectName: sub.name,
      studyType,
      plannedMinutes: minutes,
      topic
    });
    document.getElementById('fullStudyMinutesInput').value = '';
    document.getElementById('fullStudyTopicInput').value = '';
    saveStudentState(onToast);
    renderAllStudent(onToast);
    onToast(`${sub.name} به برنامه درسی و کارهای امروز اضافه شد ✓`, 'success');
  });

  document.getElementById('studySessionsListContainer').addEventListener('click', e => {
    const completeId = e.target.closest('[data-open-study-complete]')?.dataset.openStudyComplete;
    const delId = e.target.closest('[data-del-study-plan]')?.dataset.delStudyPlan;
    const log = ensureDayEntry(selectedDateISO);
    const now = Date.now();

    if (completeId) {
      openStudyCompleteModal(completeId);
      return;
    }

    if (delId) {
      const item = log.studyPlan.find(p => p.id === delId);
      if (item) {
        item.deleted = true;
        item.deletedAt = now;
        item.updatedAt = now;
        if (item.linkedTaskId) {
          const tk = log.tasks.find(t => t.id === item.linkedTaskId);
          if (tk) {
            tk.deleted = true;
            tk.deletedAt = now;
            tk.updatedAt = now;
          }
        }
      }
      recalcDayStudyMinutes(log);
      saveStudentState(onToast);
      renderAllStudent(onToast);
      onToast('درس از برنامه امروز حذف شد.', 'info');
    }
  });

  document.getElementById('studyCompleteForm')?.addEventListener('submit', e => {
    e.preventDefault();
    const planId = uiState.completingStudyPlanId;
    if (!planId) return;
    const log = ensureDayEntry(selectedDateISO);
    const item = log.studyPlan.find(p => p.id === planId);
    if (!item) return;

    const rawMins = document.getElementById('studyCompleteMinutesInput').value.trim();
    const rawTests = document.getElementById('studyCompleteTestsInput').value.trim();
    const actualMins = rawMins !== '' ? Math.max(0, Number(rawMins) || 0) : 0;
    const testCount = rawTests !== '' ? Math.max(0, Number(rawTests) || 0) : 0;
    const now = Date.now();

    if (actualMins === 0 && testCount === 0) {
      item.status = 'skipped';
      item.actualMinutes = 0;
      item.testCount = 0;
      item.updatedAt = now;
      if (item.linkedTaskId) {
        const tk = log.tasks.find(t => t.id === item.linkedTaskId);
        if (tk) {
          tk.status = 'skipped';
          tk.completed = false;
          tk.updatedAt = now;
        }
      }
      onToast('وضعیت درس به «خوانده نشد» ثبت شد.', 'info');
    } else {
      item.status = 'completed';
      item.actualMinutes = actualMins;
      item.testCount = testCount;
      item.updatedAt = now;
      if (item.linkedTaskId) {
        const tk = log.tasks.find(t => t.id === item.linkedTaskId);
        if (tk) {
          tk.status = 'completed';
          tk.completed = true;
          tk.updatedAt = now;
        }
      }
      onToast(`گزارش ${item.subjectName} ثبت شد ✓`, 'success');
    }

    recalcDayStudyMinutes(log);
    const modal = document.getElementById('studyCompleteModal');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
    saveStudentState(onToast);
    renderAllStudent(onToast);
  });

  document.getElementById('closeStudyCompleteModalBtn')?.addEventListener('click', () => {
    const modal = document.getElementById('studyCompleteModal');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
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

  document.getElementById('studyResetBtn')?.addEventListener('click', () => {
    if (studyInterval) { clearInterval(studyInterval); studyInterval = null; }
    document.getElementById('studyToggleBtn').textContent = 'شروع کرنومتر درس';
    studySeconds = 0;
    renderStudyStopwatch();
    onToast('کرنومتر درس ریست شد ↺', 'info');
  });

  document.getElementById('studySaveSessionBtn').addEventListener('click', () => {
    const mins = Math.round(studySeconds / 60);
    if (mins < 1) { onToast('حداقل ۱ دقیقه با کرنومتر مطالعه کن.', 'error'); return; }
    const planId = document.getElementById('swPlanItemSelect')?.value;
    if (!planId) { onToast('ابتدا یک درس از برنامه امروز انتخاب کن.', 'error'); return; }

    const log = ensureDayEntry(selectedDateISO);
    const item = getActiveItems(log.studyPlan).find(p => p.id === planId);
    if (!item) { onToast('درس انتخاب‌شده یافت نشد.', 'error'); return; }

    if (studyInterval) { clearInterval(studyInterval); studyInterval = null; }
    document.getElementById('studyToggleBtn').textContent = 'شروع کرنومتر درس';
    studySeconds = 0; renderStudyStopwatch();

    const now = Date.now();
    item.status = 'completed';
    item.actualMinutes = (Number(item.actualMinutes) || 0) + mins;
    item.updatedAt = now;
    if (item.linkedTaskId) {
      const tk = log.tasks.find(t => t.id === item.linkedTaskId);
      if (tk) {
        tk.status = 'completed';
        tk.completed = true;
        tk.updatedAt = now;
      }
    }

    recalcDayStudyMinutes(log);
    saveStudentState(onToast);
    renderAllStudent(onToast);
    onToast(`${toPersianDigits(mins)} دقیقه مطالعه به «${item.subjectName}» اضافه شد ✓`, 'success');
  });

  // ==================== کارهای روزانه (تایم اختیاری/بدون تایم + تکرار هر روز + حذف امروز یا همه روزها + ایموجی انتخابی) ====================
  document.getElementById('openAddTaskModalBtn')?.addEventListener('click', () => {
    openAddTaskModal(uiState.catFilter === 'study' ? 'study' : 'general');
  });

  document.getElementById('closeAddTaskModalBtn')?.addEventListener('click', () => {
    const modal = document.getElementById('addTaskModal');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  });

  document.getElementById('modalTaskNoTimeCheckbox')?.addEventListener('change', e => {
    const timeInp = document.getElementById('modalTaskEstMinInput');
    if (e.target.checked) {
      timeInp.value = '';
      timeInp.disabled = true;
    } else {
      timeInp.disabled = false;
    }
  });

  document.getElementById('modalTaskCategorySelect')?.addEventListener('change', syncAddTaskModalCategoryState);

  document.getElementById('openCategoryManagerBtn')?.addEventListener('click', openCategoryManagerModal);
  document.getElementById('closeCategoryManagerBtn')?.addEventListener('click', () => {
    const modal = document.getElementById('categoryManagerModal');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  });

  document.getElementById('emojiChoicesGrid')?.addEventListener('click', e => {
    const em = e.target.closest('[data-pick-emoji]')?.dataset.pickEmoji;
    if (!em) return;
    uiState.selectedEmoji = em;
    renderEmojiPickerGrid();
  });

  document.getElementById('customCategoryForm')?.addEventListener('submit', e => {
    e.preventDefault();
    const name = document.getElementById('customCatNameInput').value.trim();
    const icon = uiState.selectedEmoji || '🎯';
    const color = document.getElementById('customCatColorSelect').value || 'indigo';
    if (!name) return;

    const pd = getStudentData();
    if (!Array.isArray(pd.customCategories)) pd.customCategories = [];
    const now = Date.now();
    const newId = `cat-${now}`;
    pd.customCategories.push({ id: newId, name, icon, color, updatedAt: now });
    document.getElementById('customCatNameInput').value = '';
    saveStudentState(onToast);
    renderCategoryManagerModal();
    populateAddTaskModalCategories(newId);
    onToast(`دسته‌بندی «${name}» ساخته شد ✓`, 'success');
  });

  document.getElementById('customCategoriesList')?.addEventListener('click', e => {
    const delId = e.target.closest('[data-del-custom-cat]')?.dataset.delCustomCat;
    if (!delId) return;
    const pd = getStudentData();
    const now = Date.now();
    const target = (pd.customCategories || []).find(c => c.id === delId);
    if (target) {
      target.deleted = true;
      target.deletedAt = now;
      target.updatedAt = now;
    }
    saveStudentState(onToast);
    renderCategoryManagerModal();
    populateAddTaskModalCategories('general');
    renderTasks();
  });

  document.getElementById('addTaskModalForm')?.addEventListener('submit', e => {
    e.preventDefault();
    const category = document.getElementById('modalTaskCategorySelect').value || 'general';
    const noTime = document.getElementById('modalTaskNoTimeCheckbox')?.checked;
    const rawMin = document.getElementById('modalTaskEstMinInput').value.trim();
    const estMinutes = (!noTime && rawMin !== '') ? Math.max(0, Number(rawMin) || 0) : 0;
    const repeatDaily = Boolean(document.getElementById('modalTaskRepeatDailyCheckbox')?.checked);

    const pd = getStudentData();
    const dayEntry = ensureDayEntry(selectedDateISO);

    if (category === 'study') {
      const subjects = getCurrentStudentSubjects();
      const subId = document.getElementById('modalTaskStudySubjectSelect').value;
      const sub = subjects.find(s => s.id === subId) || subjects[0];
      const studyType = document.getElementById('modalTaskStudyTypeSelect').value || 'مطالعه';

      const { taskItem } = addStudyPlanAndLinkedTask(dayEntry, {
        subjectId: sub.id,
        subjectName: sub.name,
        studyType,
        plannedMinutes: estMinutes,
        topic: ''
      });
      uiState.selectedScheduleTaskId = taskItem.id;
    } else {
      const title = document.getElementById('modalTaskTitleInput').value.trim();
      if (!title) return;
      const priority = Number(document.getElementById('modalTaskPrioritySelect').value) || 2;
      const recurrenceId = repeatDaily ? `rec-${Date.now()}-${Math.random().toString(36).slice(2, 5)}` : '';

      const item = addDailyTaskToDay(dayEntry, {
        title,
        category,
        priority,
        estMinutes,
        repeatDaily,
        recurrenceId
      });
      if (!uiState.focusTaskId) uiState.focusTaskId = item.id;
      uiState.selectedScheduleTaskId = item.id;

      // اگر تکرار برای هر روز فعال باشد، در روزهای دیگر ثبت‌شده یا ۳۰ روز آینده نیز اضافه می‌شود
      if (repeatDaily) {
        const baseD = isoToDateObj(selectedDateISO);
        for (let offset = 1; offset <= 14; offset++) {
          const nextD = new Date(baseD);
          nextD.setDate(baseD.getDate() + offset);
          const nextIso = dateObjToISO(nextD);
          const nextLog = ensureDayEntry(nextIso);
          addDailyTaskToDay(nextLog, {
            title,
            category,
            priority,
            estMinutes,
            repeatDaily: true,
            recurrenceId
          });
        }
        Object.keys(pd.dailyLogs || {}).forEach(dKey => {
          if (dKey !== selectedDateISO) {
            const otherLog = ensureDayEntry(dKey);
            const already = getActiveItems(otherLog.tasks).some(t => t.recurrenceId === recurrenceId);
            if (!already) {
              addDailyTaskToDay(otherLog, {
                title,
                category,
                priority,
                estMinutes,
                repeatDaily: true,
                recurrenceId
              });
            }
          }
        });
      }
    }

    const modal = document.getElementById('addTaskModal');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
    saveStudentState(onToast);
    renderAllStudent(onToast);
    onToast(repeatDaily ? 'کار برای روزها ثبت شد ✓' : 'کار جدید اضافه شد ✓', 'success');
  });

  function executeDeleteTaskScope(scope) {
    const pending = uiState.pendingDeleteTask;
    if (!pending) return;
    const pd = getStudentData();
    const now = Date.now();

    const removeFromEntry = (entry, taskId) => {
      const t = entry.tasks.find(x => x.id === taskId);
      if (!t) return;
      t.deleted = true;
      t.deletedAt = now;
      t.updatedAt = now;
      if (t.linkedStudyPlanId) {
        const sp = entry.studyPlan.find(p => p.id === t.linkedStudyPlanId);
        if (sp) {
          sp.deleted = true;
          sp.deletedAt = now;
          sp.updatedAt = now;
        }
        recalcDayStudyMinutes(entry);
      }
    };

    if (scope === 'all_days' && pending.recurrenceId) {
      Object.values(pd.dailyLogs || {}).forEach(lg => {
        if (!Array.isArray(lg.tasks)) return;
        lg.tasks.forEach(t => {
          if (t.recurrenceId === pending.recurrenceId && !t.deleted) {
            t.deleted = true;
            t.deletedAt = now;
            t.updatedAt = now;
          }
        });
      });
      onToast('کار از همه روزها حذف شد.', 'info');
    } else {
      const currentEntry = ensureDayEntry(pending.dateISO || selectedDateISO);
      removeFromEntry(currentEntry, pending.taskId);
      onToast('کار برای این روز حذف شد.', 'info');
    }

    if (uiState.focusTaskId === pending.taskId) uiState.focusTaskId = null;
    uiState.pendingDeleteTask = null;
    const delModal = document.getElementById('deleteTaskScopeModal');
    delModal.classList.add('hidden');
    delModal.classList.remove('flex');

    saveStudentState(onToast);
    renderAllStudent(onToast);
  }

  document.getElementById('deleteTaskOnlyTodayBtn')?.addEventListener('click', () => executeDeleteTaskScope('today'));
  document.getElementById('deleteTaskAllDaysBtn')?.addEventListener('click', () => executeDeleteTaskScope('all_days'));
  document.getElementById('cancelDeleteTaskScopeBtn')?.addEventListener('click', () => {
    uiState.pendingDeleteTask = null;
    const delModal = document.getElementById('deleteTaskScopeModal');
    delModal.classList.add('hidden');
    delModal.classList.remove('flex');
  });

  function handleTaskClick(e) {
    const toggleId = e.target.closest('[data-toggle-task]')?.dataset.toggleTask;
    const delId = e.target.closest('[data-del-task]')?.dataset.delTask;
    const dayEntry = ensureDayEntry(selectedDateISO);
    const now = Date.now();

    if (toggleId) {
      const t = dayEntry.tasks.find(x => x.id === toggleId && !x.deleted);
      if (!t) return;

      if (t.category === 'study') {
        switchMainTab('study');
        onToast('برای ثبت انجام درس و میزان مطالعه، از تب درس‌ها اقدام کن 📚', 'info');
        return;
      }

      const current = getTaskStatus(t);
      const next = current === 'pending' ? 'completed' : (current === 'completed' ? 'skipped' : 'pending');
      t.status = next;
      t.completed = next === 'completed';
      t.updatedAt = now;
      if (next !== 'pending' && uiState.focusTaskId === t.id) uiState.focusTaskId = null;
      saveStudentState(onToast);
      renderAllStudent(onToast);
      return;
    }

    if (delId) {
      const t = dayEntry.tasks.find(x => x.id === delId);
      if (!t) return;
      uiState.pendingDeleteTask = {
        taskId: t.id,
        dateISO: selectedDateISO,
        recurrenceId: t.recurrenceId || ''
      };
      document.getElementById('deleteTaskModalTitle').textContent = `حذف «${t.title}»`;
      const allDaysBtn = document.getElementById('deleteTaskAllDaysBtn');
      if (allDaysBtn) {
        allDaysBtn.classList.toggle('hidden', !t.recurrenceId);
      }
      const delModal = document.getElementById('deleteTaskScopeModal');
      delModal.classList.remove('hidden');
      delModal.classList.add('flex');
    }
  }
  document.getElementById('taskListContainer').addEventListener('click', handleTaskClick);
  document.getElementById('dashTasksPreviewList').addEventListener('click', handleTaskClick);

  document.getElementById('tasksCategoryFilterBar')?.addEventListener('click', e => {
    const btn = e.target.closest('[data-cat-filter]');
    if (!btn) return;
    uiState.catFilter = btn.dataset.catFilter;
    uiState.studySubFilter = 'all';
    renderTasks();
  });

  document.getElementById('tasksStudySubjectsBar')?.addEventListener('click', e => {
    const btn = e.target.closest('[data-study-sub-filter]');
    if (!btn) return;
    uiState.studySubFilter = btn.dataset.studySubFilter;
    renderTasks();
  });

  document.getElementById('tasksSortSelect')?.addEventListener('change', e => {
    uiState.taskSortBy = e.target.value || 'priority';
    renderTasks();
  });

  document.getElementById('clearCompletedBtn').addEventListener('click', () => {
    const dayEntry = ensureDayEntry(selectedDateISO);
    const now = Date.now();
    dayEntry.tasks.forEach(t => {
      if (getTaskStatus(t) === 'completed' && !t.deleted) {
        t.deleted = true;
        t.deletedAt = now;
        t.updatedAt = now;
      }
    });
    saveStudentState(onToast); renderAllStudent(onToast);
  });

  document.getElementById('copyUnfinishedToTomorrowBtn').addEventListener('click', () => {
    const dayEntry = ensureDayEntry(selectedDateISO);
    const unfinished = getActiveItems(dayEntry.tasks).filter(t => getTaskStatus(t) === 'pending');
    if (unfinished.length === 0) { onToast('کار در انتظار انجامی وجود ندارد.', 'info'); return; }
    const nextD = isoToDateObj(selectedDateISO);
    nextD.setDate(nextD.getDate() + 1);
    const nextEntry = ensureDayEntry(dateObjToISO(nextD));
    const now = Date.now();
    unfinished.forEach((t, idx) => {
      if (t.category === 'study') {
        addStudyPlanAndLinkedTask(nextEntry, {
          subjectId: t.subjectId || 'hesaban2',
          subjectName: t.subjectName || t.title,
          studyType: 'مطالعه',
          plannedMinutes: t.estMinutes || 0,
          topic: ''
        });
      } else {
        nextEntry.tasks.unshift({ ...t, id: `cp-${now}-${idx}`, status: 'pending', completed: false, updatedAt: now });
      }
    });
    saveStudentState(onToast);
    onToast(`${toPersianDigits(unfinished.length)} کار به روز بعد منتقل شد.`, 'success');
  });

  // ==================== چرتکه روزهای سال ====================
  document.getElementById('annualLogYearSelect')?.addEventListener('change', e => {
    annualLogState.jy = Number(e.target.value);
    annualLogState.selectedJm = null;
    renderAnnualJalaliLogsView();
  });

  document.getElementById('annualMonthsMatrixGrid')?.addEventListener('click', e => {
    const m = Number(e.target.closest('[data-select-annual-month]')?.dataset.selectAnnualMonth);
    if (!m) return;
    annualLogState.selectedJm = annualLogState.selectedJm === m ? null : m;
    renderAnnualJalaliLogsView();
  });

  document.getElementById('annualMonthDaysNumbersGrid')?.addEventListener('click', e => {
    const iso = e.target.closest('[data-open-day-log-modal]')?.dataset.openDayLogModal;
    if (!iso) return;
    openDayLogDetailModal(iso);
  });

  document.getElementById('closeDayLogModalBtn')?.addEventListener('click', () => {
    const m = document.getElementById('dayLogDetailModal');
    m.classList.add('hidden');
    m.classList.remove('flex');
  });

  document.getElementById('dayLogJumpToPlannerBtn')?.addEventListener('click', e => {
    const iso = e.currentTarget.dataset.jumpIso;
    if (!iso) return;
    const m = document.getElementById('dayLogDetailModal');
    m.classList.add('hidden');
    m.classList.remove('flex');
    selectPlannerDate(iso);
    switchMainTab('dashboard');
    onToast(`پلنر ${formatJalaliShort(iso)} باز شد`, 'info');
  });

  // ==================== پارکینگ ایده‌ها ====================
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

  // ==================== روزشمار و ریمایندر ====================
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

  document.getElementById('notifListContainer')?.addEventListener('click', e => {
    const delId = e.target.closest('[data-del-notif]')?.dataset.delNotif;
    const dismissBcId = e.target.closest('[data-dismiss-broadcast]')?.dataset.dismissBroadcast;
    const user = store.currentUser;
    if (!user) return;

    if (delId && user.role === 'student') {
      const pd = getStudentData();
      const now = Date.now();
      const n = pd.notifications.find(x => x.id === delId);
      if (n) {
        n.deleted = true;
        n.deletedAt = now;
        n.updatedAt = now;
      }
      saveStudentState(onToast);
      renderNotifications();
      return;
    }

    if (dismissBcId) {
      if (user.role === 'student') {
        const pd = getStudentData();
        if (!Array.isArray(pd.dismissedBroadcastIds)) pd.dismissedBroadcastIds = [];
        if (!pd.dismissedBroadcastIds.includes(dismissBcId)) pd.dismissedBroadcastIds.push(dismissBcId);
        saveStudentState(onToast);
      } else {
        if (!Array.isArray(user.dismissedBroadcastIds)) user.dismissedBroadcastIds = [];
        if (!user.dismissedBroadcastIds.includes(dismissBcId)) user.dismissedBroadcastIds.push(dismissBcId);
        store.pushSingleUserToSupabase(user);
      }
      renderNotifications();
    }
  });

  document.getElementById('clearAllNotifsBtn')?.addEventListener('click', () => {
    const user = store.currentUser;
    if (!user) return;
    const globalNotifs = getGlobalNotificationsForUser(user);
    if (user.role === 'student') {
      const pd = getStudentData();
      const now = Date.now();
      pd.notifications.forEach(n => {
        if (!n.deleted) {
          n.deleted = true;
          n.deletedAt = now;
          n.updatedAt = now;
        }
      });
      if (!Array.isArray(pd.dismissedBroadcastIds)) pd.dismissedBroadcastIds = [];
      globalNotifs.forEach(g => {
        if (!pd.dismissedBroadcastIds.includes(g.id)) pd.dismissedBroadcastIds.push(g.id);
      });
      saveStudentState(onToast);
    } else {
      if (!Array.isArray(user.dismissedBroadcastIds)) user.dismissedBroadcastIds = [];
      globalNotifs.forEach(g => {
        if (!user.dismissedBroadcastIds.includes(g.id)) user.dismissedBroadcastIds.push(g.id);
      });
      store.pushSingleUserToSupabase(user);
    }
    renderNotifications();
  });

  document.getElementById('dismissLiveBannerBtn').addEventListener('click', () => {
    document.getElementById('liveReminderBanner').classList.add('hidden');
  });
}
