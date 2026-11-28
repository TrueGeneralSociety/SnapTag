// TEMPORARY: Phase 4 replaces this with Cognito JWT verification.
// It must keep doing one thing: set req.userId.
function requireUser(req, res, next) {
  req.userId = process.env.TEST_USER_ID || "test-user";
  next();
}

module.exports = { requireUser };
