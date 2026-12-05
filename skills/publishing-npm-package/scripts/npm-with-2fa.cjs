#!/usr/bin/env node
/**
 * Run an npm command and, when npm demands a human second factor, hold the
 * terminal open long enough for the human to satisfy it.
 *
 * Why this exists: npm's WebAuthn / security-key challenge is a one-shot URL
 * that expires in a few minutes, and the one-time token it yields is only
 * released to whoever polls the companion `doneUrl`. Doing that by hand means
 * race conditions and copy-paste mistakes. This script prints the URL, polls
 * correctly (retry-after is in SECONDS, not milliseconds), and re-runs the
 * original command with the token attached.
 *
 * Usage:
 *   node npm-with-2fa.cjs -- stage approve <stage-id> --json
 *   node npm-with-2fa.cjs -- trust github @scope/pkg --file publish.yml --repo o/r --allow-publish
 *
 * Env:
 *   NPM_CLI        absolute path to npm-cli.js (skips discovery)
 *   NPM_2FA_WAIT   seconds to wait for the human (default 240)
 *
 * Exit codes: 0 success, 1 npm failed, 2 bad usage, 3 human never confirmed.
 */
'use strict';

const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const WAIT_SECONDS = Number(process.env.NPM_2FA_WAIT || 240);
const POLL_CAP_MS = 10_000;

const argv = process.argv.slice(2);
const npmArgs = argv[0] === '--' ? argv.slice(1) : argv;
if (npmArgs.length === 0) {
  console.error('usage: node npm-with-2fa.cjs -- <npm args...>');
  process.exit(2);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Prefer the npm that ships next to this node binary, so the caller does not
 *  have to care which npm is on PATH (or whether PATH was rewritten). */
function resolveNpm() {
  if (process.env.NPM_CLI) {
    return { cmd: process.execPath, args: [process.env.NPM_CLI] };
  }
  const sibling = path.join(
    path.dirname(process.execPath),
    'node_modules',
    'npm',
    'bin',
    'npm-cli.js',
  );
  if (fs.existsSync(sibling)) {
    return { cmd: process.execPath, args: [sibling] };
  }
  // Windows cannot exec a .cmd without a shell; scoped package names and file
  // paths used here contain no spaces, so plain shell spawning is safe enough.
  return {
    cmd: process.platform === 'win32' ? 'npm.cmd' : 'npm',
    args: [],
    shell: process.platform === 'win32',
  };
}

function runNpm(extra) {
  const npm = resolveNpm();
  const res = spawnSync(npm.cmd, [...npm.args, ...npmArgs, ...extra], {
    encoding: 'utf8',
    shell: npm.shell === true,
    env: process.env,
  });
  return {
    code: res.status === null ? 1 : res.status,
    out: `${res.stdout || ''}${res.stderr || ''}`,
  };
}

/** The URLs appear in both --json and human output; regexing works for both. */
function findChallenge(text) {
  const authUrl = text.match(/https:\/\/www\.npmjs\.com\/auth\/cli\/[0-9a-f-]{36}/);
  const doneUrl = text.match(/https:\/\/registry\.npmjs\.org\/-\/v1\/done\?authId=[0-9a-f-]{36}/);
  if (!authUrl || !doneUrl) return null;
  return { authUrl: authUrl[0], doneUrl: doneUrl[0] };
}

async function waitForToken(doneUrl, deadline) {
  while (Date.now() < deadline) {
    let res;
    try {
      res = await fetch(doneUrl, { redirect: 'manual' });
    } catch {
      await sleep(2000);
      continue;
    }
    if (res.status === 200) {
      const text = (await res.text()).trim();
      try {
        const parsed = JSON.parse(text);
        return parsed.token || parsed.otp || text;
      } catch {
        return text;
      }
    }
    // npm-profile does `+retry-after * 1000`; treating it as milliseconds
    // hammers the endpoint and earns a 403.
    const raw = Number(res.headers.get('retry-after') || 3);
    const seconds = Number.isFinite(raw) && raw > 0 ? raw : 3;
    await sleep(Math.min(seconds, POLL_CAP_MS / 1000) * 1000);
  }
  return null;
}

(async () => {
  console.log(`npm arguments: ${npmArgs.join(' ')}`);
  const first = runNpm([]);
  if (first.code === 0) {
    console.log('completed without a second factor');
    console.log(first.out.trim());
    process.exit(0);
  }

  const challenge = findChallenge(first.out);
  if (!challenge) {
    console.log('npm failed without offering a second-factor challenge');
    console.log(first.out.trim());
    process.exit(1);
  }

  console.log('');
  console.log(`AUTH_URL=${challenge.authUrl}`);
  console.log('');
  console.log(`Open that URL and confirm the security key. It expires in about ${WAIT_SECONDS} seconds.`);
  console.log('Waiting...');

  const token = await waitForToken(challenge.doneUrl, Date.now() + WAIT_SECONDS * 1000);
  if (!token) {
    console.log('TIMEOUT: the human never confirmed; nothing was changed.');
    process.exit(3);
  }

  console.log(`token acquired (${token.length} chars), re-running the command`);
  const second = runNpm([`--otp=${token}`]);
  console.log(second.out.trim());
  process.exit(second.code === 0 ? 0 : 1);
})();
