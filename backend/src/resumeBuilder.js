const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const config = require('./config');
const { getProfile } = require('./profileStore');
const { applyReplacementsToProfile, applyReplacements } = require('./replace');
const { extractRequirements } = require('./ats');

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function renderResume(doc, profile) {
  const margin = 50;
  
  // Header
  doc.font('Helvetica-Bold').fontSize(24).text(profile.name || 'Your Name', { align: 'center' });
  doc.moveDown(0.5);

  const contactParts = [
    profile.email,
    profile.phone,
    // profile.locationPreferences ? profile.locationPreferences.join(', ') : null
  ].filter(Boolean);
  
  if (contactParts.length > 0) {
      doc.font('Helvetica').fontSize(10).text(contactParts.join(' • '), { align: 'center' });
  }
  
  // Links (if any, though not currently in UI, good to have support)
  if (profile.linkedin || profile.website) {
     const links = [profile.linkedin, profile.website].filter(Boolean).join(' • ');
     doc.text(links, { align: 'center' });
  }
  doc.moveDown(1.5);

  // Helper for Section Headers
  const sectionHeader = (title) => {
    doc.moveDown(0.5);
    doc.font('Helvetica-Bold').fontSize(14).text(title.toUpperCase());
    doc.moveTo(doc.page.margins.left, doc.y).lineTo(doc.page.width - doc.page.margins.right, doc.y).stroke();
    doc.moveDown(0.5);
  };

  // Summary
  if (profile.summary) {
    sectionHeader('Professional Summary');
    doc.font('Helvetica').fontSize(11).text(profile.summary, { align: 'justify' });
    doc.moveDown(0.5);
  }

  // Experience
  // Support both new 'experience' field and legacy 'roles' if structured
  const experience = profile.experience || profile.roles || [];
  if (experience && experience.length > 0 && typeof experience[0] !== 'string') {
    sectionHeader('Experience');
    experience.forEach(exp => {
      // Title (Left) & Date (Right)
      const startY = doc.y;
      doc.font('Helvetica-Bold').fontSize(12).text(exp.title || 'Role', { continued: false });
      const titleWidth = doc.widthOfString(exp.title || 'Role');
      
      if (exp.dates) {
          doc.fontSize(10).text(exp.dates, { align: 'right' });
          doc.moveUp(1); // Move back up to align with title if needed, or just let it flow. 
          // Actually, pdfkit text with align right starts at the current Y.
          // Better approach for same-line text:
      }
      
      // Company
      doc.font('Helvetica-Oblique').fontSize(11).text(exp.company || '', { align: 'left' });
      
      // Description
      if (exp.description || exp.summary) {
        doc.moveDown(0.2);
        doc.font('Helvetica').fontSize(10).text(exp.description || exp.summary, { align: 'justify' });
      }
      doc.moveDown(0.8);
    });
  }

  // Education
  if (profile.education && profile.education.length > 0) {
    sectionHeader('Education');
    profile.education.forEach(edu => {
      doc.font('Helvetica-Bold').fontSize(12).text(edu.school || '');
      doc.font('Helvetica').fontSize(11).text(edu.degree || '');
      if (edu.year) {
          doc.fontSize(10).text(edu.year, { align: 'left', color: 'grey' });
          doc.fillColor('black'); // Reset
      }
      doc.moveDown(0.5);
    });
  }

  // Projects
  if (profile.projects && profile.projects.length > 0) {
    sectionHeader('Projects');
    profile.projects.forEach(proj => {
      doc.font('Helvetica-Bold').fontSize(12).text(proj.name || '');
      if (proj.link) {
         doc.fontSize(10).fillColor('blue').text(proj.link, { link: proj.link, underline: true });
         doc.fillColor('black');
      }
      
      if (proj.description) {
        doc.moveDown(0.2);
        doc.font('Helvetica').fontSize(10).text(proj.description, { align: 'justify' });
      }
      doc.moveDown(0.5);
    });
  }

  // Skills
  if (profile.skills && profile.skills.length > 0) {
    sectionHeader('Skills');
    const skillsStr = profile.skills.join(' • ');
    doc.font('Helvetica').fontSize(11).text(skillsStr);
    doc.moveDown(1);
  }
}

function normalizeRoleType(raw) {
  const v = String(raw || '').toLowerCase();
  if (!v || v === 'auto' || v === 'default') return '';
  if (v.includes('backend')) return 'backend';
  if (v.includes('front')) return 'frontend';
  if (v.includes('data')) return 'data';
  if (v.includes('ml')) return 'data';
  return v;
}

function guessRoleTypeFromJob(job) {
  const text = `${job.title || ''} ${job.description || ''}`.toLowerCase();
  if (text.includes('backend') || text.includes('server') || text.includes('api')) return 'backend';
  if (text.includes('frontend') || text.includes('front-end') || text.includes('ui') || text.includes('react') || text.includes('angular') || text.includes('vue')) return 'frontend';
  if (text.includes('data') || text.includes('machine learning') || text.includes('ml') || text.includes('analytics')) return 'data';
  return '';
}

function applyRoleTemplate(parts, roleType, profile, job) {
  const rt = normalizeRoleType(roleType) || guessRoleTypeFromJob(job || {});
  if (!rt) return;
  if (rt === 'backend') {
    parts.unshift(
      `Backend engineer focused on building reliable APIs and services, with experience improving performance and stability across production systems.`
    );
  } else if (rt === 'frontend') {
    parts.unshift(
      `Frontend engineer focused on crafting responsive, accessible user interfaces and smooth product experiences.`
    );
  } else if (rt === 'data') {
    parts.unshift(
      `Data-focused engineer experienced in turning raw datasets into insights and production-grade models.`
    );
  }
}

function buildTailoredSummary({ profile, job = {}, intensity = 'balanced', targetRole = '', replaceMap = null, resumeText = '' } = {}) {
  const safeProfile = profile || {};
  const safeJob = job || {};

  const reqs = extractRequirements(safeJob.description || '');
  const skills = (safeProfile.skills || []).map(s => String(s).toLowerCase());
  const matched = skills.filter(s => reqs.includes(s));
  const primarySkill = String(safeProfile.primarySkill || (safeProfile.skills && safeProfile.skills[0]) || '').toLowerCase();

  const parts = [];
  applyRoleTemplate(parts, targetRole, safeProfile, safeJob);

  if (safeJob.title) {
    const tgt = `Targeting ${safeJob.title}${safeJob.company ? ' at ' + safeJob.company : ''}.`;
    parts.push(tgt);
  } else if (primarySkill) {
    parts.push(`Leverages a ${primarySkill} background across modern engineering teams.`);
  }

  if (safeJob.title || primarySkill) {
    const refRole = safeJob.title || 'this role';
    const refSource = primarySkill || 'a generalist background';
    parts.push(`Positions experience from ${refSource} so it clearly matches ${refRole}, while keeping core strengths visible to reviewers.`);
  }

  if (matched.length) {
    const top = matched.slice(0, 5);
    const core = top.join(', ');
    if (intensity === 'light') {
      parts.push(`Experience aligned with ${core}.`);
    } else if (intensity === 'balanced') {
      parts.push(`Hands-on experience with ${core}, applied to real-world systems and cross-functional teams.`);
    } else {
      parts.push(`Deep experience with ${core}, owning production features and improvements end-to-end.`);
    }
  }

  if (resumeText && String(resumeText).trim().length) {
    if (intensity === 'aggressive') {
      parts.push('Keeps only the strongest achievements from the base CV and rewrites them to emphasise results, scale, and impact.');
    } else {
      parts.push('Preserves core achievements from the base CV while sharpening focus on what matters for this role.');
    }
  }

  let summary = parts.join(' ');
  if (replaceMap && typeof replaceMap === 'object' && Object.keys(replaceMap).length) {
    summary = applyReplacements(summary, replaceMap);
  }

  return { summary, primarySkill, matched };
}

function buildResumePdf({ variantKey = '', template = 'basic', profileOverride = null, replaceMap = null, intensity = 'balanced', targetRole = '' } = {}) {
  let profile = profileOverride || getProfile();
  
  // Clone profile to avoid mutating the store
  profile = JSON.parse(JSON.stringify(profile));

  if (replaceMap && Object.keys(replaceMap).length) {
    profile = applyReplacementsToProfile(profile, replaceMap);
  }
  
  // Handle variant summary override
  if (variantKey && profile.resumeVariants && profile.resumeVariants[variantKey]) {
      const variantContent = profile.resumeVariants[variantKey];
      // If variant is a string (legacy), treat as summary. If object, merge.
      if (typeof variantContent === 'string') {
          profile.summary = variantContent;
      } else {
          // Assume it might have summary or other fields
          if (variantContent.summary) profile.summary = variantContent.summary;
      }
  }

  const resumesDir = path.join(config.dataDir, 'resumes');
  ensureDir(resumesDir);
  const key = variantKey && variantKey.length ? variantKey : 'default';
  const filename = `${key}-resume.pdf`;
  const outPath = path.join(resumesDir, filename);

  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ margin: 50 });
      const stream = fs.createWriteStream(outPath);
      doc.pipe(stream);

      renderResume(doc, profile);

      doc.end();
      stream.on('finish', () => {
        resolve({ ok: true, path: outPath, filename });
      });
      stream.on('error', reject);
    } catch (e) {
      reject(e);
    }
  });
}

function buildResumePdfFromJob({ job = {}, variantKey = '', profileOverride = null, replaceMap = null, intensity = 'balanced', targetRole = '' } = {}) {
  let profile = profileOverride || getProfile();
  profile = JSON.parse(JSON.stringify(profile)); // Clone

  if (replaceMap && Object.keys(replaceMap).length) {
    profile = applyReplacementsToProfile(profile, replaceMap);
  }
  
  const resumesDir = path.join(config.dataDir, 'resumes');
  ensureDir(resumesDir);
  const key = variantKey && variantKey.length ? variantKey : (job && job.id ? `job-${job.id}` : 'job');
  const filename = `${key}-resume.pdf`;
  const outPath = path.join(resumesDir, filename);

  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ margin: 50 });
      const stream = fs.createWriteStream(outPath);
      doc.pipe(stream);

      const { summary } = buildTailoredSummary({ profile, job, intensity, targetRole, replaceMap });

      profile.summary = summary;

      renderResume(doc, profile);

      doc.end();
      stream.on('finish', () => {
        resolve({ ok: true, path: outPath, filename });
      });
      stream.on('error', reject);
    } catch (e) {
      reject(e);
    }
  });
}

module.exports = { buildResumePdf, buildResumePdfFromJob, buildTailoredSummary };
