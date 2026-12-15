# Protocol Property & Membership Registry Spec (`02-membership-property-registry-v2.md`)

**Path:** `/docs/protocol/02-membership-property-registry.md`  
**Status:** Approved / Architecture Specification  
**Version:** 2.0.0 (Updated for Multi-Owner, Corporate, & Trust Entities)  

---

## 1. Overview & System Purpose

The **Property & Membership Registry** (`hao-credentials` crate) forms the fundamental identity and authorization layer of the HAO Protocol. In traditional HOA governance, voting rights and member standing are strictly tied to real-estate ownership recorded in official county land records. 

To mirror real-world legal realities—where properties are frequently owned by joint tenants, married couples, family trusts, LLCs, or corporations—the HAO Protocol separates **Portal Member Access** from **Designated Voting Authority**, binding real-world property parcels (lots, units, folios) to non-transferable (Soulbound) digital credentials.

```
┌──────────────────────────┐       ┌───────────────────────────────┐       ┌─────────────────────────────────┐
│ County Tax Assessor /    │ ────> │ Off-Chain Encrypted PII Vault │ ────> │ On-Chain Soulbound Credentials  │
│ Property Record (Folio)  │       │ (Owner PII, Voting Cert PDF)  │       │ (HAO_MEMBER, HAO_VOTER, Parcel) │
└──────────────────────────┘       └───────────────────────────────┘       └─────────────────────────────────┘
```

---

## 2. Core On-Chain Data Structures

The Rust state machine maintains property mapping, multi-owner credentials, and voting certificate verification via the following structures within `protocol/crates/hao-credentials/src/lib.rs`.

```rust
use frame_support::pallet_prelude::*;
use sp_core::H256;

#[derive(Clone, Encode, Decode, Eq, PartialEq, RuntimeDebug, MaxEncodedLen, TypeInfo)]
pub enum ParcelStatus {
    Active,
    SuspendedDelinquency, // Fla. Stat. § 720.305 (>90 days delinquent)
    SuspendedViolation,
    PendingTransfer,
    Archived,
}

#[derive(Clone, Encode, Decode, Eq, PartialEq, RuntimeDebug, MaxEncodedLen, TypeInfo)]
pub struct PropertyParcel<AccountId> {
    pub parcel_id: u64,
    pub hao_id: u32,
    pub parcel_hash: H256,                 // SHA-256(County_Folio_Number + Salt)
    pub voting_weight: u32,                // Default = 1 (1 parcel = 1 voting interest)
    pub status: ParcelStatus,
    pub designated_voter: Option<AccountId>, // Account holding active HAO_VOTER credential
    pub voting_cert_hash: Option<H256>,     // SHA-256 hash of signed Digital Voting Certificate
    pub updated_at: u64,                   // Block number timestamp
}

#[derive(Clone, Encode, Decode, Eq, PartialEq, RuntimeDebug, MaxEncodedLen, TypeInfo)]
pub enum CredentialRole {
    Member,       // Verified property owner / co-owner / resident (Portal Access)
    Voter,        // Designated voter for parcel (Strictly 1 per parcel)
    BoardMember,  // Elected board member
    Officer,      // President, Treasurer, Secretary
    CAM,          // Certified Community Association Manager
}

#[derive(Clone, Encode, Decode, Eq, PartialEq, RuntimeDebug, MaxEncodedLen, TypeInfo)]
pub struct SoulboundCredential<AccountId> {
    pub credential_id: u64,
    pub holder: AccountId,
    pub parcel_id: u64,
    pub role: CredentialRole,
    pub issued_at: u64,
    pub expires_at: Option<u64>,
    pub is_revoked: bool,
}
```

---

## 3. Multi-Owner, Corporate, & Trust Governance Architecture

Under state association statutes (e.g., **Fla. Stat. Ch. 720**), every parcel holds exactly **one voting interest (1.0 weight)** regardless of the number of title holders. The system enforces this via a dual credential architecture:

### 3.1 Dual-Tier Credential Mapping
* **`HAO_MEMBER` Credential (Portal Access):** Issued to **all verified co-owners, spouses, trustees, and corporate officers**. Grants full access to official records, meeting notices, financial budgets, ARC applications, and non-binding Track 1 advisory polls.
* **`HAO_VOTER` Credential (Voting Authority):** Issued **exclusively to one designated natural person** per parcel. Only accounts holding an active `HAO_VOTER` credential can generate vote nullifiers and cast binding ballots in Track 2 (Board Decisions) or Track 3 (Member Referenda & Director Elections).

### 3.2 Digital Voting Certificate Workflow
For properties held by corporations, LLCs, family trusts, or joint owners:
1. **Intake & Selection:** During onboarding or profile management, owners specify the Legal Title Holder (e.g., *"Beachside Rentals LLC"*) and nominate the **Designated Voter**.
2. **Digital Certificate Execution:** The platform auto-populates a digital **Voting Certificate** PDF specifying:
   * Parcel Folio Number & Property Address
   * Legal Entity / Owner Names
   * Designated Representative Name & Email
   * Authorizing Officer/Trustee Signature & Title
3. **On-Chain Cryptographic Anchoring:** The PDF is hashed (SHA-256) and saved in the off-chain vault. The resulting digest (`voting_cert_hash`) is committed to the on-chain `PropertyParcel` struct.
4. **Snapshot Locking:** Re-designating a voter requires uploading a new signed Voting Certificate. However, snapshot blocks lock voter eligibility at the time a referendum is created—preventing mid-vote voter manipulation.

---

## 4. Non-Transferability & Security Hooks

To prevent the detachment of voting rights from real property ownership, smart contract transfer hooks explicitly block credential movement.

```rust
impl<T: Config> Pallet<T> {
    /// Rejects any attempt to transfer governance credentials
    pub fn ensure_non_transferable(
        from: &T::AccountId,
        to: &T::AccountId,
    ) -> DispatchResult {
        if from != to {
            return Err(Error::<T>::CredentialIsSoulbound.into());
        }
        Ok(())
    }
}
```

---

## 5. Off-Chain PII Isolation & Storage Boundaries

To strictly comply with privacy laws and **Florida Chapter 720** restrictions:

* **On-Chain (Public Ledger):** SHA-256 parcel hash, non-transferable credential IDs, voting weight, parcel status (`Active`/`SuspendedDelinquency`), `designated_voter` account, and `voting_cert_hash`.
* **Off-Chain (Encrypted Vault):** Owner legal names, corporate officer titles, physical mailing addresses, phone numbers, email addresses, PDF Voting Certificates, and financial delinquency balance sheets.

---

## 6. Statutory Compliance Alignment (Florida Chapter 720)

1. **Fla. Stat. § 720.305 (Voting Suspensions):**
   When an owner is more than 90 days delinquent, the board updates the parcel status to `SuspendedDelinquency`. The `hao-referenda` crate automatically excludes suspended parcels from active voting quorums and rejects vote submissions from their `HAO_VOTER` credential.
2. **Fla. Stat. § 720.317 (Electronic Voting & Single Voting Interest):**
   Guarantees that exactly one ballot per parcel can be submitted, enforcing secret ballot separation while validating that the voter holds an attested `HAO_VOTER` credential backed by an active Voting Certificate.
