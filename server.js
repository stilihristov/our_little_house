import { createApp } from "./src/app.js";
import { readConfig } from "./src/config.js";
import { openStore } from "./src/store.js";

let config;
try {
  config = readConfig(process.env);
} catch (error) {
  console.error("Cannot start Shmuland.", error.message, "See .env.example.");
  process.exit(1);
}
const store = openStore(config.dbPath);
const app = createApp({ config, store });
const server = app.listen(config.port, () =>
  console.log(`Shmuland is listening on port ${config.port}`),
);
server.requestTimeout = 30e3;

let closing = false;
function shutdown(signal) {
  if (closing) return;
  closing = true;
  console.log(`${signal} received, shutting down`);
  server.close(() => {
    store.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 8000).unref();
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
