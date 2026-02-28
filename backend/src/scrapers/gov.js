const axios = require('axios');
const cheerio = require('cheerio');

// Example: Parse a generic public jobs page (replace with specific sites).
// This demonstrates static HTML parsing; many government portals offer RSS or APIs.
async function fetchGov({ q = 'engineer', location = '' } = {}) {
  try {
    // Placeholder target: replace with a real government jobs RSS/HTML page.
    // We will produce mocked jobs if the request fails.
    const url = 'https://www.example.gov/jobs';
    const res = await axios.get(url, { timeout: 5000 }).catch(() => null);
    const jobs = [];
    if (res && res.status === 200) {
      const $ = cheerio.load(res.data);
      $('article.job').each((_, el) => {
        const title = $(el).find('h2').text().trim();
        const company = $(el).find('.agency').text().trim() || 'Gov Agency';
        const loc = $(el).find('.location').text().trim() || 'Various';
        const link = $(el).find('a.apply').attr('href') || url;
        if (title) {
          jobs.push({
            id: `gov-${title}-${Date.now()}`,
            title,
            company,
            location: loc,
            source: 'gov',
            url: link,
            description: 'Government role',
            remote: false,
            publishedAt: new Date().toISOString()
          });
        }
      });
    }
    if (!jobs.length) {
      // Fallback mocked entries
      const now = new Date().toISOString();
      return [
        {
          id: `gov-1-${Date.now()}`,
          title: 'Junior Civil Engineer',
          company: 'City Public Works',
          location: 'Citywide',
          source: 'gov',
          url: 'https://www.gov.example/jobs/1',
          description: 'Public infrastructure projects.',
          remote: false,
          publishedAt: now
        }
      ];
    }
    return jobs;
  } catch (e) {
    const now = new Date().toISOString();
    return [
      {
        id: `gov-fallback-${Date.now()}`,
        title: 'Public Sector Software Engineer',
        company: 'State IT Department',
        location: 'Various',
        source: 'gov',
        url: 'https://www.gov.example/jobs/it',
        description: 'Build public digital services.',
        remote: true,
        publishedAt: now
      }
    ];
  }
}

module.exports = { fetchGov };