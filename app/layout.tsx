import type { Metadata, Viewport } from "next";
import "./globals.css";
import RegisterSW from "./register-sw.tsx";

export const metadata: Metadata = {
  title: "Agent Workbench",
  description: "Personal task agent",
  appleWebApp: { capable: true, title: "Workbench", statusBarStyle: "default" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  themeColor: "#2f5d50",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        {/* use-credentials: the site sits behind Vercel Authentication, which needs cookies on the manifest request */}
        <link rel="manifest" href="/manifest.webmanifest" crossOrigin="use-credentials" />
      </head>
      <body>
        {children}
        <RegisterSW />
      </body>
    </html>
  );
}
