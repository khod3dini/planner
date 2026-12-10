import {
  GRADE_TRACKS, getSubjectsForTrack, getTrackLabel,
  createDefaultStudentPlannerData, getActiveItems
} from './storage.js';
import { formatMinutesReadable, toPersianDigits, escapeHtml } from './jalali.js';

export function getStudentData() {
  if (!window.__plannerCurrentUser || window.__plannerCurrentUser.role !== 'student') {
    return createDefaultStudentPlannerData();
  }
  if (!window.__plannerCurrentUser.plannerData) {
    const track = window.__plannerCurrentUser.gradeTrack || '12_math';
    window.__plannerCurrentUser.plannerData = createDefaultStudentPlannerData(180, track);
  }
  return window.__plannerCurrentUser.plannerData;
}

export function getCurrentStudentTrack() {
  const user = window.__plannerCurrentUser;
  const track = user?.gradeTrack || user?.plannerData?.gradeTrack || '12_math';
  return GRADE_TRACKS[track] ? track : '12_math';
}

export function getCurrentStudentSubjects() {
  return getSubjectsForTrack(getCurrentStudentTrack());
}

export function getDayStudyGoalMinutes(dayEntry) {
  const pd = getStudentData();
  if (dayEntry && dayEntry.studyGoalMinutes !== null && dayEntry.studyGoalMinutes !== undefined && Number(dayEntry.studyGoalMinutes) > 0) {
    return Number(dayEntry.studyGoalMinutes);
  }
  return Number(pd.dailyStudyGoalMinutes) || 180;
}

export function recalcDayStudyMinutes(dayEntry) {
  const activePlan = getActiveItems(dayEntry.studyPlan);
  const completedPlanMins = activePlan
    .filter(p => p.status === 'completed')
    .reduce((acc, p) => acc + (Number(p.actualMinutes) || 0), 0);

  const activeLegacySessions = getActiveItems(dayEntry.studySessions);
  const legacyMins = activeLegacySessions.reduce((acc, s) => acc + (Number(s.minutes) || 0), 0);

  dayEntry.studyMinutes = completedPlanMins + legacyMins;
}

export function populateSubjectDropdowns(dayEntry = null) {
  const subjects = getCurrentStudentSubjects();
  ['dashStudySubjectSelect', 'fullStudySubjectSelect'].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    const prev = el.value;
    el.innerHTML = '';
    subjects.forEach(sub => {
      const opt = document.createElement('option');
      opt.value = sub.id;
      opt.textContent = `${sub.icon} ${sub.name}`;
      el.appendChild(opt);
    });
    if (prev && subjects.some(s => s.id === prev)) {
      el.value = prev;
    }
  });

  // کرنومتر از بین درس‌های برنامه درسی امروز انتخاب کند
  const swSel = document.getElementById('swPlanItemSelect');
  if (swSel) {
    const prevSw = swSel.value;
    const activePlan = dayEntry ? getActiveItems(dayEntry.studyPlan) : [];
    swSel.innerHTML = '';
    if (activePlan.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = 'ابتدا درسی به برنامه امروز اضافه کن';
      swSel.appendChild(opt);
    } else {
      activePlan.forEach(item => {
        const opt = document.createElement('option');
        opt.value = item.id;
        const statusMark = item.status === 'completed' ? '✓ ' : (item.status === 'skipped' ? '✕ ' : '');
        opt.textContent = `${statusMark}${item.subjectName}${item.topic ? ` (${item.topic})` : ''}`;
        swSel.appendChild(opt);
      });
      if (prevSw && activePlan.some(p => p.id === prevSw)) {
        swSel.value = prevSw;
      }
    }
  }
}

export function renderStudySection(dayEntry) {
  const trackId = getCurrentStudentTrack();
  const trackLabel = getTrackLabel(trackId);
  const subjects = getSubjectsForTrack(trackId);

  populateSubjectDropdowns(dayEntry);

  const dashTitleEl = document.getElementById('dashStudySectionTitle');
  if (dashTitleEl) dashTitleEl.textContent = `📚 برنامه درسی (${trackLabel})`;

  const tabSubtitleEl = document.getElementById('studyTabTrackSubtitle');
  if (tabSubtitleEl) tabSubtitleEl.textContent = `رشته و پایه: ${trackLabel}`;

  const breakdownTitleEl = document.getElementById('subjectsBreakdownTitle');
  if (breakdownTitleEl) breakdownTitleEl.textContent = `📐 تفکیک دروس ${trackLabel}`;

  recalcDayStudyMinutes(dayEntry);
  const activePlan = getActiveItems(dayEntry.studyPlan);
  const plannedTotalMins = activePlan.reduce((acc, p) => acc + (Number(p.plannedMinutes) || 0), 0);
  const totalActualMins = Number(dayEntry.studyMinutes) || 0;
  const goalMins = getDayStudyGoalMinutes(dayEntry);
  const pct = Math.min(100, Math.round((totalActualMins / goalMins) * 100));

  document.getElementById('dashStudyProgressText').textContent =
    `${formatMinutesReadable(totalActualMins)} خوانده‌شده${plannedTotalMins > 0 ? ` از ${formatMinutesReadable(plannedTotalMins)} برنامه` : ''}`;
  document.getElementById('dashStudyGoalText').textContent = `هدف امروز: ${toPersianDigits(goalMins)} د (${toPersianDigits(pct)}٪)`;
  document.getElementById('dashStudyProgressBar').style.width = `${pct}%`;

  document.getElementById('studyTabTotalBadge').textContent =
    `${formatMinutesReadable(totalActualMins)} / ${formatMinutesReadable(plannedTotalMins)} برنامه`;
  document.getElementById('studyProgressPercentLabel').textContent = `${toPersianDigits(pct)}٪ از هدف امروز (${formatMinutesReadable(totalActualMins)})`;
  document.getElementById('studyGoalMinutesLabel').textContent = `هدف این روز: ${formatMinutesReadable(goalMins)}`;
  document.getElementById('studyMainProgressBar').style.width = `${pct}%`;
  document.getElementById('dailyStudyGoalInput').value = goalMins;

  // لیست برنامه درسی امروز
  const planUl = document.getElementById('studySessionsListContainer');
  planUl.innerHTML = '';
  if (activePlan.length === 0) {
    planUl.innerHTML = '<p class="text-xs text-slate-400 text-center py-5">هنوز درسی در برنامه درسی امروز ثبت نشده است.</p>';
  } else {
    activePlan.forEach(item => {
      const sub = subjects.find(s => s.id === item.subjectId) || { name: item.subjectName || 'درس', icon: '📚' };
      const isCompleted = item.status === 'completed';
      const isSkipped = item.status === 'skipped';

      let statusBadge = '<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-300">در انتظار</span>';
      if (isCompleted) {
        statusBadge = `<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400">انجام شد (${formatMinutesReadable(item.actualMinutes || 0)}${item.testCount ? ` • ${toPersianDigits(item.testCount)} تست` : ''})</span>`;
      } else if (isSkipped) {
        statusBadge = '<span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-400">خوانده نشد</span>';
      }

      const li = document.createElement('li');
      li.className = `p-3.5 rounded-2xl border flex items-center justify-between gap-3 transition-all ${
        isCompleted
          ? 'bg-emerald-500/10 border-emerald-500/35'
          : (isSkipped
            ? 'bg-rose-500/5 border-rose-500/25 opacity-75'
            : 'bg-slate-100/75 dark:bg-slate-800/70 border-slate-200/70 dark:border-slate-700/70')
      }`;

      li.innerHTML = `
        <div class="min-w-0 flex-1 space-y-1">
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-xs sm:text-sm font-extrabold ${isCompleted ? 'text-emerald-400' : 'text-slate-100'}">${sub.icon} ${escapeHtml(sub.name)}</span>
            <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300">${escapeHtml(item.studyType || 'مطالعه')}</span>
            ${item.plannedMinutes ? `<span class="text-[11px] text-slate-400">برنامه: ${formatMinutesReadable(item.plannedMinutes)}</span>` : ''}
            ${statusBadge}
          </div>
          ${item.topic ? `<p class="text-xs text-slate-400 truncate">${escapeHtml(item.topic)}</p>` : ''}
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <button type="button" data-open-study-complete="${item.id}" title="ثبت انجام درس و میزان مطالعه/تست"
            class="px-2.5 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500 text-emerald-400 hover:text-slate-950 text-xs font-extrabold transition-all cursor-pointer">
            ✓ ثبت گزارش
          </button>
          <button type="button" data-del-study-plan="${item.id}" title="حذف از برنامه امروز"
            class="px-2 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500 text-rose-400 hover:text-white text-xs font-bold transition-all cursor-pointer">
            ✕
          </button>
        </div>
      `;
      planUl.appendChild(li);
    });
  }

  // تفکیک دروس پایه تحصیلی کاربر (برنامه vs خوانده‌شده)
  const subGrid = document.getElementById('subjectsBreakdownGrid');
  subGrid.innerHTML = '';
  subjects.forEach(sub => {
    const subItems = activePlan.filter(p => p.subjectId === sub.id);
    const plannedMins = subItems.reduce((acc, p) => acc + (Number(p.plannedMinutes) || 0), 0);
    const actualMins = subItems
      .filter(p => p.status === 'completed')
      .reduce((acc, p) => acc + (Number(p.actualMinutes) || 0), 0);
    const subTests = subItems
      .filter(p => p.status === 'completed')
      .reduce((acc, p) => acc + (Number(p.testCount) || 0), 0);

    const hasAny = plannedMins > 0 || actualMins > 0;
    const card = document.createElement('div');
    card.className = `p-3 rounded-2xl border flex items-center justify-between gap-2 ${
      actualMins > 0
        ? 'bg-emerald-500/10 border-emerald-500/35'
        : (plannedMins > 0
          ? 'bg-indigo-500/10 border-indigo-500/30'
          : 'bg-slate-100/50 dark:bg-slate-800/40 border-slate-200/50 dark:border-slate-800')
    }`;
    card.innerHTML = `
      <div>
        <p class="text-xs font-extrabold">${sub.icon} ${sub.name}</p>
        ${plannedMins > 0 ? `<p class="text-[10px] text-slate-400 mt-0.5">برنامه: ${formatMinutesReadable(plannedMins)}</p>` : ''}
        ${subTests > 0 ? `<p class="text-[10px] text-amber-400 mt-0.5">${toPersianDigits(subTests)} تست</p>` : ''}
      </div>
      <span class="text-xs font-black ${actualMins > 0 ? 'text-emerald-400' : (hasAny ? 'text-indigo-300' : 'text-slate-500')}">
        ${actualMins > 0 ? formatMinutesReadable(actualMins) : '۰ د'}
      </span>
    `;
    subGrid.appendChild(card);
  });
}
