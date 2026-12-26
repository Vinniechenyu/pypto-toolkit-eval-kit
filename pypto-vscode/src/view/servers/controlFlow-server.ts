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
      const perfSummary = this.readSiblingSwimlanePerf(fileUri, flowVerifyPath);
      const passMetrics = this.readPassDeviationStats(flowVerifyPath);
      if (res && typeof res === 'object') {
        if (perfSummary) {
          res.perfSummary = perfSummary;
          if (res.allResultSum && typeof res.allResultSum === 'object') {
            res.allResultSum.perfSummary = perfSummary;
          }
        }
        if (passMetrics) {
          res.passMetrics = passMetrics;
          if (res.allResultSum && typeof res.allResultSum === 'object') {
            res.allResultSum.passMetrics = passMetrics;
          }
        }
      }
      this.setRef('accurancyResult', res);
    };

    private parseCsvLine(line: string): string[] {
      const cols: string[] = [];
      let cur = '';
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          inQuotes = !inQuotes;
        } else if (ch === ',' && !inQuotes) {
          cols.push(cur.trim());
          cur = '';
        } else {
          cur += ch;
        }
      }
      cols.push(cur.trim());
      return cols;
    }

    private readPassDeviationStats(flowVerifyPath?: string) {
      if (!flowVerifyPath) return null;
      try {
        const csvPath = path.join(flowVerifyPath, 'verify_graph_result_brief.csv');
        if (!fs.existsSync(csvPath)) return null;
        const content = fs.readFileSync(csvPath, 'utf-8');
        const lines = content.split(/\r?\n/).filter((l) => l.trim().length > 0);
        if (lines.length < 2) return null;

        const headers = this.parseCsvLine(lines[0]);
        const idxPhaseB = headers.indexOf('B>PHASE_NAME');
        const idxResult = headers.indexOf('AB>RESULT');
        const idxRtolAtol = headers.indexOf('AB>rtol/atol');
        const idxMre = headers.indexOf('AB>mre');
        const idxMae = headers.indexOf('AB>mae');
        if (idxPhaseB < 0) return null;

        const map: Record<
          string,
          { maxMre: number; maxMae: number; failRecords: number; totalRecords: number; rtol: string }
        > = {};

        for (let i = 1; i < lines.length; i++) {
          const cols = this.parseCsvLine(lines[i]);
          const phase = cols[idxPhaseB];
          if (!phase) continue;
          const result = (idxResult >= 0 ? cols[idxResult] : '').toUpperCase();
          const mre = idxMre >= 0 ? Number(cols[idxMre]) : NaN;
          const mae = idxMae >= 0 ? Number(cols[idxMae]) : NaN;
          const rtolRaw = idxRtolAtol >= 0 ? cols[idxRtolAtol] : '';
          const rtol = rtolRaw ? rtolRaw.split('/')[0] || '' : '';

          if (!map[phase]) {
            map[phase] = { maxMre: 0, maxMae: 0, failRecords: 0, totalRecords: 0, rtol };
          }
          const rec = map[phase];
          rec.totalRecords += 1;
          if (result === 'FAIL' || result === 'EXCEPTION') {
            rec.failRecords += 1;
          }
          if (Number.isFinite(mre) && mre > rec.maxMre) {
            rec.maxMre = mre;
          }
          if (Number.isFinite(mae) && mae > rec.maxMae) {
            rec.maxMae = mae;
          }
          if (!rec.rtol && rtol) {
            rec.rtol = rtol;
          }
        }
        return map;
      } catch (err) {
        console.warn('[ControlFlowViewServer] readPassDeviationStats failed:', err);
        return null;
      }
    }

    private readSiblingSwimlanePerf(controlFlowFilePath?: string, flowVerifyPath?: string) {
      try {
        const candidates: string[] = [];
        if (controlFlowFilePath) {
          const dir = path.dirname(controlFlowFilePath);
          candidates.push(path.join(dir, 'merged_swimlane.json'));
          candidates.push(path.join(path.dirname(dir), 'merged_swimlane.json'));
        }
        if (flowVerifyPath) {
          candidates.push(path.join(path.dirname(flowVerifyPath), 'merged_swimlane.json'));
        }
        const swimPath = candidates.find((p) => fs.existsSync(p));
        if (!swimPath) return null;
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
