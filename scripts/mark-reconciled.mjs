#!/usr/bin/env node
/**
 * Mark transactions as reconciled (locked)
 * Usage: node mark-reconciled.mjs --account "My Account" --from 2026-01-01 --to 2026-01-31 [--dry-run]
 */
import * as api from '@actual-app/api';
import { parseArgs } from 'util';
import { connectActual } from './config.mjs';

const AMOUNT_DIVISOR = parseInt(process.env.ACTUAL_AMOUNT_DIVISOR || '10');

const { values: args } = parseArgs({
  options: {
    account: { type: 'string', short: 'a' },
    from: { type: 'string', short: 'f' },
    to: { type: 'string', short: 't' },
    'dry-run': { type: 'boolean', short: 'd' },
  }
});

if (!args.account || !args.from || !args.to) {
  console.error('Usage: node mark-reconciled.mjs --account "My Account" --from 2026-01-01 --to 2026-01-31');
  process.exit(1);
}

await connectActual(api);

const accounts = await api.getAccounts();
const account = accounts.find(a => a.name === args.account);

if (!account) {
  console.error(`❌ Account "${args.account}" not found`);
  await api.shutdown();
  process.exit(1);
}

// Get transactions in period
const txQ = api.q('transactions')
  .filter({ account: account.id })
  .filter({ date: { $gte: args.from } })
  .filter({ date: { $lte: args.to } })
  .select(['id', 'date', 'amount', 'payee', 'reconciled']);

const txResult = await api.runQuery(txQ);
const transactions = txResult.data || [];

// Get payees
const payeesQ = api.q('payees').select(['id', 'name']);
const payeesResult = await api.runQuery(payeesQ);
const payees = {};
for (const p of payeesResult.data || []) {
  payees[p.id] = p.name;
}

console.log(`Found ${transactions.length} transactions\n`);

if (args['dry-run']) {
  console.log('🔍 DRY RUN MODE\n');
}

let alreadyReconciled = 0;
let toReconcile = 0;

for (const tx of transactions) {
  const payeeName = (payees[tx.payee] || 'Unknown').substring(0, 25).padEnd(25);
  const amtDisplay = (tx.amount * AMOUNT_DIVISOR).toLocaleString();

  if (tx.reconciled) {
    alreadyReconciled++;
    console.log(`✅ ${tx.date} | ${payeeName} | ${amtDisplay.padStart(12)} | Already reconciled`);
  } else {
    toReconcile++;
    console.log(`☑️  ${tx.date} | ${payeeName} | ${amtDisplay.padStart(12)} | → Reconciling`);
    
    if (!args['dry-run']) {
      await api.updateTransaction(tx.id, { reconciled: true });
    }
  }
}

console.log(`\n${'='.repeat(50)}`);
console.log(`Already reconciled: ${alreadyReconciled}`);
console.log(`${args['dry-run'] ? 'Would reconcile' : 'Reconciled'}:     ${toReconcile}`);
console.log(`Total:              ${transactions.length}`);

if (!args['dry-run'] && toReconcile > 0) {
  console.log(`\n✅ All ${toReconcile} transactions marked as reconciled!`);
}

await api.shutdown();
