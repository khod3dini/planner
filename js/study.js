import { GRADE_TRACKS, getSubjectsForTrack, getTrackLabel, createDefaultStudentPlannerData, getActiveItems } from './storage.js';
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

export function recalcDayStudyMinutes(dayEntry) {
  const activeSessions = getActiveItems(dayEntry.studySessions);
  if (activeSessions.length > 0) {
    dayEntry.studyMinutes = activeSessions.reduce((acc, s) => acc + (Number(s.minutes) || 0), 0);
  } else {
    dayEntry.studyMinutes = 0;
  }
}

export function populateSubjectDropdowns() {
  const subjects = getCurrentStudentSubjects();
  ['dashStudySubjectSelect', 'swSubjectSelect', 'fullStudySubjectSelect'].forEach(id => {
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
}

export function renderStudySection(dayEntry) {
  const pd = getStudentData();
  const trackId = getCurrentStudentTrack();
  const trackLabel = getTrackLabel(trackId);
  const subjects = getSubjectsForTrack(trackId);

  populateSubjectDropdowns();

  const dashTitleEl = document.getElementById('dashStudySectionTitle');
  if (dashTitleEl) dashTitleEl.textContent = `📚 درس (${trackLabel})`;

  const tabSubtitleEl = document.getElementById('studyTabTrackSubtitle');
  if (tabSubtitleEl) tabSubtitleEl.textContent = `رشته و پایه: ${trackLabel}`;

  const breakdownTitleEl = document.getElementById('subjectsBreakdownTitle');
  if (breakdownTitleEl) breakdownTitleEl.textContent = `📐 تفکیک دروس ${trackLabel}`;

  recalcDayStudyMinutes(dayEntry);
  const totalMins = Number(dayEntry.studyMinutes) || 0;
  const goalMins = Number(pd.dailyStudyGoalMinutes) || 180;
  const pct = Math.min(100, Math.round((totalMins / goalMins) * 100));

  document.getElementById('dashStudyProgressText').textContent = formatMinutesReadable(totalMins);
  document.getElementById('dashStudyGoalText').textContent = `هدف: ${toPersianDigits(goalMins)} د (${toPersianDigits(pct)}٪)`;
  document.getElementById('dashStudyProgressBar').style.width = `${pct}%`;

  document.getElementById('studyTabTotalBadge').textContent = formatMinutesReadable(totalMins);
  document.getElementById('studyProgressPercentLabel').textContent = `${toPersianDigits(pct)}٪ از هدف روزانه`;
  document.getElementById('studyGoalMinutesLabel').textContent = `هدف روزانه: ${formatMinutesReadable(goalMins)}`;
  document.getElementById('studyMainProgressBar').style.width = `${pct}%`;
  document.getElementById('dailyStudyGoalInput').value = goalMins;

  const activeSessions = getActiveItems(dayEntry.studySessions);
  const sessionsUl = document.getElementById('studySessionsListContainer');
  sessionsUl.innerHTML = '';
  if (activeSessions.length === 0) {
    sessionsUl.innerHTML = '<p class="text-xs text-slate-400 text-center py-4">هنوز پارت درسی برای این روز ثبت نشده است.</p>';
  } else {
    activeSessions.forEach(ses => {
      const sub = subjects.find(s => s.id === ses.subjectId) || { name: ses.subjectName || 'درس', icon: '📚' };
      const li = document.createElement('li');
      li.className = 'p-3 rounded-2xl bg-slate-100/75 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/70 flex items-center justify-between gap-3';
      li.innerHTML = `
        <div class="min-w-0 flex-1 space-y-1">
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-xs sm:text-sm font-extrabold text-emerald-400">${sub.icon} ${escapeHtml(sub.name)}</span>
            <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300">${escapeHtml(ses.studyType || 'مطالعه')}</span>
            <span class="text-xs font-black text-slate-200">${formatMinutesReadable(ses.minutes)}</span>
            ${ses.testCount ? `<span class="text-[11px] font-bold text-amber-400">(${toPersianDigits(ses.testCount)} تست)</span>` : ''}
          </div>
          ${ses.topic ? `<p class="text-xs text-slate-400 truncate">${escapeHtml(ses.topic)}</p>` : ''}
        </div>
        <button type="button" data-del-study-ses="${ses.id}" class="text-xs text-slate-400 hover:text-rose-400 px-2 py-1 cursor-pointer">✕</button>
      `;
      sessionsUl.appendChild(li);
    });
  }

  const subGrid = document.getElementById('subjectsBreakdownGrid');
  subGrid.innerHTML = '';
  subjects.forEach(sub => {
    const subSessions = activeSessions.filter(s => s.subjectId === sub.id);
    const subMins = subSessions.reduce((acc, s) => acc + (Number(s.minutes) || 0), 0);
    const subTests = subSessions.reduce((acc, s) => acc + (Number(s.testCount) || 0), 0);

    const card = document.createElement('div');
    card.className = `p-3 rounded-2xl border flex items-center justify-between gap-2 ${
      subMins > 0
        ? 'bg-emerald-500/10 border-emerald-500/35'
        : 'bg-slate-100/50 dark:bg-slate-800/40 border-slate-200/50 dark:border-slate-800'
    }`;
    card.innerHTML = `
      <div>
        <p class="text-xs font-extrabold">${sub.icon} ${sub.name}</p>
        ${subTests > 0 ? `<p class="text-[10px] text-amber-400 mt-0.5">${toPersianDigits(subTests)} تست</p>` : ''}
      </div>
      <span class="text-xs font-black ${subMins > 0 ? 'text-emerald-400' : 'text-slate-500'}">
        ${subMins > 0 ? formatMinutesReadable(subMins) : '۰ د'}
      </span>
    `;
    subGrid.appendChild(card);
  });
}
