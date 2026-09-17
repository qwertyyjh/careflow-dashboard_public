import express from 'express';
import {tenantDatabase} from './tenant-db.js';
import {permissionColumns,visiblePermission,saveSignupPermission,setSignupPermission,removeSignupPermission} from './signup-permissions.js';

const usernameValid=name=>typeof name==='string'&&/^[A-Za-z0-9_]{4,20}$/.test(name);
const emailValid=email=>typeof email==='string'&&/^\S+@\S+\.\S+$/.test(email);

async function listAllUsers(auth) {
  const users=[];let pageToken;
  do {
    const page=await auth.listUsers(1000,pageToken);
    users.push(...page.users);pageToken=page.pageToken;
  } while(pageToken&&users.length<5000);
  return users;
}

async function usernameAvailable(auth,username,exceptUid) {
  const normalized=username.trim().toLowerCase();
  const users=await listAllUsers(auth);
  return !users.some(user=>user.uid!==exceptUid&&
    String(user.customClaims?.careflowUsername||'').trim().toLowerCase()===normalized);
}

function profile(user,isAdmin,adminUsername) {
  const claims=user.customClaims||{};
  return {
    id:user.uid,display_name:user.displayName||'',
    username:isAdmin?adminUsername:String(claims.careflowUsername||''),
    hospital_domain_id:claims.careflowHospitalId??null,
    hospital_name:claims.careflowHospitalName??null,
    role:isAdmin?'admin':'member',
  };
}

export function createStaffAccountsRouter({auth,requireIdentity,requireAdminIdentity,
  isApprovedAdmin,pool,adminEmail,adminUsername}) {
  const router=express.Router();

  router.post('/auth/claim-username',requireIdentity,async(req,res)=>{
    if(!usernameValid(req.body?.username))return res.status(400).json({error:'아이디를 확인해 주세요.'});
    try {
      const user=req.identityUser;const admin=await isApprovedAdmin(user);
      const permission=admin?null:(await tenantDatabase(pool,{isAdmin:true,uid:user.uid}).query('SELECT signup_allowed AS active FROM public.staff WHERE lower(email)=$1',[String(user.email||'').trim().toLowerCase()])).rows[0];
      if(!admin&&!(permission?permission.active===true:user.customClaims?.careflowSignupAllowed===true)) {
        return res.status(403).json({error:'관리자의 가입 허용이 필요합니다.'});
      }
      if(admin&&req.body.username.toLowerCase()!==adminUsername) {
        return res.status(403).json({error:'전체 관리자 아이디는 변경할 수 없습니다.'});
      }
      if(!await usernameAvailable(auth,req.body.username,user.uid))return res.status(409).json({error:'이미 사용 중인 아이디입니다.'});
      await auth.setCustomUserClaims(user.uid,{...(user.customClaims||{}),careflowUsername:req.body.username});
      res.status(201).json({ok:true});
    } catch {res.status(503).json({error:'아이디를 등록하지 못했습니다.'});}
  });

  router.get('/account/profile',requireIdentity,async(req,res)=>{
    try{const user=await auth.getUser(req.identity.uid);const admin=await isApprovedAdmin(user);const db=tenantDatabase(pool,{isAdmin:admin,uid:user.uid});const member=(await db.query('SELECT hospital_domain_id,hospital_name,role,active FROM public.staff WHERE auth_subject=$1',[user.uid])).rows[0];res.json({ok:true,profile:{...profile(user,admin,adminUsername),hospital_domain_id:member?.hospital_domain_id??null,hospital_name:member?.hospital_name??null,staff_role:member?.role??null}});}
    catch{res.status(503).json({error:'계정 정보를 읽지 못했습니다.'});}
  });

  router.patch('/account/profile',requireIdentity,async(req,res)=>{
    const {username,displayName}=req.body||{};
    if(!usernameValid(username)||typeof displayName!=='string'||!displayName.trim()||displayName.length>100||Object.keys(req.body).some(key=>!['username','displayName'].includes(key)))return res.status(400).json({error:'이름과 아이디를 확인해 주세요.'});
    try {
      const user=await auth.getUser(req.identity.uid);const admin=await isApprovedAdmin(user);
      if(admin&&username.toLowerCase()!==adminUsername)return res.status(403).json({error:'전체 관리자 아이디는 변경할 수 없습니다.'});
      if(!await usernameAvailable(auth,username,user.uid))return res.status(409).json({error:'이미 사용 중인 아이디입니다.'});
      await auth.updateUser(user.uid,{displayName:displayName.trim()});
      await auth.setCustomUserClaims(user.uid,{...(user.customClaims||{}),careflowUsername:username});
      const updated=await auth.getUser(user.uid);
      res.json({ok:true,profile:profile(updated,admin,adminUsername)});
    } catch {res.status(503).json({error:'계정 정보를 저장하지 못했습니다.'});}
  });

  router.get('/admin/signup-allowlist',requireAdminIdentity,async(req,res)=>{
    try {
      const users=await listAllUsers(auth);
      const all=(await req.db.query(`SELECT ${permissionColumns},${visiblePermission} AS visible FROM public.staff WHERE email IS NOT NULL AND lower(email)<>$1 ORDER BY created_at DESC`,[adminEmail])).rows;
      const saved=all.filter(entry=>entry.visible);
      const emails=new Set(all.map(entry=>entry.email.toLowerCase()));
      res.json({entries:[...saved.map(entry=>({...entry,id:`staff:${entry.id}`})),...users.filter(user=>user.customClaims?.careflowSignupAllowed!==undefined&&!emails.has(String(user.email||'').toLowerCase())).map(user=>({
        id:user.uid,email:user.email||'',active:user.customClaims?.careflowSignupAllowed===true,
        created_at:user.metadata.creationTime,
      }))]});
    } catch {res.status(503).json({error:'로그인 허용 목록을 읽지 못했습니다.'});}
  });

  router.post('/admin/signup-allowlist',requireAdminIdentity,async(req,res)=>{
    const email=String(req.body?.email||'').trim().toLowerCase();
    if(!emailValid(email))return res.status(400).json({error:'이메일을 확인해 주세요.'});
    try {
      if(email===adminEmail)return res.status(403).json({error:'전체 관리자 계정은 별도로 보호됩니다.'});
      const entry=await saveSignupPermission(req.db,email);
      res.status(201).json({ok:true,entry:{...entry,id:`staff:${entry.id}`}});
    } catch {
      res.status(503).json({error:'가입 허용 이메일을 저장하지 못했습니다.'});
    }
  });

  router.patch('/admin/signup-allowlist/:id',requireAdminIdentity,async(req,res)=>{
    if(typeof req.body?.active!=='boolean'||Object.keys(req.body).some(key=>!['active'].includes(key)))return res.status(400).json({error:'허용 상태를 확인해 주세요.'});
    try {
      if(req.params.id.startsWith('staff:')) {
        const entry=await setSignupPermission(req.db,req.params.id.slice(6),req.body.active,adminEmail);
        if(!entry)return res.status(404).json({error:'허용 이메일을 찾지 못했습니다.'});
        return res.json({ok:true,entry:{...entry,id:`staff:${entry.id}`}});
      }
      const user=await auth.getUser(req.params.id);
      if(await isApprovedAdmin(user))return res.status(403).json({error:'전체 관리자 계정은 변경할 수 없습니다.'});
      await saveSignupPermission(req.db,String(user.email||'').trim().toLowerCase(),req.body.active);
      await auth.setCustomUserClaims(user.uid,{...(user.customClaims||{}),careflowSignupAllowed:req.body.active});
      res.json({ok:true,entry:{id:user.uid,email:user.email||'',active:req.body.active,created_at:user.metadata.creationTime}});
    } catch {res.status(503).json({error:'로그인 허용 상태를 바꾸지 못했습니다.'});}
  });

  router.delete('/admin/signup-allowlist/:id',requireAdminIdentity,async(req,res)=>{
    try {
      if(req.params.id.startsWith('staff:')) {
        const entry=(await req.db.query('SELECT email FROM public.staff WHERE id=$1',[req.params.id.slice(6)])).rows[0];
        if(!entry)return res.status(404).json({error:'허용 이메일을 찾지 못했습니다.'});
        if(entry.email===adminEmail)return res.status(403).json({error:'전체 관리자 계정은 변경할 수 없습니다.'});
        // Clear legacy permission first so deletion cannot revive an older approval.
        let target;
        try {target=await auth.getUserByEmail(entry.email);}catch(error){if(error?.code!=='auth/user-not-found')throw error;}
        if(target){const claims={...(target.customClaims||{})};delete claims.careflowSignupAllowed;await auth.setCustomUserClaims(target.uid,claims);}
        await removeSignupPermission(req.db,req.params.id.slice(6));
        return res.json({ok:true});
      }
      const user=await auth.getUser(req.params.id);
      if(await isApprovedAdmin(user))return res.status(403).json({error:'전체 관리자 계정은 변경할 수 없습니다.'});
      const claims={...(user.customClaims||{})};delete claims.careflowSignupAllowed;
      await auth.setCustomUserClaims(user.uid,claims);
      const stored=(await req.db.query('SELECT id FROM public.staff WHERE lower(email)=$1',[String(user.email||'').trim().toLowerCase()])).rows[0];
      if(stored)await removeSignupPermission(req.db,stored.id);
      res.json({ok:true});
    } catch {res.status(503).json({error:'로그인 허용을 해제하지 못했습니다.'});}
  });

  router.get('/admin/accounts',requireAdminIdentity,async(req,res)=>{
    try {
      const users=await listAllUsers(auth);const accounts=[];
      const members=new Map((await req.db.query('SELECT auth_subject,hospital_domain_id,hospital_name,role,active FROM public.staff WHERE auth_subject IS NOT NULL')).rows.map(s=>[s.auth_subject,s]));
      for(const user of users) {
        const claims=user.customClaims||{};const admin=await isApprovedAdmin(user);const member=members.get(user.uid);
        accounts.push({id:user.uid,email:user.email||'',
          username:admin?adminUsername:String(claims.careflowUsername||''),display_name:user.displayName||'',
          email_confirmed_at:user.emailVerified?(user.metadata.creationTime||'verified'):null,
          created_at:user.metadata.creationTime,last_sign_in_at:user.metadata.lastSignInTime||null,
          banned:user.disabled,banned_until:null,role:admin?'admin':'user',
          hospital_domain_id:member?.hospital_domain_id??null,hospital_name:member?.hospital_name??null,
          staff_role:member?.role??null,staff_active:member?.active===true});
      }
      res.json({ok:true,accounts});
    } catch {res.status(503).json({error:'계정 목록을 읽지 못했습니다.'});}
  });

  router.patch('/admin/accounts/:uid',requireAdminIdentity,async(req,res)=>{
    if(typeof req.body?.banned!=='boolean'||Object.keys(req.body).some(key=>key!=='banned'))return res.status(400).json({error:'정지 여부를 확인해 주세요.'});
    try {
      const target=await auth.getUser(req.params.uid);
      if(await isApprovedAdmin(target))return res.status(403).json({error:'전체 관리자는 정지할 수 없습니다.'});
      await auth.updateUser(target.uid,{disabled:req.body.banned});res.json({ok:true,message:req.body.banned?'계정을 정지했습니다.':'계정 정지를 해제했습니다.'});
    } catch {res.status(503).json({error:'계정 상태를 바꾸지 못했습니다.'});}
  });

  router.delete('/admin/accounts/:uid',requireAdminIdentity,async(req,res)=>{
    try {
      const target=await auth.getUser(req.params.uid);
      if(await isApprovedAdmin(target))return res.status(403).json({error:'전체 관리자는 삭제할 수 없습니다.'});
      await auth.deleteUser(target.uid);res.json({ok:true,message:'Firebase 로그인 계정을 삭제했습니다.'});
    } catch {res.status(503).json({error:'계정을 삭제하지 못했습니다.'});}
  });
  return router;
}
