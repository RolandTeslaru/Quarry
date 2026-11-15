// Every test file's first setup: decorator metadata, the test database, Holocron's test index database and Redis.
import 'reflect-metadata';
import { useTestEnv } from '@quarry/platform-kernel/testing/test-env';
import { useOntologyIndexTestEnv } from '@quarry/platform-kernel/testing/ontology-index-test-env';

useTestEnv();
useOntologyIndexTestEnv();
