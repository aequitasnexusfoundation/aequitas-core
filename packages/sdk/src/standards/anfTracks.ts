/**
 * Aequitas Nexus Foundation (ANF) Canonical Statutory Registry Tracks (#1–#7)
 * Package: @aequitas-nexus-foundation/sdk (`packages/sdk/src/standards/anfTracks.ts`)
 *
 * Defines the neutral, public evidentiary standard used by the Aequitas Nexus
 * Civic Blockchain Explorer, legal/DBPR auditors, and any compliant HOA client.
 */

export type AnfRegistryTrack =
  | 'TRACK_1_NOTICE'
  | 'TRACK_2_OFFICIAL_RECORDS'
  | 'TRACK_3_SECRET_BALLOT_ELECTION'
  | 'TRACK_4_FINANCIAL_CONTRACT'
  | 'TRACK_5_RESERVE_ASSESSMENT'
  | 'TRACK_6_ARC_ENFORCEMENT'
  | 'TRACK_7_DISPUTE_LITIGATION';

export interface AnfRegistryTrackMeta {
  id: AnfRegistryTrack;
  trackNumber: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  canonicalCode: string; // e.g. "ANF-Track-#3"
  foundationLabel: string; // e.g. "Foundation Statutory Track #3: Secret Ballot Elections"
  shortLabel: string;
  statutoryScope: string;
}

export const ANF_REGISTRY_TRACK_META: Record<AnfRegistryTrack, AnfRegistryTrackMeta> = {
  TRACK_1_NOTICE: {
    id: 'TRACK_1_NOTICE',
    trackNumber: 1,
    canonicalCode: 'ANF-Track-#1',
    foundationLabel: 'Foundation Statutory Track #1: Statutory Notice & Meeting Registry',
    shortLabel: 'Statutory Notice (#1)',
    statutoryScope: 'Fla. Stat. § 720.303(2)(c) / § 720.306(5) (48-Hr & 14-Day Notice Proofs)',
  },
  TRACK_2_OFFICIAL_RECORDS: {
    id: 'TRACK_2_OFFICIAL_RECORDS',
    trackNumber: 2,
    canonicalCode: 'ANF-Track-#2',
    foundationLabel: 'Foundation Statutory Track #2: Official Records & Document Integrity',
    shortLabel: 'Official Records (#2)',
    statutoryScope: 'Fla. Stat. § 720.303(4)–(5) / § 718.111(12) (HB 1203 7-Year Retention)',
  },
  TRACK_3_SECRET_BALLOT_ELECTION: {
    id: 'TRACK_3_SECRET_BALLOT_ELECTION',
    trackNumber: 3,
    canonicalCode: 'ANF-Track-#3',
    foundationLabel: 'Foundation Statutory Track #3: Secret Ballot Elections',
    shortLabel: 'Secret Ballot Elections (#3)',
    statutoryScope: 'Fla. Stat. § 720.306(8)–(9) & § 720.317 / § 718.112(2)(d)4',
  },
  TRACK_4_FINANCIAL_CONTRACT: {
    id: 'TRACK_4_FINANCIAL_CONTRACT',
    trackNumber: 4,
    canonicalCode: 'ANF-Track-#4',
    foundationLabel: 'Foundation Statutory Track #4: Financial & Contract Anchoring',
    shortLabel: 'Financial & Contract Anchoring (#4)',
    statutoryScope: 'Fla. Stat. § 720.303(4)(c), (6)–(7) / § 718.112(2)(f)',
  },
  TRACK_5_RESERVE_ASSESSMENT: {
    id: 'TRACK_5_RESERVE_ASSESSMENT',
    trackNumber: 5,
    canonicalCode: 'ANF-Track-#5',
    foundationLabel: 'Foundation Statutory Track #5: Reserve & Special Assessment Votes',
    shortLabel: 'Reserve & Special Assessment Votes (#5)',
    statutoryScope: 'Fla. Stat. § 720.303(6)(d) / § 718.112(2)(f)2.a (SIRS & Assessments)',
  },
  TRACK_6_ARC_ENFORCEMENT: {
    id: 'TRACK_6_ARC_ENFORCEMENT',
    trackNumber: 6,
    canonicalCode: 'ANF-Track-#6',
    foundationLabel: 'Foundation Statutory Track #6: ARC & Enforcement Due Process',
    shortLabel: 'ARC & Enforcement Due Process (#6)',
    statutoryScope: 'Fla. Stat. § 720.3035 (30-Day ARC Clock) & § 720.305 (14-Day Fining Notice)',
  },
  TRACK_7_DISPUTE_LITIGATION: {
    id: 'TRACK_7_DISPUTE_LITIGATION',
    trackNumber: 7,
    canonicalCode: 'ANF-Track-#7',
    foundationLabel: 'Foundation Statutory Track #7: Dispute & Litigation Readiness',
    shortLabel: 'Dispute & Litigation Readiness (#7)',
    statutoryScope: 'Fla. Stat. §§ 720.311, 718.1255, 90.902(11) & FRE 902(11)/(13)',
  },
};

/**
 * Helper returning full metadata for an ANF statutory registry track (or null for non-statutory items).
 */
export function getAnfRegistryTrackMeta(
  track: AnfRegistryTrack | null | undefined
): AnfRegistryTrackMeta | null {
  if (!track) return null;
  return ANF_REGISTRY_TRACK_META[track] || null;
}
