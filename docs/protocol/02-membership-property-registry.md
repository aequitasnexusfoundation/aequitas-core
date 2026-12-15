# Protocol Property & Membership Registry Spec (`02-membership-property-registry.md`)

**Path:** `/docs/protocol/02-membership-property-registry.md`  
**Status:** Approved / Architecture Baseline  
**Version:** 1.0.0  

---

## 1. Overview & System Purpose

The **Property & Membership Registry** (`hao-credentials` crate) forms the fundamental identity and authorization layer of the HAO Protocol. In traditional HOA governance, voting rights and member standing are strictly tied to real-estate ownership recorded in official county land records. 

To mirror this legal reality while maintaining privacy and Web3 compatibility, the HAO Protocol binds real-world property parcels (lots, units, folios) to non-transferable (Soulbound) digital credentials.

```
+--------------------------+       +-------------------------------+       +---------------------------------+
| County Tax Assessor /    | ----> | Off-Chain Encrypted PII Vault | ----> | On-Chain Soulbound Credential   |
| Property Record (Folio)  |       | (Owner Name, PII, Delinquency)|       | (HAO_MEMBER, HAO_VOTER, Parcel) |
+--------------------------+       +-------------------------------+       +---------------------------------+
```

---

## 2. Core On-Chain Data Structures

The Rust state machine maintains property mapping and credential verification via the following structures within `protocol/crates/hao-credentials/src/lib.rs`.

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
pub struct PropertyParcel {
    pub parcel_id: u64,
    pub hao_id: u32,
    pub parcel_hash: H256,       // SHA-256(County_Folio_Number + Salt)
    pub voting_weight: u32,      // Default = 1 (1 parcel = 1 vote)
    pub status: ParcelStatus,
    pub updated_at: u64,         // Block number timestamp
}

#[derive(Clone, Encode, Decode, Eq, PartialEq, RuntimeDebug, MaxEncodedLen, TypeInfo)]
pub enum CredentialRole {
    Member,       // Verified property owner / resident
    Voter,        // Designated voter for parcel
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

## 3. Non-Transferability & Security Hooks

To prevent the detachment of voting rights from property ownership, smart contract transfer hooks explicitly block credential movement.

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

## 4. Off-Chain PII Isolation & Storage Boundaries

To strictly comply with privacy laws and **Florida Chapter 720** restrictions:

* **On-Chain (Public Ledger):** SHA-256 parcel hash, non-transferable credential IDs, voting weight, parcel status (`Active`/`SuspendedDelinquency`).
* **Off-Chain (Encrypted Vault):** Owner legal names, physical mailing addresses, phone numbers, email addresses, and specific financial delinquency balance sheets.

---

## 5. Statutory Compliance Alignment (Florida Chapter 720)

1. **Fla. Stat. § 720.305 (Voting Suspensions):**
   When an owner is more than 90 days delinquent in paying monetary obligations, the board can update the parcel status to `SuspendedDelinquency`. The `hao-referenda` crate automatically excludes suspended parcels from active voting quorums.
2. **Fla. Stat. § 720.317 (Electronic Voting Verification):**
   Ensures that only verified `HAO_VOTER` credential holders can cast ballots in referenda while isolating identity from secret ballot selections.
