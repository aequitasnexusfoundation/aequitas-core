# Aequitas Nexus Foundation Civic Blockchain Explorer Specification

**Document ID:** `45-blockchain-explorer-audit-app-spec`  
**File Path:** `docs/specifications/45-blockchain-explorer-audit-app-spec.md`  
**Status:** Approved Technical Architecture & Implementation Blueprint  
**Target Developer Persona:** `antigravity` (Frontend / Web3 Full-Stack Engineers)  
**Target Application Domain:** `explorer.aequitasnexusfoundation.org`  
**Network Targets:** Aequitas Nexus Civic Solochain (`rpc.aequitasnexus.com`, `rpc.aequitasnexusfoundation.org`)  
**Shared Data Indexer:** Existing Subsquid GraphQL Endpoint (`graphql.aequitasnexus.com/graphql`)  

---

## 1. Executive Summary & Purpose

The **Aequitas Nexus Foundation Civic Blockchain Explorer** (`explorer.aequitasnexusfoundation.org`) is an open-access, read-only civic transparency and audit portal. 

While developer tools like polkadot.js/apps offer raw access to Substrate storage and extrinsics, their technical complexity, developer jargon, and wallet connection prompts alienate everyday citizens, HOA board directors, property managers, legal counsel, and title closing agents.

This application provides an intuitive, civic-readable window into the Aequitas Nexus Solochain. It enables any member of the public to independently verify:
1. *Anonymous Ballot Receipts & Quorum Audits:** Proof that an individual vote was included in the block tally without exposing voter identity or candidate selections.
2. *Official Document Integrity & Notice Clocks:** In-browser SHA-256 verification of budgets, meeting packets, and contracts matching statutory publication timestamps.
3. **HOA Registry & Track Governance:** Verification of association registration, recorded CC&R document hashes, and immutable track rules (notice windows, quorum formulas).
4. **Code-Trust & WASM Runtime Fairness:** Verification that the live node executes authentic, un-backdoored open-source runtime code matching official GitHub release binaries.

---


## 2. Infrastructure & Economic Sustainability Model

### 2.1 Reusing the Shared Subsquid & GraphQL Pipeline
Rather than deploying a redundant indexer, the Foundation Explorer connects directly to the existing Aequitas Nexus Subsquid ETL pipeline and GraphQL database:
* **Shared Entity Schema:** Reuses existing schema entities (`ThpacInstance`, `Referendum`, `BallotCommitment`, `DocumentRecord`, `PaperBallotBatch`, `AuditTrailEvent`).
* **Zero Duplicate Indexing Load:** Eliminates double-processing of Substrate blocks, keeping node RPC bandwidth efficient.
* **Edge Caching & Cloudflare Proxy:** The public domain routes GraphQL requests through Cloudflare with query depth limiting (max depth = 5) and response caching (TTL = 6s matching block time) to protect database resources.

### 2.2 Dual-Query Architecture (GraphQL + Direct RPC Fallback)
*Main Browsing via GraphQL and Verification via Direct SUBSTRATE WS RPC.*

* **Primary Browsing via GraphQL:** All searchable directories, historical timelines, referenda listings, and block activity feeds load via GraphQL for sub-300ms response times.
* **Zero-Trust Verification via Direct RPC:** When a user verifies a document hash (`/verify-document`+), validates an anonymous ballot token (f/verify-ballot`+), or inspects the node runtime hash (`/code-trust`), the client calls the Substrate WebSocket node directly via `@polkadot/api` down to the chain. This guarantees verification remains 100% functional even if the indexer is offline.

### 2.3 Sustainable Funding & Cost Allocation
The base operational overhead for the public explorer, RPC node, and indexer (~$150–$300/month) is funded through three sustainable channels:
1. **Protocol Maintenance Allocation (Core):** 5%–10% of monthly commercial association SaaS subscriptions ($199–$399/mo) is allocated directly to the non-profit Foundation for infrastructure upkeep.
2. **Commercial Transaction Surcharges:** A portion of high-margin commercial closing transactions (such as automated estoppel certificates and certified evidentiary litigation exports) offsets public indexer hosting.
3. **Civic Open-Data & Ecosystem Grants:** Eligible for civic tech and decentralized governance public-goods grants.

---

## 3. Core Functional Modules & User Journeys

### 3.1 Universal Smart Search Header
Located prominently on the homepage and sticky navigation bar, the smart search field accepts any input format and routes immediately to the correct validation view:
* **32-Byte SHA-256 Hash (`0x...` or 64 hex characters):** Evaluates whether the hash matches a `DocumentRecord` (routes to `/verify-document?hash=...`) or proposal `Preimage` (routes to `/referenda?hash=...`).
* **Ballot Receipt Token:** Detects anonymous voter receipt format and opens `/verify-ballot?receipt=...`.
* **HOA Identifier / Legal Name:** Searches registered instances in `pallet_hao_registry` and routes to `/registry/[haoId]`.
* **Block Number or Block Hash:** Loads `/blocks/[heightOrHash]`.
* **Extrinsic Hash:** Loads transaction inspector `/tx/[extrinsicHash]`.

### 3.2 Module 1: Ballot & Election Audit (f/verify-ballot`+)
Enables homeowners, election inspectors, and arbitration counsel to verify voting integrity without exposing voter identity or choices:
* **Anonymous Receipt Verifier:** User pastes their secret receipt token (`SHA256(salt + parcel_id + referendum_id)`). The browser checks on-chain `BallotCommitment` records, returning:
  - Block Number & Timestamp when the ballot was anchored.
  - Confirmation status: `INCLUDED IN BLOCK TALLY`.
  - Zero-PII guarantee badge confirming voter parcel and candidate selections remain completely private.
* **Live Quorum Turnout Tracker:** Displays real-time turnout progress against statutory quorum thresholds (e.g., 30% for Florida Chapter 720 director elections) as votes are committed.
* **Paper Ballot Reconciliation Audit Log:** Decodes `RecordPaperBallotBatch` events submitted by election inspectors, detailing:
  - Physical outer envelopes verified.
  - Number of paper ballots counted in the batch.
  - Checksum verification proving zero double-voting occurred between paper and digital channels.
* **Certified Result Sign-Off:** Displays the final `ResultCertified` block event, certified candidate tallies, and cryptographic inspector signatures.

### 3.3 Module 2: Document Hash & Statutory Notice Verifier (`/verify-document`)
Allows residents, board members, and legal counsel to test documents for tampering:
* **Client-Side Drag-and-Drop Hash Calculator:**
  - User drags any local PDF or document into the dropzone (using `local window.crypto.subtle` HEX generation).
  - The computed hash is compared against the on-chain registry of `DocumentPublished` events.
* **Verification Outcome Badges:**
  - `VERIFIED AUTHENTIC`: Displays original publication block number, exact timestamp, publisher role, and association name.
  - `TAMPER DETECTED / UNRECORDED`: Alerts the user that the file does not match any official association record.
* **Statutory Notice Compliance Clocks:**
  - Automatically calculates whether meeting notices satisfied state statutory lead times (e.g., 48 hours for board meetings; 14 days for budget/election meetings) by comparing publication block timestamps against the scheduled meeting date.

### 3.4 Module 3: HOA Registry & Governance Track Inspector (f/registry`)
* **HOA Instance Directory:** Searchable directory of registered communities with legal association names, registration dates, and active status.
* **Governing Document Hashes:** Displays on-chain fingerprints for the recorded Declaration of CC&Rs, Bylaws, and recorded amendments.
* **Track Parameter Table:** Decodes immutable governance rules for Tracks 1 through 7:
  - Minimum statutory review periods.
  - Quorum thresholds (e.g., 30% standard, 50% for special assessments).
  - Passage thresholds (simple majority vs. 66.7% supermajority).
* **Legal Attestation Proofs:** Shows verification certificates and attorney attestations confirming statutory compliance under state laws.

### 3.5 Module 4: Code-Trust & WASM Runtime Verification (f/code-trust`+)
* **Live On-Chain WASMhash:** Queries Substrate's `:code` storage key and calculates the live `Blake2-256` hash of the running node runtime.
* **Open-Source Release Reproducibility:**
  - Fetches the official runtime release manifest from the core repository.
  - Renders a real-time `CODE_INTEGRITY: 100%_MATCH` badge proving the live node executes authentic, un-backdoored open-source software.
* **BRAME Pallet Manifest:** Lists active runtime pallets (`pallet-hao-registry`, `pallet-hao-referenda`, `pallet-hao-voting`, `pallet-hao-documents`) and their version hashes.


### 3.6 Module 5: Civic Block & Extrinsic Feed (`/blocks`, `/tx/[hash]`)
* **Civic-Readable Translation Layer:** Strips raw hexadecimal bytes and decodes events into plain human language:
  - `palletHaoVoting::VoteReceiptIssued` -> *Ballot Receipt Generated (Ref #42)*
  - `palletHaoDocuments::DocumentPublished` -> *Official RecordPublished (2026 Proposed Budget)*
  - `palletHaoRegistry::RegisterHOA` -> *New Community Instance Registered (Seabreeze Point HOA)*
  - `palletHaoVoting::RecordPaperBallotBatch` -> *Paper Ballot Batch Reconciled (12 Ballots)*
* **Block Inspector:** Displays block number, block hash, parent hash, validator identity, transaction count, and block timestamp.

---

## 4. Technical Architecture & Component Specification

### 4.1 Frontend Tech Stack
  Framework: Next.js 14+ (App Router), TypeScript, React Server Components.
  Styling & UI: Tailwind CSS, Lucide React icons, Civic Light Theme (Navy Blue, Slate, Teal, Amber).
  Blockchain Client: `@polkadot/api` (v10.12+) and `@polkadot/util-crypto`.
  GraphQL Client: `urql` or @apollo/client with edge caching.
  Testing: Playwright E2E test suite.

### 4.2 Application Route Hierarchy

app/
  |
  +-- layout.tsx                     # Root layout with shared WebSocket provider & Nav
  +-- page.tsx                       # Civic Explorer Home (Search, KPI Stats, Recent Feed)
  +-- verify-document/page.tsx       # Drag-and-drop document SHA-256 verification
  +-- verify-ballot/page.tsx         # Anonymous voter receipt & quorum audit
  +-- registry/
  |   +-- page.tsx                   # HOA instance directory
  |   `-- [haoId]/page.tsx           # HOA profile, CC&R hashes, and track rules
  +-- referenda/
  |   +-- page.tsx                   # Active & historical referenda feed
  |   `-- [id]/page.tsx              # Referendum detail, notice clock, tallies
  +-- code-trust/page.tsx            # WASM runtime hash vs GitHub release
  +-- blocks/
  |   +-- page.tsx                   # Block explorer list
  |   `-- [heightOrHash]/page.tsx    # Single block details
  `-- tx/[hash]/page.tsx             # Civic-decoded extrinsic inspector


### 4.3 Environment Configuration Variables
```bash
# Public Blockchain RPC
NEXT_PUBLIC_CHAIN_RPC_WS="wss://rpc.aequitasnexus.com"
NEXT_PUBLIC_CHAIN_RPC_FALLBACK_WS="wss://rpc.aequitasnexusfoundation.org"
NEXT_PUBLIC_CHAIN_NAME="Aequitas Nexus Civic Solochain"

# Public Subsquid GraphQL Endpoint (Proxied via Cloudflare)
NEXT_PUBLIC_GRAPHQL_ENDPOINT="https://graphql.aequitasnexus.com/graphql"

# External Commercial & Source Targets
NEXT_PUBLIC_GITHUB_REPO_MANIFEST="https://raw.githubusercontent.com/aequitasnexus/aequitas-core/main/runtime-releases.json"
NEXT_PUBLIC_COMMERCIAL_APP_URL="https://iris.aequitasnexus.com"
```

---

## 5. Developer Implementation Checklist (`antigravity`)

- [ ] **Phase 1: Project Scaffolding & RPC Context Provider**
  - [ ] Initialize Next.js App Router repository with Tailwind CSS and civic theme tokens.
  - [ ] Implement PolkadotRpcProvider React context managing WebSocket connection, reconnection logic, and live block ticker.
  - [ ] Set up urql GraphQL client pointing to the shared GraphQL endpoint.
- [ ] **Phase 2: Universal Search & Landing Dashboard**
  - [ ] Implement smart search bar with regex pattern matching for hashes, receipts, blocks, and HOA IDs.
  - [ ] Build landing metrics cards (Total Communities Registered, Total Documents Verified, Live Referenda, Chain Height).
  - [ ] Build live civic activity feed translating raw extrinsics into plain English actions.
- [ ] **Phase 3: Document & Ballot Verification Portals**
  - [ ] Implement /verify-document with client-side SubtleCrypto SHA-256 calculation and on-chain event matcher.
  - [ ] Implement /verify-ballot with receipt nullifier verification, live quorum gauge, and paper batch reconciliation logs.
- [ ] **Phase 4: HOA Registry & Governance Track Views**
  - [ ] Build /registry directory with search and filtering by state jurisdiction.
  - [ ] Build /registry/[haoId] displaying governing document fingerprints and 7-track parameter decoder.
  - [ ] Build /referenda/[id] displaying preimage hashes, statutory notice countdowns, and certified election results.
- [ ] **Phase 5: Code-Trust & Network Transparency**
  - [ ] Build /code-trust view querying Substrate :code storage key and matching against GitHub release hashes.
  - [ ] Build civic block explorer (/blocks, /tx/[hash]).
- [ ] **Phase 6: QA, Performance & CI Deployment**
  - [ ] Configure Cloudflare edge caching rules and rate limits on GraphQL endpoints.
  - [ ] Write Playwright E2E tests verifying client-side hash calculations and zero-wallet public accessibility.
  - [ ] Deploy to explorer.aequitasnexusfoundation.org via GitHub Actions CI pipeline.
