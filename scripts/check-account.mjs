#!/usr/bin/env node
/**
 * Check account state in Actual Budget
 * Usage: node check-account.mjs --account "My Account" --from 2026-01-01 --to 2026-01-31 [--expected-balance 1012744]
 */
import * as api from '@actual-app/api';
import { parseArgs } from 'util';
import { connectActual } from './config.mjs';

const { values: args } = parseArgs({
  options: {
    account: { type: 'string', short: 'a' },
    from: { type: 'string', short: 'f' },
    to: { type: 'string', short: 't' },
    'expected-balance': { type: 'string', short: 'e' },
  }
});

if (!args.account || !args.from || !args.to) {
  console.error('Usage: node check-account.mjs --account "My Account" --from 2026-01-01 --to 2026-01-31');
  process.exit(1);
}

await connectActual(api);

const accounts = await api.getAccounts();
const account = accounts.find(a => a.name === args.account);

if (!account) {
  console.error(`❌ Account "${args.account}" not found`);
  console.log('Available:', accounts.map(a => a.name).join(', '));
  await api.shutdown();
  process.exit(1);
}

console.log(`✅ Account: ${account.name} (${account.id})\n`);

// Get transactions in period
const txQ = api.q('transactions')
  .filter({ account: account.id })
  .filter({ date: { $gte: args.from } })
  .filter({ date: { $lte: args.to } })
  .select(['id', 'date', 'amount', 'payee', 'notes', 'cleared', 'reconciled'])
  .orderBy({ date: 'asc' });

const txResult = await api.runQuery(txQ);
const transactions = txResult.data || [];

// Get payees
const payeesQ = api.q('payees').select(['id', 'name']);
const payeesResult = await api.runQuery(payeesQ);
const payees = {};
for (const p of payeesResult.data || []) {
  payees[p.id] = p.name;
}

console.log(`📋 Transactions (${args.from} to ${args.to}): ${transactions.length}\n`);
console.log('Date       | Amount         | Status | Payee');
console.log('-'.repeat(70));

let periodTotal = 0;
for (const tx of transactions) {
  const amtRp = tx.amount * 10;
  periodTotal += tx.amount;
  const payeeName = (payees[tx.payee] || 'Unknown').substring(0, 25);
  const status = tx.reconciled ? '🔒' : (tx.cleared ? '✓' : ' ');
  console.log(`${tx.date} | Rp ${amtRp.toLocaleString().padStart(12)} | ${status}    | ${payeeName}`);
}

console.log('-'.repeat(70));

// Get total account balance
const allTxQ = api.q('transactions').filter({ account: account.id }).select(['amount']);
const allTxResult = await api.runQuery(allTxQ);
let totalBalance = 0;
for (const t of allTxResult.data || []) totalBalance += t.amount;

const totalBalanceRp = totalBalance * 10;
console.log(`\n📊 Total AB Balance: Rp ${totalBalanceRp.toLocaleString()}`);

if (args['expected-balance']) {
  const expected = parseInt(args['expected-balance']);
  const diff = totalBalanceRp - expected;
  console.log(`   Expected:         Rp ${expected.toLocaleString()}`);
  console.log(`   Difference:       Rp ${diff.toLocaleString()}`);
  if (Math.abs(diff) < 1000) {
    console.log('   ✅ Match (within Rp 1,000)');
  } else {
    console.log('   ⚠️  Discrepancy detected');
  }
}

await api.shutdown();
