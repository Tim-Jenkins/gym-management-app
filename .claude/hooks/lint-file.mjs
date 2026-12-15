import { spawnSync } from "node:child_process";
import path from "node:path";
import { projectDir, readHookInput } from "./read-input.mjs";

const input = await readHookInput();
const root = projectDir(input);
const file = input.tool_input?.file_path;
if (!file || !/\.(ts|tsx|mjs)$/.test(file)) process.exit(0);

const relative = path.relative(root, file);
if (relative.startsWith("..") || /(^|\/)(node_modules|\.next|\.verify)\//.test(relative)) process.exit(0);

const result = spawnSync("npx", ["eslint", "--max-warnings", "0", "--no-warn-ignored", relative], { cwd: root, encoding: "utf8" });
if (result.status === 0) process.exit(0);

process.stderr.write(
  `Lint failed for ${relative}. Fix the cause the message names; don't suppress it.\n${result.stdout}${result.stderr}`,
);
process.exit(2);
