import {Entity as Entity_, Column as Column_, PrimaryColumn as PrimaryColumn_, IntColumn as IntColumn_, Index as Index_, ManyToOne as ManyToOne_, Relation as Relation_, StringColumn as StringColumn_, DateTimeColumn as DateTimeColumn_} from "@subsquid/typeorm-store"
import {Association} from "./association.model"

@Entity_()
export class StateChangeEvent {
    constructor(props?: Partial<StateChangeEvent>) {
        Object.assign(this, props)
    }

    @PrimaryColumn_()
    id!: string

    @Index_("idx_state_change_event_hao_id_d2951359")
    @IntColumn_({nullable: false})
    haoId!: number

    @Index_("idx_state_change_event_association_7e605c08")
    @ManyToOne_(() => Association, {nullable: true})
    association!: Relation_<Association>

    @Index_("idx_state_change_event_pallet_125c307c")
    @StringColumn_({nullable: false})
    pallet!: string

    @Index_("idx_state_change_event_event_name_2bf20682")
    @StringColumn_({nullable: false})
    eventName!: string

    @Index_("idx_state_change_event_subject_type_75ca751b")
    @StringColumn_({nullable: false})
    subjectType!: string

    @Index_("idx_state_change_event_subject_id_00835512")
    @StringColumn_({nullable: false})
    subjectId!: string

    @Index_("idx_state_change_event_caller_a056266e")
    @StringColumn_({nullable: false})
    caller!: string

    @StringColumn_({nullable: false})
    description!: string

    @StringColumn_({nullable: true})
    detailsJson!: string | undefined | null

    @StringColumn_({nullable: true})
    extrinsicHash!: string | undefined | null

    @Index_("idx_state_change_event_block_number_19634360")
    @IntColumn_({nullable: false})
    blockNumber!: number

    @Index_("idx_state_change_event_timestamp_6e39bab5")
    @DateTimeColumn_({nullable: false})
    timestamp!: Date
}
