import {
  BlockHeader,
  DataHandlerContext,
  SubstrateBatchProcessor,
  SubstrateBatchProcessorFields,
  Event as _Event,
  Call as _Call,
  Extrinsic as _Extrinsic,
} from '@subsquid/substrate-processor'

const rpcUrl = process.env.RPC_ENDPOINT || 'http://127.0.0.1:9944'

export const processor = new SubstrateBatchProcessor()
  .setRpcEndpoint({
    url: rpcUrl,
    rateLimit: 100,
  })
  .addEvent({
    name: [
      'HaoRegistry.AssociationRegistered',
      'HaoRegistry.AssociationUpdated',
      'HaoCredentials.ParcelRegistered',
      'HaoCredentials.CredentialIssued',
      'HaoCredentials.CredentialRevoked',
      'HaoReferenda.ReferendumCreated',
      'HaoReferenda.TrackConfigUpdated',
      'HaoReferenda.VoteCast',
      'HaoReferenda.SecretBallotCast',
      'HaoReferenda.ReferendumClosed',
      'HaoReferenda.ReferendumCertified',
      'HaoReferenda.DelegateInstructionAnchored',
      'HaoReferenda.DelegateBallotCommitted',
      'HaoAuditRecords.RecordAnchored',
      'HaoAuditRecords.RecordSuperseded',
    ],
    extrinsic: true,
  })
  .setFields({
    event: {
      args: true,
    },
    extrinsic: {
      hash: true,
    },
    block: {
      timestamp: true,
    },
  })

export type Fields = SubstrateBatchProcessorFields<typeof processor>
export type Block = BlockHeader<Fields>
export type Event = _Event<Fields>
export type Call = _Call<Fields>
export type Extrinsic = _Extrinsic<Fields>
export type ProcessorContext<Store> = DataHandlerContext<Store, Fields>
