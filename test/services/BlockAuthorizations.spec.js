import { expect } from 'chai'
import sinon from 'sinon'
import { fetchAuthorizations } from '../../src/services/classes/BlockAuthorizations'
import { BlockAddresses } from '../../src/services/classes/BlockAddresses'
import { account, authorization, regtestChainId as chainId } from './signedAuthorizations'

const pad = (hex, size) => `0x${hex.padStart(size, '0')}`
const zeroAddress = pad('', 40)
const delegate = pad('c0de01', 40)
const delegationCode = `0xef0100${delegate.slice(2)}`
const block = { number: 7, hash: pad('b107', 64), miner: pad('beef01', 40), transactions: [], gasLimit: 6800000 }
const hashOf = n => pad(`7a0${n}`, 64)
const alice = account(0x11)
const bob = account(0x22)

const tx = (n, authorizationList) => ({ hash: hashOf(n), transactionIndex: 10 + n, chainId: `0x${chainId.toString(16)}`, authorizationList })
const legacyTx = n => ({ hash: hashOf(n), transactionIndex: 10 + n })

// code[address] is the node's eth_getCode answer at the block; every other read is 0x. No read answers before held settles
function node (code = {}, held = Promise.resolve()) {
  const getCode = sinon.stub().callsFake(async address => {
    await held
    return code[address] || '0x'
  })
  return { eth: { getCode, getBalance: async () => '0x10' } }
}
const addressesOn = nod3 => new BlockAddresses(block, { nod3, initConfig: { net: { id: '33' } } })

const row = (n, index, tuple, authority, authorityCode) => {
  const { chainId, address, nonce, yParity, r, s } = tuple
  return { transactionHash: hashOf(n), index, blockNumber: 7, transactionIndex: 10 + n, chainId, delegate: address, nonce, yParity, r, s, authority, authorityCode, status: null }
}

describe('# fetchAuthorizations', function () {
  it('holds one row per tuple in list order, with its tx\'s index in the block, its six fields, its authority and the authority\'s code at the block', async () => {
    const toDelegate = authorization(alice, { to: delegate })
    const revocation = authorization(bob, { to: zeroAddress, nonce: 1 })
    const again = authorization(alice, { to: delegate, nonce: 1 })

    const rowsByTx = await fetchAuthorizations([legacyTx(0), tx(1, [toDelegate, revocation]), tx(2, [again])], block, addressesOn(node({ [alice.address]: delegationCode })))

    expect([...rowsByTx]).to.deep.equal([
      [hashOf(0), []],
      [hashOf(1), [row(1, 0, toDelegate, alice.address, delegationCode), row(1, 1, revocation, bob.address, '0x')]],
      [hashOf(2), [row(2, 0, again, alice.address, delegationCode)]]
    ])
  })

  it('reads each distinct authority\'s code once per block, all at once, through the block\'s addresses, which it joins', async () => {
    let answer
    const nod3 = node({ [alice.address]: delegationCode }, new Promise(resolve => { answer = resolve }))
    const addresses = addressesOn(nod3)
    const txs = [legacyTx(0), tx(1, [authorization(alice, { to: delegate }), authorization(bob, { to: delegate })]), tx(2, [authorization(alice, { to: delegate, nonce: 1 })])]

    const fetching = fetchAuthorizations(txs, block, addresses)
    await new Promise(setImmediate)
    const readsBeforeAnyAnswer = nod3.eth.getCode.args.slice()
    answer()
    await fetching
    await addresses.add(alice.address).fetch()

    expect(readsBeforeAnyAnswer).to.deep.equal([[alice.address, 7], [bob.address, 7]])
    expect(nod3.eth.getCode.args).to.deep.equal([[alice.address, 7], [bob.address, 7]])
    expect(addresses.list().map(({ address }) => address)).to.deep.equal([alice.address, bob.address])
  })

  it('holds a tuple whose signature recovers no key with no authority and no code, and reads no code and adds no address for it', async () => {
    const unrecoverable = { ...authorization(alice, { to: delegate }), s: `0x${'f'.repeat(64)}` }
    const nod3 = node()
    const addresses = addressesOn(nod3)

    const rowsByTx = await fetchAuthorizations([tx(0, [unrecoverable])], block, addresses)

    expect(rowsByTx.get(hashOf(0))[0]).to.include({ delegate, authority: null, authorityCode: null })
    expect(nod3.eth.getCode.called).to.equal(false)
    expect(addresses.list()).to.deep.equal([])
  })

  describe('checked against the block gas limit', function () {
    const tuple = authorization(alice, { to: delegate })
    const twoTuplesOfGas = { ...block, gasLimit: 50000 }

    it('takes a list as long as the gas limit allows, with no warning', async () => {
      const log = { warn: sinon.spy() }

      const rowsByTx = await fetchAuthorizations([tx(0, [tuple, tuple])], twoTuplesOfGas, addressesOn(node()), log)

      expect(rowsByTx.get(hashOf(0))).to.have.lengthOf(2)
      expect(log.warn.called).to.equal(false)
    })

    it('warns about a list longer than the gas limit allows, and keeps every row of it', async () => {
      const log = { warn: sinon.spy() }

      const rowsByTx = await fetchAuthorizations([tx(0, [tuple, tuple, tuple])], twoTuplesOfGas, addressesOn(node()), log)

      expect(rowsByTx.get(hashOf(0))).to.have.lengthOf(3)
      expect(log.warn.callCount).to.equal(1)
      expect(log.warn.firstCall.args[0]).to.match(/3 authorizations, more than the 2 /)
    })

    it('keeps the rows of a list in a block with no gas limit, with no warning', async () => {
      const log = { warn: sinon.spy() }

      const rows = await fetchAuthorizations([tx(0, [tuple])], { number: 7 }, addressesOn(node()), log)

      expect(rows.get(tx(0).hash)).to.have.length(1)
      expect(log.warn.callCount).to.equal(0)
    })
  })
})
