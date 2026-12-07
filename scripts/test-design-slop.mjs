#!/usr/bin/env node
/**
 * The static lane of the design law.
 *
 * `docs/law/DESIGN-SLOP-FIELD-GUIDE.md` is prose; `scripts/lib/slop-patterns.mjs`
 * is the same law as data; this is the gate that reads the data and holds the
 * repository to it. It proves what a scan can prove — a fingerprint in the
 * source — and refuses to claim anything that needs a rendered frame. The
 * runtime lane measures the rest.
 *
 * The verdict follows the law's own rule: **every finding must be named, and
 * every name must be a reason.** A finding with no reason in the baseline
 * fails, a finding that has grown fails, and a finding nobody recorded fails.
 * The gate never decides whether a finding is acceptable; it enforces that
 * somebody decided.
 */
import assert from "node:assert/strict";
import { existsSync, globSync, readFileSync } from "node:fs";
import { ALLOWED_GLYPHS, SCOPE, STATIC_SIGNATURES } from "./lib/slop-patterns.mjs";

const BASELINE_PATH = "design/slop-baseline.json";
const baseline = existsSync(BASELINE_PATH) ? JSON.parse(readFileSync(BASELINE_PATH, "utf8")) : { findings: [] };
const recorded = new Map(baseline.findings.map((f) => [`${f.pattern}|${f.file}|${f.evidence}`, f]));

/** Every file the scan may read, by extension. */
const files = SCOPE.include
  .flatMap((pattern) => globSync(pattern))
  .filter((file) => !SCOPE.exclude.some((ex) => file.startsWith(ex.replace('/**', ''))));

const text = new Map(files.map((file) => [file, readFileSync(file, "utf8")]));

/** The glyphs this interface uses as controls, removed before an emoji scan. */
const withoutAllowedGlyphs = (line) => line.replace(new RegExp(`[${ALLOWED_GLYPHS}]`, 'g'), '');

const findings = [];
const excused = [];

/**
 * Does this match carry its own cure? Each mitigation names its scope so an
 * excuse can never be wider than the reason it is given for.
 *
 * `following` reads the same line as well as the next `within` lines, because
 * a fallback pair may be written on one line (`height:100vh; height:100dvh`)
 * or on two.
 */
const isMitigated = (signature, file, index, lines) => {
  const mitigation = signature.mitigatedBy;
  if (!mitigation) return null;
  if (mitigation.scope === 'line' && mitigation.re.test(lines[index])) return mitigation.why;
  if (mitigation.scope === 'file' && mitigation.re.test(text.get(file))) return mitigation.why;
  if (mitigation.scope === 'following') {
    const window = lines.slice(index, index + 1 + (mitigation.within ?? 2));
    if (window.some((line) => mitigation.re.test(line))) return mitigation.why;
  }
  return null;
};

for (const signature of STATIC_SIGNATURES) {
  if (signature.invert) {
    // The finding is the absence of the pattern across the whole scope.
    const present = files.some((file) => signature.re.test(text.get(file)));
    if (!present) {
      findings.push({
        pattern: signature.id, severity: signature.severity, file: '(scope)', line: 0,
        evidence: `${signature.re.source} absent`, why: signature.why, fix: signature.fix,
      });
    }
    continue;
  }
  for (const file of files) {
    const extension = file.split('.').pop();
    if (!signature.files.includes(extension)) continue;
    const lines = text.get(file).split('\n');
    lines.forEach((raw, index) => {
      const line = signature.id === 'ST-07' ? withoutAllowedGlyphs(raw) : raw;
      const match = line.match(signature.re);
      if (!match) return;
      const why = isMitigated(signature, file, index, lines);
      if (why) {
        excused.push({ pattern: signature.id, file, line: index + 1, evidence: match[0].trim().slice(0, 120), why });
        return;
      }
      findings.push({
        pattern: signature.id, severity: signature.severity, file, line: index + 1,
        evidence: match[0].trim().slice(0, 120), why: signature.why, fix: signature.fix,
      });
    });
  }
}

/** Group by what the baseline can name: pattern, file and the matched text. */
const grouped = new Map();
for (const f of findings) {
  const key = `${f.pattern}|${f.file}|${f.evidence}`;
  const entry = grouped.get(key) || { ...f, count: 0, lines: [] };
  entry.count++;
  entry.lines.push(f.line);
  grouped.set(key, entry);
}

const blocking = [];
const drifted = [];
const unreasoned = [];
const resolved = [];
const tolerated = [];
const noted = [];

for (const [key, finding] of grouped) {
  const known = recorded.get(key);
  if (!known) {
    // A finding nobody recorded is a new decision the repository has not made.
    // S0/S1 block; S2/S3 are polish and are reported, never hidden — the lane
    // may not print a zero it did not measure.
    if (finding.severity === 'S0' || finding.severity === 'S1') blocking.push({ ...finding, why: `${finding.why} — and nobody has recorded a reason for it` });
    else noted.push(finding);
    continue;
  }
  if (!known.reason || !known.reason.trim()) unreasoned.push({ ...finding, baseline: known });
  else if (known.count !== undefined && finding.count > known.count) drifted.push({ ...finding, baseline: known });
  else tolerated.push({ ...finding, baseline: known });
}

for (const [key, known] of recorded) {
  if (!grouped.has(key)) resolved.push(known);
}

console.log(`==> Design-slop static lane: ${files.length} files scanned, ${STATIC_SIGNATURES.length} signatures, ${grouped.size} distinct findings`);
for (const f of tolerated) {
  console.log(`  · ${f.pattern} ${f.severity} ${f.file}:${f.lines.join(',')} — ${f.evidence} (recorded: ${f.baseline.reason.slice(0, 70)})`);
}
for (const f of noted) {
  console.log(`  ? ${f.pattern} ${f.severity} ${f.file}:${f.lines.join(',')} — ${f.evidence} (unrecorded ${f.severity}; does not block)`);
}
for (const f of excused) {
  console.log(`  ~ ${f.pattern} ${f.file}:${f.line} — ${f.evidence} (excused: ${f.why})`);
}
for (const f of resolved) {
  console.log(`  ✓ ${f.pattern} ${f.file} — ${f.evidence} is gone; remove it from ${BASELINE_PATH}`);
}

let checks = 0;
const ok = (label, fn) => { fn(); checks++; };

ok('no unrecorded finding blocks the release', () => {
  assert.equal(blocking.length, 0,
    `unrecorded ${blocking.length} blocking finding(s):\n${blocking.map(f => `  ${f.pattern} ${f.severity} ${f.file}:${f.lines.join(',')} — ${f.evidence}\n    why: ${f.why}\n    fix: ${f.fix}`).join('\n')}`);
});

ok('no recorded finding has grown', () => {
  assert.equal(drifted.length, 0,
    `these findings appear more often than the baseline records:\n${drifted.map(f => `  ${f.pattern} ${f.file} — ${f.evidence}: recorded ${f.baseline.count}, found ${f.count}`).join('\n')}`);
});

ok('every recorded finding carries a reason a stranger could check', () => {
  assert.equal(unreasoned.length, 0,
    `these findings are recorded without a reason:\n${unreasoned.map(f => `  ${f.pattern} ${f.file} — ${f.evidence}`).join('\n')}`);
});

ok('the baseline is not stale', () => {
  // A reason that blesses nothing will bless the next thing that looks like it.
  assert.equal(resolved.length, 0,
    `these baseline entries no longer match anything:\n${resolved.map(f => `  ${f.pattern} ${f.file} — ${f.evidence}`).join('\n')}`);
});

console.log(`✓ Design-slop static lane: ${checks} checks passed — ${tolerated.length} recorded, ${noted.length} unrecorded S2/S3 noted, ${excused.length} excused, ${blocking.length} blocking, ${drifted.length} grown`);
