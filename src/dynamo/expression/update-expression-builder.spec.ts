import { ModelWithNullValues } from '../../../test/models/model-with-null-values.model'
import { ModelWithABunchOfIndexes, SimpleWithPartitionKeyModel, UpdateModel } from '../../../test/models'
import { SpecialCasesModel } from '../../../test/models/special-cases-model.model'
import { metadataForModel } from '../../decorator/metadata/metadata-for-model.function'
import { UpdateActionDef } from './type/update-action-def'
import { buildUpdateExpression } from './update-expression-builder'

describe('buildUpdateExpression', () => {
  const metaDataS = metadataForModel(SimpleWithPartitionKeyModel)

  it('should set null value as NULL attribute', () => {
    const exp = buildUpdateExpression(
      'name',
      new UpdateActionDef('SET', 'set'),
      [null],
      [],
      metadataForModel(ModelWithNullValues),
    )
    expect(exp).toEqual({
      attributeNames: { '#name': 'name' },
      attributeValues: { ':name': { NULL: true } },
      statement: '#name = :name',
      type: 'SET',
    })
  })

  describe('null value on index key', () => {
    const op = new UpdateActionDef('SET', 'set')

    it.each([
      ['GSI partition key', 'gsiPk', metadataForModel(ModelWithNullValues)],
      ['GSI partition key', 'active', metadataForModel(ModelWithABunchOfIndexes)],
      ['LSI sort key', 'count', metadataForModel(ModelWithABunchOfIndexes)],
    ])('should map null to NULL for set(null) on %s %s', (_, attributePath, metadata) => {
      const exp = buildUpdateExpression(attributePath, op, [null], [], <any>metadata)
      expect(exp).toEqual({
        attributeNames: { [`#${attributePath}`]: attributePath },
        attributeValues: { [`:${attributePath}`]: { NULL: true } },
        statement: `#${attributePath} = :${attributePath}`,
        type: 'SET',
      })
    })

    it('should map null to NULL for set(null, true) (if_not_exists) on index key', () => {
      const exp = buildUpdateExpression('gsiPk', op, [null, true], [], metadataForModel(ModelWithNullValues))
      expect(exp).toEqual({
        attributeNames: { '#gsiPk': 'gsiPk' },
        attributeValues: { ':gsiPk': { NULL: true } },
        statement: '#gsiPk = if_not_exists(#gsiPk, :gsiPk)',
        type: 'SET',
      })
    })

    it('should build remove expression for index key', () => {
      const exp = buildUpdateExpression(
        'gsiPk',
        new UpdateActionDef('REMOVE', 'remove'),
        [],
        [],
        metadataForModel(ModelWithNullValues),
      )
      expect(exp).toEqual({
        attributeNames: { '#gsiPk': 'gsiPk' },
        attributeValues: {},
        statement: '#gsiPk',
        type: 'REMOVE',
      })
    })
  })

  const metaDataU = metadataForModel(UpdateModel)

  it('should throw when operation.action is unknown', () => {
    const unknownOp = new UpdateActionDef('SET', <any>'subtract')
    expect(() => buildUpdateExpression('age', unknownOp, [3], [], metaDataS)).toThrow()
  })

  describe('incrementBy', () => {
    const op = new UpdateActionDef('SET', 'incrementBy')

    it('should build expression', () => {
      const exp = buildUpdateExpression('age', op, [23], [], metaDataS)
      expect(exp).toEqual({
        attributeNames: { '#age': 'age' },
        attributeValues: { ':age': { N: '23' } },
        statement: '#age = #age + :age',
        type: 'SET',
      })
    })

    it('should build expression for number at document path ', () => {
      const exp = buildUpdateExpression('numberValues[0]', op, [23], [], metaDataU)
      expect(exp).toEqual({
        attributeNames: { '#numberValues': 'numberValues' },
        attributeValues: { ':numberValues_at_0': { N: '23' } },
        statement: '#numberValues[0] = #numberValues[0] + :numberValues_at_0',
        type: 'SET',
      })
    })

    it('should throw when not number', () => {
      expect(() => buildUpdateExpression('age', op, ['notANumber'], [], metaDataS)).toThrow()
    })
  })

  describe('decrementBy', () => {
    const op = new UpdateActionDef('SET', 'decrementBy')
    it('should build expression', () => {
      const exp = buildUpdateExpression('age', op, [23], [], metaDataS)
      expect(exp).toEqual({
        attributeNames: { '#age': 'age' },
        attributeValues: { ':age': { N: '23' } },
        statement: '#age = #age - :age',
        type: 'SET',
      })
    })

    it('should build expression for number at document path ', () => {
      const exp = buildUpdateExpression('numberValues[0]', op, [23], [], metaDataU)
      expect(exp).toEqual({
        attributeNames: { '#numberValues': 'numberValues' },
        attributeValues: { ':numberValues_at_0': { N: '23' } },
        statement: '#numberValues[0] = #numberValues[0] - :numberValues_at_0',
        type: 'SET',
      })
    })

    it('should throw when not number', () => {
      expect(() => buildUpdateExpression('age', op, ['notANumber'], [], metaDataS)).toThrow()
    })
  })

  describe('set', () => {
    const op = new UpdateActionDef('SET', 'set')

    it('should build set expression for number[]', () => {
      const exp = buildUpdateExpression('numberValues', op, [[23]], [], metaDataU)
      expect(exp).toEqual({
        attributeNames: { '#numberValues': 'numberValues' },
        attributeValues: { ':numberValues': { L: [{ N: '23' }] } },
        statement: '#numberValues = :numberValues',
        type: 'SET',
      })
    })

    describe('should build set expression for empty collection', () => {
      it('array', () => {
        const exp = buildUpdateExpression('addresses', op, [[]], [], metaDataU)
        expect(exp).toEqual({
          attributeNames: { '#addresses': 'addresses' },
          attributeValues: { ':addresses': { L: [] } },
          statement: '#addresses = :addresses',
          type: 'SET',
        })
      })
    })

    it('should build set expression for number at document path', () => {
      const exp = buildUpdateExpression('numberValues[0]', op, [23], [], metaDataU)
      expect(exp).toEqual({
        attributeNames: { '#numberValues': 'numberValues' },
        attributeValues: { ':numberValues_at_0': { N: '23' } },
        statement: '#numberValues[0] = :numberValues_at_0',
        type: 'SET',
      })
    })

    // it('should build set expression for custom type at document path', () => {
    //   const now = new Date()
    //   const exp = buildUpdateExpression('informations[0]', op, [{details: 'my detail', createdAt: now}], [], metaDataU)
    //   expect(exp).toEqual({
    //     attributeNames: { '#informations': 'informations' },
    //     attributeValues: { ':informations_at_0': { M: {details: {S: 'my detail' }, createdAt: dateToNumberMapper.toDb(now)} }},
    //     statement: '#informations[0] = :informations_at_0',
    //     type: 'SET',
    //   })
    // })
  })
  // describe('setAt', () => {})
  // describe('appendToList', () => {})
  // describe('remove', () => {})
  // describe('removeFromListAt', () => {})

  /*
   * DynamoDB supports empty lists ({ L: [] }) and empty maps ({ M: {} }) as attribute values,
   * so they need to reach the expression attribute values unchanged
   */
  describe('empty lists and maps', () => {
    const setOp = new UpdateActionDef('SET', 'set')
    const appendOp = new UpdateActionDef('SET', 'appendToList')

    it('should set an empty list', () => {
      // update('list').set([])
      const exp = buildUpdateExpression('list', setOp, [[]], [], undefined)
      expect(exp).toEqual({
        attributeNames: { '#list': 'list' },
        attributeValues: { ':list': { L: [] } },
        statement: '#list = :list',
        type: 'SET',
      })
    })

    it('should set an empty map', () => {
      // update('obj').set({})
      const exp = buildUpdateExpression('obj', setOp, [{}], [], undefined)
      expect(exp).toEqual({
        attributeNames: { '#obj': 'obj' },
        attributeValues: { ':obj': { M: {} } },
        statement: '#obj = :obj',
        type: 'SET',
      })
    })

    it('should set an empty list with ifNotExists', () => {
      // update('list').set([], true)
      const exp = buildUpdateExpression('list', setOp, [[], true], [], undefined)
      expect(exp).toEqual({
        attributeNames: { '#list': 'list' },
        attributeValues: { ':list': { L: [] } },
        statement: '#list = if_not_exists(#list, :list)',
        type: 'SET',
      })
    })

    it('should set an empty map with ifNotExists', () => {
      // update('obj').set({}, true)
      const exp = buildUpdateExpression('obj', setOp, [{}, true], [], undefined)
      expect(exp).toEqual({
        attributeNames: { '#obj': 'obj' },
        attributeValues: { ':obj': { M: {} } },
        statement: '#obj = if_not_exists(#obj, :obj)',
        type: 'SET',
      })
    })

    it('should keep empty list and empty map nested in a map', () => {
      // update('obj').set({ tags: [], details: {}, age: 25 })
      const exp = buildUpdateExpression('obj', setOp, [{ tags: [], details: {}, age: 25 }], [], undefined)
      expect(exp.attributeValues).toEqual({
        ':obj': { M: { tags: { L: [] }, details: { M: {} }, age: { N: '25' } } },
      })
    })

    it('should keep empty list and empty map nested in a list', () => {
      // update('list').set(['a', [], {}])
      const exp = buildUpdateExpression('list', setOp, [['a', [], {}]], [], undefined)
      expect(exp.attributeValues).toEqual({ ':list': { L: [{ S: 'a' }, { L: [] }, { M: {} }] } })
    })

    it('should append an empty list', () => {
      // update('list').appendToList([])
      const exp = buildUpdateExpression('list', appendOp, [[]], [], undefined)
      expect(exp).toEqual({
        attributeNames: { '#list': 'list' },
        attributeValues: { ':list': { L: [] } },
        statement: '#list = list_append(#list, :list)',
        type: 'SET',
      })
    })
  })

  describe('add', () => {
    const op = new UpdateActionDef('ADD', 'add')

    it('should build add expression for numbers', () => {
      const exp = buildUpdateExpression('age', op, [23], [], metaDataS)
      expect(exp).toEqual({
        attributeNames: { '#age': 'age' },
        attributeValues: { ':age': { N: '23' } },
        statement: '#age :age',
        type: 'ADD',
      })
    })

    it('should work with customMapper (1)', () => {
      const metaDataC = metadataForModel(SpecialCasesModel)
      const exp = buildUpdateExpression('myChars', op, ['abc'], [], metaDataC)
      expect(exp).toEqual({
        attributeNames: { '#myChars': 'myChars' },
        attributeValues: { ':myChars': { SS: ['a', 'b', 'c'] } },
        statement: '#myChars :myChars',
        type: 'ADD',
      })
    })

    it('should throw when not number or a set value', () => {
      expect(() => buildUpdateExpression('age', op, ['notANumber'], [], metaDataS)).toThrow()
    })

    it('should throw when no value for attributeValue was given', () => {
      expect(() => buildUpdateExpression('age', op, [], [], metaDataS)).toThrow()
    })
  })

  describe('removeFromSet', () => {
    const op = new UpdateActionDef('DELETE', 'removeFromSet')

    it('should build the expression', () => {
      const exp = buildUpdateExpression('topics', op, [new Set(['val1', 'val2'])], [], metaDataU)
      expect(exp).toEqual({
        attributeNames: { '#topics': 'topics' },
        attributeValues: { ':topics': { SS: ['val1', 'val2'] } },
        statement: '#topics :topics',
        type: 'DELETE',
      })
    })

    it('should throw when not a set value', () => {
      expect(() => buildUpdateExpression('topics', op, ['notASet'], [], metaDataU)).toThrow()
    })

    it('should throw when no value was given', () => {
      expect(() => buildUpdateExpression('topics', op, [], [], metaDataU)).toThrow()
    })
  })
})
