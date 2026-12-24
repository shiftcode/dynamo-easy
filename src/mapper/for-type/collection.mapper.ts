/**
 * @module mapper
 */
import { hasGenericType, PropertyMetadata } from '../../decorator/metadata/property-metadata.model'
import { notNull } from '../../helper/not-null.function'
import { fromDb, fromDbOne, isNullAttribute, toDb, toDbOne } from '../mapper'
import { AttributeCollectionType } from '../type/attribute-type.type'
import {
  Attribute,
  BinarySetAttribute,
  ListAttribute,
  MapAttribute,
  NullAttribute,
  NumberSetAttribute,
  StringSetAttribute,
} from '../type/attribute.type'
import { assertKnownAttribute, detectCollectionTypeFromValue, isHomogeneous, isSet } from '../util'
import { MapperForType } from './base.mapper'

type CollectionAttributeTypes =
  StringSetAttribute | NumberSetAttribute | BinarySetAttribute | ListAttribute | NullAttribute

function collectionFromDb(
  attributeValue: CollectionAttributeTypes,
  propertyMetadata?: PropertyMetadata<any, CollectionAttributeTypes>,
): any[] | Set<any> {
  const explicitType = propertyMetadata && propertyMetadata.typeInfo ? propertyMetadata.typeInfo.type : null

  let arr: any[]

  // if [L]ist
  if ('L' in attributeValue && attributeValue.L) {
    const name = propertyMetadata?.nameDb ?? ''
    attributeValue.L.forEach((item: Attribute, i: number) => {
      assertKnownAttribute(item, `${name}[${i.toString()}]`)
    })
    if (hasGenericType(propertyMetadata)) {
      arr = attributeValue.L.map((item: Attribute) =>
        isNullAttribute(item) ? null : fromDb((<MapAttribute>item).M, propertyMetadata.typeInfo.genericType),
      )
    } else {
      arr = attributeValue.L.map((v: Attribute) => fromDbOne(v))
    }
    return explicitType && explicitType === Set ? new Set(arr) : arr
  }

  // if [(N|S|B)S]et
  else if ('SS' in attributeValue && attributeValue.SS) {
    arr = attributeValue.SS
  } else if ('NS' in attributeValue && attributeValue.NS) {
    arr = attributeValue.NS.map(parseFloat)
  } else if ('BS' in attributeValue && attributeValue.BS) {
    arr = attributeValue.BS
  } else {
    throw new Error(
      `No Collection Data (SS | NS | BS | L) was found in attribute data, given attributeValue: ${JSON.stringify(
        attributeValue,
      )}`,
    )
  }
  return explicitType && explicitType === Array ? arr : new Set(arr)
}

function collectionToDb(
  propertyValue: any[] | Set<any>,
  propertyMetadata?: PropertyMetadata<any, CollectionAttributeTypes>,
): CollectionAttributeTypes | null {
  if (!(Array.isArray(propertyValue) || isSet(propertyValue))) {
    throw new Error(`Given value must be either Array or Set ${JSON.stringify(propertyValue)}`)
  }

  let collectionType: AttributeCollectionType
  // detect collection type
  if (propertyMetadata) {
    // based on metadata
    collectionType = detectCollectionTypeFromMetadata(propertyMetadata, propertyValue)
  } else {
    // based on value
    // or throw if not a collectionType
    collectionType = detectCollectionTypeFromValue(propertyValue)
  }

  // convert to array if we deal with a set for same behaviour
  propertyValue = isSet(propertyValue) ? Array.from(propertyValue) : propertyValue

  // empty values are not allowed for S(et) types only for L(ist)
  if (collectionType !== 'L' && propertyValue.length === 0) {
    return null
  }

  // null values are not allowed for S(et) types only for L(ist)
  if (collectionType !== 'L' && propertyValue.includes(null)) {
    throw new Error(`null values are not allowed in a ${collectionType} set, value = ${JSON.stringify(propertyValue)}`)
  }

  // undefined values can't be mapped and are not allowed in a L(ist), since dropping them would shift the positions
  const undefinedIndex = collectionType === 'L' ? propertyValue.indexOf(undefined) : -1
  if (undefinedIndex !== -1) {
    const property = propertyMetadata ? ` of property '${propertyMetadata.name.toString()}'` : ''
    throw new Error(
      `undefined is not allowed as list item (index ${undefinedIndex.toString()}${property}), use null or remove the item`,
    )
  }

  // do the mapping depending on type
  switch (collectionType) {
    case 'SS':
      return { SS: propertyValue }
    case 'NS':
      return { NS: propertyValue.map((num) => num.toString()) }
    case 'BS':
      return { BS: propertyValue }
    case 'L':
      if (hasGenericType(propertyMetadata)) {
        return {
          L: propertyValue.map((value) =>
            value === null ? { NULL: true } : { M: toDb(value, propertyMetadata.typeInfo.genericType) },
          ),
        }
      } else {
        return {
          L: propertyValue.map((v) => toDbOne(v)).filter(notNull),
        }
      }
    // no 'default' necessary, all possible cases caught
  }
}

export const CollectionMapper: MapperForType<any[] | Set<any>, CollectionAttributeTypes> = {
  fromDb: collectionFromDb,
  toDb: collectionToDb,
}

function detectCollectionTypeFromMetadata(
  propertyMetadata: PropertyMetadata<any, CollectionAttributeTypes>,
  propertyValue: any,
): AttributeCollectionType {
  const explicitType = propertyMetadata && propertyMetadata.typeInfo ? propertyMetadata.typeInfo.type : null

  if (!(explicitType === Array || explicitType === Set)) {
    throw new Error(
      `only 'Array' and 'Set' are valid values for explicit type, found ${explicitType} on value ${JSON.stringify(
        propertyValue,
      )}`,
    )
  }

  if (propertyMetadata.isSortedCollection) {
    // only the [L]ist type preserves the order
    return 'L'
  }

  if (hasGenericType(propertyMetadata) /* aka ItemType */) {
    // generic type of Set is defined, so decide based on the generic type which db set type should be used
    switch (propertyMetadata.typeInfo.genericType) {
      case String:
        return 'SS'
      case Number:
        return 'NS'
      case Uint8Array:
        return 'BS'
      default:
        // fallback to list if the type is not one of String, Number or Uint8Array
        return 'L'
    }
  }

  // by value (But we know, how to parse it (array or set) which differs from 'detectCollectionTypeFromValue')
  if (explicitType === Array) {
    return 'L'
  }
  if ([...propertyValue].length === 0) {
    /*
     * an empty Set will not be persisted so we just return an arbitrary Set type, it is only important that it is one of
     * S(et)
     */
    return 'SS'
  } else {
    const { homogeneous, type } = isHomogeneous(propertyValue)
    if (homogeneous) {
      switch (type) {
        case 'S':
          return 'SS'
        case 'N':
          return 'NS'
        case 'B':
          return 'BS'
      }
    }
    return 'L'
  }
}
