'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Search, ArrowRight, Loader2, AlertCircle } from 'lucide-react';

interface UniversalSearchBarProps {
  compact?: boolean;
  initialQuery?: string;
}

export function UniversalSearchBar({
  compact = false,
  initialQuery = '',
}: UniversalSearchBarProps) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const [isSearching, setIsSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) {
      setError('Enter a block number, SHA-256 document hash, ballot receipt token, extrinsic hash, or HOA name.');
      return;
    }

    setError(null);
    setIsSearching(true);

    try {
      // Fast client-side routing for pure block height numbers
      if (/^\d{1,12}$/.test(trimmed)) {
        router.push(`/blocks/${trimmed}`);
        return;
      }

      const res = await fetch(`/api/explorer/search?q=${encodeURIComponent(trimmed)}`);
      const data = await res.json();

      if (res.ok && data.redirectUrl) {
        router.push(data.redirectUrl);
      } else {
        setError(data.error || 'Could not resolve query. Try searching the HOA Registry or Block Explorer.');
      }
    } catch {
      setError('Network error while resolving search query.');
    } finally {
      setIsSearching(false);
    }
  };

  return (
    <div className="w-full">
      <form onSubmit={handleSearch} role="search" aria-label="Universal Blockchain & Audit Search">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <div className="relative flex-1">
            <label
              htmlFor={compact ? 'header-smart-search' : 'hero-smart-search'}
              className="sr-only"
            >
              Search by SHA-256 Hash, Ballot Receipt Token, Block Number, Extrinsic Hash, or HOA Name
            </label>
            <Search
              className="w-4 h-4 text-text-secondary absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id={compact ? 'header-smart-search' : 'hero-smart-search'}
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                if (error) setError(null);
              }}
              placeholder={
                compact
                  ? 'Search block #, AQ-FL-0064 charter ID, 0x hash, or ballot receipt...'
                  : 'Paste 32-byte SHA-256 hash (0x...), Charter ID (e.g. AQ-FL-0064), ballot receipt, block #, or exact HOA name...'
              }
              className={`w-full pl-10 pr-4 bg-surface text-text-primary border border-surface-border rounded-lg font-mono ${
                compact ? 'py-2 text-xs min-h-[40px]' : 'py-3 text-sm min-h-[46px]'
              }`}
            />
          </div>

          <button
            type="submit"
            disabled={isSearching}
            className={`btn btn-primary shrink-0 ${
              compact ? 'min-h-[40px] px-4 text-xs' : 'min-h-[46px] px-6 text-sm'
            }`}
          >
            {isSearching ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                <span>Resolving...</span>
              </>
            ) : (
              <>
                <span>Inspect Ledger</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </>
            )}
          </button>
        </div>
      </form>

      {error && (
        <div
          role="alert"
          aria-live="assertive"
          className="mt-2 flex items-center gap-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}
