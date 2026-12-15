# Protocol Voting Module & Privacy Specifications (`07-voting-module.md`)

**File Location:** `/docs/protocol/07-voting-module.md`  
**Target Module:** `protocol/crates/hao-referenda/src/voting.rs`, `apps/web/app/referenda/[id]/vote/`  
**System Layer:** Substrate Pallets / ink! Smart Contracts, Homomorphic Tallying, Cryptographic Receipt Engine

---

## 1. Vote Categorization & Category Enums

Governance actions in HAO Protocol are strictly typed to enforce track-specific rules, quorum thresholds, and privacy requirements:

```rust
#[derive(Clone, Encode, Decode, Eq, PartialEq, RuntimeDebug, TypeInfo)]
pub enum VoteType {
    /// Non-binding homeowner sentiment poll (Track 1)
    AdvisoryPoll,
    /// Formal board resolution / roll-call vote (Track 2)
    BoardAction,
    /// Binding binding vote by parcel owners (Track 3)
    MemberVote,
    /// Director election vote with secret ballot requirements (Track 3)
    DirectorElection,
    /// Statutory budget approval vote (Track 5)
    BudgetRatification,
    /// Special assessment vote requiring statutory supermajority (Track 3)
    SpecialAssessment,
    /// Bylaw or CC&R amendment vote (Track 3)
    BylawAmendment,
    /// Architectural Review Committee decision (Track 4)
    ArchitecturalDecision,
    /// Fast-tracked emergency repair authorization (Track 7)
    EmergencyAction,
}
```

---

## 2. Ballot Privacy Modes & Track Mapping

The system supports 5 distinct privacy modes mapped to specific governance tracks:

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                                 Ballot Privacy Modes                                   │
├───────────────────┬───────────────────────────────────┬────────────────────────────────┤
│ Privacy Mode      │ Description                       │ Mapped Governance Tracks       │
├───────────────────┼───────────────────────────────────┼────────────────────────────────┤
│ 1. PublicVote     │ Public voter identity & choice    │ Board Decisions (Track 2),     │
│                   │ logged on-chain (roll-call)       │ ARC Decisions (Track 4)        │
├───────────────────┼───────────────────────────────────┼────────────────────────────────┤
│ 2. PrivateVote    │ Identity logged; individual       │ Financial Transparency         │
│                   │ choices aggregated until close    │ Notices (Track 5)              │
├───────────────────┼───────────────────────────────────┼────────────────────────────────┤
│ 3. SecretBallot   │ Identity authenticated; vote      │ Member Secret Ballots          │
│                   │ choice detached via Commit-Reveal │ (Track 3), Director Elections  │
├───────────────────┼───────────────────────────────────┼────────────────────────────────┤
│ 4. AnonymousReceipt│ Voter gets cryptographic proof   │ Advisory Polls (Track 1)       │
│                   │ receipt; vote tallied anonymously │                                │
├───────────────────┼───────────────────────────────────┼────────────────────────────────┤
│ 5. OffChainEncrypted│ Homomorphically encrypted tally  │ Sensitive Disputes & Legal     │
│                   │ with multi-key threshold reveal   │ Settlements (Track 6)          │
└───────────────────┴───────────────────────────────────┴────────────────────────────────┘
```

---

## 3. Mitigation of Electronic Voting Risks (MIT DCI Research)

Incorporating election security principles from **Rivest, Park, Specter et al. (MIT DCI)**:

1. **Commit-Reveal & Homomorphic Tallying:** Prevents early vote count leaks that cause "bandwagon effects" or enable voter coercion while polls remain open.
2. **Anonymous Vote Receipts:** Emits a unique receipt hash (`receipt_hash = SHA256(ballot_salt + voter_secret)`) allowing homeowners to verify that their ballot was included in the final tally without revealing how they voted.
3. **Software Independence & Reconciliation:** Generates exportable, standardized audit packages enabling physical paper ballot cross-audits during contested elections.

---

## 4. Statutory Compliance (Florida Chapter 720)

### 4.1 Florida Chapter 720 Statutory Rules
* **Fla. Stat. § 720.317 (Electronic Voting):** Enforces authenticated parcel ownership verification via `HAO_VOTER` Soulbound credentials while preserving secret ballot separation for binding votes.
* **Fla. Stat. § 720.305 (Delinquency Suspensions):** Automatically queries parcel status prior to ballot processing. Suspended parcels (>90 days delinquent) are rejected at the smart contract level and excluded from active quorum denominators.

---

## 5. On-Chain Rust Data Structures (`hao-referenda::voting`)

```rust
#[derive(Clone, Encode, Decode, Eq, PartialEq, RuntimeDebug, TypeInfo)]
pub struct BallotCommitment {
    /// Hash commitment: SHA256(voter_address + choice + salt)
    pub commitment_hash: [u8; 32],
    /// Block number when commitment was logged
    pub committed_at: u64,
    /// Track privacy mode enforced for this ballot
    pub privacy_mode: PrivacyMode,
}

#[derive(Clone, Encode, Decode, Eq, PartialEq, RuntimeDebug, TypeInfo)]
pub struct TallyResult {
    /// Total affirmative votes cast
    pub ayes: u128,
    /// Total negative votes cast
    pub nays: u128,
    /// Total abstentions
    pub abstentions: u128,
    /// Total eligible voting power at poll close
    pub total_eligible_voters: u128,
    /// Final quorum percentage achieved
    pub quorum_percentage: u32,
    /// Certification state
    pub is_certified: bool,
}
```

---

## 6. Substrate / ink! Events & Errors

```rust
#[pallet::event]
#[pallet::generate_deposit(pub(super) fn deposit_event)]
pub enum Event<T: Config> {
    /// Anonymous or public ballot logged on-chain
    BallotCast { referendum_id: u32, voter: T::AccountId, receipt_hash: [u8; 32] },
    /// Poll closed and votes aggregated
    TallyCompleted { referendum_id: u32, ayes: u128, nays: u128, quorum_achieved: bool },
    /// Election inspectors certified final result
    ResultCertified { referendum_id: u32, certified_by: T::AccountId },
}
```
