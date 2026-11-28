// Shared Cognito session helper, loaded in <head> on every page after
// auth-config.js (pool IDs from the server) and the Cognito library.
// The library keeps the signed-in user's tokens in localStorage.
window.SnapTagAuth = (function () {
  const pool = new AmazonCognitoIdentity.CognitoUserPool({
    UserPoolId: window.SNAPTAG_AUTH.userPoolId,
    ClientId: window.SNAPTAG_AUTH.clientId,
  });

  return {
    pool,

    // Quick check from localStorage; doesn't prove the tokens are still valid.
    isSignedIn: () => pool.getCurrentUser() !== null,

    // A valid access token for API calls, refreshed if needed, or null.
    getToken() {
      return new Promise((resolve) => {
        const user = pool.getCurrentUser();
        if (!user) return resolve(null);
        user.getSession((err, session) =>
          resolve(
            !err && session && session.isValid()
              ? session.getAccessToken().getJwtToken()
              : null,
          ),
        );
      });
    },

    signOut() {
      const user = pool.getCurrentUser();
      if (user) user.signOut();
    },
  };
})();
