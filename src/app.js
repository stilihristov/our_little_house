import express from "express";
import path from "node:path";
import { registerAuth } from "./auth.js";
import { createSearch } from "./geocode.js";
import { guardApi, securityHeaders } from "./http.js";
import { parseItem, parsePatch, parsePin } from "./items.js";

export function createApp({ config, store, search = createSearch() }) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", config.trustProxy);
  app.use(securityHeaders.bind(null, config.secure));

  app.get("/healthz", (req, res) => {
    store.ping();
    res.type("text/plain").send("ok");
  });

  const api = express.Router();

  api.use(guardApi);
  // Only authenticated imports need the larger body allowance.
  const smallBody = express.json({ limit: "10kb", inflate: false });
  api.post("/unlock", smallBody);
  registerAuth(api, config, store.auth);
  api.post("/pins/import", express.json({ limit: "300kb", inflate: false }), (req, res) => {
    const pins = req.body?.pins;
    if (!Array.isArray(pins)) return res.status(400).json({ error: "Need a list of pins" });
    const batch = pins.slice(0, 200).map(parsePin).filter(Boolean);
    res.status(201).json({ items: store.importPins(batch) });
  });

  api.get("/state", (req, res) => res.json(store.state()));

  api.post("/items", smallBody, (req, res) => {
    const input = parseItem(req.body);
    if (!input) return res.status(400).json({ error: "Invalid room, text or position" });
    const item = store.add(input);
    if (!item) return res.status(409).json({ error: "The lists are full" });
    res.status(201).json(item);
  });

  api.patch("/items/:id", smallBody, (req, res) => {
    const patch = parsePatch(req.body);
    if (!patch) return res.status(400).json({ error: "Invalid fields" });
    const item = store.update(req.params.id, patch);
    if (!item) return res.status(404).json({ error: "Not found" });
    res.json(item);
  });

  api.delete("/items/:id", (req, res) => {
    store.remove(req.params.id);
    res.status(204).end();
  });

  api.get("/geocode", async (req, res) => {
    const query = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 150) : "";
    if (!query) return res.status(400).json({ error: "Need something to search for" });
    try {
      res.json(await search(query));
    } catch {
      res.status(502).json({ error: "Search unavailable" });
    }
  });

  api.use((req, res) => res.status(404).json({ error: "Not found" }));
  app.use("/api", api);

  app.use(
    express.static(path.resolve(import.meta.dirname, "../public"), {
      setHeaders(res, file) {
        const vendored = file.includes(`${path.sep}vendor${path.sep}`);
        res.setHeader("Cache-Control", vendored ? "public, max-age=604800" : "no-cache");
      },
    }),
  );
  app.use((req, res) => res.status(404).type("text/plain").send("Not found"));

  // Errors never include stack traces in responses.
  app.use((err, req, res, next) => {
    const status = Number(err.status || err.statusCode) || 500;
    if (status >= 500) console.error(err);
    if (res.headersSent) return next(err);
    res.status(status).json({ error: status >= 500 ? "Something went wrong" : "Bad request" });
  });

  return app;
}
