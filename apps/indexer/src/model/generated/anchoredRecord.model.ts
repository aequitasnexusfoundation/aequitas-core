import {Entity as Entity_, Column as Column_, PrimaryColumn as PrimaryColumn_, IntColumn as IntColumn_, Index as Index_, StringColumn as StringColumn_, BooleanColumn as BooleanColumn_, DateTimeColumn as DateTimeColumn_} from "@subsquid/typeorm-store"

@Entity_()
export class AnchoredRecord {
    constructor(props?: Partial<AnchoredRecord>) {
        Object.assign(this, props)
    }

    @PrimaryColumn_()
    id!: string

    @Index_("idx_anchored_record_hao_id_c28f6e19")
    @IntColumn_({nullable: false})
    haoId!: number

    @Index_("idx_anchored_record_record_id_69f6ca13")
    @StringColumn_({nullable: false})
    recordId!: string

    @Index_("idx_anchored_record_document_hash_74cdb2bd")
    @StringColumn_({nullable: false})
    documentHash!: string

    @Index_("idx_anchored_record_category_eaffba73")
    @StringColumn_({nullable: false})
    category!: string

    @Index_("idx_anchored_record_submitter_8ad7bc45")
    @StringColumn_({nullable: false})
    submitter!: string

    @StringColumn_({nullable: true})
    supersededByRecordId!: string | undefined | null

    @Index_("idx_anchored_record_is_superseded_5e0b1162")
    @BooleanColumn_({nullable: false})
    isSuperseded!: boolean

    @StringColumn_({nullable: true})
    extrinsicHash!: string | undefined | null

    @Index_("idx_anchored_record_block_number_6e3ffd22")
    @IntColumn_({nullable: false})
    blockNumber!: number

    @Index_("idx_anchored_record_timestamp_a691949e")
    @DateTimeColumn_({nullable: false})
    timestamp!: Date
}
