// Copyright (c) 2026 Srinivas Chaturvedula

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { loadPortableConf, portableConfPath } from '../src/config/portable.js';
import { DEFAULTS, loadConfig } from '../src/config/server-config.js';

const saved = { ...process.env };
const made: string[] = [];

function scratch(): string {
  const dir = mkdtempSync(join(tmpdir(), 'snowtest-portable-'));
  made.push(dir);
  return dir;
}

/** Write a conf file in a fresh folder and point SNOWTEST_CONFIG at it. */
function withConf(body: unknown, name = 'snowtest.conf'): string {
  const path = join(scratch(), name);
  writeFileSync(path, typeof body === 'string' ? body : JSON.stringify(body, null, 2));
  process.env.SNOWTEST_CONFIG = path;
  return path;
}

afterEach(() => {
  process.env = { ...saved };
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('the portable conf file', () => {
  it('is absent when SNOWTEST_CONFIG is unset or blank', () => {
    delete process.env.SNOWTEST_CONFIG;
    expect(portableConfPath()).toBeNull();
    expect(loadPortableConf()).toBeNull();

    process.env.SNOWTEST_CONFIG = '   ';
    expect(portableConfPath()).toBeNull();
    expect(loadPortableConf()).toBeNull();
  });

  it('reads the four keys and resolves paths beside the file', () => {
    const path = withConf({
      port: 4040,
      host: ' 127.0.0.1 ',
      dataDir: 'data',
      stageRoot: 'stages',
    });

    const loaded = loadPortableConf();
    expect(loaded?.path).toBe(path);
    expect(loaded?.conf).toEqual({
      port: 4040,
      host: '127.0.0.1',
      dataDir: resolve(path, '..', 'data'),
      stageRoot: resolve(path, '..', 'stages'),
    });
  });

  it('leaves an absolute path exactly where it points', () => {
    const dataDir = join(scratch(), 'elsewhere');
    withConf({ dataDir });

    expect(loadPortableConf()?.conf.dataDir).toBe(dataDir);
  });

  it('derives the stage root from the data folder when it is not given', () => {
    const path = withConf({ dataDir: 'data' });

    expect(loadPortableConf()?.conf.stageRoot).toBe(join(resolve(path, '..', 'data'), 'stages'));
  });

  it('refuses a file it cannot read, naming the path', () => {
    const path = join(scratch(), 'missing.conf');
    process.env.SNOWTEST_CONFIG = path;

    expect(() => loadPortableConf()).toThrow(/SNOWTEST_CONFIG/);
    expect(() => loadPortableConf()).toThrow(/could not be read/);
  });

  it('refuses a file that is not JSON, and one that is not an object', () => {
    withConf('port = 3030');
    expect(() => loadPortableConf()).toThrow(/is not valid JSON/);

    withConf('[3030]');
    expect(() => loadPortableConf()).toThrow(/must be a JSON object/);

    withConf('"3030"');
    expect(() => loadPortableConf()).toThrow(/must be a JSON object/);
  });

  it('refuses an unknown key instead of ignoring it', () => {
    withConf({ port: 3030, datadir: 'data' });
    expect(() => loadPortableConf()).toThrow(/no such key 'datadir'/);
  });

  it('refuses a port outside 1-65535', () => {
    for (const port of [0, 65536, 3.5, '3030', -1]) {
      withConf({ port });
      expect(() => loadPortableConf(), String(port)).toThrow(/port must be a whole number/);
    }
  });

  it('refuses an empty path', () => {
    for (const value of ['', '   ', 42, null]) {
      withConf({ dataDir: value });
      expect(() => loadPortableConf(), String(value)).toThrow(/dataDir must be a non-empty string/);
    }
  });
});

describe('portable configuration in the server', () => {
  it('sits between the defaults and the environment, and below the flags', () => {
    withConf({ port: 4040, host: '127.0.0.1', dataDir: 'data' });

    const fromFile = loadConfig();
    expect(fromFile.port).toBe(4040);
    expect(fromFile.host).toBe('127.0.0.1');

    process.env.SNOWTEST_PORT = '5050';
    process.env.SNOWTEST_HOST = '0.0.0.0';
    expect(loadConfig().port).toBe(5050);
    expect(loadConfig().host).toBe('0.0.0.0');

    const fromFlag = loadConfig({ port: 6060, host: '10.0.0.1' });
    expect(fromFlag.port).toBe(6060);
    expect(fromFlag.host).toBe('10.0.0.1');
  });

  it('takes the data folder from the file, and the environment over it', () => {
    const path = withConf({ dataDir: 'data' });
    expect(loadConfig().dataDir).toBe(resolve(path, '..', 'data'));

    const elsewhere = join(scratch(), 'env-data');
    process.env.SNOWTEST_DATA_DIR = elsewhere;
    expect(loadConfig().dataDir).toBe(elsewhere);
  });

  it('puts stage files under the data folder unless told otherwise', () => {
    const path = withConf({ dataDir: 'data' });
    const expected = join(resolve(path, '..', 'data'), 'stages');
    expect(loadConfig().stageRoot).toBe(expected);

    const staged = join(scratch(), 'env-stages');
    process.env.SNOWTEST_STAGE_ROOT = staged;
    expect(loadConfig().stageRoot).toBe(staged);
  });

  it('reports the conf file it is running from', () => {
    expect(loadConfig().portable).toBeNull();

    const path = withConf({ port: 3030 });
    expect(loadConfig().portable).toBe(path);
  });

  it('leaves a container run exactly as it was', () => {
    delete process.env.SNOWTEST_CONFIG;
    delete process.env.SNOWTEST_PORT;
    delete process.env.SNOWTEST_DATA_DIR;
    delete process.env.SNOWTEST_STAGE_ROOT;

    const config = loadConfig();
    expect(config.port).toBe(DEFAULTS.port);
    expect(config.host).toBe(DEFAULTS.host);
    expect(config.dataDir).toBe(DEFAULTS.dataDir);
    expect(config.stageRoot).toBeNull();
    expect(config.portable).toBeNull();
  });
});
