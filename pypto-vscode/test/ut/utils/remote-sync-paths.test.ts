/**
 * Copyright (c) 2026 Huawei Technologies Co., Ltd.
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
import { commands, window, workspace } from 'vscode';

vi.mock('../../../src/view', () => ({ useView: () => ({ editorView: {} }) }));
vi.mock('../../../src/utils/file-system', () => ({ readFirstNLines: vi.fn() }));
vi.mock('../../../src/common/csvReader', () => ({ readCsv: vi.fn(), getCsvData: vi.fn() }));
vi.mock('../../../src/handler/swimGraphMsgHandler', () => ({ SwimGraphMsgHandler: {} }));
vi.mock('../../../src/services/fourcol/test', () => ({ runFourColTest: vi.fn() }));
vi.mock('../../../src/common/accurancyAnylasis', () => ({}));
vi.mock('../../../src/core/view/view-server', () => ({
  ViewServer: class {},
  viewApi: () => () => {},
  viewRefs: () => () => {},
}));
vi.mock('../../../src/services', () => {
  const query = {
    sort: vi.fn().mockReturnThis(),
    slice: vi.fn().mockReturnThis(),
    count: vi.fn().mockResolvedValue(0),
    exec: vi.fn().mockResolvedValue([]),
  };
  return {
    useService: () => ({
      scanDirectory: vi.fn(),
      waitForScanning: vi.fn(),
      query: () => query,
    }),
  };
});

import { RegisterCommand } from '../../../src/command/registerCommand';
import { ControlFlowViewServer } from '../../../src/view/servers/controlFlow-server';
import { getRunDataList, syncRunDataFiles } from '../../../src/services/run-data/api';

describe.runIf(process.platform === 'linux')('remote sync paths through local and remote POSIX shells', () => {
  let directory: string;
  let argsFile: string;
  let remoteCwd: string;
  let savedWorkspace: typeof workspace.workspaceFolders;

  beforeEach(() => {
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pypto-sync-paths-'));
    const bin = path.join(directory, 'bin');
    argsFile = path.join(directory, 'args.json');
    remoteCwd = path.join(directory, 'remote');
    fs.mkdirSync(bin);
    fs.mkdirSync(remoteCwd);
    // The transport fixture executes --command with a real shell and records the received arguments.
    const tool = path.join(bin, 'remote_tool.sh');
    fs.writeFileSync(tool, `#!${process.execPath}
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');
const args = process.argv.slice(2);
if (args[0] === '-h') process.exit(0);
fs.writeFileSync(process.env.PYPTO_TEST_ARGS_FILE, JSON.stringify(args));
const result = spawnSync('/bin/sh', ['-c', args[args.indexOf('--command') + 1]], {
  cwd: process.env.PYPTO_TEST_REMOTE_CWD, encoding: 'utf8',
});
if (result.status !== 0) {
  process.stderr.write(result.stderr || 'Remote shell failed');
  process.exit(result.status || 1);
}
for (const target of args[args.indexOf('--pull-dir') + 1].split(',')) {
  if (target.endsWith('.json')) fs.writeFileSync(target, '{}');
}
`);
    fs.chmodSync(tool, 0o755);
    vi.stubEnv('PATH', `${bin}${path.delimiter}${process.env.PATH}`);
    vi.stubEnv('PYPTO_TEST_ARGS_FILE', argsFile);
    vi.stubEnv('PYPTO_TEST_REMOTE_CWD', remoteCwd);
    savedWorkspace = workspace.workspaceFolders;
  });

  afterEach(() => {
    workspace.workspaceFolders = savedWorkspace;
    vi.unstubAllEnvs();
    fs.rmSync(directory, { recursive: true, force: true });
  });

  function expectSync(pullPaths: string[], mkdirPaths: string[], noSync = false) {
    const args: string[] = JSON.parse(fs.readFileSync(argsFile, 'utf8'));
    expect(args).toEqual([
      'exec', ...(noSync ? ['--no-sync'] : []),
      '--command', expect.any(String), '--pull-dir', pullPaths.join(','),
    ]);
    for (const target of mkdirPaths) {
      expect(fs.statSync(target).isDirectory()).toBe(true);
    }
    expect(fs.readdirSync(remoteCwd)).toEqual([]);
    expect(window.showErrorMessage).not.toHaveBeenCalled();
  }

  const labels = [
    'plain',
    'with spaces',
    "single'quote",
    'double"quote $HOME `touch injected` $(touch injected) ; # * ? \\',
    'line\nbreak',
  ];

  it.each(labels)('syncs workspace and home paths from the command: %j', async (label) => {
    const workspacePath = path.join(directory, `workspace-${label}`);
    const userHome = path.join(directory, `home-${label}`);
    workspace.workspaceFolders = [{ uri: { fsPath: workspacePath } }];
    vi.stubEnv('PYPTO_HOME', userHome);
    new RegisterCommand({ subscriptions: [] } as any).getCommands();
    const handler = vi.mocked(commands.registerCommand).mock.calls.find(([id]) => id === 'PyPTO.ExecuteRemoteCommand')![1];

    await handler();

    expectSync([workspacePath, `${userHome}/.pypto`], [workspacePath, `${userHome}/.pypto`]);
  });

  it.each(labels)('syncs workspace and home paths from the control flow view: %j', async (label) => {
    const workspacePath = path.join(directory, `workspace-${label}`);
    const userHome = path.join(directory, `home-${label}`);
    workspace.workspaceFolders = [{ uri: { fsPath: workspacePath } }];
    vi.stubEnv('PYPTO_HOME', userHome);

    const result = await new ControlFlowViewServer({} as any).executeRemoteCommand();

    expect(result.success).toBe(true);
    expectSync([workspacePath, `${userHome}/.pypto`], [workspacePath, `${userHome}/.pypto`]);
  });

  it.each(labels)('syncs the cache while refreshing run data: %j', async (label) => {
    const userHome = path.join(directory, `home-${label}`);
    vi.stubEnv('PYPTO_HOME', userHome);

    await getRunDataList({ page: 1, forceReloadFromFiles: true });

    expectSync([`${userHome}/.pypto`], [`${userHome}/.pypto`], true);
  });

  it.each(labels)('syncs missing run data file paths: %j', async (label) => {
    const source = path.join(directory, `source-${label}`, 'source.json');
    const flow = path.join(directory, `flow-${label}`, 'flow.json');
    const rundata = path.join(directory, 'rundata.json');
    fs.writeFileSync(rundata, JSON.stringify({ sourceFilePath: source, controlFlowFilePath: flow }));

    const result = await syncRunDataFiles(rundata);

    expect(result).toEqual({ allSynced: true });
    expectSync([source, flow], [path.dirname(source), path.dirname(flow)], true);
    expect(fs.readFileSync(source, 'utf8')).toBe('{}');
    expect(fs.readFileSync(flow, 'utf8')).toBe('{}');
  });
});
