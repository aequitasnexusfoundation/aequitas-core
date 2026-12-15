#![cfg_attr(not(feature = "std"), no_std)]

//! # HAO Protocol - Multi-Track Referenda & Governance State Machine Pallet (`hao-referenda`)
//! Manages proposal lifecycles, governance track configurations, secret ballot commitments,
//! and voting period deadlines on-chain.

pub use pallet::*;

#[frame_support::pallet]
pub mod pallet {
    use codec::{Decode, DecodeWithMemTracking, Encode, MaxEncodedLen};
    use frame_support::pallet_prelude::*;
    use frame_system::pallet_prelude::*;
    use scale_info::TypeInfo;
    use sp_runtime::traits::SaturatedConversion;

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
        pub min_quorum_ppm: u32,       // Parts-per-million (e.g. 100,000 = 10%)
        pub min_approval_ppm: u32,     // Parts-per-million (e.g. 500,000 = 50%)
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

    /// Loose-coupling trait for verifying on-chain governance authority (BoardMember / Officer / CAM / VotingRep).
    pub trait GovernanceRoleChecker<AccountId> {
        fn is_authorized_certifier(account: &AccountId, hao_id: u32) -> bool;
        fn is_manager_or_sub_secretary(account: &AccountId, sub_hao_id: u32) -> bool;
        fn is_certified_voting_rep(account: &AccountId, sub_hao_id: u32) -> bool;
    }

    impl<AccountId> GovernanceRoleChecker<AccountId> for () {
        fn is_authorized_certifier(_account: &AccountId, _hao_id: u32) -> bool {
            false
        }
        fn is_manager_or_sub_secretary(_account: &AccountId, _sub_hao_id: u32) -> bool {
            false
        }
        fn is_certified_voting_rep(_account: &AccountId, _sub_hao_id: u32) -> bool {
            false
        }
    }

    #[pallet::pallet]
    pub struct Pallet<T>(_);

    #[pallet::config]
    pub trait Config: frame_system::Config {
        /// Overarching event type
        #[allow(deprecated)]
        type RuntimeEvent: From<Event<Self>> + IsType<<Self as frame_system::Config>::RuntimeEvent>;

        /// Checks whether an account holds an active fiduciary credential (BoardMember / Officer / CAM) for an HOA.
        type RoleChecker: GovernanceRoleChecker<Self::AccountId>;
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
            submitter: T::AccountId,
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
        /// A public vote was cast.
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
        /// A weighted delegate ballot was committed by a Sub-HOA voting representative (Spec 50).
        DelegateBallotCommitted {
            master_referendum_id: u32,
            sub_hao_id: u32,
            representative: T::AccountId,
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
        /// Title cannot be empty.
        TitleEmpty,
        /// Voting period has already ended.
        VotingClosed,
        /// Voting period has not ended yet.
        VotingStillActive,
        /// The voter has already cast a vote for this referendum.
        AlreadyVoted,
        /// The secret ballot nullifier has already been spent.
        NullifierAlreadyUsed,
        /// Voting weight must be greater than zero.
        InvalidVotingWeight,
        /// Voting duration must be greater than zero.
        InvalidVotingDuration,
        /// Origin is not authorized for this operation.
        NotAuthorized,
        /// Referendum has already been certified or rejected and is permanently immutable.
        AlreadyCertified,
        /// Sub-HOA instruction manifest has already been anchored for this referendum.
        InstructionAlreadyAnchored,
        /// Delegate ballot has already been committed for this Sub-HOA and Master referendum.
        DelegateBallotAlreadyCommitted,
    }

    #[pallet::call]
    impl<T: Config> Pallet<T> {
        /// Create a new multi-track referendum proposal.
        #[pallet::call_index(0)]
        #[pallet::weight(Weight::from_parts(10_000, 0))]
        pub fn create_referendum(
            origin: OriginFor<T>,
            hao_id: u32,
            track_id: u8,
            title: BoundedVec<u8, ConstU32<128>>,
            preimage_hash: [u8; 32],
            voting_duration_blocks: Option<u32>,
        ) -> DispatchResult {
            let who = ensure_signed(origin)?;

            ensure!(!title.is_empty(), Error::<T>::TitleEmpty);

            let duration = if let Some(d) = voting_duration_blocks {
                ensure!(d > 0, Error::<T>::InvalidVotingDuration);
                d as u64
            } else if let Some(track) = TrackConfigs::<T>::get(hao_id, track_id) {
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

            let info = ReferendumInfo {
                referendum_id,
                hao_id,
                track_id,
                title: title.clone(),
                preimage_hash,
                status: ReferendumStatus::VotingOpen,
                submitter: who.clone(),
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
                submitter: who,
                title,
                voting_ends_at,
            });

            Ok(())
        }

        /// Set or update track governance rules (quorum, approval thresholds, duration).
        #[pallet::call_index(1)]
        #[pallet::weight(Weight::from_parts(10_000, 0))]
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
            let _who = ensure_signed(origin)?;

            ensure!(voting_period_blocks > 0, Error::<T>::InvalidVotingDuration);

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

        /// Cast a standard public signed vote (aye or nay).
        #[pallet::call_index(2)]
        #[pallet::weight(Weight::from_parts(10_000, 0))]
        pub fn cast_public_vote(
            origin: OriginFor<T>,
            referendum_id: u32,
            vote: bool,
            weight: u64,
        ) -> DispatchResult {
            let who = ensure_signed(origin)?;

            ensure!(weight > 0, Error::<T>::InvalidVotingWeight);

            let mut info = Referenda::<T>::get(referendum_id).ok_or(Error::<T>::ReferendumNotFound)?;

            let block_num = frame_system::Pallet::<T>::block_number();
            let now: u64 = block_num.saturated_into::<u64>();

            ensure!(info.status == ReferendumStatus::VotingOpen, Error::<T>::VotingClosed);
            ensure!(now <= info.voting_ends_at, Error::<T>::VotingClosed);

            ensure!(
                !VotesByReferendum::<T>::contains_key(referendum_id, &who),
                Error::<T>::AlreadyVoted
            );

            VotesByReferendum::<T>::insert(referendum_id, &who, vote);

            if vote {
                info.ayes_tally = info.ayes_tally.saturating_add(weight);
            } else {
                info.nays_tally = info.nays_tally.saturating_add(weight);
            }

            Referenda::<T>::insert(referendum_id, info);

            Self::deposit_event(Event::VoteCast {
                referendum_id,
                voter: who,
                vote,
                weight,
            });

            Ok(())
        }

        /// Cast a ZK/encrypted secret ballot with a unique nullifier and commitment.
        #[pallet::call_index(3)]
        #[pallet::weight(Weight::from_parts(10_000, 0))]
        pub fn cast_secret_ballot(
            origin: OriginFor<T>,
            referendum_id: u32,
            nullifier: [u8; 32],
            commitment: [u8; 32],
        ) -> DispatchResult {
            let _who = ensure_signed(origin)?;

            let info = Referenda::<T>::get(referendum_id).ok_or(Error::<T>::ReferendumNotFound)?;

            let block_num = frame_system::Pallet::<T>::block_number();
            let now: u64 = block_num.saturated_into::<u64>();

            ensure!(info.status == ReferendumStatus::VotingOpen, Error::<T>::VotingClosed);
            ensure!(now <= info.voting_ends_at, Error::<T>::VotingClosed);

            ensure!(!Nullifiers::<T>::contains_key(nullifier), Error::<T>::NullifierAlreadyUsed);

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
        #[pallet::call_index(4)]
        #[pallet::weight(Weight::from_parts(10_000, 0))]
        pub fn close_referendum(
            origin: OriginFor<T>,
            referendum_id: u32,
        ) -> DispatchResult {
            let mut info = Referenda::<T>::get(referendum_id).ok_or(Error::<T>::ReferendumNotFound)?;

            match ensure_signed_or_root(origin)? {
                None => {} // Root is always authorized
                Some(who) => {
                    ensure!(
                        who == info.submitter || T::RoleChecker::is_authorized_certifier(&who, info.hao_id),
                        Error::<T>::NotAuthorized
                    );
                }
            }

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

        /// Certify the final result of a closed referendum.
        /// Guarded by:
        /// 1. Caller authorization (Root, referendum submitter/relayer, or active on-chain BoardMember/Officer/CAM credential for `hao_id`).
        /// 2. Permanent finality lock (cannot re-certify or overwrite once `Certified` or `Rejected`).
        #[pallet::call_index(5)]
        #[pallet::weight(Weight::from_parts(10_000, 0))]
        pub fn certify_referendum(
            origin: OriginFor<T>,
            referendum_id: u32,
            ayes: u64,
            nays: u64,
            abstain: u64,
            passed: bool,
        ) -> DispatchResult {
            let mut info = Referenda::<T>::get(referendum_id).ok_or(Error::<T>::ReferendumNotFound)?;

            match ensure_signed_or_root(origin)? {
                None => {} // Root is always authorized
                Some(who) => {
                    ensure!(
                        who == info.submitter || T::RoleChecker::is_authorized_certifier(&who, info.hao_id),
                        Error::<T>::NotAuthorized
                    );
                }
            }

            ensure!(
                info.status != ReferendumStatus::Certified && info.status != ReferendumStatus::Rejected,
                Error::<T>::AlreadyCertified
            );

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

        /// Anchors the certified Sub-HOA homeowner instruction manifest on-chain (Spec 50).
        #[pallet::call_index(30)]
        #[pallet::weight(Weight::from_parts(10_000, 0))]
        pub fn anchor_delegate_instruction(
            origin: OriginFor<T>,
            master_referendum_id: u32,
            sub_hao_id: u32,
            instruction_manifest_hash: [u8; 32],
            turnout_count: u32,
            total_eligible: u32,
        ) -> DispatchResult {
            let info = Referenda::<T>::get(master_referendum_id).ok_or(Error::<T>::ReferendumNotFound)?;

            match ensure_signed_or_root(origin)? {
                None => {} // Root is always authorized
                Some(sender) => {
                    ensure!(
                        sender == info.submitter
                            || T::RoleChecker::is_manager_or_sub_secretary(&sender, sub_hao_id)
                            || T::RoleChecker::is_authorized_certifier(&sender, info.hao_id),
                        Error::<T>::NotAuthorized
                    );
                }
            }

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
        #[pallet::call_index(31)]
        #[pallet::weight(Weight::from_parts(10_000, 0))]
        pub fn commit_delegate_ballot(
            origin: OriginFor<T>,
            master_referendum_id: u32,
            sub_hao_id: u32,
            delegate_ballot_hash: [u8; 32],
            voting_weight: u64,
            is_compliant: bool,
        ) -> DispatchResult {
            let sender = ensure_signed(origin)?;

            ensure!(voting_weight > 0, Error::<T>::InvalidVotingWeight);

            let info = Referenda::<T>::get(master_referendum_id).ok_or(Error::<T>::ReferendumNotFound)?;
            ensure!(
                info.status != ReferendumStatus::Certified && info.status != ReferendumStatus::Rejected,
                Error::<T>::AlreadyCertified
            );

            ensure!(
                sender == info.submitter
                    || T::RoleChecker::is_certified_voting_rep(&sender, sub_hao_id),
                Error::<T>::NotAuthorized
            );

            ensure!(
                !MasterDelegateBallots::<T>::contains_key(master_referendum_id, sub_hao_id),
                Error::<T>::DelegateBallotAlreadyCommitted
            );

            let block_num = frame_system::Pallet::<T>::block_number();
            let cast_at_block: u64 = block_num.saturated_into::<u64>();

            MasterDelegateBallots::<T>::insert(
                master_referendum_id,
                sub_hao_id,
                DelegateBallotRecord {
                    representative: sender.clone(),
                    delegate_ballot_hash,
                    voting_weight,
                    is_compliant,
                    cast_at_block,
                },
            );

            Self::deposit_event(Event::DelegateBallotCommitted {
                master_referendum_id,
                sub_hao_id,
                representative: sender,
                delegate_ballot_hash,
                voting_weight,
                is_compliant,
            });

            Ok(())
        }
    }
}
