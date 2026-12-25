import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ROOT } from "./validate.mjs";

const folders = [];
/** Baut in einen eigenen Ordner, damit ein Testlauf dist/ nicht verändert. */
function build() {
  const folder = mkdtempSync(path.join(tmpdir(), "klarwert-regeln-"));
  folders.push(folder);
  execFileSync(process.execPath, [path.join(ROOT, "scripts/build.mjs"), folder]);
  return ["haendler.json", "bankprofile.json"].map((name) => readFileSync(path.join(folder, name), "utf8"));
}
afterEach(() => folders.splice(0).forEach((folder) => rmSync(folder, { recursive: true })));

describe("build", () => {
  it("ergibt für denselben Commit immer dieselben Dateien", () => {
    expect(build()).toEqual(build());
  });

  it("sortiert nach Name und nennt Aufbau und Stand", () => {
    const [{ merchants, ...head }, { profiles, ...bankHead }] = build().map((text) => JSON.parse(text));
    const isSorted = (names) => expect(names).toEqual([...names].sort());
    isSorted(merchants.map((m) => m.canonical_name));
    isSorted(profiles.map((p) => p.name));
    expect(head).toEqual({ schema_version: 1, source_version: expect.stringMatching(/^([0-9a-f]{12}|dev)$/) });
    expect(bankHead).toEqual(head);
  });

  it("schreibt das Suchfeld immer aus", () => {
    const { merchants } = JSON.parse(build()[0]);
    expect(merchants.flatMap((m) => m.aliases).every((a) => a.field)).toBe(true);
  });
});
