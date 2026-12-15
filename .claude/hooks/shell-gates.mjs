import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { segments } from "./bash-rules.mjs";
import { isGate, mentionsGate } from "./gates.mjs";

const WRITERS_ANY_ARG = new Set(["mv", "rm", "unlink", "touch", "truncate", "tee", "chmod", "patch", "dd"]);
const WRITERS_LAST_ARG = new Set(["cp", "install", "ln", "rsync"]);
const IN_PLACE_EDITORS = new Set(["sed", "gsed", "perl"]);
const INTERPRETERS = new Set(["python", "python3", "node", "ruby", "perl", "bash", "sh", "zsh", "deno", "bun"]);
const PACKAGE_MANAGERS = new Set(["npm", "pnpm", "yarn", "bun"]);
const DEPENDENCY_CHANGES = new Set(["install", "i", "add", "uninstall", "remove", "rm", "un", "update", "up", "upgrade"]);

function commandName(words) {
  let i = 0;
  while (i < words.length && (/^[A-Za-z_]\w*=/.test(words[i]) || ["sudo", "command", "env", "exec"].includes(words[i]))) i += 1;
  return { name: path.basename(words[i] ?? ""), args: words.slice(i + 1) };
}

function redirectTargets(words) {
  const targets = [];
  words.forEach((word, i) => {
    const match = /^(?:\d*|&)>>?(.*)$/.exec(word);
    if (!match) return;
    const target = match[1] || words[i + 1] || "";
    if (!target.startsWith("&")) targets.push(target);
  });
  return targets;
}

function targetsGate(operand, root) {
  if (path.isAbsolute(operand) && root !== undefined && !operand.startsWith(`${root}/`)) return false;
  return mentionsGate(operand);
}

export function writesGate(command, root) {
  const mentioned = mentionsGate(command);
  const isGateTarget = (operand) => targetsGate(operand, root);
  for (const words of segments(command)) {
    const { name, args } = commandName(words);
    if (PACKAGE_MANAGERS.has(name) && DEPENDENCY_CHANGES.has(args[0] ?? "")) {
      const packageArgs = args.slice(1).filter((arg) => !arg.startsWith("-"));
      if (args[0] !== "install" && args[0] !== "i") return true;
      if (packageArgs.length > 0) return true;
    }
    if (!mentioned) continue;
    if (redirectTargets(words).some(isGateTarget)) return true;
    const operands = args.filter((arg) => !arg.startsWith("-"));
    if (WRITERS_ANY_ARG.has(name) && operands.some(isGateTarget)) return true;
    if (WRITERS_LAST_ARG.has(name) && isGateTarget(operands.at(-1) ?? "")) return true;
    if (IN_PLACE_EDITORS.has(name) && args.some((arg) => /^-[A-Za-z]*i/.test(arg) || arg.startsWith("--in-place")) && operands.some(isGateTarget)) return true;
    const inlineScript = args.some((arg) => arg === "-" || arg === "-c" || arg === "-e" || arg.startsWith("<<"));
    if (INTERPRETERS.has(name) && inlineScript) return true;
  }
  return false;
}

function git(root, args) {
  const result = spawnSync("git", args, { cwd: root, encoding: "buffer", maxBuffer: 64 * 1024 * 1024 });
  return result.status === 0 ? result.stdout : null;
}

export function stateDir(root) {
  const gitDir = git(root, ["rev-parse", "--absolute-git-dir"])?.toString().trim();
  return gitDir ? path.join(gitDir, "kitchen") : null;
}

function gateFiles(root) {
  const listed = git(root, ["ls-files", "--cached", "--others", "--exclude-standard", "-z"])?.toString() ?? "";
  return listed.split("\0").filter((file) => file && isGate(file) && existsSync(path.join(root, file)));
}

const hash = (content) => createHash("sha256").update(content).digest("hex");

export function snapshot(root) {
  const files = {};
  for (const file of gateFiles(root)) files[file] = readFileSync(path.join(root, file)).toString("base64");
  return { head: git(root, ["rev-parse", "HEAD"])?.toString().trim() ?? null, files };
}

function readApproved(dir) {
  const file = path.join(dir, "approved-gates.json");
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
}

export function reconcile(root, before, asked, dir) {
  const head = git(root, ["rev-parse", "HEAD"])?.toString().trim() ?? null;
  if (head !== before.head) return { reverted: [] };
  const approved = readApproved(dir);
  const reverted = [];
  const files = new Set([...Object.keys(before.files), ...gateFiles(root)]);
  for (const file of files) {
    const absolute = path.join(root, file);
    const now = existsSync(absolute) ? readFileSync(absolute).toString("base64") : null;
    const was = before.files[file] ?? null;
    if (now === was) continue;
    if (asked) {
      if (now !== null) approved[file] = [...new Set([...(approved[file] ?? []), hash(now)])];
      continue;
    }
    if (now !== null && (approved[file] ?? []).includes(hash(now))) continue;
    if (now !== null && git(root, ["show", `HEAD:${file}`])?.toString("base64") === now) continue;
    if (was === null) rmSync(absolute, { force: true });
    else {
      mkdirSync(path.dirname(absolute), { recursive: true });
      writeFileSync(absolute, Buffer.from(was, "base64"));
    }
    reverted.push(file);
  }
  if (asked) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, "approved-gates.json"), JSON.stringify(approved));
  }
  return { reverted };
}
