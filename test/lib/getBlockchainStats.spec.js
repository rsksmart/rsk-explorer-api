import { expect } from 'chai'
import sinon from 'sinon'
import { defaultAbiCoder } from '@ethersproject/abi'
import { RSK_RELEASES } from '@rsksmart/rsk-contract-parser'
import nod3 from '../../src/lib/nod3Connect'
import { getLockingCap } from '../../src/lib/getBlockchainStats'

const lockingCap = '0x1111111111111111'
const papyrus = network => RSK_RELEASES[network].find(release => release.name === 'papyrus').height

describe('# getLockingCap', function () {
  let bridgeCalls

  beforeEach(() => {
    bridgeCalls = sinon.stub(nod3.rpc, 'sendMethod').resolves(defaultAbiCoder.encode(['int256'], [lockingCap]))
  })

  afterEach(() => sinon.restore())

  it('calls the Bridge for the locking cap on regtest', async () => {
    const cap = await getLockingCap(7, 'regtest')

    expect(cap.toHexString()).to.equal(lockingCap)
    expect(bridgeCalls.firstCall.args[0]).to.equal('eth_call')
  })

  it('returns no locking cap on mainnet one block before papyrus, without calling the Bridge', async () => {
    expect(await getLockingCap(papyrus('mainnet') - 1, 'mainnet')).to.equal(null)
    expect(bridgeCalls.called).to.equal(false)
  })

  it('calls the Bridge for the locking cap on mainnet at papyrus', async () => {
    expect((await getLockingCap(papyrus('mainnet'), 'mainnet')).toHexString()).to.equal(lockingCap)
  })

  it('returns no locking cap on testnet one block before papyrus, without calling the Bridge', async () => {
    expect(await getLockingCap(papyrus('testnet') - 1, 'testnet')).to.equal(null)
    expect(bridgeCalls.called).to.equal(false)
  })

  it('calls the Bridge for the locking cap on testnet at papyrus', async () => {
    expect((await getLockingCap(papyrus('testnet'), 'testnet')).toHexString()).to.equal(lockingCap)
  })
})
