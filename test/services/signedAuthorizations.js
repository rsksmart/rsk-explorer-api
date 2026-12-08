import secp256k1 from 'secp256k1'
import { keccak256, rlp } from '@rsksmart/rsk-utils'

export const regtestChainId = 33

export function account (seed) {
  const privateKey = Buffer.alloc(32, seed)
  const publicKey = secp256k1.publicKeyCreate(privateKey, false)
  return { privateKey, address: `0x${keccak256(publicKey.subarray(1)).slice(-40)}` }
}

const quantity = n => n === 0 ? Buffer.alloc(0) : Buffer.from(n.toString(16).padStart(2, '0'), 'hex')
const hex = bytes => `0x${bytes.toString('hex')}`

// a tuple as the node returns it in authorizationList, signed as RSKIP-545 states
export function authorization (signer, { to, chain = regtestChainId, nonce = 0 }) {
  const preimage = Buffer.concat([Buffer.from([0x05]), rlp.encode([quantity(chain), Buffer.from(to.slice(2), 'hex'), quantity(nonce)])])
  const { signature, recovery } = secp256k1.sign(Buffer.from(keccak256(preimage), 'hex'), signer.privateKey)
  return { chainId: `0x${chain.toString(16)}`, address: to, nonce: `0x${nonce.toString(16)}`, yParity: `0x${recovery}`, r: hex(signature.subarray(0, 32)), s: hex(signature.subarray(32)) }
}
