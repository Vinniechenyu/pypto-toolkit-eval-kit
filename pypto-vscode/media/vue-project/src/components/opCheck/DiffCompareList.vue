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
  <div class="diff-compare-container">
    <div class="diff-compare-header">
      <div class="header-left">
        <span class="file-name">{{ leftTitle }}</span>
        <i class="icon-arrow-right-l arrow-icon"></i>
        <span class="file-name">{{ rightTitle }}</span>
      </div>
      <div class="header-right">
        <d-search
          v-model="searchKeyword"
          is-keyup-search
          :show-glow-style="false"
          :placeholder="t('opCheck.searchOpName')"
          :disabled="props.initialLoading"
          @search="onSearch"
        />
        <div class="filter-group">
          <d-checkbox v-model="filterAll" :disabled="props.initialLoading" @change="onFilterAllChange">
            {{ t('opCheck.filterAll') }}
          </d-checkbox>
          <d-checkbox v-model="filterFailOnly" :disabled="props.initialLoading" @change="onFilterFailChange">
            {{ t('opCheck.filterFail') }}
          </d-checkbox>
          <d-checkbox v-model="filterPassOnly" :disabled="props.initialLoading" @change="onFilterPassChange">
            {{ t('opCheck.filterPass') }}
          </d-checkbox>
        </div>
      </div>
    </div>
    <div class="file-name-bar">
      <div class="file-name-left">
        <span class="side-badge side-a">基准 A</span>
        <ComGraphIcon />
        <span class="file-name-text" :title="leftTitle">{{ leftTitle }}</span>
      </div>
      <div class="file-name-right">
        <span class="side-badge side-b">对比 B</span>
        <ComGraphIcon />
        <span class="file-name-text" :title="rightTitle">{{ rightTitle }}</span>
      </div>
    </div>
    <div class="diff-compare-body" ref="scrollContainerRef" @scroll="onScroll">
      <!-- 初始加载状态 -->
      <div v-if="props.initialLoading" class="initial-loading">
        <d-loading loadingType="spinner" size="md"></d-loading>
        <span class="loading-text">{{ t('opCheck.loading') }}</span>
      </div>
      <!-- 空数据状态 -->
      <div v-else-if="!props.initialLoading && filteredList.length === 0" class="empty-data">
        <span class="empty-text">{{ t('opCheck.noData') }}</span>
      </div>
      <!-- 数据列表 -->
      <template v-else>
        <div class="diff-list">
          <div v-for="item in filteredList" :key="item.id" :class="['diff-row', expandedItems.includes(item.id) && 'expanded']">
            <div
              :class="[
                'left-column',
                selectedItemId === item.id && selectedSource === 'left' && 'active',
                selectedItemId === item.id && selectedSource === 'right' && 'sibling-active',
                expandedItems.includes(item.id) && 'expanded',
                !item.aOp && 'empty',
                item.aOp && !item.bOp && 'aop-only',
              ]"
              @click="onItemClick(item, 'left')"
            >
              <div class="item-header">
                <template v-if="item.aOp">
                  <span class="op-name">{{ item.aOp.aOpcode || '-' }}</span>
                  <span v-if="item.aOp.aOpMagic" class="meta-chip">#{{ formatOpMagic(item.aOp.aOpMagic) }}</span>
                  <span v-if="item.sharedRes?.dataType" class="meta-chip meta-dtype">{{ item.sharedRes.dataType }}</span>
                  <span v-if="item.sharedRes?.validShape" class="meta-chip">{{ item.sharedRes.validShape }}</span>
                  <i
                    :class="['expand-icon', expandedItems.includes(item.id) ? 'icon-chevron-down' : 'icon-chevron-right']"
                    @click.stop="toggleExpand(item.id)"
                  ></i>
                </template>
                <span v-else class="empty-op-placeholder">基准 A 无对应 OP</span>
              </div>
              <div v-if="expandedItems.includes(item.id)" class="item-detail" :class="{ 'is-empty-detail': !item.aOp }">
                <template v-if="item.aOp">
                  <span class="corner-badge">{{ formatOpMagic(item.aOp?.aOpMagic) }}</span>
                  <div class="detail-row" v-for="key in detailFields" :key="key">
                    <span class="detail-label">{{ getLabelName(key) }}:</span>
                    <span class="detail-value" :title="getDetailValue(item, key, 'left')">{{ getDetailValue(item, key, 'left') }}</span>
                  </div>
                </template>
                <div v-else class="empty-detail-hint">基准 A 无对应 OP</div>
              </div>
            </div>
            <div
              :class="[
                'right-column',
                selectedItemId === item.id && selectedSource === 'right' && 'active',
                selectedItemId === item.id && selectedSource === 'left' && 'sibling-active',
                expandedItems.includes(item.id) && 'expanded',
                !item.bOp && 'empty',
                item.bOp && !item.aOp && 'bop-only',
              ]"
              @click="onItemClick(item, 'right')"
            >
              <div :class="['item-header', isFirstFail(item.id) && 'is-first-fail-header']">
                <template v-if="item.bOp">
                  <span class="op-name">{{ item.bOp.bOpcode || '-' }}</span>
                  <span v-if="item.bOp.bOpMagic" class="meta-chip">#{{ formatOpMagic(item.bOp.bOpMagic) }}</span>
                  <span v-if="!item.aOp && item.sharedRes?.dataType" class="meta-chip meta-dtype">{{ item.sharedRes.dataType }}</span>
                  <span v-if="!item.aOp && item.sharedRes?.validShape" class="meta-chip">{{ item.sharedRes.validShape }}</span>
                  <span v-if="item.compareRes === 'Fail'" :class="['fail-tag', isFirstFail(item.id) && 'first-fail']">
                    <img :src="failIconPath" class="fail-icon" />
                    {{ isFirstFail(item.id) ? '1st Fail' : 'Fail' }}
                  </span>
                  <i
                    :class="['expand-icon', expandedItems.includes(item.id) ? 'icon-chevron-down' : 'icon-chevron-right']"
                    @click.stop="toggleExpand(item.id)"
                  ></i>
                </template>
                <span v-else class="empty-op-placeholder">对比 B 无对应 OP</span>
              </div>
              <div v-if="expandedItems.includes(item.id)" class="item-detail" :class="{ 'is-empty-detail': !item.bOp }">
                <template v-if="item.bOp">
                  <span class="corner-badge">{{ formatOpMagic(item.bOp?.bOpMagic) }}</span>
                  <div class="detail-row" v-for="key in detailFields" :key="key">
                    <span class="detail-label">{{ getLabelName(key) }}:</span>
                    <span class="detail-value" :title="getDetailValue(item, key, 'right')">{{ getDetailValue(item, key, 'right') }}</span>
                  </div>
                </template>
                <div v-else class="empty-detail-hint">对比 B 无对应 OP</div>
              </div>
            </div>
          </div>
        </div>
        <div v-if="props.loading" class="loading-indicator">
          <d-loading loadingType="spinner" size="sm"></d-loading>
          <span class="loading-text">{{ t('opCheck.loadingMore') }}</span>
        </div>
        <div v-else-if="!props.hasMore" class="no-more-data">
          {{ t('opCheck.noMoreData') }}
        </div>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted, type PropType } from 'vue';
import { useI18n } from 'vue-i18n';
import ComGraphIcon from '@/components/icons/com-graph-icon.vue';
export interface OpData {
  aFormat?: string;
  aFuncMagic?: string;
  aFuncHash?: string;
  aRootFuncHash?: string;
  aOpcode?: string;
  aOpMagic?: string;
  aPhaseName?: string;
  aRawShape?: string;
  aShape?: string;
  aFileName?: string;
  bFormat?: string;
  bFuncMagic?: string;
  bFuncHash?: string;
  bRootFuncHash?: string;
  bOpcode?: string;
  bOpMagic?: string;
  bPhaseName?: string;
  bRawShape?: string;
  bShape?: string;
  bFileName?: string;
}

export interface OpCompareItem {
  id: string;
  aOp: OpData | null;
  bOp: OpData | null;
  compareRes: 'Pass' | 'Fail';
  sharedRes?: {
    pathFuncMagicName?: string;
  };
}

const props = defineProps({
  leftTitle: {
    type: String,
    default: 'Base',
  },
  rightTitle: {
    type: String,
    default: 'Compare',
  },
  dataList: {
    type: Array as PropType<OpCompareItem[]>,
    default: () => [],
  },
  syncScroll: {
    type: Boolean,
    default: true,
  },
  hasMore: {
    type: Boolean,
    default: true,
  },
  loading: {
    type: Boolean,
    default: false,
  },
  initialLoading: {
    type: Boolean,
    default: false,
  },
});

const emits = defineEmits(['loadMore', 'item-click', 'filter-change']);

const { t } = useI18n();
const scrollContainerRef = ref<HTMLElement>();
const selectedItemId = ref<string>('');
const selectedSource = ref<'left' | 'right' | ''>('');
const searchKeyword = ref('');
const filterAll = ref(true);
const filterFailOnly = ref(false);
const filterPassOnly = ref(false);
const expandedItems = ref<string[]>([]);

const failIconPath = `${(window as any).staticPath}/static-assets/accurancy-abnormal.svg`;

const filteredList = computed(() => props.dataList);

const firstFailId = computed(() => {
  const firstFail = props.dataList.find((item) => item.compareRes === 'Fail');
  return firstFail?.id || '';
});

const isFirstFail = (id: string) => {
  return id === firstFailId.value;
};

const labelNameMap: Record<string, string> = {
  aFormat: 'Format',
  aFuncMagic: 'FuncMagic',
  aRootFuncHash: 'RootFuncHash',
  aOpcode: 'Opcode',
  aOpMagic: 'OpMagic',
  aPhaseName: 'PhaseName',
  aRawShape: 'RawShape',
  aFileName: 'FileName',
  bFormat: 'Format',
  bFuncMagic: 'FuncMagic',
  bRootFuncHash: 'RootFuncHash',
  bOpcode: 'Opcode',
  bOpMagic: 'OpMagic',
  bPhaseName: 'PhaseName',
  bRawShape: 'RawShape',
  bFileName: 'FileName',
  symbol: 'Symbol',
  loopInfo: 'LOOP_INFO',
  shape: 'Shape',
  format: 'Format',
  validShape: 'ValidShape',
  dataType: 'DataType',
  pathFuncMagicName: 'PathFuncMagic',
  opAttrSymOffset: 'OpAttrSymOffset',
  rawShape: 'RawShape',
  rootFuncHash: 'RootFuncHash',
};

const getLabelName = (key: string) => {
  return labelNameMap[key] || key;
};

// 获取详情值：shape/format/rawShape 字段左右两侧分别取 aShape/bShape、aFormat/bFormat、aRawShape/bRawShape，其他字段从 sharedRes 获取
const getDetailValue = (item: OpCompareItem, key: string, side: 'left' | 'right') => {
  if (key === 'shape') {
    return side === 'left' ? (item.aOp as any)?.aShape || '-' : (item.bOp as any)?.bShape || '-';
  }
  if (key === 'format') {
    return side === 'left' ? (item.aOp as any)?.aFormat || '-' : (item.bOp as any)?.bFormat || '-';
  }
  if (key === 'rawShape') {
    return side === 'left' ? (item.aOp as any)?.aRawShape || '-' : (item.bOp as any)?.bRawShape || '-';
  }
  if (key === 'rootFuncHash') {
    return side === 'left' ? (item.aOp as any)?.aRootFuncHash || '-' : (item.bOp as any)?.bRootFuncHash || '-';
  }
  return (item.sharedRes as any)?.[key] || '-';
};

// 格式化 opMagic，去掉小数点（如 "123.0" 显示为 "123"）
const formatOpMagic = (magic: string | undefined) => {
  if (!magic || magic === '-') return '-';
  // 去掉 .0 后缀
  return magic.replace(/\.0$/, '');
};

// 展开详情只显示这些字段
const detailFields = ['symbol', 'loopInfo', 'shape', 'format', 'validShape', 'dataType', 'pathFuncMagicName', 'opAttrSymOffset', 'rawShape', 'rootFuncHash'];

const onSearch = (value: string) => {
  searchKeyword.value = value;
  emitFilterChange();
};

const emitFilterChange = () => {
  let res: string | undefined;
  if (filterFailOnly.value) {
    res = 'FAIL';
  } else if (filterPassOnly.value) {
    res = 'PASS';
  }
  emits('filter-change', {
    keyword: searchKeyword.value.trim() || undefined,
    res,
  });
};

const onFilterAllChange = () => {
  if (filterAll.value) {
    filterFailOnly.value = false;
    filterPassOnly.value = false;
  } else {
    if (!filterFailOnly.value && !filterPassOnly.value) {
      filterAll.value = true;
    }
  }
  emitFilterChange();
};

const onFilterFailChange = () => {
  if (filterFailOnly.value) {
    filterAll.value = false;
    filterPassOnly.value = false;
  } else {
    if (!filterAll.value && !filterPassOnly.value) {
      filterFailOnly.value = true;
    }
  }
  emitFilterChange();
};

const onFilterPassChange = () => {
  if (filterPassOnly.value) {
    filterAll.value = false;
    filterFailOnly.value = false;
  } else {
    if (!filterAll.value && !filterFailOnly.value) {
      filterPassOnly.value = true;
    }
  }
  emitFilterChange();
};

const toggleExpand = (id: string) => {
  const index = expandedItems.value.indexOf(id);
  if (index > -1) {
    expandedItems.value.splice(index, 1);
  } else {
    expandedItems.value.push(id);
  }
};

const onItemClick = (item: OpCompareItem, source: 'left' | 'right') => {
  // 如果点击的是已选中的项目，则取消选中
  if (selectedItemId.value === item.id && selectedSource.value === source) {
    selectedItemId.value = '';
    selectedSource.value = '';
    emits('item-click', { data: null, source: null });
  } else {
    selectedItemId.value = item.id;
    selectedSource.value = source;
    emits('item-click', { data: item, source });
  }
};

let scrollDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let lastLoadMoreTime = 0;

const checkAndLoadMore = () => {
  if (!scrollContainerRef.value || props.loading || props.initialLoading || !props.hasMore ) return;
  const element = scrollContainerRef.value;
  const { scrollHeight, scrollTop, clientHeight } = element;
  const distanceToBottom = scrollHeight - scrollTop - clientHeight;

  const now = Date.now();
  if (now - lastLoadMoreTime < 500) return;

  if (distanceToBottom < 20) {
    lastLoadMoreTime = now;
    emits('loadMore');
  }
};

const onScroll = () => {
  if (scrollDebounceTimer) {
    clearTimeout(scrollDebounceTimer);
  }
  scrollDebounceTimer = setTimeout(checkAndLoadMore, 100);
};

onMounted(() => {
  setTimeout(checkAndLoadMore, 100);
});

onUnmounted(() => {
  if (scrollDebounceTimer) {
    clearTimeout(scrollDebounceTimer);
  }
});

watch(
  () => props.dataList,
  (newList, oldList) => {
    expandedItems.value = [];
    // 只在数据被替换（非追加）时清除选中状态
    // 如果新列表长度小于等于旧列表，说明是替换而非追加
    if (!oldList || newList.length <= oldList.length) {
      selectedItemId.value = '';
      selectedSource.value = '';
    }
    setTimeout(checkAndLoadMore, 100);
  },
);

// 暴露清除选中状态的方法
const clearSelection = () => {
  selectedItemId.value = '';
  selectedSource.value = '';
};

// 重置筛选状态的方法
const resetFilter = () => {
  searchKeyword.value = '';
  filterAll.value = true;
  filterFailOnly.value = false;
  filterPassOnly.value = false;
};

defineExpose({
  clearSelection,
  resetFilter,
});
</script>

<style scoped lang="scss">
@use 'devui-theme/styles-var/devui-var.scss' as *;

.diff-compare-container {
  display: flex;
  flex-direction: column;
  height: 100%;
  width: 100%;
  background-color: var(--devui-swim-global-bg);

  .diff-compare-header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    padding: 8px 12px;
    gap: 8px;
    border-bottom: 1px solid var(--devui-split-line);
    background: var(--devui-swim-global-bg);

    .header-left {
      color: var(--devui-title-text);
      display: flex;
      align-items: center;
      font-size: 14px;
      font-weight: 500;

      .arrow-icon {
        margin: 0 8px;
        color: var(--devui-secondary-text);
        font-size: 16px;
      }
    }

    .header-right {
      display: flex;
      align-items: center;
      gap: 12px;

      d-search {
        width: 200px;
      }

      .filter-group {
        display: flex;
        align-items: center;
        gap: 12px;

        d-checkbox {
          font-size: 12px;
          color: var(--devui-primary-text);
        }
      }
    }
  }

  .file-name-bar {
    display: flex;
    width: calc(100% - 8px);
    align-items: center;
    border-bottom: 1px solid var(--devui-split-line);
    position: relative;
    height: 36px;
    scrollbar-gutter: stable;

    .file-name-left {
      height: 100%;
      width: 50%;
      min-width: 0;
      display: flex;
      align-items: center;
      padding-left: 12px;
      border-right: 2px solid var(--devui-split-line);
    }

    .file-name-right {
      height: 100%;
      width: 50%;
      min-width: 0;
      display: flex;
      align-items: center;
      padding-left: 12px;
    }

    .file-name-text {
      font-size: 13px;
      font-weight: 600;
      color: var(--devui-title-text);
      margin-left: 8px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .side-badge {
      font-size: 11px;
      font-weight: 500;
      padding: 1px 7px;
      border-radius: 4px;
      margin-right: 8px;
      flex-shrink: 0;
      background: var(--devui-category-search-bg);
      border: 1px solid var(--devui-split-line);
      color: var(--devui-aide-text);
    }
  }

  .diff-compare-body {
    flex: 1;
    display: flex;
    flex-direction: column;
    position: relative;
    min-height: 0;
    overflow-y: auto;
    scrollbar-gutter: stable;
  }

  .initial-loading {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 12px;

    .loading-text {
      font-size: 14px;
      color: var(--devui-secondary-text);
    }
  }

  .empty-data {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;

    .empty-text {
      font-size: 14px;
      color: var(--devui-secondary-text);
    }
  }

  .loading-indicator {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
    gap: 8px;

    .loading-text {
      font-size: 13px;
      color: var(--devui-secondary-text);
    }
  }

  .no-more-data {
    text-align: center;
    padding: 16px;
    font-size: 13px;
    color: var(--devui-secondary-text);
  }

  .diff-row {
    display: flex;
    transition: background-color $devui-animation-duration-fast $devui-animation-ease-in-out-smooth;
    padding: 0 12px;
    position: relative;
    width: 100%;

    // 中间分割线
    &::after {
      content: '';
      position: absolute;
      left: 50%;
      top: 0;
      bottom: 0;
      width: 2px;
      background: var(--devui-split-line);
      transform: translateX(-50%);
      pointer-events: none;
    }

    .left-column.active,
    .right-column.active,
    .left-column.expanded.active,
    .right-column.expanded.active {
      border: 1.5px solid var(--devui-brand);
      background: rgba(49, 122, 247, 0.12) !important;
    }

    .left-column.sibling-active,
    .right-column.sibling-active {
      border: 1.5px dashed rgba(49, 122, 247, 0.55);
    }

    .left-column {
      width: 50%;
      min-height: 40px;
      margin: 4px 0;
      margin-right: 12px;
      border-radius: 8px;
      border: 1.5px solid transparent;
      min-width: 0;
      background: var(--devui-category-search-bg);
      position: relative;
      overflow: hidden;
      transition: background-color 0.15s ease, border-color 0.15s ease;

      &:hover:not(.empty):not(.expanded) {
        background: var(--devui-list-item-hover-bg);
      }
      &::-webkit-scrollbar {
        height: 4px;
      }

      &::-webkit-scrollbar-track {
        background: transparent;
      }

      &::-webkit-scrollbar-thumb {
        border-radius: 999px;
      }

      &.expanded {
        background: var(--devui-category-search-bg);
        border-color: var(--devui-dividing-line);
      }

      &.empty {
        background: var(--devui-category-search-bg);
        border: 1px dashed var(--devui-dividing-line);

        &.expanded {
          background: var(--devui-category-search-bg);
          border: 1px dashed var(--devui-dividing-line);
        }
      }

      &.aop-only {
        background: var(--devui-category-search-bg);

        &.expanded {
          background: var(--devui-category-search-bg);
        }
      }
    }

    .right-column {
      width: 50%;
      min-height: 40px;
      margin: 4px 0;
      margin-left: 12px;
      border-radius: 8px;
      border: 1.5px solid transparent;
      min-width: 0;
      background: var(--devui-category-search-bg);
      overflow: hidden;
      transition: background-color 0.15s ease, border-color 0.15s ease;

      &:hover:not(.empty):not(.expanded) {
        background: var(--devui-list-item-hover-bg);
      }
      &::-webkit-scrollbar {
        height: 4px;
      }

      &::-webkit-scrollbar-track {
        background: transparent;
      }

      &::-webkit-scrollbar-thumb {
        border-radius: 999px;
      }

      &.expanded {
        background: var(--devui-category-search-bg);
        border-color: var(--devui-dividing-line);
      }

      &.empty {
        background: var(--devui-category-search-bg);
        border: 1px dashed var(--devui-dividing-line);

        &.expanded {
          background: var(--devui-category-search-bg);
          border: 1px dashed var(--devui-dividing-line);
        }
      }

      &.bop-only {
        background: var(--devui-category-search-bg);

        &.expanded {
          background: var(--devui-category-search-bg);
        }
      }
    }

    .item-header {
      display: flex;
      align-items: center;
      gap: 8px;
      height: 40px;
      padding: 0 14px;
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
      position: relative;
      border-radius: 6px;

      .op-name {
        font-size: 13px;
        font-weight: 600;
        color: var(--devui-title-text);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .meta-chip {
        font-size: 11px;
        line-height: 18px;
        padding: 0 6px;
        border-radius: 4px;
        background: var(--devui-card-bg);
        color: var(--devui-aide-text);
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
        flex-shrink: 0;
      }

      .fail-tag {
        display: inline-flex;
        align-items: center;
        padding: 3px 8px;
        color: rgba(238, 105, 111, 1);
        font-size: 12px;
        font-weight: 500;
        line-height: 1;
        border-radius: 4px;
        background: rgba(238, 105, 111, 0.2);
        margin-left: auto;
        flex-shrink: 0;

        .fail-icon {
          width: 14px;
          height: 14px;
          margin-right: 4px;
          filter: brightness(0) saturate(100%) invert(51%) sepia(93%) saturate(2062%) hue-rotate(331deg) brightness(98%) contrast(95%);
        }

        &.first-fail {
          color: rgba(238, 105, 111, 1);
          background: rgba(238, 105, 111, 0.22);
        }
      }

      .expand-icon {
        font-size: 13px;
        color: var(--devui-aide-text);
        transition: transform 0.2s ease;
        margin-left: auto;
        flex-shrink: 0;
      }

      .fail-tag + .expand-icon {
        margin-left: 4px;
      }

      .empty-op-placeholder {
        font-size: 12px;
        font-weight: 400;
        color: var(--devui-aide-text);
        opacity: 0.7;
      }
    }

    .item-detail.is-empty-detail {
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 120px;

      .empty-detail-hint {
        font-size: 12px;
        color: var(--devui-aide-text);
        opacity: 0.65;
      }
    }

    .left-column.expanded .item-header::before,
    .right-column.expanded .item-header::before {
      display: none;
    }

    .item-detail {
      padding: 24px 16px 8px 16px;
      border-radius: 8px;
      background: var(--control-flow-item-detail-bg);
      margin: 12px;
      display: flex;
      flex-wrap: wrap;
      gap: 0 16px;
      overflow: hidden;
      min-width: 350px;
      overflow-x: scroll;
      position: relative;

      .corner-badge {
        position: absolute;
        top: 0;
        right: 0;
        padding: 2px 8px;
        font-size: 12px;
        font-weight: 400;
        line-height: 16px;
        color: var(--devui-node-badge-text);
        background: var(--devui-node-badge-bg);
        border-radius: 0 8px 0 8px;
        z-index: 1;
      }

      .detail-row {
        display: flex;
        align-items: center;
        padding: 4px 0;
        width: calc(50% - 8px);
        min-width: 0;
        overflow: hidden;
        box-sizing: border-box;

        .detail-label {
          width: 100px;
          flex-shrink: 0;
          font-size: 12px;
          color: var(--devui-secondary-text);
        }

        .detail-value {
          flex: 1;
          min-width: 0;
          font-size: 12px;
          color: var(--devui-primary-text);
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
      }
    }
  }
}
</style>