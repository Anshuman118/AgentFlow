import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  manifest: "/manifest.webmanifest",
  title: "AgentFlow | Review console",
  description: "Review MCP proposals, approve drafts and manage delivery.",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
