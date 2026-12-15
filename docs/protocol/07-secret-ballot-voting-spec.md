# HAO Protocol: Secret Ballot Voting & Statutory Compliance Specification (v1)

This specification defines the cryptographic architecture, state machine lifecycle, statutory compliance boundaries, and UI/UX workflows for **Secret Ballot Voting** in the **HAO Protocol / HAO Gov** platform.

This specification directly bridges Florida statutory mandates (**Fla. Stat. § 720.317**) with evidence-based election security principles established in computer science literature (**Park, Specter, Narula, & Rivest, 2020**).

---

## 1. Statutory & Security Foundations

### A. Legal Mandates under Florida Chapter 720 (§ 720.317)
To conduct legally binding membership votes and director elections electronically in Florida homeowners associations, the platform satisfies all requirements under **Fla. Stat. § 720.317**:

1. **Member Opt-In & Identity Verification:** Authenticates voter eligibility for assigned lots/units before issuing a ballot.
2. **Identity-Choice Separation:** Complete cryptographic decoupling of voter identity from secret ballot selections.
3. **Electronic Ballot Receipt:** Provides every voter with an instant, verifiable digital receipt confirming ballot submission.
4. **Notice & Audit Requirements:** Maintains a 30-day statutory notice log and generates certified audit packets for election inspectors, boards, and HOA legal counsel.
5. **Paper Ballot Reconciliation:** Supports manual paper ballot intake by election inspectors (`HAO_AUDITOR` / CAM) to reconcile non-digital owners into the overall quorum and tally.

### B. Mitigating Electronic & Blockchain Voting Vulnerabilities
In their foundational paper (*"Going from Bad to Worse: From Internet Voting to Blockchain Voting"*), Rivest et al. demonstrate that naive blockchain voting schemes (such as sending "vote tokens" or storing unencrypted choices on-chain) introduce severe security vulnerabilities. HAO Gov addresses these risks through specific architectural countermeasures:

| Classic Blockchain Voting Flaw (Rivest et al.) | HAO Protocol Architecture Countermeasure |
| :--- | :--- |
| **Public Vote Visibility (No Secrecy):** On-chain transactions reveal voter addresses and choices, enabling vote buying and coercion [172, 248]. | **Dual-Key Nullifier & Commitment Scheme:** Choices are encrypted off-chain; only cryptographic commitments (`nullifier` and `ballot_commitment`) are anchored on-chain [64, 333]. |
| **Lack of Software Independence:** Bugs or malware in app code can undetectably alter election results [173, 252]. | **End-to-End Verifiable (E2E-V) Evidence Trails:** Software independence is guaranteed via cryptographic receipts, threshold decryption, and verifiable event audit trails [173, 215, 276]. |
| **Coercion & Vote-Selling:** Remote voters can prove how they voted to third-party coercers [172, 190, 256]. | **Receipt-Free Commitments:** Ballot receipts confirm *inclusion* in the bulletin board without revealing *which candidate or choice* was selected [172, 256, 345]. |
| **Key Loss & Disenfranchisement:** Homeowners losing private keys lose their statutory property voting rights [251]. | **Custodial Abstraction & Identity Mapping:** Voting eligibility is tied to verified property ownership (`HAO_VOTER` credential), allowing credential re-issuance upon title transfer [59, 252, 344]. |

---

## 2. Cryptographic Dual-Key & Commitment Scheme

To ensure that each registered lot casts **exactly one vote** without exposing voter choice on the public ledger, the voting module uses a dual-hash protocol:

```text
┌──────────────────────────────────────────────────────────────────────────────────────────────────┐
│ OFF-CHAIN VOTING CLIENT (Next.js / WebAuthn Custodial Key)                                       │
│                                                                                                  │
│  1. Secret Salt Generation:   salt = CSPRNG(voter_private_key + referendum_id)                   │
│  2. On-Chain Nullifier:       nullifier = SHA256(salt + referendum_id)                          │
│  3. Encrypted Choice Payload: ciphertext = ThresholdEncrypt(choice, public_key_inspectors)      │
│  4. Ballot Commitment:        commitment = SHA256(ciphertext + salt)                            │
└─────────────────────────────────────────────┬────────────────────────────────────────────────────┘
                                              │
                                              ▼  Submit Extrinsic
┌──────────────────────────────────────────────────────────────────────────────────────────────────┐
│ SUBSTRATE ON-CHAIN LEDGER (pallet-hao-referenda / pallet-hao-voting)                              │
│                                                                                                  │
│  • Verify HAO_VOTER credential against Snapshot                                                  │
│  • Check NullifierMap[nullifier] == false  (Prevents Double Voting)                              │
│  • Record NullifierMap[nullifier] = true                                                         │
│  • Append (referendum_id, nullifier, commitment) to BallotLedger                                  │
│  • Emit Event: BallotCommitted { referendum_id, nullifier, commitment, receipt_hash }            │
└─────────────────────────────────────────────┬────────────────────────────────────────────────────┘
                                              │
                                              ▼  Generate Receipt
┌──────────────────────────────────────────────────────────────────────────────────────────────────┐
│ ANONYMOUS BALLOT RECEIPT (Downloadable PDF & On-Chain Proof)                                     │
│                                                                                                  │
│  ReceiptHash = SHA256(referendum_id + nullifier + commitment + block_hash)                       │
└──────────────────────────────────────────────────────────────────────────────────────────────────┘
```

### Key Mathematical Primitives

1. **Nullifier Hash (`nullifier`):**
   $$\text{nullifier} = \text{SHA256}(\text{voter\_secret\_salt} \parallel \text{referendum\_id})$$
   *Purpose:* Guarantees single-vote enforcement. Stored in on-chain storage map `Nullifiers<T>`. If a user attempts to vote twice, the second transaction fails on-chain with `Error::<T>::NullifierAlreadyUsed`.

2. **Encrypted Ballot Commitment (`commitment`):**
   $$\text{commitment} = \text{SHA256}(\text{ciphertext} \parallel \text{voter\_secret\_salt})$$
   *Purpose:* Anchors the exact vote choice payload on-chain without revealing whether the vote was `AYE`, `NAY`, or `ABSTAIN`.

3. **Anonymous Receipt Hash (`receipt_hash`):**
   $$\text{receipt\_hash} = \text{SHA256}(\text{referendum\_id} \parallel \text{nullifier} \parallel \text{commitment} \parallel \text{block\_hash})$$
   *Purpose:* Generated instantly for the voter to verify that their ballot was included in the block without revealing their choice to election inspectors or neighbors.

---

## 3. Secret Ballot State Machine Lifecycle (`Track 3: Member Referenda`)

Legally binding member votes follow a strict 6-stage state machine:

```text
  ┌───────────────────────┐
  │  1. Eligibility       │  • Snapshot on-chain parcel IDs & HAO_VOTER credentials
  │     Snapshot          │  • Lock total voting weight & statutory quorum target (e.g. 50%)
  └───────────┬───────────┘
              │
              ▼
  ┌───────────────────────┐
  │  2. Statutory Notice  │  • Publish Preimage & Notice 14/30 days prior (Fla. Stat. § 720.306)
  │     & Review          │  • Anchor SHA-256 document hashes on-chain
  └───────────┬───────────┘
              │
              ▼
  ┌───────────────────────┐
  │  3. Voting Open       │  • Homeowners cast encrypted ballot commitments
  │     (Commit Phase)    │  • Nullifiers track live quorum progress WITHOUT exposing tallies
  └───────────┬───────────┘
              │
              ▼
  ┌───────────────────────┐
  │  4. Voting Closed     │  • Voting window closes; nullifier commitments locked
  │     & Reconciliation  │  • CAM / Inspectors ingest verified paper ballots (if applicable)
  └───────────┬───────────┘
              │
              ▼
  ┌───────────────────────┐
  │  5. Threshold Tally   │  • Election Inspectors (HAO_AUDITOR / Counsel) apply 2-of-3 keys
  │     & Certification   │  • Decrypt aggregate tally; verify mathematical commitment proof
  └───────────┬───────────┘
              │
              ▼
  ┌───────────────────────┐
  │  6. Enactment         │  • Emit ResultCertified event on-chain
  │     & Audit Packet    │  • Generate downloadable legal compliance packet for HOA records
  └───────────────────────┘
```

---

## 4. UI/UX Secret Ballot Voting Wizard (`/vote/:id`)

The frontend voting flow prioritizes **secrecy confidence, legal clarity, and ease of use**:

### Step 1: Voter Eligibility Verification
* Displays verified unit number (`Unit 402`), voting weight (`1.0 Vote`), and credential badge (`HAO_VOTER Verified`).
* Displays explicit notice: *"Your vote choice is cryptographically decoupled from your personal identity per Fla. Stat. § 720.317."*

### Step 2: Proposal & Bylaw Review
* Side-by-side view of the proposal summary, financial impact breakdown, and anchored preimage document (`Preimage Hash: 0x4f82...91a0`).

### Step 3: Choice Selection
* High-contrast, accessible selection cards:
  * 🟩 **AYE (In Favor / Approve)**
  * 🟥 **NAY (Against / Reject)**
  * ⬜ **ABSTAIN (Counted toward Quorum, Not Tally)**

### Step 4: Submission & Receipt Confirmation
* Upon Substrate block inclusion:
  * Displays green checkmark: *"Ballot Successfully Anchored in Block #1,842,910"*.
  * Displays Anonymous Receipt Hash (`0x9570...fa72`).
  * **Action Button:** `📥 Download Official Ballot Receipt (PDF)`.

---

## 5. Storage Schema & Extrinsic Specification (`pallet-hao-referenda`)

### On-Chain Storage Structures
```rust
#[pallet::storage]
#[pallet::getter(fn referenda)]
pub type Referenda<T: Config> = StorageMap<
    _,
    Twox64Concat,
    ReferendumId,
    ReferendumInfo<T::AccountId, BlockNumberFor<T>, BalanceOf<T>>,
    OptionQuery,
>;

#[pallet::storage]
#[pallet::getter(fn nullifiers)]
pub type Nullifiers<T: Config> = StorageDoubleMap<
    _,
    Twox64Concat,
    ReferendumId,
    Twox64Concat,
    H256, // Nullifier Hash
    bool,
    ValueQuery,
>;

#[pallet::storage]
#[pallet::getter(fn ballot_commitments)]
pub type BallotCommitments<T: Config> = StorageDoubleMap<
    _,
    Twox64Concat,
    ReferendumId,
    Twox64Concat,
    H256, // Nullifier Hash
    H256, // Encrypted Ballot Commitment
    OptionQuery,
>;
```

### On-Chain Extrinsic Call
```rust
#[pallet::call]
impl<T: Config> Pallet<T> {
    #[pallet::call_index(20)]
    #[pallet::weight(T::WeightInfo::cast_secret_ballot())]
    pub fn cast_secret_ballot(
        origin: OriginFor<T>,
        referendum_id: ReferendumId,
        nullifier: H256,
        commitment: H256,
    ) -> DispatchResult {
        let sender = ensure_signed(origin)?;

        // 1. Verify Voter Credential & Snapshot Eligibility
        ensure!(Self::is_eligible_voter(&sender, referendum_id), Error::<T>::NotEligibleToVote);

        // 2. Ensure Single Vote (Nullifier Check)
        ensure!(!Nullifiers::<T>::contains_key(referendum_id, nullifier), Error::<T>::NullifierAlreadyUsed);

        // 3. Mark Nullifier as Spent
        Nullifiers::<T>::insert(referendum_id, nullifier, true);

        // 4. Store Commitment
        BallotCommitments::<T>::insert(referendum_id, nullifier, commitment);

        // 5. Update Quorum Counter (Without exposing tally choice)
        Self::increment_quorum_count(referendum_id);

        // 6. Emit Event
        Self::deposit_event(Event::SecretBallotCast {
            referendum_id,
            nullifier,
            commitment,
        });

        Ok(())
    }
}
```

---

## 6. Refinement Checklist for Antigravity

- [ ] Place this specification in `docs/protocol/07-secret-ballot-voting-spec.md`.
- [ ] Implement `cast_secret_ballot` extrinsic in `crates/hao-referenda`.
- [ ] Implement `NullifierMap` double-map storage check in Substrate runtime.
- [ ] Update Next.js voting wizard (`/vote/:id`) with dual-key salt generation and receipt PDF exporter.
- [ ] Add Subsquid event processor handler for `SecretBallotCast` to update quorum percentages in PostgreSQL.
