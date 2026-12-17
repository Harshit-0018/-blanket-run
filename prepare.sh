#!/usr/bin/env bash
set -eu
npm ci
npm test
npm run build
mkdir -p .stage
cp api.mjs .stage/
cp -r dist .stage/
# Use the Lambda Node runtime's bundled AWS SDK.
sam validate --region ap-south-1
sam deploy --guided --region ap-south-1 --stack-name blanket-run --capabilities CAPABILITY_IAM --resolve-s3
