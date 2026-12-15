import {Entity as Entity_, Column as Column_, PrimaryColumn as PrimaryColumn_, ManyToOne as ManyToOne_, Index as Index_, Relation as Relation_, StringColumn as StringColumn_, IntColumn as IntColumn_, DateTimeColumn as DateTimeColumn_} from "@subsquid/typeorm-store"
import {Association} from "./association.model"

@Entity_()
export class Document {
    constructor(props?: Partial<Document>) {
        Object.assign(this, props)
    }

    @PrimaryColumn_()
    id!: string

    @Index_("idx_document_association_0a80f4e1")
    @ManyToOne_(() => Association, {nullable: true})
    association!: Relation_<Association>

    @Index_("idx_document_doc_type_2d2e2832")
    @StringColumn_({nullable: false})
    docType!: string

    @Index_("idx_document_content_hash_2f135ce4")
    @StringColumn_({nullable: false})
    contentHash!: string

    @StringColumn_({nullable: true})
    storageUri!: string | undefined | null

    @Index_("idx_document_uploaded_by_cc112a4e")
    @StringColumn_({nullable: false})
    uploadedBy!: string

    @Index_("idx_document_block_number_5ce04e89")
    @IntColumn_({nullable: false})
    blockNumber!: number

    @Index_("idx_document_timestamp_4b3149f3")
    @DateTimeColumn_({nullable: false})
    timestamp!: Date
}
