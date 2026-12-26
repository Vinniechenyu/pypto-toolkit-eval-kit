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
  <div :class="['statistic-card', type, { active: activeType === type,clickable: clickable }]" @click="handleCard">
    <div class="text-wrap">
      <div class="title">
        <span>{{ displayLabel }}</span>
        <span v-if="type" class="type-en">({{ type }})</span>
      </div>
      <div :class="['count', type]">{{ count }}</div>
    </div>
    <div class="icon-wrap">
      <div v-if="type === 'FAIL'" class="fail-icon-wrap">
        <i class="icon icon-error"></i>
      </div>
      <div v-if="type === 'PASS'" class="pass-icon-wrap">
        <i class="icon icon-right"></i>
      </div>
      <div v-if="type === 'SKIP'" class="skip-icon-wrap">
        <i class="icon icon-forbidding"></i>
      </div>
      <div v-if="type === 'EXCEPTION'" class="warning-icon-wrap">
        <svg width="26" height="26" viewBox="-8 -8 48 48">
          <polygon stroke-linejoin="round" points="16,0 0,32 32,32"></polygon>
        </svg>
        <i class="icon icon-warning"></i>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
const { t } = useI18n();
const props = defineProps({
  type: String,
  count: Number,
  activeType: String,
  clickable: {
    type: Boolean,
    default: true
  }
});

const labelMap: Record<string, string> = {
  PASS: '校验通过',
  FAIL: '校验未通过',
  EXCEPTION: '校验异常',
  SKIP: '未校验',
};
const displayLabel = computed(() => labelMap[props.type || ''] || props.type || '');

const emits = defineEmits(['handleCard'])
const handleCard = () => {
  emits('handleCard', props.type)
}
</script>

<style lang="scss" scoped>
@mixin card-bg-style($r, $g, $b) {
    background: linear-gradient(206.57deg, rgba($r, $g, $b, 0.06), rgba($r, $g, $b, 0) 100%), var(--devui-category-search-bg);

    &.clickable:hover {
      border-color: rgba($r, $g, $b, 0.55);
    }

    &.active {
      border-color: rgba($r, $g, $b, 1);
    }
}

@mixin icon-wrap-base($r, $g, $b, $radius: 100%) {
  display: flex;
  justify-content: center;
  align-items: center;
  width: 26px;
  height: 26px;
  border-radius: $radius;
  background-color: rgba($r, $g, $b, 0.14);

  i {
    font-size: 16px;
    color: rgba($r, $g, $b, 0.78);
  }
}

.statistic-card {
  position: relative;
  overflow: hidden;
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex: 1;
  height: 90px;
  padding: 14px 12px;
  margin-bottom: 8px;
  border-radius: 12px;
  min-width: 0;
  box-sizing: border-box;
  border: 1px solid transparent;
  transition: border-color 0.15s ease;

  .title {
    white-space: nowrap;
    display: inline-flex;
    align-items: baseline;
    gap: 4px;

    .type-en {
      font-size: 11px;
      font-weight: 400;
      color: var(--devui-aide-text);
    }
  }

  &.clickable {
    cursor: pointer;
  }

  &.FAIL {
    @include card-bg-style(246, 158, 57);
  }

  &.SKIP {
    @include card-bg-style(179, 179, 179);
  }

  &.EXCEPTION {
    @include card-bg-style(231, 67, 74);
  }

  &.PASS {
    @include card-bg-style(135, 200, 89);
  }

  .text-wrap {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    color: var(--devui-primary-text);
    height: 100%;
    justify-content: space-between;
    flex: 1;
    min-width: 0;

    .title {
      font-size: 12px;
      word-break: break-word;
      display: flex;
      align-items: center;
      gap: 4px;
    }

    .count {
      font-size: 24px;
      height: 32px;
      line-height: 32px;

      &.FAIL {
        color: rgba(246, 158, 57, 1);
      }

      &.SKIP {
        color: rgba(179,179, 179, 1);
      }

      &.EXCEPTION {
        color: rgba(231, 67, 74, 1);
      }

      &.PASS {
        color: rgba(135, 200, 89, 1);
      }
    }
  }

  .icon-wrap {
    position: absolute;
    right: 12px;
    bottom: 12px;
    pointer-events: none;
    opacity: 0.45;
    flex-shrink: 0;

    .fail-icon-wrap {
      @include icon-wrap-base(246, 158, 57);
    }

    .pass-icon-wrap {
      @include icon-wrap-base(135, 200, 89);
    }

    .skip-icon-wrap {
      @include icon-wrap-base(179, 179, 179, 25%);
    }

    .warning-icon-wrap {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      width: 26px;
      height: 26px;

      svg {
        fill: rgba(231, 67, 74, 1);
        stroke: rgba(231, 67, 74, 1);
        stroke-width: 10;
        opacity: 0.16;
      }

      i {
        position: absolute;
        top: calc(50% - 6px);
        left: calc(50% - 8px);
        font-size: 16px;
        color: rgba(231, 67, 74, 0.78);
      }
    }
  }
}
</style>

