// Copyright (c) 2026 Srinivas Chaturvedula

/**
 * The portable install's conf file.
 *
 * A container is configured by compose's environment and by `setup.py`; a
 * portable install has neither, so its installer writes a small JSON file and
 * the shortcut points `SNOWTEST_CONFIG` at it. The file is the lowest layer that
 * can change anything: flags beat the environment, the environment beats this
 * file, and this file beats the defaults.
 *
 * Four keys, and only four. An unknown key is a typo, and a typo in a file the
 * person cannot see is worse than a refusal to start — the same reason an
 * unknown flag fails instead of being ignored.
 */

import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

export interface PortableConf {
  /** 1-65535. The installer asks for it and writes 3030 by default. */
  port?: number;
  /** Bind address. The installer writes 127.0.0.1 so nothing leaves the machine. */
  host?: string;
  /** Where DuckDB files and the fidelity ledger live. */
  dataDir?: string;
  /** Where stage files live. Derived as `<dataDir>/stages` when it is not given. */
  stageRoot?: string;
}

export interface LoadedPortableConf {
  /** Absolute path of the file that was read. */
  path: string;
  conf: PortableConf;
}

const KEYS = ['port', 'host', 'dataDir', 'stageRoot'] as const;
const KNOWN = new Set<string>(KEYS);

function fail(path: string, message: string): never {
  throw new Error(`SNOWTEST_CONFIG (${path}): ${message}`);
}

/** `SNOWTEST_CONFIG` as an absolute path, or null when the install is not portable. */
export function portableConfPath(env: NodeJS.ProcessEnv = process.env): string | null {
  const value = env.SNOWTEST_CONFIG?.trim();
  return value ? resolve(value) : null;
}

/**
 * Read and check the conf file, or null when there is none.
 *
 * A file that exists and cannot be used is a start-up error, never a silent
 * fallback to in-memory data: the person installed this to keep their databases
 * in a folder, and running without one would quietly lose them.
 */
export function loadPortableConf(env: NodeJS.ProcessEnv = process.env): LoadedPortableConf | null {
  const path = portableConfPath(env);
  if (path === null) return null;

  let raw: string;
  try {
    raw = readFileSync(path, 'utf8');
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    fail(path, `could not be read (${detail})`);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    fail(path, `is not valid JSON (${detail})`);
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    fail(path, 'must be a JSON object');
  }

  const record = parsed as Record<string, unknown>;
  const unknown = Object.keys(record).filter((key) => !KNOWN.has(key));
  if (unknown.length > 0) {
    fail(path, `has no such key '${unknown[0]}'; the keys are ${KEYS.join(', ')}`);
  }

  const conf: PortableConf = {};
  const base = dirname(path);

  if ('port' in record) {
    const value = record.port;
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 65535) {
      fail(path, `port must be a whole number between 1 and 65535, got ${JSON.stringify(value)}`);
    }
    conf.port = value;
  }

  for (const key of ['host', 'dataDir', 'stageRoot'] as const) {
    if (!(key in record)) continue;
    const value = record[key];
    if (typeof value !== 'string' || value.trim().length === 0) {
      fail(path, `${key} must be a non-empty string, got ${JSON.stringify(value)}`);
    }
    // A relative path means "beside this file", so a folder copied to another
    // drive - or a USB stick - keeps its data with it.
    conf[key] = key === 'host' ? value.trim() : resolve(base, value.trim());
  }

  if (conf.stageRoot === undefined && conf.dataDir !== undefined) {
    conf.stageRoot = join(conf.dataDir, 'stages');
  }

  return { path, conf };
}
