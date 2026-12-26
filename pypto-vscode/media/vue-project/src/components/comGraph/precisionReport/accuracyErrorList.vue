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
  <div class="accuracy-error-list-wrap">
    <div class="list-toolbar">
      <div class="search-filter">
        <d-search
          v-model="searchKey"
          icon-position="left"
          placeholder="搜索 Tensor 名称、ID、循环坐标或 datatype"
          :show-glow-style="false"
          class="search-wrap"
        ></d-search>
      </div>
      <d-select
        :key="`${tableData.length}-${groupedTensors.length}`"
        v-model="viewMode"
        :options="viewModeOptions"
        :show-glow-style="false"
        class="view-mode-select"
      />
    </div>

    <div v-if="tableData.length === 0" class="empty-tip">
      <svg viewBox="0 0 40 40" width="36" height="36" fill="none" aria-hidden="true">
        <rect x="7" y="7" width="26" height="26" rx="5" stroke="currentColor" stroke-width="1.3" stroke-dasharray="3 2.5" opacity="0.5" />
        <path d="M14 20.5L18.2 24.5L26 16.5" stroke="#52c41a" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.85" />
      </svg>
      <span>暂无精度异常记录</span>
    </div>

    <!-- 视图 1：按 Tensor 分组（默认，一眼看清错在哪几个 Tensor、各多少次迭代） -->
    <div v-else-if="viewMode === 'group'" class="list-scroll-body">
      <div
        v-for="(grp, gIdx) in groupedTensors"
        :key="grp.key"
        class="tensor-group-card"
      >
        <div class="group-header" @click="toggleGroup(grp.key)">
          <div class="group-left">
            <i :class="['group-chevron', expandedGroups[grp.key] ? 'icon-chevron-down' : 'icon-chevron-right']"></i>
            <span class="tensor-title" :title="grp.displayName">{{ grp.displayName }}</span>
            <span class="meta-chip" v-if="grp.idLabel">{{ grp.idLabel }}</span>
            <span class="meta-chip meta-dtype" v-if="grp.dataType">{{ grp.dataType }}</span>
            <span class="meta-chip" v-if="grp.validShape">{{ grp.validShape }}</span>
          </div>
          <div class="group-right">
            <span class="group-count-badge">{{ grp.items.length }}</span>
          </div>
        </div>

        <div v-if="expandedGroups[grp.key]" class="group-items">
          <div
            v-for="(item, idx) in grp.items"
            :key="`${grp.key}-${item.no ?? idx}`"
            class="iter-row"
            @click="onRowClick(item)"
          >
            <span class="iter-no">#{{ item.no ?? idx + 1 }}</span>
            <span class="iter-loop" :title="item.loopInfo || ''">
              {{ formatLoopInfo(item.loopInfo) }}
            </span>
            <span v-if="gIdx === 0 && idx === 0" class="fail-status-tag">
              <img :src="failIconPath" class="fail-icon" />
              1st Fail
            </span>
            <span class="iter-cta">详情 ›</span>
          </div>
        </div>
      </div>
    </div>

    <!-- 视图 2：按执行顺序平铺 -->
    <div v-else class="list-scroll-body">
      <div
        v-for="(item, idx) in tableData"
        :key="`flat-${item.no ?? idx}`"
        class="flat-row-card"
        @click="onRowClick(item)"
      >
        <div class="flat-row-top">
          <div class="flat-left">
            <span class="iter-no">#{{ item.no ?? idx + 1 }}</span>
            <span class="tensor-title">{{ resolveDisplayName(item) }}</span>
            <span class="meta-chip">{{ resolveIdLabel(item) }}</span>
            <span class="meta-chip meta-dtype" v-if="resolveDataType(item)">{{ resolveDataType(item) }}</span>
            <span class="meta-chip" v-if="resolveValidShape(item)">{{ resolveValidShape(item) }}</span>
          </div>
          <span v-if="idx === 0 && pageConfig.currentPage === 1" class="fail-status-tag">
            <img :src="failIconPath" class="fail-icon" />
            1st Fail
          </span>
        </div>
        <div class="flat-row-bottom">
          <span class="iter-loop" :title="item.loopInfo || ''">
            loop: {{ formatLoopInfo(item.loopInfo) }}
          </span>
          <span class="iter-cta">查看详情 ›</span>
        </div>
      </div>
    </div>

    <d-pagination
      v-if="pageConfig.total > pageConfig.pageSize"
      class="runDataPage"
      size="sm"
      :pageSize="pageConfig.pageSize"
      :pageIndex="pageConfig.currentPage"
      :total="pageConfig.total"
      :can-jump-page="true"
      :cann-view-total="true"
      :max-items="5"
      @page-index-change="pageIndexChange"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { comGraphStore } from '@/service/com-graph-store';

const tableData = ref<any[]>([]);
const searchKey = ref('');
const viewMode = ref<'group' | 'flat'>('flat');
const expandedGroups = ref<Record<string, boolean>>({});
const failIconPath = `${(window as any).staticPath}/static-assets/accurancy-abnormal.svg`;

const props = defineProps({
  data: {
    type: Array<any>,
    default: () => [],
  },
  pageConfig: {
    type: Object,
    default: () => ({
      pageSize: 30,
      currentPage: 1,
      total: 0,
    }),
  },
  isOpCheck: {
    type: String,
    default: '',
  },
});

const emits = defineEmits(['inputSearch', 'rowClick', 'pageIndexChange']);

// 从当前计算图 jsonData 构建 rawMagic -> 真实 Tensor 变量名映射
const tensorNameMap = computed(() => {
  const map = new Map<string, string>();
  const tensors: any[] = (comGraphStore.data.jsonData as any)?.tensors || [];
  for (const t of tensors) {
    const name = t?.symbol || t?.name || '';
    if (!name) continue;
    if (t?.rawtensor !== undefined) map.set(String(t.rawtensor), name);
    if (t?.rawMagic !== undefined) map.set(String(t.rawMagic), name);
    if (t?.magic !== undefined) map.set(String(t.magic), name);
  }
  return map;
});

const resolveRawId = (item: any) => {
  if (props.isOpCheck.startsWith('task')) return String(item?.aMagic ?? item?.aOpMagic ?? item?.rawMagic ?? '');
  if (props.isOpCheck.startsWith('op')) return String(props.isOpCheck === 'op_A' ? item?.aOpMagic : item?.bOpMagic ?? '');
  return String(item?.rawMagic ?? item?.rootCallRawmagic ?? '');
};

const resolveIdLabel = (item: any) => {
  const id = resolveRawId(item);
  if (!id) return '';
  if (props.isOpCheck.startsWith('op')) return `op #${id}`;
  return `#${id}`;
};

const resolveDisplayName = (item: any) => {
  if (item?.symbol) return item.symbol;
  const id = resolveRawId(item);
  const mapped = tensorNameMap.value.get(id);
  if (mapped) return mapped;
  return props.isOpCheck.startsWith('op') ? `Op ${id}` : `Tensor ${id}`;
};

const resolveDataType = (item: any) => item?.aDatatype || item?.dataType || '';
const resolveValidShape = (item: any) => item?.aValidshape || item?.validShape || '';

/** 把 loop_idx_s2_idx=24@loop_idx_g_idx=0@... 提炼成可读的 "s2=24, b=7" */
const formatLoopInfo = (raw?: string) => {
  if (!raw) return '默认迭代';
  const parts = String(raw).split('@').filter(Boolean);
  const nonZero: string[] = [];
  const allShort: string[] = [];
  for (const p of parts) {
    const [k, v] = p.split('=');
    if (k === undefined || v === undefined) continue;
    const cleanKey = k.replace(/^loop_idx_/, '').replace(/_idx$/, '');
    const pair = `${cleanKey}=${v}`;
    allShort.push(pair);
    if (v !== '0') nonZero.push(pair);
  }
  if (nonZero.length > 0) return nonZero.join(', ');
  if (allShort.length > 0) return `首轮迭代 (${allShort.slice(0, 2).join(', ')})`;
  return raw;
};

const groupedTensors = computed(() => {
  const map = new Map<string, {
    key: string;
    displayName: string;
    idLabel: string;
    dataType: string;
    validShape: string;
    items: any[];
  }>();
  for (const item of tableData.value) {
    const rawId = resolveRawId(item) || String(item?.no ?? '');
    const key = `${rawId}_${resolveValidShape(item)}`;
    if (!map.has(key)) {
      map.set(key, {
        key,
        displayName: resolveDisplayName(item),
        idLabel: resolveIdLabel(item),
        dataType: resolveDataType(item),
        validShape: resolveValidShape(item),
        items: [],
      });
    }
    map.get(key)!.items.push(item);
  }
  return Array.from(map.values());
});

const viewModeOptions = computed(() => [
  { name: `按顺序平铺 (${tableData.value.length})`, value: 'flat' },
  { name: `按 Tensor 分组 (${groupedTensors.value.length})`, value: 'group' },
]);

const toggleGroup = (key: string) => {
  expandedGroups.value[key] = !expandedGroups.value[key];
};

const pageIndexChange = (pageIndex: number) => {
  emits('pageIndexChange', pageIndex);
};

const onRowClick = (row: any) => {
  emits('rowClick', row);
};

watch(
  () => props.data,
  (val) => {
    tableData.value = JSON.parse(JSON.stringify(val || []));
    // 默认展开第一个异常 Tensor 分组，立即可见各循环迭代
    const first = groupedTensors.value[0];
    if (first && Object.keys(expandedGroups.value).length === 0) {
      expandedGroups.value[first.key] = true;
    }
  },
  { immediate: true },
);

watch(
  () => searchKey.value,
  (val) => {
    emits('inputSearch', val);
  },
);
</script>

<style lang="scss" scoped>
.accuracy-error-list-wrap {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  gap: 10px;
  margin-top: 8px;
}

.list-toolbar {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-shrink: 0;
}

.search-filter {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;

  .search-wrap.devui-search {
    width: 100%;

    :deep(.devui-input) {
      height: 32px;
    }
  }
}

.view-mode-select {
  width: 138px;
  flex-shrink: 0;

  :deep(.devui-select__selection),
  :deep(.devui-select__selection:hover),
  :deep(.devui-select--open .devui-select__selection),
  :deep(.devui-select--focus .devui-select__selection) {
    height: 32px;
    background-color: transparent !important;
    border: none !important;
    border-color: transparent !important;
    box-shadow: none !important;
    padding-left: 4px;
    padding-right: 4px;
  }

  :deep(.devui-select__input) {
    height: 32px;
    font-size: 12px;
    background-color: transparent !important;
    text-align: right;
  }
}

.empty-tip {
  padding: 28px 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  text-align: center;
  font-size: 12px;
  color: var(--devui-aide-text);
}

.list-scroll-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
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
  }
  &:hover::-webkit-scrollbar-thumb {
    background: rgba(144, 147, 153, 0.26);
  }
  &::-webkit-scrollbar-thumb:hover {
    background: rgba(144, 147, 153, 0.42);
  }
}

.tensor-group-card {
  border-radius: 8px;
  background: var(--devui-category-search-bg);
  overflow: hidden;

  .group-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 10px 12px;
    cursor: pointer;
    transition: background-color 0.15s ease;

    &:hover {
      background: rgba(255, 255, 255, 0.03);
    }

    .group-left {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
      flex: 1;
    }

    .group-chevron {
      font-size: 12px;
      color: var(--devui-aide-text);
      flex-shrink: 0;
    }

    .group-right {
      flex-shrink: 0;
      display: inline-flex;
      align-items: center;

      .group-count-badge {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-width: 22px;
        height: 20px;
        padding: 0 7px;
        border-radius: 999px;
        background: var(--devui-nest-bg);
        color: var(--devui-secondary-text);
        font-size: 11px;
        font-weight: 500;
        line-height: 1;
        font-variant-numeric: tabular-nums;
        box-sizing: border-box;
      }
    }
  }

  .group-items {
    border-top: 1px solid rgba(255, 255, 255, 0.05);
    padding: 4px 6px 6px;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .iter-row {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 8px;
    border-radius: 6px;
    cursor: pointer;
    transition: background-color 0.15s ease;

    &:hover {
      background: rgba(255, 255, 255, 0.05);

      .iter-cta {
        color: #73a6ff;
        opacity: 1;
      }
    }
  }
}

.flat-row-card {
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--devui-category-search-bg);
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 6px;
  border: 1px solid transparent;
  transition: border-color 0.15s ease, background-color 0.15s ease;

  &:hover {
    border-color: rgba(255, 255, 255, 0.12);

    .iter-cta {
      color: #73a6ff;
      opacity: 1;
    }
  }

  .flat-row-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;

    .flat-left {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
      flex: 1;
    }
  }

  .flat-row-bottom {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
}

.tensor-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--devui-title-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.meta-chip {
  font-size: 11px;
  line-height: 17px;
  padding: 0 5px;
  border-radius: 4px;
  background: var(--devui-card-bg);
  color: var(--devui-aide-text);
  white-space: nowrap;
  flex-shrink: 0;
}

.fail-status-tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 7px;
  border-radius: 4px;
  background: rgba(238, 105, 111, 0.2);
  color: rgba(238, 105, 111, 1);
  font-size: 11px;
  line-height: 16px;
  font-weight: 500;
  white-space: nowrap;
  flex-shrink: 0;

  .fail-icon {
    width: 12px;
    height: 12px;
    filter: brightness(0) saturate(100%) invert(58%) sepia(42%) saturate(1650%) hue-rotate(314deg) brightness(96%) contrast(96%);
  }
}

.iter-no {
  font-size: 11px;
  color: var(--devui-aide-text);
  font-variant-numeric: tabular-nums;
  min-width: 26px;
  flex-shrink: 0;
}

.iter-loop {
  flex: 1;
  min-width: 0;
  font-size: 12px;
  color: var(--devui-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.iter-cta {
  font-size: 11px;
  color: var(--devui-aide-text);
  opacity: 0.7;
  flex-shrink: 0;
  transition: color 0.15s ease, opacity 0.15s ease;
}

.runDataPage {
  display: flex;
  justify-content: flex-end;
  margin-top: 4px;
  flex-shrink: 0;
}
</style>
