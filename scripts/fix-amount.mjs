#!/usr/bin/env node
/**
 * Fix transaction amount to match bank statement
 * Usage: node fix-amount.mjs --id <transaction-id> --amount <exact-amount>
 *    or: node fix-amount.mjs --account "My Account" --date 2026-02-13 --old-amount -300000 --new-amount -299700
 */
import * as api from '@actual-app/api';
import { parseArgs } from 'util';
import { connectActual } from './config.mjs';

const AMOUNT_DIVISOR = parseInt(process.env.ACTUAL_AMOUNT_DIVISOR || '10');

const { values: args } = parseArgs({
  options: {
    id: { type: 'string' },
    account: { type: 'string', short: 'a' },
    date: { type: 'string', short: 'd' },
    'old-amount': { type: 'string' },
    'new-amount': { type: 'string' },
    amount: { type: 'string' },
  }
});

await connectActual(api);

let txId = args.id;
let newAmountRaw = parseInt(args.amount || args['new-amount']);

// If no direct ID, find by account/date/amount
if (!txId && args.account && args.date && args['old-amount']) {
  const accounts = await api.getAccounts();
  const account = accounts.find(a => a.name === args.account);
  
  if (!account) {
    console.error(`❌ Account "${args.account}" not found`);
    await api.shutdown();
    process.exit(1);
  }

  const oldAmountApi = Math.round(parseInt(args['old-amount']) / AMOUNT_DIVISOR);
  
  const txQ = api.q('transactions')
    .filter({ account: account.id })
    .filter({ date: args.date })
    .select(['id', 'date', 'amount', 'payee']);

  const txResult = await api.runQuery(txQ);
  const matching = (txResult.data || []).filter(t => 
    Math.abs(t.amount - oldAmountApi) < 10
  );

  if (matching.length === 0) {
    console.error(`❌ No transaction found on ${args.date} with amount ~${args['old-amount']}`);
    await api.shutdown();
    process.exit(1);
  }

  if (matching.length > 1) {
    console.error(`⚠️  Multiple transactions found. Please specify --id:`);
    for (const t of matching) {
      console.log(`   ${t.id}: ${(t.amount * AMOUNT_DIVISOR).toLocaleString()}`);
    }
    await api.shutdown();
    process.exit(1);
  }

  txId = matching[0].id;
  console.log(`Found transaction: ${txId}`);
}

if (!txId || isNaN(newAmountRaw)) {
  console.error('Usage: node fix-amount.mjs --id <tx-id> --amount <amount>');
  console.error('   or: node fix-amount.mjs --account "My Account" --date 2026-02-13 --old-amount -300000 --new-amount -299700');
  await api.shutdown();
  process.exit(1);
}

// Get current transaction
const currentQ = api.q('transactions')
  .filter({ id: txId })
  .select(['id', 'date', 'amount', 'payee', 'account']);

const currentResult = await api.runQuery(currentQ);
const current = currentResult.data?.[0];

if (!current) {
  console.error(`❌ Transaction ${txId} not found`);
  await api.shutdown();
  process.exit(1);
}

const oldAmountDisplay = current.amount * AMOUNT_DIVISOR;
const newAmountApi = Math.round(newAmountRaw / AMOUNT_DIVISOR);

console.log(`\n📝 Updating transaction ${txId}`);
console.log(`   Date:       ${current.date}`);
console.log(`   Old amount: ${oldAmountDisplay.toLocaleString()}`);
console.log(`   New amount: ${newAmountRaw.toLocaleString()}`);
console.log(`   Difference: ${(newAmountRaw - oldAmountDisplay).toLocaleString()}`);

await api.updateTransaction(txId, { amount: newAmountApi });
console.log(`\n✅ Transaction updated!`);

// Show new balance
const accounts = await api.getAccounts();
const account = accounts.find(a => a.id === current.account);

if (account) {
  const allTxQ = api.q('transactions').filter({ account: account.id }).select(['amount']);
  const allTxResult = await api.runQuery(allTxQ);
  let total = 0;
  for (const t of allTxResult.data || []) total += t.amount;
  console.log(`📊 New ${account.name} balance: ${(total * AMOUNT_DIVISOR).toLocaleString()}`);
}

await api.shutdown();
