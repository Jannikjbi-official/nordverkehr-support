import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self' https://discord.com" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  // Schlankes Docker-Image: nur server.js + die wirklich benötigten Pakete (siehe Dockerfile)
  output: "standalone",
  poweredByHeader: false,
  images: {
    remotePatterns: [{ protocol: "https", hostname: "cdn.discordapp.com" }],
  },
  serverExternalPackages: ["sharp", "@discordjs/rest"],
  // Kleineres Image: Prisma bringt Engines für alle Datenbanken/Laufzeiten mit,
  // sharp Varianten für andere Systeme – gebraucht wird nur, was im Alpine-Container
  // (Linux, musl) läuft.
  outputFileTracingExcludes: {
    "*": [
      // Prisma läuft ohne Rust-Engine (engineType "client" + pg-Adapter):
      // gebraucht werden nur runtime/client.js und .prisma/client/query_compiler_bg.*
      "node_modules/@prisma/client/runtime/library.*",
      "node_modules/@prisma/client/runtime/binary.*",
      "node_modules/@prisma/client/runtime/edge*",
      "node_modules/@prisma/client/runtime/wasm*",
      "node_modules/@prisma/client/runtime/react-native*",
      "node_modules/@prisma/client/runtime/query_engine_bg.*",
      "node_modules/@prisma/client/runtime/query_compiler_bg.*",
      "node_modules/@prisma/client/runtime/*.wasm*",
      "node_modules/.prisma/client/libquery_engine*",
      "node_modules/.prisma/client/query_engine_bg.*",
      "node_modules/.prisma/client/edge*",
      "node_modules/.prisma/client/wasm*",
      "node_modules/@prisma/engines/**",
      "node_modules/prisma/**",
      // sharp: nur die Linux-musl-Variante (Alpine) wird gebraucht
      "node_modules/@img/sharp-libvips-linux-*/**",
      "node_modules/@img/sharp-linux-*/**",
      "node_modules/@img/sharp-wasm32/**",
      "node_modules/@img/sharp-darwin-*/**",
      "node_modules/@img/sharp-win32-*/**",
    ],
  },

  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async redirects() {
    return [
      { source: "/impressum", destination: `${process.env.NEXT_PUBLIC_MAIN_SITE_URL ?? "https://nordverkehr.xyz"}/impressum`, permanent: false },
      { source: "/ticket", destination: "/tickets/neu", permanent: false },
    ];
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
