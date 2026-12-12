import { getTodayISO, jalaliToISO, isoToJalaliObj } from './jalali.js';

export const ACCOUNTS_DB_KEY = 'adhd_planner_accounts_db_v4';
export const SESSION_KEY = 'adhd_planner_active_session_v4';
export const SESSIONS_LOG_KEY = 'adhd_planner_sessions_history_v4';
export const GLOBAL_CONFIG_KEY = 'adhd_planner_global_cfg_v2';
export const LEGACY_KEYS = [
  'adhd_planner_accounts_db_v3',
  'adhd_planner_accounts_db_v2',
  'adhd_planner_github_accounts_db_v1',
  'adhd_personal_planner_persistent_store',
  'adhd_personal_planner_jalali_v4',
  'adhd_personal_planner_jalali_v3',
  'adhd_personal_planner_v2'
];

export const SUPABASE_URL = 'https://mwucmagvjetbsbnfnxar.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_m9J-QNHsVPJDz0e1AQ1QHQ_q09p4_zp';

export const GRADE_TRACKS = {
  '10_math': {
    id: '10_math',
    label: 'دهم ریاضی فیزیک',
    subjects: [
      { id: 'riazi1', name: 'ریاضی ۱', icon: '📐' },
      { id: 'hendese1', name: 'هندسه ۱', icon: '📏' },
      { id: 'fizik1', name: 'فیزیک ۱', icon: '⚛️' },
      { id: 'shimi1', name: 'شیمی ۱', icon: '🧪' },
      { id: 'farsi1', name: 'فارسی ۱', icon: '📖' },
      { id: 'negaresh1', name: 'نگارش ۱', icon: '✍️' },
      { id: 'arabi1', name: 'عربی ۱', icon: '🕌' },
      { id: 'dini1', name: 'دینی ۱', icon: '✨' },
      { id: 'zaban1', name: 'زبان انگلیسی ۱', icon: '🌐' },
      { id: 'joghrafia', name: 'جغرافیا', icon: '🗺️' },
      { id: 'defai', name: 'آمادگی دفاعی', icon: '🛡️' }
    ]
  },
  '10_experimental': {
    id: '10_experimental',
    label: 'دهم علوم تجربی',
    subjects: [
      { id: 'zist1', name: 'زیست‌شناسی ۱', icon: '🧬' },
      { id: 'riazi1', name: 'ریاضی ۱', icon: '📐' },
      { id: 'fizik1', name: 'فیزیک ۱', icon: '⚛️' },
      { id: 'shimi1', name: 'شیمی ۱', icon: '🧪' },
      { id: 'farsi1', name: 'فارسی ۱', icon: '📖' },
      { id: 'negaresh1', name: 'نگارش ۱', icon: '✍️' },
      { id: 'arabi1', name: 'عربی ۱', icon: '🕌' },
      { id: 'dini1', name: 'دینی ۱', icon: '✨' },
      { id: 'zaban1', name: 'زبان انگلیسی ۱', icon: '🌐' },
      { id: 'joghrafia', name: 'جغرافیا', icon: '🗺️' },
      { id: 'defai', name: 'آمادگی دفاعی', icon: '🛡️' }
    ]
  },
  '11_math': {
    id: '11_math',
    label: 'یازدهم ریاضی فیزیک',
    subjects: [
      { id: 'hesaban1', name: 'حسابان ۱', icon: '📐' },
      { id: 'hendese2', name: 'هندسه ۲', icon: '📏' },
      { id: 'amar', name: 'آمار و احتمال', icon: '📊' },
      { id: 'fizik2', name: 'فیزیک ۲', icon: '⚛️' },
      { id: 'shimi2', name: 'شیمی ۲', icon: '🧪' },
      { id: 'farsi2', name: 'فارسی ۲', icon: '📖' },
      { id: 'negaresh2', name: 'نگارش ۲', icon: '✍️' },
      { id: 'arabi2', name: 'عربی ۲', icon: '🕌' },
      { id: 'dini2', name: 'دینی ۲', icon: '✨' },
      { id: 'zaban2', name: 'زبان انگلیسی ۲', icon: '🌐' },
      { id: 'tarikh2', name: 'تاریخ معاصر', icon: '🏛️' },
      { id: 'ensan', name: 'انسان و محیط زیست', icon: '🌱' }
    ]
  },
  '11_experimental': {
    id: '11_experimental',
    label: 'یازدهم علوم تجربی',
    subjects: [
      { id: 'zist2', name: 'زیست‌شناسی ۲', icon: '🧬' },
      { id: 'riazi2', name: 'ریاضی ۲', icon: '📐' },
      { id: 'fizik2', name: 'فیزیک ۲', icon: '⚛️' },
      { id: 'shimi2', name: 'شیمی ۲', icon: '🧪' },
      { id: 'zamin', name: 'زمین‌شناسی', icon: '🪨' },
      { id: 'farsi2', name: 'فارسی ۲', icon: '📖' },
      { id: 'negaresh2', name: 'نگارش ۲', icon: '✍️' },
      { id: 'arabi2', name: 'عربی ۲', icon: '🕌' },
      { id: 'dini2', name: 'دینی ۲', icon: '✨' },
      { id: 'zaban2', name: 'زبان انگلیسی ۲', icon: '🌐' },
      { id: 'tarikh2', name: 'تاریخ معاصر', icon: '🏛️' },
      { id: 'ensan', name: 'انسان و محیط زیست', icon: '🌱' }
    ]
  },
  '12_math': {
    id: '12_math',
    label: 'دوازدهم ریاضی فیزیک',
    subjects: [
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
    ]
  },
  '12_experimental': {
    id: '12_experimental',
    label: 'دوازدهم علوم تجربی',
    subjects: [
      { id: 'zist3', name: 'زیست‌شناسی ۳', icon: '🧬' },
      { id: 'riazi3', name: 'ریاضی ۳', icon: '📐' },
      { id: 'fizik3', name: 'فیزیک ۳', icon: '⚛️' },
      { id: 'shimi3', name: 'شیمی ۳', icon: '🧪' },
      { id: 'farsi3', name: 'فارسی ۳', icon: '📖' },
      { id: 'arabi3', name: 'عربی ۳', icon: '🕌' },
      { id: 'dini3', name: 'دینی ۳', icon: '✨' },
      { id: 'zaban3', name: 'زبان انگلیسی ۳', icon: '🌐' },
      { id: 'hoviat', name: 'هویت و سلامت', icon: '🌿' }
    ]
  }
};

export const GRADE12_MATH_SUBJECTS = GRADE_TRACKS['12_math'].subjects;

export function getSubjectsForTrack(trackId = '12_math') {
  return (GRADE_TRACKS[trackId] || GRADE_TRACKS['12_math']).subjects;
}

export function getTrackLabel(trackId = '12_math') {
  return (GRADE_TRACKS[trackId] || GRADE_TRACKS['12_math']).label;
}

export const COLOR_PALETTES = {
  emerald: { label: 'سبز زمردی', badge: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30', dot: 'bg-emerald-400' },
  purple: { label: 'بنفش', badge: 'bg-purple-500/15 text-purple-400 border-purple-500/30', dot: 'bg-purple-400' },
  sky: { label: 'آبی آسمانی', badge: 'bg-sky-500/15 text-sky-400 border-sky-500/30', dot: 'bg-sky-400' },
  pink: { label: 'صورتی', badge: 'bg-pink-500/15 text-pink-400 border-pink-500/30', dot: 'bg-pink-400' },
  amber: { label: 'کهربایی', badge: 'bg-amber-500/15 text-amber-400 border-amber-500/30', dot: 'bg-amber-400' },
  rose: { label: 'قرمز رز', badge: 'bg-rose-500/15 text-rose-400 border-rose-500/30', dot: 'bg-rose-400' },
  indigo: { label: 'نیلی', badge: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/30', dot: 'bg-indigo-400' },
  teal: { label: 'فیروزه‌ای', badge: 'bg-teal-500/15 text-teal-400 border-teal-500/30', dot: 'bg-teal-400' }
};

export const BASE_CATEGORIES = {
  study: { id: 'study', name: 'درس', icon: '📚', color: 'emerald', badge: COLOR_PALETTES.emerald.badge },
  general: { id: 'general', name: 'روزمره', icon: '⚡', color: 'amber', badge: COLOR_PALETTES.amber.badge }
};

export const EMOJI_CHOICES = [
  '🎯', '🎵', '🚶', '🍽️', '🎬', '🏋️', '🛋️', '📖',
  '💻', '🎮', '🧠', '⭐', '🔥', '📌', '☕', '🎨'
];

export const PRIORITY_LEVELS = {
  4: { level: 4, label: 'اولویت ۴ (فوری و حیاتی)', short: 'سطح ۴ 🔥', badge: 'bg-rose-500/20 text-rose-300 border border-rose-500/35' },
  3: { level: 3, label: 'اولویت ۳ (مهم)', short: 'سطح ۳ ⚡', badge: 'bg-amber-500/20 text-amber-300 border border-amber-500/35' },
  2: { level: 2, label: 'اولویت ۲ (متوسط)', short: 'سطح ۲ 🔹', badge: 'bg-sky-500/20 text-sky-300 border border-sky-500/35' },
  1: { level: 1, label: 'اولویت ۱ (عادی)', short: 'سطح ۱ ▫️', badge: 'bg-slate-500/20 text-slate-300 border border-slate-500/35' }
};

export function normalizeUsername(raw = '') {
  return String(raw || '').trim().toLowerCase();
}

export function validateUsernameOrEmail(raw = '') {
  const val = normalizeUsername(raw);
  if (!val) {
    return { valid: false, value: val, error: 'نام کاربری یا ایمیل را وارد کنید.' };
  }
  if (val.includes('@')) {
    const emailRegex = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;
    if (!emailRegex.test(val)) {
      return { valid: false, value: val, error: 'فرمت ایمیل واردشده معتبر نیست.' };
    }
    return { valid: true, value: val };
  }
  const userRegex = /^[a-z0-9._-]{3,32}$/;
  if (!userRegex.test(val)) {
    return {
      valid: false,
      value: val,
      error: 'نام کاربری باید ۳ تا ۳۲ کاراکتر و فقط شامل حروف انگلیسی، عدد، نقطه، خط تیره یا زیرخط باشد.'
    };
  }
  return { valid: true, value: val };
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
  const passwordSalt = generateSalt(16);
  const passwordHash = await hashPasswordWithSalt(plainPassword, passwordSalt);
  return { passwordHash, passwordSalt };
}

export async function verifyUserPassword(user, plainPassword) {
  if (!user) return false;
  if (user.passwordHash && user.passwordSalt) {
    const actualHash = await hashPasswordWithSalt(plainPassword, user.passwordSalt);
    return actualHash === user.passwordHash;
  }
  const legacyStored = String(user.password || '');
  if (legacyStored.startsWith('sha256$')) {
    const parts = legacyStored.split('$');
    if (parts.length !== 3) return false;
    const [, salt, expectedHash] = parts;
    const actualHash = await hashPasswordWithSalt(plainPassword, salt);
    return actualHash === expectedHash;
  }
  return legacyStored !== '' && legacyStored === String(plainPassword || '');
}

export function createDefaultStudentPlannerData(defaultGoalMinutes = 180, gradeTrack = '12_math') {
  const now = Date.now();
  return {
    gradeTrack: GRADE_TRACKS[gradeTrack] ? gradeTrack : '12_math',
    dailyStudyGoalMinutes: Number(defaultGoalMinutes) || 180,
    schoolStartTime: '07:00',
    schoolEndTime: '15:00',
    customCategories: [],
    lastUpdated: now,
    dailyLogs: {},
    ideas: [
      { id: 'id-1', text: 'ایده تیک‌تاک کوتاه از پشت صحنه ساخت موزیک', tag: 'محتوا', createdAtISO: getTodayISO(), updatedAt: now }
    ],
    countdowns: [
      { id: 'cd-1', title: 'امتحانات دی ماه', targetDate: jalaliToISO(isoToJalaliObj(getTodayISO()).jy, 10, 15), updatedAt: now }
    ],
    reminders: [
      { id: 'rem-1', title: '💧 آب خوردن', type: 'interval', intervalHours: 2, exactTime: '', days: [0,1,2,3,4,5,6], enabled: true, lastTriggeredAt: 0, updatedAt: now },
      { id: 'rem-2', title: '🎬 ادیت ویدیو / تیک‌تاک', type: 'time', intervalHours: 2, exactTime: '19:00', days: [6,1,3], enabled: true, lastTriggeredAt: 0, updatedAt: now }
    ],
    notifications: [],
    dismissedBroadcastIds: []
  };
}

export function mergeById(primaryArr = [], secondaryArr = []) {
  const map = new Map();
  const applyItem = item => {
    if (!item || !item.id) return;
    const existing = map.get(item.id);
    if (!existing) {
      map.set(item.id, { ...item });
    } else {
      const exTs = Number(existing.deletedAt || existing.updatedAt || 0);
      const curTs = Number(item.deletedAt || item.updatedAt || 0);
      if (curTs > exTs) {
        map.set(item.id, { ...item });
      } else if (curTs === exTs && item.deleted && !existing.deleted) {
        map.set(item.id, { ...item });
      }
    }
  };
  (Array.isArray(primaryArr) ? primaryArr : []).forEach(applyItem);
  (Array.isArray(secondaryArr) ? secondaryArr : []).forEach(applyItem);
  return Array.from(map.values());
}

export function getActiveItems(arr = []) {
  return (Array.isArray(arr) ? arr : []).filter(item => item && !item.deleted);
}

export function mergeDailyLogs(localLogs = {}, remoteLogs = {}) {
  const allDates = new Set([...Object.keys(remoteLogs || {}), ...Object.keys(localLogs || {})]);
  const result = {};

  allDates.forEach(dateKey => {
    const loc = localLogs?.[dateKey];
    const rem = remoteLogs?.[dateKey];
    const normalizeDay = src => ({
      school: src.school ?? null,
      schoolUpdatedAt: Number(src.schoolUpdatedAt) || 0,
      sleepTime: src.sleepTime || '',
      wakeTime: src.wakeTime || '',
      sleepMinutes: Number(src.sleepMinutes) || 0,
      sleepUpdatedAt: Number(src.sleepUpdatedAt) || 0,
      plannedSleepStart: src.plannedSleepStart || '',
      plannedSleepEnd: src.plannedSleepEnd || '',
      plannedSleepUpdatedAt: Number(src.plannedSleepUpdatedAt) || 0,
      studyGoalMinutes: src.studyGoalMinutes !== undefined && src.studyGoalMinutes !== null ? Number(src.studyGoalMinutes) : null,
      studyGoalUpdatedAt: Number(src.studyGoalUpdatedAt) || 0,
      studyMinutes: Number(src.studyMinutes) || 0,
      studySessions: Array.isArray(src.studySessions) ? src.studySessions : [],
      studyPlan: Array.isArray(src.studyPlan) ? src.studyPlan : [],
      freeHours: Number(src.freeHours) || 0,
      tasks: Array.isArray(src.tasks) ? src.tasks : [],
      scheduleBlocks: Array.isArray(src.scheduleBlocks) ? src.scheduleBlocks : []
    });

    if (!loc && rem) {
      result[dateKey] = normalizeDay(rem);
      return;
    }
    if (loc && !rem) {
      result[dateKey] = normalizeDay(loc);
      return;
    }

    const locSchTs = Number(loc.schoolUpdatedAt) || 0;
    const remSchTs = Number(rem.schoolUpdatedAt) || 0;
    let schoolVal;
    if (locSchTs > 0 || remSchTs > 0) {
      schoolVal = locSchTs >= remSchTs ? (loc.school ?? null) : (rem.school ?? null);
    } else {
      schoolVal = (loc.school !== null && loc.school !== undefined) ? loc.school : (rem.school ?? null);
    }

    const locSlpTs = Number(loc.sleepUpdatedAt) || 0;
    const remSlpTs = Number(rem.sleepUpdatedAt) || 0;
    const sleepWinner = locSlpTs >= remSlpTs ? loc : rem;

    const locPlanSlpTs = Number(loc.plannedSleepUpdatedAt) || 0;
    const remPlanSlpTs = Number(rem.plannedSleepUpdatedAt) || 0;
    const planSleepWinner = locPlanSlpTs >= remPlanSlpTs ? loc : rem;

    const locGoalTs = Number(loc.studyGoalUpdatedAt) || 0;
    const remGoalTs = Number(rem.studyGoalUpdatedAt) || 0;
    const goalWinner = locGoalTs >= remGoalTs ? loc : rem;

    const mergedTasks = mergeById(loc.tasks, rem.tasks);
    const mergedSessions = mergeById(loc.studySessions, rem.studySessions);
    const mergedStudyPlan = mergeById(loc.studyPlan, rem.studyPlan);
    const mergedBlocks = mergeById(loc.scheduleBlocks, rem.scheduleBlocks);

    const activeSessions = getActiveItems(mergedSessions);
    const computedStudyMins = activeSessions.reduce((sum, s) => sum + (Number(s.minutes) || 0), 0);

    result[dateKey] = {
      school: schoolVal,
      schoolUpdatedAt: Math.max(locSchTs, remSchTs),
      sleepTime: sleepWinner.sleepTime || '',
      wakeTime: sleepWinner.wakeTime || '',
      sleepMinutes: Number(sleepWinner.sleepMinutes) || 0,
      sleepUpdatedAt: Math.max(locSlpTs, remSlpTs),
      plannedSleepStart: planSleepWinner.plannedSleepStart || '',
      plannedSleepEnd: planSleepWinner.plannedSleepEnd || '',
      plannedSleepUpdatedAt: Math.max(locPlanSlpTs, remPlanSlpTs),
      studyGoalMinutes: goalWinner.studyGoalMinutes !== undefined && goalWinner.studyGoalMinutes !== null ? Number(goalWinner.studyGoalMinutes) : null,
      studyGoalUpdatedAt: Math.max(locGoalTs, remGoalTs),
      studyMinutes: computedStudyMins,
      studySessions: mergedSessions,
      studyPlan: mergedStudyPlan,
      freeHours: (loc.freeHours !== undefined && loc.freeHours !== null) ? Number(loc.freeHours) : (Number(rem.freeHours) || 0),
      tasks: mergedTasks,
      scheduleBlocks: mergedBlocks
    };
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
    systemConfig: {
      defaultStudyGoalMinutes: 180,
      broadcastMessage: '',
      broadcasts: []
    },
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
      const rawDb = localStorage.getItem(ACCOUNTS_DB_KEY) || localStorage.getItem('adhd_planner_accounts_db_v3');
      if (rawDb) {
        const parsed = JSON.parse(rawDb);
        if (parsed && parsed.users) {
          this.accountsDB = {
            users: parsed.users,
            deletedUsers: parsed.deletedUsers && typeof parsed.deletedUsers === 'object' ? parsed.deletedUsers : {},
            systemConfig: {
              defaultStudyGoalMinutes: Number(parsed.systemConfig?.defaultStudyGoalMinutes) || 180,
              broadcastMessage: parsed.systemConfig?.broadcastMessage || '',
              broadcasts: Array.isArray(parsed.systemConfig?.broadcasts) ? parsed.systemConfig.broadcasts : []
            },
            updatedAt: Number(parsed.updatedAt) || 0
          };
        }
      }
    } catch (e) {}
    if (!this.accountsDB.deletedUsers) this.accountsDB.deletedUsers = {};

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

  parseBroadcastsFromConfigRow(c) {
    const rawMsg = String(c.broadcast_message || '').trim();
    if (rawMsg.startsWith('{') || rawMsg.startsWith('[')) {
      try {
        const parsed = JSON.parse(rawMsg);
        if (Array.isArray(parsed)) return parsed;
        if (parsed && Array.isArray(parsed.broadcasts)) return parsed.broadcasts;
      } catch (e) {}
    }
    if (rawMsg) {
      return [{
        id: `bc-legacy-${Number(c.updated_at) || 1}`,
        text: rawMsg,
        targetRole: 'all',
        createdAt: Number(c.updated_at) || Date.now(),
        updatedAt: Number(c.updated_at) || Date.now()
      }];
    }
    return [];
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
      const statusVal = r.status || (r.disabled ? 'disabled' : 'active');
      const gradeTrackVal = r.grade_track || r.planner_data?.gradeTrack || '12_math';

      if (r.planner_data && !r.planner_data.gradeTrack) {
        r.planner_data.gradeTrack = gradeTrackVal;
      }

      usersObj[r.username] = {
        username: r.username,
        fullName: r.full_name || r.username,
        password: r.password || '',
        passwordHash: r.password_hash || '',
        passwordSalt: r.password_salt || '',
        role: r.role || 'student',
        status: statusVal,
        disabled: statusVal === 'disabled' || Boolean(r.disabled),
        gradeTrack: gradeTrackVal,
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
        const broadcasts = this.parseBroadcastsFromConfigRow(c);
        systemConfig = {
          defaultStudyGoalMinutes: Number(c.default_study_goal_minutes) || 180,
          broadcastMessage: '',
          broadcasts
        };
      }
    }

    return { users: usersObj, systemConfig, updatedAt: maxUpdated };
  },

  buildSupabaseUserRow(u, nowTs = Date.now()) {
    const statusVal = u.status || (u.disabled ? 'disabled' : 'active');
    const gradeTrackVal = u.gradeTrack || u.plannerData?.gradeTrack || '12_math';
    if (u.plannerData) {
      u.plannerData.gradeTrack = gradeTrackVal;
    }
    return {
      username: u.username,
      full_name: u.fullName || u.username,
      password: u.password || '',
      password_hash: u.passwordHash || '',
      password_salt: u.passwordSalt || '',
      role: u.role || 'student',
      status: statusVal,
      disabled: statusVal === 'disabled',
      grade_track: gradeTrackVal,
      share_code: u.shareCode || '',
      linked_students: Array.isArray(u.linkedStudents) ? u.linkedStudents : [],
      planner_data: u.plannerData || null,
      updated_at: nowTs
    };
  },

  async pushSingleUserToSupabase(user) {
    const base = (SUPABASE_URL || '').trim().replace(/\/+$/, '');
    if (!base || !SUPABASE_ANON_KEY || !user || !user.username) return false;

    const nowTs = Date.now();
    user.updatedAt = nowTs;
    if (user.plannerData) user.plannerData.lastUpdated = nowTs;

    const payload = this.buildSupabaseUserRow(user, nowTs);

    const res = await fetch(`${base}/rest/v1/planner_users?on_conflict=username`, {
      method: 'POST',
      headers: sbHeaders('resolution=merge-duplicates,return=minimal'),
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error(`Supabase user upsert HTTP ${res.status}`);
    this.saveAccountsLocal();
    return true;
  },

  async deleteUserFromSupabase(username) {
    const base = (SUPABASE_URL || '').trim().replace(/\/+$/, '');
    if (!base || !SUPABASE_ANON_KEY || !username) return false;
    const norm = normalizeUsername(username);
    if (!this.accountsDB.deletedUsers) this.accountsDB.deletedUsers = {};
    this.accountsDB.deletedUsers[norm] = Date.now();
    delete this.accountsDB.users[norm];
    this.saveAccountsLocal();

    const res = await fetch(`${base}/rest/v1/planner_users?username=eq.${encodeURIComponent(norm)}`, {
      method: 'DELETE',
      headers: sbHeaders('return=minimal')
    });
    if (!res.ok) throw new Error(`Supabase user delete HTTP ${res.status}`);
    return true;
  },

  async pushSystemConfigToSupabase() {
    const base = (SUPABASE_URL || '').trim().replace(/\/+$/, '');
    if (!base || !SUPABASE_ANON_KEY) return false;
    const nowTs = Date.now();
    const cfg = this.accountsDB.systemConfig || { defaultStudyGoalMinutes: 180, broadcasts: [] };
    const serializedBroadcasts = JSON.stringify({ broadcasts: cfg.broadcasts || [] });

    const cfgRes = await fetch(`${base}/rest/v1/system_config?on_conflict=id`, {
      method: 'POST',
      headers: sbHeaders('resolution=merge-duplicates,return=minimal'),
      body: JSON.stringify({
        id: 'global',
        default_study_goal_minutes: Number(cfg.defaultStudyGoalMinutes) || 180,
        broadcast_message: serializedBroadcasts,
        updated_at: nowTs
      })
    });
    if (!cfgRes.ok) throw new Error(`Supabase config HTTP ${cfgRes.status}`);
    this.saveAccountsLocal();
    return true;
  },

  async pushToSupabase() {
    const base = (SUPABASE_URL || '').trim().replace(/\/+$/, '');
    if (!base || !SUPABASE_ANON_KEY) return false;

    const nowTs = Date.now();
    const deletedMap = this.accountsDB.deletedUsers || {};
    const userPayload = Object.values(this.accountsDB.users || {})
      .filter(u => !deletedMap[u.username])
      .map(u => this.buildSupabaseUserRow(u, Number(u.updatedAt || u.plannerData?.lastUpdated) || nowTs));

    if (userPayload.length > 0) {
      const upRes = await fetch(`${base}/rest/v1/planner_users?on_conflict=username`, {
        method: 'POST',
        headers: sbHeaders('resolution=merge-duplicates,return=minimal'),
        body: JSON.stringify(userPayload)
      });
      if (!upRes.ok) throw new Error(`Supabase upsert HTTP ${upRes.status}`);
    }

    await this.pushSystemConfigToSupabase();
    return true;
  },

  mergeRemoteUsers(remoteDb) {
    if (!remoteDb || !remoteDb.users) return;

    Object.keys(this.accountsDB.users).forEach(uname => {
      if (!remoteDb.users[uname] && this.accountsDB.users[uname]._syncedFromRemote) {
        delete this.accountsDB.users[uname];
      }
    });

    if (!this.accountsDB.deletedUsers) this.accountsDB.deletedUsers = {};
    Object.keys(remoteDb.users).forEach(uname => {
      const rUser = remoteDb.users[uname];
      const deletedAt = Number(this.accountsDB.deletedUsers[uname] || 0);
      const rTs = Number(rUser.updatedAt || rUser.plannerData?.lastUpdated || 0);
      if (deletedAt > 0 && deletedAt >= rTs) {
        delete this.accountsDB.users[uname];
        return;
      }
      rUser._syncedFromRemote = true;
      const lUser = this.accountsDB.users[uname];
      if (!lUser) {
        this.accountsDB.users[uname] = rUser;
      } else {
        const lTs = Number(lUser.updatedAt || lUser.plannerData?.lastUpdated || 0);
        const rTs = Number(rUser.updatedAt || rUser.plannerData?.lastUpdated || 0);
        const localNewer = lTs >= rTs;

        lUser._syncedFromRemote = true;
        lUser.fullName = localNewer ? (lUser.fullName || rUser.fullName) : (rUser.fullName || lUser.fullName);
        lUser.role = localNewer ? (lUser.role || rUser.role) : (rUser.role || lUser.role);
        lUser.passwordHash = localNewer ? (lUser.passwordHash || rUser.passwordHash) : (rUser.passwordHash || lUser.passwordHash);
        lUser.passwordSalt = localNewer ? (lUser.passwordSalt || rUser.passwordSalt) : (rUser.passwordSalt || lUser.passwordSalt);
        lUser.password = localNewer ? (lUser.password || rUser.password) : (rUser.password || lUser.password);

        const remoteStatus = rUser.status || (rUser.disabled ? 'disabled' : 'active');
        lUser.status = remoteStatus;
        lUser.disabled = remoteStatus === 'disabled';

        const chosenTrack = localNewer ? (lUser.gradeTrack || rUser.gradeTrack || '12_math') : (rUser.gradeTrack || lUser.gradeTrack || '12_math');
        lUser.gradeTrack = chosenTrack;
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
            lUser.plannerData.gradeTrack = chosenTrack;
          } else {
            lUser.plannerData.gradeTrack = chosenTrack;
            lUser.plannerData.dailyLogs = mergeDailyLogs(lUser.plannerData.dailyLogs, rUser.plannerData.dailyLogs);
            lUser.plannerData.ideas = mergeById(lUser.plannerData.ideas, rUser.plannerData.ideas);
            lUser.plannerData.countdowns = mergeById(lUser.plannerData.countdowns, rUser.plannerData.countdowns);
            lUser.plannerData.reminders = mergeById(lUser.plannerData.reminders, rUser.plannerData.reminders);
            lUser.plannerData.notifications = mergeById(lUser.plannerData.notifications, rUser.plannerData.notifications);
            lUser.plannerData.customCategories = mergeById(lUser.plannerData.customCategories, rUser.plannerData.customCategories);
            if (Array.isArray(rUser.plannerData.dismissedBroadcastIds)) {
              lUser.plannerData.dismissedBroadcastIds = Array.from(new Set([
                ...(lUser.plannerData.dismissedBroadcastIds || []),
                ...rUser.plannerData.dismissedBroadcastIds
              ]));
            }
            if (!localNewer && rUser.plannerData.dailyStudyGoalMinutes) {
              lUser.plannerData.dailyStudyGoalMinutes = Number(rUser.plannerData.dailyStudyGoalMinutes);
            }
            if (!localNewer && rUser.plannerData.schoolStartTime) {
              lUser.plannerData.schoolStartTime = rUser.plannerData.schoolStartTime;
            }
            if (!localNewer && rUser.plannerData.schoolEndTime) {
              lUser.plannerData.schoolEndTime = rUser.plannerData.schoolEndTime;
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
      const mergedBroadcasts = mergeById(
        this.accountsDB.systemConfig?.broadcasts || [],
        remoteDb.systemConfig.broadcasts || []
      );
      this.accountsDB.systemConfig = {
        defaultStudyGoalMinutes: Number(remoteDb.systemConfig.defaultStudyGoalMinutes) || this.accountsDB.systemConfig.defaultStudyGoalMinutes || 180,
        broadcastMessage: '',
        broadcasts: mergedBroadcasts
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

      if (this.currentUser && (this.currentUser.status === 'disabled' || this.currentUser.disabled)) {
        window.dispatchEvent(new CustomEvent('planner:force-logout'));
        return true;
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
