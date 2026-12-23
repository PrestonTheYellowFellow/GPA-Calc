// GPA Calculator mod for Stratos
// https://stratos.sidagrawal.com/developers

// Wilton High School Program of Studies 2026-27 grading scale.
// Only A-F grades carry quality points; P (Pass) earns credit but is excluded from GPA.
const LETTER_GPA = {
  'A': 4.0, 'A-': 3.7,
  'B+': 3.3, 'B': 3.0, 'B-': 2.7,
  'C+': 2.3, 'C': 2.0, 'C-': 1.7,
  'D+': 1.3, 'D': 1.0, 'D-': 0.7,
  'F': 0.0
};

// Wilton High School credit system: 1.0 = full year, 0.5 = one semester.
const MIN_CREDITS = 0.5;
const MAX_CREDITS = 1;
const DEFAULT_CREDITS = 1;
const MAX_COURSES = 30;
const MAX_DETECTED = 12;
const VALID_GRADE_RE = /^(A|A-|B\+|B|B-|C\+|C|C-|D\+|D|D-|F|P)$/;

const HEADER_WORDS = new Set([
  'course', 'courses', 'class', 'classes', 'name', 'teacher', 'grade', 'grades',
  'credits', 'credit', 'cr', 'hrs', 'hours', 'units', 'q1', 'q2', 'q3', 'q4',
  's1', 's2', 'y1', 'exp', 'expression', 'term', 'final', 'percent', 'percentage',
  'score', 'points', 'absences', 'tardies', 'period', 'section', 'sec', 'room',
  'attendance', 'total'
]);

const JUNK_NAME_RE = /\b(gpa|grade point|attendance|absent|absences|tardy|tardies|grade scale|legend|citizenship|honor roll|total credits|credit hours|transcript|report card)\b/i;
// Non-course schedule slots at Wilton High School (not graded, excluded from GPA).
// Deliberately narrow so real courses like "Independent Study" are kept.
const NON_COURSE_RE = /\b(study\s*halls?|frees?|free\s*(?:periods?|blocks?|slots?|time)|open\s*periods?|unassigned|unscheduled|homeroom|lunch)\b/i;
const BARE_STUDY_RE = /^study(?:\s*\d+)?$/i;
const isNonCourse = (name) => NON_COURSE_RE.test(String(name || '')) || BARE_STUDY_RE.test(String(name || '').trim());
const SUBJECT_HINT_RE = /\b(english|math|science|history|biology|chemistry|physics|art|music|spanish|french|algebra|geometry|calculus|government|economics|pe|health|writing|literature|social studies|statistics|computer|technology|drama|band|choir|latin|german|chinese|psychology|geography|earth|environmental|accounting|business|journalism|debate|robotics|engineering|ap|ib|honors|world|american)\b/i;
// Matches UTF-8 text that was decoded as Windows-1252 (double-encoded mojibake).
const MOJIBAKE_RE = /[\uFFFD]|\u00E2\u20AC|\u00C3\u2014|\u00C2\u00B7|\u00F0\u0178/;

const normalizeGradeToken = (token) => {
  if (!token) return null;
  const t = String(token).trim().toUpperCase().replace(/\u2212/g, '-');
  return VALID_GRADE_RE.test(t) ? t : null;
};

const normalizeCourseName = (name) =>
  String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();

const isJunkCourseName = (raw) => {
  const name = String(raw || '').trim().replace(/\s+/g, ' ');
  if (!name || name.length < 2 || name.length > 60) return true;
  if (MOJIBAKE_RE.test(name)) return true;
  if (JUNK_NAME_RE.test(name) || isNonCourse(name)) return true;
  if (SUBJECT_HINT_RE.test(name)) return false;

  if (/^[0-9.\s%+\-]+$/.test(name)) return true;
  const words = name.replace(/[^A-Za-z0-9&'().\- ]+/g, ' ').split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  if (words.every((w) => HEADER_WORDS.has(w.toLowerCase()))) return true;
  if (!/[A-Za-z]{2,}/.test(words.join(' '))) return true;
  if (words.length === 1 && VALID_GRADE_RE.test(words[0].toUpperCase())) return true;
  return false;
};

const parseWlCredit = (value) => {
  const raw = String(value ?? '').trim().toLowerCase();
  if (raw === '1/2' || raw === '\u00BD' || raw === '0.5' || raw === '.5') return 0.5;
  if (/^1\/2\b/.test(raw) || raw.startsWith('\u00BD')) return 0.5;
  const n = parseFloat(raw.replace('\u00BD', '0.5'));
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_CREDITS;
  return n < 0.75 ? 0.5 : 1;
};

const normalizeCredits = (value) => parseWlCredit(value);

const normalizeCourse = (course) => {
  if (!course || typeof course !== 'object') return null;
  const name = String(course.name || '').trim().replace(/\s+/g, ' ').slice(0, 60);
  if (isJunkCourseName(name)) return null;
  const grade = normalizeGradeToken(course.grade);
  if (!grade) return null;
  return { name, credits: normalizeCredits(course.credits), grade };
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
      matches.push({ label, value: value.toFixed(2) });
    }
  }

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
  return unique.slice(0, 6);
};

// Strict text parser used as a fallback for PowerSchool pages that do not use tables.
// Only isolated letter-grade tokens count, so course-name initials (Algebra, Biology) are ignored.
const parseCoursesFromText = (text) => {
  const raw = String(text || '').replace(/\r/g, '');
  const lines = raw.split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const byName = new Map();

  const gradeRe = /(^|[^A-Za-z])([A-FP])\s*([+\-\u2212]?)(?![A-Za-z])/gi;
  const explicitCreditRe = /(\d+(?:\.\d+)?|\.\d|\u00BD|1\/2)\s*(?:credits?|cr|hrs?|hours?|units?)\b/i;

  for (const line of lines) {
    if (line.length < 4 || line.length > 180) continue;
    if (JUNK_NAME_RE.test(line) || isNonCourse(line) || /\bgpa\b/i.test(line)) continue;

    const words = line.split(/\s+/).filter(Boolean);
    if (words.every((w) => HEADER_WORDS.has(w.toLowerCase()))) continue;

    const grades = [];
    let m;
    gradeRe.lastIndex = 0;
    while ((m = gradeRe.exec(line)) !== null) {
      const token = normalizeGradeToken((m[2] || '') + (m[3] || ''));
      if (token) grades.push({ token, index: m.index + m[1].length });
    }
    if (grades.length === 0 || grades.length > 3) continue;

    const picked = grades[grades.length - 1];
    const before = line.slice(0, picked.index).trim();
    const after = line.slice(picked.index + picked.token.length).trim();

    let credits = DEFAULT_CREDITS;
    const explicit = line.match(explicitCreditRe);
    if (explicit) {
      credits = parseWlCredit(explicit[1]);
    } else if (/\u00BD|1\/2|\b0?\.5\b|\bsemester\b/i.test(line)) {
      credits = 0.5;
    } else {
      const afterNum = after.match(/^(\u00BD|1\/2|\d+(?:\.\d+)?|\.\d)(?=\s|$)/);
      if (afterNum) credits = parseWlCredit(afterNum[1]);
    }

    let name = before;
    name = name.replace(/\b(grade|grades|credits?|cr|hrs?|hours?|units?|points?|percent|percentage|q1|q2|q3|q4|s1|s2|y1|t1|t2|t3|t4|e1|e2|f1|exp|expression|final|score)\b/gi, ' ');
    name = name.replace(/(^|[^\d])(\d+(?:\.\d+)?)(?!\d)/g, '$1 ');
    name = name.replace(/[^A-Za-z0-9&'().\- ]+/g, ' ');
    name = name.replace(/\s+/g, ' ').trim();

    if (isJunkCourseName(name)) continue;
    if (name.length > 60) name = name.slice(0, 60).trim();

    // Later lines usually hold the final grade; overwrite earlier matches for the same course.
    byName.set(normalizeCourseName(name), {
      name,
      credits: normalizeCredits(credits),
      grade: picked.token
    });
  }

  return Array.from(byName.values()).slice(0, MAX_DETECTED);
};

// WHS: only A-F letter grades are computed in the GPA. P earns credit but no quality points.
const calculateGPA = (courses) => {
  let totalQualityPoints = 0;
  let totalCredits = 0;
  let passCredits = 0;

  for (const course of courses) {
    const credits = Number(course.credits);
    if (!Number.isFinite(credits) || credits <= 0) continue;
    const gp = LETTER_GPA[course.grade];
    if (gp === undefined) {
      if (course.grade === 'P') passCredits += credits;
      continue;
    }
    totalQualityPoints += gp * credits;
    totalCredits += credits;
  }

  const gpa = totalCredits > 0 ? (totalQualityPoints / totalCredits).toFixed(2) : '0.00';
  return {
    gpa,
    totalCredits: Number(totalCredits.toFixed(2)),
    passCredits: Number(passCredits.toFixed(2))
  };
};

exports.activate = (stratos) => {
  let cleanedOnLoad = 0;
  let fixedCreditsOnLoad = 0;
  let removedNonCoursesOnLoad = 0;

  const sanitize = (saved, countFixes) => {
    const clean = [];
    const seen = new Set();
    let fixed = 0;
    let nonCourses = 0;
    for (const item of Array.isArray(saved) ? saved : []) {
      if (countFixes && isNonCourse(item?.name)) nonCourses++;
      const course = normalizeCourse(item);
      if (!course) continue;
      const key = normalizeCourseName(course.name);
      if (seen.has(key)) continue;
      seen.add(key);
      if (countFixes && Number(item?.credits) !== course.credits) fixed++;
      clean.push(course);
    }
    return { clean, fixed, nonCourses };
  };

  const getCourses = () => sanitize(stratos.storage.get('gpaCourses'), false).clean;

  const saveCourses = (courses) => {
    stratos.storage.set('gpaCourses', courses.slice(0, MAX_COURSES));
  };

  // One-time cleanup of junk entries, study halls/frees, and wrong credits.
  const initialSaved = stratos.storage.get('gpaCourses');
  if (Array.isArray(initialSaved) && initialSaved.length > 0) {
    const { clean, fixed, nonCourses } = sanitize(initialSaved, true);
    cleanedOnLoad = initialSaved.length - clean.length;
    fixedCreditsOnLoad = fixed;
    removedNonCoursesOnLoad = nonCourses;
    if (cleanedOnLoad > 0 || fixedCreditsOnLoad > 0) {
      saveCourses(clean);
      const notices = [];
      if (removedNonCoursesOnLoad > 0) {
        notices.push(`Removed ${removedNonCoursesOnLoad} study hall/free entr${removedNonCoursesOnLoad === 1 ? 'y' : 'ies'}`);
      }
      const otherRemoved = Math.max(0, cleanedOnLoad - removedNonCoursesOnLoad);
      if (otherRemoved > 0) notices.push(`removed ${otherRemoved} invalid saved course${otherRemoved === 1 ? '' : 's'}`);
      if (fixedCreditsOnLoad > 0) notices.push(`fixed credits on ${fixedCreditsOnLoad} course${fixedCreditsOnLoad === 1 ? '' : 's'} (1.0 full year / 0.5 semester)`);
      stratos.toast({
        type: 'info',
        title: notices.join('; '),
        description: 'Study halls and frees are not courses and do not affect GPA.'
      });
    }
  }

  const snapshot = () => {
    const courses = getCourses();
    return {
      courses,
      ...calculateGPA(courses),
      cleaned: cleanedOnLoad,
      fixedCredits: fixedCreditsOnLoad,
      removedNonCourses: removedNonCoursesOnLoad
    };
  };

  const push = () => {
    const data = snapshot();
    cleanedOnLoad = 0;
    fixedCreditsOnLoad = 0;
    removedNonCoursesOnLoad = 0;
    stratos.panel.send('courses', data);
  };

  // Panel asks for the current list (request/response).
  stratos.panel.on('list', () => {
    const data = snapshot();
    cleanedOnLoad = 0;
    fixedCreditsOnLoad = 0;
    removedNonCoursesOnLoad = 0;
    return data;
  });

  // Panel sends updates (fire-and-forget); we persist and broadcast back.
  stratos.panel.on('add', (course) => {
    if (isNonCourse(course?.name)) {
      return { ok: false, error: 'Study halls and frees are not courses and are not counted in GPA.' };
    }
    const clean = normalizeCourse(course);
    if (!clean) return { ok: false, error: 'Enter a real course name and a valid grade.' };
    const courses = getCourses();
    courses.unshift(clean);
    saveCourses(courses);
    push();
    return { ok: true, total: courses.length };
  });

  // Bulk add (photo scan / PowerSchool import).
  // mode: 'replace' clears the list first; 'add' merges, updating grades for known courses.
  stratos.panel.on('addMany', ({ items, mode } = {}) => {
    if (!Array.isArray(items)) return { ok: false, added: 0, updated: 0, total: getCourses().length };

    const incoming = [];
    const seenIncoming = new Set();
    let skippedNonCourses = 0;
    for (const item of items.slice(0, MAX_DETECTED)) {
      if (isNonCourse(item?.name)) { skippedNonCourses++; continue; }
      const clean = normalizeCourse(item);
      if (!clean) continue;
      const key = normalizeCourseName(clean.name);
      if (seenIncoming.has(key)) continue;
      seenIncoming.add(key);
      incoming.push({ ...clean, key });
    }

    const previous = getCourses();
    const byName = new Map();
    if (mode !== 'replace') {
      for (const c of previous) byName.set(normalizeCourseName(c.name), c);
    }

    let added = 0;
    let updated = 0;
    for (const c of incoming) {
      const existing = byName.get(c.key);
      if (existing) {
        if (existing.grade !== c.grade || Number(existing.credits) !== Number(c.credits)) {
          existing.grade = c.grade;
          existing.credits = c.credits;
          updated++;
        }
      } else {
        byName.set(c.key, { name: c.name, credits: c.credits, grade: c.grade });
        added++;
      }
    }

    const courses = Array.from(byName.values()).slice(0, MAX_COURSES);
    saveCourses(courses);
    push();
    return { ok: true, added, updated, skipped: skippedNonCourses, removed: mode === 'replace' ? previous.length : 0, total: courses.length };
  });

  stratos.panel.on('update', ({ index, course } = {}) => {
    if (isNonCourse(course?.name)) return;
    const courses = getCourses();
    if (!Number.isInteger(index) || index < 0 || index >= courses.length) return;
    const clean = normalizeCourse(course);
    if (!clean) return;
    courses[index] = clean;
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
  const validGrade = (g) => /^(A|A-|B\+|B|B-|C\+|C|C-|D\+|D|D-|F|P)$/.test(g);
  const normName = (s) => lower(s).replace(/[^a-z0-9]+/g, ' ').trim();
  const creditFromText = (value) => {
    const s = lower(value);
    if (!s) return null;
    if (/\b(varies|none|n\/a)\b/.test(s)) return null;
    if (/\u00BD|1\/2|\b0?\.5\b|\b1\s*semester\b|\bsemester\b/i.test(s)) return 0.5;
    if (/\bfull[\s-]?year\b|\byear\b|\b1(?:\.0)?\b/.test(s)) return 1;
    const m = s.match(/(\d+(?:\.\d+)?|\.\d)/);
    if (!m) return null;
    const n = Number(m[1]);
    return Number.isFinite(n) && n > 0 ? (n < 0.75 ? 0.5 : 1) : null;
  };

  const gradeFromText = (value) => {
    const s = norm(value).replace(/\u2212/g, '-').toUpperCase();
    if (!s || s.length > 40) return null;
    if (s === 'P' || s === 'PASS') return 'P';
    const m = s.match(/(^|[^A-Z])([A-F])\s*([+\-])?(?![A-Z])/);
    let token = m && validGrade(m[2] + (m[3] || '')) ? m[2] + (m[3] || '') : null;

    const pct = s.match(/(\d{1,3}(?:\.\d+)?)\s*%/);
    const pctGrade = pct ? (() => {
      const n = Number(pct[1]);
      if (!Number.isFinite(n) || n < 0 || n > 120) return null;
      return n >= 90 ? 'A' : n >= 80 ? 'B' : n >= 70 ? 'C' : n >= 60 ? 'D' : 'F';
    })() : null;

    if (!token) {
      // Only treat a pure percentage cell as a grade, never a course name containing a number.
      return pctGrade && /^[\d.\s%+\-]+$/.test(s) ? pctGrade : null;
    }
    if (pctGrade) {
      const band = { A: 90, B: 80, C: 70, D: 60, F: 0 }[token[0]];
      const n = Number(pct[1]);
      if (Number.isFinite(n) && n < band - 12) return pctGrade;
    }
    return token;
  };

  const isLikelyHeader = (s) => /^(course|class|name|teacher|expression|exp|term|q1|q2|q3|q4|s1|s2|y1|t1|t2|t3|t4|absences|tardies|grade|final|semester|year|credit|credits|cr|hrs|hours|units|percent|score|points|period|section|room)$/i.test(norm(s));
  const junkRe = /\b(gpa|grade point|attendance|absent|absences|tardy|tardies|legend|grade scale|citizenship|honor roll|transcript|report card|total credits|credit hours)\b/i;
  const nonCourseRe = /\b(study\s*halls?|frees?|free\s*(?:periods?|blocks?|slots?|time)|open\s*periods?|unassigned|unscheduled|homeroom|lunch)\b/i;
  const isNonCourse = (s) => nonCourseRe.test(String(s || '')) || /^study(?:\s*\d+)?$/i.test(lower(s));
  const subjectRe = /\b(english|math|science|history|biology|chemistry|physics|art|music|spanish|french|algebra|geometry|calculus|government|economics|pe|health|writing|literature|social studies|statistics|computer|drama|band|choir|latin|german|chinese|psychology|geography|earth|accounting|business|ap|ib|honors)\b/i;
  const isJunkName = (s) => {
    const t = lower(s);
    if (!t || t.length < 2 || t.length > 60) return true;
    if (junkRe.test(t) || isNonCourse(t)) return true;
    if (subjectRe.test(t)) return false;
    if (/^[0-9.\s%]+$/.test(t)) return true;
    if (isLikelyHeader(t)) return true;
    const words = t.replace(/[^a-z0-9&'().\- ]+/g, ' ').split(/\s+/).filter(Boolean);
    if (words.length === 0 || words.every(isLikelyHeader)) return true;
    return !/[a-z]{2,}/.test(words.join(' '));
  };

  const gpas = [];
  const gpaSeen = new Set();
  const gpaRe = /\b(cumulative\s+gpa|weighted\s+gpa|unweighted\s+gpa|current\s+gpa|term\s+gpa|semester\s+gpa|total\s+gpa|gpa)\b\s*[:=\-]?\s*([0-5](?:\.\d{1,4})?)/ig;
  const pushGpa = (label, value) => {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0 || n > 6) return;
    const cleanLabel = norm(label || 'GPA').replace(/\s+/g, ' ');
    const key = cleanLabel.toLowerCase() + '|' + n.toFixed(2);
    if (gpaSeen.has(key)) return;
    gpaSeen.add(key);
    gpas.push({ label: cleanLabel, value: n.toFixed(2) });
  };

  const textNodes = Array.from(document.querySelectorAll('h1,h2,h3,h4,h5,h6,strong,span,div,td,th,li,p'));
  for (const el of textNodes) {
    const t = norm(el.innerText || el.textContent);
    if (!t || t.length > 180 || !/gpa/i.test(t)) continue;
    gpaRe.lastIndex = 0;
    let m;
    while ((m = gpaRe.exec(t)) !== null) pushGpa(m[1], m[2]);
    if (!/\d/.test(t) && /gpa/i.test(t)) {
      const next = el.nextElementSibling ? norm(el.nextElementSibling.innerText || el.nextElementSibling.textContent) : '';
      const nv = next.match(/^([0-5](?:\.\d{1,4})?)$/);
      if (nv) pushGpa(t, nv[1]);
    }
  }

  const byName = new Map();
  const rows = Array.from(document.querySelectorAll('tr'));
  for (const row of rows) {
    const cells = Array.from(row.querySelectorAll('th,td'));
    if (cells.length < 2) continue;
    const cellTexts = cells.map((c) => norm(c.innerText || c.textContent)).filter(Boolean);
    if (cellTexts.length < 2 || cellTexts.every(isLikelyHeader)) continue;

    let grade = null;
    let gradeIndex = -1;
    for (let i = cellTexts.length - 1; i >= 0; i--) {
      const lg = gradeFromText(cellTexts[i]);
      if (lg) { grade = lg; gradeIndex = i; break; }
    }
    if (!grade || !validGrade(grade)) continue;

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
      if (/\b(teacher|staff|room|period|sec|section)\b/i.test(t)) score -= 3;
      if (/^\d+[A-Za-z]?$/.test(t)) score -= 10;
      if (t.length > 60) score -= 1;
      score += Math.max(0, 3 - i * 0.2);
      if (score > nameScore) { nameScore = score; name = t; }
    }

    if (!name || nameScore < 2) continue;
    const rowText = lower(cellTexts.join(' '));
    if ((junkRe.test(rowText) || isNonCourse(rowText)) && !subjectRe.test(rowText)) continue;

    let credits = null;
    for (let i = cellTexts.length - 1; i >= 0; i--) {
      if (i === gradeIndex) continue;
      const t = cellTexts[i];
      if (/\b(credit|credits|cr|duration|semester|year)\b|\u00BD|1\/2|^\s*(?:0?\.5|1(?:\.0)?)\s*$/i.test(t)) {
        const c = creditFromText(t);
        if (c !== null) { credits = c; break; }
      }
    }
    if (credits === null) {
      const rowTextAll = cellTexts.join(' ');
      credits = /\b(?:1\s*semester|semester|\u00BD|1\/2|0?\.5)\b/i.test(rowTextAll) ? 0.5 : 1;
    }

    const cleanName = name.slice(0, 60);
    const key = normName(cleanName);
    if (key) byName.set(key, { name: cleanName, grade, credits });
  }

  return { gpas: gpas.slice(0, 6), courses: Array.from(byName.values()).slice(0, 12) };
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

      const cleanGpas = (Array.isArray(gpas) ? gpas : [])
        .map((g) => {
          const label = String(g?.label || 'GPA').trim().replace(/\s+/g, ' ').slice(0, 40);
          const n = Number(g?.value);
          if (!Number.isFinite(n) || n < 0 || n > 6) return null;
          return { label, value: n.toFixed(2) };
        })
        .filter(Boolean)
        .slice(0, 6);

      const cleanCourses = [];
      const seen = new Set();
      for (const item of (Array.isArray(courses) ? courses : [])) {
        const c = normalizeCourse(item);
        if (!c) continue;
        const key = normalizeCourseName(c.name);
        if (seen.has(key)) continue;
        seen.add(key);
        cleanCourses.push(c);
        if (cleanCourses.length >= MAX_DETECTED) break;
      }

      if (cleanGpas.length === 0 && cleanCourses.length === 0) {
        return { ok: false, error: 'No GPA or course grades found on this page. Open the PowerSchool grades page and try again.' };
      }

      return {
        ok: true,
        url,
        title,
        gpas: cleanGpas,
        courses: cleanCourses,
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
