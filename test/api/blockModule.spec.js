import { expect } from 'chai'
import { Block } from '../../src/api/modules/Block'

const rejectionOf = promise => promise.then(() => null, error => error.message)

describe('# API blocks module', function () {
  it('rejects saveBlock like any unknown action', async () => {
    const blocks = new Block('Blocks')

    const saveBlock = await rejectionOf(blocks.run('saveBlock', { number: '1' }))
    const madeUp = await rejectionOf(blocks.run('notAnAction', { number: '1' }))

    expect(saveBlock).to.equal(madeUp.replace('notAnAction', 'saveBlock'))
  })
})
