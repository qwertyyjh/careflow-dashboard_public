// Local fixture only. No authentication library, credentials or endpoint.
export const reviewUser={uid:'offline-review-user',email:'review@example.invalid',displayName:'admin',emailVerified:true,providerData:[],getIdToken:async()=> 'offline-placeholder'};
export type IdentityUser=typeof reviewUser;
export const identityAuth={currentUser:reviewUser};
export const identityConfigured=true;
export const googleProvider=null;
const unavailable=async(..._args:any[])=>{throw new Error('검토본에서는 실제 계정·메일·비밀번호를 변경하지 않습니다.');};
export const createUserWithEmailAndPassword=unavailable,deleteUser=unavailable,sendEmailVerification=unavailable,sendPasswordResetEmail=unavailable,signInWithEmailAndPassword=unavailable,signInWithPopup=unavailable;
export const getRedirectResult=async(..._args:any[])=>null;
export const onAuthStateChanged=(_auth:any,fn:any)=>{fn(reviewUser);return ()=>{};};
export const signOut=async(..._args:any[])=>{};
export const updateProfile=async(_user:any,values:any)=>{Object.assign(reviewUser,values);};
