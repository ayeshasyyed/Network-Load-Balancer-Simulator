import "./globals.css";

export const metadata = {
  title: "Network Load Balancer Simulator",
  description:
    "Real-time TCP Round Robin Load Balancer monitoring dashboard with health checks, failover, SQLite logs, and client request simulation.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-slate-950 text-slate-100 antialiased selection:bg-cyan-500/30">
        {children}
      </body>
    </html>
  );
}
