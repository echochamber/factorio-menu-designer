// Floating popover layout, viewport lift math, and doc-callout placement shared across pickers.
import type { AnchorRectLike } from '@factorio-menu-designer/editor-core';

export interface PopoverLayoutHost {
  getExpandedContainerRect?: () => AnchorRectLike;
  getScrollerRect?: () => AnchorRectLike | null;
  getVerticalLift?: () => number;
  setVerticalLift?: (offsetPx: number) => void;
}

export function defaultContainerRect(host: PopoverLayoutHost): AnchorRectLike {
  if (host.getExpandedContainerRect) {
    return host.getExpandedContainerRect();
  }
  return {
    left: 0,
    top: 0,
    right: window.innerWidth,
    bottom: window.innerHeight,
    width: window.innerWidth,
    height: window.innerHeight,
  };
}

export function computePickerLift(
  host: PopoverLayoutHost,
  calloutHeight: number,
  minHeightBelow: number,
  rawAnchor: AnchorRectLike | null,
): { finalAnchor: AnchorRectLike | null; shiftUp: number } {
  if (!rawAnchor || !host.getScrollerRect || !host.setVerticalLift) {
    return { finalAnchor: rawAnchor, shiftUp: 0 };
  }
  const curLift = host.getVerticalLift?.() ?? 0;
  const baseAnchor: AnchorRectLike =
    curLift !== 0
      ? {
          left: rawAnchor.left,
          top: rawAnchor.top - curLift,
          right: rawAnchor.right,
          bottom: rawAnchor.bottom - curLift,
          width: rawAnchor.width,
          height: rawAnchor.height,
        }
      : rawAnchor;

  const gapBelow = 10;
  const margin = 12;
  const scrollerRect = host.getScrollerRect();
  if (!scrollerRect) return { finalAnchor: baseAnchor, shiftUp: 0 };

  const minAnchorTop = Math.max(scrollerRect.top + 10, calloutHeight + 14 + 8);
  const spaceBelow = window.innerHeight - baseAnchor.bottom - gapBelow - margin;
  const neededUp = Math.max(0, minHeightBelow - spaceBelow);
  const maxUp = Math.max(0, baseAnchor.top - minAnchorTop);
  const shiftUp = Math.round(Math.min(neededUp, maxUp));

  if (shiftUp >= 8) {
    return {
      finalAnchor: {
        left: baseAnchor.left,
        top: baseAnchor.top - shiftUp,
        right: baseAnchor.right,
        bottom: baseAnchor.bottom - shiftUp,
        width: baseAnchor.width,
        height: baseAnchor.height,
      },
      shiftUp,
    };
  }
  return { finalAnchor: baseAnchor, shiftUp: 0 };
}

export function positionFloatingPopover(
  host: PopoverLayoutHost,
  popEl: HTMLElement,
  anchorRect: AnchorRectLike | null,
  expanded: boolean,
  compactWidth: number,
  compactHeight: number,
  activePickerLiftPx: number,
): void {
  popEl.classList.toggle('is-expanded', expanded);
  if (expanded) {
    const pad = 14;
    const gap = 6;
    const containerRect = defaultContainerRect(host);
    let top = containerRect.top + pad;
    if (anchorRect && containerRect.bottom - pad - (anchorRect.bottom + gap) >= 240) {
      top = Math.max(top, anchorRect.bottom + gap);
    }
    const height = Math.max(200, containerRect.bottom - pad - top);
    popEl.style.left = `${Math.round(containerRect.left + pad)}px`;
    popEl.style.top = `${Math.round(top)}px`;
    popEl.style.bottom = 'auto';
    popEl.style.width = `${Math.round(Math.max(280, containerRect.width - pad * 2))}px`;
    popEl.style.height = `${Math.round(height)}px`;
    popEl.style.maxHeight = 'none';
    return;
  }

  const margin = 12;
  const gap = 10;
  const popW = Math.min(compactWidth, window.innerWidth - margin * 2);
  popEl.style.width = `${Math.round(popW)}px`;

  if (!anchorRect) {
    const calloutReserve = 120;
    const popH = Math.min(compactHeight, Math.max(260, window.innerHeight - calloutReserve - margin * 2));
    const left = Math.max(margin, (window.innerWidth - popW) / 2);
    const top = Math.max(calloutReserve, (window.innerHeight - popH) / 2);
    popEl.style.left = `${Math.round(left)}px`;
    popEl.style.top = `${Math.round(top)}px`;
    popEl.style.bottom = 'auto';
    popEl.style.height = `${Math.round(popH)}px`;
    popEl.style.maxHeight = `${Math.round(popH)}px`;
    return;
  }

  const left = Math.max(margin, Math.min(anchorRect.left, window.innerWidth - popW - margin));
  const spaceBelow = Math.floor(window.innerHeight - anchorRect.bottom - gap - margin);
  const spaceAbove = Math.floor(anchorRect.top - gap - margin);

  popEl.style.left = `${Math.round(left)}px`;
  if (activePickerLiftPx > 0 || spaceBelow >= 220 || spaceBelow >= spaceAbove) {
    const popH = Math.max(160, Math.min(compactHeight, spaceBelow));
    popEl.style.top = `${Math.round(anchorRect.bottom + gap)}px`;
    popEl.style.bottom = 'auto';
    popEl.style.height = `${Math.round(popH)}px`;
    popEl.style.maxHeight = `${Math.round(popH)}px`;
  } else {
    const popH = Math.max(160, Math.min(compactHeight, spaceAbove));
    popEl.style.top = 'auto';
    popEl.style.bottom = `${Math.round(window.innerHeight - anchorRect.top + gap)}px`;
    popEl.style.height = `${Math.round(popH)}px`;
    popEl.style.maxHeight = `${Math.round(popH)}px`;
  }
}
