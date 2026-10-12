// Build identifier injected by vite.config.ts (`define`). Used to version the
// service-worker cache so every deploy invalidates the previous one; a stale
// worker that never updates is the most common PWA support ticket.
declare const __BUILD_ID__: string | undefined;

export const BUILD_ID: string =
  typeof __BUILD_ID__ === "string" && __BUILD_ID__.length > 0 ? __BUILD_ID__ : "dev";
