import {Entity as Entity_, Column as Column_, PrimaryColumn as PrimaryColumn_, IntColumn as IntColumn_, Index as Index_, StringColumn as StringColumn_, DateTimeColumn as DateTimeColumn_, OneToMany as OneToMany_, Relation as Relation_} from "@subsquid/typeorm-store"
import {Document} from "./document.model"
import {Referendum} from "./referendum.model"
import {Parcel} from "./parcel.model"
import {Credential} from "./credential.model"
import {StateChangeEvent} from "./stateChangeEvent.model"

@Entity_()
export class Association {
    constructor(props?: Partial<Association>) {
        Object.assign(this, props)
    }

    /**
     * HAO / Association ID
     */
    @PrimaryColumn_()
    id!: string

    @Index_("idx_association_hao_id_65557755")
    @IntColumn_({nullable: false})
    haoId!: number

    @Index_("idx_association_name_81ce51fc")
    @StringColumn_({nullable: false})
    name!: string

    @StringColumn_({nullable: false})
    jurisdiction!: string

    @StringColumn_({nullable: false})
    bylawsHash!: string

    @StringColumn_({nullable: false})
    ccrHash!: string

    @IntColumn_({nullable: false})
    totalParcels!: number

    @Index_("idx_association_creator_397b85f0")
    @StringColumn_({nullable: false})
    creator!: string

    @Index_("idx_association_created_at_block_f4a08982")
    @IntColumn_({nullable: false})
    createdAtBlock!: number

    @Index_("idx_association_created_at_timestamp_bb824cd0")
    @DateTimeColumn_({nullable: false})
    createdAtTimestamp!: Date

    @OneToMany_(() => Document, e => e.association)
    documents!: Relation_<Document[]>

    @OneToMany_(() => Referendum, e => e.association)
    referenda!: Relation_<Referendum[]>

    @OneToMany_(() => Parcel, e => e.association)
    parcels!: Relation_<Parcel[]>

    @OneToMany_(() => Credential, e => e.association)
    credentials!: Relation_<Credential[]>

    @OneToMany_(() => StateChangeEvent, e => e.association)
    stateChanges!: Relation_<StateChangeEvent[]>
}
