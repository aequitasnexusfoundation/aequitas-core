//! Benchmarking setup for `pallet-hao-registry`.

use super::*;
use frame_benchmarking::v2::*;
use frame_support::{traits::ConstU32, BoundedVec};
use frame_system::RawOrigin;

fn max_name() -> BoundedVec<u8, ConstU32<64>> {
	let mut v = BoundedVec::<u8, ConstU32<64>>::default();
	for _ in 0..64 {
		let _ = v.try_push(b'A');
	}
	v
}

#[benchmarks]
pub mod benchmarks {
	use super::*;

	#[benchmark]
	fn register_association() {
		let registrar: T::AccountId = whitelisted_caller();
		let admin: T::AccountId = account("admin", 0, 0);
		Registrars::<T>::insert(&registrar, true);

		#[extrinsic_call]
		_(
			RawOrigin::Signed(registrar),
			max_name(),
			JurisdictionTag::FloridaCh720,
			[1u8; 32],
			[2u8; 32],
			500,
			Some(admin.clone()),
		);

		assert!(Associations::<T>::contains_key(1));
	}

	#[benchmark]
	fn update_association() {
		let admin: T::AccountId = whitelisted_caller();
		Registrars::<T>::insert(&admin, true);
		let _ = Pallet::<T>::register_association(
			RawOrigin::Signed(admin.clone()).into(),
			max_name(),
			JurisdictionTag::FloridaCh720,
			[1u8; 32],
			[2u8; 32],
			500,
			Some(admin.clone()),
		);

		#[extrinsic_call]
		_(
			RawOrigin::Signed(admin),
			1,
			Some(max_name()),
			Some(JurisdictionTag::FloridaCh718),
			Some([3u8; 32]),
			Some([4u8; 32]),
			Some(750),
		);

		assert_eq!(Associations::<T>::get(1).unwrap().total_parcels, 750);
	}

	#[benchmark]
	fn propose_sys_hao_admin() {
		let admin: T::AccountId = whitelisted_caller();
		let new_admin: T::AccountId = account("new_admin", 0, 0);
		Registrars::<T>::insert(&admin, true);
		let _ = Pallet::<T>::register_association(
			RawOrigin::Signed(admin.clone()).into(),
			max_name(),
			JurisdictionTag::FloridaCh720,
			[1u8; 32],
			[2u8; 32],
			500,
			Some(admin.clone()),
		);

		#[extrinsic_call]
		_(RawOrigin::Signed(admin), 1, new_admin.clone());

		assert_eq!(PendingAdminTransfers::<T>::get(1), Some(new_admin));
	}

	#[benchmark]
	fn accept_sys_hao_admin() {
		let admin: T::AccountId = account("admin", 0, 0);
		let new_admin: T::AccountId = whitelisted_caller();
		Registrars::<T>::insert(&admin, true);
		let _ = Pallet::<T>::register_association(
			RawOrigin::Signed(admin.clone()).into(),
			max_name(),
			JurisdictionTag::FloridaCh720,
			[1u8; 32],
			[2u8; 32],
			500,
			Some(admin.clone()),
		);
		let _ = Pallet::<T>::propose_sys_hao_admin(
			RawOrigin::Signed(admin).into(),
			1,
			new_admin.clone(),
		);

		#[extrinsic_call]
		_(RawOrigin::Signed(new_admin.clone()), 1);

		assert_eq!(Associations::<T>::get(1).unwrap().sys_hao_admin, new_admin);
		assert!(PendingAdminTransfers::<T>::get(1).is_none());
	}

	#[benchmark]
	fn force_set_sys_hao_admin() {
		let admin: T::AccountId = account("admin", 0, 0);
		let new_admin: T::AccountId = account("new_admin", 0, 0);
		Registrars::<T>::insert(&admin, true);
		let _ = Pallet::<T>::register_association(
			RawOrigin::Signed(admin).into(),
			max_name(),
			JurisdictionTag::FloridaCh720,
			[1u8; 32],
			[2u8; 32],
			500,
			None,
		);

		#[extrinsic_call]
		_(RawOrigin::Root, 1, new_admin.clone());

		assert_eq!(Associations::<T>::get(1).unwrap().sys_hao_admin, new_admin);
	}

	#[benchmark]
	fn set_registrar() {
		let registrar: T::AccountId = account("registrar", 0, 0);

		#[extrinsic_call]
		_(RawOrigin::Root, registrar.clone(), true);

		assert!(Registrars::<T>::get(&registrar));
	}
}
