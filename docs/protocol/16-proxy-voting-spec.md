# HAO Protocol: Proxy Voting Implementation & Validation Specification

**File Path:** `/docs/protocol/16-proxy-voting-spec.md`  
**Module Name:** `hao-referenda::proxy_voting`  
**Status:** Ready for Technical Validation  
**Version:** 1.0.0  

---

## 1. Overview & Core Objectives

Proxy voting in Homeowner Associations (HOAs) is a statutory necessity, yet traditionally vulnerable to coercion, lost paperwork, proxy harvesting, and election disputes. The **HAO Protocol Proxy Voting Module** modernizes proxy execution by pairing Polkadot OpenGov-style multi-track delegation with strict state legal compliance (such as **Fla. Stat. § 720.317** and **§ 720.306(8)**).

This specification provides the end-to-end technical requirements, API contracts, database schemas, and a **Validation Checklist** for engineering teams to verify completed work across the Substrate runtime, PostgreSQL database, Subsquid indexer, and Next.js frontend application.

---

## 2. Core Pillars of Implementation

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                                 PARCEL OWNER (PRINCIPAL)                               │
└──────────────────────────────────────────┬─────────────────────────────────────────────┘
                                           │
             ┌─────────────────────────────┴─────────────────────────────┐
             ▼                                                           ▼
┌───────────────────────────────┐                           ┌───────────────────────────┐
│     DIRECT DIGITAL PROXY      │                           │  PHYSICAL PAPER RECON     │
│   (Passkey / WebAuthn)        │                           │  (Admin PDF Intake)       │
└──────────────┬────────────────┘                           └─────────────┬─────────────┘
               │                                                          │
               ▼                                                          ▼
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                             API LAYER & TYPESCRIPT SDK                                 │
│  assignProxy() · revokeProxy() · reconcilePaperProxy() · castProxyVote()               │
└──────────────────────────────────────────┬─────────────────────────────────────────────┘
                                           │
                                           ▼
┌────────────────────────────────────────────────────────────────────────────────────────┐
│                        SUBSTRATE RUNTIME (`hao-referenda`)                             │
│  • Track-Specific Delegation Rules      • 90-Day Hard Statutory Expiry               │
│  • Direct Vote Override Logic           • Secret Ballot Nullifier Decoupling           │
└────────────────────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Detailed Technical Requirements

### 3.1 Statutory & Legal Compliance Framework
1. **Electronic Consent Requirement:** Prior to executing an electronic proxy, the system must verify that the homeowner has an active `e_voting_consent_status = true` in the registry per **Fla. Stat. § 720.317**.
2. **Statutory Expiration:** Proxies must automatically expire at midnight on the **90th day** after execution (or at the conclusion of the specific target meeting, whichever is earlier).
3. **General vs. Directed Proxy Support:**
   * **General Proxy (`ProxyType::General`):** Grants discretionary voting authority to the proxy holder on designated tracks.
   * **Directed Proxy (`ProxyType::Directed`):** Encapsulates immutable vote instructions (`AYE`, `NAY`, or `ABSTAIN`) pre-selected by the owner for specified referendum IDs.
4. **Parcel-Bound Authority:** Proxy rights attach directly to the `ParcelId`. If property title changes, all active proxy delegations associated with the previous owner are automatically revoked.

### 3.2 Track-Specific Granular Delegation Engine
Delegation authority is enforced on a per-track basis (referencing `01-state-machine-and-tracks.md`):

| Track ID | Track Name | Proxy Allowed? | Maximum Duration | Notes |
| :--- | :--- | :--- | :--- | :--- |
| `Track 1` | Advisory Polls | ✅ Allowed | 90 Days | Non-binding community sentiment |
| `Track 2` | Board Decisions | ❌ Forbidden | N/A | Board fiduciary actions cannot be delegated |
| `Track 3` | Member Referenda | ✅ Allowed | 90 Days | Statutory binding elections (Secret Ballot) |
| `Track 4` | Architectural Review | ✅ Allowed | 90 Days | Committee & rule feedback |
| `Track 5` | Financial Transparency | ✅ Allowed | 90 Days | Budget & contract disclosures |
| `Track 6` | Enforcement & Disputes | ❌ Forbidden | N/A | Confidential parcel-specific cases |
| `Track 7` | Emergency Actions | ❌ Forbidden | N/A | Direct board origin only |

* **Delegation Cap:** To prevent proxy harvesting, no single delegate account (`AccountId`) may hold active proxies exceeding **5% of total community voting interest** (configurable by association bylaws).

### 3.3 Revocability & Direct Override Rules
1. **Instant Revocation:** A parcel owner can invoke `revokeProxy()` at any time prior to the closing of a referendum's voting window.
2. **Direct Vote Precedence:** If a parcel owner casts a direct ballot (`cast_secret_ballot`) on a referendum, the runtime automatically overrides and invalidates any vote cast or attempted by their proxy holder for that specific referendum item.

### 3.4 Secret Ballot Protection & Privacy Off-Loading
1. **Decoupled Voting:** For secret ballot referenda (`Track 3`), proxy votes generate an on-chain `nullifier` hash (`SHA256(proxy_salt + referendum_id)`) and encrypted `ballot_commitment`.
2. **PII Isolation:** Personally Identifiable Information (PII) is stored exclusively in PostgreSQL behind Row-Level Security (RLS). The ledger records only `ParcelId`, `DelegateAccountId`, `TrackMask`, and block timestamps.

### 3.5 Hybrid Paper Proxy Reconciliation
1. **Physical Proxy Intake:** Community managers (`HAO_MANAGER`) can digitize physical paper proxy forms by uploading a signed PDF.
2. **On-Chain Audit Anchor:** The system computes `SHA256(pdf_document)` and submits a `reconcilePaperProxy()` extrinsic. The paper document hash and block timestamp are immutably anchored for legal verification.

---

## 4. API Contracts & TypeScript SDK Interfaces

```typescript
export enum ProxyType {
  GENERAL = 'GENERAL',
  DIRECTED = 'DIRECTED',
}

export interface DirectedInstruction {
  referendumId: number;
  voteChoice: 'AYE' | 'NAY' | 'ABSTAIN';
}

export interface AssignProxyParams {
  parcelId: string;
  delegateAccountId: string;
  proxyType: ProxyType;
  trackIds: number[];
  directedInstructions?: DirectedInstruction[];
  expirationBlockHeight?: number;
}

export interface RevokeProxyParams {
  parcelId: string;
  trackIds: number[];
}

export interface PaperProxyReconciliationParams {
  parcelId: string;
  delegateAccountId: string;
  proxyType: ProxyType;
  trackIds: number[];
  pdfDocumentHash: string;
  physicalSignedDate: string;
}

// SDK Interface Definition
export interface HAOProxySDK {
  assignProxy(params: AssignProxyParams): Promise<{ txHash: string; delegationId: string }>;
  revokeProxy(params: RevokeProxyParams): Promise<{ txHash: string }>;
  reconcilePaperProxy(params: PaperProxyReconciliationParams): Promise<{ txHash: string; auditRecordId: string }>;
  getActiveProxiesForParcel(parcelId: string): Promise<DelegationRecord[]>;
}
```

---

## 5. PostgreSQL Database Schema Additions

```sql
-- Active and Historical Proxy Delegations
CREATE TABLE proxy_delegations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hao_id UUID NOT NULL REFERENCES hao_registries(id),
  parcel_id VARCHAR(64) NOT NULL,
  principal_account_id VARCHAR(64) NOT NULL,
  delegate_account_id VARCHAR(64) NOT NULL,
  proxy_type VARCHAR(16) NOT NULL CHECK (proxy_type IN ('GENERAL', 'DIRECTED')),
  track_mask INT[] NOT NULL,
  directed_instructions JSONB DEFAULT '[]'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  paper_reconciliation_hash VARCHAR(64),
  signed_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexing for fast lookups
CREATE INDEX idx_proxy_parcel ON proxy_delegations(parcel_id, is_active);
CREATE INDEX idx_proxy_delegate ON proxy_delegations(delegate_account_id, is_active);
```

---

## 6. Implementation Validation Checklist

Use this checklist to audit and validate completed work across system components:

### 1. Substrate Runtime (`hao-referenda::proxy_voting`)
- [ ] **Track Permissions:** Verified that `Track 2`, `Track 6`, and `Track 7` reject delegation extrinsics with `Error::DelegationNotPermitted`.
- [ ] **Expiration Enforcement:** Verified that proxies automatically expire on-chain after 90 days (`StatutoryExpiryBlock`).
- [ ] **Direct Override:** Tested that casting a direct ballot supersedes a proxy vote submitted for the same referendum.
- [ ] **Delegation Cap:** Verified that attempting to assign proxies exceeding 5% of voting weight returns `Error::DelegationCapExceeded`.
- [ ] **Circularity Protection:** Verified that recursive delegation chains (A -> B -> C -> A) are blocked.

### 2. Database & RLS Security (`PostgreSQL`)
- [ ] **RLS Enforcement:** Verified that parcel owners can only read/manage proxy records associated with their `hao_id` and assigned parcels.
- [ ] **Directed Instructions JSONB:** Confirmed that directed vote instructions are correctly validated against active referendum IDs.
- [ ] **Paper Reconciliation Anchors:** Verified `paper_reconciliation_hash` matches on-chain `SHA256` events.

### 3. API & SDK (`TypeScript SDK`)
- [ ] **`assignProxy()` Test:** Executed successfully with WebAuthn passkey payload.
- [ ] **`revokeProxy()` Test:** Executed successfully and verified state change in Subsquid indexer.
- [ ] **`reconcilePaperProxy()` Test:** Validated admin PDF hashing and payload generation.

### 4. Frontend UI/UX (`/referenda/delegation`)
- [ ] **E-Voting Consent Gate:** Verified UI blocks proxy assignment if owner has not accepted electronic notice/voting consent.
- [ ] **Track Selector:** Verified interactive UI allows selecting individual tracks (`Track 1`, `3`, `4`, `5`).
- [ ] **Active Proxy Manager:** Confirmed parcel owners can view active delegates and click "Revoke Proxy" with 1-click WebAuthn sign-off.
