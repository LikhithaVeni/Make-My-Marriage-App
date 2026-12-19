import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The end-to-end tests run their own dev server beside `pnpm dev`; Next.js
  // locks its build folder, so they build into `.next-e2e` (decision 65).
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // ExcelJS is loaded with Node's own require, not bundled (decision 110):
  // its unzipper 0.12 has an optional require("@aws-sdk/client-s3"), only
  // for reading zips from S3, which the bundler can't resolve.
  serverExternalPackages: ["exceljs"],
};

export default nextConfig;
