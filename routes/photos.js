const crypto = require("crypto");
const express = require("express");
const { QueryCommand, PutCommand } = require("@aws-sdk/lib-dynamodb");
const {
  GetObjectCommand,
  PutObjectCommand,
  HeadObjectCommand,
} = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const { DetectLabelsCommand } = require("@aws-sdk/client-rekognition");
const { s3, ddb, rekognition, BUCKET, TABLE } = require("../lib/aws");

const router = express.Router();

const VIEW_URL_SECONDS = 3600; // presigned image links last 1 hour
const UPLOAD_URL_SECONDS = 300; // upload links last 5 minutes
const MAX_BYTES = 15 * 1024 * 1024; // Rekognition's limit for images stored in S3
const MAX_LABELS = 15;
const MIN_CONFIDENCE = 80;

// Rekognition only accepts JPEG and PNG
const EXT = { "image/jpeg": "jpg", "image/png": "png" };
const UUID = /^[0-9a-f-]{36}$/i;

const keyFor = (userId, photoId, contentType) =>
  `users/${userId}/${photoId}.${EXT[contentType]}`;

const cleanTitle = (t) =>
  String(t || "")
    .replace(/\.[^.]+$/, "")
    .replace(/[-_]+/g, " ")
    .trim()
    .slice(0, 100) || "Untitled photo";

// DynamoDB item -> what the frontend receives
async function toPhoto(item) {
  return {
    id: item.photoId,
    title: item.title,
    tags: Array.from(item.tags || []),
    url: await getSignedUrl(
      s3,
      new GetObjectCommand({ Bucket: BUCKET, Key: item.s3Key }),
      { expiresIn: VIEW_URL_SECONDS },
    ),
  };
}

// ---------- GET /api/photos ----------
router.get("/photos", async (req, res) => {
  try {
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

    items.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
    res.json({ photos: await Promise.all(items.map(toPhoto)) });
  } catch (err) {
    console.error("GET /api/photos failed:", err);
    res.status(500).json({ error: "Could not load photos" });
  }
});

// ---------- POST /api/upload-url ----------
// Step 1: hand the browser a short-lived link it can PUT the file to.
router.post("/upload-url", async (req, res) => {
  try {
    const { contentType } = req.body || {};
    if (!EXT[contentType]) {
      return res
        .status(400)
        .json({ error: "Only JPEG and PNG images are supported" });
    }

    const photoId = crypto.randomUUID();
    const uploadUrl = await getSignedUrl(
      s3,
      new PutObjectCommand({
        Bucket: BUCKET,
        Key: keyFor(req.userId, photoId, contentType),
        ContentType: contentType,
      }),
      { expiresIn: UPLOAD_URL_SECONDS },
    );

    res.json({ photoId, uploadUrl });
  } catch (err) {
    console.error("POST /api/upload-url failed:", err);
    res.status(500).json({ error: "Could not start the upload" });
  }
});

// ---------- POST /api/photos ----------
// Step 3: the file is in S3. Verify it, tag it with Rekognition, save it.
router.post("/photos", async (req, res) => {
  try {
    const { photoId, contentType, title } = req.body || {};
    if (!UUID.test(photoId || "") || !EXT[contentType]) {
      return res.status(400).json({ error: "Invalid request" });
    }

    // The server rebuilds the key itself, so a client can't point at someone else's file.
    const s3Key = keyFor(req.userId, photoId, contentType);

    let head;
    try {
      head = await s3.send(
        new HeadObjectCommand({ Bucket: BUCKET, Key: s3Key }),
      );
    } catch {
      return res
        .status(400)
        .json({ error: "Upload not found. Please try again." });
    }
    if (head.ContentLength > MAX_BYTES) {
      return res.status(413).json({ error: "Image is too large (15 MB max)" });
    }

    let labels;
    try {
      const out = await rekognition.send(
        new DetectLabelsCommand({
          Image: { S3Object: { Bucket: BUCKET, Name: s3Key } },
          MaxLabels: MAX_LABELS,
          MinConfidence: MIN_CONFIDENCE,
        }),
      );
      labels = out.Labels || [];
    } catch (err) {
      console.error("Rekognition failed:", err);
      return res.status(422).json({ error: "Couldn't analyze that image" });
    }

    const tags = [...new Set(labels.map((l) => l.Name.toLowerCase()))];

    const item = {
      userId: req.userId,
      photoId,
      s3Key,
      title: cleanTitle(title),
      tags,
      createdAt: new Date().toISOString(),
    };

    try {
      await ddb.send(
        new PutCommand({
          TableName: TABLE,
          Item: item,
          ConditionExpression: "attribute_not_exists(photoId)", // never overwrite
        }),
      );
    } catch (err) {
      if (err.name === "ConditionalCheckFailedException") {
        return res.status(409).json({ error: "This photo was already saved" });
      }
      throw err;
    }

    res.status(201).json(await toPhoto(item));
  } catch (err) {
    console.error("POST /api/photos failed:", err);
    res.status(500).json({ error: "Could not save the photo" });
  }
});

module.exports = router;
