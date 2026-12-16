import type { Metadata } from "next";
import { Fraunces, Great_Vibes, Inter } from "next/font/google";

import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
});

const fraunces = Fraunces({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-fraunces",
});

// Album covers only (decision 94): the event name in script, as on a printed
// invitation.
const greatVibes = Great_Vibes({
  subsets: ["latin"],
  weight: "400",
  display: "swap",
  variable: "--font-great-vibes",
});

export const metadata: Metadata = {
  title: "WedHub",
  description:
    "A private space for the family to plan the wedding together: events, tasks, guests and photos.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${fraunces.variable} ${greatVibes.variable}`}
    >
      <body className="bg-bg font-sans text-body text-text antialiased">
        {children}
      </body>
    </html>
  );
}
