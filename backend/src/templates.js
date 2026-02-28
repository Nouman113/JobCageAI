const { getProfile } = require('./profileStore');

function buildCoverLetter(job, applicant, profileOverride = null, variantKey = null) {
  const profile = profileOverride || getProfile();
  const skills = (profile.skills || []).join(', ');
  const roles = (profile.roles || []).join(', ');
  const greeting = `Hiring Team`;
  let variantIntro = '';
  if (variantKey && profile.resumeVariants && profile.resumeVariants[variantKey]) {
    variantIntro = profile.resumeVariants[variantKey].summary || '';
  }
  const lines = [
    `Dear ${greeting},`,
    ``,
    `I’m applying for the ${job.title} role at ${job.company}. My background in ${roles} and skills in ${skills} align well with your requirements.`,
    variantIntro ? `\n${variantIntro}` : (profile.summary ? `\n${profile.summary}` : ''),
    ``,
    `I’m excited about ${job.company} and believe I would be a strong fit.`,
    ``,
    `Thank you for your consideration,`,
    `${applicant.name}`,
    `${applicant.email}`,
    applicant.phone ? `${applicant.phone}` : ''
  ].filter(Boolean);
  return lines.join('\n');
}

module.exports = { buildCoverLetter };