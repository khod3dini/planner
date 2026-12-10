import { getTodayISO, jalaliToISO, isoToJalaliObj } from './jalali.js';

export const ACCOUNTS_DB_KEY = 'adhd_planner_accounts_db_v2';
export const SESSION_KEY = 'adhd_planner_active_session_v2';
export const GLOBAL_CONFIG_KEY = 'adhd_planner_global_cfg_v2';
export const LEGACY_KEYS = [
  'adhd_planner_github_accounts_db_v1',
  'adhd_personal_planner_persistent_store',
  'adhd_personal_planner_jalali_v4',
  'adhd_personal_planner_jalali_v3',
  'adhd_personal_planner_v2'
];

export const SUPABASE_URL = 'https://mwucmagvjetbsbnfnxar.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_m9J-QNHsVPJDz0e1AQ1QHQ_q09p4_zp';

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

export function normalizeUsername(raw = '') {
  return String(raw || '').trim().toLowerCase();
}

export function generateSalt(length = 16) {
  const bytes = new Uint8Array(length);
  if (window.crypto && window.crypto.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
}

export async function hashPasswordWithSalt(password, salt) {
  const text = `${salt}:${String(password || '')}`;
  if (window.crypto && window.crypto.subtle) {
    const enc = new TextEncoder().encode(text);
    const buf = await window.crypto.subtle.digest('SHA-256', enc);
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
  }
  let h = 0;
  for (let i = 0; i < text.length; i++) {
    h = ((h << 5) - h) + text.charCodeAt(i);
    h |= 0;
  }
  return `fb_${Math.abs(h).toString(16)}`;
}

export async function createPasswordCredentials(plainPassword) {
  const salt = generateSalt(16);
  const hash = await hashPasswordWithSalt(plainPassword, salt);
  return `sha256$${salt}$${hash}`;
}

export async function verifyUserPassword(user, plainPassword) {
  if (!user) return false;
  const stored = String(user.password || '');
  if (stored.startsWith('sha256$')) {
    const parts = stored.split('$');
    if (parts.length !== 3) return false;
    const [, salt, expectedHash] = parts;
    const actualHash = await hashPasswordWithSalt(plainPassword, salt);
    return actualHash === expectedHash;
  }
  return stored === String(plainPassword || '');
}

export function createDefaultStudentPlannerData(defaultGoalMinutes = 180) {
  return {
    dailyStudyGoalMinutes: Number(defaultGoalMinutes) || 180,
    lastUpdated: Date.now(),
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

export function mergeDailyLogs(localLogs = {}, remoteLogs = {}) {
  const result = { ...remoteLogs };
  Object.keys(localLogs || {}).forEach(dateKey => {
    const loc = localLogs[dateKey];
    if (!loc || typeof loc !== 'object') return;
    const rem = remoteLogs?.[dateKey];
    if (!rem || typeof rem !== 'object') {
      result[dateKey] = {
        school: loc.school ?? null,
        schoolUpdatedAt: Number(loc.schoolUpdatedAt) || 0,
        sleepTime: loc.sleepTime || '',
        wakeTime: loc.wakeTime || '',
        sleepMinutes: Number(loc.sleepMinutes) || 0,
        studyMinutes: Number(loc.studyMinutes) || 0,
        studySessions: Array.isArray(loc.studySessions) ? loc.studySessions : [],
        freeHours: Number(loc.freeHours) || 0,
        tasks: Array.isArray(loc.tasks) ? loc.tasks : []
      };
    } else {
      const locSchTs = Number(loc.schoolUpdatedAt) || 0;
      const remSchTs = Number(rem.schoolUpdatedAt) || 0;
      let schoolVal;
      if (locSchTs > 0 || remSchTs > 0) {
        schoolVal = locSchTs >= remSchTs ? (loc.school ?? null) : (rem.school ?? null);
      } else {
        schoolVal = (loc.school !== null && loc.school !== undefined) ? loc.school : (rem.school ?? null);
      }
      const sleepTimeVal = loc.sleepTime !== undefined ? loc.sleepTime : (rem.sleepTime || '');
      const wakeTimeVal = loc.wakeTime !== undefined ? loc.wakeTime : (rem.wakeTime || '');
      const sleepMinutesVal = (loc.sleepMinutes !== undefined && loc.sleepMinutes !== null) ? Number(loc.sleepMinutes) : (Number(rem.sleepMinutes) || 0);
      const freeHoursVal = (loc.freeHours !== undefined && loc.freeHours !== null) ? Number(loc.freeHours) : (Number(rem.freeHours) || 0);

      const mergedTasks = mergeById(loc.tasks, rem.tasks);
      const mergedSessions = mergeById(loc.studySessions, rem.studySessions);
      const computedStudyMins = mergedSessions.length > 0
        ? mergedSessions.reduce((sum, s) => sum + (Number(s.minutes) || 0), 0)
        : Math.max(Number(loc.studyMinutes) || 0, Number(rem.studyMinutes) || 0);

      result[dateKey] = {
        school: schoolVal,
        schoolUpdatedAt: Math.max(locSchTs, remSchTs),
        sleepTime: sleepTimeVal,
        wakeTime: wakeTimeVal,
        sleepMinutes: sleepMinutesVal,
        studyMinutes: computedStudyMins,
        studySessions: mergedSessions,
        freeHours: freeHoursVal,
        tasks: mergedTasks
      };
    }
  });
  return result;
}

let pushDebounceTimer = null;

function sbHeaders(prefer = '') {
  const headers = {
    'apikey': SUPABASE_ANON_KEY,
    'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
    'Content-Type': 'application/json'
  };
  if (prefer) headers['Prefer'] = prefer;
  return headers;
}

export const store = {
  accountsDB: {
    users: {},
    systemConfig: { defaultStudyGoalMinutes: 180, broadcastMessage: '' },
    updatedAt: 0
  },
  globalConfig: { theme: 'dark' },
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
        if (parsed && parsed.users) {
          this.accountsDB = {
            users: parsed.users,
            systemConfig: {
              defaultStudyGoalMinutes: Number(parsed.systemConfig?.defaultStudyGoalMinutes) || 180,
              broadcastMessage: parsed.systemConfig?.broadcastMessage || ''
            },
            updatedAt: Number(parsed.updatedAt) || 0
          };
        }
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

  scheduleBackgroundPush(onToast, delayMs = 350) {
    this.saveAccountsLocal();
    if (pushDebounceTimer) clearTimeout(pushDebounceTimer);
    pushDebounceTimer = setTimeout(() => {
      pushDebounceTimer = null;
      this.syncWithSupabase(onToast, false);
    }, delayMs);
  },

  async saveAndSync(onToast) {
    this.saveAccountsLocal();
    await this.syncWithSupabase(onToast, false);
  },

  async fetchRemoteFromSupabase() {
    const base = (SUPABASE_URL || '').trim().replace(/\/+$/, '');
    if (!base || !SUPABASE_ANON_KEY) return null;

    const [usersRes, cfgRes] = await Promise.all([
      fetch(`${base}/rest/v1/planner_users?select=*`, { headers: sbHeaders() }),
      fetch(`${base}/rest/v1/system_config?id=eq.global&select=*`, { headers: sbHeaders() })
    ]);

    if (!usersRes.ok) throw new Error(`Supabase users HTTP ${usersRes.status}`);
    const rows = await usersRes.json();

    const usersObj = {};
    let maxUpdated = 0;
    (Array.isArray(rows) ? rows : []).forEach(r => {
      if (!r || !r.username) return;
      const uUpdated = Number(r.updated_at) || 0;
      if (uUpdated > maxUpdated) maxUpdated = uUpdated;
      usersObj[r.username] = {
        username: r.username,
        fullName: r.full_name || r.username,
        password: r.password || '',
        role: r.role || 'student',
        disabled: Boolean(r.disabled),
        shareCode: r.share_code || '',
        linkedStudents: Array.isArray(r.linked_students) ? r.linked_students : [],
        plannerData: r.planner_data || null,
        updatedAt: uUpdated
      };
    });

    let systemConfig = null;
    if (cfgRes.ok) {
      const cfgRows = await cfgRes.json();
      if (Array.isArray(cfgRows) && cfgRows[0]) {
        const c = cfgRows[0];
        maxUpdated = Math.max(maxUpdated, Number(c.updated_at) || 0);
        systemConfig = {
          defaultStudyGoalMinutes: Number(c.default_study_goal_minutes) || 180,
          broadcastMessage: c.broadcast_message || ''
        };
      }
    }

    return { users: usersObj, systemConfig, updatedAt: maxUpdated };
  },

  async pushSingleUserToSupabase(user) {
    const base = (SUPABASE_URL || '').trim().replace(/\/+$/, '');
    if (!base || !SUPABASE_ANON_KEY || !user || !user.username) return false;

    const nowTs = Date.now();
    user.updatedAt = nowTs;
    if (user.plannerData) user.plannerData.lastUpdated = nowTs;

    const payload = {
      username: user.username,
      full_name: user.fullName || user.username,
      password: user.password || '',
      role: user.role || 'student',
      disabled: Boolean(user.disabled),
      share_code: user.shareCode || '',
      linked_students: Array.isArray(user.linkedStudents) ? user.linkedStudents : [],
      planner_data: user.plannerData || null,
      updated_at: nowTs
    };

    const res = await fetch(`${base}/rest/v1/planner_users?on_conflict=username`, {
      method: 'POST',
      headers: sbHeaders('resolution=merge-duplicates,return=minimal'),
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error(`Supabase user upsert HTTP ${res.status}`);
    this.saveAccountsLocal();
    return true;
  },

  async pushToSupabase() {
    const base = (SUPABASE_URL || '').trim().replace(/\/+$/, '');
    if (!base || !SUPABASE_ANON_KEY) return false;

    const nowTs = Date.now();
    const userPayload = Object.values(this.accountsDB.users || {}).map(u => ({
      username: u.username,
      full_name: u.fullName || u.username,
      password: u.password || '',
      role: u.role || 'student',
      disabled: Boolean(u.disabled),
      share_code: u.shareCode || '',
      linked_students: Array.isArray(u.linkedStudents) ? u.linkedStudents : [],
      planner_data: u.plannerData || null,
      updated_at: Number(u.updatedAt || u.plannerData?.lastUpdated) || nowTs
    }));

    if (userPayload.length > 0) {
      const upRes = await fetch(`${base}/rest/v1/planner_users?on_conflict=username`, {
        method: 'POST',
        headers: sbHeaders('resolution=merge-duplicates,return=minimal'),
        body: JSON.stringify(userPayload)
      });
      if (!upRes.ok) throw new Error(`Supabase upsert HTTP ${upRes.status}`);
    }

    const cfg = this.accountsDB.systemConfig || { defaultStudyGoalMinutes: 180, broadcastMessage: '' };
    const cfgRes = await fetch(`${base}/rest/v1/system_config?on_conflict=id`, {
      method: 'POST',
      headers: sbHeaders('resolution=merge-duplicates,return=minimal'),
      body: JSON.stringify({
        id: 'global',
        default_study_goal_minutes: Number(cfg.defaultStudyGoalMinutes) || 180,
        broadcast_message: cfg.broadcastMessage || '',
        updated_at: nowTs
      })
    });
    if (!cfgRes.ok) throw new Error(`Supabase config HTTP ${cfgRes.status}`);

    return true;
  },

  mergeRemoteUsers(remoteDb) {
    if (!remoteDb || !remoteDb.users) return;
    Object.keys(remoteDb.users).forEach(uname => {
      const rUser = remoteDb.users[uname];
      const lUser = this.accountsDB.users[uname];
      if (!lUser) {
        this.accountsDB.users[uname] = rUser;
      } else {
        const lTs = Number(lUser.updatedAt || lUser.plannerData?.lastUpdated || 0);
        const rTs = Number(rUser.updatedAt || rUser.plannerData?.lastUpdated || 0);
        const localNewer = lTs >= rTs;

        lUser.fullName = localNewer ? (lUser.fullName || rUser.fullName) : (rUser.fullName || lUser.fullName);
        lUser.role = localNewer ? (lUser.role || rUser.role) : (rUser.role || lUser.role);
        lUser.password = localNewer ? (lUser.password || rUser.password) : (rUser.password || lUser.password);
        lUser.disabled = Boolean(rUser.disabled);
        lUser.shareCode = localNewer ? (lUser.shareCode || rUser.shareCode) : (rUser.shareCode || lUser.shareCode);
        lUser.updatedAt = Math.max(lTs, rTs);

        if (rUser.role === 'counselor') {
          lUser.linkedStudents = localNewer
            ? Array.from(new Set([...(lUser.linkedStudents || []), ...(rUser.linkedStudents || [])]))
            : Array.from(new Set([...(rUser.linkedStudents || []), ...(lUser.linkedStudents || [])]));
        }

        if (rUser.role === 'student' && rUser.plannerData) {
          if (!lUser.plannerData) {
            lUser.plannerData = rUser.plannerData;
          } else {
            lUser.plannerData.dailyLogs = mergeDailyLogs(lUser.plannerData.dailyLogs, rUser.plannerData.dailyLogs);
            lUser.plannerData.ideas = mergeById(lUser.plannerData.ideas, rUser.plannerData.ideas);
            lUser.plannerData.countdowns = mergeById(lUser.plannerData.countdowns, rUser.plannerData.countdowns);
            lUser.plannerData.reminders = mergeById(lUser.plannerData.reminders, rUser.plannerData.reminders);
            lUser.plannerData.notifications = mergeById(lUser.plannerData.notifications, rUser.plannerData.notifications);
            if (!localNewer && rUser.plannerData.dailyStudyGoalMinutes) {
              lUser.plannerData.dailyStudyGoalMinutes = Number(rUser.plannerData.dailyStudyGoalMinutes);
            }
            lUser.plannerData.lastUpdated = Math.max(
              Number(lUser.plannerData.lastUpdated || 0),
              Number(rUser.plannerData.lastUpdated || 0)
            );
          }
        }
      }
    });

    if (remoteDb.systemConfig) {
      this.accountsDB.systemConfig = {
        defaultStudyGoalMinutes: Number(remoteDb.systemConfig.defaultStudyGoalMinutes) || this.accountsDB.systemConfig.defaultStudyGoalMinutes || 180,
        broadcastMessage: remoteDb.systemConfig.broadcastMessage ?? this.accountsDB.systemConfig.broadcastMessage ?? ''
      };
    }

    this.accountsDB.updatedAt = Math.max(Number(this.accountsDB.updatedAt || 0), Number(remoteDb.updatedAt || 0));
    localStorage.setItem(ACCOUNTS_DB_KEY, JSON.stringify(this.accountsDB));

    if (this.currentUser && this.accountsDB.users[this.currentUser.username]) {
      this.currentUser = this.accountsDB.users[this.currentUser.username];
      window.__plannerCurrentUser = this.currentUser;
    }
  },

  async syncWithSupabase(onToast, showErrorToast = false) {
    const base = (SUPABASE_URL || '').trim().replace(/\/+$/, '');
    if (!base || !SUPABASE_ANON_KEY) return false;

    try {
      const remoteDb = await this.fetchRemoteFromSupabase();
      if (remoteDb && remoteDb.users) {
        this.mergeRemoteUsers(remoteDb);
      }

      if (this.currentUser) {
        await this.pushSingleUserToSupabase(this.currentUser);
      } else {
        await this.pushToSupabase();
      }

      localStorage.setItem(ACCOUNTS_DB_KEY, JSON.stringify(this.accountsDB));
      return true;
    } catch (e) {
      if (showErrorToast && onToast) {
        onToast('همگام‌سازی انجام نشد؛ تغییرات شما به‌صورت محلی ذخیره شد.', 'info');
      }
      return false;
    }
  },

  async pullFromWorker(onToast) {
    return this.syncWithSupabase(onToast, false);
  },

  async pushToWorker(onToast) {
    return this.syncWithSupabase(onToast, false);
  }
};
