#!/usr/bin/env node
/**
 * Re-vendor the owner canon from its source and rewrite the manifest.
 *
 * Maintenance, not a test: the source lives outside the repository, so CI
 * cannot run this. When the source is absent the command says so and exits
 * non-zero rather than pretending the canon is current.
 */
import { createHash } from "node:crypto";
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";

const manifest = JSON.parse(readFileSync("docs/law/manifest.json", "utf8"));
const root = manifest.sourceRoot;

let copied = 0;
const missing = [];
for (const row of manifest.files) {
  try {
    copyFileSync(row.source, row.file);
    const bytes = readFileSync(row.file);
    row.bytes = bytes.length;
    row.sha256 = createHash("sha256").update(bytes).digest("hex");
    copied++;
  } catch {
    missing.push(row.source);
  }
}

if (missing.length) {
  console.error(`FAIL: ${missing.length} source file(s) unreadable — the canon was not fully refreshed`);
  for (const m of missing) console.error(`  ${m}`);
  process.exit(1);
}

manifest.vendoredAt = new Date().toISOString().slice(0, 10);
writeFileSync("docs/law/manifest.json", JSON.stringify(manifest, null, 2) + "\n");
console.log(`✓ Re-vendored ${copied} law file(s) from ${root}; manifest updated.`);
