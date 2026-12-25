#!/usr/bin/env node
// Baut aus merchants/ und bank-profiles/ die beiden Dateien, die die App lädt: haendler.json und
// bankprofile.json. Aufruf: npm run build (schreibt nach dist/) oder node scripts/build.mjs <Ordner>
//
// Derselbe Commit ergibt immer dieselben Dateien: sortiert nach Name, und `source_version` ist der
// Commit statt des Datums. An `source_version` erkennt die App, dass es etwas Neues gibt.

import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { isCli, ROOT, runFullValidation } from "./validate.mjs";

/** Nur erhöhen, wenn sich der Aufbau der Dateien ändert. Ältere Apps lehnen sie dann ab. */
const SCHEMA_VERSION = 1;

function currentCommit() {
  try {
    return execFileSync("git", ["rev-parse", "--short=12", "HEAD"], { cwd: ROOT, encoding: "utf8" }).trim();
  } catch {
    return "dev"; // ohne Git, z. B. in einem entpackten Archiv
  }
}

const sortBy = (key) => (a, b) => (a[key] < b[key] ? -1 : a[key] > b[key] ? 1 : 0);

export function buildReleases(merchantFiles, bankProfileFiles) {
  const head = { schema_version: SCHEMA_VERSION, source_version: currentCommit() };
  const merchants = merchantFiles.map(({ data }) => ({
    canonical_name: data.canonical_name,
    display_name: data.display_name,
    default_category_template_key: data.default_category_template_key ?? null,
    status: data.status,
    aliases: data.aliases.map(({ type, field = "counterparty", value }) => ({ type, field, value })),
  }));
  return {
    "haendler.json": { ...head, merchants: merchants.sort(sortBy("canonical_name")) },
    "bankprofile.json": { ...head, profiles: bankProfileFiles.map(({ data }) => data).sort(sortBy("name")) },
  };
}

if (isCli(import.meta.url)) {
  const { errors, merchantFiles, bankProfileFiles } = runFullValidation();
  if (errors.length > 0) {
    console.error(`❌ Nicht gebaut, erst diese ${errors.length} Fehler beheben:\n${errors.map((e) => `  - ${e}`).join("\n")}`);
    process.exit(1);
  }
  const target = path.resolve(process.argv[2] ?? path.join(ROOT, "dist"));
  mkdirSync(target, { recursive: true });
  for (const [name, release] of Object.entries(buildReleases(merchantFiles, bankProfileFiles))) {
    writeFileSync(path.join(target, name), `${JSON.stringify(release, null, 2)}\n`);
  }
  console.log(`✅ ${merchantFiles.length} Händler und ${bankProfileFiles.length} Bankformate gebaut.`);
}
