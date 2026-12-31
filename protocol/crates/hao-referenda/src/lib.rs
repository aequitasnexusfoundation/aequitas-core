#![cfg_attr(not(feature = "std"), no_std)]

//! # HAO Protocol - Multi-Track Referenda & Governance State Machine Pallet (`hao-referenda`)
//! Manages proposal lifecycles, governance track configurations, public weighted voting
//! (direct + sponsored), secret ballot commitments, Master-Sub delegation (Spec 50),
//! and deterministic on-chain tally certification.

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
    pub const MAX_PPM: u32 = 1_000_000;
    /// Maximum voting window: ~1 year at 6s/block (5,256,000 blocks).
    pub const MAX_VOTING_PERIOD_BLOCKS: u32 = 5_256_000;
    /// Track 2 is reserved for Board of Directors Fiduciary Resolutions (fixed weight = 1 per board member).
    pub const BOARD_FIDUCIARY_TRACK_ID: u8 = 2;

    /// Loose-coupling trait verifying HOA existence, `sys_hao_admin` authority, and parcel count.
    pub trait HaoAdminChecker<AccountId> {
        fn hao_exists(hao_id: u32) -> bool;
        fn is_hao_admin(account: &AccountId, hao_id: u32) -> bool;
        fn total_parcels(hao_id: u32) -> Option<u32>;
        #[cfg(feature = "runtime-benchmarks")]
        fn seed_hao_for_benchmark(hao_id: u32, admin: &AccountId, total_parcels: u32);
    }

    impl<AccountId> HaoAdminChecker<AccountId> for () {
        fn hao_exists(_hao_id: u32) -> bool {
            false
        }
        fn is_hao_admin(_account: &AccountId, _hao_id: u32) -> bool {
            false
        }
        fn total_parcels(_hao_id: u32) -> Option<u32> {
            None
        }
        #[cfg(feature = "runtime-benchmarks")]
        fn seed_hao_for_benchmark(_hao_id: u32, _admin: &AccountId, _total_parcels: u32) {}
    }

    /// Loose-coupling trait deriving on-chain voting eligibility and weight from `hao-credentials` + `Parcels`.
    pub trait VoterWeightProvider<AccountId> {
        /// Returns `Some(1)` if `account` holds an active `BoardMember` or `Officer` credential for `hao_id`.
        fn board_fiduciary_weight(account: &AccountId, hao_id: u32) -> Option<u64>;
        /// Returns the deduplicated sum of `PropertyParcel.voting_weight` across all `ParcelStatus::Active`
        /// parcels for which `account` holds an active `Member` or `Voter` credential in `hao_id`.
        fn member_voting_weight(account: &AccountId, hao_id: u32) -> u64;
        #[cfg(feature = "runtime-benchmarks")]
        fn seed_voter_for_benchmark(hao_id: u32, voter: &AccountId, weight: u32);
    }

    impl<AccountId> VoterWeightProvider<AccountId> for () {
        fn board_fiduciary_weight(_account: &AccountId, _hao_id: u32) -> Option<u64> {
            None
        }
        fn member_voting_weight(_account: &AccountId, _hao_id: u32) -> u64 {
            0
        }
        #[cfg(feature = "runtime-benchmarks")]
        fn seed_voter_for_benchmark(_hao_id: u32, _voter: &AccountId, _weight: u32) {}
    }

    /// Weight functions needed for `pallet_hao_referenda`.
    pub trait WeightInfo {
        fn create_referendum() -> Weight;
        fn set_track_config() -> Weight;
        fn cast_public_vote() -> Weight;
        fn cast_public_vote_for() -> Weight;
        fn cast_secret_ballot() -> Weight;
        fn close_referendum() -> Weight;
        fn certify_referendum() -> Weight;
        fn anchor_delegate_instruction() -> Weight;
        fn commit_delegate_ballot() -> Weight;
    }

    pub struct SubstrateWeight<T>(core::marker::PhantomData<T>);
    impl<T: frame_system::Config> WeightInfo for SubstrateWeight<T> {
        fn create_referendum() -> Weight {
            Weight::from_parts(40_000_000, 4_096)
                .saturating_add(T::DbWeight::get().reads_writes(3, 2))
        }
        fn set_track_config() -> Weight {
            Weight::from_parts(30_000_000, 4_096)
                .saturating_add(T::DbWeight::get().reads_writes(1, 1))
        }
        fn cast_public_vote() -> Weight {
            // Accounts for reading CredentialsByHolder (up to 128 items) + parcel standing lookups
            Weight::from_parts(80_000_000, 32_768)
                .saturating_add(T::DbWeight::get().reads_writes(8, 2))
        }
        fn cast_public_vote_for() -> Weight {
            Weight::from_parts(85_000_000, 32_768)
                .saturating_add(T::DbWeight::get().reads_writes(9, 2))
        }
        fn cast_secret_ballot() -> Weight {
            Weight::from_parts(45_000_000, 8_192)
                .saturating_add(T::DbWeight::get().reads_writes(6, 3))
        }
        fn close_referendum() -> Weight {
            Weight::from_parts(30_000_000, 4_096)
                .saturating_add(T::DbWeight::get().reads_writes(2, 1))
        }
        fn certify_referendum() -> Weight {
            Weight::from_parts(40_000_000, 4_096)
                .saturating_add(T::DbWeight::get().reads_writes(3, 1))
        }
        fn anchor_delegate_instruction() -> Weight {
            Weight::from_parts(35_000_000, 4_096)
                .saturating_add(T::DbWeight::get().reads_writes(3, 1))
        }
        fn commit_delegate_ballot() -> Weight {
            Weight::from_parts(40_000_000, 4_096)
                .saturating_add(T::DbWeight::get().reads_writes(4, 1))
        }
    }

    #[derive(Clone, Encode, Decode, DecodeWithMemTracking, Eq, PartialEq, Debug, TypeInfo, MaxEncodedLen)]
    pub enum PrivacyMode {
        Pseudonymous,
        PublicSigned,
        SecretBallot,
        EncryptedHash,
    }

    #[derive(Clone, Encode, Decode, DecodeWithMemTracking, Eq, PartialEq, Debug, TypeInfo, MaxEncodedLen)]
    pub enum ReferendumStatus {
        Draft,
        Submitted,
        VotingOpen,
        VotingClosed,
        Passing,
        Failing,
        Certified,
        Rejected,
    }

    #[derive(Clone, Encode, Decode, DecodeWithMemTracking, Eq, PartialEq, Debug, TypeInfo, MaxEncodedLen)]
    pub struct TrackConfig {
        pub track_id: u8,
        pub name: BoundedVec<u8, ConstU32<64>>,
        pub min_quorum_ppm: u32,       // Parts-per-million (0..=1,000,000)
        pub min_approval_ppm: u32,     // Parts-per-million (0..=1,000,000)
        pub voting_period_blocks: u32,
        pub privacy_mode: PrivacyMode,
    }

    #[derive(Clone, Encode, Decode, DecodeWithMemTracking, Eq, PartialEq, Debug, TypeInfo, MaxEncodedLen)]
    pub struct ReferendumInfo<AccountId> {
        pub referendum_id: u32,
        pub hao_id: u32,
        pub track_id: u8,
        pub title: BoundedVec<u8, ConstU32<128>>,
        pub preimage_hash: [u8; 32],
        pub status: ReferendumStatus,
        pub submitter: AccountId,
        pub created_at: u64,
        pub voting_ends_at: u64,
        pub ayes_tally: u64,
        pub nays_tally: u64,
        pub abstain_tally: u64,
    }

    #[derive(Clone, Encode, Decode, DecodeWithMemTracking, Eq, PartialEq, Debug, TypeInfo, MaxEncodedLen)]
    pub struct InstructionRecord {
        pub manifest_hash: [u8; 32],
        pub turnout_count: u32,
        pub total_eligible: u32,
        pub anchored_at: u64,
    }

    #[derive(Clone, Encode, Decode, DecodeWithMemTracking, Eq, PartialEq, Debug, TypeInfo, MaxEncodedLen)]
    pub struct DelegateBallotRecord<AccountId> {
        pub representative: AccountId,
        pub delegate_ballot_hash: [u8; 32],
        pub voting_weight: u64,
        pub is_compliant: bool,
        pub cast_at_block: u64,
    }

    #[pallet::pallet]
    #[pallet::storage_version(STORAGE_VERSION)]
    pub struct Pallet<T>(_);

    #[pallet::config]
    pub trait Config: frame_system::Config {
        /// Overarching event type.
        #[allow(deprecated)]
        type RuntimeEvent: From<Event<Self>> + IsType<<Self as frame_system::Config>::RuntimeEvent>;

        /// Verifies HOA existence, `sys_hao_admin` authority, and `total_parcels`.
        type AdminChecker: HaoAdminChecker<Self::AccountId>;

        /// Derives on-chain voter eligibility and weight from `hao-credentials` + `Parcels`.
        type VoterWeightProvider: VoterWeightProvider<Self::AccountId>;

        /// Weight information for extrinsics in this pallet.
        type WeightInfo: WeightInfo;
    }

    /// Incremental ID counter for new referenda.
    #[pallet::storage]
    #[pallet::getter(fn next_referendum_id)]
    pub type NextReferendumId<T: Config> = StorageValue<_, u32, ValueQuery>;

    /// Storage map from referendum_id to ReferendumInfo.
    #[pallet::storage]
    #[pallet::getter(fn referenda)]
    pub type Referenda<T: Config> = StorageMap<
        _,
        Blake2_128Concat,
        u32,
        ReferendumInfo<T::AccountId>,
        OptionQuery,
    >;

    /// Track configurations: (hao_id, track_id) -> TrackConfig.
    #[pallet::storage]
    #[pallet::getter(fn track_configs)]
    pub type TrackConfigs<T: Config> = StorageDoubleMap<
        _,
        Blake2_128Concat,
        u32,
        Blake2_128Concat,
        u8,
        TrackConfig,
        OptionQuery,
    >;

    /// Nullifiers map to prevent double-voting in secret ballots.
    #[pallet::storage]
    #[pallet::getter(fn nullifiers)]
    pub type Nullifiers<T: Config> = StorageMap<
        _,
        Blake2_128Concat,
        [u8; 32],
        bool,
        ValueQuery,
    >;

    /// Ballot commitments store: commitment_hash -> (referendum_id, block_number).
    #[pallet::storage]
    #[pallet::getter(fn ballot_commitments)]
    pub type BallotCommitments<T: Config> = StorageMap<
        _,
        Blake2_128Concat,
        [u8; 32],
        (u32, u64),
        OptionQuery,
    >;

    /// Count of secret ballot commitments recorded per referendum (enforces `<= total_parcels` cap in O(1)).
    #[pallet::storage]
    #[pallet::getter(fn secret_ballot_count)]
    pub type SecretBallotCount<T: Config> = StorageMap<
        _,
        Blake2_128Concat,
        u32,
        u32,
        ValueQuery,
    >;

    /// Record of public voters to prevent duplicate votes: (referendum_id, AccountId) -> vote (aye=true, nay=false).
    #[pallet::storage]
    #[pallet::getter(fn votes_by_referendum)]
    pub type VotesByReferendum<T: Config> = StorageDoubleMap<
        _,
        Blake2_128Concat,
        u32,
        Blake2_128Concat,
        T::AccountId,
        bool,
        OptionQuery,
    >;

    /// Master-Sub Delegate Voting: Certified Sub-HOA instruction manifests keyed by (master_referendum_id, sub_hao_id).
    #[pallet::storage]
    #[pallet::getter(fn sub_hoa_instruction_registry)]
    pub type SubHoaInstructionRegistry<T: Config> = StorageDoubleMap<
        _,
        Blake2_128Concat,
        u32,
        Blake2_128Concat,
        u32,
        InstructionRecord,
        OptionQuery,
    >;

    /// Master-Sub Delegate Voting: Weighted delegate ballots committed by Sub-HOA representatives.
    #[pallet::storage]
    #[pallet::getter(fn master_delegate_ballots)]
    pub type MasterDelegateBallots<T: Config> = StorageDoubleMap<
        _,
        Blake2_128Concat,
        u32,
        Blake2_128Concat,
        u32,
        DelegateBallotRecord<T::AccountId>,
        OptionQuery,
    >;

    #[pallet::event]
    #[pallet::generate_deposit(pub(super) fn deposit_event)]
    pub enum Event<T: Config> {
        /// A new referendum proposal has been created.
        ReferendumCreated {
            referendum_id: u32,
            hao_id: u32,
            track_id: u8,
            submitter: Option<T::AccountId>,
            title: BoundedVec<u8, ConstU32<128>>,
            voting_ends_at: u64,
        },
        /// Track configuration has been set or updated.
        TrackConfigUpdated {
            hao_id: u32,
            track_id: u8,
            name: BoundedVec<u8, ConstU32<64>>,
            min_quorum_ppm: u32,
            min_approval_ppm: u32,
            voting_period_blocks: u32,
            privacy_mode: PrivacyMode,
        },
        /// A public vote was cast (directly or via authorized sponsor).
        VoteCast {
            referendum_id: u32,
            voter: T::AccountId,
            vote: bool,
            weight: u64,
        },
        /// A secret ballot commitment was recorded on-chain.
        SecretBallotCast {
            referendum_id: u32,
            nullifier: [u8; 32],
            commitment: [u8; 32],
        },
        /// A referendum voting period has closed.
        ReferendumClosed {
            referendum_id: u32,
            status: ReferendumStatus,
        },
        /// A referendum has been officially certified.
        ReferendumCertified {
            referendum_id: u32,
            ayes: u64,
            nays: u64,
            abstain: u64,
            passed: bool,
        },
        /// A certified Sub-HOA homeowner instruction manifest was anchored on-chain (Spec 50).
        DelegateInstructionAnchored {
            master_referendum_id: u32,
            sub_hao_id: u32,
            instruction_manifest_hash: [u8; 32],
            turnout_count: u32,
            total_eligible: u32,
        },
        /// A weighted delegate ballot was committed for a Sub-HOA (Spec 50).
        DelegateBallotCommitted {
            master_referendum_id: u32,
            sub_hao_id: u32,
            representative: Option<T::AccountId>,
            delegate_ballot_hash: [u8; 32],
            voting_weight: u64,
            is_compliant: bool,
        },
    }

    #[pallet::error]
    pub enum Error<T> {
        /// Referendum counter overflowed.
        ReferendumIdOverflow,
        /// Specified referendum does not exist.
        ReferendumNotFound,
        /// Title or track name cannot be empty.
        TitleEmpty,
        /// Voting period has already ended.
        VotingClosed,
        /// Voting period has not ended yet.
        VotingStillActive,
        /// The voter has already cast a vote for this referendum.
        AlreadyVoted,
        /// The secret ballot nullifier has already been spent.
        NullifierAlreadyUsed,
        /// The secret ballot commitment hash has already been recorded.
        CommitmentAlreadyUsed,
        /// Voting weight must be greater than zero.
        InvalidVotingWeight,
        /// Voting duration must be in `1..=MAX_VOTING_PERIOD_BLOCKS`.
        InvalidVotingDuration,
        /// Origin is not authorized for this operation (must be `sys_hao_admin` or `Root`).
        NotAuthorized,
        /// Referendum has already been certified or rejected and is permanently immutable.
        AlreadyCertified,
        /// Sub-HOA instruction manifest has already been anchored for this referendum.
        InstructionAlreadyAnchored,
        /// Sub-HOA instruction manifest must be anchored before committing a delegate ballot.
        InstructionNotAnchored,
        /// Delegate ballot has already been committed for this Sub-HOA and Master referendum.
        DelegateBallotAlreadyCommitted,
        /// Target HOA does not exist in `hao-registry`.
        AssociationNotFound,
        /// Quorum or approval PPM exceeds `1_000_000` (100%).
        InvalidPpmThreshold,
        /// Extrinsic does not match the track's configured `PrivacyMode`.
        InvalidPrivacyMode,
        /// Voter does not hold an active credential/parcel with positive weight for this track.
        NotEligibleToVote,
        /// Arithmetic overflow while accumulating tallies or ballot counts.
        TallyOverflow,
        /// Secret ballot commitments reached the HOA's `total_parcels` cap.
        BallotCapExceeded,
        /// Nullifier, commitment, or manifest hash cannot be all zeros.
        HashEmpty,
        /// Submitted `passed` flag does not match on-chain track quorum/approval thresholds.
        TallyValidationFailed,
        /// Turnout count cannot exceed total eligible parcels (and total eligible must be > 0).
        InvalidTurnout,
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

        /// Shared public voting logic used by both `cast_public_vote` (direct voter signing)
        /// and `cast_public_vote_for` (authorized gasless sponsor).
        fn do_cast_public_vote(
            referendum_id: u32,
            voter: T::AccountId,
            vote: bool,
        ) -> DispatchResult {
            let mut info = Referenda::<T>::get(referendum_id).ok_or(Error::<T>::ReferendumNotFound)?;

            let block_num = frame_system::Pallet::<T>::block_number();
            let now: u64 = block_num.saturated_into::<u64>();

            ensure!(info.status == ReferendumStatus::VotingOpen, Error::<T>::VotingClosed);
            ensure!(now <= info.voting_ends_at, Error::<T>::VotingClosed);

            if let Some(track) = TrackConfigs::<T>::get(info.hao_id, info.track_id) {
                ensure!(
                    matches!(
                        track.privacy_mode,
                        PrivacyMode::PublicSigned | PrivacyMode::Pseudonymous
                    ),
                    Error::<T>::InvalidPrivacyMode
                );
            }

            ensure!(
                !VotesByReferendum::<T>::contains_key(referendum_id, &voter),
                Error::<T>::AlreadyVoted
            );

            // Derive voting eligibility and weight strictly on-chain by track
            let weight: u64 = if info.track_id == BOARD_FIDUCIARY_TRACK_ID {
                T::VoterWeightProvider::board_fiduciary_weight(&voter, info.hao_id)
                    .ok_or(Error::<T>::NotEligibleToVote)?
            } else {
                let member_weight = T::VoterWeightProvider::member_voting_weight(&voter, info.hao_id);
                ensure!(member_weight > 0, Error::<T>::NotEligibleToVote);
                member_weight
            };

            ensure!(weight > 0, Error::<T>::InvalidVotingWeight);

            if vote {
                info.ayes_tally = info.ayes_tally.checked_add(weight).ok_or(Error::<T>::TallyOverflow)?;
            } else {
                info.nays_tally = info.nays_tally.checked_add(weight).ok_or(Error::<T>::TallyOverflow)?;
            }

            VotesByReferendum::<T>::insert(referendum_id, &voter, vote);
            Referenda::<T>::insert(referendum_id, info);

            Self::deposit_event(Event::VoteCast {
                referendum_id,
                voter,
                vote,
                weight,
            });

            Ok(())
        }
    }

    #[pallet::call]
    impl<T: Config> Pallet<T> {
        /// Create a new multi-track referendum proposal.
        /// Strictly gated to `sys_hao_admin` (or `Root`).
        #[pallet::call_index(0)]
        #[pallet::weight(T::WeightInfo::create_referendum())]
        pub fn create_referendum(
            origin: OriginFor<T>,
            hao_id: u32,
            track_id: u8,
            title: BoundedVec<u8, ConstU32<128>>,
            preimage_hash: [u8; 32],
            voting_duration_blocks: Option<u32>,
        ) -> DispatchResult {
            let caller = Self::ensure_hao_admin_or_root(origin, hao_id)?;

            ensure!(!title.is_empty(), Error::<T>::TitleEmpty);

            let duration: u64 = if let Some(d) = voting_duration_blocks {
                ensure!(d > 0 && d <= MAX_VOTING_PERIOD_BLOCKS, Error::<T>::InvalidVotingDuration);
                d as u64
            } else if let Some(track) = TrackConfigs::<T>::get(hao_id, track_id) {
                ensure!(
                    track.voting_period_blocks > 0 && track.voting_period_blocks <= MAX_VOTING_PERIOD_BLOCKS,
                    Error::<T>::InvalidVotingDuration
                );
                track.voting_period_blocks as u64
            } else {
                // Default: 14,400 blocks (~24 hours at 6s/block)
                14_400u64
            };

            let current_id = NextReferendumId::<T>::get();
            let referendum_id = if current_id == 0 { 1 } else { current_id };
            let next_id = referendum_id.checked_add(1).ok_or(Error::<T>::ReferendumIdOverflow)?;
            NextReferendumId::<T>::put(next_id);

            let block_num = frame_system::Pallet::<T>::block_number();
            let created_at: u64 = block_num.saturated_into::<u64>();
            let voting_ends_at = created_at.saturating_add(duration);

            let submitter_record = caller.clone().unwrap_or_else(|| {
                // Deterministic zero AccountId fallback only if invoked by Root
                T::AccountId::decode(&mut &[0u8; 32][..])
                    .expect("32 zero bytes decode as AccountId in Substrate runtimes; qed")
            });

            let info = ReferendumInfo {
                referendum_id,
                hao_id,
                track_id,
                title: title.clone(),
                preimage_hash,
                status: ReferendumStatus::VotingOpen,
                submitter: submitter_record,
                created_at,
                voting_ends_at,
                ayes_tally: 0,
                nays_tally: 0,
                abstain_tally: 0,
            };

            Referenda::<T>::insert(referendum_id, info);

            Self::deposit_event(Event::ReferendumCreated {
                referendum_id,
                hao_id,
                track_id,
                submitter: caller,
                title,
                voting_ends_at,
            });

            Ok(())
        }

        /// Set or update track governance rules (quorum, approval thresholds, duration, privacy mode).
        /// Strictly gated to `sys_hao_admin` (or `Root`).
        #[pallet::call_index(1)]
        #[pallet::weight(T::WeightInfo::set_track_config())]
        pub fn set_track_config(
            origin: OriginFor<T>,
            hao_id: u32,
            track_id: u8,
            name: BoundedVec<u8, ConstU32<64>>,
            min_quorum_ppm: u32,
            min_approval_ppm: u32,
            voting_period_blocks: u32,
            privacy_mode: PrivacyMode,
        ) -> DispatchResult {
            let _caller = Self::ensure_hao_admin_or_root(origin, hao_id)?;

            ensure!(!name.is_empty(), Error::<T>::TitleEmpty);
            ensure!(min_quorum_ppm <= MAX_PPM && min_approval_ppm <= MAX_PPM, Error::<T>::InvalidPpmThreshold);
            ensure!(
                voting_period_blocks > 0 && voting_period_blocks <= MAX_VOTING_PERIOD_BLOCKS,
                Error::<T>::InvalidVotingDuration
            );

            let config = TrackConfig {
                track_id,
                name: name.clone(),
                min_quorum_ppm,
                min_approval_ppm,
                voting_period_blocks,
                privacy_mode: privacy_mode.clone(),
            };

            TrackConfigs::<T>::insert(hao_id, track_id, config);

            Self::deposit_event(Event::TrackConfigUpdated {
                hao_id,
                track_id,
                name,
                min_quorum_ppm,
                min_approval_ppm,
                voting_period_blocks,
                privacy_mode,
            });

            Ok(())
        }

        /// Cast a standard public signed vote directly from the voter's own account.
        /// Weight is derived strictly on-chain from `HaoCredentials` and `PropertyParcel` standing.
        #[pallet::call_index(2)]
        #[pallet::weight(T::WeightInfo::cast_public_vote())]
        pub fn cast_public_vote(
            origin: OriginFor<T>,
            referendum_id: u32,
            vote: bool,
        ) -> DispatchResult {
            let who = ensure_signed(origin)?;
            Self::do_cast_public_vote(referendum_id, who, vote)
        }

        /// Cast a secret ballot with a unique nullifier and commitment.
        /// Strictly gated to `sys_hao_admin` (or `Root`, allowlisted in `ProxyType::HaoRelayer`)
        /// until Phase 3 on-chain ZK proof verification is integrated.
        #[pallet::call_index(3)]
        #[pallet::weight(T::WeightInfo::cast_secret_ballot())]
        pub fn cast_secret_ballot(
            origin: OriginFor<T>,
            referendum_id: u32,
            nullifier: [u8; 32],
            commitment: [u8; 32],
        ) -> DispatchResult {
            let info = Referenda::<T>::get(referendum_id).ok_or(Error::<T>::ReferendumNotFound)?;
            let _caller = Self::ensure_hao_admin_or_root(origin, info.hao_id)?;

            ensure!(nullifier != [0u8; 32] && commitment != [0u8; 32], Error::<T>::HashEmpty);

            let block_num = frame_system::Pallet::<T>::block_number();
            let now: u64 = block_num.saturated_into::<u64>();

            ensure!(info.status == ReferendumStatus::VotingOpen, Error::<T>::VotingClosed);
            ensure!(now <= info.voting_ends_at, Error::<T>::VotingClosed);

            if let Some(track) = TrackConfigs::<T>::get(info.hao_id, info.track_id) {
                ensure!(
                    matches!(
                        track.privacy_mode,
                        PrivacyMode::SecretBallot | PrivacyMode::EncryptedHash
                    ),
                    Error::<T>::InvalidPrivacyMode
                );
            }

            ensure!(!Nullifiers::<T>::contains_key(nullifier), Error::<T>::NullifierAlreadyUsed);
            ensure!(!BallotCommitments::<T>::contains_key(commitment), Error::<T>::CommitmentAlreadyUsed);

            let total_parcels = T::AdminChecker::total_parcels(info.hao_id)
                .ok_or(Error::<T>::AssociationNotFound)?;
            let current_count = SecretBallotCount::<T>::get(referendum_id);
            ensure!(current_count < total_parcels, Error::<T>::BallotCapExceeded);
            let next_count = current_count.checked_add(1).ok_or(Error::<T>::TallyOverflow)?;

            SecretBallotCount::<T>::insert(referendum_id, next_count);
            Nullifiers::<T>::insert(nullifier, true);
            BallotCommitments::<T>::insert(commitment, (referendum_id, now));

            Self::deposit_event(Event::SecretBallotCast {
                referendum_id,
                nullifier,
                commitment,
            });

            Ok(())
        }

        /// Close voting on an expired referendum.
        /// Strictly gated to `sys_hao_admin` (or `Root`).
        #[pallet::call_index(4)]
        #[pallet::weight(T::WeightInfo::close_referendum())]
        pub fn close_referendum(
            origin: OriginFor<T>,
            referendum_id: u32,
        ) -> DispatchResult {
            let mut info = Referenda::<T>::get(referendum_id).ok_or(Error::<T>::ReferendumNotFound)?;
            let _caller = Self::ensure_hao_admin_or_root(origin, info.hao_id)?;

            ensure!(
                info.status != ReferendumStatus::Certified && info.status != ReferendumStatus::Rejected,
                Error::<T>::AlreadyCertified
            );

            let block_num = frame_system::Pallet::<T>::block_number();
            let now: u64 = block_num.saturated_into::<u64>();

            ensure!(now > info.voting_ends_at, Error::<T>::VotingStillActive);

            info.status = ReferendumStatus::VotingClosed;
            Referenda::<T>::insert(referendum_id, info.clone());

            Self::deposit_event(Event::ReferendumClosed {
                referendum_id,
                status: info.status,
            });

            Ok(())
        }

        /// Certify the final result of a closed/expired referendum.
        /// Strictly gated to `sys_hao_admin` (or `Root`), enforces voting-period completion,
        /// permanent finality lock, and deterministic on-chain quorum/approval math.
        #[pallet::call_index(5)]
        #[pallet::weight(T::WeightInfo::certify_referendum())]
        pub fn certify_referendum(
            origin: OriginFor<T>,
            referendum_id: u32,
            ayes: u64,
            nays: u64,
            abstain: u64,
            passed: bool,
        ) -> DispatchResult {
            let mut info = Referenda::<T>::get(referendum_id).ok_or(Error::<T>::ReferendumNotFound)?;
            let _caller = Self::ensure_hao_admin_or_root(origin, info.hao_id)?;

            ensure!(
                info.status != ReferendumStatus::Certified && info.status != ReferendumStatus::Rejected,
                Error::<T>::AlreadyCertified
            );

            let block_num = frame_system::Pallet::<T>::block_number();
            let now: u64 = block_num.saturated_into::<u64>();
            ensure!(
                info.status == ReferendumStatus::VotingClosed || now > info.voting_ends_at,
                Error::<T>::VotingStillActive
            );

            // Validate tally arithmetic and track thresholds on-chain
            let total_cast = ayes
                .checked_add(nays)
                .and_then(|v| v.checked_add(abstain))
                .ok_or(Error::<T>::TallyOverflow)?;

            if let Some(track) = TrackConfigs::<T>::get(info.hao_id, info.track_id) {
                let quorum_met = if info.track_id == BOARD_FIDUCIARY_TRACK_ID || track.min_quorum_ppm == 0 {
                    total_cast > 0
                } else {
                    let total_parcels = T::AdminChecker::total_parcels(info.hao_id).unwrap_or(0) as u128;
                    if total_parcels == 0 {
                        false
                    } else {
                        (total_cast as u128)
                            .saturating_mul(MAX_PPM as u128)
                            >= total_parcels.saturating_mul(track.min_quorum_ppm as u128)
                    }
                };

                let decisive_votes = ayes.checked_add(nays).ok_or(Error::<T>::TallyOverflow)?;
                let approval_met = if decisive_votes == 0 {
                    false
                } else {
                    (ayes as u128).saturating_mul(MAX_PPM as u128)
                        >= (decisive_votes as u128).saturating_mul(track.min_approval_ppm as u128)
                };

                let computed_passed = quorum_met && approval_met;
                ensure!(passed == computed_passed, Error::<T>::TallyValidationFailed);
            }

            info.ayes_tally = ayes;
            info.nays_tally = nays;
            info.abstain_tally = abstain;
            info.status = if passed {
                ReferendumStatus::Certified
            } else {
                ReferendumStatus::Rejected
            };

            Referenda::<T>::insert(referendum_id, info);

            Self::deposit_event(Event::ReferendumCertified {
                referendum_id,
                ayes,
                nays,
                abstain,
                passed,
            });

            Ok(())
        }

        /// Gasless sponsored public vote cast on behalf of `voter` by `sys_hao_admin` (or `Root`).
        /// Keyed under `(referendum_id, voter)` with weight derived strictly on-chain from `voter`'s credentials.
        #[pallet::call_index(6)]
        #[pallet::weight(T::WeightInfo::cast_public_vote_for())]
        pub fn cast_public_vote_for(
            origin: OriginFor<T>,
            referendum_id: u32,
            voter: T::AccountId,
            vote: bool,
        ) -> DispatchResult {
            let info = Referenda::<T>::get(referendum_id).ok_or(Error::<T>::ReferendumNotFound)?;
            let _caller = Self::ensure_hao_admin_or_root(origin, info.hao_id)?;
            Self::do_cast_public_vote(referendum_id, voter, vote)
        }

        /// Anchors the certified Sub-HOA homeowner instruction manifest on-chain (Spec 50).
        /// Strictly gated to `sub_hao_id`'s `sys_hao_admin` (or `Root`).
        #[pallet::call_index(30)]
        #[pallet::weight(T::WeightInfo::anchor_delegate_instruction())]
        pub fn anchor_delegate_instruction(
            origin: OriginFor<T>,
            master_referendum_id: u32,
            sub_hao_id: u32,
            instruction_manifest_hash: [u8; 32],
            turnout_count: u32,
            total_eligible: u32,
        ) -> DispatchResult {
            let info = Referenda::<T>::get(master_referendum_id).ok_or(Error::<T>::ReferendumNotFound)?;
            let _caller = Self::ensure_hao_admin_or_root(origin, sub_hao_id)?;

            ensure!(
                info.status != ReferendumStatus::Certified && info.status != ReferendumStatus::Rejected,
                Error::<T>::AlreadyCertified
            );
            ensure!(instruction_manifest_hash != [0u8; 32], Error::<T>::HashEmpty);
            ensure!(total_eligible > 0 && turnout_count <= total_eligible, Error::<T>::InvalidTurnout);

            ensure!(
                !SubHoaInstructionRegistry::<T>::contains_key(master_referendum_id, sub_hao_id),
                Error::<T>::InstructionAlreadyAnchored
            );

            let block_num = frame_system::Pallet::<T>::block_number();
            let anchored_at: u64 = block_num.saturated_into::<u64>();

            SubHoaInstructionRegistry::<T>::insert(
                master_referendum_id,
                sub_hao_id,
                InstructionRecord {
                    manifest_hash: instruction_manifest_hash,
                    turnout_count,
                    total_eligible,
                    anchored_at,
                },
            );

            Self::deposit_event(Event::DelegateInstructionAnchored {
                master_referendum_id,
                sub_hao_id,
                instruction_manifest_hash,
                turnout_count,
                total_eligible,
            });

            Ok(())
        }

        /// Casts the weighted delegate ballot for a Master referendum on behalf of a Sub-HOA (Spec 50).
        /// Strictly gated to `sub_hao_id`'s `sys_hao_admin` (or `Root`) and requires a prior anchored
        /// instruction manifest.
        #[pallet::call_index(31)]
        #[pallet::weight(T::WeightInfo::commit_delegate_ballot())]
        pub fn commit_delegate_ballot(
            origin: OriginFor<T>,
            master_referendum_id: u32,
            sub_hao_id: u32,
            delegate_ballot_hash: [u8; 32],
            voting_weight: u64,
            is_compliant: bool,
        ) -> DispatchResult {
            let caller = Self::ensure_hao_admin_or_root(origin, sub_hao_id)?;

            ensure!(delegate_ballot_hash != [0u8; 32], Error::<T>::HashEmpty);
            ensure!(voting_weight > 0, Error::<T>::InvalidVotingWeight);

            let info = Referenda::<T>::get(master_referendum_id).ok_or(Error::<T>::ReferendumNotFound)?;
            ensure!(
                info.status != ReferendumStatus::Certified && info.status != ReferendumStatus::Rejected,
                Error::<T>::AlreadyCertified
            );

            ensure!(
                SubHoaInstructionRegistry::<T>::contains_key(master_referendum_id, sub_hao_id),
                Error::<T>::InstructionNotAnchored
            );

            ensure!(
                !MasterDelegateBallots::<T>::contains_key(master_referendum_id, sub_hao_id),
                Error::<T>::DelegateBallotAlreadyCommitted
            );

            let block_num = frame_system::Pallet::<T>::block_number();
            let cast_at_block: u64 = block_num.saturated_into::<u64>();

            let rep_account = caller.clone().unwrap_or_else(|| {
                T::AccountId::decode(&mut &[0u8; 32][..])
                    .expect("32 zero bytes decode as AccountId in Substrate runtimes; qed")
            });

            MasterDelegateBallots::<T>::insert(
                master_referendum_id,
                sub_hao_id,
                DelegateBallotRecord {
                    representative: rep_account,
                    delegate_ballot_hash,
                    voting_weight,
                    is_compliant,
                    cast_at_block,
                },
            );

            Self::deposit_event(Event::DelegateBallotCommitted {
                master_referendum_id,
                sub_hao_id,
                representative: caller,
                delegate_ballot_hash,
                voting_weight,
                is_compliant,
            });

            Ok(())
        }
    }
}
