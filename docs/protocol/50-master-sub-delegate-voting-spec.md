# HAO Protocol & Iris: Master–Sub Association Delegate Voting Specification

**Document ID:** `50-master-sub-delegate-voting-spec`  
**File Path:** `docs/specifications/50-master-sub-delegate-voting-spec.md`  
**Status:** Approved Technical Architecture & Implementation Blueprint  
**Target Developer Persona:** `antigravity` (Full-Stack Next.js / PostgreSQL / Substrate / GraphQL Engineers)  
**Applicable Statutes:** Florida Statutes § 720.301, § 720.303, § 720.306, § 720.3075, § 720.3033  
**Target Architecture:** Multi-Tier Organization Hierarchy, Sub-HOA Homeowner Instruction Engine, Weighted Delegate Representation, and Ledger Audit Logging  

---

## 1. Executive Summary & Problem Definition

In master-planned developments (such as large 2,000+ to 4,000+ parcel communities like Chapel Trail), governance is traditionally executed via a **Two-Tier Representative (Delegate) Voting Model**:
1. Individual homeowners belong to a local **Sub-Association** (neighborhood village, pod, or cluster).
2. Each Sub-Association designates a single **Voting Representative** (and Alternate) to cast the sub-community’s collective votes at the **Master Association Annual Meeting**.
3. At the Master meeting, a tiny room of 9 to 17 representatives casts block votes representing thousands of homes.

### The Systemic Failure Modes Exposed in Real Communities:
* **The Disenfranchisement Gap:** Thousands of homeowners have zero direct insight into candidate slates or referenda. Representatives frequently vote based on personal favoritism or friendship rather than neighborhood consensus.
* **The Circular Proxy & Management Entrenchment Trap:** Management companies that manage both the Master Association and several Sub-Associations frequently collect blank proxies or pressure Sub-Association representatives into re-electing incumbent Master Board directors who perpetually renew the management company's contracts unbid.
* **Missing Auditability:** There is no recorded evidence proving whether a Voting Representative cast their ballot according to their neighborhood's wishes or defied them.

### The Iris Solution: Transparent Directed Delegation
Iris preserves the legal delegate structure required by recorded Master Covenants while transforming it into a **verifiable, participatory democracy**:
1. **Universal Master Candidate Intake:** Any eligible homeowner across all Sub-Associations can self-nominate and publish a verified candidate profile on the Master Election Hub.
2. **Stage 1 (Sub-HOA Homeowner Instruction Poll):** Homeowners in each Sub-Association cast confidential ballots to **instruct** their Voting Representative on how to vote.
3. **Stage 2 (Weighted Delegate Ballot Submission):** The Voting Representative submits their sub-association's weighted vote (either **Proportional Split** or **Unit Rule / Block Vote**, per local bylaws).
4. **Automated Mandate Deviation Alert:** If a representative attempts to vote contrary to their community’s instruction mandate, Iris logs the deviation on-chain and flags it publicly on the community audit page.

---

## 2. Multi-Tier Entity Hierarchy & Data Model

To support multi-tier communities, the database schema must establish parent-child relationships between Master Associations and Sub-Associations, map parcels to both levels, and track weighted voting delegates.

### A. PostgreSQL Schema Migrations

```sql
-- 1. Extend Organizations Table for Hierarchy
ALTER TABLE organizations 
ADD COLUMN IF NOT EXISTS parent_org_id UUID REFERENCES organizations(id) ON DELETE SET NULL,
ADD COLUMN IF NOT EXISTS org_tier VARCHAR(20) DEFAULT 'INDEPENDENT', -- 'MASTER' | 'SUB_HOA' | 'INDEPENDENT'
ADD COLUMN IF NOT EXISTS delegate_voting_mode VARCHAR(30) DEFAULT 'PROPORTIONAL'; -- 'PROPORTIONAL' | 'UNIT_RULE' | 'DISCRETIONARY'

CREATE INDEX IF NOT EXISTS idx_organizations_parent ON organizations(parent_org_id);

-- 2. Extend Parcels for Multi-Tier Association Membership
ALTER TABLE parcels
ADD COLUMN IF NOT EXISTS sub_hoa_id UUID REFERENCES organizations(id) ON DELETE SET NULL,
ADD COLUMN IF NOT EXISTS master_hoa_id UUID REFERENCES organizations(id) ON DELETE SET NULL,
ADD COLUMN IF NOT EXISTS voting_weight DECIMAL(8,2) DEFAULT 1.00;

CREATE INDEX IF NOT EXISTS idx_parcels_sub_hoa ON parcels(sub_hoa_id);
CREATE INDEX IF NOT EXISTS idx_parcels_master_hoa ON parcels(master_hoa_id);

-- 3. Designate Sub-Association Voting Representatives
CREATE TABLE sub_hoa_representatives (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sub_hoa_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  master_hoa_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  parcel_id UUID NOT NULL REFERENCES parcels(id) ON DELETE CASCADE,
  role_type VARCHAR(30) NOT NULL DEFAULT 'PRIMARY_REP', -- 'PRIMARY_REP' | 'ALTERNATE_REP'
  term_start_date DATE NOT NULL,
  term_end_date DATE NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE', -- 'ACTIVE' | 'REVOKED' | 'EXPIRED'
  certified_by_secretary_id UUID REFERENCES users(id),
  certification_document_url TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(sub_hoa_id, role_type, term_end_date)
);

CREATE INDEX IF NOT EXISTS idx_sub_hoa_rep_user ON sub_hoa_representatives(user_id, status);

-- 4. Master-to-Sub Instruction & Delegation Records
CREATE TABLE master_referenda_delegations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  master_referendum_id UUID NOT NULL REFERENCES referenda(id) ON DELETE CASCADE,
  sub_hoa_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  sub_instruction_poll_id UUID REFERENCES referenda(id) ON DELETE SET NULL,
  representative_id UUID REFERENCES sub_hoa_representatives(id),
  
  -- Calculated Community Metrics
  total_eligible_parcels INTEGER NOT NULL,
  total_votes_weight DECIMAL(10,2) NOT NULL,
  homeowner_turnout_count INTEGER DEFAULT 0,
  turnout_percentage DECIMAL(5,2) DEFAULT 0.00,
  
  -- The Aggregated Homeowner Instruction Mandate
  instruction_tallies JSONB NOT NULL DEFAULT '{}', -- e.g. {"candidate_a": 140, "candidate_b": 80}
  instruction_closed_at TIMESTAMP WITH TIME ZONE,
  instruction_manifest_hash VARCHAR(66), -- SHA-256 of the sub-HOA instruction summary
  
  -- Representative's Final Cast Ballot at Master Level
  delegate_ballot_cast JSONB, -- e.g. {"candidate_a": 140, "candidate_b": 80}
  delegate_cast_at TIMESTAMP WITH TIME ZONE,
  delegate_user_id UUID REFERENCES users(id),
  
  -- Compliance Engine Flag
  is_mandate_compliant BOOLEAN DEFAULT true,
  deviation_reason TEXT,
  
  -- Cryptographic Proof
  onchain_commit_tx_hash VARCHAR(66),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_master_sub_delegation ON master_referenda_delegations(master_referendum_id, sub_hoa_id);
```

### B. User Role & Credential Taxonomy

In addition to standard roles (`HAO_BOARD`, `HAO_MANAGER`, `HAO_VOTER`, `HAO_RESIDENT`), Iris introduces:
* **`HAO_VOTING_REP`:** Assigned to the certified Voting Representative of a Sub-Association. Grants authority to cast weighted ballots on behalf of `sub_hoa_id` on Master referenda.
* **`HAO_VOTING_ALT`:** Alternate representative. Gains voting rights only if the Primary Representative fails to cast the ballot within 4 hours of the deadline or formally recuses themselves.

---

## 3. Candidate Nomination & Expression of Interest Hub

To prevent incumbent boards and management companies from quietly hiding notice of open seats:

### A. Notice of Candidacy Timeline (Fla. Stat. § 720.306)
1. **60 Days Prior to Master Election:** Master CAM or Secretary publishes the **Master Election Notice of Candidacy**. Iris automatically broadcasts an email and push alert to all verified deeded owners (`HAO_VOTER`) across *all* connected Sub-Associations.
2. **Self-Nomination Window (Open for 20 Days):** Any deeded owner in good standing in any Sub-HOA can submit their candidacy directly via `/elections/[master_id]/nominate`.

### B. Candidate Nomination Form Schema
The intake form collects standardized data to ensure fair comparisons:
* **Candidate Full Name & Verified Parcel ID** (Must match county property records).
* **Sub-Association Village/Cluster Name**.
* **Years of Residency**.
* **Professional Background & Qualifications** (Max 250 words).
* **Vision / Platform Statement** (Max 300 words).
* **Statutory Conflict-of-Interest Attestation (Fla. Stat. § 720.3033):**
  * Checkbox: *"I certify that neither I nor any immediate family member holds a financial, commercial, or employment interest in any active vendor, management company, or contractor doing business with the Master Association or any Sub-Association."*
  * Checkbox: *"I certify that I am not delinquent in any monetary obligation to the association for more than 90 days."*
* **Candidate Headshot Photo Upload**.

### C. The Master Candidate Directory (`/elections/[master_id]/candidates`)
All vetted candidates are indexed alphabetically with identical card formatting. Homeowners in every sub-neighborhood can review biographies, platforms, and conflict certifications side-by-side.

---

## 4. The Two-Stage Multi-Tier Voting Engine

```text
┌────────────────────────────────────────────────────────────────────────┐
│ STAGE 1: SUB-HOA INSTRUCTION PERIOD (Homeowners Direct Their Rep)      │
│ • Opens: 14 days prior to Master Annual Meeting                        │
│ • Closes: 48 hours prior to Master Annual Meeting                      │
│ • Homeowners vote directly on candidate slate via Passkey              │
│ • Aggregates total votes: (e.g. 140 for Smith, 80 for Doe)             │
│ • Computes SHA-256 Instruction Manifest Hash                           │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ Automated Hand-Off & Alert
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│ STAGE 2: REPRESENTATIVE BALLOT COMMIT (Master Meeting Session)         │
│ • Voting Rep logs in at /master/elections/[id]/cast-delegate           │
│ • Screen loads certified neighborhood instruction tally                │
│ • 1-Click "Submit Instructed Ballot" auto-fills exact parcel weights   │
│ • If Rep changes values, Iris marks vote NON-COMPLIANT & logs warning  │
│ • Ballots anchored to Aequitas Nexus Foundation ledger                 │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ Final Decryption & Certification
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│ STAGE 3: PUBLIC MASTER AUDIT PACKET & REVENUE ACCOUNTABILITY           │
│ • Certified Master Tally displays breakdown by Sub-Association         │
│ • 100% transparency eliminates backroom proxy stacking                 │
└────────────────────────────────────────────────────────────────────────┘
```

### Stage 1: Sub-HOA Instruction Period
1. When a Master election (`org_tier = 'MASTER'`) is launched, the Iris backend automatically clones linked **Instruction Polls** for every child Sub-HOA (`org_tier = 'SUB_HOA'`).
2. Homeowners in that Sub-HOA log in with their standard Passkey / Magic Link.
3. They see a clean instruction ballot:  
   > *"Sub-HOA #4 (The Palms): Instruct Your Voting Representative for the Master Board Election. Select up to 3 candidates."*
4. Homeowner selections are cast using confidential voter receipts (nullifier tokens).
5. At the 48-hour cut-off, the instruction window closes. Iris calculates:
   * **Total homeowner turnout** (e.g., 220 of 280 homes voted = 78.5% turnout).
   * **Aggregated candidate marks** (e.g., Candidate A: 160 marks, Candidate B: 110 marks, Candidate C: 40 marks).
   * **Instruction Manifest Hash:** `SHA256(sub_hoa_id + referendum_id + tallies + timestamp)`.

### Stage 2: Representative Ballot Commit (Master Level)
The Voting Representative logs in to `/master/elections/[id]/cast-delegate`:
* **If Mode is `PROPORTIONAL`:** Iris automatically distributes the sub-HOA's total voting weight according to the homeowner vote ratio:
  $$	ext{Allocated Weight}(A) = 	ext{Total Sub-HOA Weight} 	imes rac{	ext{Votes for } A}{	ext{Total Votes Cast}}$$
* **If Mode is `UNIT_RULE` (Block Vote):** The candidate(s) who won the majority of the local instruction poll receive 100% of the sub-association's voting weight.
* **The "One-Click Submit Mandate" Button:** The representative can simply click **"Submit Official Sub-HOA Instructed Ballot"**.
* **Anti-Rogue Safeguard:** If the representative manually overrides the numbers to vote for an unapproved candidate:
  1. The system displays a high-visibility warning: *"You are deviating from your neighborhood's certified instruction mandate."*
  2. The representative must enter a mandatory written explanation.
  3. The record is flagged with `is_mandate_compliant = false` and highlighted in red on the public Master Audit Explorer.

---

## 5. Substrate Runtime Extrinsic Architecture (`pallet-hao-referenda`)

To guarantee tamper-proof auditability, the Master-Sub delegation logic connects to the Aequitas Nexus Foundation ledger through two specialized extrinsics:

```rust
#[pallet::call]
impl<T: Config> Pallet<T> {
    /// Anchors the certified sub-association homeowner instruction manifest
    #[pallet::call_index(30)]
    #[pallet::weight(T::WeightInfo::anchor_delegate_instruction())]
    pub fn anchor_delegate_instruction(
        origin: OriginFor<T>,
        master_referendum_id: u32,
        sub_hoa_id: [u8; 16],
        instruction_manifest_hash: H256,
        turnout_count: u32,
        total_eligible: u32,
    ) -> DispatchResult {
        let sender = ensure_signed(origin)?;
        Self::ensure_manager_or_sub_secretary(&sender, sub_hoa_id)?;

        SubHoaInstructionRegistry::<T>::insert(
            (master_referendum_id, sub_hoa_id),
            InstructionRecord {
                manifest_hash: instruction_manifest_hash,
                turnout_count,
                total_eligible,
                anchored_at: <frame_system::Pallet<T>>::block_number(),
            },
        );

        Self::deposit_event(Event::DelegateInstructionAnchored {
            master_referendum_id,
            sub_hoa_id,
            instruction_manifest_hash,
        });

        Ok(())
    }

    /// Casts the weighted delegate ballot for the Master referendum
    #[pallet::call_index(31)]
    #[pallet::weight(T::WeightInfo::commit_delegate_ballot())]
    pub fn commit_delegate_ballot(
        origin: OriginFor<T>,
        master_referendum_id: u32,
        sub_hoa_id: [u8; 16],
        delegate_ballot_hash: H256,
        voting_weight: u64,
        is_compliant: bool,
    ) -> DispatchResult {
        let sender = ensure_signed(origin)?;
        Self::ensure_certified_voting_rep(&sender, sub_hoa_id)?;

        MasterDelegateBallots::<T>::insert(
            (master_referendum_id, sub_hoa_id),
            DelegateBallotRecord {
                representative: sender.clone(),
                delegate_ballot_hash,
                voting_weight,
                is_compliant,
                cast_at_block: <frame_system::Pallet<T>>::block_number(),
            },
        );

        Self::deposit_event(Event::DelegateBallotCommitted {
            master_referendum_id,
            sub_hoa_id,
            representative: sender,
            voting_weight,
            is_compliant,
        });

        Ok(())
    }
}
```

---

## 6. Frontend UI Stations for `antigravity`

### Station 1: Homeowner Instruction Screen (`/sub/[sub_id]/elections/[id]/instruct`)
* Header displays the parent Master Association name and local Sub-HOA name.
* Displays the candidate slate with bios, photos, and conflict-of-interest badges.
* Clear instructional banner:  
  > *"Your vote here directly instructs your Voting Representative on how to cast our community's 220 weighted votes at the Master Meeting."*
* Single-click Passkey vote submission returning an **Anonymous Voter Receipt Token**.

### Station 2: Voting Representative Dispatch Console (`/master/elections/[id]/cast-delegate`)
* Accessible only to users holding the `HAO_VOTING_REP` credential for that sub-association.
* Displays a summary card:
  * **Community Name:** *Sub-HOA #4 (The Palms)*
  * **Assigned Voting Weight:** *220 Parcels (220.00 Votes)*
  * **Local Homeowner Turnout:** *182 of 220 Parcels (82.7%)*
  * **Certified Instruction Mandate:**
    * *Candidate Jane Doe: 62% (136.40 votes)*
    * *Candidate John Smith: 38% (83.60 votes)*
* **Action Buttons:**
  * `[ Cast Official Instructed Ballot ]` (Green primary button — automatically allocates weights).
  * `[ Customize / Override Allocation ]` (Triggers secondary modal requiring justification and warning of public non-compliance flag).

### Station 3: Master Election Audit Explorer (`/elections/[master_id]/audit`)
* A public, non-login verification table showing all Sub-Associations:
  * Sub-HOA Village Name
  * Certified Representative Name
  * Number of Eligible Parcels
  * Homeowner Instruction Turnout %
  * Weighted Votes Cast
  * Mandate Compliance Badge:  
    * 🟢 **Faithful Mandate** (Representative voted exactly as instructed)
    * 🔴 **Divergent Ballot** (Representative overrode neighborhood instruction)
* 1-Click button to download the **Consolidated Master Election Legal Audit Packet (PDF)**.

---

## 7. Automated Playwright QA Test Suite

Antigravity must implement the following automated test specs in `tests/e2e/delegate-voting.spec.ts`:

1. **`TC-DELEGATE-01: Candidate Nomination Intake`**  
   Verify that a homeowner in `sub_hoa_01` can submit a candidacy form for `master_hoa_01`, and verify that their profile appears on the candidate directory after CAM approval.
2. **`TC-DELEGATE-02: Homeowner Instruction Ballot Isolation`**  
   Verify that a homeowner in `sub_hoa_01` can only cast instruction votes for `sub_hoa_01` and is blocked from casting instruction votes in `sub_hoa_02`.
3. **`TC-DELEGATE-03: Weighted Ballot Calculation`**  
   Verify that when 75% of homeowners in a 200-home sub-HOA instruct for Candidate A and 25% for Candidate B, the representative's console calculates exactly 150.00 votes for A and 50.00 votes for B under `PROPORTIONAL` mode.
4. **`TC-DELEGATE-04: Non-Compliant Delegate Flagging`**  
   Simulate a representative overriding the instruction tally to award 200 votes to Candidate B. Verify that the database marks `is_mandate_compliant = false` and that the Master Audit table displays the red `Divergent Ballot` flag with the representative's recorded reason.
5. **`TC-DELEGATE-05: Substrate Ledger Extrinsic Verification`**  
   Verify that `anchor_delegate_instruction` and `commit_delegate_ballot` extrinsics successfully write to block storage and are queryable via Subsquid GraphQL indexer.

---

## 8. Summary Checklist for `antigravity`

- [ ] **Database Migrations:** Apply `parent_org_id`, `org_tier`, `parcels` multi-tier keys, `sub_hoa_representatives`, and `master_referenda_delegations`.
- [ ] **Substrate Runtime:** Add `anchor_delegate_instruction` and `commit_delegate_ballot` to `pallet-hao-referenda`.
- [ ] **Subsquid Indexer:** Map `DelegateInstructionAnchored` and `DelegateBallotCommitted` events.
- [ ] **Frontend Intake:** Build `/elections/[master_id]/nominate` with conflict-of-interest attestations.
- [ ] **Frontend Instruction:** Build `/sub/[sub_id]/elections/[id]/instruct` for unit owners.
- [ ] **Frontend Dispatch:** Build `/master/elections/[id]/cast-delegate` for Voting Representatives.
- [ ] **Public Audit Hub:** Update Master Election Explorer with the Sub-HOA Delegate Transparency Table.
