import { NestedObject } from '../../../test/models'
import { ModelWithCollections } from '../../../test/models/model-with-collections.model'
import { CollectionProperty } from '../../decorator/impl/collection/collection-property.decorator'
import { PartitionKey } from '../../decorator/impl/key/partition-key.decorator'
import { Model } from '../../decorator/impl/model/model.decorator'
import { Property } from '../../decorator/impl/property/property.decorator'
import { Metadata } from '../../decorator/metadata/metadata'
import { metadataForModel } from '../../decorator/metadata/metadata-for-model.function'
import { PropertyMetadata } from '../../decorator/metadata/property-metadata.model'
import { BinarySetAttribute, ListAttribute, NumberSetAttribute, StringSetAttribute } from '../type/attribute.type'
import { CollectionMapper } from './collection.mapper'

@Model()
class ModelWithBinarySets {
  @PartitionKey()
  id: string

  // design type Set without item type
  @Property()
  withProperty: Set<Uint8Array>

  @CollectionProperty({ itemType: Uint8Array })
  withUint8ArrayItemType: Set<Uint8Array>
}

describe('collection mapper', () => {
  /*
   * the SDK returns the values of BS attributes as Uint8Array.
   * a binary set read from the db needs to be mapped to a BS again when it is written back.
   */
  describe('binary sets', () => {
    const bytes = () => [new Uint8Array([1, 2]), new Uint8Array([3, 4])]
    const binarySetAttribute = (): BinarySetAttribute => ({ BS: bytes() })
    const propertyMetadata = (property: keyof ModelWithBinarySets): PropertyMetadata<any, any> =>
      <PropertyMetadata<any, any>>metadataForModel(ModelWithBinarySets).forProperty(property)

    describe('no metadata', () => {
      it('to db: Set<Uint8Array> => BS', () => {
        expect(CollectionMapper.toDb(new Set(bytes()))).toEqual(binarySetAttribute())
      })

      it('from db: BS => Set<Uint8Array>', () => {
        const set = <Set<Uint8Array>>CollectionMapper.fromDb(binarySetAttribute())
        expect(set).toBeInstanceOf(Set)
        expect([...set]).toEqual(bytes())
      })

      it('round trip: BS => Set => BS', () => {
        const set = CollectionMapper.fromDb(binarySetAttribute())
        expect(CollectionMapper.toDb(set)).toEqual(binarySetAttribute())
      })
    })

    describe.each(<Array<keyof ModelWithBinarySets>>['withProperty', 'withUint8ArrayItemType'])(
      'with metadata (%s)',
      (property) => {
        it('to db: Set<Uint8Array> => BS', () => {
          expect(CollectionMapper.toDb(new Set(bytes()), propertyMetadata(property))).toEqual(binarySetAttribute())
        })

        it('round trip: BS => Set => BS', () => {
          const set = CollectionMapper.fromDb(binarySetAttribute(), propertyMetadata(property))
          expect(set).toBeInstanceOf(Set)
          expect(CollectionMapper.toDb(set, propertyMetadata(property))).toEqual(binarySetAttribute())
        })
      },
    )
  })

  describe('to db', () => {
    describe('no metadata', () => {
      /*
       * Arrays
       */
      it('arr (homogeneous string) => L', () => {
        const attributeValue = CollectionMapper.toDb(['value1', 'value2', 'value3'])
        expect(attributeValue).toEqual({ L: [{ S: 'value1' }, { S: 'value2' }, { S: 'value3' }] })
      })

      it('arr (homogeneous number) => L', () => {
        const attributeValue = CollectionMapper.toDb([5, 10])
        expect(attributeValue).toEqual({ L: [{ N: '5' }, { N: '10' }] })
      })

      it('arr (homogeneous objects)', () => {
        const attributeValue = <ListAttribute>CollectionMapper.toDb([{ name: 'name1' }, { name: 'name2' }])
        expect(Object.keys(attributeValue)[0]).toBe('L')
        expect(Array.isArray(attributeValue.L)).toBeTruthy()
        expect(attributeValue.L.length).toBe(2)
        expect(attributeValue.L).toEqual([{ M: { name: { S: 'name1' } } }, { M: { name: { S: 'name2' } } }])
      })

      it('arr (heterogeneous)', () => {
        const attributeValue = <ListAttribute>CollectionMapper.toDb(['value1', 10])
        expect(Object.keys(attributeValue)[0]).toBe('L')
        expect(Array.isArray(attributeValue.L)).toBeTruthy()
        expect(attributeValue.L.length).toBe(2)
        expect(attributeValue.L).toEqual([{ S: 'value1' }, { N: '10' }])
      })

      /*
       * Set
       */
      it('set (homogeneous string)', () => {
        const attributeValue = <StringSetAttribute>CollectionMapper.toDb(new Set(['value1', 'value2', 'value3']))
        expect(Object.keys(attributeValue)[0]).toBe('SS')
        expect(Array.isArray(attributeValue.SS)).toBeTruthy()
        expect(attributeValue.SS.length).toBe(3)
        expect(attributeValue.SS).toEqual(['value1', 'value2', 'value3'])
      })

      it('set (homogeneous number)', () => {
        const attributeValue = <NumberSetAttribute>CollectionMapper.toDb(new Set([5, 10]))
        expect(Object.keys(attributeValue)[0]).toBe('NS')
        expect(Array.isArray(attributeValue.NS)).toBeTruthy()
        expect(attributeValue.NS.length).toBe(2)
        expect(attributeValue.NS).toEqual(['5', '10'])
      })

      it('set with objects should throw', () => {
        expect(() => CollectionMapper.toDb(new Set([{ name: 'name1' }, { name: 'name2' }]))).toThrow()
      })

      it('heterogeneous set should throw', () => {
        expect(() => CollectionMapper.toDb(new Set(['value1', 10]))).toThrow()
      })

      /*
       * neither set nor arr or not primitive in set
       */
      it('should throw if neither array nor set', () => {
        expect(() => CollectionMapper.toDb(<any>{ aValue: true })).toThrow()
      })
      it('should throw if set of non primitives', () => {
        expect(() => CollectionMapper.toDb(new Set([{ aValue: true }]))).toThrow()
      })

      it('should throw if list contains undefined', () => {
        expect(() => CollectionMapper.toDb(['a', undefined, 5])).toThrow(
          'undefined is not allowed as list item (index 1)',
        )
      })
    })

    describe('with metadata', () => {
      const metadata: PropertyMetadata<any> = <any>{
        typeInfo: {
          type: Array,
        },
        isSortedCollection: true,
      }

      it('should throw with property name if list contains undefined', () => {
        const meta = metadataForModel(ModelWithCollections).forProperty('arrayOfNestedModelToList')
        expect(() => CollectionMapper.toDb([undefined], <any>meta)).toThrow(
          "undefined is not allowed as list item (index 0 of property 'arrayOfNestedModelToList')",
        )
      })

      it('set (homogeneous, generic type is string)', () => {
        const attributeValue = <StringSetAttribute>CollectionMapper.toDb(new Set(['value1', 'value2', 'value3']), <any>{
          typeInfo: { type: Set, genericType: String },
        })
        expect(Object.keys(attributeValue)[0]).toBe('SS')
        expect(Array.isArray(attributeValue.SS)).toBeTruthy()
        expect(attributeValue.SS.length).toBe(3)
        expect(attributeValue.SS).toEqual(['value1', 'value2', 'value3'])
      })

      it.each([
        { value: new Set(['value1', null]), genericType: String, type: Set },
        { value: new Set([1, null]), genericType: Number, type: Set },
        { value: ['value1', null], genericType: String, type: Array },
        { value: [1, null], genericType: Number, type: Array },
      ])('should throw for null in $type.name<$genericType.name> (set attribute)', ({ value, genericType, type }) => {
        expect(() => CollectionMapper.toDb(value, <any>{ typeInfo: { type, genericType } })).toThrow(
          'null values are not allowed',
        )
      })

      it('should map null in (L)ist to NULL', () => {
        expect(CollectionMapper.toDb(['value1', null], <any>metadata)).toEqual({ L: [{ S: 'value1' }, { NULL: true }] })
      })

      it('sorted arr (homogeneous string)', () => {
        const attributeValue = <ListAttribute>CollectionMapper.toDb(['value1', 'value2', 'value3'], <any>metadata)
        expect(Object.keys(attributeValue)[0]).toBe('L')
        expect(Array.isArray(attributeValue.L)).toBeTruthy()
        expect(attributeValue.L.length).toBe(3)
        expect(attributeValue.L).toEqual([{ S: 'value1' }, { S: 'value2' }, { S: 'value3' }])
      })

      it('sorted arr (homogeneous number)', () => {
        const attributeValue = <ListAttribute>CollectionMapper.toDb([5, 10], <any>metadata)
        expect(Object.keys(attributeValue)[0]).toBe('L')
        expect(Array.isArray(attributeValue.L)).toBeTruthy()
        expect(attributeValue.L.length).toBe(2)
        expect(attributeValue.L).toEqual([{ N: '5' }, { N: '10' }])
      })

      it('sorted set (homogeneous string)', () => {
        const attributeValue = <ListAttribute>(
          CollectionMapper.toDb(new Set(['value1', 'value2', 'value3']), <any>metadata)
        )
        expect(Object.keys(attributeValue)[0]).toBe('L')
        expect(Array.isArray(attributeValue.L)).toBeTruthy()
        expect(attributeValue.L.length).toBe(3)
        expect(attributeValue.L).toEqual([{ S: 'value1' }, { S: 'value2' }, { S: 'value3' }])
      })

      it('sorted set (homogeneous number)', () => {
        const attributeValue = <ListAttribute>CollectionMapper.toDb([5, 10], <any>metadata)
        expect(Object.keys(attributeValue)[0]).toBe('L')
        expect(Array.isArray(attributeValue.L)).toBeTruthy()
        expect(attributeValue.L.length).toBe(2)
        expect(attributeValue.L).toEqual([{ N: '5' }, { N: '10' }])
      })

      it('set with generic number type', () => {
        const meta: PropertyMetadata<any, NumberSetAttribute> = {
          name: 'aName',
          nameDb: 'aName',
          typeInfo: {
            type: Set,
            genericType: Number,
          },
        }
        const r = CollectionMapper.toDb(new Set([1, 2, 3, 5]), <any>meta)
        expect(r).toEqual({ NS: ['1', '2', '3', '5'] })
      })

      it('without generic type but actually set of numbers', () => {
        const meta: PropertyMetadata<any, NumberSetAttribute> = {
          name: 'aName',
          nameDb: 'aName',
          typeInfo: {
            type: Set,
          },
        }
        const r = CollectionMapper.toDb(new Set([1, 2, 3, 5]), <any>meta)
        expect(r).toEqual({ NS: ['1', '2', '3', '5'] })
      })

      it('throws if explicit type is neither array nor set', () => {
        const meta: PropertyMetadata<any, NumberSetAttribute> = {
          name: 'aName',
          nameDb: 'aName',
          typeInfo: {
            type: Number,
          },
        }
        expect(() => CollectionMapper.toDb(new Set([0, 1, 1, 2, 3, 5]), <any>meta)).toThrow()
      })
    })

    describe('with CollectionProperty decorator', () => {
      let metadata: Metadata<ModelWithCollections>
      let aDate: Date
      let aStringArray: string[]
      let aNestedObject: NestedObject

      beforeEach(() => {
        metadata = metadataForModel(ModelWithCollections)
        aDate = new Date()
        aStringArray = ['Hello', 'World']
        aNestedObject = { id: 'myId' }
      })

      it('array to (L)ist (itemType)', () => {
        const propMeta = metadata.forProperty('arrayOfNestedModelToList')
        const val: ModelWithCollections['arrayOfNestedModelToList'] = [{ updated: aDate }]

        expect(CollectionMapper.toDb(val, <any>propMeta)).toEqual({
          L: [{ M: { updated: { S: aDate.toISOString() } } }],
        })
      })
      it('set to (L)ist (itemType)', () => {
        const propMeta = metadata.forProperty('setOfNestedModelToList')
        const val: ModelWithCollections['setOfNestedModelToList'] = new Set([{ updated: aDate }])

        expect(CollectionMapper.toDb(val, <any>propMeta)).toEqual({
          L: [{ M: { updated: { S: aDate.toISOString() } } }],
        })
      })

      it('array to (L)ist (nested object)', () => {
        const propMeta = metadata.forProperty('arrayOfObjectsToList')
        const val: ModelWithCollections['arrayOfObjectsToList'] = [aNestedObject]

        expect(CollectionMapper.toDb(val, <any>propMeta)).toEqual({ L: [{ M: { id: { S: aNestedObject.id } } }] })
      })
      it('set to (L)ist (nested object)', () => {
        const propMeta = metadata.forProperty('setOfObjectsToList')
        const val: ModelWithCollections['setOfObjectsToList'] = new Set([aNestedObject])

        expect(CollectionMapper.toDb(val, <any>propMeta)).toEqual({ L: [{ M: { id: { S: aNestedObject.id } } }] })
      })

      it('array to List ', () => {
        const propMeta = metadata.forProperty('arrayOfStringToSet')
        const val: ModelWithCollections['arrayOfStringToSet'] = aStringArray

        expect(CollectionMapper.toDb(val, <any>propMeta)).toEqual({ L: aStringArray.map((t) => ({ S: t })) })
      })
      it('set to (S)et (primitive type)', () => {
        const propMeta = metadata.forProperty('setOfStringToSet')
        const val: ModelWithCollections['setOfStringToSet'] = new Set(aStringArray)

        expect(CollectionMapper.toDb(val, <any>propMeta)).toEqual({ SS: aStringArray })
      })
    })
  })

  describe('from db', () => {
    describe('no metadata', () => {
      /*
       * S(et)
       */
      it('arr (homogeneous string)', () => {
        const stringSet = <Set<string>>CollectionMapper.fromDb({ SS: ['value1', 'value2', 'value3'] })
        expect(stringSet instanceof Set).toBeTruthy()
        expect(stringSet.size).toBe(3)
        expect(typeof Array.from(stringSet)[0]).toBe('string')
      })

      it('arr (homogeneous number)', () => {
        const numberSet = <Set<number>>CollectionMapper.fromDb({ NS: ['25', '10'] })
        expect(numberSet instanceof Set).toBeTruthy()
        expect(numberSet.size).toBe(2)
        expect(typeof Array.from(numberSet)[0]).toBe('number')
      })

      it('throws if not a L|SS|NS|BS', () => {
        expect(() => CollectionMapper.fromDb(<any>{ S: 'not a list' })).toThrow()
      })
    })
  })
})
