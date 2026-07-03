#!/usr/bin/env node
import path from "node:path";
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { mirrorSite, checkHttrackInstalled } from "./lib/mirror.js";
import { cleanMirror } from "./lib/clean.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT_ROOT = path.join(__dirname, "output");
const LOGS_ROOT = path.join(__dirname, "logs");
const DEFAULT_RULES_PATH = path.join(__dirname, "config", "default-rules.json");

function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith("--")) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith("--")) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = true;
      }
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

function slugify(url) {
  return url
    .replace(/^https?:\/\//, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();
}

async function loadRules(configPath) {
  const raw = await fs.readFile(configPath, "utf-8");
  return JSON.parse(raw);
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function writeReport(name, report) {
  await fs.mkdir(LOGS_ROOT, { recursive: true });
  const logPath = path.join(LOGS_ROOT, `${name}.json`);
  await fs.writeFile(logPath, JSON.stringify(report, null, 2));
  return logPath;
}

async function runMirror(positional, flags) {
  const [url] = positional;
  if (!url) {
    console.error("Usage: mirror-tool mirror <url> [--name my-site] [--depth 3] [--no-clean] [--config path.json]");
    process.exit(1);
  }

  const installed = await checkHttrackInstalled();
  if (!installed) {
    console.error(
      "httrack is not installed or not on PATH.\n" +
      "Install it first, e.g.:\n" +
      "  macOS:  brew install httrack\n" +
      "  Ubuntu: sudo apt install httrack\n" +
      "  Windows: https://www.httrack.com/page/2/"
    );
    process.exit(1);
  }

  const name = flags.name || slugify(url);
  const outputDir = path.join(OUTPUT_ROOT, name);
  const depth = flags.depth ? parseInt(flags.depth, 10) : 3;

  await fs.mkdir(outputDir, { recursive: true });

  console.log(`\nMirroring ${url} -> ${outputDir} (depth ${depth})...\n`);
  await mirrorSite(url, outputDir, { depth });

  if (flags["no-clean"]) {
    console.log("\nMirror complete. Skipping cleanup (--no-clean set).");
    return;
  }

  const rulesPath = flags.config || DEFAULT_RULES_PATH;
  const rules = await loadRules(rulesPath);

  console.log("\nCleaning mirrored files...\n");
  const report = await cleanMirror(outputDir, rules);
  const logPath = await writeReport(name, report);

  console.log(`Done.`);
  console.log(`  Scanned:     ${report.totalFilesScanned} files`);
  console.log(`  Removed:     ${report.removedCount} files`);
  console.log(`  Freed:       ${formatBytes(report.bytesFreed)}`);
  console.log(`  Report:      ${logPath}`);
  console.log(`  Mirror dir:  ${outputDir}`);
}

async function runClean(positional, flags) {
  const [dir] = positional;
  if (!dir) {
    console.error("Usage: mirror-tool clean <dir> [--config path.json] [--dry-run]");
    process.exit(1);
  }

  const rulesPath = flags.config || DEFAULT_RULES_PATH;
  const rules = await loadRules(rulesPath);
  const resolvedDir = path.resolve(dir);
  const dryRun = Boolean(flags["dry-run"]);

  console.log(`\n${dryRun ? "[DRY RUN] Previewing cleanup for" : "Cleaning"} ${resolvedDir}...\n`);
  const report = await cleanMirror(resolvedDir, rules, { dryRun });
  const name = path.basename(resolvedDir);

  if (report.removedFiles.length > 0) {
    console.log(`${dryRun ? "Would remove" : "Removed"}:`);
    for (const f of report.removedFiles) console.log(`  - ${f}`);
    console.log("");
  }

  const logPath = dryRun ? null : await writeReport(name, report);

  console.log(`Done.`);
  console.log(`  Scanned:  ${report.totalFilesScanned} files`);
  console.log(`  ${dryRun ? "Would remove" : "Removed"}:  ${report.removedCount} files`);
  console.log(`  ${dryRun ? "Would free" : "Freed"}:    ${formatBytes(report.bytesFreed)}`);
  if (dryRun) {
    console.log(`  (dry run — nothing was deleted; drop --dry-run to actually clean)`);
  } else {
    console.log(`  Report:   ${logPath}`);
  }
}

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  const { positional, flags } = parseArgs(rest);

  switch (command) {
    case "mirror":
      await runMirror(positional, flags);
      break;
    case "clean":
      await runClean(positional, flags);
      break;
    default:
      console.log(
        "mirror-tool — mirror sites with HTTrack and auto-clean the output\n\n" +
        "Commands:\n" +
        "  mirror <url> [--name x] [--depth 3] [--no-clean] [--config rules.json]\n" +
        "  clean <dir> [--config rules.json] [--dry-run]\n"
      );
      process.exit(command ? 1 : 0);
  }
}

main().catch((err) => {
  console.error("\nError:", err.message);
  process.exit(1);
});
