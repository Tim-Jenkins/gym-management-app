import { readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const JOURNEYS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "journeys");

export function journeyNames(dir = JOURNEYS_DIR) {
  return readdirSync(dir)
    .filter((file) => file.endsWith(".mjs"))
    .map((file) => file.replace(/\.mjs$/, ""))
    .sort();
}

export function validateJourney(name, journey) {
  if (typeof journey?.run !== "function") throw new Error(`journey '${name}' must export default { description, covers, run }`);
  if (typeof journey.description !== "string") throw new Error(`journey '${name}' needs a description`);
  if (!Array.isArray(journey.covers) || journey.covers.length === 0 || !journey.covers.every((p) => typeof p === "string" && p.startsWith("src/"))) {
    throw new Error(`journey '${name}' needs covers: the src/ paths (files or folders ending in /) whose changes it proves`);
  }
  return journey;
}

export async function loadJourneys(dir = JOURNEYS_DIR) {
  const journeys = [];
  for (const name of journeyNames(dir)) {
    const journey = (await import(pathToFileURL(path.join(dir, `${name}.mjs`)).href)).default;
    journeys.push({ name, ...validateJourney(name, journey) });
  }
  return journeys;
}

function covers(prefix, file) {
  return prefix.endsWith("/") ? file.startsWith(prefix) : file === prefix;
}

// Files no journey claims (shared code such as src/lib/) need every journey.
export function journeysFor(journeys, files) {
  const uncovered = [];
  const required = new Set();
  for (const file of files) {
    const matching = journeys.filter((journey) => journey.covers.some((prefix) => covers(prefix, file)));
    if (matching.length === 0) uncovered.push(file);
    for (const journey of matching) required.add(journey.name);
  }
  if (uncovered.length > 0) for (const journey of journeys) required.add(journey.name);
  return { required: [...required].sort(), uncovered };
}
