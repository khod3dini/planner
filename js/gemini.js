import { CATEGORIES, GRADE12_MATH_SUBJECTS } from './storage.js';
import { formatJalaliFull, toPersianDigits } from './jalali.js';
import { getStudentData, recalcDayStudyMinutes } from './study.js';

let pendingAiPreview = null;

function describeAiAction(act) {
  switch (act.type) {
    case 'add_study_session': {
      const sub = GRADE12_MATH_SUBJECTS.find(s => s.id === act.subjectId);
      return `ثبت ${toPersianDigits(act.minutes)} دقیقه ${act.studyType || 'مطالعه'} درس ${sub ? sub.name : act.subjectId} ${act.topic ? `(${act.topic})` : ''}`;
    }
    case 'add_task': return `افزودن کار: «${act.title}» (${CATEGORIES[act.category]?.label || 'روزمره'})`;
    case 'complete_task': return `تیک زدن کار: «${act.taskTitle}»`;
    case 'delete_task': return `حذف کار: «${act.taskTitle}»`;
    case 'set_school': return `تغییر وضعیت مدرسه به: ${act.go ? 'می‌رم' : 'نمی‌رم'}`;
    case 'set_free_hours': return `ثبت ${toPersianDigits(act.hours)} ساعت تایم آزاد`;
    case 'add_idea': return `ثبت ایده در پارکینگ ایده‌ها: «${act.text}»`;
    case 'add_reminder': return `ساخت ریمایندر: «${act.title}»`;
    default: return act.type;
  }
}

export function bindGeminiEvents({ getSelectedDateISO, ensureDayEntry, saveStudent, renderAll, onToast, onOpenSettings }) {
  document.getElementById('aiRunPreviewBtn').addEventListener('click', async () => {
    const pd = getStudentData();
    const prompt = document.getElementById('aiCommandInput').value.trim();
    if (!prompt) { onToast('ابتدا دستورت را بنویس.', 'error'); return; }
    const apiKey = (pd.geminiApiKey || '').trim();
    if (!apiKey) {
      onToast('کلید Gemini API را در تنظیمات وارد کن.', 'error');
      onOpenSettings();
      return;
    }

    const btn = document.getElementById('aiRunPreviewBtn');
    btn.disabled = true;
    document.getElementById('aiBtnLabel').textContent = 'در حال بررسی...';

    try {
      const selectedDateISO = getSelectedDateISO();
      const dayEntry = ensureDayEntry(selectedDateISO);
      const contextSnapshot = {
        selectedDateISO,
        selectedDateJalali: formatJalaliFull(selectedDateISO),
        dailyStudyGoalMinutes: pd.dailyStudyGoalMinutes,
        grade12Subjects: GRADE12_MATH_SUBJECTS,
        selectedDayData: dayEntry,
        ideas: pd.ideas,
        countdowns: pd.countdowns,
        reminders: pd.reminders
      };

      const sysPrompt = `تو دستیار هوشمند پلنر شخصی دانش‌آموز پایه دوازدهم ریاضی هستی.
قوانین:
1. کارهای کاربر را خودسرانه خرد نکن.
2. خروجی تو به‌عنوان پیش‌نمایش نشان داده می‌شود تا با تایید کاربر روی روز انتخاب‌شده (${selectedDateISO}) اعمال شود.
3. ایده‌های پارکینگ ایده صرفاً ایده هستند و به تسک تبدیل نمی‌شوند.
انواع action مجاز:
- add_study_session: { type: "add_study_session", subjectId ("hesaban2"|"hendese3"|"gosaste"|"fizik3"|"shimi3"|"farsi3"|"arabi3"|"dini3"|"zaban3"|"hoviat"), studyType ("مطالعه"|"تست/تمرین"|"مرور"|"آزمون"), minutes, testCount, topic }
- add_task: { type: "add_task", title, category ("study"|"music"|"out"|"content"|"general"), estMinutes }
- complete_task: { type: "complete_task", taskTitle }
- delete_task: { type: "delete_task", taskTitle }
- set_school: { type: "set_school", go (boolean) }
- set_free_hours: { type: "set_free_hours", hours }
- add_idea: { type: "add_idea", text, tag }
- add_reminder: { type: "add_reminder", title, remType ("interval"|"time"), intervalHours, exactTime ("HH:MM") }`;

      const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: `داده‌ها:\n${JSON.stringify(contextSnapshot)}\n\nدرخواست:\n${prompt}` }] }],
          systemInstruction: { parts: [{ text: sysPrompt }] },
          generationConfig: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: 'OBJECT',
              properties: {
                reply: { type: 'STRING' },
                actions: {
                  type: 'ARRAY',
                  items: {
                    type: 'OBJECT',
                    properties: {
                      type: { type: 'STRING' },
                      subjectId: { type: 'STRING' },
                      studyType: { type: 'STRING' },
                      minutes: { type: 'INTEGER' },
                      testCount: { type: 'INTEGER' },
                      topic: { type: 'STRING' },
                      title: { type: 'STRING' },
                      category: { type: 'STRING' },
                      estMinutes: { type: 'INTEGER' },
                      taskTitle: { type: 'STRING' },
                      go: { type: 'BOOLEAN' },
                      hours: { type: 'NUMBER' },
                      text: { type: 'STRING' },
                      tag: { type: 'STRING' },
                      remType: { type: 'STRING' },
                      intervalHours: { type: 'INTEGER' },
                      exactTime: { type: 'STRING' }
                    },
                    required: ['type']
                  }
                }
              },
              required: ['reply', 'actions']
            }
          }
        })
      });

      if (!res.ok) throw new Error('Gemini API Error');
      const data = await res.json();
      const parsed = JSON.parse(data.candidates[0].content.parts[0].text);

      pendingAiPreview = parsed;
      document.getElementById('aiPreviewReply').textContent = parsed.reply || '';
      const actionsList = document.getElementById('aiPreviewActionsList');
      const btnRow = document.getElementById('aiPreviewButtonsRow');
      actionsList.innerHTML = '';

      if (Array.isArray(parsed.actions) && parsed.actions.length > 0) {
        actionsList.classList.remove('hidden');
        btnRow.classList.remove('hidden');
        parsed.actions.forEach(act => {
          const li = document.createElement('li');
          li.textContent = `• ${describeAiAction(act)}`;
          actionsList.appendChild(li);
        });
      } else {
        actionsList.classList.add('hidden');
        btnRow.classList.add('hidden');
      }
      document.getElementById('aiPreviewCard').classList.remove('hidden');
    } catch (e) {
      onToast('خطا در ارتباط با Gemini.', 'error');
    } finally {
      btn.disabled = false;
      document.getElementById('aiBtnLabel').textContent = 'بررسی و نمایش پیش‌نمایش';
    }
  });

  document.getElementById('aiConfirmApplyBtn').addEventListener('click', () => {
    if (!pendingAiPreview || !Array.isArray(pendingAiPreview.actions)) return;
    const pd = getStudentData();
    const dayEntry = ensureDayEntry(getSelectedDateISO());

    pendingAiPreview.actions.forEach((act, idx) => {
      if (act.type === 'add_study_session' && act.minutes) {
        const sub = GRADE12_MATH_SUBJECTS.find(s => s.id === act.subjectId) || GRADE12_MATH_SUBJECTS[0];
        dayEntry.studySessions.unshift({
          id: `st-${Date.now()}-${idx}`,
          subjectId: sub.id,
          subjectName: sub.name,
          studyType: act.studyType || 'مطالعه',
          minutes: Number(act.minutes) || 30,
          testCount: Number(act.testCount) || 0,
          topic: act.topic || ''
        });
        recalcDayStudyMinutes(dayEntry);
      } else if (act.type === 'add_task' && act.title) {
        dayEntry.tasks.unshift({
          id: `ai-${Date.now()}-${idx}`,
          title: act.title,
          category: CATEGORIES[act.category] ? act.category : 'general',
          estMinutes: act.estMinutes || 30,
          completed: false
        });
      } else if (act.type === 'complete_task' && act.taskTitle) {
        const found = dayEntry.tasks.find(t => t.title.includes(act.taskTitle));
        if (found) found.completed = true;
      } else if (act.type === 'delete_task' && act.taskTitle) {
        dayEntry.tasks = dayEntry.tasks.filter(t => !t.title.includes(act.taskTitle));
      } else if (act.type === 'set_school') {
        dayEntry.school = Boolean(act.go);
      } else if (act.type === 'set_free_hours') {
        dayEntry.freeHours = Number(act.hours) || 0;
      } else if (act.type === 'add_idea' && act.text) {
        pd.ideas.unshift({ id: `id-${Date.now()}-${idx}`, text: act.text, tag: act.tag || '', createdAtISO: new Date().toISOString().slice(0,10) });
      } else if (act.type === 'add_reminder' && act.title) {
        pd.reminders.unshift({
          id: `rem-${Date.now()}-${idx}`,
          title: act.title,
          type: act.remType === 'time' ? 'time' : 'interval',
          intervalHours: act.intervalHours || 2,
          exactTime: act.exactTime || '18:00',
          days: [0,1,2,3,4,5,6],
          enabled: true,
          lastTriggeredAt: Date.now()
        });
      }
    });

    pendingAiPreview = null;
    document.getElementById('aiPreviewCard').classList.add('hidden');
    document.getElementById('aiCommandInput').value = '';
    saveStudent();
    renderAll();
    onToast('اعمال شد ✓', 'success');
  });

  document.getElementById('aiDiscardPreviewBtn').addEventListener('click', () => {
    pendingAiPreview = null;
    document.getElementById('aiPreviewCard').classList.add('hidden');
  });

  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (SpeechRec) {
    const rec = new SpeechRec();
    rec.lang = 'fa-IR';
    document.getElementById('voiceInputBtn').addEventListener('click', () => {
      document.getElementById('voiceStatusText').textContent = 'در حال گوش دادن...';
      rec.start();
    });
    rec.onresult = ev => {
      const txt = ev.results[0][0].transcript;
      const el = document.getElementById('aiCommandInput');
      el.value = el.value ? `${el.value} ${txt}` : txt;
    };
    rec.onend = () => {
      document.getElementById('voiceStatusText').textContent = 'نتیجه قبل از تغییر در پلنر به تو نمایش داده می‌شود.';
    };
  }
}
