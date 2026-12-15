#![cfg_attr(not(feature = "std"), no_std)]

//! # HAO Protocol - Property & Soulbound Credentials Pallet (`hao-credentials`)
//! Manages non-transferable member, voter, and board credentials linked to real-world property parcels.

pub use pallet::*;

#[frame_support::pallet]
pub mod pallet {
    use codec::{Decode, DecodeWithMemTracking, Encode, MaxEncodedLen};
    use frame_support::pallet_prelude::*;
    use frame_system::pallet_prelude::*;
    use scale_info::TypeInfo;
    use sp_runtime::traits::SaturatedConversion;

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
        pub parcel_hash: [u8; 32],  // SHA-256(County_Folio_Number + Salt)
        pub voting_weight: u32,     // Default = 1 (1 parcel = 1 vote)
        pub status: ParcelStatus,
        pub updated_at: u64,        // Block number timestamp
    }

    #[derive(Clone, Encode, Decode, DecodeWithMemTracking, Eq, PartialEq, Debug, TypeInfo, MaxEncodedLen)]
    pub enum CredentialRole {
        Member,       // Verified property owner / resident
        Voter,        // Designated voter for parcel
        BoardMember,  // Elected board member
        Officer,      // President, Treasurer, Secretary
        CAM,          // Certified Community Association Manager
        VotingRep,    // Certified Sub-HOA Primary Voting Representative (Spec 50)
        VotingAlt,    // Certified Sub-HOA Alternate Voting Representative (Spec 50)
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
    pub struct Pallet<T>(_);

    #[pallet::config]
    pub trait Config: frame_system::Config {
        /// Overarching event type
        #[allow(deprecated)]
        type RuntimeEvent: From<Event<Self>> + IsType<<Self as frame_system::Config>::RuntimeEvent>;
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
            revoked_by: T::AccountId,
        },
        /// A property parcel has been registered.
        ParcelRegistered {
            hao_id: u32,
            parcel_id: u64,
            registered_by: T::AccountId,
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
        /// Origin is not authorized to issue or revoke credentials.
        UnauthorizedIssuer,
        /// Voting weight must be greater than zero.
        InvalidVotingWeight,
    }

    #[pallet::call]
    impl<T: Config> Pallet<T> {
        /// Issue a soulbound credential to an account.
        #[pallet::call_index(0)]
        #[pallet::weight(Weight::from_parts(10_000, 0))]
        pub fn issue_credential(
            origin: OriginFor<T>,
            hao_id: u32,
            parcel_id: u64,
            holder: T::AccountId,
            role: CredentialRole,
            voting_weight: u32,
            expires_at: Option<u64>,
        ) -> DispatchResult {
            let _who = ensure_signed(origin)?;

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
        #[pallet::call_index(1)]
        #[pallet::weight(Weight::from_parts(10_000, 0))]
        pub fn revoke_credential(
            origin: OriginFor<T>,
            hao_id: u32,
            credential_id: u64,
        ) -> DispatchResult {
            let who = ensure_signed(origin)?;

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
                revoked_by: who,
            });

            Ok(())
        }

        /// Register or update a property parcel on-chain.
        #[pallet::call_index(2)]
        #[pallet::weight(Weight::from_parts(10_000, 0))]
        pub fn register_parcel(
            origin: OriginFor<T>,
            hao_id: u32,
            parcel_id: u64,
            parcel_hash: [u8; 32],
            voting_weight: u32,
        ) -> DispatchResult {
            let who = ensure_signed(origin)?;

            ensure!(voting_weight > 0, Error::<T>::InvalidVotingWeight);

            let block_num = frame_system::Pallet::<T>::block_number();
            let updated_at: u64 = block_num.saturated_into::<u64>();

            let parcel = PropertyParcel {
                parcel_id,
                hao_id,
                parcel_hash,
                voting_weight,
                status: ParcelStatus::Active,
                updated_at,
            };

            Parcels::<T>::insert(hao_id, parcel_id, parcel);

            Self::deposit_event(Event::ParcelRegistered {
                hao_id,
                parcel_id,
                registered_by: who,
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
