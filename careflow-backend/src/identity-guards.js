// Identity is separate from business access: signup reserves a name before
// email verification, but must never grant access to patient or profile data.
import {createHospitalAccess} from './hospital-access.js';

export function createIdentityGuards({auth, isApprovedAdmin, pool}) {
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
    } catch {
      return res.status(401).json({ok:false, error:'Invalid authentication token'});
    }
    return next();
  };
  const hospitalAccess = createHospitalAccess({auth, isApprovedAdmin, pool});
  const requireBusinessIdentity = (req, res, next) =>
    requireIdentity(req, res, () => hospitalAccess(req, res, next));
  return {requireIdentity, requireBusinessIdentity};
}
