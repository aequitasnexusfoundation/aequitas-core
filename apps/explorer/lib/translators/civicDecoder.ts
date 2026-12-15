/**
 * Civic-Readable Translation Layer & Statutory Compliance Calculators
 * Translates raw Substrate pallets, methods, and events into plain-English civic descriptions.
 */

export interface CivicTranslation {
  civicTitle: string;
  civicSummary: string;
  categoryBadge: 'REGISTRY' | 'VOTING' | 'DOCUMENT' | 'CREDENTIAL' | 'SYSTEM';
  badgeClass: 'badge-blue' | 'badge-green' | 'badge-amber' | 'badge-purple' | 'badge-slate';
  statutoryRef?: string;
}

/**
 * Translates a Substrate pallet + event/extrinsic method into plain civic language
 * per Spec 45 Section 3.6.
 */
export function translateChainAction(
  pallet: string,
  method: string,
  argsOrDescription?: Record<string, any> | string | null
): CivicTranslation {
  const cleanPallet = (pallet || '').toLowerCase();
  const cleanMethod = (method || '').toLowerCase();

  // 1. HaoRegistry
  if (cleanPallet.includes('haoregistry') || cleanPallet.includes('registry')) {
    if (cleanMethod.includes('registered') || cleanMethod.includes('registerassociation')) {
      return {
        civicTitle: 'New Community Instance Registered',
        civicSummary:
          typeof argsOrDescription === 'string' && argsOrDescription
            ? argsOrDescription
            : 'Association legal identity, jurisdiction, and governing document hashes inscribed on-chain.',
        categoryBadge: 'REGISTRY',
        badgeClass: 'badge-blue',
        statutoryRef: 'Fla. Stat. § 720.303 / § 718.111',
      };
    }
    if (cleanMethod.includes('updated') || cleanMethod.includes('updateassociation')) {
      return {
        civicTitle: 'Community Registry Record Updated',
        civicSummary:
          typeof argsOrDescription === 'string' && argsOrDescription
            ? argsOrDescription
            : 'Association governing document hashes or parcel counts updated on-chain.',
        categoryBadge: 'REGISTRY',
        badgeClass: 'badge-blue',
        statutoryRef: 'Fla. Stat. § 720.303(4)',
      };
    }
  }

  // 2. HaoReferenda / Voting
  if (cleanPallet.includes('haoreferenda') || cleanPallet.includes('voting') || cleanPallet.includes('referenda')) {
    if (cleanMethod.includes('secretballotcast') || cleanMethod.includes('castsecretballot') || cleanMethod.includes('votereceiptissued')) {
      return {
        civicTitle: 'Anonymous Ballot Receipt Generated',
        civicSummary:
          typeof argsOrDescription === 'string' && argsOrDescription
            ? argsOrDescription
            : 'Zero-knowledge ballot nullifier and cryptographic commitment anchored in block tally.',
        categoryBadge: 'VOTING',
        badgeClass: 'badge-purple',
        statutoryRef: 'Fla. Stat. § 720.317 (Secret Ballot)',
      };
    }
    if (cleanMethod.includes('votecast') || cleanMethod.includes('castpublicvote')) {
      return {
        civicTitle: 'Signed Governance Vote Recorded',
        civicSummary:
          typeof argsOrDescription === 'string' && argsOrDescription
            ? argsOrDescription
            : 'Weighted parcel vote recorded on active community referendum.',
        categoryBadge: 'VOTING',
        badgeClass: 'badge-blue',
        statutoryRef: 'Fla. Stat. § 720.306',
      };
    }
    if (cleanMethod.includes('referendumcreated') || cleanMethod.includes('createreferendum')) {
      return {
        civicTitle: 'Community Referendum Opened',
        civicSummary:
          typeof argsOrDescription === 'string' && argsOrDescription
            ? argsOrDescription
            : 'New statutory referendum docketed with immutable proposal preimage hash.',
        categoryBadge: 'VOTING',
        badgeClass: 'badge-blue',
        statutoryRef: 'Fla. Stat. § 720.306(5)',
      };
    }
    if (cleanMethod.includes('referendumcertified') || cleanMethod.includes('resultcertified')) {
      return {
        civicTitle: 'Election / Referendum Result Certified',
        civicSummary:
          typeof argsOrDescription === 'string' && argsOrDescription
            ? argsOrDescription
            : 'Final quorum and vote tallies cryptographically certified on-chain.',
        categoryBadge: 'VOTING',
        badgeClass: 'badge-green',
        statutoryRef: 'Fla. Stat. § 720.306(9)',
      };
    }
    if (cleanMethod.includes('trackconfigupdated') || cleanMethod.includes('settrackconfig')) {
      return {
        civicTitle: 'Governance Track Rules Configured',
        civicSummary:
          typeof argsOrDescription === 'string' && argsOrDescription
            ? argsOrDescription
            : 'Statutory quorum, approval threshold, and privacy rules anchored for governance track.',
        categoryBadge: 'REGISTRY',
        badgeClass: 'badge-purple',
        statutoryRef: 'Fla. Stat. Ch. 720 / Ch. 718',
      };
    }
  }

  // 3. HaoAuditRecords / Documents
  if (cleanPallet.includes('haoauditrecords') || cleanPallet.includes('documents') || cleanPallet.includes('audit')) {
    if (cleanMethod.includes('recordanchored') || cleanMethod.includes('anchorrecord') || cleanMethod.includes('documentpublished')) {
      return {
        civicTitle: 'Official Record Published & Anchored',
        civicSummary:
          typeof argsOrDescription === 'string' && argsOrDescription
            ? argsOrDescription
            : '32-byte SHA-256 document fingerprint permanently anchored to the ledger.',
        categoryBadge: 'DOCUMENT',
        badgeClass: 'badge-amber',
        statutoryRef: 'Fla. Stat. § 720.303(4)',
      };
    }
    if (cleanMethod.includes('recordsuperseded') || cleanMethod.includes('supersederecord')) {
      return {
        civicTitle: 'Official Record Superseded by Amendment',
        civicSummary:
          typeof argsOrDescription === 'string' && argsOrDescription
            ? argsOrDescription
            : 'Prior record version linked to superseding cryptographic document hash.',
        categoryBadge: 'DOCUMENT',
        badgeClass: 'badge-amber',
        statutoryRef: 'Fla. Stat. § 720.306(1)(b)',
      };
    }
  }

  // 4. HaoCredentials / Parcels
  if (cleanPallet.includes('haocredentials') || cleanPallet.includes('credentials')) {
    if (cleanMethod.includes('parcelregistered') || cleanMethod.includes('registerparcel')) {
      return {
        civicTitle: 'Property Parcel Standing Registered',
        civicSummary:
          typeof argsOrDescription === 'string' && argsOrDescription
            ? argsOrDescription
            : 'Property parcel cryptographic hash and voting weight registered in association roll.',
        categoryBadge: 'CREDENTIAL',
        badgeClass: 'badge-green',
        statutoryRef: 'Fla. Stat. § 720.303(4)(j)',
      };
    }
    if (cleanMethod.includes('credentialissued') || cleanMethod.includes('issuecredential')) {
      return {
        civicTitle: 'Soulbound Governance Credential Issued',
        civicSummary:
          typeof argsOrDescription === 'string' && argsOrDescription
            ? argsOrDescription
            : 'Non-transferable member or board officer credential bound to account.',
        categoryBadge: 'CREDENTIAL',
        badgeClass: 'badge-purple',
      };
    }
    if (cleanMethod.includes('credentialrevoked') || cleanMethod.includes('revokecredential')) {
      return {
        civicTitle: 'Governance Credential Revoked',
        civicSummary:
          typeof argsOrDescription === 'string' && argsOrDescription
            ? argsOrDescription
            : 'Expired or transferred parcel credential revoked on-chain.',
        categoryBadge: 'CREDENTIAL',
        badgeClass: 'badge-slate',
      };
    }
  }

  // 5. System / Timestamp / Consensus
  if (cleanPallet === 'timestamp' && cleanMethod === 'set') {
    return {
      civicTitle: 'Block Timestamp Anchored',
      civicSummary: 'Validator consensus clock timestamp recorded for block.',
      categoryBadge: 'SYSTEM',
      badgeClass: 'badge-slate',
    };
  }

  if (cleanPallet === 'system' && (cleanMethod === 'remark' || cleanMethod === 'remarkwithevent')) {
    return {
      civicTitle: 'On-Chain Statutory Remark Proof',
      civicSummary:
        typeof argsOrDescription === 'string' && argsOrDescription
          ? argsOrDescription
          : 'Structured JSON audit payload inscribed via system remark.',
      categoryBadge: 'DOCUMENT',
      badgeClass: 'badge-amber',
    };
  }

  return {
    civicTitle: `${pallet}.${method}`,
    civicSummary:
      typeof argsOrDescription === 'string' && argsOrDescription
        ? argsOrDescription
        : `Executed runtime call or event ${pallet}::${method}.`,
    categoryBadge: 'SYSTEM',
    badgeClass: 'badge-slate',
  };
}

export type NoticeRequirementType = 'BOARD_48H' | 'ANNUAL_ELECTION_14D' | 'ASSESSMENT_14D' | 'CUSTOM_7D';

export interface NoticeComplianceResult {
  requirementType: NoticeRequirementType;
  requirementLabel: string;
  statutoryCitation: string;
  requiredHours: number;
  actualHours: number;
  actualDays: number;
  publishedAtIso: string;
  meetingAtIso: string;
  isCompliant: boolean;
  marginHours: number;
}

const NOTICE_REQUIREMENTS: Record<
  NoticeRequirementType,
  { label: string; citation: string; requiredHours: number }
> = {
  BOARD_48H: {
    label: 'Board of Directors Meeting Notice (48 Hours)',
    citation: 'Fla. Stat. § 720.303(2)(c)1',
    requiredHours: 48,
  },
  ANNUAL_ELECTION_14D: {
    label: 'Annual Membership & Election Meeting Notice (14 Days)',
    citation: 'Fla. Stat. § 720.306(5) / § 718.112(2)(d)',
    requiredHours: 14 * 24,
  },
  ASSESSMENT_14D: {
    label: 'Special Assessment / Budget Adoption Notice (14 Days)',
    citation: 'Fla. Stat. § 720.303(2)(c)2',
    requiredHours: 14 * 24,
  },
  CUSTOM_7D: {
    label: 'Committee / Fining Hearing Notice (14 Days Statutory / 7 Days Standard)',
    citation: 'Fla. Stat. § 720.305(2)',
    requiredHours: 7 * 24,
  },
};

/**
 * Calculates whether an on-chain document publication timestamp satisfies statutory lead times
 * prior to a scheduled meeting timestamp (Spec 45 Section 3.3).
 */
export function evaluateStatutoryNoticeClock(
  publishedTimestamp: string | number | Date,
  scheduledMeetingTimestamp: string | number | Date,
  requirementType: NoticeRequirementType = 'ANNUAL_ELECTION_14D'
): NoticeComplianceResult {
  const pubDate = new Date(publishedTimestamp);
  const meetDate = new Date(scheduledMeetingTimestamp);
  const spec = NOTICE_REQUIREMENTS[requirementType] || NOTICE_REQUIREMENTS.ANNUAL_ELECTION_14D;

  const diffMs = meetDate.getTime() - pubDate.getTime();
  const actualHours = Number((diffMs / (1000 * 60 * 60)).toFixed(2));
  const actualDays = Number((actualHours / 24).toFixed(2));
  const isCompliant = actualHours >= spec.requiredHours;
  const marginHours = Number((actualHours - spec.requiredHours).toFixed(2));

  return {
    requirementType,
    requirementLabel: spec.label,
    statutoryCitation: spec.citation,
    requiredHours: spec.requiredHours,
    actualHours,
    actualDays,
    publishedAtIso: isNaN(pubDate.getTime()) ? '' : pubDate.toISOString(),
    meetingAtIso: isNaN(meetDate.getTime()) ? '' : meetDate.toISOString(),
    isCompliant,
    marginHours,
  };
}

/**
 * Formats parts-per-million (PPM) into a human-readable percentage string (e.g. 300000 -> "30.0%").
 */
export function formatPpmPercentage(ppm: number): string {
  if (!ppm || isNaN(ppm)) return '0%';
  const pct = ppm / 10000;
  return Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(1)}%`;
}

/**
 * Converts Substrate block count (6 seconds per block) into human-readable duration.
 */
export function formatBlocksDuration(blocks: number): string {
  if (!blocks || blocks <= 0) return '0 mins';
  const totalSeconds = blocks * 6;
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);

  if (days > 0) {
    return hours > 0 ? `${days}d ${hours}h (${blocks.toLocaleString()} blocks)` : `${days} days (${blocks.toLocaleString()} blocks)`;
  }
  if (hours > 0) {
    return `${hours}h ${minutes}m (${blocks.toLocaleString()} blocks)`;
  }
  return `${minutes} mins (${blocks.toLocaleString()} blocks)`;
}
