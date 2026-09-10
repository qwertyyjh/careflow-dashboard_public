// The verified identity and the server-side staff record are the only sources
// of authority. Request parameters never select a normal account's hospital.
export function createHospitalAccess({pool, isApprovedAdmin}) {
  return async (req, res, next) => {
    const user = req.identityUser;
    if (!user?.emailVerified) return res.status(403).json({error:'이메일 인증이 필요합니다.'});
    if (!pool) return res.status(503).json({error:'DB 연결을 확인할 수 없습니다.'});
    try {
      if (await isApprovedAdmin(user)) {
        req.access = Object.freeze({isAdmin:true, hospitalId:null, staffId:null});
        return next();
      }
      const result = await pool.query(
        `SELECT s.id, s.hospital_domain_id FROM public.staff s
         WHERE s.auth_subject=$1 AND s.active=true
         AND nullif(btrim(s.hospital_domain_id),'') IS NOT NULL
         AND s.role IN ('의사','간호사','관리자','학생')`, [req.identity.uid]);
      if (result.rowCount !== 1 || !result.rows[0].hospital_domain_id) {
        return res.status(403).json({error:'관리자에게 소속 요양병원 지정을 요청해 주세요.'});
      }
      req.access = Object.freeze({isAdmin:false, hospitalId:result.rows[0].hospital_domain_id, staffId:result.rows[0].id});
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
