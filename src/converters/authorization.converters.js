import { toDecimalString, toSmallInt, toQuantity } from '../lib/quantity'

export function rawAuthorizationToEntity ({ chainId, nonce, yParity, ...row }) {
  return { ...row, chainId: toDecimalString(chainId), nonce: toDecimalString(nonce), yParity: toSmallInt(yParity) }
}

export function authorizationEntityToRaw ({ chainId, nonce, yParity, ...row }) {
  return { ...row, chainId: toQuantity(chainId), nonce: toQuantity(nonce), yParity: toQuantity(yParity) }
}
