import {Entity as Entity_, Column as Column_, PrimaryColumn as PrimaryColumn_, BigIntColumn as BigIntColumn_, Index as Index_, IntColumn as IntColumn_, ManyToOne as ManyToOne_, Relation as Relation_, StringColumn as StringColumn_, DateTimeColumn as DateTimeColumn_, OneToMany as OneToMany_} from "@subsquid/typeorm-store"
import {Association} from "./association.model"
import {ParcelStateChange} from "./parcelStateChange.model"

@Entity_()
export class Parcel {
    constructor(props?: Partial<Parcel>) {
        Object.assign(this, props)
    }

    /**
     * Format: haoId-parcelId
     */
    @PrimaryColumn_()
    id!: string

    @Index_("idx_parcel_parcel_id_e1b3687e")
    @BigIntColumn_({nullable: false})
    parcelId!: bigint

    @Index_("idx_parcel_hao_id_99d9a2f7")
    @IntColumn_({nullable: false})
    haoId!: number

    @Index_("idx_parcel_association_046c4f8f")
    @ManyToOne_(() => Association, {nullable: true})
    association!: Relation_<Association>

    @Index_("idx_parcel_registered_by_9c8d06c0")
    @StringColumn_({nullable: false})
    registeredBy!: string

    @Index_("idx_parcel_voting_weight_99e0f2f3")
    @IntColumn_({nullable: false})
    votingWeight!: number

    @Index_("idx_parcel_status_f282fbd7")
    @StringColumn_({nullable: false})
    status!: string

    @Index_("idx_parcel_created_at_block_c224ecbd")
    @IntColumn_({nullable: false})
    createdAtBlock!: number

    @Index_("idx_parcel_created_at_timestamp_c544ba15")
    @DateTimeColumn_({nullable: false})
    createdAtTimestamp!: Date

    @Index_("idx_parcel_updated_at_block_f8c891e7")
    @IntColumn_({nullable: false})
    updatedAtBlock!: number

    @Index_("idx_parcel_updated_at_timestamp_a70e76a0")
    @DateTimeColumn_({nullable: false})
    updatedAtTimestamp!: Date

    @OneToMany_(() => ParcelStateChange, e => e.parcel)
    history!: Relation_<ParcelStateChange[]>
}
