import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { resolveApiOrigin } from '../../build-env.js';

const PRODUCTION = { NEXT_PUBLIC_API_URL: 'https://api.example.org/base' };

describe('dashboard build settings', () => {
  it('returns only the origin of the public API address', () => {
    assert.equal(resolveApiOrigin(PRODUCTION, true), 'https://api.example.org');
    assert.equal(resolveApiOrigin({}, false), 'http://localhost:4000');
  });

  it('refuses unsafe or incomplete production builds', () => {
    assert.throws(() => resolveApiOrigin({ ...PRODUCTION, NEXT_PUBLIC_DEV_DISABLE_AUTH: 'true' }, true), /not allowed/);
    assert.throws(() => resolveApiOrigin({}, true), /must be set/);
    assert.throws(() => resolveApiOrigin({ ...PRODUCTION, NEXT_PUBLIC_API_URL: 'api.example.org' }, true), /http/);
    assert.throws(() => resolveApiOrigin({ ...PRODUCTION, NEXT_PUBLIC_API_URL: 'javascript:alert(1)' }, true), /http/);
  });
});
