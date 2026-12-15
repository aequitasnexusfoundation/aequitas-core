import {Entity as Entity_, Column as Column_, PrimaryColumn as PrimaryColumn_, IntColumn as IntColumn_, Index as Index_, ManyToOne as ManyToOne_, Relation as Relation_, StringColumn as StringColumn_, DateTimeColumn as DateTimeColumn_, BigIntColumn as BigIntColumn_, BooleanColumn as BooleanColumn_, OneToMany as OneToMany_} from "@subsquid/typeorm-store"
import {Association} from "./association.model"
import {VoteRecord} from "./voteRecord.model"
import {SecretBallotRecord} from "./secretBallotRecord.model"
import {DelegateInstructionRecord} from "./delegateInstructionRecord.model"
import {DelegateBallotRecord} from "./delegateBallotRecord.model"

@Entity_()
export class Referendum {
    constructor(props?: Partial<Referendum>) {
        Object.assign(this, props)
    }

    /**
     * Format: haoId-referendumId
     */
    @PrimaryColumn_()
    id!: string

    @Index_("idx_referendum_referendum_id_384ee89f")
    @IntColumn_({nullable: false})
    referendumId!: number

    @Index_("idx_referendum_hao_id_cf083a65")
    @IntColumn_({nullable: false})
    haoId!: number

    @Index_("idx_referendum_association_13a3a23b")
    @ManyToOne_(() => Association, {nullable: true})
    association!: Relation_<Association>

    @Index_("idx_referendum_track_id_48ed9098")
    @IntColumn_({nullable: false})
    trackId!: number

    @Index_("idx_referendum_title_a9650578")
    @StringColumn_({nullable: false})
    title!: string

    @Index_("idx_referendum_status_24792806")
    @StringColumn_({nullable: false})
    status!: string

    @Index_("idx_referendum_submitter_3fca5094")
    @StringColumn_({nullable: false})
    submitter!: string

    @Index_("idx_referendum_created_at_block_b964226c")
    @IntColumn_({nullable: false})
    createdAtBlock!: number

    @Index_("idx_referendum_created_at_timestamp_4c25f6db")
    @DateTimeColumn_({nullable: false})
    createdAtTimestamp!: Date

    @Index_("idx_referendum_voting_ends_at_cc609e4e")
    @BigIntColumn_({nullable: false})
    votingEndsAt!: bigint

    @BigIntColumn_({nullable: false})
    ayesTally!: bigint

    @BigIntColumn_({nullable: false})
    naysTally!: bigint

    @BigIntColumn_({nullable: false})
    abstainTally!: bigint

    @IntColumn_({nullable: false})
    totalVotes!: number

    @BooleanColumn_({nullable: true})
    passed!: boolean | undefined | null

    @IntColumn_({nullable: true})
    certifiedAtBlock!: number | undefined | null

    @DateTimeColumn_({nullable: true})
    certifiedAtTimestamp!: Date | undefined | null

    @OneToMany_(() => VoteRecord, e => e.referendum)
    votes!: Relation_<VoteRecord[]>

    @OneToMany_(() => SecretBallotRecord, e => e.referendum)
    secretBallots!: Relation_<SecretBallotRecord[]>

    @OneToMany_(() => DelegateInstructionRecord, e => e.referendum)
    delegateInstructions!: Relation_<DelegateInstructionRecord[]>

    @OneToMany_(() => DelegateBallotRecord, e => e.referendum)
    delegateBallots!: Relation_<DelegateBallotRecord[]>
}
