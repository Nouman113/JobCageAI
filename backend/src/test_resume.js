const { buildResumePdf } = require('./resumeBuilder');
const path = require('path');
const fs = require('fs');
const config = require('./config');

const mockProfile = {
  name: 'Test User',
  email: 'test@example.com',
  phone: '555-0199',
  linkedin: 'linkedin.com/in/test',
  summary: 'A highly skilled test user.',
  skills: ['JavaScript', 'Node.js', 'Flutter'],
  experience: [
    {
      title: 'Senior Developer',
      company: 'Tech Corp',
      dates: '2020 - Present',
      description: 'Built amazing things.'
    },
    {
      title: 'Junior Developer',
      company: 'Startup Inc',
      dates: '2018 - 2020',
      description: 'Learned a lot.'
    }
  ],
  education: [
    {
      school: 'University of Code',
      degree: 'BS Computer Science',
      year: '2018'
    }
  ],
  projects: [
    {
      name: 'JobCageAI',
      description: 'An AI powered job search tool.',
      link: 'https://github.com/test/jobcage'
    }
  ]
};

async function run() {
  try {
    console.log('Building resume...');
    const result = await buildResumePdf({ 
      variantKey: 'test', 
      profileOverride: mockProfile 
    });
    console.log('Resume built:', result);
    
    if (fs.existsSync(result.path)) {
        console.log('File exists at:', result.path);
        const stats = fs.statSync(result.path);
        console.log('File size:', stats.size);
        if (stats.size > 1000) {
            console.log('SUCCESS: PDF generated with content.');
        } else {
            console.log('WARNING: PDF seems too small.');
        }
    } else {
        console.error('File not found!');
    }
  } catch (e) {
    console.error('Error:', e);
  }
}

run();
