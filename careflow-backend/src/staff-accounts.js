import express from 'express';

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
  isApprovedAdmin,adminEmail,adminUsername}) {
  const router=express.Router();

  router.post('/auth/claim-username',requireIdentity,async(req,res)=>{
    if(!usernameValid(req.body?.username))return res.status(400).json({error:'아이디를 확인해 주세요.'});
    try {
      const user=req.identityUser;const admin=await isApprovedAdmin(user);
      if(!admin&&user.customClaims?.careflowSignupAllowed!==true) {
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
    try{const user=await auth.getUser(req.identity.uid);res.json({ok:true,profile:profile(user,await isApprovedAdmin(user),adminUsername)});}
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

  router.get('/admin/signup-allowlist',requireAdminIdentity,async(_req,res)=>{
    try {
      const users=await listAllUsers(auth);
      res.json({entries:users.filter(user=>user.customClaims?.careflowSignupAllowed!==undefined).map(user=>({
        id:user.uid,email:user.email||'',active:user.customClaims?.careflowSignupAllowed===true,
        created_at:user.metadata.creationTime,
      }))});
    } catch {res.status(503).json({error:'로그인 허용 목록을 읽지 못했습니다.'});}
  });

  router.post('/admin/signup-allowlist',requireAdminIdentity,async(req,res)=>{
    const email=String(req.body?.email||'').trim().toLowerCase();
    if(!emailValid(email))return res.status(400).json({error:'이메일을 확인해 주세요.'});
    try {
      const user=await auth.getUserByEmail(email);
      if(await isApprovedAdmin(user))return res.status(403).json({error:'전체 관리자 계정은 별도로 보호됩니다.'});
      await auth.setCustomUserClaims(user.uid,{...(user.customClaims||{}),careflowSignupAllowed:true});
      res.status(201).json({ok:true,entry:{id:user.uid,email,active:true,created_at:user.metadata.creationTime}});
    } catch(error) {
      const status=error?.code==='auth/user-not-found'?404:503;
      res.status(status).json({error:status===404?'Firebase에 먼저 만들어진 계정만 허용할 수 있습니다.':'로그인 허용을 저장하지 못했습니다.'});
    }
  });

  router.patch('/admin/signup-allowlist/:id',requireAdminIdentity,async(req,res)=>{
    if(typeof req.body?.active!=='boolean'||Object.keys(req.body).some(key=>!['active'].includes(key)))return res.status(400).json({error:'허용 상태를 확인해 주세요.'});
    try {
      const user=await auth.getUser(req.params.id);
      if(await isApprovedAdmin(user))return res.status(403).json({error:'전체 관리자 계정은 변경할 수 없습니다.'});
      await auth.setCustomUserClaims(user.uid,{...(user.customClaims||{}),careflowSignupAllowed:req.body.active});
      res.json({ok:true,entry:{id:user.uid,email:user.email||'',active:req.body.active,created_at:user.metadata.creationTime}});
    } catch {res.status(503).json({error:'로그인 허용 상태를 바꾸지 못했습니다.'});}
  });

  router.delete('/admin/signup-allowlist/:id',requireAdminIdentity,async(req,res)=>{
    try {
      const user=await auth.getUser(req.params.id);
      if(await isApprovedAdmin(user))return res.status(403).json({error:'전체 관리자 계정은 변경할 수 없습니다.'});
      const claims={...(user.customClaims||{})};delete claims.careflowSignupAllowed;
      await auth.setCustomUserClaims(user.uid,claims);res.json({ok:true});
    } catch {res.status(503).json({error:'로그인 허용을 해제하지 못했습니다.'});}
  });

  router.get('/admin/accounts',requireAdminIdentity,async(_req,res)=>{
    try {
      const users=await listAllUsers(auth);const accounts=[];
      for(const user of users) {
        const claims=user.customClaims||{};const admin=await isApprovedAdmin(user);
        accounts.push({id:user.uid,email:user.email||'',
          username:admin?adminUsername:String(claims.careflowUsername||''),display_name:user.displayName||'',
          email_confirmed_at:user.emailVerified?(user.metadata.creationTime||'verified'):null,
          created_at:user.metadata.creationTime,last_sign_in_at:user.metadata.lastSignInTime||null,
          banned:user.disabled,banned_until:null,role:admin?'admin':'user',
          hospital_domain_id:claims.careflowHospitalId??null,hospital_name:claims.careflowHospitalName??null,
          staff_role:claims.careflowRole??null,staff_active:claims.careflowActive===true});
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
