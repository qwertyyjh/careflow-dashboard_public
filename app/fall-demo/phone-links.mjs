const pairPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export function phoneLink(origin, mode = 'send', id = '') {
  const url = new URL('/', origin);
  url.searchParams.set('camera', mode === 'receive' ? 'receive' : 'send');
  if (mode === 'receive' && pairPattern.test(id)) url.hash = `pair=${id}`;
  return url.href;
}
// Accept a same-site receiver URL or an opaque pairing ID, never a remote stream URL.
export function parsePhonePair(value, origin) {
  const input = value.trim();
  if (pairPattern.test(input)) return input.toLowerCase();
  try {
    const url = new URL(input);
    if (url.origin !== new URL(origin).origin || url.pathname !== '/' || url.searchParams.get('camera') !== 'receive') return '';
    const id = new URLSearchParams(url.hash.slice(1)).get('pair') || '';
    return pairPattern.test(id) ? id.toLowerCase() : '';
  } catch { return ''; }
}
