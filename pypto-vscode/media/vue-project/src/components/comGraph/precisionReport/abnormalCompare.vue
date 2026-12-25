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
  <d-data-grid
    ref="gridEl"
    :data="renderTableData"
    :columns="columnData"
    size="xs"
    virtual-scroll
    :column-virtual-scroll="false"
    fix-header
    class="detail-compare-data-list"
  ></d-data-grid>
</template>

<script setup lang="ts">
import { computed, h, PropType, reactive, ref, watch } from 'vue';
import TableHead from './tableHead.vue';
import type { SortDirection } from '../type';
import type { AbnormalNodeCompareListItem } from './precisionReport.types';

const props = defineProps({
  tableData: { type: Array as PropType<AbnormalNodeCompareListItem[]>, default: () => [] },
});
const emits = defineEmits(['sort']);

const gridEl = ref();
const headSortMap = reactive<Record<string, SortDirection>>({
  offset: 'default',
  abAe: 'default',
  abRe: 'default',
});
const DirectionMap: Record<SortDirection, SortDirection> = {
  asc: 'desc',
  desc: 'default',
  default: 'asc',
};
const renderTableData = ref<AbnormalNodeCompareListItem[]>([]);

const toNum = (v: unknown): number => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    return Number.isFinite(n) ? n : NaN;
  }
  return NaN;
};

const formatCompactNum = (v: unknown): string => {
  const n = toNum(v);
  if (!Number.isFinite(n)) return v === undefined || v === null || v === '' ? '-' : String(v);
  if (n === 0) return '0';
  const abs = Math.abs(n);
  if (abs >= 1e5 || (abs > 0 && abs < 1e-3)) return n.toExponential(2);
  if (abs >= 100) return Number(n.toFixed(2)).toString();
  if (abs >= 1) return Number(n.toFixed(3)).toString();
  return Number(n.toFixed(4)).toString();
};

const maxAbAe = computed(() => {
  let max = -Infinity;
  for (const row of renderTableData.value) {
    const n = toNum(row.abAe);
    if (Number.isFinite(n) && n > max) max = n;
  }
  return max > 0 ? max : NaN;
});

const columnData = ref([
  {
    width: 96,
    field: 'offset',
    sortable: true,
    sortMethod: (a: any, b: any) => Number(a.offset) > Number(b.offset),
    headRender: () =>
      h(TableHead, {
        title: '元素位置（OFFSET / OFFSET_RAW）',
        head: '位置',
        direction: headSortMap.offset,
        onSort: () => onTableSort('offset'),
      }),
    cellRender: (row: any) => {
      const off = row.offset ?? '-';
      const raw = row.offsetRaw ? String(row.offsetRaw) : '';
      return h(
        'span',
        {
          class: 'compare-pos-cell',
          title: raw ? `OFFSET: ${off}  |  OFFSET_RAW: ${raw}` : `OFFSET: ${off}`,
        },
        [
          h('span', { class: 'pos-idx' }, `#${off}`),
          raw ? h('span', { class: 'pos-coord' }, raw) : null,
        ],
      );
    },
  },
  {
    width: 96,
    field: 'aValue',
    header: '基准(Golden)',
    headRender: () => h('span', { title: 'Golden（基准值 / A>VALUE）' }, '基准(Golden)'),
    cellRender: (row: any) =>
      h('span', { class: 'compare-num-cell', title: `Golden: ${row.aValue ?? ''}` }, formatCompactNum(row.aValue)),
  },
  {
    width: 96,
    field: 'bValue',
    header: '实测(Actual)',
    headRender: () => h('span', { title: 'Actual（实测值 / B>VALUE）' }, '实测(Actual)'),
    cellRender: (row: any) =>
      h('span', { class: 'compare-num-cell', title: `Actual: ${row.bValue ?? ''}` }, formatCompactNum(row.bValue)),
  },
  {
    width: 98,
    field: 'abAe',
    sortable: true,
    sortMethod: (a: any, b: any) => toNum(a.abAe) > toNum(b.abAe),
    headRender: () =>
      h(TableHead, {
        title: 'AB绝对误差（|A - B|）',
        head: '绝对误差',
        direction: headSortMap.abAe,
        onSort: () => onTableSort('abAe'),
      }),
    cellRender: (row: any) => {
      const n = toNum(row.abAe);
      const isMax = Number.isFinite(maxAbAe.value) && Number.isFinite(n) && n === maxAbAe.value;
      return h(
        'span',
        {
          class: ['compare-num-cell', isMax ? 'is-max-err' : ''],
          title: `AB绝对误差: ${row.abAe ?? ''}`,
        },
        [
          h('span', null, formatCompactNum(row.abAe)),
          isMax ? h('span', { class: 'max-err-badge' }, 'Max') : null,
        ],
      );
    },
  },
  {
    width: 88,
    field: 'abRe',
    sortable: true,
    sortMethod: (a: any, b: any) => toNum(a.abRe) > toNum(b.abRe),
    headRender: () =>
      h(TableHead, {
        title: 'AB相对误差',
        head: '相对误差',
        direction: headSortMap.abRe,
        onSort: () => onTableSort('abRe'),
      }),
    cellRender: (row: any) => {
      const n = toNum(row.abRe);
      const tol = toNum(row.abTol);
      const isOver = Number.isFinite(n) && Number.isFinite(tol) && tol > 0 && n > tol;
      return h(
        'span',
        {
          class: ['compare-num-cell', isOver ? 'is-warn-err' : ''],
          title: `AB相对误差: ${row.abRe ?? ''}`,
        },
        formatCompactNum(row.abRe),
      );
    },
  },
  {
    width: 84,
    field: 'abTol',
    headRender: () => h('span', { title: '误差判定容差' }, '判定容差'),
    cellRender: (row: any) =>
      h('span', { class: 'compare-num-cell is-muted', title: `误差判定容差: ${row.abTol ?? ''}` }, formatCompactNum(row.abTol)),
  },
]);

function onTableSort(field: string) {
  headSortMap[field] = DirectionMap[headSortMap[field]];
  gridEl.value.sort(field, headSortMap[field] === 'default' ? '' : headSortMap[field]);
  Object.keys(headSortMap).forEach((item) => {
    if (item !== field) {
      headSortMap[item] = 'default';
    }
  });
  emits('sort');
}

const clearAllSort = () => {
  Object.keys(headSortMap).forEach((item) => {
    if (headSortMap[item] !== 'default') {
      gridEl.value.sort(item, '');
      headSortMap[item] = 'default';
    }
  });
};

watch(
  () => props.tableData,
  (val) => {
    renderTableData.value = JSON.parse(JSON.stringify(val));
  },
  { immediate: true },
);

defineExpose({ clearAllSort });
</script>

<style lang="scss">
.detail-compare-data-list {
  flex: 1;
  height: 0;
  width: 100%;
  .devui-data-grid__head {
    border-top-left-radius: 8px;
    border-top-right-radius: 8px;
    background-color: var(--devui-nest-bg);
    .th-sort-icon {
      display: none;
    }
  }
  .devui-data-grid__tr {
    background-color: transparent;
    &.hover-tr {
      background-color: var(--devui-input-hover-bg) !important;
    }
  }
  .devui-data-grid__body-wrapper.devui-scroll-overlay {
    overflow: auto;
  }

  .compare-pos-cell {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;

    .pos-idx {
      color: var(--devui-aide-text);
      font-size: 11px;
    }

    .pos-coord {
      color: var(--devui-text);
      font-size: 12px;
    }
  }

  .compare-num-cell {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    font-size: 12px;

    &.is-muted {
      color: var(--devui-aide-text);
    }

    &.is-warn-err {
      color: #f69e39;
    }

    &.is-max-err {
      color: #ee696f;
      font-weight: 600;
    }

    .max-err-badge {
      padding: 0 4px;
      height: 15px;
      line-height: 15px;
      border-radius: 3px;
      background: rgba(238, 105, 111, 0.2);
      color: #ee696f;
      font-size: 10px;
      font-weight: 500;
    }
  }
}
</style>
