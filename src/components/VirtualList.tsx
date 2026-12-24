import React, { useMemo, useRef, useState } from 'react';

interface VirtualListProps<T> {
  items: T[];
  rowHeight: number;
  maxHeight?: number;
  overscan?: number;
  threshold?: number;
  className?: string;
  renderRow: (item: T, index: number) => React.ReactNode;
}

/**
 * Windowed virtualizer for long media catalogs (1,000+ rows).
 * Renders normally when below `threshold` so small lists need no nested scroll container.
 */
export function VirtualList<T>({
  items,
  rowHeight,
  maxHeight = 560,
  overscan = 6,
  threshold = 100,
  className = '',
  renderRow,
}: VirtualListProps<T>) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);

  const shouldVirtualize = items.length >= threshold;

  const windowSlice = useMemo(() => {
    if (!shouldVirtualize) {
      return { startIdx: 0, endIdx: items.length, topPad: 0, bottomPad: 0 };
    }
    const visibleCount = Math.ceil(maxHeight / rowHeight);
    const startIdx = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
    const endIdx = Math.min(items.length, startIdx + visibleCount + overscan * 2);
    const topPad = startIdx * rowHeight;
    const bottomPad = Math.max(0, (items.length - endIdx) * rowHeight);
    return { startIdx, endIdx, topPad, bottomPad };
  }, [items.length, maxHeight, overscan, rowHeight, scrollTop, shouldVirtualize]);

  if (!shouldVirtualize) {
    return <div className={className}>{items.map((item, idx) => renderRow(item, idx))}</div>;
  }

  const visibleItems = items.slice(windowSlice.startIdx, windowSlice.endIdx);

  return (
    <div
      ref={containerRef}
      onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
      className={`overflow-y-auto ${className}`}
      style={{ maxHeight }}
    >
      <div style={{ paddingTop: windowSlice.topPad, paddingBottom: windowSlice.bottomPad }}>
        {visibleItems.map((item, relIdx) => renderRow(item, windowSlice.startIdx + relIdx))}
      </div>
    </div>
  );
}
