import { randomBytes } from "node:crypto";

const DAY = 86_400_000;
const ADDRESS_WINDOW = 900_000;
const ADDRESS_LIMIT = 5;
const MAX_SESSIONS = 32;

export function createAuthStore(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS sessions (
      digest TEXT PRIMARY KEY, expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS login_failures (
      address TEXT, attempted_at INTEGER NOT NULL
    );
  `);

  const meta = db.prepare("SELECT value FROM meta WHERE key=?");
  const setMeta = db.prepare("INSERT OR REPLACE INTO meta(key,value) VALUES (?,?)");
  // Keep the address pseudonyms stable if the session signing key changes.
  if (!meta.get("address_salt")) setMeta.run("address_salt", randomBytes(32).toString("hex"));

  const expire = db.prepare("DELETE FROM sessions WHERE expires_at <= ?");
  const revoke = db.prepare("DELETE FROM sessions WHERE digest=?");
  const active = db.prepare("SELECT 1 FROM sessions WHERE digest=? AND expires_at > ?");
  const issue = db.prepare("INSERT INTO sessions(digest,expires_at) VALUES (?,?)");
  const trimSessions = db.prepare(`DELETE FROM sessions WHERE rowid IN
    (SELECT rowid FROM sessions ORDER BY rowid DESC LIMIT -1 OFFSET ?)`);

  const prune = db.prepare("DELETE FROM login_failures WHERE attempted_at <= ?");
  const daily = db.prepare(`SELECT attempted_at FROM login_failures
    ORDER BY attempted_at DESC LIMIT 1 OFFSET ?`);
  const recent = db.prepare(`SELECT attempted_at FROM login_failures
    WHERE address=? AND attempted_at > ? ORDER BY attempted_at DESC LIMIT 1 OFFSET ?`);
  const record = db.prepare("INSERT INTO login_failures(address,attempted_at) VALUES (?,?)");
  const discard = db.prepare("DELETE FROM login_failures WHERE rowid=?");
  const reset = db.prepare("UPDATE login_failures SET address=NULL WHERE address=? AND rowid < ?");

  return {
    addressSalt: meta.get("address_salt").value,
    initialize: db.transaction((binding, now) => {
      if (meta.get("session_binding")?.value !== binding) {
        db.exec("DELETE FROM sessions");
        setMeta.run("session_binding", binding);
      }
      expire.run(now);
      prune.run(now - DAY);
    }),
    isActive: (digest, now) => Boolean(active.get(digest, now)),
    revoke: (digest) => revoke.run(digest),
    createSession: db.transaction((digest, expiresAt, previous, now) => {
      expire.run(now);
      if (previous) revoke.run(previous);
      issue.run(digest, expiresAt);
      trimSessions.run(MAX_SESSIONS);
    }),
    // Reserve the attempt before async scrypt yields. Concurrent requests then
    // see the reservation, and an interrupted attempt counts as a failure.
    reserve: db.transaction((address, dailyLimit, now) => {
      prune.run(now - DAY);
      const global = daily.get(dailyLimit - 1);
      const local = recent.get(address, now - ADDRESS_WINDOW, ADDRESS_LIMIT - 1);
      const until = Math.max(
        global ? global.attempted_at + DAY : 0,
        local ? local.attempted_at + ADDRESS_WINDOW : 0,
      );
      if (until > now) return { waitMs: until - now };
      const { lastInsertRowid } = record.run(address, now);
      return { id: lastInsertRowid };
    }),
    success: db.transaction((address, id) => {
      discard.run(id);
      // Clear only the address window. Prior failures still count globally.
      reset.run(address, id);
    }),
  };
}
