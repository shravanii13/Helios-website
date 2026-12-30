import type { NextConfig } from "next";

// Where uploads are PUT to and viewed from. The local adapter is same-origin.
const storageOrigins =
  process.env.STORAGE_DRIVER === "supabase" && process.env.SUPABASE_URL
    ? [new URL(process.env.SUPABASE_URL).origin]
    : process.env.STORAGE_DRIVER === "r2"
      ? ["https://*.r2.cloudflarestorage.com"]
      : [];

/**
 * No nonces: the prerendered page shells are built before there is a request, so
 * Next's inline scripts need 'unsafe-inline' (DECISIONS #84). Everything else is
 * limited to this site, Razorpay Checkout and the upload store.
 * 'wasm-unsafe-eval' is for the 3D model's mesh decoder.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://checkout.razorpay.com${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  ["img-src 'self' data: blob: https://*.razorpay.com", ...storageOrigins].join(" "),
  ["media-src 'self' blob:", ...storageOrigins].join(" "),
  "font-src 'self' data:",
  ["connect-src 'self' data: blob: https://api.razorpay.com https://lumberjack.razorpay.com", ...storageOrigins].join(" "),
  "frame-src 'self' https://api.razorpay.com https://checkout.razorpay.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

/** On Vercel the site finds its own address, unless SITE_URL is set by hand (e.g. a custom domain). */
const siteUrl = process.env.SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : undefined);

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // One switch for demo mode (DEMO_MODE), mirrored to the client bundle.
  env: {
    NEXT_PUBLIC_DEMO_MODE: process.env.DEMO_MODE ?? "true",
    ...(siteUrl ? { SITE_URL: siteUrl } : {}),
  },
  poweredByHeader: false,
  // The PDF route reads fonts and logos from disk; make sure Vercel bundles them.
  outputFileTracingIncludes: {
    "/api/spec-sheet/[variant]": ["./src/app/fonts/pdf/*.ttf", "./public/brand/pdf/*.png", "./public/photos/*.webp"],
    "/api/invoice/[token]": ["./src/app/fonts/pdf/*.ttf", "./public/brand/pdf/*.png"],
    "/api/razorpay/webhook": ["./src/app/fonts/pdf/*.ttf", "./public/brand/pdf/*.png"],
  },
  // The car pages have moved twice; query strings (shared builds) are kept.
  async redirects() {
    return [
      { source: "/gt26", destination: "/vehicles", permanent: true },
      { source: "/gt27", destination: "/vehicles", permanent: true },
      { source: "/gt27/:path*", destination: "/vehicles/:path*", permanent: true },
      { source: "/gt26/:path*", destination: "/vehicles/:path*", permanent: true },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(self \"https://api.razorpay.com\" \"https://checkout.razorpay.com\")" },
        ],
      },
      { source: "/admin/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] },
      { source: "/styleguide", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
