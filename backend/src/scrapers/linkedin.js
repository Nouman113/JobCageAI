// NOTE: LinkedIn prohibits scraping; automation should use approved APIs or
// user-authorized flows. This module is a placeholder returning sample data.

async function fetchLinkedIn({ q = 'software engineer', location = 'remote' } = {}) {
  const now = new Date().toISOString();
  return [
    {
      id: `linkedin-1-${Date.now()}`,
      title: 'Senior Software Engineer',
      company: 'Wayne Enterprises',
      location: 'Remote',
      source: 'linkedin',
      url: 'https://www.linkedin.com/jobs/view/sample1',
      description: 'Distributed systems, Go/Node.js.',
      remote: true,
      publishedAt: now
    }
  ];
}

module.exports = { fetchLinkedIn };