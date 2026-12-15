# HAO Protocol / Tally: HOA Onboarding, CC&R Parameterization & Legal Attestation Specification

**File Path:** `docs/protocol/21-hoa-onboarding-attestation-spec.md`  
**Module Name:** `hao-onboarding::attestation`  
**Status:** Approved Technical Specification  
**Version:** 1.0.0  

---

## 1. Executive Summary & Problem Statement

### 1.1 Problem Statement
When onboarding a Homeowners Association (HOA) into **Tally / HAO Gov**, setting arbitrary voting thresholds, quorum rules, notice periods, and approval percentages creates legal vulnerability. While **Florida Statute Chapter 720** sets statutory defaults (e.g., Fla. Stat. § 720.306 30% default quorum), an association's recorded **Declaration of Covenants, Conditions, and Restrictions (CC&Rs)** and **Bylaws** legally supersede statutory defaults where allowed by law.

If a Community Association Manager (CAM) or board member manually inputs inaccurate voting rules into the system, referenda and board elections executed on-chain risk being legally challenged, invalidated, or declared void *ab initio*.

### 1.2 Solution Overview
This specification establishes a **3-Stage Onboarding & Dual Legal Attestation Protocol**:
1. **CAM Intake Wizard (`/admin/onboarding`):** The Property Manager (`HAO_MANAGER`) uploads governing documents (PDF) and drafts voting parameters mapped against Florida Ch. 720 and recorded CC&Rs.
2. **Dual Legal & Board Attestation Gateway (`/admin/attestation/:id`):** Association Legal Counsel (`HAO_COUNSEL`) and Board President (`HAO_BOARD`) review the parameter mapping side-by-side with document excerpts and execute a binding digital attestation.
3. **On-Chain Genesis Registration (`pallet-hao-registry`):** The verified parameters and document SHA-256 hashes are committed to the ledger in a `HOARegistered` genesis event, locking voting rules for runtime state enforcement.

---

## 2. 3-Stage Onboarding & Attestation Workflow

```
┌─────────────────────────────────────────────────────────────────────────┐
│                       STAGE 1: CAM INTAKE WIZARD                        │
│  /admin/onboarding                                                      │
│  • Upload Recorded CC&Rs, Bylaws & Articles of Incorporation (PDF)       │
│  • Generate SHA-256 Hash: GoverningDocsHash                             │
│  • Draft Track-Specific Quorums, Notice Windows & Approval Percentages  │
└────────────────────────────────────┬────────────────────────────────────┘
                                     │
                             [Draft Configuration]
                                     │
                                     ▼
┌─────────────────────────────────────────────────────────────────────────┐
│               STAGE 2: DUAL LEGAL & BOARD ATTESTATION                   │
│  /admin/attestation/:id                                                 │
│  • Side-by-Side Review: Document PDF Excerpts vs. Configured Values     │
│  • Florida Bar Attorney Attestation Statement + Digital Signature        │
│  • Board President Co-Signature                                         │
└────────────────────────────────────┬────────────────────────────────────┘
                                     │
                             [Attested Payload]
                                     │
                                     ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                STAGE 3: ON-CHAIN GENESIS ANCHORING                      │
│  pallet-hao-registry::register_hoa()                                    │
│  • Emit `HOARegistered` Event with Locked Track Configurations          │
│  • Store AttorneyAttestationHash & GoverningDocsHash On-Chain           │
│  • Lock Governance Engine for Active Referenda                          │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Governance Track Parameters & Florida Ch. 720 Mapping

The onboarding engine parameterizes **7 Governance Tracks** to align with Florida HOA law and recorded CC&R provisions:

| Governance Track | Default Statutory Quorum | Default Statutory Approval Threshold | Notice Period | Statutory Reference & CC&R Alignment |
| :--- | :--- | :--- | :--- | :--- |
| **Track 1: Advisory Polls** | None (Non-binding) | Simple Majority of Votes Cast | 24 Hours | Non-binding community sentiment polls. |
| **Track 2: Board Decisions** | Majority of Board Seats | Majority of Attending Directors | 48 Hours | Fla. Stat. § 720.303(2) (Board meetings open to members). |
| **Track 3: Member Referenda** | 30% Total Eligible Units | 50% + 1 of Votes Cast | 14 Days | Fla. Stat. § 720.306(5) & § 720.317 (E-voting notice). |
| **Track 3 (CC&R Amendments)** | 30% (or per Bylaws) | 66.7% or 75% Total Voting Interests | 14 Days | Fla. Stat. § 720.306(1)(b) (Supermajority amendment rules). |
| **Track 3 (Director Elections)**| Per Bylaws (0-30%) | Plurality / Secret Ballot | 14 Days | Fla. Stat. § 720.306(8) & § 720.317. |
| **Track 4: Architectural (ARC)**| ARC Committee Quorum | Simple Majority of ARC Committee | 7 Days | Fla. Stat. § 720.3035 (Architectural control covenants). |
| **Track 5: Financial Disclosures**| Majority of Board | Board Approval + 14-day Member Notice | 14 Days | Fla. Stat. § 720.303(6) (Annual budget & assessment notice).|
| **Track 6: Disputes & Fines** | Fine Committee Quorum | Majority of 3-Member Fine Committee | 14 Days | Fla. Stat. § 720.305(2) (Mandatory 14-day hearing notice). |
| **Track 7: Emergency Actions** | Majority of Board | 2/3 Board Approval | 2 Hours | Fla. Stat. § 720.316 (Emergency board powers during disaster).|

---

## 4. Frontend UI Component Specifications for Antigravity

### 4.1 CAM Intake Wizard (`/app/(dashboard)/admin/onboarding/page.tsx`)
* **Step 1: Community Profile & Document Upload** (PDF dropzone + automatic SHA-256 calculation).
* **Step 2: Track Parameterization Form** (Pre-populated with Florida Ch. 720 defaults, allowing input overrides based on uploaded Bylaw section references).
* **Step 3: Legal Counsel & Board Invitation** (Inputs attorney email and board president details to generate secure attestation links).

### 4.2 Dual Legal Attestation Modal (`/app/(dashboard)/admin/attestation/[id]/page.tsx`)
* **Split View UI:** Left pane shows PDF viewer focused on CC&R Article IV (Quorum) and Article IX (Amendments); Right pane displays configured digital track parameters.
* **Attorney Sign-Off Card:** Contains mandatory Florida Bar number input, attestation text checkbox, and passkey/signature button.
* **Attestation Certificate Generator:** Produces a downloadable PDF summary (`Attestation_Certificate_Oakridge_HOA.pdf`) bearing SHA-256 hashes and digital signatures.

---

## 5. Developer Implementation Checklist for Antigravity

- [ ] **Database Migration:** Apply `public.hoa_onboarding_attestations` table schema and RLS policies.
- [ ] **SHA-256 File Hashing Utility:** Implement client-side/server-side Web Crypto API hashing for uploaded PDF governing documents.
- [ ] **CAM Intake Wizard UI:** Build `/admin/onboarding` step-by-step form using `shadcn/ui` Form, Input, Select, and Card components.
- [ ] **Attestation Review Portal:** Build `/admin/attestation/[id]` split-screen review view for attorneys and board presidents.
- [ ] **PDF Attestation Certificate Component:** Integrate `@react-pdf/renderer` or `fpdf2` to generate formal legal attestation certificates.
- [ ] **Substrate RPC Integration:** Wire the `register_hoa` dispatchable call to commit `attorney_signature_hash` and `track_configs` to `pallet-hao-registry`.
- [ ] **Navigation Integration:** Add `HOA Onboarding` to the Admin sidepanel menu under **Association Setup**.
