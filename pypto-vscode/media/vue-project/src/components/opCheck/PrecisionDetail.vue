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
  <div class="precision-detail-wrap">
    <div class="detail-header">
      <div class="header-text">
        <span class="op-name">{{ detailData?.opName || '-' }}</span>
      </div>
      <i class="icon-close header-close-btn" @click="onClose"></i>
    </div>
    <div class="result-bar">
      <div class="result-left">
        <span class="result-label">{{ t('opCheck.precisionResult') }}</span>
        <d-tooltip overlay-class="com-graph-report-standard-tips" :position="['top', 'top-start', 'top-end']">
          <i class="icon icon-helping"></i>
          <template #content>
            <span>{{ t('opCheck.precisionResultTip') }}</span>
          </template>
        </d-tooltip>
      </div>
      <div class="result-right" @click="onJumpToGraph">
        <i class="icon-sharing"></i>
        {{ t('opCheck.jumpToComGraph') }}
      </div>
    </div>

    <PrecisionTabContent
      ref="tabContentRef"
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
import { onMounted, ref, watch, PropType } from 'vue';
import { useI18n } from 'vue-i18n';
import AbnormalOverview from '../comGraph/precisionReport/abnormalOverview.vue';
import AbnormalCompare from '../comGraph/precisionReport/abnormalCompare.vue';
import PrecisionTabContent from '@/components/comGraph/precisionReport/common/PrecisionTabContent.vue';
import { useViewServer } from '@/core/use-view-server';
import type { IOpCheckViewServer } from 'ext:/view/servers/view-server-interface.js';
import type { AbnormalNodeCompareListItem, AbnormalNodeOverviewInfo } from '../comGraph/precisionReport/precisionReport.types.js';

export interface CompareItem {
  field: string;
  baseValue: string;
  compareValue: string;
  isMismatch: boolean;
}

export interface SummaryInfo {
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
}

export interface PrecisionDetailData {
  id: string;
  opName: string;
  dtype?: string;
  shape?: string;
  summaryInfo?: SummaryInfo;
  baseTitle?: string;
  compareTitle?: string;
  compareList?: CompareItem[];
  source?: 'left' | 'right';
  aOp?: {
    aFuncMagic?: string;
    aFuncHash?: string;
    aRootFuncHash?: string;
    aPhaseName?: string;
    aOpMagic?: string;
    aFileName?: string;
    aMax?: string;
    aMin?: string;
    aAvg?: string;
    aAavg?: string;
    aInfnan?: string;
  };
  bOp?: {
    bFuncMagic?: string;
    bFuncHash?: string;
    bRootFuncHash?: string;
    bPhaseName?: string;
    bOpMagic?: string;
    bFileName?: string;
    bMax?: string;
    bMin?: string;
    bAvg?: string;
    bAavg?: string;
    bInfnan?: string;
  };
  sharedRes?: {
    pathFuncMagicName?: string;
    dataType?: string;
    validShape?: string;
    loopInfo?: string;
    abRtolAtol?: string;
    abTotalZeroInfnanCnt?: string;
    abFailWarnTol?: string;
    abMre?: string;
    abMreTop8?: string;
    abMreTop1permil?: string;
    abMae?: string;
    abMaeTop8?: string;
    abMaeTop1permil?: string;
  };
  fileName?: string;
}
export interface PrecisionExceptItem {
  GROUP: string;
  INDEX: string;
  OFFSET: string;
  OFFSET_RAW: string;
  A_data: string;
  B_data: string;
  AB_ae: string;
  AB_re: string;
  AB_tol: string;
}

const props = defineProps({
  detailData: {
    type: Object as PropType<PrecisionDetailData>,
    default: null,
  },
  cmpCsvPath: {
    type: String,
    default: '',
  },
});

const emits = defineEmits(['jumpToGraph', 'close']);

const { t } = useI18n();
const { server } = useViewServer<IOpCheckViewServer>();
const tabContentRef = ref();
const compareEl = ref();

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

function transferCompareTableData(data: Record<string, any>[]): AbnormalNodeCompareListItem[] {
  const res: AbnormalNodeCompareListItem[] = [];
  if (!data) {
    return res;
  }
  for (const item of data) {
    res.push({
      offset: item['OFFSET'] ?? item['offset'] ?? '',
      offsetRaw: item['OFFSET_RAW'] ?? item['offsetRaw'] ?? '',
      aValue: item['A>data'] ?? item['A_data'] ?? '',
      bValue: item['B>data'] ?? item['B_data'] ?? '',
      abRe: item['AB>re'] ?? item['AB_re'] ?? '',
      abAe: item['AB>ae'] ?? item['AB_ae'] ?? '',
      abTol: item['AB>tol'] ?? item['AB_tol'] ?? '',
    });
  }
  return res;
}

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
    if (newDetailData?.sharedRes) {
      const sharedRes = newDetailData.sharedRes;
      summaryInfo.value = {
        dataType: sharedRes.dataType || newDetailData.dtype || '',
        validShape: sharedRes.validShape || newDetailData.shape || '',
        loopInfo: sharedRes.loopInfo || '',
        rtolAtol: sharedRes.abRtolAtol || '',
        cntTotalZeroInfnanCnt: sharedRes.abTotalZeroInfnanCnt || '',
        cntFailWarnTol: sharedRes.abFailWarnTol || '',
        mre: sharedRes.abMre || '',
        mreTop8: sharedRes.abMreTop8 || '',
        mreTop1permil: sharedRes.abMreTop1permil || '',
        mae: sharedRes.abMae || '',
        maeTop8: sharedRes.abMaeTop8 || '',
        maeTop1permil: sharedRes.abMaeTop1permil || '',
        aMax: newDetailData.aOp?.aMax || '',
        aMin: newDetailData.aOp?.aMin || '',
        aAvg: newDetailData.aOp?.aAvg || '',
        aAavg: newDetailData.aOp?.aAavg || '',
        aInfnan: newDetailData.aOp?.aInfnan || '',
        bMax: newDetailData.bOp?.bMax || '',
        bMin: newDetailData.bOp?.bMin || '',
        bAvg: newDetailData.bOp?.bAvg || '',
        bAavg: newDetailData.bOp?.bAavg || '',
        bInfnan: newDetailData.bOp?.bInfnan || '',
      };
    } else if (newDetailData?.summaryInfo) {
      summaryInfo.value = {
        dataType: newDetailData.dtype || '',
        validShape: newDetailData.shape || '',
        ...newDetailData.summaryInfo,
      };
    }
  },
  { immediate: true, deep: true },
);

const onJumpToGraph = () => {
  emits('jumpToGraph', { detailData: props.detailData, cmpCsvPath: props.cmpCsvPath });
};

const onClose = () => {
  emits('close');
};

watch(
  () => props.detailData?.fileName,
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

onMounted(() => {
  if (props.cmpCsvPath && props.detailData?.fileName) {
    const filePath = props.cmpCsvPath.replace(/\.csv$/i, '');
    const fileName = props.detailData.fileName.replace(/\.data$/i, '').replace(/-/g, '~');
    server.getPrecisionExceptList({
      filePath,
      fileName,
    });
  }
});
</script>

<style scoped lang="scss">
@use 'devui-theme/styles-var/devui-var.scss' as *;

.precision-detail-wrap {
  height: 100%;
  padding: 16px;
  width: 480px;
  background: var(--devui-swim-global-bg);
  border-left: 1px solid var(--devui-split-line);
  display: flex;
  flex-direction: column;
  overflow-y: auto;
  box-sizing: border-box;

  .detail-header {
    overflow: hidden;
    display: flex;
    justify-content: space-between;
    align-items: center;

    .header-text {
      display: flex;
      align-items: center;
      font-size: 15px;
      font-weight: 600;
      line-height: 22px;
      color: var(--devui-title-text);
    }

    .header-close-btn {
      font-size: 16px;
      cursor: pointer;
      color: var(--devui-secondary-text);
      padding: 2px 4px;
      z-index: 1;

      &:hover {
        color: var(--devui-title-text);
      }
    }
  }

  .result-bar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-top: 12px;
    padding: 0;
    background: transparent;

    .result-left {
      display: flex;
      align-items: center;
      gap: 6px;

      .result-label {
        font-size: 14px;
        font-weight: 600;
        color: var(--devui-title-text);
      }

      .icon-helping {
        font-size: 13px;
        color: var(--devui-aide-text);
        cursor: help;
      }
    }

    .result-right {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 4px 10px;
      border-radius: 6px;
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
      color: var(--devui-text);
      border: 1px solid var(--devui-dividing-line);
      background: transparent;
      transition: color 0.15s ease, border-color 0.15s ease, background-color 0.15s ease;

      &:hover {
        color: #317af7;
        border-color: rgba(49, 122, 247, 0.45);
        background: rgba(49, 122, 247, 0.08);
      }

      i {
        font-size: 13px;
      }
    }
  }
}
</style>