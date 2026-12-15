import {Entity as Entity_, Column as Column_, PrimaryColumn as PrimaryColumn_, ManyToOne as ManyToOne_, Index as Index_, Relation as Relation_, StringColumn as StringColumn_, IntColumn as IntColumn_, DateTimeColumn as DateTimeColumn_} from "@subsquid/typeorm-store"
import {Parcel} from "./parcel.model"

@Entity_()
export class ParcelStateChange {
    constructor(props?: Partial<ParcelStateChange>) {
        Object.assign(this, props)
    }

    @PrimaryColumn_()
    id!: string

    @Index_("idx_parcel_state_change_parcel_27b609d0")
    @ManyToOne_(() => Parcel, {nullable: true})
    parcel!: Relation_<Parcel>

    @Index_("idx_parcel_state_change_change_type_24b3c267")
    @StringColumn_({nullable: false})
    changeType!: string

    @StringColumn_({nullable: true})
    previousValue!: string | undefined | null

    @StringColumn_({nullable: true})
    newValue!: string | undefined | null

    @Index_("idx_parcel_state_change_caller_7f5ff5e1")
    @StringColumn_({nullable: false})
    caller!: string

    @StringColumn_({nullable: true})
    extrinsicHash!: string | undefined | null

    @Index_("idx_parcel_state_change_block_number_72dbf460")
    @IntColumn_({nullable: false})
    blockNumber!: number

    @Index_("idx_parcel_state_change_timestamp_bacc762e")
    @DateTimeColumn_({nullable: false})
    timestamp!: Date
}
