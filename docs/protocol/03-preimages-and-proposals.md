# Protocol Preimages & Proposal Registries Specification (`03-preimages-and-proposals.md`)

**File Location:** `/docs/protocol/03-preimages-and-proposals.md`  
**Target Module:** `protocol/crates/hao-referenda/src/preimage.rs`, `apps/web/app/referenda/[id]/`  
**System Layer:** Substrate / ink! Smart Contracts, IPFS / S3 Storage Vaults, Client-Side Cryptographic Verifiers

---

## 1. Architectural Strategy & OpenGov Preimage Decoupling

To prevent chain bloat while ensuring absolute document immutability, the **HAO Protocol** decouples lightweight on-chain referenda state machine records from heavy proposal payloads (such as multi-page PDFs, detailed budget spreadsheets, vendor contract bids, and markdown descriptions).

```
 ┌────────────────────────────────────────────────────────────────────────┐
 │                      Next.js Frontend / Off-Chain                      │
 └───────────────────────────────────┬────────────────────────────────────┘
                                     │
                 ┌───────────────────┴───────────────────┐
                 ▼                                       ▼
 ┌──────────────────────────────┐        ┌──────────────────────────────┐
 │     Off-Chain Payload Vault   │        │     Client Hash Computation  │
 │     (IPFS / Encrypted S3)    │        │  `preimage_hash = SHA256(M)` │
 ├──────────────────────────────┤        └───────────────┬──────────────┘
 │ • Full Markdown Text         │                        │
 │ • Attached PDFs & Budgets    │                        │
 │ • Meeting Agendas & Minutes  │                        │
 └───────────────┬──────────────┘                        │
                 │                                       │
                 └───────────────────┬───────────────────┘
                                     │
                                     ▼
 ┌────────────────────────────────────────────────────────────────────────┐
 │               On-Chain Substrate / ink! Ledger Registry                │
 ├────────────────────────────────────────────────────────────────────────┤
 │ • `preimage_hash`: [u8; 32]  (SHA-256 Digest)                          │
 │ • `storage_uri`: Vec<u8>     (IPFS CID or HTTPS Vault Pointer)        │
 │ • `submitter`: AccountId     (Proposer Identity)                       │
 │ • `block_timestamp`: u64     (Immutability & Publication Proof)        │
 │ • `deposit`: Balance         (Anti-Spam Collateral Deposit)            │
 └────────────────────────────────────────────────────────────────────────┘
```

---

## 2. On-Chain vs. Off-Chain Data Boundaries

| Data Field | Storage Location | Security / Cryptographic Purpose |
| :--- | :--- | :--- |
| **Full Proposal Narrative** | Off-Chain Vault (IPFS / S3) | Human readability, rich markdown rendering. |
| **Budget Attachments (PDF/XLSX)** | Off-Chain Vault (S3 / IPFS) | Document inspection and auditing. |
| **`preimage_hash` ([u8; 32])** | On-Chain (`hao-referenda`) | Unalterable 32-byte cryptographic anchor. |
| **`storage_uri` (URI Bytes)** | On-Chain (`hao-referenda`) | Decentralized pointer to raw payload. |
| **Submitter `AccountId`** | On-Chain (`hao-referenda`) | Identity attribution & anti-spam tracking. |
| **Block Timestamp (`u64`)** | On-Chain Ledger | Immutable proof of publication date & time. |

---

## 3. Rust Data Structures (`protocol/crates/hao-referenda/src/preimage.rs`)

```rust
use frame_support::pallet_prelude::*;
use sp_std::vec::Vec;

#[derive(Clone, Encode, Decode, Eq, PartialEq, RuntimeDebug, MaxEncodedLen, TypeInfo)]
pub struct PreimageStatus<AccountId, Balance, BlockNumber> {
    /// 32-byte SHA-256 or Blake2 hash of raw proposal payload
    pub preimage_hash: [u8; 32],
    /// Proposer account address
    pub submitter: AccountId,
    /// Anti-spam bond locked until proposal resolution
    pub deposit: Balance,
    /// Block height at which preimage was anchored
    pub submission_block: BlockNumber,
    /// URI pointer (e.g., ipfs://Qm... or https://vault.hao.gov/...)
    pub storage_uri: BoundedVec<u8, ConstU32<256>>,
    /// Current status of the preimage
    pub status: PreimageState,
}

#[derive(Clone, Encode, Decode, Eq, PartialEq, RuntimeDebug, MaxEncodedLen, TypeInfo)]
pub enum PreimageState {
    Unrequested,
    Requested,
    Completed,
    Expired,
}
```

---

## 4. Client-Side Cryptographic Verification Protocol

When a homeowner views a proposal packet at `/referenda/[id]`, the Next.js client executes automatic client-side verification:

```
[Fetch On-Chain Preimage Status] ────► Gets on-chain `preimage_hash` & `storage_uri`
                                                     │
[Fetch Payload from Storage URI] ────► Downloads raw markdown/PDF payload
                                                     │
[Client Hash Calculation]       ────► Computes `local_hash = SHA256(payload_bytes)`
                                                     │
[Hash Match Verification]       ────► Compare `local_hash == preimage_hash`
                                                     │
                      ┌──────────────────────────────┴──────────────────────────────┐
                      ▼                                                             ▼
     [MATCH] Render Green Verification Badge                       [MISMATCH] Render Warning Banner
     "Document Hash Verified: Unaltered"                           "CRITICAL: Document Tampered With!"
```

---

## 5. Statutory Alignment (Florida Chapter 720) & Security Guarantees

### 5.1 Florida Chapter 720 Compliance
* **Fla. Stat. § 720.303(4)(b) (Official Records Web Publication):** On-chain timestamped preimage digests serve as legally admissible proof that budget notices, contracts, and meeting minutes were published in compliance with statutory notice windows.
* **Notice Period Anchoring (Fla. Stat. § 720.303(2)(c)):** Enforces 48-hour meeting notice rules and 14-day special assessment notice rules by verifying block timestamps.

### 5.2 Mitigating Remote Voting Vulnerabilities
Addressing security risks identified by **Rivest, Park, Specter et al. (MIT DCI)**:
* **Anti-Bait-and-Switch:** Once a preimage hash is committed on-chain and linked to a referendum ID, the proposal narrative and terms cannot be silently modified while voting is active.
* **Pre-Voting Commitment Freeze:** Prevents malicious board members from altering contract details mid-vote.
