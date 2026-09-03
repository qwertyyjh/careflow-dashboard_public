import { getApp, getApps, initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider, type User } from "firebase/auth";

// Identity Platform은 Firebase Web SDK를 통해 브라우저 인증을 제공합니다.
// 공개 클라이언트 설정만 사용하며 Web Client Secret은 절대 포함하지 않습니다.
const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "",
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? "",
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "",
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ?? "",
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ?? "",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID ?? "",
};

export const identityConfigured = Boolean(
  config.apiKey && config.authDomain && config.projectId && config.appId,
);

export const identityApp = identityConfigured
  ? getApps().length
    ? getApp()
    : initializeApp(config)
  : null;

export const identityAuth = identityApp ? getAuth(identityApp) : null;
export const googleProvider = new GoogleAuthProvider();
export type IdentityUser = User;
