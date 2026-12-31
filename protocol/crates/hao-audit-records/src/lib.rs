#![cfg_attr(not(feature = "std"), no_std)]

//! # HAO Protocol - Audit Records & Document Proof Anchoring Pallet (`hao-audit-records`)
//! Implements immutable 32-byte SHA-256 document proof anchoring for Florida Ch. 720 / 718 statutory compliance,
//! maintaining tamper-evident audit trails for meeting minutes, budgets, contracts, and election tallies.
//! All write extrinsics are strictly gated to the target HOA's `sys_hao_admin` (plus `Root`).

pub use pallet::*;

#[cfg(feature = "runtime-benchmarks")]
pub mod benchmarking;

#[frame_support::pallet]
pub mod pallet {
    use codec::{Decode, DecodeWithMemTracking, Encode, MaxEncodedLen};
    use frame_support::{pallet_prelude::*, traits::StorageVersion, weights::Weight};
    use frame_system::pallet_prelude::*;
    use scale_info::TypeInfo;
    use sp_runtime::traits::SaturatedConversion;

    pub const STORAGE_VERSION: StorageVersion = StorageVersion::new(1);

    /// Loose-coupling trait verifying HOA existence and `sys_hao_admin` authority.
    pub trait HaoAdminChecker<AccountId> {
        fn hao_exists(hao_id: u32) -> bool;
        fn is_hao_admin(account: &AccountId, hao_id: u32) -> bool;
        #[cfg(feature = "runtime-benchmarks")]
        fn seed_hao_for_benchmark(hao_id: u32, admin: &AccountId);
    }

    impl<AccountId> HaoAdminChecker<AccountId> for () {
        fn hao_exists(_hao_id: u32) -> bool {
            false
        }
        fn is_hao_admin(_account: &AccountId, _hao_id: u32) -> bool {
            false
        }
        #[cfg(feature = "runtime-benchmarks")]
        fn seed_hao_for_benchmark(_hao_id: u32, _admin: &AccountId) {}
    }

    /// Weight functions needed for `pallet_hao_audit_records`.
    pub trait WeightInfo {
        fn anchor_record() -> Weight;
        fn supersede_record() -> Weight;
    }

    pub struct SubstrateWeight<T>(core::marker::PhantomData<T>);
    impl<T: frame_system::Config> WeightInfo for SubstrateWeight<T> {
        fn anchor_record() -> Weight {
            Weight::from_parts(40_000_000, 6_144)
                .saturating_add(T::DbWeight::get().reads_writes(3, 4))
        }
        fn supersede_record() -> Weight {
            Weight::from_parts(50_000_000, 8_192)
                .saturating_add(T::DbWeight::get().reads_writes(4, 5))
        }
    }

    #[derive(Clone, Encode, Decode, DecodeWithMemTracking, Eq, PartialEq, Debug, TypeInfo, MaxEncodedLen)]
    pub enum DocumentCategory {
        MeetingMinutes,               // Official Board & Member Meeting Minutes
        FinancialBudget,              // Operating Budgets & Reserve Studies
        VendorContract,               // Executed Vendor & Service Contracts
        OfficialNotice,               // 14-day Special Assessment & Meeting Notices
        GoverningDocument,            // Bylaws, Articles of Inc., CC&Rs, Rules
        BylawAmendment,               // Certified Board/Member Amendments
        ElectionRecord,               // Certified Voting Results & Tally Receipts
        DisputeResolutionLog,         // Redacted Fine Committee & Covenant Dispute Decisions
        ArchitecturalReview,          // Track 4 Architectural Review (ARC) Applications & Determinations
        PublicCommentExhibit,         // Compiled Public Comment Period Exhibit PDFs (Fla. Stat. § 720.303)
        ConflictOfInterestDisclosure, // Track 5 Statutory Conflict-of-Interest Disclosures (Fla. Stat. § 720.3033)
    }

    #[derive(Clone, Encode, Decode, DecodeWithMemTracking, Eq, PartialEq, Debug, TypeInfo, MaxEncodedLen)]
    pub struct AuditRecord<AccountId> {
        pub record_id: [u8; 32],                        // Unique SHA-256 record identifier
        pub hao_id: u32,                                // Association ID
        pub document_hash: [u8; 32],                    // SHA-256 hash of off-chain payload
        pub category: DocumentCategory,                 // Statutory classification
        pub storage_uri: BoundedVec<u8, ConstU32<128>>, // IPFS CID or canonical URI
        pub submitter: AccountId,                       // Submitter / sys_hao_admin
        pub block_number: u64,                          // Block height when anchored
        pub is_superseded: bool,                        // True if replaced by newer version
        pub superseded_by: Option<[u8; 32]>,            // Pointer to replacement record_id
    }

    #[pallet::pallet]
    #[pallet::storage_version(STORAGE_VERSION)]
    pub struct Pallet<T>(_);

    #[pallet::config]
    pub trait Config: frame_system::Config {
        /// Overarching event type.
        #[allow(deprecated)]
        type RuntimeEvent: From<Event<Self>> + IsType<<Self as frame_system::Config>::RuntimeEvent>;

        /// Verifies HOA existence and `sys_hao_admin` authority.
        type AdminChecker: HaoAdminChecker<Self::AccountId>;

        /// Weight information for extrinsics in this pallet.
        type WeightInfo: WeightInfo;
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
            submitter: Option<T::AccountId>,
            block_number: u64,
        },
        /// An existing document record has been superseded by an updated version.
        RecordSuperseded {
            hao_id: u32,
            original_record_id: [u8; 32],
            new_record_id: [u8; 32],
            new_document_hash: [u8; 32],
            updater: Option<T::AccountId>,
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
        /// Origin is not authorized to anchor or supersede records for this HOA.
        NotAuthorized,
        /// Record counter overflowed.
        CounterOverflow,
        /// Target HOA does not exist in `hao-registry`.
        AssociationNotFound,
    }

    impl<T: Config> Pallet<T> {
        /// Enforces that `hao_id` exists in `hao-registry` and `origin` is either `Root` or `sys_hao_admin`.
        fn ensure_hao_admin_or_root(
            origin: OriginFor<T>,
            hao_id: u32,
        ) -> Result<Option<T::AccountId>, DispatchError> {
            ensure!(T::AdminChecker::hao_exists(hao_id), Error::<T>::AssociationNotFound);
            match ensure_signed_or_root(origin)? {
                None => Ok(None),
                Some(who) => {
                    ensure!(
                        T::AdminChecker::is_hao_admin(&who, hao_id),
                        Error::<T>::NotAuthorized
                    );
                    Ok(Some(who))
                }
            }
        }
    }

    #[pallet::call]
    impl<T: Config> Pallet<T> {
        /// Anchor an immutable 32-byte document proof on-chain.
        /// Strictly gated to `sys_hao_admin` (or `Root`).
        #[pallet::call_index(0)]
        #[pallet::weight(T::WeightInfo::anchor_record())]
        pub fn anchor_record(
            origin: OriginFor<T>,
            hao_id: u32,
            record_id: [u8; 32],
            document_hash: [u8; 32],
            category: DocumentCategory,
            storage_uri: BoundedVec<u8, ConstU32<128>>,
        ) -> DispatchResult {
            let caller = Self::ensure_hao_admin_or_root(origin, hao_id)?;

            ensure!(record_id != [0u8; 32], Error::<T>::RecordIdEmpty);
            ensure!(document_hash != [0u8; 32], Error::<T>::DocumentHashEmpty);
            ensure!(!Records::<T>::contains_key(record_id), Error::<T>::RecordAlreadyExists);

            let new_total = TotalRecords::<T>::get()
                .checked_add(1)
                .ok_or(Error::<T>::CounterOverflow)?;

            let block_num = frame_system::Pallet::<T>::block_number();
            let block_number: u64 = block_num.saturated_into::<u64>();

            let submitter_account = caller.clone().unwrap_or_else(|| {
                T::AccountId::decode(&mut &[0u8; 32][..])
                    .expect("32 zero bytes decode as AccountId in Substrate runtimes; qed")
            });

            let record = AuditRecord {
                record_id,
                hao_id,
                document_hash,
                category: category.clone(),
                storage_uri,
                submitter: submitter_account,
                block_number,
                is_superseded: false,
                superseded_by: None,
            };

            Records::<T>::insert(record_id, record);
            RecordsByHao::<T>::insert(hao_id, record_id, true);
            RecordsByCategory::<T>::insert(category.clone(), record_id, true);
            TotalRecords::<T>::put(new_total);

            Self::deposit_event(Event::RecordAnchored {
                hao_id,
                record_id,
                document_hash,
                category,
                submitter: caller,
                block_number,
            });

            Ok(())
        }

        /// Supersede an existing document proof with an updated amendment or version.
        /// Strictly gated to `sys_hao_admin` (or `Root`).
        #[pallet::call_index(1)]
        #[pallet::weight(T::WeightInfo::supersede_record())]
        pub fn supersede_record(
            origin: OriginFor<T>,
            hao_id: u32,
            original_record_id: [u8; 32],
            new_record_id: [u8; 32],
            new_document_hash: [u8; 32],
            category: DocumentCategory,
            storage_uri: BoundedVec<u8, ConstU32<128>>,
        ) -> DispatchResult {
            let caller = Self::ensure_hao_admin_or_root(origin, hao_id)?;

            ensure!(new_record_id != [0u8; 32], Error::<T>::RecordIdEmpty);
            ensure!(new_document_hash != [0u8; 32], Error::<T>::DocumentHashEmpty);
            ensure!(!Records::<T>::contains_key(new_record_id), Error::<T>::RecordAlreadyExists);

            let mut original = Records::<T>::get(original_record_id).ok_or(Error::<T>::RecordNotFound)?;
            ensure!(!original.is_superseded, Error::<T>::AlreadySuperseded);
            ensure!(original.hao_id == hao_id, Error::<T>::RecordNotFound);

            let new_total = TotalRecords::<T>::get()
                .checked_add(1)
                .ok_or(Error::<T>::CounterOverflow)?;

            let block_num = frame_system::Pallet::<T>::block_number();
            let block_number: u64 = block_num.saturated_into::<u64>();

            // Mark original record as superseded
            original.is_superseded = true;
            original.superseded_by = Some(new_record_id);
            Records::<T>::insert(original_record_id, original);

            let updater_account = caller.clone().unwrap_or_else(|| {
                T::AccountId::decode(&mut &[0u8; 32][..])
                    .expect("32 zero bytes decode as AccountId in Substrate runtimes; qed")
            });

            // Anchor the new replacement record
            let new_record = AuditRecord {
                record_id: new_record_id,
                hao_id,
                document_hash: new_document_hash,
                category: category.clone(),
                storage_uri,
                submitter: updater_account,
                block_number,
                is_superseded: false,
                superseded_by: None,
            };

            Records::<T>::insert(new_record_id, new_record);
            RecordsByHao::<T>::insert(hao_id, new_record_id, true);
            RecordsByCategory::<T>::insert(category, new_record_id, true);
            TotalRecords::<T>::put(new_total);

            Self::deposit_event(Event::RecordSuperseded {
                hao_id,
                original_record_id,
                new_record_id,
                new_document_hash,
                updater: caller,
                block_number,
            });

            Ok(())
        }
    }
}
