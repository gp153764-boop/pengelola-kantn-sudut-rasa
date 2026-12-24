import {
  getAuth,
  GoogleAuthProvider,
  getIdToken,
  getIdTokenResult,
  onAuthStateChanged,
  reauthenticateWithPopup,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-functions.js";
import { collection, doc, getDoc, getFirestore, onSnapshot, query, where } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { initializeApp } from "./firebase-services.js";

export const CFG = window.FIREBASE_CONFIG || {};
export const $ = selector => document.querySelector(selector);
export const rp = amount => "Rp " + Number(amount || 0).toLocaleString("id-ID");
export const esc = value => String(value ?? "").replace(/[&<>"']/g, character => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[character]));
export const STATUS = { "-1": "Dibatalkan", 0: "Pesanan Masuk", 1: "Sedang Dimasak", 2: "Selesai", 3: "Selesai" };
export const barang = order => Array.isArray(order.items) ? order.items.filter(Boolean) : [];

export function toast(message) {
  const element = $("#toast");
  if (!element) return;
  element.textContent = message;
  element.classList.add("on");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => element.classList.remove("on"), 2800);
}

export const gagal = error => toast("Gagal: " + (error?.code || error?.message || "Kesalahan tidak diketahui"));

export let db;
export let auth;
export const sesi = { uid: null, nama: "" };
let listeners = [];
let managerSessionStarted = false;
let managerSessionTimer;

export function pantau(source, update) {
  const unsubscribe = onSnapshot(source, snapshot => {
    update(snapshot.docs.map(item => ({ id: item.id, ...item.data() })));
  }, gagal);
  listeners.push(unsubscribe);
  return unsubscribe;
}

export function pesananSejak(days) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (days - 1));
  return query(collection(db, "orders"), where("createdAt", ">=", start.getTime()));
}

function stopListeners() {
  listeners.forEach(unsubscribe => unsubscribe());
  listeners = [];
}

function firebaseError(error, fallback) {
  const code = error?.code || "";
  if (code.startsWith("functions/") && error?.message) return error.message;
  if (code.includes("account-exists-with-different-credential")) {
    return "Gmail ini masih terhubung ke akun Firebase lama dengan email/kata sandi. Akun perlu ditautkan ke Google atau UID perannya dimigrasikan oleh pengelola Firebase.";
  }
  if (code.includes("invalid-credential") ||
      code.includes("invalid-login-credentials") ||
      code.includes("wrong-password") ||
      code.includes("user-not-found")) return "Email atau kata sandi salah.";
  if (code.includes("too-many-requests")) return "Terlalu banyak percobaan. Coba lagi beberapa menit.";
  if (code.includes("invalid-email")) return "Format email tidak valid.";
  if (code.includes("operation-not-allowed")) return "Metode login belum diaktifkan di Firebase Authentication.";
  if (code.includes("unauthorized-domain")) return "Domain web belum diizinkan di Firebase Authentication.";
  if (code.includes("network-request-failed")) return "Koneksi gagal. Periksa internet lalu coba lagi.";
  if (code.includes("permission-denied")) return "Akses ditolak. Pastikan akun memiliki peran yang aktif.";
  return fallback + (code ? " (" + code + ")" : "");
}

function callable(name) {
  return httpsCallable(getFunctions(auth.app), name);
}

function renderManagerEntry(message = "") {
  const container = $("#masuk");
  if (!container) return;
  const card = document.createElement("section");
  card.className = "auth-card";
  card.innerHTML = `
    <h2>Masuk Pengelola</h2>
    <p class="mut">Gunakan akun Gmail yang terdaftar sebagai pengelola. Setelah masuk Google, masukkan PIN 6 digit.</p>
    <button type="button" class="btn pri" data-google-login style="width:100%">Masuk dengan Google</button>
    <div class="err" role="alert" aria-live="polite"></div>
    <p style="margin-top:12px"><a class="mut" href="index.html">← Kembali ke halaman pembeli</a></p>`;
  const status = card.querySelector('[role="alert"]');
  status.textContent = message;
  card.querySelector("[data-google-login]").addEventListener("click", async event => {
    const button = event.currentTarget;
    button.disabled = true;
    status.textContent = "";
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      await signInWithPopup(auth, provider);
    } catch (error) {
      console.error("Gagal masuk pengelola dengan Google:", error);
      status.textContent = firebaseError(error, "Login Google gagal.");
      button.disabled = false;
    }
  });
  container.replaceChildren(card);
  container.hidden = false;
  if ($("#app")) $("#app").hidden = true;
}

function renderManagerPin(user, mode, message = "") {
  const container = $("#masuk");
  const card = document.createElement("section");
  card.className = "auth-card";
  const settingPin = mode === "setup";
  card.innerHTML = `
    <h2>${settingPin ? "Buat PIN Pengelola" : "Verifikasi PIN Pengelola"}</h2>
    <p class="mut">${settingPin
      ? "Buat PIN 6 digit untuk mengamankan sesi pengelola."
      : "Masuk sebagai " + esc(user.email) + ". Masukkan PIN 6 digit untuk melanjutkan."}</p>
    <form data-pin-form>
      <label for="managerPin">${settingPin ? "PIN baru" : "PIN 6 digit"}</label>
      <input id="managerPin" type="password" inputmode="numeric" pattern="[0-9]{6}" minlength="6" maxlength="6" autocomplete="one-time-code" required>
      ${settingPin ? `<label for="managerPinConfirm">Ulangi PIN</label>
        <input id="managerPinConfirm" type="password" inputmode="numeric" pattern="[0-9]{6}" minlength="6" maxlength="6" autocomplete="new-password" required>` : ""}
      <div class="err" role="alert" aria-live="polite"></div>
      <button type="submit" class="btn pri" style="width:100%;margin-top:10px">${settingPin ? "Simpan PIN" : "Lanjutkan"}</button>
    </form>
    ${settingPin ? "" : `<button type="button" class="auth-link" data-reset-pin>Lupa PIN? Verifikasi Gmail ulang</button>`}
    <button type="button" class="auth-link" data-manager-logout>Keluar</button>`;
  const form = card.querySelector("[data-pin-form]");
  const status = card.querySelector('[role="alert"]');
  status.textContent = message;
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const pin = card.querySelector("#managerPin").value;
    if (settingPin && pin !== card.querySelector("#managerPinConfirm").value) {
      status.textContent = "PIN yang dimasukkan belum sama.";
      return;
    }
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    status.textContent = "";
    try {
      await callable(settingPin ? "setupManagerPin" : "verifyManagerPin")({ pin });
      const token = await getIdTokenResult(user, true);
      const expiresAt = Number(token.claims.managerPinExpiresAt || 0);
      if (expiresAt <= Math.floor(Date.now() / 1000)) {
        throw new Error("Verifikasi PIN belum aktif. Coba masuk kembali.");
      }
      activateManager(user, expiresAt);
    } catch (error) {
      console.error("Verifikasi PIN pengelola gagal:", error);
      status.textContent = firebaseError(error, error?.message || "PIN gagal diproses.");
      button.disabled = false;
    }
  });
  const resetButton = card.querySelector("[data-reset-pin]");
  if (resetButton) {
    resetButton.addEventListener("click", async () => {
      resetButton.disabled = true;
      status.textContent = "";
      try {
        const provider = new GoogleAuthProvider();
        provider.setCustomParameters({ prompt: "select_account" });
        await reauthenticateWithPopup(user, provider);
        await getIdToken(user, true);
        await callable("resetManagerPin")();
        await getIdToken(user, true);
        renderManagerPin(user, "setup", "Verifikasi Gmail berhasil. Buat PIN baru.");
      } catch (error) {
        console.error("Pemulihan PIN pengelola gagal:", error);
        status.textContent = firebaseError(error, "Pemulihan PIN gagal.");
        resetButton.disabled = false;
      }
    });
  }
  card.querySelector("[data-manager-logout]").addEventListener("click", async event => {
    event.currentTarget.disabled = true;
    try {
      await callable("endManagerSession")();
    } catch (error) {
      console.error("Gagal mengakhiri otorisasi PIN pengelola:", error);
    }
    await signOut(auth);
  });
  container.replaceChildren(card);
  container.hidden = false;
  if ($("#app")) $("#app").hidden = true;
}

function activateManager(user, expiresAt) {
  managerSessionStarted = true;
  clearTimeout(managerSessionTimer);
  managerSessionTimer = setTimeout(async () => {
    try {
      await callable("endManagerSession")();
    } catch (error) {
      console.error("Gagal mengakhiri sesi PIN yang kedaluwarsa:", error);
    }
    await signOut(auth);
  }, Math.max(0, expiresAt * 1000 - Date.now()));
  sesi.uid = user.uid;
  sesi.nama = user.displayName || user.email || "Pengelola";
  const label = $("#siapa");
  if (label) label.textContent = sesi.nama;
  $("#masuk").hidden = true;
  $("#app").hidden = false;
  if (!activateManager.started) {
    activateManager.started = true;
    Promise.resolve(window.__managerStart?.()).catch(error => {
      console.error("Gagal membuka halaman pengelola:", error);
      toast("Dashboard gagal dibuka: " + (error?.message || "kesalahan tidak diketahui"));
    });
  }
}

export function mulaiHalaman(saatMasuk, options = {}) {
  const login = $("#masuk");
  const appView = $("#app");
  const requireVerified = options.requireVerified === true;
  const allowedRoles = Array.isArray(options.allowedRoles) ? options.allowedRoles : [];
  const pinProtected = options.pinProtected === true;
  let active = false;
  let authEpoch = 0;
  let roleUnsubscribe = null;
  let managerError = "";

  if (!CFG.apiKey || !CFG.projectId) {
    if (login) login.textContent = "Firebase belum diatur. Periksa firebase-config.js.";
    return;
  }
  const app = initializeApp(CFG);
  auth = getAuth(app);
  db = getFirestore(app);

  const showApp = visible => {
    if (login) login.hidden = visible;
    if (appView) appView.hidden = !visible;
  };

  if (pinProtected) {
    renderManagerEntry();
    window.__managerStart = saatMasuk;
    const logout = $("#keluar");
    if (logout) {
      logout.addEventListener("click", async event => {
        event.currentTarget.disabled = true;
        try {
          await callable("endManagerSession")();
        } catch (error) {
          console.error("Gagal mengakhiri otorisasi PIN pengelola:", error);
        }
        await signOut(auth);
      });
    }
  } else {
    const loginForm = $("#fMasuk");
    if (loginForm) {
      loginForm.addEventListener("submit", async event => {
        event.preventDefault();
        const status = $("#err");
        const button = loginForm.querySelector('button[type="submit"]');
        button.disabled = true;
        status.textContent = "";
        try {
          await signInWithEmailAndPassword(
            auth,
            $("#email").value.trim().toLowerCase(),
            $("#sandi").value
          );
        } catch (error) {
          console.error("Gagal masuk:", error);
          status.textContent = firebaseError(error, "Gagal masuk.");
        } finally {
          button.disabled = false;
        }
      });
    }
    const forgot = $("#forgotCashierPassword") || $("#forgotStaffPassword");
    if (forgot) {
      forgot.addEventListener("click", async () => {
        const email = $("#email")?.value.trim().toLowerCase();
        const status = $("#err");
        if (!email) {
          status.textContent = "Isi email terlebih dahulu untuk meminta tautan reset kata sandi.";
          $("#email")?.focus();
          return;
        }
        forgot.disabled = true;
        try {
          await sendPasswordResetEmail(auth, email);
          status.textContent = "Jika email terdaftar, tautan reset kata sandi akan dikirim. Periksa inbox dan spam.";
        } catch (error) {
          status.textContent = firebaseError(error, "Gagal mengirim tautan reset kata sandi.");
        } finally {
          forgot.disabled = false;
        }
      });
    }
    const resend = $("#resendVerification");
    if (resend) {
      resend.addEventListener("click", async () => {
        const current = auth.currentUser;
        if (!current) {
          $("#err").textContent = "Masuk terlebih dahulu untuk mengirim tautan verifikasi.";
          return;
        }
        resend.disabled = true;
        try {
          if (current.emailVerified) {
            $("#err").textContent = "Email sudah terverifikasi. Muat ulang halaman.";
          } else {
            await sendEmailVerification(current);
            $("#err").textContent = "Tautan verifikasi dikirim. Periksa inbox dan folder spam.";
          }
        } catch (error) {
          $("#err").textContent = firebaseError(error, "Gagal mengirim tautan verifikasi.");
        } finally {
          resend.disabled = false;
        }
      });
    }
    const check = $("#checkVerification");
    if (check) {
      check.addEventListener("click", async () => {
        const current = auth.currentUser;
        if (!current) return;
        check.disabled = true;
        try {
          await reload(current);
          if (!current.emailVerified) {
            $("#err").textContent = "Email belum terverifikasi. Buka tautan di inbox lalu periksa kembali.";
            return;
          }
          await getIdToken(current, true);
          location.reload();
        } catch (error) {
          $("#err").textContent = firebaseError(error, "Gagal memeriksa verifikasi email.");
        } finally {
          check.disabled = false;
        }
      });
    }
    const logout = $("#keluar");
    if (logout) logout.addEventListener("click", () => signOut(auth));
  }

  onAuthStateChanged(auth, async user => {
    const epoch = ++authEpoch;
    if (roleUnsubscribe) {
      roleUnsubscribe();
      roleUnsubscribe = null;
    }
    if (!user) {
      stopListeners();
      clearTimeout(managerSessionTimer);
      sesi.uid = null;
      sesi.nama = "";
      active = false;
      if (pinProtected && managerSessionStarted) {
        location.reload();
        return;
      }
      if (pinProtected) renderManagerEntry(managerError);
      else showApp(false);
      return;
    }

    if (pinProtected) {
      const isGoogle = user.providerData.some(provider => provider.providerId === "google.com");
      if (!isGoogle || !user.emailVerified || !String(user.email || "").toLowerCase().endsWith("@gmail.com")) {
        managerError = "Masuk harus menggunakan akun Gmail terverifikasi melalui Google.";
        await signOut(auth);
        return;
      }
      try {
        managerError = "";
        await callable("ensureManagerIdentity")();
        if (epoch !== authEpoch) return;
        const roleSnapshot = await getDoc(doc(db, "roles", user.uid));
        if (epoch !== authEpoch) return;
        const roleData = roleSnapshot.exists() ? roleSnapshot.data() : null;
        if (!roleData ||
            roleData.role !== "pengelola" ||
            (roleData.status !== undefined && roleData.status !== "active") ||
            String(roleData.email || "").toLowerCase() !== String(user.email).toLowerCase()) {
          managerError = "Gmail ini belum terdaftar sebagai pengelola. Hubungi pengelola utama.";
          await signOut(auth);
          return;
        }
        const pinStatus = await callable("getManagerPinStatus")();
        if (epoch !== authEpoch) return;
        renderManagerPin(user, pinStatus.data.hasPin ? "verify" : "setup");
      } catch (error) {
        if (epoch !== authEpoch) return;
        console.error("Gagal memeriksa akses pengelola:", error);
        managerError = firebaseError(error, "Akses pengelola gagal diperiksa.");
        await signOut(auth);
      }
      return;
    }

    if (requireVerified && !user.emailVerified) {
      showApp(false);
      if ($("#err")) {
        $("#err").textContent = "Email belum terverifikasi. Gunakan tombol kirim ulang, lalu periksa inbox dan folder spam.";
      }
      if ($("#resendVerification")) $("#resendVerification").hidden = false;
      if ($("#checkVerification")) $("#checkVerification").hidden = false;
      return;
    }

    if (allowedRoles.length) {
      try {
        const role = await getDoc(doc(db, "roles", user.uid));
        if (epoch !== authEpoch) return;
        const roleData = role.exists() ? role.data() : null;
        if (!roleData ||
            !allowedRoles.includes(roleData.role) ||
            (roleData.status !== undefined && roleData.status !== "active")) {
          if ($("#err")) $("#err").textContent = "Akun ini tidak memiliki akses ke halaman tersebut.";
          await signOut(auth);
          return;
        }
        roleUnsubscribe = onSnapshot(doc(db, "roles", user.uid), snapshot => {
          const data = snapshot.exists() ? snapshot.data() : null;
          if (data &&
              allowedRoles.includes(data.role) &&
              (data.status === undefined || data.status === "active")) return;
          showApp(false);
          if ($("#err")) $("#err").textContent = "Hak akses akun berubah atau tidak lagi aktif. Silakan masuk kembali.";
          signOut(auth).catch(error => {
            console.error("Gagal mengakhiri sesi tanpa akses:", error);
          });
        }, error => {
          console.error("Gagal memantau hak akses:", error);
          showApp(false);
          if ($("#err")) $("#err").textContent = firebaseError(error, "Gagal memantau hak akses.");
        });
      } catch (error) {
        if (epoch !== authEpoch) return;
        console.error("Gagal memeriksa hak akses:", error);
        if ($("#err")) $("#err").textContent = firebaseError(error, "Gagal memeriksa hak akses.");
        await signOut(auth);
        return;
      }
    }

    sesi.uid = user.uid;
    sesi.nama = user.displayName || user.email || "Pengguna";
    const label = $("#siapa");
    if (label) label.textContent = sesi.nama;
    showApp(true);
    if (!active) {
      active = true;
      try {
        await saatMasuk();
      } catch (error) {
        console.error("Gagal membuka halaman:", error);
        toast("Dashboard gagal dibuka: " + (error?.message || "kesalahan tidak diketahui"));
      }
    }
  }, error => {
    console.error("Firebase Auth gagal:", error);
    showApp(false);
    if (pinProtected) renderManagerEntry(firebaseError(error, "Tidak dapat memeriksa sesi Google."));
    else if ($("#err")) $("#err").textContent = firebaseError(error, "Tidak dapat memeriksa sesi.");
  });
}

export function berhentiPantau(unsubscribe) {
  if (!unsubscribe) return;
  unsubscribe();
  listeners = listeners.filter(item => item !== unsubscribe);
}
