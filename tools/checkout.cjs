// The GuestFlow checkout under test (specs/tech/e2e-repository.md rule 2 of GuestFlow): `--guestflow <folder>`, else
// `GUESTFLOW_DIR`, else the sibling `../guestFlow`. It is exported back to `GUESTFLOW_DIR`, so every process started from
// here reads the same one. CommonJS on purpose: the Playwright configs and the specs require() it.
const path = require('path');

const E2E_ROOT = path.resolve(__dirname, '..');
const flag = process.argv.indexOf('--guestflow');
if (process.argv.some((a) => a.startsWith('--guestflow=')) || (flag > -1 && !process.argv[flag + 1])) throw new Error('usage: --guestflow <folder>');
const GUESTFLOW = path.resolve((flag > -1 && process.argv[flag + 1]) || process.env.GUESTFLOW_DIR || path.join(E2E_ROOT, '..', 'guestFlow'));
process.env.GUESTFLOW_DIR = GUESTFLOW;
const fromGuestflow = (...parts) => path.join(GUESTFLOW, ...parts);

/** The arguments without `--guestflow <folder>`, which only this module reads. */
const withoutCheckoutFlag = (argv) => argv.filter((a, i) => a !== '--guestflow' && argv[i - 1] !== '--guestflow');

module.exports = { E2E_ROOT, GUESTFLOW, fromGuestflow, withoutCheckoutFlag };
