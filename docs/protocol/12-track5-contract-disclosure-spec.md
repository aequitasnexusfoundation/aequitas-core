# HAO Protocol: Track 5 Financial Transparency & Contract Disclosure Log Specification (v1)

This specification defines the cryptographic architecture, statutory compliance boundaries, data model, and UI/UX component specifications for **Track 5: Financial Transparency & Contract Disclosure** in the **HAO Protocol / HAO Gov** platform.

This specification implements the two-phase contract lifecycle—balancing pre-execution commercial privacy with post-execution statutory compliance under **Fla. Stat. § 720.303(4)(b)** and **§ 720.3033**.

---

## 1. Statutory & Architectural Foundations

### A. Legal Framework under Florida Chapter 720 (§ 720.303(4)(b) & § 720.3033)
Florida law mandates that all executed agreements, service contracts, and vendor bids constitute official association records accessible to homeowners:

1. **Mandatory Official Record Inspection (Fla. Stat. § 720.303(4)(b)):** Executed vendor contracts, insurance policies, and financial ledgers must be retained and made available for member review within statutory timeframes.
2. **Conflict of Interest & Board Transparency (Fla. Stat. § 720.3033):** Prohibits unrecorded vendor transactions, undisclosed board financial interests, and unmonitored debit/credit expenditures.
3. **Sealed Bids & Commercial Privacy Exemption:** Active vendor bids and unexecuted RFP proposals remain confidential prior to award to protect association bargaining leverage and competitive bidding integrity.

### B. Two-Phase Contract Lifecycle Workflow

```text
┌──────────────────────────────────────────────────────────────────────────────────────────────────┐
│ PHASE 1: PRE-EXECUTION (Track 2: Board Decisions & Sealed Bids)                                  │
│                                                                                                  │
│  • RFP Bids & Vendor Proposals held in restricted off-chain vault                                │
│  • Bids sealed to preserve negotiation power & prevent vendor collusion                           │
│  • Board executes Multi-Sig Approval (2-of-3 or 3-of-5 officer signatures)                       │
└─────────────────────────────────────────────┬────────────────────────────────────────────────────┘
                                              │  Contract Awarded & Signed
                                              ▼
┌──────────────────────────────────────────────────────────────────────────────────────────────────┐
│ PHASE 2: POST-EXECUTION DISCLOSURE (Track 5: Financial Transparency)                             │
│                                                                                                  │
│  1. SHA-256 Hash Generation:  hash = SHA256(executed_contract_pdf)                               │
│  2. On-Chain Anchoring:       AnchorContract(hao_id, contract_id, hash, vendor_id, amount)       │
│  3. Off-Chain Storage:        Encrypted PDF stored in Vault; indexed by Subsquid                 │
│  4. Member Verification:      Homeowners inspect agreement & verify hash badge on /finance        │
└──────────────────────────────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Cryptographic Data Model & Storage Schema

### A. Prisma Database Schema (`prisma/schema.prisma`)

```prisma
model VendorContract {
  id                  String               @id @default(uuid())
  haoId               String               @map("hao_id")
  contractNumber      String               @map("contract_number")
  title               String
  vendorName          String               @map("vendor_name")
  vendorTaxId         String?              @map("vendor_tax_id") // Encrypted
  category            ContractCategory
  totalValue          Decimal              @db.Decimal(12, 2) @map("total_value")
  startDate           DateTime             @map("start_date")
  endDate             DateTime             @map("end_date")
  executionDate       DateTime             @map("execution_date")
  
  // Cryptographic Verification
  fileUrl             String               @map("file_url")
  documentHash        String               @map("document_hash") // SHA-256
  blockchainTxHash    String?              @map("blockchain_tx_hash")
  status              ContractStatus       @default(ACTIVE)

  // Relations
  milestones          ContractMilestone[]
  disbursements       DisbursementRecord[]

  createdAt           DateTime             @default(now()) @map("created_at")
  updatedAt           DateTime             @updatedAt @map("updated_at")

  @@index([haoId, status])
  @@index([documentHash])
  @@map("vendor_contracts")
}

enum ContractCategory {
  LANDSCAPING
  ROOFING_CAPITAL
  LEGAL_SERVICES
  POOL_MAINTENANCE
  SECURITY
  MANAGEMENT_CAM
  INSURANCE
  OTHER
}

enum ContractStatus {
  PENDING_EXECUTION
  ACTIVE
  EXPIRED
  TERMINATED
  DISPUTED
}

model ContractMilestone {
  id                  String               @id @default(uuid())
  contractId          String               @map("contract_id")
  title               String
  description         String
  amount              Decimal              @db.Decimal(12, 2)
  dueDate             DateTime             @map("due_date")
  status              MilestoneStatus      @default(PENDING)
  verificationHash    String?              @map("verification_hash")

  contract            VendorContract       @relation(fields: [contractId], references: [id], onDelete: Cascade)

  @@map("contract_milestones")
}

enum MilestoneStatus {
  PENDING
  IN_REVIEW
  APPROVED
  PAID
}
```

### B. On-Chain Ledger Extrinsic Interface (`pallet-hao-financials`)

```rust
#[pallet::call]
impl<T: Config> Pallet<T> {
    /// Anchors an executed vendor contract hash to the immutable ledger
    #[pallet::call_index(10)]
    #[pallet::weight(T::WeightInfo::anchor_contract())]
    pub fn anchor_contract(
        origin: OriginFor<T>,
        contract_id: [u8; 16],
        document_hash: H256,
        total_value: BalanceOf<T>,
        vendor_hash: H256,
    ) -> DispatchResult {
        let sender = ensure_signed(origin)?;
        
        // Ensure caller holds HAO_BOARD or HAO_MANAGER credential
        Self::ensure_board_or_manager(&sender)?;

        // Store Contract Record
        ContractRegistry::<T>::insert(contract_id, ContractRecord {
            document_hash,
            total_value,
            vendor_hash,
            anchored_at: <frame_system::Pallet<T>>::block_number(),
        });

        // Emit Statutory Disclosure Event
        Self::deposit_event(Event::ContractAnchored {
            contract_id,
            document_hash,
            total_value,
        });

        Ok(())
    }
}
```

---

## 3. UI/UX Contract Disclosure Log Specifications (`/finance/contracts`)

### A. Main Contract Disclosure Viewer (`app/(dashboard)/finance/contracts/page.tsx`)

Antigravity must assemble this page using the **Headless Architecture Pattern (TanStack Table + `SearchableCombobox` + Radix primitives)** defined in `11-ui-ux-design-system-v5.md`.

```tsx
'use client';

import * as React from 'react';
import { ShieldCheck, FileText, Download, ExternalLink, Filter, CheckCircle2 } from 'lucide-react';
import { SearchableCombobox } from '@/components/ui/combobox';
import { Button } from '@/components/ui/button';

export function ContractDisclosureLog() {
  const [selectedCategory, setSelectedCategory] = React.useState('ALL');

  return (
    <div className="space-y-6 p-6 bg-canvas min-h-screen">
      {/* Header Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-surface p-6 rounded-xl border border-surface-border shadow-card">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
              <ShieldCheck className="h-3.5 w-3.5 mr-1" /> Statutory Compliance Active
            </span>
            <span className="text-xs text-text-muted">Fla. Stat. § 720.303(4)(b)</span>
          </div>
          <h1 className="text-2xl font-bold text-text-primary tracking-tight">
            Vendor Contracts & Executed Agreements
          </h1>
          <p className="text-sm text-text-secondary mt-1">
            Cryptographically anchored official records of all active and historical association contracts.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button variant="outline" className="text-xs bg-surface hover:bg-surface-hover">
            <Download className="h-4 w-4 mr-2" /> Export Audit Log (PDF)
          </Button>
        </div>
      </div>

      {/* Filter Bar & Data Table */}
      <div className="bg-surface rounded-xl border border-surface-border shadow-card overflow-hidden">
        <div className="p-4 border-b border-surface-border flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="w-72">
            <SearchableCombobox
              options={[
                { value: 'ALL', label: 'All Categories' },
                { value: 'LANDSCAPING', label: 'Landscaping & Grounds' },
                { value: 'ROOFING_CAPITAL', label: 'Roofing & Capital Projects' },
                { value: 'LEGAL_SERVICES', label: 'Legal & Accounting' },
                { value: 'INSURANCE', label: 'Master Insurance Policies' },
              ]}
              value={selectedCategory}
              onSelect={(val) => setSelectedCategory(val)}
              placeholder="Filter by Category..."
            />
          </div>
          <span className="text-xs text-text-secondary font-medium">
            Showing 12 Anchored Agreements
          </span>
        </div>

        {/* Contract Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-text-primary">
            <thead className="bg-canvas-subtle border-b border-surface-border text-xs uppercase font-semibold text-text-secondary">
              <tr>
                <th className="p-4">Contract Name / Vendor</th>
                <th className="p-4">Category</th>
                <th className="p-4">Term Dates</th>
                <th className="p-4">Total Value</th>
                <th className="p-4">SHA-256 Hash Verification</th>
                <th className="p-4 text-right">Official Document</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              <tr className="hover:bg-surface-hover transition-colors">
                <td className="p-4">
                  <div className="font-semibold text-text-primary">2026 Landscaping Maintenance Agreement</div>
                  <div className="text-xs text-text-muted">GreenThumb Groundskeeping LLC</div>
                </td>
                <td className="p-4">
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700">
                    Landscaping
                  </span>
                </td>
                <td className="p-4 text-xs font-mono text-text-secondary">
                  Jan 01, 2026 – Dec 31, 2026
                </td>
                <td className="p-4 font-semibold text-text-primary">
                  $48,000.00 / yr
                </td>
                <td className="p-4">
                  <div className="flex items-center gap-1.5 text-xs font-mono text-emerald-600 font-medium">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>0x8f3c...9b1a</span>
                  </div>
                </td>
                <td className="p-4 text-right">
                  <Button size="sm" variant="ghost" className="text-brand hover:text-brand-hover">
                    <FileText className="h-4 w-4 mr-1" /> View PDF
                  </Button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
```

---

## 4. Antigravity Implementation Checklist

- [ ] Save this file as `docs/protocol/12-track5-contract-disclosure-spec.md`.
- [ ] Add `VendorContract` and `ContractMilestone` models to `apps/web/prisma/schema.prisma`.
- [ ] Implement `anchor_contract` extrinsic in `crates/hao-financials`.
- [ ] Implement `/finance/contracts` page in Next.js using `TanStack Table` and `SearchableCombobox`.
- [ ] Connect Subsquid indexer to emit `ContractAnchored` events into PostgreSQL.
