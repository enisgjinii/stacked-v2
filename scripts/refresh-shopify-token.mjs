#!/usr/bin/env node
/**
 * Fetches a fresh Shopify client-credentials access token, writes it to .env,
 * and optionally syncs it to Vercel (env var + redeploy).
 *
 * Usage:
 *   node scripts/refresh-shopify-token.mjs           # update .env only
 *   node scripts/refresh-shopify-token.mjs --vercel  # also update Vercel + redeploy
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const ENV_PATH = resolve(ROOT, '.env');
const LOG_PATH = resolve(ROOT, 'token-refresh.log');

const SYNC_VERCEL = process.argv.includes('--vercel');

// ── Helpers ──────────────────────────────────────────────────────────────────

function log(msg) {
  const line = `[${new Date().toISOString()}] ${msg}`;
  console.log(line);
  try {
    const prev = (() => {
      try { return readFileSync(LOG_PATH, 'utf8'); } catch { return ''; }
    })();
    // Keep last 500 lines max to avoid unbounded log growth
    const lines = prev.split('\n').filter(Boolean);
    const trimmed = lines.slice(-499).concat(line).join('\n') + '\n';
    writeFileSync(LOG_PATH, trimmed, 'utf8');
  } catch { /* log file is non-critical */ }
}

/** Parse a .env file into a plain object (no external deps). */
function parseEnv(content) {
  const map = {};
  for (const raw of content.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const idx = line.indexOf('=');
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    const val = line.slice(idx + 1).trim().replace(/^['"]|['"]$/g, '');
    map[key] = val;
  }
  return map;
}

/** Write a single key back into a .env file string (preserve other lines). */
function setEnvKey(content, key, value) {
  const pattern = new RegExp(`^${key}=.*`, 'm');
  return pattern.test(content)
    ? content.replace(pattern, `${key}=${value}`)
    : content.replace(/\n?$/, `\n${key}=${value}\n`);
}

// ── Token fetch ───────────────────────────────────────────────────────────────

async function fetchToken(shop, clientId, clientSecret) {
  const url = `https://${shop}.myshopify.com/admin/oauth/access_token`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: clientId,
      client_secret: clientSecret,
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Token request failed (${res.status}): ${body}`);
  }

  const payload = await res.json();
  if (!payload?.access_token) throw new Error('access_token missing from response');
  return payload;
}

// ── Local .env update ─────────────────────────────────────────────────────────

function updateLocalEnv(token) {
  const content = readFileSync(ENV_PATH, 'utf8');
  const updated = setEnvKey(content, 'SHOPIFY_ADMIN_ACCESS_TOKEN', token);
  writeFileSync(ENV_PATH, updated, 'utf8');
  log('✓ Updated .env (SHOPIFY_ADMIN_ACCESS_TOKEN)');
}

// ── Vercel env + redeploy ─────────────────────────────────────────────────────

function updateVercel(token) {
  log('Updating Vercel environment variable...');

  // Remove existing value first (ignore error if it doesn't exist)
  try {
    execSync('vercel env rm SHOPIFY_ADMIN_ACCESS_TOKEN production --yes', {
      cwd: ROOT,
      stdio: 'pipe',
    });
  } catch { /* not set yet — that's fine */ }

  // Add new value (pipe token via stdin to avoid shell-injection risk)
  const input = Buffer.from(token + '\n');
  execSync('vercel env add SHOPIFY_ADMIN_ACCESS_TOKEN production', {
    cwd: ROOT,
    input,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  log('✓ Updated Vercel env var (production)');

  // Trigger a new production deployment to pick up the updated env var
  log('Triggering Vercel production redeploy...');
  execSync('vercel deploy --prod --yes', {
    cwd: ROOT,
    stdio: 'inherit',
  });
  log('✓ Vercel redeploy triggered');
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  log('=== Shopify token refresh started ===');

  // Read credentials from .env (never hardcode secrets in scripts)
  let envContent;
  try {
    envContent = readFileSync(ENV_PATH, 'utf8');
  } catch {
    throw new Error(`.env not found at ${ENV_PATH}`);
  }

  const env = parseEnv(envContent);

  const rawShop = env.SHOPIFY_SHOP ?? '';
  const shop = rawShop.replace(/^https?:\/\//, '').replace(/\/$/, '').replace(/\.myshopify\.com$/, '');
  const clientId = env.SHOPIFY_CLIENT_ID;
  const clientSecret = env.SHOPIFY_CLIENT_SECRET;

  if (!shop || !clientId || !clientSecret) {
    throw new Error('SHOPIFY_SHOP, SHOPIFY_CLIENT_ID, and SHOPIFY_CLIENT_SECRET must all be set in .env');
  }

  const { access_token, expires_in } = await fetchToken(shop, clientId, clientSecret);
  log(`✓ Received new token (expires_in=${expires_in}s)`);

  updateLocalEnv(access_token);

  if (SYNC_VERCEL) {
    updateVercel(access_token);
  } else {
    log('Skipping Vercel sync (pass --vercel to enable)');
  }

  log('=== Token refresh complete ===');
}

main().catch((err) => {
  const msg = `ERROR: ${err.message}`;
  console.error(msg);
  try {
    const prev = (() => { try { return readFileSync(LOG_PATH, 'utf8'); } catch { return ''; } })();
    writeFileSync(LOG_PATH, prev + `[${new Date().toISOString()}] ${msg}\n`, 'utf8');
  } catch { /* non-critical */ }
  process.exit(1);
});
