import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: false, // BURASI ÖNEMLİ: False yapıyoruz
  typescript: {
    ignoreBuildErrors: true, // Hızlı ilerlemek için build hatalarını yoksay
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
};

export default nextConfig;