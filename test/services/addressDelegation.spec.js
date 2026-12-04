import { expect } from 'chai'
import sinon from 'sinon'
import Address from '../../src/services/classes/Address'

const initConfig = { net: { id: '33' } }
const log = { info () {}, error () {}, warn () {}, debug () {}, trace () {} }
const address = '0x00000000000000000000000000000000000de1e9'
const delegate = '0x0000000000000000000000000000000000c0de01'
const delegationCode = `0xef0100${delegate.slice(2)}`
const contractCode = '0x6080604052'
const blockNumber = 7

const nod3 = code => ({ eth: { getBalance: sinon.stub().resolves('0x10'), getCode: sinon.stub().resolves(code) } })

describe('# Address holding delegation code', function () {
  afterEach(() => sinon.restore())

  it('is delegated and not a contract', async () => {
    const delegated = new Address(address, { nod3: nod3(delegationCode), initConfig, log, block: blockNumber })
    await delegated.getCode()

    expect(delegated.isDelegated()).to.equal(true)
    expect(delegated.isContract()).to.equal(false)
  })

  it('is told apart from contract code, which is a contract and not delegated', async () => {
    const contract = new Address(address, { nod3: nod3(contractCode), initConfig, log, block: blockNumber })
    await contract.getCode()

    expect(contract.isDelegated()).to.equal(false)
    expect(contract.isContract()).to.equal(true)
  })

  it('is fetched as an account: no code stored, no contract, no deployment search', async () => {
    const node = nod3(delegationCode)
    const addr = new Address(address, { nod3: node, initConfig, log, block: blockNumber })
    addr.bcSearch = { deploymentBlock: sinon.stub().rejects(new Error('searched')), deploymentTx: sinon.stub().rejects(new Error('searched')) }

    const data = await addr.fetch()

    expect(data.type).to.equal('account')
    expect(data).to.not.have.any.keys('code', 'codeStoredAtBlock', 'deployedCode', 'createdByTx')
    expect(await addr.getContract()).to.equal(undefined)
    expect(addr.bcSearch.deploymentBlock.called).to.equal(false)
    expect(node.eth.getCode.args).to.deep.equal([[address, blockNumber]])
  })
})
