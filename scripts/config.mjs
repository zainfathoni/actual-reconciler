#!/usr/bin/env node
/**
 * Shared configuration for Actual Budget reconciliation scripts.
 * 
 * All settings are loaded from environment variables.
 * Copy .env.example to .env and fill in your values.
 */
import { readFileSync, mkdirSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

// Load .env from project root
const envPath = resolve(__dirname, '..', '.env');
try {
  const envContent = readFileSync(envPath, 'utf8');
  envContent.split('\n').forEach(line => {
    const match = line.match(/^([^#][^=]*)=(.*)$/);
    if (match) {
      const key = match[1].trim();
      const val = match[2].trim();
      if (!process.env[key]) process.env[key] = val;
    }
  });
} catch (e) {
  // .env is optional if env vars are set externally
}

export const config = {
  serverURL: process.env.ACTUAL_SERVER_URL,
  password: process.env.ACTUAL_PASSWORD,
  syncId: process.env.ACTUAL_SYNC_ID,
  filePassword: process.env.ACTUAL_FILE_PASSWORD || undefined,
  dataDir: process.env.ACTUAL_DATA_DIR || '/tmp/actual-reconcile',
};

// Validate required config
const missing = [];
if (!config.serverURL) missing.push('ACTUAL_SERVER_URL');
if (!config.password) missing.push('ACTUAL_PASSWORD');
if (!config.syncId) missing.push('ACTUAL_SYNC_ID');

if (missing.length > 0) {
  console.error(`❌ Missing required environment variables: ${missing.join(', ')}`);
  console.error('   Copy .env.example to .env and fill in your values.');
  process.exit(1);
}

/**
 * Initialize and connect to Actual Budget API.
 * Returns the api module (already connected).
 */
export async function connectActual(api) {
  mkdirSync(config.dataDir, { recursive: true });

  await api.init({
    dataDir: config.dataDir,
    serverURL: config.serverURL,
    password: config.password,
  });

  const downloadOpts = config.filePassword
    ? { password: config.filePassword }
    : undefined;

  await api.downloadBudget(config.syncId, downloadOpts);
  return api;
}
