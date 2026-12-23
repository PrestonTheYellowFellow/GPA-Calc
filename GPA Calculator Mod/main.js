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

  const gradeRe = /(^|[^A-Z])([ABCDF])\s*([+\-\u2212]?)(?![A-Z])/g;
  const explicitCreditRe = /(\d(?:\.\d+)?)\s*(?:credits?|cr|hrs?|hours?|units?)\b/i;

  for (const line of lines) {
    // Skip obvious non-course lines.
    if (line.length < 3 || line.length > 220) continue;
    if (/\b(cumulative|total|overall|term|semester|current|weighted|unweighted)\b.*\bgpa\b/i.test(line)) continue;
    if (/\bgpa\b/i.test(line)) continue;
    if (/\b(attendance|absent|absences|tardy|tardies|grade scale|legend|citizenship|honor roll|comments?)\b/i.test(line)) continue;
    if (/^(course|class|teacher|expression|exp|term|q1|q2|q3|q4|s1|s2|y1|final|grade|name|absences|tardies)$/i.test(line)) continue;

    const grades = [];
    let gm;
    gradeRe.lastIndex = 0;
    while ((gm = gradeRe.exec(line)) !== null) {
      const token = normalizeGradeToken((gm[1] || '') + (gm[2] || ''));
      if (token) grades.push({ token, index: gm.index, raw: gm[0] });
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
    name = name.replace(/\b(grade|credits?|cr|hrs?|hours?|units?|points?|score|percent|percentage)\b/gi, ' ');
    name = name.replace(/\b(q1|q2|q3|q4|s1|s2|y1|t1|t2|t3|t4|e1|e2|f1)\b/gi, ' ');
    name = name.replace(/(?<!\d)\d+(?:\.\d+)?(?!\d)/g, ' ');
    name = name.replace(/[^A-Za-z0-9&'().\-\s]+/g, ' ');
    name = name.replace(/\s+/g, ' ').trim();

    const letters = (name.match(/[A-Za-z]/g) || []).length;
    if (letters < 3) continue;
    if (/^(course|class|teacher|name)$/i.test(name)) continue;
    if (name.length > 60) name = name.slice(0, 60).trim();
    if (name.length < 2) continue;

    found.push({
      name,
      credits: Math.min(20, Math.max(0.5, credits)),
      grade: picked.token
    });
  }

  const seen = new Set();
  const unique = [];
  for (const c of found) {
    const key = `${c.name.toLowerCase()}|${c.grade}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(c);
  }
  return unique.slice(0, 12);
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
    const existing = new Set(courses.map((c) => `${String(c.name || "").toLowerCase()}|${String(c.grade || "").toUpperCase()}`));
    const normalized = items
      .slice(0, 30)
      .map(normalizeCourse)
      .filter((c) => c && typeof c.name === 'string');

    // Preserve the detected order at the top of the list, but skip duplicates.
    for (let i = normalized.length - 1; i >= 0; i--) {
      const c = normalized[i];
      const key = `${c.name.toLowerCase()}|${c.grade.toUpperCase()}`;
      if (existing.has(key)) continue;
      existing.add(key);
      courses.unshift(c);
    }

    // Hard safety cap to prevent accidental runaway imports.
    saveCourses(courses.slice(0, 60));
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

      // Prefer structured DOM extraction (much less noisy than parsing the whole page).
      let extracted = null;
      try {
        extracted = await stratos.page.run(String.raw`(() => {
  const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const lower = (s) => norm(s).toLowerCase();

  const gradeFromText = (value) => {
    const s = norm(value).replace(/\u2212/g, '-').toUpperCase();
    if (!s) return null;
    const letter = s.match(/^([ABCDF])\s*([+\-])?$/);
    if (letter) return letter[1] + (letter[2] || '');
    const embedded = s.match(/\b([ABCDF])\s*([+\-])\b|\b([ABCDF])\b/);
    const pct = s.match(/(\d{1,3}(?:\.\d+)?)\s*%/);
    if (pct) {
      const n = Number(pct[1]);
      if (Number.isFinite(n) && n >= 0 && n <= 120) {
        if (n >= 90) return embedded ? (embedded[1] || embedded[3]) + (embedded[2] || '') : 'A';
        if (n >= 80) return embedded ? (embedded[1] || embedded[3]) + (embedded[2] || '') : 'B';
        if (n >= 70) return embedded ? (embedded[1] || embedded[3]) + (embedded[2] || '') : 'C';
        if (n >= 60) return embedded ? (embedded[1] || embedded[3]) + (embedded[2] || '') : 'D';
        return 'F';
      }
    }
    if (embedded && s.length <= 10) return (embedded[1] || embedded[3]) + (embedded[2] || '');
    return null;
  };

  const percentFromText = (value) => {
    const m = norm(value).match(/(\d{1,3}(?:\.\d+)?)\s*%/);
    if (!m) return null;
    const n = Number(m[1]);
    return Number.isFinite(n) && n >= 0 && n <= 120 ? n : null;
  };

  const isLikelyHeader = (s) => /^(course|class|teacher|expression|exp|term|q1|q2|q3|q4|s1|s2|y1|t1|t2|t3|t4|absences|tardies|grade|final|semester|year|name)$/i.test(norm(s));
  const isJunkName = (s) => {
    const t = lower(s);
    if (!t) return true;
    if (isLikelyHeader(t)) return true;
    if (/^(gpa|cumulative gpa|weighted gpa|unweighted gpa|current gpa|term gpa|semester gpa|total gpa)$/.test(t)) return true;
    if (/\b(gpa|attendance|absences?|tardies?|legend|grade scale|citizenship|honor roll)\b/.test(t)) return true;
    if (/^[0-9.\s%]+$/.test(t)) return true;
    return t.length < 2;
  };

  const gpas = [];
  const gpaSeen = new Set();
  const gpaRe = /\b(cumulative\s+gpa|weighted\s+gpa|unweighted\s+gpa|current\s+gpa|term\s+gpa|semester\s+gpa|total\s+gpa|gpa)\b\s*[:=\-]?\s*([0-5](?:\.\d{1,4})?)/ig;
  const pushGpa = (label, value, sourceText) => {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0 || n > 6) return;
    const cleanLabel = norm(label || 'GPA').replace(/\s+/g, ' ');
    const key = cleanLabel.toLowerCase() + '|' + n.toFixed(2);
    if (gpaSeen.has(key)) return;
    gpaSeen.add(key);
    gpas.push({ label: cleanLabel, value: n.toFixed(2), source: norm(sourceText).slice(0, 120) });
  };

  const textNodes = Array.from(document.querySelectorAll('h1,h2,h3,h4,h5,h6,strong,span,div,td,th,li,p'));
  for (const el of textNodes) {
    const t = norm(el.innerText || el.textContent);
    if (!t || t.length > 180 || !/gpa/i.test(t)) continue;
    gpaRe.lastIndex = 0;
    let m;
    while ((m = gpaRe.exec(t)) !== null) {
      pushGpa(m[1], m[2], t);
    }
    if (!/\d/.test(t) && /gpa/i.test(t)) {
      const next = el.nextElementSibling ? norm(el.nextElementSibling.innerText || el.nextElementSibling.textContent) : '';
      const nv = next.match(/^([0-5](?:\.\d{1,4})?)$/);
      if (nv) pushGpa(t, nv[1], t + ' ' + next);
    }
  }

  const courses = [];
  const seenCourse = new Set();

  const pushCourse = (name, grade, credits) => {
    const cleanName = norm(name).replace(/\s+/g, ' ').slice(0, 60);
    const cleanGrade = gradeFromText(grade) || (typeof grade === 'string' ? gradeFromText(grade) : null);
    if (!cleanName || isJunkName(cleanName) || !cleanGrade) return;
    const c = Number(credits);
    const cleanCredits = Number.isFinite(c) && c >= 0.5 && c <= 20 ? c : 3;
    const key = cleanName.toLowerCase() + '|' + cleanGrade;
    if (seenCourse.has(key)) return;
    seenCourse.add(key);
    courses.push({ name: cleanName, grade: cleanGrade, credits: cleanCredits });
  };

  const rows = Array.from(document.querySelectorAll('tr'));
  for (const row of rows) {
    const cells = Array.from(row.querySelectorAll('th,td'));
    if (cells.length < 2) continue;
    const cellTexts = cells.map((c) => norm(c.innerText || c.textContent)).filter(Boolean);
    if (cellTexts.length < 2) continue;
    if (cellTexts.every(isLikelyHeader)) continue;

    let grade = null;
    let gradeIndex = -1;
    for (let i = cellTexts.length - 1; i >= 0; i--) {
      const t = cellTexts[i];
      const lg = gradeFromText(t);
      if (lg) { grade = lg; gradeIndex = i; break; }
    }

    if (!grade) {
      for (let i = cellTexts.length - 1; i >= 0; i--) {
        const p = percentFromText(cellTexts[i]);
        if (p !== null) {
          grade = p >= 90 ? 'A' : p >= 80 ? 'B' : p >= 70 ? 'C' : p >= 60 ? 'D' : 'F';
          gradeIndex = i;
          break;
        }
      }
    }

    if (!grade) continue;

    let name = '';
    let nameScore = -1;
    for (let i = 0; i < cellTexts.length; i++) {
      if (i === gradeIndex) continue;
      const t = cellTexts[i];
      if (isJunkName(t)) continue;
      const letterCount = (t.match(/[A-Za-z]/g) || []).length;
      const digitCount = (t.match(/\d/g) || []).length;
      if (letterCount < 2) continue;
      let score = letterCount + Math.min(digitCount, 4) * 0.2;
      if (/\b(teacher|staff|room|period|sec|section)\b/i.test(t)) score -= 2;
      if (/^\d+[A-Za-z]?$/.test(t)) score -= 10;
      if (t.length > 60) score -= 1;
      score += Math.max(0, 3 - i * 0.2);
      if (score > nameScore) { nameScore = score; name = t; }
    }

    if (!name || nameScore < 2) continue;

    const rowText = lower(cellTexts.join(' '));
    if (/\b(gpa|attendance|absent|tardy|tardies|total credits|credit hours)\b/.test(rowText) && !/\b(english|math|science|history|biology|chemistry|physics|art|music|spanish|french|algebra|geometry|calculus|government|economics|pe|health|writing|literature)\b/.test(rowText)) {
      continue;
    }

    pushCourse(name, grade, 3);
  }

  return { gpas: gpas.slice(0, 6), courses: courses.slice(0, 12) };
})()`, tab.id);
      } catch (_) {
        extracted = null;
      }

      let gpas = Array.isArray(extracted?.gpas) ? extracted.gpas : [];
      let courses = Array.isArray(extracted?.courses) ? extracted.courses : [];

      // Fallback to visible text parsing only when structured extraction found nothing.
      if (gpas.length === 0 && courses.length === 0) {
        let text = '';
        try { text = String(await stratos.page.text(tab.id) || ''); } catch (_) { text = ''; }
        if (text.trim()) {
          gpas = parseGpasFromText(text);
          courses = parseCoursesFromText(text);
        }
      }

      // Normalize/sanitize results before returning to panel.
      const cleanGpas = (Array.isArray(gpas) ? gpas : [])
        .map((g) => {
          const label = String(g?.label || 'GPA').trim().replace(/\s+/g, ' ').slice(0, 40);
          const n = Number(g?.value);
          if (!Number.isFinite(n) || n < 0 || n > 6) return null;
          return { label, value: n.toFixed(2) };
        })
        .filter(Boolean)
        .slice(0, 6);

      const cleanCourses = (Array.isArray(courses) ? courses : [])
        .map(normalizeCourse)
        .filter((c) => {
          if (!c || !c.name) return false;
          const name = c.name.trim();
          if (!name || /^course \d+$/i.test(name) || /^gpa$/i.test(name)) return false;
          if (/\b(gpa|attendance|absences|tardies|citizenship|honor roll|grade scale)\b/i.test(name)) return false;
          // Require some letters so random numeric junk doesn't become a course.
          const letters = (name.match(/[A-Za-z]/g) || []).length;
          return letters >= 3;
        });

      // Dedupe courses.
      const seen = new Set();
      const dedupedCourses = [];
      for (const c of cleanCourses) {
        const key = `${c.name.toLowerCase()}|${c.grade}`;
        if (seen.has(key)) continue;
        seen.add(key);
        dedupedCourses.push(c);
      }

      if (cleanGpas.length === 0 && dedupedCourses.length === 0) {
        return { ok: false, error: 'No GPA or course grades found on this page. Open the PowerSchool grades page and try again.' };
      }

      return {
        ok: true,
        url,
        title,
        gpas: cleanGpas,
        courses: dedupedCourses.slice(0, 12),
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
