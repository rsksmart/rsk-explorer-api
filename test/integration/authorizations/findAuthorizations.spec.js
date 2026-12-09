import { expect } from 'chai'
import { blocksRepository, txRepository } from '../../../src/repositories'
import { blockData } from '../nftOwnership/fixtures'
import { integrationDescribe, resetDatabase } from '../nftOwnership/replay'
import { AUTHORITY, authorizationRow } from './rows'

function blockWithRows (number, indexes) {
  const stored = blockData(number, 'a', [], { accounts: [AUTHORITY] })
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

  it('returns the rows of the given txs only, none for no txs', async () => {
    const rows = await txRepository.findAuthorizations(hashesOf(ten))

    expect(rows.map(({ blockNumber, index }) => [blockNumber, index])).to.deep.equal([[10, 0], [10, 1]])
    expect(await txRepository.findAuthorizations([])).to.deep.equal([])
  })

  it('returns a block\'s rows by tx index, then list index, whatever their hash order', async () => {
    const stored = blockData(12, 'a', [], { accounts: [AUTHORITY] })
    const [first] = stored.transactions
    const lowHash = `0x${'0'.repeat(63)}1`
    const second = { ...first, hash: lowHash, nonce: 99, transactionIndex: 1, txId: first.txId.replace(/.$/, 'f'), receipt: { ...first.receipt, transactionHash: lowHash, transactionIndex: 1 } }
    const withRows = (tx, indexes) => ({ ...tx, authorizations: indexes.map(index => authorizationRow(tx, index, AUTHORITY)) })
    await blocksRepository.saveBlockData({ ...stored, transactions: [withRows(first, [1, 0]), withRows(second, [0])] })

    const rows = await txRepository.findAuthorizations([first.hash, lowHash])

    expect(rows.map(({ transactionIndex, index }) => [transactionIndex, index])).to.deep.equal([[0, 0], [0, 1], [1, 0]])
  })

  it('reads a row back as written, from zero to the tuple bounds', async () => {
    const stored = blockData(13, 'a', [], { accounts: [AUTHORITY] })
    const [tx] = stored.transactions
    const written = [
      { ...authorizationRow(tx, 0, AUTHORITY), chainId: '0x0', nonce: '0x0', yParity: '0x0' },
      { ...authorizationRow(tx, 1, AUTHORITY), chainId: `0x${'f'.repeat(64)}`, nonce: `0x${'f'.repeat(16)}`, yParity: '0x1' }
    ]
    await blocksRepository.saveBlockData({ ...stored, transactions: [{ ...tx, authorizations: written }] })

    const rows = await txRepository.findAuthorizations(hashesOf(stored))

    expect(rows).to.deep.equal(written)
  })
})
