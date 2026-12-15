/**
 * Privacy-by-Default HOA Charter & Referendum Docket Anonymizer
 *
 * Ensures public Explorer endpoints and pages identify communities by their
 * deterministic On-Chain Registry Charter ID (e.g., AQ-FL-0064) and identify
 * referenda by their On-Chain Docket ID (e.g., AQ-REF-0064-0001) and 32-byte
 * SHA-256 verification hashes rather than exposing plaintext neighborhood names
 * or sensitive proposal titles to web crawlers and bulk scrapers.
 */

import { computeSha256Hex } from '@aequitas-nexus-foundation/sdk';

/**
 * Normalizes a community legal name or referendum proposal title for deterministic hashing:
 * Lowercases, strips punctuation, and collapses whitespace so minor formatting differences
 * still match for a homeowner or auditor who knows the full name/title.
 */
export function normalizeAssociationNameForHash(rawText: string): string {
  return (rawText || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Resolves the two-letter state/jurisdiction code from the on-chain jurisdiction tag.
 */
export function getJurisdictionCode(jurisdiction?: string | null): string {
  const clean = (jurisdiction || '').toUpperCase();
  if (clean.includes('FL') || clean.includes('720') || clean.includes('718')) {
    return 'FL';
  }
  return 'US';
}

/**
 * Formats the public On-Chain Registry Charter ID (e.g. "AQ-FL-0064").
 */
export function formatCharterId(haoId: number, jurisdiction?: string | null): string {
  const stateCode = getJurisdictionCode(jurisdiction);
  const paddedId = String(Math.max(0, Number(haoId) || 0)).padStart(4, '0');
  return `AQ-${stateCode}-${paddedId}`;
}

/**
 * Formats the public On-Chain Referendum Docket ID (e.g. "AQ-REF-0064-0001").
 */
export function formatReferendumDocketId(haoId: number, referendumId: number): string {
  const paddedHao = String(Math.max(0, Number(haoId) || 0)).padStart(4, '0');
  const paddedRef = String(Math.max(0, Number(referendumId) || 0)).padStart(4, '0');
  return `AQ-REF-${paddedHao}-${paddedRef}`;
}

/**
 * Returns a generic statutory classification label for a Governance Track (1..7)
 * so shielded referenda remain informative without leaking sensitive title text.
 */
export function getTrackStatutoryCategoryLabel(trackId?: number | null): string {
  switch (Number(trackId)) {
    case 1:
      return 'Track #1 Advisory Measure';
    case 2:
      return 'Track #2 Board Resolution (§ 720.303(2))';
    case 3:
      return 'Track #3 Budget / Reserve Measure (§ 720.303(6))';
    case 4:
      return 'Track #4 Architectural Review (§ 720.3035)';
    case 5:
      return 'Track #5 Special Assessment / Capital Vote (§ 720.303(2)(c)2)';
    case 6:
      return 'Track #6 Governing Document Amendment (§ 720.306(1)(b))';
    case 7:
      return 'Track #7 Board of Directors Election (§ 720.317)';
    default:
      return `Track #${trackId || 1} Statutory Measure`;
  }
}

/**
 * Formats the default shielded title for a referendum.
 */
export function formatShieldedReferendumTitle(
  haoId: number,
  referendumId: number,
  trackId?: number | null
): string {
  const docketId = formatReferendumDocketId(haoId, referendumId);
  const trackLabel = getTrackStatutoryCategoryLabel(trackId);
  return `Docket ${docketId} · ${trackLabel}`;
}

/**
 * Parses a user search string to see if it references a Charter ID or HOA ID
 * (e.g., "AQ-FL-0064", "aq-fl-64", "AQ-0064", "HOA #64", "#64").
 */
export function parseCharterIdInput(input: string): number | null {
  const clean = (input || '').trim();
  if (!clean) return null;

  // Do not match AQ-REF-... here
  if (/^AQ-REF/i.test(clean)) return null;

  // Match AQ-FL-0064, AQ-US-64, AQ-0064
  const charterMatch = clean.match(/^AQ(?:-[A-Z]{2})?-0*(\d{1,8})$/i);
  if (charterMatch) {
    return parseInt(charterMatch[1], 10);
  }

  // Match HOA #64, HAO-64, #64
  const hoaMatch = clean.match(/^(?:hoa|hao|charter)\s*[-#:]?\s*0*(\d{1,8})$/i);
  if (hoaMatch) {
    return parseInt(hoaMatch[1], 10);
  }

  return null;
}

/**
 * Parses a user search string to see if it references a Referendum Docket ID
 * (e.g., "AQ-REF-0064-0001", "AQ-REF-0001", "Ref #1", "referendum 2", "64-1").
 */
export function parseReferendumDocketInput(
  input: string
): { haoId?: number; referendumId: number; compositeId?: string } | null {
  const clean = (input || '').trim();
  if (!clean) return null;

  // 1. Match AQ-REF-0064-0001
  const fullDocket = clean.match(/^AQ-REF-0*(\d{1,8})-0*(\d{1,8})$/i);
  if (fullDocket) {
    const haoId = parseInt(fullDocket[1], 10);
    const referendumId = parseInt(fullDocket[2], 10);
    return { haoId, referendumId, compositeId: `${haoId}-${referendumId}` };
  }

  // 2. Match AQ-REF-0001
  const shortDocket = clean.match(/^AQ-REF-0*(\d{1,8})$/i);
  if (shortDocket) {
    const referendumId = parseInt(shortDocket[1], 10);
    return { referendumId };
  }

  // 3. Match Ref #1, Referendum #2, Docket #1
  const refPrefix = clean.match(/^(?:ref|referendum|docket)\s*[-#:]?\s*0*(\d{1,8})$/i);
  if (refPrefix) {
    const referendumId = parseInt(refPrefix[1], 10);
    return { referendumId };
  }

  // 4. Match composite "64-1"
  const compMatch = clean.match(/^(\d{1,6})-(\d{1,6})$/);
  if (compMatch) {
    const haoId = parseInt(compMatch[1], 10);
    const referendumId = parseInt(compMatch[2], 10);
    return { haoId, referendumId, compositeId: `${haoId}-${referendumId}` };
  }

  return null;
}

/**
 * Computes the deterministic 32-byte SHA-256 Charter Verification Hash:
 * SHA256("AQ-CHARTER:v1:" + haoId + ":" + normalizeAssociationNameForHash(rawName))
 */
export async function computeCharterNameHash(
  haoId: number,
  rawName: string
): Promise<string> {
  const normalized = normalizeAssociationNameForHash(rawName);
  const preimage = `AQ-CHARTER:v1:${Number(haoId)}:${normalized}`;
  return computeSha256Hex(preimage);
}

/**
 * Computes the deterministic 32-byte SHA-256 Referendum Docket Verification Hash:
 * SHA256("AQ-REF:v1:" + referendumId + ":" + normalizeAssociationNameForHash(rawTitle))
 */
export async function computeReferendumDocketHash(
  referendumId: number,
  rawTitle: string
): Promise<string> {
  const normalized = normalizeAssociationNameForHash(rawTitle);
  const preimage = `AQ-REF:v1:${Number(referendumId)}:${normalized}`;
  return computeSha256Hex(preimage);
}

/**
 * Checks whether an association has explicitly opted into displaying its plaintext
 * name and referendum titles on the public explorer via environment configuration.
 * Default is strictly FALSE (Anonymized by Default).
 */
export function isPublicTransparencyOptIn(haoId: number): boolean {
  const optInList = (process.env.PUBLIC_TRANSPARENCY_OPT_IN_HAO_IDS || '')
    .split(',')
    .map((s) => parseInt(s.trim(), 10))
    .filter((n) => !isNaN(n));
  return optInList.includes(Number(haoId));
}

/**
 * Scrubs any plaintext HOA name or quoted Referendum title from an indexed event
 * or referendum description, replacing them with anonymized Charter & Docket IDs.
 */
export function scrubCivicText(
  text: string,
  rawAssociationName?: string | null,
  haoId?: number | null,
  jurisdiction?: string | null
): string {
  if (!text) return '';
  const resolvedId = Number(haoId) || 0;
  if (resolvedId > 0 && isPublicTransparencyOptIn(resolvedId)) {
    return text;
  }

  const charterId = resolvedId > 0 ? formatCharterId(resolvedId, jurisdiction) : 'AQ-CHARTER';
  let scrubbed = text;

  // 1. Replace explicit raw association name if known and not already a generic label
  if (
    rawAssociationName &&
    rawAssociationName.trim().length > 2 &&
    !rawAssociationName.startsWith('AQ-') &&
    !rawAssociationName.startsWith('Charter ') &&
    !rawAssociationName.startsWith('Association #')
  ) {
    const escaped = rawAssociationName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    scrubbed = scrubbed.replace(new RegExp(escaped, 'gi'), charterId);
  }

  // 2. Scrub patterns like: "Association <Plaintext Name> (HOA #64)"
  scrubbed = scrubbed.replace(
    /Association\s+.+?\s+\(HOA\s*#(\d+)\)/gi,
    (_, idNum) => `Charter ${formatCharterId(Number(idNum), jurisdiction)} (HOA #${idNum})`
  );

  // 3. Scrub quoted referendum titles in event descriptions:
  // e.g. 'Referendum #1 ("Proposed Roof Special Assessment") created by...'
  scrubbed = scrubbed.replace(
    /Referendum\s*#(\d+)\s*\(".*?"\)/gi,
    (_, refNum) =>
      `Referendum Docket ${formatReferendumDocketId(resolvedId || 1, Number(refNum))} (Ref #${refNum})`
  );

  return scrubbed;
}

/**
 * Scrubs any sensitive "title" field inside StateChangeEvent.detailsJson.
 */
export function scrubEventDetailsJson(
  detailsJson?: string | null,
  haoId?: number | null,
  subjectId?: string | null
): string | null | undefined {
  if (!detailsJson) return detailsJson;
  const resolvedHaoId = Number(haoId) || 1;
  if (isPublicTransparencyOptIn(resolvedHaoId)) {
    return detailsJson;
  }

  try {
    const parsed = JSON.parse(detailsJson);
    if (parsed && typeof parsed === 'object' && typeof parsed.title === 'string') {
      const refNum = Number(parsed.referendumId || subjectId || 1);
      parsed.title = formatShieldedReferendumTitle(resolvedHaoId, refNum, parsed.trackId);
      return JSON.stringify(parsed);
    }
  } catch {
    // Return as-is if not JSON
  }
  return detailsJson;
}
