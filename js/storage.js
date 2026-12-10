import { getTodayISO, jalaliToISO, isoToJalaliObj } from './jalali.js';

export const ACCOUNTS_DB_KEY = 'adhd_planner_github_accounts_db_v1';
export const SESSION_KEY = 'adhd_planner_active_session_v1';
export const GLOBAL_CONFIG_KEY = 'adhd_planner_global_cfg_v1';
export const LEGACY_KEYS = [
  'adhd_planner_accounts_db_v1',
  'adhd_personal_planner_persistent_store',
  'adhd_personal_planner_jalali_v4',
  'adhd_personal_planner_jalali_v3',
  'adhd_personal_planner_v2'
];

export const GRADE12_MATH_SUBJECTS = [
  { id: 'hesaban2', name: 'حسابان ۲', icon: '📐' },
  { id: 'hendese3', name: 'هندسه ۳', icon: '📏' },
  { id: 'gosaste', name: 'ریاضیات گسسته', icon: '🔢' },
  { id: 'fizik3', name: 'فیزیک ۳', icon: '⚛️' },
  { id: 'shimi3', name: 'شیمی ۳', icon: '🧪' },
  { id: 'farsi3', name: 'فارسی ۳', icon: '📖' },
  { id: 'arabi3', name: 'عربی ۳', icon: '🕌' },
  { id: 'dini3', name: 'دینی ۳', icon: '✨' },
  { id: 'zaban3', name: 'زبان انگلیسی ۳', icon: '🌐' },
  { id: 'hoviat', name: 'هویت و سلامت', icon: '🌿' }
];

export const CATEGORIES = {
  study: { label: '📚 درس', badge: 'bg-emerald-500/15 text-emerald-400' },
  music: { label: '🎵 موزیک', badge: 'bg-purple-500/15 text-purple-400' },
  out: { label: '🚶 بیرون', badge: 'bg-sky-500/15 text-sky-400' },
  content: { label: '🎬 محتوا', badge: 'bg-pink-500/15 text-pink-400' },
  general: { label: '⚡ روزمره', badge: 'bg-amber-500/15 text-amber-400' }
};

export function createDefaultStudentPlannerData() {
  return {
    dailyStudyGoalMinutes: 180,
    lastUpdated: Date.now(),
    geminiApiKey: '',
    dailyLogs: {},
    ideas: [
      { id: 'id-1', text: 'ایده تیک‌تاک کوتاه از پشت صحنه ساخت موزیک', tag: 'محتوا', createdAtISO: getTodayISO() }
    ],
    countdowns: [
      { id: 'cd-1', title: 'امتحانات دی ماه', targetDate: jalaliToISO(isoToJalaliObj(getTodayISO()).jy, 10, 15) }
    ],
    reminders: [
      { id: 'rem-1', title: '💧 آب خوردن', type: 'interval', intervalHours: 2, exactTime: '', days: [0,1,2,3,4,5,6], enabled: true, lastTriggeredAt: 0 },
      { id: 'rem-2', title: '🎬 ادیت ویدیو / تیک‌تاک', type: 'time', intervalHours: 2, exactTime: '19:00', days: [6,1,3], enabled: true, lastTriggeredAt: 0 }
    ],
    notifications: []
  };
}

export function mergeById(primaryArr = [], secondaryArr = []) {
  const map = new Map();
  (Array.isArray(primaryArr) ? primaryArr : []).forEach(item => {
    if (item && item.id) map.set(item.id, item);
  });
  (Array.isArray(secondaryArr) ? secondaryArr : []).forEach(item => {
    if (item && item.id && !map.has(item.id)) map.set(item.id, item);
  });
  return Array.from(map.values());
}

export function mergeDailyLogs(targetLogs = {}, sourceLogs = {}) {
  const result = { ...targetLogs };
  Object.keys(sourceLogs || {}).forEach(dateKey => {
    const src = sourceLogs[dateKey];
    if (!src || typeof src !== 'object') return;
    if (!result[dateKey]) {
      result[dateKey] = {
        school: src.school ?? null,
        sleepTime: src.sleepTime || '',
        wakeTime: src.wakeTime || '',
        sleepMinutes: Number(src.sleepMinutes) || 0,
        studyMinutes: Number(src.studyMinutes) || 0,
        studySessions: Array.isArray(src.studySessions) ? src.studySessions : [],
        freeHours: Number(src.freeHours) || 0,
        tasks: Array.isArray(src.tasks) ? src.tasks : []
      };
    } else {
      const tgt = result[dateKey];
      if (tgt.school === null && src.school !== null && src.school !== undefined) tgt.school = src.school;
      if (!tgt.sleepTime && src.sleepTime) tgt.sleepTime = src.sleepTime;
      if (!tgt.wakeTime && src.wakeTime) tgt.wakeTime = src.wakeTime;
      if (!tgt.sleepMinutes && src.sleepMinutes) tgt.sleepMinutes = Number(src.sleepMinutes);
      if (!tgt.freeHours && src.freeHours) tgt.freeHours = Number(src.freeHours);
      tgt.tasks = mergeById(tgt.tasks, src.tasks);
      tgt.studySessions = mergeById(tgt.studySessions, src.studySessions);
      if (tgt.studySessions.length > 0) {
        tgt.studyMinutes = tgt.studySessions.reduce((sum, s) => sum + (Number(s.minutes) || 0), 0);
      } else {
        tgt.studyMinutes = Math.max(Number(tgt.studyMinutes) || 0, Number(src.studyMinutes) || 0);
      }
    }
  });
  return result;
}

export const store = {
  accountsDB: { users: {}, updatedAt: 0 },
  globalConfig: { theme: 'dark', gistId: '', githubToken: '' },
  currentUser: null,

  load() {
    try {
      const rawCfg = localStorage.getItem(GLOBAL_CONFIG_KEY);
      if (rawCfg) this.globalConfig = { ...this.globalConfig, ...JSON.parse(rawCfg) };
    } catch (e) {}

    try {
      const rawDb = localStorage.getItem(ACCOUNTS_DB_KEY);
      if (rawDb) {
        const parsed = JSON.parse(rawDb);
        if (parsed && parsed.users) this.accountsDB = parsed;
      }
    } catch (e) {}

    document.documentElement.classList.toggle('dark', this.globalConfig.theme === 'dark');
  },

  saveGlobalConfig() {
    localStorage.setItem(GLOBAL_CONFIG_KEY, JSON.stringify(this.globalConfig));
    document.documentElement.classList.toggle('dark', this.globalConfig.theme === 'dark');
  },

  saveAccountsLocal() {
    this.accountsDB.updatedAt = Date.now();
    localStorage.setItem(ACCOUNTS_DB_KEY, JSON.stringify(this.accountsDB));
  },

  async saveAndSync(onToast) {
    this.saveAccountsLocal();
    await this.pushToGithubGist(onToast);
  },

  // همگام‌سازی واقعی حساب‌ها و لاگ‌ها با GitHub Gist API
  async pullFromGithubGist(onToast) {
    const token = (this.globalConfig.githubToken || '').trim();
    const gistId = (this.globalConfig.gistId || '').trim();
    const badge = document.getElementById('syncStatusBadge');

    if (!gistId) {
      if (badge) badge.textContent = 'ذخیره محلی';
      return false;
    }

    try {
      const headers = { 'Accept': 'application/vnd.github+json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch(`https://api.github.com/gists/${encodeURIComponent(gistId)}`, { headers });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const gistJson = await res.json();
      const fileContentStr = gistJson.files?.['planner_db.json']?.content;
      if (!fileContentStr) return false;

      const remoteDb = JSON.parse(fileContentStr);
      if (remoteDb && remoteDb.users) {
        Object.keys(remoteDb.users).forEach(uname => {
          const rUser = remoteDb.users[uname];
          const lUser = this.accountsDB.users[uname];
          if (!lUser) {
            this.accountsDB.users[uname] = rUser;
          } else {
            lUser.fullName = rUser.fullName || lUser.fullName;
            lUser.role = rUser.role || lUser.role;
            if (rUser.shareCode) lUser.shareCode = rUser.shareCode;
            if (rUser.role === 'counselor') {
              lUser.linkedStudents = Array.from(new Set([...(lUser.linkedStudents || []), ...(rUser.linkedStudents || [])]));
            }
            if (rUser.role === 'student' && rUser.plannerData && lUser.plannerData) {
              lUser.plannerData.dailyLogs = mergeDailyLogs(rUser.plannerData.dailyLogs, lUser.plannerData.dailyLogs);
              lUser.plannerData.ideas = mergeById(rUser.plannerData.ideas, lUser.plannerData.ideas);
              lUser.plannerData.countdowns = mergeById(rUser.plannerData.countdowns, lUser.plannerData.countdowns);
              lUser.plannerData.reminders = mergeById(rUser.plannerData.reminders, lUser.plannerData.reminders);
              if (rUser.plannerData.dailyStudyGoalMinutes) {
                lUser.plannerData.dailyStudyGoalMinutes = Number(rUser.plannerData.dailyStudyGoalMinutes);
              }
            }
          }
        });

        this.accountsDB.updatedAt = Math.max(Number(this.accountsDB.updatedAt || 0), Number(remoteDb.updatedAt || 0));
        localStorage.setItem(ACCOUNTS_DB_KEY, JSON.stringify(this.accountsDB));

        if (this.currentUser && this.accountsDB.users[this.currentUser.username]) {
          this.currentUser = this.accountsDB.users[this.currentUser.username];
        }
      }

      if (badge) badge.textContent = 'همگام با GitHub ✓';
      return true;
    } catch (err) {
      if (badge) badge.textContent = 'خطای اتصال GitHub';
      if (onToast) onToast('خطا در خواندن از GitHub Gist. Gist ID و Token را بررسی کنید.', 'error');
      return false;
    }
  },

  async pushToGithubGist(onToast) {
    const token = (this.globalConfig.githubToken || '').trim();
    const gistId = (this.globalConfig.gistId || '').trim();
    const badge = document.getElementById('syncStatusBadge');

    if (!token) {
      if (badge) badge.textContent = gistId ? 'فقط خواندن Gist' : 'ذخیره محلی';
      return false;
    }

    const payloadContent = JSON.stringify(this.accountsDB, null, 2);

    try {
      if (!gistId) {
        // ساخت خودکار یک Gist مخفی جدید در حساب GitHub کاربر
        const createRes = await fetch('https://api.github.com/gists', {
          method: 'POST',
          headers: {
            'Accept': 'application/vnd.github+json',
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            description: 'ADHD Smart Planner Database (Accounts & Logs)',
            public: false,
            files: {
              'planner_db.json': { content: payloadContent }
            }
          })
        });
        if (!createRes.ok) throw new Error(`HTTP ${createRes.status}`);
        const created = await createRes.json();
        this.globalConfig.gistId = created.id;
        this.saveGlobalConfig();
        if (badge) badge.textContent = 'همگام با GitHub ✓';
        if (onToast) onToast(`دیتابیس جدید در GitHub ساخته شد (Gist ID: ${created.id}) ✓`, 'success');
        return true;
      } else {
        const patchRes = await fetch(`https://api.github.com/gists/${encodeURIComponent(gistId)}`, {
          method: 'PATCH',
          headers: {
            'Accept': 'application/vnd.github+json',
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            files: {
              'planner_db.json': { content: payloadContent }
            }
          })
        });
        if (!patchRes.ok) throw new Error(`HTTP ${patchRes.status}`);
        if (badge) badge.textContent = 'همگام با GitHub ✓';
        return true;
      }
    } catch (err) {
      if (badge) badge.textContent = 'خطای ارسال GitHub';
      if (onToast) onToast('خطا در ذخیره روی GitHub Gist.', 'error');
      return false;
    }
  }
};
