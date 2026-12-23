// GPA Calculator mod for Stratos
// https://stratos.sidagrawal.com/developers

const GRADE_POINTS = {
  'A': 4.0, 'A-': 3.7,
  'B+': 3.3, 'B': 3.0, 'B-': 2.7,
  'C+': 2.3, 'C': 2.0, 'C-': 1.7,
  'D+': 1.3, 'D': 1.0,
  'F': 0.0
};

const normalizeGradeToken = (token) => {
  if (!token) return null;
  let t = String(token).trim().toUpperCase();
  t = t.replace(/\u2212/g, '-'); // unicode minus
  t = t.replace(/[^A-F+\-]/g, '');
  if (Object.prototype.hasOwnProperty.call(GRADE_POINTS, t)) return t;
  return null;
};

const parseGpasFromText = (text) => {
  const t = String(text || '');
  const matches = [];
  const re = /\b(cumulative\s+gpa|weighted\s+gpa|unweighted\s+gpa|current\s+gpa|term\s+gpa|semester\s+gpa|total\s+gpa|gpa)\b\s*[:=\-]?\s*([0-5](?:\.\d{1,4})?)/ig;
  let m;
  while ((m = re.exec(t)) !== null) {
    const label = m[1].trim().replace(/\s+/g, ' ');
    const value = parseFloat(m[2]);
    if (Number.isFinite(value) && value >= 0 && value <= 6) {
      matches.push({ label, value: value.toFixed(2), numeric: value });
    }
  }

  // Deduplicate by label+value, prefer common labels.
  const seen = new Set();
  const unique = [];
  for (const item of matches) {
    const key = `${item.label.toLowerCase()}|${item.value}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
  }

  const priority = {
    'cumulative gpa': 0,
    'total gpa': 1,
    'current gpa': 2,
    'weighted gpa': 3,
    'unweighted gpa': 4,
    'term gpa': 5,
    'semester gpa': 6,
    'gpa': 7
  };
  unique.sort((a, b) => (priority[a.label.toLowerCase()] ?? 99) - (priority[b.label.toLowerCase()] ?? 99));
  return unique.slice(0, 6).map(({ label, value }) => ({ label, value }));
};

const parseCoursesFromText = (text) => {
  const raw = String(text || '').replace(/\r/g, '');
  const lines = raw.split('\n').map((l) => l.trim()).filter(Boolean);
  const found = [];

  const gradeRe = /(?<![A-Z])([ABCDF])\s*([+\-\u2212])?(?![A-Z])/g;
  const explicitCreditRe = /(\d(?:\.\d+)?)\s*(?:credits?|cr|hrs?|hours?|units?)\b/i;

  for (const line of lines) {
    // Skip obvious GPA summary lines to avoid confusing them for course rows.
    if (/\b(cumulative|total|overall|term|semester|current|weighted|unweighted)\b.*\bgpa\b/i.test(line)) continue;
    if (/\bgpa\b\s*[:=]?\s*\d/i.test(line) && !/\b[A-F][+\-\u2212]?\b/i.test(line.replace(/GPA/ig, ''))) continue;

    const grades = [];
    let gm;
    gradeRe.lastIndex = 0;
    while ((gm = gradeRe.exec(line)) !== null) {
      const token = normalizeGradeToken((gm[1] || '') + (gm[2] || ''));
      if (token) grades.push({ token, index: gm.index });
    }
    if (grades.length === 0) continue;

    // Use the last grade on the line (common table layout: name ... credits ... grade)
    const picked = grades[grades.length - 1];

    let credits = 3;
    const explicit = line.match(explicitCreditRe);
    if (explicit) {
      const n = parseFloat(explicit[1]);
      if (Number.isFinite(n) && n >= 0.5 && n <= 20) credits = n;
    } else {
      const before = line.slice(0, picked.index);
      const nums = [...before.matchAll(/(?<!\d)(\d(?:\.\d+)?)(?!\d)/g)]
        .map((x) => ({ value: parseFloat(x[1]) }))
        .filter((n) => Number.isFinite(n.value) && n.value >= 0.5 && n.value <= 12);
      if (nums.length > 0) credits = nums[nums.length - 1].value;
    }

    let name = line;
    const gradeTokenRe = new RegExp(`\\b${picked.token.replace(/[+]/g, '\\+')}\\b(?=[^A-Za-z]*$)`, 'i');
    name = name.replace(gradeTokenRe, ' ');
    name = name.replace(/\b(grade|credits?|cr|hrs?|hours?|units?|points?|score)\b/gi, ' ');
    name = name.replace(/(?<!\d)\d+(?:\.\d+)?(?!\d)/g, ' ');
    name = name.replace(/[^A-Za-z0-9&'().\-\s]+/g, ' ');
    name = name.replace(/\s+/g, ' ').trim();

    // Avoid treating a pure GPA line like "GPA 3.5" as a course.
    if (/^gpa$/i.test(name)) continue;

    if (name.length < 2) name = `Course ${found.length + 1}`;
    if (name.length > 60) name = name.slice(0, 60).trim();

    found.push({
      name,
      credits: Math.min(20, Math.max(0.5, credits)),
      grade: picked.token
    });
  }

  const seen = new Set();
  const unique = [];
  for (const c of found) {
    const key = `${c.name.toLowerCase()}|${c.grade}|${c.credits}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(c);
  }
  return unique.slice(0, 40);
};

const calculateGPA = (courses) => {
  let totalQualityPoints = 0;
  let totalCredits = 0;

  for (const course of courses) {
    const credits = Number(course.credits);
    const gp = GRADE_POINTS[course.grade];
    if (!Number.isFinite(credits) || credits <= 0 || gp === undefined) continue;
    totalQualityPoints += gp * credits;
    totalCredits += credits;
  }

  const gpa = totalCredits > 0 ? (totalQualityPoints / totalCredits).toFixed(2) : '0.00';
  return { gpa, totalCredits: Number(totalCredits.toFixed(2)) };
};

const normalizeCourse = (course) => {
  const rawCredits = Number(course?.credits);
  const credits = Number.isFinite(rawCredits) && rawCredits > 0
    ? Math.min(20, Math.max(0.5, rawCredits))
    : 3;

  return {
    name: String(course?.name || '').trim().slice(0, 60) || 'Untitled course',
    credits,
    grade: Object.prototype.hasOwnProperty.call(GRADE_POINTS, course?.grade) ? course.grade : 'A'
  };
};

const escapeRegExp = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

exports.activate = (stratos) => {
  const getCourses = () => {
    const saved = stratos.storage.get('gpaCourses');
    return Array.isArray(saved) ? saved.map(normalizeCourse) : [];
  };

  const saveCourses = (courses) => {
    stratos.storage.set('gpaCourses', courses);
  };

  const snapshot = () => {
    const courses = getCourses();
    return { courses, ...calculateGPA(courses) };
  };

  const push = () => {
    stratos.panel.send('courses', snapshot());
  };

  // Panel asks for the current list (request/response).
  stratos.panel.on('list', () => snapshot());

  // Panel sends updates (fire-and-forget); we persist and broadcast back.
  stratos.panel.on('add', (course) => {
    const courses = getCourses();
    courses.unshift(normalizeCourse(course));
    saveCourses(courses);
    push();
  });

  // Bulk add (used by photo scan import) to avoid repeated broadcasts.
  stratos.panel.on('addMany', (items) => {
    if (!Array.isArray(items) || items.length === 0) return;
    const courses = getCourses();
    const normalized = items
      .slice(0, 50)
      .map(normalizeCourse)
      .filter((c) => c && typeof c.name === 'string');
    // Preserve the detected order at the top of the list.
    for (let i = normalized.length - 1; i >= 0; i--) {
      courses.unshift(normalized[i]);
    }
    saveCourses(courses);
    push();
  });

  stratos.panel.on('update', ({ index, course } = {}) => {
    const courses = getCourses();
    if (!Number.isInteger(index) || index < 0 || index >= courses.length) return;
    courses[index] = normalizeCourse(course);
    saveCourses(courses);
    push();
  });

  stratos.panel.on('remove', (index) => {
    const courses = getCourses();
    if (!Number.isInteger(index) || index < 0 || index >= courses.length) return;
    courses.splice(index, 1);
    saveCourses(courses);
    push();
  });

  stratos.panel.on('clear', () => {
    saveCourses([]);
    push();
    stratos.toast({ type: 'info', title: 'All courses cleared' });
  });

  // Read the active tab (user must already be signed in) and try to find GPA/courses.
  stratos.panel.on('syncPowerSchool', async () => {
    try {
      const tab = await stratos.tabs.active();
      if (!tab || !tab.id) {
        return { ok: false, error: 'No active tab found. Open PowerSchool and try again.' };
      }

      const url = String(tab.url || '');
      const title = String(tab.title || '');

      // Read visible page text (preferred) and fall back to selection if needed.
      let text = '';
      try {
        text = String(await stratos.page.text(tab.id) || '');
      } catch (_) {
        text = '';
      }

      // Some pages expose little visible text; try a small DOM scrape for common labels as a fallback.
      let extra = '';
      try {
        extra = String(await stratos.page.run(`
          (() => {
            const pick = (el) => (el && (el.innerText || el.textContent) || '').trim();
            const selectors = [
              '[class*="gpa"]', '[id*="gpa"]', '[data-testid*="gpa"]',
              'td', 'th', 'h1', 'h2', 'h3', 'h4', 'strong', 'span', 'div'
            ];
            const bits = [];
            for (const sel of selectors) {
              const nodes = document.querySelectorAll(sel);
              for (const el of nodes) {
                const t = pick(el);
                if (t && /gpa/i.test(t) && t.length < 220) bits.push(t);
              }
            }
            for (const row of document.querySelectorAll('tr')) {
              const t = pick(row).replace(/\\s+/g, ' ').trim();
              if (t && t.length < 320 && /\\b([ABCDF][+\\-\\u2212]?|A\\+|A-)\\b/.test(t) && /\\d/.test(t)) bits.push(t);
            }
            return Array.from(new Set(bits)).slice(0, 250).join('\\n');
          })()
        `, tab.id) || '');
      } catch (_) {
        extra = '';
      }

      const combined = [text, extra].filter(Boolean).join('\n');
      if (!combined.trim()) {
        return { ok: false, error: 'Could not read this page. Make sure you are on your PowerSchool grades page and try again.' };
      }

      const gpas = parseGpasFromText(combined);
      const courses = parseCoursesFromText(combined);

      return {
        ok: true,
        url,
        title,
        gpas,
        courses,
        scannedAt: Date.now()
      };
    } catch (err) {
      return { ok: false, error: (err && err.message) ? err.message : 'Could not read the active tab.' };
    }
  });

  // Keyboard shortcut (Ctrl = Cmd on Mac). Stratos' own shortcuts win.
  stratos.shortcut('Ctrl+Shift+G', () => stratos.panel.toggle());

  // Right-click menu item on pages.
  stratos.menu.page({
    label: 'Open GPA Calculator',
    onClick: () => stratos.panel.toggle()
  });
};

exports.deactivate = () => {
  // Stratos removes shortcuts/menu items/panel listeners automatically.
  // Storage is kept so courses are still there when the mod is turned back on.
};