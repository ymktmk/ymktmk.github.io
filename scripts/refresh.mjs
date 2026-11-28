import { readFile, rename, writeFile } from 'node:fs/promises';
import { updateFeed } from './feed.mjs';

const feedPath = new URL('../public/feed.json', import.meta.url);
const reportPath = new URL('../public/feed-status.json', import.meta.url);
const feed = JSON.parse(await readFile(feedPath, 'utf8'));
if (!Array.isArray(feed.venues) || !feed.venues.length) throw new Error('No curated venues');

const now = Date.now();
const { feed: updated, ...report } = await updateFeed(feed, now);
if (report.added) {
  const temporary = new URL('./feed.json.tmp', feedPath);
  await writeFile(temporary, JSON.stringify(updated, null, 2) + '\n');
  await rename(temporary, feedPath);
}
await writeFile(reportPath, JSON.stringify({
  checkedAt: new Date(now).toISOString(),
  updatedAt: updated.updatedAt,
  ...report,
}, null, 2) + '\n');
console.log(JSON.stringify(report));
