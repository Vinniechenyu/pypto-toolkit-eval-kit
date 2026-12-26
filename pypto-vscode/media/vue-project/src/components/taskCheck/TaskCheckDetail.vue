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
  <div class="task-check-detail-wrap" :style="{ width: `${panelWidth}px` }">
    <div
      class="resize-handle"
      :class="{ dragging: isResizing }"
      title="拖动调整面板宽度"
      @mousedown.prevent="startResize"
    ></div>
    <div class="detail-header">
      <div class="header-text">
        <span class="task-name">Task_{{ taskNameWithoutParenthesis }}</span>
        <span v-if="parenthesisContent" class="task-name-badge" :title="parenthesisContent">{{ parenthesisContent }}</span>
      </div>
      <i class="icon-close header-close-btn" @click="onClose"></i>
    </div>
    <div class="result-bar">
      <div class="result-left">
        <span class="result-label">{{ t('taskCheck.accuracyResult') }}</span>
        <d-tooltip overlay-class="com-graph-report-standard-tips" :position="['top', 'top-start', 'top-end']">
          <i class="icon icon-helping"></i>
          <template #content>
            <span>{{ t('taskCheck.accuracyResultTip') }}</span>
          </template>
        </d-tooltip>
      </div>
      <div v-if="showJumpButton" class="result-actions">
        <span class="result-action-btn" @click="onJump">
          <i class="icon-sharing"></i>
          {{ jumpText }}
        </span>
      </div>
    </div>

    <div class="detail-mode-tabs">
      <button
        class="mode-tab-btn"
        :class="{ active: detailMode === 'visual' }"
        @click="detailMode = 'visual'"
      >
        异常可视化
      </button>
      <button
        class="mode-tab-btn"
        :class="{ active: detailMode === 'table' }"
        @click="detailMode = 'table'"
      >
        数值概览与明细 ({{ compareTableData.length }})
      </button>
    </div>

    <div v-if="detailMode === 'visual'" class="visual-scroll-wrap">
      <TensorAnomalyVisual
        :summary-info="summaryInfo"
        :compare-table-data="compareTableData"
        :magic-id="detailData?.taskId || detailData?.taskName"
      />
    </div>

    <PrecisionTabContent
      v-else
      ref="tabContentRef"
      class="precision-tab-content"
      :detail-count="compareTableData.length"
      :show-custom-sort="true"
      :table-data="compareTableData"
      @custom-sort="onCustomSort"
      @cancel-custom-sort="onCancelCustomSort"
    >
      <template #overview>
        <AbnormalOverview :summaryInfo="summaryInfo" />
      </template>
      <template #detail>
        <AbnormalCompare ref="compareEl" :table-data="compareTableData" @sort="onSingleColumnSort" />
      </template>
    </PrecisionTabContent>
  </div>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch, PropType, computed } from 'vue';
import { useI18n } from 'vue-i18n';
import AbnormalOverview from '../comGraph/precisionReport/abnormalOverview.vue';
import AbnormalCompare from '../comGraph/precisionReport/abnormalCompare.vue';
import TensorAnomalyVisual from '../comGraph/precisionReport/TensorAnomalyVisual.vue';
import PrecisionTabContent from '@/components/comGraph/precisionReport/common/PrecisionTabContent.vue';
import type { AbnormalNodeCompareListItem, AbnormalNodeOverviewInfo } from '../comGraph/precisionReport/precisionReport.types.js';
import { useViewServer } from '@/core/use-view-server';
import type { ITaskCheckViewServer } from 'ext:/view/servers/view-server-interface.js';

const { server } = useViewServer<ITaskCheckViewServer>();

export interface TaskDetailData {
  taskId: string;
  taskName: string;
  accuracy?: number;
  errors?: string[];
  details?: any[];
  aData?: Record<string, any>;
  bData?: Record<string, any>;
  summaryInfo?: TaskSummaryInfo;
  source?: 'left' | 'right';
  sharedRes?: Record<string, any>;
  loopInfo?: string;
  seqNo?: number;
  rawAOp?: Record<string, any>;
  rawTaskOp?: Record<string, any>;
}

export interface TaskSummaryInfo {
  fail?: string;
  warn?: string;
  tolCnt?: string;
  zeroCount?: string;
  totalCount?: string;
  dataType?: string;
  validShape?: string;
  loopInfo?: string;
  rtolAtol?: string;
  cntTotalZeroInfnanCnt?: string;
  cntFailWarnTol?: string;
  mre?: string;
  mreTop8?: string;
  mreTop1permil?: string;
  mae?: string;
  maeTop8?: string;
  maeTop1permil?: string;
  aMax?: string;
  aMin?: string;
  aAvg?: string;
  aAavg?: string;
  aInfnan?: string;
  bMax?: string;
  bMin?: string;
  bAvg?: string;
  bAavg?: string;
  bInfnan?: string;
  bTaskId?: string;
  bSeqNo?: string
}

const props = defineProps({
  detailData: {
    type: Object as PropType<TaskDetailData>,
    default: null,
  },
  jumpText: {
    type: String,
    default: '',
  },
  cmpCsvPath: {
    type: String,
    default: '',
  },
  swimGraphPath: {
    type: String,
    default: '',
  },
  leftTitle: {
    type: String,
    default: '',
  },
});

const emits = defineEmits(['close', 'jump-to-graph', 'jump-to-swim-graph']);

const { t } = useI18n();
const tabContentRef = ref();
const compareEl = ref();
const detailMode = ref<'visual' | 'table'>('visual');
const panelWidth = ref(460);
const isResizing = ref(false);
const MIN_PANEL_WIDTH = 380;
const getMaxPanelWidth = () => Math.max(MIN_PANEL_WIDTH, Math.min(760, Math.floor(window.innerWidth * 0.6)));
const onResizeMove = (e: MouseEvent) => {
  if (!isResizing.value) return;
  const next = Math.round(window.innerWidth - e.clientX);
  panelWidth.value = Math.min(Math.max(next, MIN_PANEL_WIDTH), getMaxPanelWidth());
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
onUnmounted(() => stopResize());

// 精度结果标题：task_xx(a)，xx是数据项编号，a是数据列来源
const accuracyResultTitle = computed(() => {
  const taskName = props.detailData?.taskName || '';
  const source = props.detailData?.source;
  // 左侧显示左侧顶部标题，右侧显示 'task_dump'
  const sourceLabel = source === 'left' ? props.leftTitle : 'task_dump';
  return `task_${taskName}(${sourceLabel})`;
});

const taskNameWithoutParenthesis = computed(() => {
  const taskName = props.detailData?.taskName || '';
  return taskName;
});

const parenthesisContent = computed(() => {
  const source = props.detailData?.source;
  return source === 'left' ? props.leftTitle : 'task_dump';
});

// 是否显示跳转按钮：跳转计算图时始终显示，跳转泳道图时只有路径存在才显示
const showJumpButton = computed(() => {
  const source = props.detailData?.source;
  // 左侧（跳转计算图）始终显示
  if (source === 'left') {
    return true;
  }
  // 右侧（跳转泳道图）只有路径存在才显示
  return source === 'right' && !!props.swimGraphPath;
});

const summaryInfo = ref<AbnormalNodeOverviewInfo>({});
const compareTableData = ref<AbnormalNodeCompareListItem[]>([]);
let originTableData: AbnormalNodeCompareListItem[] = [];

const onCustomSort = (sortedData: AbnormalNodeCompareListItem[]) => {
  compareEl.value?.clearAllSort();
  compareTableData.value = sortedData;
};

const onCancelCustomSort = () => {
  compareTableData.value = JSON.parse(JSON.stringify(originTableData));
};

const onSingleColumnSort = () => {
  tabContentRef.value?.resetCustomSort();
};

// TODO: 后期对接真实后端接口时，从 server.precisionExceptList 获取数据
// 当前使用模拟数据
const loadMockCompareData = () => {
  // 模拟对比数据
  const mockData = [
    {
      offset: '0x001',
      offsetRaw: '0x001_raw',
      aValue: '1.234',
      bValue: '1.235',
      abRe: '0.001',
      abAe: '0.001',
      abTol: '0.01',
    },
    {
      offset: '0x002',
      offsetRaw: '0x002_raw',
      aValue: '2.456',
      bValue: '2.457',
      abRe: '0.002',
      abAe: '0.001',
      abTol: '0.01',
    },
    {
      offset: '0x003',
      offsetRaw: '0x003_raw',
      aValue: '3.789',
      bValue: '3.790',
      abRe: '0.003',
      abAe: '0.001',
      abTol: '0.01',
    },
  ];

  originTableData = mockData;
  compareTableData.value = JSON.parse(JSON.stringify(originTableData));
};

// 数据转换函数：将后端数据转换为表格数据格式
const transferCompareTableData = (data: any[]): AbnormalNodeCompareListItem[] => {
  return data.map((item) => ({
    offset: item.OFFSET || '',
    offsetRaw: item.OFFSET_RAW || '',
    aValue: item.A_data || '',
    bValue: item.B_data || '',
    abRe: item.AB_re || '',
    abAe: item.AB_ae || '',
    abTol: item.AB_tol || '',
  }));
};

// 监听后端返回的精度异常数据
watch(
  () => server.precisionExceptList.value,
  (newValue) => {
    if (newValue && Array.isArray(newValue)) {
      originTableData = transferCompareTableData(newValue);
      compareTableData.value = JSON.parse(JSON.stringify(originTableData));
    } else if (newValue === null) {
      originTableData = [];
      compareTableData.value = [];
    }
  },
  { deep: true, immediate: true },
);

watch(
  () => props.detailData,
  (newDetailData) => {
    if (newDetailData) {
      // 使用传入的 summaryInfo 数据
      if (newDetailData.summaryInfo) {
        summaryInfo.value = {
          dataType: newDetailData.summaryInfo.dataType || '',
          validShape: newDetailData.summaryInfo.validShape || '',
          loopInfo: newDetailData.summaryInfo.loopInfo || '',
          rtolAtol: newDetailData.summaryInfo.rtolAtol || '0.001, 0.001',
          totalCount: newDetailData.summaryInfo.totalCount || '0',
          zeroCount: newDetailData.summaryInfo.zeroCount || '0',
          tolCnt: newDetailData.summaryInfo.tolCnt || '0',
          warn: newDetailData.summaryInfo.warn || '0',
          fail: newDetailData.summaryInfo.fail || '0',
          cntTotalZeroInfnanCnt: newDetailData.summaryInfo.cntTotalZeroInfnanCnt || '0/0/0',
          cntFailWarnTol: newDetailData.summaryInfo.cntFailWarnTol || '0/0',
          mre: newDetailData.summaryInfo.mre || '0.001',
          mreTop8: newDetailData.summaryInfo.mreTop8 || '0.002',
          mreTop1permil: newDetailData.summaryInfo.mreTop1permil || '0.003',
          mae: newDetailData.summaryInfo.mae || '0.001',
          maeTop8: newDetailData.summaryInfo.maeTop8 || '0.002',
          maeTop1permil: newDetailData.summaryInfo.maeTop1permil || '0.003',
          aMax: newDetailData.summaryInfo.aMax || '',
          aMin: newDetailData.summaryInfo.aMin || '',
          aAvg: newDetailData.summaryInfo.aAvg || '',
          aAavg: newDetailData.summaryInfo.aAavg || '',
          aInfnan: newDetailData.summaryInfo.aInfnan || '',
          bMax: newDetailData.summaryInfo.bMax || '',
          bMin: newDetailData.summaryInfo.bMin || '',
          bAvg: newDetailData.summaryInfo.bAvg || '',
          bAavg: newDetailData.summaryInfo.bAavg || '',
          bInfnan: newDetailData.summaryInfo.bInfnan || '',
          bTaskId: newDetailData.summaryInfo?.bTaskId || '',
          bSeqNo: newDetailData.summaryInfo?.bSeqNo || '',
        };
      }
    }
  },
  { immediate: true, deep: true },
);

// 监听 fileName 变化，加载精度异常数据
watch(
  () => props.detailData?.sharedRes?.fileName,
  (newFileName) => {
    if (props.cmpCsvPath && newFileName) {
      const filePath = props.cmpCsvPath.replace(/\.csv$/i, '');
      const fileName = newFileName.replace(/\.data$/i, '').replace(/-/g, '~');
      server.getPrecisionExceptList({
        filePath,
        fileName,
      });
    }
  },
  { immediate: false },
);

const onClose = () => {
  emits('close');
};

const onJump = () => {
  // 根据 source 决定跳转到计算图还是泳道图
  if (props.detailData?.source === 'left') {
    emits('jump-to-graph', { detailData: props.detailData, source: props.detailData?.source, cmpCsvPath: props.cmpCsvPath });
  } else {
    emits('jump-to-swim-graph', { seqNo: summaryInfo.value.bSeqNo, taskId: summaryInfo.value.bTaskId });
  }
};

onMounted(() => {
  // 组件挂载时加载精度异常数据
  if (props.cmpCsvPath && props.detailData?.sharedRes?.fileName) {
    const filePath = props.cmpCsvPath.replace(/\.csv$/i, '');
    const fileName = props.detailData.sharedRes.fileName.replace(/\.data$/i, '').replace(/-/g, '~');
    server.getPrecisionExceptList({
      filePath,
      fileName,
    });
  }
});
</script>

<style scoped lang="scss">
@use 'devui-theme/styles-var/devui-var.scss' as *;

.task-check-detail-wrap {
  height: 100%;
  padding: 16px;
  width: 480px;
  background: var(--devui-swim-global-bg);
  border-left: 1px solid var(--devui-split-line);
  display: flex;
  flex-direction: column;
  overflow-y: auto;
  box-sizing: border-box;
  position: relative;

  .detail-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
    min-height: 24px;
    position: relative;
    z-index: 1;

    .header-text {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
      flex: 1;

      .task-name {
        font-size: 15px;
        font-weight: 600;
        line-height: 22px;
        color: var(--devui-title-text);
        white-space: nowrap;
        flex-shrink: 0;
      }

      .task-name-badge {
        font-size: 11px;
        font-weight: 400;
        line-height: 18px;
        padding: 1px 7px;
        border-radius: 4px;
        background: rgba(255, 255, 255, 0.06);
        color: var(--devui-aide-text);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        min-width: 0;
      }
    }

    .header-close-btn {
      font-size: 16px;
      cursor: pointer;
      color: var(--devui-secondary-text);
      padding: 2px 4px;
      flex-shrink: 0;
      z-index: 1;

      &:hover {
        color: var(--devui-title-text);
      }
    }
  }

  .resize-handle {
    position: absolute;
    left: -3px;
    top: 0;
    bottom: 0;
    width: 6px;
    cursor: col-resize;
    z-index: 10;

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

  .result-bar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-top: 14px;
    padding: 0;
    background: transparent;
    position: relative;
    z-index: 1;

    .result-left {
      display: flex;
      align-items: center;
      gap: 6px;

      .result-label {
        font-size: 15px;
        font-weight: 600;
        color: var(--devui-title-text);
      }
    }

    .result-actions {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .result-action-btn {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      height: 26px;
      padding: 0 10px;
      border-radius: 6px;
      background: var(--devui-category-search-bg);
      border: 1px solid rgba(255, 255, 255, 0.08);
      font-size: 12px;
      color: var(--devui-text);
      cursor: pointer;
      white-space: nowrap;
      transition: border-color 0.15s ease, color 0.15s ease, background-color 0.15s ease;

      &:hover {
        border-color: rgba(94, 158, 255, 0.55);
        background: rgba(49, 122, 247, 0.12);
        color: var(--devui-title-text);
      }

      i {
        font-size: 13px;
        opacity: 0.85;
      }
    }
  }

  .detail-mode-tabs {
    display: flex;
    align-items: center;
    gap: 24px;
    margin: 10px 0 4px;
    position: relative;
    z-index: 1;
    flex-shrink: 0;

    .mode-tab-btn {
      position: relative;
      height: 28px;
      padding: 0 0 6px;
      border: none;
      background: transparent;
      color: var(--devui-aide-text);
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
      transition: color 0.15s ease;

      &.active {
        color: var(--devui-title-text);

        &::after {
          content: '';
          position: absolute;
          left: 0;
          right: 0;
          bottom: 0;
          height: 2px;
          border-radius: 1px;
          background: var(--devui-title-text);
        }
      }

      &:hover:not(.active) {
        color: var(--devui-text);
      }
    }
  }

  .visual-scroll-wrap {
    flex: 1;
    min-height: 0;
    margin-top: 8px;
    overflow-y: auto;
    padding-right: 2px;
    position: relative;
    z-index: 1;

    &::-webkit-scrollbar {
      width: 5px;
    }
    &::-webkit-scrollbar-thumb {
      border-radius: 999px;
      background: rgba(144, 147, 153, 0.28);
    }
  }

  .precision-tab-content {
    position: relative;
    z-index: 1;
  }
}
</style>