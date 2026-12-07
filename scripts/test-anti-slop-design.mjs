#!/usr/bin/env node
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");

console.log("==> Running test-anti-slop-design.mjs...");

// 1. Scan for banned generic placeholder words
const FORBIDDEN_WORDS = [
  "lorem ipsum",
  "coming soon",
  "placeholder text",
  "todo: add",
  "tbd"
];

function checkDir(dir) {
  const entries = readdirSync(dir);
  for (const entry of entries) {
    if (entry.startsWith(".") || entry === "node_modules" || entry === "vendor") continue;
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      checkDir(full);
    } else if (/\.(html|js|mjs|ts|json|geojson)$/.test(entry)) {
      const content = readFileSync(full, "utf8").toLowerCase();
      for (const word of FORBIDDEN_WORDS) {
        if (content.includes(word)) {
          console.error(`FAIL: Forbidden filler word "${word}" found in ${full}`);
          process.exit(1);
        }
      }
    }
  }
}

checkDir(join(root, "public"));
checkDir(join(root, "src"));

// 2. Check CSS for zero border radius and zero box shadow rules
const css = readFileSync(join(root, "public", "style.css"), "utf8");
if (!css.includes("border-radius: 0 !important") || !css.includes("box-shadow: none !important")) {
  console.error("FAIL: public/style.css must enforce 'border-radius: 0 !important' and 'box-shadow: none !important'");
  process.exit(1);
}

// 3. Three type sizes per page (CLAUDE.md §11.7): every size in project CSS, pages and
// templates must be one of the three tokens. Vendor files are excluded.
const typeFiles = ["style.css", "dhaka-design.css", "index.html", "research.html", ...readdirSync(join(root, "public")).filter(f => f.endsWith(".js"))];
for (const file of typeFiles) {
  const text = readFileSync(join(root, "public", file), "utf8");
  const raw = text.match(/font(?:-size)?:\s*(?:\d{3}\s+)?\d+(?:\.\d+)?(?:px|rem|em)/g);
  if (raw) {
    console.error(`FAIL: ${file} sets a literal font size (${raw[0]}); use --text-display, --text-body or --text-micro`);
    process.exit(1);
  }
}
const tokens = new Set(css.match(/--text-(?:display|body|micro):\s*[^;]+/g) || []);
if (tokens.size !== 3) {
  console.error("FAIL: style.css must define exactly the three type tokens");
  process.exit(1);
}

// 4. Watch strip uses text glyphs that take tier colour, never emoji.
const indexHtml = readFileSync(join(root, "public", "index.html"), "utf8");
if (/\p{Extended_Pictographic}/u.test(indexHtml.replace(/[✕↑↗→←↓≋◍৳▸▾]/g, ""))) {
  console.error("FAIL: index.html contains emoji; use monochrome text glyphs");
  process.exit(1);
}

// 5. SP-04: the forecast player stacks above the watch strip. The last `bottom`
// declared for it must clear the measured strip top, or at 390 px its source
// disclosure hides under four rows of readings (found 7 December 2026).
const design = readFileSync(join(root, "public", "dhaka-design.css"), "utf8");
const playerBottoms = [...design.matchAll(/\.forecast-player\s*\{[^}]*\bbottom:\s*([^;}]+)/g)].map((m) => m[1]);
if (!playerBottoms.length || !playerBottoms.at(-1).includes("--map-watch-clear")) {
  console.error("FAIL: .forecast-player bottom must clear var(--map-watch-clear); it would sit under the watch strip");
  process.exit(1);
}
if (/forecast-player[\s\S]*?\.style\.bottom|panel\(\)\.style\.bottom/.test(readFileSync(join(root, "public", "forecast.js"), "utf8"))) {
  console.error("FAIL: forecast.js must not write an inline bottom; CSS owns the player's clearance");
  process.exit(1);
}

// 6. ST-05: buttons and fields inherit the house faces. Without it every watch
// reading — a <button> — painted in the browser's default Arial.
if (!/button,\s*input,\s*select,\s*textarea\s*\{\s*font-family:\s*inherit/.test(css)) {
  console.error("FAIL: style.css must make form controls inherit the page font family");
  process.exit(1);
}

// 7. Bengali is never tracked, and the map credits use the house face.
if (!/html\[lang="bn"\] \.watch-label \{ letter-spacing: 0; \}/.test(css) || !/\.maplibregl-ctrl-attrib \{ font-family: var\(--font-sans\); \}/.test(css)) {
  console.error("FAIL: Bengali labels must not be tracked and the attribution must use --font-sans");
  process.exit(1);
}

console.log("✓ test-anti-slop-design.mjs passed: No AI slop or generic placeholders; sharp modernist geometry enforced.");
