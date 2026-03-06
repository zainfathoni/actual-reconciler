#!/usr/bin/env node
/**
 * Import transactions to Actual Budget
 * Usage: node import-transactions.mjs --account "My Account" --file transactions.json [--dry-run]
 * 
 * transactions.json format:
 * [
 *   { "date": "2026-01-21", "payee": "Store Name", "amount": -145000, "category": "groceries", "notes": "optional" },
 *   ...
 * ]
 * 
 * Category mapping is loaded from categories.json in the project root.
 * See categories.example.json for the expected format.
 */
import * as api from '@actual-app/api';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { parseArgs } from 'util';
import { connectActual } from './config.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));

const { values: args } = parseArgs({
  options: {
    account: { type: 'string', short: 'a' },
    file: { type: 'string', short: 'f' },
    'dry-run': { type: 'boolean', short: 'd' },
    force: { type: 'boolean' },
  }
});

if (!args.account || !args.file) {
  console.error('Usage: node import-transactions.mjs --account "My Account" --file transactions.json [--dry-run]');
  process.exit(1);
}

// Load category mapping from categories.json
let CATEGORIES = {};
const categoriesPath = resolve(__dirname, '..', 'categories.json');
try {
  CATEGORIES = JSON.parse(readFileSync(categoriesPath, 'utf8'));
} catch (e) {
  console.warn('⚠️  No categories.json found — all transactions will be uncategorized.');
  console.warn('   Copy categories.example.json to categories.json and fill in your category UUIDs.\n');
}

// Convert local currency to API amount
// Actual Budget stores amounts as integers. For IDR: Rupiah / 10 = API amount.
// Adjust the divisor for your currency if needed.
const AMOUNT_DIVISOR = parseInt(process.env.ACTUAL_AMOUNT_DIVISOR || '10');
const toApiAmount = (amount) => Math.round(amount / AMOUNT_DIVISOR);

// Load transactions
const transactions = JSON.parse(readFileSync(args.file, 'utf8'));
console.log(`📋 Loaded ${transactions.length} transactions from ${args.file}\n`);

await connectActual(api);

const accounts = await api.getAccounts();
const account = accounts.find(a => a.name === args.account);

if (!account) {
  console.error(`❌ Account "${args.account}" not found`);
  await api.shutdown();
  process.exit(1);
}

console.log(`✅ Account: ${account.name}\n`);

// Get existing transactions to check for duplicates
const dates = [...new Set(transactions.map(t => t.date))];
const minDate = dates.sort()[0];
const maxDate = dates.sort().reverse()[0];

const existingQ = api.q('transactions')
  .filter({ account: account.id })
  .filter({ date: { $gte: minDate } })
  .filter({ date: { $lte: maxDate } })
  .select(['id', 'date', 'amount']);

const existingResult = await api.runQuery(existingQ);
const existing = existingResult.data || [];

if (args['dry-run']) {
  console.log('🔍 DRY RUN MODE\n');
}

let imported = 0;
let skipped = 0;

for (const tx of transactions) {
  const apiAmount = toApiAmount(tx.amount);
  
  // Check for duplicate (same date + similar amount)
  const isDuplicate = existing.some(e => 
    e.date === tx.date && Math.abs(e.amount - apiAmount) < 10
  );

  if (isDuplicate && !args.force) {
    console.log(`⏭️  SKIP: ${tx.date} | ${tx.payee} | ${tx.amount.toLocaleString()}`);
    skipped++;
    continue;
  }

  const categoryId = CATEGORIES[tx.category] || null;
  console.log(`${args['dry-run'] ? '🔍' : '➕'} ${tx.date} | ${tx.payee} | ${tx.amount.toLocaleString()} | ${tx.category || 'uncategorized'}`);

  if (!args['dry-run']) {
    await api.addTransactions(account.id, [{
      date: tx.date,
      amount: apiAmount,
      payee_name: tx.payee,
      category: categoryId,
      notes: tx.notes || '',
      cleared: true,
    }]);
  }
  imported++;
}

console.log(`\n${'='.repeat(50)}`);
console.log(`✅ ${args['dry-run'] ? 'Would import' : 'Imported'}: ${imported}`);
console.log(`⏭️  Skipped: ${skipped}`);

await api.shutdown();
