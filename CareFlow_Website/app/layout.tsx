import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import "./menu-layout.css";
import FallWarning from './fall-demo/FallWarning';
import JetsonSessionProvider from './fall-demo/JetsonSession';

export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#f3f7f5",
};

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "CareFlow Dashboard 2 | 요양병원 돌봄 대시보드",
  description: "SAMPLE 데이터로 확인하는 CareFlow Dashboard 2 적응형 요양병원 보조 대시보드",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <JetsonSessionProvider>{children}<FallWarning /></JetsonSessionProvider>
      </body>
    </html>
  );
}
