export default {
  reactStrictMode: true,
  experimental: {
    // Proxied PUT uploads use up to 64 MiB per chunk (see lib/chunked-upload.ts).
    // Next defaults to 10MB and truncates the body, which breaks the backend stream.
    middlewareClientMaxBodySize: "128mb",
  },
  async headers() {
    return [
      {
        source: "/api/(.*)",
        headers: [
          {
            key: "Access-Control-Allow-Origin",
            value: "http://localhost:8080",
          },
          {
            key: "Access-Control-Allow-Methods",
            value: "GET, POST, PUT, DELETE, PATCH, OPTIONS",
          },
          {
            key: "Access-Control-Allow-Headers",
            value: "Content-Type, Authorization",
          },
        ],
      },
    ];
  },
};
