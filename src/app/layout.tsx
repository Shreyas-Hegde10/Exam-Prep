import type { Metadata } from "next";
import { Suspense } from "react";
import "katex/dist/katex.min.css";
import "./globals.css";
import { AuthTopBar } from "@/components/AuthTopBar";

export const metadata: Metadata = {
  title: "Computer Architecture Mastery",
  description:
    "Distraction-free, mastery-based study workspace for Introduction to Computer Architecture.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-slate-50 text-slate-900 font-sans selection:bg-slate-900 selection:text-white">
        <Suspense fallback={null}>
          <AuthTopBar />
        </Suspense>
        {children}
      </body>
    </html>
  );
}
