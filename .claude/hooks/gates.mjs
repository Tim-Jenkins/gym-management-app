export const GATES = [
  /^eslint-rules\//,
  /^eslint\.config\.mjs$/,
  /^tsconfig\.json$/,
  /^(next|vitest)\.config\.ts$/,
  /^vitest\.server-only-stub\.ts$/,
  /^scripts\/check-suppressions\.mjs$/,
  /^\.githooks\//,
  /^\.github\/workflows\//,
  /^\.claude\/hooks\//,
  /^\.claude\/agents\//,
  /^\.claude\/settings\.json$/,
  /^\.claude\/skills\/verify-gym-app\/scripts\/[^/]+\.mjs$/,
  /^package(-lock)?\.json$/,
];

export function isGate(relative) {
  return GATES.some((gate) => gate.test(relative));
}

const BOUNDARY_BEFORE = "(?:^|[\\s'\"=/:<>(])";
const BOUNDARY_AFTER = "(?=$|[\\s'\"),;|&<>])";

const MENTIONS = GATES.map(
  (gate) => new RegExp(BOUNDARY_BEFORE + gate.source.replace(/^\^/, "").replace(/\$$/, BOUNDARY_AFTER), "m"),
);

export function mentionsGate(text) {
  return MENTIONS.some((mention) => mention.test(text));
}
