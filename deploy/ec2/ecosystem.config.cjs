// PM2 processes for Vane & Craft. Names are prefixed "vc-" so they never clash with other apps
// on the same server. Both listen on 127.0.0.1 only; Nginx is the only public entry point.
const ROOT = process.env.VC_ROOT || `${process.env.HOME}/vaneandcraft`;

module.exports = {
  apps: [
    {
      name: "vc-api",
      cwd: `${ROOT}/backend`,
      script: "src/server.js",
      node_args: "--env-file=.env",
      env: { NODE_ENV: "production", HOST: "127.0.0.1", PORT: "4100" },
      max_memory_restart: "400M",
      time: true,
    },
    {
      name: "vc-web",
      cwd: `${ROOT}/frontend`,
      script: "node_modules/next/dist/bin/next",
      args: "start -H 127.0.0.1 -p 3100",
      // Server-side catalog fetches read BACKEND_URL at run time (the /api proxy is fixed at build time),
      // so both must point at this store's API, never at another app's port.
      env: { NODE_ENV: "production", BACKEND_URL: "http://127.0.0.1:4100" },
      max_memory_restart: "600M",
      time: true,
    },
  ],
};
