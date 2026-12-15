'use client';

import React, { useState } from 'react';
import { Copy, Check } from 'lucide-react';

interface CopyHashBadgeProps {
  hash: string;
  prefixLength?: number;
  suffixLength?: number;
  label?: string;
  fullWidth?: boolean;
}

export function CopyHashBadge({
  hash,
  prefixLength = 10,
  suffixLength = 8,
  label,
  fullWidth = false,
}: CopyHashBadgeProps) {
  const [copied, setCopied] = useState(false);

  if (!hash) {
    return <span className="text-text-muted font-mono text-xs">—</span>;
  }

  const displayHash =
    fullWidth || hash.length <= prefixLength + suffixLength + 3
      ? hash
      : `${hash.slice(0, prefixLength)}...${hash.slice(-suffixLength)}`;

  const handleCopy = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    navigator.clipboard.writeText(hash);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <span className="inline-flex items-center gap-1.5 font-mono text-xs bg-canvas-subtle border border-surface-border rounded-md px-2 py-1 text-brand">
      {label && <span className="text-text-secondary font-sans font-semibold">{label}:</span>}
      <span className="break-all font-medium">{displayHash}</span>
      <button
        type="button"
        onClick={handleCopy}
        aria-label={`Copy ${label || 'hash'} ${hash}`}
        title="Copy full cryptographic value"
        className="min-w-[24px] min-h-[24px] inline-flex items-center justify-center rounded hover:bg-slate-200 text-text-secondary hover:text-text-primary transition-colors"
      >
        {copied ? (
          <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
        ) : (
          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
        )}
      </button>
    </span>
  );
}
