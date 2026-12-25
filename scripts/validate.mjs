#!/usr/bin/env node
// Prüft alle Dateien in merchants/ und bank-profiles/: Aufbau (schema/), Kategorien, doppelte Namen,
// Suchmuster und Hinweise auf persönliche Daten. Aufruf: npm run validate

import { existsSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import Ajv from "ajv";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const readJson = (file) => JSON.parse(readFileSync(path.join(ROOT, file), "utf8"));

export const MERCHANT_SCHEMA = readJson("schema/merchant.schema.json");
export const BANK_PROFILE_SCHEMA = readJson("schema/bank-profile.schema.json");
/** Schlüssel → Name, wie er in der App steht */
export const CATEGORIES = readJson("schema/category-keys.json").categories;
export const CATEGORY_KEYS = new Set(Object.keys(CATEGORIES));

const ajv = new Ajv({ allErrors: true, strict: true });
const matchesMerchantSchema = ajv.compile(MERCHANT_SCHEMA);
const matchesBankProfileSchema = ajv.compile(BANK_PROFILE_SCHEMA);

/**
 * Lässt nur Suchmuster zu, die sicher schnell sind, denn ein langsames würde die App einfrieren.
 * Muss mindestens so streng sein wie `isRegexPatternSafe` in Klarwert/src/db/repositories/merchants.ts:
 * Lehnt die App ein einziges Muster ab, übernimmt sie die ganze Datei nicht.
 */
export function checkRegexSafety(pattern) {
  const unsafe = (reason) => ({ safe: false, reason });
  if (pattern.length > 200) return unsafe("länger als 200 Zeichen.");
  try {
    new RegExp(pattern, "i");
  } catch (e) {
    return unsafe(`kein gültiges Muster (${e.message}).`);
  }
  if (/\\[1-9k]/.test(pattern)) return unsafe("Rückverweise wie \\1 sind nicht erlaubt.");
  // Maskierte Zeichen und Zeichenklassen durch ein Zeichen ersetzen, übrig bleibt der Aufbau.
  const structure = pattern.replace(/\\./g, "x").replace(/\[[^\]]*\]/g, "x");
  if (/\)(?:[*+]|\{)/.test(structure)) return unsafe("Eine ganze Gruppe darf sich nicht wiederholen, z. B. (a+)+.");
  if ((structure.match(/[*+]|\{\d+,\}/g) ?? []).length > 2) return unsafe("höchstens zwei offene Wiederholungen (+, *, {n,}).");
  const limits = [...structure.matchAll(/\{(\d+)(?:,(\d*))?\}/g)].map((m) => Number(m[2] || m[1]));
  if (limits.length > 4 || limits.some((n) => n > 50)) return unsafe("höchstens vier Wiederholungen {n} oder {n,m}, jede bis 50.");
  return { safe: true };
}

const EMAIL = { name: "eine E-Mail-Adresse", test: (s) => /[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(s) };
/** Dieselben Muster, vor denen auch die App warnt (Klarwert/src/lib/contribute.ts) */
const PERSONAL = [
  { name: "eine IBAN", test: (s) => /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?[A-Z0-9]{1,3})?\b/i.test(s) },
  EMAIL,
  { name: "eine Konto-, Karten- oder Kundennummer", test: (s) => /\d{8,}/.test(s) },
];

/** Erfundene IBANs haben fast nie eine richtige Prüfziffer, echte immer. */
function hasRealIban(text) {
  return (text.match(/\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]){10,30}\b/gi) ?? []).some((found) => {
    const iban = found.replace(/ /g, "").toUpperCase();
    const digits = (iban.slice(4) + iban.slice(0, 4)).replace(/[A-Z]/g, (c) => c.charCodeAt(0) - 55);
    return BigInt(digits) % 97n === 1n;
  });
}

/** Der Wert selbst steht nicht in der Meldung, sonst stünde er dauerhaft im öffentlichen Protokoll. */
function checkTexts(texts, patterns, filePath) {
  const errors = [];
  for (const [field, text] of texts) {
    if (/[\p{Cc}\p{Cf}]/u.test(text)) errors.push(`${filePath}: ${field} enthält unsichtbare Zeichen.`);
    for (const { name, test } of patterns) {
      if (test(text)) errors.push(`${filePath}: ${field} sieht aus wie ${name}. Persönliche Daten gehören nicht hierher.`);
    }
  }
  return errors;
}

const schemaErrors = (validate, filePath) => validate.errors.map((e) => `${filePath}: ${e.instancePath || "(ganze Datei)"} ${e.message}`);

/** Prüft einen Händler. Ergebnis ist eine Liste von Fehlern, leer heißt gültig. */
export function validateMerchantFile(data, fileBaseName, filePath) {
  if (!matchesMerchantSchema(data)) return schemaErrors(matchesMerchantSchema, filePath);
  const errors = [];
  if (data.canonical_name !== fileBaseName) {
    errors.push(`${filePath}: canonical_name ("${data.canonical_name}") muss exakt dem Dateinamen ("${fileBaseName}") entsprechen.`);
  }
  const category = data.default_category_template_key;
  if (category && !CATEGORY_KEYS.has(category)) {
    errors.push(`${filePath}: "${category}" ist kein gültiger Klarwert-Kategorie-Key. Alle gültigen stehen in schema/category-keys.json.`);
  }
  for (const alias of data.aliases) {
    const check = alias.type === "regex" ? checkRegexSafety(alias.value) : { safe: true };
    if (!check.safe) errors.push(`${filePath}: Suchmuster "${alias.value}" abgelehnt: ${check.reason}`);
  }
  const texts = [["display_name", data.display_name], ...data.aliases.map((a, i) => [`aliases[${i}]`, a.value])];
  return [...errors, ...checkTexts(texts, PERSONAL, filePath)];
}

const DATE_PARTS = { yyyy: "\\d{4}", yy: "\\d{2}", MM: "\\d{2}", M: "\\d{1,2}", dd: "\\d{2}", d: "\\d{1,2}" };
const datePattern = (format) => new RegExp(`^${format.replace(/yyyy|yy|MM|M|dd|d|\./g, (part) => DATE_PARTS[part] ?? "\\.")}$`);
const AMOUNT = {
  de: /^[+-]?(\d{1,3}(\.\d{3})+|\d+)(,\d{1,2})?$/,
  en: /^[+-]?(\d{1,3}(,\d{3})+|\d+)(\.\d{1,2})?$/,
};

/** Passt die Beispielzeile zum angegebenen Format? Ein Fehler hier würde Beträge verfälschen. */
function checkSampleRow(row, data, filePath) {
  if (row.length !== data.headers.length) {
    return [`${filePath}: Die Beispielzeile hat ${row.length} Spalten, "headers" hat ${data.headers.length}.`];
  }
  const errors = [];
  const cell = (role) => (data.column_map[role] === undefined ? "" : row[data.headers.indexOf(data.column_map[role])].trim());
  for (const role of ["date", "value_date"]) {
    if (cell(role) && !datePattern(data.date_format).test(cell(role))) {
      errors.push(`${filePath}: Das Datum "${cell(role)}" passt nicht zu date_format "${data.date_format}".`);
    }
  }
  const amount = cell("amount").replace(/\s*(€|EUR)$/, "");
  if (amount && !AMOUNT[data.decimal_format].test(amount)) {
    errors.push(`${filePath}: Der Betrag "${amount}" passt nicht zu decimal_format "${data.decimal_format}".`);
  }
  if (row.some(hasRealIban)) errors.push(`${filePath}: Die Beispielzeile enthält eine IBAN mit richtiger Prüfziffer. Bitte eine erfundene nehmen.`);
  return [...errors, ...checkTexts(row.map((text, i) => [`Beispielwert in Spalte ${i + 1}`, text]), [EMAIL], filePath)];
}

/** Prüft ein Bankformat. */
export function validateBankProfileFile(data, fileBaseName, filePath) {
  if (!matchesBankProfileSchema(data)) return schemaErrors(matchesBankProfileSchema, filePath);
  const errors = [];
  if (fileBaseName !== slugify(data.name)) {
    errors.push(`${filePath}: Der Dateiname muss "${slugify(data.name)}.json" sein, passend zu "name".`);
  }
  for (const header of new Set(Object.values(data.column_map))) {
    const count = data.headers.filter((h) => h === header).length;
    if (count === 0) errors.push(`${filePath}: column_map referenziert Header "${header}", der nicht in "headers" vorkommt.`);
    if (count > 1) errors.push(`${filePath}: Die Spalte "${header}" gibt es mehrfach, die Zuordnung wäre nicht eindeutig.`);
  }
  if (errors.length > 0) return errors;
  const texts = [["name", data.name], ...data.headers.map((text, i) => [`headers[${i}]`, text])];
  return [...checkTexts(texts, PERSONAL, filePath), ...data.sample_rows.flatMap((row) => checkSampleRow(row, data, filePath))];
}

/** Dateiname eines Bankformats. Dieselbe Regel steht in Klarwert/src/lib/contribute.ts. */
export function slugify(name) {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Derselbe Name darf nicht zu zwei Händlern gehören, sonst entschiede der Zufall. */
export function checkCrossFileAliasDuplicates(merchantFiles) {
  const errors = [];
  const seen = new Map();
  for (const { data, filePath } of merchantFiles) {
    if (data?.status !== "active" || !Array.isArray(data.aliases)) continue;
    for (const alias of data.aliases) {
      if (alias.type === "regex" || typeof alias.value !== "string") continue;
      const key = `${alias.field ?? "counterparty"}|${alias.value.trim().toLowerCase()}`;
      const other = seen.get(key);
      if (other && other !== filePath) errors.push(`${filePath}: "${alias.value}" gehört schon zu ${other}.`);
      else seen.set(key, filePath);
    }
  }
  return errors;
}

function loadJsonFiles(dir) {
  if (!existsSync(path.join(ROOT, dir))) return [];
  return readdirSync(path.join(ROOT, dir))
    .filter((file) => file.endsWith(".json"))
    .map((file) => {
      const entry = { filePath: `${dir}/${file}`, baseName: file.slice(0, -".json".length) };
      try {
        return { ...entry, data: readJson(entry.filePath), parseError: null };
      } catch (e) {
        return { ...entry, data: null, parseError: e.message };
      }
    });
}

export function runFullValidation() {
  const merchantFiles = loadJsonFiles("merchants");
  const bankProfileFiles = loadJsonFiles("bank-profiles");
  const check = (files, validate) =>
    files.flatMap((f) => (f.parseError ? [`${f.filePath}: kein gültiges JSON (${f.parseError})`] : validate(f.data, f.baseName, f.filePath)));
  const errors = [
    ...check(merchantFiles, validateMerchantFile),
    ...check(bankProfileFiles, validateBankProfileFile),
    ...checkCrossFileAliasDuplicates(merchantFiles),
  ];
  return { errors, merchantFiles, bankProfileFiles };
}

/** Wurde diese Datei direkt gestartet (und nicht nur eingebunden)? */
export const isCli = (url) => Boolean(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(url));

if (isCli(import.meta.url)) {
  const { errors, merchantFiles, bankProfileFiles } = runFullValidation();
  if (errors.length > 0) {
    console.error(`❌ ${errors.length} Fehler:\n${errors.map((e) => `  - ${e}`).join("\n")}`);
    process.exit(1);
  }
  console.log(`✅ ${merchantFiles.length} Händler und ${bankProfileFiles.length} Bankformate, alles gültig.`);
}
