# Cleanit
Clean → dry-run → done. Works on your projects, your downloads, or a freshly mirrored site.

## Customizing cleanup rules

Copy `config/default-rules.json`, tweak it, and pass it via `--config`.
Fields:

- `excludeExactNames` — filenames removed outright (e.g. `hts-cache`)
- `excludeNamePatterns` — regexes matched against the filename
- `trackerMatchers` — substrings matched against the full path/filename to
  catch analytics/ad/tracking scripts
- `duplicateFetchPattern` — regex catching HTTrack's `file(1).ext` /
  `file_2.ext` duplicate-download artifacts
- `removeZeroByteFiles` — drop any file with size 0
- `removeEmptyDirectories` — prune directories left empty after cleanup
- `excludeDirectories` — directory *basenames* to skip entirely and remove
  as one unit (not walked file-by-file) — e.g. `node_modules`,
  `__pycache__`, `dist`

## Using this on normal projects, not just mirrors

The `clean` command doesn't care where a directory came from — point it at
any folder and it'll apply whatever rules file you give it. Two presets are
included for general project cleanup:

```
node cli.js clean ./my-project --config ./config/project-safe-rules.json --dry-run
```

- **`project-safe-rules.json`** — OS junk (`.DS_Store`, `Thumbs.db`), editor
  swap files, log files, and language caches (`__pycache__`,
  `.pytest_cache`, `.mypy_cache`). Nothing here costs more than a second to
  regenerate, so it's safe to run without much thought.
- **`project-deep-clean-rules.json`** — adds `node_modules`, `dist`,
  `build`, `coverage`, `.next`, `.nuxt`, `venv`, and similar. Everything in
  it is fully regenerable, but rebuilding some of these (`npm install`, a
  full build) takes real time, so this one is opt-in rather than default.
  Always `--dry-run` this one first on a project you care about.

Directories listed in `excludeDirectories` are **not walked into at all**
they're deleted as a single unit. That's what makes it safe and fast to
point this at something like `node_modules`, instead of stat-ing every file
inside it individually.

## A note on usage

This is meant for pulling down sites as **local reference material only**
(studying layout/structure for design inspiration). HTTrack respects
`robots.txt` by default, leave that behavior on unless you have a specific
reason not to. Don't republish or redistribute mirrored content; it still
belongs to the original site.
