import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { FBXLoader } from "three/addons/loaders/FBXLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { clone as cloneSkeleton } from "three/addons/utils/SkeletonUtils.js";

const onlineServer = localStorage.getItem("tsoOnlineServer") || undefined;
const socket = window.io(onlineServer, { autoConnect: false, transports: ["websocket", "polling"] });
const isOfflineMode = () => localStorage.getItem("tsoMode") === "offline";
const gameRoot = document.querySelector("#game");
const menu = document.querySelector("#menu");
const gunsmith = document.querySelector("#gunsmith");
const hud = document.querySelector("#hud");
const mobileControls = document.querySelector("#mobileControls");
const connection = document.querySelector("#connection");
window.addEventListener("error", event => {
  console.error("Oyun hatası:", event.error || event.message);
  if (connection) connection.textContent = `Oyun hatası: ${event.message || "Bilinmeyen hata"}`;
});
window.addEventListener("unhandledrejection", event => {
  console.error("Oyun başlatma hatası:", event.reason);
  if (connection) connection.textContent = `Oyun başlatma hatası: ${event.reason?.message || event.reason || "Bilinmeyen hata"}`;
});
let scene, camera, renderer, localPlayer, yaw = 0, pitch = 0;
let playing = false, lastSent = 0;
let viewWeapon=null, currentWeapon="AK-47", ammo=30, reserveAmmo=90, reloading=false, lastShot=0;
window.tsoCurrentWeapon = currentWeapon;
let fireHeld=false, fireTimer=null;
let goldFinish=false, attachments=[], accountProfile=null;
const weaponStats={"AK-47":{mag:30,reserve:90,rate:115,damage:34},"M4A1":{mag:30,reserve:120,rate:85,damage:25},"AWP":{mag:5,reserve:25,rate:900,damage:100},"Minigun":{mag:120,reserve:360,rate:65,damage:13},"Pump Shotgun":{mag:8,reserve:48,rate:750,damage:80},"MP5":{mag:30,reserve:150,rate:72,damage:21},"Desert Eagle":{mag:7,reserve:42,rate:360,damage:62},"SCAR-H":{mag:20,reserve:100,rate:135,damage:42},
  "MX4":{mag:30,reserve:150,rate:75,damage:23},"LE6920":{mag:30,reserve:120,rate:95,damage:29},"Colt 1911":{mag:7,reserve:42,rate:330,damage:48},"Model 629":{mag:6,reserve:36,rate:480,damage:75},"SVD":{mag:10,reserve:50,rate:520,damage:78},"Galil SR":{mag:30,reserve:120,rate:105,damage:31},"Glock 27":{mag:9,reserve:54,rate:260,damage:34},"HK53":{mag:30,reserve:120,rate:80,damage:27},"G36C":{mag:30,reserve:120,rate:90,damage:28},"MP7":{mag:40,reserve:160,rate:55,damage:19},"PSG-1":{mag:5,reserve:30,rate:700,damage:95},"M14":{mag:20,reserve:100,rate:180,damage:48},"Mini Uzi":{mag:32,reserve:160,rate:58,damage:18},"MP5A4":{mag:30,reserve:150,rate:75,damage:22},"MP5SD6":{mag:30,reserve:150,rate:78,damage:21},"QBB-95":{mag:75,reserve:225,rate:85,damage:25},"QBZ97B":{mag:30,reserve:120,rate:90,damage:28},"R870":{mag:8,reserve:48,rate:650,damage:78},"Model 7":{mag:5,reserve:25,rate:850,damage:100},"P226":{mag:15,reserve:90,rate:250,damage:32},"SPAS-12":{mag:8,reserve:48,rate:580,damage:82},"USP":{mag:12,reserve:72,rate:280,damage:35},"Skorpion":{mag:20,reserve:120,rate:62,damage:20},
  "Side-by-Side Shotgun":{mag:2,reserve:32,rate:720,damage:92},"Derringer":{mag:2,reserve:30,rate:420,damage:68},"Sniper Rifle":{mag:5,reserve:25,rate:880,damage:100},"Rocket Launcher":{mag:1,reserve:8,rate:1200,damage:100}};
const weaponModelFiles={"MX4":"MX4.glb","LE6920":"LE6920.glb","Colt 1911":"Colt-1911.glb","Model 629":"Model-629.glb","SVD":"SVDs.glb","Galil SR":"Galil-SR.glb","Glock 27":"Glock-27.glb","HK53":"HK53.glb","G36C":"G36C.glb","MP7":"MP7.glb","PSG-1":"PSG-1.glb","M14":"M14.glb","Mini Uzi":"Mini-Uzi.glb","MP5A4":"MP5A4.glb","MP5SD6":"MP5SD6.glb","QBB-95":"QBB-95.glb","QBZ97B":"QBZ97B.glb","R870":"R870.glb","Model 7":"Model-7.glb","P226":"P226.glb","SPAS-12":"SPAS-12.glb","USP":"USP.glb","Skorpion":"Skorpion.glb","SCAR-H":"Scar-H.glb","Side-by-Side Shotgun":"Side-by-Side-Shotgun.glb","Derringer":"Derringer.glb","Sniper Rifle":"Sniper-Rifle.glb","Rocket Launcher":"Rocket-Launcher.glb"};
const modelCache=new Map();
let soldierModelPromise=null, townMapPromise=null, townMapObject=null;
function loadSoldierModel(){
  // Keep the complete GLTF result: the supplied soldier already contains Idle, Walk and Run clips.
  if(!soldierModelPromise) soldierModelPromise=new Promise((resolve,reject)=>new GLTFLoader().load("/models/characters/Infantry-Soldier.glb",resolve,undefined,reject));
  return soldierModelPromise;
}
async function loadTownMap(){
  if(townMapObject){townMapObject.visible=true;return townMapObject;}
  if(!townMapPromise) townMapPromise=new Promise((resolve,reject)=>new GLTFLoader().load("/models/maps/Town-Edge.glb",g=>resolve(g.scene),undefined,reject));
  const model=await townMapPromise;
  const bounds=new THREE.Box3().setFromObject(model), size=bounds.getSize(new THREE.Vector3()), center=bounds.getCenter(new THREE.Vector3());
  const maxDim=Math.max(size.x,size.z)||1;
  const mapScale=88/maxDim;
  model.scale.setScalar(mapScale);
  model.position.set(-center.x*mapScale,-bounds.min.y*mapScale-.04,-center.z*mapScale);
  model.traverse(o=>{if(o.isMesh){o.castShadow=false;o.receiveShadow=false;o.frustumCulled=true; if(o.material){const mats=Array.isArray(o.material)?o.material:[o.material];for(const m of mats){if(m.map)m.map.anisotropy=1; m.needsUpdate=true;}}}});
  // The town contains hundreds of static mesh pieces. Bake transforms and merge compatible
  // pieces by material to reduce hundreds of draw calls to roughly the material count.
  model.updateMatrixWorld(true);
  const buckets=new Map(), oldGeometries=[];
  model.traverse(o=>{
    if(!o.isMesh||o.isSkinnedMesh||o.morphTargetInfluences||Array.isArray(o.material))return;
    const source=o.geometry; if(!source)return;
    const geometry=source.clone(); geometry.applyMatrix4(o.matrixWorld); geometry.clearGroups();
    const attrs=Object.keys(geometry.attributes).sort().map(k=>`${k}:${geometry.attributes[k].itemSize}:${geometry.attributes[k].normalized}`).join("|");
    const key=`${o.material.uuid}|${attrs}`;
    if(!buckets.has(key))buckets.set(key,{material:o.material,geometries:[]});
    buckets.get(key).geometries.push(geometry); oldGeometries.push(source);
  });
  const optimized=new THREE.Group();
  for(const bucket of buckets.values()){
    const merged=bucket.geometries.length>1?mergeGeometries(bucket.geometries,false):bucket.geometries[0];
    if(merged){if(bucket.geometries.length>1)bucket.geometries.forEach(g=>g.dispose());merged.computeBoundingSphere();const mesh=new THREE.Mesh(merged,bucket.material);mesh.castShadow=false;mesh.receiveShadow=false;mesh.frustumCulled=true;optimized.add(mesh);}
    else for(const geometry of bucket.geometries){const mesh=new THREE.Mesh(geometry,bucket.material);mesh.castShadow=false;mesh.receiveShadow=false;optimized.add(mesh);}
  }
  model.clear(); model.position.set(0,0,0); model.rotation.set(0,0,0); model.scale.setScalar(1); model.add(optimized);
  oldGeometries.forEach(g=>g.dispose());
  townMapObject=model; townMapObject.visible=true; scene.add(townMapObject);
  return townMapObject;
}
function loadWeaponModel(name){
  if(modelCache.has(name))return modelCache.get(name);
  const promise=new Promise((resolve,reject)=>{
    if(weaponModelFiles[name])new GLTFLoader().load(`/models/weapons/${weaponModelFiles[name]}`,g=>{
      // Fix GLBs whose primitives have no material (GLTFLoader otherwise renders them white).
      // Keep authored materials and textures; replace only missing/default white placeholders.
      const palette=[0x303a3d,0x252c2f,0x46504b,0x514332,0x68716b,0x343b45];
      let meshIndex=0;
      g.scene.traverse(o=>{
        if(!o.isMesh) return;
        o.castShadow=false; o.receiveShadow=false;
        const fixMaterial=(mat)=>{
          const missing=!mat;
          const whitePlaceholder=!!mat && !mat.map && (!mat.name || /default.?material/i.test(mat.name)) && mat.color && mat.color.r>.97 && mat.color.g>.97 && mat.color.b>.97;
          if(missing || whitePlaceholder) return new THREE.MeshStandardMaterial({color:palette[meshIndex++ % palette.length],metalness:.52,roughness:.58});
          return mat;
        };
        o.material=Array.isArray(o.material)?(o.material.length?o.material.map(fixMaterial):fixMaterial(null)):fixMaterial(o.material);
      });
      resolve(g.scene);
    },undefined,reject);
    else if(name==="Minigun")new FBXLoader().load("/models/minigun.fbx",resolve,undefined,reject);
    else if(name==="Pump Shotgun")new GLTFLoader().load("/models/tactical-pump-shotgun.glb",g=>resolve(g.scene),undefined,reject);
    else resolve(null);
  });
  modelCache.set(name,promise);return promise;
}
let targets=[], hitUntil=0, recoil=0;
let npcs=[], gameMode="tdm", playerHealth=100, kills=0, bombObject=null, bombPlanted=false, bombTimer=0, bombSite=null, lastNpcTick=0, grenades=3, activeGrenades=[];
const keys = new Set(), remotePlayers = new Map();
const obstacles = [];
const PLAYER_RADIUS = 0.48;
const isTouch = matchMedia("(pointer: coarse)").matches;

socket.on("connect", () => connection.textContent = "Sunucu bağlantısı hazır");
socket.on("connect_error", err => { connection.textContent = err?.message === "AUTH_REQUIRED" ? "Giriş gerekli" : "Sunucuya bağlanılamadı"; });
socket.on("welcome", data => {
  data.players.forEach(p => { if (p.id !== socket.id) addRemote(p); });
});
socket.on("playerJoined", addRemote);
socket.on("playerMoved", updateRemote);
socket.on("playerRenamed", p => { const r=remotePlayers.get(p.id); if(r) r.userData.name=p.name; });
socket.on("playerLeft", id => { const r=remotePlayers.get(id); if(r){scene?.remove(r);remotePlayers.delete(id);} });

const authScreen = document.querySelector("#authScreen");
function showAuthenticatedUser(username) {
  authScreen.classList.add("hidden");
  menu.classList.remove("hidden");
  document.querySelector("#accountName").textContent = username;
  document.querySelector("#playerName").value = username;
  loadAccountProfile();
  if (!isOfflineMode() && !socket.connected) socket.connect();
}
async function loadAccountProfile(){
  const card=document.querySelector("#starterPackCard");
  if (isOfflineMode()) {
    accountProfile = { coins: 0, starterPack: false, goldenAK47: false, attachments: [] };
    card.textContent = "📴 Çevrimdışı profil · İlerleme ve donanım bu cihazda saklanır.";
    if (scene) loadLoadout();
    return;
  }
  try{
    const r=await fetch("/api/me",{credentials:"same-origin"});
    if(!r.ok)throw new Error("Profil alınamadı");
    const data=await r.json(); accountProfile=data.profile||{};
    const goldBox=document.querySelector("#goldFinish");
    const selectedWeapon=document.querySelector(".weapon-select .selected")?.dataset.weapon || currentWeapon;
    goldBox.disabled=selectedWeapon!=="AK-47" || !accountProfile.goldenAK47;
    if(!accountProfile.goldenAK47){goldFinish=false;goldBox.checked=false;}
    if(scene){loadLoadout();makePreviewWeapon(selectedWeapon);}
    card.innerHTML=accountProfile.starterPack
      ? `<b>🎁 İLK NESİL BAŞLANGIÇ PAKETİ AKTİF</b><br>🪙 ${accountProfile.coins.toLocaleString("tr-TR")} oyun parası · 🔫 ${accountProfile.starterWeapon} · 🔴 Red Dot · Dikey tutamak · 🏅 ${accountProfile.badge}<br>🥇 LIMITED EDITION Golden AK-47 hesabına kalıcı olarak tanımlandı.`
      : `🎁 Başlangıç paketi: İlk 30 günlük etkinlik döneminde oluşturulan hesaplara verilir. Bu hesap etkinlik ödül koşulunu karşılamıyor.`;
  }catch(err){card.textContent="Hesap ödülleri yüklenemedi: "+err.message;}
}
window.addEventListener("tso:authenticated", event => showAuthenticatedUser(event.detail.username));
// The classic auth.js and ES module game.js can execute in either order.
// Re-check the session here so a fast login response cannot be missed.
(async () => {
  if (isOfflineMode()) return;
  try {
    const response = await fetch("/api/me", { credentials: "same-origin" });
    if (!response.ok) return;
    const session = await response.json();
    if (session.authenticated && session.username) showAuthenticatedUser(session.username);
  } catch (error) {
    console.error("Oturum kontrolü başarısız:", error);
  }
})();
window.addEventListener("tso:logged-out", () => {
  socket.disconnect();
  playing = false;
  hud.classList.add("hidden");
  voicePanel.classList.add("hidden");
  menu.classList.add("hidden");
  authScreen.classList.remove("hidden");
});

function initScene(){
  scene = new THREE.Scene(); scene.background = new THREE.Color(0x9bbbd0); scene.fog = new THREE.Fog(0xaab9b5, 62, 145);
  camera = new THREE.PerspectiveCamera(75, innerWidth/innerHeight, .03, 150);
  camera.position.set(0,1.7,5);
  scene.add(camera); // First-person weapon is parented to the camera; camera must be in the scene graph.
  const mobileQuality = matchMedia("(max-width: 700px), (pointer: coarse)").matches;
  const useTownMap = document.querySelector("#mapSelect")?.value !== "base";
  renderer = new THREE.WebGLRenderer({antialias:false, powerPreference:"high-performance", stencil:false});
  // Lower render resolution and disable costly MSAA; this helps phones and integrated GPUs.
  renderer.setPixelRatio(Math.min(devicePixelRatio, mobileQuality ? 0.78 : 1.0));
  renderer.setSize(innerWidth,innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  // Real-time soft shadows are expensive; disable on touch/mobile and use a moderate map on desktop.
  renderer.shadowMap.enabled=false; // Shadows disabled for smoother FPS on average PCs.
  renderer.info.autoReset = true;
  gameRoot.appendChild(renderer.domElement);
  scene.add(new THREE.HemisphereLight(0xdcecff,0x414b3d,1.45));
  const sun = new THREE.DirectionalLight(0xffedcf,3.0); sun.position.set(-18,28,12); sun.castShadow=false;
  sun.shadow.mapSize.set(1024, 1024); sun.shadow.camera.left=-55; sun.shadow.camera.right=55; sun.shadow.camera.top=55; sun.shadow.camera.bottom=-55; sun.shadow.bias=-0.00018; sun.shadow.normalBias=0.025; sun.shadow.radius=3; scene.add(sun);
  const fill = new THREE.DirectionalLight(0xa8cfff,0.65); fill.position.set(18,10,-18); scene.add(fill);
  // Textured stone/concrete courtyard instead of the old flat green test floor.
  const groundCanvas=document.createElement("canvas"); groundCanvas.width=groundCanvas.height=1024;
  const gctx=groundCanvas.getContext("2d"); gctx.fillStyle="#77766e"; gctx.fillRect(0,0,1024,1024);
  for(let y=0;y<1024;y+=64){for(let x=0;x<1024;x+=96){const shade=105+Math.random()*35;gctx.fillStyle=`rgb(${shade},${shade-2},${shade-8})`;gctx.fillRect(x+2,y+2,92,60);gctx.strokeStyle="rgba(35,36,34,.38)";gctx.lineWidth=3;gctx.strokeRect(x+2,y+2,92,60);}}
  for(let i=0;i<10000;i++){const x=Math.random()*1024,y=Math.random()*1024,v=100+Math.random()*100;gctx.fillStyle=`rgba(${v},${v},${v},${Math.random()*.12})`;gctx.fillRect(x,y,1+Math.random()*3,1+Math.random()*3);}
  const groundTexture=new THREE.CanvasTexture(groundCanvas); groundTexture.wrapS=groundTexture.wrapT=THREE.RepeatWrapping; groundTexture.repeat.set(8,8); groundTexture.colorSpace=THREE.SRGBColorSpace; groundTexture.anisotropy=Math.min(2,renderer.capabilities.getMaxAnisotropy());
  if(!useTownMap){const ground = new THREE.Mesh(new THREE.PlaneGeometry(100,100),new THREE.MeshStandardMaterial({map:groundTexture,color:0xffffff,roughness:.88}));ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;scene.add(ground);}
  // Soft cloud cards and a warmer sky give the map an outdoor atmosphere.
  const skyCanvas=document.createElement("canvas");skyCanvas.width=512;skyCanvas.height=256;const skyCtx=skyCanvas.getContext("2d");
  const skyGrad=skyCtx.createLinearGradient(0,0,0,256);skyGrad.addColorStop(0,"#4389c8");skyGrad.addColorStop(1,"#c5d9e3");skyCtx.fillStyle=skyGrad;skyCtx.fillRect(0,0,512,256);
  const skyTex=new THREE.CanvasTexture(skyCanvas);const sky=new THREE.Mesh(new THREE.SphereGeometry(420,24,16),new THREE.MeshBasicMaterial({map:skyTex,side:THREE.BackSide,depthWrite:false}));scene.add(sky);
  const cloudCanvas=document.createElement("canvas");cloudCanvas.width=256;cloudCanvas.height=128;const cc=cloudCanvas.getContext("2d");
  const cloudGrad=cc.createRadialGradient(128,64,8,128,64,110);cloudGrad.addColorStop(0,"rgba(255,255,255,.78)");cloudGrad.addColorStop(.55,"rgba(255,255,255,.42)");cloudGrad.addColorStop(1,"rgba(255,255,255,0)");cc.fillStyle=cloudGrad;cc.fillRect(0,0,256,128);
  const cloudTex=new THREE.CanvasTexture(cloudCanvas);
  for(let i=0;i<18;i++){const cloud=new THREE.Mesh(new THREE.PlaneGeometry(15+Math.random()*18,5+Math.random()*5),new THREE.MeshBasicMaterial({map:cloudTex,transparent:true,depthWrite:false,opacity:.7}));cloud.position.set((Math.random()-.5)*180,24+Math.random()*22,-70+Math.random()*130);scene.add(cloud);}
  if(!useTownMap){const grid = new THREE.GridHelper(100,50,0x647565,0x647565); grid.position.y=.012; grid.material.transparent=true; grid.material.opacity=.035; scene.add(grid);}
  if(useTownMap) loadTownMap().catch(err=>{console.error("Kasaba haritası yüklenemedi:",err);connection.textContent="Kasaba haritası yüklenemedi; eğitim üssü kullanılıyor.";});
  // The selected Town-Edge GLB replaces the old training-yard geometry completely.
  if(!useTownMap){
  const wallMat=new THREE.MeshStandardMaterial({color:0x777b78,roughness:.96});
  const brickMat=new THREE.MeshStandardMaterial({color:0x8b7767,roughness:1});
  function wall(x,z,w,h,d,mat=wallMat){
    const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);m.position.set(x,h/2,z);m.castShadow=true;m.receiveShadow=true;scene.add(m);
    obstacles.push({minX:x-w/2,maxX:x+w/2,minZ:z-d/2,maxZ:z+d/2});
    // Mortar courses on the visible front face.
    const rows=Math.max(2,Math.floor(h/.42));
    for(let r=1;r<rows;r++){const seam=new THREE.Mesh(new THREE.BoxGeometry(w*.99,.025,.012),new THREE.MeshStandardMaterial({color:0x494b49,roughness:1}));seam.position.set(x,h/rows*r,z-d/2-.008);scene.add(seam);}
  }
  wall(0,-49,98,4,1.2); wall(0,49,98,4,1.2); wall(-49,0,1.2,4,98); wall(49,0,1.2,4,98);
  for(let i=0;i<14;i++){
    const x=(Math.random()-.5)*66,z=(Math.random()-.5)*66;
    if(Math.abs(x)<8&&Math.abs(z)<8)continue;
    if(Math.abs(x)<7&&Math.abs(z+20)<8)continue;
    const w=3+Math.random()*3,h=1.7+Math.random()*1.5,d=.65+Math.random()*.8;
    wall(x,z,w,h,d,i%2?brickMat:wallMat);
  }
  // A few sandbag barricades add cover silhouettes.
  for(let i=0;i<8;i++){const x=-25+(i%4)*16,z=12+Math.floor(i/4)*9;for(let r=0;r<2;r++){const bag=new THREE.Mesh(new THREE.CapsuleGeometry(.28,.75,4,8),new THREE.MeshStandardMaterial({color:0x9b8960,roughness:1}));bag.rotation.z=Math.PI/2;bag.position.set(x,r*.42+.28,z);scene.add(bag);}}
  // Industrial combat-yard set dressing: warehouse, cargo container, crates, tower and palms.
  const redPaint=new THREE.MeshStandardMaterial({color:0x873e2b,roughness:.82,metalness:.18});
  const roofMat=new THREE.MeshStandardMaterial({color:0x343b3d,roughness:.9});
  const woodMat=new THREE.MeshStandardMaterial({color:0x72563c,roughness:.96});
  const darkWood=new THREE.MeshStandardMaterial({color:0x493b2e,roughness:1});
  const metalMat=new THREE.MeshStandardMaterial({color:0x454d50,metalness:.62,roughness:.55});
  function box(w,h,d,mat,x,y,z,shadow=true){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);m.position.set(x,y,z);m.castShadow=shadow;m.receiveShadow=true;scene.add(m);return m;}
  // Warehouse block with roof trim, windows and loading bay.
  box(22,7,9,new THREE.MeshStandardMaterial({color:0xaaa69a,roughness:1}),-30,3.5,-28);
  box(22,.35,9.4,roofMat,-30,7.1,-28);
  for(let i=0;i<5;i++){box(2.1,1.3,.12,new THREE.MeshStandardMaterial({color:0x263a43,metalness:.2,roughness:.28}),-38+i*4,4.6,-23.42);box(2.25,.12,.18,metalMat,-38+i*4,5.32,-23.35);}
  box(5,3.5,.18,roofMat,-30,1.75,-23.35);
  // Corrugated red shipping container.
  box(17,4.1,5,redPaint,-16,2.05,-12);
  for(let i=0;i<19;i++){const rib=box(.07,3.85,.08,metalMat,-24+i*.89,2.05,-9.43,false);}
  box(17,.18,5.15,metalMat,-16,4.12,-12,false);
  // Timber crates with diagonal bracing.
  function crate(x,z,size=2){box(size,size,size,woodMat,x,size/2,z);for(let y=.18;y<size;y+=.42)box(size+.025,.045,.045,darkWood,x,y,z-size/2-.03,false);const brace=box(size*.09,size*1.35,.06,darkWood,x,size/2,z-size/2-.07,false);brace.rotation.z=-Math.PI/4;const brace2=box(size*.09,size*1.35,.06,darkWood,x,size/2,z-size/2-.075,false);brace2.rotation.z=Math.PI/4;}
  crate(-29,-8,2.5);crate(-26,-8,2.1);crate(-29,-5.1,2.1);crate(-5,-15,1.8);crate(0,-15,1.8);crate(5,-15,1.8);crate(17,-8,2.2);crate(20,-8,2.2);
  // Oil drums around cover positions.
  const drumMat=new THREE.MeshStandardMaterial({color:0x334d59,metalness:.55,roughness:.48});
  for(const [x,z] of [[25,-4],[27,-4],[9,-23],[-20,7],[29,15]]){const drum=new THREE.Mesh(new THREE.CylinderGeometry(.58,.58,1.35,20),drumMat);drum.position.set(x,.68,z);drum.castShadow=true;drum.receiveShadow=true;scene.add(drum);for(const y of [.22,1.12]){const ring=new THREE.Mesh(new THREE.TorusGeometry(.57,.035,8,24),metalMat);ring.rotation.x=Math.PI/2;ring.position.set(x,y,z);scene.add(ring);}}
  // Guard tower with legs, platform and railings.
  box(5.4,.35,5.4,roofMat,31,5.3,-29);box(4.8,3.2,4.8,new THREE.MeshStandardMaterial({color:0x8e918b,roughness:1}),31,7,-29);
  for(const x of [28.7,33.3])for(const z of [-31.3,-26.7])box(.22,5.2,.22,metalMat,x,2.6,z);
  for(let i=0;i<4;i++){box(5.5,.09,.09,metalMat,31,5.75+i*.38,-31.55);box(.09,.09,4.8,metalMat,28.25,5.75+i*.38,-29);box(.09,.09,4.8,metalMat,33.75,5.75+i*.38,-29);}
  // Chain-link style perimeter fence on the right side.
  for(let x=4;x<=43;x+=4){box(.12,3.3,.12,metalMat,x,1.65,-36);}
  for(let y=.25;y<3.2;y+=.22){const wire= new THREE.Mesh(new THREE.BoxGeometry(39,.018,.018),new THREE.MeshStandardMaterial({color:0x8b999b,metalness:.7,roughness:.4,transparent:true,opacity:.7}));wire.position.set(23.5,y,-36);scene.add(wire);}
  for(let x=4;x<43;x+=.32){const wire=new THREE.Mesh(new THREE.BoxGeometry(.018,3.2,.018),metalMat);wire.position.set(x,1.65,-36);scene.add(wire);}
  // Palm trees as silhouettes around the compound.
  const trunkMat=new THREE.MeshStandardMaterial({color:0x69513a,roughness:1});const leafMat=new THREE.MeshStandardMaterial({color:0x315d3b,roughness:1,side:THREE.DoubleSide});
  for(const [tx,tz] of [[-40,-12],[-39,12],[39,8],[42,-17]]){const trunk=new THREE.Mesh(new THREE.CylinderGeometry(.28,.43,7,9),trunkMat);trunk.position.set(tx,3.5,tz);trunk.castShadow=true;scene.add(trunk);for(let j=0;j<8;j++){const a=j*Math.PI/4;const leaf=new THREE.Mesh(new THREE.BoxGeometry(.22,.09,4.2),leafMat);leaf.position.set(tx+Math.cos(a)*1.65,6.6+Math.sin(j*1.7)*.25,tz+Math.sin(a)*1.65);leaf.rotation.y=-a;leaf.rotation.z=.18;scene.add(leaf);}}
  // A large, readable A-site marker painted on the far wall.
  const markCanvas=document.createElement("canvas");markCanvas.width=256;markCanvas.height=256;const mc=markCanvas.getContext("2d");mc.fillStyle="#9c392f";mc.font="bold 190px Arial";mc.textAlign="center";mc.fillText("A",128,190);const markTex=new THREE.CanvasTexture(markCanvas);
  const mark=new THREE.Mesh(new THREE.PlaneGeometry(3.2,3.2),new THREE.MeshBasicMaterial({map:markTex,transparent:true,depthWrite:false}));mark.position.set(47,2.3,2);mark.rotation.y=-Math.PI/2;scene.add(mark);
  // Objective sites for bomb mode.
  bombSite=new THREE.Vector3(18,0,-20);
  const siteRing=new THREE.Mesh(new THREE.RingGeometry(2.1,2.35,48),new THREE.MeshBasicMaterial({color:0xe2b44c,side:THREE.DoubleSide}));siteRing.rotation.x=-Math.PI/2;siteRing.position.copy(bombSite);siteRing.position.y=.04;scene.add(siteRing);
  const siteLabel=new THREE.Mesh(new THREE.BoxGeometry(1.4,.08,.35),new THREE.MeshStandardMaterial({color:0xd49a35,emissive:0x382000}));siteLabel.position.set(18,.08,-20);scene.add(siteLabel);
  // Practice targets are local range props; multiplayer player damage is not server-authoritative yet.
  for(let i=0;i<7;i++){
    const target=new THREE.Group();
    const plate=new THREE.Mesh(new THREE.CylinderGeometry(.48,.48,.12,24),new THREE.MeshStandardMaterial({color:0xc5cbd0,metalness:.55,roughness:.35}));
    plate.rotation.x=Math.PI/2; plate.position.y=1.35; target.add(plate);
    const post=new THREE.Mesh(new THREE.CylinderGeometry(.07,.07,1.25,10),new THREE.MeshStandardMaterial({color:0x343a3d}));
    post.position.y=.62; target.add(post);
    target.position.set(-15+i*5,0,-18-(i%2)*4); target.userData.isTarget=true; scene.add(target); targets.push(target);
  }

  // V14 visual pass: layered vegetation, rocks, road paint and industrial lighting.
  const barkMat=new THREE.MeshStandardMaterial({color:0x51402f,roughness:1});
  const canopyMats=[0x294b35,0x355d3c,0x456b43].map(c=>new THREE.MeshStandardMaterial({color:c,roughness:1}));
  const rockMats=[0x555650,0x68665e,0x77736a].map(c=>new THREE.MeshStandardMaterial({color:c,roughness:1}));
  const treeSpots=[[-43,-28],[-42,0],[-43,29],[43,29],[43,-3],[37,39],[-30,40],[-8,42],[15,42],[42,-42],[-43,-43]];
  for(let ti=0;ti<treeSpots.length;ti++){
    const [tx,tz]=treeSpots[ti], scale=.8+Math.random()*.65, tree=new THREE.Group();
    const trunk=new THREE.Mesh(new THREE.CylinderGeometry(.22*scale,.42*scale,4.8*scale,9),barkMat);
    trunk.position.y=2.4*scale;trunk.castShadow=true;tree.add(trunk);
    for(let k=0;k<3;k++){
      const crown=new THREE.Mesh(new THREE.IcosahedronGeometry((2.1-k*.25)*scale,1),canopyMats[(ti+k)%canopyMats.length]);
      crown.position.set((Math.random()-.5)*.6*scale,(4.1+k*.8)*scale,(Math.random()-.5)*.6*scale);
      crown.scale.set(1,.85,1);crown.castShadow=true;crown.receiveShadow=true;tree.add(crown);
    }
    tree.position.set(tx,0,tz);scene.add(tree);
  }
  // Instanced grass tufts keep draw calls low while breaking up the flat ground.
  const grassGeo=new THREE.ConeGeometry(.10,.48,4);
  const grassMat=new THREE.MeshStandardMaterial({color:0x536b43,roughness:1});
  const grass=new THREE.InstancedMesh(grassGeo,grassMat,mobileQuality?260:520);
  const dummy=new THREE.Object3D();
  for(let gi=0;gi<grass.count;gi++){
    let gx=(Math.random()-.5)*92,gz=(Math.random()-.5)*92;
    if(Math.abs(gx)<9&&Math.abs(gz)<9){gx+=14;}
    dummy.position.set(gx,.22,gz);dummy.rotation.set(0,Math.random()*Math.PI,Math.random()*.18);
    const sc=.45+Math.random()*.9;dummy.scale.set(sc,sc,sc);dummy.updateMatrix();grass.setMatrixAt(gi,dummy.matrix);
  }
  grass.instanceMatrix.needsUpdate=true;scene.add(grass);
  // Scatter angular rubble around the compound perimeter and selected cover points.
  for(let ri=0;ri<(mobileQuality?24:48);ri++){
    const a=Math.random()*Math.PI*2,r=19+Math.random()*27;
    const rock=new THREE.Mesh(new THREE.DodecahedronGeometry(.35+Math.random()*.8,0),rockMats[ri%3]);
    rock.position.set(Math.cos(a)*r,.25,Math.sin(a)*r);rock.rotation.set(Math.random(),Math.random()*Math.PI,Math.random());
    rock.scale.y=.45+Math.random()*.45;rock.castShadow=true;rock.receiveShadow=true;scene.add(rock);
  }
  // Painted lane markings and warning stripes add scale to the service road.
  const paintMat=new THREE.MeshStandardMaterial({color:0xd5c59b,roughness:.8});
  for(let mz=-34;mz<35;mz+=5){
    const stripe=new THREE.Mesh(new THREE.BoxGeometry(.16,.018,2.3),paintMat);
    stripe.position.set(7,.025,mz);scene.add(stripe);
  }
  const warningMat=new THREE.MeshStandardMaterial({color:0xe2b34f,roughness:.7});
  for(let wi=0;wi<7;wi++){
    const stripe=new THREE.Mesh(new THREE.BoxGeometry(.28,.025,1.25),warningMat);
    stripe.position.set(-5+wi*.55,.035,-17);stripe.rotation.y=-.25;scene.add(stripe);
  }
  // Tall industrial lamps with warm emissive fixtures and restrained point lights.
  const poleMat=new THREE.MeshStandardMaterial({color:0x303a3d,metalness:.7,roughness:.4});
  for(const [lx,lz] of [[-39,-35],[38,-34],[-39,34],[39,34]]){
    const pole=new THREE.Mesh(new THREE.CylinderGeometry(.09,.14,8,10),poleMat);
    pole.position.set(lx,4,lz);pole.castShadow=true;scene.add(pole);
    const arm=new THREE.Mesh(new THREE.BoxGeometry(1.5,.12,.14),poleMat);arm.position.set(lx+.65,7.8,lz);scene.add(arm);
    const lamp=new THREE.Mesh(new THREE.BoxGeometry(.65,.16,.42),new THREE.MeshStandardMaterial({color:0xffe5ad,emissive:0xffbd62,emissiveIntensity:1.8}));
    lamp.position.set(lx+1.15,7.7,lz);scene.add(lamp);
    if(!mobileQuality){const glow=new THREE.PointLight(0xffc77a,18,17,2);glow.position.set(lx+1.1,7.2,lz);scene.add(glow);}
  }
  // Atmospheric ground haze cards near distant cover, subtle enough not to obscure combat.
  const hazeCanvas=document.createElement("canvas");hazeCanvas.width=128;hazeCanvas.height=128;
  const hz=hazeCanvas.getContext("2d"), hg=hz.createRadialGradient(64,64,4,64,64,62);
  hg.addColorStop(0,"rgba(190,202,190,.18)");hg.addColorStop(1,"rgba(190,202,190,0)");
  hz.fillStyle=hg;hz.fillRect(0,0,128,128);
  const hazeTex=new THREE.CanvasTexture(hazeCanvas);
  for(let hi=0;hi<9;hi++){
    const haze=new THREE.Mesh(new THREE.PlaneGeometry(13,5),new THREE.MeshBasicMaterial({map:hazeTex,transparent:true,depthWrite:false,opacity:.65}));
    haze.rotation.x=-Math.PI/2;haze.position.set((Math.random()-.5)*70,.08,(Math.random()-.5)*70);scene.add(haze);
  }

  } // End of fallback training-yard map.
  localPlayer = makeSoldier(0x263c49); scene.add(localPlayer);
  createViewWeapon();
  loadLoadout();
  spawnNPCs(isTouch?4:6);
  if(gameMode==="bomb") createBombProp();
  grenades=3;updateWeaponHud();
  addEventListener("resize",()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);});
  animate();
}
function makeSoldier(color){
  const g=new THREE.Group();
  const uniform=new THREE.MeshStandardMaterial({color,roughness:.88});
  const darkUniform=new THREE.MeshStandardMaterial({color:0x303a32,roughness:.95});
  const vestMat=new THREE.MeshStandardMaterial({color:0x414a3c,roughness:1});
  const skin=new THREE.MeshStandardMaterial({color:0xb18b6b,roughness:.9});
  const gear=new THREE.MeshStandardMaterial({color:0x252b2b,roughness:.8});
  const addPart=(geo,mat,x,y,z,rx=0,ry=0,rz=0)=>{
    const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);m.rotation.set(rx,ry,rz);m.castShadow=true;m.receiveShadow=true;g.add(m);return m;
  };
  // Rounded torso, layered tactical vest and shoulder pads replace the block-shaped body.
  const torso=addPart(new THREE.CapsuleGeometry(.27,.48,5,10),uniform,0,1.08,0);
  torso.scale.set(1.05,1.12,.72);
  const vest=addPart(new THREE.CapsuleGeometry(.235,.38,4,9),vestMat,0,1.12,-.015);
  vest.scale.set(1.08,1.05,.78);
  addPart(new THREE.SphereGeometry(.16,12,10),uniform,-.29,1.34,0,0,0,-.15);
  addPart(new THREE.SphereGeometry(.16,12,10),uniform,.29,1.34,0,0,0,.15);
  // Neck and head with a rounded combat helmet.
  addPart(new THREE.CylinderGeometry(.09,.1,.16,10),skin,0,1.48,0);
  addPart(new THREE.SphereGeometry(.205,14,12),skin,0,1.68,0);
  addPart(new THREE.SphereGeometry(.218,14,10,0,Math.PI*2,0,Math.PI*.58),gear,0,1.75,0);
  // Two separate rounded legs, knee pads and boots give the silhouette a natural shape.
  for(const side of [-1,1]){
    const x=side*.145;
    const thigh=addPart(new THREE.CapsuleGeometry(.105,.34,4,8),darkUniform,x,.59,0);
    thigh.rotation.z=side*.025;
    addPart(new THREE.SphereGeometry(.115,10,8),vestMat,x,.39,-.015);
    addPart(new THREE.CapsuleGeometry(.085,.22,4,8),darkUniform,x,.19,0);
    addPart(new THREE.BoxGeometry(.16,.12,.28),gear,x,.075,-.055);
    // Pouches on the front of the vest.
    addPart(new THREE.BoxGeometry(.12,.16,.09),gear,side*.13,1.04,-.205);
  }
  // Arms are rounded capsules rather than rectangular blocks.
  const armMat=new THREE.MeshStandardMaterial({color,roughness:.95});
  const arm1=addPart(new THREE.CapsuleGeometry(.075,.34,4,8),armMat,.285,1.12,-.04,0,0,-.72);
  const arm2=addPart(new THREE.CapsuleGeometry(.075,.34,4,8),armMat,-.245,1.12,.04,0,0,.62);
  addPart(new THREE.SphereGeometry(.085,10,8),skin,.37,.91,-.17);
  addPart(new THREE.SphereGeometry(.085,10,8),skin,-.30,.94,-.12);
  // Compact backpack visible from behind.
  addPart(new THREE.BoxGeometry(.34,.43,.16),vestMat,0,1.12,.19);
  // Visible rifle held across the chest so NPCs and remote soldiers are not unarmed.
  const rifle=new THREE.Group();
  const gunMetal=new THREE.MeshStandardMaterial({color:0x252a2c,metalness:.65,roughness:.4});
  const gunDark=new THREE.MeshStandardMaterial({color:0x493a28,roughness:.85});
  const part=(geo,material,x,y,z)=>{const m=new THREE.Mesh(geo,material);m.position.set(x,y,z);m.castShadow=true;rifle.add(m);return m;};
  part(new THREE.BoxGeometry(.13,.13,.68),gunMetal,0,0,0);
  part(new THREE.CylinderGeometry(.025,.025,.62,8),gunMetal,0,.015,-.48).rotation.x=Math.PI/2;
  part(new THREE.BoxGeometry(.14,.12,.24),gunDark,0,0,.42);
  part(new THREE.BoxGeometry(.1,.25,.13),gunMetal,0,-.16,-.04);
  part(new THREE.BoxGeometry(.09,.09,.18),gunDark,0,-.11,.16);
  part(new THREE.BoxGeometry(.08,.07,.2),gunMetal,0,.1,-.02);
  rifle.position.set(.31,1.16,-.12); rifle.rotation.x=-.08; rifle.rotation.z=-.12; g.add(rifle);
  return g;
}
function addRemote(p){
  if(!scene || p.id===socket.id || remotePlayers.has(p.id)) return;
  const m=makeSoldier(0x8b4935); m.position.set(p.x,0,p.z); m.userData.name=p.name; scene.add(m); remotePlayers.set(p.id,m);
}
function updateRemote(p){ const m=remotePlayers.get(p.id); if(m){m.position.set(p.x,0,p.z);m.rotation.y=p.rot;} }
function collidesAt(x,z){
  // Treat the player as a small circle and expand each rectangular obstacle by its radius.
  for(const b of obstacles){
    if(x > b.minX-PLAYER_RADIUS && x < b.maxX+PLAYER_RADIUS &&
       z > b.minZ-PLAYER_RADIUS && z < b.maxZ+PLAYER_RADIUS) return true;
  }
  return false;
}
let lastRenderAt=0;
function animate(){
  requestAnimationFrame(animate);
  if(playing){
    const forward=(keys.has("w")?1:0)-(keys.has("s")?1:0);
    const side=(keys.has("d")?1:0)-(keys.has("a")?1:0);
    const speed=.12;
    const dx=(-Math.sin(yaw)*forward+Math.cos(yaw)*side)*speed;
    const dz=(-Math.cos(yaw)*forward-Math.sin(yaw)*side)*speed;
    const nextX=Math.max(-48,Math.min(48,localPlayer.position.x+dx));
    const nextZ=Math.max(-48,Math.min(48,localPlayer.position.z+dz));
    // Resolve axes separately so the player can slide along a wall instead of sticking.
    if(!collidesAt(nextX,localPlayer.position.z)) localPlayer.position.x=nextX;
    if(!collidesAt(localPlayer.position.x,nextZ)) localPlayer.position.z=nextZ;
    localPlayer.rotation.y=yaw;
    camera.position.set(localPlayer.position.x,1.7,localPlayer.position.z);
    camera.rotation.order="YXZ"; camera.rotation.y=yaw; camera.rotation.x=pitch;
    if(viewWeapon){ recoil=Math.max(0,recoil-.018); viewWeapon.position.z=-.62+recoil*.16; viewWeapon.rotation.x=-recoil*.12;
      if(viewWeapon.userData.rotor && currentWeapon==="Minigun" && keys.has(" ")) viewWeapon.userData.rotor.rotation.z+=.45;
    }
    updateNPCs();
    updateGrenades();
    updateBombObjective();
    const now=performance.now(); if(now-lastSent>50){socket.emit("move",{x:localPlayer.position.x,z:localPlayer.position.z,rot:yaw});lastSent=now;}
  }
  const renderNow=performance.now(), renderInterval=isTouch?1000/30:1000/50;
  if(renderNow-lastRenderAt>=renderInterval){renderer.render(scene,camera);lastRenderAt=renderNow;}
}
function startGame(){
  if(!scene) initScene();
  const name=document.querySelector("#playerName").value.trim();
  if (name && isOfflineMode()) localStorage.setItem("tsoOfflineName", name);
  if(name && !isOfflineMode()) socket.emit("setName",name);
  gameMode=document.querySelector("#modeSelect").value;
  menu.classList.add("hidden"); gunsmith.classList.add("hidden"); hud.classList.remove("hidden");
  document.querySelector("#modeHud").textContent=gameMode==="bomb"?"BOMBA GÖREVİ":"SERBEST ÇATIŞMA · NPC";
  document.querySelector("#objectiveHud").textContent=gameMode==="bomb"?"E: BOMBAYI A NOKTASINA KUR / ÇÖZ":"NPC hedeflerini etkisiz hale getir";
  if(gameMode==="bomb"&&!bombObject)createBombProp();
  playing=true;
  if (isOfflineMode()) voicePanel.classList.add("hidden");
  else voicePanel.classList.remove("hidden");
  if(isTouch) mobileControls.classList.remove("hidden");
  else renderer.domElement.requestPointerLock?.();
}
document.querySelector("#playBtn").addEventListener("click",startGame);
document.querySelector("#gunsmithBtn").addEventListener("click",()=>{menu.classList.add("hidden");gunsmith.classList.remove("hidden");buildPreview();});
document.querySelector("#backBtn").addEventListener("click",()=>{gunsmith.classList.add("hidden");menu.classList.remove("hidden");});
document.addEventListener("keydown",e=>{
  const k=e.key.toLowerCase();
  if(k==="e"&&playing) useObjective();
  if(["w","a","s","d"].includes(k))keys.add(k);
  if(k==="r") reloadWeapon();
  const packOrder=["assault","smg","sniper","shotgun","pistol","heavy"];
  if(/^f[1-6]$/.test(k) && !playing){e.preventDefault();setWeaponPack(packOrder[Number(k.slice(1))-1]);}
  else if(/^[1-5]$/.test(k) && gunsmith && !gunsmith.classList.contains("hidden")){selectVisiblePackWeapon(Number(k)-1);}
  else if(/^[1-9]$/.test(k)||k==="0"){
    const quickSlots=["AK-47","M4A1","AWP","Pump Shotgun","Desert Eagle","MP5","Minigun","SCAR-H","Sniper Rifle","Rocket Launcher"];
    const slot=k==="0"?9:Number(k)-1;
    if(playing) switchWeapon(quickSlots[slot]);
  }
  if(k==="g") throwGrenade();
});
document.addEventListener("keyup",e=>keys.delete(e.key.toLowerCase()));
document.addEventListener("mousemove",e=>{if(playing && document.pointerLockElement){yaw-=e.movementX*.002;pitch=Math.max(-1.2,Math.min(1.2,pitch-e.movementY*.002));}});
function startFiring(){
  if(fireHeld || !playing) return;
  fireHeld=true;
  fireWeapon(); // fire immediately on press
  // Automatic weapons repeat while the mouse/touch button is held.
  if(["AK-47","M4A1","Minigun"].includes(currentWeapon)){
    fireTimer=setInterval(()=>{if(fireHeld && playing) fireWeapon();},12);
  }
}
function stopFiring(){
  fireHeld=false;
  if(fireTimer!==null){clearInterval(fireTimer);fireTimer=null;}
}
document.addEventListener("mousedown",e=>{if(e.button===0 && playing && document.pointerLockElement) startFiring();});
document.addEventListener("mouseup",e=>{if(e.button===0) stopFiring();});
window.addEventListener("blur",stopFiring);
document.addEventListener("visibilitychange",()=>{if(document.hidden)stopFiring();});
document.addEventListener("contextmenu",e=>{if(playing)e.preventDefault();});
document.addEventListener("pointerlockchange",()=>{
  if(playing && !document.pointerLockElement && !isTouch){
    document.querySelector("#weaponHint").textContent="FARE SERBEST · OYUNA DÖNMEK İÇİN OYUN ALANINA TIKLA";
  }else if(playing && document.pointerLockElement){
    document.querySelector("#weaponHint").textContent="SOL TIK: ATEŞ · R: ŞARJÖR";
  }
});
gameRoot.addEventListener("click",()=>{if(playing&&!isTouch&&!document.pointerLockElement)renderer.domElement.requestPointerLock?.();});
document.querySelectorAll("[data-key]").forEach(b=>{
  const k=b.dataset.key;
  b.addEventListener("pointerdown",e=>{e.preventDefault();keys.add(k);});
  ["pointerup","pointercancel","pointerleave"].forEach(ev=>b.addEventListener(ev,()=>keys.delete(k)));
});
let lookPointer=null,lastX=0,lastY=0;
document.querySelector("#lookHint").addEventListener("pointerdown",e=>{lookPointer=e.pointerId;lastX=e.clientX;lastY=e.clientY;e.currentTarget.setPointerCapture(e.pointerId);});
document.querySelector("#lookHint").addEventListener("pointermove",e=>{if(lookPointer!==e.pointerId)return;yaw-=(e.clientX-lastX)*.008;pitch=Math.max(-1.2,Math.min(1.2,pitch-(e.clientY-lastY)*.008));lastX=e.clientX;lastY=e.clientY;});
document.querySelector("#lookHint").addEventListener("pointerup",()=>lookPointer=null);

// Procedural 3D weapon preview, with 360-degree drag rotation and gentle float.
let previewScene, previewCamera, previewRenderer, previewWeapon, previewYaw=0, dragging=false, prevX=0;
function buildPreview(){
  const host=document.querySelector("#weaponPreview");
  if(!previewScene){
    previewScene=new THREE.Scene();
    previewCamera=new THREE.PerspectiveCamera(34,1,.1,100);
    previewCamera.position.set(0,0,7);
    previewCamera.lookAt(0,0,0);
    previewRenderer=new THREE.WebGLRenderer({alpha:true,antialias:true});
    previewRenderer.setPixelRatio(Math.min(devicePixelRatio,1.25));
    previewRenderer.setClearColor(0x000000,0);
    previewScene.add(new THREE.HemisphereLight(0xffffff,0x303840,2.2));
    const keyLight=new THREE.DirectionalLight(0xffffff,2.4);
    keyLight.position.set(2,4,6);
    previewScene.add(keyLight);
    const fillLight=new THREE.DirectionalLight(0x9db8c7,1.1);
    fillLight.position.set(-4,-1,3);
    previewScene.add(fillLight);
    const animatePreview=()=>{
      requestAnimationFrame(animatePreview);
      if(!document.hidden && !gunsmith.classList.contains("hidden")){
        if(previewWeapon){
          if(!dragging) previewYaw+=.006;
          previewWeapon.rotation.y=previewYaw;
          previewWeapon.position.y=Math.sin(performance.now()*.0018)*.13;
        }
        previewRenderer.render(previewScene,previewCamera);
      }
    };
    animatePreview();
  }
  host.replaceChildren(previewRenderer.domElement);
  const resizePreview=()=>{
    const rect=host.getBoundingClientRect();
    const w=Math.max(1,Math.floor(rect.width));
    const h=Math.max(1,Math.floor(rect.height));
    previewRenderer.setSize(w,h,false);
    previewCamera.aspect=w/h;
    previewCamera.updateProjectionMatrix();
  };
  resizePreview();
  if(!host.dataset.resizeBound){
    new ResizeObserver(resizePreview).observe(host);
    host.dataset.resizeBound="1";
  }
  makePreviewWeapon(document.querySelector(".weapon-select .selected")?.dataset.weapon||"AK-47");
  const canvas=previewRenderer.domElement;
  canvas.onpointerdown=e=>{dragging=true;prevX=e.clientX;canvas.setPointerCapture(e.pointerId);};
  canvas.onpointermove=e=>{if(dragging){previewYaw+=(e.clientX-prevX)*.012;prevX=e.clientX;}};
  canvas.onpointerup=()=>dragging=false;
  canvas.onpointercancel=()=>dragging=false;
}
function makePreviewWeapon(type){
  if(!previewScene)return;
  if(previewWeapon){
    previewScene.remove(previewWeapon);
    previewWeapon.traverse(obj=>{
      if(obj.geometry)obj.geometry.dispose();
      if(obj.material){for(const m of (Array.isArray(obj.material)?obj.material:[obj.material]))m.dispose();}
    });
  }
  previewWeapon=new THREE.Group();
  const gold=currentWeapon==="AK-47" && !!accountProfile?.goldenAK47 && (document.querySelector("#goldFinish")?.checked ?? localStorage.getItem("goldFinish")==="1");
  const metal=new THREE.MeshStandardMaterial({color:gold?0xe2b12e:0x41494d,metalness:gold?.95:.78,roughness:gold?.22:.34});
  const dark=new THREE.MeshStandardMaterial({color:0x20282b,roughness:.82});
  const wood=new THREE.MeshStandardMaterial({color:type==="AK-47"?0x704525:0x30383b,roughness:.8});
  const add=(geo,mat,x,y,z)=>{const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);m.castShadow=true;previewWeapon.add(m);return m;};
  // Model axis is X; this silhouette is deliberately larger in the preview camera.
  add(new THREE.BoxGeometry(2.65,.27,.32),metal,0,0,0);
  add(new THREE.BoxGeometry(.82,.34,.39),dark,.55,.02,0);
  add(new THREE.BoxGeometry(.9,.31,.38),wood,-1.72,-.01,0);
  add(new THREE.CylinderGeometry(.065,.065,1.45,18),metal,2.02,.02,0).rotation.z=Math.PI/2;
  add(new THREE.BoxGeometry(.24,.65,.25),wood,-.35,-.4,0);
  add(new THREE.BoxGeometry(.27,.72,.26),dark,.24,-.48,0);
  add(new THREE.BoxGeometry(.15,.14,.35),dark,-.85,.12,0);
  if(type==="Desert Eagle"){
    add(new THREE.BoxGeometry(.9,.36,.34),metal,.45,.02,0);add(new THREE.BoxGeometry(.34,.75,.3),dark,.18,-.43,0);add(new THREE.BoxGeometry(.32,.12,.34),dark,.9,.18,0);
  }else if(type==="MP5"){
    add(new THREE.BoxGeometry(1.5,.24,.3),metal,.15,0,0);add(new THREE.BoxGeometry(.42,.3,.34),dark,.55,.03,0);add(new THREE.BoxGeometry(.35,.75,.27),dark,.15,-.43,0);add(new THREE.BoxGeometry(.6,.16,.28),wood,-.82,.02,0);
  }else if(type==="SCAR-H"){
    add(new THREE.BoxGeometry(1.9,.3,.34),metal,.1,0,0);add(new THREE.BoxGeometry(.7,.2,.4),dark,.45,.22,0);add(new THREE.BoxGeometry(.32,.75,.28),dark,.3,-.43,0);add(new THREE.BoxGeometry(.8,.2,.32),dark,-1.1,0,0);
  }else if(type==="Minigun"){
    for(let i=0;i<6;i++){const a=i*Math.PI/3;const barrel=add(new THREE.CylinderGeometry(.045,.045,1.5,10),metal,1.9,.02,Math.cos(a)*.16);barrel.rotation.z=Math.PI/2;barrel.position.z=Math.sin(a)*.16;}
    add(new THREE.CylinderGeometry(.28,.28,.48,16),dark,.9,.02,0).rotation.z=Math.PI/2;
  }else if(type==="Pump Shotgun"){
    add(new THREE.BoxGeometry(2.7,.2,.24),metal,0,0,0);add(new THREE.BoxGeometry(.85,.3,.3),wood,-1.45,0,0);add(new THREE.CylinderGeometry(.07,.07,1.5,14),metal,1.9,.02,0).rotation.z=Math.PI/2;add(new THREE.BoxGeometry(.75,.16,.3),wood,.45,-.24,0);
  }else if(type==="AK-47"){
    add(new THREE.BoxGeometry(.35,.42,.34),wood,-.05,-.45,0);
    add(new THREE.BoxGeometry(.52,.16,.4),wood,1.15,.01,0);
  }else if(type==="M4A1"){
    add(new THREE.BoxGeometry(.7,.18,.38),dark,-1.72,.0,0);
    add(new THREE.BoxGeometry(.32,.12,.45),dark,.15,.22,0);
  }else{
    add(new THREE.BoxGeometry(1.25,.17,.3),dark,.12,.27,0);
    add(new THREE.CylinderGeometry(.11,.11,.7,18),dark,.12,.42,0).rotation.z=Math.PI/2;
    add(new THREE.BoxGeometry(.35,.14,.35),dark,1.25,.1,0);
  }
  if(document.querySelector('[data-attachment="Red Dot"]')?.checked){add(new THREE.BoxGeometry(.32,.14,.22),dark,.18,.22,0);add(new THREE.BoxGeometry(.22,.025,.025),new THREE.MeshBasicMaterial({color:0xff3333}),.18,.3,0);}
  if(document.querySelector('[data-attachment="Susturucu"]')?.checked)add(new THREE.CylinderGeometry(.13,.13,.68,16),dark,2.55,.02,0).rotation.z=Math.PI/2;
  if(document.querySelector('[data-attachment="Geniş şarjör"]')?.checked)add(new THREE.BoxGeometry(.34,.9,.29),dark,.35,-.7,0);
  if(document.querySelector('[data-attachment="Lazer"]')?.checked)add(new THREE.BoxGeometry(.12,.13,.25),new THREE.MeshStandardMaterial({color:0x9c2222,emissive:0x330000}),.1,-.2,.2);
  previewWeapon.scale.setScalar(.9);
  const previewTarget=previewWeapon;
  previewScene.add(previewWeapon);
  // Show the supplied real 3D assets in the workshop preview as well as in first person.
  if(type==="Minigun" || type==="Pump Shotgun" || weaponModelFiles[type]){
    loadWeaponModel(type).then(model=>{
      if(!model || previewWeapon!==previewTarget) return;
      // Remove the temporary procedural silhouette; use the actual FBX/GLB asset.
      while(previewTarget.children.length){
        const child=previewTarget.children[0];
        previewTarget.remove(child);
      }
      const imported=model.clone(true);
      imported.traverse(o=>{if(o.isMesh){o.castShadow=false;o.frustumCulled=true;}});
      const initialBox=new THREE.Box3().setFromObject(imported);
      const initialSize=initialBox.getSize(new THREE.Vector3());
      const maxDim=Math.max(initialSize.x,initialSize.y,initialSize.z)||1;
      imported.scale.setScalar(3.6/maxDim);
      const scaledBox=new THREE.Box3().setFromObject(imported);
      imported.position.sub(scaledBox.getCenter(new THREE.Vector3()));
      imported.rotation.y=Math.PI;
      previewTarget.add(imported);
    }).catch(err=>console.warn("Atölye önizleme modeli yüklenemedi:",type,err));
  }
}
const weaponPacks={
  assault:["AK-47","M4A1","SCAR-H","MX4","LE6920","Galil SR","HK53","G36C","M14","QBZ97B"],
  smg:["MP5","Mini Uzi","MP5A4","MP5SD6","MP7","Skorpion"],
  sniper:["AWP","SVD","PSG-1","Model 7","Sniper Rifle"],
  shotgun:["Pump Shotgun","R870","SPAS-12","Side-by-Side Shotgun"],
  pistol:["Desert Eagle","Colt 1911","Model 629","Glock 27","P226","USP","Derringer"],
  heavy:["Minigun","QBB-95","Rocket Launcher"]
};
let activeWeaponPack="assault";
function setWeaponPack(pack){
  if(!weaponPacks[pack])return; activeWeaponPack=pack;
  document.querySelectorAll("[data-pack-tab]").forEach(tab=>tab.classList.toggle("active",tab.dataset.packTab===pack));
  document.querySelectorAll(".weapon-select [data-weapon]").forEach(button=>{button.hidden=!weaponPacks[pack].includes(button.dataset.weapon);});
  document.querySelectorAll(".weapon-select .weapon-pack-label").forEach(label=>label.hidden=true);
}
function selectVisiblePackWeapon(index){const buttons=[...document.querySelectorAll(".weapon-select [data-weapon]")].filter(b=>!b.hidden);buttons[index]?.click();}
document.querySelectorAll("[data-pack-tab]").forEach(tab=>tab.addEventListener("click",()=>setWeaponPack(tab.dataset.packTab)));
setWeaponPack("assault");
document.querySelectorAll(".weapon-select button").forEach(b=>b.addEventListener("click",()=>{
  document.querySelectorAll(".weapon-select button").forEach(x=>x.classList.remove("selected"));b.classList.add("selected");currentWeapon=b.dataset.weapon;window.tsoCurrentWeapon=currentWeapon;
  const goldBox=document.querySelector("#goldFinish");goldBox.disabled=currentWeapon!=="AK-47" || !accountProfile?.goldenAK47;
  makePreviewWeapon(b.dataset.weapon);
  if(playing) switchWeapon(b.dataset.weapon);
}));
document.querySelectorAll("[data-attachment]").forEach(c=>c.addEventListener("change",()=>makePreviewWeapon(document.querySelector(".weapon-select .selected").dataset.weapon)));
document.querySelector("#goldFinish").addEventListener("change",e=>{goldFinish=e.target.checked && !!accountProfile?.goldenAK47;localStorage.setItem("goldFinish",goldFinish?"1":"0");makePreviewWeapon(document.querySelector(".weapon-select .selected").dataset.weapon);});
async function loadLoadout(){
  let saved={};
  try{
    const local=JSON.parse(localStorage.getItem("tsoLoadout")||"{}");
    saved=local;
    const response=await fetch("/api/loadout",{credentials:"same-origin"});
    if(response.ok){const remote=await response.json(); if(remote.loadout){saved=remote.loadout;localStorage.setItem("tsoLoadout",JSON.stringify(saved));}}
  }catch(e){console.warn("Sunucu donanımı okunamadı, yerel kayıt kullanılıyor:",e);}
  if(saved.weapon && weaponStats[saved.weapon])currentWeapon=saved.weapon;window.tsoCurrentWeapon=currentWeapon;
  attachments=Array.isArray(saved.attachments)?saved.attachments:[];
  if(accountProfile?.starterPack) attachments=[...new Set([...attachments,...(accountProfile.attachments||[])])];
  goldFinish=!!saved.goldFinish && !!accountProfile?.goldenAK47;
  document.querySelectorAll(".weapon-select button").forEach(b=>b.classList.toggle("selected",b.dataset.weapon===currentWeapon));
  const selectedPack=Object.keys(weaponPacks).find(pack=>weaponPacks[pack].includes(currentWeapon))||"assault";setWeaponPack(selectedPack);
  document.querySelectorAll("[data-attachment]").forEach(c=>c.checked=attachments.includes(c.dataset.attachment));
  const goldBox=document.querySelector("#goldFinish"); goldBox.checked=goldFinish; goldBox.disabled=!accountProfile?.goldenAK47;
  ammo=weaponStats[currentWeapon].mag; reserveAmmo=weaponStats[currentWeapon].reserve;
  updateWeaponHud(); if(scene)createViewWeapon();
}

document.querySelector("#saveLoadout").addEventListener("click",async()=>{
  currentWeapon=document.querySelector(".weapon-select .selected").dataset.weapon;
  attachments=[...document.querySelectorAll("[data-attachment]:checked")].map(x=>x.dataset.attachment);
  goldFinish=document.querySelector("#goldFinish").checked && currentWeapon==="AK-47" && !!accountProfile?.goldenAK47;
  const data={weapon:currentWeapon,attachments,goldFinish};
  localStorage.setItem("tsoLoadout",JSON.stringify(data));
  localStorage.setItem("goldFinish",goldFinish?"1":"0");
  ammo=weaponStats[currentWeapon].mag;reserveAmmo=weaponStats[currentWeapon].reserve;
  if(scene)createViewWeapon(); updateWeaponHud();
  const status=document.querySelector("#loadoutStatus"); status.textContent="Hesaba kaydediliyor…";
  try{
    const response=await fetch("/api/loadout",{method:"PUT",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
    const result=await response.json();
    if(!response.ok)throw new Error(result.error||`HTTP ${response.status}`);
    status.textContent="✓ Donanım hesabına kaydedildi. Sonraki girişinde de yüklenecek.";
  }catch(error){status.textContent=`Yerel kaydedildi; sunucuya kaydedilemedi: ${error.message}`;}
});



// V10 combat: procedural first-person weapon, firing raycasts, ammo and reload.
function weaponMaterial(base){
  if(goldFinish && currentWeapon==="AK-47" && accountProfile?.goldenAK47) return new THREE.MeshStandardMaterial({color:0xe0ad27,metalness:1,roughness:.2});
  return new THREE.MeshStandardMaterial({color:base,metalness:.72,roughness:.32});
}
function createViewWeapon(){
  if(!camera)return;
  if(viewWeapon){camera.remove(viewWeapon);viewWeapon.traverse(o=>{if(o.geometry)o.geometry.dispose();});}
  const group=new THREE.Group();
  const metal=weaponMaterial(0x454b50), dark=new THREE.MeshStandardMaterial({color:0x252a2b,roughness:.82});
  const wood=new THREE.MeshStandardMaterial({color:currentWeapon==="AK-47"?0x704525:0x30383b,roughness:.8});
  const sleeve=new THREE.MeshStandardMaterial({color:0x263b32,roughness:1});
  const skin=new THREE.MeshStandardMaterial({color:0xb9825f,roughness:.9});
  const add=(geo,mat,x,y,z)=>{const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);m.castShadow=true;group.add(m);return m;};
  const externalWeapon=["Minigun","Pump Shotgun"].includes(currentWeapon) || !!weaponModelFiles[currentWeapon];
  if(!externalWeapon){
  // First-person rifle: deliberately enlarged and positioned in the lower-right view.
  // Barrel points toward camera forward (-Z).
  add(new THREE.BoxGeometry(.105,.105,1.12),metal,0,.015,-.62);
  add(new THREE.CylinderGeometry(.055,.055,.12,16),dark,0,.015,-1.18).rotation.x=Math.PI/2;
  add(new THREE.BoxGeometry(.29,.22,.53),dark,0,0,-.22);
  add(new THREE.BoxGeometry(.25,.18,.42),currentWeapon==="AK-47"?wood:dark,0,-.025,-.66);
  add(new THREE.BoxGeometry(.23,.16,.55),wood,0,.005,.35);
  add(new THREE.BoxGeometry(.17,.31,.19),dark,0,-.22,-.12);
  add(new THREE.BoxGeometry(.19,.42,.19),dark,0,-.36,-.38);
  add(new THREE.BoxGeometry(.08,.055,.3),metal,0,.14,-.39);
  add(new THREE.BoxGeometry(.16,.08,.2),dark,0,.16,-.34);
  if(currentWeapon==="AWP"){
    add(new THREE.BoxGeometry(.12,.14,.6),dark,0,.19,-.35);
    add(new THREE.CylinderGeometry(.07,.07,.52,16),dark,0,.19,-.35).rotation.x=Math.PI/2;
    add(new THREE.BoxGeometry(.27,.18,.5),wood,0,-.015,.55);
  } else if(currentWeapon==="M4A1" || currentWeapon==="SCAR-H") {
    add(new THREE.BoxGeometry(.25,.13,.35),dark,0,.13,-.62);
    add(new THREE.BoxGeometry(.19,.18,.25),dark,0,.01,.62);
    if(currentWeapon==="SCAR-H") add(new THREE.BoxGeometry(.18,.4,.2),dark,0,-.29,-.38);
  } else if(currentWeapon==="MP5") {
    add(new THREE.BoxGeometry(.22,.16,.3),dark,0,.12,-.62);
    add(new THREE.BoxGeometry(.13,.38,.18),dark,0,-.28,-.38);
    add(new THREE.BoxGeometry(.22,.22,.2),wood,0,.02,.42);
  } else if(currentWeapon==="Desert Eagle") {
    add(new THREE.BoxGeometry(.24,.22,.68),metal,0,.02,-.62);
    add(new THREE.BoxGeometry(.18,.34,.2),dark,0,-.23,-.34);
    add(new THREE.BoxGeometry(.2,.12,.2),dark,0,.16,-.45);
  } else {
    add(new THREE.BoxGeometry(.22,.31,.24),wood,0,-.31,-.49);
    add(new THREE.BoxGeometry(.22,.12,.42),wood,0,.01,-.88);
  }
  }
  if(externalWeapon){
    const requested=currentWeapon, generation=group;
    loadWeaponModel(requested).then(model=>{
      if(!model||viewWeapon!==generation)return;
      const imported=model.clone(true);
      imported.traverse(o=>{if(o.isMesh){o.castShadow=false;o.frustumCulled=true;}});
      const box=new THREE.Box3().setFromObject(imported), size=box.getSize(new THREE.Vector3());
      const maxDim=Math.max(size.x,size.y,size.z)||1;
      imported.scale.setScalar((requested==="Minigun"?.78:.92)/maxDim);
      const centered=new THREE.Group();centered.add(imported);
      const b=new THREE.Box3().setFromObject(centered), c=b.getCenter(new THREE.Vector3());
      imported.position.sub(c);
      centered.position.set(.28,-.27,-.52);
      centered.rotation.y=requested==="Minigun"?Math.PI/2:Math.PI;
      generation.add(centered);
      generation.userData.rotor=imported;
    }).catch(err=>console.warn("Silah modeli yüklenemedi:",requested,err));
  }
  if(attachments.includes("Red Dot")){
    add(new THREE.BoxGeometry(.17,.07,.16),dark,0,.19,-.28);
    add(new THREE.BoxGeometry(.1,.025,.025),new THREE.MeshBasicMaterial({color:0xff3333}),0,.235,-.28);
  }
  if(attachments.includes("Susturucu"))add(new THREE.CylinderGeometry(.085,.085,.48,18),dark,0,.015,-1.38).rotation.x=Math.PI/2;
  if(attachments.includes("Geniş şarjör"))add(new THREE.BoxGeometry(.18,.46,.2),dark,0,-.47,-.35);
  if(attachments.includes("Dikey tutamak"))add(new THREE.CylinderGeometry(.055,.065,.24,12),dark,0,-.22,-.72);
  if(attachments.includes("Lazer")){
    add(new THREE.BoxGeometry(.035,.045,.35),new THREE.MeshBasicMaterial({color:0xff2222}),.17,-.1,-.62);
  }
  // Visible forearms and hands make it clear the weapon is being held.
  const leftArm=add(new THREE.CapsuleGeometry(.105,.48,5,10),sleeve,-.34,-.48,-.28);
  leftArm.rotation.z=-.62; leftArm.rotation.x=-.12;
  add(new THREE.SphereGeometry(.115,12,10),skin,-.23,-.32,-.48);
  const rightArm=add(new THREE.CapsuleGeometry(.11,.48,5,10),sleeve,.38,-.57,.12);
  rightArm.rotation.z=.55; rightArm.rotation.x=.08;
  add(new THREE.SphereGeometry(.12,12,10),skin,.2,-.35,-.18);
  group.scale.setScalar(1.18);
  group.position.set(.43,-.43,-.82);
  group.rotation.y=-.045;
  group.renderOrder=10;
  group.traverse(o=>{if(o.isMesh){o.frustumCulled=false;o.renderOrder=10;}});
  camera.add(group);viewWeapon=group;
}

function updateWeaponHud(){
  const stat=weaponStats[currentWeapon];
  const mag=attachments.includes("Geniş şarjör")?Math.round(stat.mag*1.5):stat.mag;
  document.querySelector("#weaponName").textContent=(goldFinish && currentWeapon==="AK-47" && accountProfile?.goldenAK47?"★ GOLD ":"")+currentWeapon;
  document.querySelector("#ammoCount").textContent=`${ammo} / ${reserveAmmo}`;
  const grenadeHud=document.querySelector("#grenadeCount");if(grenadeHud)grenadeHud.textContent=`💣 ${grenades}`;
}
function switchWeapon(name){
  if(!weaponStats[name])return;
  currentWeapon=name;window.tsoCurrentWeapon=currentWeapon;const stat=weaponStats[name];ammo=stat.mag+(attachments.includes("Geniş şarjör")?Math.round(stat.mag*.5):0);reserveAmmo=stat.reserve;
  reloading=false;createViewWeapon();updateWeaponHud();
}
function reloadWeapon(){
  if(!playing||reloading)return;
  const stat=weaponStats[currentWeapon],capacity=stat.mag+(attachments.includes("Geniş şarjör")?Math.round(stat.mag*.5):0);
  if(ammo>=capacity||reserveAmmo<=0)return;
  reloading=true;document.querySelector("#weaponHint").textContent="ŞARJÖR DEĞİŞTİRİLİYOR…";
  setTimeout(()=>{const need=capacity-ammo, take=Math.min(need,reserveAmmo);ammo+=take;reserveAmmo-=take;reloading=false;updateWeaponHud();document.querySelector("#weaponHint").textContent="SOL TIK: ATEŞ · R: ŞARJÖR";},currentWeapon==="AWP"?1800:1350);
}
let shotAudioContext=null, shotNoiseBuffer=null;
function playShotSound(){
  try{
    const AudioCtx=window.AudioContext||window.webkitAudioContext;
    if(!AudioCtx)return;
    if(!shotAudioContext){
      shotAudioContext=new AudioCtx();
      const length=Math.floor(shotAudioContext.sampleRate*.22);
      shotNoiseBuffer=shotAudioContext.createBuffer(1,length,shotAudioContext.sampleRate);
      const data=shotNoiseBuffer.getChannelData(0);
      for(let i=0;i<length;i++)data[i]=(Math.random()*2-1)*(1-i/length);
    }
    const ctx=shotAudioContext;
    if(ctx.state==="suspended")ctx.resume();
    const now=ctx.currentTime;
    // Short, punchy layered shot: low thump + crisp filtered mechanical crack.
    const boom=ctx.createOscillator(), boomGain=ctx.createGain();
    boom.type="sine"; boom.frequency.setValueAtTime(currentWeapon==="AWP"?105:78,now);
    boom.frequency.exponentialRampToValueAtTime( thirtyHz(),now+.12);
    boomGain.gain.setValueAtTime(.24,now); boomGain.gain.exponentialRampToValueAtTime(.001,now+.15);
    boom.connect(boomGain); boomGain.connect(ctx.destination); boom.start(now); boom.stop(now+.16);
    const noise=ctx.createBufferSource(), filter=ctx.createBiquadFilter(), crackGain=ctx.createGain();
    noise.buffer=shotNoiseBuffer; filter.type="bandpass"; filter.frequency.value=currentWeapon==="Minigun"?1450:2100; filter.Q.value=.7;
    crackGain.gain.setValueAtTime(.17,now); crackGain.gain.exponentialRampToValueAtTime(.001,now+.085);
    noise.connect(filter); filter.connect(crackGain); crackGain.connect(ctx.destination); noise.start(now); noise.stop(now+.09);
  }catch(e){console.warn("Silah sesi oynatılamadı:",e);}
}
function thirtyHz(){return 32;}

function fireWeapon(){
  const stat=weaponStats[currentWeapon],now=performance.now();
  if(reloading||now-lastShot<stat.rate)return;
  if(ammo<=0){document.querySelector("#weaponHint").textContent="ŞARJÖR BOŞ · R İLE DEĞİŞTİR";return;}
  lastShot=now;ammo--;recoil=Math.min(.28,recoil+.12);updateWeaponHud();playShotSound();
  // A small flash at the muzzle.
  if(viewWeapon){
    const flash=new THREE.Mesh(new THREE.SphereGeometry(.045,8,8),new THREE.MeshBasicMaterial({color:0xffc45c}));
    flash.position.set(0,0,-1.22);viewWeapon.add(flash);
    const glow=new THREE.PointLight(0xffa33d,5,3);glow.position.copy(flash.position);viewWeapon.add(glow);
    setTimeout(()=>{viewWeapon?.remove(flash,glow);flash.geometry.dispose();flash.material.dispose();},65);
  }
  const ray=new THREE.Raycaster();ray.setFromCamera(new THREE.Vector2(0,0),camera);
  const tracerEnd=ray.ray.origin.clone().add(ray.ray.direction.clone().multiplyScalar(22));
  const tracerGeometry=new THREE.BufferGeometry().setFromPoints([ray.ray.origin.clone(),tracerEnd]);
  const tracerMaterial=new THREE.LineBasicMaterial({color:0xffd28a,transparent:true,opacity:.38});
  const tracer=new THREE.Line(tracerGeometry,tracerMaterial);scene.add(tracer);
  setTimeout(()=>{scene.remove(tracer);tracerGeometry.dispose();tracerMaterial.dispose();},45);
  const hitables=[...targets.flatMap(t=>t.children)];
  const hits=ray.intersectObjects(hitables,true);
  const npcHit=damageNPCs();
  if(hits.length){
    let node=hits[0].object;while(node && !node.userData.isTarget)node=node.parent;
    if(node){node.scale.setScalar(.88);setTimeout(()=>node.scale.setScalar(1),130);hitUntil=performance.now()+180;}
  }
  document.querySelector(".crosshair").classList.add("hit");
  setTimeout(()=>document.querySelector(".crosshair")?.classList.remove("hit"),80);
}
const mobileFireButton=document.querySelector("#mobileFire");
mobileFireButton.addEventListener("pointerdown",e=>{e.preventDefault();mobileFireButton.setPointerCapture?.(e.pointerId);if(playing)startFiring();});
mobileFireButton.addEventListener("pointerup",stopFiring);
mobileFireButton.addEventListener("pointercancel",stopFiring);
mobileFireButton.addEventListener("lostpointercapture",stopFiring);
document.querySelector("#mobileReload").addEventListener("pointerdown",e=>{e.preventDefault();reloadWeapon();});
document.querySelector("#mobileGrenade").addEventListener("pointerdown",e=>{e.preventDefault();throwGrenade();});
document.querySelector("#mobileUse").addEventListener("pointerdown",e=>{e.preventDefault();useObjective();});

// Smart local opponents: patrol, pursue, strafe, aim and fire visible tracer rounds.
function spawnNPCs(count){
  for(const n of npcs){scene.remove(n.mesh);}npcs=[];
  for(let i=0;i<count;i++){
    const mesh=makeSoldier(i%2?0x8c4436:0x526b45);
    mesh.position.set(-28+(i%4)*17,0,-30+Math.floor(i/4)*38);
    mesh.userData.isNPC=true;scene.add(mesh);
    const bot={mesh,hp:100,phase:Math.random()*6,fireAt:performance.now()+1200+Math.random()*1800,thinkAt:0,strafe:Math.random()<.5?-1:1,patrolX:mesh.position.x,patrolZ:mesh.position.z};
    npcs.push(bot);
    // Replace the placeholder NPC with the supplied rigged infantry model when it loads.
    loadSoldierModel().then(gltf=>{
      if(!npcs.includes(bot)||!scene)return;
      const imported=cloneSkeleton(gltf.scene);
      const box=new THREE.Box3().setFromObject(imported), size=box.getSize(new THREE.Vector3());
      // Keep NPCs at a believable human height instead of the oversized imported scale.
      const scale=1.52/(size.y||1); imported.scale.setScalar(scale);
      const scaledBox=new THREE.Box3().setFromObject(imported); imported.position.y-=scaledBox.min.y;
      imported.position.x=bot.mesh.position.x; imported.position.z=bot.mesh.position.z;
      imported.rotation.y=Math.PI;
      imported.userData.isNPC=true;
      bot.mixer=new THREE.AnimationMixer(imported);
      const walkClip=gltf.animations.find(a=>/walk/i.test(a.name));
      const runClip=gltf.animations.find(a=>/run/i.test(a.name));
      const idleClip=gltf.animations.find(a=>/idle/i.test(a.name));
      bot.walkAction=walkClip?bot.mixer.clipAction(walkClip):null;
      bot.runAction=runClip?bot.mixer.clipAction(runClip):null;
      bot.idleAction=idleClip?bot.mixer.clipAction(idleClip):null;
      bot.activeAction=bot.idleAction;
      bot.activeAction?.play();
      scene.remove(bot.mesh); scene.add(imported); bot.mesh=imported;
    }).catch(err=>console.warn("Asker modeli yüklenemedi, yerel NPC modeli kullanılacak:",err));
  }
}
function npcCanSeePlayer(bot,dx,dz,dist){
  if(dist>27)return false;
  // Sample the line between bot and player against the map's collision boxes.
  for(let t=.12;t<.92;t+=.12){
    const x=bot.mesh.position.x+dx*t,z=bot.mesh.position.z+dz*t;
    if(collidesAt(x,z))return false;
  }
  return true;
}
function npcTracer(from,to){
  const geometry=new THREE.BufferGeometry().setFromPoints([from,to]);
  const material=new THREE.LineBasicMaterial({color:0xffb45d,transparent:true,opacity:.9});
  const line=new THREE.Line(geometry,material);scene.add(line);
  setTimeout(()=>{scene.remove(line);geometry.dispose();material.dispose();},95);
}
function updateNPCs(){
  const now=performance.now();
  const dt=Math.min(.05,Math.max(.001,(now-(updateNPCs.lastTime||now))/1000)); updateNPCs.lastTime=now;
  for(const bot of npcs){
    if(bot.hp<=0)continue;
    bot.mixer?.update(dt);
    const setMotion=(moving)=>{
      const next=moving?(bot.runAction||bot.walkAction):(bot.idleAction||bot.walkAction);
      if(!next||next===bot.activeAction)return;
      next.reset().fadeIn(.18).play(); bot.activeAction?.fadeOut(.18); bot.activeAction=next;
    };
    const dx=localPlayer.position.x-bot.mesh.position.x,dz=localPlayer.position.z-bot.mesh.position.z;
    const dist=Math.hypot(dx,dz),visible=npcCanSeePlayer(bot,dx,dz,dist);
    if(dist<22){
      bot.mesh.rotation.y=Math.atan2(dx,dz);
      // Close in when far away, then strafe to avoid standing still.
      let vx=0,vz=0;
      if(dist>8){vx=dx/(dist||1)*.035;vz=dz/(dist||1)*.035;}
      else if(dist<4){vx=-dx/(dist||1)*.025;vz=-dz/(dist||1)*.025;}
      if(now>bot.thinkAt){bot.strafe=Math.random()<.5?-1:1;bot.thinkAt=now+900+Math.random()*900;}
      vx+=Math.cos(bot.phase)*bot.strafe*.018;vz-=Math.sin(bot.phase)*bot.strafe*.018;
      const nx=bot.mesh.position.x+vx,nz=bot.mesh.position.z+vz;
      if(!collidesAt(nx,bot.mesh.position.z))bot.mesh.position.x=nx;
      if(!collidesAt(bot.mesh.position.x,nz))bot.mesh.position.z=nz;
      setMotion(Math.abs(vx)+Math.abs(vz)>.008);
      bot.phase+=.018;
      if(visible&&now>bot.fireAt){
        bot.fireAt=now+(dist<10?1150:1650)+Math.random()*850;
        const from=new THREE.Vector3(bot.mesh.position.x,1.35,bot.mesh.position.z);
        const to=new THREE.Vector3(localPlayer.position.x,1.1,localPlayer.position.z);npcTracer(from,to);
        const accuracy=Math.max(.12,.62-dist*.018);
        if(Math.random()<accuracy){playerHealth=Math.max(0,playerHealth-(dist<8?9:6));}
      }
    }else{
      // Search patrol: walk around a small home area until the player is spotted.
      const tx=bot.patrolX+Math.sin(now*.00035+bot.phase)*3,tz=bot.patrolZ+Math.cos(now*.0003+bot.phase)*3;
      const pdx=tx-bot.mesh.position.x,pdz=tz-bot.mesh.position.z,pd=Math.hypot(pdx,pdz)||1;
      bot.mesh.position.x+=pdx/pd*.012;bot.mesh.position.z+=pdz/pd*.012;
      bot.mesh.rotation.y=Math.atan2(pdx,pdz);
      setMotion(pd>.15);
    }
  }
  const hudText=document.querySelector("#objectiveHud");
  if(playerHealth>0 && gameMode!=="bomb")hudText.textContent=`CAN: ${playerHealth}  ·  ELEME: ${kills}  ·  AKILLI NPC: ${npcs.filter(n=>n.hp>0).length}`;
  if(playerHealth<=0){playerHealth=100;localPlayer.position.set(0,0,4);hudText.textContent="YENİDEN DOĞDUN · CAN 100";}
}
function damageNPCs(){
  const ray=new THREE.Raycaster();ray.setFromCamera(new THREE.Vector2(0,0),camera);
  const alive=npcs.filter(n=>n.hp>0).map(n=>n.mesh);
  const hits=ray.intersectObjects(alive,true);
  if(!hits.length)return false;
  let node=hits[0].object;while(node&& !node.userData.isNPC)node=node.parent;
  if(!node)return false;
  const bot=npcs.find(n=>n.mesh===node);if(!bot)return false;
  bot.hp-=weaponStats[currentWeapon].damage;
  if(bot.hp<=0){kills++;bot.mesh.visible=false;document.querySelector("#objectiveHud").textContent=`ELEME: ${kills} · KALAN NPC: ${npcs.filter(n=>n.hp>0).length}`;setTimeout(()=>{bot.hp=100;bot.mesh.visible=true;bot.mesh.position.set(-30+Math.random()*60,0,-30+Math.random()*60);bot.patrolX=bot.mesh.position.x;bot.patrolZ=bot.mesh.position.z;},5000);}
  return true;
}
// Throwable frag grenades: short fuse, visible blast ring and radial NPC damage.
function throwGrenade(){
  if(!playing||grenades<=0)return;
  grenades--;updateWeaponHud();
  const mesh=new THREE.Mesh(new THREE.SphereGeometry(.16,14,12),new THREE.MeshStandardMaterial({color:0x526447,metalness:.35,roughness:.65}));
  mesh.position.copy(camera.position).add(new THREE.Vector3(-Math.sin(yaw)*.55,.0,-Math.cos(yaw)*.55));scene.add(mesh);
  const velocity=new THREE.Vector3(-Math.sin(yaw)*Math.cos(pitch)*.22, .18+Math.sin(-pitch)*.22,-Math.cos(yaw)*Math.cos(pitch)*.22);
  activeGrenades.push({mesh,velocity,explodeAt:performance.now()+2300});
  document.querySelector("#weaponHint").textContent="EL BOMBASI ATILDI · G: BOMBA";
}
function explodeGrenade(grenade){
  const pos=grenade.mesh.position.clone();scene.remove(grenade.mesh);
  const flash=new THREE.Mesh(new THREE.SphereGeometry(1,18,14),new THREE.MeshBasicMaterial({color:0xff9b38,transparent:true,opacity:.58}));flash.position.copy(pos);scene.add(flash);
  const ring=new THREE.Mesh(new THREE.RingGeometry(.7,1,32),new THREE.MeshBasicMaterial({color:0xffd27a,side:THREE.DoubleSide,transparent:true,opacity:.9}));ring.rotation.x=-Math.PI/2;ring.position.set(pos.x,.08,pos.z);scene.add(ring);
  const light=new THREE.PointLight(0xff8b35,8,12);light.position.copy(pos);scene.add(light);
  for(const bot of npcs){if(bot.hp<=0)continue;const d=bot.mesh.position.distanceTo(pos);if(d<7){bot.hp-=Math.round(115*(1-d/8));if(bot.hp<=0){kills++;bot.mesh.visible=false;setTimeout(()=>{bot.hp=100;bot.mesh.visible=true;bot.mesh.position.set(-30+Math.random()*60,0,-30+Math.random()*60);bot.patrolX=bot.mesh.position.x;bot.patrolZ=bot.mesh.position.z;},5000);}}}
  const playerDist=localPlayer.position.distanceTo(pos);if(playerDist<4)playerHealth=Math.max(1,playerHealth-15);
  let scale=1;const grow=setInterval(()=>{scale+=.22;flash.scale.setScalar(scale);ring.scale.setScalar(scale);flash.material.opacity*=.72;light.intensity*=.7;if(scale>2.3){clearInterval(grow);scene.remove(flash,ring,light);flash.geometry.dispose();flash.material.dispose();ring.geometry.dispose();ring.material.dispose();}},35);
}
function updateGrenades(){
  const now=performance.now();
  for(let i=activeGrenades.length-1;i>=0;i--){const g=activeGrenades[i];g.velocity.y-=.009;g.mesh.position.add(g.velocity);if(g.mesh.position.y<.16){g.mesh.position.y=.16;g.velocity.y=Math.abs(g.velocity.y)*.48;g.velocity.x*=.72;g.velocity.z*=.72;}if(now>=g.explodeAt){explodeGrenade(g);activeGrenades.splice(i,1);}}
}
function createBombProp(){
  if(bombObject)scene.remove(bombObject);
  bombObject=new THREE.Group();
  const caseMesh=new THREE.Mesh(new THREE.BoxGeometry(.42,.22,.28),new THREE.MeshStandardMaterial({color:0x202a2b,metalness:.5,roughness:.45}));bombObject.add(caseMesh);
  const light=new THREE.Mesh(new THREE.SphereGeometry(.045,10,8),new THREE.MeshBasicMaterial({color:0xff3322}));light.position.set(.13,.13,0);bombObject.add(light);
  bombObject.position.set(0,.18,3);scene.add(bombObject);bombPlanted=false;
}
function updateBombObjective(){
  if(gameMode!=="bomb")return;
  const d=Math.hypot(localPlayer.position.x-bombSite.x,localPlayer.position.z-bombSite.z);
  const bombD=bombObject?Math.hypot(localPlayer.position.x-bombObject.position.x,localPlayer.position.z-bombObject.position.z):99;
  if(bombPlanted){const left=Math.max(0,Math.ceil((bombTimer-performance.now())/1000));document.querySelector("#objectiveHud").textContent=`BOMBA KURULDU · ${left} sn · E: ÇÖZ`;if(left===0){bombPlanted=false;document.querySelector("#objectiveHud").textContent="BOMBA PATLADI · TUR BİTTİ";setTimeout(()=>{createBombProp();},3500);}}
  else if(bombObject)document.querySelector("#objectiveHud").textContent=d<3?"A BÖLGESİ · E: BOMBAYI KUR":bombD<2?"BOMBA YANINDA · E: AL":"BOMBAYI AL VE A BÖLGESİNE GÖTÜR";
}
function useObjective(){
  if(!playing||gameMode!=="bomb")return;
  const dSite=Math.hypot(localPlayer.position.x-bombSite.x,localPlayer.position.z-bombSite.z);
  const dBomb=bombObject?Math.hypot(localPlayer.position.x-bombObject.position.x,localPlayer.position.z-bombObject.position.z):99;
  if(!bombPlanted&&bombObject&&dBomb<2){scene.remove(bombObject);bombObject=null;document.querySelector("#objectiveHud").textContent="BOMBA ALINDI · A BÖLGESİNE GİT";return;}
  if(!bombPlanted&&!bombObject&&dSite<3){bombPlanted=true;bombTimer=performance.now()+45000;const planted=new THREE.Mesh(new THREE.BoxGeometry(.4,.2,.28),new THREE.MeshStandardMaterial({color:0x252b2d,emissive:0x5a1208}));planted.position.set(bombSite.x,.18,bombSite.z);scene.add(planted);bombObject=planted;document.querySelector("#objectiveHud").textContent="BOMBA KURULDU · 45 SN";return;}
  if(bombPlanted&&dSite<3){bombPlanted=false;scene.remove(bombObject);bombObject=null;document.querySelector("#objectiveHud").textContent="BOMBA ETKİSİZ HALE GETİRİLDİ · TUR KAZANILDI";setTimeout(()=>createBombProp(),3500);}
}

// Proximity-independent team voice chat using WebRTC audio + Socket.IO signaling.
const voice = {
  stream: null,
  peers: new Map(),
  muted: false,
  volume: 1,
  names: new Map()
};
const voicePanel = document.querySelector("#voicePanel");
const voiceStatus = document.querySelector("#voiceStatus");
const voicePeers = document.querySelector("#voicePeers");
const voiceJoinBtn = document.querySelector("#voiceJoin");
const voiceMuteBtn = document.querySelector("#voiceMute");
const voiceLeaveBtn = document.querySelector("#voiceLeave");

function voiceStatusText(text){ voiceStatus.textContent = text; }
function renderVoicePeers(){
  const ids=[...voice.peers.keys()];
  voicePeers.replaceChildren();
  if(!ids.length){voicePeers.textContent=voice.stream?"Bağlantı kuruluyor; diğer oyuncular bekleniyor.":"Henüz sesli sohbette kimse yok.";return;}
  ids.forEach(id=>{
    const row=document.createElement("div");row.className="voice-peer";
    row.textContent=voice.names.get(id)||`Oyuncu ${id.slice(0,5)}`;
    voicePeers.appendChild(row);
  });
}
function makeVoicePeer(id, initiator){
  if(voice.peers.has(id)) return voice.peers.get(id);
  const pc=new RTCPeerConnection({
    iceServers:[
      {urls:"stun:stun.l.google.com:19302"},
      {urls:"stun:stun1.l.google.com:19302"}
    ]
  });
  voice.peers.set(id,pc);
  voice.stream.getTracks().forEach(track=>pc.addTrack(track,voice.stream));
  pc.onicecandidate=e=>{if(e.candidate)socket.emit("voice:ice",{to:id,candidate:e.candidate});};
  pc.ontrack=e=>{
    let audio=document.querySelector(`#voice-audio-${CSS.escape(id)}`);
    if(!audio){
      audio=document.createElement("audio");audio.id=`voice-audio-${id}`;audio.autoplay=true;audio.playsInline=true;
      document.querySelector("#voiceAudio").appendChild(audio);
    }
    audio.srcObject=e.streams[0];audio.volume=voice.volume;
    audio.play().catch(()=>voiceStatusText("Sesi duymak için sayfaya dokun."));
  };
  pc.onconnectionstatechange=()=>{
    if(["failed","closed","disconnected"].includes(pc.connectionState)){
      if(pc.connectionState==="failed")pc.restartIce();
    }
  };
  if(initiator){
    pc.createOffer().then(offer=>pc.setLocalDescription(offer))
      .then(()=>socket.emit("voice:offer",{to:id,description:pc.localDescription}))
      .catch(err=>console.warn("Voice offer:",err));
  }
  renderVoicePeers();
  return pc;
}
async function joinVoice(){
  if(voice.stream)return;
  if(!navigator.mediaDevices?.getUserMedia){
    voiceStatusText("Mikrofon için HTTPS veya localhost gerekli.");return;
  }
  voiceJoinBtn.disabled=true;
  voiceStatusText("Mikrofon izni bekleniyor…");
  try{
    voice.stream=await navigator.mediaDevices.getUserMedia({
      audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false
    });
    voice.muted=false;
    voiceMuteBtn.disabled=false;voiceLeaveBtn.disabled=false;
    voiceMuteBtn.textContent="🔇 Mikrofonu Kapat";
    voiceStatusText("Sesli sohbet açık · Mikrofon etkin");
    socket.emit("voice:join");
    renderVoicePeers();
  }catch(err){
    voiceJoinBtn.disabled=false;
    const messages={
      NotAllowedError:"Mikrofon izni verilmedi. Tarayıcı izinlerini kontrol et.",
      NotFoundError:"Mikrofon bulunamadı.",
      NotReadableError:"Mikrofon başka bir uygulama tarafından kullanılıyor."
    };
    voiceStatusText(messages[err.name]||`Mikrofon açılamadı: ${err.message}`);
  }
}
function leaveVoice(){
  if(!voice.stream)return;
  socket.emit("voice:leave");
  for(const [id,pc] of voice.peers){pc.close();document.querySelector(`#voice-audio-${CSS.escape(id)}`)?.remove();}
  voice.peers.clear();
  voice.stream.getTracks().forEach(t=>t.stop());voice.stream=null;voice.muted=false;
  voiceJoinBtn.disabled=false;voiceMuteBtn.disabled=true;voiceLeaveBtn.disabled=true;
  voiceMuteBtn.textContent="🔇 Mikrofonu Kapat";
  voiceStatusText("Mikrofon kapalı");
  renderVoicePeers();
}
voiceJoinBtn.addEventListener("click",joinVoice);
voiceMuteBtn.addEventListener("click",()=>{
  if(!voice.stream)return;
  voice.muted=!voice.muted;
  voice.stream.getAudioTracks().forEach(t=>t.enabled=!voice.muted);
  voiceMuteBtn.textContent=voice.muted?"🎤 Mikrofonu Aç":"🔇 Mikrofonu Kapat";
  voiceStatusText(voice.muted?"Mikrofon sessizde":"Sesli sohbet açık · Mikrofon etkin");
});
document.addEventListener("keydown",e=>{if(e.key.toLowerCase()==="v"&&!e.repeat&&voice.stream)voiceMuteBtn.click();});
voiceLeaveBtn.addEventListener("click",leaveVoice);
document.querySelector("#voiceVolume").addEventListener("input",e=>{
  voice.volume=Number(e.target.value);
  document.querySelectorAll("#voiceAudio audio").forEach(a=>a.volume=voice.volume);
});
socket.on("voice:peers",()=>{ /* Existing players initiate offers to this new listener. */ });
socket.on("voice:peer-joined",id=>{
  if(voice.stream)makeVoicePeer(id,true);
});
socket.on("voice:offer",async({from,description})=>{
  if(!voice.stream)return;
  const pc=makeVoicePeer(from,false);
  try{
    await pc.setRemoteDescription(description);
    const answer=await pc.createAnswer();
    await pc.setLocalDescription(answer);
    socket.emit("voice:answer",{to:from,description:pc.localDescription});
  }catch(err){console.warn("Voice answer:",err);}
});
socket.on("voice:answer",async({from,description})=>{
  const pc=voice.peers.get(from);
  if(pc && pc.signalingState==="have-local-offer"){
    try{await pc.setRemoteDescription(description);}catch(err){console.warn("Voice remote answer:",err);}
  }
});
socket.on("voice:ice",async({from,candidate})=>{
  const pc=voice.peers.get(from);
  if(pc && candidate){try{await pc.addIceCandidate(candidate);}catch(err){console.warn("Voice ICE:",err);}}
});
socket.on("voice:peer-left",id=>{
  voice.peers.get(id)?.close();voice.peers.delete(id);
  document.querySelector(`#voice-audio-${CSS.escape(id)}`)?.remove();
  renderVoicePeers();
});
socket.on("disconnect",()=>{
  if(voice.stream)leaveVoice();
});
