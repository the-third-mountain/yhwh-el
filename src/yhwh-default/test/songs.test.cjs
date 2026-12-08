const assert = require('node:assert/strict');
const test = require('node:test');
const { modeSongPlaylist, songCatalog } = require('../../lib/levels.cjs');

test('the media catalog opens official Sabaton videos without adding them to background playback', () => {
  const catalog = songCatalog('genesis');
  const hosted = catalog.filter(track => track.external);
  assert.deepEqual(hosted.map(track => track.label), [
    'Night Witches — Sabaton', 'Ghost Division — Sabaton', 'Great War — Sabaton',
    'Gott Mit Uns — Sabaton', 'Killing Ground — Sabaton', 'Carolus Rex — Sabaton', 'The Lion from the North — Sabaton',
  ]);
  assert.equal(new Set(hosted.map(track => track.id)).size, hosted.length);
  assert.equal(new Set(hosted.map(track => track.song)).size, hosted.length);
  for (const track of hosted) {
    assert.match(track.song, /^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/);
    assert.deepEqual(modeSongPlaylist('genesis', track.id), []);
    assert.deepEqual(modeSongPlaylist('unknown', track.id), []);
  }
  assert.deepEqual(modeSongPlaylist('genesis'), catalog.filter(track => !track.external));
  assert.deepEqual(songCatalog('unknown').filter(track => track.external), hosted);
});
