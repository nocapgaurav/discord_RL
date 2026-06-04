import type { Metadata } from "next";
import { readFileSync } from "fs";
import { join } from "path";
import { getDateOverrideScript } from '@/lib/dateOverride';
import { DensityProvider } from "@/components/DensityProvider";
import { SuppressNativeContextMenu } from "@/components/SuppressNativeContextMenu";
import "./globals.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Discord",
  description: "Discord — where you can belong to a school club, a gaming group, or a worldwide art community.",
};

const gradeScript = readFileSync(
  join(process.cwd(), "public", "grade.js"),
  "utf-8"
).replace(/<\/script>/gi, "<\\/script>");

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const dateScript = getDateOverrideScript();

  return (
    <html lang="en">
      <head>
        {dateScript ? (
          <script dangerouslySetInnerHTML={{ __html: dateScript }} />
        ) : null}
      </head>
      <body suppressHydrationWarning>
        <script dangerouslySetInnerHTML={{ __html: gradeScript }} />
        <DensityProvider />
        <SuppressNativeContextMenu />
        {children}
      </body>
    </html>
  );
}
