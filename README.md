# actual-reconcile

CLI scripts to reconcile bank statements (PDF) with [Actual Budget](https://actualbudget.org/) using the [`@actual-app/api`](https://www.npmjs.com/package/@actual-app/api).

Built for Bank Jago (Indonesia) but works with any bank — just parse your statement into the expected JSON format.

## Setup

```bash
# Clone and install
git clone https://github.com/zainfathoni/actual-reconcile.git
cd actual-reconcile
npm install

# Configure
cp .env.example .env        # Fill in your Actual Budget server details
cp categories.example.json categories.json  # Map your category names to UUIDs
```

### Finding your Sync ID

In Actual Budget, go to **Settings → Show advanced settings → Sync ID**. Copy the UUID.

### Finding category UUIDs

You can use the `@actual-app/api` to list categories:

```javascript
import * as api from '@actual-app/api';
// ... init and connect ...
const categories = await api.getCategories();
console.log(categories);
```

## Scripts

### 1. Check Account

View transactions and balance for an account in a date range:

```bash
node scripts/check-account.mjs \
  --account "My Account" \
  --from 2026-01-01 \
  --to 2026-01-31 \
  --expected-balance 1012744  # optional: compare with statement
```

### 2. Import Transactions

Import parsed transactions from a JSON file:

```bash
# Preview first (dry run)
node scripts/import-transactions.mjs \
  --account "My Account" \
  --file transactions.json \
  --dry-run

# Actually import
node scripts/import-transactions.mjs \
  --account "My Account" \
  --file transactions.json
```

**Transaction JSON format:**

```json
[
  {
    "date": "2026-01-21",
    "payee": "Store Name",
    "amount": -145000,
    "category": "groceries",
    "notes": "optional note"
  }
]
```

- `amount`: negative for outflows, positive for inflows (in your local currency)
- `category`: must match a key in your `categories.json`
- Duplicate detection: skips transactions with same date + similar amount (use `--force` to override)

### 3. Fix Amount

Fix a transaction amount to match the bank statement exactly:

```bash
# By transaction ID
node scripts/fix-amount.mjs --id <transaction-id> --amount -299700

# By account + date + old amount (auto-finds the transaction)
node scripts/fix-amount.mjs \
  --account "My Account" \
  --date 2026-02-13 \
  --old-amount -300000 \
  --new-amount -299700
```

### 4. Mark Reconciled

Lock all transactions in a period (prevents accidental edits):

```bash
# Preview first
node scripts/mark-reconciled.mjs \
  --account "My Account" \
  --from 2026-01-01 \
  --to 2026-01-31 \
  --dry-run

# Lock them
node scripts/mark-reconciled.mjs \
  --account "My Account" \
  --from 2026-01-01 \
  --to 2026-01-31
```

## Reconciliation Workflow

The full end-to-end process:

1. **Parse your bank statement** (PDF → JSON) — extract transactions with date, payee, amount, and running balance
2. **Check current state** — `check-account.mjs` to see what's already in Actual Budget
3. **Import missing transactions** — `import-transactions.mjs --dry-run` first, then for real
4. **Verify balances** — compare running balances between statement and AB
5. **Fix discrepancies** — `fix-amount.mjs` for any rounding differences
6. **Mark reconciled** — `mark-reconciled.mjs` to lock everything

## Amount Conversion

Actual Budget stores amounts as integers. The `ACTUAL_AMOUNT_DIVISOR` environment variable controls the conversion:

| Currency | Divisor | Example |
|----------|---------|---------|
| IDR | 10 | Rp 145,000 → API amount 14,500 |
| USD/EUR | 1 | $14.50 → API amount 1450 (cents) |

Set `ACTUAL_AMOUNT_DIVISOR=1` if your currency doesn't need scaling beyond what Actual already does.

## Requirements

- Node.js 18+
- Self-hosted [Actual Budget](https://actualbudget.org/) server
- `@actual-app/api` package

## License

MIT
