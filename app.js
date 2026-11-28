require("dotenv").config();

const express = require("express");
const path = require("path");
const { requireUser } = require("./middleware/auth");
const photosRouter = require("./routes/photos");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Pool and client IDs for the browser. They're public by design: a browser
// client has no secret, and the server checks every token it receives.
app.get("/auth-config.js", (req, res) => {
  res.type("application/javascript").send(
    `window.SNAPTAG_AUTH = ${JSON.stringify({
      userPoolId: process.env.COGNITO_USER_POOL_ID,
      clientId: process.env.COGNITO_CLIENT_ID,
    })};`,
  );
});

// Cognito's browser library, served from node_modules (no bundler needed).
app.get("/vendor/amazon-cognito-identity.min.js", (req, res) => {
  res.sendFile(
    require.resolve(
      "amazon-cognito-identity-js/dist/amazon-cognito-identity.min.js",
    ),
  );
});

app.use(express.static(path.join(__dirname, "public")));

app.get("/health", (req, res) => {
  res.json({ status: "ok" });
});

app.use("/api", requireUser, photosRouter);

app.use((req, res) => {
  res.status(404).json({ error: "Not found" });
});

app.listen(PORT, () => {
  console.log(`SnapTag running at http://localhost:${PORT}`);
});
