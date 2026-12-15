'use client';

import React, { useState, useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

/**
 * Viewport IntersectionObserver hook for lazy-rendering table rows.
 */
export function useLazyInView(rootMargin = '240px 0px') {
  const [inView, setInView] = useState(false);
  const elementRef = useRef<HTMLTableRowElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !('IntersectionObserver' in window)) {
      setInView(true);
      return;
    }

    const el = elementRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const [entry] = entries;
        if (entry?.isIntersecting) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin }
    );

    observer.observe(el);
    return () => {
      observer.disconnect();
    };
  }, [rootMargin]);

  return { inView, elementRef };
}

interface LazyTableRowProps {
  rowKey: string;
  colSpan: number;
  estimatedHeightPx?: number;
  children: React.ReactNode;
}

/**
 * Lazy-loaded table row that defers heavy cell DOM & badge rendering until
 * the row approaches the viewport, using CSS content-visibility and skeleton placeholders.
 */
export function LazyTableRow({
  rowKey,
  colSpan,
  estimatedHeightPx = 72,
  children,
}: LazyTableRowProps) {
  const { inView, elementRef } = useLazyInView('240px 0px');

  if (!inView) {
    return (
      <tr
        ref={elementRef}
        key={rowKey}
        style={{
          height: `${estimatedHeightPx}px`,
          contentVisibility: 'auto',
          containIntrinsicSize: `${estimatedHeightPx}px`,
        }}
      >
        <td colSpan={colSpan} className="px-4 py-3">
          <div className="flex items-center justify-between gap-4">
            <div className="flex flex-col gap-2">
              <div className="w-44 h-3.5 bg-slate-200 rounded animate-pulse" />
              <div className="w-28 h-2.5 bg-slate-100 rounded animate-pulse" />
            </div>
            <div className="w-24 h-7 bg-slate-100 rounded-md animate-pulse" />
          </div>
        </td>
      </tr>
    );
  }

  return (
    <tr
      ref={elementRef}
      key={rowKey}
      className="hoverable"
      style={{
        contentVisibility: 'auto',
        containIntrinsicSize: `${estimatedHeightPx}px`,
      }}
    >
      {children}
    </tr>
  );
}

interface ExplorerPaginationToolbarProps {
  idPrefix: string;
  currentPage: number;
  pageSize: number;
  totalItems: number;
  itemLabel?: string;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  pageSizeOptions?: number[];
  loading?: boolean;
}

/**
 * WCAG 2.2 AA Accessible Pagination Bar with Per-Page Selector & Page Number Pills.
 */
export function ExplorerPaginationToolbar({
  idPrefix,
  currentPage,
  pageSize,
  totalItems,
  itemLabel = 'records',
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [10, 15, 25, 50],
  loading = false,
}: ExplorerPaginationToolbarProps) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const startIndex = totalItems === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const endIndex = Math.min(currentPage * pageSize, totalItems);

  return (
    <nav
      aria-label={`${itemLabel} pagination`}
      className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 bg-surface border-t border-surface-border rounded-b-xl text-xs"
    >
      {/* Left: Range summary & Per-Page selector */}
      <div className="flex items-center gap-4 flex-wrap">
        <span className="text-text-secondary">
          Showing <strong className="text-text-primary">{startIndex}</strong>–
          <strong className="text-text-primary">{endIndex}</strong> of{' '}
          <strong className="text-text-primary">{totalItems.toLocaleString()}</strong> {itemLabel}
          {totalPages > 1 && ` • Page ${currentPage} of ${totalPages}`}
        </span>

        <div className="flex items-center gap-1.5">
          <label
            htmlFor={`${idPrefix}-page-size`}
            className="font-semibold text-text-secondary"
          >
            Per page:
          </label>
          <select
            id={`${idPrefix}-page-size`}
            value={pageSize}
            disabled={loading}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            className="px-2.5 py-1 text-xs font-semibold rounded-md border border-surface-border bg-surface text-text-primary min-h-[34px] cursor-pointer"
          >
            {pageSizeOptions.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Right: Page navigation buttons */}
      <div className="flex items-center gap-1.5 flex-wrap justify-center">
        <button
          type="button"
          onClick={() => onPageChange(Math.max(1, currentPage - 1))}
          disabled={currentPage <= 1 || loading}
          aria-label="Previous page"
          className="btn btn-secondary text-xs py-1.5 px-3 min-h-[36px] disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          <span>Previous</span>
        </button>

        {Array.from({ length: totalPages }, (_, i) => i + 1)
          .filter((p) => p === 1 || p === totalPages || Math.abs(p - currentPage) <= 2)
          .map((p, idx, arr) => {
            const prev = arr[idx - 1];
            const showEllipsis = prev && p - prev > 1;

            return (
              <React.Fragment key={p}>
                {showEllipsis && (
                  <span className="px-1 text-text-secondary select-none">...</span>
                )}
                <button
                  type="button"
                  onClick={() => onPageChange(p)}
                  disabled={loading}
                  aria-current={p === currentPage ? 'page' : undefined}
                  aria-label={`Page ${p}`}
                  className={`min-w-[36px] min-h-[36px] px-2.5 rounded-md font-semibold text-xs border transition-colors cursor-pointer ${
                    p === currentPage
                      ? 'bg-brand text-white border-brand font-bold'
                      : 'bg-surface text-text-primary border-surface-border hover:bg-canvas-subtle'
                  }`}
                >
                  {p}
                </button>
              </React.Fragment>
            );
          })}

        <button
          type="button"
          onClick={() => onPageChange(Math.min(totalPages, currentPage + 1))}
          disabled={currentPage >= totalPages || loading}
          aria-label="Next page"
          className="btn btn-secondary text-xs py-1.5 px-3 min-h-[36px] disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <span>Next</span>
          <ChevronRight className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}
