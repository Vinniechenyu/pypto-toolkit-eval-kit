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
import * as os from 'os';
import * as fs from 'fs';
import * as path from 'path';
import { exec } from 'child_process';

import { t } from 'i18next';
import * as vscode from 'vscode';

import { viewApi, viewRefs, ViewServer } from '../../core/view/view-server';
import { ViewServerContext } from '../../core/view/view-server-context';
import { IControlFlowViewServer, IControlFlowApis, IControlFlowRefs } from './view-server-interface';
import { getResDataSum, getPassInfoOfSinglePath, setCurAccuFilePath } from '../../common/accurancyAnylasis';
import { quoteShellArg } from '../../utils/shell';

type Apis = IControlFlowApis;

type Refs = IControlFlowRefs;

@viewRefs([
    'accurancyResult', 'pathPassResult'
])
export class ControlFlowViewServer extends ViewServer<Apis, Refs> implements IControlFlowViewServer {
    
    @viewApi()
    public getAccurancyResult = async (data) => {
      const fileUri = data.controwFlowFilePath;
      const computeGraphDirPath = data.computeGraphDirPath;
      const flowVerifyPath = data.flowVerifyPath;
      const res: any = await getResDataSum(fileUri, flowVerifyPath, computeGraphDirPath);
      const perfSummary = this.readSiblingSwimlanePerf(fileUri);
      if (res && typeof res === 'object' && perfSummary) {
        res.perfSummary = perfSummary;
      }
      this.setRef('accurancyResult', res);
    };

    private readSiblingSwimlanePerf(controlFlowFilePath?: string) {
      if (!controlFlowFilePath) return null;
      try {
        const dir = path.dirname(controlFlowFilePath);
        const swimPath = path.join(dir, 'merged_swimlane.json');
        if (!fs.existsSync(swimPath)) return null;
        const raw = JSON.parse(fs.readFileSync(swimPath, 'utf-8'));
        const events: any[] = Array.isArray(raw) ? raw : Array.isArray(raw?.traceEvents) ? raw.traceEvents : [];
        let minTs = Infinity;
        let maxEnd = -Infinity;
        let sumDur = 0;
        let cubeCycles = 0;
        let vecCycles = 0;
        let icacheReq = 0;
        let icacheMiss = 0;
        const tids = new Set<string>();
        for (const e of events) {
          if (!e || e.ph !== 'X') continue;
          const ts = Number(e.ts);
          const dur = Number(e.dur);
          if (Number.isFinite(ts) && Number.isFinite(dur) && dur > 0) {
            if (ts < minTs) minTs = ts;
            if (ts + dur > maxEnd) maxEnd = ts + dur;
            sumDur += dur;
            if (e.tid !== undefined) tids.add(String(e.tid));
          }
          const args = e.args || {};
          if (args.cube_cycles || args['Cube Cycles']) cubeCycles += Number(args.cube_cycles || args['Cube Cycles']) || 0;
          if (args.vec_cycles || args['Vector Cycles']) vecCycles += Number(args.vec_cycles || args['Vector Cycles']) || 0;
          if (args.icache_req) icacheReq += Number(args.icache_req) || 0;
          if (args.icache_miss) icacheMiss += Number(args.icache_miss) || 0;
        }
        if (!Number.isFinite(minTs) || maxEnd <= minTs) return null;
        const spanUs = maxEnd - minTs;
        const coreCnt = Math.max(tids.size, 1);
        const usagePct = Math.min(100, (sumDur / (spanUs * coreCnt)) * 100);
        const fmtNum = (n: number, digits = 0) =>
          n.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits });
        const hasCycles = cubeCycles > 0 || vecCycles > 0;
        const cubeRatio = hasCycles ? Math.round((cubeCycles / (cubeCycles + vecCycles)) * 100) : null;
        return {
          taskDuration: fmtNum(spanUs, 1),
          aiCoreTime: fmtNum(sumDur, 1),
          aiCoreUsage: usagePct.toFixed(2),
          iCacheHitRate: icacheReq > 0 ? (((icacheReq - icacheMiss) / icacheReq) * 100).toFixed(1) : '/',
          cubeCycles: cubeCycles > 0 ? fmtNum(cubeCycles, 0) : '/',
          vectorCycles: vecCycles > 0 ? fmtNum(vecCycles, 0) : '/',
          cubeRatio,
        };
      } catch (err) {
        console.warn('[ControlFlowViewServer] readSiblingSwimlanePerf failed:', err);
        return null;
      }
    }
    @viewApi()
    public getPathPassResult = async (data) => {
      const fileUri = data.controwFlowFilePath;
      const pathName = data.funcMagicName;
      const res = await getPassInfoOfSinglePath(fileUri, pathName);
      this.setRef('pathPassResult', res);
    };

    @viewApi()
    public setCurAccuFilePathApi = async (data: {
      filePath: string;
      fileType: string;
    }) => {
      const { filePath, fileType } = data;

      try {
        await setCurAccuFilePath({ filePath, fileType });
      } catch (error) {
        console.error('[ControlFlowViewServer] setCurAccuFilePath error:', error);
      }
    };

    @viewApi()
    public executeRemoteCommand = async (): Promise<{ success: boolean; stdout: string; stderr: string; exitCode: number }> => {
      if (os.platform() !== 'linux') {
        vscode.window.showErrorMessage(t('pypto.remoteTool.linuxOnly'));
        return { success: false, stdout: '', stderr: t('pypto.remoteTool.linuxOnly'), exitCode: -1 };
      }

      const envCheck = await new Promise<boolean>((resolve) => {
        exec('remote_tool.sh -h', { encoding: 'utf8', timeout: 5000 }, (error) => {
          resolve(!error);
        });
      });
      if (!envCheck) {
        vscode.window.showErrorMessage(t('pypto.remoteTool.notTargetEnv'));
        return { success: false, stdout: '', stderr: t('pypto.remoteTool.notTargetEnv'), exitCode: -1 };
      }

      const workspace = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
      const userHome = process.env.PYPTO_HOME || process.env.HOME || process.env.USERPROFILE;

      if (!workspace || !userHome) {
        const missingVars = [!workspace && 'workspace folder', !userHome && 'PYPTO_HOME/HOME/USERPROFILE'].filter(Boolean).join(', ');
        vscode.window.showErrorMessage(t('pypto.remoteTool.envVarMissing', { vars: missingVars }));
        return { success: false, stdout: '', stderr: `Environment variables missing: ${missingVars}`, exitCode: -1 };
      }

      const pullDir = `${workspace},${userHome}/.pypto`;
      const mkdirPaths = [workspace, `${userHome}/.pypto`].map(quoteShellArg).join(' ');
      const execCommand = `remote_tool.sh exec --command ${quoteShellArg(`mkdir -p ${mkdirPaths}`)} --pull-dir ${quoteShellArg(pullDir)}`;

      const result = await new Promise<{ success: boolean; stdout: string; stderr: string; exitCode: number }>(
        (resolve) => {
          exec(
            execCommand,
            {
              encoding: 'utf8',
              timeout: 300000,
              maxBuffer: 1024 * 1024 * 10,
            },
            (error, stdout, stderr) => {
              const exitCode = error ? (error as any).code ?? 1 : 0;
              resolve({
                success: !error,
                stdout: (stdout as string).trim(),
                stderr: (stderr as string).trim(),
                exitCode: typeof exitCode === 'number' ? exitCode : 1,
              });
            },
          );
        },
      );

      if (result.success) {
        vscode.window.showInformationMessage(t('pypto.remoteTool.execSuccess'));
      } else {
        vscode.window.showErrorMessage(
          t('pypto.remoteTool.execFailed', { exitCode: result.exitCode, stderr: result.stderr || 'Unknown error' }),
        );
      }

      return result;
    };
}
