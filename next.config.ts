import type { NextConfig } from "next";
/** The invitation's own address: there, "/" is the Weihnachtsfeier and nothing else. */
const feierHost = [{ type: "host" as const, value: "e23-weihnachtsfeier.vercel.app" }];
/**
 * Built with ZWIRN=1, the app is the product alone: the tool's pages and
 * nothing else of this site. Read at build time; Vercel builds without it.
 */
const zwirn = process.env.ZWIRN === "1";
const zwirnOnly = [
  { source: "/", destination: "/zwirn" },
  {
    source: "/:path((?!treffen|g/|b/|v/|zwirn|api/treffen|api/login|api/logout|_next/|fonts/|icon\\.svg).+)",
    destination: "/zwirn/nicht-vorhanden",
  },
];
const config: NextConfig = {
  poweredByHeader: false,
  output: zwirn ? "standalone" : undefined,
  // Lets pages leave out what the product does not carry (the check-in station needs the rest of this site).
  env: { ZWIRN_PRODUCT: zwirn ? "1" : "" },
  // The essays in content/blog are read from disk when they are hung on the wall.
  outputFileTracingIncludes: {
    "/blog/*": ["./content/blog/**/*"],
    "/wand": ["./content/blog/**/*"],
    "/api/wand": ["./content/blog/**/*"],
  },
  async rewrites() {
    return {
      beforeFiles: [
        ...(zwirn ? zwirnOnly : []),
        { source: "/", has: feierHost, destination: "/weihnachtsfeier" },
        { source: "/en", has: feierHost, destination: "/weihnachtsfeier/en" },
      ],
      afterFiles: [],
      fallback: [],
    };
  },
  async redirects() {
    return [
      "/blog/:path*",
      "/projekte",
      "/zeitstrahl",
      "/wir",
      "/weihnachtsfeier/anmeldungen",
      "/weihnachtsfeier/anmeldungen/export.csv",
      "/weihnachtsfeier/kreis",
      "/ki-demo",
    ].map((source) => ({
      source,
      has: feierHost,
      destination: "/",
      permanent: false,
    }));
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "same-origin" },
          {
            key: "Content-Security-Policy",
            value: `default-src 'self'; script-src 'self' 'unsafe-inline' ${process.env.NODE_ENV === "development" ? "'unsafe-eval'" : ""}; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`,
          },
        ],
      },
      {
        // The demo console is framed by /ki-demo only, on this same address.
        source: "/api/ki-demo/backend/:path*",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          {
            key: "Content-Security-Policy",
            value:
              "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'",
          },
        ],
      },
    ];
  },
};
export default config;
