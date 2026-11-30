import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Live trip | Live Trip Link",
  description: "A private live-trip view shared by the traveler.",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
