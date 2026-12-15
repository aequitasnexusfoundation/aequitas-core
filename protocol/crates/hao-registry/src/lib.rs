#![cfg_attr(not(feature = "std"), no_std)]

//! # HAO Protocol - Association Registry Pallet (`hao-registry`)
//! Defines on-chain association metadata, jurisdiction tags (e.g. Florida Ch. 720),
//! and governing document SHA-256 anchors.

pub use pallet::*;

#[frame_support::pallet]
pub mod pallet {
    use codec::{Decode, DecodeWithMemTracking, Encode, MaxEncodedLen};
    use frame_support::pallet_prelude::*;
    use frame_system::pallet_prelude::*;
    use scale_info::TypeInfo;
    use sp_runtime::traits::SaturatedConversion;

    #[derive(Clone, Encode, Decode, DecodeWithMemTracking, Eq, PartialEq, Debug, TypeInfo, MaxEncodedLen)]
    pub enum JurisdictionTag {
        FloridaCh720,
        FloridaCh718,
        GenericUS,
        CustomJurisdiction([u8; 16]),
    }

    #[derive(Clone, Encode, Decode, DecodeWithMemTracking, Eq, PartialEq, Debug, TypeInfo, MaxEncodedLen)]
    pub struct AssociationInfo<AccountId> {
        pub hao_id: u32,
        pub name: BoundedVec<u8, ConstU32<64>>,
        pub jurisdiction: JurisdictionTag,
        pub bylaws_hash: [u8; 32],
        pub ccr_hash: [u8; 32],
        pub total_parcels: u32,
        pub created_at: u64,
        pub creator: AccountId,
        pub sys_hao_admin: AccountId,
    }

    /// Default sys-hao-admin multisig account:
    /// SS58: 5F3QVbS78a4aTYLiRAD8N3czjqVoNyV42L19CXyhqUMCh4Ch
    pub const DEFAULT_SYS_HAO_ADMIN: [u8; 32] = [
        0x83, 0xb7, 0x01, 0x34, 0xaf, 0xe8, 0x3e, 0x03,
        0x5d, 0x51, 0xb9, 0xb6, 0x54, 0x3b, 0xae, 0x58,
        0xfc, 0x4a, 0xd7, 0x49, 0x5d, 0xf9, 0x86, 0xb6,
        0x19, 0xe7, 0x1b, 0x25, 0x81, 0xbf, 0x6e, 0xc5,
    ];

    #[pallet::pallet]
    pub struct Pallet<T>(_);

    #[pallet::config]
    pub trait Config: frame_system::Config {
        /// Overarching event type
        #[allow(deprecated)]
        type RuntimeEvent: From<Event<Self>> + IsType<<Self as frame_system::Config>::RuntimeEvent>;
    }

    /// Incremental ID counter for new associations.
    #[pallet::storage]
    #[pallet::getter(fn next_hao_id)]
    pub type NextHaoId<T: Config> = StorageValue<_, u32, ValueQuery>;

    /// Storage map from hao_id to AssociationInfo.
    #[pallet::storage]
    #[pallet::getter(fn associations)]
    pub type Associations<T: Config> = StorageMap<
        _,
        Blake2_128Concat,
        u32,
        AssociationInfo<T::AccountId>,
        OptionQuery,
    >;

    #[pallet::event]
    #[pallet::generate_deposit(pub(super) fn deposit_event)]
    pub enum Event<T: Config> {
        /// A new HOA/HAO has been registered on-chain.
        AssociationRegistered {
            hao_id: u32,
            name: BoundedVec<u8, ConstU32<64>>,
            jurisdiction: JurisdictionTag,
            bylaws_hash: [u8; 32],
            ccr_hash: [u8; 32],
            total_parcels: u32,
            creator: T::AccountId,
            sys_hao_admin: T::AccountId,
        },
        /// An existing HOA/HAO has been updated on-chain.
        AssociationUpdated {
            hao_id: u32,
            name: BoundedVec<u8, ConstU32<64>>,
            jurisdiction: JurisdictionTag,
            bylaws_hash: [u8; 32],
            ccr_hash: [u8; 32],
            total_parcels: u32,
            updated_by: T::AccountId,
            sys_hao_admin: T::AccountId,
        },
    }

    #[pallet::error]
    pub enum Error<T> {
        /// The HAO ID counter overflowed.
        HaoIdOverflow,
        /// Association with specified ID was not found.
        AssociationNotFound,
        /// Association name is empty.
        NameEmpty,
        /// Total parcels must be greater than zero.
        InvalidTotalParcels,
        /// Origin is not authorized to update association (must be sys-hao-admin or creator).
        NotAuthorized,
    }

    #[pallet::call]
    impl<T: Config> Pallet<T> {
        /// Register a new HOA association into the registry.
        #[pallet::call_index(0)]
        #[pallet::weight(Weight::from_parts(10_000, 0))]
        pub fn register_association(
            origin: OriginFor<T>,
            name: BoundedVec<u8, ConstU32<64>>,
            jurisdiction: JurisdictionTag,
            bylaws_hash: [u8; 32],
            ccr_hash: [u8; 32],
            total_parcels: u32,
            sys_hao_admin: Option<T::AccountId>,
        ) -> DispatchResult {
            let who = ensure_signed(origin)?;

            ensure!(!name.is_empty(), Error::<T>::NameEmpty);
            ensure!(total_parcels > 0, Error::<T>::InvalidTotalParcels);

            let current_id = NextHaoId::<T>::get();
            let hao_id = if current_id == 0 { 1 } else { current_id };
            let next_id = hao_id.checked_add(1).ok_or(Error::<T>::HaoIdOverflow)?;
            NextHaoId::<T>::put(next_id);

            let block_num = frame_system::Pallet::<T>::block_number();
            let created_at: u64 = block_num.saturated_into::<u64>();

            let admin = sys_hao_admin.unwrap_or_else(|| {
                T::AccountId::decode(&mut &DEFAULT_SYS_HAO_ADMIN[..]).unwrap_or_else(|_| who.clone())
            });

            let info = AssociationInfo {
                hao_id,
                name: name.clone(),
                jurisdiction: jurisdiction.clone(),
                bylaws_hash,
                ccr_hash,
                total_parcels,
                created_at,
                creator: who.clone(),
                sys_hao_admin: admin.clone(),
            };

            Associations::<T>::insert(hao_id, info);

            Self::deposit_event(Event::AssociationRegistered {
                hao_id,
                name,
                jurisdiction,
                bylaws_hash,
                ccr_hash,
                total_parcels,
                creator: who,
                sys_hao_admin: admin,
            });

            Ok(())
        }

        /// Update an existing HOA association's settings.
        /// hao_id remains immutable. Only the sys_hao_admin or creator may update.
        #[pallet::call_index(1)]
        #[pallet::weight(Weight::from_parts(10_000, 0))]
        pub fn update_association(
            origin: OriginFor<T>,
            hao_id: u32,
            name: Option<BoundedVec<u8, ConstU32<64>>>,
            jurisdiction: Option<JurisdictionTag>,
            bylaws_hash: Option<[u8; 32]>,
            ccr_hash: Option<[u8; 32]>,
            total_parcels: Option<u32>,
            sys_hao_admin: Option<T::AccountId>,
        ) -> DispatchResult {
            let who = ensure_signed(origin)?;

            let mut info = Associations::<T>::get(hao_id).ok_or(Error::<T>::AssociationNotFound)?;

            ensure!(
                who == info.sys_hao_admin || who == info.creator,
                Error::<T>::NotAuthorized
            );

            if let Some(ref new_name) = name {
                ensure!(!new_name.is_empty(), Error::<T>::NameEmpty);
                info.name = new_name.clone();
            }

            if let Some(new_jurisdiction) = jurisdiction {
                info.jurisdiction = new_jurisdiction;
            }

            if let Some(new_bylaws) = bylaws_hash {
                info.bylaws_hash = new_bylaws;
            }

            if let Some(new_ccr) = ccr_hash {
                info.ccr_hash = new_ccr;
            }

            if let Some(new_total_parcels) = total_parcels {
                ensure!(new_total_parcels > 0, Error::<T>::InvalidTotalParcels);
                info.total_parcels = new_total_parcels;
            }

            if let Some(new_admin) = sys_hao_admin {
                info.sys_hao_admin = new_admin;
            }

            Associations::<T>::insert(hao_id, info.clone());

            Self::deposit_event(Event::AssociationUpdated {
                hao_id,
                name: info.name,
                jurisdiction: info.jurisdiction,
                bylaws_hash: info.bylaws_hash,
                ccr_hash: info.ccr_hash,
                total_parcels: info.total_parcels,
                updated_by: who,
                sys_hao_admin: info.sys_hao_admin,
            });

            Ok(())
        }
    }
}
