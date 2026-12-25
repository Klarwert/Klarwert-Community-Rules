#!/usr/bin/env node
// Zeigt vor einer Freigabe, was sich gegenüber dem letzten freigegebenen Stand ändert.
// Aufruf: node scripts/compare.mjs <Ordner mit dem alten Stand> [Ordner mit dem neuen, sonst dist/]
//
// Bricht ab, wenn ein Eintrag einfach fehlt: Die App merkt davon nichts und benutzt ihn weiter.
// Zurückziehen geht nur mit "status": "deprecated".

import { appendFileSync, existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { isCli, ROOT } from "./validate.mjs";

/** Beide Listen in einer: Schlüssel → Bezeichnung und Eintrag */
function entriesOf({ merchants, profiles }) {
  return new Map([
    ...merchants.map((m) => [`m|${m.canonical_name}`, { label: `Händler ${m.display_name} (${m.canonical_name})`, entry: m }]),
    ...profiles.map((p) => [`b|${p.name}`, { label: `Bankformat ${p.name}`, entry: p }]),
  ]);
}

export function compareReleases(previous, current) {
  const before = entriesOf(previous);
  const after = entriesOf(current);
  const result = { added: [], changed: [], retracted: [], missing: [] };
  for (const [id, { label, entry }] of after) {
    const old = before.get(id)?.entry;
    if (!old) result.added.push(label);
    else if (JSON.stringify(old) === JSON.stringify(entry)) continue;
    else if (entry.status === "deprecated" && old.status !== "deprecated") result.retracted.push(label);
    else result.changed.push(label);
  }
  for (const [id, { label }] of before) if (!after.has(id)) result.missing.push(label);
  return result;
}

function load(dir) {
  const read = (name) => JSON.parse(readFileSync(path.join(dir, name), "utf8"));
  if (!existsSync(path.join(dir, "haendler.json"))) return { merchants: [], profiles: [] };
  return { merchants: read("haendler.json").merchants, profiles: read("bankprofile.json").profiles };
}

if (isCli(import.meta.url)) {
  const { added, changed, retracted, missing } = compareReleases(load(path.resolve(process.argv[2])), load(path.resolve(process.argv[3] ?? path.join(ROOT, "dist"))));
  const section = (title, names) => (names.length > 0 ? `### ${title} (${names.length})\n\n${names.map((n) => `- ${n}`).join("\n")}\n` : "");
  const report =
    [
      section("Neu", added),
      section("Geändert", changed),
      section("Zurückgezogen", retracted),
      section("❌ Fehlt. Bitte wieder anlegen und auf \"status\": \"deprecated\" setzen", missing),
    ]
      .filter(Boolean)
      .join("\n") || "Seit der letzten Freigabe hat sich nichts geändert.\n";
  console.log(report);
  const { GITHUB_STEP_SUMMARY, GITHUB_OUTPUT } = process.env;
  if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, report);
  if (GITHUB_OUTPUT) appendFileSync(GITHUB_OUTPUT, `geaendert=${added.length + changed.length + retracted.length > 0}\n`);
  if (missing.length > 0) process.exit(1);
}
