require("dotenv").config();

const express = require("express");
const path = require("path");
const { requireUser } = require("./middleware/auth");
const photosRouter = require("./routes/photos");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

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
