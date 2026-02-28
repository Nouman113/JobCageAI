const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const pino = require('pino');
const morgan = require('morgan');
const multer = require('multer');
const config = require('./config');
const store = require('./store');
const { fetchAll, refreshAll } = require('./aggregator');
const { getProfile, saveProfile } = require('./profileStore');
const { sendApplyEmail } = require('./emailer');
const { buildCoverLetter } = require('./templates');
const { rankJobs, explainJob } = require('./matcher');
const { parseSalary } = require('./salary');
const { atsScore, extractRequirements } = require('./ats');
const { buildICS } = require('./ics');
const { getSavedSearches, addSavedSearch, deleteSavedSearch, runDigest } = require('./savedSearches');
const { issueToken, issueRefreshToken, refreshToken, requireAuth, canLogin, createUser, verifyUser } = require('./auth');
const { buildResumePdf, buildResumePdfFromJob, buildTailoredSummary } = require('./resumeBuilder');
const { extractTextFromFile, scrubTextToProfile } = require('./scrubber');
const { overlayHeadingOnPdf } = require('./pdfOverlay');
const { applyReplacements } = require('./replace');
const PDFDocument = require('pdfkit');
const { logAction } = require('./audit');
const adminStore = require('./adminStore');
const { sendSlack } = require('./slack');
const cron = require('node-cron');

const app = express();
const logger = pino({ level: process.env.LOG_LEVEL || 'info' });

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(morgan('dev'));

// static preview UI
app.use('/', express.static(path.join(__dirname, '..', 'public')));

// Simple rate limiter (per IP-route)
const RATE_DEFAULT = Number(process.env.RATE_LIMIT_PER_MIN || 60);
const rateBuckets = new Map();
function rateLimit(routeKey, maxPerMin = RATE_DEFAULT) {
  return (req, res, next) => {
    try {
      const ip = req.headers['x-forwarded-for'] || req.ip || 'local';
      const key = `${ip}:${routeKey}`;
      const now = Date.now();
      const bucket = rateBuckets.get(key) || { count: 0, reset: now + 60_000 };
      if (now > bucket.reset) { bucket.count = 0; bucket.reset = now + 60_000; }
      bucket.count += 1;
      rateBuckets.set(key, bucket);
      if (bucket.count > maxPerMin) return res.status(429).json({ error: 'rate_limited', resetAt: new Date(bucket.reset).toISOString() });
      next();
    } catch (_) { next(); }
  };
}

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

app.post('/api/register', async (req, res) => {
  try {
    const { email, password, name } = req.body || {};
    if (!email || !password) return res.status(400).json({ error: 'missing_email_or_password' });
    const user = await createUser(String(email).toLowerCase(), password, name || null);
    if (!user) return res.status(409).json({ error: 'user_exists' });
    const token = issueToken(String(user.id));
    const refresh = issueRefreshToken(String(user.id));
    return res.json({ token, refresh, user });
  } catch (e) {
    logger.error(e);
    return res.status(500).json({ error: 'failed_to_register' });
  }
});

app.post('/api/login', async (req, res) => {
  try {
    const { username, password } = req.body || {};
    const email = String(username || '').toLowerCase();
    if (!email || !password) return res.status(400).json({ error: 'missing_credentials' });
    let user = null;
    try {
      user = await verifyUser(email, password);
    } catch (e) {
      logger.error(e);
    }
    if (!user) {
      if (!canLogin(username, password)) return res.status(401).json({ error: 'unauthorized' });
      const token = issueToken(username);
      const refresh = issueRefreshToken(username);
      return res.json({ token, refresh, user: { email: username } });
    }
    const token = issueToken(String(user.id));
    const refresh = issueRefreshToken(String(user.id));
    return res.json({ token, refresh, user });
  } catch (e) {
    logger.error(e);
    return res.status(500).json({ error: 'failed_to_login' });
  }
});

app.post('/api/refresh', (req, res) => {
  const { refresh } = req.body || {};
  if (!refresh) return res.status(400).json({ error: 'missing_refresh' });
  const token = refreshToken(refresh);
  if (!token) return res.status(401).json({ error: 'unauthorized' });
  return res.json({ token });
});

// profile endpoints
app.get('/api/profile', requireAuth, (req, res) => {
  try {
    const userKey = req.user && req.user.sub ? String(req.user.sub) : null;
    res.json(getProfile(userKey));
  } catch (e) {
    logger.error(e);
    res.status(500).json({ error: 'failed_to_get_profile' });
  }
});

app.post('/api/profile', requireAuth, (req, res) => {
  try {
    const userKey = req.user && req.user.sub ? String(req.user.sub) : null;
    const updated = saveProfile(req.body || {}, userKey);
    res.json(updated);
  } catch (e) {
    logger.error(e);
    res.status(500).json({ error: 'failed_to_save_profile' });
  }
});

app.get('/api/jobs', async (req, res) => {
  try {
    const { q, location, remote } = req.query;
    const source = req.query.source; // may be string or array
    const jobs = store.getJobs({ q, location, remote, source });
    // If store empty, fetch on-demand
    if (!jobs || jobs.length === 0) {
      await refreshAll({ q, location });
    }
    const out = store.getJobs({ q, location, remote, source });
    res.json({ count: out.length, jobs: out });
  } catch (e) {
    logger.error(e);
    res.status(500).json({ error: 'failed_to_get_jobs' });
  }
});

// ranked jobs using profile
app.get('/api/jobs/ranked', requireAuth, async (req, res) => {
  try {
    const { q, location, remote, limit, includeAts, includeExplain, includeSalary, includeFreshness } = req.query;
    const source = req.query.source;
    const jobs = store.getJobs({ q, location, remote, source });
    if (!jobs || jobs.length === 0) {
      await refreshAll({ q, location });
    }
    const all = store.getJobs({ q, location, remote, source });
    const userKey = req.user && req.user.sub ? String(req.user.sub) : null;
    const profile = getProfile(userKey);
    const ranked = await rankJobs(all, profile);
    if (includeAts === 'true') {
      ranked.forEach(j => {
        const ats = atsScore(j);
        j.ats = ats;
      });
    }
    if (includeExplain === 'true') {
      ranked.forEach(j => {
        j.explain = explainJob(j, profile, j.ats);
      });
    }
    if (includeSalary === 'true') {
      ranked.forEach(j => {
        const sal = parseSalary(j.description || '');
        if (sal) j.salary = sal;
      });
    }
    const top = limit ? ranked.slice(0, Number(limit)) : ranked;
    res.json({ count: top.length, jobs: top });
  } catch (e) {
    logger.error(e);
    res.status(500).json({ error: 'failed_to_rank_jobs' });
  }
});

app.post('/api/apply', requireAuth, rateLimit('apply', 15), async (req, res) => {
  try {
    const { job, applicant, toEmail, useTemplate, variantKey } = req.body;
    if (!job || !applicant) return res.status(400).json({ error: 'missing_job_or_applicant' });
    const subject = `Application: ${job.title} at ${job.company}`;
    const text = useTemplate ? buildCoverLetter(job, applicant, null, variantKey) : `Hello,\n\nPlease consider my application for ${job.title} at ${job.company}.\n\n${applicant.name}\n${applicant.email}\n${applicant.phone || ''}`;
    const sendTo = toEmail || applicant.forwardTo || 'applications@jobcageai.local';
    // collect optional attachments
    const userKey = req.user && req.user.sub ? String(req.user.sub) : null;
    const profile = getProfile(userKey);
    const attachments = [];
    if (profile.resumePath) attachments.push({ filename: 'resume.pdf', path: profile.resumePath });
    if (variantKey && profile.resumeVariants && profile.resumeVariants[variantKey] && profile.resumeVariants[variantKey].path) {
      attachments.push({ filename: `${variantKey}-resume.pdf`, path: profile.resumeVariants[variantKey].path });
    }
    if (applicant.resumeBase64) attachments.push({ filename: 'resume.pdf', content: applicant.resumeBase64, encoding: 'base64' });
    const result = await sendApplyEmail({ to: sendTo, subject, text, attachments });
    store.addApplication({ jobId: job.id, jobTitle: job.title, company: job.company, applicant, status: 'applied', userId: userKey });
    logAction('apply_send', { user: req.user, ip: req.ip, route: req.originalUrl, payload: { jobId: job.id, company: job.company } });
    res.json({ status: result.status, messageId: result.messageId || null });
  } catch (e) {
    logger.error(e);
    res.status(500).json({ error: 'failed_to_apply' });
  }
});

app.get('/api/applications', requireAuth, (req, res) => {
  try {
    const apps = store.getApplications();
    const userKey = req.user && req.user.sub ? String(req.user.sub) : null;
    let visible = apps;
    if (userKey && config.jwt && config.jwt.user && userKey !== config.jwt.user) {
      visible = apps.filter(a => String(a.userId || '') === userKey);
    }
    const shaped = visible.map(a => ({
      ...a,
      notes: (a.notes || []).map(n => (n && typeof n === 'object' ? n.text : String(n))),
      tasks: (a.tasks || []).map(t => (t && typeof t === 'object' ? t.title : String(t)))
    }));
    res.json(shaped);
  } catch (e) {
    res.status(500).json({ error: 'failed_to_get_applications' });
  }
});

// New id-based application endpoints for frontend Kanban
app.put('/api/applications/:id/status', requireAuth, rateLimit('app_status_id', 60), (req, res) => {
  try {
    const id = String(req.params.id);
    const userKey = req.user && req.user.sub ? String(req.user.sub) : null;
    const appItem = store.getApplicationById(id);
    if (!appItem) return res.status(404).json({ error: 'not_found' });
    if (userKey && config.jwt && config.jwt.user && userKey !== config.jwt.user) {
      if (appItem.userId && String(appItem.userId) !== userKey) {
        return res.status(403).json({ error: 'forbidden' });
      }
    }
    const { status } = req.body || {};
    const ok = store.updateApplicationStatusById(id, status);
    if (!ok) return res.status(404).json({ error: 'not_found' });
    const updated = store.getApplicationById(id) || { id, status };
    maybeAutoScheduleFollowups(updated, userKey);
    logAction('application_status_id', { user: req.user, ip: req.ip, route: req.originalUrl, payload: { id, status } });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: 'failed_to_update_application' });
  }
});

app.post('/api/applications/:id/note', requireAuth, rateLimit('app_note_id', 120), (req, res) => {
  try {
    const id = String(req.params.id);
    const userKey = req.user && req.user.sub ? String(req.user.sub) : null;
    const appItem = store.getApplicationById(id);
    if (!appItem) return res.status(404).json({ error: 'not_found' });
    if (userKey && config.jwt && config.jwt.user && userKey !== config.jwt.user) {
      if (appItem.userId && String(appItem.userId) !== userKey) {
        return res.status(403).json({ error: 'forbidden' });
      }
    }
    const noteText = (req.body && (req.body.note || req.body.text)) || '';
    const ok = store.addApplicationNoteById(id, noteText);
    if (!ok) return res.status(404).json({ error: 'not_found' });
    logAction('application_note_id', { user: req.user, ip: req.ip, route: req.originalUrl, payload: { id } });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: 'failed_to_add_note' });
  }
});

app.post('/api/applications/:id/task', requireAuth, rateLimit('app_task_id', 120), (req, res) => {
  try {
    const id = String(req.params.id);
    const userKey = req.user && req.user.sub ? String(req.user.sub) : null;
    const appItem = store.getApplicationById(id);
    if (!appItem) return res.status(404).json({ error: 'not_found' });
    if (userKey && config.jwt && config.jwt.user && userKey !== config.jwt.user) {
      if (appItem.userId && String(appItem.userId) !== userKey) {
        return res.status(403).json({ error: 'forbidden' });
      }
    }
    const text = (req.body && (req.body.task || req.body.title)) || '';
    const ok = store.addApplicationTaskById(id, { title: text });
    if (!ok) return res.status(404).json({ error: 'not_found' });
    logAction('application_task_add_id', { user: req.user, ip: req.ip, route: req.originalUrl, payload: { id } });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: 'failed_to_add_task' });
  }
});

// Update application status by index
app.patch('/api/applications/:index', requireAuth, rateLimit('app_status', 60), (req, res) => {
  try {
    const idx = Number(req.params.index);
    const { status } = req.body || {};
    const ok = store.updateApplicationStatus(idx, status);
    if (!ok) return res.status(404).json({ error: 'not_found' });
    logAction('application_status', { user: req.user, ip: req.ip, route: req.originalUrl, payload: { index: idx, status } });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: 'failed_to_update_application' });
  }
});

// Auto follow-up helper: when status hits interview-related states, schedule default follow-ups
function maybeAutoScheduleFollowups(appItem, userKey) {
  const status = (appItem.status || '').toLowerCase();
  if (!status) return;
  const interviewStates = ['interview', 'interviewing', 'onsite', 'phone screen', 'phone-screen', 'phone_screen'];
  if (!interviewStates.some(s => status.includes(s))) return;
  const now = Date.now();
  const day = 24 * 3600 * 1000;
  const times = [
    new Date(now + 2 * day).toISOString(),
    new Date(now + 7 * day).toISOString()
  ];
  try {
    store.setFollowupPlanById(appItem.id, times);
  } catch (_) {
  }
}

// Add note to application
app.post('/api/applications/:index/notes', requireAuth, rateLimit('app_note', 120), (req, res) => {
  try {
    const idx = Number(req.params.index);
    const ok = store.addApplicationNote(idx, req.body && req.body.text);
    if (!ok) return res.status(404).json({ error: 'not_found' });
    logAction('application_note', { user: req.user, ip: req.ip, route: req.originalUrl, payload: { index: idx } });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: 'failed_to_add_note' });
  }
});

// Add task to application
app.post('/api/applications/:index/tasks', requireAuth, rateLimit('app_task', 120), (req, res) => {
  try {
    const idx = Number(req.params.index);
    const ok = store.addApplicationTask(idx, req.body || {});
    if (!ok) return res.status(404).json({ error: 'not_found' });
    logAction('application_task_add', { user: req.user, ip: req.ip, route: req.originalUrl, payload: { index: idx } });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: 'failed_to_add_task' });
  }
});

// Update task status
app.patch('/api/applications/:index/tasks/:taskIndex', requireAuth, rateLimit('app_task_status', 120), (req, res) => {
  try {
    const idx = Number(req.params.index);
    const tidx = Number(req.params.taskIndex);
    const ok = store.updateApplicationTaskStatus(idx, tidx, (req.body || {}).status);
    if (!ok) return res.status(404).json({ error: 'not_found' });
    logAction('application_task_update', { user: req.user, ip: req.ip, route: req.originalUrl, payload: { index: idx, taskIndex: tidx } });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: 'failed_to_update_task' });
  }
});

// Send follow-up ICS invite to applicant (id-based, per-user)
app.post('/api/applications/:id/followup', requireAuth, async (req, res) => {
  try {
    const id = String(req.params.id);
    const userKey = req.user && req.user.sub ? String(req.user.sub) : null;
    const appItem = store.getApplicationById(id);
    if (!appItem) return res.status(404).json({ error: 'not_found' });
    if (userKey && config.jwt && config.jwt.user && userKey !== config.jwt.user) {
      if (appItem.userId && String(appItem.userId) !== userKey) {
        return res.status(403).json({ error: 'forbidden' });
      }
    }
    const start = req.body.start || new Date(Date.now() + 24 * 3600 * 1000).toISOString();
    const profile = getProfile(userKey);
    const organizerEmail = profile.email || (appItem.applicant && appItem.applicant.email) || config.smtp.fromEmail;
    const attendeeEmail = appItem.applicant && appItem.applicant.email;
    const ics = buildICS({
      title: `Follow-up: ${appItem.jobTitle}`,
      description: `Follow up with ${appItem.company}`,
      start,
      organizerEmail,
      attendeeEmail
    });
    const to = organizerEmail || attendeeEmail;
    const out = await sendApplyEmail({
      to,
      subject: `Follow-up reminder: ${appItem.jobTitle} @ ${appItem.company}`,
      text: 'Calendar invite attached.',
      attachments: [{ filename: 'followup.ics', content: ics }]
    });
    res.json({ status: out.status });
  } catch (e) {
    res.status(500).json({ error: 'failed_to_send_followup' });
  }
});

// Plan multiple follow-ups (id-based, per-user)
app.post('/api/applications/:id/followup/plan', requireAuth, (req, res) => {
  try {
    const id = String(req.params.id);
    const userKey = req.user && req.user.sub ? String(req.user.sub) : null;
    const appItem = store.getApplicationById(id);
    if (!appItem) return res.status(404).json({ error: 'not_found' });
    if (userKey && config.jwt && config.jwt.user && userKey !== config.jwt.user) {
      if (appItem.userId && String(appItem.userId) !== userKey) {
        return res.status(403).json({ error: 'forbidden' });
      }
    }
    const { times, autoFromStatus } = req.body || {};
    if (!Array.isArray(times) || times.length === 0) return res.status(400).json({ error: 'invalid_times' });
    const ok = store.setFollowupPlanById(id, times);
    if (!ok) return res.status(404).json({ error: 'not_found' });
    logAction('application_followup_plan_id', { user: req.user, ip: req.ip, route: req.originalUrl, payload: { id, count: times.length, autoFromStatus: !!autoFromStatus } });
    res.json({ ok: true, count: times.length });
  } catch (e) {
    res.status(500).json({ error: 'failed_to_set_followup_plan' });
  }
});

// Saved searches endpoints
app.get('/api/saved-searches', (req, res) => {
  try {
    res.json({ searches: getSavedSearches() });
  } catch (e) {
    res.status(500).json({ error: 'failed_to_get_saved_searches' });
  }
});

app.post('/api/saved-searches', requireAuth, (req, res) => {
  try {
    const item = addSavedSearch(req.body || {});
    logAction('saved_search_add', { user: req.user, ip: req.ip, route: req.originalUrl, payload: req.body });
    res.json(item);
  } catch (e) {
    res.status(500).json({ error: 'failed_to_add_saved_search' });
  }
});

app.delete('/api/saved-searches/:id', requireAuth, (req, res) => {
  try {
    const ok = deleteSavedSearch(String(req.params.id));
    logAction('saved_search_delete', { user: req.user, ip: req.ip, route: req.originalUrl, payload: { id: String(req.params.id) } });
    if (!ok) return res.status(404).json({ error: 'not_found' });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: 'failed_to_delete_saved_search' });
  }
});

// Trigger digest now
app.post('/api/saved-searches/digest', requireAuth, rateLimit('digest', 10), async (req, res) => {
  try {
    const out = await runDigest();
    logAction('digest_run', { user: req.user, ip: req.ip, route: req.originalUrl });
    res.json(out);
  } catch (e) {
    res.status(500).json({ error: 'failed_to_run_digest' });
  }
});

// Resume builder
app.post('/api/resume/build', requireAuth, rateLimit('resume_build', 20), async (req, res) => {
  try {
    const { variantKey, template, job, jobId, profileOverride, replaceMap, intensity, targetRole } = req.body || {};
    let out;
    if (job || jobId) {
      const jobs = store.getJobs({});
      const found = job || jobs.find(j => j.id === jobId);
      out = await buildResumePdfFromJob({ job: found || {}, variantKey, profileOverride, replaceMap, intensity, targetRole });
    } else {
      out = await buildResumePdf({ variantKey, template, profileOverride, replaceMap, intensity, targetRole });
    }
    logAction('resume_build', { user: req.user, ip: req.ip, route: req.originalUrl, payload: { variantKey, jobId: jobId || (job && job.id) } });
    res.json(out);
  } catch (e) {
    res.status(500).json({ error: 'failed_to_build_resume' });
  }
});

// Tailor resume text for a given job description
app.post('/api/resume/tailor', requireAuth, rateLimit('resume_tailor', 30), async (req, res) => {
  try {
    const { description, resume, profileOverride, replaceMap, intensity, targetRole } = req.body || {};
    let profile = profileOverride || getProfile();
    profile = JSON.parse(JSON.stringify(profile || {}));

    const job = { description: String(description || ''), title: '', company: '' };

    const { summary, primarySkill, matched } = buildTailoredSummary({
      profile,
      job,
      intensity,
      targetRole,
      replaceMap,
      resumeText: typeof resume === 'string' ? resume : ''
    });

    res.json({ tailored: summary, primarySkill, matched });
  } catch (e) {
    res.status(500).json({ error: 'failed_to_tailor_resume' });
  }
});

// Download built resume PDF by filename
app.get('/api/resume/download/:filename', requireAuth, (req, res) => {
  try {
    const filename = String(req.params.filename);
    const resumesDir = path.join(config.dataDir, 'resumes');
    const filePath = path.join(resumesDir, filename);
    if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'not_found' });
    res.sendFile(filePath);
  } catch (e) {
    res.status(500).json({ error: 'failed_to_download_resume' });
  }
});

// Upload previous resume (PDF/DOCX/TXT) and scrub into a profileOverride
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 } });
app.post('/api/resume/scrub', requireAuth, rateLimit('resume_scrub', 20), upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'missing_file' });
    const text = await extractTextFromFile(req.file);
    const profileOverride = scrubTextToProfile(text);
    const keywords = extractRequirements(text || '');
    const userKey = req.user && req.user.sub ? String(req.user.sub) : null;
    const savedProfile = saveProfile(profileOverride, userKey);
    logAction('resume_scrub', { user: req.user, ip: req.ip, route: req.originalUrl, payload: { filename: req.file.originalname, size: req.file.size } });
    res.json({
      ok: true,
      profileOverride,
      keywords,
      primarySkill: profileOverride.primarySkill || null,
      profile: savedProfile,
      rawText: text || '',
    });
  } catch (e) {
    logger.error(e);
    res.status(500).json({ error: 'failed_to_scrub_resume' });
  }
});

// Upload a PDF and replace its main heading, preserving layout
app.post('/api/resume/overlay', requireAuth, rateLimit('resume_overlay', 20), upload.single('file'), async (req, res) => {
  try {
    if (!req.file || !req.file.buffer || !String(req.file.originalname).toLowerCase().endsWith('.pdf')) {
      return res.status(400).json({ error: 'pdf_required' });
    }
    const heading = String(req.body.heading || '').trim();
    const subheading = String(req.body.subheading || '').trim();
    const wipeTopHeight = (req.body.wipeTopHeight !== undefined && req.body.wipeTopHeight !== null)
      ? Number(req.body.wipeTopHeight)
      : 0; // default to smart detection when not provided
    const marginTop = Number(req.body.marginTop || 40);
    const fontSize = Number(req.body.fontSize || 24);
    const subFontSize = Number(req.body.subFontSize || 14);
    const out = await overlayHeadingOnPdf(req.file.buffer, { heading, subheading, wipeTopHeight, marginTop, fontSize, subFontSize });
    logAction('resume_overlay', { user: req.user, ip: req.ip, route: req.originalUrl, payload: { filename: req.file.originalname, size: req.file.size, heading } });
    res.json({ ok: true, filename: out.filename });
  } catch (e) {
    res.status(500).json({ error: 'failed_to_overlay_pdf' });
  }
});

// Build a simple PDF from provided content and stream to client
app.post('/api/resume/download-pdf', requireAuth, rateLimit('resume_download_pdf', 20), async (req, res) => {
  try {
    const { content } = req.body || {};
    const text = String(content || '').trim();
    if (!text) return res.status(400).json({ error: 'missing_content' });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="resume_tailored.pdf"');
    const doc = new PDFDocument({ margin: 50 });
    doc.pipe(res);
    doc.font('Helvetica').fontSize(12).text(text, { align: 'left' });
    doc.end();
  } catch (e) {
    res.status(500).json({ error: 'failed_to_build_pdf' });
  }
});

// Admin content CRUD
app.get('/api/admin/items', requireAuth, (req, res) => {
  try {
    const { category } = req.query || {};
    const items = adminStore.getItems({ category });
    res.json({ items });
  } catch (e) {
    res.status(500).json({ error: 'failed_to_get_admin_items' });
  }
});

app.post('/api/admin/items', requireAuth, rateLimit('admin_items_add', 60), (req, res) => {
  try {
    const item = adminStore.addItem(req.body || {});
    logAction('admin_item_add', { user: req.user, ip: req.ip, route: req.originalUrl, payload: item });
    res.json(item);
  } catch (e) {
    res.status(500).json({ error: 'failed_to_add_admin_item' });
  }
});

app.put('/api/admin/items/:id', requireAuth, rateLimit('admin_items_update', 120), (req, res) => {
  try {
    const id = String(req.params.id);
    const updated = adminStore.updateItem(id, req.body || {});
    if (!updated) return res.status(404).json({ error: 'not_found' });
    logAction('admin_item_update', { user: req.user, ip: req.ip, route: req.originalUrl, payload: { id } });
    res.json(updated);
  } catch (e) {
    res.status(500).json({ error: 'failed_to_update_admin_item' });
  }
});

app.delete('/api/admin/items/:id', requireAuth, rateLimit('admin_items_delete', 60), (req, res) => {
  try {
    const id = String(req.params.id);
    const ok = adminStore.deleteItem(id);
    logAction('admin_item_delete', { user: req.user, ip: req.ip, route: req.originalUrl, payload: { id } });
    if (!ok) return res.status(404).json({ error: 'not_found' });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: 'failed_to_delete_admin_item' });
  }
});

// Triage endpoints: tags and snooze
app.get('/api/triage/:jobId', (req, res) => {
  try {
    const info = store.getTriage(String(req.params.jobId));
    res.json(info);
  } catch (e) {
    res.status(500).json({ error: 'failed_to_get_triage' });
  }
});

app.post('/api/triage/:jobId/tag', requireAuth, rateLimit('triage_tag', 60), (req, res) => {
  try {
    const jobId = String(req.params.jobId);
    const { tags } = req.body || {};
    const info = store.setJobTags(jobId, tags);
    logAction('triage_tag_add', { user: req.user, ip: req.ip, route: req.originalUrl, payload: { jobId, tags } });
    res.json(info);
  } catch (e) {
    res.status(500).json({ error: 'failed_to_set_tags' });
  }
});

app.delete('/api/triage/:jobId/tag/:tag', requireAuth, rateLimit('triage_tag', 60), (req, res) => {
  try {
    const jobId = String(req.params.jobId);
    const tag = String(req.params.tag);
    const info = store.removeJobTag(jobId, tag);
    logAction('triage_tag_remove', { user: req.user, ip: req.ip, route: req.originalUrl, payload: { jobId, tag } });
    res.json(info);
  } catch (e) {
    res.status(500).json({ error: 'failed_to_remove_tag' });
  }
});

app.post('/api/triage/:jobId/snooze', requireAuth, rateLimit('triage_snooze', 60), (req, res) => {
  try {
    const jobId = String(req.params.jobId);
    const { until } = req.body || {};
    const info = store.setJobSnooze(jobId, until);
    logAction('triage_snooze', { user: req.user, ip: req.ip, route: req.originalUrl, payload: { jobId, until } });
    res.json(info);
  } catch (e) {
    res.status(500).json({ error: 'failed_to_snooze' });
  }
});

// Analytics endpoints
const { computeFunnel, computeRoi } = require('./analytics');
app.get('/api/analytics/funnel', (req, res) => {
  try {
    const out = computeFunnel();
    res.json(out);
  } catch (e) {
    res.status(500).json({ error: 'failed_to_compute_funnel' });
  }
});
app.get('/api/analytics/roi', (req, res) => {
  try {
    const out = computeRoi();
    res.json(out);
  } catch (e) {
    res.status(500).json({ error: 'failed_to_compute_roi' });
  }
});

// Slack notify endpoint
app.post('/api/slack/notify', requireAuth, rateLimit('slack_notify', 20), async (req, res) => {
  try {
    const { text, webhook } = req.body || {};
    const hook = webhook || process.env.SLACK_WEBHOOK_URL || config.slackWebhook;
    if (!hook) return res.status(400).json({ error: 'missing_webhook' });
    const out = await sendSlack({ webhook: hook, text });
    logAction('slack_notify', { user: req.user, ip: req.ip, route: req.originalUrl, payload: { text } });
    res.json(out);
  } catch (e) {
    res.status(500).json({ error: 'failed_to_notify_slack' });
  }
});

// Scheduler: refresh every 30 minutes
cron.schedule('*/30 * * * *', async () => {
  try {
    const n = await refreshAll({});
    logger.info({ refreshed: n }, 'Jobs refreshed');
  } catch (e) {
    logger.error(e, 'Refresh failed');
  }
});

// Saved searches digest
cron.schedule(config.digestCron, async () => {
  try {
    const out = await runDigest();
    logger.info({ out }, 'Digest sent');
  } catch (e) {
    logger.error(e, 'Digest failed');
  }
});

// Follow-up reminder scheduler: check every 2 minutes
cron.schedule('*/2 * * * *', async () => {
  try {
    const due = store.popDueFollowups(new Date().toISOString());
    for (const d of due) {
      const appItem = d.app;
      const ics = buildICS({ title: `Follow-up: ${appItem.jobTitle}`, description: `Follow up with ${appItem.company}`, start: d.time, organizerEmail: (getProfile().email), attendeeEmail: appItem.applicant && appItem.applicant.email });
      await sendApplyEmail({ to: getProfile().email || (appItem.applicant && appItem.applicant.email), subject: `Scheduled Follow-up: ${appItem.jobTitle} @ ${appItem.company}`, text: 'Calendar invite attached.', attachments: [{ filename: 'followup.ics', content: ics }] });
      logger.info({ index: d.index, time: d.time }, 'Follow-up ICS sent');
    }
  } catch (e) {
    logger.error(e, 'Follow-up scheduler failed');
  }
});

const port = config.port;
app.listen(port, () => {
  store.ensureDataFiles();
  logger.info(`JobCageAI backend listening on http://localhost:${port}/`);
  logger.info('Static preview available at /');
});
