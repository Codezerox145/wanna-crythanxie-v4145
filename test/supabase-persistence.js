'use strict';

process.env.SUPABASE_URL = 'https://example.supabase.co';
process.env.SUPABASE_SECRET_KEY = 'sb_secret_test_key_for_unit_tests_only';
process.env.PERSISTENCE_ENCRYPTION_KEY = 'test-only-encryption-secret-with-more-than-32-characters';

const assert = require('node:assert/strict');
const persistence = require('../lib/supabase-persistence');

const source = JSON.stringify({ session: 'demo', credentials: { registered: true }, nested: [1, 2, 3] });
const encrypted = persistence.encrypt(source);
assert.notEqual(encrypted, source);
assert.equal(persistence.decrypt(encrypted), source);
assert.throws(() => persistence.decrypt(encrypted.slice(0, -4) + 'AAAA'), /Unsupported|authentic|authenticate|Unsupported state/i);
assert.equal(persistence.isEnabled(), true);
console.log('Supabase persistence encryption tests passed.');
