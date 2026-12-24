import { Model, PartitionKey, Property, SortKey } from '../../src/dynamo-easy'

@Model()
export class ModelWithBinary {
  @PartitionKey()
  id: Uint8Array

  @SortKey()
  sort: Uint8Array

  // design type Uint8Array
  @Property()
  decorated: Uint8Array

  // no metadata, type is derived from the value
  undecorated: Uint8Array

  nested: { data: Uint8Array }

  list: Uint8Array[]
}
