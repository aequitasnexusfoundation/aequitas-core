import {Entity as Entity_, Column as Column_, PrimaryColumn as PrimaryColumn_, ManyToOne as ManyToOne_, Index as Index_, Relation as Relation_, StringColumn as StringColumn_, IntColumn as IntColumn_, DateTimeColumn as DateTimeColumn_} from "@subsquid/typeorm-store"
import {Referendum} from "./referendum.model"

@Entity_()
export class SecretBallotRecord {
    constructor(props?: Partial<SecretBallotRecord>) {
        Object.assign(this, props)
    }

    @PrimaryColumn_()
    id!: string

    @Index_("idx_secret_ballot_record_referendum_6f6e9219")
    @ManyToOne_(() => Referendum, {nullable: true})
    referendum!: Relation_<Referendum>

    @Index_("idx_secret_ballot_record_nullifier_47a5f95d")
    @StringColumn_({nullable: false})
    nullifier!: string

    @Index_("idx_secret_ballot_record_commitment_1f66cdc3")
    @StringColumn_({nullable: false})
    commitment!: string

    @StringColumn_({nullable: true})
    extrinsicHash!: string | undefined | null

    @Index_("idx_secret_ballot_record_block_number_5b67b03e")
    @IntColumn_({nullable: false})
    blockNumber!: number

    @Index_("idx_secret_ballot_record_timestamp_cdde98b8")
    @DateTimeColumn_({nullable: false})
    timestamp!: Date
}
