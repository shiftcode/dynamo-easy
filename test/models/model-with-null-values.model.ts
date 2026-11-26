import { CollectionProperty, GSIPartitionKey, Model, PartitionKey, Property } from '../../src/dynamo-easy'
import { Id, IdMapper } from './model-with-custom-mapper.model'
import { MapperForType } from '../../src/mapper/for-type/base.mapper'
import { StringAttribute } from '../../src/mapper/type/attribute.type'

@Model()
export class NestedModelWithNullValue {
  @Property()
  name: string | null
}

@Model()
export class ModelWithNullValues {
  @PartitionKey()
  id: string

  @Property()
  name: string | null

  @Property({ name: 'renamed_age' })
  age: number | null

  @Property()
  nested: NestedModelWithNullValue | null

  @CollectionProperty({ itemType: NestedModelWithNullValue })
  nestedList: Array<NestedModelWithNullValue | null>

  @Property({ mapper: IdMapper })
  customId: Id | null

  // index keys can't be NULL -> optional instead of nullable (null is still used in tests to verify the behaviour)
  @GSIPartitionKey('anyGSI')
  gsiPk?: string

  untyped: any
}

/**
 * custom mapper for a value which typeOf can't detect (bigint)
 */
export const bigIntMapper: MapperForType<bigint, StringAttribute> = {
  toDb: (value) => ({ S: value.toString() }),
  fromDb: (attributeValue) => BigInt(attributeValue.S),
}

@Model()
export class ModelWithCustomMapperOnUnionType {
  @PartitionKey()
  id: string

  // design type emitted is `Object` because of the union with null
  @Property({ mapper: bigIntMapper })
  counter: bigint | null

  // value type is detectable by typeOf (object -> M)
  @Property({ mapper: IdMapper })
  customId?: Id | null
}
