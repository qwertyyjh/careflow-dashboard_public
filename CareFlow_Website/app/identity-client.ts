import { getApp, getApps, initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider, type User } from "firebase/auth";

// Identity Platform은 Firebase Web SDK를 통해 브라우저 인증을 제공합니다.
// 공개 클라이언트 설정만 사용하며 Web Client Secret은 절대 포함하지 않습니다.
// Sites can inject runtime variables on the server after the browser bundle
// has already been built. These Firebase web values are intentionally public,
// so keep a project-scoped fallback for static client builds while allowing
// Sites environment variables to override them when available.
const publicFallback = {
  apiKey: "AIzaSyDe5N7Q7GvVYRJZwsnJkD8A8NRgQLo-Rcc",
  authDomain: "project-20214079-3e84-4fbb-b9e.firebaseapp.com",
  projectId: "project-20214079-3e84-4fbb-b9e",
  storageBucket: "project-20214079-3e84-4fbb-b9e.firebasestorage.app",
  messagingSenderId: "482750088123",
  appId: "1:482750088123:web:bc98b57d4b560c3681fa9e",
};

const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || publicFallback.apiKey,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || publicFallback.authDomain,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || publicFallback.projectId,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || publicFallback.storageBucket,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || publicFallback.messagingSenderId,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || publicFallback.appId,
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
// Always show the account chooser on shared Jetson/Chromium devices instead
// of silently reusing a stale Google session.
googleProvider.setCustomParameters({ prompt: "select_account" });
export type IdentityUser = User;
