import {Entity as Entity_, Column as Column_, PrimaryColumn as PrimaryColumn_, ManyToOne as ManyToOne_, Index as Index_, Relation as Relation_, StringColumn as StringColumn_, BooleanColumn as BooleanColumn_, BigIntColumn as BigIntColumn_, IntColumn as IntColumn_, DateTimeColumn as DateTimeColumn_} from "@subsquid/typeorm-store"
import {Referendum} from "./referendum.model"

@Entity_()
export class VoteRecord {
    constructor(props?: Partial<VoteRecord>) {
        Object.assign(this, props)
    }

    @PrimaryColumn_()
    id!: string

    @Index_("idx_vote_record_referendum_92af8b2a")
    @ManyToOne_(() => Referendum, {nullable: true})
    referendum!: Relation_<Referendum>

    @Index_("idx_vote_record_voter_d3697980")
    @StringColumn_({nullable: false})
    voter!: string

    @Index_("idx_vote_record_vote_57379a9d")
    @BooleanColumn_({nullable: false})
    vote!: boolean

    @BigIntColumn_({nullable: false})
    weight!: bigint

    @StringColumn_({nullable: true})
    extrinsicHash!: string | undefined | null

    @Index_("idx_vote_record_block_number_bddd7575")
    @IntColumn_({nullable: false})
    blockNumber!: number

    @Index_("idx_vote_record_timestamp_6122818d")
    @DateTimeColumn_({nullable: false})
    timestamp!: Date
}
