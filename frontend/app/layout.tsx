  // frontend/app/layout.tsx
import "./globals.css";
import "@rainbow-me/rainbowkit/styles.css";
import { Providers } from "./providers"; // DÜZELTME: Yan yana oldukları için ./
import { Inter } from "next/font/google";

const inter = Inter({ subsets: ["latin"] });

export const metadata = {
  title: "Encrypted Research Notebook",
  description: "End-to-End Encrypted Lab Notebook",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className={inter.className}>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
  