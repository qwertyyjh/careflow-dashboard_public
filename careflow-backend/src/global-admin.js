export function createGlobalAdminCheck({email,uid}) {
  return async user => {
    return Boolean(uid && user && !user.disabled && user.emailVerified &&
      user.uid === uid && String(user.email || '').trim().toLowerCase() === email);
  };
}
