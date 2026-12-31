#![cfg_attr(not(feature = "std"), no_std)]

//! # HAO Protocol - Association Registry Pallet (`hao-registry`)
//! Defines on-chain association metadata, jurisdiction tags (e.g. Florida Ch. 720),
//! governing document SHA-256 anchors, authorized HOA registrars, and 2-step
//! `sys_hao_admin` ownership transfer.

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

    /// Weight functions needed for `pallet_hao_registry`.
    pub trait WeightInfo {
        fn register_association() -> Weight;
        fn update_association() -> Weight;
        fn propose_sys_hao_admin() -> Weight;
        fn accept_sys_hao_admin() -> Weight;
        fn force_set_sys_hao_admin() -> Weight;
        fn set_registrar() -> Weight;
    }

    /// Conservative RocksDB-backed default weights (ref_time + proof_size) until
    /// full machine-specific `frame-benchmarking` runs are generated.
    pub struct SubstrateWeight<T>(core::marker::PhantomData<T>);
    impl<T: frame_system::Config> WeightInfo for SubstrateWeight<T> {
        fn register_association() -> Weight {
            Weight::from_parts(35_000_000, 4_096)
                .saturating_add(T::DbWeight::get().reads_writes(2, 2))
        }
        fn update_association() -> Weight {
            Weight::from_parts(30_000_000, 4_096)
                .saturating_add(T::DbWeight::get().reads_writes(1, 1))
        }
        fn propose_sys_hao_admin() -> Weight {
            Weight::from_parts(25_000_000, 3_072)
                .saturating_add(T::DbWeight::get().reads_writes(1, 1))
        }
        fn accept_sys_hao_admin() -> Weight {
            Weight::from_parts(30_000_000, 4_096)
                .saturating_add(T::DbWeight::get().reads_writes(2, 2))
        }
        fn force_set_sys_hao_admin() -> Weight {
            Weight::from_parts(25_000_000, 3_072)
                .saturating_add(T::DbWeight::get().reads_writes(1, 2))
        }
        fn set_registrar() -> Weight {
            Weight::from_parts(20_000_000, 2_048)
                .saturating_add(T::DbWeight::get().reads_writes(0, 1))
        }
    }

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

    #[pallet::pallet]
    #[pallet::storage_version(STORAGE_VERSION)]
    pub struct Pallet<T>(_);

    #[pallet::config]
    pub trait Config: frame_system::Config {
        /// Overarching event type.
        #[allow(deprecated)]
        type RuntimeEvent: From<Event<Self>> + IsType<<Self as frame_system::Config>::RuntimeEvent>;

        /// Weight information for extrinsics in this pallet.
        type WeightInfo: WeightInfo;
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

    /// Authorized Foundation registrars permitted to call `register_association`.
    #[pallet::storage]
    #[pallet::getter(fn registrars)]
    pub type Registrars<T: Config> = StorageMap<
        _,
        Blake2_128Concat,
        T::AccountId,
        bool,
        ValueQuery,
    >;

    /// Pending 2-step `sys_hao_admin` transfers: hao_id -> proposed new admin.
    #[pallet::storage]
    #[pallet::getter(fn pending_admin_transfers)]
    pub type PendingAdminTransfers<T: Config> = StorageMap<
        _,
        Blake2_128Concat,
        u32,
        T::AccountId,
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
        /// An existing HOA/HAO's settings have been updated on-chain.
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
        /// A 2-step `sys_hao_admin` transfer has been proposed.
        AdminTransferProposed {
            hao_id: u32,
            current_admin: T::AccountId,
            proposed_admin: T::AccountId,
        },
        /// A proposed `sys_hao_admin` transfer has been accepted and finalized.
        AdminTransferAccepted {
            hao_id: u32,
            old_admin: T::AccountId,
            new_admin: T::AccountId,
        },
        /// Root forcefully rotated an association's `sys_hao_admin`.
        AdminForceRotated {
            hao_id: u32,
            old_admin: T::AccountId,
            new_admin: T::AccountId,
        },
        /// Root granted or revoked Foundation registrar authorization.
        RegistrarUpdated {
            account: T::AccountId,
            allowed: bool,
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
        /// Origin is not authorized for this operation (must be `sys_hao_admin` or `Root`).
        NotAuthorized,
        /// `sys_hao_admin` must be explicitly specified when registering via Root.
        AdminRequired,
        /// No pending `sys_hao_admin` transfer exists for this association.
        NoPendingAdminTransfer,
    }

    #[pallet::call]
    impl<T: Config> Pallet<T> {
        /// Register a new HOA association into the registry.
        /// Guarded strictly to `Root` or an authorized Foundation registrar in `Registrars`.
        #[pallet::call_index(0)]
        #[pallet::weight(T::WeightInfo::register_association())]
        pub fn register_association(
            origin: OriginFor<T>,
            name: BoundedVec<u8, ConstU32<64>>,
            jurisdiction: JurisdictionTag,
            bylaws_hash: [u8; 32],
            ccr_hash: [u8; 32],
            total_parcels: u32,
            sys_hao_admin: Option<T::AccountId>,
        ) -> DispatchResult {
            let (creator, admin) = match ensure_signed_or_root(origin)? {
                None => {
                    let explicit_admin = sys_hao_admin.ok_or(Error::<T>::AdminRequired)?;
                    (explicit_admin.clone(), explicit_admin)
                }
                Some(who) => {
                    ensure!(Registrars::<T>::get(&who), Error::<T>::NotAuthorized);
                    let resolved_admin = sys_hao_admin.unwrap_or_else(|| who.clone());
                    (who, resolved_admin)
                }
            };

            ensure!(!name.is_empty(), Error::<T>::NameEmpty);
            ensure!(total_parcels > 0, Error::<T>::InvalidTotalParcels);

            let current_id = NextHaoId::<T>::get();
            let hao_id = if current_id == 0 { 1 } else { current_id };
            let next_id = hao_id.checked_add(1).ok_or(Error::<T>::HaoIdOverflow)?;
            NextHaoId::<T>::put(next_id);

            let block_num = frame_system::Pallet::<T>::block_number();
            let created_at: u64 = block_num.saturated_into::<u64>();

            let info = AssociationInfo {
                hao_id,
                name: name.clone(),
                jurisdiction: jurisdiction.clone(),
                bylaws_hash,
                ccr_hash,
                total_parcels,
                created_at,
                creator: creator.clone(),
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
                creator,
                sys_hao_admin: admin,
            });

            Ok(())
        }

        /// Update an existing HOA association's settings (name, jurisdiction, hashes, parcels).
        /// Strictly guarded to `info.sys_hao_admin` or `Root` (`creator` backdoor removed).
        /// Admin rotation is intentionally excluded here and handled via `propose_sys_hao_admin` /
        /// `accept_sys_hao_admin` so delegated `ProxyType::HaoRelayer` proxies cannot hijack ownership.
        #[pallet::call_index(1)]
        #[pallet::weight(T::WeightInfo::update_association())]
        pub fn update_association(
            origin: OriginFor<T>,
            hao_id: u32,
            name: Option<BoundedVec<u8, ConstU32<64>>>,
            jurisdiction: Option<JurisdictionTag>,
            bylaws_hash: Option<[u8; 32]>,
            ccr_hash: Option<[u8; 32]>,
            total_parcels: Option<u32>,
        ) -> DispatchResult {
            let mut info = Associations::<T>::get(hao_id).ok_or(Error::<T>::AssociationNotFound)?;

            let updated_by = match ensure_signed_or_root(origin)? {
                None => info.sys_hao_admin.clone(),
                Some(who) => {
                    ensure!(who == info.sys_hao_admin, Error::<T>::NotAuthorized);
                    who
                }
            };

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

            Associations::<T>::insert(hao_id, info.clone());

            Self::deposit_event(Event::AssociationUpdated {
                hao_id,
                name: info.name,
                jurisdiction: info.jurisdiction,
                bylaws_hash: info.bylaws_hash,
                ccr_hash: info.ccr_hash,
                total_parcels: info.total_parcels,
                updated_by,
                sys_hao_admin: info.sys_hao_admin,
            });

            Ok(())
        }

        /// Step 1 of 2-step `sys_hao_admin` transfer: current `sys_hao_admin` (or `Root`) proposes a new admin.
        /// Explicitly excluded from `ProxyType::HaoRelayer`.
        #[pallet::call_index(2)]
        #[pallet::weight(T::WeightInfo::propose_sys_hao_admin())]
        pub fn propose_sys_hao_admin(
            origin: OriginFor<T>,
            hao_id: u32,
            new_admin: T::AccountId,
        ) -> DispatchResult {
            let info = Associations::<T>::get(hao_id).ok_or(Error::<T>::AssociationNotFound)?;

            match ensure_signed_or_root(origin)? {
                None => {}
                Some(who) => {
                    ensure!(who == info.sys_hao_admin, Error::<T>::NotAuthorized);
                }
            }

            PendingAdminTransfers::<T>::insert(hao_id, new_admin.clone());

            Self::deposit_event(Event::AdminTransferProposed {
                hao_id,
                current_admin: info.sys_hao_admin,
                proposed_admin: new_admin,
            });

            Ok(())
        }

        /// Step 2 of 2-step `sys_hao_admin` transfer: proposed admin signs to accept ownership.
        /// Prevents accidental bricking from a mistyped SS58 address.
        #[pallet::call_index(3)]
        #[pallet::weight(T::WeightInfo::accept_sys_hao_admin())]
        pub fn accept_sys_hao_admin(
            origin: OriginFor<T>,
            hao_id: u32,
        ) -> DispatchResult {
            let who = ensure_signed(origin)?;

            let pending = PendingAdminTransfers::<T>::get(hao_id)
                .ok_or(Error::<T>::NoPendingAdminTransfer)?;
            ensure!(who == pending, Error::<T>::NotAuthorized);

            let mut info = Associations::<T>::get(hao_id).ok_or(Error::<T>::AssociationNotFound)?;
            let old_admin = info.sys_hao_admin.clone();
            info.sys_hao_admin = who.clone();

            Associations::<T>::insert(hao_id, info);
            PendingAdminTransfers::<T>::remove(hao_id);

            Self::deposit_event(Event::AdminTransferAccepted {
                hao_id,
                old_admin,
                new_admin: who,
            });

            Ok(())
        }

        /// Root-only emergency admin rotation (for key recovery or migration cutover).
        #[pallet::call_index(4)]
        #[pallet::weight(T::WeightInfo::force_set_sys_hao_admin())]
        pub fn force_set_sys_hao_admin(
            origin: OriginFor<T>,
            hao_id: u32,
            new_admin: T::AccountId,
        ) -> DispatchResult {
            ensure_root(origin)?;

            let mut info = Associations::<T>::get(hao_id).ok_or(Error::<T>::AssociationNotFound)?;
            let old_admin = info.sys_hao_admin.clone();
            info.sys_hao_admin = new_admin.clone();

            Associations::<T>::insert(hao_id, info);
            PendingAdminTransfers::<T>::remove(hao_id);

            Self::deposit_event(Event::AdminForceRotated {
                hao_id,
                old_admin,
                new_admin,
            });

            Ok(())
        }

        /// Root-only management of authorized Foundation registrars.
        #[pallet::call_index(5)]
        #[pallet::weight(T::WeightInfo::set_registrar())]
        pub fn set_registrar(
            origin: OriginFor<T>,
            account: T::AccountId,
            allowed: bool,
        ) -> DispatchResult {
            ensure_root(origin)?;

            if allowed {
                Registrars::<T>::insert(&account, true);
            } else {
                Registrars::<T>::remove(&account);
            }

            Self::deposit_event(Event::RegistrarUpdated { account, allowed });
            Ok(())
        }
    }
}
