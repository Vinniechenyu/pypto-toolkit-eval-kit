/**
 * Copyright (c) 2025-2026 Huawei Technologies Co., Ltd.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
/** @jsxRuntime classic */
/** @jsx svg */
import {
  IView,
  IViewArgs,
  PolylineEdgeView,
  RectangularNodeView,
  SEdgeImpl,
  SGraphImpl,
  SNodeImpl,
  SShapeElementImpl,
  svg,
  SChildElementImpl,
  SLabelImpl,
  SLabelView,
  ViewportRootElementImpl,
  SCompartmentImpl,
  SCompartmentView
} from 'sprotty';
import { injectable } from 'inversify';
import { VNode } from 'snabbdom';
import { RenderingContext, setAttr, ShapeView, SPortImpl, getAbsoluteBounds } from 'sprotty';
import { Point, Selectable, Hoverable, Dimension, getSubType } from 'sprotty-protocol';
import { AstgrNode, MetadataLabel } from './graph.types';
import { compareJsonData, getTextWidth } from '../utils';
import { comGraphStore } from '../service/com-graph-store';
import { getRectPath } from './animation';

// Extend global window interface to include our coloring flag
declare global {
  interface Window {
    colorBySubgraph?: boolean;
  }
}

interface AstgrViewArgs extends IViewArgs {
  trace: Trace;
}

interface Trace {
  incomingEdges: Set<string>;
  incomingNodes: Set<string>;
  outgoingEdges: Set<string>;
  outgoingNodes: Set<string>;
  // Internal port tracking for logic (not used for visual highlighting)
  incomingPorts: Set<string>;
  outgoingPorts: Set<string>;
}

interface EdgeMap {
  bySource: Map<string, SEdgeImpl[]>;
  byTarget: Map<string, SEdgeImpl[]>;
}

function isEdge(element: SChildElementImpl): boolean {
  if (element.type.includes('edge')) {
    return true;
  }
  return false;
}

function isNode(element: SChildElementImpl): boolean {
  if (element.type.includes('node')) {
    return true;
  }
  return false;
}

function isNodeVisible(element: SShapeElementImpl, context: RenderingContext): boolean {
  if (context.targetKind === 'hidden') {
    return true;
  }

  if (!element.bounds || !Dimension.isValid(element.bounds)) {
    return true;
  }

  // Use Sprotty's getAbsoluteBounds to get proper absolute coordinates
  const absoluteBounds = getAbsoluteBounds(element);
  const canvasBounds = element.root.canvasBounds;

  // Check if the element is within the viewport
  return (
    absoluteBounds.x <= canvasBounds.width &&
    absoluteBounds.x + absoluteBounds.width >= 0 &&
    absoluteBounds.y <= canvasBounds.height &&
    absoluteBounds.y + absoluteBounds.height >= 0
  );
}

// Utility functions for improved tracing algorithm
function createEdgeMap(edges: SEdgeImpl[]): EdgeMap {
  const bySource = new Map<string, SEdgeImpl[]>();
  const byTarget = new Map<string, SEdgeImpl[]>();

  for (const edge of edges) {
    const sourceId = edge.sourceId;
    const targetId = edge.targetId;

    if (!bySource.has(sourceId)) {
      bySource.set(sourceId, []);
    }
    bySource.get(sourceId)!.push(edge);

    if (!byTarget.has(targetId)) {
      byTarget.set(targetId, []);
    }
    byTarget.get(targetId)!.push(edge);
  }

  return { bySource, byTarget };
}

function extractNodeIdFromPort(portId: string): string | null {
  // Port IDs are like "nodeId-in", "nodeId-out", "nodeId-in0", "nodeId-out1"
  if (portId.endsWith('-in') || portId.endsWith('-out')) {
    const lastDashIndex = portId.lastIndexOf('-');
    const beforeDash = portId.substring(0, lastDashIndex);
    const afterDash = portId.substring(lastDashIndex + 1);
    // Check if it's a valid port suffix
    if (afterDash === 'in' || afterDash === 'out' || /^(in|out)\d+$/.test(afterDash)) {
      return beforeDash;
    }
  }
  return null;
}

function traceIncomingElementsOptimized(
  elementId: string,
  edgeMap: EdgeMap,
  trace: Trace,
  visitedNodes: Set<string>,
  model: SGraphImpl,
  context: RenderingContext,
): void {
  const incomingEdges = edgeMap.byTarget.get(elementId) || [];

  for (const edge of incomingEdges) {
    trace.incomingEdges.add(edge.id);
    trace.incomingPorts.add(edge.sourceId); // Add source port to incoming ports
    trace.incomingPorts.add(edge.targetId); // Add target port to incoming ports

    // Extract node ID from port ID
    const nodeId = extractNodeIdFromPort(edge.sourceId);
    if (nodeId && !visitedNodes.has(nodeId)) {
      // Find the node element in the model
      const nodeElement = model.children.find((child) => child.id === nodeId) as SShapeElementImpl;
      if (nodeElement) {
        visitedNodes.add(nodeId);
        trace.incomingNodes.add(nodeId); // Add node to incoming nodes

        // Find all input ports of this node and continue tracing
        const inputPorts: string[] = [];
        for (const [portId] of edgeMap.byTarget) {
          if (portId.startsWith(nodeId + '-in')) {
            inputPorts.push(portId);
          }
        }

        for (const portId of inputPorts) {
          traceIncomingElementsOptimized(portId, edgeMap, trace, visitedNodes, model, context);
        }
      }
    }
  }
}

function traceOutgoingElementsOptimized(
  elementId: string,
  edgeMap: EdgeMap,
  trace: Trace,
  visitedNodes: Set<string>,
  model: SGraphImpl,
  context: RenderingContext,
): void {
  const outgoingEdges = edgeMap.bySource.get(elementId) || [];

  for (const edge of outgoingEdges) {
    trace.outgoingEdges.add(edge.id);
    trace.outgoingPorts.add(edge.sourceId); // Add source port to outgoing ports
    trace.outgoingPorts.add(edge.targetId); // Add target port to outgoing ports

    // Extract node ID from port ID
    const nodeId = extractNodeIdFromPort(edge.targetId);
    if (nodeId && !visitedNodes.has(nodeId)) {
      // Find the node element in the model
      const nodeElement = model.children.find((child) => child.id === nodeId) as SShapeElementImpl;
      if (nodeElement) {
        visitedNodes.add(nodeId);
        trace.outgoingNodes.add(nodeId); // Add node to outgoing nodes

        // Find all output ports of this node and continue tracing
        const outputPorts: string[] = [];
        for (const [portId] of edgeMap.bySource) {
          if (portId.startsWith(nodeId + '-out')) {
            outputPorts.push(portId);
          }
        }

        for (const portId of outputPorts) {
          traceOutgoingElementsOptimized(portId, edgeMap, trace, visitedNodes, model, context);
        }
      }
    }
  }
}

function traceElementsOptimized(elementId: string, edgeMap: EdgeMap, trace: Trace, model: SGraphImpl, context: RenderingContext): void {
  // Get all ports of the selected node
  const inputPorts: string[] = [];
  const outputPorts: string[] = [];

  // Efficiently find all ports for this node
  for (const [portId] of edgeMap.bySource) {
    if (portId.startsWith(elementId + '-in')) {
      inputPorts.push(portId);
    } else if (portId.startsWith(elementId + '-out')) {
      outputPorts.push(portId);
    }
  }

  for (const [portId] of edgeMap.byTarget) {
    if (portId.startsWith(elementId + '-in') && !inputPorts.includes(portId)) {
      inputPorts.push(portId);
    } else if (portId.startsWith(elementId + '-out') && !outputPorts.includes(portId)) {
      outputPorts.push(portId);
    }
  }

  const hasInputPorts = inputPorts.length > 0;
  const hasOutputPorts = outputPorts.length > 0;

  if (!hasInputPorts && hasOutputPorts) {
    // This is an input node - trace outgoing only
    const visitedNodes = new Set<string>();
    for (const portId of outputPorts) {
      traceOutgoingElementsOptimized(portId, edgeMap, trace, visitedNodes, model, context);
    }
  } else if (hasInputPorts && !hasOutputPorts) {
    // This is an output node - trace incoming only
    const visitedNodes = new Set<string>();
    for (const portId of inputPorts) {
      traceIncomingElementsOptimized(portId, edgeMap, trace, visitedNodes, model, context);
    }
  } else if (hasInputPorts && hasOutputPorts) {
    // This is an operation or tensor node with both input/output ports
    const incomingVisited = new Set<string>();
    const outgoingVisited = new Set<string>();

    // Trace incoming from input ports
    for (const portId of inputPorts) {
      traceIncomingElementsOptimized(portId, edgeMap, trace, incomingVisited, model, context);
    }

    // Trace outgoing from output ports
    for (const portId of outputPorts) {
      traceOutgoingElementsOptimized(portId, edgeMap, trace, outgoingVisited, model, context);
    }
  }
}

// Helper functions for trace checking
export function isNodeTraced(nodeId: string, trace: Trace): { incoming: boolean; outgoing: boolean } {
  const nodePortPrefix = nodeId + '-';

  // Check if the node itself is in the trace
  const incoming = trace.incomingNodes.has(nodeId) || Array.from(trace.incomingPorts).some((portId) => portId.startsWith(nodePortPrefix));

  const outgoing = trace.outgoingNodes.has(nodeId) || Array.from(trace.outgoingPorts).some((portId) => portId.startsWith(nodePortPrefix));

  return { incoming, outgoing };
}

function isEdgeTraced(edgeId: string, trace: Trace): { incoming: boolean; outgoing: boolean } {
  return {
    incoming: trace.incomingEdges.has(edgeId),
    outgoing: trace.outgoingEdges.has(edgeId),
  };
}

function passNodeId(nodeId: string, tensorMagicSet: Set<number>, opMagicSet: Set<number>) {

  const TensorNodeIdPrefix = 'tensor-';
  const OperationNodeIdPrefix = 'operation-';
  const MagicPrefix = 'magic-';
  if (nodeId.includes(TensorNodeIdPrefix)) {
    const tensorMagic = parseInt(nodeId.split(TensorNodeIdPrefix)[1]);
    tensorMagicSet.add(tensorMagic);
  }
  if (nodeId.includes(OperationNodeIdPrefix)) {
    const operationMagic = parseInt(nodeId.split(MagicPrefix)[1]);
    opMagicSet.add(operationMagic);
  }
}

@injectable()
export class AstgrGraphView implements IView {
  render(model: Readonly<SGraphImpl>, context: RenderingContext): VNode {
    window['trace'] = {
      incomingEdges: new Set<string>(),
      incomingNodes: new Set<string>(),
      incomingPorts: new Set<string>(),
      outgoingEdges: new Set<string>(),
      outgoingNodes: new Set<string>(),
      outgoingPorts: new Set<string>(),
    };

    const selectedNodes = model.children.filter((e) => isNode(e) && (e as SNodeImpl).selected).map((e) => e.id);
    const hoverNodes = model.children.filter((e) => isNode(e) && (e as SNodeImpl).hoverFeedback).map((e) => e.id);
    const edges = model.children.filter((e) => isEdge(e)) as SEdgeImpl[];
    const edgeMap = createEdgeMap(edges);


    comGraphStore.setData('inSelectedComGraphFlow',false);
    const fixedNodes = [comGraphStore.data.fixedNodeId];
    if (comGraphStore.data.inFixedComGraphFlow) {// 如果固定的计算流为true 永远失焦其他节点和连线
      fixedNodes.forEach((elementId) => traceElementsOptimized(elementId, edgeMap, window['trace'], model, context));
    }else{
      if (selectedNodes.length > 0) {
        // 选中时  显示追踪轨迹 失焦其他节点和连线
        comGraphStore.setData('inSelectedComGraphFlow',true);
        selectedNodes.forEach((elementId) => traceElementsOptimized(elementId, edgeMap, window['trace'], model, context));
      } else if(hoverNodes.length > 0 && model.children.length < 20000 && comGraphStore.data.comGraphConfig.isHoverHighlightNode){
        // 悬停时 显示追踪轨迹 失焦其他节点和连线
        hoverNodes.forEach((elementId) => traceElementsOptimized(elementId, edgeMap, window['trace'], model, context));
      }
    }

    if (fixedNodes[0] != '' && (!comGraphStore.data.traceTensors || fixedNodes[0] != comGraphStore.data.traceTensors[0]) ) {
      const tensorMagicSet = new Set<number>();
      const opMagicSet = new Set<number>();
      passNodeId(fixedNodes[0], tensorMagicSet, opMagicSet);
      for (const nodeId of window['trace'].incomingNodes) {
        passNodeId(nodeId, tensorMagicSet, opMagicSet);
      }
      for (const nodeId of window['trace'].outgoingNodes) {
        passNodeId(nodeId, tensorMagicSet, opMagicSet);
      }
      comGraphStore.setData("traceTensors", [fixedNodes[0], tensorMagicSet]);
      comGraphStore.setData("traceOperations", [fixedNodes[0], opMagicSet]);
    }

    // Check if there are any traced elements
    const hasTrace =
      window['trace'].incomingEdges.size > 0 ||
      window['trace'].outgoingEdges.size > 0 ||
      window['trace'].incomingNodes.size > 0 ||
      window['trace'].outgoingNodes.size > 0 ||
      window['trace'].incomingPorts.size > 0 ||
      window['trace'].outgoingPorts.size > 0;

    const transform = `scale(${model.zoom}) translate(${-model.scroll.x},${-model.scroll.y})`;
    const trace = window['trace'];
    return (
      <svg class-sprotty-graph={true} class-has-trace={hasTrace && comGraphStore.data.comGraphConfig.isHoverHighlightNode} class-in-selected-trace={comGraphStore.data.inSelectedComGraphFlow} >
        <g transform={transform}>{context.renderChildren(model, { trace })}</g>
      </svg>
    );
  }
}

@injectable()
export class AstgrLabelView extends SLabelView {
  override render(label: Readonly<SLabelImpl>, context: RenderingContext): VNode | undefined {
    if ((!this.isVisible(label, context)) && (!comGraphStore.data.svgExportMode)) {
      return undefined;
    }

    // Calculate vertical position based on label index within parent
    const parent = label.parent;
    if (parent) {
      const labelSiblings = parent.children.filter((child) => child.type === 'label');
      const labelIndex = labelSiblings.indexOf(label);

      // Position labels vertically with very minimal spacing
      const lineHeight = 6; // Much more compact line height
      const yOffset = labelIndex * lineHeight;

      // Determine font size and text alignment based on CSS class
      let fontSize = '6px'; // Much smaller default font
      let fontWeight = 'normal';
      let textAnchor = 'middle'; // Default to center
      const xPosition = label.position.x;

      const isMainLabel = label.cssClasses && label.cssClasses.some((cls) => cls.includes('main-label'));
      const isMetaLabel = label.cssClasses && label.cssClasses.some((cls) => cls.includes('meta-label'));

      if (isMainLabel) {
        fontSize = '7px'; // Much smaller main label font size
        fontWeight = 'bold';
        textAnchor = 'middle'; // Center main labels
      } else if (isMetaLabel) {
        fontSize = '5px'; // Extremely small metadata font size
        fontWeight = 'normal';
        textAnchor = 'middle'; // Center metadata as well for compactness
        // Keep metadata centered for now to avoid layout issues
      }

      const vnode = (
        <text
          class-sprotty-label={true}
          class-main-label={isMainLabel}
          class-meta-label={isMetaLabel}
          x={xPosition}
          y={label.position.y + yOffset}
          style={{
            fontSize,
            fontWeight,
            textAnchor,
            dominantBaseline: 'middle',
          }}
        >
          {label.text}
        </text>
      );

      setAttr(vnode, 'data-svg-metadata', `{"type":"label","id":"${label.id}"}`);
      return vnode;
    }

    // Fallback to default rendering
    return super.render(label, context);
  }
}

/**
 * 选中视觉（边框/文字/角标）的统一判定。
 * 只有高亮色节点（fourColFocusNodeIds，fill 取 lightColor）套用选中视觉；
 * 常规色节点（fourColActiveNodeIds / fourColMatchedNodeIds，fill 取 baseColor）与置灰节点
 * 只改底色，边框/文字/角标保持常规样式。
 * 联动集合生效时选中视觉完全由 store 决定：node.selected 要等命令队列末尾的 SelectCommand
 * 才翻转（被居中视口动画阻塞约 250ms+），否则被换下的旧节点会残留选中视觉。
 * 集合为空（无联动）时按 node.selected，保持手动选中的原有行为。
 */
function isNodeSelectedVisual(node: any): boolean {
  const { fourColActiveNodeIds, fourColMatchedNodeIds, fourColFocusNodeIds, fourColDimNodeIds } = comGraphStore.data;
  const inFourColVisual = !!fourColActiveNodeIds?.length || !!fourColMatchedNodeIds?.length ||
    !!fourColFocusNodeIds?.length || !!fourColDimNodeIds?.length;
  if (inFourColVisual) {
    return !!fourColFocusNodeIds?.includes(node.id);
  }
  return !!node.selected;
}

function getMainLabelTitleColor(node: any): string {
  if (node.isTokenNode) {
    return 'var(--devui-primary-text)';
  }
  let titleTxtFillColor = 'var(--devui-primary-text)';
  const isNonInOut = (node.role !== 'input') && (node.role !== 'output');
  if (isNonInOut || node.isError || node.isEmptyNode) {
    if (node.isEmptyNode) {
      titleTxtFillColor = 'var(--devui-primary-text-empty)';
    }
    const isSelected =
      isNodeSelectedVisual(node) ||
      (comGraphStore.data.selectedNodeSemanticLabel && comGraphStore.data.selectedNodeSemanticLabel === node.semanticLabel);
    if (isSelected) {
      titleTxtFillColor = 'var(--devui-node-selected-text)';
    }
  }
  return titleTxtFillColor;
}

function renderMainLabel(label: Readonly<SLabelImpl & MetadataLabel>, subgraphId: string, subType: string): VNode {
  const isParentNode = label.id.startsWith('parent');
  const node = label.parent.parent;
  const isRunningNode = node.id === comGraphStore.data.runningNodeId;
  const titleTxtFillColor = getMainLabelTitleColor(node);
  const canViewNodeDetail = !node.isTokenNode && comGraphStore.data.comGraphConfig.canViewNodeDetail;

  const titleText = (
    <text
      class-sprotty-label={true}
      class-can-view-node-detail={canViewNodeDetail}
      class-parent-node={isParentNode}
      fill={isRunningNode ? 'var(--devui-running-node-title-text)' : titleTxtFillColor}>
      {label.text}
    </text>
  );

  const idText = subgraphId && label.text.startsWith('CALL') ? (
    <text
      class-sprotty-label={true}
      class-can-view-node-detail={canViewNodeDetail}
      class-parent-node={isParentNode}
      dy="2em"
      fill={isRunningNode ? 'devui-running-node-value-text' : titleTxtFillColor}>
      {subgraphId}
    </text>
  ) : null;

  const vnode = (
    <g>
      {titleText}
      {idText}
    </g>
  );
  if (subType) {
    setAttr(titleText, 'class', 'tensor-title-label');
    idText && setAttr(idText, 'class', 'tensor-subgraphId-label');
  }
  return vnode;
}

function renderMetaLabel(label: Readonly<SLabelImpl & MetadataLabel>, subType: string): VNode {
  const node = label.parent.parent.parent;
  let keyFillColor = 'var(--devui-text)';
  let keyFillOpacity = '0.6';
  let valueFillColor = 'var(--devui-primary-text)';
  const isRunningNode = node.id === comGraphStore.data.runningNodeId;

  const isOpSelected = (isNodeSelectedVisual(node) || (comGraphStore.data.selectedNodeSemanticLabel && comGraphStore.data.selectedNodeSemanticLabel === node.semanticLabel)) && node.role === 'operation';
  const isInOutErrorSelected = (node.role === 'input' || node.role === 'output') && node.isError && node.selected;
  if (isOpSelected || isInOutErrorSelected) {
    keyFillColor = 'var(--devui-op-node-selected-label-text)';
    keyFillOpacity = '1';
    valueFillColor = 'var(--devui-op-node-selected-value-text)';
  }

  const split = label.text.split(':');
  const originTextSplit = label.originText?.split(':');
  const renderSecondStr = split[1].trim();
  const originTextSecondStr = originTextSplit[1].trim();

  const keyText = (
    <text class-sprotty-label={true} fill={isRunningNode ? 'var(--devui-running-node-key-text)' : keyFillColor} fill-opacity={keyFillOpacity} x={20}>
      {split[0] + ':'}
    </text>
  );

  let valueText: any;
  if (renderSecondStr !== originTextSecondStr) {
    valueText = (
      <g>
        <title>{originTextSecondStr}</title>
        <text class-sprotty-label={true} class-tensor-value-label={subType} fill={isRunningNode ? 'var(--devui-running-node-value-text)' : valueFillColor} x={80}>
          {renderSecondStr}
        </text>
      </g>
    );
  } else {
    valueText = (
      <text class-sprotty-label={true} class-tensor-value-label={subType} fill={isRunningNode ? 'var(--devui-running-node-value-text)' : valueFillColor} x={80}>
        {renderSecondStr}
      </text>
    );
  }

  const vnode = (
    <g>
      {keyText} {valueText}
    </g>
  );
  if (subType) {
    setAttr(keyText, 'class', 'tensor-key-label');
  }
  return vnode;
}

@injectable()
export class AstgrNodeLabelView extends ShapeView {
  render(label: Readonly<SLabelImpl & MetadataLabel>, context: RenderingContext): VNode | undefined {
    const defaultZoomLevel = 0.3;
    if ((!this.isVisible(label, context) && (!comGraphStore.data.svgExportMode)) || !showDetail(label.root as ViewportRootElementImpl, label.minZoomLevel ?? defaultZoomLevel)) {
      return undefined;
    }
    const subType = getSubType(label);
    let subgraphId = '';
    if (!(label.slotId && Array.isArray(label.slotId))) {
      subgraphId += 'Subgraph ID: ' + label.subgraphId;
    }

    if (label.cssClasses[0].includes('-main-label')) {
      return renderMainLabel(label, subgraphId, subType);
    }
    if (label.cssClasses[0].includes('-meta-label')) {
      return renderMetaLabel(label, subType);
    }
    return undefined;
  }
}

export class emptyLabelView extends ShapeView {
  render(label: Readonly<SLabelImpl & MetadataLabel>, context: RenderingContext): VNode | undefined {
    return undefined;
  }
}

function showDetail(vp: ViewportRootElementImpl, zoomLevel: number): boolean {
  return vp.zoom >= zoomLevel;
}

function getBadgeDom(node) {
  let radius = 8;
  /* 右上角角标文字的宽度 */
  const badgeTextWidth = getTextWidth(node.magic, 10);
  /* 右上角角标左右padding和 */
  const badgePadding = 8;
  /* 右上角角标区域的宽高 */
  const badgeWidth = badgeTextWidth + badgePadding;
  const badgeHeight = 20;
  const isRunningNode = node.id === comGraphStore.data.runningNodeId;
  let magicIdBgFillColor =  'var(--devui-node-badge-bg)';
  let magicIdTextFillColor = 'var(--devui-node-badge-text)';
  let badgeX = 5;
  let badgeY = 13;
  let badgePaddingTop = 0;
  let badgePaddingRight = 0;
  if (isNodeSelectedVisual(node)) {
    if (((node.role !== 'input') && (node.role !== 'output')) || node.isEmptyNode) {
      badgePaddingTop = 0.5;
      badgePaddingRight = 0.5;
      radius = 8;
      badgeX = 4.5;
      badgeY = 14.5;
      magicIdBgFillColor = 'var(--devui-op-node-badge-focus-bg)';
      magicIdTextFillColor = 'var(--devui-op-node-badge-focus-text)';
    } else {
      if (node.isError) {
        magicIdBgFillColor = 'var(--devui-op-node-badge-focus-bg)';
        magicIdTextFillColor = 'var(--devui-op-node-badge-focus-text)';
      }
      badgePaddingTop = 1;
      badgePaddingRight = 1;
      radius = 4;
      badgeX = 4;
      badgeY = 14;
    }
  }

  const inputRightPosY = (node.role === 'input' || node.isMiddle) ? 5 : 0;
  return (
  <g transform={`translate(${node.size.width - badgeWidth}, ${inputRightPosY})`}>
    <path
      d={`M -${badgePaddingRight} ${badgePaddingTop} L -${badgePaddingRight} ${
        badgeHeight + badgePaddingTop - radius
      } Q -${badgePaddingRight} ${badgeHeight + badgePaddingTop} ${radius - badgePaddingRight} ${badgeHeight + badgePaddingTop} L ${
        badgeWidth - badgePaddingRight
      } ${badgeHeight + badgePaddingTop} L ${badgeWidth - badgePaddingRight} ${radius + badgePaddingTop} Q ${
        badgeWidth - badgePaddingRight
      } ${badgePaddingTop} ${
        badgeWidth - badgePaddingRight - radius
      } ${badgePaddingTop} L -${badgePaddingRight} ${badgePaddingTop} Z`}
      class-magicId-background-label={true}
      fill={isRunningNode ? 'var(--devui-running-node-badge-bg)' : magicIdBgFillColor}
    ></path>
    <text
      x={badgeX}
      y={badgeY}
      font-size="10px"
      line-height="12px"
      font-weight="400"
      fill={isRunningNode ? 'var(--devui-running-node-badge-text)' : magicIdTextFillColor}
    >
      {node.magic}
    </text>
  </g>)
}

/**
 * 四联动节点级视觉：focus → 高亮色，dim → 常规色底 + 置灰。
 * 比 selectedNodeSemanticLabel 的 label 粒度更细（可区分同一 label 组内的 B 与 b）。
 * 两个数组都为空时返回 null，保证其它视图/模式行为完全不变。
 */
function getFourColNodeStyle(node: any): { fill?: string; filter?: string } | null {
  const { fourColFocusNodeIds, fourColDimNodeIds } = comGraphStore.data;
  if (!fourColDimNodeIds?.length && !fourColFocusNodeIds?.length) {
    return null;
  }
  if (fourColDimNodeIds?.includes(node.id)) {
    return { fill: node.baseColor, filter: 'grayscale(1)' };
  }
  if (fourColFocusNodeIds?.includes(node.id)) {
    return { fill: node.lightColor, filter: '' };
  }
  return null;
}

/**
 * 四联动常规色节点集合：active / matched 中的节点统一取常规色 baseColor。
 * 高亮由 fourColFocusNodeIds 负责（lightColor），置灰节点不参与，避免与 CCE 链路的 dim 视觉冲突。
 */
function getFourColOpHighlightFill(node: any): { fill: string; filter: string } | null {
  const { fourColActiveNodeIds, fourColMatchedNodeIds, fourColDimNodeIds } = comGraphStore.data;
  if (fourColDimNodeIds?.includes(node.id)) {
    return null;
  }
  const isNormal = !!fourColActiveNodeIds?.includes(node.id) || !!fourColMatchedNodeIds?.includes(node.id);
  if (!isNormal) {
    return null;
  }
  const normalFill = node.baseColor ?? node.lightColor;
  return normalFill ? { fill: normalFill, filter: '' } : null;
}

function getOpBackgroundStyle(node: any, incoming: boolean, outgoing: boolean, errClass: string) {
  let backgroundFillColor = node.baseColor;
  let backgroundFilter = '';
  if (comGraphStore.data.inSelectedComGraphFlow || comGraphStore.data.inFixedComGraphFlow) {
    if (node.selected) {
      backgroundFillColor = node.isEmptyNode === true ? 'var(--devui-primary-text-empty)' : node.lightColor;
    }
    if (!incoming && !outgoing && !errClass && !node.isEmptyNode) {
      backgroundFilter = 'grayscale(1)';
    }
  }
  if (comGraphStore.data.selectedNodeSemanticLabel) {
    if (comGraphStore.data.selectedNodeSemanticLabel === node.semanticLabel) {
      backgroundFillColor = node.lightColor;
    } else {
      backgroundFilter = 'grayscale(1)';
    }
  }
  const fourCol = getFourColNodeStyle(node);
  if (fourCol) {
    if (fourCol.fill !== undefined) {
      backgroundFillColor = fourCol.fill;
    }
    if (fourCol.filter !== undefined) {
      backgroundFilter = fourCol.filter;
    }
  }
  if (node.isTokenNode) {
    backgroundFillColor = node.baseColor;
  }
  const fourColOp = getFourColOpHighlightFill(node);
  if (fourColOp) {
    backgroundFillColor = fourColOp.fill;
    backgroundFilter = fourColOp.filter;
  }
  return { backgroundFillColor, backgroundFilter };
}

function getOpSign(node: any, rectWidth: number, rectHeight: number): VNode | undefined {
  if (!node.calleehash) {
    return undefined;
  }
  const svgName = (window as any).isAscDark ? 'op-node-sign' : 'op-node-sign-light';
  return <image href={`${(window as any).staticPath}/static-assets/${svgName}.svg`} x={rectWidth - 48} y={rectHeight - 48} width="48" height="48" />;
}

interface OpTraceState {
  incoming: boolean;
  outgoing: boolean;
  isTraced: boolean;
  shouldDim: boolean;
}

function getOpTraceState(nodeId: string, args: IViewArgs | undefined, nodeSelected: boolean): OpTraceState | null {
  const trace = (args as AstgrViewArgs)?.trace ?? {
    incomingEdges: new Set<string>(),
    incomingNodes: new Set<string>(),
    incomingPorts: new Set<string>(),
    outgoingEdges: new Set<string>(),
    outgoingNodes: new Set<string>(),
    outgoingPorts: new Set<string>(),
  };
  const traceResult = isNodeTraced(nodeId, trace);
  const incoming = traceResult.incoming;
  const outgoing = traceResult.outgoing;
  const isTraced = incoming || outgoing;
  if (comGraphStore.data.unVisibleOtherNodes && comGraphStore.data.inFixedComGraphFlow && !isTraced) {
    return null;
  }
  const shouldDim = !isTraced && !nodeSelected;
  return { incoming, outgoing, isTraced, shouldDim };
}

function getAccuracyErrorBorder(
  node: Readonly<SShapeElementImpl & Hoverable & Selectable>,
  rectWidth: number,
  rectHeight: number,
): VNode | null {
  const failOpMagicList = comGraphStore.data.failOpMagicList ?? [];
  const opTagError = failOpMagicList.includes(Number(node.magic)) && node.role === 'operation';
  if (!opTagError) {
    return null;
  }
  const accuracyErrorBorderOuterColor = node.selected ? 'rgba(31,85,181,0.3)' : 'rgba(231,67,74,0.3)';
  const accuracyErrorBorderInnerColor = node.selected ? 'rgba(31,85,181,1)' : 'rgba(231,67,74,1)';
  const accuracyErrorBorderOuterSW = 2;
  const accuracyErrorBorderInnerSW = 4;
  const accuracyErrorBorderInnerRx = 8;
  const accuracyErrorBorderOuterRx = accuracyErrorBorderInnerRx + accuracyErrorBorderInnerSW / 2 + accuracyErrorBorderOuterSW / 2;
  const accuracyErrorBorderOuterOffset = accuracyErrorBorderInnerSW + accuracyErrorBorderOuterSW;
  const linkSvgPath = window.staticPath + '/static-assets/accurancy-abnormal.svg';
  const accuracyErrorIconSize = 16;
  const isFirstErrorNode = Number(node.magic) === failOpMagicList[0];
  const currentLanguage = (window as any).ascLang;
  const firstErrorText = currentLanguage === 'zh' ? '首错节点' : 'First Error Node';
  const firstErrorFontSize = 12;
  const firstErrorTextWidth = getTextWidth(firstErrorText, firstErrorFontSize);
  const bubbleIconPadding = 2;
  const bubbleTextGap = 4;
  const bubbleWidth = isFirstErrorNode
    ? accuracyErrorIconSize + bubbleIconPadding * 2 + bubbleTextGap + firstErrorTextWidth
    : accuracyErrorIconSize + bubbleIconPadding * 2;
  const bubbleHeight = accuracyErrorIconSize + bubbleIconPadding * 2;
  const bubbleX = rectWidth + accuracyErrorBorderOuterOffset / 2 + 4;
  const bubbleY = -accuracyErrorIconSize / 2 - bubbleIconPadding;
  return (
    <g>
      <rect
        width={rectWidth + accuracyErrorBorderOuterOffset}
        height={rectHeight + accuracyErrorBorderOuterOffset}
        rx={accuracyErrorBorderOuterRx}
        fill="transparent"
        style={{
          transform: `translate(-${accuracyErrorBorderOuterOffset / 2}px, -${accuracyErrorBorderOuterOffset / 2}px)`,
          stroke: accuracyErrorBorderOuterColor,
          strokeWidth: String(accuracyErrorBorderOuterSW),
        }}
      ></rect>
      <rect
        width={rectWidth}
        height={rectHeight}
        rx={accuracyErrorBorderInnerRx}
        fill="transparent"
        style={{
          stroke: accuracyErrorBorderInnerColor,
          strokeWidth: String(accuracyErrorBorderInnerSW),
        }}
      ></rect>
      <g class-accuracy-error-icon={true}>
        <rect
          x={bubbleX}
          y={bubbleY}
          width={bubbleWidth}
          height={bubbleHeight}
          rx="4"
          fill="rgba(255,200,0,0.3)"
        ></rect>
        <image
          href={linkSvgPath}
          x={bubbleX + bubbleIconPadding}
          y={-accuracyErrorIconSize / 2}
          width={accuracyErrorIconSize}
          height={accuracyErrorIconSize}
          style-cursor="pointer"
          style-pointer-events="all"
        ></image>
        {isFirstErrorNode && (
          <text
            x={bubbleX + bubbleIconPadding + accuracyErrorIconSize + bubbleTextGap}
            y={-accuracyErrorIconSize / 2 + accuracyErrorIconSize / 2}
            font-size={firstErrorFontSize}
            fill="rgba(231,67,74,1)"
            text-anchor="start"
            dominant-baseline="central"
            style-pointer-events="none"
          >{firstErrorText}</text>
        )}
        <g class-accuracy-error-tooltip={true}>
          <rect
            x={bubbleX - 6}
            y={bubbleY - 26}
            width={bubbleWidth + 12}
            height={20}
            rx="4"
            fill="rgba(128,128,128,0.8)"
          ></rect>
          <text
            x={bubbleX + bubbleWidth / 2}
            y={bubbleY - 16}
            font-size="12"
            fill="#fff"
            text-anchor="middle"
            dominant-baseline="central"
            style-pointer-events="none"
          >Fail</text>
        </g>
      </g>
    </g>
  );
}

function getRunningNodeRects(node: any, rectWidth: number, rectHeight: number): { rectNode: VNode | null; rectBgNode: VNode | null; isRunningNode: boolean } {
  const isRunningNode = node.id === comGraphStore.data.runningNodeId;
  if (!isRunningNode) {
    return { rectNode: null, rectBgNode: null, isRunningNode: false };
  }
  const runningNodeRectOffset = 16;
  const rectNode = (
    <rect
      width={rectWidth + runningNodeRectOffset}
      height={rectHeight + runningNodeRectOffset}
      rx="10px"
      stroke-width="3"
      fill='transparent'
      style={{ transform: `translate(-${runningNodeRectOffset / 2}px, -${runningNodeRectOffset / 2}px)` }}
      class-running-node={true}
    ></rect>
  );
  const rectBgNode = <rect width={rectWidth} height={rectHeight} rx="8px" fill="var(--devui-base-invert-color)"></rect>;
  return { rectNode, rectBgNode, isRunningNode };
}

@injectable()
export class AstgrOpView extends RectangularNodeView {
  override render(
    node: Readonly<SShapeElementImpl & Hoverable & Selectable>,
    context: RenderingContext,
    args?: IViewArgs,
  ): VNode | undefined {
    if (!this.isVisible(node, context) && (!comGraphStore.data.svgExportMode)) {
      return undefined;
    }

    const isMiniType = node.root.zoom < 0.04;
    const errClass = node.isError === true ? 'error-node' : '';

    const traceState = getOpTraceState(node.id, args, node.selected);
    if (!traceState) {
      return undefined;
    }
    const { incoming, outgoing, shouldDim } = traceState;

    const astgrNode = node as unknown as AstgrNode;
    const isCallOperation = astgrNode.opcode === 'CALL';

    if (isCallOperation) {
      console.log('CALL operation detected:', {
        id: node.id,
        opcode: astgrNode.opcode,
        calleehash: astgrNode.calleehash,
      });
    }

    const handleDoubleClick = () => {
      if (isCallOperation && astgrNode.calleehash && window.vsCodeApi) {
        window.vsCodeApi.postMessage({
          type: 'openSubgraph',
          calleehash: astgrNode.calleehash,
        });
      }
    };

    const badgeDom = isMiniType ? null : getBadgeDom(node);
    const rectWidth = Math.max(node.size.width, 0);
    const rectHeight = Math.min(node.size.height, 150);

    const accuracyErrorBorderNode = getAccuracyErrorBorder(node, rectWidth, rectHeight);
    const opTagError = accuracyErrorBorderNode !== null;
    const { rectNode, rectBgNode, isRunningNode } = getRunningNodeRects(node, rectWidth, rectHeight);

    const { backgroundFillColor, backgroundFilter } = getOpBackgroundStyle(node, incoming, outgoing, errClass);
    const opSign = getOpSign(node, rectWidth, rectHeight);

    return (
      <g
        class-op-incoming={incoming}
        class-op-outgoing={outgoing}
        class-op-not-traced={shouldDim}
        class-mouseover={node.hoverFeedback}
        class-call-operation={isCallOperation}
        class-op-diff-normal={node.compareType === 'normal'}
        style={isCallOperation ? { cursor: 'pointer' } : undefined}
        on-dblclick={isCallOperation ? handleDoubleClick : undefined}
      >
        {accuracyErrorBorderNode}
        {rectNode}
        {rectBgNode}
        <rect
          class-op={true}
          class-sprotty-node={true}
          class-selected={isNodeSelectedVisual(node) && !opTagError}
          class-call-operation={isCallOperation}
          width={rectWidth}
          height={rectHeight}
          fill={isRunningNode ? 'var(--devui-running-node-bg)' : backgroundFillColor}
          filter={backgroundFilter}
          class-op-diff-add={node.compareType === 'add'}
          class-op-diff-delete={node.compareType === 'delete'}
          class-op-diff-change={node.compareType === 'change'}
        ></rect>
        {!isMiniType && opSign}
        {!isMiniType && context.renderChildren(node, args)}
        {!isMiniType && !node.isTokenNode && badgeDom}
      </g>
    );
  }
}

@injectable()
export class AstgrOpMinimapView extends RectangularNodeView {
  override render(
    node: Readonly<SShapeElementImpl & Hoverable & Selectable>,
    context: RenderingContext,
    args?: IViewArgs
  ): VNode | undefined {
     const backgroundFillColor = node.baseColor;
     const trace = (args as AstgrViewArgs)?.trace ?? {
      incomingEdges: new Set<string>(),
      incomingNodes: new Set<string>(),
      incomingPorts: new Set<string>(),
      outgoingEdges: new Set<string>(),
      outgoingNodes: new Set<string>(),
      outgoingPorts: new Set<string>(),
    };

    const traceResult = isNodeTraced(node.id, trace);
    const isTraced = traceResult.incoming || traceResult.outgoing;
    if (comGraphStore.data.unVisibleOtherNodes && comGraphStore.data.inFixedComGraphFlow && !isTraced) {
      return undefined;
    }
    return (
      <g>
        <rect
          class-op={true}
          class-sprotty-node={true}
          width={Math.max(node.size.width, 0)}
          height={Math.max(node.size.height, 0)}
          fill={backgroundFillColor}
        ></rect>
      </g>
    );
  }
}

const handleLockToggle = () => {
  (window as any).ascEventBus.emit('lockToggleChange', true);
}

function calculateSelectedNodeBounds(node: any): boolean {
  const nodeMap = node.parent?.index?.id2element;
  if (!nodeMap) {
    return false;
  }
  let startX = Infinity;
  let startY = Infinity;
  let endX = -Infinity;
  let endY = -Infinity;

  for (let i = 0; i < node.selectedNodes.length; i++) {
    const tmpNodes = nodeMap.get(node.selectedNodes[i]);
    if (!tmpNodes) {
      continue;
    }
    // 布局未完成/节点尺寸为 0 时延后绘制，避免生成空渐变路径
    if (!Number.isFinite(tmpNodes.position?.x) || !Number.isFinite(tmpNodes.position?.y) ||
      !Number.isFinite(tmpNodes.size?.width) || !Number.isFinite(tmpNodes.size?.height) ||
      tmpNodes.size.width <= 0 || tmpNodes.size.height <= 0) {
      return false;
    }
    if (tmpNodes.position.x < startX) {
      startX = tmpNodes.position.x;
    }
    if (tmpNodes.position.x + tmpNodes.size.width > endX) {
      endX = tmpNodes.position.x + tmpNodes.size.width;
    }
    if (tmpNodes.position.y < startY) {
      startY = tmpNodes.position.y;
    }
    if (tmpNodes.position.y + tmpNodes.size.height > endY) {
      endY = tmpNodes.position.y + tmpNodes.size.height;
    }
  }
  const width = endX - startX + 80;
  const height = endY - startY + 80;
  if (![startX, startY, width, height].every(Number.isFinite) || width <= 0 || height <= 0) {
    return false;
  }
  node.position.x = startX - 40;
  node.position.y = startY - 40;
  node.customSize = { width, height };
  // 几何就绪后才结束计算，未布局的目标在后续绘制帧继续重试
  node.needCalPostion = false;
  return true;
}

function getRectStrokeColor(): string {
  const isDark = (window as any).isAscDark;
  if (comGraphStore.data.isNodeRectLock) {
    return isDark ? 'rgba(49,122,247,1)' : '#0A59F7';
  }
  if (comGraphStore.data.stableRect) {
    return isDark ? 'rgba(255,255,255,0.6)' : 'rgba(0,0,0,0.08)';
  }
  return isDark ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.08)';
}

function getLockSvgName(): string {
  const isDark = (window as any).isAscDark;
  if (comGraphStore.data.isNodeRectLock) {
    return isDark ? 'lock-private' : 'lock-private-light';
  }
  return isDark ? 'lock-open' : 'lock-open-light';
}

@injectable()
export class AstgrRectView extends RectangularNodeView {
  override render(
    node: any,
    context: RenderingContext,
    args?: IViewArgs
  ): VNode | undefined {
    if (!node.selectedNodes?.length) {
      return undefined;
    }
    if (node.needCalPostion || !Number.isFinite(node.customSize?.width) || !Number.isFinite(node.customSize?.height) ||
      node.customSize.width <= 0 || node.customSize.height <= 0) {
      node.needCalPostion = true;
      if (!calculateSelectedNodeBounds(node)) {
        return undefined;
      }
    }
    const zoom = node.root.zoom;
    const strokeWidth = comGraphStore.data.isNodeRectLock
      ? (zoom >= 1 ? 1.5 : 1 / zoom)
      : (zoom >= 1 ? 1 : 1 / zoom);
    // 图标随 zoom 反向缩放，保证屏幕上的锁定按钮尺寸恒定（zoom 未就绪时按 1 处理）
    const safeZoom = zoom > 0 ? zoom : 1;
    const imgSize = 12 / safeZoom;

    const nodeRectLockColor = comGraphStore.data.isNodeRectLock ? 'rgba(49,122,247,1)' : 'var(--devui-tooltip-bg)';
    const strokeColor = getRectStrokeColor();
    const lockOpenSvgName = getLockSvgName();

    const location = (Number.isFinite(node.location) ? ((node.location % 200) + 200) % 200 : 0) / 2;
    // 端点限制在周长百分比内，避免动画绕回时 getRectPath 取不到点
    const endLocation = Math.min(location + 10, 100);
    const {path, v} = getRectPath(node.customSize.width, node.customSize.height, location, endLocation);
    if (v.length !== 2 || !v.every((point) => point.every(Number.isFinite))) {
      return undefined;
    }
    return (
      <g>
        <defs>
          <linearGradient id="rainbow" gradientUnits="userSpaceOnUse" x1={v[0][0]} y1={v[0][1]} x2={v[1][0]} y2={v[1][1]}>
            <stop offset="0%"  stop-color="rgba(164, 179, 251, 0.2)"/>
            <stop offset="50%" stop-color="rgba(164, 179, 251, 0.9)"/>
            <stop offset="100%" stop-color="rgba(164, 179, 251, 0.2)"/>
          </linearGradient>
        </defs>
        {/* 框选背景不拦截节点点击，只有左上角锁图标可交互 */}
        <rect
          class-sprotty-node={true}
          width={node.customSize.width}
          height={node.customSize.height}
          fill="rgba(144,184,249,0.1)"
          stroke={strokeColor}
          stroke-width={strokeWidth}
          pointer-events="none"
        ></rect>
        <path
          d={path}
          stroke-width={strokeWidth}
          stroke="url(#rainbow)"
          fill="transparent"
          pointer-events="none"
        ></path>
        {/* 未上锁时联动框不显示左上角图标，仅上锁态保留蓝色锁图标（可点击解锁） */}
        {comGraphStore.data.isNodeRectLock && (
          <g id='show_node_rect_lock' on-click={handleLockToggle}>
            <rect width={imgSize * 2} height={imgSize * 2} x="3" y="3" rx={imgSize / 3} ry={imgSize / 3} fill={nodeRectLockColor}></rect>
            <image href={`${(window as any).staticPath}/static-assets/${lockOpenSvgName}.svg`} x={3 + imgSize / 2}  y={3 + imgSize / 2} width={imgSize} height={imgSize} />
          </g>
        )}
      </g>
    );
  }
}

function getTensorBackgroundStyle(node: any, incoming: boolean, outgoing: boolean, errClass: string) {
  let titleBackgroundFillColor = node.baseColor;
  let inoutBackgroundFillColor = 'var(--devui-node-bg)';
  let backgroundFilter = '';
  if (comGraphStore.data.inSelectedComGraphFlow || comGraphStore.data.inFixedComGraphFlow) {
    if (node.selected) {
      titleBackgroundFillColor = node.lightColor;
      inoutBackgroundFillColor = 'var(--devui-node-selected-bg)';
    }
    if (!incoming && !outgoing && !errClass) {
      backgroundFilter = 'grayscale(1)';
    }
  }
  if (comGraphStore.data.selectedNodeSemanticLabel) {
    if (comGraphStore.data.selectedNodeSemanticLabel === node.semanticLabel) {
      titleBackgroundFillColor = node.lightColor;
      inoutBackgroundFillColor = 'var(--devui-node-selected-bg)';
    } else {
      backgroundFilter = 'grayscale(1)';
    }
  }
  const fourCol = getFourColNodeStyle(node);
  if (fourCol) {
    if (fourCol.fill !== undefined) {
      titleBackgroundFillColor = fourCol.fill;
    }
    if (fourCol.filter !== undefined) {
      backgroundFilter = fourCol.filter;
    }
  }
  const fourColOp = getFourColOpHighlightFill(node);
  if (fourColOp) {
    titleBackgroundFillColor = fourColOp.fill;
    backgroundFilter = fourColOp.filter;
  }
  return { titleBackgroundFillColor, inoutBackgroundFillColor, backgroundFilter };
}

function getTensorSelectedPadding(node: any) {
  let radius = 8;
  let blueBgRectPaddingLeft = 0;
  let blueBgRectPaddingTop = 0;
  let correctHeight = 9;
  let selectedWaveMargin = 0;
  if (node.selected) {
    if ((node.role !== 'input') && (node.role !== 'output')) {
      blueBgRectPaddingLeft = 0.5;
      blueBgRectPaddingTop = 0.5;
    } else {
      radius = 4;
      correctHeight = 10;
      selectedWaveMargin = 0.6;
    }
  }
  return { radius, blueBgRectPaddingLeft, blueBgRectPaddingTop, correctHeight, selectedWaveMargin };
}

function buildRunningPathNode(runningNodeWidth: number, runningNodeHeight: number, correctHeight: number, radius: number, waveOffset1: number, isInput: boolean): VNode | null {
  const yOffset = isInput ? 0 : waveOffset1;
  return (
    <path
      d={`M 0 ${runningNodeHeight + correctHeight - yOffset}
      L 0 ${radius}
      Q 0 0 ${radius} 0
      L ${runningNodeWidth - radius} 0
      Q ${runningNodeWidth} 0 ${runningNodeWidth} ${radius}
      L ${runningNodeWidth} ${runningNodeHeight + correctHeight - yOffset}
      Q ${(runningNodeWidth / 4) * 3} ${runningNodeHeight + correctHeight - yOffset - waveOffset1 * 3}
        ${runningNodeWidth / 2} ${runningNodeHeight + correctHeight - yOffset}
      T 0 ${runningNodeHeight + correctHeight - yOffset}
      Z`}
      stroke-width="3"
      fill='transparent'
      class-running-node={true}
      style={{ transform: 'translate(-6px, -6px)' }}
    ></path>
  );
}

function buildTensorInputRectNode(node: any, width: number, height: number, radius: number, correctHeight: number, waveOffset1: number, waveOffset2: number, isInput: boolean, isRunningNode: boolean, inoutBackgroundFillColor: string, errorColor: string, backgroundFilter: string): VNode {
  let pathNode: VNode | null = null;
  if (isRunningNode) {
    pathNode = buildRunningPathNode(width + 12, height + 12, correctHeight, radius, waveOffset1, true);
  }
  return (
    <g>
      {pathNode}
      <path
        d={`M 0 ${height + correctHeight} L 0 ${radius} Q 0 0 ${radius} 0 L ${
          width - radius
        } 0 Q ${width} 0 ${width} ${radius} L ${width} ${height + correctHeight} Q ${(width / 4) * 3} ${height + correctHeight - waveOffset1 * 3} ${
          width / 2
        } ${height + correctHeight} T 0 ${height + correctHeight} Z`}
        fill={node.isError ? errorColor : inoutBackgroundFillColor}
        class-tensor-inout-background-label={true}
        filter={backgroundFilter}
        class-tensor-in-wave-label1={isInput}
        class-tensor-diff-add={node.compareType === 'add'}
        class-tensor-diff-delete={node.compareType === 'delete'}
        class-tensor-diff-change={node.compareType === 'change'}
      ></path>
      <path
        d={`M 0 ${height + correctHeight + waveOffset2}
        L 0 ${radius + waveOffset2}
        Q 0 ${waveOffset2} ${radius} ${waveOffset2}
        L ${width - radius} ${waveOffset2}
        Q ${width} ${waveOffset2} ${width} ${radius + waveOffset2}
        L ${width} ${height + correctHeight}
        Q ${(width / 4) * 3} ${height + correctHeight - waveOffset1 * 3}
          ${width / 2} ${height + correctHeight}
        T 0 ${height + correctHeight} Z`}
        filter={backgroundFilter}
        fill={node.isError ? errorColor : inoutBackgroundFillColor}
      ></path>
    </g>
  );
}

function buildTensorOutputRectNode(node: any, width: number, height: number, radius: number, correctHeight: number, waveOffset1: number, waveOffset2: number, downOffset: number, selectedWaveMargin: number, isOutput: boolean, isRunningNode: boolean, inoutBackgroundFillColor: string, errorColor: string, backgroundFilter: string): VNode {
  const nodeFillColor = node.isError ? errorColor : inoutBackgroundFillColor;
  let pathNode: VNode | null = null;
  if (isRunningNode) {
    pathNode = buildRunningPathNode(width + 12, height + 12, correctHeight, radius, waveOffset1, false);
  }
  return (
    <g>
      {pathNode}
      <path
        d={`M 0 ${height + correctHeight - waveOffset1}
        L 0 ${radius}
        Q 0 0 ${radius} 0
        L ${width - radius} 0
        Q ${width} 0 ${width} ${radius}
        L ${width} ${height + correctHeight - waveOffset1}
        Q ${(width / 4) * 3} ${height + correctHeight - waveOffset1 - waveOffset1 * 3}
          ${width / 2} ${height + correctHeight - waveOffset1}
        T 0 ${height + correctHeight - waveOffset1}
        Z`}
        fill={nodeFillColor}
        class-tensor-inout-background-label={true}
        class-accuracy-exception-border={node.isAccuracyException}
        class-accuracy-error-border={(!node.isAccuracyException) && (node.isAccuracyError)}
        filter={backgroundFilter}
        class-tensor-diff-add={node.compareType === 'add'}
        class-tensor-diff-delete={node.compareType === 'delete'}
        class-tensor-diff-change={node.compareType === 'change'}
      ></path>
      <path
        d={`M ${selectedWaveMargin} ${height + downOffset}
          L ${selectedWaveMargin} ${height + waveOffset2 + downOffset}
          Q ${width / 4} ${height + waveOffset2 * 2 + downOffset}
            ${width / 2} ${height + waveOffset2 + downOffset}
          T ${width - selectedWaveMargin} ${height + waveOffset2 + downOffset}
          L ${width - selectedWaveMargin} ${height + downOffset}
          Q ${(width / 4) * 3} ${height - waveOffset1 * 3 + downOffset}
            ${width / 2} ${height + downOffset}
          T 0 ${height + downOffset}
          Z`}
        filter={backgroundFilter}
        class-tensor-out-wave-label1={isOutput}
      ></path>
    </g>
  );
}

function buildTensorMiddleRectNode(node: any, width: number, height: number, radius: number, correctHeight: number, waveOffset1: number, waveOffset2: number, downOffset: number, middleOffset: number, selectedWaveMargin: number, isMdle: boolean, inoutBackgroundFillColor: string, errorColor: string, backgroundFilter: string): VNode {
  const innerHeight = height - middleOffset;
  return (
    <g>
      <path
        d={`M 0 ${height + correctHeight - waveOffset1}
        L 0 ${radius}
        Q 0 0 ${radius} 0
        L ${width - radius} 0
        Q ${width} 0 ${width} ${radius}
        L ${width} ${height + correctHeight - waveOffset1}
        Q ${(width / 4) * 3} ${height + correctHeight - waveOffset1 - waveOffset1 * 3}
          ${width / 2} ${height + correctHeight - waveOffset1}
        T 0 ${height + correctHeight - waveOffset1}
        Z`}
        fill={node.isError ? errorColor : inoutBackgroundFillColor}
        class-tensor-in-wave-label1={isMdle}
        class-tensor-inout-background-label={true}
        filter={backgroundFilter}
        class-tensor-diff-add={node.compareType === 'add'}
        class-tensor-diff-delete={node.compareType === 'delete'}
        class-tensor-diff-change={node.compareType === 'change'}
      ></path>
      <path
        d={`M 0 ${innerHeight + correctHeight - waveOffset1 + waveOffset2}
        L 0 ${radius + waveOffset2}
        Q 0 ${waveOffset2} ${radius} ${waveOffset2}
        L ${width - radius} ${waveOffset2}
        Q ${width} ${waveOffset2} ${width} ${radius + waveOffset2}
        L ${width} ${innerHeight + correctHeight - waveOffset1}
        Q ${(width / 4) * 3} ${innerHeight + correctHeight - waveOffset1 - waveOffset1 * 3}
          ${width / 2} ${innerHeight + correctHeight - waveOffset1}
        T 0 ${innerHeight + correctHeight - waveOffset1}
        Z`}
        fill={node.isError ? errorColor : inoutBackgroundFillColor}
        filter={backgroundFilter}
      ></path>
      <path
        d={`M ${selectedWaveMargin} ${height + downOffset}
        L ${selectedWaveMargin} ${height + waveOffset2 + downOffset}
        Q ${width / 4} ${height + waveOffset2 * 2 + downOffset}
          ${width / 2} ${height + waveOffset2 + downOffset}
        T ${width - selectedWaveMargin} ${height + waveOffset2 + downOffset}
        L ${width - selectedWaveMargin} ${height + downOffset}
        Q ${(width / 4) * 3} ${height - waveOffset1 * 3 + downOffset}
          ${width / 2} ${height + downOffset}
        T 0 ${height + downOffset}
        Z`}
        filter={backgroundFilter}
        class-tensor-out-wave-label1={isMdle}
      ></path>
    </g>
  );
}

function buildInOutRectNode(node: any, width: number, height: number, radius: number, correctHeight: number, waveOffset1: number, waveOffset2: number, downOffset: number, middleOffset: number, selectedWaveMargin: number, isRunningNode: boolean, isTraced: boolean, inoutBackgroundFillColor: string, errorColor: string, backgroundFilter: string): VNode {
  const isInput = node.role === 'input' && !node.isMiddle;
  const isOutput = node.role === 'output' && !node.isMiddle;
  const isMdle = !!node.isMiddle;
  const parent = node.parent;

  let resolvedInOutBg = inoutBackgroundFillColor;
  if (parent.zoom < 0.3) {
    resolvedInOutBg = isInput
      ? (isTraced ? 'var(--devui-in-tensor-mini-light)' : 'var(--devui-in-tensor-mini)')
      : (isTraced ? 'var(--devui-out-tensor-mini-light)' : 'var(--devui-out-tensor-mini)');
  }
  if (isRunningNode) {
    resolvedInOutBg = 'var(--devui-base-invert-color)';
  }

  if (isInput) {
    return buildTensorInputRectNode(node, width, height, radius, correctHeight, waveOffset1, waveOffset2, isInput, isRunningNode, resolvedInOutBg, errorColor, backgroundFilter);
  }
  if (isOutput) {
    return buildTensorOutputRectNode(node, width, height, radius, correctHeight, waveOffset1, waveOffset2, downOffset, selectedWaveMargin, isOutput, isRunningNode, resolvedInOutBg, errorColor, backgroundFilter);
  }
  return buildTensorMiddleRectNode(node, width, height, radius, correctHeight, waveOffset1, waveOffset2, downOffset, middleOffset, selectedWaveMargin, isMdle, resolvedInOutBg, errorColor, backgroundFilter);
}

function buildAccuracyTag(tagY: number, tagStartX: number, tagWidth: number, tagHeight: number, contentStartX: number, iconSize: number, iconGap: number, iconPaddingTop: number, linkSvgPath: string, fill: string, text: string): VNode {
  return (
    <g class-accuracy-error-tag={true}>
      <rect
        x={tagStartX}
        y={tagY}
        width={tagWidth}
        height={tagHeight}
        fill={fill}
        rx="4"
        ry="4"
        style-cursor="pointer"
        style-pointer-events="all"
      />
      <image
        href={linkSvgPath}
        x={contentStartX}
        y={tagY + iconPaddingTop}
        width={iconSize}
        height={iconSize}
        style-cursor="pointer"
        style-pointer-events="all"
      />
      <text
        x={contentStartX + iconSize + iconGap}
        y={tagY + tagHeight / 2}
        font-size="12"
        fill="#fff"
        text-anchor="start"
        dominant-baseline="central"
        style-cursor="pointer"
        style-pointer-events="all"
      >{text}</text>
    </g>
  );
}

function getTensorRunningRect(node: any): VNode | null {
  const isRunningNode = node.id === comGraphStore.data.runningNodeId;
  if (!isRunningNode) {
    return null;
  }
  const runningNodeRectOffset = 16;
  return (
    <rect
      width={Math.max(node.size.width + runningNodeRectOffset, 0)}
      height={Math.max(node.size.height + runningNodeRectOffset + 4, 0)}
      rx="10px"
      stroke-width="3"
      fill='transparent'
      style={{ transform: `translate(-${runningNodeRectOffset / 2}px, -${runningNodeRectOffset / 2}px)` }}
      class-running-node={true}
    ></rect>
  );
}

interface TensorRectParams {
  node: any;
  width: number;
  height: number;
  radius: number;
  correctHeight: number;
  waveOffset1: number;
  waveOffset2: number;
  downOffset: number;
  middleOffset: number;
  selectedWaveMargin: number;
  blueBgRectPaddingLeft: number;
  blueBgRectPaddingTop: number;
  blueBgRectWidth: number;
  blurBgRectHeight: number;
  isRunningNode: boolean;
  isTraced: boolean;
  hasAnomaly?: boolean;
  inoutBackgroundFillColor: string;
  titleBackgroundFillColor: string;
  backgroundFilter: string;
}

function getTensorRectNode(params: TensorRectParams): VNode {
  const {
    node, width, height, radius, correctHeight, waveOffset1, waveOffset2, downOffset,
    middleOffset, selectedWaveMargin, blueBgRectPaddingLeft, blueBgRectPaddingTop,
    blueBgRectWidth, blurBgRectHeight, isRunningNode, isTraced, hasAnomaly,
    inoutBackgroundFillColor, titleBackgroundFillColor, backgroundFilter,
  } = params;

  if (node.role === 'input' || node.role === 'output') {
    const errorColor = hasAnomaly ? (node.selected ? '#F05A60' : '#E65359') : (node.selected ? node.lightColor : node.baseColor);
    const baseInOut = buildInOutRectNode(node, width, height, radius, correctHeight, waveOffset1, waveOffset2, downOffset, middleOffset, selectedWaveMargin, isRunningNode, isTraced, inoutBackgroundFillColor, errorColor, backgroundFilter);
    if (!hasAnomaly) {
      return baseInOut;
    }
    const waveY = height + correctHeight - waveOffset1;
    const waveOutlinePath = `M 0 ${waveY}
      L 0 ${radius}
      Q 0 0 ${radius} 0
      L ${width - radius} 0
      Q ${width} 0 ${width} ${radius}
      L ${width} ${waveY}
      Q ${(width / 4) * 3} ${waveY - waveOffset1 * 3} ${width / 2} ${waveY}
      T 0 ${waveY}
      Z`;
    return (
      <g class-precision-anomaly-glow={true}>
        <path
          class-precision-anomaly-wave-ripple={true}
          d={waveOutlinePath}
          fill="none"
          style={{ stroke: '#E65359', strokeWidth: '1.5px', pointerEvents: 'none' }}
        />
        {baseInOut}
        <path
          d={waveOutlinePath}
          fill="none"
          style={{ stroke: node.selected ? '#F26C70' : '#E65359', strokeWidth: node.selected ? '2px' : '1.5px', pointerEvents: 'none' }}
        />
      </g>
    );
  }

  if (hasAnomaly) {
    const bodyHeight = Math.max(node.size.height + 4, 0);
    const bodyWidth = Math.max(node.size.width, 0);
    return (
      <g class-precision-anomaly-glow={true}>
        {getTensorRunningRect(node)}
        <rect
          class-precision-anomaly-wave-ripple={true}
          x="0"
          y="0"
          width={bodyWidth}
          height={bodyHeight}
          rx="8"
          ry="8"
          fill="none"
          style={{ stroke: '#E65359', strokeWidth: '1.5px', pointerEvents: 'none' }}
        />
        <rect
          class-sprotty-node={true}
          class-tensor={true}
          class-selected={node.selected}
          x="0"
          y="0"
          width={bodyWidth}
          height={bodyHeight}
          rx="8"
          ry="8"
          fill={isRunningNode ? 'var(--devui-base-invert-color)' : inoutBackgroundFillColor}
          style={{ stroke: node.selected ? '#F26C70' : '#E65359', strokeWidth: node.selected ? '2px' : '1.5px' }}
          filter={backgroundFilter}
        ></rect>
        <path
          d={`M ${blueBgRectPaddingLeft} ${blurBgRectHeight} L ${blueBgRectPaddingLeft} ${
            radius + blueBgRectPaddingTop
          } Q ${blueBgRectPaddingLeft} ${blueBgRectPaddingTop} ${radius + blueBgRectPaddingLeft} ${blueBgRectPaddingTop} L ${
            blueBgRectWidth - blueBgRectPaddingLeft - radius
          } ${blueBgRectPaddingTop} Q ${blueBgRectWidth - blueBgRectPaddingLeft} ${blueBgRectPaddingTop} ${
            blueBgRectWidth - blueBgRectPaddingLeft
          } ${radius + blueBgRectPaddingTop} L ${blueBgRectWidth - blueBgRectPaddingLeft} ${blurBgRectHeight} Z`}
          fill={isRunningNode ? 'var(--devui-running-node-bg)' : titleBackgroundFillColor}
          class-tensor-title-background-label={true}
          filter={backgroundFilter}
        ></path>
      </g>
    );
  }
  return (
    <g>
      {getTensorRunningRect(node)}
      <rect
        class-sprotty-node={true}
        class-tensor={true}
        class-selected={node.selected}
        x="0"
        y="0"
        width={Math.max(node.size.width, 0)}
        height={Math.max(node.size.height + 4, 0)}
        rx="8"
        ry="8"
        fill={isRunningNode ? 'var(--devui-base-invert-color)' : inoutBackgroundFillColor}
        filter={backgroundFilter}
        data-type={node.compareType}
        class-tensor-diff-add={node.compareType === 'add'}
        class-tensor-diff-delete={node.compareType === 'delete'}
        class-tensor-diff-change={node.compareType === 'change'}
      ></rect>
      <path
        d={`M ${blueBgRectPaddingLeft} ${blurBgRectHeight} L ${blueBgRectPaddingLeft} ${
          radius + blueBgRectPaddingTop
        } Q ${blueBgRectPaddingLeft} ${blueBgRectPaddingTop} ${radius + blueBgRectPaddingLeft} ${blueBgRectPaddingTop} L ${
          blueBgRectWidth - blueBgRectPaddingLeft - radius
        } ${blueBgRectPaddingTop} Q ${blueBgRectWidth - blueBgRectPaddingLeft} ${blueBgRectPaddingTop} ${
          blueBgRectWidth - blueBgRectPaddingLeft
        } ${radius + blueBgRectPaddingTop} L ${blueBgRectWidth - blueBgRectPaddingLeft} ${blurBgRectHeight} Z`}
        fill={isRunningNode ? 'var(--devui-running-node-bg)' : titleBackgroundFillColor}
        class-tensor-title-background-label={true}
        filter={backgroundFilter}
      ></path>
    </g>
  );
}

interface TensorAccuracyTagsResult {
  accuracyExceptionTag: VNode | null;
  accuracyErrorTag: VNode | null;
  taskErrorTag: VNode | null;
}

function renderStatusPillTag(
  node: any,
  tagX: number,
  tagY: number,
  label: string,
  _color: string,
  bgFill: string,
  textColor: string,
): VNode {
  const isException = label === 'Exception';
  const tagWidth = isException ? 86 : 52;
  const tagHeight = 22;
  const iconSize = 14;
  const iconX = tagX + 7;
  const iconY = tagY + (tagHeight - iconSize) / 2;
  const linkSvgPath = window.staticPath + '/static-assets/accurancy-abnormal.svg';
  const iconFilter = isException
    ? 'brightness(0) saturate(100%) invert(71%) sepia(56%) saturate(650%) hue-rotate(345deg) brightness(98%) contrast(94%)'
    : 'brightness(0) saturate(100%) invert(58%) sepia(42%) saturate(1650%) hue-rotate(314deg) brightness(96%) contrast(96%)';
  const handleTagClick = (e: MouseEvent) => {
    e.stopPropagation();
    (window as any).ascEventBus?.emit('open_tensor_precision_detail', {
      rawMagic: String(node.rawMagic ?? ''),
      magic: String(node.magic ?? ''),
    });
  };
  return (
    <g
      class-accuracy-error-tag={true}
      style-cursor="pointer"
      style-pointer-events="all"
      on-click={handleTagClick}
    >
      <rect
        x={tagX}
        y={tagY}
        width={tagWidth}
        height={tagHeight}
        rx="4"
        ry="4"
        style={{ fill: bgFill }}
      />
      <image
        href={linkSvgPath}
        x={iconX}
        y={iconY}
        width={iconSize}
        height={iconSize}
        style={{ filter: iconFilter }}
      />
      <text
        x={iconX + iconSize + 5}
        y={tagY + tagHeight / 2 + 0.5}
        font-size="12"
        font-weight="500"
        style={{ fill: textColor }}
        text-anchor="start"
        dominant-baseline="central"
      >
        {label}
      </text>
    </g>
  );
}

function getTensorAccuracyTags(node: any, width: number, isMiniType: boolean): TensorAccuracyTagsResult {
  if (isMiniType) {
    return { accuracyExceptionTag: null, accuracyErrorTag: null, taskErrorTag: null };
  }
  const wrongRawMagicList = comGraphStore.data.wrongRawMagicList ?? ({} as any);
  const isException = Boolean(
    wrongRawMagicList.exceptionRawMagicList?.includes(String(node.rawMagic)) &&
    node.role === 'output' &&
    !node.isMiddle,
  );
  const isFail = Boolean(
    (wrongRawMagicList.errorRawMagicList?.includes(String(node.rawMagic)) &&
      node.role === 'output' &&
      !node.isMiddle) ||
    (comGraphStore.data.failMagicList ?? []).includes(String(node.magic)),
  );

  const tagX = width + 10;
  const accuracyExceptionTag = isException
    ? renderStatusPillTag(node, tagX, 4, 'Exception', '#E99D42', 'rgba(233, 157, 66, 0.2)', 'rgba(233, 157, 66, 1)')
    : null;
  const failY = isException ? 30 : 4;
  const accuracyErrorTag = isFail
    ? renderStatusPillTag(node, tagX, failY, 'Fail', '#EE696F', 'rgba(238, 105, 111, 0.2)', 'rgba(238, 105, 111, 1)')
    : null;

  return { accuracyExceptionTag, accuracyErrorTag, taskErrorTag: null };
}

function isTensorPrecisionAnomaly(node: any): boolean {
  const wrongRawMagicList = comGraphStore.data.wrongRawMagicList ?? ({} as any);
  const briefTagError = wrongRawMagicList.errorRawMagicList?.includes(String(node.rawMagic)) && node.role === 'output';
  const briefTagException = wrongRawMagicList.exceptionRawMagicList?.includes(String(node.rawMagic)) && node.role === 'output';
  const taskTagError = (comGraphStore.data.failMagicList ?? []).includes(String(node.magic));
  return Boolean((briefTagError && !node.isMiddle) || (briefTagException && !node.isMiddle) || taskTagError);
}

@injectable()
export class AstgrTensorView extends RectangularNodeView {
  override render(
    node: Readonly<SShapeElementImpl & Hoverable & Selectable>,
    context: RenderingContext,
    args?: IViewArgs,
  ): VNode | undefined {
    if ((!this.isVisible(node, context)) && (!comGraphStore.data.svgExportMode)) {
      return undefined;
    }

    const errClass = node.isError === true ? 'error-node' : '';
    const isMiniType = node.root.zoom < 0.04;

    const traceState = getOpTraceState(node.id, args, node.selected);
    if (!traceState) {
      return undefined;
    }
    const { incoming, outgoing, isTraced, shouldDim } = traceState;

    const waveOffset1 = 2;
    const downOffset = 2.5;
    const middleOffset = 4.5;
    const waveOffset2 = 5;
    const width = Math.max(node.size.width, 0);
    const height = Math.max(node.size.height, 0);
    const badgeDom = isMiniType ? null : getBadgeDom(node);
    const blueBgRectWidth = node.size.width;
    const blurBgRectHeight = 30;

    const { radius, blueBgRectPaddingLeft, blueBgRectPaddingTop, correctHeight, selectedWaveMargin } = getTensorSelectedPadding(node);
    const isRunningNode = node.id === comGraphStore.data.runningNodeId;

    const { titleBackgroundFillColor, inoutBackgroundFillColor, backgroundFilter } = getTensorBackgroundStyle(node, incoming, outgoing, errClass);
    const hasAnomaly = isTensorPrecisionAnomaly(node);
    const anomalyHighlightFrame = null;

    const rectNode = getTensorRectNode({
      node, width, height, radius, correctHeight, waveOffset1, waveOffset2, downOffset,
      middleOffset, selectedWaveMargin, blueBgRectPaddingLeft, blueBgRectPaddingTop,
      blueBgRectWidth, blurBgRectHeight, isRunningNode, isTraced, hasAnomaly,
      inoutBackgroundFillColor, titleBackgroundFillColor, backgroundFilter,
    });

    const { accuracyExceptionTag, accuracyErrorTag, taskErrorTag } = getTensorAccuracyTags(node, width, isMiniType);

    return (
      <g
        class-op-incoming={incoming}
        class-op-outgoing={outgoing}
        class-op-not-traced={shouldDim}
        class-mouseover={node.hoverFeedback}
        class-tensor-diff-normal={node.compareType === 'normal'}
        class-error-nodes={errClass}
      >
        {rectNode}
      {anomalyHighlightFrame}
        {!isMiniType && context.renderChildren(node, args)}
        {!isMiniType && badgeDom}
        {accuracyExceptionTag}
        {accuracyErrorTag}
        {taskErrorTag}
      </g>
    );
  }
}


@injectable()
export class  AstgrTensorMinimapView extends RectangularNodeView {
  override render(
    node: Readonly<SShapeElementImpl & Hoverable & Selectable>,
    context: RenderingContext,
    args?: IViewArgs,
  ): VNode | undefined {
    if ((!this.isVisible(node, context)) && (!comGraphStore.data.svgExportMode)) {
      return undefined;
    }

    const trace = (args as AstgrViewArgs)?.trace ?? {
      incomingEdges: new Set<string>(),
      incomingNodes: new Set<string>(),
      incomingPorts: new Set<string>(),
      outgoingEdges: new Set<string>(),
      outgoingNodes: new Set<string>(),
      outgoingPorts: new Set<string>(),
    };

    // Fix: Check for any port IDs that belong to this node
    const traceResult = isNodeTraced(node.id, trace);
    const incoming = traceResult.incoming;
    const outgoing = traceResult.outgoing;
    const isTraced = incoming || outgoing;
    if (comGraphStore.data.unVisibleOtherNodes && comGraphStore.data.inFixedComGraphFlow && !isTraced) {
      return undefined;
    }
    const isInput = node.role === 'input';

    // Selected nodes should never be dimmed
    let titleBackgroundFillColor = '';
    if (node.baseColor) {
      titleBackgroundFillColor = node.baseColor;
    } else if (isInput) {
      titleBackgroundFillColor = isTraced ? 'var(--devui-in-tensor-mini-light)' : 'var(--devui-in-tensor-mini)';
    } else {
      titleBackgroundFillColor = isTraced ? 'var(--devui-out-tensor-mini-light)' : 'var(--devui-out-tensor-mini)';
    }

    const rectNode = (
      <g>
        <rect
          class-sprotty-node={true}
          class-tensor={true}
          class-selected={node.selected}
          x="0"
          y="0"
          width={Math.max(node.size.width, 0)}
          height={Math.max(node.size.height, 0)}
          rx="8"
          ry="8"
          fill={titleBackgroundFillColor}
        ></rect>
      </g>
    );

    return (
      <g
        class-op-incoming={incoming}
        class-op-outgoing={outgoing}
      >
        {rectNode}
      </g>
    );
  }
}

@injectable()
export class InputOutputNodeView extends ShapeView {
  protected offset = 10;
  protected skew = -10;
  override render(
    node: Readonly<SShapeElementImpl & Hoverable & Selectable>,
    context: RenderingContext,
    args?: IViewArgs,
  ): VNode | undefined {
    if ((!this.isVisible(node, context)) || (!comGraphStore.data.svgExportMode)) {
      return undefined;
    }

    const trace = (args as AstgrViewArgs)?.trace ?? {
      incomingEdges: new Set<string>(),
      incomingNodes: new Set<string>(),
      incomingPorts: new Set<string>(),
      outgoingEdges: new Set<string>(),
      outgoingNodes: new Set<string>(),
      outgoingPorts: new Set<string>(),
    };

    const traceResult = isNodeTraced(node.id, trace);
    const incoming = traceResult.incoming;
    const outgoing = traceResult.outgoing;
    const isTraced = incoming || outgoing;

    // Selected nodes should never be dimmed
    const shouldDim = !isTraced && !node.selected;

    return (
      <g class-io-incoming={incoming} class-io-outgoing={outgoing} class-io-not-traced={shouldDim} class-mouseover={node.hoverFeedback}>
        <rect
          class-sprotty-node={true}
          class-input={node.type === 'node:input'}
          class-output={node.type === 'node:output'}
          class-selected={node.selected}
          x="0"
          y="0"
          width={Math.max(node.size.width, 0)}
          height={Math.max(node.size.height, 0)}
          rx="20" // Rounded corners to distinguish from regular operations
          ry="20"
        ></rect>
        {context.renderChildren(node, args)}
      </g>
    );
  }
}

function generateRoundedPathWithArc(points, radius = 10) {
  if (points.length < 2) return "";

  const direction = comGraphStore.data.layoutDirection;
  const xDelta = direction === 'RIGHT' ? 3: 0;
  const yDelta = direction === 'RIGHT' ? 0 : 3;

  let path = `M ${points[0].x - xDelta} ${points[0].y - yDelta}`;

  for (let i = 0; i < points.length - 1; i++) {
      const current = points[i];
      const next = points[i + 1];

      // 如果是最后一个线段或者是直线段，直接连接
      if (i === points.length - 2) {
        path += ` L ${next.x + xDelta} ${next.y + yDelta}`;
      } else {
          const afterNext = points[i + 2];

          // 计算圆角
          const cornerPath = createRoundedCorner(current, next, afterNext, radius);
          path += cornerPath;
      }
  }

  return path;
}

/**
* 创建单个圆角
*/
function createRoundedCorner(prev, corner, next, radius) {
  // 计算向量
  const v1 = { x: corner.x - prev.x, y: corner.y - prev.y };
  const v2 = { x: next.x - corner.x, y: next.y - corner.y };

  // 计算向量长度
  const len1 = Math.sqrt(v1.x * v1.x + v1.y * v1.y);
  const len2 = Math.sqrt(v2.x * v2.x + v2.y * v2.y);

  if (len1 === 0 || len2 === 0) {
      return ` L ${corner.x} ${corner.y}`;
  }

  // 标准化向量
  const n1 = { x: v1.x / len1, y: v1.y / len1 };
  const n2 = { x: v2.x / len2, y: v2.y / len2 };

  // 确定实际半径（不超过线段长度的一半）
  const actualRadius = Math.min(radius, len1 / 2, len2 / 2);

  // 计算圆角的起点和终点
  const startPoint = {
      x: corner.x - n1.x * actualRadius,
      y: corner.y - n1.y * actualRadius
  };

  const endPoint = {
      x: corner.x + n2.x * actualRadius,
      y: corner.y + n2.y * actualRadius
  };

  // 计算圆弧的方向（大弧标志和小弧标志）
  const angle = Math.atan2(n2.y, n2.x) - Math.atan2(n1.y, n1.x);
  let sweepFlag = angle > 0 ? 1 : 0;
  const largeArcFlag = 0;

  // 第四象限置反
  if ((n2.x + n1.x< 0) && (n2.y + n1.y < 0)) {
    sweepFlag = sweepFlag ? 0 : 1;
  }

  // 构建路径
  return ` L ${startPoint.x} ${startPoint.y} A ${actualRadius} ${actualRadius} 0 ${largeArcFlag} ${sweepFlag} ${endPoint.x} ${endPoint.y}`;
}

@injectable()
export class AstgrEdge extends PolylineEdgeView {
  override render(edge: Readonly<SEdgeImpl>, context: RenderingContext, args?: IViewArgs): VNode | undefined {
    if((edge.root as any)?.zoom < 0.05 && !comGraphStore.data.comGraphConfig.isSimple) {
      return;
    }
    const trace = (args as AstgrViewArgs)?.trace ?? {
      incomingEdges: new Set<string>(),
      incomingNodes: new Set<string>(),
      incomingPorts: new Set<string>(),
      outgoingEdges: new Set<string>(),
      outgoingNodes: new Set<string>(),
      outgoingPorts: new Set<string>(),
    };
    const traceResult = isEdgeTraced(edge.id, trace);
    const incoming = traceResult.incoming;
    const outgoing = traceResult.outgoing;
    const isTraced = incoming || outgoing;
    if (comGraphStore.data.unVisibleOtherNodes && comGraphStore.data.inFixedComGraphFlow && !isTraced) {
      return undefined;
    }
    let isParent = false;
    if (edge.role && edge.role === 'parent') {
      isParent = true;
    }

    const route = this.edgeRouterRegistry.route(edge, args);
    if ((!this.isVisible(edge, route, context)) && (!comGraphStore.data.svgExportMode)) {
      if (edge.children.length === 0) {
        return undefined;
      }
      return <g>{context.renderChildren(edge, { route, ...args })}</g>;
    }

    return (
      <g
        class-sprotty-edge={true}
        class-mouseover={edge.hoverFeedback}
        class-sprotty-edge-incoming={incoming}
        class-sprotty-edge-outgoing={outgoing}
        class-edge-not-traced={!isTraced}
        class-edge-dash = {isParent}
      >
        {this.renderLine(edge, route, context, args)}
        {context.renderChildren(edge, { route, ...args })}
      </g>
    );
  }

  override renderLine(edge: SEdgeImpl, segments: Point[], context: RenderingContext, args?: IViewArgs): VNode {
    if((edge.root as any).zoom < 0.03) {
      return (<g></g>);
    }
    const trace = (args as AstgrViewArgs)?.trace ?? {
      incomingEdges: new Set<string>(),
      incomingNodes: new Set<string>(),
      incomingPorts: new Set<string>(),
      outgoingEdges: new Set<string>(),
      outgoingNodes: new Set<string>(),
      outgoingPorts: new Set<string>(),
    };
    const traceResult = isEdgeTraced(edge.id, trace);
    const incoming = traceResult.incoming;
    const outgoing = traceResult.outgoing;

    const path = generateRoundedPathWithArc(segments, 30);

    let isParent = false;
    if (edge.role && edge.role === 'parent') {
      isParent = true;
    }
    if (isParent) {
      const start = segments[Math.ceil(segments.length / 2) - 1];
      const end = segments[Math.ceil(segments.length / 2)];
      const cx = (start.x + end.x) / 2;
      const cy = (start.y + end.y) / 2;

      const linkSvgPath = window.staticPath + '/static-assets/link.svg';
      return (
        <g>
          <path d={path} stroke-width="1" class-sprotty-edge-incoming={incoming} class-sprotty-edge-outgoing={outgoing} />
          <circle cx={cx} cy={cy} r="8" fill="transparent" stroke="#00c853" stroke-width="1" strokeDasharray="none"/>
          <image
            href={linkSvgPath}
            x = {cx - 6}
            y = {cy - 6}
            widht="12"
            height="12"
          />
        </g>
      );
    }
    return (
      <g>
        <path d={path} stroke-width="1" class-sprotty-edge-incoming={incoming} class-sprotty-edge-outgoing={outgoing} />
      </g>
    );
  }
}

@injectable()
export class BootomAstgrEdge extends PolylineEdgeView {
  override render(edge: Readonly<SEdgeImpl>, context: RenderingContext, args?: IViewArgs): VNode | undefined {
    const route = this.edgeRouterRegistry.route(edge, args);
    return (<g id="node-bottom-edge">
      {context.renderChildren(edge, { route, ...args })}
      </g>);
  }
}

@injectable()
export class AstgrPortView extends ShapeView {
  render(node: Readonly<SPortImpl>, context: RenderingContext, args?: IViewArgs): VNode | undefined {
    if ((!this.isVisible(node, context)) && (!comGraphStore.data.svgExportMode)) {
      return undefined;
    }
    const isInPort = node.id.endsWith('-in');
    const direction = comGraphStore.data.layoutDirection;
    const xDelta = direction === 'RIGHT' ? 0 : 4;
    let yDelta = direction === 'RIGHT' ? 0 : isInPort ? 4 : -4;

    if (node.id.includes('tensor') && !isInPort) {
      yDelta = 0;
    }
    const circleELement = (
      <circle
        class-sprotty-port={true}
        class-mouseover={node.parent.hoverFeedback && comGraphStore.data.comGraphConfig.isHoverHighlightNode}
        class-selected={node.parent.selected}
        cx={isInPort ? Math.max(node.size.width, 0) - xDelta : 0 + xDelta}
        cy={Math.max(node.size.width, 0) / 2 + yDelta}
        r={Math.max(node.size.width, 0) / 2}
        stroke="var(--devui-page-bg)"
        stroke-width="1.43"
      />
    );
    return (
      <g>
        {circleELement}
        {context.renderChildren(node, args)}
      </g>
    );
  }
}

@injectable()
export class emptyPortView extends ShapeView {
  render(node: Readonly<SPortImpl>, context: RenderingContext, args?: IViewArgs): VNode | undefined {
    return undefined;
  }
}

@injectable()
export class CustomCompartmentView extends SCompartmentView {
  render(compartment: Readonly<SCompartmentImpl>, context: RenderingContext, args?: IViewArgs): VNode | undefined {
    const translate = `translate(${compartment.bounds.x}, ${compartment.bounds.y})`;
    const isMetadataCompartment = compartment.id.includes("metadata-compartment");
    const lastChirdPosY = compartment.children?.at(-1)?.position?.y > 0;

    const selIndexes = comGraphStore.data.selectCustom;
    const selSet = new Set(selIndexes);

    const isMeta = (c: SChildElement) => c.cssClasses?.[0] === "tensor-meta-label";
    const stepY = 15;
    const tensorBaseY = 4;

    const updateChildElement = (child: SChildElement, idx: number, runningY: number): VNode | undefined => {
      const rawVNode = context.renderElement(child);
      if(!rawVNode){
        return undefined;
      };

      const innerTransY = (isMeta(child) ? tensorBaseY + idx * stepY : idx * stepY);
      const textNode = rawVNode.data;
      if(textNode) {
        textNode.attrs ||= {};
        textNode.attrs.transform = `translate(0, ${innerTransY}) translate(-20, 9)`;
      }
      const childTranslate = `translate(0, ${runningY})`;
      const childTranslateform = <g transform={childTranslate}> {rawVNode}</g>;
      return  childTranslateform;
    }

    let vnode: VNode;
    if (isMetadataCompartment && selIndexes.length > 0 && lastChirdPosY) {
      const children: VNode[] = [];
      const runningY = 0;

      const filterMetadataCompartments = compartment.children.filter((_, idx) => selSet.has(idx));
      filterMetadataCompartments.forEach((element, index) => {
        const ele = updateChildElement(element, index, runningY);
        if (ele) {
          children.push(ele);
        }
      });

      vnode = <g transform={translate} class-sprotty-comp>{children}</g>;
    } else {
      vnode = <g transform={translate} class-sprotty-comp>{context.renderChildren(compartment)}</g>;
    }

    const subType = getSubType(compartment);
    if(subType) {
      setAttr(vnode, "class", subType);
    }
    return vnode;
  }
}
