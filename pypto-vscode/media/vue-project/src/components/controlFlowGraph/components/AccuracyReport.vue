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
  <Teleport to="body">
    <div v-if="modelValue" ref="drawerEl" class="execution-report" :style="{ width: `${width}px` }">
        <!-- 左侧边缘拖拽调宽手柄 -->
        <div
          class="resize-handle"
          :class="{ dragging: isResizing }"
          title="拖动调整面板宽度"
          @mousedown.prevent="startResize"
        ></div>
        <!-- 顶部标题栏 -->
        <div class="report-header">
          <div class="header-title-row">
            <div class="title-left">
              <d-icon name="icon-diagnose" size="18px" color="var(--devui-title-text)"></d-icon>
              <span class="title">执行报告</span>
            </div>
            <div class="close-btn" @click="() => emits('update:modelValue', false)">
              <d-icon name="close" operable></d-icon>
            </div>
          </div>
        </div>

        <!-- 滚动主体 -->
        <div ref="scrollBodyRef" class="report-body">
          <!-- 模块一：精度结果 -->
          <section ref="accuracySectionRef" class="report-section">
            <div class="section-heading">精度结果</div>

            <div class="sub-heading">
              <span>Pass精度校验结果总览</span>
              <d-tooltip overlay-class="com-graph-report-standard-tips" :position="['top', 'right']">
                <i class="icon icon-helping help-icon"></i>
                <template #content>
                  <span>点击卡片可按校验状态筛选 Pass；点击下方趋势点可联动定位左侧控制流画布对应 PATH</span>
                </template>
              </d-tooltip>
            </div>

            <!-- 三栏统计卡片 -->
            <div class="summary-cards">
              <div
                class="summary-card card-pass"
                :class="{ active: activeType === 'PASS' }"
                @click="handleResult('PASS')"
              >
                <div class="card-label">精度校验通过</div>
                <div class="card-value">{{ passCount }}</div>
                <div class="card-status-icon icon-pass" aria-hidden="true">
                  <i class="icon icon-right"></i>
                </div>
              </div>
              <div
                class="summary-card card-fail"
                :class="{ active: activeType === 'FAIL' }"
                @click="handleResult('FAIL')"
              >
                <div class="card-label">精度校验未通过</div>
                <div class="card-value">{{ failTotalCount }}</div>
                <div class="card-status-icon icon-fail" aria-hidden="true">
                  <i class="icon icon-error"></i>
                </div>
              </div>
              <div
                class="summary-card card-skip"
                :class="{ active: activeType === 'SKIP' }"
                @click="handleResult('SKIP')"
              >
                <div class="card-label">未校验</div>
                <div class="card-value">{{ skipCount }}</div>
                <div class="card-status-icon icon-skip" aria-hidden="true">
                  <i class="icon icon-forbidding"></i>
                </div>
              </div>
            </div>

            <!-- Pass 精度偏差趋势图 -->
            <div class="sub-heading sub-heading-spaced">
              <span>Pass精度偏差</span>
            </div>

            <div class="deviation-chart-card">
              <div class="chart-legend">
                <span class="legend-item"><span class="legend-swatch swatch-tiny"></span><span>极小 &lt; 1e-5</span></span>
                <span class="legend-item"><span class="legend-swatch swatch-mid"></span><span>中等 1e-5~1e-3</span></span>
                <span class="legend-item"><span class="legend-swatch swatch-high"></span><span>超容差 &gt;1e-3</span></span>
              </div>

              <div class="chart-main-area" v-if="chartPoints.length > 0">
                <!-- 左侧 Y 轴刻度（HTML 排版，永不变形） -->
                <div class="chart-y-axis">
                  <span>1e-2</span>
                  <span>1e-4</span>
                  <span>1e-6</span>
                </div>

                <!-- 右侧绘图区 -->
                <div class="chart-plot-col">
                  <div class="chart-plot-canvas">
                    <svg class="deviation-svg" :viewBox="`0 0 ${svgW} ${svgH}`" preserveAspectRatio="none">
                      <defs>
                        <linearGradient id="jumpUpGrad" x1="0" y1="1" x2="0" y2="0">
                          <stop offset="0%" stop-color="#7a818c" />
                          <stop offset="50%" stop-color="#d89b48" />
                          <stop offset="100%" stop-color="#e66465" />
                        </linearGradient>
                        <linearGradient id="jumpDownGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stop-color="#e66465" />
                          <stop offset="50%" stop-color="#d89b48" />
                          <stop offset="100%" stop-color="#7a818c" />
                        </linearGradient>
                      </defs>
                      <!-- 水平虚线网格 -->
                      <line v-for="tick in yTicks" :key="tick.label" x1="0" :x2="svgW" :y1="tick.y" :y2="tick.y" class="grid-line" vector-effect="non-scaling-stroke" />

                      <!-- 选中/首错垂直参考虚线 -->
                      <line
                        v-if="activeChartPoint"
                        :x1="activeChartPoint.x"
                        :x2="activeChartPoint.x"
                        :y1="activeChartPoint.y"
                        :y2="svgH"
                        :class="['focus-vline', `vline-${activeChartPoint.primaryStatus}`]"
                        vector-effect="non-scaling-stroke"
                      />

                      <!-- 逐段折线：正常灰、跃升/回落灰→橙→红渐变、持续超容差红 -->
                      <line
                        v-for="seg in chartSegments"
                        :key="seg.key"
                        :x1="seg.x1"
                        :y1="seg.y1"
                        :x2="seg.x2"
                        :y2="seg.y2"
                        :stroke="seg.stroke"
                        class="trend-segment"
                        vector-effect="non-scaling-stroke"
                      />
                    </svg>

                    <!-- 选中节点精致圆点（颜色与状态严格一致） -->
                    <div
                      v-if="activeChartPoint"
                      :class="['focus-point-ring', `status-${activeChartPoint.primaryStatus}`]"
                      :style="{
                        left: `${activeChartPoint.xPct}%`,
                        top: `${activeChartPoint.yPct}%`,
                      }"
                    ></div>
                  </div>

                  <!-- 底部 Pass 点阵条（扩大点击热区 + 邻域鱼眼微动效） -->
                  <div class="pass-dot-strip" @mouseleave="hoveredDotIdx = -1">
                    <span
                      v-for="(pt, idx) in chartPoints"
                      :key="`dot-${pt.key}`"
                      class="strip-dot-hit"
                      :title="`${pt.fullName} · ${pt.statusLabel}`"
                      @mouseenter="hoveredDotIdx = idx"
                      @click="handlePointClick(pt)"
                    >
                      <span
                        :class="[
                          'strip-dot',
                          `strip-${pt.primaryStatus}`,
                          { active: pt.isActive, hovered: hoveredDotIdx === idx },
                        ]"
                        :style="getDotStyle(idx, pt.isActive)"
                      ></span>
                    </span>
                  </div>

                  <!-- 底部 X 轴标签：悬停/选中 Pass 精准对齐，靠近边缘自动避让 -->
                  <div class="chart-x-labels">
                    <span
                      class="x-edge x-start"
                      :style="{ opacity: displayXPoint && displayXPoint.xPct < 18 ? 0 : 1 }"
                    >{{ firstPassLabel }}</span>
                    <span
                      v-if="displayXPoint"
                      class="x-focus"
                      :style="{ left: `${Math.min(Math.max(displayXPoint.xPct, 6), 94)}%` }"
                    >
                      {{ displayXPoint.shortLabel }}
                    </span>
                    <span
                      class="x-edge x-end"
                      :style="{ opacity: displayXPoint && displayXPoint.xPct > 82 ? 0 : 1 }"
                    >{{ lastPassLabel }}</span>
                  </div>
                </div>
              </div>
              <div v-else class="chart-empty">暂无 Pass 校验数据</div>
            </div>

            <!-- 双栏当前选中摘要卡 -->
            <div class="selected-info-grid" v-if="activeChartPoint">
              <div class="info-card" @click="handlePointClick(activeChartPoint)">
                <div class="info-card-head">
                  <span class="info-card-label">当前选中Pass</span>
                  <button
                    v-if="selectedBlock"
                    class="cancel-locate-btn"
                    @click.stop="handleCancelSelect"
                  >
                    取消定位
                  </button>
                </div>
                <div class="info-card-main">
                  <span class="pass-id">{{ activePassShortLabel }}</span>
                  <span v-if="activeChartPoint.item.isFirstFail" class="badge-first-fail">1st FAIL</span>
                  <span v-else-if="activeChartPoint.isAbnormal" class="badge-first-fail">FAIL</span>
                  <span v-else-if="activeChartPoint.primaryStatus === 'PASS'" class="badge-pass">PASS</span>
                  <span v-else class="badge-skip">SKIP</span>
                </div>
                <div class="info-card-sub" :title="activeChartPoint.item.pass_name">
                  {{ activeChartPoint.item.pass_name || '-' }}
                </div>
              </div>
              <div class="info-card">
                <div class="info-card-label">精度偏差</div>
                <div class="info-card-main">
                  <span class="dev-value" :class="{ 'is-fail': activeChartPoint.isAbnormal }">
                    {{ activeChartPoint.deviationText }}
                  </span>
                </div>
                <div class="info-card-sub">
                  {{ activeChartPoint.deviationSubText }}
                </div>
              </div>
            </div>

            <!-- Pass 列表小标题（与上方小标题层级与间距完全统一） -->
            <div class="sub-heading sub-heading-between sub-heading-spaced pass-list-heading" @click="showPassList = !showPassList">
              <div class="pass-list-heading-left">
                <span>{{ activeFilterLabel }}</span>
                <span class="pass-list-count">({{ overviewList.length }})</span>
              </div>
              <div class="sub-actions">
                <button
                  v-if="activeType"
                  class="text-action-btn"
                  @click.stop="handleClearFilter"
                >
                  清除筛选
                </button>
                <span class="pass-list-toggle-btn">
                  <span>{{ showPassList ? '收起' : '展开' }}</span>
                  <i :class="['pass-list-chevron', showPassList ? 'icon-chevron-up' : 'icon-chevron-down']"></i>
                </span>
              </div>
            </div>

            <!-- 整体收纳在一个卡片内的 Pass 列表 -->
            <div v-if="showPassList" class="pass-list-card">
              <div v-if="overviewList.length === 0" class="pass-list-empty">
                <svg viewBox="0 0 36 36" width="30" height="30" fill="none" aria-hidden="true">
                  <rect x="6" y="7" width="24" height="22" rx="4" stroke="currentColor" stroke-width="1.3" stroke-dasharray="3 2.5" opacity="0.5" />
                  <path d="M12 15H24M12 20H20" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" opacity="0.45" />
                </svg>
                <span>暂无{{ activeFilterLabel }}记录</span>
              </div>
              <div v-else class="overview-blocks" ref="blocksContainerRef">
                <template v-for="item in overviewList" :key="`${item.index}_${item.pass_name}`">
                  <div
                    :class="[
                      'block',
                      `block-${item.status[0]}`,
                      { selected: selectedBlock?.pass_name === item.pass_name },
                    ]"
                    @click="handleBlockClick(item)"
                  >
                    <span class="block-number">{{ String(item.index).padStart(2, '0') }}</span>
                    <span class="block-name" :title="item.pass_name">{{ item.pass_name }}</span>
                    <span v-if="item?.isFirstExce" class="tag exc-tag" style="margin-left: auto">1st Exc</span>
                    <span
                      v-else-if="item?.status?.includes('EXCEPTION')"
                      class="tag exc-tag"
                      style="margin-left: auto"
                    >Exc</span>
                    <span
                      v-if="item?.isFirstFail"
                      class="tag fail-tag"
                      :style="{
                        'margin-left': item?.status?.includes('EXCEPTION') ? '8px' : 'auto',
                      }"
                    >1st Fail</span>
                    <span
                      v-else-if="item?.status?.includes('FAIL')"
                      class="tag fail-tag"
                      :style="{
                        'margin-left': item?.status?.includes('EXCEPTION') ? '8px' : 'auto',
                      }"
                    >Fail</span>
                  </div>
                </template>
              </div>
            </div>
          </section>

          <!-- 模块二：性能统计 -->
          <section ref="perfSectionRef" class="report-section">
            <div class="section-heading">性能统计</div>

            <div class="perf-card">
              <div class="perf-row">
                <div class="perf-metric">
                  <div class="perf-label">任务耗时 (μs)</div>
                  <div class="perf-value">{{ perfMetrics.taskDuration }}</div>
                </div>
                <div class="perf-metric">
                  <div class="perf-label">iCache 命中率</div>
                  <div class="perf-value">
                    {{ perfMetrics.iCacheHitRate }}<span v-if="perfMetrics.iCacheHitRate !== '/'" class="perf-unit"> %</span>
                  </div>
                </div>
              </div>
            </div>

            <div class="perf-card">
              <div class="perf-row">
                <div class="perf-metric">
                  <div class="perf-label">AICore Time (μs)</div>
                  <div class="perf-value">{{ perfMetrics.aiCoreTime }}</div>
                </div>
                <div class="perf-metric">
                  <div class="perf-label">AICore 使用率</div>
                  <div class="perf-value">
                    {{ perfMetrics.aiCoreUsage }}<span v-if="perfMetrics.aiCoreUsage !== '/'" class="perf-unit"> %</span>
                  </div>
                </div>
              </div>
              <div class="perf-row perf-row-sub">
                <div class="perf-metric">
                  <div class="perf-label">Cube 时钟周期</div>
                  <div class="perf-value value-cube">{{ perfMetrics.cubeCycles }}</div>
                </div>
                <div class="perf-metric">
                  <div class="perf-label">Vector 时钟周期</div>
                  <div class="perf-value value-vector">{{ perfMetrics.vectorCycles }}</div>
                </div>
              </div>
              <div class="ratio-bar" v-if="perfMetrics.hasRatio">
                <div class="ratio-cube" :style="{ width: `${perfMetrics.cubeRatio}%` }">
                  <span>{{ perfMetrics.cubeRatio }}%</span>
                </div>
                <div class="ratio-vector" :style="{ width: `${perfMetrics.vectorRatio}%` }">
                  <span>{{ perfMetrics.vectorRatio }}%</span>
                </div>
              </div>
              <div class="ratio-bar" v-else>
                <div class="ratio-cube" style="width: 50%"><span>/</span></div>
                <div class="ratio-vector" style="width: 50%"><span>/</span></div>
              </div>
            </div>
          </section>
        </div>
      </div>
  </Teleport>
</template>

<script setup lang="ts">
import { watch, ref, computed, onUnmounted } from 'vue';

const props = defineProps({
  modelValue: Boolean,
  width: {
    type: Number,
    default: 460,
  },
  envName: {
    type: String,
    default: '910B',
  },
  testCaseName: {
    type: String,
    default: '',
  },
  perfData: {
    type: Object,
    default: () => ({}),
  },
  data: {
    type: Object,
    default: () => ({
      successPass: [],
      errorPass: [],
      exceptionPass: [],
      skipPass: [],
      pass_cnt: 0,
      fail_cnt: 0,
      exception_cnt: 0,
      skip_cnt: 0,
    }),
  },
});

const emits = defineEmits(['update:modelValue', 'update:width', 'block-click']);

const isResizing = ref(false);
const MIN_PANEL_WIDTH = 340;
const getMaxPanelWidth = () => Math.max(MIN_PANEL_WIDTH, Math.min(760, Math.floor(window.innerWidth * 0.65)));

const onResizeMove = (e: MouseEvent) => {
  if (!isResizing.value) return;
  const nextWidth = Math.round(window.innerWidth - e.clientX);
  const clamped = Math.min(Math.max(nextWidth, MIN_PANEL_WIDTH), getMaxPanelWidth());
  emits('update:width', clamped);
};

const stopResize = () => {
  if (!isResizing.value) return;
  isResizing.value = false;
  document.body.style.cursor = '';
  document.body.style.userSelect = '';
  window.removeEventListener('mousemove', onResizeMove);
  window.removeEventListener('mouseup', stopResize);
};

const startResize = () => {
  isResizing.value = true;
  document.body.style.cursor = 'col-resize';
  document.body.style.userSelect = 'none';
  window.addEventListener('mousemove', onResizeMove);
  window.addEventListener('mouseup', stopResize);
};

onUnmounted(() => {
  stopResize();
});

const drawerEl = ref<HTMLElement | null>(null);
const scrollBodyRef = ref<HTMLElement | null>(null);
const accuracySectionRef = ref<HTMLElement | null>(null);
const perfSectionRef = ref<HTMLElement | null>(null);
const insightSectionRef = ref<HTMLElement | null>(null);
const blocksContainerRef = ref<HTMLElement | null>(null);

const dataList = ref<Record<string, any>>({});
const activeType = ref<string | null>(null);
const selectedBlock = ref<any>(null);
const showPassList = ref(false);

const envLabel = computed(() => props.envName || '910B');
const testCaseLabel = computed(() => props.testCaseName || 'glm_0801');

const passCount = computed(() => props.data?.successPass?.length ?? 0);
const failTotalCount = computed(
  () => (props.data?.errorPass?.length ?? 0) + (props.data?.exceptionPass?.length ?? 0),
);
const skipCount = computed(() => props.data?.skipPass?.length ?? 0);

const allPassList = computed(() => {
  return Object.values(dataList.value).sort((a: any, b: any) => a.index - b.index);
});

const overviewList = computed(() => {
  if (activeType.value === 'FAIL') {
    return allPassList.value.filter(
      (item: any) => item?.status.includes('FAIL') || item?.status.includes('EXCEPTION'),
    );
  }
  if (activeType.value) {
    return allPassList.value.filter((item: any) => item?.status.includes(activeType.value));
  }
  return allPassList.value;
});

// SVG 折线图逻辑坐标系（Y轴文字在外部HTML，内部铺满 plot 区域）
const svgW = 1000;
const svgH = 100;
const padT = 16;
const padB = 10;

const yTicks = [
  { label: '1e-2', y: padT },
  { label: '1e-4', y: padT + (svgH - padT - padB) * 0.5 },
  { label: '1e-6', y: svgH - padB },
];

const formatPassIndex = (idx: number) => `Pass_${String(idx).padStart(2, '0')}`;

const chartPoints = computed(() => {
  const list = allPassList.value;
  if (!list.length) return [];
  const plotH = svgH - padT - padB;
  const stepX = list.length > 1 ? svgW / (list.length - 1) : 0;

  return list.map((item: any, idx: number) => {
    const isAbnormal = item.status.includes('FAIL') || item.status.includes('EXCEPTION');
    const primaryStatus = item.status.includes('FAIL')
      ? 'FAIL'
      : item.status.includes('EXCEPTION')
        ? 'EXCEPTION'
        : item.status.includes('PASS')
          ? 'PASS'
          : 'SKIP';

    const shortLabel = formatPassIndex(item.index);
    const fullName = item.pass_name ? `${shortLabel}_${item.pass_name}` : shortLabel;
    const realMetric = (props.data as any)?.passMetrics?.[fullName];

    const fmtErr = (n: number): string => {
      if (!Number.isFinite(n)) return '/';
      if (n === 0) return '0';
      const abs = Math.abs(n);
      if (abs >= 1e4 || abs < 1e-3) return n.toExponential(2);
      if (abs >= 10) return Number(n.toFixed(2)).toString();
      return Number(n.toFixed(4)).toString();
    };

    // 基于 verify_graph_result_brief.csv 真实 MRE/MAE 定位与展示（绝不伪造数值）
    let ratio = 0.94;
    let deviationText = '/';
    let deviationSubText = '未参与精度校验';
    if (realMetric && realMetric.totalRecords > 0) {
      const mre = Number(realMetric.maxMre) || 0;
      const mae = Number(realMetric.maxMae) || 0;
      // 对数映射 1e-6 -> 0.92, 1e-2 -> 0.08
      if (mre <= 0) {
        ratio = 0.92;
      } else {
        const logVal = Math.log10(mre);
        const clamped = Math.min(Math.max(logVal, -6), -2);
        ratio = 0.92 - ((clamped - -6) / 4) * 0.84;
      }
      deviationText = `MRE ${fmtErr(mre)}`;
      if (realMetric.failRecords > 0) {
        deviationSubText = `MAE ${fmtErr(mae)} · ${realMetric.failRecords}/${realMetric.totalRecords} 项异常`;
      } else {
        deviationSubText = `MAE ${fmtErr(mae)} · ${realMetric.totalRecords} 项均通过`;
      }
    } else if (isAbnormal) {
      ratio = item.isFirstFail || item.isFirstExce ? 0.08 : 0.16;
      deviationText = primaryStatus;
      deviationSubText = item.isFirstFail ? '首个精度校验未通过 Pass' : '超出容差阈值';
    } else if (primaryStatus === 'PASS') {
      ratio = 0.92;
      deviationText = '0';
      deviationSubText = '精度校验通过';
    }

    const x = list.length > 1 ? idx * stepX : svgW / 2;
    const y = padT + plotH * ratio;
    const xPct = (x / svgW) * 100;
    const yPct = (y / svgH) * 100;
    const isActive = selectedBlock.value
      ? selectedBlock.value.pass_name === item.pass_name && selectedBlock.value.index === item.index
      : Boolean(item.isFirstFail || item.isFirstExce);

    return {
      key: `${item.index}_${item.pass_name}`,
      x,
      y,
      xPct,
      yPct,
      item,
      isAbnormal,
      primaryStatus,
      shortLabel,
      fullName,
      statusLabel: primaryStatus,
      deviationText,
      deviationSubText,
      isActive,
    };
  });
});

const firstFailPoint = computed(() => {
  return chartPoints.value.find((p) => p.item.isFirstFail || p.item.isFirstExce) || null;
});

const activeChartPoint = computed(() => {
  return (
    chartPoints.value.find((p) => p.isActive) ||
    firstFailPoint.value ||
    chartPoints.value[chartPoints.value.length - 1] ||
    null
  );
});

// 逐段折线：正常灰、跃升灰→橙→红渐变、持续异常红
const chartSegments = computed(() => {
  const pts = chartPoints.value;
  if (pts.length < 2) return [];
  const segs: Array<{ key: string; x1: number; y1: number; x2: number; y2: number; stroke: string }> = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    let stroke = '#858b94';
    if (a.isAbnormal && b.isAbnormal) {
      stroke = '#e66465';
    } else if (!a.isAbnormal && b.isAbnormal) {
      stroke = 'url(#jumpUpGrad)';
    } else if (a.isAbnormal && !b.isAbnormal) {
      stroke = 'url(#jumpDownGrad)';
    }
    segs.push({
      key: `${a.key}-${b.key}`,
      x1: a.x,
      y1: a.y,
      x2: b.x,
      y2: b.y,
      stroke,
    });
  }
  return segs;
});

const firstPassLabel = computed(() => chartPoints.value[0]?.shortLabel || 'Pass_00');
const lastPassLabel = computed(
  () => chartPoints.value[chartPoints.value.length - 1]?.shortLabel || 'Pass_36',
);
const activePassShortLabel = computed(() => activeChartPoint.value?.shortLabel || '');

// 点阵条悬停鱼眼微动效
const hoveredDotIdx = ref(-1);
const displayXPoint = computed(() => {
  if (hoveredDotIdx.value >= 0 && chartPoints.value[hoveredDotIdx.value]) {
    return chartPoints.value[hoveredDotIdx.value];
  }
  return activeChartPoint.value;
});
const getDotStyle = (idx: number, isActive: boolean) => {
  if (hoveredDotIdx.value < 0) {
    return isActive ? { transform: 'scale(1.45)' } : {};
  }
  const dist = Math.abs(idx - hoveredDotIdx.value);
  if (dist === 0) return { transform: 'translateY(-1.5px) scale(1.65)' };
  if (dist === 1) return { transform: 'translateY(-0.6px) scale(1.26)' };
  if (dist === 2) return { transform: 'translateY(-0.2px) scale(1.08)' };
  return isActive ? { transform: 'scale(1.3)' } : {};
};

// 性能统计：仅展示真实传入的字段，未接入时显示 '/'（不写死 mock 假数值）
const perfMetrics = computed(() => {
  const p = props.perfData || {};
  const hasRatio = p.cubeRatio !== undefined && p.cubeRatio !== null;
  const cubeRatio = hasRatio ? Number(p.cubeRatio) : 0;
  const vectorRatio = hasRatio ? Math.max(0, 100 - cubeRatio) : 0;
  return {
    taskDuration: p.taskDuration ?? '/',
    iCacheHitRate: p.iCacheHitRate ?? '/',
    aiCoreTime: p.aiCoreTime ?? '/',
    aiCoreUsage: p.aiCoreUsage ?? '/',
    cubeCycles: p.cubeCycles ?? '/',
    vectorCycles: p.vectorCycles ?? '/',
    hasRatio,
    cubeRatio,
    vectorRatio,
  };
});

const init = () => {
  dataList.value = {};
  let firstFailFound = false;
  let firstExceFound = false;

  for (const item of props.data?.successPass ?? []) {
    const splitName = item?.split('_');
    const key = String(item);
    dataList.value[key] = {
      pass_name: splitName?.slice(2).join('_') || splitName?.[2] || '',
      status: ['PASS'],
      index: Number(splitName?.[1] || 0),
    };
  }
  for (const item of props.data?.skipPass ?? []) {
    const splitName = item?.split('_');
    const key = String(item);
    dataList.value[key] = {
      pass_name: splitName?.slice(2).join('_') || splitName?.[2] || '',
      status: ['SKIP'],
      index: Number(splitName?.[1] || 0),
    };
  }
  for (const item of props.data?.exceptionPass ?? []) {
    const splitName = item?.pass_name?.split('_') || [];
    const key = String(item?.pass_name || '');
    dataList.value[key] = {
      pass_name: splitName?.slice(2).join('_') || splitName?.[2] || '',
      status: ['EXCEPTION'],
      index: Number(splitName?.[1] || 0),
      excFuncMagicName: item.func_magicName,
    };
    if (!firstExceFound) {
      dataList.value[key].isFirstExce = true;
      firstExceFound = true;
    }
  }
  for (const item of props.data?.errorPass ?? []) {
    const splitName = item?.pass_name?.split('_') || [];
    const key = String(item?.pass_name || '');
    if (dataList.value[key]) {
      dataList.value[key].failFuncMagicName = item.func_magicName;
      dataList.value[key].status.push('FAIL');
    } else {
      dataList.value[key] = {
        pass_name: splitName?.slice(2).join('_') || splitName?.[2] || '',
        status: ['FAIL'],
        index: Number(splitName?.[1] || 0),
        failFuncMagicName: item.func_magicName,
      };
    }
    if (!firstFailFound) {
      dataList.value[key].isFirstFail = true;
      firstFailFound = true;
    }
  }
};

watch(
  () => [props.modelValue, props.data],
  ([val]) => {
    if (val) {
      init();
    }
  },
  { deep: true, immediate: true },
);

watch(activeType, () => {
  if (selectedBlock.value) {
    emits('block-click', selectedBlock.value, activeType.value);
  }
});

const activeFilterLabel = computed(() => {
  if (activeType.value === 'PASS') return '精度校验通过';
  if (activeType.value === 'FAIL') return '精度校验未通过';
  if (activeType.value === 'SKIP') return '未校验 Pass';
  return '全部 Pass 列表';
});

const handleResult = (type: string) => {
  if (activeType.value === type) {
    activeType.value = null;
    showPassList.value = false;
  } else {
    activeType.value = type;
    showPassList.value = true;
  }
};

const handleClearFilter = () => {
  activeType.value = null;
};

const handleBlockClick = (item: any) => {
  if (!item.status.includes('FAIL') && !item.status.includes('EXCEPTION')) return;
  selectedBlock.value = selectedBlock.value?.pass_name === item.pass_name ? null : item;
  emits('block-click', selectedBlock.value, activeType.value);
};

const handlePointClick = (pt: any) => {
  if (!pt?.item) return;
  selectedBlock.value = pt.item;
  if (pt.isAbnormal) {
    emits('block-click', pt.item, activeType.value);
  }
};

const handleCancelSelect = () => {
  selectedBlock.value = null;
  emits('block-click', null, activeType.value);
};

const scrollToSection = (section: 'accuracy' | 'perf' | 'insight') => {
  const target =
    section === 'perf'
      ? perfSectionRef.value
      : section === 'insight'
        ? insightSectionRef.value
        : accuracySectionRef.value;
  if (target) {
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
};

defineExpose({ scrollToSection });
</script>

<style lang="scss" scoped>
@use 'devui-theme/styles-var/devui-var.scss' as *;

.execution-report {
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  z-index: 100;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  background: var(--devui-card-bg);
  border-left: 1px solid var(--devui-category-search-bg);
  padding: 20px;
  color: var(--devui-text);

  .resize-handle {
    position: absolute;
    left: -3px;
    top: 0;
    bottom: 0;
    width: 6px;
    cursor: col-resize;
    z-index: 10;
    transition: background-color 0.15s ease;

    &::after {
      content: '';
      position: absolute;
      left: 2px;
      top: 0;
      bottom: 0;
      width: 2px;
      background: transparent;
      transition: background-color 0.15s ease;
    }

    &:hover::after,
    &.dragging::after {
      background: var(--devui-brand, #5e9eff);
    }
  }
}

.report-header {
  flex-shrink: 0;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--devui-category-search-bg);

  .header-title-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: 26px;
  }

  .title-left {
    display: flex;
    align-items: center;
    gap: 8px;

    .title {
      font-size: 18px;
      line-height: 22px;
      font-weight: 600;
      color: var(--devui-title-text);
    }
  }

  .close-btn {
    width: 22px;
    height: 22px;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 4px;
    color: var(--devui-aide-text);
    cursor: pointer;

    &:hover {
      background: var(--devui-category-search-bg);
      color: var(--devui-title-text);
    }
  }

  .meta-row {
    margin-top: 10px;
    display: flex;
    align-items: center;
    gap: 16px;
    font-size: 12px;
    line-height: 18px;
    color: var(--devui-aide-text);
    overflow: hidden;

    .meta-item {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      white-space: nowrap;
    }

    .meta-case {
      flex: 1;
      min-width: 0;

      .meta-value {
        overflow: hidden;
        text-overflow: ellipsis;
      }
    }

    .meta-value {
      color: var(--devui-text);
    }

    .meta-arrow {
      font-size: 10px;
      opacity: 0.65;
      margin-left: 2px;
    }
  }
}

.report-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding-top: 16px;
  padding-right: 2px;

  &::-webkit-scrollbar {
    width: 5px;
    height: 5px;
  }
  &::-webkit-scrollbar-track {
    background: transparent;
  }
  &::-webkit-scrollbar-thumb {
    border-radius: 999px;
    background: transparent;
    transition: background-color 0.2s ease;
  }
  &:hover::-webkit-scrollbar-thumb {
    background: rgba(144, 147, 153, 0.26);
  }
  &::-webkit-scrollbar-thumb:hover {
    background: rgba(144, 147, 153, 0.42);
  }
}

.report-section {
  margin-bottom: 20px;

  .section-heading {
    font-size: 14px;
    line-height: 20px;
    font-weight: 600;
    color: var(--devui-primary-text);
    margin-bottom: 12px;
  }

  .sub-heading {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    line-height: 18px;
    font-weight: 400;
    color: var(--devui-secondary-text);
    margin-bottom: 8px;

    &.sub-heading-spaced {
      margin-top: 16px;
    }

    &.sub-heading-between {
      justify-content: space-between;
    }

    &.pass-list-heading {
      cursor: pointer;
      user-select: none;

      .pass-list-heading-left {
        display: inline-flex;
        align-items: center;
        gap: 4px;
      }

      .pass-list-count {
        font-variant-numeric: tabular-nums;
      }

      .pass-list-toggle-btn {
        display: inline-flex;
        align-items: center;
        gap: 3px;
        color: var(--devui-secondary-text);
        transition: color 0.15s ease;

        .pass-list-chevron {
          font-size: 12px;
        }
      }

      &:hover .pass-list-toggle-btn {
        color: var(--devui-primary-text);
      }
    }

    .help-icon {
      font-size: 12px;
      cursor: pointer;
      color: var(--devui-secondary-text);
    }
  }

  .sub-actions {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .text-action-btn {
    background: none;
    border: none;
    padding: 0;
    font-size: 12px;
    color: var(--devui-link, #5e9eff);
    cursor: pointer;

    &:hover {
      text-decoration: underline;
    }
  }
}

/* 三栏统计卡片：对齐泳道图卡片质感 */
.summary-cards {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;

  .summary-card {
    position: relative;
    overflow: hidden;
    border-radius: 8px;
    padding: 14px 16px;
    background: var(--devui-category-search-bg);
    border: 1px solid transparent;
    cursor: pointer;
    transition: border-color 0.15s ease, filter 0.15s ease;

    &:hover {
      border-color: var(--devui-line);
    }

    &.active {
      border-color: var(--devui-brand, #5e9eff);
    }

    .card-label {
      font-size: 12px;
      line-height: 18px;
      font-weight: 400;
      color: var(--devui-secondary-text);
      margin-bottom: 8px;
      white-space: nowrap;
    }

    .card-value {
      font-size: 24px;
      font-weight: 500;
      line-height: 32px;
      font-variant-numeric: tabular-nums;
    }

    &.card-pass .card-value {
      color: #7cc961;
    }
    &.card-fail .card-value {
      color: #e66465;
    }
    &.card-skip .card-value {
      color: var(--devui-primary-text);
    }

    .card-status-icon {
      position: absolute;
      right: 12px;
      bottom: 12px;
      width: 26px;
      height: 26px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      opacity: 0.48;
      pointer-events: none;

      i {
        font-size: 15px;
      }

      &.icon-pass {
        background-color: rgba(135, 200, 89, 0.16);
        i {
          color: rgba(135, 200, 89, 0.85);
        }
      }

      &.icon-fail {
        background-color: rgba(230, 100, 101, 0.16);
        i {
          color: rgba(230, 100, 101, 0.85);
        }
      }

      &.icon-skip {
        background-color: rgba(179, 179, 179, 0.14);
        i {
          color: rgba(179, 179, 179, 0.8);
        }
      }
    }
  }
}

/* Pass 精度偏差趋势图：1:1 还原设计稿比例与质感 */
.deviation-chart-card {
  position: relative;
  border-radius: 8px;
  padding: 16px 16px 14px;
  background: var(--devui-category-search-bg);

  .chart-legend {
    display: flex;
    flex-direction: row;
    flex-wrap: nowrap;
    align-items: center;
    gap: 10px;
    font-size: 12px;
    line-height: 18px;
    color: var(--devui-secondary-text);
    margin-bottom: 14px;
    overflow: hidden;

    .legend-item {
      display: inline-flex;
      flex-direction: row;
      align-items: center;
      gap: 5px;
      white-space: nowrap;
      flex-shrink: 0;
    }

    .legend-swatch {
      width: 10px;
      height: 10px;
      border-radius: 3px;
      flex-shrink: 0;
      display: inline-block;
    }
    .swatch-tiny {
      background: #8c929c;
    }
    .swatch-mid {
      background: #e99d42;
    }
    .swatch-high {
      background: #e66465;
    }
  }

  .chart-main-area {
    display: flex;
    align-items: stretch;
    gap: 12px;
  }

  .chart-y-axis {
    width: 34px;
    height: 92px;
    padding: 9px 0 3px;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    align-items: flex-end;
    flex-shrink: 0;
    font-size: 12px;
    line-height: 1;
    color: var(--devui-secondary-text);
    font-variant-numeric: tabular-nums;
  }

  .chart-plot-col {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }

  .chart-plot-canvas {
    position: relative;
    width: 100%;
    height: 92px;
  }

  .deviation-svg {
    width: 100%;
    height: 100%;
    display: block;
    overflow: visible;

    .grid-line {
      stroke: rgba(255, 255, 255, 0.08);
      stroke-dasharray: 2 3;
      stroke-width: 1;
    }

    .focus-vline {
      stroke: rgba(133, 139, 148, 0.45);
      stroke-dasharray: 2 3;
      stroke-width: 1;

      &.vline-FAIL {
        stroke: rgba(230, 100, 101, 0.5);
      }
      &.vline-EXCEPTION {
        stroke: rgba(233, 157, 66, 0.5);
      }
      &.vline-PASS {
        stroke: rgba(124, 201, 97, 0.5);
      }
    }

    .trend-segment {
      stroke-width: 2;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
  }

  .focus-point-ring {
    position: absolute;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    transform: translate(-50%, -50%);
    border: 1.5px solid var(--devui-category-search-bg);
    background: #767d87;
    box-shadow: 0 0 0 3px rgba(133, 139, 148, 0.22);
    pointer-events: none;
    transition: left 0.15s ease, top 0.15s ease;

    &.status-PASS {
      background: #7cc961;
      box-shadow: 0 0 0 3px rgba(124, 201, 97, 0.24);
    }

    &.status-FAIL {
      background: #e66465;
      box-shadow: 0 0 0 3px rgba(230, 100, 101, 0.26);
    }

    &.status-EXCEPTION {
      background: #e99d42;
      box-shadow: 0 0 0 3px rgba(233, 157, 66, 0.26);
    }

    &.status-SKIP {
      background: #767d87;
      box-shadow: 0 0 0 3px rgba(133, 139, 148, 0.22);
    }
  }

  .chart-callout {
    position: absolute;
    transform: translateX(-50%);
    pointer-events: none;
    text-align: center;
    white-space: nowrap;

    .callout-name {
      font-size: 12px;
      line-height: 16px;
      color: var(--devui-aide-text);
      margin-bottom: 2px;
    }

    .callout-val {
      font-size: 13px;
      line-height: 16px;
      font-weight: 500;
      color: #7cc961;

      &.is-fail {
        color: #e66465;
      }
    }
  }

  .chart-empty {
    height: 90px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 12px;
    color: var(--devui-aide-text);
  }

  .pass-dot-strip {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-top: 4px;
    height: 22px;

    .strip-dot-hit {
      flex: 1;
      height: 22px;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;

      &:first-child {
        justify-content: flex-start;
      }

      &:last-child {
        justify-content: flex-end;
      }
    }

    .strip-dot {
      width: 4px;
      height: 4px;
      border-radius: 50%;
      flex-shrink: 0;
      transition:
        transform 0.18s cubic-bezier(0.22, 1, 0.36, 1),
        box-shadow 0.18s ease,
        opacity 0.15s ease;
      will-change: transform;

      &.strip-PASS {
        background: #7cc961;
        &.active,
        &.hovered {
          box-shadow: 0 0 0 1.4px rgba(124, 201, 97, 0.32);
        }
      }
      &.strip-FAIL {
        background: #e66465;
        &.active,
        &.hovered {
          box-shadow: 0 0 0 1.4px rgba(230, 100, 101, 0.36);
        }
      }
      &.strip-EXCEPTION {
        background: #e99d42;
        &.active,
        &.hovered {
          box-shadow: 0 0 0 1.4px rgba(233, 157, 66, 0.36);
        }
      }
      &.strip-SKIP {
        background: #767d87;
        &.active,
        &.hovered {
          box-shadow: 0 0 0 1.4px rgba(140, 148, 160, 0.32);
        }
      }
    }
  }

  .chart-x-labels {
    position: relative;
    height: 18px;
    margin-top: 4px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 12px;
    color: var(--devui-aide-text);
    font-variant-numeric: tabular-nums;

    .x-edge {
      transition: opacity 0.15s ease;
    }

    .x-focus {
      position: absolute;
      transform: translateX(-50%);
      color: var(--devui-title-text);
      font-weight: 500;
      white-space: nowrap;
      transition: left 0.15s ease;
    }
  }
}

/* 双栏选中摘要卡 */
.selected-info-grid {
  margin-top: 12px;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;

  .info-card {
    border-radius: 8px;
    padding: 14px 16px;
    background: var(--devui-category-search-bg);
    border: 1px solid transparent;
    cursor: pointer;
    transition: border-color 0.15s ease;

    &:hover {
      border-color: var(--devui-line);
    }

    .info-card-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 8px;

      .info-card-label {
        margin-bottom: 0;
      }

      .cancel-locate-btn {
        border: none;
        background: rgba(94, 158, 255, 0.12);
        padding: 1px 6px;
        border-radius: 4px;
        font-size: 11px;
        line-height: 16px;
        color: #5e9eff;
        cursor: pointer;
        transition: background-color 0.15s ease, color 0.15s ease;

        &:hover {
          background: rgba(94, 158, 255, 0.22);
          color: #82b4ff;
        }
      }
    }

    .info-card-label {
      font-size: 12px;
      line-height: 18px;
      font-weight: 400;
      color: var(--devui-secondary-text);
      margin-bottom: 8px;
    }

    .info-card-main {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 6px;

      .pass-id {
        font-size: 20px;
        line-height: 26px;
        font-weight: 500;
        color: var(--devui-primary-text);
      }

      .badge-first-fail {
        font-size: 11px;
        font-weight: 500;
        padding: 1px 6px;
        border-radius: 4px;
        background: rgba(230, 100, 101, 0.18);
        color: #f07677;
        white-space: nowrap;
        flex-shrink: 0;
      }

      .badge-pass {
        font-size: 11px;
        padding: 1px 6px;
        border-radius: 4px;
        background: rgba(124, 201, 97, 0.18);
        color: #7cc961;
      }

      .badge-skip {
        font-size: 11px;
        padding: 1px 6px;
        border-radius: 4px;
        background: rgba(153, 153, 153, 0.18);
        color: var(--devui-secondary-text);
      }

      .dev-value {
        font-size: 20px;
        line-height: 26px;
        font-weight: 500;
        color: #7cc961;
        font-variant-numeric: tabular-nums;

        &.is-fail {
          color: #e66465;
        }
      }

      .dev-arrow-pill {
        width: 20px;
        height: 20px;
        border-radius: 50%;
        background: rgba(230, 100, 101, 0.16);
        color: #e66465;
        font-size: 12px;
        font-weight: 600;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }
    }

    .info-card-sub {
      font-size: 12px;
      line-height: 18px;
      color: var(--devui-secondary-text);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  }
}

/* 可折叠 Pass 列表 */
.pass-list-card {
  border-radius: 8px;
  background: var(--devui-category-search-bg);
  overflow: hidden;

  .pass-list-empty {
    padding: 18px 12px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 6px;
    text-align: center;
    font-size: 12px;
    color: var(--devui-aide-text);
  }
}

.overview-blocks {
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 240px;
  overflow-y: auto;
  box-sizing: border-box;

  &::-webkit-scrollbar {
    width: 5px;
    height: 5px;
  }
  &::-webkit-scrollbar-track {
    background: transparent;
  }
  &::-webkit-scrollbar-thumb {
    border-radius: 999px;
    background: transparent;
  }
  &:hover::-webkit-scrollbar-thumb {
    background: rgba(144, 147, 153, 0.26);
  }
  &::-webkit-scrollbar-thumb:hover {
    background: rgba(144, 147, 153, 0.42);
  }

  .block {
    min-height: 32px;
    flex-shrink: 0;
    box-sizing: border-box;
    border-radius: 6px;
    font-size: 12px;
    padding: 4px 10px;
    border: 1px solid transparent;
    border-left-width: 2px;
    display: flex;
    align-items: center;
    background: transparent;
    transition: background-color 0.15s ease, border-color 0.15s ease;

    &:hover {
      background: rgba(255, 255, 255, 0.04);
    }

    .block-number {
      width: 22px;
      height: 20px;
      border-radius: 5px;
      display: flex;
      align-items: center;
      justify-content: center;
      margin-right: 8px;
      font-size: 11px;
      font-variant-numeric: tabular-nums;
      flex-shrink: 0;
    }

    .block-name {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    &.block-PASS {
      border-left-color: rgba(124, 201, 97, 0.7);
      .block-number {
        color: #7cc961;
        background: rgba(124, 201, 97, 0.16);
      }
    }

    &.block-FAIL {
      cursor: pointer;
      border-left-color: rgba(238, 105, 111, 0.85);
      background: rgba(238, 105, 111, 0.03);
      .block-number {
        color: rgba(238, 105, 111, 1);
        background: rgba(238, 105, 111, 0.18);
      }
      &:hover,
      &.selected {
        border-color: rgba(238, 105, 111, 0.85);
      }
    }

    &.block-EXCEPTION {
      cursor: pointer;
      border-left-color: rgba(233, 157, 66, 0.85);
      .block-number {
        color: #e99d42;
        background: rgba(233, 157, 66, 0.18);
      }
      &:hover,
      &.selected {
        border-color: #e99d42;
      }
    }

    &.block-SKIP {
      border-left-color: rgba(153, 153, 153, 0.45);
      .block-number {
        color: var(--devui-aide-text);
        background: rgba(153, 153, 153, 0.15);
      }
    }

    .tag {
      font-size: 11px;
      line-height: 16px;
      height: 20px;
      display: inline-flex;
      align-items: center;
      padding: 0 7px;
      border-radius: 4px;
      background: rgba(238, 105, 111, 0.2);
      color: rgba(238, 105, 111, 1);
      flex-shrink: 0;
    }
  }
}

/* 性能统计卡片：1:1 对齐泳道图性能统计卡片 */
.perf-card {
  border-radius: 8px;
  padding: 16px;
  background: var(--devui-category-search-bg);
  margin-bottom: 12px;

  .perf-row {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;

    &.perf-row-sub {
      margin-top: 16px;
    }
  }

  .perf-label {
    font-size: 12px;
    line-height: 18px;
    font-weight: 400;
    color: var(--devui-secondary-text);
    margin-bottom: 8px;
  }

  .perf-value {
    font-size: 24px;
    line-height: 32px;
    font-weight: 500;
    color: var(--devui-primary-text);
    font-variant-numeric: tabular-nums;

    .perf-unit {
      font-size: 14px;
      font-weight: 400;
      color: var(--devui-secondary-text);
    }

    &.value-cube {
      font-size: 18px;
      line-height: 20px;
      font-weight: 700;
      color: var(--cube-rate-cycle-text, #73c0de);
    }
    &.value-vector {
      font-size: 18px;
      line-height: 20px;
      font-weight: 700;
      color: var(--vec-rate-cycle-text, #7cc961);
    }
  }

  .ratio-bar {
    margin-top: 14px;
    height: 20px;
    display: flex;
    gap: 4px;
    border-radius: 4px;
    overflow: hidden;
    font-size: 12px;
    font-weight: 500;

    .ratio-cube {
      background: var(--cube-rate-cycle-bg, #337694);
      border: 1px solid var(--cube-rate-cycle-bg, #337694);
      color: var(--devui-primary-text, #ffffff);
      border-radius: 4px;
      display: flex;
      align-items: center;
      justify-content: center;
      min-width: 40px;
    }

    .ratio-vector {
      background: var(--vec-rate-cycle-bg, #368068);
      border: 1px solid var(--vec-rate-cycle-bg, #368068);
      color: var(--devui-primary-text, #ffffff);
      border-radius: 4px;
      display: flex;
      align-items: center;
      justify-content: center;
      min-width: 40px;
    }
  }
}

/* 问题洞察 */
.insight-list {
  display: flex;
  flex-direction: column;
  gap: 10px;

  .insight-card {
    border-radius: 8px;
    padding: 14px 16px;
    background: var(--devui-category-search-bg);
    border: 1px solid transparent;
    transition: border-color 0.15s ease;

    &.insight-fail {
      cursor: pointer;
      &:hover {
        border-color: rgba(230, 100, 101, 0.55);
      }
    }

    .insight-title {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 13px;
      line-height: 18px;
      font-weight: 600;
      color: var(--devui-title-text);
      margin-bottom: 6px;

      .insight-dot {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        flex-shrink: 0;
      }
      .dot-fail {
        background: #e66465;
      }
      .dot-perf {
        background: #e99d42;
      }

      .insight-cta {
        margin-left: auto;
        font-size: 12px;
        font-weight: 500;
        color: var(--devui-link, #5e9eff);
      }
    }

    .insight-desc {
      font-size: 12px;
      line-height: 18px;
      color: var(--devui-aide-text);
    }
  }
}
</style>
