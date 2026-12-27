import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

export const APPROVAL_LABEL = "destructive-migration";
const JOURNAL = "drizzle/meta/_journal.json";
const MIGRATION = /^drizzle\/([^/]+)\.sql$/;
const SNAPSHOT = /^drizzle\/meta\/[^/]+_snapshot\.json$/;
const NAME_CHARACTER = /[\w$\u0080-\uFFFF]/;
const NAME = String.raw`(?:"[^"]*"|[\w$]+)(?:\.(?:"[^"]*"|[\w$]+))*`;

export function splitStatements(sql) {
  const statements = [];
  let text = "";
  let masked = "";
  let line = 1;
  let startLine = 0;
  let unreadable = false;
  let i = 0;
  const emit = (original, mask = original) => {
    if (startLine === 0 && original.trim() !== "") startLine = line + (original.match(/^\s*/)?.[0].split("\n").length ?? 1) - 1;
    text += original;
    masked += mask;
    line += original.split("\n").length - 1;
  };
  const finish = () => {
    if (text.trim() !== "") statements.push({ line: startLine, text: text.trim().replace(/\s+/g, " "), masked: masked.trim().replace(/\s+/g, " ").toUpperCase(), unreadable });
    unreadable = false;
    text = "";
    masked = "";
    startLine = 0;
  };
  while (i < sql.length) {
    const rest = sql.slice(i);
    if (rest.startsWith("--")) {
      const end = rest.search(/[\r\n]/);
      i += end === -1 ? rest.length : end;
      continue;
    }
    if (rest.startsWith("/*")) {
      let depth = 0;
      let j = 0;
      while (j < rest.length) {
        if (rest.startsWith("/*", j)) {
          depth += 1;
          j += 2;
        } else if (rest.startsWith("*/", j)) {
          depth -= 1;
          j += 2;
          if (depth === 0) break;
        } else j += 1;
      }
      if (depth !== 0) unreadable = true;
      const comment = rest.slice(0, j);
      line += comment.split("\n").length - 1;
      emit(" ");
      i += j;
      continue;
    }
    const dollar = NAME_CHARACTER.test(sql[i - 1] ?? "") ? null : /^\$([A-Za-z_\u0080-\uFFFF][\w\u0080-\uFFFF]*)?\$/.exec(rest);
    if (dollar) {
      const close = rest.indexOf(dollar[0], dollar[0].length);
      if (close === -1) unreadable = true;
      const quoted = close === -1 ? rest : rest.slice(0, close + dollar[0].length);
      emit(quoted, "$$" + "\n".repeat(quoted.split("\n").length - 1) + "$$");
      i += quoted.length;
      continue;
    }
    if (rest[0] === "'" || rest[0] === '"') {
      const quote = rest[0];
      const backslashEscapes = quote === "'" && /[eE]/.test(sql[i - 1] ?? "") && !NAME_CHARACTER.test(sql[i - 2] ?? "");
      if (backslashEscapes) unreadable = true;
      let j = 1;
      while (j < rest.length) {
        if (backslashEscapes && rest[j] === "\\") j += 2;
        else if (rest[j] === quote && rest[j + 1] === quote) j += 2;
        else if (rest[j] === quote) break;
        else j += 1;
      }
      if (j >= rest.length) unreadable = true;
      const quoted = rest.slice(0, j + 1);
      emit(quoted, quote + "\n".repeat(quoted.split("\n").length - 1) + quote);
      i += quoted.length;
      continue;
    }
    if (rest[0] === ";") {
      finish();
      i += 1;
      continue;
    }
    emit(rest[0]);
    i += 1;
  }
  finish();
  return statements;
}

function splitTopLevel(masked) {
  const parts = [];
  let depth = 0;
  let current = "";
  for (const char of masked) {
    if (char === "(") depth += 1;
    if (char === ")") depth -= 1;
    if (char === "," && depth === 0) {
      parts.push(current.trim());
      current = "";
    } else current += char;
  }
  parts.push(current.trim());
  return parts;
}

const ADDITIVE = { destructive: false };
const destructive = (kind, why) => ({ destructive: true, kind, why });

function classifyAlterTableAction(action) {
  if (/^DROP\b/.test(action)) return destructive("drop", "drops a column or constraint");
  if (/^ADD\s+(CONSTRAINT|PRIMARY\s+KEY|UNIQUE|CHECK|FOREIGN\s+KEY|EXCLUDE)\b/.test(action)) return ADDITIVE;
  if (/^ADD\b/.test(action)) {
    const notNull = /\bNOT\s+NULL\b|\bPRIMARY\s+KEY\b/.test(action);
    const serial = new RegExp(String.raw`^ADD\s+(?:COLUMN\s+(?:IF\s+NOT\s+EXISTS\s+)?|(?!COLUMN\b))${NAME}\s+(SMALL|BIG)?SERIAL[248]?\b`).test(action);
    const filled = serial || /\bDEFAULT\s+(?![(\s]*NULL\b)/.test(action) || /\bGENERATED\b/.test(action);
    return notNull && !filled ? destructive("new NOT NULL", "adds a NOT NULL column without a default, which fails on a table that has rows") : ADDITIVE;
  }
  const column = new RegExp(String.raw`^ALTER\s+(?:COLUMN\s+)?${NAME}\s+(.*)$`).exec(action);
  if (column) {
    const change = column[1];
    if (/^(SET\s+DATA\s+)?TYPE\b/.test(change)) return destructive("type change", "changes a column's type");
    if (/^SET\s+NOT\s+NULL\b/.test(change)) return destructive("new NOT NULL", "makes an existing column NOT NULL");
    if (/^DROP\s+NOT\s+NULL\b/.test(change) || /^SET\s+DEFAULT\b/.test(change)) return ADDITIVE;
    if (/^DROP\b/.test(change)) return destructive("drop", "drops a column's default, identity or expression");
  }
  return destructive("unrecognised", "is not a change this check recognises as additive");
}

export function classifyStatement(masked, { unreadable = false } = {}) {
  if (unreadable) return destructive("unrecognised", "has an E'' escape string, or a quote, comment or dollar-quoted body that never closes, so this check can't read it reliably");
  if (/^DELETE\b/.test(masked)) return destructive("delete data", "deletes rows");
  if (/^TRUNCATE\b/.test(masked)) return destructive("delete data", "deletes every row");
  if (/^UPDATE\b/.test(masked)) return destructive("rewrite data", "rewrites existing rows");
  if (/^DROP\b/.test(masked)) return destructive("drop", "drops a database object");
  if (/^(CREATE|INSERT)\b/.test(masked) && /\b(DELETE|UPDATE|TRUNCATE|MERGE)\b/.test(masked.replace(/\bON\s+(DELETE|UPDATE)\b/g, ""))) {
    return destructive("rewrite data", "contains a statement that deletes or rewrites rows");
  }
  if (/^ALTER\b/.test(masked) && /\bRENAME\b/.test(masked)) return destructive("rename", "renames a database object, which breaks the app version still running");
  if (/^CREATE\s+(UNIQUE\s+)?INDEX\b/.test(masked)) return ADDITIVE;
  if (/^CREATE\s+((UNLOGGED|TEMP|TEMPORARY)\s+)?(TABLE|SCHEMA|SEQUENCE|TYPE|VIEW|MATERIALIZED\s+VIEW|EXTENSION)\b/.test(masked)) return ADDITIVE;
  if (new RegExp(String.raw`^ALTER\s+TYPE\s+${NAME}\s+ADD\s+VALUE\s+(IF\s+NOT\s+EXISTS\s+)?''(\s+(BEFORE|AFTER)\s+'')?$`).test(masked)) return ADDITIVE;
  if (/^COMMENT\s+ON\b/.test(masked)) return ADDITIVE;
  if (/^INSERT\b/.test(masked)) return /\bON\s+CONFLICT\b.*\bDO\s+UPDATE\b/.test(masked) ? destructive("rewrite data", "rewrites existing rows on conflict") : ADDITIVE;
  const table = new RegExp(String.raw`^ALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?${NAME}\s*\*?\s+(.*)$`).exec(masked);
  if (table) {
    const findings = splitTopLevel(table[1]).map(classifyAlterTableAction);
    return findings.find((finding) => finding.destructive) ?? ADDITIVE;
  }
  return destructive("unrecognised", "is not a change this check recognises as additive");
}

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value !== null && typeof value === "object") {
    return `{${Object.keys(value)
      .toSorted()
      .map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function parseJournal(text, where, problems) {
  if (text === undefined) return { entries: [] };
  try {
    const journal = JSON.parse(text);
    if (!Array.isArray(journal?.entries)) throw new Error("no entries array");
    return journal;
  } catch (error) {
    problems.push(`${JOURNAL} ${where} is not a drizzle-kit journal (${error.message}): regenerate it with npm run db:generate`);
    return undefined;
  }
}

function checkJournal(change, addedTags, problems) {
  const before = parseJournal(change?.before, "on main", problems);
  const after = parseJournal(change?.after, "in this PR", problems);
  if (before === undefined || after === undefined) return;
  const { entries: oldEntries, ...oldRest } = before;
  const { entries: newEntries, ...newRest } = after;
  if (change !== undefined && change.before !== undefined && canonical(oldRest) !== canonical(newRest)) {
    problems.push(`${JOURNAL} changes fields other than its entries: migrations are forward only, so restore them and only append entries`);
  }
  oldEntries.forEach((entry, index) => {
    if (canonical(entry) !== canonical(newEntries[index])) {
      problems.push(`${JOURNAL} changes or removes the merged entry ${entry?.tag ?? index}: migrations are forward only, so restore it and add a new migration instead`);
    }
  });
  const latest = Math.max(0, ...oldEntries.map((entry) => Number(entry?.when) || 0));
  let previous = { idx: oldEntries.length - 1, when: latest };
  const journalTags = new Set();
  for (const entry of newEntries.slice(oldEntries.length)) {
    journalTags.add(entry?.tag);
    if (entry?.idx !== previous.idx + 1) problems.push(`${JOURNAL} entry ${entry?.tag} has idx ${entry?.idx}, expected ${previous.idx + 1}: regenerate the migration with npm run db:generate on top of main`);
    if (!(Number(entry?.when) > previous.when)) {
      problems.push(`${JOURNAL} entry ${entry?.tag} is not newer than the migrations before it, so Drizzle's migrator would skip it on a database that already ran them: regenerate the migration with npm run db:generate on top of main`);
    }
    if (!addedTags.has(entry?.tag)) problems.push(`${JOURNAL} entry ${entry?.tag} has no new drizzle/${entry?.tag}.sql in this PR`);
    previous = { idx: Number(entry?.idx), when: Number(entry?.when) };
  }
  for (const tag of addedTags) {
    if (!journalTags.has(tag)) problems.push(`drizzle/${tag}.sql has no new entry in ${JOURNAL}, so Drizzle's migrator would never run it: generate migrations with npm run db:generate`);
  }
}

export function judge({ changes, labels }) {
  const lines = [];
  const problems = [];
  const findings = [];
  const addedTags = new Set();
  let journal;
  for (const change of changes) {
    const migration = MIGRATION.exec(change.path);
    if (change.path === JOURNAL) journal = change;
    else if (migration && change.status === "A") addedTags.add(migration[1]);
    else if (change.status !== "A" && (migration || SNAPSHOT.test(change.path))) {
      problems.push(`${change.path} is ${change.status === "D" ? "deleted" : "edited"}, but it belongs to a merged migration: migrations are forward only, so restore it and add a new migration instead`);
    }
  }
  if (journal !== undefined || addedTags.size > 0) checkJournal(journal, addedTags, problems);
  for (const change of changes) {
    if (change.status !== "A" || !MIGRATION.test(change.path)) continue;
    const statements = splitStatements(change.after ?? "");
    const destructiveHere = statements.map((statement) => ({ statement, finding: classifyStatement(statement.masked, statement) })).filter(({ finding }) => finding.destructive);
    if (destructiveHere.length === 0) lines.push(`${change.path}: additive (${statements.length} statements)`);
    for (const { statement, finding } of destructiveHere) {
      findings.push(finding);
      const shown = statement.text.length > 160 ? `${statement.text.slice(0, 157)}...` : statement.text;
      lines.push(`${change.path} line ${statement.line}: ${finding.kind}: ${finding.why}: ${shown}`);
    }
  }
  lines.push(...problems);
  const approved = labels.includes(APPROVAL_LABEL);
  if (problems.length > 0) {
    lines.push(`${problems.length} problems with merged migrations or the journal; the '${APPROVAL_LABEL}' label does not cover these`);
    return { ok: false, lines };
  }
  if (findings.length === 0) {
    lines.push(addedTags.size === 0 ? "no new migrations" : "every new migration is additive");
    return { ok: true, lines };
  }
  if (approved) {
    lines.push(`${findings.length} destructive statements, approved with the '${APPROVAL_LABEL}' label`);
    return { ok: true, lines };
  }
  lines.push(
    `${findings.length} destructive statements. Ship a rename or removal as expand then contract in separate PRs, each additive or approved on its own (see the kitchen skill's Migrations section). A destructive migration that must ship needs the operator's '${APPROVAL_LABEL}' label. Operator: read the migration and its run-on-a-copy evidence, then add the label. Agents: don't add the label yourself.`,
  );
  return { ok: false, lines };
}

function git(...args) {
  return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 });
}

function main() {
  const [base, head = "HEAD"] = process.argv.slice(2);
  if (!base) {
    console.error("usage: node scripts/check-migrations.mjs <base-ref> [head-ref]   (labels in PR_LABELS, comma-separated)");
    process.exit(2);
  }
  const mergeBase = git("merge-base", base, head).trim();
  const changes = git("diff", "--name-status", "--no-renames", mergeBase, head, "--", "drizzle/")
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [status, path] = line.split("\t");
      const kind = status === "A" || status === "D" ? status : "M";
      return {
        status: kind,
        path,
        before: kind === "A" ? undefined : git("show", `${mergeBase}:${path}`),
        after: kind === "D" ? undefined : git("show", `${head}:${path}`),
      };
    });
  const labels = (process.env.PR_LABELS ?? "").split(",").map((label) => label.trim());
  const result = judge({ changes, labels });
  for (const line of result.lines) console.log(`check-migrations: ${line}`);
  process.exit(result.ok ? 0 : 1);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
