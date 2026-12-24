// Konfigurasi Firebase + pengaturan Kantin Sudut Rasa.
// File ini dipakai oleh index.html (pembeli) DAN penjual.html (penjual).
window.FIREBASE_CONFIG = {
  apiKey: "AIzaSyD1DgQQJBmd1idj_s5s0tmXAf7iaUCDIG0",
  authDomain: "kantin-sudut-rasa.firebaseapp.com",
  projectId: "kantin-sudut-rasa",
  storageBucket: "kantin-sudut-rasa.firebasestorage.app",
  messagingSenderId: "768011139392",
  appId: "1:768011139392:web:3582323adfa1f1fb1362a5"
};

window.KANTIN = {
  nama: "Kantin Sudut Rasa",
  waNumber: "6283178089019",   // GANTI dengan nomor WhatsApp pengelola kantin (format 62...)
  vouchers: { SUDUT10: { pct: 10, max: 10000 }, HEMAT5: { pct: 5, max: 5000 } }
};

// Isi dengan URL Workers setelah deploy, misalnya:
// https://kantin-polsri-ai.<nama-akun>.workers.dev
window.CLOUDFLARE_AI_URL = "https://kantin-sudut-rasa-polsri.kartinamashan0.workers.dev";