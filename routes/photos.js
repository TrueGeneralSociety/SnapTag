const express = require("express");
const { QueryCommand } = require("@aws-sdk/lib-dynamodb");
const { GetObjectCommand } = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const { s3, ddb, BUCKET, TABLE } = require("../lib/aws");

const router = express.Router();
const URL_TTL_SECONDS = 3600; // presigned image links last 1 hour

router.get("/photos", async (req, res) => {
  try {
    // Query handles pagination: loop until DynamoDB has no more pages
    const items = [];
    let lastKey;
    do {
      const out = await ddb.send(
        new QueryCommand({
          TableName: TABLE,
          KeyConditionExpression: "userId = :u",
          ExpressionAttributeValues: { ":u": req.userId },
          ExclusiveStartKey: lastKey,
        }),
      );
      items.push(...(out.Items || []));
      lastKey = out.LastEvaluatedKey;
    } while (lastKey);

    // newest first
    items.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));

    const photos = await Promise.all(
      items.map(async (item) => ({
        id: item.photoId,
        title: item.title,
        tags: Array.from(item.tags || []), // works for a list or a string set
        url: await getSignedUrl(
          s3,
          new GetObjectCommand({ Bucket: BUCKET, Key: item.s3Key }),
          { expiresIn: URL_TTL_SECONDS },
        ),
      })),
    );

    res.json({ photos });
  } catch (err) {
    console.error("GET /api/photos failed:", err);
    res.status(500).json({ error: "Could not load photos" });
  }
});

module.exports = router;
