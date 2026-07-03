import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

/**
 * Checks whether the httrack binary is available on this machine.
 */
export async function checkHttrackInstalled() {
  try {
    await execFileAsync("httrack", ["--version"]);
    return true;
  } catch {
    return false;
  }
}

/**
 * Mirrors a site with HTTrack into outputDir.
 *
 * Defaults are intentionally conservative: HTTrack still respects
 * robots.txt unless you explicitly pass "-s0" in extraArgs.
 *
 * @param {string} url - the site to mirror
 * @param {string} outputDir - where the mirror should be written
 * @param {object} opts
 * @param {number} opts.depth - link-following depth (default 3)
 * @param {number} opts.connections - concurrent connections (default 4)
 * @param {string[]} opts.extraArgs - raw extra flags passed straight to httrack
 */
export async function mirrorSite(url, outputDir, opts = {}) {
  const { depth = 3, connections = 4, extraArgs = [] } = opts;

  const args = [
    url,
    "-O", outputDir,
    `-r${depth}`,
    `-c${connections}`,
    "-%v", // verbose progress
    "-F", "MirrorTool/1.0", // custom user agent, be a good citizen
    ...extraArgs,
  ];

  return new Promise((resolve, reject) => {
    const child = execFile("httrack", args, { maxBuffer: 1024 * 1024 * 50 });

    let stderr = "";
    child.stdout?.on("data", (chunk) => process.stdout.write(chunk));
    child.stderr?.on("data", (chunk) => {
      stderr += chunk;
      process.stderr.write(chunk);
    });

    child.on("error", (err) => reject(err));
    child.on("close", (code) => {
      if (code === 0) {
        resolve({ outputDir });
      } else {
        reject(new Error(`httrack exited with code ${code}\n${stderr}`));
      }
    });
  });
}
