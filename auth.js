(function () {
  "use strict";

  var trigger = document.getElementById("accountButton");
  if (!trigger) return;

  var state = {
    user: null,
    email: "",
    step: "email",
    busy: false,
    seconds: 0,
    timer: null
  };

  var root = document.createElement("div");
  root.id = "swAuthRoot";
  root.innerHTML =
    '<div class="sw-auth-overlay" id="swAuthOverlay" aria-hidden="true">' +
      '<section class="sw-auth-card" role="dialog" aria-modal="true" aria-labelledby="swAuthTitle">' +
        '<button class="sw-auth-close" id="swAuthClose" type="button" aria-label="Close">×</button>' +
        '<div class="sw-auth-brand"><img src="/witch-hat-brown.webp" alt=""><span>Score<span>Wizard</span></span></div>' +
        '<div id="swAuthPanel"></div>' +
      '</section>' +
    '</div>';
  document.body.appendChild(root);

  var overlay = document.getElementById("swAuthOverlay");
  var panel = document.getElementById("swAuthPanel");

  function escapeHtml(value) {
    return String(value || "").replace(/[&<>"']/g, function (char) {
      return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char];
    });
  }

  function toast(message) {
    var element = document.getElementById("toast");
    if (!element) return;
    element.textContent = message;
    element.classList.add("show");
    clearTimeout(window.__swAuthToastTimer);
    window.__swAuthToastTimer = setTimeout(function () {
      element.classList.remove("show");
    }, 2600);
  }

  function updateTrigger() {
    trigger.setAttribute("aria-label", state.user ? "Account: " + state.user.email : "Sign in to ScoreWizard");
    trigger.setAttribute("title", state.user ? state.user.email : "Sign in");
    trigger.classList.toggle("sw-auth-trigger", true);
    trigger.dataset.authenticated = state.user ? "true" : "false";
    trigger.innerHTML = state.user
      ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg><span class="sw-auth-dot"></span>'
      : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>';
  }

  async function api(path, body) {
    var response = await fetch(path, {
      method: body ? "POST" : "GET",
      credentials: "same-origin",
      headers: body ? {"Content-Type":"application/json","Accept":"application/json"} : {"Accept":"application/json"},
      body: body ? JSON.stringify(body) : undefined
    });
    var data = await response.json().catch(function () { return {}; });
    if (!response.ok) {
      var error = new Error(data.error || "Something went wrong. Please try again.");
      error.status = response.status;
      error.retryAfterSeconds = data.retryAfterSeconds || 0;
      throw error;
    }
    return data;
  }

  async function refreshSession() {
    try {
      var data = await api("/api/auth/session");
      state.user = data.authenticated ? data.user : null;
    } catch (_) {
      state.user = null;
    }
    updateTrigger();
  }

  function open() {
    overlay.classList.add("is-open");
    overlay.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    render();
    var target = document.getElementById(state.step === "otp" ? "swOtp0" : "swAuthEmail");
    if (target) setTimeout(function () { target.focus(); }, 30);
  }

  function close() {
    overlay.classList.remove("is-open");
    overlay.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
    clearInterval(state.timer);
    state.timer = null;
  }

  function setMessage(text, success) {
    var element = document.getElementById("swAuthMessage");
    if (!element) return;
    element.textContent = text || "";
    element.classList.toggle("success", Boolean(success));
  }

  function setBusy(busy, label) {
    state.busy = busy;
    var button = document.getElementById("swAuthSubmit");
    if (button) {
      button.disabled = busy;
      button.innerHTML = busy ? '<span class="sw-auth-spinner"></span> Please wait…' : label;
    }
    var resend = document.getElementById("swAuthResend");
    if (resend) resend.disabled = busy || state.seconds > 0;
  }

  function renderEmailStep() {
    panel.innerHTML =
      '<div class="sw-auth-eyebrow">YOUR FOOTBALL HOME</div>' +
      '<h2 id="swAuthTitle">Welcome to ScoreWizard</h2>' +
      '<p class="sw-auth-description">Sign in or create your account with your email. No password is needed.</p>' +
      '<form id="swAuthEmailForm" novalidate>' +
        '<label class="sw-auth-label" for="swAuthEmail">Email address</label>' +
        '<input class="sw-auth-input" id="swAuthEmail" name="email" type="email" autocomplete="email" inputmode="email" maxlength="254" placeholder="you@example.com" required value="' + escapeHtml(state.email) + '">' +
        '<button class="sw-auth-primary" id="swAuthSubmit" type="submit">Continue with email <span aria-hidden="true">→</span></button>' +
        '<p class="sw-auth-message" id="swAuthMessage" role="alert"></p>' +
      '</form>' +
      '<p class="sw-auth-footnote">New to ScoreWizard? Your account is created automatically after you verify your email. By continuing, you confirm that you can access this inbox.</p>';

    document.getElementById("swAuthEmailForm").addEventListener("submit", requestCode);
  }

  function renderOtpStep() {
    var digits = "";
    for (var i = 0; i < 6; i++) {
      digits += '<input class="sw-auth-otp-digit" id="swOtp' + i + '" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="1" autocomplete="' + (i === 0 ? "one-time-code" : "off") + '" aria-label="Digit ' + (i + 1) + '" />';
    }

    panel.innerHTML =
      '<div class="sw-auth-eyebrow">CHECK YOUR INBOX</div>' +
      '<h2 id="swAuthTitle">Verify your email</h2>' +
      '<p class="sw-auth-description">We sent a six-digit verification code to this address. Enter it below to continue.</p>' +
      '<div class="sw-auth-email-row"><strong>' + escapeHtml(state.email) + '</strong><button class="sw-auth-text-button" id="swAuthChange" type="button">Change</button></div>' +
      '<form id="swAuthOtpForm" novalidate>' +
        '<label class="sw-auth-label">Six-digit code</label>' +
        '<div class="sw-auth-otp-grid" id="swAuthOtpGrid">' + digits + '</div>' +
        '<button class="sw-auth-primary" id="swAuthSubmit" type="submit">Verify email</button>' +
        '<p class="sw-auth-message" id="swAuthMessage" role="alert"></p>' +
      '</form>' +
      '<div class="sw-auth-resend"><span id="swAuthCountdown">Code expires in 5 minutes.</span><button id="swAuthResend" type="button" disabled>Resend code · 60s</button></div>' +
      '<p class="sw-auth-footnote">For your security, each code works once and expires after five minutes. Never share it with anyone.</p>';

    document.getElementById("swAuthChange").addEventListener("click", function () {
      clearInterval(state.timer);
      state.step = "email";
      render();
      var input = document.getElementById("swAuthEmail");
      if (input) input.focus();
    });
    document.getElementById("swAuthOtpForm").addEventListener("submit", verifyCode);
    bindOtpInputs();
    startCountdown(60);
  }

  function bindOtpInputs() {
    var inputs = Array.prototype.slice.call(document.querySelectorAll(".sw-auth-otp-digit"));
    inputs.forEach(function (input, index) {
      input.addEventListener("input", function () {
        input.value = input.value.replace(/\D/g, "").slice(-1);
        if (input.value && inputs[index + 1]) inputs[index + 1].focus();
        if (inputs.every(function (item) { return item.value.length === 1; })) {
          document.getElementById("swAuthSubmit").focus();
        }
      });
      input.addEventListener("keydown", function (event) {
        if (event.key === "Backspace" && !input.value && inputs[index - 1]) {
          inputs[index - 1].value = "";
          inputs[index - 1].focus();
        }
        if (event.key === "ArrowLeft" && inputs[index - 1]) inputs[index - 1].focus();
        if (event.key === "ArrowRight" && inputs[index + 1]) inputs[index + 1].focus();
      });
      input.addEventListener("paste", function (event) {
        event.preventDefault();
        var clipboard = (event.clipboardData || window.clipboardData).getData("text").replace(/\D/g, "").slice(0, 6);
        inputs.forEach(function (item, itemIndex) { item.value = clipboard[itemIndex] || ""; });
        var nextEmpty = inputs.find(function (item) { return !item.value; });
        (nextEmpty || document.getElementById("swAuthSubmit")).focus();
      });
    });
  }

  function startCountdown(seconds) {
    clearInterval(state.timer);
    state.seconds = seconds;
    var countdown = document.getElementById("swAuthCountdown");
    var resend = document.getElementById("swAuthResend");
    function tick() {
      if (!countdown || !resend) return;
      var mins = Math.floor(state.seconds / 60);
      var secs = state.seconds % 60;
      countdown.textContent = state.seconds > 0
        ? "You can request another code in " + mins + ":" + String(secs).padStart(2, "0") + "."
        : "Didn't receive the email?";
      resend.disabled = state.seconds > 0 || state.busy;
      resend.textContent = state.seconds > 0 ? "Resend code · " + state.seconds + "s" : "Resend code";
      if (state.seconds > 0) state.seconds--;
      else clearInterval(state.timer);
    }
    tick();
    state.timer = setInterval(tick, 1000);
    resend.addEventListener("click", requestCode);
  }

  async function requestCode(event) {
    if (event) event.preventDefault();
    if (state.busy) return;
    var input = document.getElementById("swAuthEmail");
    var email = state.step === "otp" ? state.email : String(input && input.value || "").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) {
      setMessage("Enter a valid email address.");
      if (input) input.focus();
      return;
    }
    state.email = email.toLowerCase();
    setBusy(true, "Continue with email →");
    setMessage("");
    try {
      var result = await api("/api/auth/request-otp", {email: state.email});
      state.step = "otp";
      state.busy = false;
      renderOtpStep();
      setMessage(result.message || "Your code has been sent.", true);
      toast("Verification email sent");
    } catch (error) {
      setBusy(false, state.step === "otp" ? "Verify email" : "Continue with email →");
      setMessage(error.message);
      if (error.retryAfterSeconds && state.step === "otp") startCountdown(error.retryAfterSeconds);
    }
  }

  async function verifyCode(event) {
    event.preventDefault();
    if (state.busy) return;
    var otp = Array.prototype.map.call(document.querySelectorAll(".sw-auth-otp-digit"), function (input) {
      return input.value;
    }).join("");
    if (!/^\d{6}$/.test(otp)) {
      setMessage("Enter all six digits from your email.");
      return;
    }
    setBusy(true, "Verify email");
    setMessage("");
    try {
      var result = await api("/api/auth/verify-otp", {email: state.email, otp: otp});
      state.user = result.user;
      state.busy = false;
      clearInterval(state.timer);
      updateTrigger();
      renderAccount();
      toast("You're signed in to ScoreWizard");
    } catch (error) {
      setBusy(false, "Verify email");
      setMessage(error.message);
      if (error.status === 410 || error.status === 429) {
        Array.prototype.forEach.call(document.querySelectorAll(".sw-auth-otp-digit"), function (input) { input.value = ""; });
        var first = document.getElementById("swOtp0");
        if (first) first.focus();
      }
    }
  }

  function renderAccount() {
    if (!state.user) return;
    panel.innerHTML =
      '<div class="sw-auth-eyebrow">SCOREWIZARD ACCOUNT</div>' +
      '<h2 id="swAuthTitle">You are signed in</h2>' +
      '<p class="sw-auth-description">Your email has been verified. You can continue exploring the football world.</p>' +
      '<div class="sw-auth-account">' +
        '<div class="sw-auth-account-box"><small>Email address</small><strong id="swAuthAccountEmail"></strong></div>' +
        '<div class="sw-auth-verified">✓ Verified email</div>' +
        '<button class="sw-auth-secondary" id="swAuthLogout" type="button">Sign out</button>' +
      '</div>';
    document.getElementById("swAuthAccountEmail").textContent = state.user.email;
    document.getElementById("swAuthLogout").addEventListener("click", signOut);
  }

  function render() {
    if (state.user) renderAccount();
    else if (state.step === "otp") renderOtpStep();
    else renderEmailStep();
  }

  async function signOut() {
    if (state.busy) return;
    var button = document.getElementById("swAuthLogout");
    if (button) { button.disabled = true; button.textContent = "Signing out…"; }
    try {
      await api("/api/auth/logout", {});
      state.user = null;
      state.step = "email";
      updateTrigger();
      close();
      toast("You have been signed out");
    } catch (error) {
      if (button) { button.disabled = false; button.textContent = "Sign out"; }
      toast(error.message);
    }
  }

  trigger.addEventListener("click", async function () {
    if (!state.user) await refreshSession();
    state.step = state.user ? "account" : state.step;
    open();
  });

  document.getElementById("swAuthClose").addEventListener("click", close);
  overlay.addEventListener("click", function (event) {
    if (event.target === overlay) close();
  });
  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && overlay.classList.contains("is-open")) close();
  });

  refreshSession();
})();
