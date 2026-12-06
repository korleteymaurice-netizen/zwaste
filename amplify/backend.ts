import { defineBackend } from '@aws-amplify/backend';
import type { Function as LambdaFunction } from 'aws-cdk-lib/aws-lambda';
import { auth } from './auth/resource';
import { data } from './data/resource';
import { storage } from './storage/resource';
import { bookingOps } from './functions/booking-ops/resource';

const backend = defineBackend({ auth, data, storage, bookingOps });

// Password policy lives on the Cognito user pool, not in defineAuth.
const { cfnUserPool } = backend.auth.resources.cfnResources;
cfnUserPool.policies = {
  passwordPolicy: {
    minimumLength: 10,
    requireLowercase: true,
    requireUppercase: true,
    requireNumbers: true,
    requireSymbols: false,
    temporaryPasswordValidityDays: 3,
  },
};

// booking-ops is the only writer of the data tables and the media bucket.
// The CDK L2 Function exposes addEnvironment; the interface type used by the backend does not.
const fn = backend.bookingOps.resources.lambda as LambdaFunction;

for (const [modelName, table] of Object.entries(backend.data.resources.tables)) {
  // Table names reach the function as TABLE_<Model> environment variables.
  fn.addEnvironment(`TABLE_${modelName}`, table.tableName);
  table.grantReadWriteData(fn);
}

const bucket = backend.storage.resources.bucket;
fn.addEnvironment('MEDIA_BUCKET', bucket.bucketName);
bucket.grantReadWrite(fn);
