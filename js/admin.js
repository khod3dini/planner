import { store, createDefaultStudentPlannerData } from './storage.js';
import { formatJalaliFull, formatMinutesReadable, toPersianDigits, escapeHtml, getTodayISO } from './jalali.js';

let currentRoleFilter = 'all';

export function renderAdminDashboard() {
  const user = store.currentUser;
  if (!user || user.role !== 'admin') return;

  if (!store.accountsDB.systemConfig) {
    store.accountsDB.systemConfig = { defaultStudyGoalMinutes: 180, broadcastMessage: '' };
  }

  document.getElementById('adminNameBadge').textContent = `ادمین: ${user.fullName}`;
  document.getElementById('adminHeaderDate').textContent = formatJalaliFull(getTodayISO());
  document.getElementById('adminDefaultStudyGoalInput').value = store.accountsDB.systemConfig.defaultStudyGoalMinutes || 180;
  document.getElementById('adminBroadcastMsgInput').value = store.accountsDB.systemConfig.broadcastMessage || '';

  const allUsers = Object.values(store.accountsDB.users || {});
  const students = allUsers.filter(u => u.role === 'student');
  const counselors = allUsers.filter(u => u.role === 'counselor');

  let totalStudyMins = 0;
  let totalLinksCount = 0;
  students.forEach(s => {
    const logs = s.plannerData?.dailyLogs || {};
    Object.values(logs).forEach(lg => {
      totalStudyMins += Number(lg?.studyMinutes || 0);
    });
  });
  counselors.forEach(c => {
    totalLinksCount += Array.isArray(c.linkedStudents) ? c.linkedStudents.length : 0;
  });

  document.getElementById('adminStatsGrid').innerHTML = `
    <div class="p-4 rounded-2xl bg-white/85 dark:bg-slate-900/85 border border-slate-200 dark:border-slate-800 shadow-lg">
      <p class="text-[11px] text-slate-400">کل کاربران</p>
      <p class="text-lg font-black text-indigo-400 mt-1">${toPersianDigits(allUsers.length)} حساب</p>
    </div>
    <div class="p-4 rounded-2xl bg-white/85 dark:bg-slate-900/85 border border-slate-200 dark:border-slate-800 shadow-lg">
      <p class="text-[11px] text-slate-400">دانش‌آموزان / مشاوران</p>
      <p class="text-lg font-black text-emerald-400 mt-1">${toPersianDigits(students.length)} / ${toPersianDigits(counselors.length)}</p>
    </div>
    <div class="p-4 rounded-2xl bg-white/85 dark:bg-slate-900/85 border border-slate-200 dark:border-slate-800 shadow-lg">
      <p class="text-[11px] text-slate-400">اتصال‌های فعال مشاور</p>
      <p class="text-lg font-black text-amber-400 mt-1">${toPersianDigits(totalLinksCount)} اتصال</p>
    </div>
    <div class="p-4 rounded-2xl bg-white/85 dark:bg-slate-900/85 border border-slate-200 dark:border-slate-800 shadow-lg">
      <p class="text-[11px] text-slate-400">مجموع مطالعه ثبت‌شده</p>
      <p class="text-sm sm:text-base font-black text-sky-400 mt-1">${formatMinutesReadable(totalStudyMins)}</p>
    </div>
    <div class="p-4 rounded-2xl bg-white/85 dark:bg-slate-900/85 border border-slate-200 dark:border-slate-800 shadow-lg col-span-2 lg:col-span-1">
      <p class="text-[11px] text-slate-400">وضعیت همگام‌سازی</p>
      <p class="text-xs sm:text-sm font-black mt-1">${escapeHtml(store.accountsDB.lastSyncStatus || 'محلی')}</p>
    </div>
  `;

  // پر کردن لیست مشاوران برای مدیریت اتصال‌ها
  const cSel = document.getElementById('adminCounselorSelect');
  const prevC = cSel.value;
  cSel.innerHTML = '';
  if (counselors.length === 0) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = 'مشاوری ثبت نشده است';
    cSel.appendChild(opt);
  } else {
    counselors.forEach(c => {
      const opt = document.createElement('option');
      opt.value = c.username;
      opt.textContent = `${c.fullName} (${c.username})`;
      cSel.appendChild(opt);
    });
    if (prevC && counselors.some(c => c.username === prevC)) cSel.value = prevC;
  }

  // نمایش فهرست اتصال‌های مشاور و دانش‌آموز
  const linksBox = document.getElementById('adminLinksList');
  linksBox.innerHTML = '';
  const allPairs = [];
  counselors.forEach(c => {
    (c.linkedStudents || []).forEach(stuUname => {
      const stu = store.accountsDB.users[stuUname];
      allPairs.push({ counselor: c, studentUsername: stuUname, student: stu });
    });
  });

  if (allPairs.length === 0) {
    linksBox.innerHTML = '<p class="text-xs text-slate-400 col-span-full py-2">هیچ اتصال مشاور-دانش‌آموزی ثبت نشده است.</p>';
  } else {
    allPairs.forEach(pair => {
      const div = document.createElement('div');
      div.className = 'p-3 rounded-2xl bg-slate-100/80 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2 text-xs';
      div.innerHTML = `
        <div>
          <span class="font-extrabold text-emerald-400">${escapeHtml(pair.counselor.fullName)}</span>
          <span class="text-slate-400 mx-1.5">←</span>
          <span class="font-extrabold text-indigo-300">${pair.student ? escapeHtml(pair.student.fullName) : escapeHtml(pair.studentUsername)}</span>
          ${pair.student?.shareCode ? `<span class="text-[10px] text-slate-400 mr-1.5" dir="ltr">(${pair.student.shareCode})</span>` : ''}
        </div>
        <button type="button" data-admin-unlink-c="${escapeHtml(pair.counselor.username)}" data-admin-unlink-s="${escapeHtml(pair.studentUsername)}"
          class="px-2.5 py-1 rounded-xl bg-rose-500/15 text-rose-400 hover:bg-rose-500 hover:text-white font-bold cursor-pointer">
          قطع ارتباط
        </button>
      `;
      linksBox.appendChild(div);
    });
  }

  // جدول کاربران با فیلتر نقش
  const tbody = document.getElementById('adminUsersTableBody');
  tbody.innerHTML = '';
  const filteredUsers = allUsers.filter(u => currentRoleFilter === 'all' || u.role === currentRoleFilter);

  if (filteredUsers.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" class="py-6 text-center text-slate-400">کاربری در این دسته یافت نشد.</td></tr>';
    return;
  }

  const roleLabels = {
    admin: '<span class="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-bold text-[10px]">ادمین</span>',
    counselor: '<span class="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 font-bold text-[10px]">مشاور</span>',
    student: '<span class="px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-400 font-bold text-[10px]">دانش‌آموز</span>'
  };

  filteredUsers.forEach(u => {
    const isDisabled = Boolean(u.disabled);
    const isSelf = u.username === user.username;
    const tr = document.createElement('tr');
    tr.className = isDisabled ? 'opacity-50' : '';
    tr.innerHTML = `
      <td class="py-2.5 px-3 font-bold">${escapeHtml(u.fullName)}</td>
      <td class="py-2.5 px-3 font-mono text-[11px]" dir="ltr">${escapeHtml(u.username)}</td>
      <td class="py-2.5 px-3">${roleLabels[u.role] || escapeHtml(u.role)}</td>
      <td class="py-2.5 px-3 font-mono text-[11px]" dir="ltr">${u.shareCode ? escapeHtml(u.shareCode) : '—'}</td>
      <td class="py-2.5 px-3">
        ${isDisabled
          ? '<span class="px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-400 text-[10px] font-bold">غیرفعال</span>'
          : '<span class="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 text-[10px] font-bold">فعال</span>'}
      </td>
      <td class="py-2.5 px-3 whitespace-nowrap space-x-1 space-x-reverse">
        ${!isSelf ? `
          <button type="button" data-admin-toggle-user="${escapeHtml(u.username)}"
            class="px-2.5 py-1 rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-amber-500 hover:text-slate-950 font-bold text-[11px] cursor-pointer">
            ${isDisabled ? 'فعال‌سازی' : 'غیرفعال'}
          </button>
          <button type="button" data-admin-delete-user="${escapeHtml(u.username)}"
            class="px-2.5 py-1 rounded-lg bg-rose-500/15 text-rose-400 hover:bg-rose-500 hover:text-white font-bold text-[11px] cursor-pointer">
            حذف
          </button>
        ` : '<span class="text-[10px] text-slate-400">حساب فعلی</span>'}
      </td>
    `;
    tbody.appendChild(tr);
  });
}

export function bindAdminEvents({ onToast }) {
  document.getElementById('adminSyncBtn').addEventListener('click', async () => {
    await store.pullFromWorker(onToast);
    await store.pushToWorker(onToast);
    renderAdminDashboard();
    onToast('دیتابیس با سرور همگام شد ✓', 'success');
  });

  document.getElementById('adminSystemSettingsForm').addEventListener('submit', async e => {
    e.preventDefault();
    const goalMins = Number(document.getElementById('adminDefaultStudyGoalInput').value) || 180;
    const broadcastMsg = document.getElementById('adminBroadcastMsgInput').value.trim();

    store.accountsDB.systemConfig = {
      defaultStudyGoalMinutes: goalMins,
      broadcastMessage: broadcastMsg
    };

    Object.values(store.accountsDB.users || {}).forEach(u => {
      if (u.role === 'student') {
        if (!u.plannerData) u.plannerData = createDefaultStudentPlannerData(goalMins);
        else u.plannerData.dailyStudyGoalMinutes = goalMins;
      }
    });

    await store.saveAndSync(onToast);
    renderAdminDashboard();
    onToast('تنظیمات عمومی سیستم ذخیره و همگام شد ✓', 'success');
  });

  document.getElementById('adminLinkForm').addEventListener('submit', async e => {
    e.preventDefault();
    const cUsername = document.getElementById('adminCounselorSelect').value;
    const sInput = document.getElementById('adminStudentCodeOrUserInput').value.trim();
    if (!cUsername) {
      onToast('ابتدا یک حساب مشاور انتخاب کنید.', 'error');
      return;
    }

    const counselor = store.accountsDB.users[cUsername];
    const student = Object.values(store.accountsDB.users || {}).find(
      u => u.role === 'student' && (u.shareCode?.toLowerCase() === sInput.toLowerCase() || u.username === sInput.toLowerCase())
    );

    if (!counselor || !student) {
      onToast('دانش‌آموز یا مشاور مورد نظر یافت نشد.', 'error');
      return;
    }

    if (!Array.isArray(counselor.linkedStudents)) counselor.linkedStudents = [];
    if (!counselor.linkedStudents.includes(student.username)) {
      counselor.linkedStudents.push(student.username);
      store.accountsDB.users[counselor.username] = counselor;
      await store.saveAndSync(onToast);
    }

    document.getElementById('adminStudentCodeOrUserInput').value = '';
    renderAdminDashboard();
    onToast(`اتصال «${student.fullName}» به «${counselor.fullName}» برقرار شد ✓`, 'success');
  });

  document.getElementById('adminLinksList').addEventListener('click', async e => {
    const btn = e.target.closest('[data-admin-unlink-c]');
    if (!btn) return;
    const cUname = btn.dataset.adminUnlinkC;
    const sUname = btn.dataset.adminUnlinkS;
    const counselor = store.accountsDB.users[cUname];
    if (!counselor) return;
    counselor.linkedStudents = (counselor.linkedStudents || []).filter(x => x !== sUname);
    store.accountsDB.users[cUname] = counselor;
    await store.saveAndSync(onToast);
    renderAdminDashboard();
    onToast('ارتباط مشاور و دانش‌آموز قطع شد.', 'info');
  });

  document.querySelectorAll('.admin-role-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      currentRoleFilter = btn.dataset.adminRoleFilter;
      document.querySelectorAll('.admin-role-btn').forEach(b => {
        b.className = b.dataset.adminRoleFilter === currentRoleFilter
          ? 'admin-role-btn px-3 py-1 rounded-xl text-xs font-bold bg-indigo-600 text-white cursor-pointer'
          : 'admin-role-btn px-3 py-1 rounded-xl text-xs font-bold bg-slate-200 dark:bg-slate-800 text-slate-400 cursor-pointer';
      });
      renderAdminDashboard();
    });
  });

  document.getElementById('adminUsersTableBody').addEventListener('click', async e => {
    const toggleUname = e.target.closest('[data-admin-toggle-user]')?.dataset.adminToggleUser;
    const deleteUname = e.target.closest('[data-admin-delete-user]')?.dataset.adminDeleteUser;

    if (toggleUname && store.accountsDB.users[toggleUname]) {
      const target = store.accountsDB.users[toggleUname];
      const nextDisabled = !Boolean(target.disabled);
      target.disabled = nextDisabled;
      target.status = nextDisabled ? 'disabled' : 'active';
      target.updatedAt = Date.now();
      await store.pushSingleUserToSupabase(target);
      renderAdminDashboard();
      onToast(`وضعیت حساب «${target.fullName}» به ${nextDisabled ? 'غیرفعال' : 'فعال'} تغییر کرد ✓`, 'info');
    } else if (deleteUname && store.accountsDB.users[deleteUname]) {
      const target = store.accountsDB.users[deleteUname];
      delete store.accountsDB.users[deleteUname];
      Object.values(store.accountsDB.users || {}).forEach(u => {
        if (Array.isArray(u.linkedStudents)) {
          u.linkedStudents = u.linkedStudents.filter(x => x !== deleteUname);
        }
      });
      await store.saveAndSync(onToast);
      renderAdminDashboard();
      onToast(`حساب «${target.fullName}» حذف شد.`, 'info');
    }
  });
}
