import type { DatabaseSync } from "node:sqlite";

// SQLite cannot alter a CHECK constraint in place. Rebuild only the membership
// table, preserving its name for connection foreign keys and every existing row.
export function migrateRoles(db: DatabaseSync) {
  const readSchema = () =>
    String(
      db.prepare("SELECT sql FROM sqlite_master WHERE name='members'").get()
        ?.sql,
    );
  const hasInvitationRole = () =>
    db
      .prepare("PRAGMA table_info(invitations)")
      .all()
      .some((column) => column.name === "role");
  if (readSchema().includes("'viewer'") && hasInvitationRole()) return;

  db.exec("PRAGMA foreign_keys=OFF");
  try {
    db.exec("BEGIN IMMEDIATE");
    // Another process may have finished upgrading while we waited for the lock.
    const schema = readSchema();
    const hasRole = hasInvitationRole();
    if (!schema.includes("'viewer'")) {
      db.exec(`
        CREATE TABLE members_next (
          companyId TEXT REFERENCES companies(id),
          userId TEXT REFERENCES people(id),
          role TEXT NOT NULL CHECK(role IN ('owner','employee','viewer')),
          PRIMARY KEY(companyId,userId)
        );
        INSERT INTO members_next(companyId,userId,role)
          SELECT companyId,userId,role FROM members;
        DROP TABLE members;
        ALTER TABLE members_next RENAME TO members;
      `);
    }
    if (!hasRole) {
      db.exec(
        "ALTER TABLE invitations ADD COLUMN role TEXT NOT NULL DEFAULT 'employee' CHECK(role IN ('employee','viewer'))",
      );
    }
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
