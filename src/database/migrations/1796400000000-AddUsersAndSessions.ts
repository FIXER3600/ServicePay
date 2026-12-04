import type { MigrationInterface, QueryRunner } from "typeorm";
export class AddUsersAndSessions1796400000000 implements MigrationInterface {
  name = "AddUsersAndSessions1796400000000";
  async up(q: QueryRunner) {
    await q.query(`CREATE TABLE users (id uuid PRIMARY KEY, name varchar(120) NOT NULL, email varchar(254) NOT NULL UNIQUE, "passwordHash" varchar(200) NOT NULL, "createdAt" timestamptz NOT NULL DEFAULT now())`);
    await q.query(`CREATE TABLE auth_sessions ("tokenHash" varchar(64) PRIMARY KEY, "userId" uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE, "expiresAt" timestamptz NOT NULL)`);
    await q.query(`CREATE INDEX "IDX_sessions_expiry" ON auth_sessions ("expiresAt")`);
    await q.query(`ALTER TABLE payments ADD COLUMN "ownerId" uuid REFERENCES users(id)`);
    await q.query(`CREATE INDEX "IDX_payments_owner" ON payments ("ownerId", "createdAt")`);
  }
  async down(q: QueryRunner) {
    await q.query(`ALTER TABLE payments DROP COLUMN "ownerId"`);
    await q.query(`DROP TABLE auth_sessions`);
    await q.query(`DROP TABLE users`);
  }
}
