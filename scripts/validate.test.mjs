import { describe, it, expect } from "vitest";
import {
  checkRegexSafety,
  validateMerchantFile,
  validateBankProfileFile,
  checkCrossFileAliasDuplicates,
  runFullValidation,
  slugify,
} from "./validate.mjs";

function validMerchant(overrides = {}) {
  return {
    canonical_name: "testmerchant",
    display_name: "Test Merchant",
    default_category_template_key: "lebenshaltung.lebensmittel_getraenke",
    status: "active",
    aliases: [{ type: "name_exact", value: "testmerchant" }],
    ...overrides,
  };
}

describe("checkRegexSafety (mindestens so streng wie die App)", () => {
  it("akzeptiert einfache, ungefährliche Patterns", () => {
    expect(checkRegexSafety("netflix").safe).toBe(true);
    expect(checkRegexSafety("amazon\\.de").safe).toBe(true);
    expect(checkRegexSafety("(einkauf bei|shop)\\s?netflix").safe).toBe(true);
  });

  it("lehnt klassische verschachtelte Quantifizierer ab (ReDoS-Klasse 1)", () => {
    expect(checkRegexSafety("(a+)+$").safe).toBe(false);
    expect(checkRegexSafety("(a*)*b").safe).toBe(false);
    expect(checkRegexSafety("(a+)*").safe).toBe(false);
    expect(checkRegexSafety("([a-zA-Z]+)*$").safe).toBe(false);
  });

  it("lehnt jede Wiederholung einer Gruppe ab, auch eine harmlose", () => {
    expect(checkRegexSafety("(a|a)*b").safe).toBe(false);
    expect(checkRegexSafety("(ab){2}").safe).toBe(false);
    expect(checkRegexSafety("((a)+)+").safe).toBe(false);
  });

  it("lehnt Rückverweise ab", () => {
    expect(checkRegexSafety("(a)\\1").safe).toBe(false);
    expect(checkRegexSafety("(?<x>a)\\k<x>").safe).toBe(false);
  });

  it("erlaubt höchstens zwei offene Wiederholungen", () => {
    expect(checkRegexSafety("a+b*").safe).toBe(true);
    expect(checkRegexSafety("a+b*c{2,}").safe).toBe(false);
  });

  it("erlaubt höchstens vier begrenzte Wiederholungen bis 50", () => {
    expect(checkRegexSafety("a{1,20}").safe).toBe(true);
    expect(checkRegexSafety("a{5,500}").safe).toBe(false);
    expect(checkRegexSafety("a{1000,}").safe).toBe(false);
    expect(checkRegexSafety("a{2}b{2}c{2}d{2}e{2}").safe).toBe(false);
  });

  it("zählt Zeichen in Klammern und maskierte Zeichen nicht mit", () => {
    expect(checkRegexSafety("[+*]a\\+b\\*c\\+").safe).toBe(true);
  });

  it("lehnt ungültige Regex-Syntax ab", () => {
    expect(checkRegexSafety("(unclosed").safe).toBe(false);
  });

  it("lehnt Patterns über 200 Zeichen ab", () => {
    expect(checkRegexSafety("a".repeat(201)).safe).toBe(false);
  });
});

describe("validateMerchantFile", () => {
  it("akzeptiert einen gültigen Community-Merchant", () => {
    expect(validateMerchantFile(validMerchant(), "testmerchant", "merchants/testmerchant.json")).toEqual([]);
  });

  it("lehnt einen ungültigen category_template_key ab", () => {
    const errors = validateMerchantFile(
      validMerchant({ default_category_template_key: "freizeit.shopping" }),
      "testmerchant",
      "merchants/testmerchant.json",
    );
    expect(errors.some((e) => e.includes("kein gültiger Klarwert-Kategorie-Key"))).toBe(true);
  });

  it("erlaubt default_category_template_key: null (z. B. Zahlungsdienstleister)", () => {
    expect(validateMerchantFile(validMerchant({ default_category_template_key: null }), "testmerchant", "x")).toEqual([]);
  });

  it("lehnt einen ungültigen canonical_name ab (Dateiname stimmt nicht überein)", () => {
    const errors = validateMerchantFile(validMerchant(), "andererdateiname", "merchants/andererdateiname.json");
    expect(errors.some((e) => e.includes("muss exakt dem Dateinamen"))).toBe(true);
  });

  it("lehnt canonical_name mit ungültigen Zeichen ab (Schema-Pattern)", () => {
    const errors = validateMerchantFile(validMerchant({ canonical_name: "Test Merchant!" }), "Test Merchant!", "x");
    expect(errors.length).toBeGreaterThan(0);
  });

  it("lehnt eine gefährliche Regex in einem Alias ab", () => {
    const errors = validateMerchantFile(
      validMerchant({ aliases: [{ type: "regex", value: "(a+)+$" }] }),
      "testmerchant",
      "merchants/testmerchant.json",
    );
    expect(errors.some((e) => e.includes("abgelehnt"))).toBe(true);
  });

  it("lehnt einen ungültigen Alias-Typ ab (Schema-Enum)", () => {
    const errors = validateMerchantFile(
      validMerchant({ aliases: [{ type: "sql_injection", value: "'; DROP TABLE merchants; --" }] }),
      "testmerchant",
      "x",
    );
    expect(errors.length).toBeGreaterThan(0);
  });

  it("lehnt zusätzliche, im Schema nicht vorgesehene Felder ab", () => {
    const errors = validateMerchantFile(
      validMerchant({ notes: "irgendwas", raw_sql: "select * from transactions" }),
      "testmerchant",
      "x",
    );
    expect(errors.length).toBeGreaterThan(0);
  });

  it("lehnt einen ungültigen status-Wert ab", () => {
    const errors = validateMerchantFile(validMerchant({ status: "super-active" }), "testmerchant", "x");
    expect(errors.length).toBeGreaterThan(0);
  });

  it("akzeptiert status: deprecated", () => {
    expect(validateMerchantFile(validMerchant({ status: "deprecated" }), "testmerchant", "x")).toEqual([]);
  });

  it("lehnt personenbezogene Daten im display_name/Alias ab (IBAN/E-Mail-Heuristik)", () => {
    const ibanErrors = validateMerchantFile(validMerchant({ display_name: "DE89370400440532013000" }), "testmerchant", "x");
    expect(ibanErrors.some((e) => e.includes("IBAN"))).toBe(true);

    const emailErrors = validateMerchantFile(
      validMerchant({ aliases: [{ type: "name_exact", value: "kontakt@beispiel.de" }] }),
      "testmerchant",
      "x",
    );
    expect(emailErrors.some((e) => e.includes("E-Mail"))).toBe(true);
  });

  it("erkennt IBANs in Vierergruppen und lange Nummern, ohne sie zu wiederholen", () => {
    for (const value of ["de89 3704 0044 0532 0130 00", "kunde 12345678"]) {
      const errors = validateMerchantFile(validMerchant({ aliases: [{ type: "name_fuzzy", value }] }), "testmerchant", "x");
      expect(errors).toHaveLength(1);
      expect(errors[0]).not.toContain(value);
    }
  });

  it("lehnt unsichtbare Zeichen ab", () => {
    const errors = validateMerchantFile(validMerchant({ display_name: "RE\u200bWE" }), "testmerchant", "x");
    expect(errors.some((e) => e.includes("unsichtbare Zeichen"))).toBe(true);
  });

  it("erzwingt Längenlimits für display_name und Alias-Werte", () => {
    const errors = validateMerchantFile(validMerchant({ display_name: "x".repeat(200) }), "testmerchant", "x");
    expect(errors.length).toBeGreaterThan(0);
  });
});

describe("validateBankProfileFile", () => {
  function validProfile(overrides = {}) {
    return {
      name: "Testbank",
      country: "DE",
      status: "active",
      delimiter: ";",
      encoding: "utf-8",
      date_format: "dd.MM.yyyy",
      decimal_format: "de",
      headers: ["Datum", "Betrag", "Empfaenger"],
      column_map: { date: "Datum", amount: "Betrag", counterparty: "Empfaenger" },
      sample_rows: [["01.01.2026", "-10,00", "Testladen"]],
      ...overrides,
    };
  }

  it("akzeptiert ein gültiges Bank-Profil", () => {
    expect(validateBankProfileFile(validProfile(), "testbank", "bank-profiles/testbank.json")).toEqual([]);
  });

  it("lehnt einen inkonsistenten column_map-Verweis ab (Header existiert nicht)", () => {
    const errors = validateBankProfileFile(
      validProfile({ column_map: { date: "Datum", amount: "Betrag", counterparty: "Existiert Nicht" } }),
      "testbank",
      "x",
    );
    expect(errors.some((e) => e.includes("referenziert Header"))).toBe(true);
  });

  it("lehnt eine sample_row mit falscher Spaltenanzahl ab", () => {
    const errors = validateBankProfileFile(validProfile({ sample_rows: [["01.01.2026", "-10,00"]] }), "testbank", "x");
    expect(errors.some((e) => e.includes("Spalten"))).toBe(true);
  });

  const withSample = (row, overrides) => validateBankProfileFile(validProfile({ sample_rows: [row], ...overrides }), "testbank", "x");

  it("erlaubt eine erfundene IBAN in der Beispielzeile, aber keine echte", () => {
    expect(withSample(["01.01.2026", "-10,00", "DE12345678901234567890"])).toEqual([]);
    expect(withSample(["01.01.2026", "-10,00", "DE89 3704 0044 0532 0130 00"])[0]).toContain("IBAN");
  });

  it("merkt, wenn die Beispielzeile nicht zu Datum oder Zahlenformat passt", () => {
    expect(withSample(["01.01.26", "-10,00", "x"])[0]).toContain("date_format");
    expect(withSample(["01.01.2026", "-10.00", "x"])[0]).toContain("decimal_format");
    expect(withSample(["01.01.2026", "-1.234,56 €", "x"])).toEqual([]);
    expect(withSample(["2026-01-01", "-1,234.56", "x"], { date_format: "yyyy-MM-dd", decimal_format: "en" })).toEqual([]);
  });

  it("lehnt unbekannte Bedeutungen und fehlende Pflichtspalten ab", () => {
    expect(validateBankProfileFile(validProfile({ column_map: { date: "Datum", amount: "Betrag", saldo: "Empfaenger" } }), "testbank", "x")).not.toEqual([]);
    expect(validateBankProfileFile(validProfile({ column_map: { date: "Datum" } }), "testbank", "x")).not.toEqual([]);
  });

  it("lehnt eine Zuordnung auf einen doppelten Spaltennamen ab", () => {
    const errors = validateBankProfileFile(validProfile({ headers: ["Datum", "Betrag", "Betrag"], column_map: { date: "Datum", amount: "Betrag" } }), "testbank", "x");
    expect(errors[0]).toContain("mehrfach");
  });

  it("lehnt ein ungültiges delimiter ab (Enum)", () => {
    const errors = validateBankProfileFile(validProfile({ delimiter: "|" }), "testbank", "x");
    expect(errors.length).toBeGreaterThan(0);
  });
});

describe("checkCrossFileAliasDuplicates", () => {
  const file = (canonical_name, alias, overrides) => ({
    data: validMerchant({ canonical_name, aliases: [alias], ...overrides }),
    filePath: `merchants/${canonical_name}.json`,
  });

  it("erkennt denselben Namen bei zwei Händlern, auch in anderer Suchart und Schreibung", () => {
    const files = [file("a", { type: "name_exact", value: "shop" }), file("b", { type: "name_fuzzy", value: "Shop " })];
    expect(checkCrossFileAliasDuplicates(files)).toHaveLength(1);
  });

  it("beachtet Suchmuster und zurückgezogene Händler nicht", () => {
    const shop = { type: "name_fuzzy", value: "shop" };
    expect(checkCrossFileAliasDuplicates([file("a", shop), file("b", shop, { status: "deprecated" })])).toEqual([]);
    expect(checkCrossFileAliasDuplicates([file("a", { type: "regex", value: "shop" }), file("b", { type: "regex", value: "shop" })])).toEqual([]);
  });

  it("erlaubt denselben Namen zweimal beim selben Händler", () => {
    const data = validMerchant({ aliases: [{ type: "name_exact", value: "uber" }, { type: "name_fuzzy", value: "uber" }] });
    expect(checkCrossFileAliasDuplicates([{ data, filePath: "merchants/uber.json" }])).toEqual([]);
  });
});

describe("slugify", () => {
  it("erzeugt einen dateinamentauglichen Slug aus einem Anzeigenamen", () => {
    expect(slugify("Volksbank/GLS (VR)")).toBe("volksbank-gls-vr");
    expect(slugify("Sparkasse (CSV-CAMT)")).toBe("sparkasse-csv-camt");
  });
});

describe("runFullValidation", () => {
  it("findet keine Fehler in den Daten dieses Repositorys", () => {
    const { errors } = runFullValidation();
    expect(errors).toEqual([]);
  });
});
