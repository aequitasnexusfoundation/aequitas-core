#![cfg_attr(not(feature = "std"), no_std)]

//! # HAO Protocol - Property & Soulbound Credentials Pallet (`hao-credentials`)
//! Manages non-transferable member, voter, and board credentials linked to real-world property parcels.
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

    /// Weight functions needed for `pallet_hao_credentials`.
    pub trait WeightInfo {
        fn issue_credential() -> Weight;
        fn revoke_credential() -> Weight;
        fn register_parcel() -> Weight;
        fn prune_revoked_credentials() -> Weight;
        fn set_parcel_status() -> Weight;
    }

    pub struct SubstrateWeight<T>(core::marker::PhantomData<T>);
    impl<T: frame_system::Config> WeightInfo for SubstrateWeight<T> {
        fn issue_credential() -> Weight {
            Weight::from_parts(45_000_000, 16_384)
                .saturating_add(T::DbWeight::get().reads_writes(3, 3))
        }
        fn revoke_credential() -> Weight {
            Weight::from_parts(45_000_000, 16_384)
                .saturating_add(T::DbWeight::get().reads_writes(3, 2))
        }
        fn register_parcel() -> Weight {
            Weight::from_parts(30_000_000, 4_096)
                .saturating_add(T::DbWeight::get().reads_writes(2, 1))
        }
        fn prune_revoked_credentials() -> Weight {
            Weight::from_parts(40_000_000, 16_384)
                .saturating_add(T::DbWeight::get().reads_writes(2, 1))
        }
        fn set_parcel_status() -> Weight {
            Weight::from_parts(30_000_000, 4_096)
                .saturating_add(T::DbWeight::get().reads_writes(2, 1))
        }
    }

    #[derive(Clone, Encode, Decode, DecodeWithMemTracking, Eq, PartialEq, Debug, TypeInfo, MaxEncodedLen)]
    pub enum ParcelStatus {
        Active,
        SuspendedDelinquency, // Fla. Stat. § 720.305 (>90 days delinquent)
        SuspendedViolation,
        PendingTransfer,
        Archived,
    }

    #[derive(Clone, Encode, Decode, DecodeWithMemTracking, Eq, PartialEq, Debug, TypeInfo, MaxEncodedLen)]
    pub struct PropertyParcel {
        pub parcel_id: u64,
        pub hao_id: u32,
        pub parcel_hash: [u8; 32], // SHA-256(County_Folio_Number + Salt)
        pub voting_weight: u32,    // Default = 1 (1 parcel = 1 vote)
        pub status: ParcelStatus,
        pub updated_at: u64,       // Block number timestamp
    }

    #[derive(Clone, Encode, Decode, DecodeWithMemTracking, Eq, PartialEq, Debug, TypeInfo, MaxEncodedLen)]
    pub enum CredentialRole {
        Member,      // Verified property owner / resident
        Voter,       // Designated voter for parcel
        BoardMember, // Elected board member
        Officer,     // President, Treasurer, Secretary
        CAM,         // Certified Community Association Manager
        VotingRep,   // Certified Sub-HOA Primary Voting Representative (Spec 50)
        VotingAlt,   // Certified Sub-HOA Alternate Voting Representative (Spec 50)
    }

    #[derive(Clone, Encode, Decode, DecodeWithMemTracking, Eq, PartialEq, Debug, TypeInfo, MaxEncodedLen)]
    pub struct SoulboundCredential<AccountId> {
        pub credential_id: u64,
        pub hao_id: u32,
        pub holder: AccountId,
        pub parcel_id: u64,
        pub role: CredentialRole,
        pub voting_weight: u32,
        pub issued_at: u64,
        pub expires_at: Option<u64>,
        pub is_revoked: bool,
    }

    #[pallet::pallet]
    #[pallet::storage_version(STORAGE_VERSION)]
    pub struct Pallet<T>(_);

    #[pallet::config]
    pub trait Config: frame_system::Config {
        /// Overarching event type.
        #[allow(deprecated)]
        type RuntimeEvent: From<Event<Self>> + IsType<<Self as frame_system::Config>::RuntimeEvent>;

        /// Verifies that `hao_id` exists and caller is `sys_hao_admin`.
        type AdminChecker: HaoAdminChecker<Self::AccountId>;

        /// Weight information for extrinsics in this pallet.
        type WeightInfo: WeightInfo;
    }

    /// Incremental ID counter for new credentials.
    #[pallet::storage]
    #[pallet::getter(fn next_credential_id)]
    pub type NextCredentialId<T: Config> = StorageValue<_, u64, ValueQuery>;

    /// Storage map from credential_id to SoulboundCredential.
    #[pallet::storage]
    #[pallet::getter(fn credentials)]
    pub type Credentials<T: Config> = StorageMap<
        _,
        Blake2_128Concat,
        u64,
        SoulboundCredential<T::AccountId>,
        OptionQuery,
    >;

    /// Storage map index: holder AccountId -> list of SoulboundCredential.
    #[pallet::storage]
    #[pallet::getter(fn credentials_by_holder)]
    pub type CredentialsByHolder<T: Config> = StorageMap<
        _,
        Blake2_128Concat,
        T::AccountId,
        BoundedVec<SoulboundCredential<T::AccountId>, ConstU32<128>>,
        ValueQuery,
    >;

    /// Double map for registered property parcels: (hao_id, parcel_id) -> PropertyParcel.
    #[pallet::storage]
    #[pallet::getter(fn parcels)]
    pub type Parcels<T: Config> = StorageDoubleMap<
        _,
        Blake2_128Concat,
        u32,
        Blake2_128Concat,
        u64,
        PropertyParcel,
        OptionQuery,
    >;

    #[pallet::event]
    #[pallet::generate_deposit(pub(super) fn deposit_event)]
    pub enum Event<T: Config> {
        /// A soulbound credential has been issued to a holder.
        CredentialIssued {
            credential_id: u64,
            hao_id: u32,
            parcel_id: u64,
            holder: T::AccountId,
            role: CredentialRole,
            voting_weight: u32,
            expires_at: Option<u64>,
        },
        /// An existing soulbound credential has been revoked.
        CredentialRevoked {
            credential_id: u64,
            hao_id: u32,
            revoked_by: Option<T::AccountId>,
        },
        /// A property parcel has been registered or updated.
        ParcelRegistered {
            hao_id: u32,
            parcel_id: u64,
            registered_by: Option<T::AccountId>,
        },
        /// A property parcel's standing status has been updated.
        ParcelStatusUpdated {
            hao_id: u32,
            parcel_id: u64,
            status: ParcelStatus,
        },
        /// Revoked credentials for a holder under an HOA were pruned from `CredentialsByHolder`.
        RevokedCredentialsPruned {
            hao_id: u32,
            holder: T::AccountId,
            removed_count: u32,
        },
    }

    #[pallet::error]
    pub enum Error<T> {
        /// The credential ID counter overflowed.
        CredentialIdOverflow,
        /// The credential was not found.
        CredentialNotFound,
        /// The credential has already been revoked.
        CredentialAlreadyRevoked,
        /// Attempted to transfer a non-transferable soulbound credential.
        CredentialIsSoulbound,
        /// The holder has reached the maximum number of credentials allowed.
        HolderCredentialLimitReached,
        /// Origin is not authorized to issue, revoke, or manage credentials/parcels for this HOA.
        UnauthorizedIssuer,
        /// Voting weight must be greater than zero.
        InvalidVotingWeight,
        /// Target HOA does not exist in `hao-registry`.
        AssociationNotFound,
        /// Target parcel was not found.
        ParcelNotFound,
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
                        Error::<T>::UnauthorizedIssuer
                    );
                    Ok(Some(who))
                }
            }
        }
    }

    #[pallet::call]
    impl<T: Config> Pallet<T> {
        /// Issue a soulbound credential to an account.
        /// Strictly gated to `sys_hao_admin` (or `Root`).
        #[pallet::call_index(0)]
        #[pallet::weight(T::WeightInfo::issue_credential())]
        pub fn issue_credential(
            origin: OriginFor<T>,
            hao_id: u32,
            parcel_id: u64,
            holder: T::AccountId,
            role: CredentialRole,
            voting_weight: u32,
            expires_at: Option<u64>,
        ) -> DispatchResult {
            let _caller = Self::ensure_hao_admin_or_root(origin, hao_id)?;

            ensure!(voting_weight > 0, Error::<T>::InvalidVotingWeight);

            let current_id = NextCredentialId::<T>::get();
            let credential_id = if current_id == 0 { 1 } else { current_id };
            let next_id = credential_id.checked_add(1).ok_or(Error::<T>::CredentialIdOverflow)?;
            NextCredentialId::<T>::put(next_id);

            let block_num = frame_system::Pallet::<T>::block_number();
            let issued_at: u64 = block_num.saturated_into::<u64>();

            let credential = SoulboundCredential {
                credential_id,
                hao_id,
                holder: holder.clone(),
                parcel_id,
                role: role.clone(),
                voting_weight,
                issued_at,
                expires_at,
                is_revoked: false,
            };

            Credentials::<T>::insert(credential_id, credential.clone());

            CredentialsByHolder::<T>::try_mutate(&holder, |vec| -> DispatchResult {
                vec.try_push(credential.clone())
                    .map_err(|_| Error::<T>::HolderCredentialLimitReached.into())
            })?;

            Self::deposit_event(Event::CredentialIssued {
                credential_id,
                hao_id,
                parcel_id,
                holder,
                role,
                voting_weight,
                expires_at,
            });

            Ok(())
        }

        /// Revoke an existing soulbound credential.
        /// Strictly gated to `sys_hao_admin` (or `Root`).
        #[pallet::call_index(1)]
        #[pallet::weight(T::WeightInfo::revoke_credential())]
        pub fn revoke_credential(
            origin: OriginFor<T>,
            hao_id: u32,
            credential_id: u64,
        ) -> DispatchResult {
            let caller = Self::ensure_hao_admin_or_root(origin, hao_id)?;

            let mut cred = Credentials::<T>::get(credential_id)
                .ok_or(Error::<T>::CredentialNotFound)?;

            ensure!(cred.hao_id == hao_id, Error::<T>::CredentialNotFound);
            ensure!(!cred.is_revoked, Error::<T>::CredentialAlreadyRevoked);

            cred.is_revoked = true;
            Credentials::<T>::insert(credential_id, cred.clone());

            CredentialsByHolder::<T>::mutate(&cred.holder, |vec| {
                for item in vec.iter_mut() {
                    if item.credential_id == credential_id {
                        item.is_revoked = true;
                    }
                }
            });

            Self::deposit_event(Event::CredentialRevoked {
                credential_id,
                hao_id,
                revoked_by: caller,
            });

            Ok(())
        }

        /// Register or update a property parcel on-chain.
        /// Strictly gated to `sys_hao_admin` (or `Root`).
        /// Preserves existing `ParcelStatus` on updates so suspended parcels cannot be accidentally
        /// reactivated without an explicit `set_parcel_status` call.
        #[pallet::call_index(2)]
        #[pallet::weight(T::WeightInfo::register_parcel())]
        pub fn register_parcel(
            origin: OriginFor<T>,
            hao_id: u32,
            parcel_id: u64,
            parcel_hash: [u8; 32],
            voting_weight: u32,
        ) -> DispatchResult {
            let caller = Self::ensure_hao_admin_or_root(origin, hao_id)?;

            ensure!(voting_weight > 0, Error::<T>::InvalidVotingWeight);

            let block_num = frame_system::Pallet::<T>::block_number();
            let updated_at: u64 = block_num.saturated_into::<u64>();

            let status = Parcels::<T>::get(hao_id, parcel_id)
                .map(|existing| existing.status)
                .unwrap_or(ParcelStatus::Active);

            let parcel = PropertyParcel {
                parcel_id,
                hao_id,
                parcel_hash,
                voting_weight,
                status,
                updated_at,
            };

            Parcels::<T>::insert(hao_id, parcel_id, parcel);

            Self::deposit_event(Event::ParcelRegistered {
                hao_id,
                parcel_id,
                registered_by: caller,
            });

            Ok(())
        }

        /// Prune revoked credentials belonging to `hao_id` from a holder's `CredentialsByHolder` index
        /// to prevent slot exhaustion (128 cap) while preserving historical records in `Credentials`.
        #[pallet::call_index(3)]
        #[pallet::weight(T::WeightInfo::prune_revoked_credentials())]
        pub fn prune_revoked_credentials(
            origin: OriginFor<T>,
            hao_id: u32,
            holder: T::AccountId,
        ) -> DispatchResult {
            let _caller = Self::ensure_hao_admin_or_root(origin, hao_id)?;

            let mut removed_count: u32 = 0;
            CredentialsByHolder::<T>::mutate(&holder, |vec| {
                let before = vec.len();
                vec.retain(|c| !(c.hao_id == hao_id && c.is_revoked));
                removed_count = before.saturating_sub(vec.len()) as u32;
            });

            Self::deposit_event(Event::RevokedCredentialsPruned {
                hao_id,
                holder,
                removed_count,
            });

            Ok(())
        }

        /// Explicitly update a property parcel's standing status (e.g., Fla. Stat. § 720.305 delinquency).
        #[pallet::call_index(4)]
        #[pallet::weight(T::WeightInfo::set_parcel_status())]
        pub fn set_parcel_status(
            origin: OriginFor<T>,
            hao_id: u32,
            parcel_id: u64,
            status: ParcelStatus,
        ) -> DispatchResult {
            let _caller = Self::ensure_hao_admin_or_root(origin, hao_id)?;

            let mut parcel = Parcels::<T>::get(hao_id, parcel_id)
                .ok_or(Error::<T>::ParcelNotFound)?;

            let block_num = frame_system::Pallet::<T>::block_number();
            parcel.status = status.clone();
            parcel.updated_at = block_num.saturated_into::<u64>();

            Parcels::<T>::insert(hao_id, parcel_id, parcel);

            Self::deposit_event(Event::ParcelStatusUpdated {
                hao_id,
                parcel_id,
                status,
            });

            Ok(())
        }
    }

    /// Helper to enforce non-transferability between distinct accounts.
    pub fn ensure_non_transferable<AccountId: PartialEq>(
        from: &AccountId,
        to: &AccountId,
    ) -> Result<(), Error<()>> {
        if from != to {
            return Err(Error::<()>::CredentialIsSoulbound);
        }
        Ok(())
    }
}
