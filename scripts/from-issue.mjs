#!/usr/bin/env node
// Macht aus einem Beitrag geprüfte Dateien in merchants/ und bank-profiles/. Für Betreuende:
//
//   gh issue view 12 --json body --jq .body | node scripts/from-issue.mjs
//   node scripts/from-issue.mjs klarwert-haendler-vorschlaege.json
//
// Liest den JSON-Block, den die App einträgt, eine angehängte Datei oder das ausgefüllte
// Händler-Formular. Der Text kommt von Fremden: Er wird nur gelesen, nie ausgeführt. Geschrieben wird
// nur, was die Prüfung besteht, und nur unter einem Dateinamen aus a-z, 0-9, „_“ und „-“.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { CATEGORIES, checkCrossFileAliasDuplicates, isCli, ROOT, runFullValidation, slugify, validateBankProfileFile, validateMerchantFile } from "./validate.mjs";

const MAX_LENGTH = 1_000_000;

/** Überschriften in .github/ISSUE_TEMPLATE/merchant_proposal.yml. GitHub schreibt sie über jede Antwort. */
export const FORM = { name: "Name des Händlers", category: "Kategorie", spellings: "So steht er auf dem Kontoauszug" };

/** Umlaute wie in der App, damit derselbe Händler denselben Kurznamen bekommt. */
const merchantId = (name) =>
  slugify(name.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss"))
    .replace(/-/g, "_")
    .slice(0, 64)
    .replace(/_$/, "");

function fromForm(text) {
  const answers = Object.fromEntries(
    text
      .split(/^### /m)
      .slice(1)
      .map((part) => {
        const [heading, ...lines] = part.split("\n");
        const answer = lines.join("\n").trim();
        return [heading.trim(), answer === "_No response_" ? "" : answer];
      }),
  );
  const name = answers[FORM.name];
  if (!name) return [];
  const category = Object.entries(CATEGORIES).find(([, label]) => label === answers[FORM.category]);
  const spellings = (answers[FORM.spellings] ?? "").split("\n").map((line) => line.replace(/^\s*[-*•]\s+/, ""));
  const values = [name, ...spellings].map((value) => value.trim().toLowerCase()).filter(Boolean);
  return [
    {
      canonical_name: merchantId(name),
      display_name: name,
      default_category_template_key: category?.[0] ?? null,
      status: "active",
      aliases: [...new Set(values)].map((value) => ({ type: "name_fuzzy", value })),
    },
  ];
}

const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);

/** Eine Liste, ein einzelner Eintrag oder eine ganze Datei aus der App */
function entriesOf(json) {
  if (Array.isArray(json)) return json;
  if (isObject(json) && Array.isArray(json.merchants)) return json.merchants;
  return [json];
}

/** Holt alle Einträge aus dem Text eines Beitrags. Geprüft sind sie danach noch nicht. */
export function readContribution(text) {
  if (text.length > MAX_LENGTH) throw new Error("Der Text ist zu lang.");
  const normalized = text.replace(/\r\n?/g, "\n").trim();
  if (/^[[{]/.test(normalized)) return entriesOf(JSON.parse(normalized));
  const blocks = [...normalized.matchAll(/^```json\n([\s\S]*?)\n```$/gm)];
  if (blocks.length > 0) return blocks.flatMap(([, json]) => entriesOf(JSON.parse(json)));
  return fromForm(normalized);
}

/** Prüft einen Eintrag. `file` gibt es nur, wenn er gültig ist. */
export function checkEntry(entry) {
  const invalid = (label, errors) => ({ label, errors, notes: [] });
  if (!isObject(entry)) return invalid("Eintrag", ["Kein Händler und kein Bankformat."]);
  if ("headers" in entry) {
    const name = typeof entry.name === "string" ? slugify(entry.name) : "";
    if (!name) return invalid("Bankformat", ["Der Name der Bank fehlt."]);
    const file = `bank-profiles/${name}.json`;
    const errors = validateBankProfileFile(entry, name, file);
    if (errors.length > 0) return invalid(file, errors);
    return { label: file, file, data: entry, errors, notes: ["Bankformat: Zuordnung und Zahlenformat von Hand prüfen."] };
  }
  const id = typeof entry.canonical_name === "string" ? merchantId(entry.canonical_name) : "";
  if (!id) return invalid("Händler", ["Der Name fehlt."]);
  const file = `merchants/${id}.json`;
  const data = { ...entry, canonical_name: id };
  const errors = validateMerchantFile(data, id, file);
  if (errors.length > 0) return invalid(file, errors);
  const notes = [];
  if (!data.default_category_template_key) notes.push("Ohne Kategorie. Bitte eine aus schema/category-keys.json eintragen.");
  if (data.aliases.some((a) => a.type === "regex")) notes.push("Enthält ein Suchmuster. Bitte genau ansehen.");
  return { label: file, file, data, errors, notes };
}

/** Steuerzeichen aus fremdem Text könnten sonst die Anzeige im Terminal verändern. */
const print = (text) => console.log(text.replace(/[^\P{C}\n]/gu, "?"));

if (isCli(import.meta.url)) {
  let entries;
  try {
    entries = readContribution(readFileSync(process.argv[2] ?? 0, "utf8"));
  } catch (e) {
    print(`❌ Der Beitrag lässt sich nicht lesen: ${e.message}`);
    process.exit(1);
  }
  if (entries.length === 0) {
    print("❌ Kein Händler und kein Bankformat gefunden.");
    process.exit(1);
  }
  const existing = runFullValidation().merchantFiles;
  for (const entry of entries) {
    const { label, file, data, errors, notes } = checkEntry(entry);
    const others = existing.filter((m) => m.filePath !== file);
    if (file?.startsWith("merchants/")) errors.push(...checkCrossFileAliasDuplicates([...others, { data, filePath: file }]));
    if (errors.length > 0) {
      process.exitCode = 1;
      print(`❌ ${label}\n${errors.map((e) => `   ${e}`).join("\n")}`);
      continue;
    }
    const target = path.join(ROOT, file);
    print([`✅ ${file} (${existsSync(target) ? "ersetzt den vorhandenen Eintrag" : "neu"})`, ...notes.map((n) => `   Achtung: ${n}`)].join("\n"));
    writeFileSync(target, `${JSON.stringify(data, null, 2)}\n`);
    if (file.startsWith("merchants/")) existing.splice(0, existing.length, ...others, { data, filePath: file });
  }
}
