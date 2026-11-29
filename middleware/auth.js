// Verifies the Cognito access token sent as "Authorization: Bearer <token>"
// and sets req.userId to the user's Cognito id (the token's "sub" claim).
const { CognitoJwtVerifier } = require("aws-jwt-verify");

const { COGNITO_USER_POOL_ID, COGNITO_CLIENT_ID } = process.env;
if (!COGNITO_USER_POOL_ID || !COGNITO_CLIENT_ID) {
  throw new Error(
    "Set COGNITO_USER_POOL_ID and COGNITO_CLIENT_ID in .env before starting the server.",
  );
}

const verifier = CognitoJwtVerifier.create({
  userPoolId: COGNITO_USER_POOL_ID,
  clientId: COGNITO_CLIENT_ID,
  tokenUse: "access",
});

// Fetch Cognito's signing keys at startup so the first request isn't slow.
verifier.hydrate().catch((err) => {
  console.error("Couldn't load Cognito signing keys:", err.message);
});

async function requireUser(req, res, next) {
  const match = /^Bearer (.+)$/.exec(req.headers.authorization || "");
  if (!match) return res.status(401).json({ error: "Sign in required" });

  try {
    const payload = await verifier.verify(match[1]);
    req.userId = payload.sub;
    next();
  } catch {
    res.status(401).json({ error: "Your session has expired. Sign in again." });
  }
}

module.exports = { requireUser };
