import { SimpleWithPartitionKeyModel as Model } from '../../../test/models'
import { getTableName } from '../get-table-name.function'
import { BatchGetSingleTableRequest } from './batchgetsingletable/batch-get-single-table.request'
import { GetRequest } from './get/get.request'

type Equals<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false
type ExecResult<R extends { exec: () => Promise<unknown> }> = Awaited<ReturnType<R['exec']>>

/*
 * type tests, checked by the compiler (ts-jest reports type errors as a failing test suite):
 * `const x: Equals<A, B> = true` only compiles when A and B are the same type
 */
describe('projectionExpression typing', () => {
  describe('GetRequest', () => {
    it('returns T without projection', () => {
      const request = new GetRequest(<any>null, Model, 'myId')

      const isFull: Equals<ExecResult<typeof request>, Model | null> = true
      expect(isFull).toBe(true)
      expect(request.params.ProjectionExpression).toBeUndefined()
    })

    it('returns Partial<T> with projection', () => {
      const request = new GetRequest(<any>null, Model, 'myId').projectionExpression('age')

      const isPartial: Equals<ExecResult<typeof request>, Partial<Model> | null> = true
      expect(isPartial).toBe(true)
      expect(request.params.ProjectionExpression).toBe('#age')
    })
  })

  describe('BatchGetSingleTableRequest', () => {
    it('returns T[] without projection', () => {
      const request = new BatchGetSingleTableRequest(<any>null, Model, [{ id: 'myId' }])

      const isFull: Equals<ExecResult<typeof request>, Model[]> = true
      expect(isFull).toBe(true)
      expect(request.params.RequestItems[getTableName(Model)].ProjectionExpression).toBeUndefined()
    })

    it('returns Partial<T>[] with projection', () => {
      const request = new BatchGetSingleTableRequest(<any>null, Model, [{ id: 'myId' }]).projectionExpression('age')

      const isPartial: Equals<ExecResult<typeof request>, Array<Partial<Model>>> = true
      expect(isPartial).toBe(true)
      expect(request.params.RequestItems[getTableName(Model)].ProjectionExpression).toBe('#age')
    })
  })
})
