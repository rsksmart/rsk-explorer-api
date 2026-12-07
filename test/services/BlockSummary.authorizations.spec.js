import { expect } from 'chai'
import { BlockSummary } from '../../src/services/classes/BlockSummary'
import { BlockAddresses } from '../../src/services/classes/BlockAddresses'

const initConfig = { net: { id: '33' } }
const pad = (hex, size) => `0x${hex.padStart(size, '0')}`
const hashes = [pad('7a06', 64), pad('7a07', 64)]
const block = { number: 7, hash: pad('b107', 64), timestamp: 1000, gasLimit: 6800000, miner: pad('beef01', 40), transactions: hashes }
const tuple = { chainId: '0x21', address: pad('c0de01', 40), nonce: '0x0', yParity: '0x0', r: '0x1', s: `0x${'f'.repeat(64)}` }
const txs = {
  [hashes[0]]: { hash: hashes[0], blockHash: block.hash, input: '0x' },
  [hashes[1]]: { hash: hashes[1], blockHash: block.hash, input: '0x', chainId: '0x21', authorizationList: [tuple] }
}

const nod3 = {
  trace: { block: async () => [] },
  batchRequest: async commands => commands.map(([method, hash]) => method === 'eth.getTransactionByHash' ? txs[hash] : { transactionHash: hash }),
  eth: { getCode: async () => '0x' }
}

describe('# BlockSummary creating its txs', function () {
  it('gives each tx its own authorization rows', async () => {
    const summary = new BlockSummary(block.number, { nod3, initConfig })

    const created = await summary.createTxs(block, new BlockAddresses(block, { nod3, initConfig }))

    expect(created.map(tx => tx.authorizations.map(row => row.transactionHash))).to.deep.equal([[], [hashes[1]]])
  })
})
