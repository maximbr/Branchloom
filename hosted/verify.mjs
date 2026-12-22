// Read only JSON from stdin. Both imports come from the trusted application build.
import { readFileSync } from 'node:fs';
import { guideContract } from './dist/contract.mjs';
import { validate, compatibility, confirmedForSetup, confirmedPersonal } from './dist/checks.mjs';

async function verify(operation, data) {
  if (operation === 'personal') return confirmedPersonal(validate(data));
  if (operation === 'record') {
    const record = validate(data);
    return ['Compatible', 'Extended'].includes(compatibility(record)) && confirmedForSetup(record);
  }
  if (operation === 'prompt') {
    const messages = guideContract.build(data.input);
    if (await guideContract.digest(messages) !== data.digest) return { stale: true };
    return { messages, schema: guideContract.schema };
  }
  if (operation === 'reply') return guideContract.check(data.reply, data.notes);
  throw Error('Unknown operation');
}

try {
  process.stdout.write(JSON.stringify(await verify(process.argv[2], JSON.parse(readFileSync(0, 'utf8')))));
} catch {
  process.exitCode = 1;
}
