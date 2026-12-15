// @ts-ignore
import { Client } from 'pg'
import { TypeormDatabase } from '@subsquid/typeorm-store'
import { processor } from './processor'
import {
  Association,
  Document,
  Parcel,
  ParcelStateChange,
  Credential,
  TrackConfig,
  Referendum,
  VoteRecord,
  SecretBallotRecord,
  DelegateInstructionRecord,
  DelegateBallotRecord,
  AnchoredRecord,
  StateChangeEvent,
} from './model'

const dbSchema = process.env.DB_SCHEMA || 'squid'

function parseString(val: any): string {
  if (val === null || val === undefined) return ''
  if (typeof val === 'string') {
    if (val.startsWith('0x')) {
      try {
        const decoded = Buffer.from(val.slice(2), 'hex').toString('utf8').replace(/\0/g, '')
        if (decoded && !/[\x00-\x08\x0E-\x1F]/.test(decoded)) return decoded
      } catch {}
    }
    return val
  }
  if (typeof val === 'object') {
    if (val.__kind) return String(val.__kind)
    if (val.type) return String(val.type)
    if (val.name) return String(val.name)
    if (val.value && typeof val.value === 'string') return String(val.value)
    const keys = Object.keys(val)
    if (keys.length > 0 && keys[0] !== '0') return keys[0]
  }
  return String(val)
}

function parseCategory(val: any): string {
  if (!val) return 'GoverningDocument'
  const parsed = parseString(val)
  if (!parsed || parsed === '[object Object]') return 'GoverningDocument'
  return parsed
}

function parseHash(val: any): string {
  if (!val) return ''
  if (typeof val === 'string') return val
  if (Array.isArray(val)) {
    return '0x' + Buffer.from(val).toString('hex')
  }
  return String(val)
}

function parseAccountId(val: any): string {
  if (!val) return ''
  if (typeof val === 'string') return val
  if (typeof val === 'object') {
    if (val.Id) return String(val.Id)
    if (val.id) return String(val.id)
  }
  return String(val)
}

async function syncPruneAndForkGuard(rpcUrl: string, dbUrl: string, schema: string): Promise<number | undefined> {
  // 1. Check if explicit START_BLOCK is provided
  if (process.env.START_BLOCK) {
    return parseInt(process.env.START_BLOCK, 10)
  }

  // 2. Check for chain reset/fork in database status
  try {
    const cleanDbUrl = dbUrl.replace('sslmode=require', 'sslmode=no-verify')
    const client = new Client({ connectionString: cleanDbUrl, ssl: { rejectUnauthorized: false } })
    await client.connect()
    try {
      const res = await client.query(`SELECT height, hash FROM ${schema}.status WHERE id = 0 LIMIT 1`)
      if (res.rows.length > 0 && res.rows[0].height > 0) {
        const storedHeight = res.rows[0].height
        const storedHash = res.rows[0].hash
        const blockHashRes = await fetch(rpcUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: 1, jsonrpc: '2.0', method: 'chain_getBlockHash', params: [storedHeight] }),
        })
        const blockHashData: any = await blockHashRes.json()
        const chainHash = blockHashData?.result
        if (chainHash && chainHash !== storedHash) {
          console.warn(`[Indexer] Detected chain reset! Stored block #${storedHeight} (${storedHash}) does not match chain hash (${chainHash}). Resetting indexer state...`)
          await client.query(`TRUNCATE ${schema}.status, ${schema}.hot_block, ${schema}.hot_change_log CASCADE`)
        }
      }

      // Ensure squid_processor compatibility views exist so @subsquid/graphql-server's
      // hardcoded `squidStatus` query (squid_processor.status / squid_processor.hot_block)
      // resolves cleanly when the processor stores state in a custom DB_SCHEMA (e.g. `squid`).
      if (schema !== 'squid_processor') {
        try {
          await client.query(`CREATE SCHEMA IF NOT EXISTS squid_processor;`)
          await client.query(`CREATE OR REPLACE VIEW squid_processor.status AS SELECT * FROM ${schema}.status;`)
          await client.query(`CREATE OR REPLACE VIEW squid_processor.hot_block AS SELECT * FROM ${schema}.hot_block;`)
        } catch (e: any) {
          console.warn('[Indexer] Could not ensure squid_processor status views:', e.message)
        }
      }

      // Pre-sync known associations from public.associations into squid.association
      try {
        await client.query(`
          INSERT INTO ${schema}.association (id, hao_id, name, jurisdiction, bylaws_hash, ccr_hash, total_parcels, creator, created_at_block, created_at_timestamp)
          SELECT
            a."haoId"::text,
            a."haoId",
            a.name,
            COALESCE(a."jurisdictionTag", 'Florida (Ch. 720 / Ch. 718)'),
            COALESCE(NULLIF(a."bylawsHash", ''), '0x'),
            COALESCE(NULLIF(a."ccrHash", ''), '0x'),
            GREATEST(COALESCE(a."totalParcels", 0), (SELECT COUNT(*)::int FROM public.parcels p WHERE p."associationId" = a.id)),
            '0x0000000000000000000000000000000000000000000000000000000000000000',
            0,
            NOW()
          FROM public.associations a
          WHERE a."haoId" IS NOT NULL
          ON CONFLICT (id) DO UPDATE SET
            name = EXCLUDED.name,
            jurisdiction = EXCLUDED.jurisdiction,
            bylaws_hash = CASE WHEN ${schema}.association.bylaws_hash IN ('0x', '') THEN EXCLUDED.bylaws_hash ELSE ${schema}.association.bylaws_hash END,
            ccr_hash = CASE WHEN ${schema}.association.ccr_hash IN ('0x', '') THEN EXCLUDED.ccr_hash ELSE ${schema}.association.ccr_hash END,
            total_parcels = GREATEST(${schema}.association.total_parcels, EXCLUDED.total_parcels);
        `)
      } catch (e: any) {
        console.warn('[Indexer] Could not pre-sync public associations:', e.message)
      }
    } finally {
      await client.end()
    }
  } catch (e: any) {
    console.warn('[Indexer] Pre-flight DB check warning (continuing):', e.message)
  }

  // 3. Check if node is in pruned state (block 0 state discarded)
  try {
    const b0HashRes = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 2, jsonrpc: '2.0', method: 'chain_getBlockHash', params: [0] }),
    })
    const b0Data: any = await b0HashRes.json()
    if (b0Data?.result) {
      const checkStateRes = await fetch(rpcUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: 3, jsonrpc: '2.0', method: 'state_getRuntimeVersion', params: [b0Data.result] }),
      })
      const checkState: any = await checkStateRes.json()
      if (!checkState.error) {
        // Archive node with full block 0 state
        return 0
      }
    }

    // Node is running with pruned state. Query current block header to find safe starting height.
    const headerRes = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 4, jsonrpc: '2.0', method: 'chain_getHeader' }),
    })
    const header: any = await headerRes.json()
    if (header?.result?.number) {
      const currentBlock = parseInt(header.result.number, 16)
      // Safely start within retained block window (up to 240 blocks back from head)
      const safeStart = Math.max(0, currentBlock - 240)
      console.log(`[Indexer] Substrate node running in pruned mode (historical state discarded). Auto-indexing from retained block #${safeStart} (head #${currentBlock}).`)
      return safeStart
    }
  } catch (e: any) {
    console.warn('[Indexer] Pre-flight RPC check warning (defaulting to block 0):', e.message)
  }

  return 0
}

async function main() {
  const rpcUrl = process.env.RPC_ENDPOINT || 'http://127.0.0.1:9944'
  const dbUrl = process.env.DB_URL || ''
  const startBlock = await syncPruneAndForkGuard(rpcUrl, dbUrl, dbSchema)

  if (startBlock !== undefined && startBlock > 0) {
    processor.setBlockRange({ from: startBlock })
  }

  processor.run(
    new TypeormDatabase({
      supportHotBlocks: true,
      stateSchema: dbSchema,
    }),
    async (ctx) => {
    // Entities to upsert
    const associationsMap = new Map<string, Association>()
    const documents: Document[] = []
    const parcelsMap = new Map<string, Parcel>()
    const parcelStateChanges: ParcelStateChange[] = []
    const credentialsMap = new Map<string, Credential>()
    const trackConfigsMap = new Map<string, TrackConfig>()
    const referendaMap = new Map<string, Referendum>()
    const voteRecords: VoteRecord[] = []
    const secretBallotRecords: SecretBallotRecord[] = []
    const delegateInstructionsMap = new Map<string, DelegateInstructionRecord>()
    const delegateBallotsMap = new Map<string, DelegateBallotRecord>()
    const anchoredRecordsMap = new Map<string, AnchoredRecord>()
    const stateChangeEvents: StateChangeEvent[] = []

    async function getOrCreateAssociation(haoIdNum: number): Promise<Association> {
      const id = haoIdNum.toString()
      if (associationsMap.has(id)) {
        return associationsMap.get(id)!
      }
      const existing = await ctx.store.get(Association, id)
      if (existing) {
        associationsMap.set(id, existing)
        return existing
      }
      const assoc = new Association({
        id,
        haoId: haoIdNum,
        name: `Association #${haoIdNum}`,
        jurisdiction: 'Florida (Ch. 720 / Ch. 718)',
        bylawsHash: '0x',
        ccrHash: '0x',
        totalParcels: 0,
        creator: '0x0000000000000000000000000000000000000000000000000000000000000000',
        createdAtBlock: 0,
        createdAtTimestamp: new Date(),
      })
      associationsMap.set(id, assoc)
      return assoc
    }

    async function getOrCreateReferendum(refIdNum: number, haoIdNum: number = 1): Promise<Referendum> {
      for (const r of referendaMap.values()) {
        if (r.referendumId === refIdNum) {
          return r
        }
      }
      const existingByRefId = await ctx.store.findOne(Referendum, { where: { referendumId: refIdNum } })
      if (existingByRefId) {
        referendaMap.set(existingByRefId.id, existingByRefId)
        return existingByRefId
      }
      const refKey = `${haoIdNum}-${refIdNum}`
      if (referendaMap.has(refKey)) {
        return referendaMap.get(refKey)!
      }
      const existing = await ctx.store.get(Referendum, refKey)
      if (existing) {
        referendaMap.set(refKey, existing)
        return existing
      }
      const assoc = await getOrCreateAssociation(haoIdNum)
      const ref = new Referendum({
        id: refKey,
        referendumId: refIdNum,
        haoId: haoIdNum,
        association: assoc,
        trackId: 1,
        title: `Referendum #${refIdNum}`,
        status: 'ACTIVE',
        submitter: '0x0000000000000000000000000000000000000000000000000000000000000000',
        createdAtBlock: 0,
        createdAtTimestamp: new Date(),
        votingEndsAt: 0n,
        ayesTally: 0n,
        naysTally: 0n,
        abstainTally: 0n,
        totalVotes: 0,
        passed: null,
      })
      referendaMap.set(refKey, ref)
      return ref
    }

    async function getOrCreateParcel(parcelIdBig: bigint, haoIdNum: number = 1): Promise<Parcel> {
      const parcelKey = `${haoIdNum}-${parcelIdBig.toString()}`
      if (parcelsMap.has(parcelKey)) {
        return parcelsMap.get(parcelKey)!
      }
      const existing = await ctx.store.get(Parcel, parcelKey)
      if (existing) {
        parcelsMap.set(parcelKey, existing)
        return existing
      }
      const assoc = await getOrCreateAssociation(haoIdNum)
      const parcel = new Parcel({
        id: parcelKey,
        parcelId: parcelIdBig,
        haoId: haoIdNum,
        association: assoc,
        registeredBy: '0x0000000000000000000000000000000000000000000000000000000000000000',
        votingWeight: 1,
        status: 'ACTIVE',
        createdAtBlock: 0,
        createdAtTimestamp: new Date(),
        updatedAtBlock: 0,
        updatedAtTimestamp: new Date(),
      })
      parcelsMap.set(parcelKey, parcel)
      return parcel
    }

    for (const block of ctx.blocks) {
      const blockNumber = block.header.height
      const timestamp = block.header.timestamp ? new Date(block.header.timestamp) : new Date()

      for (let i = 0; i < block.events.length; i++) {
        const event = block.events[i]
        const extrinsicHash = event.extrinsic?.hash ?? null
        const eventIndex = i

        // --------------------------------------------------------------------
        // 1. HaoRegistry Events
        // --------------------------------------------------------------------
        if (event.name === 'HaoRegistry.AssociationRegistered' || event.name === 'HaoRegistry.AssociationUpdated') {
          const raw = event.args as any
          const isArr = Array.isArray(raw)
          const haoIdNum = Number(isArr ? raw[0] : (raw.haoId ?? raw.hao_id ?? 1))
          const nameStr = parseString(isArr ? raw[1] : raw.name)
          const jurisdictionStr = parseString(isArr ? raw[2] : raw.jurisdiction)
          const bylawsHashStr = parseHash(isArr ? raw[3] : (raw.bylawsHash ?? raw.bylaws_hash))
          const ccrHashStr = parseHash(isArr ? raw[4] : (raw.ccrHash ?? raw.ccr_hash))
          const totalParcelsNum = Number(isArr ? raw[5] : (raw.totalParcels ?? raw.total_parcels ?? 0))
          const callerStr = parseAccountId(isArr ? raw[6] : (raw.creator ?? raw.updated_by))

          const assoc = new Association({
            id: haoIdNum.toString(),
            haoId: haoIdNum,
            name: nameStr,
            jurisdiction: jurisdictionStr,
            bylawsHash: bylawsHashStr,
            ccrHash: ccrHashStr,
            totalParcels: totalParcelsNum,
            creator: callerStr,
            createdAtBlock: blockNumber,
            createdAtTimestamp: timestamp,
          })

          associationsMap.set(assoc.id, assoc)

          const isUpdate = event.name === 'HaoRegistry.AssociationUpdated'
          stateChangeEvents.push(
            new StateChangeEvent({
              id: `${blockNumber}-${eventIndex}-${assoc.id}`,
              haoId: haoIdNum,
              association: assoc,
              pallet: 'HaoRegistry',
              eventName: isUpdate ? 'AssociationUpdated' : 'AssociationRegistered',
              subjectType: 'ASSOCIATION',
              subjectId: assoc.id,
              caller: callerStr,
              description: isUpdate
                ? `Association ${nameStr} (HOA #${haoIdNum}) updated by ${callerStr}.`
                : `Association ${nameStr} (HOA #${haoIdNum}) registered by ${callerStr}.`,
              detailsJson: JSON.stringify({ totalParcels: totalParcelsNum, jurisdiction: jurisdictionStr }),
              extrinsicHash,
              blockNumber,
              timestamp,
            })
          )

          if (bylawsHashStr && bylawsHashStr !== '0x' && bylawsHashStr.length > 2) {
            documents.push(
              new Document({
                id: `${haoIdNum}-bylaws`,
                association: assoc,
                docType: 'Bylaws',
                contentHash: bylawsHashStr,
                uploadedBy: callerStr,
                blockNumber,
                timestamp,
              })
            )
          }

          if (ccrHashStr && ccrHashStr !== '0x' && ccrHashStr.length > 2) {
            documents.push(
              new Document({
                id: `${haoIdNum}-ccr`,
                association: assoc,
                docType: 'CC&Rs',
                contentHash: ccrHashStr,
                uploadedBy: callerStr,
                blockNumber,
                timestamp,
              })
            )
          }
        }

        // --------------------------------------------------------------------
        // 2. HaoCredentials Events (Parcels & Soulbound Role Credentials)
        // --------------------------------------------------------------------
        if (event.name === 'HaoCredentials.ParcelRegistered') {
          const raw = event.args as any
          const isArr = Array.isArray(raw)
          const haoIdNum = Number(isArr ? raw[0] : (raw.haoId ?? raw.hao_id ?? 1))
          const parcelIdBig = BigInt(isArr ? raw[1] : (raw.parcelId ?? raw.parcel_id ?? 1))
          const callerStr = parseAccountId(isArr ? raw[2] : (raw.registeredBy ?? raw.registered_by))

          const assoc = await getOrCreateAssociation(haoIdNum)

          const parcelKey = `${haoIdNum}-${parcelIdBig.toString()}`
          const parcel = new Parcel({
            id: parcelKey,
            parcelId: parcelIdBig,
            haoId: haoIdNum,
            association: assoc,
            registeredBy: callerStr,
            votingWeight: 1,
            status: 'ACTIVE',
            createdAtBlock: blockNumber,
            createdAtTimestamp: timestamp,
            updatedAtBlock: blockNumber,
            updatedAtTimestamp: timestamp,
          })
          parcelsMap.set(parcelKey, parcel)

          parcelStateChanges.push(
            new ParcelStateChange({
              id: `${blockNumber}-${eventIndex}-${parcelKey}`,
              parcel,
              changeType: 'REGISTERED',
              newValue: `Weight: 1`,
              caller: callerStr,
              extrinsicHash,
              blockNumber,
              timestamp,
            })
          )

          stateChangeEvents.push(
            new StateChangeEvent({
              id: `${blockNumber}-${eventIndex}-${parcelKey}`,
              haoId: haoIdNum,
              association: assoc,
              pallet: 'HaoCredentials',
              eventName: 'ParcelRegistered',
              subjectType: 'PARCEL',
              subjectId: parcelIdBig.toString(),
              caller: callerStr,
              description: `Parcel #${parcelIdBig.toString()} registered in HOA #${haoIdNum} by ${callerStr}.`,
              detailsJson: JSON.stringify({ parcelId: parcelIdBig.toString(), votingWeight: 1 }),
              extrinsicHash,
              blockNumber,
              timestamp,
            })
          )
        }

        if (event.name === 'HaoCredentials.CredentialIssued') {
          const raw = event.args as any
          const isArr = Array.isArray(raw)
          const credIdBig = BigInt(isArr ? raw[0] : (raw.credentialId ?? raw.credential_id ?? 1))
          const haoIdNum = Number(isArr ? raw[1] : (raw.haoId ?? raw.hao_id ?? 1))
          const parcelIdBig = BigInt(isArr ? raw[2] : (raw.parcelId ?? raw.parcel_id ?? 0))
          const holderStr = parseAccountId(isArr ? raw[3] : raw.holder)
          const roleStr = parseString(isArr ? raw[4] : raw.role)
          const weightNum = Number(isArr ? raw[5] : (raw.votingWeight ?? raw.voting_weight ?? 1))
          const expiresAtRaw = isArr ? raw[6] : (raw.expiresAt ?? raw.expires_at)
          const expiresAtBig = expiresAtRaw ? BigInt(expiresAtRaw) : null

          const assoc = await getOrCreateAssociation(haoIdNum)

          let parcel: Parcel | undefined
          if (parcelIdBig > 0n) {
            parcel = await getOrCreateParcel(parcelIdBig, haoIdNum)
          }

          const credKey = `${haoIdNum}-${credIdBig.toString()}`
          const cred = new Credential({
            id: credKey,
            credentialId: credIdBig,
            haoId: haoIdNum,
            association: assoc,
            parcel: parcel ?? null,
            holder: holderStr,
            role: roleStr,
            votingWeight: weightNum,
            status: 'ACTIVE',
            issuedBy: holderStr,
            expiresAt: expiresAtBig,
            createdAtBlock: blockNumber,
            createdAtTimestamp: timestamp,
          })
          credentialsMap.set(credKey, cred)

          if (parcel) {
            parcelStateChanges.push(
              new ParcelStateChange({
                id: `${blockNumber}-${eventIndex}-${credKey}`,
                parcel,
                changeType: 'CREDENTIAL_ISSUED',
                newValue: `Role: ${roleStr}, Holder: ${holderStr}, Weight: ${weightNum}`,
                caller: holderStr,
                extrinsicHash,
                blockNumber,
                timestamp,
              })
            )
          }

          stateChangeEvents.push(
            new StateChangeEvent({
              id: `${blockNumber}-${eventIndex}-${credKey}`,
              haoId: haoIdNum,
              association: assoc,
              pallet: 'HaoCredentials',
              eventName: 'CredentialIssued',
              subjectType: 'CREDENTIAL',
              subjectId: credIdBig.toString(),
              caller: holderStr,
              description: `Credential #${credIdBig.toString()} (${roleStr}) issued to ${holderStr} (Weight: ${weightNum}).`,
              detailsJson: JSON.stringify({ role: roleStr, holder: holderStr, votingWeight: weightNum, parcelId: parcelIdBig.toString() }),
              extrinsicHash,
              blockNumber,
              timestamp,
            })
          )
        }

        if (event.name === 'HaoCredentials.CredentialRevoked') {
          const raw = event.args as any
          const isArr = Array.isArray(raw)
          const credIdBig = BigInt(isArr ? raw[0] : (raw.credentialId ?? raw.credential_id ?? 1))
          const haoIdNum = Number(isArr ? raw[1] : (raw.haoId ?? raw.hao_id ?? 1))
          const callerStr = parseAccountId(isArr ? raw[2] : (raw.revokedBy ?? raw.revoked_by))

          const credKey = `${haoIdNum}-${credIdBig.toString()}`
          let cred = credentialsMap.get(credKey)
          if (!cred) {
            cred = new Credential({ id: credKey })
          }
          cred.status = 'REVOKED'
          cred.revokedBy = callerStr
          cred.revokedAtBlock = blockNumber
          cred.revokedAtTimestamp = timestamp
          credentialsMap.set(credKey, cred)

          const assoc = await getOrCreateAssociation(haoIdNum)

          stateChangeEvents.push(
            new StateChangeEvent({
              id: `${blockNumber}-${eventIndex}-${credKey}`,
              haoId: haoIdNum,
              association: assoc,
              pallet: 'HaoCredentials',
              eventName: 'CredentialRevoked',
              subjectType: 'CREDENTIAL',
              subjectId: credIdBig.toString(),
              caller: callerStr,
              description: `Credential #${credIdBig.toString()} revoked by ${callerStr}.`,
              detailsJson: JSON.stringify({ revokedBy: callerStr }),
              extrinsicHash,
              blockNumber,
              timestamp,
            })
          )
        }

        // --------------------------------------------------------------------
        // 3. HaoReferenda Events (Proposals, Tracks, Voting, Tallies)
        // --------------------------------------------------------------------
        if (event.name === 'HaoReferenda.TrackConfigUpdated') {
          const raw = event.args as any
          const isArr = Array.isArray(raw)
          const haoIdNum = Number(isArr ? raw[0] : (raw.haoId ?? raw.hao_id ?? 1))
          const trackIdNum = Number(isArr ? raw[1] : (raw.trackId ?? raw.track_id ?? 1))
          const nameStr = parseString(isArr ? raw[2] : raw.name)
          const minQuorumPpm = Number(isArr ? raw[3] : (raw.minQuorumPpm ?? raw.min_quorum_ppm ?? 500000))
          const minApprovalPpm = Number(isArr ? raw[4] : (raw.minApprovalPpm ?? raw.min_approval_ppm ?? 500000))
          const votingPeriodBlocks = Number(isArr ? raw[5] : (raw.votingPeriodBlocks ?? raw.voting_period_blocks ?? 14400))
          const privacyModeStr = parseString(isArr ? raw[6] : (raw.privacyMode ?? raw.privacy_mode ?? 'PUBLIC'))

          const trackKey = `${haoIdNum}-track-${trackIdNum}`
          const track = new TrackConfig({
            id: trackKey,
            haoId: haoIdNum,
            trackId: trackIdNum,
            name: nameStr,
            minQuorumPpm,
            minApprovalPpm,
            votingPeriodBlocks,
            privacyMode: privacyModeStr,
            updatedAtBlock: blockNumber,
            updatedAtTimestamp: timestamp,
          })
          trackConfigsMap.set(trackKey, track)

          const assoc = await getOrCreateAssociation(haoIdNum)

          stateChangeEvents.push(
            new StateChangeEvent({
              id: `${blockNumber}-${eventIndex}-${trackKey}`,
              haoId: haoIdNum,
              association: assoc,
              pallet: 'HaoReferenda',
              eventName: 'TrackConfigUpdated',
              subjectType: 'TRACK_CONFIG',
              subjectId: trackIdNum.toString(),
              caller: 'Governance',
              description: `Governance Track #${trackIdNum} (${nameStr}) configured (Quorum: ${minQuorumPpm / 10000}%, Approval: ${minApprovalPpm / 10000}%).`,
              detailsJson: JSON.stringify({ minQuorumPpm, minApprovalPpm, votingPeriodBlocks, privacyMode: privacyModeStr }),
              extrinsicHash,
              blockNumber,
              timestamp,
            })
          )
        }

        if (event.name === 'HaoReferenda.ReferendumCreated') {
          const raw = event.args as any
          const isArr = Array.isArray(raw)
          const refIdNum = Number(isArr ? raw[0] : (raw.referendumId ?? raw.referendum_id ?? 1))
          const haoIdNum = Number(isArr ? raw[1] : (raw.haoId ?? raw.hao_id ?? 1))
          const trackIdNum = Number(isArr ? raw[2] : (raw.trackId ?? raw.track_id ?? 1))
          const submitterStr = parseAccountId(isArr ? raw[3] : raw.submitter)
          const titleStr = parseString(isArr ? raw[4] : raw.title)
          const votingEndsAtBig = BigInt(isArr ? raw[5] : (raw.votingEndsAt ?? raw.voting_ends_at ?? 0))

          const assoc = await getOrCreateAssociation(haoIdNum)

          const refKey = `${haoIdNum}-${refIdNum}`
          const ref = new Referendum({
            id: refKey,
            referendumId: refIdNum,
            haoId: haoIdNum,
            association: assoc,
            trackId: trackIdNum,
            title: titleStr,
            status: 'ACTIVE',
            submitter: submitterStr,
            createdAtBlock: blockNumber,
            createdAtTimestamp: timestamp,
            votingEndsAt: votingEndsAtBig,
            ayesTally: 0n,
            naysTally: 0n,
            abstainTally: 0n,
            totalVotes: 0,
            passed: null,
          })
          referendaMap.set(refKey, ref)

          stateChangeEvents.push(
            new StateChangeEvent({
              id: `${blockNumber}-${eventIndex}-${refKey}`,
              haoId: haoIdNum,
              association: assoc,
              pallet: 'HaoReferenda',
              eventName: 'ReferendumCreated',
              subjectType: 'REFERENDUM',
              subjectId: refIdNum.toString(),
              caller: submitterStr,
              description: `Referendum #${refIdNum} ("${titleStr}") created by ${submitterStr}.`,
              detailsJson: JSON.stringify({ trackId: trackIdNum, title: titleStr }),
              extrinsicHash,
              blockNumber,
              timestamp,
            })
          )
        }

        if (event.name === 'HaoReferenda.VoteCast') {
          const raw = event.args as any
          const isArr = Array.isArray(raw)
          const refIdNum = Number(isArr ? raw[0] : (raw.referendumId ?? raw.referendum_id ?? 1))
          const voterStr = parseAccountId(isArr ? raw[1] : raw.voter)
          const voteBool = Boolean(isArr ? raw[2] : raw.vote)
          const weightBig = BigInt(isArr ? raw[3] : (raw.weight ?? 1))

          const ref = await getOrCreateReferendum(refIdNum, 1)

          if (voteBool) {
            ref.ayesTally = (ref.ayesTally ?? 0n) + weightBig
          } else {
            ref.naysTally = (ref.naysTally ?? 0n) + weightBig
          }
          ref.totalVotes = (ref.totalVotes ?? 0) + 1
          referendaMap.set(ref.id, ref)

          voteRecords.push(
            new VoteRecord({
              id: `${ref.id}-${voterStr}-${blockNumber}`,
              referendum: ref,
              voter: voterStr,
              vote: voteBool,
              weight: weightBig,
              extrinsicHash,
              blockNumber,
              timestamp,
            })
          )

          stateChangeEvents.push(
            new StateChangeEvent({
              id: `${blockNumber}-${eventIndex}-${ref.id}-vote`,
              haoId: ref.haoId,
              association: ref.association,
              pallet: 'HaoReferenda',
              eventName: 'VoteCast',
              subjectType: 'REFERENDUM',
              subjectId: refIdNum.toString(),
              caller: voterStr,
              description: `Public vote (${voteBool ? 'Aye' : 'Nay'}, Weight: ${weightBig.toString()}) cast on Referendum #${refIdNum} by ${voterStr}.`,
              detailsJson: JSON.stringify({ referendumId: refIdNum, voter: voterStr, vote: voteBool, weight: weightBig.toString() }),
              extrinsicHash,
              blockNumber,
              timestamp,
            })
          )
        }

        if (event.name === 'HaoReferenda.SecretBallotCast') {
          const raw = event.args as any
          const isArr = Array.isArray(raw)
          const refIdNum = Number(isArr ? raw[0] : (raw.referendumId ?? raw.referendum_id ?? 1))
          const nullifierStr = parseHash(isArr ? raw[1] : raw.nullifier)
          const commitmentStr = parseHash(isArr ? raw[2] : raw.commitment)

          const ref = await getOrCreateReferendum(refIdNum, 1)
          ref.totalVotes = (ref.totalVotes ?? 0) + 1
          referendaMap.set(ref.id, ref)

          secretBallotRecords.push(
            new SecretBallotRecord({
              id: `${ref.id}-${nullifierStr}`,
              referendum: ref,
              nullifier: nullifierStr,
              commitment: commitmentStr,
              extrinsicHash,
              blockNumber,
              timestamp,
            })
          )

          stateChangeEvents.push(
            new StateChangeEvent({
              id: `${blockNumber}-${eventIndex}-${ref.id}-secret`,
              haoId: ref.haoId,
              association: ref.association,
              pallet: 'HaoReferenda',
              eventName: 'SecretBallotCast',
              subjectType: 'REFERENDUM',
              subjectId: refIdNum.toString(),
              caller: 'Anonymous Member (ZK)',
              description: `Anonymous secret ballot commitment (${commitmentStr.slice(0, 10)}...) recorded for Referendum #${refIdNum}.`,
              detailsJson: JSON.stringify({ referendumId: refIdNum, nullifier: nullifierStr, commitment: commitmentStr }),
              extrinsicHash,
              blockNumber,
              timestamp,
            })
          )
        }

        if (event.name === 'HaoReferenda.ReferendumClosed') {
          const raw = event.args as any
          const isArr = Array.isArray(raw)
          const refIdNum = Number(isArr ? raw[0] : (raw.referendumId ?? raw.referendum_id ?? 1))
          const statusStr = parseString(isArr ? raw[1] : raw.status)

          const ref = await getOrCreateReferendum(refIdNum, 1)
          ref.status = statusStr || 'CLOSED'
          referendaMap.set(ref.id, ref)

          stateChangeEvents.push(
            new StateChangeEvent({
              id: `${blockNumber}-${eventIndex}-${ref.id}-closed`,
              haoId: ref.haoId,
              association: ref.association,
              pallet: 'HaoReferenda',
              eventName: 'ReferendumClosed',
              subjectType: 'REFERENDUM',
              subjectId: refIdNum.toString(),
              caller: 'Governance Engine',
              description: `Voting concluded for Referendum #${refIdNum} (${statusStr || 'CLOSED'}).`,
              detailsJson: JSON.stringify({ referendumId: refIdNum, status: statusStr || 'CLOSED' }),
              extrinsicHash,
              blockNumber,
              timestamp,
            })
          )
        }

        if (event.name === 'HaoReferenda.ReferendumCertified') {
          const raw = event.args as any
          const isArr = Array.isArray(raw)
          const refIdNum = Number(isArr ? raw[0] : (raw.referendumId ?? raw.referendum_id ?? 1))
          const ayesBig = BigInt(isArr ? raw[1] : (raw.ayes ?? 0))
          const naysBig = BigInt(isArr ? raw[2] : (raw.nays ?? 0))
          const abstainBig = BigInt(isArr ? raw[3] : (raw.abstain ?? 0))
          const passedBool = Boolean(isArr ? raw[4] : raw.passed)

          const ref = await getOrCreateReferendum(refIdNum, 1)
          ref.ayesTally = ayesBig
          ref.naysTally = naysBig
          ref.abstainTally = abstainBig
          ref.passed = passedBool
          ref.status = passedBool ? 'CERTIFIED_PASSED' : 'CERTIFIED_FAILED'
          ref.certifiedAtBlock = blockNumber
          ref.certifiedAtTimestamp = timestamp
          referendaMap.set(ref.id, ref)

          stateChangeEvents.push(
            new StateChangeEvent({
              id: `${blockNumber}-${eventIndex}-${ref.id}-certified`,
              haoId: ref.haoId,
              association: ref.association,
              pallet: 'HaoReferenda',
              eventName: 'ReferendumCertified',
              subjectType: 'REFERENDUM',
              subjectId: refIdNum.toString(),
              caller: 'Board / Quorum Certifier',
              description: `Referendum #${refIdNum} certified (${passedBool ? 'Passed' : 'Failed'}) — Ayes: ${ayesBig.toString()}, Nays: ${naysBig.toString()}, Abstain: ${abstainBig.toString()}.`,
              detailsJson: JSON.stringify({ referendumId: refIdNum, passed: passedBool, ayes: ayesBig.toString(), nays: naysBig.toString(), abstain: abstainBig.toString() }),
              extrinsicHash,
              blockNumber,
              timestamp,
            })
          )
        }

        if (event.name === 'HaoReferenda.DelegateInstructionAnchored') {
          const raw = event.args as any
          const isArr = Array.isArray(raw)
          const masterRefId = Number(isArr ? raw[0] : (raw.masterReferendumId ?? raw.master_referendum_id ?? 1))
          const subHaoId = Number(isArr ? raw[1] : (raw.subHaoId ?? raw.sub_hao_id ?? 1))
          const manifestHash = parseHash(isArr ? raw[2] : (raw.instructionManifestHash ?? raw.instruction_manifest_hash))
          const turnoutCount = Number(isArr ? raw[3] : (raw.turnoutCount ?? raw.turnout_count ?? 0))
          const totalEligible = Number(isArr ? raw[4] : (raw.totalEligible ?? raw.total_eligible ?? 0))

          const ref = await getOrCreateReferendum(masterRefId, 1)
          const recordKey = `${masterRefId}-${subHaoId}`
          delegateInstructionsMap.set(
            recordKey,
            new DelegateInstructionRecord({
              id: recordKey,
              masterReferendumId: masterRefId,
              subHaoId,
              referendum: ref,
              manifestHash,
              turnoutCount,
              totalEligible,
              extrinsicHash,
              blockNumber,
              timestamp,
            })
          )

          stateChangeEvents.push(
            new StateChangeEvent({
              id: `${blockNumber}-${eventIndex}-${recordKey}-delegate-instruction`,
              haoId: ref.haoId,
              association: ref.association,
              pallet: 'HaoReferenda',
              eventName: 'DelegateInstructionAnchored',
              subjectType: 'DELEGATE_INSTRUCTION',
              subjectId: recordKey,
              caller: 'Sub-HOA Secretary / CAM',
              description: `Sub-HOA #${subHaoId} instruction manifest anchored for Master Referendum #${masterRefId} (${turnoutCount}/${totalEligible} turnout).`,
              detailsJson: JSON.stringify({ masterReferendumId: masterRefId, subHaoId, manifestHash, turnoutCount, totalEligible }),
              extrinsicHash,
              blockNumber,
              timestamp,
            })
          )
        }

        if (event.name === 'HaoReferenda.DelegateBallotCommitted') {
          const raw = event.args as any
          const isArr = Array.isArray(raw)
          const masterRefId = Number(isArr ? raw[0] : (raw.masterReferendumId ?? raw.master_referendum_id ?? 1))
          const subHaoId = Number(isArr ? raw[1] : (raw.subHaoId ?? raw.sub_hao_id ?? 1))
          const representative = parseAccountId(isArr ? raw[2] : raw.representative)
          const delegateBallotHash = parseHash(isArr ? raw[3] : (raw.delegateBallotHash ?? raw.delegate_ballot_hash))
          const votingWeight = BigInt(isArr ? raw[4] : (raw.votingWeight ?? raw.voting_weight ?? 0))
          const isCompliant = Boolean(isArr ? raw[5] : (raw.isCompliant ?? raw.is_compliant))

          const ref = await getOrCreateReferendum(masterRefId, 1)
          const recordKey = `${masterRefId}-${subHaoId}`
          delegateBallotsMap.set(
            recordKey,
            new DelegateBallotRecord({
              id: recordKey,
              masterReferendumId: masterRefId,
              subHaoId,
              referendum: ref,
              representative,
              delegateBallotHash,
              votingWeight,
              isCompliant,
              extrinsicHash,
              blockNumber,
              timestamp,
            })
          )

          stateChangeEvents.push(
            new StateChangeEvent({
              id: `${blockNumber}-${eventIndex}-${recordKey}-delegate-ballot`,
              haoId: ref.haoId,
              association: ref.association,
              pallet: 'HaoReferenda',
              eventName: 'DelegateBallotCommitted',
              subjectType: 'DELEGATE_BALLOT',
              subjectId: recordKey,
              caller: representative,
              description: `Sub-HOA #${subHaoId} delegate ballot committed for Master Referendum #${masterRefId} (weight: ${votingWeight.toString()}, ${isCompliant ? 'Faithful Mandate' : 'Divergent Ballot'}).`,
              detailsJson: JSON.stringify({ masterReferendumId: masterRefId, subHaoId, representative, delegateBallotHash, votingWeight: votingWeight.toString(), isCompliant }),
              extrinsicHash,
              blockNumber,
              timestamp,
            })
          )
        }

        // --------------------------------------------------------------------
        // 4. HaoAuditRecords Events (Document Anchors & Superseding)
        // --------------------------------------------------------------------
        if (event.name === 'HaoAuditRecords.RecordAnchored') {
          const raw = event.args as any
          const isArr = Array.isArray(raw)
          const haoIdNum = Number(isArr ? raw[0] : (raw.haoId ?? raw.hao_id ?? 1))
          const recordIdStr = parseHash(isArr ? raw[1] : (raw.recordId ?? raw.record_id))
          const docHashStr = parseHash(isArr ? raw[2] : (raw.documentHash ?? raw.document_hash))
          const categoryStr = parseCategory(isArr ? raw[3] : raw.category)
          const submitterStr = parseAccountId(isArr ? raw[4] : raw.submitter)

          const anchorKey = `${haoIdNum}-${recordIdStr}`
          const anchor = new AnchoredRecord({
            id: anchorKey,
            haoId: haoIdNum,
            recordId: recordIdStr,
            documentHash: docHashStr,
            category: categoryStr,
            submitter: submitterStr,
            supersededByRecordId: null,
            isSuperseded: false,
            extrinsicHash,
            blockNumber,
            timestamp,
          })
          anchoredRecordsMap.set(anchorKey, anchor)

          const assoc = await getOrCreateAssociation(haoIdNum)

          stateChangeEvents.push(
            new StateChangeEvent({
              id: `${blockNumber}-${eventIndex}-${anchorKey}`,
              haoId: haoIdNum,
              association: assoc,
              pallet: 'HaoAuditRecords',
              eventName: 'RecordAnchored',
              subjectType: 'DOCUMENT',
              subjectId: recordIdStr,
              caller: submitterStr,
              description: `Document anchored (${categoryStr}, Hash: ${docHashStr.slice(0, 10)}...) by ${submitterStr}.`,
              detailsJson: JSON.stringify({ category: categoryStr, documentHash: docHashStr }),
              extrinsicHash,
              blockNumber,
              timestamp,
            })
          )
        }

        if (event.name === 'HaoAuditRecords.RecordSuperseded') {
          const raw = event.args as any
          const isArr = Array.isArray(raw)
          const haoIdNum = Number(isArr ? raw[0] : (raw.haoId ?? raw.hao_id ?? 1))
          const origRecordIdStr = parseHash(isArr ? raw[1] : (raw.originalRecordId ?? raw.original_record_id))
          const newRecordIdStr = parseHash(isArr ? raw[2] : (raw.newRecordId ?? raw.new_record_id))
          const newDocHashStr = parseHash(isArr ? raw[3] : (raw.newDocumentHash ?? raw.new_document_hash))
          const updaterStr = parseAccountId(isArr ? raw[4] : raw.updater)

          const origAnchorKey = `${haoIdNum}-${origRecordIdStr}`
          let origAnchor = anchoredRecordsMap.get(origAnchorKey)
          if (!origAnchor) {
            origAnchor = await ctx.store.get(AnchoredRecord, origAnchorKey)
          }
          if (!origAnchor) {
            origAnchor = new AnchoredRecord({
              id: origAnchorKey,
              haoId: haoIdNum,
              recordId: origRecordIdStr,
              documentHash: newDocHashStr,
              category: 'SupersededRecord',
              submitter: updaterStr,
              supersededByRecordId: newRecordIdStr,
              isSuperseded: true,
              extrinsicHash,
              blockNumber,
              timestamp,
            })
          } else {
            origAnchor.isSuperseded = true
            origAnchor.supersededByRecordId = newRecordIdStr
          }
          anchoredRecordsMap.set(origAnchorKey, origAnchor)

          const assoc = await getOrCreateAssociation(haoIdNum)

          stateChangeEvents.push(
            new StateChangeEvent({
              id: `${blockNumber}-${eventIndex}-${origAnchorKey}-superseded`,
              haoId: haoIdNum,
              association: assoc,
              pallet: 'HaoAuditRecords',
              eventName: 'RecordSuperseded',
              subjectType: 'DOCUMENT',
              subjectId: origRecordIdStr,
              caller: updaterStr,
              description: `Document record ${origRecordIdStr.slice(0, 10)}... superseded by new record ${newRecordIdStr.slice(0, 10)}...`,
              detailsJson: JSON.stringify({ originalRecordId: origRecordIdStr, newRecordId: newRecordIdStr, newDocumentHash: newDocHashStr }),
              extrinsicHash,
              blockNumber,
              timestamp,
            })
          )
        }
      }
    }

    // Batch upsert to database store
    if (associationsMap.size > 0) {
      await ctx.store.upsert(Array.from(associationsMap.values()))
    }
    if (documents.length > 0) {
      await ctx.store.upsert(documents)
    }
    if (parcelsMap.size > 0) {
      await ctx.store.upsert(Array.from(parcelsMap.values()))
    }
    if (parcelStateChanges.length > 0) {
      await ctx.store.upsert(parcelStateChanges)
    }
    if (credentialsMap.size > 0) {
      await ctx.store.upsert(Array.from(credentialsMap.values()))
    }
    if (trackConfigsMap.size > 0) {
      await ctx.store.upsert(Array.from(trackConfigsMap.values()))
    }
    if (referendaMap.size > 0) {
      await ctx.store.upsert(Array.from(referendaMap.values()))
    }
    if (voteRecords.length > 0) {
      await ctx.store.upsert(voteRecords)
    }
    if (secretBallotRecords.length > 0) {
      await ctx.store.upsert(secretBallotRecords)
    }
    if (delegateInstructionsMap.size > 0) {
      await ctx.store.upsert(Array.from(delegateInstructionsMap.values()))
    }
    if (delegateBallotsMap.size > 0) {
      await ctx.store.upsert(Array.from(delegateBallotsMap.values()))
    }
    if (anchoredRecordsMap.size > 0) {
      await ctx.store.upsert(Array.from(anchoredRecordsMap.values()))
    }
    if (stateChangeEvents.length > 0) {
      await ctx.store.upsert(stateChangeEvents)
    }
  }
  )
}

main().catch((err) => {
  console.error('[Indexer] Fatal error during processor execution:', err)
  process.exit(1)
})
