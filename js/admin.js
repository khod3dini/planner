import { store, createDefaultStudentPlannerData, getActiveItems } from './storage.js';
import { formatJalaliFull, formatMinutesReadable, toPersianDigits, escapeHtml, getTodayISO } from './jalali.js';

let currentRoleFilter = 'all';

export function renderAdminDashboard() {
  const user = store.currentUser;
  if (!user || user.role !== 'admin') return;

  if (!store.accountsDB.systemConfig) {
    store.accountsDB.systemConfig = { defaultStudyGoalMinutes: 180, broadcastMessage: '', broadcasts: [] };
  }
  if (!Array.isArray(store.accountsDB.systemConfig.broadcasts)) {
    store.accountsDB.systemConfig.broadcasts = [];
  }

  document.getElementById('adminNameBadge').textContent = `ادمین: ${user.fullName}`;
  document.getElementById('adminHeaderDate').textContent = formatJalaliFull(getTodayISO());
  document.getElementById('adminDefaultStudyGoalInput').value = store.accountsDB.systemConfig.defaultStudyGoalMinutes || 180;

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
      <p class="text-[11px] text-slate-400">نوتیف‌های سراسری فعال</p>
      <p class="text-lg font-black text-rose-400 mt-1">${toPersianDigits(getActiveItems(store.accountsDB.systemConfig.broadcasts).length)} اعلان</p>
    </div>
  `;

  // رندر لیست نوتیف‌های سراسری ارسال‌شده
  const bcListEl = document.getElementById('adminBroadcastsList');
  if (bcListEl) {
    const activeBroadcasts = getActiveItems(store.accountsDB.systemConfig.broadcasts);
    const targetLabels = {
      all: 'همه کاربران',
      student: 'فقط دانش‌آموزان',
      counselor: 'فقط مشاوران'
    };
    if (activeBroadcasts.length === 0) {
      bcListEl.innerHTML = '<p class="text-xs text-slate-400 py-2">هنوز نوتیف سراسری ارسال نشده است.</p>';
    } else {
      bcListEl.innerHTML = activeBroadcasts.map(bc => {
        const timeStr = bc.createdAt
          ? new Date(bc.createdAt).toLocaleString('fa-IR', { dateStyle: 'short', timeStyle: 'short' })
          : '';
        return `
          <div class="p-3 rounded-2xl bg-slate-100/80 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3 text-xs">
            <div class="min-w-0 flex-1 space-y-1">
              <div class="flex flex-wrap items-center gap-2">
                <span class="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[10px] font-extrabold">${targetLabels[bc.targetRole] || 'همه کاربران'}</span>
                ${timeStr ? `<span class="text-[10px] text-slate-400">${timeStr}</span>` : ''}
              </div>
              <p class="font-bold text-slate-100">${escapeHtml(bc.text)}</p>
            </div>
            <button type="button" data-admin-del-broadcast="${escapeHtml(bc.id)}"
              class="px-2.5 py-1 rounded-xl bg-rose-500/15 text-rose-400 hover:bg-rose-500 hover:text-white font-bold cursor-pointer shrink-0">
              حذف
            </button>
          </div>
        `;
      }).join('');
    }
  }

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
    const isDisabled = u.status === 'disabled' || Boolean(u.disabled);
    const isSelf = u.username === user.username;
    const tr = document.createElement('tr');
    tr.className = isDisabled ? 'opacity-55' : '';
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
    await store.syncWithSupabase(onToast, true);
    renderAdminDashboard();
    onToast('اطلاعات پنل ادمین بروزرسانی شد ✓', 'success');
  });

  // ذخیره هدف مطالعه پیش‌فرض سیستم
  document.getElementById('adminSystemSettingsForm').addEventListener('submit', async e => {
    e.preventDefault();
    const goalMins = Number(document.getElementById('adminDefaultStudyGoalInput').value) || 180;
    store.accountsDB.systemConfig.defaultStudyGoalMinutes = goalMins;
    await store.pushSystemConfigToSupabase();
    renderAdminDashboard();
    onToast('هدف مطالعه پیش‌فرض سیستم ذخیره شد ✓', 'success');
  });

  // ارسال نوتیف سراسری به گروه هدف (دانش‌آموزان / مشاوران / همه)
  document.getElementById('adminBroadcastForm')?.addEventListener('submit', async e => {
    e.preventDefault();
    const text = document.getElementById('adminBroadcastMsgInput').value.trim();
    const targetRole = document.getElementById('adminBroadcastTargetSelect')?.value || 'all';
    if (!text) return;

    const now = Date.now();
    if (!Array.isArray(store.accountsDB.systemConfig.broadcasts)) {
      store.accountsDB.systemConfig.broadcasts = [];
    }
    store.accountsDB.systemConfig.broadcasts.unshift({
      id: `bc-${now}-${Math.random().toString(36).slice(2, 6)}`,
      text,
      targetRole,
      createdAt: now,
      updatedAt: now
    });

    document.getElementById('adminBroadcastMsgInput').value = '';
    await store.pushSystemConfigToSupabase();
    renderAdminDashboard();
    onToast('نوتیف سراسری ارسال و ثبت شد ✓', 'success');
  });

  // حذف نوتیف سراسری
  document.getElementById('adminBroadcastsList')?.addEventListener('click', async e => {
    const delId = e.target.closest('[data-admin-del-broadcast]')?.dataset.adminDelBroadcast;
    if (!delId) return;
    const now = Date.now();
    const bc = (store.accountsDB.systemConfig.broadcasts || []).find(b => b.id === delId);
    if (bc) {
      bc.deleted = true;
      bc.deletedAt = now;
      bc.updatedAt = now;
    }
    await store.pushSystemConfigToSupabase();
    renderAdminDashboard();
    onToast('نوتیف سراسری حذف شد.', 'info');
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
      counselor.updatedAt = Date.now();
      store.accountsDB.users[counselor.username] = counselor;
      await store.pushSingleUserToSupabase(counselor);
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
    counselor.updatedAt = Date.now();
    store.accountsDB.users[cUname] = counselor;
    await store.pushSingleUserToSupabase(counselor);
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

  // فعال/غیرفعال کردن و حذف کاربر با رفع کامل باگ همگام‌سازی
  document.getElementById('adminUsersTableBody').addEventListener('click', async e => {
    const toggleBtn = e.target.closest('[data-admin-toggle-user]');
    const deleteBtn = e.target.closest('[data-admin-delete-user]');

    if (toggleBtn) {
      const toggleUname = toggleBtn.dataset.adminToggleUser;
      const target = store.accountsDB.users[toggleUname];
      if (!target) return;

      const currentlyDisabled = target.status === 'disabled' || Boolean(target.disabled);
      const nextDisabled = !currentlyDisabled;
      target.disabled = nextDisabled;
      target.status = nextDisabled ? 'disabled' : 'active';
      target.updatedAt = Date.now();
      store.accountsDB.users[toggleUname] = target;

      renderAdminDashboard();
      try {
        await store.pushSingleUserToSupabase(target);
        onToast(`وضعیت حساب «${target.fullName}» به ${nextDisabled ? 'غیرفعال' : 'فعال'} تغییر کرد ✓`, 'info');
      } catch (err) {
        onToast('خطا در ذخیره وضعیت در سرور؛ دوباره تلاش کنید.', 'error');
      }
      return;
    }

    if (deleteBtn) {
      const deleteUname = deleteBtn.dataset.adminDeleteUser;
      const target = store.accountsDB.users[deleteUname];
      if (!target) return;

      delete store.accountsDB.users[deleteUname];
      const updatedCounselors = [];
      Object.values(store.accountsDB.users || {}).forEach(u => {
        if (Array.isArray(u.linkedStudents) && u.linkedStudents.includes(deleteUname)) {
          u.linkedStudents = u.linkedStudents.filter(x => x !== deleteUname);
          u.updatedAt = Date.now();
          updatedCounselors.push(u);
        }
      });

      store.saveAccountsLocal();
      renderAdminDashboard();

      try {
        await store.deleteUserFromSupabase(deleteUname);
        for (const c of updatedCounselors) {
          await store.pushSingleUserToSupabase(c);
        }
        onToast(`حساب «${target.fullName}» به‌طور کامل حذف شد ✓`, 'success');
      } catch (err) {
        onToast('حذف کاربر در سرور با خطا مواجه شد.', 'error');
      }
    }
  });
}
