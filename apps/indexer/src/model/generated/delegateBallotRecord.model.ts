import {Entity as Entity_, Column as Column_, PrimaryColumn as PrimaryColumn_, IntColumn as IntColumn_, Index as Index_, ManyToOne as ManyToOne_, Relation as Relation_, StringColumn as StringColumn_, BigIntColumn as BigIntColumn_, BooleanColumn as BooleanColumn_, DateTimeColumn as DateTimeColumn_} from "@subsquid/typeorm-store"
import {Referendum} from "./referendum.model"

@Entity_()
export class DelegateBallotRecord {
    constructor(props?: Partial<DelegateBallotRecord>) {
        Object.assign(this, props)
    }

    /**
     * Format: masterReferendumId-subHaoId
     */
    @PrimaryColumn_()
    id!: string

    @Index_("idx_delegate_ballot_record_master_referendum_id_c4da2a5e")
    @IntColumn_({nullable: false})
    masterReferendumId!: number

    @Index_("idx_delegate_ballot_record_sub_hao_id_ee79861d")
    @IntColumn_({nullable: false})
    subHaoId!: number

    @Index_("idx_delegate_ballot_record_referendum_c9d1dcaf")
    @ManyToOne_(() => Referendum, {nullable: true})
    referendum!: Relation_<Referendum> | undefined | null

    @Index_("idx_delegate_ballot_record_representative_b892e732")
    @StringColumn_({nullable: false})
    representative!: string

    @Index_("idx_delegate_ballot_record_delegate_ballot_hash_7d1d3d70")
    @StringColumn_({nullable: false})
    delegateBallotHash!: string

    @BigIntColumn_({nullable: false})
    votingWeight!: bigint

    @Index_("idx_delegate_ballot_record_is_compliant_29315ca5")
    @BooleanColumn_({nullable: false})
    isCompliant!: boolean

    @StringColumn_({nullable: true})
    extrinsicHash!: string | undefined | null

    @Index_("idx_delegate_ballot_record_block_number_6fdbbcc6")
    @IntColumn_({nullable: false})
    blockNumber!: number

    @Index_("idx_delegate_ballot_record_timestamp_009fc494")
    @DateTimeColumn_({nullable: false})
    timestamp!: Date
}
