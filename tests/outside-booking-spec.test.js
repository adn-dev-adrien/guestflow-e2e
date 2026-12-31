const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

test('e2e-playwright-smoke-suite rule 26: the new-client check types an address of its own per run and its last check is asserted, never swallowed', () => {
  const spec = read('specs/planning/outside-booking-fiche.spec.js');
  assert.doesNotMatch(spec, /client\.nouveau@example\.test/, 'a fixed address opens « Client existant » on a kept DB');
  assert.match(spec, /client\.nouveau\.\$\{TAG\}@example\.test/);
  assert.match(spec, /\/api\/resource-bookings\?resourceId=\$\{visit\.resourceId\}&date=\$\{day\}/, 'the list needs its resource, or it answers 400');
  assert.doesNotMatch(spec, /\.catch\(\(\) => null\)/, 'a refused answer is never swallowed');
  assert.doesNotMatch(spec, /if \(created\)/, 'the last check always runs');
});
