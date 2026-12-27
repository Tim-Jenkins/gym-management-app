import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { APPROVAL_LABEL, judge } from "./check-migrations.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const JOURNAL = "drizzle/meta/_journal.json";
const merged = { idx: 0, version: "7", when: 1798359695293, tag: "0000_initial", breakpoints: true };

function journal(...entries) {
  return JSON.stringify({ version: "7", dialect: "postgresql", entries }, null, 2);
}

function addMigration(sql, { tag = "0001_next", when = merged.when + 1000 } = {}) {
  return [
    { status: "A", path: `drizzle/${tag}.sql`, after: sql },
    { status: "A", path: `drizzle/meta/${tag.slice(0, 4)}_snapshot.json`, after: "{}" },
    { status: "M", path: JOURNAL, before: journal(merged), after: journal(merged, { idx: 1, version: "7", when, tag, breakpoints: true }) },
  ];
}

function run(changes, labels = []) {
  const { ok, lines } = judge({ changes, labels });
  return { ok, output: lines.join("\n") };
}

describe("check-migrations: destructive statements", () => {
  const kinds = [
    ["drop a table", 'DROP TABLE "waitlist";', "drop"],
    ["drop a column", 'ALTER TABLE "members" DROP COLUMN "email";', "drop"],
    ["drop a column among other actions", 'ALTER TABLE "members" ADD COLUMN "phone" text, DROP COLUMN "email";', "drop"],
    ["rename a column", 'ALTER TABLE "members" RENAME COLUMN "email" TO "email_address";', "rename"],
    ["rename a table", 'ALTER TABLE "members" RENAME TO "customers";', "rename"],
    ["change a column's type", 'ALTER TABLE "class_packs" ALTER COLUMN "credits" SET DATA TYPE bigint;', "type change"],
    ["change a column's type, short form", "alter table class_packs alter credits type bigint using credits::bigint;", "type change"],
    ["delete rows", "DELETE FROM \"bookings\" WHERE \"status\" = 'cancelled';", "delete data"],
    ["truncate a table", 'TRUNCATE "waitlist";', "delete data"],
    ["add a NOT NULL column without a default", 'ALTER TABLE "members" ADD COLUMN "phone" text NOT NULL;', "new NOT NULL"],
    ["make an existing column NOT NULL", 'ALTER TABLE "members" ALTER COLUMN "membership_plan" SET NOT NULL;', "new NOT NULL"],
    ["rewrite rows", "UPDATE \"members\" SET \"email\" = lower(\"email\");", "rewrite data"],
    ["run anything it doesn't recognise", "DO $$ BEGIN PERFORM 1; END $$;", "unrecognised"],
  ];
  for (const [name, sql, kind] of kinds) {
    it(`fails a migration that would ${name}, naming the kind, the file and the line`, () => {
      const { ok, output } = run(addMigration(`CREATE TABLE "notes" ("id" uuid PRIMARY KEY NOT NULL);\n--> statement-breakpoint\n${sql}`));
      assert.equal(ok, false);
      assert.match(output, new RegExp(`drizzle/0001_next\\.sql line 3: ${kind}:`));
      assert.match(output, new RegExp(`'${APPROVAL_LABEL}' label`));
      assert.match(output, /expand then contract/);
    });
    it(`passes a migration that would ${name} once the operator adds the label`, () => {
      const { ok, output } = run(addMigration(sql), [APPROVAL_LABEL]);
      assert.equal(ok, true, output);
      assert.match(output, /approved with the 'destructive-migration' label/);
    });
  }

  it("ignores keywords inside strings, quoted names and comments", () => {
    const sql = `-- DROP TABLE "members";\n/* TRUNCATE "bookings"; */\nALTER TABLE "members" ADD COLUMN "drop" text DEFAULT 'drop table members; delete';`;
    assert.equal(run(addMigration(sql)).ok, true);
  });

  const evasions = [
    ["a backslash-escaped quote in an E'' string", String.raw`ALTER TABLE "members" ADD COLUMN "note" text DEFAULT E'it\'s', DROP COLUMN "email";`, "unrecognised"],
    ["an E'' string that is only an escaped quote", String.raw`ALTER TABLE "members" ADD COLUMN "note" text DEFAULT E'\'', DROP COLUMN "email";`, "unrecognised"],
    ["a $tag$ inside a name", "ALTER TABLE members ADD COLUMN x$y$ text;\nDROP TABLE members;\n-- $y$", "drop"],
    ["a $tag$ inside a name, one statement", "ALTER TABLE members ADD COLUMN x$y$ text, DROP COLUMN email; -- $y$", "drop"],
    ["a $tag$ after a non-ASCII letter in a name", 'ALTER TABLE "members" ADD COLUMN ü$y$ text;\n--> statement-breakpoint\nDROP TABLE "members";\n-- $y$', "drop"],
    ["a $tag$ after a non-ASCII letter in a name, one statement", "ALTER TABLE members ADD COLUMN xü$y$ text, DROP COLUMN email; -- $y$", "drop"],
    ["a NOT NULL column whose default is (NULL)", 'ALTER TABLE "members" ADD COLUMN "x" integer NOT NULL DEFAULT ( NULL );', "new NOT NULL"],
    ["a line comment ended by a bare carriage return", 'ALTER TABLE "members" ADD COLUMN "phone" text; -- add phone\rALTER TABLE "members" DROP COLUMN "email";', "drop"],
    ["a line comment ended by a bare carriage return, one statement", "ALTER TABLE members ADD COLUMN x text DEFAULT 'a' -- c\r, DROP COLUMN email;", "drop"],
    ["a quote inside a dollar quote whose tag is non-ASCII", "ALTER TABLE members ADD COLUMN x text DEFAULT $ü$ ' $ü$; DROP TABLE members; -- '", "drop"],
    ["an E'' string continued on the next line", "ALTER TABLE members ADD COLUMN x text DEFAULT E'a'\n'\\'', DROP COLUMN email, ADD COLUMN y text DEFAULT E'\\'';", "unrecognised"],
    ["an E'' string continued after a comment", "ALTER TABLE members ADD COLUMN x text DEFAULT E'a' -- c\n'\\'', DROP COLUMN email, ADD COLUMN y text DEFAULT E'\\'';", "unrecognised"],
    ["the words ADD VALUE in another ALTER TYPE action", "ALTER TYPE address ADD ATTRIBUTE add value CASCADE, DROP ATTRIBUTE street CASCADE;", "unrecognised"],
    ["a column named like a serial type", 'ALTER TABLE "members" ADD COLUMN serial2 text NOT NULL;', "new NOT NULL"],
    ["a NOT NULL column whose default is NULL", 'ALTER TABLE "members" ADD COLUMN "x" integer NOT NULL DEFAULT NULL;', "new NOT NULL"],
    ["a data-modifying WITH inside an INSERT", "INSERT INTO log (x) VALUES ((WITH d AS (DELETE FROM members RETURNING 1) SELECT 1));", "rewrite data"],
    ["a quote that never closes", "ALTER TABLE \"members\" ADD COLUMN \"x\" text DEFAULT 'oops; DROP TABLE \"members\";", "unrecognised"],
    ["a dollar-quoted body that never closes", 'ALTER TABLE "members" ADD COLUMN "x" text DEFAULT $a$ ; DROP TABLE "members";', "unrecognised"],
    ["a block comment that never closes", 'ALTER TABLE "members" ADD COLUMN "x" text /* ; DROP TABLE "members";', "unrecognised"],
  ];
  for (const [name, sql, kind] of evasions) {
    it(`still finds the destructive change behind ${name}`, () => {
      const { ok, output } = run(addMigration(sql));
      assert.equal(ok, false, output);
      assert.match(output, new RegExp(`: ${kind}:`));
    });
  }

  it("still reads a real serial column and a real default as filled", () => {
    const sql = 'ALTER TABLE "members" ADD COLUMN "n" bigserial NOT NULL;\nALTER TABLE "members" ADD COLUMN "y" text DEFAULT \'it\'\'s\' NOT NULL;';
    const { ok, output } = run(addMigration(sql));
    assert.equal(ok, true, output);
  });

  it("treats other labels as no approval", () => {
    assert.equal(run(addMigration('DROP TABLE "waitlist";'), ["gate-change"]).ok, false);
  });
});

describe("check-migrations: additive migrations", () => {
  it("passes a new table, a nullable column, a NOT NULL column with a default, an index, a foreign key, an enum value and a seed row", () => {
    const sql = [
      'CREATE TABLE "notes" ("id" uuid PRIMARY KEY NOT NULL, "body" text NOT NULL);',
      'ALTER TABLE "members" ADD COLUMN "phone" text;',
      'ALTER TABLE "members" ADD COLUMN "marketing_opt_in" boolean DEFAULT false NOT NULL;',
      'CREATE UNIQUE INDEX "members_email_idx" ON "members" USING btree ("email");',
      'ALTER TABLE "notes" ADD CONSTRAINT "notes_fk" FOREIGN KEY ("id") REFERENCES "public"."members"("id") ON DELETE no action ON UPDATE no action;',
      'ALTER TABLE "members" ALTER COLUMN "email" DROP NOT NULL;',
      "ALTER TYPE \"public\".\"status\" ADD VALUE IF NOT EXISTS 'paused' BEFORE 'ended';",
      "INSERT INTO \"notes\" (\"id\", \"body\") VALUES ('00000000-0000-0000-0000-000000000000', 'hello');",
    ].join("\n--> statement-breakpoint\n");
    const { ok, output } = run(addMigration(sql));
    assert.equal(ok, true, output);
    assert.match(output, /drizzle\/0001_next\.sql: additive \(8 statements\)/);
  });

  it("passes the repo's real initial migration as additive", () => {
    const sql = readFileSync(path.join(here, "..", "drizzle", "0000_initial.sql"), "utf8");
    const { ok, output } = run([
      { status: "A", path: "drizzle/0000_initial.sql", after: sql },
      { status: "A", path: JOURNAL, after: journal(merged) },
    ]);
    assert.equal(ok, true, output);
  });

  it("passes a PR that touches no migrations", () => {
    assert.deepEqual(run([]), { ok: true, output: "no new migrations" });
  });
});

describe("check-migrations: merged migrations are forward only", () => {
  const edits = [
    ["edits a merged migration's SQL", [{ status: "M", path: "drizzle/0000_initial.sql", before: "CREATE TABLE a (x int);", after: "CREATE TABLE a (x bigint);" }]],
    ["deletes a merged migration", [{ status: "D", path: "drizzle/0000_initial.sql", before: "CREATE TABLE a (x int);" }]],
    ["edits a merged migration's snapshot", [{ status: "M", path: "drizzle/meta/0000_snapshot.json", before: "{}", after: '{"id":"x"}' }]],
    ["edits a merged journal entry", [{ status: "M", path: JOURNAL, before: journal(merged), after: journal({ ...merged, when: merged.when + 1 }) }]],
    ["removes a merged journal entry", [{ status: "M", path: JOURNAL, before: journal(merged), after: journal() }]],
  ];
  for (const [name, changes] of edits) {
    it(`fails a PR that ${name}, even with the label`, () => {
      const { ok, output } = run(changes, [APPROVAL_LABEL]);
      assert.equal(ok, false);
      assert.match(output, /forward only/);
      assert.match(output, /label does not cover these/);
    });
  }

  it("fails a new journal entry that isn't newer than the merged ones, which the migrator would skip", () => {
    const { ok, output } = run(addMigration('CREATE TABLE "notes" ("id" uuid);', { when: merged.when - 1 }));
    assert.equal(ok, false);
    assert.match(output, /would skip it/);
  });

  it("fails a new migration that the journal doesn't list, which the migrator would never run", () => {
    const { ok, output } = run([{ status: "A", path: "drizzle/0001_next.sql", after: 'CREATE TABLE "notes" ("id" uuid);' }]);
    assert.equal(ok, false);
    assert.match(output, /would never run it/);
  });
});

const envWithoutGit = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")));

describe("check-migrations script", () => {
  const script = path.join(here, "check-migrations.mjs");

  function repo() {
    const dir = mkdtempSync(path.join(os.tmpdir(), "check-migrations-"));
    const git = (...args) => execFileSync("git", args, { cwd: dir, stdio: "pipe", env: envWithoutGit });
    const write = (file, text) => {
      mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
      writeFileSync(path.join(dir, file), text);
    };
    const commit = (message) => {
      git("add", "-A");
      git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", message);
    };
    git("init", "-q", "-b", "main");
    write("drizzle/0000_initial.sql", 'CREATE TABLE "members" ("id" uuid PRIMARY KEY NOT NULL, "email" text);');
    write("drizzle/meta/0000_snapshot.json", "{}");
    write(JOURNAL, journal(merged));
    commit("base");
    git("checkout", "-q", "-b", "pr");
    const check = (labels = "") => {
      try {
        return { status: 0, stdout: execFileSync("node", [script, "main", "HEAD"], { cwd: dir, encoding: "utf8", stdio: "pipe", env: { ...envWithoutGit, PR_LABELS: labels } }) };
      } catch (error) {
        return { status: error.status, stdout: error.stdout };
      }
    };
    return { dir, write, commit, check, remove: (file) => unlinkSync(path.join(dir, file)) };
  }

  function addToJournal(r, sql) {
    r.write("drizzle/0001_next.sql", sql);
    r.write("drizzle/meta/0001_snapshot.json", "{}");
    r.write(JOURNAL, journal(merged, { idx: 1, version: "7", when: merged.when + 1000, tag: "0001_next", breakpoints: true }));
    r.commit("migration");
  }

  it("fails a PR that adds a destructive migration until the label is on it", () => {
    const r = repo();
    try {
      addToJournal(r, 'ALTER TABLE "members" DROP COLUMN "email";');
      const unlabelled = r.check("gate-change");
      assert.equal(unlabelled.status, 1);
      assert.match(unlabelled.stdout, /check-migrations: drizzle\/0001_next\.sql line 1: drop:/);
      const labelled = r.check(`gate-change,${APPROVAL_LABEL}`);
      assert.equal(labelled.status, 0, labelled.stdout);
    } finally {
      rmSync(r.dir, { recursive: true, force: true });
    }
  });

  it("passes a PR that adds an additive migration", () => {
    const r = repo();
    try {
      addToJournal(r, 'ALTER TABLE "members" ADD COLUMN "phone" text;');
      const result = r.check();
      assert.equal(result.status, 0, result.stdout);
      assert.match(result.stdout, /every new migration is additive/);
    } finally {
      rmSync(r.dir, { recursive: true, force: true });
    }
  });

  it("fails a PR that edits or deletes a merged migration, with or without the label", () => {
    const r = repo();
    try {
      r.write("drizzle/0000_initial.sql", 'CREATE TABLE "members" ("id" uuid PRIMARY KEY NOT NULL);');
      r.commit("edit");
      assert.equal(r.check(APPROVAL_LABEL).status, 1);
      r.remove("drizzle/0000_initial.sql");
      r.commit("delete");
      const deleted = r.check(APPROVAL_LABEL);
      assert.equal(deleted.status, 1);
      assert.match(deleted.stdout, /drizzle\/0000_initial\.sql is deleted/);
    } finally {
      rmSync(r.dir, { recursive: true, force: true });
    }
  });
});
