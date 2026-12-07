#!/usr/bin/env node
/**
 * The law must be readable inside the repository, and it must not rot.
 *
 * STYLE.md used to point at `/Users/nonarkara/Projects/_reference/` — a path
 * that does not exist on a clone, in CI, or for any agent that is not this
 * machine. An agent that cannot read the law will invent one. So the canon is
 * vendored under `docs/law/`, and this contract holds three things:
 *
 *  1. every vendored file is byte-identical to the manifest's hash, so an
 *     in-place edit to a vendored copy fails the build;
 *  2. the documents that tell an agent where the law lives point inside the
 *     repository, not at a home directory;
 *  3. the guide's own pattern ids are present, so a truncated or replaced
 *     copy cannot pass as the law.
 *
 * `npm run law:sync` re-copies from the source and rewrites the manifest; it
 * is a maintenance command, not a test, because the source is not reachable
 * from CI.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const manifest = JSON.parse(readFileSync("docs/law/manifest.json", "utf8"));
let checks = 0;
const ok = (label, fn) => { fn(); checks++; console.log(`  ✓ ${label}`); };

ok("every vendored law file matches its recorded hash", () => {
  for (const row of manifest.files) {
    const bytes = readFileSync(row.file);
    assert.equal(bytes.length, row.bytes, `${row.file} changed size`);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), row.sha256,
      `${row.file} was edited in place — the canon is vendored verbatim; change the source and run \`npm run law:sync\``);
  }
});

ok("the vendored canon is the whole canon the manifest claims", () => {
  assert.ok(manifest.files.length >= 7, `only ${manifest.files.length} law files are vendored`);
  const names = manifest.files.map((r) => r.file);
  for (const required of [
    "docs/law/DESIGN-SLOP-FIELD-GUIDE.md",
    "docs/law/MSH.md",
    "docs/law/THE-BOOK-Design-Scripture.md",
  ]) {
    assert.ok(names.includes(required), `the canon is missing ${required}`);
  }
});

ok("the field guide carries its pattern ids", () => {
  const guide = readFileSync("docs/law/DESIGN-SLOP-FIELD-GUIDE.md", "utf8");
  // A truncated or substituted copy would pass a hash check only if the
  // manifest were rewritten too, so the ids are held independently.
  for (const id of ["SP-01", "SP-20", "ST-01", "ST-18", "CP-01", "TP-01", "MO-07", "AX-01"]) {
    assert.ok(guide.includes(id), `the field guide has lost ${id}`);
  }
  for (const section of ["## 10. DETECTION TOOLKIT", "## 11. THE GEOMETRY CONTRACT", "## 13. SCORING & REPORTING", "## 15. CALIBRATION"]) {
    assert.ok(guide.includes(section), `the field guide has lost "${section}"`);
  }
});

ok("the documents that point at the law point inside the repository", () => {
  const style = readFileSync("STYLE.md", "utf8");
  assert.ok(style.includes("docs/law/"),
    "STYLE.md still points at a home directory instead of the vendored canon");
  assert.ok(!/Projects\/_reference/.test(style),
    "STYLE.md still names an absolute path outside the repository");
  const agents = readFileSync("AGENTS.md", "utf8");
  assert.ok(agents.includes("docs/law/DESIGN-SLOP-FIELD-GUIDE.md"),
    "AGENTS.md does not tell an agent where the field guide is");
});

console.log(`✓ Law canon: ${checks} checks passed — ${manifest.files.length} files vendored verbatim, hash-guarded, and reachable from the repository`);
