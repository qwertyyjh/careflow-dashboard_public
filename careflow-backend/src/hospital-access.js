const roles=new Set(['의사','간호사','관리자','학생']);
const validHospitalId=value=>typeof value==='string'&&/^[a-z0-9][a-z0-9_-]{0,49}$/.test(value);

// Firebase Admin owns the virtual-hospital assignment. Request parameters and
// ID-token claims are never accepted as authority; getUser() is read on every
// request so an administrator's latest assignment takes effect immediately.
export function createHospitalAccess({auth, isApprovedAdmin}) {
  return async (req, res, next) => {
    const user = req.identityUser;
    if (!user?.emailVerified) return res.status(403).json({error:'이메일 인증이 필요합니다.'});
    try {
      if (await isApprovedAdmin(user)) {
        req.access = Object.freeze({isAdmin:true, hospitalId:null, staffId:null});
        return next();
      }
      const claims=user.customClaims||{};
      if (claims.careflowActive!==true || !validHospitalId(claims.careflowHospitalId) ||
          !roles.has(claims.careflowRole)) {
        return res.status(403).json({error:'관리자에게 소속 요양병원 지정을 요청해 주세요.'});
      }
      req.access = Object.freeze({isAdmin:false,hospitalId:claims.careflowHospitalId,staffId:user.uid});
      return next();
    } catch {
      return res.status(503).json({error:'요양병원 소속을 확인하지 못했습니다.'});
    }
  };
}

export function scopeValues(req) {
  if (!req.access || (!req.access.isAdmin && !req.access.hospitalId)) throw new Error('Hospital access required');
  return [req.access.isAdmin === true, req.access.hospitalId];
}
