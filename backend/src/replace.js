function escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function applyReplacements(text, replaceMap) {
  if (!text || !replaceMap || typeof replaceMap !== 'object') return text;
  let out = String(text);
  for (const [from, to] of Object.entries(replaceMap)) {
    if (!from) continue;
    const pattern = new RegExp(`\\b${escapeRegExp(String(from))}\\b`, 'gi');
    out = out.replace(pattern, to !== undefined ? String(to) : '');
  }
  return out;
}

function applyReplacementsToProfile(profile, replaceMap, { replaceCompany = false } = {}) {
  const p = JSON.parse(JSON.stringify(profile || {}));
  if (!replaceMap || typeof replaceMap !== 'object') return p;

  if (p.summary) p.summary = applyReplacements(p.summary, replaceMap);

  if (Array.isArray(p.skills)) {
    p.skills = p.skills.map(s => applyReplacements(String(s), replaceMap));
  }

  if (Array.isArray(p.roles)) {
    p.roles = p.roles.map(r => {
      const rr = { ...r };
      if (rr.title) rr.title = applyReplacements(rr.title, replaceMap);
      if (replaceCompany && rr.company) rr.company = applyReplacements(rr.company, replaceMap);
      if (rr.summary) rr.summary = applyReplacements(rr.summary, replaceMap);
      return rr;
    });
  }

  // Infer primarySkill after replacements
  if (Array.isArray(p.skills) && p.skills.length) {
    p.primarySkill = String(p.skills[0]).toLowerCase();
  }

  return p;
}

module.exports = { applyReplacements, applyReplacementsToProfile };