<!--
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
 -->
<template>
  <div class="tensor-anomaly-visual">
    <!-- 1. 精度问题定位分析（100% 基于真实 summaryInfo & compareTableData） -->
    <section class="vis-section">
      <div class="vis-section-title">精度问题定位分析</div>
      <div class="analysis-card">
        <span class="analysis-warn-icon">⚠</span>
        <div class="analysis-text">
          <template v-if="worstItem">
            最大绝对误差位于 <span class="highlight-token">OFFSET {{ worstItem.offset }}</span>（Golden={{ worstItem.aValue }}，Actual={{ worstItem.bValue }}，绝对误差 <span class="highlight-token">{{ formatSci(worstItem.absErr) }}</span>，相对误差 {{ formatSci(worstItem.relErr) }}），共 <span class="highlight-token">{{ realStats.overCount }}</span> / {{ realStats.totalCount }} 个元素触发告警/失败（容许上限 tol_cnt={{ realStats.tolCnt }}，阈值 {{ tolLabel }}）。
          </template>
          <template v-else>
            共校验 <span class="highlight-token">{{ realStats.totalCount }}</span> 个元素，其中 <span class="highlight-token">{{ realStats.warnCount }}</span> 个达到警告条件、<span class="highlight-token">{{ realStats.failCount }}</span> 个失败（容许上限 tol_cnt={{ realStats.tolCnt }}），当前最大绝对误差 MAE=<span class="highlight-token">{{ realMaeText }}</span>。
          </template>
        </div>
      </div>
    </section>

    <!-- 2. 定位偏差位置（按真实 validShape 与真实 OFFSET 映射） -->
    <section class="vis-section">
      <div class="vis-section-title">
        <span>定位偏差位置</span>
        <d-tooltip overlay-class="com-graph-report-standard-tips" :position="['top', 'right']">
          <i class="icon icon-helping help-icon"></i>
          <template #content>
            <span>按当前 Tensor 真实 Shape {{ shapeLabel }} 与异常明细中的真实 OFFSET 坐标聚合展示每格最大绝对误差（无异常元素处显示为 0）</span>
          </template>
        </d-tooltip>
      </div>

      <!-- 外层维度切片条（仅当 3D/4D 张量时展示真实外层切片索引） -->
      <div v-if="sliceStats.length > 1" class="bh-card">
        <div class="bh-caption">外层维度切片索引（共 {{ sliceStats.length }} 片）· 每格 = 该切片真实 max abs diff</div>
        <div class="bh-cells" :style="{ gridTemplateColumns: `repeat(${Math.min(sliceStats.length, 16)}, minmax(0, 1fr))` }">
          <span
            v-for="s in sliceStats"
            :key="`slice-${s.idx}`"
            class="bh-cell"
            :class="{ active: selectedSlice === s.idx }"
            :style="{ backgroundColor: heatColor(s.norm) }"
            :title="`Slice ${s.idx} · max abs diff: ${formatSci(s.maxErr)} (${s.count} 个异常点)`"
            @click="selectedSlice = s.idx"
          ></span>
        </div>
        <div class="bh-x-axis">
          <span>Slice 0</span>
          <span>当前：Slice {{ selectedSlice }}</span>
          <span>Slice {{ sliceStats.length - 1 }}</span>
        </div>
      </div>

      <!-- 2D 真实坐标热力矩阵 -->
      <div class="tile-card">
        <div class="tile-meta-row">
          <span>真实 Shape：{{ shapeLabel }}（网格 {{ gridMeta.rows }} × {{ gridMeta.cols }}）</span>
          <span>异常点数：{{ parsedItems.length }}</span>
        </div>
        <div v-if="parsedItems.length > 0" class="tile-grid-box">
          <div
            v-for="(row, rIdx) in heatmapGrid"
            :key="`tr-${rIdx}`"
            class="tile-row"
            :style="{ gridTemplateColumns: `repeat(${gridMeta.cols}, minmax(0, 1fr))` }"
          >
            <span
              v-for="(cell, cIdx) in row"
              :key="`tc-${rIdx}-${cIdx}`"
              class="tile-cell"
              :class="{ 'is-selected': selectedCell.row === rIdx && selectedCell.col === cIdx }"
              :style="{ backgroundColor: tileHeatColor(cell.norm) }"
              :title="`区域 (${rIdx}, ${cIdx}) · 异常点数: ${cell.count} · max abs diff: ${formatSci(cell.maxErr)}`"
              @click="selectedCell = { row: rIdx, col: cIdx }"
            ></span>
          </div>

          <!-- 真实最大误差位置浮标 -->
          <div
            v-if="hotCell"
            class="tile-callout"
            :style="{
              left: `${Math.min(Math.max(((hotCell.col + 0.5) / gridMeta.cols) * 100, 18), 82)}%`,
              top: `${(hotCell.row / gridMeta.rows) * 100}%`,
            }"
          >
            ({{ hotCell.row }},{{ hotCell.col }}) · {{ formatSci(hotCell.maxErr) }}
          </div>
        </div>
        <div v-else class="empty-vis-tip">
          <svg class="empty-vis-icon" viewBox="0 0 40 40" width="36" height="36" fill="none" aria-hidden="true">
            <rect x="6" y="6" width="28" height="28" rx="4" stroke="currentColor" stroke-width="1.3" stroke-dasharray="3 2.5" opacity="0.55" />
            <path d="M15.3 6V34M24.7 6V34M6 15.3H34M6 24.7H34" stroke="currentColor" stroke-width="1" opacity="0.22" />
            <circle cx="20" cy="20" r="6.5" fill="var(--devui-card-bg)" stroke="currentColor" stroke-width="1.3" opacity="0.7" />
            <path d="M17.2 20.2L19.1 22.1L23 18.2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.7" />
          </svg>
          <span>当前节点暂无逐元素异常明细（DETAIL）数据</span>
        </div>

        <div class="tile-colorbar" v-if="parsedItems.length > 0">
          <span class="cb-label">0</span>
          <span class="cb-gradient"></span>
          <span class="cb-label">{{ formatSci(maxAbsErr) }}</span>
        </div>
      </div>
    </section>

    <!-- 3. 偏差严重性分析（100% 基于真实 total / warn / fail / compareTableData 计算） -->
    <section class="vis-section">
      <div class="vis-section-title">
        <span>偏差严重性分析</span>
        <d-tooltip overlay-class="com-graph-report-standard-tips" :position="['top', 'right']">
          <i class="icon icon-helping help-icon"></i>
          <template #content>
            <span>基于当前 Tensor 真实统计计数（total_cnt / warn / fail）与容差阈值计算各档占比</span>
          </template>
        </d-tooltip>
      </div>

      <div class="severity-summary">
        {{ severityStats.overPctText }}% 数据超容差（{{ realStats.overCount }} / {{ realStats.totalCount }}，阈值 {{ tolLabel }}）
      </div>

      <div class="severity-bar-card">
        <div class="severity-bar">
          <div v-if="severityStats.passPct > 0" class="sev-seg sev-tiny" :style="{ width: `${severityStats.passWidth}%` }">
            <span>{{ severityStats.passPct }}%</span>
          </div>
          <div v-if="severityStats.warnPct > 0" class="sev-seg sev-mid" :style="{ width: `${severityStats.warnWidth}%` }">
            <span>{{ severityStats.warnPct }}%</span>
          </div>
          <div v-if="severityStats.failPct > 0" class="sev-seg sev-high" :style="{ width: `${severityStats.failWidth}%` }">
            <span>{{ severityStats.failPct }}%</span>
          </div>
        </div>
        <div class="severity-legend">
          <span class="sev-leg-item"><span class="swatch s-tiny"></span>正常通过（{{ realStats.passCount }}）</span>
          <span class="sev-leg-item"><span class="swatch s-mid"></span>Warn 告警（{{ realStats.warnCount }}）</span>
          <span class="sev-leg-item"><span class="swatch s-high"></span>Fail 失败（{{ realStats.failCount }}）</span>
        </div>
      </div>
    </section>

    <!-- 4. 真实误差分布直方图（完全由 compareTableData 真实 abAe 统计分桶） -->
    <section class="vis-section">
      <div class="vis-section-title">详细分布</div>
      <div class="hist-card">
        <div v-if="histogramBuckets.length > 0" class="hist-real-wrap">
          <div class="hist-bars-row">
            <div
              v-for="b in histogramBuckets"
              :key="b.label"
              class="hist-col"
              :title="`${b.label}：${b.count} 个元素`"
            >
              <div class="hist-count">{{ b.count > 0 ? b.count : '' }}</div>
              <div class="hist-bar-track">
                <div
                  class="hist-bar"
                  :class="`bar-${b.tier}`"
                  :style="{ height: `${b.heightPct}%` }"
                ></div>
              </div>
              <div class="hist-x-label">{{ b.label }}</div>
            </div>
          </div>
        </div>
        <div v-else class="empty-vis-tip">
          <svg class="empty-vis-icon" viewBox="0 0 40 40" width="36" height="36" fill="none" aria-hidden="true">
            <path d="M6 31H34" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" opacity="0.55" />
            <rect x="9" y="21" width="5" height="10" rx="1.5" stroke="currentColor" stroke-width="1.25" stroke-dasharray="2.5 2" opacity="0.45" />
            <rect x="17.5" y="13" width="5" height="18" rx="1.5" stroke="currentColor" stroke-width="1.25" stroke-dasharray="2.5 2" opacity="0.55" />
            <rect x="26" y="18" width="5" height="13" rx="1.5" stroke="currentColor" stroke-width="1.25" stroke-dasharray="2.5 2" opacity="0.45" />
          </svg>
          <span>暂无逐元素误差明细可分桶</span>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, PropType, ref, watch } from 'vue';
import type { AbnormalNodeCompareListItem, AbnormalNodeOverviewInfo } from './precisionReport.types';

const props = defineProps({
  summaryInfo: {
    type: Object as PropType<AbnormalNodeOverviewInfo>,
    default: () => ({}),
  },
  compareTableData: {
    type: Array as PropType<AbnormalNodeCompareListItem[]>,
    default: () => [],
  },
  magicId: {
    type: [String, Number],
    default: '',
  },
});

const selectedSlice = ref(0);
const selectedCell = ref({ row: -1, col: -1 });

const formatSci = (v: number) => {
  if (!Number.isFinite(v) || v === 0) return '0';
  if (Math.abs(v) >= 0.01 && Math.abs(v) < 1000) return Number(v.toFixed(4)).toString();
  return v.toExponential(2);
};

// 真实容差
const tolLabel = computed(() => {
  const raw = props.summaryInfo?.rtolAtol || props.summaryInfo?.abRtolAtol || '';
  const first = String(raw).split(/[/,]/)[0]?.trim();
  return first || '/';
});

const tolNumber = computed(() => {
  const n = Number(tolLabel.value);
  return Number.isFinite(n) && n > 0 ? n : 1e-3;
});

// 解析真实 Shape，如 "[12,128]" -> [12, 128]
const shapeDims = computed<number[]>(() => {
  const raw = String(props.summaryInfo?.validShape || '');
  const nums = raw.match(/\d+/g)?.map(Number).filter((n) => n > 0) || [];
  return nums;
});

const shapeLabel = computed(() => props.summaryInfo?.validShape || '/');

// 真实计数统计
const realStats = computed(() => {
  const totalStr = String(props.summaryInfo?.cntTotalZeroInfnanCnt || '');
  const failStr = String(props.summaryInfo?.cntFailWarnTol || '');
  const totalCount = Number(totalStr.split('/')[0]) || Number(props.summaryInfo?.totalCount) || props.compareTableData.length || 0;
  const fParts = failStr.split('/');
  const failCount = Number(fParts[0] ?? props.summaryInfo?.fail ?? 0) || 0;
  const warnCount = Number(fParts[1] ?? props.summaryInfo?.warn ?? 0) || 0;
  const tolCnt = Number(fParts[2] ?? props.summaryInfo?.tolCnt ?? 0) || 0;
  const overCount = Math.min(totalCount, Math.max(failCount, warnCount));
  const passCount = Math.max(0, totalCount - overCount);
  return { totalCount, failCount, warnCount, tolCnt, overCount, passCount };
});

const realMaeText = computed(() => {
  const v = props.summaryInfo?.mae || props.summaryInfo?.abMae || '/';
  return String(v);
});

// 解析真实逐元素异常明细（含 OFFSET 坐标）
const parsedItems = computed(() => {
  return (props.compareTableData || []).map((row, idx) => {
    const absErr = Math.abs(Number(row.abAe) || 0);
    const relErr = Math.abs(Number(row.abRe) || 0);
    const rawOffset = String(row.offset ?? '');
    const coords = rawOffset.match(/\d+/g)?.map(Number) || [idx];
    return {
      offset: rawOffset || String(idx),
      coords,
      aValue: row.aValue ?? '/',
      bValue: row.bValue ?? '/',
      absErr,
      relErr,
    };
  });
});

const worstItem = computed(() => {
  if (!parsedItems.value.length) return null;
  return parsedItems.value.reduce((best, cur) => (cur.absErr > best.absErr ? cur : best), parsedItems.value[0]);
});

const maxAbsErr = computed(() => worstItem.value?.absErr || 0);

// 若为 3D/4D，把前面维度展开为切片索引；若为 1D/2D 则只有 1 片
const sliceCount = computed(() => {
  const dims = shapeDims.value;
  if (dims.length <= 2) return 1;
  return dims.slice(0, dims.length - 2).reduce((a, b) => a * b, 1);
});

const getSliceIndex = (coords: number[]) => {
  const dims = shapeDims.value;
  if (dims.length <= 2 || coords.length <= 2) return 0;
  let idx = 0;
  for (let i = 0; i < dims.length - 2; i++) {
    idx = idx * dims[i] + (coords[i] || 0);
  }
  return Math.min(idx, sliceCount.value - 1);
};

const sliceStats = computed(() => {
  if (sliceCount.value <= 1) return [];
  const buckets = Array.from({ length: sliceCount.value }, (_, idx) => ({ idx, maxErr: 0, count: 0 }));
  for (const item of parsedItems.value) {
    const s = getSliceIndex(item.coords);
    if (buckets[s]) {
      buckets[s].count++;
      if (item.absErr > buckets[s].maxErr) buckets[s].maxErr = item.absErr;
    }
  }
  const peak = maxAbsErr.value || 1;
  return buckets.map((b) => ({ ...b, norm: b.maxErr / peak }));
});

watch(sliceStats, (list) => {
  if (list.length > 0) {
    const best = list.reduce((a, b) => (b.maxErr > a.maxErr ? b : a), list[0]);
    selectedSlice.value = best.idx;
  } else {
    selectedSlice.value = 0;
  }
}, { immediate: true });

// 2D 网格尺寸严格由真实 validShape 决定（最多压缩到 12x16 保证每格清晰可点）
const gridMeta = computed(() => {
  const dims = shapeDims.value;
  if (dims.length >= 2) {
    const rawR = dims[dims.length - 2];
    const rawC = dims[dims.length - 1];
    return {
      rawR,
      rawC,
      rows: Math.min(Math.max(rawR, 1), 12),
      cols: Math.min(Math.max(rawC, 1), 16),
    };
  }
  const len = dims[0] || Math.max(parsedItems.value.length, 1);
  return {
    rawR: 1,
    rawC: len,
    rows: 1,
    cols: Math.min(Math.max(len, 1), 16),
  };
});

// 真实坐标聚合到热力网格
const heatmapGrid = computed(() => {
  const { rawR, rawC, rows, cols } = gridMeta.value;
  const grid = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => ({ maxErr: 0, count: 0, norm: 0 })),
  );
  const peak = maxAbsErr.value || 1;
  for (const item of parsedItems.value) {
    if (sliceCount.value > 1 && getSliceIndex(item.coords) !== selectedSlice.value) continue;
    let r = 0;
    let c = 0;
    if (item.coords.length >= 2) {
      r = item.coords[item.coords.length - 2] || 0;
      c = item.coords[item.coords.length - 1] || 0;
    } else {
      const flat = item.coords[0] || 0;
      r = rawC > 0 ? Math.floor(flat / rawC) : 0;
      c = rawC > 0 ? flat % rawC : flat;
    }
    const gr = Math.min(rows - 1, Math.floor((r / Math.max(rawR, 1)) * rows));
    const gc = Math.min(cols - 1, Math.floor((c / Math.max(rawC, 1)) * cols));
    const cell = grid[gr][gc];
    cell.count++;
    if (item.absErr > cell.maxErr) cell.maxErr = item.absErr;
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      grid[r][c].norm = grid[r][c].maxErr / peak;
    }
  }
  return grid;
});

const hotCell = computed(() => {
  let best: { row: number; col: number; maxErr: number } | null = null;
  heatmapGrid.value.forEach((row, r) => {
    row.forEach((cell, c) => {
      if (cell.count > 0 && (!best || cell.maxErr > best.maxErr)) {
        best = { row: r, col: c, maxErr: cell.maxErr };
      }
    });
  });
  return best;
});

const heatColor = (v: number) => {
  if (v <= 0) return 'var(--devui-dividing-line)';
  if (v >= 0.8) return '#e64c52';
  if (v >= 0.5) return '#e06b4f';
  if (v >= 0.2) return '#e89b44';
  return '#e6bc6a';
};

const tileHeatColor = (v: number) => {
  if (v <= 0) return 'var(--devui-dividing-line)';
  if (v >= 0.8) return '#e64c52';
  if (v >= 0.5) return '#de6056';
  if (v >= 0.2) return '#e89b44';
  return '#e6bc6a';
};

// 真实严重性占比
const severityStats = computed(() => {
  const { totalCount, passCount, warnCount, failCount, overCount } = realStats.value;
  const denom = Math.max(totalCount, 1);
  const passPct = Math.round((passCount / denom) * 100);
  const warnPct = Math.round((warnCount / denom) * 100);
  const failPct = Math.round((failCount / denom) * 100);
  const overPctText = ((overCount / denom) * 100).toFixed(2);

  const rawW = [
    passPct > 0 ? Math.max(passPct, 12) : 0,
    warnPct > 0 ? Math.max(warnPct, 12) : 0,
    failPct > 0 ? Math.max(failPct, 12) : 0,
  ];
  const sumW = rawW.reduce((a, b) => a + b, 0) || 1;
  return {
    passPct,
    warnPct,
    failPct,
    overPctText,
    passWidth: (rawW[0] / sumW) * 100,
    warnWidth: (rawW[1] / sumW) * 100,
    failWidth: (rawW[2] / sumW) * 100,
  };
});

// 真实误差区间直方图（严格按 compareTableData 真实 abAe 分桶）
const histogramBuckets = computed(() => {
  if (!parsedItems.value.length) return [];
  const defs = [
    { label: '<1e-5', min: 0, max: 1e-5, tier: 'tiny' },
    { label: '1e-5~1e-4', min: 1e-5, max: 1e-4, tier: 'mid' },
    { label: '1e-4~1e-3', min: 1e-4, max: tolNumber.value, tier: 'mid' },
    { label: '1e-3~1e-1', min: tolNumber.value, max: 1e-1, tier: 'high' },
    { label: '1e-1~1', min: 1e-1, max: 1, tier: 'high' },
    { label: '≥1', min: 1, max: Infinity, tier: 'high' },
  ];
  const counts = defs.map((d) => ({
    ...d,
    count: parsedItems.value.filter((it) => it.absErr >= d.min && it.absErr < d.max).length,
  }));
  const maxC = Math.max(...counts.map((c) => c.count), 1);
  return counts.map((c) => ({
    ...c,
    heightPct: c.count > 0 ? Math.max(12, Math.round((c.count / maxC) * 100)) : 0,
  }));
});
</script>

<style lang="scss" scoped>
.tensor-anomaly-visual {
  display: flex;
  flex-direction: column;
  gap: 20px;
  padding-bottom: 20px;
}

.vis-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.vis-section-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  line-height: 18px;
  font-weight: 500;
  color: var(--devui-aide-text);

  .help-icon {
    font-size: 12px;
    color: var(--devui-aide-text);
    cursor: pointer;
  }
}

.analysis-card {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px 14px;
  border-radius: 8px;
  background: var(--devui-category-search-bg);

  .analysis-warn-icon {
    color: #e66465;
    font-size: 15px;
    line-height: 20px;
    flex-shrink: 0;
  }

  .analysis-text {
    font-size: 12px;
    line-height: 20px;
    color: var(--devui-text);

    .highlight-token {
      color: var(--devui-title-text);
      font-weight: 600;
    }
  }
}

.bh-card {
  padding: 12px 14px;
  border-radius: 8px;
  background: var(--devui-category-search-bg);

  .bh-caption {
    font-size: 11px;
    color: var(--devui-aide-text);
    margin-bottom: 8px;
  }

  .bh-cells {
    display: grid;
    gap: 3px;
  }

  .bh-cell {
    height: 16px;
    border-radius: 2px;
    cursor: pointer;
    border: 1.5px solid transparent;
    box-sizing: border-box;

    &.active {
      border-color: #ffffff;
    }
  }

  .bh-x-axis {
    margin-top: 6px;
    display: flex;
    justify-content: space-between;
    font-size: 10px;
    color: var(--devui-aide-text);
  }
}

.tile-card {
  padding: 14px;
  border-radius: 8px;
  background: var(--devui-category-search-bg);

  .tile-meta-row {
    display: flex;
    justify-content: space-between;
    font-size: 11px;
    color: var(--devui-aide-text);
    margin-bottom: 10px;
  }

  .tile-grid-box {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 2px;
    background: var(--devui-card-bg);
    border: 1px solid var(--devui-dividing-line);
    padding: 5px;
    border-radius: 6px;
  }

  .tile-row {
    display: grid;
    gap: 2px;
  }

  .tile-cell {
    min-height: 16px;
    aspect-ratio: 1 / 1;
    max-height: 28px;
    border-radius: 2px;
    cursor: pointer;
    border: 1px solid transparent;

    &:hover {
      border-color: var(--devui-brand);
    }

    &.is-selected {
      border-color: var(--devui-title-text);
    }
  }

  .tile-callout {
    position: absolute;
    transform: translate(-50%, -120%);
    padding: 2px 8px;
    border-radius: 4px;
    background: var(--devui-card-bg);
    border: 1px solid rgba(230, 100, 101, 0.7);
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.14);
    color: #e64c52;
    font-size: 11px;
    font-weight: 500;
    white-space: nowrap;
    pointer-events: none;
    z-index: 4;
  }

  .tile-colorbar {
    margin-top: 10px;
    display: flex;
    align-items: center;
    gap: 8px;

    .cb-label {
      font-size: 11px;
      color: var(--devui-aide-text);
      font-variant-numeric: tabular-nums;
    }

    .cb-gradient {
      width: 110px;
      height: 6px;
      border-radius: 999px;
      background: linear-gradient(90deg, var(--devui-dividing-line) 0%, #e89b44 55%, #e64c52 100%);
    }
  }
}

.empty-vis-tip {
  padding: 20px 12px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  text-align: center;
  font-size: 12px;
  color: var(--devui-aide-text);

  .empty-vis-icon {
    color: var(--devui-aide-text);
  }
}

.severity-summary {
  font-size: 12px;
  color: var(--devui-text);
}

.severity-bar-card {
  padding: 12px 14px;
  border-radius: 8px;
  background: var(--devui-category-search-bg);

  .severity-bar {
    height: 22px;
    display: flex;
    gap: 3px;
    border-radius: 4px;
    overflow: hidden;
    font-size: 11px;
    font-weight: 500;
  }

  .sev-seg {
    display: flex;
    align-items: center;
    padding-left: 6px;
    border-radius: 3px;
    white-space: nowrap;
    overflow: hidden;

    &.sev-tiny {
      background: rgba(108, 200, 85, 0.24);
      border: 1px solid rgba(108, 200, 85, 0.55);
      color: #a3e68d;
    }
    &.sev-mid {
      background: rgba(233, 157, 66, 0.26);
      border: 1px solid rgba(233, 157, 66, 0.6);
      color: #f6b868;
    }
    &.sev-high {
      background: rgba(230, 76, 82, 0.28);
      border: 1px solid rgba(230, 76, 82, 0.65);
      color: #f5868a;
    }
  }

  .severity-legend {
    margin-top: 10px;
    display: flex;
    flex-wrap: wrap;
    gap: 10px 14px;
    font-size: 11px;
    color: var(--devui-aide-text);

    .sev-leg-item {
      display: inline-flex;
      align-items: center;
      gap: 5px;
    }

    .swatch {
      width: 8px;
      height: 8px;
      border-radius: 2px;
      display: inline-block;
    }
    .s-tiny {
      background: #6cc855;
    }
    .s-mid {
      background: #e99d42;
    }
    .s-high {
      background: #e64c52;
    }
  }
}

.hist-card {
  padding: 14px;
  border-radius: 8px;
  background: var(--devui-category-search-bg);

  .hist-bars-row {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 8px;
    align-items: end;
  }

  .hist-col {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
  }

  .hist-count {
    height: 14px;
    font-size: 10px;
    color: var(--devui-text);
    font-variant-numeric: tabular-nums;
  }

  .hist-bar-track {
    width: 100%;
    height: 76px;
    display: flex;
    align-items: flex-end;
    justify-content: center;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  }

  .hist-bar {
    width: 70%;
    border-radius: 3px 3px 0 0;
    transition: height 0.2s ease;

    &.bar-tiny {
      background: #6cc855;
    }
    &.bar-mid {
      background: #e99d42;
    }
    &.bar-high {
      background: #e64c52;
    }
  }

  .hist-x-label {
    font-size: 10px;
    color: var(--devui-aide-text);
    white-space: nowrap;
  }
}
</style>
