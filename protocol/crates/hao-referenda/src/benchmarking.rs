//! Benchmarking setup for `pallet-hao-referenda`.

use super::*;
use frame_benchmarking::v2::*;
use frame_support::{traits::ConstU32, BoundedVec};
use frame_system::RawOrigin;

fn max_title() -> BoundedVec<u8, ConstU32<128>> {
	let mut v = BoundedVec::<u8, ConstU32<128>>::default();
	for _ in 0..128 {
		let _ = v.try_push(b'R');
	}
	v
}

fn max_track_name() -> BoundedVec<u8, ConstU32<64>> {
	let mut v = BoundedVec::<u8, ConstU32<64>>::default();
	for _ in 0..64 {
		let _ = v.try_push(b'T');
	}
	v
}

#[benchmarks]
pub mod benchmarks {
	use super::*;

	#[benchmark]
	fn create_referendum() {
		let admin: T::AccountId = whitelisted_caller();
		T::AdminChecker::seed_hao_for_benchmark(1, &admin, 500);

		#[extrinsic_call]
		_(
			RawOrigin::Signed(admin),
			1,
			1,
			max_title(),
			[1u8; 32],
			Some(100),
		);

		assert!(Referenda::<T>::contains_key(1));
	}

	#[benchmark]
	fn set_track_config() {
		let admin: T::AccountId = whitelisted_caller();
		T::AdminChecker::seed_hao_for_benchmark(1, &admin, 500);

		#[extrinsic_call]
		_(
			RawOrigin::Signed(admin),
			1,
			1,
			max_track_name(),
			300_000,
			500_001,
			14_400,
			PrivacyMode::PublicSigned,
		);

		assert!(TrackConfigs::<T>::contains_key(1, 1));
	}

	#[benchmark]
	fn cast_public_vote() {
		let admin: T::AccountId = account("admin", 0, 0);
		let voter: T::AccountId = whitelisted_caller();
		T::AdminChecker::seed_hao_for_benchmark(1, &admin, 500);
		T::VoterWeightProvider::seed_voter_for_benchmark(1, &voter, 5);
		let _ = Pallet::<T>::set_track_config(
			RawOrigin::Signed(admin.clone()).into(),
			1,
			1,
			max_track_name(),
			300_000,
			500_001,
			14_400,
			PrivacyMode::PublicSigned,
		);
		let _ = Pallet::<T>::create_referendum(
			RawOrigin::Signed(admin).into(),
			1,
			1,
			max_title(),
			[1u8; 32],
			Some(100),
		);

		#[extrinsic_call]
		_(RawOrigin::Signed(voter.clone()), 1, true);

		assert!(VotesByReferendum::<T>::contains_key(1, &voter));
	}

	#[benchmark]
	fn cast_public_vote_for() {
		let admin: T::AccountId = whitelisted_caller();
		let voter: T::AccountId = account("voter", 0, 0);
		T::AdminChecker::seed_hao_for_benchmark(1, &admin, 500);
		T::VoterWeightProvider::seed_voter_for_benchmark(1, &voter, 5);
		let _ = Pallet::<T>::set_track_config(
			RawOrigin::Signed(admin.clone()).into(),
			1,
			1,
			max_track_name(),
			300_000,
			500_001,
			14_400,
			PrivacyMode::PublicSigned,
		);
		let _ = Pallet::<T>::create_referendum(
			RawOrigin::Signed(admin.clone()).into(),
			1,
			1,
			max_title(),
			[1u8; 32],
			Some(100),
		);

		#[extrinsic_call]
		_(RawOrigin::Signed(admin), 1, voter.clone(), true);

		assert!(VotesByReferendum::<T>::contains_key(1, &voter));
	}

	#[benchmark]
	fn cast_secret_ballot() {
		let admin: T::AccountId = whitelisted_caller();
		T::AdminChecker::seed_hao_for_benchmark(1, &admin, 500);
		let _ = Pallet::<T>::set_track_config(
			RawOrigin::Signed(admin.clone()).into(),
			1,
			3,
			max_track_name(),
			300_000,
			500_001,
			14_400,
			PrivacyMode::SecretBallot,
		);
		let _ = Pallet::<T>::create_referendum(
			RawOrigin::Signed(admin.clone()).into(),
			1,
			3,
			max_title(),
			[1u8; 32],
			Some(100),
		);

		#[extrinsic_call]
		_(RawOrigin::Signed(admin), 1, [9u8; 32], [8u8; 32]);

		assert!(BallotCommitments::<T>::contains_key([8u8; 32]));
	}

	#[benchmark]
	fn close_referendum() {
		let admin: T::AccountId = whitelisted_caller();
		T::AdminChecker::seed_hao_for_benchmark(1, &admin, 500);
		let _ = Pallet::<T>::create_referendum(
			RawOrigin::Signed(admin.clone()).into(),
			1,
			1,
			max_title(),
			[1u8; 32],
			Some(10),
		);
		frame_system::Pallet::<T>::set_block_number(50u32.into());

		#[extrinsic_call]
		_(RawOrigin::Signed(admin), 1);

		assert_eq!(Referenda::<T>::get(1).unwrap().status, ReferendumStatus::VotingClosed);
	}

	#[benchmark]
	fn certify_referendum() {
		let admin: T::AccountId = whitelisted_caller();
		T::AdminChecker::seed_hao_for_benchmark(1, &admin, 500);
		let _ = Pallet::<T>::set_track_config(
			RawOrigin::Signed(admin.clone()).into(),
			1,
			3,
			max_track_name(),
			200_000,
			500_001,
			10,
			PrivacyMode::SecretBallot,
		);
		let _ = Pallet::<T>::create_referendum(
			RawOrigin::Signed(admin.clone()).into(),
			1,
			3,
			max_title(),
			[1u8; 32],
			Some(10),
		);
		frame_system::Pallet::<T>::set_block_number(50u32.into());

		#[extrinsic_call]
		_(RawOrigin::Signed(admin), 1, 200, 50, 10, true);

		assert_eq!(Referenda::<T>::get(1).unwrap().status, ReferendumStatus::Certified);
	}

	#[benchmark]
	fn anchor_delegate_instruction() {
		let master_admin: T::AccountId = account("master_admin", 0, 0);
		let sub_admin: T::AccountId = whitelisted_caller();
		T::AdminChecker::seed_hao_for_benchmark(1, &master_admin, 500);
		T::AdminChecker::seed_hao_for_benchmark(2, &sub_admin, 100);
		let _ = Pallet::<T>::create_referendum(
			RawOrigin::Signed(master_admin).into(),
			1,
			1,
			max_title(),
			[1u8; 32],
			Some(100),
		);

		#[extrinsic_call]
		_(RawOrigin::Signed(sub_admin), 1, 2, [5u8; 32], 80, 100);

		assert!(SubHoaInstructionRegistry::<T>::contains_key(1, 2));
	}

	#[benchmark]
	fn commit_delegate_ballot() {
		let master_admin: T::AccountId = account("master_admin", 0, 0);
		let sub_admin: T::AccountId = whitelisted_caller();
		T::AdminChecker::seed_hao_for_benchmark(1, &master_admin, 500);
		T::AdminChecker::seed_hao_for_benchmark(2, &sub_admin, 100);
		let _ = Pallet::<T>::create_referendum(
			RawOrigin::Signed(master_admin).into(),
			1,
			1,
			max_title(),
			[1u8; 32],
			Some(100),
		);
		let _ = Pallet::<T>::anchor_delegate_instruction(
			RawOrigin::Signed(sub_admin.clone()).into(),
			1,
			2,
			[5u8; 32],
			80,
			100,
		);

		#[extrinsic_call]
		_(RawOrigin::Signed(sub_admin), 1, 2, [6u8; 32], 100, true);

		assert!(MasterDelegateBallots::<T>::contains_key(1, 2));
	}
}
