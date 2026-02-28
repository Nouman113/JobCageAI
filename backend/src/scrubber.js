const mammoth = require('mammoth');
const pdfParse = require('pdf-parse');
const { extractRequirements } = require('./ats');

async function extractTextFromFile(file) {
  const buf = file.buffer;
  const name = String(file.originalname || '').toLowerCase();
  const type = String(file.mimetype || '').toLowerCase();

  try {
    if (type.includes('pdf') || name.endsWith('.pdf')) {
      const data = await pdfParse(buf);
      return (data && data.text) ? data.text : '';
    }
    if (type.includes('word') || name.endsWith('.docx')) {
      const result = await mammoth.extractRawText({ buffer: buf });
      return (result && result.value) ? result.value : '';
    }
    // Fallback: assume text
    return buf.toString('utf8');
  } catch (e) {
    // If parsing fails, return empty string so scrubber can still run
    return '';
  }
}

function scrubTextToProfile(text) {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean);
  const full = String(text || '');

  const emailMatch = full.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  const phoneMatch = full.match(/(?:\+?\d{1,2}\s*)?(?:\(?\d{3}\)?[\s.-]*)?\d{3}[\s.-]*\d{4}/);
  const name = detectName(lines);
  const skills = detectSkills(full, lines);
  const roles = detectRoles(lines);
  const education = detectEducation(lines);
  const projects = detectProjects(lines);
  const primarySkill = skills.length ? skills[0] : null;

  const profile = {
    name: name || undefined,
    email: emailMatch ? emailMatch[0] : undefined,
    phone: phoneMatch ? phoneMatch[0] : undefined,
    skills,
    roles,
    education: education.length ? education : undefined,
    projects: projects.length ? projects : undefined,
    summary: undefined,
    primarySkill: primarySkill || undefined,
  };
  return profile;
}

function detectName(lines) {
  if (!lines.length) return undefined;
  const first = lines[0] || '';
  const cleaned = first
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i, '')
    .replace(/(?:\+?\d{1,2}\s*)?(?:\(?\d{3}\)?[\s.-]*)?\d{3}[\s.-]*\d{4}/, '')
    .trim();
  if (cleaned && cleaned.split(/\s+/).length <= 6) return cleaned;
  for (let i = 0; i < lines.length; i++) {
    if (/^(summary|objective)\b/i.test(lines[i])) {
      const prev = (i - 1 >= 0) ? lines[i - 1] : '';
      if (prev && prev.split(/\s+/).length <= 6) return prev;
    }
  }
  return cleaned || undefined;
}

function detectSkills(text, lines) {
  // Try to parse a 'Skills' section
  const idx = lines.findIndex(l => /^skills\b/i.test(l));
  if (idx >= 0) {
    const sectionLines = [];
    for (let i = idx + 1; i < Math.min(lines.length, idx + 3); i++) {
      const li = lines[i];
      if (!li) break;
      // Stop at common section headers
      if (/^(experience|work experience|projects|education)\b/i.test(li)) break;
      if (/^[A-Z][A-Za-z ][A-Za-z ]{2,}:$/.test(li)) break; // generic heading pattern
      sectionLines.push(li);
    }
    const joined = sectionLines.join(' ');
    const tokens = joined
      .split(/[;,•\-\n]+/)
      .map(s => s.trim())
      .filter(s => s.length > 1);
    return uniq(tokens).map(normalizeSkill).filter(Boolean);
  }
  // Fallback to keyword extraction
  const reqs = extractRequirements(text || '') || [];
  return uniq(reqs).map(normalizeSkill);
}

function normalizeSkill(s) {
  return String(s).toLowerCase();
}

function uniq(arr) {
  const out = [];
  const seen = new Set();
  arr.forEach(a => {
    const v = String(a).trim().toLowerCase();
    if (!v || seen.has(v)) return;
    seen.add(v);
    out.push(v);
  });
  return out;
}

function detectRoles(lines) {
  const roles = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!l) continue;
    // Match "Title — Company" or "Company — Title"
    const m = l.match(/^(.{2,60})\s+[\-–]\s+(.{2,60})$/);
    if (m) {
      const title = m[1].trim();
      const company = m[2].trim();
      const datesLine = peekDates(lines, i + 1);
      const summary = collectBullets(lines, i + 1);
      roles.push({ title, company, dates: datesLine || undefined, summary: summary || undefined });
      continue;
    }
    // Date line followed by title line
    const dateMatch = l.match(/(19\d{2}|20\d{2}).{0,30}(Present|20\d{2})/);
    if (dateMatch) {
      const titleLine = (i + 1) < lines.length ? lines[i + 1] : '';
      const summary = collectBullets(lines, i + 2);
      if (titleLine) roles.push({ title: titleLine.trim(), dates: l.trim(), summary: summary || undefined });
    }
    if (roles.length >= 6) break;
  }
  return roles;
}

function peekDates(lines, start) {
  for (let i = start; i < Math.min(lines.length, start + 3); i++) {
    const li = lines[i];
    if (/(19\d{2}|20\d{2}).{0,30}(Present|20\d{2})/.test(li)) return li.trim();
  }
  return null;
}

function collectBullets(lines, start) {
  const bullets = [];
  for (let i = start; i < Math.min(lines.length, start + 8); i++) {
    const li = lines[i];
    if (!li) break;
    if (/^[•\-]/.test(li)) {
      bullets.push(li.replace(/^[•\-]\s?/, '').trim());
      continue;
    }
    if (/^[A-Z][A-Za-z ]{3,}:$/.test(li)) break; // next heading
    if (li.length < 3) break;
    // Treat non-bullet lines as summary until a new heading
    bullets.push(li.trim());
  }
  return bullets.join(' ');
}

function detectEducation(lines) {
  const out = [];
  const idx = lines.findIndex(l => /^education\b/i.test(l));
  if (idx < 0) return out;
  for (let i = idx + 1; i < lines.length; i++) {
    const li = lines[i];
    if (!li) break;
    if (/^[A-Z][A-Za-z ]{3,}:$/.test(li)) break;
    const yearMatch = li.match(/(19\d{2}|20\d{2})/);
    const next = (i + 1 < lines.length) ? lines[i + 1] : '';
    if (yearMatch || next) {
      out.push({
        school: li || undefined,
        degree: next || undefined,
        year: yearMatch ? yearMatch[1] : undefined,
      });
      i++; // skip next line if used as degree
    }
    if (out.length >= 3) break;
  }
  return out;
}

function detectProjects(lines) {
  const out = [];
  const idx = lines.findIndex(l => /^projects?\b/i.test(l));
  if (idx < 0) return out;
  for (let i = idx + 1; i < lines.length; i++) {
    const li = lines[i];
    if (!li) break;
    if (/^[A-Z][A-Za-z ]{3,}:$/.test(li)) break;
    const name = li;
    const desc = collectBullets(lines, i + 1);
    out.push({ name, description: desc || undefined });
    if (out.length >= 4) break;
  }
  return out;
}

module.exports = { extractTextFromFile, scrubTextToProfile };
