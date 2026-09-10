export function createGlobalAdminCheck({pool,email,username}) {
  return async user => {
    if (!pool || user.disabled || !user.emailVerified ||
        String(user.email || '').trim().toLowerCase() !== email) return false;
    const result=await pool.query(`SELECT username FROM public.staff
      WHERE auth_subject=$1 AND username_normalized=$2 AND lower(email)=$3`,
      [user.uid,username,email]);
    return result.rowCount===1 && String(result.rows[0].username).trim().toLowerCase()===username;
  };
}
