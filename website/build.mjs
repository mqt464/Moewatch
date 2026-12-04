import { mkdir, cp, writeFile, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const source = new URL('./', import.meta.url);
const output = new URL('../artifacts/pages/', import.meta.url);
await mkdir(output, { recursive: true });
for (const file of ['index.html', 'versions.html', 'style.css', 'site.js', 'assets']) {
  await cp(new URL(file, source), new URL(file, output), { recursive: true });
}
let releases = JSON.parse(await readFile(new URL('releases.json', source), 'utf8'));
if (process.argv.includes('--refresh')) {
  releases = [];
  for (let page = 1; ; page++) {
    const response = await fetch(`https://api.github.com/repos/mqt464/Moewatch/releases?per_page=100&page=${page}`, {
      headers: { Accept: 'application/vnd.github+json', ...(process.env.GH_TOKEN ? { Authorization: `Bearer ${process.env.GH_TOKEN}` } : {}) },
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) throw new Error(`Release refresh failed: HTTP ${response.status}`);
    const batch = await response.json();
    if (!Array.isArray(batch)) throw new Error('Invalid GitHub release response');
    for (const release of batch.filter(item => !item.draft && !item.prerelease)) {
      releases.push({ version: release.tag_name, date: release.published_at, url: release.html_url,
        assets: release.assets.filter(asset => asset.name.endsWith('-setup.exe')).map(asset => ({ name: asset.name, url: asset.browser_download_url, size: asset.size })) });
    }
    if (batch.length < 100) break;
  }
  releases = releases.filter(release => release.assets.length).sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  if (!releases.length) throw new Error('No published Windows installers found');
}
await writeFile(new URL('releases.json', output), JSON.stringify(releases, null, 2));
await writeFile(new URL('.nojekyll', output), '');
console.log(`Built ${fileURLToPath(output)} with ${releases.length} releases`);
