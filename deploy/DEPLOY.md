# Deploying SnapTag to Elastic Beanstalk

The app runs on one Elastic Beanstalk instance (Node.js platform). On AWS it
uses an IAM role instead of access keys, so `.env` is never uploaded.

Everything below is done in the AWS Console, in **us-west-2 (Oregon)**.

## 1. Build the zip

Commit your changes first. The zip is built from the last commit, not from
uncommitted files.

```bash
npm run package
```

This creates `snaptag-deploy.zip`, which has no `node_modules` and no `.env`.
Beanstalk runs `npm install` and `npm start` itself.

## 2. Give the server permission to use S3, DynamoDB and Rekognition

1. Open **IAM → Roles**. If `aws-elasticbeanstalk-ec2-role` isn't there yet,
   finish step 3 first (Beanstalk can create it), then come back.
2. Open `aws-elasticbeanstalk-ec2-role` → **Add permissions → Create inline policy**.
3. Switch to the **JSON** tab and paste in [`iam-policy.json`](iam-policy.json).
4. Name it `SnapTagAppAccess` and save.

The policy only covers what the app does: reading and writing files under
`users/` in the photo bucket, querying and adding rows in the `Photos` table,
and `DetectLabels` in Rekognition.

## 3. Create the Beanstalk environment

**Elastic Beanstalk → Create application**

| Setting | Value |
| --- | --- |
| Environment tier | Web server environment |
| Application name | `snaptag` |
| Platform | Node.js (latest recommended version) |
| Application code | Upload your code → `snaptag-deploy.zip` |
| Presets | **Single instance (free tier eligible)** |
| Service role | Create and use new service role |
| EC2 instance profile | `aws-elasticbeanstalk-ec2-role` |

Under **Configure updates, monitoring, and logging → Environment properties**,
add these. Copy the Cognito values from your `.env`.

| Name | Value |
| --- | --- |
| `AWS_REGION` | `us-west-2` |
| `BUCKET` | `snaptag-photos-samien-4821` |
| `TABLE` | `Photos` |
| `COGNITO_USER_POOL_ID` | (from `.env`) |
| `COGNITO_CLIENT_ID` | (from `.env`) |

Don't add `AWS_ACCESS_KEY_ID` or `AWS_SECRET_ACCESS_KEY`. The role handles
access, and keys on the server would override it. Don't set `PORT` either,
because Beanstalk sets it.

Create the environment and wait for the health check to turn **Green**
(about 5 minutes). Copy its URL, which looks like
`http://snaptag-env.eba-xxxxxxxx.us-west-2.elasticbeanstalk.com`.

## 4. Let the browser upload to S3 from the new site

1. Open [`s3-cors.json`](s3-cors.json) and replace the placeholder with your
   Beanstalk URL: `http://`, no trailing slash.
2. **S3 → snaptag-photos-samien-4821 → Permissions → Cross-origin resource
   sharing (CORS) → Edit**, paste the file's contents, and save.

If the bucket already has CORS rules, keep any origins you still need.

## 5. Check it works

Open the Beanstalk URL and check that you can:

- [ ] Open the home page.
- [ ] Click **Gallery** and get sent to the login page.
- [ ] Sign up, enter the emailed code, and land on the gallery.
- [ ] Upload a JPG and see tags appear.
- [ ] Sign out, sign back in, and still see the photo.

If something breaks, open **Beanstalk → Logs → Request logs → Last 100 lines**.

| Symptom | Likely cause |
| --- | --- |
| Health is Red right after deploy | An environment property is missing. The server stops if the Cognito IDs aren't set. |
| "Couldn't load the photos" | The IAM policy isn't attached to the role, or `TABLE` / `AWS_REGION` is wrong. |
| Upload fails with a CORS error in the browser console | The Beanstalk URL isn't in the bucket's CORS rules, or it doesn't match exactly. |
| Upload succeeds but tagging fails | Rekognition permission is missing, or the bucket isn't in us-west-2. |

## Updating later

```bash
npm run package
```

Then go to **Beanstalk → your environment → Upload and deploy** and pick the
new zip.

## HTTPS (optional)

A single-instance environment serves plain HTTP. For HTTPS, change the
environment to **Load balanced**, get a certificate from ACM for a domain you
own, and add an HTTPS listener on port 443. After that, use the `https://`
URL in the CORS file. This adds load balancer cost, so skip it unless the
course needs it.
