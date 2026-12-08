import { expect } from 'chai'
import { prismaClient } from '../../../src/lib/prismaClient'
import { blocksRepository } from '../../../src/repositories'
import { Block } from '../../../src/services/classes/Block'
import { blockData } from '../nftOwnership/fixtures'
import { integrationDescribe, resetDatabase } from '../nftOwnership/replay'
import { AUTHORITY, authorizationRow } from './rows'

const NUMBER = 10
const initConfig = { net: { id: '33' } }

const stored = blockData(NUMBER, 'a', [])
const [tx] = stored.transactions
const row = (index, authority) => authorizationRow(tx, index, authority)

const nod3 = { eth: { getBlock: async () => ({ ...stored.block }), getBalance: async () => '0x0' } }
const storedRows = () => prismaClient.transaction_authorization.findMany({ orderBy: [{ transactionHash: 'asc' }, { index: 'asc' }] })
const indexesReadWithoutOrder = async () => (await prismaClient.transaction_authorization.findMany({ where: { blockNumber: NUMBER } })).map(({ index }) => index)

integrationDescribe('Authorizations: a block saved again with replace from its stored summary', function () {
  this.timeout(120000)

  beforeEach(resetDatabase)

  it('writes its rows again, in list order', async () => {
    // precondition: rows inserted out of list order come back out of it from a read without order
    await blocksRepository.saveBlockData({ ...stored, transactions: [{ ...tx, authorizations: [row(1, null), row(2, AUTHORITY), row(0, AUTHORITY)] }] })
    expect(await indexesReadWithoutOrder()).to.deep.equal([1, 2, 0])
    const before = await storedRows()

    const block = new Block(NUMBER, { nod3, initConfig, log: console }, null, false, true)
    block.forceSaveBcStats = false
    await block.fetch()
    expect(block.getData().transactions[0].authorizations.map(({ index }) => index)).to.deep.equal([0, 1, 2])
    await block.save()

    const after = await storedRows()
    expect(after).to.have.lengthOf(3)
    expect(after.map(({ applied }) => applied)).to.deep.equal([null, null, null])
    expect(after).to.deep.equal(before)
  })
})
