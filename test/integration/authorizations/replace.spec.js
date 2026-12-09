import { expect } from 'chai'
import { prismaClient } from '../../../src/lib/prismaClient'
import { blocksRepository } from '../../../src/repositories'
import { Block } from '../../../src/services/classes/Block'
import { blockData } from '../nftOwnership/fixtures'
import { integrationDescribe, resetDatabase } from '../nftOwnership/replay'
import { AUTHORITY, authorizationRow } from './rows'

const NUMBER = 10
const initConfig = { net: { id: '33' } }

const stored = blockData(NUMBER, 'a', [], { accounts: [AUTHORITY] })
const [tx] = stored.transactions
const row = (index, authority) => authorizationRow(tx, index, authority)

const nod3 = { eth: { getBlock: async () => ({ ...stored.block }), getBalance: async () => '0x0' } }
const storedRows = () => prismaClient.transaction_authorization.findMany({ orderBy: [{ transactionHash: 'asc' }, { index: 'asc' }] })

integrationDescribe('Authorizations: a block saved again with replace from its stored summary', function () {
  this.timeout(120000)

  beforeEach(resetDatabase)

  it('writes its stored rows again, every column as stored', async () => {
    const rows = [{ ...row(0, AUTHORITY), status: 0 }, row(1, null), { ...row(2, AUTHORITY), status: 5 }]
    await blocksRepository.saveBlockData({ ...stored, transactions: [{ ...tx, authorizations: rows }] })
    const before = await storedRows()

    const block = new Block(NUMBER, { nod3, initConfig, log: console }, null, false, true)
    block.forceSaveBcStats = false
    await block.fetch()
    await block.save()

    expect(before.map(({ status }) => status)).to.deep.equal([0, null, 5])
    expect(await storedRows()).to.deep.equal(before)
  })
})
