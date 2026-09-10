import express from 'express';

const usernameValid = name => typeof name==='string' && /^[A-Za-z0-9_]{4,20}$/.test(name);
const emailValid = email => typeof email==='string' && /^\S+@\S+\.\S+$/.test(email);

// Accounts and pending signup approvals live in staff. Never infer global
// authority from profile JSON, a client role, or Firebase displayName.
export function createStaffAccountsRouter({pool,auth,requireIdentity,requireAdminIdentity,
  isApprovedAdmin,adminEmail,adminUsername}) {
  const router=express.Router();
  router.post('/auth/claim-username',requireIdentity,async(req,res)=>{
    if(!usernameValid(req.body?.username))return res.status(400).json({error:'아이디를 확인해 주세요.'});
    try {
      const result=await pool.query(`UPDATE public.staff SET auth_subject=$1,username=$2,updated_at=now()
        WHERE lower(email)=$3 AND signup_allowed=true
        AND (auth_subject IS NULL OR auth_subject=$1) RETURNING id`,
        [req.identity.uid,req.body.username,String(req.identity.email).trim().toLowerCase()]);
      if(!result.rowCount)return res.status(403).json({error:'관리자의 가입 허용이 필요합니다.'});
      res.status(201).json({ok:true});
    }catch(e){res.status(e.code==='23505'?409:503).json({error:'아이디를 등록하지 못했습니다.'});}
  });
  router.get('/account/profile',requireIdentity,async(req,res)=>{
    try {
      const result=await pool.query(`SELECT auth_subject AS id,display_name,username,
        hospital_domain_id,hospital_name FROM public.staff WHERE auth_subject=$1`,[req.identity.uid]);
      if(!result.rowCount)return res.status(403).json({error:'관리자에게 계정 연결을 요청해 주세요.'});
      res.json({ok:true,profile:{...result.rows[0],role:await isApprovedAdmin(req.identityUser)?'admin':'member'}});
    }catch{res.status(503).json({error:'계정 정보를 읽지 못했습니다.'});}
  });
  router.patch('/account/profile',requireIdentity,async(req,res)=>{
    const {username,displayName}=req.body||{};
    if(!usernameValid(username)||typeof displayName!=='string'||!displayName.trim()||displayName.length>100||Object.keys(req.body).some(k=>!['username','displayName'].includes(k)))return res.status(400).json({error:'이름과 아이디를 확인해 주세요.'});
    try{
      if(await isApprovedAdmin(req.identityUser) && username.toLowerCase()!==adminUsername)return res.status(403).json({error:'전체 관리자 아이디는 변경할 수 없습니다.'});
      const result=await pool.query(`UPDATE public.staff SET username=$2,display_name=$3,updated_at=now()
        WHERE auth_subject=$1 RETURNING auth_subject AS id,display_name,username`,[req.identity.uid,username,displayName.trim()]);
      if(!result.rowCount)return res.status(403).json({error:'연결된 계정이 없습니다.'});
      res.json({ok:true,profile:{...result.rows[0],role:await isApprovedAdmin(req.identityUser)?'admin':'member'}});
    }catch(e){res.status(e.code==='23505'?409:503).json({error:'계정 정보를 저장하지 못했습니다.'});}
  });
  router.get('/admin/signup-allowlist',requireAdminIdentity,async(_req,res)=>{
    try{const result=await pool.query(`SELECT id,email,signup_allowed AS active,created_at FROM public.staff
      WHERE email IS NOT NULL AND account_profile->>'allowlist_listed' IS DISTINCT FROM 'false' ORDER BY created_at DESC`);res.json({entries:result.rows});}
    catch{res.status(503).json({error:'가입 허용 목록을 읽지 못했습니다.'});}
  });
  router.post('/admin/signup-allowlist',requireAdminIdentity,async(req,res)=>{
    const email=String(req.body?.email||'').trim().toLowerCase();
    if(!emailValid(email))return res.status(400).json({error:'이메일을 확인해 주세요.'});
    try{const result=await pool.query(`INSERT INTO public.staff(display_name,email,role,signup_allowed)
      VALUES($1,$1,NULL,true) ON CONFLICT(lower(email)) DO UPDATE SET signup_allowed=true,
      account_profile=public.staff.account_profile || '{"allowlist_listed":true}'::jsonb
      RETURNING id,email,signup_allowed AS active,created_at`,[email]);res.status(201).json({ok:true,entry:result.rows[0]});}
    catch{res.status(503).json({error:'가입 허용을 저장하지 못했습니다.'});}
  });
  router.patch('/admin/signup-allowlist/:id',requireAdminIdentity,async(req,res)=>{
    const email=req.body?.email===undefined?null:String(req.body.email).trim().toLowerCase();
    const active=typeof req.body?.active==='boolean'?req.body.active:null;
    if((email!==null&&!emailValid(email))||(email===null&&active===null))return res.status(400).json({error:'변경할 값을 확인해 주세요.'});
    try{const result=await pool.query(`UPDATE public.staff SET email=COALESCE($2,email),
      signup_allowed=COALESCE($3,signup_allowed),updated_at=now()
      WHERE id=$1 AND lower(email)<>$4 AND (auth_subject IS NULL OR $2 IS NULL OR lower(email)=$2)
      RETURNING id,email,signup_allowed AS active,created_at`,[req.params.id,email,active,adminEmail]);
      if(!result.rowCount)return res.status(409).json({error:'가입된 계정의 이메일이나 관리자 계정은 여기서 바꿀 수 없습니다.'});res.json({ok:true,entry:result.rows[0]});}
    catch{res.status(503).json({error:'가입 허용 변경을 저장하지 못했습니다.'});}
  });
  router.delete('/admin/signup-allowlist/:id',requireAdminIdentity,async(req,res)=>{
    try{const result=await pool.query(`UPDATE public.staff SET signup_allowed=false,
      account_profile=account_profile || '{"allowlist_listed":false}'::jsonb
      WHERE id=$1 AND lower(email)<>$2 RETURNING id`,[req.params.id,adminEmail]);
      if(!result.rowCount)return res.status(403).json({error:'이 항목은 해제할 수 없습니다.'});res.json({ok:true});}
    catch{res.status(503).json({error:'가입 허용을 해제하지 못했습니다.'});}
  });
  router.get('/admin/accounts',requireAdminIdentity,async(_req,res)=>{
    try{
      const users=[];let pageToken;
      do{const page=await auth.listUsers(1000,pageToken);users.push(...page.users);pageToken=page.pageToken;}while(pageToken&&users.length<5000);
      const result=await pool.query('SELECT auth_subject,username,hospital_domain_id,hospital_name,role,active FROM public.staff WHERE auth_subject=ANY($1::text[])',[users.map(u=>u.uid)]);
      const byUid=new Map(result.rows.map(s=>[s.auth_subject,s]));
      res.json({ok:true,accounts:users.map(u=>{const s=byUid.get(u.uid);return {
        id:u.uid,email:u.email||'',username:s?.username||'',display_name:u.displayName||'',
        email_confirmed_at:u.emailVerified?(u.metadata.creationTime||'verified'):null,
        created_at:u.metadata.creationTime,last_sign_in_at:u.metadata.lastSignInTime||null,
        banned:u.disabled,banned_until:null,
        role:u.emailVerified&&!u.disabled&&u.email?.toLowerCase()===adminEmail&&s?.username?.toLowerCase()===adminUsername?'admin':'user',
        hospital_domain_id:s?.hospital_domain_id??null,hospital_name:s?.hospital_name??null,staff_role:s?.role??null,staff_active:s?.active??false,
      };})});
    }catch{res.status(503).json({error:'계정 목록을 읽지 못했습니다.'});}
  });
  router.patch('/admin/accounts/:uid',requireAdminIdentity,async(req,res)=>{
    if(typeof req.body?.banned!=='boolean')return res.status(400).json({error:'정지 여부를 확인해 주세요.'});
    try{const target=await auth.getUser(req.params.uid);if(await isApprovedAdmin(target))return res.status(403).json({error:'전체 관리자는 정지할 수 없습니다.'});
      await auth.updateUser(target.uid,{disabled:req.body.banned});res.json({ok:true,message:req.body.banned?'계정을 정지했습니다.':'계정 정지를 해제했습니다.'});}
    catch{res.status(503).json({error:'계정 상태를 바꾸지 못했습니다.'});}
  });
  router.delete('/admin/accounts/:uid',requireAdminIdentity,async(req,res)=>{
    try{const target=await auth.getUser(req.params.uid);if(await isApprovedAdmin(target))return res.status(403).json({error:'전체 관리자는 삭제할 수 없습니다.'});
      // Revoke business access first; keep staff IDs referenced by old events.
      await pool.query('UPDATE public.staff SET active=false,signup_allowed=false WHERE auth_subject=$1',[target.uid]);
      await auth.deleteUser(target.uid);
      await pool.query('UPDATE public.staff SET auth_subject=NULL,username=NULL WHERE auth_subject=$1',[target.uid]);
      res.json({ok:true,message:'로그인 계정을 삭제했습니다. 기존 사건의 담당자 기록은 보존됩니다.'});}
    catch{res.status(503).json({error:'계정 삭제를 완료하지 못했습니다. 관리자 확인이 필요합니다.'});}
  });
  return router;
}
