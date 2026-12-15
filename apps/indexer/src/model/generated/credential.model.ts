import {Entity as Entity_, Column as Column_, PrimaryColumn as PrimaryColumn_, BigIntColumn as BigIntColumn_, Index as Index_, IntColumn as IntColumn_, ManyToOne as ManyToOne_, Relation as Relation_, StringColumn as StringColumn_, DateTimeColumn as DateTimeColumn_} from "@subsquid/typeorm-store"
import {Association} from "./association.model"
import {Parcel} from "./parcel.model"

@Entity_()
export class Credential {
    constructor(props?: Partial<Credential>) {
        Object.assign(this, props)
    }

    /**
     * Format: haoId-credentialId
     */
    @PrimaryColumn_()
    id!: string

    @Index_("idx_credential_credential_id_982e1bfe")
    @BigIntColumn_({nullable: false})
    credentialId!: bigint

    @Index_("idx_credential_hao_id_3b775329")
    @IntColumn_({nullable: false})
    haoId!: number

    @Index_("idx_credential_association_3fa860ac")
    @ManyToOne_(() => Association, {nullable: true})
    association!: Relation_<Association>

    @Index_("idx_credential_parcel_ff8b9627")
    @ManyToOne_(() => Parcel, {nullable: true})
    parcel!: Relation_<Parcel> | undefined | null

    @Index_("idx_credential_holder_853cba22")
    @StringColumn_({nullable: false})
    holder!: string

    @Index_("idx_credential_role_168427a0")
    @StringColumn_({nullable: false})
    role!: string

    @Index_("idx_credential_voting_weight_156a422a")
    @IntColumn_({nullable: false})
    votingWeight!: number

    @Index_("idx_credential_status_9ce03b47")
    @StringColumn_({nullable: false})
    status!: string

    @Index_("idx_credential_issued_by_3fe9e8c1")
    @StringColumn_({nullable: false})
    issuedBy!: string

    @StringColumn_({nullable: true})
    revokedBy!: string | undefined | null

    @BigIntColumn_({nullable: true})
    expiresAt!: bigint | undefined | null

    @Index_("idx_credential_created_at_block_e4c1c6f2")
    @IntColumn_({nullable: false})
    createdAtBlock!: number

    @Index_("idx_credential_created_at_timestamp_e6bcbd8b")
    @DateTimeColumn_({nullable: false})
    createdAtTimestamp!: Date

    @IntColumn_({nullable: true})
    revokedAtBlock!: number | undefined | null

    @DateTimeColumn_({nullable: true})
    revokedAtTimestamp!: Date | undefined | null
}
