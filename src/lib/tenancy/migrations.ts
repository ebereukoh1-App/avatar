import type { DatabaseSync } from "node:sqlite";

// Preserve table names, rows and connection references while upgrading CHECKs.
export function migrateRoles(db: DatabaseSync) {
  const schema = (name: string) =>
    String(
      db.prepare("SELECT sql FROM sqlite_master WHERE name=?").get(name)?.sql ??
        "",
    );
  const hasColumn = (table: "invitations" | "audit", column: string) =>
    db
      .prepare(`PRAGMA table_info(${table})`)
      .all()
      .some((c) => c.name === column);
  if (
    schema("members").includes("'admin'") &&
    schema("invitations").includes("'admin'") &&
    hasColumn("invitations", "invitedBy") &&
    (!schema("audit") || hasColumn("audit", "details"))
  )
    return;

  db.exec("PRAGMA foreign_keys=OFF");
  try {
    db.exec("BEGIN IMMEDIATE");
    // Another process may have finished upgrading while we waited for the lock.
    if (!schema("members").includes("'admin'")) {
      db.exec(`
        CREATE TABLE members_next (
          companyId TEXT REFERENCES companies(id),
          userId TEXT REFERENCES people(id),
          role TEXT NOT NULL CHECK(role IN ('owner','admin','employee','viewer')),
          PRIMARY KEY(companyId,userId)
        );
        INSERT INTO members_next(companyId,userId,role)
          SELECT companyId,userId,role FROM members;
        DROP TABLE members;
        ALTER TABLE members_next RENAME TO members;
      `);
    }
    if (
      !schema("invitations").includes("'admin'") ||
      !hasColumn("invitations", "invitedBy")
    ) {
      const role = hasColumn("invitations", "role") ? "role" : "'employee'";
      const inviter = hasColumn("invitations", "invitedBy")
        ? "invitedBy"
        : "NULL";
      db.exec(`
        CREATE TABLE invitations_next (
          id TEXT PRIMARY KEY, companyId TEXT REFERENCES companies(id),
          email TEXT NOT NULL, tokenHash TEXT UNIQUE NOT NULL,
          expiresAt INTEGER NOT NULL, usedAt INTEGER,
          role TEXT NOT NULL DEFAULT 'employee' CHECK(role IN ('admin','employee','viewer')),
          invitedBy TEXT
        );
        INSERT INTO invitations_next
          SELECT id,companyId,email,tokenHash,expiresAt,usedAt,${role},${inviter} FROM invitations;
        DROP TABLE invitations;
        ALTER TABLE invitations_next RENAME TO invitations;
      `);
    }
    if (schema("audit") && !hasColumn("audit", "details"))
      db.exec("ALTER TABLE audit ADD COLUMN details TEXT");
    if (db.prepare("PRAGMA foreign_key_check").all().length)
      throw new Error("Role migration failed its foreign-key check.");
    db.exec("COMMIT");
  } catch (error) {
    if (db.isTransaction) db.exec("ROLLBACK");
    throw error;
  } finally {
    db.exec("PRAGMA foreign_keys=ON");
  }
}
