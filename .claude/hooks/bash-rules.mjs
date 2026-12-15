const PROTECTED_BRANCHES = new Set(["main", "master"]);

const REASONS = {
  noVerify: "Skipping git hooks skips the kitchen's checks. Fix what the hook reports instead.",
  force: "Use --force-with-lease, and only on your own branch.",
  main: "Don't push to main. Open a PR from a branch; main only changes through reviewed, verified PRs.",
  hooksPath: "core.hooksPath points at .githooks; changing it disables the kitchen's checks.",
  discard: "This throws away work that may not be yours. Ask the operator first.",
};

const OPERATORS = ["&&", "||", ";", "|", "\n", "&"];

export function stripHeredocs(command) {
  const kept = [];
  let terminator = null;
  for (const line of command.split("\n")) {
    if (terminator !== null) {
      if (line.trim() === terminator) terminator = null;
      continue;
    }
    kept.push(line);
    const match = /<<-?\s*(['"]?)([A-Za-z_]\w*)\1/.exec(line);
    if (match) terminator = match[2];
  }
  return kept.join("\n");
}

export function segments(command) {
  const result = [[]];
  let token = "";
  let started = false;
  let quote = null;
  const text = stripHeredocs(command);
  const finishToken = () => {
    if (started) result.at(-1).push(token);
    token = "";
    started = false;
  };
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quote !== null) {
      if (ch === quote) quote = null;
      else if (ch === "\\" && quote === '"' && i + 1 < text.length) token += text[++i];
      else token += ch;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      started = true;
      continue;
    }
    if (ch === "\\" && i + 1 < text.length) {
      token += text[++i];
      started = true;
      continue;
    }
    const operator = OPERATORS.find((op) => text.startsWith(op, i));
    if (operator !== undefined) {
      finishToken();
      result.push([]);
      i += operator.length - 1;
      continue;
    }
    if (/\s/.test(ch)) {
      finishToken();
      continue;
    }
    token += ch;
    started = true;
  }
  finishToken();
  return result.filter((words) => words.length > 0);
}

function parseGit(words) {
  let i = 0;
  while (i < words.length && /^[A-Za-z_]\w*=/.test(words[i])) i += 1;
  if (words[i] !== "git") return null;
  i += 1;
  let dir = null;
  const config = [];
  while (i < words.length && words[i].startsWith("-")) {
    const option = words[i];
    if (option === "-C") dir = words[++i] ?? null;
    else if (option === "-c") config.push(words[++i] ?? "");
    else if (option.startsWith("--config-env")) config.push(option.includes("=") ? option.slice(option.indexOf("=") + 1) : (words[++i] ?? ""));
    else if (["--git-dir", "--work-tree", "--namespace"].includes(option)) i += 1;
    i += 1;
  }
  return { dir, config, subcommand: words[i] ?? null, args: words.slice(i + 1) };
}

function hasShortFlag(args, letter) {
  return args.some((arg) => /^-[A-Za-z]+$/.test(arg) && arg.includes(letter));
}

const PUSH_OPTIONS_WITH_VALUE = new Set(["--repo", "-o", "--push-option", "--receive-pack", "--exec"]);

function pushViolation(args, currentBranch) {
  if (args.includes("--no-verify")) return REASONS.noVerify;
  const positional = [];
  let force = false;
  let everything = false;
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (PUSH_OPTIONS_WITH_VALUE.has(arg)) {
      i += 1;
      continue;
    }
    if (arg === "--force" || (arg.startsWith("-") && !arg.startsWith("--") && hasShortFlag([arg], "f"))) force = true;
    else if (arg === "--all" || arg === "--mirror" || arg === "--branches") everything = true;
    else if (!arg.startsWith("-")) positional.push(arg);
  }
  const refspecs = positional.slice(1);
  if (force || refspecs.some((refspec) => refspec.startsWith("+"))) return REASONS.force;
  if (everything) return REASONS.main;
  const targets =
    refspecs.length === 0
      ? [currentBranch]
      : refspecs.map((refspec) => {
          const destination = refspec.includes(":") ? refspec.slice(refspec.indexOf(":") + 1) : refspec;
          return destination === "HEAD" ? currentBranch : destination;
        });
  return targets.some((target) => target !== null && PROTECTED_BRANCHES.has(target.replace(/^refs\/heads\//, ""))) ? REASONS.main : null;
}

function configViolation(args) {
  const keyIndex = args.findIndex((arg) => arg.toLowerCase() === "core.hookspath");
  if (keyIndex === -1) return null;
  const isWrite = args.slice(keyIndex + 1).some((arg) => !arg.startsWith("-")) || args.some((arg) => /^--(unset|unset-all|replace-all|add|edit)$/.test(arg) || arg === "set" || arg === "unset");
  return isWrite ? REASONS.hooksPath : null;
}

export function findViolation(command, currentBranchIn) {
  let cdTarget = null;
  for (const words of segments(command)) {
    if (words[0] === "cd") {
      cdTarget = words[1] ?? null;
      continue;
    }
    const git = parseGit(words);
    if (git === null) continue;
    if (git.config.some((entry) => /^core\.hookspath=/i.test(entry))) return REASONS.hooksPath;
    const { subcommand, args } = git;
    if (subcommand === "commit" && (args.includes("--no-verify") || hasShortFlag(args, "n"))) return REASONS.noVerify;
    if (subcommand === "push") {
      const reason = pushViolation(args, currentBranchIn(cdTarget, git.dir));
      if (reason) return reason;
    }
    if (subcommand === "config") {
      const reason = configViolation(args);
      if (reason) return reason;
    }
    if (subcommand === "reset" && args.includes("--hard")) return REASONS.discard;
    if (subcommand === "clean" && (args.includes("--force") || hasShortFlag(args, "f"))) return REASONS.discard;
  }
  return null;
}
