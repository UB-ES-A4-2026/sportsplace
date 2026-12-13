import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';

test('#394: el guard del YAML real elige la URL exacta y rechaza entrada inválida antes del checkout', () => {
  const yaml = readFileSync(new URL('../../.github/workflows/smoke-render.yml', import.meta.url), 'utf8');
  const script = yaml.match(/node --input-type=module <<'NODE'\r?\n([\s\S]*?)\r?\n\s*NODE/)[1];
  const sha = 'a'.repeat(40);
  const runner = 'b'.repeat(40);
  for (const [branch, expected, actualRunner, url] of [
    ['main', sha, runner, 'https://sportsplace.onrender.com'],
    ['staging', sha, runner, 'https://sportsplace-pruebas.onrender.com'],
    ['dev', sha, runner, null], ['toString', sha, runner, null],
    ['main', 'abc1234', runner, null], ['main', `${sha}\n`, runner, null],
    ['main', sha, sha, null],
  ]) {
    const folder = mkdtempSync(join(tmpdir(), 'sportsplace-smoke-'));
    try {
      const file = join(folder, 'environment');
      const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
        encoding: 'utf8', windowsHide: true,
        env: { ...process.env, GITHUB_ENV: file, GITHUB_SHA: actualRunner, EXPECTED_COMMIT: expected, DEPLOYMENT_BRANCH: branch },
      });
      if (url) {
        assert.equal(result.status, 0, result.stderr);
        assert.equal(readFileSync(file, 'utf8'), `DEPLOY_URL=${url}\n`);
      } else {
        assert.notEqual(result.status, 0);
        assert.throws(() => readFileSync(file));
      }
    } finally {
      assert.equal(dirname(resolve(folder)), resolve(tmpdir()));
      rmSync(folder, { recursive: true, force: true });
    }
  }
});
