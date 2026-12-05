import assert from 'node:assert/strict';
import fs from 'node:fs';
import {abi, createAccount, createClient} from 'genlayer-js';
import {studionet} from 'genlayer-js/chains';
import {sha, jsonSafe, rpc, receipt, source, read} from './check.mjs';

const journal = 'PROOFS.json';
const code = 'contracts/CohortOverlapBounds.py';
const verifyOnly = process.argv.includes('--verify-only');
const resume = process.argv.includes('--resume');
const proof = fs.existsSync(journal)
  ? JSON.parse(fs.readFileSync(journal, 'utf8'))
  : {network: 'StudioNet', source_commit: process.env.SOURCE_COMMIT ?? process.env.GITHUB_SHA ?? null,
    transactions: [], reports: {}};
const save = () => fs.writeFileSync(journal, JSON.stringify(proof, null, 2) + '\n');
assert.match(proof.source_commit ?? '', /^[a-f0-9]{40}$/);
assert.equal(await rpc('eth_chainId', []), '0xf22f');
assert.equal(studionet.id, 61999);

// Persist acknowledged sends before an SDK error or process interruption.
const originalFetch = globalThis.fetch;
const sent = new Map();
let currentEntry;
let deploymentFees;
globalThis.fetch = async (input, options) => {
  const url = String(input);
  const request = JSON.parse(options?.body ?? '{}');
  if (url !== 'https://studio.genlayer.com/api' || request.method !== 'eth_sendRawTransaction') {
    return originalFetch(input, options);
  }
  assert(currentEntry && !currentEntry.hash, 'Inspect the journal before another send');
  const payload = request.params[0];
  assert.match(payload, /^0x[a-f0-9]+$/i);
  if (!sent.has(payload)) {
    currentEntry.raw_send_started = true;
    save();
    sent.set(payload, (async () => {
      const response = await originalFetch(input, options);
      const body = await response.text();
      const data = JSON.parse(body);
      if (data.result) {
        assert.match(data.result, /^0x[a-f0-9]{64}$/i);
        currentEntry.hash = data.result;
        save();
        console.log(currentEntry.step, data.result);
      }
      return {body, status: response.status};
    })());
  }
  const response = await sent.get(payload);
  return new Response(response.body, {status: response.status, headers: {'content-type': 'application/json'}});
};

async function transaction(step, account, functionName, args) {
  let entry = proof.transactions.find(tx => tx.step === step);
  if (!entry) {
    assert(!verifyOnly && account, 'Missing broadcast journal');
    const nonce = await rpc('eth_getTransactionCount', [account.address, 'latest']);
    assert.equal(await rpc('eth_getTransactionCount', [account.address, 'pending']), nonce);
    const fees = deploymentFees;
    assert(fees?.distribution);
    const feeValue = BigInt(fees.feeValue);
    assert(feeValue >= 0n && feeValue <= 1_000_000_000_000_000n, 'Studio quote exceeds demo budget');
    assert(BigInt(await rpc('eth_getBalance', [account.address, 'latest'])) >= feeValue);
    entry = {step, signer: account.address, nonce, functionName, args, fee_wei: String(feeValue),
      raw_send_started: false};
    proof.transactions.push(entry);
    save();
    currentEntry = entry;
    const client = createClient({chain: studionet, account});
    const hash = functionName === 'deploy'
      ? await client.deployContract({code: fs.readFileSync(code), args: [], fees, leaderOnly: false})
      : await client.writeContract({
        address: proof.address, functionName, args, value: 0n, fees, leaderOnly: false,
      });
    assert.equal(hash, entry.hash);
    currentEntry = undefined;
  }
  assert.deepEqual(entry.args, args);
  assert.equal(entry.functionName, functionName);
  assert(entry.hash, 'Broadcast status unknown. Inspect the recorded nonce before resuming.');
  const {summary, tx, leader} = await receipt(entry.hash);
  entry.receipt = summary;
  save();
  assert.equal(summary.status, 'FINALIZED');
  assert.equal(summary.execution, 'SUCCESS');
  assert.equal(summary.consensus, 'MAJORITY_AGREE');
  assert.equal(summary.leader_only, false);
  assert(summary.initial_validators >= 3 && summary.agree_votes >= 2 && summary.validator_execution_seen);
  assert.equal(tx.from_address.toLowerCase(), entry.signer.toLowerCase());
  assert.equal(BigInt(tx.nonce), BigInt(entry.nonce));
  assert.equal(BigInt(tx.value), 0n);
  const envelope = await rpc('eth_getTransactionReceipt', [entry.hash]);
  assert.equal(envelope.status, '0x1');
  assert.equal(envelope.from.toLowerCase(), entry.signer.toLowerCase());
  console.log(step, entry.receipt.status, entry.receipt.execution);
  if (functionName === 'deploy') return {address: entry.receipt.address};
  const bytes = Buffer.from(leader.result, 'base64');
  assert.equal(bytes[0], 0);
  return {address: entry.receipt.address, result: jsonSafe(abi.calldata.decode(bytes.subarray(1)))};
}

assert(verifyOnly ? proof.verified : proof.transactions.length === 0 || resume,
  'Use a fresh journal, --resume for acknowledged sends, or --verify-only');
if (resume && !verifyOnly) {
  const unsent = proof.transactions.filter(entry => !entry.hash && entry.raw_send_started === false);
  if (unsent.length) {
    proof.unsent_attempts ??= [];
    proof.unsent_attempts.push(...unsent);
    proof.transactions = proof.transactions.filter(entry => !unsent.includes(entry));
    save();
  }
}
assert(proof.transactions.every(entry => entry.hash),
  'An attempted send has no acknowledged hash; inspect its signer and nonce before continuing');

async function fund(transactionCount) {
  const {defaultFees: fees} = await rpc('sim_getFeeConfig', []);
  assert(fees?.distribution, 'Studio fee configuration missing');
  const fee = BigInt(fees.feeValue);
  assert(fee >= 0n && fee <= 1_000_000_000_000_000n, 'Studio quote exceeds demo budget');
  deploymentFees = fees;
  const account = createAccount();
  const amount = 10_000_000_000_000_000;
  const required = fee * BigInt(transactionCount);
  let balance = BigInt(await rpc('eth_getBalance', [account.address, 'latest']));
  for (let attempt = 0; balance < required && attempt < 2; attempt++) {
    try {
      const response = await fetch('https://studio.genlayer.com/api', {
        method: 'POST', headers: {'content-type': 'application/json'},
        body: JSON.stringify({jsonrpc: '2.0', id: 1, method: 'sim_fundAccount', params: [account.address, amount]}),
        signal: AbortSignal.timeout(25000),
      });
      const reply = await response.json();
      if (!response.ok || reply.error) {
        console.log('Studio faucet status', response.status, reply.error?.code ?? '');
      }
    } catch {
      console.log('Checking balance after an unconfirmed faucet response');
    }
    balance = BigInt(await rpc('eth_getBalance', [account.address, 'latest']));
  }
  assert(balance >= required, 'Studio faucet balance does not cover the quoted test fees');
  proof.test_faucets ??= [];
  proof.test_faucets.push({address: account.address, verified_balance_wei: String(balance)});
  save();
  return account;
}

const cases = [
  {name: 'baseline', step: 'baseline', commit: proof.source_commit,
    counts: {A:10, B:9, C:8, AB:5, AC:4, BC:3}, triple: [0,3], union: [15,18]},
  {name: 'revised', step: 'revised-clarified', commit: proof.revised_commit ?? process.env.REVISED_COMMIT,
    counts: {A:10, B:9, C:8, AB:5, AC:6, BC:5}, triple: [3,5], union: [14,16]},
];
assert.match(cases[1].commit ?? '', /^[a-f0-9]{40}$/, 'Set REVISED_COMMIT to the published fixture revision');
proof.revised_commit = cases[1].commit;
const completedSteps = new Set(proof.transactions.map(entry => entry.step));
const pending = ['deploy', ...cases.map(test => test.step)].filter(step => !completedSteps.has(step));
const account = verifyOnly || !pending.length ? null : await fund(pending.length);
proof.address = (await transaction('deploy', account, 'deploy', [])).address;
proof.source = await source(proof.address);
save();

function checkWitness(cells, counts, population, mask, total) {
  assert.equal(cells.length, 8);
  assert(cells.every(n => Number.isInteger(n) && n >= 0));
  assert.equal(cells.reduce((a, b) => a + b, 0), population);
  for (const [metric, bits] of Object.entries({A:4, B:2, C:1, AB:6, AC:5, BC:3})) {
    const count = cells.reduce((sum, n, i) => sum + ((i & bits) === bits ? n : 0), 0);
    assert.equal(count, counts[metric]);
  }
  assert.equal(cells.reduce((sum, n, i) => sum + (mask & (1 << i) ? n : 0), 0), total);
}

for (const test of cases) {
  const body = fs.readFileSync('fixtures/' + test.name + '.json');
  const population = JSON.parse(body).population;
  const coordinate = 'mahdiaqal/cohort-overlap-bounds/' + test.commit + '/fixtures/' + test.name + '.json';
  const commitment = sha(body);
  assert.equal((await transaction(test.step, account, 'index_report', [coordinate, commitment])).result, commitment);
  const {model, ...evidence} = await read(proof.address, 'get_report', [commitment]);
  proof.reports[test.name] = {model, evidence};
  save();
  assert.deepEqual(evidence, {
    url: 'https://raw.githubusercontent.com/' + coordinate, sha256: commitment,
    text: body.toString('utf8'), population, counts: test.counts,
  });
  assert.equal(model.status, 'READY');
  for (const [name, mask] of [['triple', 128], ['union', 254]]) {
    const result = await read(proof.address, 'query', [commitment, mask]);
    assert.equal(result.status, 'READY');
    assert.deepEqual([result.minimum, result.maximum], test[name]);
    checkWitness(result.minimum_cells, test.counts, population, mask, result.minimum);
    checkWitness(result.maximum_cells, test.counts, population, mask, result.maximum);
    proof.reports[test.name][name] = result;
    save();
  }
}
proof.verified = true;
save();
console.log('Verified exact headcounts, four sharp bounds, and eight feasible witnesses');
