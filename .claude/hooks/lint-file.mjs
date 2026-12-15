import { spawnSync } from "node:child_process";
import { locate, readHookInput } from "./read-input.mjs";

const input = await readHookInput();
const file = input.tool_input?.file_path;
if (!file || !/\.(ts|tsx|mjs)$/.test(file)) process.exit(0);

const location = locate(file);
if (!location || /(^|\/)(node_modules|\.next|\.verify)\//.test(location.relative)) process.exit(0);

const result = spawnSync("npx", ["eslint", "--max-warnings", "0", "--no-warn-ignored", location.relative], {
  cwd: location.root,
  encoding: "utf8",
});
if (result.status === 0) process.exit(0);

process.stderr.write(
  `Lint failed for ${location.relative}. Fix the cause the message names; don't suppress it.\n${result.stdout}${result.stderr}`,
);
process.exit(2);
