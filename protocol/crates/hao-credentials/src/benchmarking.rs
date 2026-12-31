//! Benchmarking setup for `pallet-hao-credentials`.

use super::*;
use frame_benchmarking::v2::*;
use frame_system::RawOrigin;

#[benchmarks]
pub mod benchmarks {
	use super::*;

	#[benchmark]
	fn issue_credential() {
		let admin: T::AccountId = whitelisted_caller();
		let holder: T::AccountId = account("holder", 0, 0);
		T::AdminChecker::seed_hao_for_benchmark(1, &admin);

		#[extrinsic_call]
		_(
			RawOrigin::Signed(admin),
			1,
			100,
			holder.clone(),
			CredentialRole::Member,
			1,
			None,
		);

		assert_eq!(CredentialsByHolder::<T>::get(&holder).len(), 1);
	}

	#[benchmark]
	fn revoke_credential() {
		let admin: T::AccountId = whitelisted_caller();
		let holder: T::AccountId = account("holder", 0, 0);
		T::AdminChecker::seed_hao_for_benchmark(1, &admin);

		// Worst-case: holder has 128 credentials in CredentialsByHolder
		for i in 0..128u64 {
			let _ = Pallet::<T>::issue_credential(
				RawOrigin::Signed(admin.clone()).into(),
				1,
				i + 1,
				holder.clone(),
				CredentialRole::Member,
				1,
				None,
			);
		}

		#[extrinsic_call]
		_(RawOrigin::Signed(admin), 1, 128);

		assert!(Credentials::<T>::get(128).unwrap().is_revoked);
	}

	#[benchmark]
	fn register_parcel() {
		let admin: T::AccountId = whitelisted_caller();
		T::AdminChecker::seed_hao_for_benchmark(1, &admin);

		#[extrinsic_call]
		_(RawOrigin::Signed(admin), 1, 42, [7u8; 32], 1);

		assert!(Parcels::<T>::contains_key(1, 42));
	}

	#[benchmark]
	fn prune_revoked_credentials() {
		let admin: T::AccountId = whitelisted_caller();
		let holder: T::AccountId = account("holder", 0, 0);
		T::AdminChecker::seed_hao_for_benchmark(1, &admin);

		// Worst-case: 128 revoked credentials in CredentialsByHolder
		for i in 0..128u64 {
			let _ = Pallet::<T>::issue_credential(
				RawOrigin::Signed(admin.clone()).into(),
				1,
				i + 1,
				holder.clone(),
				CredentialRole::Member,
				1,
				None,
			);
			let _ = Pallet::<T>::revoke_credential(
				RawOrigin::Signed(admin.clone()).into(),
				1,
				i + 1,
			);
		}

		#[extrinsic_call]
		_(RawOrigin::Signed(admin), 1, holder.clone());

		assert!(CredentialsByHolder::<T>::get(&holder).is_empty());
	}

	#[benchmark]
	fn set_parcel_status() {
		let admin: T::AccountId = whitelisted_caller();
		T::AdminChecker::seed_hao_for_benchmark(1, &admin);
		let _ = Pallet::<T>::register_parcel(
			RawOrigin::Signed(admin.clone()).into(),
			1,
			42,
			[7u8; 32],
			1,
		);

		#[extrinsic_call]
		_(
			RawOrigin::Signed(admin),
			1,
			42,
			ParcelStatus::SuspendedDelinquency,
		);

		assert_eq!(
			Parcels::<T>::get(1, 42).unwrap().status,
			ParcelStatus::SuspendedDelinquency
		);
	}
}
