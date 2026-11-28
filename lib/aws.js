const { S3Client } = require("@aws-sdk/client-s3");
const { DynamoDBClient } = require("@aws-sdk/client-dynamodb");
const { DynamoDBDocumentClient } = require("@aws-sdk/lib-dynamodb");
const { RekognitionClient } = require("@aws-sdk/client-rekognition");

const region = process.env.AWS_REGION;

module.exports = {
  s3: new S3Client({ region }),
  ddb: DynamoDBDocumentClient.from(new DynamoDBClient({ region })),
  rekognition: new RekognitionClient({ region }),
  BUCKET: process.env.BUCKET,
  TABLE: process.env.TABLE || "Photos",
};
