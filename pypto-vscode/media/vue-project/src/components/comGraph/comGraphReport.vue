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
    <div v-if="modelValue" ref="drawerEl" class="com-graph-report" :style="{ width: `${width}px` }">
      <div
        class="resize-handle"
        :class="{ dragging: isResizing }"
        title="拖动调整面板宽度"
        @mousedown.prevent="startResize"
      ></div>
      <div class="com-graph-report-header">
        <span class="title">{{ t('comGraphReport') }}</span>
        <em class="icon icon-close" @click="() => emits('update:modelValue', false)"></em>
      </div>
      <d-tabs v-model="activeTab" type="pills" :show-content="false" class="com-graph-report-tabs">
        <d-tab :id="TabName.healthReport" :title="t('healthReport')"></d-tab>
        <d-tab :id="TabName.precisionReport">
          <template #title>
            <div v-if="showAccuracyReport" class="precision-tab-title">
              <span>{{ t('precisionReport') }}</span>
            </div>
          </template>
        </d-tab>
      </d-tabs>
      <HealthReport v-show="activeTab === TabName.healthReport" />
      <PrecisionReport
        ref="precisionReportRef"
        v-show="activeTab === TabName.precisionReport"
        @op-magic-click="(opmagic) => emits('opMagicClick', opmagic)"
      />
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { watch, ref, provide, onUnmounted } from 'vue';
import { useI18n } from 'vue-i18n';
import { useViewServer } from '../../core/use-view-server';
import type { IComViewServer } from 'ext:/view/servers/view-server-interface';
import { ComGraphReportProvideKey, TabName } from './type';
import { comGraphStore } from '@/service/com-graph-store';
import type { GraphName } from './type';
import HealthReport from './healthReport/healthReport.vue';
import PrecisionReport from './precisionReport/precisionReport.vue';

const { t } = useI18n();
const props = defineProps({
  modelValue: Boolean,
  width: {
    type: Number,
    default: 480,
  },
});
const emits = defineEmits(['update:modelValue', 'update:width', 'onLocate', 'open', 'locateSubgraph', 'opMagicClick']);
const drawerEl = ref<HTMLElement | null>(null);
const { server } = useViewServer<IComViewServer>();

const isResizing = ref(false);
const MIN_WIDTH = 360;
const getMaxWidth = () => Math.max(MIN_WIDTH, Math.min(760, Math.floor(window.innerWidth * 0.65)));

const onResizeMove = (e: MouseEvent) => {
  if (!isResizing.value) return;
  const next = Math.round(window.innerWidth - e.clientX);
  emits('update:width', Math.min(Math.max(next, MIN_WIDTH), getMaxWidth()));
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

const showAccuracyReport = ref(false)
const graphName = ref<GraphName>();
const jsonData = ref<Record<string, any>>();
const activeTab = ref<TabName>(TabName.healthReport);

watch(server.HealthyReport, (newValue) => {
  Object.keys(newValue.data).forEach((key) => {
    if (newValue.data[key]) {
      graphName.value = key as GraphName;
      jsonData.value = newValue.data[key];
      emits('open', key);
    }
  });
});

watch(
  () => props.modelValue,
  (val) => {
    if (val) {
      server.getHealthyReport();
      const briefShowFlag = Object.keys(comGraphStore.data.wrongRawMagicList?.errorRawMagicList || {}).length > 0 || Object.keys(comGraphStore.data.wrongRawMagicList?.exceptionRawMagicList || {}).length > 0;
      const opShowFlag = comGraphStore.data.failOpMagicList?.length > 0;
      const taskShowFlag = comGraphStore.data.failMagicList?.length > 0;
      if( briefShowFlag || opShowFlag || taskShowFlag) {
        showAccuracyReport.value = true
      }
    }
  },
);


const precisionReportRef = ref<{ openDetailByMagic: (payload: { rawMagic?: string; magic?: string }) => void } | null>(null);
const openPrecisionTab = () => {
  showAccuracyReport.value = true;
  activeTab.value = TabName.precisionReport;
};
const openPrecisionDetail = (payload: { rawMagic?: string; magic?: string }) => {
  showAccuracyReport.value = true;
  activeTab.value = TabName.precisionReport;
  setTimeout(() => {
    precisionReportRef.value?.openDetailByMagic?.(payload);
  }, 60);
};

defineExpose({ openPrecisionTab, openPrecisionDetail });

provide(ComGraphReportProvideKey, { graphName, jsonData, rootEmits: emits });
</script>

<style lang="scss">
@use 'devui-theme/styles-var/devui-var.scss' as *;

.com-graph-report {
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  z-index: 1040;
  display: flex;
  flex-direction: column;
  gap: 12px;
  border-radius: 0;
  background-color: var(--devui-card-bg);
  border-left: 1px solid var(--devui-category-search-bg);
  box-sizing: border-box;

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

  .com-graph-report-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: 24px;
    padding: 16px 16px 0;
    box-sizing: content-box;

    .title {
      font-size: 16px;
      font-weight: bold;
      color: var(--devui-title-text);
      line-height: 24px;
    }

    .icon-close {
      display: flex;
      justify-content: center;
      align-items: center;
      width: 24px;
      height: 24px;
      color: var(--devui-icon);
      border-radius: 8px;
      transition:
        background-color $devui-animation-duration-base $devui-animation-ease-in-out-smooth,
        color $devui-animation-duration-base $devui-animation-ease-in-out-smooth;
      cursor: pointer;

      &:hover {
        color: var(--devui-title-text);
        background-color: var(--devui-input-hover-bg);
      }
    }
  }

  .com-graph-report-tabs {
    padding: 0 16px;

    .devui-tabs__nav--pills li {
      &:not(:first-child) {
        margin-left: 24px;
      }
      a {
        color: var(--devui-secondary-text);

        .icon-helping {
          margin-left: 4px;
          color: var(--devui-secondary-text) !important;
        }
      }
      &:hover {
        a {
          color: var(--devui-title-text);
        }
      }
      &.active {
        &:after {
          background-color: var(--devui-title-text);
        }
        a {
          color: var(--devui-title-text);
        }
      }
    }
  }
}
.com-graph-report-standard-tips {
  min-height: unset !important;
  max-width: 260px !important;
  padding: 6px 10px !important;
  font-size: 12px !important;
  line-height: 1.5 !important;
  white-space: normal !important;
  word-break: break-word !important;
}
</style>
