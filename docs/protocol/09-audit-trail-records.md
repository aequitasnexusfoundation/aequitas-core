# HAO Protocol: Audit Trail, Document Anchoring, & Record Vault Specification

**Document Identifier:** `/docs/protocol/09-audit-trail-records.md`  
**Status:** Approved / Specification  
**Version:** 1.0.0  
**Target Module:** `protocol/crates/hao-audit-records` & `apps/web/app/documents`

---

## 1. Executive Summary

The **HAO Audit Trail & Record Vault Module** (`hao-audit-records`) establishes an immutable, cryptographic provenance layer for Homeowners Association (HOA) governance. Rather than attempting to store large legal documents or personal health/financial data on-chain, the module implements a **dual-layer storage architecture**:

1. **Off-Chain Vault (Encrypted Storage / IPFS / S3):** Stores raw meeting minutes, official notices, budget spreadsheets, reserve studies, vendor contracts, and redacted dispute summaries.
2. **On-Chain Audit Registry (Substrate / ink! Ledger):** Stores lightweight 32-byte SHA-256 cryptographic digests, block timestamps, submitter account IDs, document metadata categories, and revocation/superseded flags.

This design directly satisfies statutory record-keeping mandates under **Florida Chapter 720 (Fla. Stat. § 720.303(4)(b))**, provides software-independent auditability for community decision-making as recommended in election security research by **Rivest, Park, Specter et al. (MIT DCI)**, and enables instant client-side verification within the Next.js frontend (`/documents`).

---

## 2. On-Chain vs. Off-Chain Storage Architecture

```
+-----------------------------------------------------------------------+
|                         OFF-CHAIN VAULT                               |
|  (Encrypted S3 / IPFS / PostgreSQL - PII & Heavy Files Separated)      |
|                                                                       |
|  - Official Meeting Minutes (PDF)                                     |
|  - Annual Operating Budget & Reserve Study (XLSX / PDF)               |
|  - Vendor Procurement Contracts & Bids (PDF)                          |
|  - Official Notice & Assessment Mailers (PDF)                        |
+-----------------------------------------------------------------------+
                                   |
                     Compute SHA-256 Hash Digest
                                   v
+-----------------------------------------------------------------------+
|                      ON-CHAIN AUDIT REGISTRY                          |
|               (Substrate Pallet: `hao-audit-records`)                 |
|                                                                       |
|  - Hash: 0x7f83b1657ff1fc53b92dc18148a1d65dfc2d4b1fa3d677284addd200126d9069
|  - Category: FinancialBudget (3)                                      |
|  - Timestamp: 1775587200 (Block #4,812,090)                           |
|  - Submitter: HAO_BOARD_SECRETARY (0x1a2b...3c4d)                     |
|  - Status: Active / Certified                                         |
+-----------------------------------------------------------------------+
                                   |
                Verify Hash Matching & Block Timestamp
                                   v
+-----------------------------------------------------------------------+
|                        NEXT.JS FRONTEND                               |
|                  (Route: `/app/documents/page.tsx`)                   |
|                                                                       |
|  UI Component: `<TamperEvidentProofBadge hashMatch={true} />`         |
|  Renders Green "CRYPTOGRAPHICALLY VERIFIED" Badge                     |
+-----------------------------------------------------------------------+
```

---

## 3. Data Structures & Rust Implementation (`hao-audit-records`)

The core data structures are defined within `protocol/crates/hao-audit-records/src/lib.rs`.

### 3.1 Document Metadata Category Enum

```rust
#[derive(Encode, Decode, MaxEncodedLen, TypeInfo, Clone, PartialEq, Eq, Debug)]
pub enum DocumentCategory {
    MeetingMinutes,        // Official Board & Member Meeting Minutes
    FinancialBudget,       // Operating Budgets & Reserve Studies
    VendorContract,        // Executed Vendor & Service Contracts
    OfficialNotice,        // 14-day Special Assessment & Meeting Notices
    GoverningDocument,     // Bylaws, Articles of Inc., CC&Rs, Rules
    BylawAmendment,        // Certified Board/Member Amendments
    ElectionRecord,        // Certified Voting Results & Tally Receipts
    DisputeResolutionLog,  // Redacted Fine Committee & ARC Decisions
}
```

### 3.2 Document Record Struct

```rust
#[derive(Encode, Decode, MaxEncodedLen, TypeInfo, Clone, PartialEq, Eq, Debug)]
pub struct AuditRecord<AccountId, BlockNumber> {
    pub record_id: [u8; 32],             // Unique record identifier
    pub document_hash: [u8; 32],         // SHA-256 hash of off-chain payload
    pub category: DocumentCategory,      // Document classification
    pub storage_uri: BoundedVec<u8, ConstU32<256>>, // IPFS hash or S3 canonical URI
    pub submitter: AccountId,            // Account that anchored the record
    pub block_number: BlockNumber,       // Block height when anchored
    pub timestamp: u64,                  // UNIX timestamp (seconds)
    pub is_superseded: bool,             // True if a newer version replaces this
    pub superseded_by: Option<[u8; 32]>, // Pointer to replacement record_id
}
```

### 3.3 Storage Layout

```rust
#[pallet::storage]
#[pallet::getter(fn audit_records)]
pub type AuditRecords<T: Config> = StorageMap<
    _,
    Blake2_128Concat,
    [u8; 32], // record_id
    AuditRecord<T::AccountId, T::BlockNumber>,
    OptionQuery,
>;

#[pallet::storage]
#[pallet::getter(fn hao_document_index)]
pub type HaoDocumentIndex<T: Config> = StorageDoubleMap<
    _,
    Blake2_128Concat,
    T::HaoId, // HAO Association Identifier
    Blake2_128Concat,
    DocumentCategory,
    BoundedVec<[u8; 32], ConstU32<10000>>, // List of record_ids
    ValueQuery,
>;
```

---

## 4. Statutory Compliance Mapping (Florida Chapter 720)

The `hao-audit-records` module is explicitly engineered to enforce Florida statutory compliance for Homeowners Associations:

| Florida Statute | Statutory Mandate | Protocol Enforcement Mechanism |
| :--- | :--- | :--- |
| **Fla. Stat. § 720.303(4)(b)** | Official records must be maintained for at least **7 years**. | On-chain hashes and block timestamps are immutably preserved on the ledger indefinitely, providing permanent proof of document existence. |
| **Fla. Stat. § 720.303(2)(c)** | Written notice of meetings must be posted at least **14 days prior** for special assessments or rule changes. | The on-chain block timestamp of `OfficialNotice` anchoring provides legally unchallengeable proof of notice timing. |
| **Fla. Stat. § 720.303(13)** | Associations with 100+ parcels must post digital copies of official records on a secure web portal. | The Next.js `/documents` vault serves records directly from the off-chain storage pool while computing hash proofs in real-time against `hao-audit-records`. |
| **Fla. Stat. § 720.305** | Fines and suspension logs must be documented without violating owner privacy. | Redacted dispute summaries are hashed and stored on-chain; private owner identities remain strictly in encrypted off-chain storage. |

---

## 5. Next.js Verification Engine (`apps/web/app/documents`)

When a user views a document in the HAO Gov portal, the Next.js client performs **automatic client-side cryptographic verification**:

1. **Fetch Payload:** Downloads the raw document binary (PDF/XLSX) from the off-chain vault.
2. **Client-Side SHA-256 Computation:** Uses the Web Crypto API (`crypto.subtle.digest('SHA-256', arrayBuffer)`) in the browser.
3. **RPC State Query:** Queries the `hao-audit-records` Substrate RPC endpoint using `@polkadot/api` to read the stored `AuditRecord`.
4. **Compare & Render:**
   * If `computed_hash === stored_hash`: Renders a green `<VerificationBadge status="VERIFIED" />` displaying block number and publication timestamp.
   * If `computed_hash !== stored_hash`: Renders a red `<VerificationBadge status="TAMPER_DETECTED" />` alerting the user that the document has been altered post-publication.

---

## 6. Substrate Pallet Events & Error Types

### 6.1 Pallet Events

```rust
#[pallet::event]
#[pallet::generate_deposit(pub(super) fn deposit_event)]
pub enum Event<T: Config> {
    /// A new legal document or official record was anchored to the ledger.
    RecordAnchored {
        hao_id: T::HaoId,
        record_id: [u8; 32],
        document_hash: [u8; 32],
        category: DocumentCategory,
        submitter: T::AccountId,
    },
    /// A document record was marked as superseded by a newer version.
    RecordSuperseded {
        original_record_id: [u8; 32],
        new_record_id: [u8; 32],
        updater: T::AccountId,
    },
}
```

### 6.2 Error Enums

```rust
#[pallet::error]
pub enum Error<T> {
    /// Record ID already exists in storage.
    RecordAlreadyExists,
    /// Specified record ID was not found.
    RecordNotFound,
    /// Submitter lacks permission to anchor documents for this HAO instance.
    UnauthorizedSubmitter,
    /// Document URI exceeds maximum allowed length (256 bytes).
    StorageUriTooLong,
    /// Target record is already marked as superseded.
    AlreadySuperseded,
}
```

---

## 7. Election Security & Software Independence

Addressing critical election and governance auditability concerns raised by **Rivest, Park, Specter et al. (MIT DCI)**:

* **Software Independence:** The governance process retains software independence because all official notices, ballot definitions, and certified tallies are mirrored as immutable hash commitments on-chain. An auditor can re-tally physical or digital receipts without trusting the frontend application server.
* **Anti-Bait-and-Switch:** Board resolutions or proposal texts cannot be modified after voting opens. If a proposal payload is edited on the server, its SHA-256 hash immediately fails verification against the `preimage_hash` anchored during proposal creation.

---

## 8. Summary of Monorepo Target Files

* **Pallet Crate:** `protocol/crates/hao-audit-records/src/lib.rs`
* **TypeScript SDK Wrapper:** `packages/sdk/src/audit.ts`
* **Frontend Route:** `apps/web/app/documents/page.tsx`
* **Verification Component:** `apps/web/components/DocumentProofTable.tsx`
TargetFile: /workspace/scratch/09-audit-trail-records.md
