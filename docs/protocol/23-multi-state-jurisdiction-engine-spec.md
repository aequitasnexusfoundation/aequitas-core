# 23: Multi-State Jurisdiction Rule Engine Specification

**Document Version:** 1.0.0  
**Target Component:** `backend / db / protocol / frontend`  
**Related Specs:** `01-florida-ch720-mapping.md`, `05-hao-registry-pallet.md`, `21-hoa-onboarding-attestation-spec.md`

---

## 1. Executive Summary

As **Tally / HAO Gov** expands beyond Florida into a national governance trust platform, the architecture must support state-by-state statutory compliance without requiring custom smart contracts or code forks for every new jurisdiction.

This specification defines the **Multi-State Jurisdiction Rule Engine** (`JurisdictionRuleSet`). It decouples the core protocol layer (Substrate FRAME pallets for secret nullifier voting, document hashing, and quorum tallying) from state-specific legal requirements (e.g., California’s **Davis-Stirling Act**, Texas **Property Code Ch. 209**, and Florida **Chapter 720**).

---

## 2. Architectural Overview

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                    JURISDICTION RULE SET ENGINE                         │
│                                                                         │
│   US_FL (Ch. 720)   │   US_CA (Davis-Stirling)  │  US_TX (Ch. 209)      │
└────────────────────────────────────┬────────────────────────────────────┘
                                     │
                                     ▼
┌─────────────────────────────────────────────────────────────────────────┐
│               HOA ONBOARDING & LEGAL ATTESTATION GATEWAY                │
│    (CAM Intake Wizard + Local HOA Attorney Statutory Sign-Off)          │
└────────────────────────────────────┬────────────────────────────────────┘
                                     │
                                     ▼
┌─────────────────────────────────────────────────────────────────────────┐
│               CORE PROTOCOL & SUBSTRATE FRAME PALLETS                   │
│   (pallet-hao-registry, pallet-hao-referenda, secret nullifier votes)   │
└─────────────────────────────────────────────────────────────────────────┘
```

The system operates via a **hybrid statutory baseline + CC&R override** model:
1. **Statutory Baseline Injection:** Selecting a state during CAM onboarding pre-fills statutory defaults (notice windows, secret ballot rules, e-voting consent modes).
2. **CC&R Customization:** The wizard allows the CAM to adjust quorum and voting thresholds where permitted by the community's recorded governing documents.
3. **Attorney Attestation (`HAO_COUNSEL`):** A licensed state attorney verifies that the final digital track rules comply with both state law and recorded CC&Rs before locking parameters on-chain.

---

## 3. Database Data Model (`jurisdiction_rulesets`)

```sql
-- Jurisdiction Rule Sets Master Table
CREATE TABLE IF NOT EXISTS public.jurisdiction_rulesets (
    jurisdiction_code VARCHAR(10) PRIMARY KEY, -- e.g., 'US_FL', 'US_CA', 'US_TX'
    state_name VARCHAR(100) NOT NULL,
    governing_statute_title VARCHAR(255) NOT NULL, -- e.g., 'California Davis-Stirling Common Interest Development Act'
    primary_statute_cite VARCHAR(100) NOT NULL, -- e.g., 'CA Civ. Code § 4000 et seq.'
    is_active BOOLEAN NOT NULL DEFAULT true,
    
    -- Configurable Statutory Parameters (JSONB)
    statutory_rules JSONB NOT NULL,
    
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- RLS Security Policies
ALTER TABLE public.jurisdiction_rulesets ENABLE ROW LEVEL SECURITY;

-- Allow all authenticated users to read jurisdiction rulesets
CREATE POLICY jurisdiction_rulesets_read_policy ON public.jurisdiction_rulesets
    FOR SELECT TO authenticated USING (true);

-- Restrict mutations to system administrators only
CREATE POLICY jurisdiction_rulesets_write_policy ON public.jurisdiction_rulesets
    FOR ALL TO service_role USING (true);
```

---

## 4. State Statutory Parameter Profiles

### 4.1 Florida (`US_FL`) — Chapter 720 / HB 1203 / HB 1021
```json
{
  "jurisdiction_code": "US_FL",
  "state_name": "Florida",
  "governing_statute_title": "Florida Homeowners' Association Act (Chapter 720)",
  "primary_statute_cite": "Fla. Stat. § 720.301 et seq.",
  "statutory_rules": {
    "e_voting_consent_mode": "AFFIRMATIVE_WRITTEN_OPT_IN",
    "secret_ballot_mandatory_tracks": ["TRACK_3_ELECTION"],
    "default_quorum_percentage": 30.0,
    "bylaw_quorum_override_allowed": true,
    "notice_lead_times": {
      "board_meeting_hours": 48,
      "member_referendum_days": 14,
      "special_assessment_days": 14,
      "bylaw_amendment_days": 14
    },
    "mandatory_portal_disclosures": {
      "required": true,
      "parcel_threshold": 100,
      "statute": "Fla. Stat. § 720.303(4)(b)"
    },
    "proxy_voting": {
      "allowed": true,
      "max_validity_days": 90,
      "limited_proxy_required": true
    },
    "paper_ballot_retention_years": 7
  }
}
```

### 4.2 California (`US_CA`) — Davis-Stirling CID Act (Civ. Code § 4000+)
```json
{
  "jurisdiction_code": "US_CA",
  "state_name": "California",
  "governing_statute_title": "Davis-Stirling Common Interest Development Act",
  "primary_statute_cite": "CA Civ. Code § 4000 et seq.",
  "statutory_rules": {
    "e_voting_consent_mode": "EXPLICIT_ELECTRONIC_CONSENT",
    "secret_ballot_mandatory_tracks": [
      "TRACK_3_ELECTION",
      "TRACK_3_MEMBER_REFERENDUM",
      "TRACK_3_ASSESSMENT_INCREASE",
      "TRACK_3_CC_AND_R_AMENDMENT"
    ],
    "default_quorum_percentage": 0.0,
    "bylaw_quorum_override_allowed": true,
    "notice_lead_times": {
      "board_meeting_hours": 96,
      "ballot_circulation_days": 30,
      "candidate_nomination_days": 30
    },
    "inspector_of_elections_required": true,
    "proxy_voting": {
      "allowed": true,
      "strict_secret_ballot_decoupling": true
    },
    "paper_ballot_retention_years": 1
  }
}
```

### 4.3 Texas (`US_TX`) — Property Code Ch. 209
```json
{
  "jurisdiction_code": "US_TX",
  "state_name": "Texas",
  "governing_statute_title": "Texas Residential Property Owners Protection Act",
  "primary_statute_cite": "Tex. Prop. Code Ch. 209",
  "statutory_rules": {
    "e_voting_consent_mode": "OPT_OUT_ELECTRONIC_NOTICE",
    "secret_ballot_mandatory_tracks": ["TRACK_3_ELECTION"],
    "default_quorum_percentage": 10.0,
    "bylaw_quorum_override_allowed": true,
    "notice_lead_times": {
      "board_meeting_hours": 144,
      "member_election_days": 20,
      "hearing_notice_days": 10
    },
    "absentee_and_electronic_ballot_equality": true,
    "proxy_voting": {
      "allowed": false,
      "note": "Texas Ch. 209 favors direct absentee or electronic ballots over traditional proxies"
    },
    "paper_ballot_retention_years": 4
  }
}
```

---

## 5. API Contracts

### `GET /api/v1/jurisdictions`
Returns all supported state jurisdiction rule sets for onboarding dropdowns.

**Response Body (`200 OK`):**
```json
{
  "jurisdictions": [
    {
      "jurisdiction_code": "US_FL",
      "state_name": "Florida",
      "governing_statute_title": "Florida Homeowners' Association Act (Chapter 720)",
      "primary_statute_cite": "Fla. Stat. § 720.301 et seq.",
      "default_quorum": 30.0
    },
    {
      "jurisdiction_code": "US_CA",
      "state_name": "California",
      "governing_statute_title": "Davis-Stirling Common Interest Development Act",
      "primary_statute_cite": "CA Civ. Code § 4000 et seq.",
      "default_quorum": 0.0
    },
    {
      "jurisdiction_code": "US_TX",
      "state_name": "Texas",
      "governing_statute_title": "Texas Residential Property Owners Protection Act",
      "primary_statute_cite": "Tex. Prop. Code Ch. 209",
      "default_quorum": 10.0
    }
  ]
}
```

### `GET /api/v1/jurisdictions/:code/rules`
Returns full statutory rule specifications for a selected jurisdiction code.

---

## 6. Substrate On-Chain Registry Integration

In `pallet-hao-registry`, the HOA metadata storage struct includes `jurisdiction_code`:

```rust
#[derive(Clone, Encode, Decode, Eq, PartialEq, RuntimeDebug, MaxEncodedLen, TypeInfo)]
pub struct HOAMetadata<BoundedString> {
    pub hao_id: [u8; 32],
    pub jurisdiction_code: BoundedString, // e.g., "US_FL", "US_CA"
    pub governing_docs_hash: [u8; 32],
    pub attorney_attestation_hash: [u8; 32],
    pub track_config_hash: [u8; 32],
    pub is_attested: bool,
}
```

---

## 7. Antigravity Implementation Checklist

- [ ] **Database Migration:** Create `jurisdiction_rulesets` table and seed profiles for `US_FL`, `US_CA`, and `US_TX`.
- [ ] **Onboarding Wizard Integration:** Add state selection dropdown in `/admin/onboarding` step 1.
- [ ] **Dynamic Statutory Pre-filling:** Auto-populate notice windows and secret ballot flags based on selected state.
- [ ] **Attestation Modal Update:** Display state-specific statutory citations in the Attorney Review Gateway (`21-hoa-onboarding-attestation-spec.md`).
- [ ] **API Endpoint Implementation:** Build `/api/v1/jurisdictions` route handler.
- [ ] **Unit & Integration Tests:** Verify that California instances enforce secret ballots for all member referenda, while Florida and Texas apply statutory notice lead times.
