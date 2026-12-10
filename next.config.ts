import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Local disposable stack hits the app via 127.0.0.1 while `next dev`
  // may advertise localhost — allow both so client chunks/HMR hydrate.
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "jjpuqygbteoqeutgvuab.supabase.co",
      },
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
      },
      {
        protocol: "https",
        hostname: "**.r2.dev",
      },
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
    ],
  },
};

export default nextConfig;
