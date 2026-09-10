import express from 'express';
import {randomUUID} from 'node:crypto';

const roles=new Set(['의사','간호사','관리자','학생']);
const validId=value=>typeof value==='string'&&/^[a-z0-9][a-z0-9_-]{0,49}$/.test(value);
const claimKeys=['careflowHospitalId','careflowHospitalName','careflowRole','careflowActive'];

async function listAllUsers(auth) {
  const users=[];let pageToken;
  do {
    const page=await auth.listUsers(1000,pageToken);
    users.push(...page.users);pageToken=page.pageToken;
  } while(pageToken&&users.length<5000);
  return users;
}

function hospitalsFromUsers(users) {
  const found=new Map();
  for(const user of users) {
    const claims=user.customClaims||{};
    if(validId(claims.careflowHospitalId)&&typeof claims.careflowHospitalName==='string'&&claims.careflowHospitalName.trim()) {
      found.set(claims.careflowHospitalId,{id:claims.careflowHospitalId,name:claims.careflowHospitalName.trim()});
    }
  }
  return [...found.values()].sort((a,b)=>a.name.localeCompare(b.name,'ko'));
}

function withoutHospitalClaims(claims={}) {
  return Object.fromEntries(Object.entries(claims).filter(([key])=>!claimKeys.includes(key)));
}

// Virtual hospitals are stored in Firebase Auth custom claims. No PostgreSQL
// read is needed for account assignment or for authorization decisions.
export function createHospitalAdminRouter({auth,requireAdminIdentity,isApprovedAdmin}) {
  const router=express.Router();router.use(requireAdminIdentity);

  router.get('/hospitals',async(_req,res)=>{
    try{res.json({hospitals:hospitalsFromUsers(await listAllUsers(auth))});}
    catch{res.status(503).json({error:'가상 요양병원 목록을 읽지 못했습니다.'});}
  });

  router.patch('/accounts/:uid/hospital',async(req,res)=>{
    const {hospitalId,role,newHospitalName}=req.body||{};
    const name=typeof newHospitalName==='string'?newHospitalName.trim():'';
    if(!/^[A-Za-z0-9_-]{1,128}$/.test(req.params.uid)||
       Object.keys(req.body||{}).some(key=>!['hospitalId','role','newHospitalName'].includes(key))||
       (name?(name.length>50||hospitalId!==undefined):!(hospitalId===null||validId(hospitalId)))||
       ((name||hospitalId!==null)&&!roles.has(role))) {
      return res.status(400).json({error:'가상 요양병원과 직무를 확인해 주세요.'});
    }
    try {
      const target=await auth.getUser(req.params.uid);
      if(await isApprovedAdmin(target))return res.status(403).json({error:'전체 관리자 소속은 변경할 수 없습니다.'});
      const base=withoutHospitalClaims(target.customClaims);
      if(hospitalId===null&&!name) {
        await auth.setCustomUserClaims(target.uid,base);
        return res.json({ok:true,message:'가상 병원 접근을 해제했습니다.'});
      }
      let id=hospitalId;let hospitalName=name;
      if(name) id=randomUUID();
      else {
        const hospital=hospitalsFromUsers(await listAllUsers(auth)).find(item=>item.id===id);
        if(!hospital)return res.status(400).json({error:'등록된 가상 요양병원을 선택해 주세요.'});
        hospitalName=hospital.name;
      }
      await auth.setCustomUserClaims(target.uid,{...base,careflowHospitalId:id,
        careflowHospitalName:hospitalName,careflowRole:role,careflowActive:true});
      return res.json({ok:true,message:'가상 요양병원 소속을 저장했습니다.'});
    } catch {
      return res.status(503).json({error:'가상 요양병원 소속을 저장하지 못했습니다.'});
    }
  });

  return router;
}
