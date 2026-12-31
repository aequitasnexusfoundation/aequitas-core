//! Benchmarking setup for `pallet-hao-audit-records`.

use super::*;
use frame_benchmarking::v2::*;
use frame_support::{traits::ConstU32, BoundedVec};
use frame_system::RawOrigin;

fn max_uri() -> BoundedVec<u8, ConstU32<128>> {
	let mut v = BoundedVec::<u8, ConstU32<128>>::default();
	for _ in 0..128 {
		let _ = v.try_push(b'u');
	}
	v
}

#[benchmarks]
pub mod benchmarks {
	use super::*;

	#[benchmark]
	fn anchor_record() {
		let admin: T::AccountId = whitelisted_caller();
		T::AdminChecker::seed_hao_for_benchmark(1, &admin);

		#[extrinsic_call]
		_(
			RawOrigin::Signed(admin),
			1,
			[1u8; 32],
			[2u8; 32],
			DocumentCategory::MeetingMinutes,
			max_uri(),
		);

		assert!(Records::<T>::contains_key([1u8; 32]));
	}

	#[benchmark]
	fn supersede_record() {
		let admin: T::AccountId = whitelisted_caller();
		T::AdminChecker::seed_hao_for_benchmark(1, &admin);
		let _ = Pallet::<T>::anchor_record(
			RawOrigin::Signed(admin.clone()).into(),
			1,
			[1u8; 32],
			[2u8; 32],
			DocumentCategory::MeetingMinutes,
			max_uri(),
		);

		#[extrinsic_call]
		_(
			RawOrigin::Signed(admin),
			1,
			[1u8; 32],
			[3u8; 32],
			[4u8; 32],
			DocumentCategory::BylawAmendment,
			max_uri(),
		);

		assert!(Records::<T>::get([1u8; 32]).unwrap().is_superseded);
		assert!(Records::<T>::contains_key([3u8; 32]));
	}
}
