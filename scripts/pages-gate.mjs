// Decides whether the Pages deploy should run. Only the repository owner can turn GitHub Pages on
// (Settings, Pages, Source = GitHub Actions); until then the deploy must skip cleanly instead of failing.
// Writes `enabled=true|false` to $GITHUB_OUTPUT and prints a notice. Used by the pages-gate job.
import { appendFileSync } from 'node:fs';

export const NOT_ENABLED = 'Pages is not enabled: owner must set Settings > Pages > Source to GitHub Actions. Skipping the deploy.';
export const WRONG_SOURCE = 'Pages is on but its Source is not GitHub Actions: owner must set Settings > Pages > Source to GitHub Actions. Skipping the deploy.';

// status: HTTP status of GET /repos/{repo}/pages; body: parsed JSON (or null).
export function decide(status, body) {
  if (status === 404) return { enabled: false, notice: NOT_ENABLED };
  if (status === 200) {
    return body?.build_type === 'workflow' ? { enabled: true, notice: '' } : { enabled: false, notice: WRONG_SOURCE };
  }
  throw new Error(`Unexpected answer from the Pages API: HTTP ${status}`);
}

async function main() {
  const repo = process.env.GITHUB_REPOSITORY;
  const res = await fetch(`https://api.github.com/repos/${repo}/pages`, {
    headers: { Authorization: `Bearer ${process.env.GITHUB_TOKEN}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
  });
  const body = res.status === 200 ? await res.json() : null;
  const { enabled, notice } = decide(res.status, body);
  if (notice) console.log(`::notice title=Pages deploy skipped::${notice}`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `enabled=${enabled}\n`);
  console.log(`enabled=${enabled}`);
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('pages-gate.mjs')) {
  main().catch((e) => { console.error(e.message); process.exit(1); });
}
