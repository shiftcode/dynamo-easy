/**
 * @module mapper
 */
import { BinaryAttribute } from '../type/attribute.type'
import { MapperForType } from './base.mapper'

function binaryFromDb(attributeValue: BinaryAttribute): Uint8Array {
  // the SDK returns binary values as Uint8Array, they are passed on as they are
  if (attributeValue.B instanceof Uint8Array) {
    return attributeValue.B
  } else {
    throw new Error(`there is no B(inary) value defined on given attribute value: ${JSON.stringify(attributeValue)}`)
  }
}

function binaryToDb(modelValue: Uint8Array): BinaryAttribute {
  // an empty binary value is valid for a binary attribute
  if (modelValue instanceof Uint8Array) {
    return { B: modelValue }
  } else {
    throw new Error(`the value for a B(inary) attribute must be a Uint8Array, got ${typeof modelValue}`)
  }
}

// eslint-disable-next-line @typescript-eslint/naming-convention
export const BinaryMapper: MapperForType<Uint8Array, BinaryAttribute> = {
  fromDb: binaryFromDb,
  toDb: binaryToDb,
}
