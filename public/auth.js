(() => {
  const $ = selector => document.querySelector(selector);
  const authScreen = $("#authScreen"), form = $("#authForm"), submit = $("#authSubmit"), message = $("#authMessage");
  let mode = "login";
  function showMessage(text, error = true) { message.textContent = text; message.style.color = error ? "#ff9a83" : "#80dba4"; }
  async function request(url, options = {}) {
    const response = await fetch(url, { credentials: "same-origin", ...options });
    let result; try { result = await response.json(); } catch { throw new Error(`Sunucu yanıtı okunamadı (HTTP ${response.status}).`); }
    if (!response.ok) throw new Error(result.error || `İşlem başarısız (HTTP ${response.status}).`);
    return result;
  }
  function enterMenu(username) {
    authScreen.classList.add("hidden");
    const menu = $("#menu"); menu.classList.remove("hidden"); $("#accountName").textContent = username; $("#playerName").value = username;
    window.dispatchEvent(new CustomEvent("tso:authenticated", { detail: { username } }));
  }
  function setMode(next) {
    mode = next;
    $("#authTitle").textContent = mode === "login" ? "Hesabına giriş yap" : "Yeni hesap oluştur";
    submit.textContent = mode === "login" ? "GİRİŞ YAP" : "HESAP OLUŞTUR";
    $("#authPassword").autocomplete = mode === "login" ? "current-password" : "new-password";
    $("#authToggle").textContent = mode === "login" ? "Hesabın yok mu? Hesap oluştur" : "Zaten hesabın var mı? Giriş yap";
    showMessage("");
  }
  $("#authToggle").addEventListener("click", () => setMode(mode === "login" ? "register" : "login"));
  const serverField = $("#onlineServerUrl");
  serverField.value = localStorage.getItem("tsoOnlineServer") || "";
  serverField.addEventListener("change", () => localStorage.setItem("tsoOnlineServer", serverField.value.trim()));
  $("#offlineStart").addEventListener("click", () => {
    const username = (localStorage.getItem("tsoOfflineName") || "Operative").trim();
    localStorage.setItem("tsoMode", "offline");
    enterMenu(username);
    showMessage("Çevrimdışı mod hazır. NPC botlara karşı oynayabilirsin.", false);
  });
  form.addEventListener("submit", async event => {
    event.preventDefault(); if (submit.disabled) return;
    submit.disabled = true; showMessage("Hesap kontrol ediliyor…", false);
    try {
      const result = await request(`/api/${mode}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: $("#authUsername").value.trim(), password: $("#authPassword").value }) });
      localStorage.setItem("tsoMode", "online");
      $("#authPassword").value = "";
      enterMenu(result.username);
    } catch (error) { showMessage(error.message); } finally { submit.disabled = false; }
  });
  $("#logoutBtn").addEventListener("click", async () => {
    if (localStorage.getItem("tsoMode") === "offline") {
      localStorage.removeItem("tsoMode"); window.dispatchEvent(new Event("tso:logged-out")); setMode("login"); return;
    }
    try { await request("/api/logout", { method: "POST" }); window.dispatchEvent(new Event("tso:logged-out")); setMode("login"); showMessage("Oturum kapatıldı.", false); }
    catch (error) { showMessage(error.message); }
  });
  (async () => {
    if (localStorage.getItem("tsoMode") === "offline") {
      authScreen.classList.remove("hidden");
      return;
    }
    try {
      const response = await fetch("/api/me", { credentials: "same-origin" });
      if (response.status === 401) { authScreen.classList.remove("hidden"); return; }
      const result = await response.json(); if (result.authenticated) enterMenu(result.username); else authScreen.classList.remove("hidden");
    } catch (error) { authScreen.classList.remove("hidden"); showMessage(`Sunucuya ulaşılamadı: ${error.message}`); }
  })();
})();
