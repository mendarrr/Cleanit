import fs from "node:fs/promises";
import path from "node:path";

async function walk(dir, excludeDirNames = []) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files = [];
  const excludedDirs = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (excludeDirNames.includes(entry.name)) {
        excludedDirs.push(fullPath);
        continue;
      }
      const sub = await walk(fullPath, excludeDirNames);
      files.push(...sub.files);
      excludedDirs.push(...sub.excludedDirs);
    } else {
      files.push(fullPath);
    }
  }
  return { files, excludedDirs };
}

/**
 * Sums file sizes under a directory without deleting anything.
 * Used to report bytesFreed for whole-directory removals.
 */
async function dirSize(dirPath) {
  let total = 0;
  const entries = await fs.readdir(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      total += await dirSize(fullPath);
    } else {
      const stat = await fs.stat(fullPath).catch(() => null);
      total += stat?.size ?? 0;
    }
  }
  return total;
}

function matchesAny(name, patterns) {
  return patterns.some((p) => new RegExp(p, "i").test(name));
}

function matchesTracker(filePath, trackerMatchers) {
  const lower = filePath.toLowerCase();
  return trackerMatchers.some((t) => lower.includes(t.toLowerCase()));
}

/**
 * Removes empty directories, deepest first.
 */
async function pruneEmptyDirs(dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory()) {
      await pruneEmptyDirs(path.join(dir, entry.name));
    }
  }
  const remaining = await fs.readdir(dir);
  if (remaining.length === 0) {
    await fs.rmdir(dir);
  }
}

/**
 * Cleans a directory according to the given rules. Works equally well on
 * an HTTrack mirror or an ordinary project folder — behavior is entirely
 * driven by the rules config passed in.
 *
 * @param {string} dir - root directory to clean
 * @param {object} rules - parsed rules config
 * @param {string[]} rules.excludeDirectories - directory basenames to skip
 *   entirely (not descended into, removed as a single unit) — e.g.
 *   "node_modules", "__pycache__", "dist"
 * @param {object} opts
 * @param {boolean} opts.dryRun - if true, nothing is deleted; the report
 *   shows what *would* be removed instead
 * @returns {object} report - { removedFiles, bytesFreed, totalFilesScanned, dryRun }
 */
export async function cleanMirror(dir, rules, opts = {}) {
  const { dryRun = false } = opts;
  const {
    excludeExactNames = [],
    excludeNamePatterns = [],
    trackerMatchers = [],
    duplicateFetchPattern = null,
    removeZeroByteFiles = true,
    removeEmptyDirectories = true,
    excludeDirectories = [],
  } = rules;

  const { files: allFiles, excludedDirs } = await walk(dir, excludeDirectories);
  const removedFiles = [];
  let bytesFreed = 0;

  // Whole-directory removals (node_modules, dist, __pycache__, etc.)
  for (const dirPath of excludedDirs) {
    const size = await dirSize(dirPath).catch(() => 0);
    bytesFreed += size;
    removedFiles.push(path.relative(dir, dirPath) + "/ (entire directory)");
    if (!dryRun) {
      await fs.rm(dirPath, { recursive: true, force: true });
    }
  }

  for (const filePath of allFiles) {
    const name = path.basename(filePath);
    let shouldRemove = false;

    if (excludeExactNames.includes(name)) shouldRemove = true;
    if (!shouldRemove && matchesAny(name, excludeNamePatterns)) shouldRemove = true;
    if (!shouldRemove && matchesTracker(filePath, trackerMatchers)) shouldRemove = true;
    if (!shouldRemove && duplicateFetchPattern && new RegExp(duplicateFetchPattern, "i").test(name)) {
      shouldRemove = true;
    }

    if (!shouldRemove && removeZeroByteFiles) {
      const stat = await fs.stat(filePath);
      if (stat.size === 0) shouldRemove = true;
    }

    if (shouldRemove) {
      const stat = await fs.stat(filePath).catch(() => null);
      if (!dryRun) {
        await fs.rm(filePath, { force: true });
      }
      removedFiles.push(path.relative(dir, filePath));
      bytesFreed += stat?.size ?? 0;
    }
  }

  // HTTrack-specific: drop its cache directory wholesale if present and not
  // already covered by excludeDirectories above.
  const cacheDir = path.join(dir, "hts-cache");
  const cacheAlreadyHandled = excludedDirs.includes(cacheDir);
  if (!cacheAlreadyHandled) {
    if (!dryRun) {
      await fs.rm(cacheDir, { recursive: true, force: true });
    } else {
      const cacheExists = await fs.stat(cacheDir).catch(() => null);
      if (cacheExists) removedFiles.push(path.relative(dir, cacheDir) + "/ (entire directory)");
    }
  }

  if (removeEmptyDirectories && !dryRun) {
    await pruneEmptyDirs(dir);
  }

  return {
    dryRun,
    totalFilesScanned: allFiles.length + excludedDirs.length,
    removedCount: removedFiles.length,
    removedFiles,
    bytesFreed,
  };
}
