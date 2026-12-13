import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AgentOps Chaos Lab — Sentry Agent Tracing Challenge",
  description:
    "Interactive multi-agent chaos lab exposing 4 silent HTTP 200 OK AI failures caught with Sentry Agent Tracing, MCP Server Monitoring, Memory Spans, and Decision Evaluations.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen antialiased selection:bg-[#7c6df0]/40">
        {children}
      </body>
    </html>
  );
}
