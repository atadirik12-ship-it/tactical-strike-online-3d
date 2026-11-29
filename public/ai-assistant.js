(() => {
  const panel = document.querySelector('#aiAssistant');
  const reply = document.querySelector('#aiReply');
  const weaponNames = ['AK-47', 'M4A1', 'AWP', 'Minigun', 'Pump Shotgun'];
  const tips = {
    weapon: () => `Şu anki donanımına göre: ${weaponNames.includes(window.tsoCurrentWeapon) ? window.tsoCurrentWeapon : 'AK-47'}. Orta mesafede AK-47/M4A1, uzun mesafede AWP, yakın mesafede Pump Shotgun tercih et. Minigun ağır ateş desteği için uygundur.`,
    mode: () => 'Serbest çatışmada hareketli kal ve siperleri kullan. Bomba görevinde takımından ayrılma; hedef bölgeye yaklaşırken köşeleri kontrol et.',
    aim: () => 'Nişangâhını düşmanın çıkabileceği baş hizasında tut. Seri ateşte kısa aralıklarla ateş ederek geri tepmenin dağılmasını azalt.',
    npc: () => 'NPC’leri tek bir açıdan kovalamak yerine kasaları ve duvarları siper kullan. Ateş ettikten sonra konum değiştir; açık alanda uzun süre bekleme.'
  };
  document.querySelector('#aiAssistantBtn')?.addEventListener('click', () => panel.classList.toggle('hidden'));
  document.querySelector('#aiClose')?.addEventListener('click', () => panel.classList.add('hidden'));
  panel?.querySelectorAll('[data-ai]')?.forEach(button => button.addEventListener('click', () => {
    const fn = tips[button.dataset.ai]; if (fn) reply.textContent = fn();
  }));
})();
