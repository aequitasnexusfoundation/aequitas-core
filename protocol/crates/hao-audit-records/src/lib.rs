#![cfg_attr(not(feature = "std"), no_std)]

//! # HAO Protocol - Audit Records & Document Proof Anchoring Pallet (`hao-audit-records`)
//! Implements immutable 32-byte SHA-256 document proof anchoring for Florida Ch. 720 / 718 statutory compliance,
//! maintaining tamper-evident audit trails for meeting minutes, budgets, contracts, and election tallies.

pub use pallet::*;

#[frame_support::pallet]
pub mod pallet {
    use codec::{Decode, DecodeWithMemTracking, Encode, MaxEncodedLen};
    use frame_support::pallet_prelude::*;
    use frame_system::pallet_prelude::*;
    use scale_info::TypeInfo;
    use sp_runtime::traits::SaturatedConversion;

    #[derive(Clone, Encode, Decode, DecodeWithMemTracking, Eq, PartialEq, Debug, TypeInfo, MaxEncodedLen)]
    pub enum DocumentCategory {
        MeetingMinutes,        // Official Board & Member Meeting Minutes
        FinancialBudget,       // Operating Budgets & Reserve Studies
        VendorContract,        // Executed Vendor & Service Contracts
        OfficialNotice,        // 14-day Special Assessment & Meeting Notices
        GoverningDocument,     // Bylaws, Articles of Inc., CC&Rs, Rules
        BylawAmendment,        // Certified Board/Member Amendments
        ElectionRecord,        // Certified Voting Results & Tally Receipts
        DisputeResolutionLog,  // Redacted Fine Committee & Covenant Dispute Decisions
        ArchitecturalReview,         // Track 4 Architectural Review (ARC) Applications & Determinations
        PublicCommentExhibit,        // Compiled Public Comment Period Exhibit PDFs (Fla. Stat. § 720.303)
        ConflictOfInterestDisclosure, // Track 5 Statutory Conflict-of-Interest Disclosures (Fla. Stat. § 720.3033)
    }

    #[derive(Clone, Encode, Decode, DecodeWithMemTracking, Eq, PartialEq, Debug, TypeInfo, MaxEncodedLen)]
    pub struct AuditRecord<AccountId> {
        pub record_id: [u8; 32],                     // Unique SHA-256 record identifier
        pub hao_id: u32,                             // Association ID
        pub document_hash: [u8; 32],                 // SHA-256 hash of off-chain payload
        pub category: DocumentCategory,              // Statutory classification
        pub storage_uri: BoundedVec<u8, ConstU32<128>>, // IPFS CID or canonical URI
        pub submitter: AccountId,                    // Submitter / board officer
        pub block_number: u64,                       // Block height when anchored
        pub is_superseded: bool,                     // True if replaced by newer version
        pub superseded_by: Option<[u8; 32]>,         // Pointer to replacement record_id
    }

    #[pallet::pallet]
    pub struct Pallet<T>(_);

    #[pallet::config]
    pub trait Config: frame_system::Config {
        /// Overarching event type
        #[allow(deprecated)]
        type RuntimeEvent: From<Event<Self>> + IsType<<Self as frame_system::Config>::RuntimeEvent>;
    }

    /// Total count of all anchored audit records.
    #[pallet::storage]
    #[pallet::getter(fn total_records)]
    pub type TotalRecords<T: Config> = StorageValue<_, u64, ValueQuery>;

    /// Primary storage map: record_id -> AuditRecord.
    #[pallet::storage]
    #[pallet::getter(fn records)]
    pub type Records<T: Config> = StorageMap<
        _,
        Blake2_128Concat,
        [u8; 32],
        AuditRecord<T::AccountId>,
        OptionQuery,
    >;

    /// Index: (hao_id, record_id) -> bool.
    #[pallet::storage]
    #[pallet::getter(fn records_by_hao)]
    pub type RecordsByHao<T: Config> = StorageDoubleMap<
        _,
        Blake2_128Concat,
        u32,
        Blake2_128Concat,
        [u8; 32],
        bool,
        ValueQuery,
    >;

    /// Index: (category, record_id) -> bool.
    #[pallet::storage]
    #[pallet::getter(fn records_by_category)]
    pub type RecordsByCategory<T: Config> = StorageDoubleMap<
        _,
        Blake2_128Concat,
        DocumentCategory,
        Blake2_128Concat,
        [u8; 32],
        bool,
        ValueQuery,
    >;

    #[pallet::event]
    #[pallet::generate_deposit(pub(super) fn deposit_event)]
    pub enum Event<T: Config> {
        /// A new document proof record has been anchored on-chain.
        RecordAnchored {
            hao_id: u32,
            record_id: [u8; 32],
            document_hash: [u8; 32],
            category: DocumentCategory,
            submitter: T::AccountId,
            block_number: u64,
        },
        /// An existing document record has been superseded by an updated version.
        RecordSuperseded {
            hao_id: u32,
            original_record_id: [u8; 32],
            new_record_id: [u8; 32],
            new_document_hash: [u8; 32],
            updater: T::AccountId,
            block_number: u64,
        },
    }

    #[pallet::error]
    pub enum Error<T> {
        /// A record with this ID already exists.
        RecordAlreadyExists,
        /// The specified record was not found.
        RecordNotFound,
        /// The record has already been superseded.
        AlreadySuperseded,
        /// The record ID cannot be all zeros.
        RecordIdEmpty,
        /// The document hash cannot be all zeros.
        DocumentHashEmpty,
        /// Submitter is not authorized to modify this record.
        NotAuthorized,
        /// Record counter overflowed.
        CounterOverflow,
    }

    #[pallet::call]
    impl<T: Config> Pallet<T> {
        /// Anchor an immutable 32-byte document proof on-chain.
        #[pallet::call_index(0)]
        #[pallet::weight(Weight::from_parts(10_000, 0))]
        pub fn anchor_record(
            origin: OriginFor<T>,
            hao_id: u32,
            record_id: [u8; 32],
            document_hash: [u8; 32],
            category: DocumentCategory,
            storage_uri: BoundedVec<u8, ConstU32<128>>,
        ) -> DispatchResult {
            let who = ensure_signed(origin)?;

            ensure!(record_id != [0u8; 32], Error::<T>::RecordIdEmpty);
            ensure!(document_hash != [0u8; 32], Error::<T>::DocumentHashEmpty);
            ensure!(!Records::<T>::contains_key(record_id), Error::<T>::RecordAlreadyExists);

            let block_num = frame_system::Pallet::<T>::block_number();
            let block_number: u64 = block_num.saturated_into::<u64>();

            let record = AuditRecord {
                record_id,
                hao_id,
                document_hash,
                category: category.clone(),
                storage_uri,
                submitter: who.clone(),
                block_number,
                is_superseded: false,
                superseded_by: None,
            };

            Records::<T>::insert(record_id, record);
            RecordsByHao::<T>::insert(hao_id, record_id, true);
            RecordsByCategory::<T>::insert(category.clone(), record_id, true);

            TotalRecords::<T>::mutate(|count| {
                *count = count.saturating_add(1);
            });

            Self::deposit_event(Event::RecordAnchored {
                hao_id,
                record_id,
                document_hash,
                category,
                submitter: who,
                block_number,
            });

            Ok(())
        }

        /// Supersede an existing document proof with an updated amendment or version.
        #[pallet::call_index(1)]
        #[pallet::weight(Weight::from_parts(10_000, 0))]
        pub fn supersede_record(
            origin: OriginFor<T>,
            hao_id: u32,
            original_record_id: [u8; 32],
            new_record_id: [u8; 32],
            new_document_hash: [u8; 32],
            category: DocumentCategory,
            storage_uri: BoundedVec<u8, ConstU32<128>>,
        ) -> DispatchResult {
            let who = ensure_signed(origin)?;

            ensure!(new_record_id != [0u8; 32], Error::<T>::RecordIdEmpty);
            ensure!(new_document_hash != [0u8; 32], Error::<T>::DocumentHashEmpty);
            ensure!(!Records::<T>::contains_key(new_record_id), Error::<T>::RecordAlreadyExists);

            let mut original = Records::<T>::get(original_record_id).ok_or(Error::<T>::RecordNotFound)?;
            ensure!(!original.is_superseded, Error::<T>::AlreadySuperseded);
            ensure!(original.hao_id == hao_id, Error::<T>::RecordNotFound);

            let block_num = frame_system::Pallet::<T>::block_number();
            let block_number: u64 = block_num.saturated_into::<u64>();

            // Mark original record as superseded
            original.is_superseded = true;
            original.superseded_by = Some(new_record_id);
            Records::<T>::insert(original_record_id, original);

            // Anchor the new replacement record
            let new_record = AuditRecord {
                record_id: new_record_id,
                hao_id,
                document_hash: new_document_hash,
                category: category.clone(),
                storage_uri,
                submitter: who.clone(),
                block_number,
                is_superseded: false,
                superseded_by: None,
            };

            Records::<T>::insert(new_record_id, new_record);
            RecordsByHao::<T>::insert(hao_id, new_record_id, true);
            RecordsByCategory::<T>::insert(category, new_record_id, true);

            TotalRecords::<T>::mutate(|count| {
                *count = count.saturating_add(1);
            });

            Self::deposit_event(Event::RecordSuperseded {
                hao_id,
                original_record_id,
                new_record_id,
                new_document_hash,
                updater: who,
                block_number,
            });

            Ok(())
        }
    }
}
