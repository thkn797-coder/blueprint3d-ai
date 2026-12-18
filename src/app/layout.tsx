import type { Metadata } from "next";
import "./globals.css";
import Navbar from "@/components/Navbar";

export const metadata: Metadata = {
  title: "Blueprint3D AI — Transform 2D Blueprints into Interactive 3D Spaces",
  description:
    "Hybrid computer vision + AI vision system that reconstructs 2D architectural floor plans into dimensionally honest, interactive 3D models.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen flex flex-col bg-[#f4f6f9] text-slate-900">
        <Navbar />
        <main className="flex-1 flex flex-col">{children}</main>
      </body>
    </html>
  );
}
