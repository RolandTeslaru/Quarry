// Every test file's first setup: decorator metadata, then the test database, Holocron's test index database and Redis.
import 'reflect-metadata';
import { useOntologyIndexTestEnv } from '@quarry/platform-kernel/testing/ontology-index-test-env';
import { useTestEnv } from '@quarry/platform-kernel/testing/test-env';

useTestEnv();
useOntologyIndexTestEnv();
