function pad(n) { return n < 10 ? '0' + n : String(n); }

function formatDateTime(dt) {
  const y = dt.getUTCFullYear();
  const m = pad(dt.getUTCMonth() + 1);
  const d = pad(dt.getUTCDate());
  const hh = pad(dt.getUTCHours());
  const mm = pad(dt.getUTCMinutes());
  const ss = pad(dt.getUTCSeconds());
  return `${y}${m}${d}T${hh}${mm}${ss}Z`;
}

function buildICS({ title, description, start, durationMinutes = 30, organizerEmail, attendeeEmail }) {
  const dtStart = new Date(start);
  const dtEnd = new Date(dtStart.getTime() + durationMinutes * 60000);
  const uid = `${Date.now()}@jobcageai.local`;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//JobCageAI//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:REQUEST',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${formatDateTime(new Date())}`,
    `DTSTART:${formatDateTime(dtStart)}`,
    `DTEND:${formatDateTime(dtEnd)}`,
    `SUMMARY:${title}`,
    `DESCRIPTION:${(description || '').replace(/\n/g, '\\n')}`,
    organizerEmail ? `ORGANIZER;CN=JobCageAI:MAILTO:${organizerEmail}` : null,
    attendeeEmail ? `ATTENDEE;CN=Candidate;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE:MAILTO:${attendeeEmail}` : null,
    'END:VEVENT',
    'END:VCALENDAR'
  ].filter(Boolean);
  return lines.join('\r\n');
}

module.exports = { buildICS };