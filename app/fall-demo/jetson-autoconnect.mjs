// Site-specific device address is not a credential. Tailscale + server-side
// account authorization still control access; browser detection is only UX.
export const defaultJetsonOrigin='https://yahboom.taile55d12.ts.net';
export function automaticJetsonAddress(saved,userAgent,search){
  if(saved)return saved;
  const mode=new URLSearchParams(search).get('edge');
  return /Linux.*(?:aarch64|armv\d)/i.test(userAgent)||['capture','receive','direct'].includes(mode)?defaultJetsonOrigin:'';
}
