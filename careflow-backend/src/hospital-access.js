import {tenantDatabase} from './tenant-db.js';
const roles=new Set(['의사','간호사','간호조무사','관리자']);
const validHospitalId=value=>typeof value==='string'&&/^[a-z0-9][a-z0-9_-]{0,49}$/.test(value);

// Verified Firebase identity is mapped to the current PostgreSQL staff assignment.
// Client parameters and stale token claims never grant hospital access.
export function createHospitalAccess({auth, isApprovedAdmin, pool}) {
  return async (req, res, next) => {
    const user = req.identityUser;
    if (!user?.emailVerified) return res.status(403).json({error:'이메일 인증이 필요합니다.'});
    try {
      if (await isApprovedAdmin(user)) {
        req.access = Object.freeze({isAdmin:true, hospitalId:null, staffId:null});
        req.db=tenantDatabase(pool,{isAdmin:true,uid:user.uid});
        return next();
      }
      const identityDb=tenantDatabase(pool,{uid:user.uid});
      const result=await identityDb.query(`SELECT id,role,active,hospital_domain_id,hospital_name FROM public.staff WHERE auth_subject=$1`,[user.uid]);
      const member=result.rows[0];
      if(!member?.active || !validHospitalId(member.hospital_domain_id) || !roles.has(member.role))
        return res.status(403).json({error:'관리자에게 소속 요양병원 지정을 요청해 주세요.'});
      req.db=tenantDatabase(pool,{hospitalId:member.hospital_domain_id,uid:user.uid});
      req.access=Object.freeze({isAdmin:false,hospitalId:member.hospital_domain_id,hospitalName:member.hospital_name||member.hospital_domain_id,staffId:member.id,role:member.role});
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
