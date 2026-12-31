#!/usr/bin/env node
/** `npm run e2e | e2e:bare | e2e:prod [-- <spec> <playwright options> --guestflow <folder>]` — on demand, nothing is published. */
import checkout from './checkout.cjs';
import { checkoutRefusals } from './refusals.mjs';
import { runSuite, suiteSteps } from './suites.mjs';

const [suite, ...args] = checkout.withoutCheckoutFlag(process.argv.slice(2));
const refused = await checkoutRefusals(checkout.GUESTFLOW);
if (refused.length) {
  console.error(`refused:\n  ${refused.join('\n  ')}`);
  process.exit(1);
}
process.exit((await runSuite(suiteSteps(suite, args))).ok ? 0 : 1);
