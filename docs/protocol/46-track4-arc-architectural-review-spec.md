# HAO Protocol & Iris: Track 4 Architectural Review (ARC) Specification

**Document ID:** `46-track4-arc-architectural-review-spec`  
**File Path:** `docs/specifications/46-track4-arc-architectural-review-spec.md`  
**Status:** Approved Architecture & Implementation Blueprint  
**Target Developer Persona:** `antigravity` (Full-Stack Next.js / PostgreSQL / Substrate Engineers)  
**Track Identifier:** `Track 4: Architectural Review (ARC)`  
**Applicable Statutes:** Florida Statutes § 720.3035, § 720.303(2), HB 1203 (2024), HB 1021 (2024)  

---

## 1. Executive Summary & Legal Foundation

Architectural Review Committee (ARC) processes account for more than 70% of day-to-day administrative friction, homeowner hostility, and covenant litigation in community associations. Recent statutory reforms in Florida (**HB 1203**, **HB 1021**, and **Fla. Stat. § 720.3035**) establish strict legal mandates governing how associations handle exterior modification requests:

1. **Mandatory 30-Day Decision Clock:** Associations must render a written decision on an architectural application within **30 calendar days** of receiving a complete application (or the shorter timeframe specified in the recorded governing documents). Failure to act within this statutory window risks **default statutory approval** or forfeiture of the association's enforcement rights.
2. **Prohibition of Subjective / Vague Denials:** Denials can no longer rely on arbitrary aesthetic claims (e.g., *\"does not harmonize with neighborhood character\"*). Any denial **must explicitly cite the specific section of the recorded declaration or written architectural guidelines** and provide an objective factual basis.
3. **Protection Against Selective Enforcement:** Associations cannot approve a modification for one owner while arbitrarily denying an identical modification for another. Disparate enforcement constitutes a valid legal defense for homeowners.
4. **Permanent Audit Trail & Record Inspection:** Architectural applications, contractor plans, committee determinations, and decision letters are official association records subject to statutory inspection and must be retained in perpetuity.

**The Iris Track 4 Engine** transforms architectural review from an informal email/ticketing exchange into a **cryptographically anchored, statutory compliance pipeline**. It automates the 30-day countdown, manages clock tolling for incomplete submissions, enforces objective covenant citations on denials, provides an **Anonymized Precedent Log** to eliminate selective enforcement, and anchors all decision letters to the Aequitas Nexus ledger (chain.aequitasnexus.com).

---

## 2. Track 4 State Machine & Lifecycle Architecture

```text
+-----------------------------------------------------------------------------+
| 1. INTAKE & COMPLETENESS TRIAGE (/arc/new -> /admin/arc)                    |
|    - Homeowner submits plans, contractor license, insurance, survey, specs  |
|    - In-browser SHA-256 fingerprint generated for application packet        |
+--------------------------------------+--------------------------------------+
                                       |
                      +----------------+----------------+
                      |                                 |
                      v                                 v
         [Missing Required Items]              [Application Complete]
                      |                                 |
                      v                                 v
+------------------------------------------+ +--------------------------------+
| STATE: INCOMPLETE_TOLLED                 | | STATE: UNDER_REVIEW            |
| - System issues formal Defect Notice     | | - Starts 30-Day Statutory Clock|
| - Statutory clock is PAUSED (tolled)     | | - Emits ArcApplicationLogged   |
| - Clock resumes upon cure submission     | | - Dispatches committee queue   |
+------------------------------------------+ +----------------+---------------+
                                                              |
                                                              v
+-----------------------------------------------------------------------------+
| 2. COMMITTEE DELIBERATION & PRECEDENT AUDIT (/admin/arc/[id]/review)        |
|    - Automated comparison against historical Anonymized Precedent Log       |
|    - Automated warning alerts: Day 15 (Halfway), Day 25 (Urgent), Day 28    |
|    - Committee members cast individual roll-call votes on-chain             |
+--------------------------------------+--------------------------------------+
                                       |
            +--------------------------+--------------------------+
            |                          |                          |
            v                          v                          v
+----------------------+   +----------------------+   +----------------------+
| STATE: APPROVED      |   | STATE: APPROVED_COND |   | STATE: DENIED        |
| - Full unconditional |   | - Standard conditions|   | - MANDATORY covenant |
|   approval issued    |   |   (permits, timeline,|   |   article/section ID |
| - Certificate anchor |   |   debris removal)    |   | - Written cure path  |
+-----------+----------+   +-----------+----------+   +-----------+----------+
            |                          |                          |
            +--------------------------+--------------------------+
                                       |
                                       v
+-----------------------------------------------------------------------------+
| 3. LEGAL NOTICE DELIVERY & LEDGER ANCHOR                                    |
|    - System generates Certified Determination PDF with QR verification      |
|    - Extrinsic anchor_arc_determination committed to Aequitas Nexus chain    |
|    - Instant electronic delivery + postal mail slip generation              |
|    - Record permanently linked to parcel history for future Estoppel checks |
+-----------------------------------------------------------------------------+
```

---

## 3. Database Schema (PostgreSQL + RLS)

### 3.1 Table: `arc_applications`
Tracks the primary lifecycle, statutory clock intervals, and determination states.

```sql
CREATE TYPE arc_category_enum AS ENUM (
    'PAINT_EXTERIOR',
    'ROOF_REPLACEMENT',
    'FENCE_INSTALLATION',
    'SOLAR_ENERGY',
    'LANDSCAPING_HARDSCAPE',
    'POOL_PATIO_ENCLOSURE',
    'STORM_SHUTTERS',
    'STRUCTURAL_ADDITION',
    'OTHER'
);

CREATE TYPE arc_status_enum AS ENUM (
    'DRAFT',
    'SUBMITTED_PENDING_TRIAGE',
    'INCOMPLETE_TOLLED',
    'UNDER_COMMITTEE_REVIEW',
    'BOARD_ESCALATED',
    'APPROVED',
    'APPROVED_WITH_CONDITIONS',
    'DENIED',
    'WITHDRAWN',
    'STATUTORY_DEFAULT_APPROVED'
);

CREATE TABLE arc_applications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    hoa_id VARCHAR(64) NOT NULL REFERENCES hoa_instances(id) ON DELETE CASCADE,
    parcel_id VARCHAR(64) NOT NULL REFERENCES parcels(id) ON DELETE RESTRICT,
    applicant_user_id UUID NOT NULL REFERENCES users(id),
    application_number SERIAL,
    
    category arc_category_enum NOT NULL,
    project_title VARCHAR(255) NOT NULL,
    project_description TEXT NOT NULL,
    estimated_cost_cents INTEGER,
    
    contractor_name VARCHAR(255),
    contractor_license VARCHAR(128),
    contractor_phone VARCHAR(64),
    
    status arc_status_enum NOT NULL DEFAULT 'SUBMITTED_PENDING_TRIAGE',
    
    -- Statutory 30-Day Clock Management
    statutory_deadline_days INTEGER NOT NULL DEFAULT 30,
    clock_started_at TIMESTAMPTZ,
    clock_tolled_at TIMESTAMPTZ,
    tolled_cumulative_seconds INTEGER NOT NULL DEFAULT 0,
    statutory_deadline_at TIMESTAMPTZ,
    decision_rendered_at TIMESTAMPTZ,
    
    -- Denial / Condition Metadata (Statutory Compliance)
    denial_covenant_section VARCHAR(255), -- e.g., 'Declaration Art. VIII, Sec. 4'
    denial_objective_reasons TEXT,        -- Mandatory factual explanation
    denial_corrective_recommendations TEXT,
    approval_conditions TEXT[],           -- Array of specific conditions
    
    -- Cryptographic Proofs & On-Chain Anchors
    application_packet_hash CHAR(64) NOT NULL, -- SHA-256 of combined initial submission
    determination_pdf_hash CHAR(64),          -- SHA-256 of final formal decision letter
    ledger_extrinsic_hash CHAR(66),           -- 0x... Substrate extrinsic hash
    ledger_block_number BIGINT,
    
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_arc_hoa_status ON arc_applications(hoa_id, status);
CREATE INDEX idx_arc_parcel ON arc_applications(parcel_id);
CREATE INDEX idx_arc_deadline ON arc_applications(statutory_deadline_at) WHERE status = 'UNDER_COMMITTEE_REVIEW';
```

### 3.2 Table: `arc_attachments`
Stores exhibits, site surveys, color swatches, permits, and defect notices.

```sql
CREATE TYPE arc_attachment_type_enum AS ENUM (
    'SITE_SURVEY',
    'ARCHITECTURAL_BLUEPRINT',
    'COLOR_SWATCH_SAMPLE',
    'CONTRACTOR_INSURANCE_COI',
    'MUNICIPAL_PERMIT',
    'DEFECT_NOTICE',
    'CURE_SUBMISSION',
    'DETERMINATION_LETTER'
);

CREATE TABLE arc_attachments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    application_id UUID NOT NULL REFERENCES arc_applications(id) ON DELETE CASCADE,
    file_name VARCHAR(255) NOT NULL,
    file_type arc_attachment_type_enum NOT NULL,
    mime_type VARCHAR(128) NOT NULL,
    file_size_bytes BIGINT NOT NULL,
    storage_path TEXT NOT NULL,                -- GCS/S3 encrypted bucket path
    sha256_hash CHAR(64) NOT NULL,            -- In-browser verified SHA-256
    uploaded_by_user_id UUID NOT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_arc_attachments_app ON arc_attachments(application_id);
```

### 3.3 Table: `arc_reviews`
Records individual roll-call votes, comments, and recommendations from committee members (`HAO_COMMITTEE`).

```sql
CREATE TYPE arc_vote_decision_enum AS ENUM (
    'APPROVE',
    'APPROVE_WITH_CONDITIONS',
    'DENY',
    'ABSTAIN'
);

CREATE TABLE arc_reviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    application_id UUID NOT NULL REFERENCES arc_applications(id) ON DELETE CASCADE,
    reviewer_user_id UUID NOT NULL REFERENCES users(id),
    reviewer_role VARCHAR(64) NOT NULL, -- 'ARC_CHAIR', 'ARC_MEMBER', 'BOARD_DIRECTOR'
    
    decision arc_vote_decision_enum NOT NULL,
    recommended_conditions TEXT[],
    covenant_citations VARCHAR(255)[],
    notes_to_applicant TEXT,
    internal_notes TEXT,
    
    signature_hash CHAR(64) NOT NULL,   -- Cryptographic commitment of review
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX idx_arc_single_review_per_user ON arc_reviews(application_id, reviewer_user_id);
```

### 3.4 Table: `arc_precedents`
Historical indexed decisions used by the comparative precedent engine to prevent selective enforcement.

```sql
CREATE TABLE arc_precedents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    hoa_id VARCHAR(64) NOT NULL REFERENCES hoa_instances(id) ON DELETE CASCADE,
    application_id UUID NOT NULL REFERENCES arc_applications(id) ON DELETE CASCADE,
    category arc_category_enum NOT NULL,
    keywords TEXT[] NOT NULL,           -- e.g. ['fence', 'vinyl', 'white', '6ft']
    determination arc_status_enum NOT NULL,
    summary_description TEXT NOT NULL,
    approved_materials TEXT[],
    governing_covenant_sections VARCHAR(255)[],
    decided_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX idx_arc_precedents_lookup ON arc_precedents USING GIN (keywords);
CREATE INDEX idx_arc_precedents_cat ON arc_precedents(hoa_id, category);
```

---

## 4. Substrate Blockchain Runtime Integration (`pallet-hao-referenda`)

Track 4 uses Substrate extrinsics under origin `HAO_COMMITTEE` or `HAO_BOARD` to permanently anchor architectural decisions.

### 4.1 On-Chain Storage Mapping
```rust
#[pallet::storage]
#[pallet::getter(fn arc_records)]
pub type ArcRecords<T: Config> = StorageDoubleMap<
    _,
    Blake2_128Concat, T::HaoId,
    Blake2_128Concat, u32, // Application Number
    ArcRecordData<T::AccountId, T::BlockNumber>,
    OptionQuery,
>;

#[derive(Clone, Encode, Decode, Eq, PartialEq, RuntimeDebug, TypeInfo, MaxEncodedLen)]
pub struct ArcRecordData<AccountId, BlockNumber> {
    pub parcel_id: [u8; 32],
    pub packet_hash: [u8; 32],        // SHA-256 of application packet
    pub determination_hash: [u8; 32], // SHA-256 of final decision letter
    pub determination: ArcDetermination,
    pub statutory_deadline_block: BlockNumber,
    pub decided_block: BlockNumber,
    pub certifying_official: AccountId,
}

#[derive(Clone, Encode, Decode, Eq, PartialEq, RuntimeDebug, TypeInfo, MaxEncodedLen)]
pub enum ArcDetermination {
    Approved,
    ApprovedWithConditions,
    Denied,
    DefaultApprovedByTimeout,
}
```

### 4.2 Extrinsic: `anchor_arc_determination`
```rust
#[pallet::call]
impl<T: Config> Pallet<T> {
    #[pallet::call_index(40)]
    #[pallet::weight(T::WeightInfo::anchor_arc_determination())]
    pub fn anchor_arc_determination(
        origin: OriginFor<T>,
        hao_id: T::HaoId,
        application_number: u32,
        parcel_id: [u8; 32],
        packet_hash: [u8; 32],
        determination_hash: [u8; 32],
        determination: ArcDetermination,
    ) -> DispatchResult {
        let sender = ensure_signed(origin)?;
        
        // 1. Verify caller has HAO_COMMITTEE or HAO_BOARD authority for this HOA
        ensure!(
            Self::has_committee_authority(&sender, &hao_id),
            Error::<T>::UnauthorizedCommitteeMember
        );

        let current_block = <frame_system::Pallet<T>>::block_number();

        // 2. Insert record into double map
        ArcRecords::<T>::insert(
            &hao_id,
            &application_number,
            ArcRecordData {
                parcel_id,
                packet_hash,
                determination_hash,
                determination: determination.clone(),
                statutory_deadline_block: current_block,
                decided_block: current_block,
                certifying_official: sender.clone(),
            },
        );

        // 3. Emit event for Subsquid Indexer
        Self::deposit_event(Event::ArcDeterminationAnchored {
            hao_id,
            application_number,
            determination,
            determination_hash,
            certifying_official: sender,
        });

        Ok(())
    }
}
```

---

## 5. UI/UX Specifications: 3 Dedicated Station Interfaces

### 5.1 Station 1: Homeowner Submission Intake & Status Tracker
**Routes:** `/arc/new` (Submission) & `/arc/[id]` (Status Portal)  
**Actor:** Property Owner (`HAO_MEMBER` / `HAO_VOTER`)

1. **Category Selection:** Homeowner chooses modification category (Paint, Roof, Fence, Solar, Addition).
2. **Dynamic Requirement Checklist:** Displays statutory document requirements based on category (contractor license, insurance, site survey, color swatches).
3. **In-Browser Hashing:** Computes file hashes locally via `waindow.crypto.subtle.digest('SHA-256')` before upload.
4. **Live Status Tracking:** Active countdown timeline showing progress (e.g., *Day 12 of 30 – Committee Review Active*) and tolling alerts.
5. **Download Certificate:** Upon approval, downloads the ARC Approval Certificate with embedded QR verification code.

---

### 5.2 Station 2: CAM & Admin Processing Queue
**Route:** `/admin/arc` (or `/cam/arc` for portfolio view)  
**Actor:** Licensed CAM (`HAO_MANAGER`) or Board Secretary (`HAO_BOARD`)

**Administrative Clock Controls:**
1. **Start Statutory Clock:** Validates completeness and triggers the 30-day countdown timer.
2. **Issue Defect Notice & Toll Clock:** Issues formal statutory notice of missing exhibits and freezes the countdown until cured by applicant.
3. **Escalate to Board:** If committee faces quorum delays by Day 25, auto-escalates to Board of Directors to prevent statutory default approval.

---

### 5.3 Station 3: Committee Deliberation & Precedent Engine
**Route:** `/admin/arc/[id]/review`  
**Actor:** ARC Committee Member (`HAO_COMMITTEE`)

**Precedent Matching Logic:**
1. System auto-queries `arc_precedents` by category and keywords (e.g., float vinyl fence, bronze aluminum, roof tiles).
2. Displays past approvals and denials side-by-side with governing declaration sections.
3. **Consistency Alerts:** Highlights if a request matches an existing approved modification on the same street to prevent selective enforcement.
4. **Statutory Denial Guard:** Disables denial submission unless (a) a specific Declaration Article/Section is selected, (b) an objective factual reason is provided, and (c) actionable corrective recommendations are given.

---

## 6. Automated Evidentiary Delivery & Estoppel Integration

1. **Certified Decision Packet:**
   - Upon committee sign-off, Iris compiles a formal, tamper-evident PDF decision letter.
   - Includes: Application date, complete exhibit inventory, committee vote breakdown, specific covenant citations, conditions of approval, and embedded QR code linking to `chttps://chain.aequitasnexus.com`.
2. **Automated Estoppel Linkage:**
   - Approved modifications automatically attach to the property's parcel records in the database.
   - When an **Estoppel / Resale Certificate** is ordered (`43-automated-estoppel-resale-certificates-spec.md`), the system automatically references approved modifications, protecting the incoming buyer from unexpected covenant violations.
3. **Default Approval Circuit Breaker:**
   - If an association allows the 30-day clock to reach 0 days without rendering a decision, Iris transitions the record to `STATUTORY_DEFAULT_APPROVED` and notifies board counsel, preventing illegal post-deadline denial enforcement.

---

## 7. Developer Implementation Checklist (`antigravity`)

- [ ] **Phase 1: Database Migration & RLS**
  - [ ] Execute SQL schema for `arc_applications`, `arc_attachments`, `arc_reviews`, and `arc_precedents`.
  - [ ] Implement RLS policies: Members read/write own submissions; Committee and CAM roles read/manage all community applications.
- [ ] **Phase 2: Statutory Clock Engine & Worker**
  - [ ] Build background worker / cron job to calculate elapsed statutory days and tolling intervals.
  - [ ] Implement automated escalation alerts at Day 15, Day 25, and Day 28.
- [ ] **Phase 3: Substrate Extrinsic & Indexer Mapping**
  - [ ] Add `anchor_arc_determination` extrinsic call to `pallet-hao-referenda`.
  - [ ] Update Subsquid indexer to ingest `ArcDeterminationAnchored` events into GraphQL schema.
- [ ] **Phase 4: Frontend Component Suite**
  - [ ] Build `/arc/new` homeowner application intake wizard with browser-side SHA-256 calculation.
  - [ ] Build `/admin/arc` triage and management queue with countdown badges.
  - [ ] Build `/admin/arc/[id]/review` committee review screen with Anonymized Precedent Log comparison.
  - [ ] Build `/arc/[id]` public/homeowner status and certificate download page.
- [ ] **Phase 5: Automated E2E Testing**
  - [ ] Add Playwright test suite verifying: (a) 30-day clock initiation, (b) tolling on incomplete notice, (c) mandatory covenant citation enforcement on denials, and (d) Substrate ledger anchoring.
