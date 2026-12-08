import { expect } from 'chai'
import { blocksRepository, txRepository } from '../../../src/repositories'
import { blockData } from '../nftOwnership/fixtures'
import { integrationDescribe, resetDatabase } from '../nftOwnership/replay'
import { AUTHORITY, authorizationRow } from './rows'

function blockWithRows (number, indexes) {
  const stored = blockData(number, 'a', [])
  const [tx] = stored.transactions
  return { ...stored, transactions: [{ ...tx, authorizations: indexes.map(index => authorizationRow(tx, index, AUTHORITY)) }] }
}
const hashesOf = ({ transactions }) => transactions.map(tx => tx.hash)

integrationDescribe('Authorizations: the tx repository reading them by tx hash', function () {
  this.timeout(120000)

  const ten = blockWithRows(10, [1, 0])
  const eleven = blockWithRows(11, [0])

  beforeEach(async () => {
    await resetDatabase()
    await blocksRepository.saveBlockData(ten)
    await blocksRepository.saveBlockData(eleven)
  })

  it('returns the rows of the given txs only', async () => {
    const rows = await txRepository.findAuthorizations(hashesOf(ten))

    expect(rows.map(({ blockNumber, index }) => [blockNumber, index])).to.deep.equal([[10, 0], [10, 1]])
  })

  it('returns no rows for no txs', async () => {
    expect(await txRepository.findAuthorizations([])).to.deep.equal([])
  })
})
