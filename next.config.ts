import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Pin Turbopack/file-tracing to this app. Game module + public/assets live in-repo.
  turbopack: {
    root: path.join(__dirname),
    // ara3d's worker URL form is opaque to Turbopack and breaks `next build`; see the loader for details.
    rules: {
      "**/ara3d/dist/index.js": {
        loaders: [path.join(__dirname, "scripts", "turbopack", "ara3d-worker-loader.cjs")],
        as: "*.js",
      },
    },
  },
  // Ara 3D Gen ships ESM that Next must transpile for the JAPA Studio module.
  transpilePackages: ["ara3d"],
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
