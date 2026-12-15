# HAO Protocol: Delegation & Revocable Proxy Module Specification

**File Path:** `/docs/protocol/08-delegation-proxy-module.md`  
**Module Name:** `hao-referenda::delegation`  
**Status:** Approved Specification  
**Version:** 1.0.0  

---

## 1. Executive Summary & Purpose

In community associations (HOAs/COAs), property owners frequently cannot attend every meeting or review every governance proposal. Traditional proxy voting in HOAs, however, is notoriously vulnerable to coercion, "proxy harvesting" by board factions, lost paper proxies, and disputes over proxy validity.

The **HAO Protocol Delegation & Revocable Proxy Module** introduces a cryptographic, track-specific delegation engine adapted from **Polkadot OpenGov**. It enables verified parcel owners (`HAO_VOTER` credential holders) to delegate their voting power to trusted neighbors, committee members, or subject-matter experts while strictly preserving:

1. **Instant Revocability:** Owners retain absolute authority to override a delegate's vote on any specific referendum or revoke the proxy entirely at any time.
2. **Statutory Alignment (Fla. Stat. § 720.306(8)):** Enforces state legal limits on proxy expiration (e.g., automatic 90-day expiration), digital signature validation, and parcel-bound authority.
3. **Track-Specific Isolation:** Owners can delegate routine advisory polls or budget reviews while retaining direct voting control over binding director elections or special assessment referenda.
4. **Anti-Concentration Safeguards:** Prevents malicious proxy harvesting by enforcing community-configured delegation caps.

---

## 2. On-Chain vs. Off-Chain System Architecture

```
   ┌────────────────────────────────────────────────────────────────────────┐
   │                       HOMEOWNER / PARCEL OWNER                         │
   └───────────────────────────────────┬────────────────────────────────────┘
                                       │
                         [Passkey / Web3 Signature]
                                       │
                                       ▼
┌───────────────────────────────────────────────────────────────────────────┐
│                          NEXT.JS FRONTEND LAYER                           │
│  /app/proposals/delegation                                                │
│  • Visual Proxy Manager UI                                                │
│  • Track Selection & Delegation Form                                      │
│  • Active Proxy Audit Receipts & Overrides                                │
└───────────────────────────────────┬────────────────────────────────────┘
                                       │
                               [RPC Transaction]
                                       │
                                       ▼
┌───────────────────────────────────────────────────────────────────────────┐
│                       HAO PROTOCOL (RUST LEDGER)                          │
│  protocol/crates/hao-referenda/src/delegation.rs                         │
│                                                                           │
│  ├── Delegation Storage Map: (ParcelId, TrackId) => DelegationRecord      │
│  ├── Circularity Prevention Guard (A -> B -> C -> A check)                │
│  ├── Statutory Expiration Check (Fla. Stat. § 720.306(8))                 │
│  └── Active Delegation Cap Validator (Max Proxies per Account)            │
└───────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Statutory & Legal Compliance Framework

### 3.1 Florida Chapter 720 Alignment (Fla. Stat. § 720.306(8))
Under Florida Homeowners' Association law, proxy voting is subject to strict statutory boundaries:
* **Writing / Digital Proof:** Proxies must be signed by the parcel owner or an authorized digital agent.
* **Expiration Limits:** A proxy is valid only for the specific meeting or duration designated, and automatically expires **90 days** after the date of execution.
* **Revocability:** Any proxy is revocable at any time at the pleasure of the parcel owner executing it.
* **Physical Presence / Direct Vote Override:** If a parcel owner casts a ballot directly on a referendum, their direct vote automatically supersedes any vote cast by their proxy holder for that referendum.

### 3.2 Mitigation of Remote Voting & Proxy Vulnerabilities
As highlighted in election security research by **Rivest, Park, Specter et al. (MIT DCI)**, remote proxy mechanisms can introduce coercion risks and ballot harvesting. HAO Protocol mitigates these risks through:
* **Real-time Vote Overrides:** If a delegate casts a vote that the parcel owner disagrees with, the owner can overwrite the delegate's vote prior to the closing of the voting window.
* **Public Delegation Audit Logs:** All active proxy relationships and track delegations are indexed on-chain, rendering covert proxy collection impossible.

---

## 4. Track-Specific & Granular Delegation Mechanics

Delegation in HAO Protocol is configured per **Governance Track** (see `/docs/protocol/01-state-machine-and-tracks.md`).

| Governance Track | Track ID | Default Delegation Allowed? | Statutory Rules & Max Duration |
| :--- | :--- | :--- | :--- |
| **Advisory Polls** | `TrackId(1)` | ✅ Allowed | Fully revocable; 90-day auto-expiry |
| **Board Decisions** | `TrackId(2)` | ❌ Forbidden | Board fiduciary votes cannot be delegated |
| **Member Secret Ballots** | `TrackId(3)` | ⚠️ Restricted | Requires statutory proxy execution; 90-day limit |
| **Architectural Review (ARC)** | `TrackId(4)` | ✅ Allowed | Fully revocable |
| **Financial Transparency** | `TrackId(5)` | ✅ Allowed | Fully revocable |
| **Enforcement & Disputes** | `TrackId(6)` | ❌ Forbidden | Confidential case-bound participation only |
| **Emergency Actions** | `TrackId(7)` | ❌ Forbidden | Reserved for direct board origin |

---

## 5. Rust Implementation Specification (`hao-referenda::delegation`)

### 5.1 On-Chain Data Structures

```rust
pub use crate::types::{ParcelId, TrackId, AccountId, BlockNumber};

/// Represents the scope of a delegation assignment
#[derive(Clone, Encode, Decode, Eq, PartialEq, RuntimeDebug, TypeInfo, MaxEncodedLen)]
pub enum DelegationScope {
    /// Applies across all permitted tracks
    Global,
    /// Applies strictly to a specific governance track
    Track(TrackId),
    /// Applies to a single specific referendum ID
    Referendum(u32),
}

/// On-chain storage structure for an active proxy delegation
#[derive(Clone, Encode, Decode, Eq, PartialEq, RuntimeDebug, TypeInfo, MaxEncodedLen)]
pub struct DelegationRecord<AccountId, BlockNumber> {
    /// The parcel ID whose voting weight is being delegated
    pub parcel_id: ParcelId,
    /// The account ID authorized to vote as proxy
    pub delegate: AccountId,
    /// Scope of the proxy assignment
    pub scope: DelegationScope,
    /// Block height at which the delegation was created
    pub created_at: BlockNumber,
    /// Block height at which the delegation automatically expires (Fla. Stat. § 720.306(8))
    pub expires_at: BlockNumber,
    /// Flag indicating whether the delegation is active or revoked
    pub is_active: bool,
}

/// Errors returned by the delegation module
#[derive(Clone, Encode, Decode, Eq, PartialEq, RuntimeDebug, TypeInfo)]
pub enum DelegationError {
    /// An account cannot delegate to itself
    SelfDelegationNotAllowed,
    /// Target delegate account does not hold a valid credential
    InvalidDelegate,
    /// Delegation is explicitly disabled for this governance track
    DelegationForbiddenOnTrack,
    /// Delegating would create a circular dependency (e.g., A -> B -> C -> A)
    CircularDelegationDetected,
    /// Delegate has reached the maximum permitted proxy concentration cap
    ProxyCapExceeded,
    /// The delegation record has expired according to statutory duration limits
    DelegationExpired,
    /// The parcel is suspended (e.g., Fla. Stat. § 720.305 delinquency) and cannot vote
    ParcelSuspended,
    /// No active delegation found to revoke
    DelegationNotFound,
}
```

### 5.2 Core State Storage Maps

```rust
// Storage mapping: (ParcelId, TrackId) => DelegationRecord
#[pallet::storage]
#[pallet::getter(fn delegations)]
pub type Delegations<T: Config> = StorageDoubleMap<
    _,
    Twox64Concat, ParcelId,
    Twox64Concat, TrackId,
    DelegationRecord<T::AccountId, T::BlockNumber>,
    OptionQuery,
>;

// Storage mapping: Delegate AccountId => Count of active proxy parcels assigned
#[pallet::storage]
#[pallet::getter(fn proxy_counts)]
pub type DelegateProxyCount<T: Config> = StorageMap<
    _,
    Blake2_128Concat, T::AccountId,
    u32,
    ValueQuery,
>;
```

### 5.3 Extrinsic Functions

1. `delegate(origin, parcel_id, delegate, track_id, duration_blocks)`:
   * Validates `origin` owns or controls `parcel_id`.
   * Checks that `track_id` permits delegation.
   * Runs `detect_circular_delegation(parcel_id, delegate)`.
   * Checks `DelegateProxyCount(delegate) < MaxProxiesPerAccount`.
   * Calculates `expires_at = min(current_block + duration_blocks, current_block + STATUTORY_MAX_BLOCKS)`.
   * Stores `DelegationRecord` and increments proxy count.
   * Emits `DelegationSet { parcel_id, delegate, track_id, expires_at }`.

2. `undelegate(origin, parcel_id, track_id)`:
   * Validates `origin` owns `parcel_id`.
   * Retrieves `DelegationRecord`, sets `is_active = false`.
   * Decrements `DelegateProxyCount(delegate)`.
   * Emits `DelegationRevoked { parcel_id, track_id }`.

3. `override_vote(origin, parcel_id, referendum_id, vote_choice)`:
   * Allows the parcel owner to directly cast a vote on `referendum_id`.
   * If the delegate had already voted using the parcel's weight, the delegate's vote contribution for `parcel_id` is replaced by `vote_choice`.
   * Emits `DelegationOverridden { parcel_id, referendum_id, new_vote: vote_choice }`.

---

## 6. Frontend & User Experience Integration

### 6.1 Route Structure (`apps/web`)
* **`/proposals/delegation`:** Dedicated proxy manager dashboard.
* **`/components/delegation/ProxyManagerCard.tsx`:** UI card displaying active delegates, track filters, expiration countdowns, and instant 1-click revocation buttons.
* **`/components/referenda/VoteModal.tsx`:** Highlights when a user is casting a vote using inherited proxy weight vs. direct parcel weight.

### 6.2 Passkey & Wallet Workflow
1. Homeowner selects "Delegate My Vote" on the Next.js portal.
2. Selects delegate from neighborhood directory or inputs a neighbor's verified address.
3. Chooses track scope (e.g., "All Advisory Polls").
4. Authenticates via **Passkey (WebAuthn)**.
5. The transaction registers on-chain with zero gas fees (subsidized via association paymaster).

---

## 7. Verification & Audit Trail

Every delegation action emits an immutable Substrate event recorded in the `hao-audit-records` crate:

```rust
#[pallet::event]
#[pallet::generate_deposit(pub(super) fn deposit_event)]
pub enum Event<T: Config> {
    /// A revocable proxy delegation was established
    DelegationSet {
        parcel_id: ParcelId,
        delegate: T::AccountId,
        track_id: TrackId,
        expires_at: T::BlockNumber,
    },
    /// A delegation was explicitly revoked by the parcel owner
    DelegationRevoked {
        parcel_id: ParcelId,
        track_id: TrackId,
    },
    /// A parcel owner overrode their proxy's vote on an active referendum
    DelegationOverridden {
        parcel_id: ParcelId,
        referendum_id: u32,
    },
}
```

These events enable auditors, election inspectors, or HOA counsel to reconstruct the exact proxy register at any historic block height, satisfying legal requirements for board meeting record audits.
