import {Entity as Entity_, Column as Column_, PrimaryColumn as PrimaryColumn_, IntColumn as IntColumn_, Index as Index_, ManyToOne as ManyToOne_, Relation as Relation_, StringColumn as StringColumn_, DateTimeColumn as DateTimeColumn_} from "@subsquid/typeorm-store"
import {Referendum} from "./referendum.model"

@Entity_()
export class DelegateInstructionRecord {
    constructor(props?: Partial<DelegateInstructionRecord>) {
        Object.assign(this, props)
    }

    /**
     * Format: masterReferendumId-subHaoId
     */
    @PrimaryColumn_()
    id!: string

    @Index_("idx_delegate_instruction_record_master_referendum_id_89e7376f")
    @IntColumn_({nullable: false})
    masterReferendumId!: number

    @Index_("idx_delegate_instruction_record_sub_hao_id_ac8497e4")
    @IntColumn_({nullable: false})
    subHaoId!: number

    @Index_("idx_delegate_instruction_record_referendum_edb73f8c")
    @ManyToOne_(() => Referendum, {nullable: true})
    referendum!: Relation_<Referendum> | undefined | null

    @Index_("idx_delegate_instruction_record_manifest_hash_1bdbee6d")
    @StringColumn_({nullable: false})
    manifestHash!: string

    @IntColumn_({nullable: false})
    turnoutCount!: number

    @IntColumn_({nullable: false})
    totalEligible!: number

    @StringColumn_({nullable: true})
    extrinsicHash!: string | undefined | null

    @Index_("idx_delegate_instruction_record_block_number_4db18794")
    @IntColumn_({nullable: false})
    blockNumber!: number

    @Index_("idx_delegate_instruction_record_timestamp_87d7487a")
    @DateTimeColumn_({nullable: false})
    timestamp!: Date
}
