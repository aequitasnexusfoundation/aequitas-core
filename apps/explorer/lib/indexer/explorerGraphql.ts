/**
 * Server-Side Subsquid GraphQL Client & Input Validators for Aequitas Nexus Explorer
 *
 * Security Guarantees (mandatory-secure-web-skills):
 * 1. BFF Pattern: Runs server-side in Next.js Route Handlers / Server Components so
 *    INDEXER_SECRET is never sent to the browser.
 * 2. Parameterized GraphQL Queries: All user inputs are passed strictly via GraphQL
 *    variables ($where, $limit, $offset, $hash, $token) and validated against allow-lists.
 * 3. Caching: Responses are cached for 6 seconds matching the Substrate block time.
 */

import {
  formatCharterId,
  formatReferendumDocketId,
  formatShieldedReferendumTitle,
  computeCharterNameHash,
  computeReferendumDocketHash,
  isPublicTransparencyOptIn,
  scrubCivicText,
  scrubEventDetailsJson,
  parseCharterIdInput,
  parseReferendumDocketInput,
  normalizeAssociationNameForHash,
} from '@/lib/privacy/charterAnonymizer';

// Enforce server-only execution so INDEXER_SECRET and server GraphQL logic never ship to browsers
if (typeof window !== 'undefined') {
  throw new Error('explorerGraphql.ts is server-only and must not be imported in client bundles.');
}

const INDEXER_URL =
  process.env.INDEXER_GRAPHQL_URL || 'http://127.0.0.1:4350/graphql';

// ============================================================================
// Input Validation Allow-Lists & Rate Limiter
// ============================================================================

export function isValid32ByteHex(val: string): boolean {
  const clean = val.trim();
  return /^(0x)?[a-fA-F0-9]{64}$/.test(clean);
}

export function normalize32ByteHex(val: string): string {
  const clean = val.trim().toLowerCase();
  return clean.startsWith('0x') ? clean : `0x${clean}`;
}

export function isValidBlockHeight(val: string): boolean {
  return /^\d{1,12}$/.test(val.trim());
}

export function sanitizeSearchTerm(val: string, maxLen = 128): string {
  return val
    .trim()
    .slice(0, maxLen)
    .replace(/[^\w\s\-.,#:/@()]/g, '');
}

export function clampPagination(
  pageRaw?: string | number | null,
  limitRaw?: string | number | null,
  defaultLimit = 20,
  maxLimit = 100
): { page: number; limit: number; offset: number } {
  const page = Math.max(1, Math.min(10000, parseInt(String(pageRaw || '1'), 10) || 1));
  const limit = Math.max(
    1,
    Math.min(maxLimit, parseInt(String(limitRaw || defaultLimit), 10) || defaultLimit)
  );
  const offset = (page - 1) * limit;
  return { page, limit, offset };
}

// Bounded in-memory sliding-window rate limiter per IP for BFF endpoints
// (Primary edge rate limiting is enforced by Cloudflare WAF.)
const MAX_RATE_LIMIT_ENTRIES = 10_000;
const rateLimitStore = new Map<string, { count: number; resetAt: number }>();

/**
 * Extracts the trusted client IP behind Cloudflare + Cloud Run.
 * Prefers `cf-connecting-ip` (authenticated via Cloudflare origin lock),
 * falling back to the rightmost non-empty hop in `x-forwarded-for`.
 */
export function getTrustedClientIp(request: Request): string {
  const cfIp = request.headers.get('cf-connecting-ip')?.trim();
  if (cfIp && cfIp.length <= 64) {
    return cfIp;
  }
  const xff = request.headers.get('x-forwarded-for');
  if (xff) {
    const hops = xff
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (hops.length > 0) {
      return hops[hops.length - 1].slice(0, 64);
    }
  }
  return '127.0.0.1';
}

export function checkRateLimit(
  clientKey: string,
  maxRequests = 120,
  windowMs = 60_000
): { allowed: boolean; remaining: number } {
  const now = Date.now();
  const record = rateLimitStore.get(clientKey);
  if (!record || now > record.resetAt) {
    if (rateLimitStore.size >= MAX_RATE_LIMIT_ENTRIES) {
      // Sweep expired entries first; if still full, evict oldest insertion (Map preserves order)
      for (const [key, val] of rateLimitStore.entries()) {
        if (now > val.resetAt) {
          rateLimitStore.delete(key);
        }
      }
      while (rateLimitStore.size >= MAX_RATE_LIMIT_ENTRIES) {
        const oldestKey = rateLimitStore.keys().next().value;
        if (oldestKey === undefined) break;
        rateLimitStore.delete(oldestKey);
      }
    }
    rateLimitStore.set(clientKey, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: maxRequests - 1 };
  }
  record.count += 1;
  if (record.count > maxRequests) {
    return { allowed: false, remaining: 0 };
  }
  return { allowed: true, remaining: maxRequests - record.count };
}

// ============================================================================
// Subsquid Entity Interfaces (matching apps/indexer/schema.graphql)
// ============================================================================

export interface IndexedAssociation {
  id: string;
  haoId: number;
  name: string;
  chainCharterId?: string;
  charterHash?: string;
  isAnonymized?: boolean;
  jurisdiction: string;
  bylawsHash: string;
  ccrHash: string;
  totalParcels: number;
  creator: string;
  createdAtBlock: number;
  createdAtTimestamp: string;
}

export async function anonymizeIndexedAssociation(
  assoc: IndexedAssociation
): Promise<IndexedAssociation> {
  const optIn = isPublicTransparencyOptIn(assoc.haoId);
  const chainCharterId = formatCharterId(assoc.haoId, assoc.jurisdiction);
  const charterHash = await computeCharterNameHash(assoc.haoId, assoc.name);

  return {
    ...assoc,
    chainCharterId,
    charterHash,
    isAnonymized: !optIn,
    name: optIn ? assoc.name : `Charter ${chainCharterId}`,
  };
}

export function anonymizeStateChangeEvent(
  evt: IndexedStateChangeEvent
): IndexedStateChangeEvent {
  const rawName = evt.association?.name;
  const optIn = isPublicTransparencyOptIn(evt.haoId);
  const chainCharterId = formatCharterId(evt.haoId, 'FL');

  return {
    ...evt,
    description: scrubCivicText(evt.description, rawName, evt.haoId, 'FL'),
    detailsJson: scrubEventDetailsJson(evt.detailsJson, evt.haoId, evt.subjectId),
    association: evt.association
      ? {
          ...evt.association,
          name: optIn ? evt.association.name : `Charter ${chainCharterId}`,
        }
      : null,
  };
}

export async function anonymizeIndexedReferendum(
  ref: IndexedReferendum
): Promise<IndexedReferendum> {
  const optIn = isPublicTransparencyOptIn(ref.haoId);
  const docketId = formatReferendumDocketId(ref.haoId, ref.referendumId);
  const docketHash = await computeReferendumDocketHash(ref.referendumId, ref.title);
  const charterId = formatCharterId(ref.haoId, ref.association?.jurisdiction);

  return {
    ...ref,
    docketId,
    docketHash,
    isAnonymized: !optIn,
    title: optIn
      ? ref.title
      : formatShieldedReferendumTitle(ref.haoId, ref.referendumId, ref.trackId),
    association: ref.association
      ? {
          ...ref.association,
          name: optIn ? ref.association.name : `Charter ${charterId}`,
        }
      : null,
  };
}

export interface IndexedTrackConfig {
  id: string;
  haoId: number;
  trackId: number;
  name: string;
  minQuorumPpm: number;
  minApprovalPpm: number;
  votingPeriodBlocks: number;
  privacyMode: string;
  updatedAtBlock: number;
  updatedAtTimestamp: string;
}

export interface IndexedReferendum {
  id: string;
  referendumId: number;
  haoId: number;
  trackId: number;
  title: string;
  docketId?: string;
  docketHash?: string;
  isAnonymized?: boolean;
  status: string;
  submitter: string;
  createdAtBlock: number;
  createdAtTimestamp: string;
  votingEndsAt: string;
  ayesTally: string;
  naysTally: string;
  abstainTally: string;
  totalVotes: number;
  passed?: boolean | null;
  certifiedAtBlock?: number | null;
  certifiedAtTimestamp?: string | null;
  association?: {
    id: string;
    haoId: number;
    name: string;
    jurisdiction: string;
    totalParcels: number;
  } | null;
}

export interface IndexedSecretBallot {
  id: string;
  nullifier: string;
  commitment: string;
  extrinsicHash?: string | null;
  blockNumber: number;
  timestamp: string;
  referendum: {
    id: string;
    referendumId: number;
    haoId: number;
    trackId: number;
    title: string;
    docketId?: string;
    docketHash?: string;
    isAnonymized?: boolean;
    status: string;
    totalVotes: number;
    ayesTally: string;
    naysTally: string;
    abstainTally: string;
    passed?: boolean | null;
    certifiedAtBlock?: number | null;
    certifiedAtTimestamp?: string | null;
  };
}

export interface IndexedVoteRecord {
  id: string;
  voter: string;
  vote: boolean;
  weight: string;
  extrinsicHash?: string | null;
  blockNumber: number;
  timestamp: string;
  referendum?: {
    id: string;
    referendumId: number;
    haoId: number;
    title: string;
    status: string;
  };
}

export interface IndexedAnchoredRecord {
  id: string;
  haoId: number;
  recordId: string;
  documentHash: string;
  category: string;
  submitter: string;
  supersededByRecordId?: string | null;
  isSuperseded: boolean;
  extrinsicHash?: string | null;
  blockNumber: number;
  timestamp: string;
}

export interface IndexedDocument {
  id: string;
  docType: string;
  contentHash: string;
  storageUri?: string | null;
  uploadedBy: string;
  blockNumber: number;
  timestamp: string;
  association?: {
    id: string;
    haoId: number;
    name: string;
    jurisdiction: string;
  } | null;
}

export interface IndexedStateChangeEvent {
  id: string;
  haoId: number;
  pallet: string;
  eventName: string;
  subjectType: string;
  subjectId: string;
  caller: string;
  description: string;
  detailsJson?: string | null;
  extrinsicHash?: string | null;
  blockNumber: number;
  timestamp: string;
  association?: {
    id: string;
    haoId: number;
    name: string;
  } | null;
}

// ============================================================================
// Core GraphQL Executor
// ============================================================================

export async function executeSubsquidQuery<T>(
  query: string,
  variables: Record<string, unknown> = {},
  revalidateSeconds = 6
): Promise<T | null> {
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    const secret = process.env.INDEXER_SECRET;
    if (secret) {
      headers['x-indexer-secret'] = secret;
    }

    const res = await fetch(INDEXER_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify({ query, variables }),
      next: { revalidate: revalidateSeconds },
    });

    if (!res.ok) {
      console.warn(`[Explorer GraphQL] HTTP ${res.status} from ${INDEXER_URL}`);
      return null;
    }

    const json = await res.json();
    if (json.errors && json.errors.length > 0) {
      console.warn('[Explorer GraphQL] Query errors:', json.errors[0]?.message);
      return null;
    }

    return json.data as T;
  } catch (err: any) {
    console.warn('[Explorer GraphQL] Unreachable indexer (RPC fallback active):', err?.message || err);
    return null;
  }
}

// ============================================================================
// High-Level Explorer Queries
// ============================================================================

export interface ExplorerOverviewStats {
  totalCommunities: number;
  totalDocumentsAnchored: number;
  totalReferenda: number;
  totalSecretBallots: number;
  totalStateEvents: number;
  recentEvents: IndexedStateChangeEvent[];
}

export async function fetchExplorerOverview(limit = 15): Promise<ExplorerOverviewStats> {
  const query = `
    query ExplorerOverview($limit: Int!) {
      associationsConnection(orderBy: haoId_ASC) {
        totalCount
      }
      anchoredRecordsConnection(orderBy: blockNumber_DESC) {
        totalCount
      }
      documentsConnection(orderBy: blockNumber_DESC) {
        totalCount
      }
      referendumsConnection(orderBy: referendumId_DESC) {
        totalCount
      }
      secretBallotRecordsConnection(orderBy: blockNumber_DESC) {
        totalCount
      }
      stateChangeEventsConnection(orderBy: blockNumber_DESC) {
        totalCount
      }
      stateChangeEvents(orderBy: blockNumber_DESC, limit: $limit) {
        id
        haoId
        pallet
        eventName
        subjectType
        subjectId
        caller
        description
        detailsJson
        extrinsicHash
        blockNumber
        timestamp
        association {
          id
          haoId
          name
        }
      }
    }
  `;

  const data = await executeSubsquidQuery<{
    associationsConnection: { totalCount: number };
    anchoredRecordsConnection: { totalCount: number };
    documentsConnection: { totalCount: number };
    referendumsConnection: { totalCount: number };
    secretBallotRecordsConnection: { totalCount: number };
    stateChangeEventsConnection: { totalCount: number };
    stateChangeEvents: IndexedStateChangeEvent[];
  }>(query, { limit });

  const anchoredCount = data?.anchoredRecordsConnection?.totalCount ?? 0;
  const docCount = data?.documentsConnection?.totalCount ?? 0;

  return {
    totalCommunities: data?.associationsConnection?.totalCount ?? 0,
    totalDocumentsAnchored: anchoredCount + docCount,
    totalReferenda: data?.referendumsConnection?.totalCount ?? 0,
    totalSecretBallots: data?.secretBallotRecordsConnection?.totalCount ?? 0,
    totalStateEvents: data?.stateChangeEventsConnection?.totalCount ?? 0,
    recentEvents: (data?.stateChangeEvents || []).map(anonymizeStateChangeEvent),
  };
}

export async function fetchAssociationsDirectory(
  search?: string,
  jurisdiction?: string,
  limit = 50,
  offset = 0
): Promise<{ associations: IndexedAssociation[]; totalCount: number }> {
  const conditions: any[] = [];
  const rawSearch = (search || '').trim();
  const parsedCharterId = parseCharterIdInput(rawSearch);
  const numericOnly = /^\d{1,8}$/.test(rawSearch) ? parseInt(rawSearch, 10) : null;
  const targetHaoId = parsedCharterId ?? numericOnly;

  if (targetHaoId !== null) {
    conditions.push({ haoId_eq: targetHaoId });
  }

  if (jurisdiction && jurisdiction !== 'ALL') {
    conditions.push({ jurisdiction_containsInsensitive: sanitizeSearchTerm(jurisdiction, 64) });
  }

  const where =
    conditions.length === 1
      ? conditions[0]
      : conditions.length > 1
        ? { AND: conditions }
        : undefined;

  const query = `
    query GetAssociations($where: AssociationWhereInput, $limit: Int!, $offset: Int!) {
      associations(where: $where, orderBy: haoId_ASC, limit: $limit, offset: $offset) {
        id
        haoId
        name
        jurisdiction
        bylawsHash
        ccrHash
        totalParcels
        creator
        createdAtBlock
        createdAtTimestamp
      }
      associationsConnection(where: $where, orderBy: haoId_ASC) {
        totalCount
      }
    }
  `;

  const data = await executeSubsquidQuery<{
    associations: IndexedAssociation[];
    associationsConnection: { totalCount: number };
  }>(query, { where, limit: rawSearch && targetHaoId === null ? 100 : limit, offset: rawSearch && targetHaoId === null ? 0 : offset });

  const rawList = data?.associations || [];
  const anonymizedList = await Promise.all(rawList.map(anonymizeIndexedAssociation));

  // If the user searched by exact legal name or 0x charterHash (rather than AQ-FL-XXXX),
  // only match exact normalized legal name or exact 32-byte hash (anti-enumeration).
  if (rawSearch && targetHaoId === null) {
    const normalizedTargetName = normalizeAssociationNameForHash(rawSearch);
    const lowerSearch = rawSearch.toLowerCase();

    const exactMatches: IndexedAssociation[] = [];
    for (let i = 0; i < rawList.length; i++) {
      const rawAssoc = rawList[i];
      const anonAssoc = anonymizedList[i];
      const isExactNameMatch =
        normalizedTargetName.length >= 4 &&
        normalizeAssociationNameForHash(rawAssoc.name) === normalizedTargetName;
      const isHashMatch =
        lowerSearch.startsWith('0x') &&
        lowerSearch.length >= 10 &&
        (anonAssoc.charterHash?.toLowerCase() === lowerSearch ||
          rawAssoc.bylawsHash?.toLowerCase() === lowerSearch ||
          rawAssoc.ccrHash?.toLowerCase() === lowerSearch);

      if (isExactNameMatch || isHashMatch) {
        exactMatches.push(anonAssoc);
      }
    }

    return {
      associations: exactMatches,
      totalCount: exactMatches.length,
    };
  }

  return {
    associations: anonymizedList,
    totalCount: data?.associationsConnection?.totalCount ?? 0,
  };
}

export async function fetchAssociationDetail(haoId: number): Promise<{
  association: IndexedAssociation | null;
  tracks: IndexedTrackConfig[];
  documents: IndexedDocument[];
  anchoredRecords: IndexedAnchoredRecord[];
  referenda: IndexedReferendum[];
  recentEvents: IndexedStateChangeEvent[];
  indexedParcelCount: number;
}> {
  // Split into two lightweight queries so we stay well below squid-graphql-server --max-response-size 1000
  const coreQuery = `
    query GetAssociationCore($haoId: Int!) {
      associations(where: { haoId_eq: $haoId }, limit: 1) {
        id
        haoId
        name
        jurisdiction
        bylawsHash
        ccrHash
        totalParcels
        creator
        createdAtBlock
        createdAtTimestamp
      }
      parcelsConnection(where: { haoId_eq: $haoId }, orderBy: id_ASC) {
        totalCount
      }
      trackConfigs(where: { haoId_eq: $haoId }, orderBy: trackId_ASC, limit: 10) {
        id
        haoId
        trackId
        name
        minQuorumPpm
        minApprovalPpm
        votingPeriodBlocks
        privacyMode
        updatedAtBlock
        updatedAtTimestamp
      }
      referendums(where: { haoId_eq: $haoId }, orderBy: referendumId_DESC, limit: 15) {
        id
        referendumId
        haoId
        trackId
        title
        status
        submitter
        createdAtBlock
        createdAtTimestamp
        votingEndsAt
        ayesTally
        naysTally
        abstainTally
        totalVotes
        passed
        certifiedAtBlock
        certifiedAtTimestamp
      }
    }
  `;

  const recordsQuery = `
    query GetAssociationRecords($haoId: Int!) {
      documents(where: { association: { haoId_eq: $haoId } }, orderBy: blockNumber_DESC, limit: 15) {
        id
        docType
        contentHash
        storageUri
        uploadedBy
        blockNumber
        timestamp
      }
      anchoredRecords(where: { haoId_eq: $haoId }, orderBy: blockNumber_DESC, limit: 15) {
        id
        haoId
        recordId
        documentHash
        category
        submitter
        supersededByRecordId
        isSuperseded
        extrinsicHash
        blockNumber
        timestamp
      }
      stateChangeEvents(where: { haoId_eq: $haoId }, orderBy: blockNumber_DESC, limit: 20) {
        id
        haoId
        pallet
        eventName
        subjectType
        subjectId
        caller
        description
        detailsJson
        extrinsicHash
        blockNumber
        timestamp
      }
    }
  `;

  const [coreData, recordsData] = await Promise.all([
    executeSubsquidQuery<{
      associations: IndexedAssociation[];
      parcelsConnection: { totalCount: number };
      trackConfigs: IndexedTrackConfig[];
      referendums: IndexedReferendum[];
    }>(coreQuery, { haoId }),
    executeSubsquidQuery<{
      documents: IndexedDocument[];
      anchoredRecords: IndexedAnchoredRecord[];
      stateChangeEvents: IndexedStateChangeEvent[];
    }>(recordsQuery, { haoId }),
  ]);

  const rawAssoc = coreData?.associations?.[0] || null;
  const anonymizedAssoc = rawAssoc ? await anonymizeIndexedAssociation(rawAssoc) : null;
  const anonymizedReferenda = await Promise.all(
    (coreData?.referendums || []).map(anonymizeIndexedReferendum)
  );
  const scrubbedEvents = (recordsData?.stateChangeEvents || []).map((ev) => ({
    ...ev,
    description: scrubCivicText(ev.description, rawAssoc?.name, haoId, rawAssoc?.jurisdiction),
    detailsJson: scrubEventDetailsJson(ev.detailsJson, haoId, ev.subjectId),
  }));

  return {
    association: anonymizedAssoc,
    tracks: coreData?.trackConfigs || [],
    documents: recordsData?.documents || [],
    anchoredRecords: recordsData?.anchoredRecords || [],
    referenda: anonymizedReferenda,
    recentEvents: scrubbedEvents,
    indexedParcelCount: coreData?.parcelsConnection?.totalCount ?? 0,
  };
}

export async function fetchReferendaList(
  haoId?: number,
  status?: string,
  limit = 25,
  offset = 0,
  search?: string
): Promise<{ referenda: IndexedReferendum[]; totalCount: number }> {
  const conditions: any[] = [];
  const rawSearch = (search || '').trim();
  const parsedDocket = parseReferendumDocketInput(rawSearch);
  const parsedCharterHao = parseCharterIdInput(rawSearch);
  const numericOnly = /^\d{1,8}$/.test(rawSearch) ? parseInt(rawSearch, 10) : null;

  if (haoId && haoId > 0) {
    conditions.push({ haoId_eq: haoId });
  } else if (parsedCharterHao !== null) {
    conditions.push({ haoId_eq: parsedCharterHao });
  } else if (parsedDocket?.haoId) {
    conditions.push({ haoId_eq: parsedDocket.haoId });
  }

  if (parsedDocket) {
    conditions.push({ referendumId_eq: parsedDocket.referendumId });
  } else if (numericOnly !== null) {
    conditions.push({ referendumId_eq: numericOnly });
  }

  if (status && status !== 'ALL') {
    conditions.push({ status_containsInsensitive: sanitizeSearchTerm(status, 32) });
  }

  const where =
    conditions.length === 1
      ? conditions[0]
      : conditions.length > 1
        ? { AND: conditions }
        : undefined;

  const isFreeformTitleOrHashSearch =
    Boolean(rawSearch) && !parsedDocket && parsedCharterHao === null && numericOnly === null;

  const query = `
    query GetReferendaList($where: ReferendumWhereInput, $limit: Int!, $offset: Int!) {
      referendums(where: $where, orderBy: createdAtBlock_DESC, limit: $limit, offset: $offset) {
        id
        referendumId
        haoId
        trackId
        title
        status
        submitter
        createdAtBlock
        createdAtTimestamp
        votingEndsAt
        ayesTally
        naysTally
        abstainTally
        totalVotes
        passed
        certifiedAtBlock
        certifiedAtTimestamp
        association {
          id
          haoId
          name
          jurisdiction
          totalParcels
        }
      }
      referendumsConnection(where: $where, orderBy: createdAtBlock_DESC) {
        totalCount
      }
    }
  `;

  const data = await executeSubsquidQuery<{
    referendums: IndexedReferendum[];
    referendumsConnection: { totalCount: number };
  }>(query, {
    where,
    limit: isFreeformTitleOrHashSearch ? 50 : limit,
    offset: isFreeformTitleOrHashSearch ? 0 : offset,
  });

  const rawRefs = data?.referendums || [];
  const anonymizedReferenda = await Promise.all(rawRefs.map(anonymizeIndexedReferendum));

  // If user searched by exact proposal title or 0x docketHash, match strictly (anti-scraper)
  if (isFreeformTitleOrHashSearch) {
    const normalizedTargetTitle = normalizeAssociationNameForHash(rawSearch);
    const lowerSearch = rawSearch.toLowerCase();

    const matched: IndexedReferendum[] = [];
    for (let i = 0; i < rawRefs.length; i++) {
      const rawR = rawRefs[i];
      const anonR = anonymizedReferenda[i];
      const isExactTitleMatch =
        normalizedTargetTitle.length >= 4 &&
        normalizeAssociationNameForHash(rawR.title) === normalizedTargetTitle;
      const isDocketHashMatch =
        lowerSearch.startsWith('0x') &&
        lowerSearch.length >= 10 &&
        anonR.docketHash?.toLowerCase() === lowerSearch;

      if (isExactTitleMatch || isDocketHashMatch) {
        matched.push(anonR);
      }
    }

    return {
      referenda: matched,
      totalCount: matched.length,
    };
  }

  return {
    referenda: anonymizedReferenda,
    totalCount: data?.referendumsConnection?.totalCount ?? 0,
  };
}

export async function fetchReferendumDetail(idOrRefId: string): Promise<{
  referendum: IndexedReferendum | null;
  trackConfig: IndexedTrackConfig | null;
  secretBallots: IndexedSecretBallot[];
  publicVotes: IndexedVoteRecord[];
  paperBatches: IndexedAnchoredRecord[];
}> {
  const isCompositeId = idOrRefId.includes('-');
  const numericRefId = !isCompositeId && /^\d+$/.test(idOrRefId) ? parseInt(idOrRefId, 10) : null;

  const where = isCompositeId
    ? { id_eq: sanitizeSearchTerm(idOrRefId, 64) }
    : numericRefId !== null
      ? { referendumId_eq: numericRefId }
      : { id_eq: sanitizeSearchTerm(idOrRefId, 64) };

  const query = `
    query GetReferendumByWhere($where: ReferendumWhereInput) {
      referendums(where: $where, limit: 1) {
        id
        referendumId
        haoId
        trackId
        title
        status
        submitter
        createdAtBlock
        createdAtTimestamp
        votingEndsAt
        ayesTally
        naysTally
        abstainTally
        totalVotes
        passed
        certifiedAtBlock
        certifiedAtTimestamp
        association {
          id
          haoId
          name
          jurisdiction
          totalParcels
        }
      }
    }
  `;

  const refData = await executeSubsquidQuery<{ referendums: IndexedReferendum[] }>(query, { where });
  const rawRef = refData?.referendums?.[0] || null;
  const referendum = rawRef ? await anonymizeIndexedReferendum(rawRef) : null;

  if (!referendum) {
    return {
      referendum: null,
      trackConfig: null,
      secretBallots: [],
      publicVotes: [],
      paperBatches: [],
    };
  }

  const subQuery = `
    query GetReferendumSubRecords($refEntityId: String!, $haoId: Int!, $trackId: Int!) {
      trackConfigs(where: { haoId_eq: $haoId, trackId_eq: $trackId }, limit: 1) {
        id
        haoId
        trackId
        name
        minQuorumPpm
        minApprovalPpm
        votingPeriodBlocks
        privacyMode
        updatedAtBlock
        updatedAtTimestamp
      }
      secretBallotRecords(where: { referendum: { id_eq: $refEntityId } }, orderBy: blockNumber_DESC, limit: 30) {
        id
        nullifier
        commitment
        extrinsicHash
        blockNumber
        timestamp
      }
      voteRecords(where: { referendum: { id_eq: $refEntityId } }, orderBy: blockNumber_DESC, limit: 30) {
        id
        voter
        vote
        weight
        extrinsicHash
        blockNumber
        timestamp
      }
      anchoredRecords(where: { haoId_eq: $haoId, category_eq: "ElectionRecord" }, orderBy: blockNumber_DESC, limit: 15) {
        id
        haoId
        recordId
        documentHash
        category
        submitter
        supersededByRecordId
        isSuperseded
        extrinsicHash
        blockNumber
        timestamp
      }
    }
  `;

  const subData = await executeSubsquidQuery<{
    trackConfigs: IndexedTrackConfig[];
    secretBallotRecords: any[];
    voteRecords: IndexedVoteRecord[];
    anchoredRecords: IndexedAnchoredRecord[];
  }>(subQuery, {
    refEntityId: referendum.id,
    haoId: referendum.haoId,
    trackId: referendum.trackId,
  });

  return {
    referendum,
    trackConfig: subData?.trackConfigs?.[0] || null,
    secretBallots: (subData?.secretBallotRecords || []).map((b) => ({
      ...b,
      referendum,
    })),
    publicVotes: subData?.voteRecords || [],
    paperBatches: subData?.anchoredRecords || [],
  };
}

export async function verifyDocumentHashInIndexer(rawHash: string): Promise<{
  found: boolean;
  anchoredRecords: IndexedAnchoredRecord[];
  governingDocuments: IndexedDocument[];
  association: IndexedAssociation | null;
}> {
  if (!isValid32ByteHex(rawHash)) {
    return { found: false, anchoredRecords: [], governingDocuments: [], association: null };
  }

  const normalized = normalize32ByteHex(rawHash);
  const withoutPrefix = normalized.slice(2);

  const query = `
    query VerifyDocHash($h1: String!, $h2: String!) {
      anchoredRecords(
        where: {
          OR: [
            { documentHash_eq: $h1 },
            { documentHash_eq: $h2 },
            { recordId_eq: $h1 }
          ]
        },
        orderBy: blockNumber_DESC,
        limit: 10
      ) {
        id
        haoId
        recordId
        documentHash
        category
        submitter
        supersededByRecordId
        isSuperseded
        extrinsicHash
        blockNumber
        timestamp
      }
      documents(
        where: {
          OR: [
            { contentHash_eq: $h1 },
            { contentHash_eq: $h2 }
          ]
        },
        orderBy: blockNumber_DESC,
        limit: 10
      ) {
        id
        docType
        contentHash
        storageUri
        uploadedBy
        blockNumber
        timestamp
        association {
          id
          haoId
          name
          jurisdiction
        }
      }
    }
  `;

  const data = await executeSubsquidQuery<{
    anchoredRecords: IndexedAnchoredRecord[];
    documents: IndexedDocument[];
  }>(query, { h1: normalized, h2: withoutPrefix });

  const anchoredRecords = data?.anchoredRecords || [];
  const governingDocuments = data?.documents || [];

  let association: IndexedAssociation | null = null;
  const haoId =
    anchoredRecords[0]?.haoId || governingDocuments[0]?.association?.haoId || null;

  if (haoId) {
    const assocData = await executeSubsquidQuery<{ associations: IndexedAssociation[] }>(
      `query GetAssoc($haoId: Int!) {
        associations(where: { haoId_eq: $haoId }, limit: 1) {
          id
          haoId
          name
          jurisdiction
          bylawsHash
          ccrHash
          totalParcels
          creator
          createdAtBlock
          createdAtTimestamp
        }
      }`,
      { haoId }
    );
    const rawFoundAssoc = assocData?.associations?.[0] || null;
    association = rawFoundAssoc ? await anonymizeIndexedAssociation(rawFoundAssoc) : null;
  }

  const anonymizedGovDocs = governingDocuments.map((d) => ({
    ...d,
    association: d.association
      ? {
          ...d.association,
          name: isPublicTransparencyOptIn(d.association.haoId)
            ? d.association.name
            : `Charter ${formatCharterId(d.association.haoId, d.association.jurisdiction)}`,
        }
      : null,
  }));

  return {
    found: anchoredRecords.length > 0 || governingDocuments.length > 0,
    anchoredRecords,
    governingDocuments: anonymizedGovDocs,
    association,
  };
}

export async function verifyBallotReceiptInIndexer(rawReceipt: string): Promise<{
  found: boolean;
  secretBallot: IndexedSecretBallot | null;
  trackConfig: IndexedTrackConfig | null;
  association: IndexedAssociation | null;
  paperBatches: IndexedAnchoredRecord[];
}> {
  const clean = (rawReceipt || '').trim();
  if (!isValid32ByteHex(clean)) {
    return {
      found: false,
      secretBallot: null,
      trackConfig: null,
      association: null,
      paperBatches: [],
    };
  }

  const normalized = normalize32ByteHex(clean);
  const withoutPrefix = normalized.slice(2);

  const query = `
    query VerifyBallotReceipt($token: String!, $raw: String!) {
      secretBallotRecords(
        where: {
          OR: [
            { nullifier_eq: $token },
            { commitment_eq: $token },
            { nullifier_eq: $raw },
            { commitment_eq: $raw },
            { extrinsicHash_eq: $token }
          ]
        },
        orderBy: blockNumber_DESC,
        limit: 1
      ) {
        id
        nullifier
        commitment
        extrinsicHash
        blockNumber
        timestamp
        referendum {
          id
          referendumId
          haoId
          trackId
          title
          status
          totalVotes
          ayesTally
          naysTally
          abstainTally
          passed
          certifiedAtBlock
          certifiedAtTimestamp
        }
      }
    }
  `;

  const data = await executeSubsquidQuery<{ secretBallotRecords: IndexedSecretBallot[] }>(
    query,
    { token: normalized, raw: withoutPrefix }
  );

  const secretBallot = data?.secretBallotRecords?.[0] || null;
  if (!secretBallot) {
    return {
      found: false,
      secretBallot: null,
      trackConfig: null,
      association: null,
      paperBatches: [],
    };
  }

  const haoId = secretBallot.referendum.haoId;
  const trackId = secretBallot.referendum.trackId;

  const contextQuery = `
    query GetBallotContext($haoId: Int!, $trackId: Int!) {
      associations(where: { haoId_eq: $haoId }, limit: 1) {
        id
        haoId
        name
        jurisdiction
        bylawsHash
        ccrHash
        totalParcels
        creator
        createdAtBlock
        createdAtTimestamp
      }
      trackConfigs(where: { haoId_eq: $haoId, trackId_eq: $trackId }, limit: 1) {
        id
        haoId
        trackId
        name
        minQuorumPpm
        minApprovalPpm
        votingPeriodBlocks
        privacyMode
        updatedAtBlock
        updatedAtTimestamp
      }
      anchoredRecords(
        where: { haoId_eq: $haoId, category_eq: "ElectionRecord" },
        orderBy: blockNumber_DESC,
        limit: 10
      ) {
        id
        haoId
        recordId
        documentHash
        category
        submitter
        supersededByRecordId
        isSuperseded
        extrinsicHash
        blockNumber
        timestamp
      }
    }
  `;

  const ctxData = await executeSubsquidQuery<{
    associations: IndexedAssociation[];
    trackConfigs: IndexedTrackConfig[];
    anchoredRecords: IndexedAnchoredRecord[];
  }>(contextQuery, { haoId, trackId });

  const rawCtxAssoc = ctxData?.associations?.[0] || null;
  const anonymizedCtxAssoc = rawCtxAssoc ? await anonymizeIndexedAssociation(rawCtxAssoc) : null;
  const optIn = isPublicTransparencyOptIn(haoId);
  const docketId = formatReferendumDocketId(haoId, secretBallot.referendum.referendumId);
  const docketHash = await computeReferendumDocketHash(
    secretBallot.referendum.referendumId,
    secretBallot.referendum.title
  );

  return {
    found: true,
    secretBallot: {
      ...secretBallot,
      referendum: {
        ...secretBallot.referendum,
        docketId,
        docketHash,
        isAnonymized: !optIn,
        title: optIn
          ? secretBallot.referendum.title
          : formatShieldedReferendumTitle(
              haoId,
              secretBallot.referendum.referendumId,
              secretBallot.referendum.trackId
            ),
      },
    },
    trackConfig: ctxData?.trackConfigs?.[0] || null,
    association: anonymizedCtxAssoc,
    paperBatches: ctxData?.anchoredRecords || [],
  };
}

export async function fetchEventsByExtrinsicOrBlock(params: {
  extrinsicHash?: string;
  blockNumber?: number;
}): Promise<{
  stateEvents: IndexedStateChangeEvent[];
  anchoredRecords: IndexedAnchoredRecord[];
  secretBallots: IndexedSecretBallot[];
  publicVotes: IndexedVoteRecord[];
}> {
  if (params.extrinsicHash && isValid32ByteHex(params.extrinsicHash)) {
    const txHash = normalize32ByteHex(params.extrinsicHash);
    const query = `
      query GetByExtrinsicHash($txHash: String!) {
        stateChangeEvents(where: { extrinsicHash_containsInsensitive: $txHash }, orderBy: blockNumber_DESC, limit: 25) {
          id
          haoId
          pallet
          eventName
          subjectType
          subjectId
          caller
          description
          detailsJson
          extrinsicHash
          blockNumber
          timestamp
          association {
            id
            haoId
            name
          }
        }
        anchoredRecords(where: { extrinsicHash_containsInsensitive: $txHash }, limit: 10) {
          id
          haoId
          recordId
          documentHash
          category
          submitter
          supersededByRecordId
          isSuperseded
          extrinsicHash
          blockNumber
          timestamp
        }
        secretBallotRecords(where: { extrinsicHash_containsInsensitive: $txHash }, limit: 10) {
          id
          nullifier
          commitment
          extrinsicHash
          blockNumber
          timestamp
          referendum {
            id
            referendumId
            haoId
            trackId
            title
            status
            totalVotes
            ayesTally
            naysTally
            abstainTally
            passed
          }
        }
        voteRecords(where: { extrinsicHash_containsInsensitive: $txHash }, limit: 10) {
          id
          voter
          vote
          weight
          extrinsicHash
          blockNumber
          timestamp
          referendum {
            id
            referendumId
            haoId
            title
            status
          }
        }
      }
    `;
    const data = await executeSubsquidQuery<{
      stateChangeEvents: IndexedStateChangeEvent[];
      anchoredRecords: IndexedAnchoredRecord[];
      secretBallotRecords: IndexedSecretBallot[];
      voteRecords: IndexedVoteRecord[];
    }>(query, { txHash });

    const anonymizedSecretBallots = await Promise.all(
      (data?.secretBallotRecords || []).map(async (b) => {
        if (!b.referendum) return b;
        const optIn = isPublicTransparencyOptIn(b.referendum.haoId);
        const docketId = formatReferendumDocketId(b.referendum.haoId, b.referendum.referendumId);
        const docketHash = await computeReferendumDocketHash(
          b.referendum.referendumId,
          b.referendum.title
        );
        return {
          ...b,
          referendum: {
            ...b.referendum,
            docketId,
            docketHash,
            isAnonymized: !optIn,
            title: optIn
              ? b.referendum.title
              : formatShieldedReferendumTitle(
                  b.referendum.haoId,
                  b.referendum.referendumId,
                  b.referendum.trackId
                ),
          },
        };
      })
    );

    const anonymizedPublicVotes = (data?.voteRecords || []).map((v) => {
      if (!v.referendum) return v;
      const optIn = isPublicTransparencyOptIn(v.referendum.haoId);
      return {
        ...v,
        referendum: {
          ...v.referendum,
          title: optIn
            ? v.referendum.title
            : formatShieldedReferendumTitle(v.referendum.haoId, v.referendum.referendumId, 1),
        },
      };
    });

    return {
      stateEvents: (data?.stateChangeEvents || []).map(anonymizeStateChangeEvent),
      anchoredRecords: data?.anchoredRecords || [],
      secretBallots: anonymizedSecretBallots,
      publicVotes: anonymizedPublicVotes,
    };
  }

  if (typeof params.blockNumber === 'number' && params.blockNumber >= 0) {
    const query = `
      query GetByBlockNumber($blockNumber: Int!) {
        stateChangeEvents(where: { blockNumber_eq: $blockNumber }, orderBy: id_ASC, limit: 20) {
          id
          haoId
          pallet
          eventName
          subjectType
          subjectId
          caller
          description
          detailsJson
          extrinsicHash
          blockNumber
          timestamp
          association {
            id
            haoId
            name
          }
        }
        anchoredRecords(where: { blockNumber_eq: $blockNumber }, limit: 10) {
          id
          haoId
          recordId
          documentHash
          category
          submitter
          supersededByRecordId
          isSuperseded
          extrinsicHash
          blockNumber
          timestamp
        }
        secretBallotRecords(where: { blockNumber_eq: $blockNumber }, limit: 10) {
          id
          nullifier
          commitment
          extrinsicHash
          blockNumber
          timestamp
          referendum {
            id
            referendumId
            haoId
            trackId
            title
            status
            totalVotes
            ayesTally
            naysTally
            abstainTally
            passed
          }
        }
        voteRecords(where: { blockNumber_eq: $blockNumber }, limit: 10) {
          id
          voter
          vote
          weight
          extrinsicHash
          blockNumber
          timestamp
          referendum {
            id
            referendumId
            haoId
            title
            status
          }
        }
      }
    `;
    const data = await executeSubsquidQuery<{
      stateChangeEvents: IndexedStateChangeEvent[];
      anchoredRecords: IndexedAnchoredRecord[];
      secretBallotRecords: IndexedSecretBallot[];
      voteRecords: IndexedVoteRecord[];
    }>(query, { blockNumber: params.blockNumber });

    const anonymizedSecretBallots = await Promise.all(
      (data?.secretBallotRecords || []).map(async (b) => {
        if (!b.referendum) return b;
        const optIn = isPublicTransparencyOptIn(b.referendum.haoId);
        const docketId = formatReferendumDocketId(b.referendum.haoId, b.referendum.referendumId);
        const docketHash = await computeReferendumDocketHash(
          b.referendum.referendumId,
          b.referendum.title
        );
        return {
          ...b,
          referendum: {
            ...b.referendum,
            docketId,
            docketHash,
            isAnonymized: !optIn,
            title: optIn
              ? b.referendum.title
              : formatShieldedReferendumTitle(
                  b.referendum.haoId,
                  b.referendum.referendumId,
                  b.referendum.trackId
                ),
          },
        };
      })
    );

    const anonymizedPublicVotes = (data?.voteRecords || []).map((v) => {
      if (!v.referendum) return v;
      const optIn = isPublicTransparencyOptIn(v.referendum.haoId);
      return {
        ...v,
        referendum: {
          ...v.referendum,
          title: optIn
            ? v.referendum.title
            : formatShieldedReferendumTitle(v.referendum.haoId, v.referendum.referendumId, 1),
        },
      };
    });

    return {
      stateEvents: (data?.stateChangeEvents || []).map(anonymizeStateChangeEvent),
      anchoredRecords: data?.anchoredRecords || [],
      secretBallots: anonymizedSecretBallots,
      publicVotes: anonymizedPublicVotes,
    };
  }

  return { stateEvents: [], anchoredRecords: [], secretBallots: [], publicVotes: [] };
}
