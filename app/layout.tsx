import type { Metadata, Viewport } from "next";
import "./globals.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#123d31",
};

export const metadata: Metadata = {
  title: "海南麻将听牌分析器｜有番牌效工具",
  description: "按海南有番麻将规则分析听牌、进张和最佳弃牌。",
  openGraph: {
    title: "海南麻将听牌分析器",
    description: "有番判定 · 听牌进张 · 最优弃牌",
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "海南麻将听牌分析器" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "海南麻将听牌分析器",
    description: "有番判定 · 听牌进张 · 最优弃牌",
    images: ["/og.png"],
  },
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
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
