#![cfg_attr(not(feature = "std"), no_std)]

#[cfg(feature = "std")]
include!(concat!(env!("OUT_DIR"), "/wasm_binary.rs"));

pub mod apis;
#[cfg(feature = "runtime-benchmarks")]
mod benchmarks;
pub mod configs;
mod weights;

extern crate alloc;
use alloc::vec::Vec;
use sp_runtime::{
    generic, impl_opaque_keys,
    traits::{BlakeTwo256, IdentifyAccount, Verify},
    MultiAddress, MultiSignature,
};
#[cfg(feature = "std")]
use sp_version::NativeVersion;
use sp_version::RuntimeVersion;

pub use frame_system::Call as SystemCall;
pub use pallet_balances::Call as BalancesCall;
pub use pallet_timestamp::Call as TimestampCall;
#[cfg(any(feature = "std", test))]
pub use sp_runtime::BuildStorage;

pub mod genesis_config_presets;

/// Opaque types. These are used by the CLI to instantiate machinery that don't need to know
/// the specifics of the runtime. They can then be made to be agnostic over specific formats
/// of data like extrinsics, allowing for them to continue syncing the network through upgrades
/// to even the core data structures.
pub mod opaque {
    use super::*;
    use sp_runtime::{
        generic,
        traits::{BlakeTwo256, Hash as HashT},
    };

    pub use sp_runtime::OpaqueExtrinsic as UncheckedExtrinsic;

    /// Opaque block header type.
    pub type Header = generic::Header<BlockNumber, BlakeTwo256>;
    /// Opaque block type.
    pub type Block = generic::Block<Header, UncheckedExtrinsic>;
    /// Opaque block identifier type.
    pub type BlockId = generic::BlockId<Block>;
    /// Opaque block hash type.
    pub type Hash = <BlakeTwo256 as HashT>::Output;
}

impl_opaque_keys! {
    pub struct SessionKeys {
        pub aura: Aura,
        pub grandpa: Grandpa,
    }
}

// To learn more about runtime versioning, see:
// https://docs.substrate.io/main-docs/build/upgrade#runtime-versioning
#[sp_version::runtime_version]
pub const VERSION: RuntimeVersion = RuntimeVersion {
    spec_name: alloc::borrow::Cow::Borrowed("solochain-template-runtime"),
    impl_name: alloc::borrow::Cow::Borrowed("solochain-template-runtime"),
    authoring_version: 1,
    // The version of the runtime specification. A full node will not attempt to use its native
    //   runtime in substitute for the on-chain Wasm runtime unless all of `spec_name`,
    //   `spec_version`, and `authoring_version` are the same between Wasm and native.
    // This value is set to 100 to notify Polkadot-JS App (https://polkadot.js.org/apps) to use
    //   the compatible custom types.
    spec_version: 105,
    impl_version: 1,
    apis: apis::RUNTIME_API_VERSIONS,
    transaction_version: 2,
    system_version: 1,
};

mod block_times {
    /// This determines the average expected block time that we are targeting. Blocks will be
    /// produced at a minimum duration defined by `SLOT_DURATION`. `SLOT_DURATION` is picked up by
    /// `pallet_timestamp` which is in turn picked up by `pallet_aura` to implement `fn
    /// slot_duration()`.
    ///
    /// Change this to adjust the block time.
    pub const MILLI_SECS_PER_BLOCK: u64 = 6000;

    // NOTE: Currently it is not possible to change the slot duration after the chain has started.
    // Attempting to do so will brick block production.
    pub const SLOT_DURATION: u64 = MILLI_SECS_PER_BLOCK;
}
pub use block_times::*;

// Time is measured by number of blocks.
pub const MINUTES: BlockNumber = 60_000 / (MILLI_SECS_PER_BLOCK as BlockNumber);
pub const HOURS: BlockNumber = MINUTES * 60;
pub const DAYS: BlockNumber = HOURS * 24;

pub const BLOCK_HASH_COUNT: BlockNumber = 2400;

// Unit = the base number of indivisible units for balances
pub const UNIT: Balance = 1_000_000_000_000;
pub const MILLI_UNIT: Balance = 1_000_000_000;
pub const MICRO_UNIT: Balance = 1_000_000;

/// Existential deposit.
pub const EXISTENTIAL_DEPOSIT: Balance = MILLI_UNIT;

/// The version information used to identify this runtime when compiled natively.
#[cfg(feature = "std")]
pub fn native_version() -> NativeVersion {
    NativeVersion {
        runtime_version: VERSION,
        can_author_with: Default::default(),
    }
}

/// Alias to 512-bit hash when used in the context of a transaction signature on the chain.
pub type Signature = MultiSignature;

/// Some way of identifying an account on the chain. We intentionally make it equivalent
/// to the public key of our transaction signing scheme.
pub type AccountId = <<Signature as Verify>::Signer as IdentifyAccount>::AccountId;

/// Balance of an account.
pub type Balance = u128;

/// Index of a transaction in the chain.
pub type Nonce = u32;

/// A hash of some data used by the chain.
pub type Hash = sp_core::H256;

/// An index to a block.
pub type BlockNumber = u32;

/// The address format for describing accounts.
pub type Address = MultiAddress<AccountId, ()>;

/// Block header type as expected by this runtime.
pub type Header = generic::Header<BlockNumber, BlakeTwo256>;

/// Block type as expected by this runtime.
pub type Block = generic::Block<Header, UncheckedExtrinsic>;

/// A Block signed with a Justification
pub type SignedBlock = generic::SignedBlock<Block>;

/// BlockId type as expected by this runtime.
pub type BlockId = generic::BlockId<Block>;

/// The `TransactionExtension` to the basic transaction logic.
pub type TxExtension = (
    frame_system::CheckNonZeroSender<Runtime>,
    frame_system::CheckSpecVersion<Runtime>,
    frame_system::CheckTxVersion<Runtime>,
    frame_system::CheckGenesis<Runtime>,
    frame_system::CheckEra<Runtime>,
    frame_system::CheckNonce<Runtime>,
    frame_system::CheckWeight<Runtime>,
    pallet_transaction_payment::ChargeTransactionPayment<Runtime>,
    frame_metadata_hash_extension::CheckMetadataHash<Runtime>,
    frame_system::WeightReclaim<Runtime>,
);

/// Unchecked extrinsic type as expected by this runtime.
pub type UncheckedExtrinsic =
    generic::UncheckedExtrinsic<Address, RuntimeCall, Signature, TxExtension>;

/// The payload being signed in transactions.
pub type SignedPayload = generic::SignedPayload<RuntimeCall, TxExtension>;

/// All migrations of the runtime, aside from the ones declared in the pallets.
///
/// This can be a tuple of types, each implementing `OnRuntimeUpgrade`.
#[allow(unused_parens)]
type Migrations = ();

/// Executive: handles dispatch to the various modules.
pub type Executive = frame_executive::Executive<
    Runtime,
    Block,
    frame_system::ChainContext<Runtime>,
    Runtime,
    AllPalletsWithSystem,
    Migrations,
>;

// Create the runtime by composing the FRAME pallets that were previously configured.
#[frame_support::runtime]
mod runtime {
    #[runtime::runtime]
    #[runtime::derive(
        RuntimeCall,
        RuntimeEvent,
        RuntimeError,
        RuntimeOrigin,
        RuntimeFreezeReason,
        RuntimeHoldReason,
        RuntimeSlashReason,
        RuntimeLockId,
        RuntimeTask,
        RuntimeViewFunction
    )]
    pub struct Runtime;

    #[runtime::pallet_index(0)]
    pub type System = frame_system;

    #[runtime::pallet_index(1)]
    pub type Timestamp = pallet_timestamp;

    #[runtime::pallet_index(2)]
    pub type Aura = pallet_aura;

    #[runtime::pallet_index(3)]
    pub type Grandpa = pallet_grandpa;

    #[runtime::pallet_index(4)]
    pub type Balances = pallet_balances;

    #[runtime::pallet_index(5)]
    pub type TransactionPayment = pallet_transaction_payment;

    #[runtime::pallet_index(6)]
    pub type Sudo = pallet_sudo;

    // Pallet index 7 (formerly pallet-template) intentionally left vacant to preserve
    // storage & call indices 8..=11 for live HAO civic governance pallets.

    #[runtime::pallet_index(8)]
    pub type HaoRegistry = pallet_hao_registry;

    #[runtime::pallet_index(9)]
    pub type HaoCredentials = pallet_hao_credentials;

    #[runtime::pallet_index(10)]
    pub type HaoReferenda = pallet_hao_referenda;

    #[runtime::pallet_index(11)]
    pub type HaoAuditRecords = pallet_hao_audit_records;

    #[runtime::pallet_index(12)]
    pub type Multisig = pallet_multisig;

    #[runtime::pallet_index(13)]
    pub type Proxy = pallet_proxy;
}

#[cfg(test)]
mod security_tests {
    use super::*;
    use crate::configs::ProxyType;
    use frame_support::{
        assert_noop, assert_ok,
        traits::{Currency, InstanceFilter},
        BoundedVec,
    };
    use sp_runtime::BuildStorage;

    fn account(id: u8) -> AccountId {
        AccountId::from([id; 32])
    }

    fn bvec64(s: &[u8]) -> BoundedVec<u8, frame_support::traits::ConstU32<64>> {
        BoundedVec::try_from(s.to_vec()).expect("fits in 64 bytes")
    }

    fn bvec128(s: &[u8]) -> BoundedVec<u8, frame_support::traits::ConstU32<128>> {
        BoundedVec::try_from(s.to_vec()).expect("fits in 128 bytes")
    }

    fn new_test_ext() -> sp_io::TestExternalities {
        let storage = frame_system::GenesisConfig::<Runtime>::default()
            .build_storage()
            .unwrap();
        let mut ext = sp_io::TestExternalities::new(storage);
        ext.execute_with(|| {
            System::set_block_number(1);
            // Fund test accounts so proxy deposits work
            let _ = Balances::deposit_creating(&account(1), 100 * UNIT);
            let _ = Balances::deposit_creating(&account(2), 100 * UNIT);
            let _ = Balances::deposit_creating(&account(3), 100 * UNIT);
            let _ = Balances::deposit_creating(&account(4), 100 * UNIT);
        });
        ext
    }

    fn setup_hoa(hao_admin: AccountId, total_parcels: u32) -> u32 {
        let registrar = account(1);
        assert_ok!(HaoRegistry::set_registrar(RuntimeOrigin::root(), registrar.clone(), true));
        assert_ok!(HaoRegistry::register_association(
            RuntimeOrigin::signed(registrar),
            bvec64(b"Oak Ridge HOA"),
            pallet_hao_registry::JurisdictionTag::FloridaCh720,
            [1u8; 32],
            [2u8; 32],
            total_parcels,
            Some(hao_admin),
        ));
        1
    }

    #[test]
    fn registry_enforces_registrar_removes_creator_backdoor_and_two_step_admin_transfer() {
        new_test_ext().execute_with(|| {
            let registrar = account(1);
            let admin = account(2);
            let new_admin = account(3);
            let attacker = account(9);

            // Unprivileged account cannot register an HOA
            assert_noop!(
                HaoRegistry::register_association(
                    RuntimeOrigin::signed(attacker.clone()),
                    bvec64(b"Fake HOA"),
                    pallet_hao_registry::JurisdictionTag::FloridaCh720,
                    [1u8; 32],
                    [2u8; 32],
                    10,
                    None,
                ),
                pallet_hao_registry::Error::<Runtime>::NotAuthorized
            );

            let hao_id = setup_hoa(admin.clone(), 10);

            // Creator (registrar) does NOT retain backdoor update access when sys_hao_admin != creator
            assert_noop!(
                HaoRegistry::update_association(
                    RuntimeOrigin::signed(registrar.clone()),
                    hao_id,
                    Some(bvec64(b"Hijacked")),
                    None,
                    None,
                    None,
                    None,
                ),
                pallet_hao_registry::Error::<Runtime>::NotAuthorized
            );

            // Current sys_hao_admin can update
            assert_ok!(HaoRegistry::update_association(
                RuntimeOrigin::signed(admin.clone()),
                hao_id,
                Some(bvec64(b"Oak Ridge Estates")),
                None,
                None,
                None,
                Some(20),
            ));

            // 2-step admin transfer: attacker cannot propose or accept
            assert_noop!(
                HaoRegistry::propose_sys_hao_admin(
                    RuntimeOrigin::signed(attacker.clone()),
                    hao_id,
                    attacker.clone(),
                ),
                pallet_hao_registry::Error::<Runtime>::NotAuthorized
            );
            assert_ok!(HaoRegistry::propose_sys_hao_admin(
                RuntimeOrigin::signed(admin.clone()),
                hao_id,
                new_admin.clone(),
            ));
            assert_noop!(
                HaoRegistry::accept_sys_hao_admin(RuntimeOrigin::signed(attacker.clone()), hao_id),
                pallet_hao_registry::Error::<Runtime>::NotAuthorized
            );
            assert_ok!(HaoRegistry::accept_sys_hao_admin(
                RuntimeOrigin::signed(new_admin.clone()),
                hao_id
            ));

            // Old admin immediately loses access
            assert_noop!(
                HaoRegistry::update_association(
                    RuntimeOrigin::signed(admin),
                    hao_id,
                    Some(bvec64(b"Stale Admin")),
                    None,
                    None,
                    None,
                    None,
                ),
                pallet_hao_registry::Error::<Runtime>::NotAuthorized
            );
        });
    }

    #[test]
    fn credentials_strictly_gated_to_hao_admin_and_preserves_parcel_suspension() {
        new_test_ext().execute_with(|| {
            let admin = account(2);
            let voter = account(3);
            let attacker = account(9);
            let hao_id = setup_hoa(admin.clone(), 10);

            // Attacker cannot mint credentials, register parcels, or revoke
            assert_noop!(
                HaoCredentials::issue_credential(
                    RuntimeOrigin::signed(attacker.clone()),
                    hao_id,
                    101,
                    attacker.clone(),
                    pallet_hao_credentials::CredentialRole::BoardMember,
                    1,
                    None,
                ),
                pallet_hao_credentials::Error::<Runtime>::UnauthorizedIssuer
            );
            assert_noop!(
                HaoCredentials::register_parcel(
                    RuntimeOrigin::signed(attacker.clone()),
                    hao_id,
                    101,
                    [7u8; 32],
                    1,
                ),
                pallet_hao_credentials::Error::<Runtime>::UnauthorizedIssuer
            );

            // Admin registers parcel and suspends it for delinquency
            assert_ok!(HaoCredentials::register_parcel(
                RuntimeOrigin::signed(admin.clone()),
                hao_id,
                101,
                [7u8; 32],
                2,
            ));
            assert_ok!(HaoCredentials::set_parcel_status(
                RuntimeOrigin::signed(admin.clone()),
                hao_id,
                101,
                pallet_hao_credentials::ParcelStatus::SuspendedDelinquency,
            ));

            // Re-registering parcel preserves SuspendedDelinquency status
            assert_ok!(HaoCredentials::register_parcel(
                RuntimeOrigin::signed(admin.clone()),
                hao_id,
                101,
                [8u8; 32],
                3,
            ));
            let parcel = HaoCredentials::parcels(hao_id, 101).unwrap();
            assert_eq!(parcel.status, pallet_hao_credentials::ParcelStatus::SuspendedDelinquency);
            assert_eq!(parcel.voting_weight, 3);

            // Issue, revoke, and prune revoked credentials
            assert_ok!(HaoCredentials::issue_credential(
                RuntimeOrigin::signed(admin.clone()),
                hao_id,
                101,
                voter.clone(),
                pallet_hao_credentials::CredentialRole::Member,
                1,
                None,
            ));
            assert_noop!(
                HaoCredentials::revoke_credential(RuntimeOrigin::signed(attacker), hao_id, 1),
                pallet_hao_credentials::Error::<Runtime>::UnauthorizedIssuer
            );
            assert_ok!(HaoCredentials::revoke_credential(
                RuntimeOrigin::signed(admin.clone()),
                hao_id,
                1,
            ));
            assert_ok!(HaoCredentials::prune_revoked_credentials(
                RuntimeOrigin::signed(admin),
                hao_id,
                voter.clone(),
            ));
            assert!(HaoCredentials::credentials_by_holder(&voter).is_empty());
            assert!(HaoCredentials::credentials(1).unwrap().is_revoked);
        });
    }

    #[test]
    fn referenda_enforces_public_weight_dedup_secret_ballot_cap_and_certification_math() {
        new_test_ext().execute_with(|| {
            let admin = account(2);
            let member = account(3);
            let board_member = account(4);
            let attacker = account(9);
            let hao_id = setup_hoa(admin.clone(), 2);

            // Reject invalid PPM > 1_000_000 and unauthorized track config
            assert_noop!(
                HaoReferenda::set_track_config(
                    RuntimeOrigin::signed(attacker.clone()),
                    hao_id,
                    1,
                    bvec64(b"Advisory"),
                    500_000,
                    500_000,
                    10,
                    pallet_hao_referenda::PrivacyMode::PublicSigned,
                ),
                pallet_hao_referenda::Error::<Runtime>::NotAuthorized
            );
            assert_noop!(
                HaoReferenda::set_track_config(
                    RuntimeOrigin::signed(admin.clone()),
                    hao_id,
                    1,
                    bvec64(b"Advisory"),
                    1_000_001,
                    500_000,
                    10,
                    pallet_hao_referenda::PrivacyMode::PublicSigned,
                ),
                pallet_hao_referenda::Error::<Runtime>::InvalidPpmThreshold
            );

            // Configure Track 1 (PublicSigned), Track 2 (BoardFiduciary), Track 7 (SecretBallot)
            assert_ok!(HaoReferenda::set_track_config(
                RuntimeOrigin::signed(admin.clone()),
                hao_id,
                1,
                bvec64(b"Member Vote"),
                500_000, // 50% quorum
                500_000, // 50% approval
                10,
                pallet_hao_referenda::PrivacyMode::PublicSigned,
            ));
            assert_ok!(HaoReferenda::set_track_config(
                RuntimeOrigin::signed(admin.clone()),
                hao_id,
                2,
                bvec64(b"Board Resolution"),
                500_000,
                500_000,
                10,
                pallet_hao_referenda::PrivacyMode::PublicSigned,
            ));
            assert_ok!(HaoReferenda::set_track_config(
                RuntimeOrigin::signed(admin.clone()),
                hao_id,
                7,
                bvec64(b"Election"),
                500_000,
                500_000,
                10,
                pallet_hao_referenda::PrivacyMode::SecretBallot,
            ));

            // Setup parcels & credentials: member holds BOTH Member + Voter on parcel 10 (weight 3)
            assert_ok!(HaoCredentials::register_parcel(
                RuntimeOrigin::signed(admin.clone()),
                hao_id,
                10,
                [10u8; 32],
                3,
            ));
            assert_ok!(HaoCredentials::issue_credential(
                RuntimeOrigin::signed(admin.clone()),
                hao_id,
                10,
                member.clone(),
                pallet_hao_credentials::CredentialRole::Member,
                1,
                None,
            ));
            assert_ok!(HaoCredentials::issue_credential(
                RuntimeOrigin::signed(admin.clone()),
                hao_id,
                10,
                member.clone(),
                pallet_hao_credentials::CredentialRole::Voter,
                1,
                None,
            ));
            assert_ok!(HaoCredentials::issue_credential(
                RuntimeOrigin::signed(admin.clone()),
                hao_id,
                0,
                board_member.clone(),
                pallet_hao_credentials::CredentialRole::BoardMember,
                1,
                None,
            ));

            // Create Member referendum (#1) and Board referendum (#2) and Secret referendum (#3)
            assert_ok!(HaoReferenda::create_referendum(
                RuntimeOrigin::signed(admin.clone()),
                hao_id,
                1,
                bvec128(b"Budget Vote"),
                [11u8; 32],
                Some(10),
            ));
            assert_ok!(HaoReferenda::create_referendum(
                RuntimeOrigin::signed(admin.clone()),
                hao_id,
                2,
                bvec128(b"Board Motion"),
                [12u8; 32],
                Some(10),
            ));
            assert_ok!(HaoReferenda::create_referendum(
                RuntimeOrigin::signed(admin.clone()),
                hao_id,
                7,
                bvec128(b"Annual Election"),
                [13u8; 32],
                Some(10),
            ));

            // Ineligible attacker cannot vote on Track 1; member votes with deduplicated parcel weight = 3
            assert_noop!(
                HaoReferenda::cast_public_vote(RuntimeOrigin::signed(attacker.clone()), 1, true),
                pallet_hao_referenda::Error::<Runtime>::NotEligibleToVote
            );
            assert_ok!(HaoReferenda::cast_public_vote(
                RuntimeOrigin::signed(member.clone()),
                1,
                true,
            ));
            assert_eq!(HaoReferenda::referenda(1).unwrap().ayes_tally, 3);
            // Sponsored double-vote for same member rejected
            assert_noop!(
                HaoReferenda::cast_public_vote_for(
                    RuntimeOrigin::signed(admin.clone()),
                    1,
                    member.clone(),
                    true,
                ),
                pallet_hao_referenda::Error::<Runtime>::AlreadyVoted
            );

            // Track 2 (BoardFiduciary): member rejected, board_member sponsored via cast_public_vote_for gets fixed weight = 1
            assert_noop!(
                HaoReferenda::cast_public_vote(RuntimeOrigin::signed(member.clone()), 2, true),
                pallet_hao_referenda::Error::<Runtime>::NotEligibleToVote
            );
            assert_ok!(HaoReferenda::cast_public_vote_for(
                RuntimeOrigin::signed(admin.clone()),
                2,
                board_member.clone(),
                true,
            ));
            assert_eq!(HaoReferenda::referenda(2).unwrap().ayes_tally, 1);

            // Secret ballot: attacker rejected, commitment reuse rejected, cap at total_parcels=2 enforced
            assert_noop!(
                HaoReferenda::cast_secret_ballot(
                    RuntimeOrigin::signed(attacker.clone()),
                    3,
                    [1u8; 32],
                    [2u8; 32],
                ),
                pallet_hao_referenda::Error::<Runtime>::NotAuthorized
            );
            assert_ok!(HaoReferenda::cast_secret_ballot(
                RuntimeOrigin::signed(admin.clone()),
                3,
                [1u8; 32],
                [2u8; 32],
            ));
            assert_noop!(
                HaoReferenda::cast_secret_ballot(
                    RuntimeOrigin::signed(admin.clone()),
                    3,
                    [3u8; 32],
                    [2u8; 32], // duplicate commitment
                ),
                pallet_hao_referenda::Error::<Runtime>::CommitmentAlreadyUsed
            );
            assert_ok!(HaoReferenda::cast_secret_ballot(
                RuntimeOrigin::signed(admin.clone()),
                3,
                [3u8; 32],
                [4u8; 32],
            ));
            assert_noop!(
                HaoReferenda::cast_secret_ballot(
                    RuntimeOrigin::signed(admin.clone()),
                    3,
                    [5u8; 32],
                    [6u8; 32], // exceeds total_parcels=2
                ),
                pallet_hao_referenda::Error::<Runtime>::BallotCapExceeded
            );

            // Premature certification rejected while VotingOpen
            assert_noop!(
                HaoReferenda::certify_referendum(
                    RuntimeOrigin::signed(admin.clone()),
                    3,
                    2,
                    0,
                    0,
                    true,
                ),
                pallet_hao_referenda::Error::<Runtime>::VotingStillActive
            );

            // Advance past voting_ends_at (block 1 + 10 = 11 -> block 12)
            System::set_block_number(12);
            // Lying about `passed = true` when ayes < nays rejected
            assert_noop!(
                HaoReferenda::certify_referendum(
                    RuntimeOrigin::signed(admin.clone()),
                    3,
                    0,
                    2,
                    0,
                    true,
                ),
                pallet_hao_referenda::Error::<Runtime>::TallyValidationFailed
            );
            assert_ok!(HaoReferenda::certify_referendum(
                RuntimeOrigin::signed(admin.clone()),
                3,
                2,
                0,
                0,
                true,
            ));
            // Permanent finality lock
            assert_noop!(
                HaoReferenda::certify_referendum(
                    RuntimeOrigin::signed(admin),
                    3,
                    0,
                    2,
                    0,
                    false,
                ),
                pallet_hao_referenda::Error::<Runtime>::AlreadyCertified
            );
        });
    }

    #[test]
    fn audit_records_and_proxy_hao_relayer_allowlist_enforced() {
        new_test_ext().execute_with(|| {
            let cold_admin = account(2);
            let relayer = account(3);
            let attacker = account(9);
            let hao_id = setup_hoa(cold_admin.clone(), 10);

            // Attacker cannot anchor or supersede records
            assert_noop!(
                HaoAuditRecords::anchor_record(
                    RuntimeOrigin::signed(attacker.clone()),
                    hao_id,
                    [1u8; 32],
                    [2u8; 32],
                    pallet_hao_audit_records::DocumentCategory::MeetingMinutes,
                    bvec128(b"ipfs://test"),
                ),
                pallet_hao_audit_records::Error::<Runtime>::NotAuthorized
            );

            // Cold admin delegates ProxyType::HaoRelayer to hot relayer
            assert_ok!(Proxy::add_proxy(
                RuntimeOrigin::signed(cold_admin.clone()),
                relayer.clone().into(),
                ProxyType::HaoRelayer,
                0,
            ));

            // Allowed via HaoRelayer proxy: anchor_record & update_association
            let anchor_call = RuntimeCall::HaoAuditRecords(pallet_hao_audit_records::Call::anchor_record {
                hao_id,
                record_id: [1u8; 32],
                document_hash: [2u8; 32],
                category: pallet_hao_audit_records::DocumentCategory::MeetingMinutes,
                storage_uri: bvec128(b"ipfs://test"),
            });
            assert!(ProxyType::HaoRelayer.filter(&anchor_call));
            assert_ok!(Proxy::proxy(
                RuntimeOrigin::signed(relayer.clone()),
                cold_admin.clone().into(),
                None,
                alloc::boxed::Box::new(anchor_call),
            ));

            let update_call = RuntimeCall::HaoRegistry(pallet_hao_registry::Call::update_association {
                hao_id,
                name: Some(bvec64(b"Updated via Proxy")),
                jurisdiction: None,
                bylaws_hash: None,
                ccr_hash: None,
                total_parcels: None,
            });
            assert!(ProxyType::HaoRelayer.filter(&update_call));

            // Explicitly DENIED via HaoRelayer proxy:
            let propose_admin_call = RuntimeCall::HaoRegistry(
                pallet_hao_registry::Call::propose_sys_hao_admin {
                    hao_id,
                    new_admin: attacker.clone(),
                },
            );
            let add_proxy_call = RuntimeCall::Proxy(pallet_proxy::Call::add_proxy {
                delegate: attacker.clone().into(),
                proxy_type: ProxyType::Any,
                delay: 0,
            });
            let transfer_call = RuntimeCall::Balances(pallet_balances::Call::transfer_keep_alive {
                dest: attacker.into(),
                value: UNIT,
            });
            let sudo_call = RuntimeCall::Sudo(pallet_sudo::Call::sudo {
                call: alloc::boxed::Box::new(update_call),
            });

            assert!(!ProxyType::HaoRelayer.filter(&propose_admin_call));
            assert!(!ProxyType::HaoRelayer.filter(&add_proxy_call));
            assert!(!ProxyType::HaoRelayer.filter(&transfer_call));
            assert!(!ProxyType::HaoRelayer.filter(&sudo_call));
        });
    }
}
