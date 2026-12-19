// login.js - the sign-in screens: automatic sign-in, sign in, create account, and the "you are banned" screen.
import { S, ls, on, deviceId } from "./state.js";
import { h, clear, $ } from "./ui.js";
import { api, connect, derive, legacyCred, disconnect } from "./net.js";

const gate = () => $("#gate");

function frame(...kids) {
  const g = clear(gate());
  g.hidden = false;
  g.append(h("div", { class: "card glass" },
    h("div", { class: "logo" }, h("img", { src: "assets/mascot_logo.png", alt: "" }), h("span", null, "Los Purebreds")), kids));
}

const HEX = /^[0-9a-f]{64}$/;
let trying = null;   // the credentials of the sign-in in progress

export function startLogin() {
  const name = ls.get("name"), auth = ls.get("auth"), legacy = ls.get("legacy");
  // The old site saved the name and a password hash on this device: use them so people don't have to type anything.
  let oldName = "", oldPw = "";
  try { oldName = localStorage.getItem("chat_usr") || ""; oldPw = localStorage.getItem("pb_pwh") || localStorage.getItem("chat_pwh") || ""; } catch {}
  if (ls.get("auto", "1") !== "1") return form("in");
  if (name && (auth || HEX.test(legacy))) auto(name, auth, legacy);
  else if (/^[\w .-]{1,12}$/.test(oldName) && HEX.test(oldPw)) auto(oldName, "", oldPw);
  else form("in");
}

// "Signing you in…" with a way out in case the saved account is wrong
function auto(name, auth, legacy) {
  trying = { name, auth, legacy };
  frame(h("div", { class: "load", style: { display: "flex", flexDirection: "column", gap: "12px", alignItems: "center" } },
    h("div", { class: "spin" }), h("b", null, "Signing in as " + name + "…"),
    h("button", { class: "ghost small", onclick: () => { disconnect(); form("in"); } }, "Use another account")));
  connect(trying);
}

function form(mode, msg = "") {
  const up = mode === "up";
  const code = h("input", { type: "password", placeholder: "Ask a member for it", autocomplete: "off", autocapitalize: "off", spellcheck: false });
  const name = h("input", { type: "text", maxLength: 12, placeholder: "3 to 12 characters", autocomplete: "username", value: ls.get("name") || (trying && trying.name) || "" });
  const pw = h("input", { type: "password", placeholder: up ? "At least 5 characters" : "Password", autocomplete: up ? "new-password" : "current-password" });
  const pw2 = h("input", { type: "password", placeholder: "Type it again", autocomplete: "new-password" });
  const error = h("div", { class: "err", role: "alert" }, msg);
  const go = h("button", { class: "pri", type: "submit" }, up ? "Create account" : "Sign in");

  const submit = async (e) => {
    e.preventDefault();
    const n = name.value.trim();
    if (!/^[\w .-]{3,12}$/.test(n)) return (error.textContent = "Pick a username of 3 to 12 letters, numbers, spaces, dots or dashes.");
    if (pw.value.length < (up ? 5 : 1)) return (error.textContent = up ? "Use a password of at least 5 characters." : "Type your password.");
    if (up && pw.value !== pw2.value) return (error.textContent = "The two passwords don't match.");
    go.disabled = true; error.textContent = "Checking…";
    try {
      const auth = await derive(n, pw.value);
      if (up) await api("/api/acct/signup", { name: n, auth, code: code.value, dev: deviceId() });
      else await api("/api/acct/login", { name: n, auth, legacy: await legacyCred(pw.value), dev: deviceId() });   // old accounts are upgraded here
      ls.set("name", n); ls.set("auth", auth); ls.del("legacy");
      auto(n, auth);
    } catch (err) { error.textContent = err.message; go.disabled = false; }
  };

  frame(h("form", { class: "card-form", style: { display: "flex", flexDirection: "column", gap: "14px" }, onsubmit: submit },
    h("h2", { style: { textAlign: "center" } }, up ? "Create an account" : "Welcome back"),
    up && h("label", { class: "field" }, "Room code", code),
    h("label", { class: "field" }, "Username", name),
    h("label", { class: "field" }, "Password", pw),
    up && h("label", { class: "field" }, "Password again", pw2),
    error, go),
    h("div", { class: "switch" }, up ? "Already have an account? " : "New here? ",
      h("button", { type: "button", onclick: () => form(up ? "in" : "up") }, up ? "Sign in" : "Create an account")));
  (up ? code : name.value ? pw : name).focus();
}

function blocked({ banned, msg }) {
  disconnect();
  frame(h("h2", { style: { textAlign: "center" } }, banned ? "You are banned" : "Signed out"),
    h("p", { class: "muted", style: { textAlign: "center" } }, msg),
    h("button", { onclick: () => location.reload() }, "Reload"));
}

on("authfail", (msg) => {
  disconnect();
  if (/wrong name or password/i.test(msg)) { ls.del("auth"); ls.del("legacy"); }   // the saved password no longer works
  form("in", msg);
});
on("blocked", blocked);
on("hello", () => {
  if (trying) { ls.set("name", S.me.name); if (trying.legacy && !trying.auth) ls.set("legacy", trying.legacy); }   // an old-site login is remembered until a typed password upgrades it
  gate().hidden = true; clear(gate()); $("#app").hidden = false; });

export function signOut() {
  ls.del("auth"); ls.del("legacy"); ls.del("owner"); disconnect(); S.me = null;
  try { localStorage.removeItem("pb_pwh"); localStorage.removeItem("chat_pwh"); } catch {}   // the old site's saved login, or it would sign the person straight back in
  location.hash = ""; location.reload();
}
