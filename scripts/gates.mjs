export const GATES = [
  /^eslint-rules\//,
  /^eslint\.config\.mjs$/,
  /^tsconfig\.json$/,
  /^(next|vitest)\.config\.ts$/,
  /^vitest\.server-only-stub\.ts$/,
  /^scripts\//,
  /^\.githooks\//,
  /^\.github\//,
  /^\.claude\/hooks\//,
  /^\.claude\/agents\//,
  /^\.claude\/settings\.json$/,
  /^\.claude\/skills\/verify-gym-app\/scripts\/[^/]+\.mjs$/,
  /^package(-lock)?\.json$/,
];

export function isGate(relative) {
  return GATES.some((gate) => gate.test(relative));
}
