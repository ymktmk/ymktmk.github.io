import assert from 'node:assert/strict';
import test from 'node:test';
import { updateFeed } from './feed.mjs';

const seed = {
  updatedAt: '2026-11-26',
  venues: [{
    id: 'orielle-akihabara',
    name: 'Orielle',
    area: '秋葉原',
    posts: [{ date: '2026-11-26', url: 'https://x.com/sakazakitokyo/status/2124812199910596633' }],
  }],
};
const now = Date.parse('2026-11-28T03:00:00Z');
const post = 'https://x.com/PancakesToshi/status/2126149657730691106';
const index = '<title>グルメのバズランキング</title><li class="card has-video" '
  + 'data-url="' + post + '" data-likes="533"><div class="xr-text">秋葉原のOrielle</div>';
const response = (message) => async (url) => typeof url === 'string'
  ? new Response(index)
  : Response.json({ url: post, html: '<blockquote><p>' + message + '</p></blockquote>' });

test('only an original X post about the matching branch is added, and never twice', async () => {
  const feed = structuredClone(seed);
  const confirmed = await updateFeed(feed, now, response('秋葉原のOrielleでパンケーキ'));
  assert.deepEqual([confirmed.scanned, confirmed.matched, confirmed.added], [1, 1, 1]);
  const updated = feed.venues.find(v => v.id === 'orielle-akihabara');
  assert.equal(updated.posts[0].url, post);
  assert.equal(updated.posts[0].likes, null);
  assert.equal((await updateFeed(feed, now, response('秋葉原のOrielle'))).added, 0);
  const wrongPlace = await updateFeed(structuredClone(seed), now, response('新宿のOrielle'));
  const sponsorship = await updateFeed(structuredClone(seed), now, response('秋葉原のOrielle #広告'));
  assert.equal(wrongPlace.added + sponsorship.added, 0);
});

