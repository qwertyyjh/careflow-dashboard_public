// Identity is separate from business access: signup reserves a name before
// email verification, but must never grant access to patient or profile data.
export function createIdentityGuards({auth, pool, isFallbackAdmin, isApprovedAdmin}) {
  const requireIdentity = async (req, res, next) => {
    const header = req.get('authorization') || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (!token) return res.status(401).json({ok:false, error:'Authentication required'});
    try {
      const identity = await auth.verifyIdToken(token, true);
      const user = await auth.getUser(identity.uid);
      if (user.disabled) return res.status(401).json({ok:false, error:'Account is disabled'});
      req.identity = {...identity, email:user.email || ''};
      req.identityUser = user;
      return next();
    } catch {
      return res.status(401).json({ok:false, error:'Invalid authentication token'});
    }
  };
  const requireBusinessIdentity = (req, res, next) => requireIdentity(req, res, async () => {
    const user = req.identityUser;
    if (!user.emailVerified) return res.status(403).json({ok:false, error:'Verified email required'});
    if (isFallbackAdmin(user)) return next();
    if (!pool) return res.status(503).json({ok:false, error:'Database configuration is missing'});
    try {
      if (isApprovedAdmin && await isApprovedAdmin(user)) return next();
      const allowed = await pool.query(
        'SELECT 1 FROM public.signup_allowlist WHERE lower(email) = $1 AND active = true LIMIT 1',
        [String(user.email || '').trim().toLowerCase()],
      );
      if (!allowed.rowCount) return res.status(403).json({ok:false, error:'Approved account required'});
      return next();
    } catch {
      return res.status(503).json({ok:false, error:'Account approval check unavailable'});
    }
  });
  return {requireIdentity, requireBusinessIdentity};
}
