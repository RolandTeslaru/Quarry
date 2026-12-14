-- Pending dataset updates must use the same transaction shape as new commits.
UPDATE durable.outbox AS message
   SET payload = jsonb_set(
       message.payload #- '{transaction,datasetRid}',
       '{transaction,targetRid}',
       message.payload #> '{transaction,datasetRid}'
   )
  FROM durable.event_listener AS listener
 WHERE listener.topic = 'catalog:dataset:updated'
   AND listener.queue_name = message.queue_name
   AND message.payload #> '{transaction,datasetRid}' IS NOT NULL;
