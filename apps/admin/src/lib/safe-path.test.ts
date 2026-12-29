import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { toSafeInternalPath } from './safe-path';

describe('toSafeInternalPath', () => {
  it('keeps in-app paths', () => {
    for (const path of ['/', '/editorial?tab=pages', '/manuscripts/1#files']) assert.equal(toSafeInternalPath(path), path);
  });

  it('rejects anything that could leave the dashboard or run script', () => {
    const unsafe = [
      null, undefined, '', 'editorial', 'https://evil.example', '//evil.example', '/\\evil.example', '\\\\evil.example',
      '/\t/evil.example', '/\n/evil.example', 'javascript:alert(1)', ' javascript:alert(1)', 'data:text/html,x', '/a/..//evil.example',
    ];
    for (const path of unsafe) assert.equal(toSafeInternalPath(path), null, String(path));
  });
});
