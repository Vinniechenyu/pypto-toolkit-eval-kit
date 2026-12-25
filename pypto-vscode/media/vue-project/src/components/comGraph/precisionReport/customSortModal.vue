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
  <div v-if="modelValue" class="custom-sort-modal-wrap">
    <div class="custom-sort-modal-head">
      <span>{{ t('customSort') }}</span>
      <em class="icon icon-close" @click="() => emits('update:modelValue', false)"></em>
    </div>
    <div class="custom-sort-modal-content">
      <div class="custom-sort-rule">{{ t('sortRule') }}：</div>
      <div
        v-sortable="{
          list: selectedCols,
          handle: '.drag-handle',
          drop: onDrop,
        }"
      >
        <div v-for="item in selectedCols" :key="item.field" class="custom-sort-item">
          <i class="icon icon-list-view drag-handle" title="拖动调整优先级"></i>
          <div class="custom-sort-config">
            <d-select v-model="item.field" class="field-select" :show-glow-style="false" @value-change="updateFieldOptions">
              <template v-for="opt in fieldOptions" :key="opt.value">
                <d-option v-show="opt.show" :value="opt.value" :name="opt.name"></d-option>
              </template>
            </d-select>
            <d-select v-model="item.direction" class="dir-select" :options="directionOptions" :show-glow-style="false"></d-select>
          </div>
          <i class="icon icon-delete" title="移除" @click="() => onRemoveColumn(item)"></i>
        </div>
      </div>
      <div :class="['add-column', disableAddColumn && 'add-column-disabled']" @click="onAddColumn">
        <i class="icon icon-add"></i>
        <span>{{ t('addColumn') }}</span>
      </div>
    </div>
    <div class="custom-sort-modal-btn-wrap">
      <d-button variant="solid" color="secondary" class="cancel-button" @click="() => emits('update:modelValue', false)">
        {{ t('no') }}
      </d-button>
      <d-button variant="solid" color="primary" :disabled="!selectedCols.length" class="confirm-button" @click="onConfirm">
        {{ t('yes') }}
      </d-button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import type { SelectedSortCol } from './precisionReport.types';
import vSortable from './sortable-directive';

const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
});
const emits = defineEmits(['update:modelValue', 'confirm']);

const { t } = useI18n();
const directionOptions = [
  { name: '升序 ↑', value: 'asc' },
  { name: '降序 ↓', value: 'desc' },
];
const selectedCols = ref<SelectedSortCol[]>([{ field: 'offset', direction: 'asc' }]);
const fieldOptions = ref([
  { name: '位置 (OFFSET)', value: 'offset', show: true },
  { name: '基准 (Golden)', value: 'aValue', show: true },
  { name: '实测 (Actual)', value: 'bValue', show: true },
  { name: '绝对误差', value: 'abAe', show: true },
  { name: '相对误差', value: 'abRe', show: true },
  { name: '判定容差', value: 'abTol', show: true },
]);
const disableAddColumn = ref(false);

const updateFieldOptions = () => {
  const selectedFields = selectedCols.value.map((item) => item.field);
  let allHide = true;
  for (const item of fieldOptions.value) {
    item.show = !selectedFields.includes(item.value);
    allHide &&= !item.show;
  }
  disableAddColumn.value = allHide;
};

const onDrop = ({ targetIndex, sourceIndex }) => {
  selectedCols.value.splice(targetIndex, 0, selectedCols.value.splice(sourceIndex, 1)[0]);
};

const onAddColumn = () => {
  const notSelectedCol = fieldOptions.value.find((item) => item.show);
  if (!notSelectedCol) {
    return;
  }
  selectedCols.value.push({ field: notSelectedCol.value, direction: 'asc' });
  updateFieldOptions();
};

const onRemoveColumn = (col: SelectedSortCol) => {
  const index = selectedCols.value.findIndex((item) => item.field === col.field);
  selectedCols.value.splice(index, 1);
  updateFieldOptions();
};

const onConfirm = () => {
  emits('confirm', [...selectedCols.value]);
  emits('update:modelValue', false);
};

watch(
  () => props.modelValue,
  (val) => {
    if (val) {
      selectedCols.value = [{ field: 'offset', direction: 'asc' }];
      updateFieldOptions();
    }
  },
);

onMounted(updateFieldOptions);
</script>

<style scoped lang="scss">
@use 'devui-theme/styles-var/devui-var.scss' as *;

.custom-sort-modal-wrap {
  position: absolute;
  top: 50%;
  left: 50%;
  z-index: 20;
  transform: translate(-50%, -50%);
  width: 340px;
  padding: 16px 0;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 12px;
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.55);
  background-color: var(--control-flow-bg, #191a1d);
  box-sizing: border-box;

  .custom-sort-modal-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 14px;
    padding: 0 16px;
    span {
      font-weight: 600;
      font-size: 14px;
      line-height: 20px;
      color: var(--devui-title-text);
    }
    .icon-close {
      display: flex;
      justify-content: center;
      align-items: center;
      width: 24px;
      height: 24px;
      color: var(--devui-aide-text);
      border-radius: 6px;
      transition:
        background-color $devui-animation-duration-base $devui-animation-ease-in-out-smooth,
        color $devui-animation-duration-base $devui-animation-ease-in-out-smooth;
      cursor: pointer;

      &:hover {
        color: var(--devui-title-text);
        background-color: rgba(255, 255, 255, 0.08);
      }
    }
  }

  .custom-sort-modal-content {
    padding: 0 16px;
    max-height: 360px;
    overflow: auto;
  }

  .custom-sort-rule {
    font-weight: 500;
    font-size: 12px;
    line-height: 18px;
    color: var(--devui-aide-text);
  }

  .custom-sort-item {
    display: flex;
    align-items: center;
    gap: 8px;
    border-radius: 8px;
    padding: 8px 10px;
    margin-top: 8px;
    box-sizing: border-box;
    background-color: var(--devui-category-search-bg);

    .icon {
      font-size: 14px;
      color: var(--devui-aide-text);
      flex-shrink: 0;
      transition: color 0.15s ease;
    }
    .drag-handle {
      cursor: grab;
      &:hover {
        color: var(--devui-title-text);
      }
    }
    .icon-delete {
      cursor: pointer;
      &:hover {
        color: #ee696f;
      }
    }
    .custom-sort-config {
      flex: 1;
      min-width: 0;
      display: flex;
      align-items: center;
      gap: 6px;

      .field-select {
        flex: 1;
        min-width: 0;
      }

      .dir-select {
        width: 86px;
        flex-shrink: 0;
      }

      :deep() {
        .devui-select__selection {
          height: 28px;
          border-color: rgba(255, 255, 255, 0.08);
          background-color: rgba(255, 255, 255, 0.04);
          border-radius: 6px;
          &:hover {
            border-color: rgba(255, 255, 255, 0.2);
          }
        }
        .devui-select__input {
          height: 26px;
          font-size: 12px;
        }
        .devui-select--open .devui-select__selection {
          border-color: #317af7;
        }
      }
    }
  }

  .add-column {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    width: fit-content;
    margin-top: 12px;
    padding: 3px 6px;
    border-radius: 6px;
    font-size: 12px;
    color: var(--devui-aide-text);
    cursor: pointer;
    transition: color 0.15s ease, background-color 0.15s ease;

    &:hover:not(.add-column-disabled) {
      color: var(--devui-title-text);
      background-color: rgba(255, 255, 255, 0.06);
    }

    &.add-column-disabled {
      color: var(--devui-disabled-text);
      cursor: not-allowed;
    }

    i {
      font-size: 14px;
    }
    span {
      line-height: 18px;
    }
  }

  .custom-sort-modal-btn-wrap {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 16px;
    padding: 0 16px;
    .cancel-button,
    .confirm-button {
      height: 28px;
      border-radius: 6px;
      padding: 0 18px;
      :deep() {
        .button-content {
          color: var(--devui-primary-text);
          font-size: 12px;
          line-height: 20px;
        }
      }
      &:disabled {
        background-color: var(--devui-primary-button-disabled-bg);
        :deep() {
          .button-content {
            color: var(--devui-primary-text-weak);
          }
        }
      }
    }
    .cancel-button {
      background-color: rgba(255, 255, 255, 0.08);
      &:hover {
        background-color: rgba(255, 255, 255, 0.13);
      }
    }
    .confirm-button {
      background-color: #317af7;
    }
  }
}
</style>
