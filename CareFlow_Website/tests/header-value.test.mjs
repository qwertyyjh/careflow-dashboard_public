import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {encodeNonByteStringHeaderCharacters} from '../scripts/header-value.mjs';

test('production header values preserve ASCII syntax and encode Korean characters', () => {
  assert.equal(
    encodeNonByteStringHeaderCharacters('SAMPLE 실시간; rel=preload'),
    'SAMPLE %EC%8B%A4%EC%8B%9C%EA%B0%84; rel=preload',
  );
  assert.equal(
    encodeNonByteStringHeaderCharacters('</asset.woff2>; rel=preload; as=font'),
    '</asset.woff2>; rel=preload; as=font',
  );
});

test('local vinext build artifacts never enter Cloud source or Docker images', async () => {
  const [cloudIgnore, dockerIgnore] = await Promise.all([
    readFile(new URL('../.gcloudignore', import.meta.url), 'utf8'),
    readFile(new URL('../.dockerignore', import.meta.url), 'utf8'),
  ]);
  assert.match(cloudIgnore, /^\.vinext$/m);
  assert.match(dockerIgnore, /^\.vinext$/m);
});
