/**
 * Copyright (c) 2025-2026 Huawei Technologies Co., Ltd.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { SQLiteCache } from '../../../src/core/sqliteCache';

let directory: string;
let cache: SQLiteCache;

beforeEach(async () => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pypto-cache-clear-'));
  vi.mocked(vscode.workspace.fs.createDirectory).mockImplementation(async uri => {
    fs.mkdirSync(uri.fsPath, { recursive: true });
  });
  vi.mocked(vscode.workspace.fs.readFile).mockImplementation(async uri => fs.readFileSync(uri.fsPath));
  vi.mocked(vscode.workspace.fs.writeFile).mockImplementation(async (uri, data) => {
    fs.writeFileSync(uri.fsPath, data);
  });
  vi.mocked(vscode.workspace.fs.delete).mockImplementation(async (uri, options) => {
    // Match FileSystemProvider.delete: a missing target must reject.
    fs.rmSync(uri.fsPath, { recursive: options?.recursive ?? false });
  });
  Reflect.set(SQLiteCache, '_instance', undefined);
  cache = await SQLiteCache.init({ globalStorageUri: vscode.Uri.file(directory) } as vscode.ExtensionContext);
  await cache.accuracyToolSet({
    filePath: 'report.csv', no: '1', phaseName: 'Pass_01',
    funcMagicName: 'add', rawMagic: '1', result: 'FAIL',
  } as any);
  await cache.save();
});

afterEach(() => {
  cache?.dispose();
  Reflect.set(SQLiteCache, '_instance', undefined);
  for (const method of ['createDirectory', 'readFile', 'writeFile', 'delete'] as const) {
    vi.mocked(vscode.workspace.fs[method]).mockReset();
  }
  expect(path.dirname(directory)).toBe(path.resolve(os.tmpdir()));
  expect(path.basename(directory).startsWith('pypto-cache-clear-')).toBe(true);
  fs.rmSync(directory, { recursive: true, force: true });
});

describe('cache clearing with real filesystem and sql.js', () => {
  it('clears a cache that has never created the optional bigData directory', async () => {
    expect(fs.existsSync(path.join(directory, 'bigData'))).toBe(false);
    await expect(cache.deleteForCommand()).resolves.toBeUndefined();
    expect(await cache.accuracyToolGetAll()).toEqual([]);
    await expect(cache.save()).resolves.toBeUndefined();
  });

  it('also removes existing bigData files and reopens an empty cache', async () => {
    await cache.createBigDataFile('graph', '{"nodes": []}');
    expect(fs.existsSync(path.join(directory, 'bigData'))).toBe(true);
    await expect(cache.deleteForCommand()).resolves.toBeUndefined();
    expect(fs.existsSync(path.join(directory, 'bigData'))).toBe(false);
    expect(await cache.accuracyToolGetAll()).toEqual([]);
  });
});
