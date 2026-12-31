// This is free and unencumbered software released into the public domain.
//
// Anyone is free to copy, modify, publish, use, compile, sell, or
// distribute this software, either in source code form or as a compiled
// binary, for any purpose, commercial or non-commercial, and by any
// means.
//
// In jurisdictions that recognize copyright laws, the author or authors
// of this software dedicate any and all copyright interest in the
// software to the public domain. We make this dedication for the benefit
// of the public at large and to the detriment of our heirs and
// successors. We intend this dedication to be an overt act of
// relinquishment in perpetuity of all present and future rights to this
// software under copyright law.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
// EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
// MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
// IN NO EVENT SHALL THE AUTHORS BE LIABLE FOR ANY CLAIM, DAMAGES OR
// OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE,
// ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR
// OTHER DEALINGS IN THE SOFTWARE.
//
// For more information, please refer to <http://unlicense.org>

// Substrate and Polkadot dependencies
extern crate alloc;
use alloc::collections::BTreeSet;
use codec::{Decode, DecodeWithMemTracking, Encode, MaxEncodedLen};
use frame_support::{
	derive_impl, parameter_types,
	traits::{ConstBool, ConstU128, ConstU32, ConstU64, ConstU8, InstanceFilter, VariantCountOf},
	weights::{
		constants::{RocksDbWeight, WEIGHT_REF_TIME_PER_SECOND},
		IdentityFee, Weight,
	},
};
use frame_system::limits::{BlockLength, BlockWeights};
use pallet_transaction_payment::{ConstFeeMultiplier, FungibleAdapter, Multiplier};
use scale_info::TypeInfo;
use sp_consensus_aura::sr25519::AuthorityId as AuraId;
use sp_runtime::{traits::{BlakeTwo256, One}, Perbill};
use sp_version::RuntimeVersion;

// Local module imports
use super::{
	AccountId, Aura, Balance, Balances, Block, BlockNumber, Hash, Nonce, PalletInfo, Runtime,
	RuntimeCall, RuntimeEvent, RuntimeFreezeReason, RuntimeHoldReason, RuntimeOrigin, RuntimeTask,
	System, EXISTENTIAL_DEPOSIT, MILLI_UNIT, SLOT_DURATION, UNIT, VERSION,
};

const NORMAL_DISPATCH_RATIO: Perbill = Perbill::from_percent(75);

parameter_types! {
	pub const BlockHashCount: BlockNumber = 2400;
	pub const Version: RuntimeVersion = VERSION;

	/// We allow for 2 seconds of compute with a 6 second average block time.
	pub RuntimeBlockWeights: BlockWeights = BlockWeights::with_sensible_defaults(
		Weight::from_parts(2u64 * WEIGHT_REF_TIME_PER_SECOND, u64::MAX),
		NORMAL_DISPATCH_RATIO,
	);
	pub RuntimeBlockLength: BlockLength = BlockLength::max_with_normal_ratio(5 * 1024 * 1024, NORMAL_DISPATCH_RATIO);
	pub const SS58Prefix: u8 = 42;
}

/// The default types are being injected by [`derive_impl`](`frame_support::derive_impl`) from
/// [`SoloChainDefaultConfig`](`struct@frame_system::config_preludes::SolochainDefaultConfig`),
/// but overridden as needed.
#[derive_impl(frame_system::config_preludes::SolochainDefaultConfig)]
impl frame_system::Config for Runtime {
	/// The block type for the runtime.
	type Block = Block;
	/// Block & extrinsics weights: base values and limits.
	type BlockWeights = RuntimeBlockWeights;
	/// The maximum length of a block (in bytes).
	type BlockLength = RuntimeBlockLength;
	/// The identifier used to distinguish between accounts.
	type AccountId = AccountId;
	/// The type for storing how many extrinsics an account has signed.
	type Nonce = Nonce;
	/// The type for hashing blocks and tries.
	type Hash = Hash;
	/// Maximum number of block number to block hash mappings to keep (oldest pruned first).
	type BlockHashCount = BlockHashCount;
	/// The weight of database operations that the runtime can invoke.
	type DbWeight = RocksDbWeight;
	/// Version of the runtime.
	type Version = Version;
	/// The data to be stored in an account.
	type AccountData = pallet_balances::AccountData<Balance>;
	/// This is used as an identifier of the chain. 42 is the generic substrate prefix.
	type SS58Prefix = SS58Prefix;
	type MaxConsumers = frame_support::traits::ConstU32<16>;
}

impl pallet_aura::Config for Runtime {
	type AuthorityId = AuraId;
	type DisabledValidators = ();
	type MaxAuthorities = ConstU32<32>;
	type AllowMultipleBlocksPerSlot = ConstBool<false>;
	type SlotDuration = pallet_aura::MinimumPeriodTimesTwo<Runtime>;
}

impl pallet_grandpa::Config for Runtime {
	type RuntimeEvent = RuntimeEvent;

	type WeightInfo = ();
	type MaxAuthorities = ConstU32<32>;
	type MaxNominators = ConstU32<0>;
	type MaxSetIdSessionEntries = ConstU64<0>;

	type KeyOwnerProof = sp_core::Void;
	type EquivocationReportSystem = ();
}

impl pallet_timestamp::Config for Runtime {
	/// A timestamp: milliseconds since the unix epoch.
	type Moment = u64;
	type OnTimestampSet = Aura;
	type MinimumPeriod = ConstU64<{ SLOT_DURATION / 2 }>;
	type WeightInfo = pallet_timestamp::weights::SubstrateWeight<Runtime>;
}

impl pallet_balances::Config for Runtime {
	type MaxLocks = ConstU32<50>;
	type MaxReserves = ();
	type ReserveIdentifier = [u8; 8];
	/// The type for recording an account's balance.
	type Balance = Balance;
	/// The ubiquitous event type.
	type RuntimeEvent = RuntimeEvent;
	type DustRemoval = ();
	type ExistentialDeposit = ConstU128<EXISTENTIAL_DEPOSIT>;
	type AccountStore = System;
	type WeightInfo = pallet_balances::weights::SubstrateWeight<Runtime>;
	type FreezeIdentifier = RuntimeFreezeReason;
	type MaxFreezes = VariantCountOf<RuntimeFreezeReason>;
	type RuntimeHoldReason = RuntimeHoldReason;
	type RuntimeFreezeReason = RuntimeFreezeReason;
	type DoneSlashHandler = ();
}

parameter_types! {
	pub FeeMultiplier: Multiplier = Multiplier::one();
}

impl pallet_transaction_payment::Config for Runtime {
	type RuntimeEvent = RuntimeEvent;
	type OnChargeTransaction = FungibleAdapter<Balances, ()>;
	type OperationalFeeMultiplier = ConstU8<5>;
	type WeightToFee = IdentityFee<Balance>;
	type LengthToFee = IdentityFee<Balance>;
	type FeeMultiplierUpdate = ConstFeeMultiplier<FeeMultiplier>;
	type WeightInfo = pallet_transaction_payment::weights::SubstrateWeight<Runtime>;
}

impl pallet_sudo::Config for Runtime {
	type RuntimeEvent = RuntimeEvent;
	type RuntimeCall = RuntimeCall;
	type WeightInfo = pallet_sudo::weights::SubstrateWeight<Runtime>;
}

parameter_types! {
	pub const DepositBase: Balance = UNIT;
	pub const DepositFactor: Balance = MILLI_UNIT * 100;
	pub const MaxSignatories: u32 = 16;

	pub const ProxyDepositBase: Balance = UNIT;
	pub const ProxyDepositFactor: Balance = MILLI_UNIT * 100;
	pub const AnnouncementDepositBase: Balance = UNIT;
	pub const AnnouncementDepositFactor: Balance = MILLI_UNIT * 100;
	pub const MaxProxies: u32 = 32;
	pub const MaxPending: u32 = 32;
}

impl pallet_multisig::Config for Runtime {
	type RuntimeEvent = RuntimeEvent;
	type RuntimeCall = RuntimeCall;
	type Currency = Balances;
	type DepositBase = DepositBase;
	type DepositFactor = DepositFactor;
	type MaxSignatories = MaxSignatories;
	type WeightInfo = pallet_multisig::weights::SubstrateWeight<Runtime>;
	type BlockNumberProvider = System;
}

/// Scoped proxy types for separating cold `sys_hao_admin` multisigs from hot relayer keys.
#[derive(
	Copy,
	Clone,
	Eq,
	PartialEq,
	Ord,
	PartialOrd,
	Encode,
	Decode,
	DecodeWithMemTracking,
	Debug,
	MaxEncodedLen,
	TypeInfo,
)]
pub enum ProxyType {
	/// Full unrestricted proxy (cold governance / recovery only).
	Any = 0,
	/// Explicit operational allowlist for Iris / HOA relayers.
	/// Strictly DENIES `Proxy` management (`add_proxy`/`create_pure`), `Multisig`,
	/// `Balances`, `Sudo`, `System`, `register_association`, `propose_sys_hao_admin`,
	/// `accept_sys_hao_admin`, `force_set_sys_hao_admin`, and `set_registrar`.
	HaoRelayer = 1,
}

impl Default for ProxyType {
	fn default() -> Self {
		Self::Any
	}
}

impl InstanceFilter<RuntimeCall> for ProxyType {
	fn filter(&self, c: &RuntimeCall) -> bool {
		match self {
			ProxyType::Any => true,
			ProxyType::HaoRelayer => matches!(
				c,
				RuntimeCall::HaoRegistry(pallet_hao_registry::Call::update_association { .. })
					| RuntimeCall::HaoCredentials(..)
					| RuntimeCall::HaoReferenda(..)
					| RuntimeCall::HaoAuditRecords(..)
			),
		}
	}

	fn is_superset(&self, o: &Self) -> bool {
		match (self, o) {
			(x, y) if x == y => true,
			(ProxyType::Any, _) => true,
			_ => false,
		}
	}
}

impl pallet_proxy::Config for Runtime {
	type RuntimeEvent = RuntimeEvent;
	type RuntimeCall = RuntimeCall;
	type Currency = Balances;
	type ProxyType = ProxyType;
	type ProxyDepositBase = ProxyDepositBase;
	type ProxyDepositFactor = ProxyDepositFactor;
	type MaxProxies = MaxProxies;
	type WeightInfo = pallet_proxy::weights::SubstrateWeight<Runtime>;
	type MaxPending = MaxPending;
	type CallHasher = BlakeTwo256;
	type AnnouncementDepositBase = AnnouncementDepositBase;
	type AnnouncementDepositFactor = AnnouncementDepositFactor;
	type BlockNumberProvider = System;
}

/// Configure the HAO Registry pallet.
impl pallet_hao_registry::Config for Runtime {
	type RuntimeEvent = RuntimeEvent;
	type WeightInfo = crate::weights::pallet_hao_registry::WeightInfo<Runtime>;
}

/// Shared adapter verifying HOA existence, `sys_hao_admin` authority, and `total_parcels`
/// directly from `pallet_hao_registry::Associations`.
pub struct HaoRegistryAdminChecker;

impl pallet_hao_credentials::HaoAdminChecker<AccountId> for HaoRegistryAdminChecker {
	fn hao_exists(hao_id: u32) -> bool {
		pallet_hao_registry::Associations::<Runtime>::contains_key(hao_id)
	}

	fn is_hao_admin(account: &AccountId, hao_id: u32) -> bool {
		pallet_hao_registry::Associations::<Runtime>::get(hao_id)
			.map_or(false, |info| &info.sys_hao_admin == account)
	}

	#[cfg(feature = "runtime-benchmarks")]
	fn seed_hao_for_benchmark(hao_id: u32, admin: &AccountId) {
		seed_runtime_hao(hao_id, admin, 500);
	}
}

impl pallet_hao_referenda::HaoAdminChecker<AccountId> for HaoRegistryAdminChecker {
	fn hao_exists(hao_id: u32) -> bool {
		pallet_hao_registry::Associations::<Runtime>::contains_key(hao_id)
	}

	fn is_hao_admin(account: &AccountId, hao_id: u32) -> bool {
		pallet_hao_registry::Associations::<Runtime>::get(hao_id)
			.map_or(false, |info| &info.sys_hao_admin == account)
	}

	fn total_parcels(hao_id: u32) -> Option<u32> {
		pallet_hao_registry::Associations::<Runtime>::get(hao_id).map(|info| info.total_parcels)
	}

	#[cfg(feature = "runtime-benchmarks")]
	fn seed_hao_for_benchmark(hao_id: u32, admin: &AccountId, total_parcels: u32) {
		seed_runtime_hao(hao_id, admin, total_parcels);
	}
}

impl pallet_hao_audit_records::HaoAdminChecker<AccountId> for HaoRegistryAdminChecker {
	fn hao_exists(hao_id: u32) -> bool {
		pallet_hao_registry::Associations::<Runtime>::contains_key(hao_id)
	}

	fn is_hao_admin(account: &AccountId, hao_id: u32) -> bool {
		pallet_hao_registry::Associations::<Runtime>::get(hao_id)
			.map_or(false, |info| &info.sys_hao_admin == account)
	}

	#[cfg(feature = "runtime-benchmarks")]
	fn seed_hao_for_benchmark(hao_id: u32, admin: &AccountId) {
		seed_runtime_hao(hao_id, admin, 500);
	}
}

#[cfg(feature = "runtime-benchmarks")]
fn seed_runtime_hao(hao_id: u32, admin: &AccountId, total_parcels: u32) {
	let mut name = frame_support::BoundedVec::<u8, ConstU32<64>>::default();
	let _ = name.try_push(b'H');
	pallet_hao_registry::Associations::<Runtime>::insert(
		hao_id,
		pallet_hao_registry::AssociationInfo {
			hao_id,
			name,
			jurisdiction: pallet_hao_registry::JurisdictionTag::FloridaCh720,
			bylaws_hash: [1u8; 32],
			ccr_hash: [2u8; 32],
			total_parcels,
			created_at: 1,
			creator: admin.clone(),
			sys_hao_admin: admin.clone(),
		},
	);
}

/// Configure the HAO Credentials pallet.
impl pallet_hao_credentials::Config for Runtime {
	type RuntimeEvent = RuntimeEvent;
	type AdminChecker = HaoRegistryAdminChecker;
	type WeightInfo = crate::weights::pallet_hao_credentials::WeightInfo<Runtime>;
}

/// Derives on-chain voting eligibility and weight from `pallet_hao_credentials` + `Parcels`.
pub struct HaoVoterWeightProvider;
impl pallet_hao_referenda::VoterWeightProvider<AccountId> for HaoVoterWeightProvider {
	fn board_fiduciary_weight(account: &AccountId, hao_id: u32) -> Option<u64> {
		let now_block: u64 = frame_system::Pallet::<Runtime>::block_number() as u64;
		let creds = pallet_hao_credentials::CredentialsByHolder::<Runtime>::get(account);
		let is_board = creds.iter().any(|c| {
			c.hao_id == hao_id
				&& !c.is_revoked
				&& c.expires_at.map_or(true, |exp| now_block <= exp)
				&& matches!(
					c.role,
					pallet_hao_credentials::CredentialRole::BoardMember
						| pallet_hao_credentials::CredentialRole::Officer
				)
		});
		if is_board { Some(1) } else { None }
	}

	fn member_voting_weight(account: &AccountId, hao_id: u32) -> u64 {
		let now_block: u64 = frame_system::Pallet::<Runtime>::block_number() as u64;
		let creds = pallet_hao_credentials::CredentialsByHolder::<Runtime>::get(account);
		let mut counted_parcels = BTreeSet::<u64>::new();
		let mut total_weight: u64 = 0;

		for c in creds.iter() {
			if c.hao_id != hao_id
				|| c.is_revoked
				|| !c.expires_at.map_or(true, |exp| now_block <= exp)
				|| !matches!(
					c.role,
					pallet_hao_credentials::CredentialRole::Member
						| pallet_hao_credentials::CredentialRole::Voter
				)
			{
				continue;
			}

			// Deduplicate by parcel_id so holding both Member + Voter on one parcel never double-counts
			if !counted_parcels.insert(c.parcel_id) {
				continue;
			}

			if let Some(parcel) = pallet_hao_credentials::Parcels::<Runtime>::get(hao_id, c.parcel_id) {
				if parcel.status == pallet_hao_credentials::ParcelStatus::Active {
					total_weight = total_weight.saturating_add(parcel.voting_weight as u64);
				}
			}
		}

		total_weight
	}

	#[cfg(feature = "runtime-benchmarks")]
	fn seed_voter_for_benchmark(hao_id: u32, voter: &AccountId, weight: u32) {
		pallet_hao_credentials::Parcels::<Runtime>::insert(
			hao_id,
			1u64,
			pallet_hao_credentials::PropertyParcel {
				parcel_id: 1,
				hao_id,
				parcel_hash: [3u8; 32],
				voting_weight: weight,
				status: pallet_hao_credentials::ParcelStatus::Active,
				updated_at: 1,
			},
		);
		let cred = pallet_hao_credentials::SoulboundCredential {
			credential_id: 1,
			hao_id,
			holder: voter.clone(),
			parcel_id: 1,
			role: pallet_hao_credentials::CredentialRole::Member,
			voting_weight: weight,
			issued_at: 1,
			expires_at: None,
			is_revoked: false,
		};
		pallet_hao_credentials::Credentials::<Runtime>::insert(1u64, cred.clone());
		pallet_hao_credentials::CredentialsByHolder::<Runtime>::mutate(voter, |vec| {
			let _ = vec.try_push(cred);
		});
	}
}

/// Configure the HAO Referenda pallet.
impl pallet_hao_referenda::Config for Runtime {
	type RuntimeEvent = RuntimeEvent;
	type AdminChecker = HaoRegistryAdminChecker;
	type VoterWeightProvider = HaoVoterWeightProvider;
	type WeightInfo = crate::weights::pallet_hao_referenda::WeightInfo<Runtime>;
}

/// Configure the HAO Audit Records pallet.
impl pallet_hao_audit_records::Config for Runtime {
	type RuntimeEvent = RuntimeEvent;
	type AdminChecker = HaoRegistryAdminChecker;
	type WeightInfo = crate::weights::pallet_hao_audit_records::WeightInfo<Runtime>;
}




