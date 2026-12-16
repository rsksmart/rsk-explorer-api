import { expect } from 'chai'
import { prismaClient } from '../../../src/lib/prismaClient'
import { blocksRepository } from '../../../src/repositories'
import { backfillTransfers } from '../../../src/tools/backfillNftOwnership'
import ContractEventsUpdater from '../../../src/services/classes/ContractEventsUpdater'
import { blockData, erc721, erc1155Single, fromDelegatedAccount, ZERO } from './fixtures'
import { integrationDescribe, resetDatabase } from './replay'

const CONTRACT = '0x00000000000000000000000000000000000e0721'
const SELF_DESTRUCTED = '0x00000000000000000000000000000000000e0722'
const WITHOUT_CONTRACT_ROW = '0x000000000000000000000000000000000e001155'
const DELEGATED = `0x${'de'.repeat(20)}`
const HOLDER = `0x${'1'.repeat(40)}`

integrationDescribe('NFT transfers rebuilt from stored events skip a delegated account', function () {
  this.timeout(120000)

  before(async () => {
    await resetDatabase()
    await blocksRepository.saveBlockData(blockData(10, 'a', [
      erc721(CONTRACT, ZERO, HOLDER, 1),
      erc721(SELF_DESTRUCTED, ZERO, HOLDER, 2),
      erc1155Single(WITHOUT_CONTRACT_ROW, ZERO, HOLDER, 7, 5),
      fromDelegatedAccount(erc721(DELEGATED, ZERO, HOLDER, 3))
    ]))
    await resetDatabase({ keepBlocksAndEvents: true })
    // the rows the indexer leaves for a self-destructed contract, and for a contract whose row went with a replaced block
    await prismaClient.address.update({ where: { address: SELF_DESTRUCTED }, data: { type: 'account' } })
    await prismaClient.contract.delete({ where: { address: WITHOUT_CONTRACT_ROW } })
  })

  it('the NFT ownership backfill writes the transfers of every contract and none of the delegated account', async () => {
    await backfillTransfers({ fromBlock: 0, toBlock: 100, chunkBlocks: 10 })

    const writtenFor = await prismaClient.token_transfer.findMany({
      distinct: ['contract'],
      select: { contract: true },
      orderBy: { contract: 'asc' }
    })
    expect(writtenFor.map(({ contract }) => contract)).to.deep.equal([CONTRACT, SELF_DESTRUCTED, WITHOUT_CONTRACT_ROW])
  })

  it('the contract re-detection takes every contract as a candidate and not the delegated account', async () => {
    const candidates = await new ContractEventsUpdater({ prismaClient }).findNftTransferEmitters()

    expect(candidates).to.deep.equal([CONTRACT, SELF_DESTRUCTED, WITHOUT_CONTRACT_ROW])
  })
})
