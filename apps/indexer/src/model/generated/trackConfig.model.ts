import {Entity as Entity_, Column as Column_, PrimaryColumn as PrimaryColumn_, IntColumn as IntColumn_, Index as Index_, StringColumn as StringColumn_, DateTimeColumn as DateTimeColumn_} from "@subsquid/typeorm-store"

@Entity_()
export class TrackConfig {
    constructor(props?: Partial<TrackConfig>) {
        Object.assign(this, props)
    }

    /**
     * Format: haoId-trackId
     */
    @PrimaryColumn_()
    id!: string

    @Index_("idx_track_config_hao_id_c88e1b9b")
    @IntColumn_({nullable: false})
    haoId!: number

    @Index_("idx_track_config_track_id_55a308c8")
    @IntColumn_({nullable: false})
    trackId!: number

    @Index_("idx_track_config_name_0af8b2b3")
    @StringColumn_({nullable: false})
    name!: string

    @Index_("idx_track_config_min_quorum_ppm_7317c16b")
    @IntColumn_({nullable: false})
    minQuorumPpm!: number

    @Index_("idx_track_config_min_approval_ppm_2dfec699")
    @IntColumn_({nullable: false})
    minApprovalPpm!: number

    @Index_("idx_track_config_voting_period_blocks_4949f79c")
    @IntColumn_({nullable: false})
    votingPeriodBlocks!: number

    @Index_("idx_track_config_privacy_mode_cbd1aca2")
    @StringColumn_({nullable: false})
    privacyMode!: string

    @Index_("idx_track_config_updated_at_block_4d8ee1bb")
    @IntColumn_({nullable: false})
    updatedAtBlock!: number

    @Index_("idx_track_config_updated_at_timestamp_e4ad9af4")
    @DateTimeColumn_({nullable: false})
    updatedAtTimestamp!: Date
}
