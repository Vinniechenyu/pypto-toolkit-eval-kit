/**
 * Standalone browser preview shim (only active outside VS Code webview).
 * Loads real evaluation CSV from /preview-data/verify_graph_result_brief.csv
 * so PrecisionReport.vue can be previewed and styled directly in a browser.
 */
if (typeof (window as any).acquireVsCodeApi === 'undefined') {
  interface ParsedRow {
    no: number;
    phaseA: string;
    phaseB: string;
    funcName: string;
    loopInfo: string;
    ioFlag: string;
    rawMagic: string;
    dataType: string;
    symbol: string;
    shape: string;
    validShape: string;
    result: string;
    rtolAtol: string;
    cntFailWarnTol: string;
    cntTotalZeroInfnanCnt: string;
    mre: string;
    mreTop8: string;
    mreTop1permil: string;
    mae: string;
    maeTop8: string;
    maeTop1permil: string;
    aMax: string;
    aMin: string;
    aAvg: string;
    aAavg: string;
    aZero: string;
    aInfnan: string;
    bMax: string;
    bMin: string;
    bAvg: string;
    bAavg: string;
    bZero: string;
    bInfnan: string;
    [key: string]: any;
  }

  function parseCsvLine(line: string): string[] {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        out.push(cur);
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur);
    return out;
  }

  let cachedRowsPromise: Promise<ParsedRow[]> | null = null;
  function loadRows(): Promise<ParsedRow[]> {
    if (!cachedRowsPromise) {
      cachedRowsPromise = fetch('/preview-data/verify_graph_result_brief.csv')
        .then((r) => r.text())
        .then((text) => {
          const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
          if (lines.length < 2) return [];
          const rows: ParsedRow[] = [];
          for (let i = 1; i < lines.length; i++) {
            const c = parseCsvLine(lines[i]);
            if (c.length < 30) continue;
            const failParts = (c[22] || '0/0/0').split('/');
            const totalParts = (c[23] || '0/0/0').split('/');
            rows.push({
              no: Number(c[0]) || i,
              phaseA: c[1] || '',
              phaseB: c[2] || '',
              funcName: c[3] || '',
              loopInfo: c[6] || '',
              ioFlag: c[7] || '',
              rawMagic: c[9] || c[8] || '',
              rootCallRawmagic: c[9] || c[8] || '',
              dataType: c[11] || '',
              symbol: c[13] || '',
              shape: c[14] || '',
              validShape: c[15] || '',
              result: (c[20] || '').trim(),
              rtolAtol: (c[21] || '').replace('/', ', '),
              cntFailWarnTol: c[22] || '0/0/0',
              fail: failParts[0] || '0',
              warn: failParts[1] || '0',
              tolCnt: failParts[2] || '0',
              cntTotalZeroInfnanCnt: c[23] || '0/0/0',
              totalCount: totalParts[0] || '0',
              zeroCount: totalParts[1] || '0',
              mre: c[24] || '0',
              mreTop8: c[25] || '0',
              mreTop1permil: c[26] || '0',
              mae: c[27] || '0',
              maeTop8: c[28] || '0',
              maeTop1permil: c[29] || '0',
              aMax: c[30] || '0',
              aMin: c[31] || '0',
              aAvg: c[32] || '0',
              aAavg: c[33] || '0',
              aZero: c[34] || '0',
              aInfnan: c[35] || '0',
              bMax: c[36] || '0',
              bMin: c[37] || '0',
              bAvg: c[38] || '0',
              bAavg: c[39] || '0',
              bZero: c[40] || '0',
              bInfnan: c[41] || '0',
            });
          }
          return rows;
        })
        .catch(() => []);
    }
    return cachedRowsPromise;
  }

  function emitRef(key: string, value: unknown) {
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { channel: 'viewServerRef', data: { key, value } },
      }),
    );
  }

  function emitApiResponse(requestId: string, response: unknown) {
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { channel: 'viewServerApi', data: { requestId, response } },
      }),
    );
  }

  (window as any).extensionQuery = {
    _viewType: 'precisionPreview',
    _uri: 'preview://glm_0801',
    _path: 'glm_0801/program.json',
    fileType: '',
    outputDirPath: 'glm_0801',
    _server: {
      apis: [
        'getAccurancyReport',
        'getAccurancySumList',
        'searchAccurancySumList',
        'getAbnormalNodeInfo',
        'getCmpErrorListData',
        'getTaskCmpErrorListData',
        'getIsCompleteBoot',
      ],
      refs: [
        'AccurancyReport',
        'AccurancyList',
        'AbnormalNodeInfo',
        'cmpErrorList',
        'taskCmpErrorList',
      ],
    },
  };

  let stateCache: any = {};
  (window as any).acquireVsCodeApi = () => ({
    getState: () => stateCache,
    setState: (s: any) => {
      stateCache = s;
    },
    postMessage: async (msg: any) => {
      if (!msg || msg.channel !== 'viewServerApi') return;
      const { api, requestId, params } = msg.data || {};
      if (api === 'getIsCompleteBoot') {
        emitApiResponse(requestId, false);
        return;
      }
      if (api === 'getAccurancyReport' || api === 'getAccurancySumList' || api === 'searchAccurancySumList') {
        const rows = await loadRows();
        const passCnt = rows.filter((r) => r.result === 'PASS').length;
        const failCnt = rows.filter((r) => r.result === 'FAIL').length;
        const excepCnt = rows.filter((r) => r.result !== 'PASS' && r.result !== 'FAIL').length;
        const req = params?.[0]?.data || params?.[0] || {};
        const kw = (req.keyword || '').toLowerCase();
        const pageSize = req.pageSize || 30;
        const startOffset = req.startOffset || 0;
        const failRows = rows.filter((r) => r.result !== 'PASS');
        const filtered = kw
          ? failRows.filter(
              (r) =>
                r.loopInfo.toLowerCase().includes(kw) ||
                r.symbol.toLowerCase().includes(kw) ||
                r.rawMagic.toLowerCase().includes(kw) ||
                r.funcName.toLowerCase().includes(kw),
            )
          : failRows;
        const pageSlice = filtered.slice(startOffset * pageSize, (startOffset + 1) * pageSize);

        emitRef('AccurancyReport', {
          data: {
            comgraphFailSum: { PASS: passCnt, FAIL: failCnt, EXCEPTION: excepCnt },
          },
        });
        emitRef('AccurancyList', {
          data: {
            comgraphFailList: {
              list: pageSlice,
              total: filtered.length,
            },
          },
        });
        emitApiResponse(requestId, true);
        return;
      }
      if (api === 'getAbnormalNodeInfo') {
        const rows = await loadRows();
        const firstFail = rows.find((r) => r.result === 'FAIL') || rows[0] || {};
        emitRef('AbnormalNodeInfo', {
          data: {
            summary: firstFail,
            detailList: Array.from({ length: 12 }, (_, idx) => ({
              index: idx,
              coord: `[0, ${idx}, 0]`,
              aVal: (Number(firstFail.aAvg || 0) + idx * 0.0012).toFixed(6),
              bVal: (Number(firstFail.bAvg || 0) + idx * 0.0019).toFixed(6),
              absDiff: (0.0007 * (idx + 1)).toFixed(6),
              relDiff: (0.012 * (idx + 1)).toFixed(6),
            })),
          },
        });
        emitApiResponse(requestId, true);
        return;
      }
      emitApiResponse(requestId, null);
    },
  });
}
