// Login + signup with Amazon Cognito. login.html and signup.html share this
// script; data-auth-form="login" or "signup" says which page this is.
// Sign-up has a second step: Cognito emails a code that confirms the address.
(function () {
  const { CognitoUser, AuthenticationDetails, CognitoUserAttribute } =
    AmazonCognitoIdentity;
  const pool = SnapTagAuth.pool;

  const form = document.querySelector("[data-auth-form]");
  const status = form.querySelector("[data-auth-status]");
  const submit = form.querySelector('button[type="submit"]');
  const params = new URLSearchParams(location.search);

  // Where to go after signing in. Only plain local pages, never another site.
  const nextPage = () => {
    const next = params.get("next") || "";
    return /^[a-z-]+\.html$/.test(next) ? next : "gallery.html";
  };

  // Remembers the email between login.html and signup.html for the code step.
  const PENDING_KEY = "snaptag:pendingEmail";
  const pending = {
    get: () => {
      try { return sessionStorage.getItem(PENDING_KEY); } catch { return null; }
    },
    set: (email) => {
      try { sessionStorage.setItem(PENDING_KEY, email); } catch {}
    },
    clear: () => {
      try { sessionStorage.removeItem(PENDING_KEY); } catch {}
    },
  };

  function friendly(err) {
    switch (err.code || err.name) {
      case "NotAuthorizedException":
      case "UserNotFoundException":
        return "Wrong email or password.";
      case "UsernameExistsException":
        return "An account with that email already exists. Try signing in.";
      case "InvalidPasswordException":
      case "InvalidParameterException":
        return err.message.replace(/^.*?: /, "");
      case "CodeMismatchException":
        return "That code isn't right. Check your email and try again.";
      case "ExpiredCodeException":
        return "That code has expired. Send a new one.";
      case "LimitExceededException":
      case "TooManyRequestsException":
        return "Too many attempts. Wait a few minutes and try again.";
      default:
        return err.message || "Something went wrong. Try again.";
    }
  }

  // Disables the button while a request runs and shows any error.
  async function run(statusEl, button, task) {
    button.disabled = true;
    statusEl.textContent = "";
    try {
      await task();
    } catch (err) {
      console.error(err);
      statusEl.textContent = friendly(err);
    } finally {
      button.disabled = false;
    }
  }

  const userFor = (email) => new CognitoUser({ Username: email, Pool: pool });

  function signIn(email, password) {
    return new Promise((resolve, reject) => {
      userFor(email).authenticateUser(
        new AuthenticationDetails({ Username: email, Password: password }),
        {
          onSuccess: resolve,
          onFailure: reject,
          newPasswordRequired: () =>
            reject(new Error("This account needs a new password set by an admin.")),
        },
      );
    });
  }

  // ---------- login.html ----------
  if (form.dataset.authForm === "login") {
    if (params.has("confirmed")) {
      status.textContent = "Email confirmed. Sign in to continue.";
    }

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const email = form.elements.email.value.trim();
      const password = form.elements.password.value;

      run(status, submit, async () => {
        try {
          await signIn(email, password);
        } catch (err) {
          if (err.code === "UserNotConfirmedException") {
            pending.set(email);
            location.href = "signup.html?confirm=1";
            return;
          }
          throw err;
        }
        location.replace(nextPage());
      });
    });
    return;
  }

  // ---------- signup.html ----------
  const confirmForm = document.querySelector("[data-confirm-form]");
  const confirmStatus = confirmForm.querySelector("[data-confirm-status]");
  const confirmSubmit = confirmForm.querySelector('button[type="submit"]');
  const confirmNote = confirmForm.querySelector("[data-confirm-note]");
  const resend = confirmForm.querySelector("[data-resend]");

  let signup = null; // { email, password } once the first step succeeds

  function showConfirmStep(email) {
    form.hidden = true;
    document.querySelector(".auth-switch").hidden = true;
    confirmForm.hidden = false;
    confirmNote.textContent = `We emailed a code to ${email}. Enter it below to finish.`;
    confirmForm.elements.code.focus();
  }

  function resendCode(email) {
    return new Promise((resolve, reject) =>
      userFor(email).resendConfirmationCode((err) =>
        err ? reject(err) : resolve(),
      ),
    );
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const name = form.elements.name.value.trim();
    const email = form.elements.email.value.trim();
    const password = form.elements.password.value;

    run(status, submit, async () => {
      const result = await new Promise((resolve, reject) =>
        pool.signUp(
          email,
          password,
          [new CognitoUserAttribute({ Name: "name", Value: name })],
          null,
          (err, data) => (err ? reject(err) : resolve(data)),
        ),
      );

      signup = { email, password };
      if (result.userConfirmed) {
        await signIn(email, password);
        location.replace(nextPage());
      } else {
        pending.set(email);
        showConfirmStep(email);
      }
    });
  });

  confirmForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const email = signup ? signup.email : pending.get();
    const code = confirmForm.elements.code.value.trim();

    run(confirmStatus, confirmSubmit, async () => {
      await new Promise((resolve, reject) =>
        userFor(email).confirmRegistration(code, true, (err) =>
          err ? reject(err) : resolve(),
        ),
      );
      pending.clear();

      if (signup) {
        confirmStatus.textContent = "Confirmed. Signing you in…";
        await signIn(signup.email, signup.password);
        location.replace(nextPage());
      } else {
        // Came here from the login page, so we don't have the password.
        location.replace("login.html?confirmed=1");
      }
    });
  });

  resend.addEventListener("click", () => {
    const email = signup ? signup.email : pending.get();
    run(confirmStatus, resend, async () => {
      await resendCode(email);
      confirmStatus.textContent = "New code sent. Check your email.";
    });
  });

  // Sent here by login.html because the email was never confirmed.
  const waiting = pending.get();
  if (params.has("confirm") && waiting) {
    showConfirmStep(waiting);
    run(confirmStatus, resend, async () => {
      await resendCode(waiting);
      confirmStatus.textContent =
        "This email isn't confirmed yet, so we sent a new code.";
    });
  }
})();
