# Protocol State Machine & Governance Tracks Spec (`01-state-machine-and-tracks.md`)

**Path:** `/docs/protocol/01-state-machine-and-tracks.md`  
**Status:** Approved / Architecture Baseline  
**Version:** 1.0.0  

---

## 1. Overview & Architectural Principles

The **HAO Protocol State Machine** implements a deterministic, multi-track governance pipeline inspired by **Polkadot OpenGov**, customized specifically for Homeowners Associations (HOAs).

By separating governance actions into isolated **Tracks** with distinct origin thresholds, decision parameters, and privacy modes, the protocol accommodates everything from non-binding advisory polls to formal board resolutions and statutory secret ballot votes.

---

## 2. Referendum Lifecycle State Machine

Every proposal transitions through a formal, deterministic state machine:

```
+-------+     +-----------+     +---------------+     +-----------+     +------------+     +-----------+     +-----------+
| Draft | --> | Submitted | --> | PreimageStored| --> | Reviewing | --> | VotingOpen | --> | Voting    | --> | Certified | --> | Enacted |
+-------+     +-----------+     +---------------+     +-----------+     +------------+     | Closed    |     +-----------+     +---------+
                                                                                           +-----------+
                                                                                                 |
                                                                                                 v
                                                                                           +-----------+
                                                                                           | Failed /  |
                                                                                           | Rejected  |
                                                                                           +-----------+
```

---

## 3. Governance Tracks & Origin Parameters

| Track ID | Track Name | Quorum Requirement | Approval Threshold | Privacy Mode | Statutory Context |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Track 1** | Advisory Polls | 10% Active Voters | Simple Majority (>50%) | Pseudonymous | Non-binding community sentiment |
| **Track 2** | Board Decisions | 100% Board Quorum | Majority of Board | Public Signed | Formal board resolutions & actions |
| **Track 3** | Member Votes | Statutory (e.g. 30-50%) | Supermajority / Statutory | Secret Ballot | Binding amendments, material contracts |
| **Track 4** | Architectural Review (ARC) | ARC Committee | Committee Majority | Public Signed | Design & alteration requests |
| **Track 5** | Financial Transparency | N/A (Publication) | Board Certification | Public Signed | Budget & reserve study publication |
| **Track 6** | Enforcement & Disputes | Committee Quorum | 2/3 Committee | Encrypted Hash | Fine hearings & violation disputes |
| **Track 7** | Emergency Actions | 50% Board Quorum | 2/3 Present Board | Public Signed | Fast-track emergency repairs |

---

## 4. On-Chain Data Structures (Rust / Substrate)

```rust
use frame_support::pallet_prelude::*;
use sp_core::H256;

#[derive(Clone, Encode, Decode, Eq, PartialEq, RuntimeDebug, MaxEncodedLen, TypeInfo)]
pub enum PrivacyMode {
    Pseudonymous,
    PublicSigned,
    SecretBallot,
    EncryptedHash,
}

#[derive(Clone, Encode, Decode, Eq, PartialEq, RuntimeDebug, MaxEncodedLen, TypeInfo)]
pub enum ReferendumStatus {
    Draft,
    Submitted,
    PreimageStored,
    Reviewing,
    VotingOpen,
    VotingClosed,
    Passing,
    Failing,
    Certified,
    Enacted,
    Rejected,
}

#[derive(Clone, Encode, Decode, Eq, PartialEq, RuntimeDebug, MaxEncodedLen, TypeInfo)]
pub struct TrackConfig {
    pub track_id: u8,
    pub name: [u8; 32],
    pub min_quorum_ppm: u32,       // Parts-per-million (e.g. 100,000 = 10%)
    pub min_approval_ppm: u32,     // Parts-per-million (e.g. 500,000 = 50%)
    pub voting_period_blocks: u32,
    pub privacy_mode: PrivacyMode,
}
```

---

## 5. Preimage & Proposal Decoupling

To prevent ledger bloat while maintaining cryptographic tamper-evidence, proposal descriptions, PDFs, and legal exhibits are **never stored directly on-chain**. Instead:

1. Off-chain documents are hashed using **SHA-256**.
2. The hash digest and storage URI (e.g., IPFS or Arweave URI) are stored as a **Preimage** on-chain.
3. The referendum refers directly to the `preimage_hash`.
