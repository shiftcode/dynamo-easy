# Migrate dynamo-easy to aws-sdk v3

## 📋 To complete before releasing

- [x] Make sure the snippets compile
- [x] Make tests compile and run successfully
- [x] Search for `TODO v3:` in the code to see open issues / notes, and create followup issues to decide if we have more to fix prior to a major release or keep it for later follow-up
- [x] Check on new attribute type [$UnknownAttribute](./src/mapper/type/attribute.type.ts) and implement tests
- [x] Remove [sessionValidityEnsurer](./src/config/dynamo-easy-config.ts) and add demo with using [middleware stack](https://github.com/aws/aws-sdk-js-v3#middleware-stack)
      to implement the same
  - [x] The old behavior (sessionValidityEnsurer) was executed before every request, with the new implementation we
        only react to failing requests, so we should probably provide a way to automatically retry failed requests after
        successfully refreshing any invalid session.
- [x] Switch to new implementation of pagination, see [official doc](https://github.com/aws/aws-sdk-js-v3#paginators).
- [ ] ~~Use middleware stack to implement verbose logging of request / response data~~
- [x] Update [dynamo-easy-demo](https://github.com/shiftcode/dynamo-easy-demo) see [this](https://github.com/shiftcode/dynamo-easy-demo/issues/1) issue
- [x] Check if we still need to implement our custom retry backoff behaviour, since it seems that v3 has some reasonable default behaviour. (see [https://github.com/aws/aws-sdk-js-v3?tab=readme-ov-file#example-pagination-usage](https://github.com/smithy-lang/smithy-typescript/blob/main/packages/util-retry/README.md#default))

## 💥 Breaking changes

### `DynamoDBClient` instead of the aggregated `DynamoDB` client

dynamo-easy now calls the modular `DynamoDBClient` directly with commands (`client.send(new GetItemCommand(params))`).
`DynamoStore`, `BatchGetRequest`, `BatchWriteRequest`, `TransactGetRequest` and `TransactWriteRequest` take a
`DynamoDBClient` in their constructor instead of a `DynamoDB` instance. The same applies to all store request classes
(`GetRequest`, `PutRequest`, `UpdateRequest`, `DeleteRequest`, `QueryRequest`, `ScanRequest`,
`BatchGetSingleTableRequest`, `BatchWriteSingleTableRequest`, `TransactGetSingleTableRequest`), which previously took
the internal `DynamoDbWrapper`.

```ts
// before
import { DynamoDB } from '@aws-sdk/client-dynamodb'
const store = new DynamoStore(Person, new DynamoDB({}))

// after
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
const store = new DynamoStore(Person, new DynamoDBClient({}))
```

### `dynamoDB` getter replaced by `client`

The `get dynamoDB()` getter on `DynamoStore`, `BatchGetRequest`, `BatchWriteRequest`, `TransactGetRequest` and
`TransactWriteRequest` was removed. Use the `readonly client: DynamoDBClient` property instead. Store request classes
expose `client` instead of `dynamoDBWrapper`.

### `DynamoDbWrapper` removed

`DynamoDbWrapper` was removed. Use the `DynamoDBClient` with commands directly. The `key condition expression must be defined` check moved from the wrapper into `QueryRequest`.

### Responses include `$metadata`

Responses are typed with the SDK `*CommandOutput` types. `execNoMap()` results and the `execFullResponse()` results of
`GetRequest`, `PutRequest`, `UpdateRequest`, `DeleteRequest`, `QueryRequest`, `ScanRequest`, `BatchWriteRequest`,
`BatchWriteSingleTableRequest`, `TransactWriteRequest` and `TransactGetSingleTableRequest` include the `$metadata`
property of the response.

### Response types extend the SDK output types

`GetResponse`, `QueryResponse`, `ScanResponse`, `PutResponse`, `UpdateResponse`, `DeleteResponse`,
`BatchGetSingleTableResponse`, `BatchGetFullResponse` and `TransactGetFullResponse` now extend the corresponding SDK
output type (with the raw item(s) replaced by the mapped model item(s)) instead of redeclaring a subset of its fields.
All other fields of the SDK output (e.g. `ScannedCount`, `LastEvaluatedKey`, `ItemCollectionMetrics`) are therefore
available on the typed response as well.

### `null` values are persisted as `NULL`

Previously, properties with a `null` value were silently dropped when mapping to DynamoDB, and `NULL` attributes were
dropped when mapping from DynamoDB. Now `null` is mapped to `{ NULL: true }` and back to `null`, on all levels
(top-level properties, nested objects and list items). This also applies to properties with an explicit type or a custom
mapper (the custom mapper is not called for `null` / `NULL`), and to expression values, so `update(...).set(null)` and
`attribute(...).equals(null)` now work as expected.

- `undefined` values are still omitted. Use `undefined` (or `remove()` in update expressions) if an attribute should not
  be written.
- `null` values of partition / sort key properties still throw.
- `null` values of index key properties (GSI / LSI) are still omitted, because DynamoDB rejects `NULL` for index key
  attributes. This keeps sparse indexes working.
- A design type of `Object` (what TypeScript emits for `any`, interfaces and union types like `string | null` or
  `MyModel | null`) is no longer treated as an explicit type, the type is derived from the value instead. Before, such
  properties were mapped with the object mapper.

### Binary values are `Uint8Array`, `Buffer` requires a custom mapper

The SDK v3 returns binary values as `Uint8Array`, with v2 they were `Buffer` instances in Node.js. dynamo-easy passes
them on as they are, so the items of a binary set (`BS`) read from DynamoDB are now `Uint8Array`s.

- Type binary sets as `Set<Uint8Array>` instead of `Set<Buffer>`.
- `@CollectionProperty({ itemType: Buffer })` throws, use `itemType: Uint8Array` or an `itemMapper` (see below).
- `Buffer`-only methods are not available on the values read from DynamoDB. Note that `toString('base64')` does not
  throw on a `Uint8Array` but returns the comma separated bytes.
- `Buffer` values can still be written, a `Buffer` is a `Uint8Array`.

```ts
// before
@CollectionProperty({ itemType: Buffer })
hashes: Set<Buffer>

// after
@CollectionProperty({ itemType: Uint8Array })
hashes: Set<Uint8Array>
```

If you need `Buffer` instances, use a custom mapper:

```ts
const bufferMapper: MapperForType<Buffer, BinaryAttribute> = {
  toDb: (value) => ({ B: value }),
  fromDb: (attribute) => Buffer.from(attribute.B.buffer, attribute.B.byteOffset, attribute.B.byteLength),
}

@CollectionProperty({ itemMapper: bufferMapper })
hashes: Set<Buffer>
```

### Batch requests give up after 10 follow-up requests

`BatchGetRequest`, `BatchWriteRequest`, `BatchGetSingleTableRequest` and `BatchWriteSingleTableRequest` resend
unprocessed keys / items with an exponential backoff (full jitter, a single delay is capped at 20 seconds). Previously
this was repeated until everything was processed, now the request rejects after 10 follow-up requests:

- batch write rejects with a `BatchWriteUnprocessedItemsError`. `unprocessedItems` contains the put / delete requests
  per table which were not written, all other items were written.
- batch get rejects with a `BatchGetUnprocessedKeysError`. `unprocessedKeys` contains the keys per table which were not
  read, `responses` the items per table which were fetched until then.

Both contain the raw DynamoDB attributes (use `fromDb` to map items) and can be used as `RequestItems` of a
`BatchWriteItemCommand` / `BatchGetItemCommand`.

```ts
try {
  await store.batchWrite().put(items).exec()
} catch (err) {
  if (err instanceof BatchWriteUnprocessedItemsError) {
    // e.g. retry later
    await client.send(new BatchWriteItemCommand({ RequestItems: err.unprocessedItems }))
  } else {
    throw err
  }
}
```

### Batch `exec` methods take an options object

`exec()`, `execFullResponse()` and `execNoMap()` of the batch requests took `backoffTimer` and `throttleTimeSlot` as
positional parameters. They now take a single `BatchRetryOptions` object, which also allows to change the max delay and
the max number of follow-up requests. All properties are optional.

```ts
// before
await request.exec(myBackoffTimer, 500)

// after
await request.exec({ backoffTimer: myBackoffTimer, throttleTimeSlot: 500 })

// previous behavior: repeat until everything is processed
await request.exec({ maxRetries: Infinity })
```

| option             | default                              |                                                             |
| ------------------ | ------------------------------------ | ----------------------------------------------------------- |
| `backoffTimer`     | exponential backoff with full jitter | creates the generator for the number of time slots to wait  |
| `throttleTimeSlot` | `1000`                               | duration of a time slot in ms                               |
| `maxDelay`         | `20000`                              | upper bound in ms for a single delay                        |
| `maxRetries`       | `10`                                 | max number of follow-up requests before the request rejects |

## ✨ New features

### Binary attributes (`B`)

Single binary values are now mapped to the `B` attribute type and back, before only binary sets were supported.
A `Uint8Array` value works without a decorator, as a decorated property, nested in objects and lists, as partition /
sort key and as value in condition and update expressions. Values read from DynamoDB are always `Uint8Array`s.

```ts
@Model()
class Document {
  @PartitionKey()
  id: Uint8Array

  content: Uint8Array
}
```

`Buffer` is not supported as declared type of a decorated property. Declare it as `Uint8Array`, or use a custom mapper
to get `Buffer` instances (`@Property({ mapper: bufferMapper })`, see the breaking changes above).

## Useful Links

- [Doc in Repo](https://github.com/aws/aws-sdk-js-v3)
- [Official migration Guide](https://github.com/aws/aws-sdk-js-v3/blob/main/UPGRADING.md)
