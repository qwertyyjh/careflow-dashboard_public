// Site-specific device address is not a credential. Tailscale + server-side
// account authorization still control access; browser detection is only UX.
export const defaultJetsonOrigin='https://yahboom.taile55d12.ts.net';
export function automaticJetsonAddress(saved){
  // All platforms use the same default after website login. This is only a
  // connection attempt: Tailscale identity is still checked on the Jetson.
  return saved||defaultJetsonOrigin;
}
