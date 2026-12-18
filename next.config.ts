import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Production installs omit dev-only test tooling. Keep Next's app build typecheck scoped
  // to deployable code; the full tsconfig.json (including tests) remains checked by CI.
  typescript: {
    tsconfigPath: "tsconfig.build.json",
  },
  // Pin Turbopack/file-tracing to this app. Game module + public/assets live in-repo.
  turbopack: {
    root: path.join(__dirname),
    // ara3d builds its model worker from a dynamic URL that Turbopack cannot resolve.
    rules: {
      "**/node_modules/ara3d/dist/index.js": {
        loaders: [path.join(__dirname, "scripts", "ara3d-worker-url-loader.cjs")],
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
