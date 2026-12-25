import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { checkEntry, FORM, readContribution } from "./from-issue.mjs";
import { CATEGORIES, ROOT } from "./validate.mjs";

const merchant = (overrides) => ({
  canonical_name: "testladen",
  display_name: "Testladen",
  default_category_template_key: "lebenshaltung.drogerie",
  status: "active",
  aliases: [{ type: "name_fuzzy", value: "testladen" }],
  ...overrides,
});
const bank = {
  name: "Testbank Süd",
  country: "DE",
  status: "active",
  delimiter: ";",
  encoding: "utf-8",
  date_format: "dd.MM.yyyy",
  decimal_format: "de",
  headers: ["Datum", "Betrag"],
  column_map: { date: "Datum", amount: "Betrag" },
  import_all_columns: false,
  sample_rows: [["02.01.2026", "-12,34"]],
};
const block = (json) => `\`\`\`json\n${json}\n\`\`\``;
const form = (name, category, spellings) => `### ${FORM.name}\n\n${name}\n\n### ${FORM.category}\n\n${category}\n\n### ${FORM.spellings}\n\n${spellings}`;

describe("Beiträge aus der App", () => {
  it("liest Händler aus dem Text, den „Auf GitHub vorschlagen“ erzeugt", () => {
    const text = `- **Testladen** → Drogerie (Schreibweisen: testladen)\n\nZum Übernehmen:\n\n${block(JSON.stringify([merchant()]))}\n\nErstellt mit Klarwert.`;
    const [entry] = readContribution(text.replace(/\n/g, "\r\n"));
    expect(checkEntry(entry)).toMatchObject({ file: "merchants/testladen.json", errors: [], notes: [] });
  });

  it("liest ein Bankformat und bildet den Dateinamen wie die App", () => {
    const [entry] = readContribution(`Aufbau der Datei von **Testbank Süd**.\n\n${block(JSON.stringify(bank, null, 2))}\n\nErstellt mit Klarwert.`);
    expect(checkEntry(entry)).toMatchObject({ file: "bank-profiles/testbank-sud.json", errors: [] });
  });

  it("liest die angehängte Datei", () => {
    expect(readContribution(JSON.stringify({ schema_version: 1, source_version: "2026-12-25", merchants: [merchant(), merchant()] }))).toHaveLength(2);
  });
});

describe("Beiträge aus dem Händler-Formular", () => {
  it("macht aus Antworten einen Eintrag", () => {
    const [entry] = readContribution(form("Müller & Söhne", "Lebenshaltung: Drogerie", "- mueller soehne\n\nMÜLLER SÖHNE FILIALE"));
    expect(entry).toEqual({
      canonical_name: "mueller_soehne",
      display_name: "Müller & Söhne",
      default_category_template_key: "lebenshaltung.drogerie",
      status: "active",
      aliases: ["müller & söhne", "mueller soehne", "müller söhne filiale"].map((value) => ({ type: "name_fuzzy", value })),
    });
    expect(checkEntry(entry).errors).toEqual([]);
  });

  it("weist auf eine fehlende Kategorie hin", () => {
    const [entry] = readContribution(form("Testladen", "Ich bin mir nicht sicher", "_No response_"));
    expect(entry.aliases).toHaveLength(1);
    expect(checkEntry(entry).notes[0]).toContain("Ohne Kategorie");
  });

  it("passt zu den Fragen und Kategorien im Formular", () => {
    const yml = readFileSync(path.join(ROOT, ".github/ISSUE_TEMPLATE/merchant_proposal.yml"), "utf8");
    for (const label of Object.values(FORM)) expect(yml).toContain(`      label: ${label}\n`);
    const options = [...yml.matchAll(/^ {8}- (".*")$/gm)].map(([, text]) => JSON.parse(text));
    expect(options.slice(1)).toEqual(Object.entries(CATEGORIES).filter(([key]) => key !== "unkategorisiert").map(([, name]) => name));
  });
});

describe("Schutz vor bösartigen Beiträgen", () => {
  it("verlässt den Ordner nicht", () => {
    expect(checkEntry(merchant({ canonical_name: "../../.github/workflows/ci" })).file).toBe("merchants/github_workflows_ci.json");
    expect(checkEntry({ ...bank, name: "../../package" }).file).toBe("bank-profiles/package.json");
  });

  it("nimmt nur bekannte Felder und gültige Werte an", () => {
    for (const entry of [
      merchant({ script: "rm -rf /" }),
      merchant({ aliases: [{ type: "iban", value: "x" }] }),
      merchant({ aliases: [{ type: "regex", value: "(a+)+$" }] }),
      merchant({ display_name: "\u001b[2Jx" }),
      merchant({ display_name: 7 }),
      JSON.parse('{"__proto__": {"headers": []}, "canonical_name": "x1"}'),
      { ...bank, name: "…" },
      { canonical_name: "…" },
      null,
      "text",
    ]) {
      const { file, errors } = checkEntry(entry);
      expect(errors.length).toBeGreaterThan(0);
      expect(file).toBeUndefined();
    }
  });

  it("findet in beliebigem Text nichts und lehnt kaputtes JSON ab", () => {
    expect(readContribution("$(touch /tmp/x) `id` Hallo")).toEqual([]);
    expect(() => readContribution(block("{kaputt"))).toThrow();
    expect(() => readContribution("a".repeat(1_000_001))).toThrow("zu lang");
  });
});
