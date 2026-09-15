// Reuse the existing three-table schema. Approval does not grant hospital access.
export const permissionColumns='id,email,signup_allowed AS active,created_at';
export const visiblePermission="(signup_allowed OR account_profile->>'signupAllowlistVisible'='true' OR (account_profile->'allowlist' IS NOT NULL AND account_profile->'allowlist'<>'null'::jsonb))";

export async function saveSignupPermission(db,email,active=true){
  return (await db.query(`INSERT INTO public.staff(name,email,role,active,signup_allowed,account_profile)
    VALUES('가입 대기',$1,NULL,false,$2,'{"signupAllowlistVisible":true}'::jsonb)
    ON CONFLICT (lower(email)) DO UPDATE SET signup_allowed=EXCLUDED.signup_allowed,
      account_profile=staff.account_profile||'{"signupAllowlistVisible":true}'::jsonb,updated_at=now()
    RETURNING ${permissionColumns}`,[email,active])).rows[0];
}

export async function setSignupPermission(db,id,active,adminEmail){
  return (await db.query(`UPDATE public.staff SET signup_allowed=$1,
    account_profile=account_profile||'{"signupAllowlistVisible":true}'::jsonb,updated_at=now()
    WHERE id=$2 AND lower(email)<>$3 RETURNING ${permissionColumns}`,[active,id,adminEmail])).rows[0];
}

export async function removeSignupPermission(db,id){
  // Preserve real account details, hospital assignments and referenced staff rows.
  await db.query(`UPDATE public.staff SET signup_allowed=false,
    account_profile=(account_profile-'allowlist')||'{"signupAllowlistVisible":false}'::jsonb,updated_at=now()
    WHERE id=$1`,[id]);
}
