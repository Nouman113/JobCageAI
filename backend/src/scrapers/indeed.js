// NOTE: Indeed heavily uses dynamic content and has Terms of Service
// that may restrict automated scraping. This module demonstrates a
// conservative approach and returns sample data. Replace with compliant
// integrations or authorized APIs in production.

async function fetchIndeed({ q = 'software engineer', location = 'remote' } = {}) {
  // Placeholder sample results; replace with compliant fetching.
  const now = new Date().toISOString();
  return [
    {
      id: `indeed-1-${Date.now()}`,
      title: 'Software Engineer (Remote)',
      company: 'Acme Corp',
      location: 'Remote',
      source: 'indeed',
      url: 'https://www.indeed.com/viewjob?jk=sample1',
      description: 'Build modern web apps; Node.js + React.',
      remote: true,
      publishedAt: now
    },
    {
      id: `indeed-2-${Date.now()}`,
      title: 'Backend Node.js Developer',
      company: 'Globex',
      location: 'Austin, TX',
      source: 'indeed',
      url: 'https://www.indeed.com/viewjob?jk=sample2',
      description: 'API development, microservices.',
      remote: false,
      publishedAt: now
    }
  ];
}

module.exports = { fetchIndeed };