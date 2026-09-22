// Presentation only: never change identifiers, persisted records or API payloads.
export function displayText(value) {
  if (typeof value !== 'string' || value.includes('@')) return value;
  return value.replace(/\bSAMPLE 영상/g, '시연 영상').replace(/\s*\((?:SAMPLE|MOCKUP)\)\s*/gi, ' ')
    .replace(/\bSAMPLE\s*\/\s*MOCKUP\b/gi, '')
    .replace(/\b(?:SAMPLE|MOCKUP)(?=[\s_-]|$)[ _-]*/gi, '')
    .replace(/ {2,}/g, ' ').trim();
}
