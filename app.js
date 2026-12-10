const KEY="lumilibrary_data_v2";
const API_URL="api/api.php";
const defaultData={
  books:[],
  categories:[
    {name:"Algoritma & Pemrograman",codePrefix:"AP"},
    {name:"Fiksi",codePrefix:"FKS"},
    {name:"Non-Fiksi",codePrefix:"NFK"},
    {name:"Sejarah",codePrefix:"SJR"},
    {name:"Bahasa Indonesia",codePrefix:"BIN"},
    {name:"Agama",codePrefix:"AGM"}
  ],
  bookTypes:["Buku Teks","Buku Referensi","Monograf","Fiksi","Komik","Skripsi / Tugas Akhir","Artikel / Jurnal","E-Book"],
  members:[],
  loans:[],
  notifications:[],
  activities:[],
  settings:{
    libraryName:"LumiLibrary",
    address:"Perpustakaan Teknik Informatika",
    phone:"08xx-xxxx-xxxx",
    dark:false,
    loanDaysMahasiswa:3,
    loanDaysDosen:7,
    loanDaysUmum:0,
    maxBooksMahasiswa:3,
    maxBooksDosen:5,
    finePerDay:2000
  }
};
let data=structuredClone(defaultData), currentPage="dashboard", serverMode=false, currentUser=null;
function isStaff(){return ["admin","librarian"].includes(currentUser?.role)}
const bookFilter={q:"",cat:"",bookType:"",status:"",sort:"id",dir:1,page:1};

function catName(c){return typeof c==="string"?c:(c?.name||"")}
function catPrefix(name){
  const found=(data.categories||[]).find(c=>catName(c)===name);
  if(found&&typeof found==="object"&&found.codePrefix)return found.codePrefix;
  const words=String(name||"BK").toUpperCase().replace(/[^A-Z0-9\s]/g,"").trim().split(/\s+/).filter(Boolean);
  if(words.length>=2)return words.map(w=>w[0]).join("").slice(0,4);
  return (words[0]||"BK").slice(0,3)||"BK";
}
function suggestBookCode(categoryName){
  const prefix=catPrefix(categoryName);
  const re=new RegExp("^"+prefix.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")+"(\\d+)$","i");
  let max=0;
  for(const b of (data.books||[])){
    const m=String(b.code||"").match(re);
    if(m)max=Math.max(max,Number(m[1])||0);
  }
  return prefix+String(max+1).padStart(3,"0");
}
function memberTypeLabel(t){return t==="dosen"?"Dosen":t==="umum"?"Masyarakat Umum":"Mahasiswa"}
function finePerDay(){return Number(data.settings?.finePerDay??2000)}
function loanDaysFor(memberType){
  const s=data.settings||{};
  if(memberType==="dosen")return Number(s.loanDaysDosen??7);
  if(memberType==="umum")return Number(s.loanDaysUmum??0);
  return Number(s.loanDaysMahasiswa??3);
}
function barcodeSvg(text){
  const str=String(text||"000000").toUpperCase();
  let x=4, bars="";
  const addBar=(w,draw)=>{if(draw)bars+=`<rect x="${x}" y="0" width="${w}" height="28" fill="#302934"/>`;x+=w;};
  addBar(2,true);addBar(2,false);addBar(1,true);addBar(2,false);
  for(let i=0;i<str.length;i++){
    const code=str.charCodeAt(i);
    for(let b=0;b<5;b++){
      const bit=(code>>b)&1;
      addBar(bit?2.4:1.2,true);
      addBar(((code>>(b+1))&1)?1.8:1,false);
    }
  }
  addBar(2,true);addBar(2,false);addBar(2,true);
  return `<svg viewBox="0 0 ${Math.max(60,Math.ceil(x+4))} 28" preserveAspectRatio="none" aria-hidden="true">${bars}</svg>`;
}

async function api(action,payload={}){
  let res;
  try{
    res=await fetch(API_URL,{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({action,...payload})});
  }catch(e){
    throw new Error("Server belum terhubung. Jalankan Apache + MySQL dan buka web melalui http://localhost/LumiLibrary/");
  }
  const json=await res.json().catch(()=>({success:false,message:"Respons server tidak valid."}));
  if(!res.ok||!json.success){
    const err=new Error(json.message||"Permintaan gagal.");
    err.data=json.data;
    throw err;
  }
  return json;
}
async function getMe(){
  try{const res=await fetch(API_URL+"?action=me",{credentials:"same-origin",cache:"no-store"});const j=await res.json();return j.success?j.data:null}catch(e){return null}
}
const EYE_ICON='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
function togglePw(btn){
  const input=btn.parentElement.querySelector("input");
  const show=input.type==="password";
  input.type=show?"text":"password";
  btn.classList.toggle("on",show);
  btn.setAttribute("aria-label",show?"Sembunyikan password":"Tampilkan password");
}
function syncAuthHeight(){
  const s=document.getElementById("authSlider");
  if(!s)return;
  if(window.innerWidth<=880){s.style.height="";return;}
  const panels=[...s.querySelectorAll(".auth-panel")];
  if(!panels.length)return;
  const h=Math.max(580,...panels.map(p=>p.offsetHeight));
  s.style.height=h+"px";
}
function setAuthMode(mode){
  const s=document.getElementById("authSlider");
  if(!s)return;
  s.classList.toggle("is-register",mode==="register");
  syncAuthHeight();
}
function showAuth(mode="login",error=""){
  const screen=document.getElementById("authScreen");const root=document.getElementById("authContent");
  screen.style.display="grid";
  const register=mode==="register";
  const errNote=error?`<div class="auth-note error">⚠️ ${esc(error)}</div>`:"";
  root.innerHTML=`
  <div class="auth-slider ${register?"is-register":""}" id="authSlider">
    <div class="auth-panes">
      <section class="auth-pane pane-login">
        <div class="auth-panel">
          <div class="auth-welcome"><div class="eyebrow">${esc(data.settings.libraryName||"LumiLibrary")} • Perpustakaan</div><span class="auth-role">AKSES PERPUSTAKAAN</span></div>
          <h1>Selamat datang kembali</h1>
          <p>Masuk untuk mengakses layanan dan katalog perpustakaan.</p>
          <div class="auth-error-slot">${!register?errNote:""}</div>
          <form class="auth-form" id="loginForm" novalidate>
            <div class="form-group"><label>USERNAME ATAU EMAIL</label><input name="identity" placeholder="Masukkan username / email" required autocomplete="username"></div>
            <div class="form-group"><label>PASSWORD</label><div class="auth-field"><input name="password" type="password" minlength="6" placeholder="Minimal 6 karakter" required autocomplete="current-password"><button class="auth-eye" type="button" onclick="togglePw(this)" aria-label="Tampilkan password">${EYE_ICON}</button></div></div>
            <div class="auth-links"><span></span><button type="button" onclick="openForgotModal()">Lupa password?</button></div>
            <button class="auth-submit" type="submit">Masuk ke Perpustakaan</button>
          </form>
          <p class="auth-switch">Belum punya akun? <button type="button" data-auth="register">Daftar sebagai anggota</button></p>
        </div>
      </section>
      <section class="auth-pane pane-register">
        <div class="auth-panel">
          <div class="auth-welcome"><div class="eyebrow">${esc(data.settings.libraryName||"LumiLibrary")} • Pendaftaran</div><span class="auth-role">FORMULIR ANGGOTA</span></div>
          <h1>Daftar anggota</h1>
          <p>Buat akun &amp; verifikasi email untuk mengakses katalog dan layanan perpustakaan.</p>
          <div class="auth-error-slot">${register?errNote:""}</div>
          <form class="auth-form" id="registerForm" novalidate>
            <div class="auth-row"><div class="form-group"><label>NAMA LENGKAP</label><input name="name" placeholder="Nama lengkap" required></div><div class="form-group"><label>TIPE ANGGOTA</label><select name="memberType"><option value="mahasiswa">Mahasiswa</option><option value="dosen">Dosen</option><option value="umum">Umum</option></select></div></div>
            <div class="auth-row"><div class="form-group"><label>NIM / USERNAME</label><input name="username" placeholder="Contoh: 23110001" required></div><div class="form-group"><label>EMAIL AKTIF</label><input name="email" type="email" placeholder="nama@email.com" required></div></div>
            <div class="auth-row"><div class="form-group"><label>PRODI / INSTANSI</label><input name="className" value="Teknik Informatika" required></div><div class="form-group"><label>TELEPON</label><input name="phone" placeholder="08xxxxxxxxxx"></div></div>
            <div class="form-group"><label>PASSWORD</label><div class="auth-field"><input name="password" type="password" minlength="6" placeholder="Minimal 6 karakter" required autocomplete="new-password"><button class="auth-eye" type="button" onclick="togglePw(this)" aria-label="Tampilkan password">${EYE_ICON}</button></div></div>
            <button class="auth-submit" type="submit">Daftar &amp; Verifikasi Email</button>
          </form>
          <p class="auth-switch">Sudah punya akun? <button type="button" data-auth="login">Masuk sekarang</button></p>
        </div>
      </section>
    </div>
    <aside class="auth-aside">
      <div class="auth-aside-track">
        <div class="auth-aside-panel aside-register">
          <span class="aside-badge">SUDAH PUNYA AKUN?</span>
          <h2>Masuk dan jelajahi <em>perpustakaan.</em></h2>
          <p>Katalog buku, notifikasi jatuh tempo, dan kartu anggota digital terhubung dalam satu akun.</p>
          <button class="aside-btn" type="button" data-auth="login">Masuk sekarang <span>→</span></button>
        </div>
        <div class="auth-aside-panel aside-login">
          <span class="aside-badge">PERPUSTAKAAN DIGITAL</span>
          <h2>Belajar lebih teratur, <em>pinjam lebih mudah.</em></h2>
          <p>Satu akun anggota (Mahasiswa, Dosen, atau Umum) untuk mencari buku, kartu digital berbarcode, dan pantau peminjaman.</p>
          <div class="aside-features"><div><b>01</b>Katalog &amp; jenis buku</div><div><b>02</b>Kartu berbarcode</div><div><b>03</b>Verifikasi email</div><div><b>04</b>Notifikasi &amp; denda</div></div>
          <button class="aside-btn" type="button" data-auth="register">Daftar sebagai anggota <span>→</span></button>
        </div>
      </div>
    </aside>
  </div>`;
  root.querySelectorAll("[data-auth]").forEach(b=>{b.onclick=()=>setAuthMode(b.dataset.auth)});
  document.getElementById("loginForm").onsubmit=e=>handleAuthSubmit(e,"login");
  document.getElementById("registerForm").onsubmit=e=>handleAuthSubmit(e,"register");
  requestAnimationFrame(syncAuthHeight);
  if(document.fonts&&document.fonts.ready)document.fonts.ready.then(syncAuthHeight);
}
async function handleAuthSubmit(e,kind){
  e.preventDefault();
  const f=e.currentTarget;
  if(!f.reportValidity())return;
  const payload=Object.fromEntries(new FormData(f));
  const submit=f.querySelector("button[type=submit]");
  const label=submit.textContent;
  submit.disabled=true;submit.textContent="Memproses...";
  try{
    const j=await api(kind,payload);
    if(j.data?.needsVerification){
      openVerifyModal(j.data.email,j.data.devCode);
      toast(j.message,"info");
      return;
    }
    currentUser=j.data;
    document.getElementById("authScreen").style.display="none";
    await startApp();
    toast(j.message);
  }catch(err){
    if(err.data?.needsVerification){
      openVerifyModal(err.data.email,err.data.devCode);
      toast(err.message,"info");
      return;
    }
    showAuth(kind,err.message);
  }finally{
    if(document.body.contains(submit)){submit.disabled=false;submit.textContent=label;}
  }
}
function openVerifyModal(email,devCode=null){
  const devNote=devCode?`<div class="auth-dev-code"><b>Mode Lokal (SMTP nonaktif):</b> Kode verifikasi Anda adalah <b>${esc(devCode)}</b></div>`:"";
  openModal(`<div class="modal-head"><h3>Verifikasi Email</h3><button class="close" onclick="closeModal()">×</button></div>
  <p class="confirm-text">Masukkan kode verifikasi 6 digit yang dikirim ke <b>${esc(email)}</b> untuk mengaktifkan akun Anda.</p>
  <div id="verifyDevSlot">${devNote}</div>
  <form id="verifyForm" class="form-grid" style="margin-top:12px">
    <input type="hidden" name="email" value="${esc(email)}">
    <div class="form-group full"><label>KODE VERIFIKASI</label><input name="code" maxlength="10" placeholder="Contoh: 123456" required></div>
  </form>
  <div class="modal-foot" style="justify-content:space-between">
    <button class="btn secondary" type="button" onclick="resendCode('${esc(email)}')">Kirim ulang kode</button>
    <div style="display:flex;gap:8px"><button class="btn secondary" onclick="closeModal()">Batal</button><button class="btn primary" onclick="submitVerify()">Verifikasi &amp; Masuk</button></div>
  </div>`);
}
async function resendCode(email){
  try{
    const j=await api("resendVerification",{email});
    const slot=document.getElementById("verifyDevSlot");
    if(slot&&j.data?.devCode){
      slot.innerHTML=`<div class="auth-dev-code"><b>Mode Lokal (SMTP nonaktif):</b> Kode verifikasi baru Anda adalah <b>${esc(j.data.devCode)}</b></div>`;
    }
    toast(j.message);
  }catch(e){toast(e.message,"error")}
}
async function submitVerify(){
  const f=document.getElementById("verifyForm");
  if(!f.reportValidity())return;
  const x=Object.fromEntries(new FormData(f));
  try{
    const j=await api("verifyEmail",x);
    currentUser=j.data;
    closeModal();
    document.getElementById("authScreen").style.display="none";
    await startApp();
    toast(j.message);
  }catch(e){toast(e.message,"error")}
}
function openForgotModal(){
  openModal(`<div class="modal-head"><h3>Lupa Password</h3><button class="close" onclick="closeModal()">×</button></div>
  <p class="confirm-text">Masukkan email akun anggota/pustakawan Anda untuk menerima kode verifikasi reset password.</p>
  <form id="forgotForm" class="form-grid">
    <div class="form-group full"><label>EMAIL TERDAFTAR</label><input name="email" type="email" required placeholder="nama@email.com"></div>
  </form>
  <div class="modal-foot"><button class="btn secondary" onclick="closeModal()">Batal</button><button class="btn primary" onclick="submitForgot()">Kirim Kode Verifikasi</button></div>`);
}
async function submitForgot(){
  const f=document.getElementById("forgotForm");
  if(!f.reportValidity())return;
  const x=Object.fromEntries(new FormData(f));
  try{
    const j=await api("forgotPassword",{email:x.email});
    const devNote=j.data?.devCode?`<div class="auth-dev-code"><b>Mode Lokal (SMTP nonaktif):</b> Kode reset password Anda adalah <b>${esc(j.data.devCode)}</b></div>`:"";
    openModal(`<div class="modal-head"><h3>Reset Password</h3><button class="close" onclick="closeModal()">×</button></div>
    <p class="confirm-text">Masukkan kode verifikasi yang dikirim ke <b>${esc(x.email)}</b> beserta password baru Anda.</p>
    ${devNote}
    <form id="resetForm" class="form-grid" style="margin-top:12px">
      <input type="hidden" name="email" value="${esc(x.email)}">
      <div class="form-group full"><label>KODE VERIFIKASI EMAIL</label><input name="code" required placeholder="6 digit kode"></div>
      <div class="form-group full"><label>PASSWORD BARU</label><input name="newPassword" type="password" minlength="6" required placeholder="Minimal 6 karakter"></div>
    </form>
    <div class="modal-foot"><button class="btn secondary" onclick="closeModal()">Batal</button><button class="btn primary" onclick="submitReset()">Simpan Password Baru</button></div>`);
    toast(j.message);
  }catch(e){toast(e.message,"error")}
}
async function submitReset(){
  const f=document.getElementById("resetForm");
  if(!f.reportValidity())return;
  const x=Object.fromEntries(new FormData(f));
  try{
    const j=await api("resetPassword",x);
    closeModal();
    toast(j.message);
  }catch(e){toast(e.message,"error")}
}

async function logout(){try{await api("logout")}catch(e){} currentUser=null;const brand=data.settings;data=structuredClone(defaultData);data.settings={...data.settings,...brand};document.getElementById("app").innerHTML="";document.getElementById("authScreen").style.display="grid";showAuth("login");}
async function startApp(){
  document.getElementById("authScreen").style.display="none";
  const admin=isStaff();
  const memberLabel=document.getElementById("memberNavLabel");
  if(memberLabel)memberLabel.textContent=admin?"Anggota":"Akun Saya";
  document.querySelectorAll(".nav-item").forEach(b=>{
    const p=b.dataset.page;
    b.style.display=(!admin&&["returns","reports","settings","categories","staff"].includes(p)||["settings","staff"].includes(p)&&currentUser.role!=="admin"||p==="card"&&admin)?"none":"flex";
  });
  const nm=document.getElementById("notifMenu");
  if(nm)nm.style.display="";
  updateAccountLabels();
  applyAvatars();
  currentPage="dashboard";document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.page==="dashboard"));await initData();
  data.settings.dark=localStorage.getItem("ll_theme")==="dark";document.body.classList.toggle("dark",!!data.settings?.dark);
  updateThemeIcon();
  applyBrand();
}
function updateAccountLabels(){
  const name=currentUser?.name||"Pengguna";
  const role=currentUser?.role==="librarian"?"Pustakawan":isStaff()?"Administrator":"Anggota";
  const setText=(id,v)=>{const el=document.getElementById(id);if(el)el.textContent=v;};
  setText("accountName",name);
  setText("accountRole",role);
  const rs=document.querySelector(".profile-mini strong");
  const rt=document.querySelector(".profile-mini small");
  const shortName=name.length>20?name.split(" ")[0]:name;
  if(rs)rs.textContent=shortName;
  if(rt)rt.textContent=role;
}
function applyAvatars(){
  const av=currentUser?.avatar||"";
  const initial=(currentUser?.name||"P").charAt(0).toUpperCase();
  const set=el=>{if(!el)return;el.innerHTML=av?'<img src="'+esc(av)+'" alt="Foto profil">':esc(initial)};
  set(document.getElementById("userAvatar"));
  set(document.getElementById("accountAvatar"));
  set(document.querySelector(".profile-mini .avatar"));
  set(document.querySelector(".profile-avatar-xl"));
  set(document.querySelector(".profile-edit-avatar .avatar"));
}
async function removeAvatar(){
  try{
    const j=await api("setAvatar",{avatar:""});
    currentUser.avatar=null;
    applyAvatars();
    if(currentPage==="card")render();
    openProfileModal();
    toast(j.message);
  }catch(e){toast(e.message,"error")}
}
function applyBrand(){
  const name=(data.settings&&data.settings.libraryName)||"LumiLibrary";
  ["sideBrandName","mobileBrandName","authBrandName"].forEach(id=>{const el=document.getElementById(id);if(el)el.textContent=name});
  document.title=name+" — Sistem Informasi Perpustakaan";
  document.querySelectorAll(".brand-mark img").forEach(el=>el.src=data.settings.logo||"assets/logo.svg");
}
function pickAvatar(){const i=document.getElementById("avatarInput");if(i)i.click()}
function resizeImage(file,max){
  return new Promise((resolve,reject)=>{
    const img=new Image();
    const url=URL.createObjectURL(file);
    img.onload=()=>{
      const s=Math.min(max/img.width,max/img.height,1);
      const c=document.createElement("canvas");
      c.width=Math.max(1,Math.round(img.width*s));
      c.height=Math.max(1,Math.round(img.height*s));
      c.getContext("2d").drawImage(img,0,0,c.width,c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/jpeg",0.86));
    };
    img.onerror=()=>{URL.revokeObjectURL(url);reject(new Error("Gambar tidak bisa dibaca."))};
    img.src=url;
  });
}
async function onAvatarFile(e){
  const file=(e.target.files||[])[0];
  e.target.value="";
  if(!file)return;
  if(!String(file.type).startsWith("image/"))return toast("Pilih file gambar.","error");
  try{
    const dataUrl=await resizeImage(file,180);
    const j=await api("setAvatar",{avatar:dataUrl});
    currentUser.avatar=j.data.avatar;
    applyAvatars();
    if(currentPage==="card")render();
    toast(j.message);
  }catch(err){toast(err.message,"error")}
}
function openProfileModal(){
  const member=currentUser?.role==="member";
  const me=member?data.members.find(m=>Number(m.id)===Number(currentUser.member_id)):null;
  openModal(`<div class="modal-head"><h3>Edit Profil</h3><button class="close" onclick="closeModal()">×</button></div>
  <div class="profile-edit-avatar"><span class="avatar big"></span><div class="profile-avatar-text"><strong>Foto profil</strong><p class="muted-line">JPG atau PNG, otomatis diperkecil.</p></div><div class="profile-avatar-actions"><button class="btn secondary" onclick="pickAvatar()">Ganti foto</button>${currentUser.avatar?`<button class="btn danger" onclick="removeAvatar()">Hapus</button>`:""}</div></div>
  <form id="profileForm" class="form-grid">
    <div class="form-group full"><label>NAMA LENGKAP</label><input name="name" required value="${esc(me?.name||currentUser.name)}"></div>
    ${member?`<div class="form-group"><label>PRODI / INSTANSI</label><input name="className" value="${esc(me?.className||"")}"></div><div class="form-group"><label>TELEPON</label><input name="phone" value="${esc(me?.phone||"")}"></div>`:`<div class="form-group full"><label>USERNAME</label><input value="${esc(currentUser.username)}" disabled></div>`}
  </form>
  <div class="modal-foot"><button class="btn secondary" onclick="closeModal()">Batal</button><button class="btn primary" onclick="saveProfile()">Simpan</button></div>`);
  applyAvatars();
}
async function saveProfile(){
  const f=document.getElementById("profileForm");
  if(!f.reportValidity())return;
  const x=Object.fromEntries(new FormData(f));
  try{
    const j=await api("updateProfile",{name:x.name,className:x.className||"",phone:x.phone||""});
    currentUser.name=j.data.name;
    if(currentUser.role==="member"){
      const me=data.members.find(m=>Number(m.id)===Number(currentUser.member_id));
      if(me){me.name=j.data.name;me.className=j.data.className;me.phone=j.data.phone;}
    }
    updateAccountLabels();applyAvatars();
    closeModal();render();toast(j.message);
  }catch(e){toast(e.message,"error")}
}
async function initData(){data=await loadData();render();}

async function loadData(){
  try{
    const res=await fetch(API_URL+"?action=all",{cache:"no-store",credentials:"same-origin"});
    if(!res.ok)throw new Error("API "+res.status);
    const json=await res.json();
    if(!json.success)throw new Error(json.message||"API error");
    serverMode=true;
    return json.data;
  }catch(e){
    serverMode=false;toast("Gagal memuat database. Coba masuk kembali.","error");return {...structuredClone(defaultData),books:[]}
  }
}
function updateThemeIcon(){
  const b=document.getElementById("themeToggle");
  if(!b)return;
  const dark=!!data.settings?.dark;
  b.innerHTML=dark
    ?'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.2 5.2l1.6 1.6M17.2 17.2l1.6 1.6M18.8 5.2l-1.6 1.6M6.8 17.2l-1.6 1.6"/></svg>'
    :'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a7 7 0 0 0 11 11z"/></svg>';
  b.title=dark?"Ganti ke mode terang":"Ganti ke mode gelap";
  b.setAttribute("aria-label",b.title);
}
function esc(s){return String(s??"").replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[m]))}
const COVER_FALLBACK="data:image/svg+xml;charset=utf-8,"+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 560"><rect width="420" height="560" fill="#FFF3F6"/><rect x="0" y="0" width="9" height="560" fill="#D96C8A"/><rect x="54" y="70" width="312" height="420" rx="18" fill="#FFFFFF" opacity=".7"/><text x="210" y="300" text-anchor="middle" font-family="Georgia,serif" font-size="34" fill="#B98A9E">Tanpa Cover</text></svg>');
function coverErr(img){img.onerror=null;img.src=COVER_FALLBACK}
function money(n){return new Intl.NumberFormat("id-ID").format(n)}
function byId(arr,id){return arr.find(x=>Number(x.id)===Number(id))}
function nextId(list){
  const ids=[...new Set((list||[]).map(x=>Number(x.id)||0).filter(n=>n>0))];
  const max=ids.length?Math.max(...ids):0;
  let id=max+1;
  if(id>2147483647){const used=new Set(ids);id=1;while(used.has(id))id++;}
  return id;
}
function today(offset=0){const now=new Date(Date.now()+offset*86400000);return new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Jakarta",year:"numeric",month:"2-digit",day:"2-digit"}).format(now)}
function todayLabel(){try{return new Intl.DateTimeFormat("id-ID",{timeZone:"Asia/Jakarta",weekday:"long",day:"numeric",month:"long",year:"numeric"}).format(new Date())}catch(e){return ""}}
function dateObj(s){return s?new Date(String(s).slice(0,10)+"T00:00:00"):null}
function startOfToday(){return dateObj(today())}
function daysDiff(a,b){if(!a||!b)return 0;return Math.round((b-a)/86400000)}
function overdueDays(l){
  if(l.status==="pending"||l.status==="rejected")return 0;
  const due=dateObj(l.dueDate);if(!due)return 0;
  const end=l.status==="returned"?(dateObj(l.returnDate)||due):startOfToday();
  return Math.max(0,daysDiff(due,end));
}
function loanFine(l){
  if(l.status==="pending"||l.status==="rejected")return 0;
  if(l.status==="returned"&&Number(l.fineAmount)>0)return Number(l.fineAmount);
  return overdueDays(l)*finePerDay();
}
function rupiah(n){return "Rp "+new Intl.NumberFormat("id-ID").format(n)}
function loanBelongs(l){return isStaff()||Number(l.memberId)===Number(currentUser?.member_id)}
function formatDate(s){if(!s)return "-";const d=new Date(s+"T00:00:00");return d.toLocaleDateString("id-ID",{day:"2-digit",month:"short",year:"numeric"})}
const TOAST_ICONS={
  success:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12.5 9.5 18 20 6.5"/></svg>',
  error:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5"/><path d="M12 16.5h.01"/></svg>',
  info:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 7.5h.01"/></svg>'
};
function toast(msg,type="success"){
  const t=document.getElementById("toast");
  t.className="toast "+type;
  t.innerHTML='<span class="toast-ico">'+(TOAST_ICONS[type]||TOAST_ICONS.info)+'</span><span class="toast-msg"></span>';
  t.querySelector(".toast-msg").textContent=msg;
  t.classList.add("show");
  clearTimeout(t._hide);
  t._hide=setTimeout(()=>t.classList.remove("show"),2800);
}
function updateBadges(){const unread=(data.notifications||[]).filter(n=>!Number(n.read)).length;document.getElementById("notifBadge").textContent=unread;document.getElementById("topNotifDot").style.display=unread?"block":"none";renderNotifPop()}

function go(page){if(!currentUser)return;if(!isStaff()&&["returns","reports","settings","categories","staff"].includes(page))return toast("Menu ini khusus petugas perpustakaan.","error");if(["settings","staff"].includes(page)&&currentUser.role!=="admin"||page==="card"&&isStaff())return;currentPage=page;document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.page===page));render();window.scrollTo({top:0,behavior:"smooth"});document.querySelector(".sidebar")?.classList.remove("open")}
document.querySelectorAll(".nav-item").forEach(b=>b.addEventListener("click",()=>go(b.dataset.page)));
document.querySelectorAll("[data-page]").forEach(b=>{if(!b.classList.contains("nav-item"))b.addEventListener("click",()=>go(b.dataset.page))});
document.getElementById("menuToggle").onclick=()=>document.querySelector(".sidebar").classList.toggle("open");
document.getElementById("globalSearch").addEventListener("input",e=>{
  if(e.target.value.trim()){currentPage="books";document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.page==="books"));renderBooks(e.target.value)}
});

let lastRenderedPage=null;
function render(){
  if(!currentUser)return;
  const pages={dashboard:renderDashboard,books:renderBooks,loans:renderLoans,members:isStaff()?renderMembers:renderMemberProfile,returns:renderReturns,reports:renderReports,notifications:renderNotifications,settings:renderSettings,categories:renderCategories,card:renderCard,staff:renderStaff};
  (pages[currentPage]||renderDashboard)();
  applyAvatars();
  const app=document.getElementById("app");
  if(lastRenderedPage!==currentPage){
    lastRenderedPage=currentPage;
    app.classList.remove("page-in");void app.offsetWidth;app.classList.add("page-in");
  }
  updateBadges();
}

function pageHead(kicker,title,sub,actions=""){
  return `<div class="page-head"><div><div class="eyebrow">${kicker}</div><h1>${title}</h1><p class="subtitle">${sub}</p></div><div class="actions">${actions}</div></div>`
}
function featuredBooks(){
  const promoted=data.books.filter(b=>b.isPromoted);
  if(promoted.length>=4)return promoted.slice(0,4);
  const rest=data.books.filter(b=>!b.isPromoted);
  return [...promoted,...rest].slice(0,4);
}
function renderDashboard(){
  const total=isStaff()?data.books.reduce((n,b)=>n+Number(b.stock||0),0):data.books.length, available=isStaff()?data.books.reduce((n,b)=>n+Number(b.availableStock||0),0):data.books.filter(b=>b.status==="available").length, borrowed=isStaff()?data.loans.filter(l=>l.status==="borrowed").length:0, members=data.members.length;
  const myLoans=data.loans.filter(l=>l.status==="borrowed"&&Number(l.memberId)===Number(currentUser?.member_id));
  const myOverdue=myLoans.filter(l=>overdueDays(l)>0);
  const myFine=myLoans.reduce((s,l)=>s+loanFine(l),0);
  const recent=data.activities.slice(0,5);
  const strip=featuredBooks();
  if(!isStaff()){
    const me=data.members[0]||{};
    document.getElementById("app").innerHTML=`
    ${pageHead("Halo, "+esc(currentUser.name),"Selamat datang","Perpustakaan · "+todayLabel())}
    ${myOverdue.length?`<div class="fine-note">⚠️ <div><b>Perhatian: ${myOverdue.length} buku melewati jatuh tempo!</b> Total denda berjalan <b>${rupiah(myFine)}</b> (${rupiah(finePerDay())}/hari). Segera kembalikan ke pustakawan.</div></div>`:""}
    <div class="member-welcome"><div><span class="welcome-badge">AKUN ${esc(memberTypeLabel(me.memberType||"mahasiswa").toUpperCase())} AKTIF</span><h2>Temukan buku untuk tugas dan kuliahmu.</h2><p>Telusuri koleksi, buat kartu anggota berbarcode, ajukan pinjaman atau tunjukkan kartu kepada pustakawan. Batas pinjam kategori Anda: ${loanDaysFor(me.memberType||"mahasiswa")>0?loanDaysFor(me.memberType||"mahasiswa")+" hari":"Baca di tempat"}.</p><div class="welcome-actions"><button class="btn primary" onclick="go('books')">Jelajahi Katalog →</button><button class="btn secondary" onclick="go('card')">Kartu Anggota</button></div></div><img src="assets/hero-library.svg" alt="Ilustrasi perpustakaan" class="member-hero-art"></div>
    <div class="stat-grid"><div class="stat"><span>Total judul</span><strong>${total}</strong><small>Koleksi perpustakaan</small></div><div class="stat"><span>Judul tersedia</span><strong>${available}</strong><small>Siap dipinjam</small></div><div class="stat"><span>Pinjaman aktif</span><strong>${myLoans.length}</strong><small>${myOverdue.length?myOverdue.length+" terlambat":"Tepat waktu"}</small></div><div class="stat"><span>Kartu anggota</span><strong>${me.cardCreated?"Aktif":"Belum dibuat"}</strong><small>Kartu perpustakaan digital</small></div></div>
    <div class="card"><div class="card-head"><h3>Koleksi unggulan (Promote)</h3><button class="link-btn" onclick="go('books')">Lihat semua</button></div><div class="book-strip">${strip.map(b=>`<div class="book-mini">${b.isPromoted?'<span class="promote-pill">★ Unggulan</span>':""}<img src="${esc(b.cover)}" alt="${esc(b.title)}" loading="lazy" onerror="coverErr(this)" onclick="openBookDetail(${b.id})"><div><strong>${esc(b.title)}</strong><small>${esc(b.bookType||"Buku Teks")} · ${esc(b.code)}</small></div></div>`).join("")}</div></div>`;
    return;
  }
  const recentAdmin=recent;
  const circ=2*Math.PI*46;
  const availArc=(total?available/total:0)*circ;
  const borrowArc=(total?borrowed/total:0)*circ;
  const pct=total?Math.round(available/total*100):0;
  const activeLoans=data.loans.filter(l=>l.status==="borrowed").sort((a,b)=>String(a.dueDate).localeCompare(String(b.dueDate))).slice(0,5);
  const pendingCount=data.loans.filter(l=>l.status==="pending").length;
  document.getElementById("app").innerHTML=`
    ${pageHead(currentUser.role==="librarian"?"Dashboard Pustakawan":"Dashboard Administrator",esc(data.settings.libraryName),"Pantau koleksi, anggota, dan sirkulasi · "+todayLabel(),`<button class="btn primary" onclick="openBookModal()">＋ Tambah Buku</button>`)}
    ${pendingCount?`<div class="fine-note" style="background:#fff8e6;border-color:#f0d898;color:#7c5a10">📌 <div>Terdapat <b>${pendingCount} pengajuan peminjaman</b> menunggu konfirmasi pustakawan. <button class="link-btn" onclick="go('loans')">Proses sekarang →</button></div></div>`:""}
    <div class="stat-grid"><div class="stat"><div class="stat-top"><span>Total Buku</span><div class="stat-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H19v18H6.5A2.5 2.5 0 0 1 4 18.5z"/><path d="M8 3v18"/></svg></div></div><strong>${total}</strong><small>koleksi terdaftar</small></div><div class="stat"><div class="stat-top"><span>Tersedia</span><div class="stat-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12.5 9.5 18 20 6.5"/></svg></div></div><strong>${available}</strong><small>buku siap dipinjam</small></div><div class="stat"><div class="stat-top"><span>Dipinjam</span><div class="stat-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7"/><path d="M8 7h9v9"/></svg></div></div><strong>${borrowed}</strong><small>sedang dibaca anggota</small></div><div class="stat"><div class="stat-top"><span>Anggota</span><div class="stat-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.2"/><path d="M3.5 19.5a5.5 5.5 0 0 1 11 0"/><path d="M16 5.4a3 3 0 0 1 0 5.4"/><path d="M17.6 14.6a5.5 5.5 0 0 1 2.9 4.9"/></svg></div></div><strong>${members}</strong><small>anggota terdaftar</small></div></div>
    <div class="grid-2">
      <div class="card"><div class="card-head"><h3>Status koleksi</h3><button class="link-btn" onclick="go('reports')">Laporan</button></div>
        <div class="donut-wrap">
          <div class="donut-box">
            <svg viewBox="0 0 120 120" class="donut" role="img" aria-label="Status koleksi">
              <circle cx="60" cy="60" r="46" fill="none" stroke="#f4e7ed" stroke-width="13"/>
              <circle cx="60" cy="60" r="46" fill="none" stroke="#6d9b91" stroke-width="13" stroke-dasharray="${availArc.toFixed(1)} ${(circ-availArc).toFixed(1)}" transform="rotate(-90 60 60)"/>
              <circle cx="60" cy="60" r="46" fill="none" stroke="#d96c8a" stroke-width="13" stroke-dasharray="${borrowArc.toFixed(1)} ${(circ-borrowArc).toFixed(1)}" stroke-dashoffset="${(-availArc).toFixed(1)}" transform="rotate(-90 60 60)"/>
            </svg>
            <div class="donut-center"><strong>${pct}%</strong><small>tersedia</small></div>
          </div>
          <div class="donut-legend"><div><i style="background:#6d9b91"></i><span>Tersedia</span><b>${available}</b></div><div><i style="background:#d96c8a"></i><span>Dipinjam</span><b>${borrowed}</b></div><div><i style="background:#eadfe6"></i><span>Total buku</span><b>${total}</b></div></div>
        </div>
      </div>
      <div class="card"><div class="card-head"><h3>Aktivitas terbaru</h3><button class="link-btn" onclick="go('notifications')">Semua</button></div>${recentAdmin.length?`<div class="activity">${recentAdmin.map(a=>`<div class="activity-item"><div class="activity-dot">${a.icon}</div><div><p>${esc(a.text)}</p><small>${esc(a.time)}</small></div></div>`).join("")}</div>`:`<div class="empty compact"><strong>Belum ada aktivitas</strong>Peminjaman dan pengembalian akan tercatat di sini.</div>`}</div>
    </div>
    <div class="grid-2">
      <div class="card"><div class="card-head"><h3>Koleksi unggulan (Promote)</h3><button class="link-btn" onclick="go('books')">Lihat semua</button></div><div class="book-strip">${strip.map(b=>`<div class="book-mini">${b.isPromoted?'<span class="promote-pill">★ Unggulan</span>':""}<img src="${esc(b.cover)}" alt="" loading="lazy" onerror="coverErr(this)" onclick="openBookDetail(${b.id})"><div><strong>${esc(b.title)}</strong><small>${esc(b.bookType||"Buku Teks")} · ${esc(b.code)}</small></div></div>`).join("")}</div></div>
      <div class="card"><div class="card-head"><h3>Pinjaman aktif</h3><button class="link-btn" onclick="go('loans')">Lihat</button></div>${activeLoans.length?`<div class="mini-rows">${activeLoans.map(l=>{const b=byId(data.books,l.bookId),m=byId(data.members,l.memberId);return `<div class="mini-row"><span class="mini-dot"></span><div><strong>${esc(b?.title||"Buku")}</strong><small>${esc(m?.name||"-")} · jatuh tempo ${formatDate(l.dueDate)}</small></div></div>`}).join("")}</div>`:`<div class="empty compact"><strong>Belum ada peminjaman aktif</strong>Buku yang sedang dipinjam akan muncul di sini.</div>`}</div>
    </div>`;
  document.getElementById("app").insertAdjacentHTML("beforeend",staffDashboardExtras());
}
function bookPage(step){bookFilter.page+=step;document.getElementById("bookTable").innerHTML=bookRows(filterBooks())}
function sortBooks(key){bookFilter.page=1;
  if(bookFilter.sort===key)bookFilter.dir*=-1;
  else{bookFilter.sort=key;bookFilter.dir=1;}
  renderBooks();
}
function bookRows(list){
  if(!list.length)return `<div class="empty"><strong>Buku tidak ditemukan</strong>Coba kata kunci atau kategori lain.</div>`;
  const count=list.length, pages=Math.ceil(count/10);bookFilter.page=Math.min(bookFilter.page,pages);list=list.slice((bookFilter.page-1)*10,bookFilter.page*10);
  const sortHead=(key,label)=>`<th><button class="th-sort${bookFilter.sort===key?" active":""}" onclick="sortBooks('${key}')">${label}<i>${bookFilter.sort===key?(bookFilter.dir>0?"↑":"↓"):""}</i></button></th>`;
  return `<table class="table"><thead><tr>${sortHead("title","Buku")}${sortHead("category","Kategori & Jenis")}${sortHead("year","Tahun")}${sortHead("status","Status")}<th>Aksi</th></tr></thead><tbody>
  ${list.map(b=>`<tr><td><div class="book-cell"><img class="book-thumb" src="${esc(b.cover)}" alt="" loading="lazy" onerror="coverErr(this)" onclick="openBookDetail(${b.id})"><div><strong>${esc(b.title)} ${b.isPromoted?'<span class="badge promoted">★ Unggulan</span>':""}</strong><small>${esc(b.author)} · ${esc(b.code)}${b.shelfLocation?" · "+esc(b.shelfLocation):""}</small></div></div></td><td>${esc(b.category)}<small class="row-sub">${esc(b.bookType||"Buku Teks")}</small></td><td>${b.year}</td><td><span class="badge ${b.status}">${b.status==="available"?"Tersedia":"Stok habis"}</span><small class="row-sub">${b.availableStock} / ${b.stock} eksemplar</small></td><td>${isStaff()?`<button class="btn secondary" onclick="editBook(${b.id})">Edit</button> <button class="btn danger" onclick="deleteBook(${b.id})">Hapus</button>`:`<button class="btn secondary" onclick="openBookDetail(${b.id})">Detail</button>`}</td></tr>`).join("")}</tbody></table><div class="catalog-pager"><span>${count} judul · halaman ${bookFilter.page} / ${pages}</span><button class="btn secondary" onclick="bookPage(-1)" ${bookFilter.page===1?"disabled":""}>← Sebelumnya</button><button class="btn secondary" onclick="bookPage(1)" ${bookFilter.page===pages?"disabled":""}>Berikutnya →</button></div>`;
}
function openBookDetail(id){
  const b=byId(data.books,id);
  if(!b)return;
  const isAdmin=isStaff();
  const avail=b.status==="available";
  const me=!isAdmin?(data.members[0]||null):null;
  const canBorrow=isAdmin||(me&&loanDaysFor(me.memberType||"mahasiswa")>0);
  openModal(`<div class="modal-head"><h3>Detail Buku</h3><button class="close" onclick="closeModal()">×</button></div>
  <div class="book-detail">
    <div class="book-detail-cover">
      <img src="${esc(b.cover)}" alt="" onerror="coverErr(this)">
      <div class="book-barcode-box">${barcodeSvg(b.code)}<span>${esc(b.code)}</span></div>
    </div>
    <div class="book-detail-info">
      <h4>${esc(b.title)} ${b.isPromoted?'<span class="badge promoted">★ Unggulan</span>':""}</h4>
      <p class="book-detail-author">${esc(b.author)}</p>
      <div class="detail-list">
        <div><span>Kode buku</span><strong>${esc(b.code)}</strong></div>
        <div><span>Kategori</span><strong>${esc(b.category)}</strong></div>
        <div><span>Jenis buku</span><strong>${esc(b.bookType||"Buku Teks")}</strong></div>
        <div><span>Penerbit</span><strong>${esc(b.publisher||"-")}</strong></div>
        <div><span>Tahun terbit</span><strong>${esc(b.year)}</strong></div>
        <div><span>ISBN</span><strong>${esc(b.isbn||"-")}</strong></div>
        <div><span>Jumlah halaman</span><strong>${b.pages?esc(b.pages)+" hlm":"-"}</strong></div>
        <div><span>Lokasi rak</span><strong>${esc(b.shelfLocation||"-")}</strong></div>
        <div><span>Stok tersedia / total</span><strong>${b.availableStock} / ${b.stock}</strong></div>
        <div><span>Status</span><strong><span class="badge ${b.status}">${avail?"Tersedia":"Sedang dipinjam"}</span></strong></div>
      </div>
      <p>${esc(b.description||"Belum ada deskripsi.")}</p>
      ${b.ebookUrl&&/^https?:\/\//i.test(b.ebookUrl)?`<p style="margin-top:8px"><a class="link-btn" href="${esc(b.ebookUrl)}" target="_blank" rel="noopener">Buka tautan E-Book →</a></p>`:""}
      <div class="book-detail-actions" style="margin-top:14px">
        ${isAdmin?`<button class="btn secondary" onclick="closeModal();editBook(${b.id})">Edit buku</button> <button class="btn secondary" onclick="openBookBarcodeModal(${b.id})">Cetak Barcode</button>`:""}
        ${avail?(canBorrow?`<button class="btn primary" onclick="closeModal();openLoanModal(${b.id})">${isStaff()?"Catat pinjaman":"Pinjam buku"}</button>`:"<small>Kategori anggota Umum hanya dapat membaca di perpustakaan.</small>"):"<small>Stok buku sedang habis.</small>"}
      </div>
    </div>
  </div>`);
}
function openBookBarcodeModal(id){
  const b=byId(data.books,id);
  if(!b)return;
  openModal(`<div class="modal-head"><h3>Cetak Label Barcode Buku</h3><button class="close" onclick="closeModal()">×</button></div>
  <div class="barcode-print-card" id="printBookBarcode">
    <small>${esc(data.settings?.libraryName||"LumiLibrary")}${b.shelfLocation?" · "+esc(b.shelfLocation):""}</small>
    <strong>${esc(b.title)}</strong>
    ${barcodeSvg(b.code)}
    <div class="barcode-code">${esc(b.code)}</div>
  </div>
  <p class="muted-line" style="text-align:center">Tempelkan label barcode ini pada punggung/sampul buku untuk pemindaian cepat.</p>
  <div class="modal-foot"><button class="btn secondary" onclick="closeModal()">Tutup</button><button class="btn primary" onclick="printBarcodeLabel()">Cetak / Simpan PDF</button></div>`);
}
function printBarcodeLabel(){
  document.body.classList.add("printing-barcode");
  const cleanup=()=>{document.body.classList.remove("printing-barcode");window.removeEventListener("afterprint",cleanup);};
  window.addEventListener("afterprint",cleanup);
  window.print();
  setTimeout(cleanup,1000);
}
function filterBooks(){
  const q=bookFilter.q.trim().toLowerCase();
  const list=data.books.filter(b=>((b.title+" "+b.author+" "+b.category+" "+(b.bookType||"")+" "+b.code+" "+(b.publisher||"")+" "+(b.isbn||"")).toLowerCase().includes(q))&&(!bookFilter.cat||b.category===bookFilter.cat)&&(!bookFilter.bookType||(b.bookType||"Buku Teks")===bookFilter.bookType)&&(!bookFilter.status||b.status===bookFilter.status));
  const key=bookFilter.sort||"id",dir=bookFilter.dir||1;
  const val=b=>key==="year"?(Number(b.year)||0):String(b[key]||"").toLowerCase();
  return list.sort((a,b)=>{
    if(key==="id"){
      const pa=a.isPromoted?1:0, pb=b.isPromoted?1:0;
      if(pa!==pb)return (pb-pa)*dir;
    }
    const x=val(a),y=val(b);return (x<y?-1:x>y?1:0)*dir;
  });
}
function renderBooks(query){
  if(typeof query==="string"){bookFilter.q=query;bookFilter.page=1;}
  const cats=(data.categories||[]).map(catName);
  const types=data.bookTypes||defaultData.bookTypes;
  document.getElementById("app").innerHTML=`
  ${pageHead("Koleksi","Katalog Buku","Cari dan telusuri koleksi buku berdasarkan kategori, jenis buku, dan ketersediaan.",isStaff()?`<button class="btn primary" onclick="openBookModal()">＋ Tambah Buku</button>`:"") }
  <div class="toolbar"><input class="field search" id="bookSearch" placeholder="Cari judul, kode, ISBN, penulis..." value="${esc(bookFilter.q)}"><select class="field" id="bookCategory"><option value="">Semua kategori</option>${cats.map(c=>`<option value="${esc(c)}" ${bookFilter.cat===c?"selected":""}>${esc(c)}</option>`).join("")}</select><select class="field" id="bookTypeFilter"><option value="">Semua jenis buku</option>${types.map(t=>`<option value="${esc(t)}" ${bookFilter.bookType===t?"selected":""}>${esc(t)}</option>`).join("")}</select><select class="field" id="bookStatus"><option value="">Semua status</option><option value="available" ${bookFilter.status==="available"?"selected":""}>Tersedia</option><option value="borrowed" ${bookFilter.status==="borrowed"?"selected":""}>Dipinjam</option></select></div>
  <div class="table-wrap" id="bookTable">${bookRows(filterBooks())}</div>`;
  const refresh=()=>{bookFilter.page=1;bookFilter.q=document.getElementById("bookSearch").value;bookFilter.cat=document.getElementById("bookCategory").value;bookFilter.bookType=document.getElementById("bookTypeFilter").value;bookFilter.status=document.getElementById("bookStatus").value;document.getElementById("bookTable").innerHTML=bookRows(filterBooks())};
  document.getElementById("bookSearch").oninput=refresh;document.getElementById("bookCategory").onchange=refresh;document.getElementById("bookTypeFilter").onchange=refresh;document.getElementById("bookStatus").onchange=refresh;
}
function renderLoans(){
  const showMember=isStaff();
  const mine=data.loans.filter(loanBelongs);
  const pending=mine.filter(l=>l.status==="pending").sort((a,b)=>b.id-a.id);
  const rows=mine.filter(l=>l.status==="borrowed").sort((a,b)=>String(a.dueDate).localeCompare(String(b.dueDate)));
  const history=mine.filter(l=>l.status==="returned"||l.status==="rejected").sort((a,b)=>String(b.returnDate||b.borrowDate||"").localeCompare(String(a.returnDate||a.borrowDate||"")));
  const activeFine=rows.reduce((s,l)=>s+loanFine(l),0);
  const lateCount=rows.filter(l=>overdueDays(l)>0).length;
  const me=!showMember?(data.members[0]||null):null;
  const myDays=me?loanDaysFor(me.memberType||"mahasiswa"):3;
  document.getElementById("app").innerHTML=`
  ${pageHead("Sirkulasi","Peminjaman",showMember?"Kelola peminjaman, scan kode anggota/buku, dan konfirmasi pengajuan.":"Ajukan peminjaman (batas otomatis "+ (myDays>0?myDays+" hari":"baca di tempat") +") dan pantau status pengembalian.",`<button class="btn primary" onclick="openLoanModal()">＋ Pinjam Buku</button>`)}
  ${showMember?`<form class="scan-bar" onsubmit="quickBorrowScan(event)">
    <div class="form-group"><label>SCAN / KODE ANGGOTA (NIM atau LL-00001)</label><input id="scanBorrowMember" placeholder="Scan atau ketik NIM / LL-xxxxx" required></div>
    <div class="form-group"><label>SCAN / KODE BUKU (misal AP001)</label><input id="scanBorrowBook" placeholder="Scan atau ketik kode buku" required></div>
    <button class="btn primary" type="submit">Catat Pinjam Cepat</button>
  </form>`:""}
  ${lateCount?`<div class="fine-note">⚠️ <div><b>${lateCount} buku terlambat.</b> Total denda berjalan <b>${rupiah(activeFine)}</b> (${rupiah(finePerDay())}/hari per buku).</div></div>`:""}
  ${pending.length?`<div class="subtable-title"><span>Menunggu konfirmasi pustakawan</span><span>${pending.length} pengajuan</span></div><div class="table-wrap" style="margin-bottom:18px"><table class="table"><thead><tr><th>Buku</th>${showMember?"<th>Anggota</th>":""}<th>Tanggal Ajuan</th><th>Estimasi Batas</th><th>Status</th><th>Aksi</th></tr></thead><tbody>${pending.map(l=>{const b=byId(data.books,l.bookId),m=byId(data.members,l.memberId);return `<tr><td><div class="book-cell"><img class="book-thumb" src="${b?.cover||"assets/cover-1.svg"}" alt="" loading="lazy" onerror="coverErr(this)"><div><strong>${esc(b?.title||"Buku")}</strong><small>${esc(b?.code||"")}</small></div></div></td>${showMember?"<td>"+esc(m?.name||"-")+"</td>":""}<td>${formatDate(l.borrowDate)}</td><td>${formatDate(l.dueDate)}</td><td><span class="badge pending">Menunggu konfirmasi</span></td><td>${showMember?`<button class="btn primary" onclick="approveLoan(${l.id})">✓ Setujui</button> <button class="btn danger" onclick="rejectLoan(${l.id})">Tolak</button>`:`<span class="row-sub">Tunjukkan kartu ke pustakawan</span>`}</td></tr>`}).join("")}</tbody></table></div>`:""}
  <div class="table-wrap">${rows.length?`<table class="table"><thead><tr><th>Buku</th>${showMember?"<th>Anggota</th>":""}<th>Pinjam</th><th>Jatuh Tempo</th><th>Status</th><th>Aksi</th></tr></thead><tbody>${rows.map(l=>{const b=byId(data.books,l.bookId),m=byId(data.members,l.memberId),late=overdueDays(l);return `<tr><td><div class="book-cell"><img class="book-thumb" src="${b?.cover||"assets/cover-1.svg"}" alt="" loading="lazy" onerror="coverErr(this)"><div><strong>${esc(b?.title||"Buku")}</strong><small>${esc(b?.author||"")} · ${esc(b?.code||"")}</small></div></div></td>${showMember?"<td>"+esc(m?.name||"-")+"</td>":""}<td>${formatDate(l.borrowDate)}</td><td>${formatDate(l.dueDate)}</td><td>${late?`<span class="badge late">Terlambat ${late} hari</span><span class="row-sub">Denda ${rupiah(loanFine(l))}</span>`:`<span class="badge borrowed">Sedang dipinjam</span>`}</td><td>${showMember?`<button class="btn secondary" onclick="returnBook(${l.id})">↩ Kembalikan</button>`:'<span class="row-sub">Konfirmasi pengembalian oleh pustakawan</span>'}</td></tr>`}).join("")}</tbody></table>`:`<div class="empty"><strong>Belum ada peminjaman aktif</strong>${isStaff()?"Belum ada buku yang sedang dipinjam.":"Kamu belum memiliki pinjaman aktif."}</div>`}</div>
  ${history.length?`<div class="subtable-title"><span>Riwayat transaksi selesai</span><span>${history.length} transaksi</span></div><div class="table-wrap"><table class="table"><thead><tr><th>Buku</th>${showMember?"<th>Anggota</th>":""}<th>Tanggal</th><th>Status / Keterlambatan</th><th>Denda</th></tr></thead><tbody>${history.map(l=>{const b=byId(data.books,l.bookId),m=byId(data.members,l.memberId),late=overdueDays(l),fine=loanFine(l);return `<tr><td><div class="book-cell"><img class="book-thumb" src="${b?.cover||"assets/cover-1.svg"}" alt="" loading="lazy" onerror="coverErr(this)"><div><strong>${esc(b?.title||"Buku")}</strong><small>${esc(b?.author||"")}</small></div></div></td>${showMember?"<td>"+esc(m?.name||"-")+"</td>":""}<td>${l.status==="rejected"?formatDate(l.borrowDate):formatDate(l.returnDate)}</td><td>${l.status==="rejected"?'<span class="badge rejected">Ditolak</span>':(late?late+" hari terlambat":"Tepat waktu")}</td><td>${l.status==="returned"&&fine?rupiah(fine)+" · "+(Number(l.finePaid)?"Lunas":(showMember?`<button class="btn secondary" onclick="payFine(${l.id})">Tandai lunas</button>`:"Belum lunas")):"-"}</td></tr>`}).join("")}</tbody></table></div>`:""}`;
}
async function quickBorrowScan(e){
  e.preventDefault();
  const memberCode=document.getElementById("scanBorrowMember")?.value.trim();
  const bookCode=document.getElementById("scanBorrowBook")?.value.trim();
  if(!memberCode||!bookCode)return;
  try{
    const j=await api("borrow",{memberCode,bookCode});
    data=j.data;render();toast(j.message);
  }catch(err){toast(err.message,"error")}
}
async function approveLoan(loanId){
  try{const j=await api("approveLoan",{loanId});data=j.data;render();toast(j.message)}catch(e){toast(e.message,"error")}
}
async function rejectLoan(loanId){
  try{const j=await api("rejectLoan",{loanId});data=j.data;render();toast(j.message)}catch(e){toast(e.message,"error")}
}
function renderReturns(){
  const showMember=isStaff();
  if(!showMember)return go("dashboard");
  const rows=data.loans.filter(l=>l.status==="borrowed");
  const totalFine=rows.reduce((s,l)=>s+loanFine(l),0);
  document.getElementById("app").innerHTML=`
  ${pageHead("Sirkulasi","Pengembalian","Konfirmasi pengembalian buku anggota oleh pustakawan.","")}
  <form class="scan-bar" onsubmit="quickReturnScan(event)">
    <div class="form-group"><label>SCAN / KODE BUKU (misal AP001)</label><input id="scanReturnBook" placeholder="Scan atau ketik kode buku" required></div>
    <div class="form-group"><label>KODE ANGGOTA (opsional jika stok > 1)</label><input id="scanReturnMember" placeholder="NIM atau LL-00001"></div>
    <button class="btn primary" type="submit">Konfirmasi Kembali</button>
  </form>
  ${totalFine?`<div class="fine-note">⚠️ <div>Total denda berjalan saat ini: <b>${rupiah(totalFine)}</b>. Tarif denda <b>${rupiah(finePerDay())}</b> per hari keterlambatan.</div></div>`:""}
  <div class="table-wrap">${rows.length?`<table class="table"><thead><tr><th>Buku</th><th>Anggota</th><th>Jatuh Tempo</th><th>Kondisi</th><th>Aksi</th></tr></thead><tbody>${rows.map(l=>{const b=byId(data.books,l.bookId),m=byId(data.members,l.memberId),late=overdueDays(l);return `<tr><td><div class="book-cell"><img class="book-thumb" src="${b?.cover||"assets/cover-1.svg"}" alt="" loading="lazy" onerror="coverErr(this)"><div><strong>${esc(b?.title||"Buku")}</strong><small>${esc(b?.author||"")} · ${esc(b?.code||"")}</small></div></div></td><td>${esc(m?.name||"-")}</td><td>${formatDate(l.dueDate)}</td><td>${late?`<span class="badge late">Terlambat ${late} hari</span><span class="row-sub">${rupiah(loanFine(l))}</span>`:`<span class="badge available">Tepat waktu</span>`}</td><td><button class="btn primary" onclick="returnBook(${l.id})">↩ Kembalikan</button></td></tr>`}).join("")}</tbody></table>`:`<div class="empty"><strong>Tidak ada buku yang sedang dipinjam</strong>Semua buku sudah dikembalikan.</div>`}</div>`;
}
async function quickReturnScan(e){
  e.preventDefault();
  const bookCode=document.getElementById("scanReturnBook")?.value.trim();
  const memberCode=document.getElementById("scanReturnMember")?.value.trim();
  if(!bookCode)return;
  try{
    const j=await api("return",{bookCode,memberCode});
    data=j.data;render();toast(j.message);
  }catch(err){toast(err.message,"error")}
}
function renderMemberProfile(){
  const me=data.members[0]||{};
  document.getElementById("app").innerHTML=`
    ${pageHead("Akun Anggota","Profil Saya","Kelola informasi akun dan kartu anggota.",'<button class="btn secondary" onclick="openPasswordModal()">Ubah Password</button> <button class="btn primary" onclick="go(&quot;card&quot;)">Kartu Anggota</button>')}
    <div class="profile-hero"><div class="profile-avatar-xl"></div><div><span class="welcome-badge">${esc(memberTypeLabel(me.memberType||"mahasiswa").toUpperCase())} AKTIF</span><h2>${esc(currentUser.name)}</h2><p>${esc(me.className||"-")} · ID: <b>${esc(currentUser.username)}</b></p></div></div>
    <div class="card"><div class="card-head"><h3>Informasi anggota</h3><button class="link-btn" onclick="openProfileModal()">Edit profil</button></div><div class="profile-list"><div><span>Nama lengkap</span><strong>${esc(me.name||currentUser.name)}</strong></div><div><span>Kategori anggota</span><strong>${esc(memberTypeLabel(me.memberType||"mahasiswa"))} (Batas pinjam ${loanDaysFor(me.memberType||"mahasiswa")>0?loanDaysFor(me.memberType||"mahasiswa")+" hari":"Baca di tempat"})</strong></div><div><span>NIM / Username</span><strong>${esc(currentUser.username)}</strong></div><div><span>Program studi / Instansi</span><strong>${esc(me.className)}</strong></div><div><span>Email</span><strong>${esc(me.email)} ${me.emailVerified===false?"(Belum terverifikasi)":"✓"}</strong></div><div><span>Telepon</span><strong>${esc(me.phone||"-")}</strong></div></div></div>`;
}
function renderMembers(){
  document.getElementById("app").innerHTML=`
  ${pageHead("Data Anggota","Anggota Perpustakaan","Kelola data anggota Mahasiswa, Dosen, dan Masyarakat Umum.",`<button class="btn primary" onclick="openMemberModal()">＋ Tambah Anggota</button>`)}
  <div class="toolbar"><input class="field search" id="memberSearch" placeholder="Cari nama, tipe, atau kelas..."></div>
  <div class="table-wrap" id="memberTable">${memberRows(data.members)}</div>`;
  document.getElementById("memberSearch").oninput=e=>{const q=e.target.value.toLowerCase();document.getElementById("memberTable").innerHTML=memberRows(data.members.filter(m=>(m.name+" "+m.className+" "+(m.username||"")+" "+memberTypeLabel(m.memberType)).toLowerCase().includes(q)))}
}
function memberRows(list){
  if(!list.length)return `<div class="empty"><strong>Anggota tidak ditemukan</strong></div>`;
  return `<table class="table"><thead><tr><th>Anggota</th><th>Tipe</th><th>Prodi / Bagian</th><th>Telepon</th><th>Pinjaman Aktif</th><th>Aksi</th></tr></thead><tbody>${list.map(m=>{const count=data.loans.filter(l=>Number(l.memberId)===Number(m.id)&&l.status==="borrowed").length;return `<tr><td><div class="book-cell click-row" onclick="openMemberDetail(${m.id})"><div class="avatar">${esc(m.name[0])}</div><div><strong>${esc(m.name)}</strong><small>${esc(m.username||"")} · LL-${String(m.id).padStart(5,"0")}</small></div></div></td><td><span class="badge available">${esc(memberTypeLabel(m.memberType||"mahasiswa"))}</span></td><td>${esc(m.className)}</td><td>${esc(m.phone)}</td><td><span class="badge ${count?"borrowed":"available"}">${count} buku</span></td><td><button class="btn secondary" onclick="editMember(${m.id})">Edit</button> <button class="btn danger" onclick="deleteMember(${m.id})">Hapus</button></td></tr>`}).join("")}</tbody></table>`;
}
function renderReports(){
  const returned=data.loans.filter(l=>l.status==="returned").length, active=data.loans.filter(l=>l.status==="borrowed").length;
  const totalFine=data.loans.filter(l=>!Number(l.finePaid)).reduce((s,l)=>s+loanFine(l),0);
  const overdue=data.loans.filter(l=>l.status==="borrowed"&&overdueDays(l)>0).length;
  const cats={};data.books.forEach(b=>cats[b.category]=(cats[b.category]||0)+1);const max=Math.max(...Object.values(cats),1);
  const catList=Object.entries(cats).sort((a,b)=>b[1]-a[1]);
  const most=[...data.books].sort((a,b)=>data.loans.filter(l=>l.bookId===b.id).length-data.loans.filter(l=>l.bookId===a.id).length).slice(0,5);
  document.getElementById("app").innerHTML=`
  ${pageHead("Analitik","Laporan Perpustakaan","Ringkasan koleksi dan sirkulasi yang selalu mengikuti data terbaru.",`<button class="btn secondary" onclick="exportLoansCSV()">⬇ Ekspor CSV</button> <button class="btn primary" onclick="exportPDF()">⬇ Ekspor PDF</button>`)}
  <div class="toolbar report-filter"><label>Mulai <input class="field" type="date" id="reportFrom"></label><label>Sampai <input class="field" type="date" id="reportTo"></label><select class="field" id="reportStatus"><option value="">Semua status</option><option value="borrowed">Dipinjam</option><option value="returned">Dikembalikan</option><option value="pending">Menunggu</option></select></div><p class="muted-line">Filter tanggal dan status diterapkan pada rincian dan ekspor CSV/PDF. Ringkasan menunjukkan seluruh koleksi.</p>
  <div class="kpi-row"><div class="kpi"><small>Total koleksi</small><strong>${data.books.length}</strong></div><div class="kpi"><small>Peminjaman aktif</small><strong>${active}</strong></div><div class="kpi"><small>Pengembalian selesai</small><strong>${returned}</strong></div><div class="kpi"><small>Denda belum lunas</small><strong>${rupiah(totalFine)}</strong></div></div>
  ${overdue?`<div class="fine-note">⚠️ <div><b>${overdue} buku sedang terlambat</b> dan belum dikembalikan. Lihat halaman Peminjaman / Pengembalian untuk detail.</div></div>`:""}
  <div class="grid-2"><div class="card"><div class="card-head"><h3>Koleksi per kategori</h3></div><div class="hbars">${catList.map(([c,v])=>`<div class="hbar"><span class="hbar-label" title="${esc(c)}">${esc(c)}</span><div class="hbar-track"><i style="width:${Math.max(6,(v/max)*100)}%"></i></div><b>${v}</b></div>`).join("")}</div></div>
  <div class="card"><div class="card-head"><h3>Buku paling sering dipinjam</h3></div><div class="rank-list">${most.map((b,i)=>`<div class="rank"><div class="rank-num">${i+1}</div><div><strong>${esc(b.title)}</strong><small>${data.loans.filter(l=>Number(l.bookId)===Number(b.id)).length} kali tercatat</small></div></div>`).join("")}</div></div></div>`;
  document.getElementById("app").insertAdjacentHTML("beforeend",'<div class="card report-detail"><div class="card-head"><h3>Rincian transaksi</h3></div><div id="reportRows" class="table-wrap"></div></div>');
  for(const id of ["reportFrom","reportTo","reportStatus"])document.getElementById(id).onchange=renderReportRows;
  renderReportRows();
}
function renderNotifications(){
  document.getElementById("app").innerHTML=`
  ${pageHead("Pemberitahuan","Notifikasi",isStaff()?"Informasi sirkulasi, pengajuan, dan keterlambatan anggota.":"Pemberitahuan peminjaman, pengembalian, dan pengingat keterlambatan Anda.",`<button class="btn secondary" onclick="markAllRead()">Tandai semua dibaca</button>`)}
  <div class="notice-list">${data.notifications.length?data.notifications.map(n=>`<div class="notice ${Number(n.read)?"":"unread"}"><div class="notice-icon">${Number(n.read)?"✓":'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 1 0-12 0c0 7-3 8-3 8h18s-3-1-3-8"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg>'}</div><div style="flex:1"><strong>${esc(n.title)}</strong><p>${esc(n.text)}</p><small>${esc(n.time)}</small></div>${!Number(n.read)?`<button class="btn secondary" onclick="markRead(${n.id})">Baca</button>`:""}</div>`).join(""):`<div class="empty"><strong>Belum ada notifikasi</strong>Aktivitas peminjaman, pengembalian, dan keterlambatan akan muncul di sini.</div>`}</div>`;
}
function renderSettings(){
  const s=data.settings||{};
  document.getElementById("app").innerHTML=`
  ${pageHead("Preferensi","Pengaturan","Atur identitas perpustakaan, aturan batas peminjaman, denda, dan kategori.","")}
  <div class="settings-grid">
    <div class="card"><div class="card-head"><h3>Profil perpustakaan</h3></div>
      <div class="logo-setting"><img class="library-logo-preview" src="${esc(s.logo||"assets/logo.svg")}"><div><label>Logo perpustakaan</label><input type="file" accept="image/png,image/jpeg,image/webp" onchange="pickLogo(event)"><button class="btn secondary" onclick="clearLogo()">Gunakan logo bawaan</button></div></div>
      <div class="form-grid"><div class="form-group"><label>NAMA PERPUSTAKAAN</label><input id="setName" value="${esc(s.libraryName)}"></div><div class="form-group"><label>TELEPON</label><input id="setPhone" value="${esc(s.phone)}"></div><div class="form-group full"><label>ALAMAT</label><input id="setAddress" value="${esc(s.address)}"></div></div>
    </div>
    <div class="card"><div class="card-head"><h3>Aturan peminjaman &amp; denda</h3></div>
      <p class="muted-line" style="margin-bottom:12px">Tanggal jatuh tempo saat peminjaman dihitung otomatis dari pengaturan ini.</p>
      <div class="form-grid">
        <div class="form-group"><label>BATAS PINJAM MAHASISWA (HARI)</label><input id="setLoanMah" type="number" min="1" max="60" value="${Number(s.loanDaysMahasiswa??3)}"></div>
        <div class="form-group"><label>MAKS. BUKU MAHASISWA</label><input id="setMaxMah" type="number" min="1" max="20" value="${Number(s.maxBooksMahasiswa??3)}"></div>
        <div class="form-group"><label>BATAS PINJAM DOSEN (HARI)</label><input id="setLoanDos" type="number" min="1" max="90" value="${Number(s.loanDaysDosen??7)}"></div>
        <div class="form-group"><label>MAKS. BUKU DOSEN</label><input id="setMaxDos" type="number" min="1" max="30" value="${Number(s.maxBooksDosen??5)}"></div>
        <div class="form-group"><label>BATAS PINJAM UMUM (0 = BACA DI TEMPAT)</label><input id="setLoanUmum" type="number" min="0" max="30" value="${Number(s.loanDaysUmum??0)}"></div>
        <div class="form-group"><label>DENDA TERLAMBAT PER HARI (RP)</label><input id="setFine" type="number" min="0" step="500" value="${Number(s.finePerDay??2000)}"></div>
      </div>
      <div class="modal-foot"><button class="btn primary" onclick="saveSettings()">Simpan semua pengaturan</button></div>
    </div>
    <div class="card"><div class="card-head"><h3>Kelola kategori &amp; jenis buku</h3><button class="link-btn" onclick="go('categories')">Lihat daftar →</button></div>
      <div class="setting-item"><div><strong>Tambah kategori buku</strong><p>Tambahkan kategori beserta kode awalan buku.</p></div><button class="btn secondary" onclick="categoryModal()">＋ Kategori</button></div>
      <div class="chip-list">${(data.categories||[]).map(c=>`<span class="chip"><b>${esc(catPrefix(catName(c)))}</b> ${esc(catName(c))}</span>`).join("")}</div>
      <div class="setting-item" style="margin-top:8px"><div><strong>Tambah jenis buku</strong><p>Tambahkan jenis buku (E-Book, Skripsi, Komik, dll).</p></div><button class="btn secondary" onclick="bookTypeModal()">＋ Jenis Buku</button></div>
      <div class="chip-list">${(data.bookTypes||[]).map(t=>`<span class="chip">${esc(t)}</span>`).join("")}</div>
    </div>
    <div class="card"><div class="card-head"><h3>Keamanan akun</h3></div>
      <div class="setting-item"><div><strong>Ubah password</strong><p>Ganti password akun administrator yang sedang dipakai.</p></div><button class="btn secondary" onclick="openPasswordModal()">Ubah</button></div>
    </div>
  </div>`;
}
let pendingConfirm=null;
function openModal(content){document.getElementById("modal").innerHTML=content;document.getElementById("modalBackdrop").classList.add("show")}
function closeModal(){document.getElementById("modalBackdrop").classList.remove("show")}
function askConfirm(title,text,label,fn){
  pendingConfirm=fn;
  openModal(`<div class="modal-head"><h3>${esc(title)}</h3><button class="close" onclick="closeModal()">×</button></div>
  <p class="confirm-text">${esc(text)}</p>
  <div class="modal-foot"><button class="btn secondary" onclick="closeModal()">Batal</button><button class="btn danger-solid" onclick="runConfirm()">${esc(label)}</button></div>`);
}
function runConfirm(){
  const fn=pendingConfirm;pendingConfirm=null;
  closeModal();
  if(typeof fn==="function")fn();
}
document.getElementById("modalBackdrop").addEventListener("click",e=>{if(e.target.id==="modalBackdrop")closeModal()});
function toggleAccount(e){
  if(e)e.stopPropagation();
  closeNotif();
  const m=document.getElementById("accountMenu");
  if(!m)return;
  const open=m.classList.toggle("open");
  const b=document.getElementById("accountBtn");
  if(b)b.setAttribute("aria-expanded",open?"true":"false");
}
function closeAccount(){
  const m=document.getElementById("accountMenu");
  if(!m)return;
  m.classList.remove("open");
  const b=document.getElementById("accountBtn");
  if(b)b.setAttribute("aria-expanded","false");
}
function toggleNotif(e){
  if(e)e.stopPropagation();
  closeAccount();
  const m=document.getElementById("notifMenu");
  if(!m)return;
  const open=m.classList.toggle("open");
  const b=document.getElementById("notifBtn");
  if(b)b.setAttribute("aria-expanded",open?"true":"false");
  if(open)renderNotifPop();
}
function closeNotif(){
  const m=document.getElementById("notifMenu");
  if(!m)return;
  m.classList.remove("open");
  const b=document.getElementById("notifBtn");
  if(b)b.setAttribute("aria-expanded","false");
}
function renderNotifPop(){
  const list=document.getElementById("notifList");
  if(!list)return;
  const items=(data.notifications||[]).slice(0,5);
  list.innerHTML=items.length?items.map(n=>`<div class="notif-item ${Number(n.read)?"":"unread"}"><span class="notif-dot"></span><div><strong>${esc(n.title)}</strong><p>${esc(n.text)}</p><small>${esc(n.time)}</small></div></div>`).join(""):`<div class="notif-empty">Belum ada notifikasi.</div>`;
}
document.addEventListener("click",e=>{if(!e.target.closest("#accountMenu"))closeAccount();if(!e.target.closest("#notifMenu"))closeNotif()});
document.addEventListener("keydown",e=>{
  if(e.key==="Escape"){closeModal();closeAccount();closeNotif();}
  if(e.key==="/"){
    const tag=(document.activeElement||{}).tagName;
    if(!["INPUT","TEXTAREA","SELECT"].includes(tag)){
      const s=document.getElementById("globalSearch");
      if(s){e.preventDefault();s.focus();}
    }
  }
});

function openBookModal(id=null){
  const b=id?byId(data.books,id):null;
  const cover=b?.cover||"assets/cover-1.svg";
  const cats=(data.categories||[]).map(catName);
  const types=data.bookTypes||defaultData.bookTypes;
  const selectedCat=b?.category||cats[0]||"";
  const selectedType=b?.bookType||types[0]||"Buku Teks";
  const defaultCode=b?.code||suggestBookCode(selectedCat);
  openModal(`<div class="modal-head"><h3>${b?"Edit Buku":"Tambah Buku"}</h3><button class="close" onclick="closeModal()">×</button></div>
  <form id="bookForm" class="form-grid">
    <div class="form-group full"><label>SAMPUL BUKU</label>
      <div class="cover-upload" ondragover="event.preventDefault()" ondrop="coverDrop(event)">
        <div class="cover-preview" id="coverPreview"><img src="${esc(cover)}" alt="" onerror="coverErr(this)"></div>
        <div class="cover-upload-actions">
          <button type="button" class="btn secondary" onclick="pickCover()">Pilih gambar</button>
          <p class="muted-line">JPG/PNG, otomatis diperkecil ke 3:4. Bisa juga tarik-lepas gambar ke sini.</p>
        </div>
      </div>
      <input type="hidden" name="cover" id="bookCoverInput" value="${esc(cover)}">
      <input type="file" id="coverInput" accept="image/*" hidden onchange="onCoverFile(event)">
    </div>
    <div class="form-group full"><label>JUDUL BUKU</label><input name="title" required value="${esc(b?.title||"")}"></div>
    <div class="form-group"><label>PENULIS</label><input name="author" required value="${esc(b?.author||"")}"></div>
    <div class="form-group"><label>KODE BUKU (OTOMATIS SESUAI KATEGORI)</label>
      <div class="inline-select-row"><input name="code" id="bookCodeInput" maxlength="30" required value="${esc(defaultCode)}" ${b?"":'data-auto="1"'} oninput="this.dataset.auto='0'"><button type="button" class="btn secondary" onclick="regenBookCode()" title="Buat kode otomatis dari kategori">Auto</button></div>
    </div>
    <div class="form-group"><label>KATEGORI BUKU</label>
      <div class="inline-select-row">
        <select name="category" id="bookCategorySelect" required onchange="onBookCategoryChange(this.value)">${cats.map(c=>`<option value="${esc(c)}" ${selectedCat===c?"selected":""}>${esc(c)} (${esc(catPrefix(c))})</option>`).join("")}</select>
        <button type="button" class="btn secondary" onclick="toggleInlineAdd('cat')">＋ Tambah</button>
      </div>
      <div id="inlineAddCat" class="inline-add-box" style="display:none">
        <div class="inline-add-inputs"><input id="newCatName" placeholder="Nama kategori baru" maxlength="100" oninput="autoFillInlinePrefix(this.value)"><input id="newCatPrefix" placeholder="Kode (misal SJR)" maxlength="10" style="max-width:110px" data-auto="1" oninput="this.dataset.auto='0'"></div>
        <div class="inline-add-actions"><button type="button" class="btn secondary" onclick="toggleInlineAdd('cat',false)">Batal</button><button type="button" class="btn primary" onclick="saveInlineCategory()">Simpan Kategori</button></div>
      </div>
    </div>
    <div class="form-group"><label>JENIS BUKU</label>
      <div class="inline-select-row">
        <select name="bookType" id="bookTypeSelect" required>${types.map(t=>`<option value="${esc(t)}" ${selectedType===t?"selected":""}>${esc(t)}</option>`).join("")}</select>
        <button type="button" class="btn secondary" onclick="toggleInlineAdd('type')">＋ Tambah</button>
      </div>
      <div id="inlineAddType" class="inline-add-box" style="display:none">
        <div class="inline-add-inputs"><input id="newTypeName" placeholder="Jenis buku baru (misal Prosiding)" maxlength="100"></div>
        <div class="inline-add-actions"><button type="button" class="btn secondary" onclick="toggleInlineAdd('type',false)">Batal</button><button type="button" class="btn primary" onclick="saveInlineBookType()">Simpan Jenis</button></div>
      </div>
    </div>
    <div class="form-group"><label>PENERBIT</label><input name="publisher" value="${esc(b?.publisher||"")}"></div>
    <div class="form-group"><label>TAHUN TERBIT</label><input name="year" type="number" min="1000" max="2100" required value="${b?.year||2026}"></div>
    <div class="form-group"><label>JUMLAH STOK</label><input type="number" min="0" required name="stock" value="${b?.stock??1}"></div>
    <div class="form-group"><label>ISBN (OPSIONAL)</label><input name="isbn" maxlength="30" placeholder="978-..." value="${esc(b?.isbn||"")}"></div>
    <div class="form-group"><label>JUMLAH HALAMAN</label><input name="pages" type="number" min="1" placeholder="Misal: 250" value="${b?.pages||""}"></div>
    <div class="form-group"><label>LOKASI RAK</label><input name="shelfLocation" maxlength="60" placeholder="Misal: Rak A-01" value="${esc(b?.shelfLocation||"")}"></div>
    <div class="form-group full"><label>TAUTAN E-BOOK (OPSIONAL)</label><input name="ebookUrl" maxlength="255" placeholder="https://..." value="${esc(b?.ebookUrl||"")}"></div>
    <div class="form-group full"><label>DESKRIPSI</label><textarea name="description" rows="3">${esc(b?.description||"")}</textarea></div>
    <div class="form-group full">
      <label class="check-row"><input type="checkbox" name="isPromoted" ${b?.isPromoted?"checked":""}> ★ Promote buku ini (tampilkan di koleksi unggulan halaman depan)</label>
    </div>
  </form>
  <div class="modal-foot"><button class="btn secondary" onclick="closeModal()">Batal</button><button class="btn primary" onclick="saveBook(${id||"null"})">Simpan</button></div>`);
}
function onBookCategoryChange(cat){
  const codeInp=document.getElementById("bookCodeInput");
  if(codeInp&&codeInp.dataset.auto==="1"){codeInp.value=suggestBookCode(cat);}
}
function regenBookCode(){
  const sel=document.getElementById("bookCategorySelect");
  const codeInp=document.getElementById("bookCodeInput");
  if(sel&&codeInp){codeInp.value=suggestBookCode(sel.value);codeInp.dataset.auto="1";}
}
function toggleInlineAdd(kind,force){
  const box=document.getElementById(kind==="cat"?"inlineAddCat":"inlineAddType");
  if(!box)return;
  const show=typeof force==="boolean"?force:box.style.display==="none";
  box.style.display=show?"grid":"none";
}
function autoFillInlinePrefix(name){
  const p=document.getElementById("newCatPrefix");
  if(!p||p.dataset.auto==="0")return;
  const words=String(name||"").toUpperCase().replace(/[^A-Z0-9\s]/g,"").trim().split(/\s+/).filter(Boolean);
  p.value=words.length>=2?words.map(w=>w[0]).join("").slice(0,4):(words[0]||"").slice(0,3);
}
async function saveInlineCategory(){
  const name=document.getElementById("newCatName")?.value.trim();
  const codePrefix=document.getElementById("newCatPrefix")?.value.trim();
  if(!name)return toast("Isi nama kategori baru.","error");
  try{
    const j=await api("categorySave",{name,codePrefix});
    data=j.data;
    const sel=document.getElementById("bookCategorySelect");
    if(sel){
      sel.innerHTML=(data.categories||[]).map(c=>`<option value="${esc(catName(c))}">${esc(catName(c))} (${esc(catPrefix(catName(c)))})</option>`).join("");
      sel.value=name;
      onBookCategoryChange(name);
    }
    toggleInlineAdd("cat",false);
    toast("Kategori \""+name+"\" ditambahkan.");
  }catch(e){toast(e.message,"error")}
}
async function saveInlineBookType(){
  const name=document.getElementById("newTypeName")?.value.trim();
  if(!name)return toast("Isi nama jenis buku baru.","error");
  try{
    const j=await api("bookTypeSave",{name});
    data=j.data;
    const sel=document.getElementById("bookTypeSelect");
    if(sel){
      sel.innerHTML=(data.bookTypes||[]).map(t=>`<option value="${esc(t)}">${esc(t)}</option>`).join("");
      sel.value=name;
    }
    toggleInlineAdd("type",false);
    toast("Jenis buku \""+name+"\" ditambahkan.");
  }catch(e){toast(e.message,"error")}
}
function pickCover(){const i=document.getElementById("coverInput");if(i)i.click()}
function coverDrop(e){e.preventDefault();const f=e.dataTransfer.files&&e.dataTransfer.files[0];if(f)handleCoverFile(f)}
function onCoverFile(e){const f=e.target.files&&e.target.files[0];e.target.value="";if(f)handleCoverFile(f)}
async function handleCoverFile(file){
  if(!String(file.type).startsWith("image/"))return toast("Pilih file gambar.","error");
  try{
    const dataUrl=await resizeCover(file);
    const inp=document.getElementById("bookCoverInput");
    const img=document.querySelector("#coverPreview img");
    if(inp)inp.value=dataUrl;
    if(img)img.src=dataUrl;
    toast("Sampul dipilih. Klik Simpan untuk menyimpan.");
  }catch(err){toast(err.message,"error")}
}
function resizeCover(file){
  return new Promise((resolve,reject)=>{
    const img=new Image();
    const url=URL.createObjectURL(file);
    img.onload=()=>{
      const maxW=420,maxH=560;
      const s=Math.min(maxW/img.width,maxH/img.height,1);
      const c=document.createElement("canvas");
      c.width=Math.max(1,Math.round(img.width*s));
      c.height=Math.max(1,Math.round(img.height*s));
      c.getContext("2d").drawImage(img,0,0,c.width,c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/jpeg",0.84));
    };
    img.onerror=()=>{URL.revokeObjectURL(url);reject(new Error("Gambar tidak bisa dibaca."))};
    img.src=url;
  });
}
async function saveBook(id){
  const f=document.getElementById("bookForm");
  if(!f.reportValidity())return;
  const payload=Object.fromEntries(new FormData(f));
  payload.isPromoted=Boolean(f.querySelector('input[name="isPromoted"]')?.checked);
  await mutate("bookSave",{id,...payload});
}
function editBook(id){openBookModal(id)}
function deleteBook(id){askConfirm("Hapus buku?","Buku dengan riwayat transaksi tidak dapat dihapus.","Hapus",()=>mutate("bookDelete",{id}));}
function openMemberDetail(id){
  const m=byId(data.members,id);
  if(!m)return;
  const loans=data.loans.filter(l=>Number(l.memberId)===Number(id));
  const active=loans.filter(l=>l.status==="borrowed");
  const fine=loans.reduce((s,l)=>s+loanFine(l),0);
  openModal(`<div class="modal-head"><h3>Detail Anggota</h3><button class="close" onclick="closeModal()">×</button></div>
  <div class="member-detail-head"><div class="avatar big">${esc((m.name||"?").charAt(0).toUpperCase())}</div><div><strong>${esc(m.name)}</strong><small>${esc(memberTypeLabel(m.memberType||"mahasiswa"))} · ${esc(m.className)}${m.phone?" · "+esc(m.phone):""}</small></div></div>
  <div class="detail-list"><div><span>NIM / Nomor anggota</span><strong>${esc(m.username||"-")} · LL-${String(m.id).padStart(5,"0")}</strong></div><div><span>Kartu anggota</span><strong>${m.cardCreated?"Terbit "+formatDate(m.cardCreated):"Belum dibuat"}</strong></div><div><span>Pinjaman aktif</span><strong>${active.length} buku</strong></div><div><span>Total riwayat</span><strong>${loans.length} transaksi</strong></div><div><span>Denda tercatat</span><strong>${rupiah(fine)}</strong></div></div>
  ${active.length?`<div class="subtable-title"><span>Sedang dipinjam</span></div><div class="mini-rows">${active.map(l=>{const b=byId(data.books,l.bookId),late=overdueDays(l);return `<div class="mini-row"><span class="mini-dot"></span><div><strong>${esc(b?.title||"Buku")}</strong><small>Jatuh tempo ${formatDate(l.dueDate)}${late?" · terlambat "+late+" hari":""}</small></div></div>`}).join("")}</div>`:`<div class="empty compact"><strong>Tidak ada pinjaman aktif</strong></div>`}
  <div class="modal-foot"><button class="btn secondary" onclick="closeModal()">Tutup</button><button class="btn primary" onclick="closeModal();openLoanModal()">Pinjamkan buku</button></div>`);
}
function openMemberModal(id=null){
  const m=id?byId(data.members,id):null;
  const mt=m?.memberType||"mahasiswa";
  openModal(`<div class="modal-head"><h3>${m?"Edit Anggota":"Tambah Anggota"}</h3><button class="close" onclick="closeModal()">×</button></div>
  <form id="memberForm" class="form-grid">
    <div class="form-group"><label>NAMA LENGKAP</label><input name="name" required value="${esc(m?.name||"")}"></div>
    <div class="form-group"><label>TIPE ANGGOTA</label><select name="memberType"><option value="mahasiswa" ${mt==="mahasiswa"?"selected":""}>Mahasiswa</option><option value="dosen" ${mt==="dosen"?"selected":""}>Dosen</option><option value="umum" ${mt==="umum"?"selected":""}>Masyarakat Umum</option></select></div>
    <div class="form-group"><label>PRODI / BAGIAN</label><input name="className" required value="${esc(m?.className||"")}"></div>
    <div class="form-group"><label>TELEPON</label><input name="phone" value="${esc(m?.phone||"")}"></div>
    <div class="form-group"><label>NIM / USERNAME</label><input required name="username" value="${esc(m?.username||"")}"></div>
    <div class="form-group"><label>EMAIL</label><input required type="email" name="email" value="${esc(m?.email||"")}"></div>
    <div class="form-group full"><label>PASSWORD ${m?"(opsional untuk reset oleh admin)":""}</label><input type="password" name="password" minlength="6" ${m?"":"required"}></div>
  </form>
  <div class="modal-foot"><button class="btn secondary" onclick="closeModal()">Batal</button><button class="btn primary" onclick="saveMember(${id||"null"})">Simpan</button></div>`);
}
async function saveMember(id){const f=document.getElementById("memberForm");if(!f.reportValidity())return;await mutate("memberSave",{id,...Object.fromEntries(new FormData(f))});}
function editMember(id){openMemberModal(id)}
function deleteMember(id){askConfirm("Hapus anggota?","Akun anggota tanpa riwayat transaksi akan dihapus.","Hapus",()=>mutate("memberDelete",{id}));}
function openLoanModal(preselectedBookId=null){
  if(!currentUser)return;
  const available=data.books.filter(b=>b.status==="available");
  if(!available.length)return toast("Tidak ada buku yang tersedia.","error");
  if(!data.members.length)return toast("Belum ada anggota. Silakan daftar terlebih dahulu.","error");
  const staff=isStaff();
  const initialMember=staff?data.members[0]:(data.members.find(m=>Number(m.id)===Number(currentUser.member_id))||data.members[0]);
  const initialDays=loanDaysFor(initialMember?.memberType||"mahasiswa");
  if(!staff&&initialDays<=0)return toast("Anggota kategori Umum hanya dapat membaca di perpustakaan.","error");
  const memberOptions=staff?`<div class="form-group full"><label>ANGGOTA</label><select name="memberId" id="loanMemberSelect" required onchange="onLoanMemberChange(this.value)">${data.members.map(m=>`<option value="${m.id}">${esc(m.name)} — ${esc(m.username||"")} · ${esc(memberTypeLabel(m.memberType||"mahasiswa"))}</option>`).join("")}</select></div>`:`<input type="hidden" name="memberId" value="${currentUser.member_id}"><div class="form-group full"><label>PEMINJAM</label><input value="${esc(currentUser.name)} (${esc(memberTypeLabel(initialMember?.memberType||"mahasiswa"))})" disabled></div>`;
  const selected=preselectedBookId&&available.some(b=>Number(b.id)===Number(preselectedBookId))?Number(preselectedBookId):available[0].id;
  openModal(`<div class="modal-head"><h3>${staff?"Catat Peminjaman":"Ajukan Peminjaman"}</h3><button class="close" onclick="closeModal()">×</button></div>
  <form id="loanForm" class="form-grid">
    <div class="form-group full"><label>BUKU</label><select name="bookId" required>${available.map(b=>`<option value="${b.id}" ${Number(b.id)===Number(selected)?"selected":""}>[${esc(b.code)}] ${esc(b.title)} — ${esc(b.author)}</option>`).join("")}</select></div>
    ${memberOptions}
    <div class="form-group"><label>TANGGAL PINJAM</label><input type="date" name="borrowDate" value="${today()}" readonly></div>
    <div class="form-group"><label>JATUH TEMPO (OTOMATIS)</label><input type="date" id="loanDueInput" name="dueDate" value="${initialDays>0?today(initialDays):today(0)}" readonly></div>
    <div class="form-group full"><small class="muted-line" id="loanRuleNote">Batas waktu otomatis mengikuti Pengaturan (${initialDays>0?initialDays+" hari kalender":"Baca di tempat / tidak boleh dibawa pulang"}).</small></div>
  </form>
  <div class="modal-foot"><button class="btn secondary" onclick="closeModal()">Batal</button><button class="btn primary" onclick="saveLoan()">${staff?"Konfirmasi Peminjaman":"Ajukan Peminjaman"}</button></div>`);
}
function onLoanMemberChange(memberId){
  const m=byId(data.members,memberId);
  const days=loanDaysFor(m?.memberType||"mahasiswa");
  const dueInp=document.getElementById("loanDueInput");
  const note=document.getElementById("loanRuleNote");
  if(dueInp)dueInp.value=days>0?today(days):today(0);
  if(note)note.textContent=days>0?`Batas waktu otomatis mengikuti Pengaturan (${days} hari kalender untuk ${memberTypeLabel(m?.memberType)}).`:"Anggota kategori Umum hanya dapat membaca di perpustakaan (tidak bisa dibawa pulang).";
}
async function saveLoan(){
  const f=document.getElementById("loanForm");if(!f.reportValidity())return;const x=Object.fromEntries(new FormData(f));
  try{const j=await api("borrow",{bookId:Number(x.bookId),memberId:Number(x.memberId)});data=j.data;closeModal();render();toast(j.message)}catch(e){toast(e.message,"error")}
}
async function returnBook(id){
  if(!isStaff())return;
  try{const j=await api("return",{loanId:Number(id)});data=j.data;render();toast(j.message)}catch(e){toast(e.message,"error")}
}
function openPasswordModal(){
  const needCode=currentUser?.role!=="admin";
  openModal(`<div class="modal-head"><h3>Ubah Password</h3><button class="close" onclick="closeModal()">×</button></div>
  <form id="pwForm" class="form-grid">
    <div class="form-group full"><label>PASSWORD LAMA</label><input type="password" name="old" placeholder="Masukkan password sekarang" required autocomplete="current-password"></div>
    <div class="form-group"><label>PASSWORD BARU</label><input type="password" name="new" minlength="6" placeholder="Minimal 6 karakter" required autocomplete="new-password"></div>
    <div class="form-group"><label>ULANGI PASSWORD BARU</label><input type="password" name="confirm" minlength="6" placeholder="Ulangi password baru" required autocomplete="new-password"></div>
    ${needCode?`<div class="form-group full"><label>KODE VERIFIKASI EMAIL</label><div class="inline-select-row"><input name="code" placeholder="Masukkan kode verifikasi email" required><button type="button" class="btn secondary" onclick="sendPwChangeCode()">Kirim Kode</button></div><div id="pwDevSlot" style="margin-top:6px"></div></div>`:""}
  </form>
  <div class="modal-foot"><button class="btn secondary" onclick="closeModal()">Batal</button><button class="btn primary" onclick="savePassword()">Simpan</button></div>`);
}
async function sendPwChangeCode(){
  try{
    const j=await api("requestPasswordChangeCode",{});
    const slot=document.getElementById("pwDevSlot");
    if(slot&&j.data?.devCode){
      slot.innerHTML=`<div class="auth-dev-code"><b>Mode Lokal (SMTP nonaktif):</b> Kode verifikasi ubah password Anda: <b>${esc(j.data.devCode)}</b></div>`;
    }
    toast(j.message);
  }catch(e){toast(e.message,"error")}
}
async function savePassword(){
  const f=document.getElementById("pwForm");
  if(!f.reportValidity())return;
  const x=Object.fromEntries(new FormData(f));
  if(x.new!==x.confirm)return toast("Password baru dan ulangannya tidak sama.","error");
  try{const j=await api("changePassword",{old:x.old,new:x.new,code:x.code||""});closeModal();toast(j.message)}catch(e){toast(e.message,"error")}
}
function exportLoansCSV(){
  const head=["ID","Buku","Anggota","Tanggal Pinjam","Jatuh Tempo","Tanggal Kembali","Status","Terlambat (hari)","Denda (Rp)","Status denda"];
  const q=reportParams();const rows=data.loans.filter(l=>(!q.get("reportFrom")||l.borrowDate>=q.get("reportFrom"))&&(!q.get("reportTo")||l.borrowDate<=q.get("reportTo"))&&(!q.get("reportStatus")?["borrowed","returned"].includes(l.status):l.status===q.get("reportStatus"))).map(l=>{
    const b=byId(data.books,l.bookId),m=byId(data.members,l.memberId);
    return [l.id,b?.title||"",m?.name||"",l.borrowDate,l.dueDate,l.returnDate||"",l.status==="returned"?"Dikembalikan":l.status==="pending"?"Menunggu":"Dipinjam",overdueDays(l),loanFine(l),loanFine(l)?(Number(l.finePaid)?"Lunas":"Belum lunas"):"-"];
  });
  const escCsv=v=>'"'+String(v??"").replace(/^[=+@-]/,"'$&").replace(/"/g,'""')+'"';
  const csv=[head,...rows].map(r=>r.map(escCsv).join(",")).join("\r\n");
  const blob=new Blob(["\uFEFF"+csv],{type:"text/csv;charset=utf-8;"});
  const a=document.createElement("a");
  a.href=URL.createObjectURL(blob);
  a.download="laporan-peminjaman-"+today()+".csv";
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),2000);
  toast("Laporan CSV diunduh");
}
async function markRead(id){await mutate("notifRead",{id},false)}
async function markAllRead(){await mutate("notifRead",{all:true},false)}
async function saveSettings(){
  const ok=await mutate("settingsSave",{
    libraryName:document.getElementById("setName").value,
    phone:document.getElementById("setPhone").value,
    address:document.getElementById("setAddress").value,
    logo:pendingLogo===undefined?data.settings.logo:pendingLogo,
    loanDaysMahasiswa:Number(document.getElementById("setLoanMah").value||3),
    maxBooksMahasiswa:Number(document.getElementById("setMaxMah").value||3),
    loanDaysDosen:Number(document.getElementById("setLoanDos").value||7),
    maxBooksDosen:Number(document.getElementById("setMaxDos").value||5),
    loanDaysUmum:Number(document.getElementById("setLoanUmum").value||0),
    finePerDay:Number(document.getElementById("setFine").value||2000)
  });
  if(ok){pendingLogo=undefined;applyBrand()}
}
function toggleTheme(){
  data.settings.dark=!document.body.classList.contains("dark");
  document.body.classList.toggle("dark",data.settings.dark);
  updateThemeIcon();
  localStorage.setItem("ll_theme",data.settings.dark?"dark":"light");
}
async function init(){
  try{const j=await fetch(API_URL+"?action=brand").then(r=>r.json());if(j.success){Object.assign(data.settings,j.data);applyBrand()}}catch(e){}
  currentUser=await getMe();
  if(currentUser){await startApp();}else{showAuth("login");}
}
async function mutate(action,payload={},close=true){try{const j=await api(action,payload);data=j.data; if(close)closeModal();render();toast(j.message);return true}catch(e){toast(e.message,"error");return false}}
let pendingLogo;
async function pickLogo(e){const file=e.target.files[0];if(!file)return;try{pendingLogo=await resizeImage(file,300);document.querySelector(".library-logo-preview").src=pendingLogo}catch(e){toast("Gambar tidak dapat dibaca.","error")}}
function clearLogo(){pendingLogo=null;document.querySelector(".library-logo-preview").src="assets/logo.svg"}
function renderCategories(){
 const cats=data.categories||[];
 const types=data.bookTypes||defaultData.bookTypes;
 document.getElementById("app").innerHTML=`
 ${pageHead("Koleksi","Kategori & Jenis Buku","Kelola pengelompokan kategori beserta kode awalan dan jenis buku.",'<button class="btn secondary" onclick="bookTypeModal()">＋ Tambah Jenis</button> <button class="btn primary" onclick="categoryModal()">＋ Tambah Kategori</button>')}
 <div class="split-grid">
   <div class="card"><div class="card-head"><h3>Kategori Buku</h3><button class="link-btn" onclick="categoryModal()">＋ Tambah</button></div><div class="table-wrap"><table class="table" style="min-width:0"><thead><tr><th>Kategori</th><th>Kode</th><th>Judul</th><th>Aksi</th></tr></thead><tbody>${cats.map((c,i)=>{const n=catName(c);return `<tr><td>${esc(n)}</td><td><b>${esc(catPrefix(n))}</b></td><td>${data.books.filter(b=>b.category===n).length}</td><td><button class="btn secondary" onclick="categoryModal(${i})">Edit</button> <button class="btn danger" onclick="deleteCategory(${i})">Hapus</button></td></tr>`}).join("")}</tbody></table></div></div>
   <div class="card"><div class="card-head"><h3>Jenis Buku</h3><button class="link-btn" onclick="bookTypeModal()">＋ Tambah</button></div><div class="table-wrap"><table class="table" style="min-width:0"><thead><tr><th>Jenis Buku</th><th>Judul</th><th>Aksi</th></tr></thead><tbody>${types.map((t,i)=>`<tr><td>${esc(t)}</td><td>${data.books.filter(b=>(b.bookType||"Buku Teks")===t).length}</td><td><button class="btn secondary" onclick="bookTypeModal(${i})">Edit</button> <button class="btn danger" onclick="deleteBookType(${i})">Hapus</button></td></tr>`).join("")}</tbody></table></div></div>
 </div>`;
}
function categoryModal(i){
  const item=typeof i==="number"?data.categories?.[i]:null;
  const old=catName(item);
  const pref=item&&typeof item==="object"?(item.codePrefix||""):(old?catPrefix(old):"");
  openModal(`<div class="modal-head"><h3>${old?"Edit":"Tambah"} Kategori</h3><button class="close" onclick="closeModal()">×</button></div><form id="categoryForm" class="form-grid"><div class="form-group"><label>NAMA KATEGORI</label><input name="name" value="${esc(old)}" required maxlength="100"><input type="hidden" name="old" value="${esc(old)}"></div><div class="form-group"><label>KODE AWALAN BUKU</label><input name="codePrefix" value="${esc(pref)}" maxlength="10" placeholder="Misal: SJR (otomatis jika kosong)"></div></form><div class="modal-foot"><button class="btn secondary" onclick="closeModal()">Batal</button><button class="btn primary" onclick="saveCategory()">Simpan</button></div>`);
}
function saveCategory(){const f=document.getElementById("categoryForm");if(f.reportValidity())mutate("categorySave",Object.fromEntries(new FormData(f)))}
function deleteCategory(i){const name=catName(data.categories[i]);askConfirm("Hapus kategori?",name+" hanya dapat dihapus jika tidak digunakan buku.","Hapus",()=>mutate("categoryDelete",{name}))}
function bookTypeModal(i){
  const old=typeof i==="number"?(data.bookTypes?.[i]||""):"";
  openModal(`<div class="modal-head"><h3>${old?"Edit":"Tambah"} Jenis Buku</h3><button class="close" onclick="closeModal()">×</button></div><form id="bookTypeForm" class="form-grid"><div class="form-group full"><label>NAMA JENIS BUKU</label><input name="name" value="${esc(old)}" required maxlength="100" placeholder="Misal: E-Book, Monograf, Komik"><input type="hidden" name="old" value="${esc(old)}"></div></form><div class="modal-foot"><button class="btn secondary" onclick="closeModal()">Batal</button><button class="btn primary" onclick="saveBookType()">Simpan</button></div>`);
}
function saveBookType(){const f=document.getElementById("bookTypeForm");if(f.reportValidity())mutate("bookTypeSave",Object.fromEntries(new FormData(f)))}
function deleteBookType(i){const name=data.bookTypes[i];askConfirm("Hapus jenis buku?",name+" hanya dapat dihapus jika tidak digunakan buku.","Hapus",()=>mutate("bookTypeDelete",{name}))}

function renderStaff(){document.getElementById("app").innerHTML=`${pageHead("Administrator","Akun Pustakawan","Tambah akun khusus pengelola sirkulasi.",'<button class="btn primary" onclick="staffModal()">＋ Tambah pustakawan</button>')}<div class="table-wrap"><table class="table"><thead><tr><th>Nama</th><th>Username</th><th>Email</th><th>Role</th><th>Aksi</th></tr></thead><tbody>${(data.accounts||[]).map(u=>`<tr><td>${esc(u.name)}</td><td>${esc(u.username)}</td><td>${esc(u.email)}</td><td>${u.role==="admin"?"Administrator":"Pustakawan"}</td><td>${u.role==="librarian"?`<button class="btn danger" onclick="deleteStaff(${u.id})">Hapus</button>`:"—"}</td></tr>`).join("")}</tbody></table></div>`}
function staffModal(){openModal('<div class="modal-head"><h3>Tambah pustakawan</h3><button class="close" onclick="closeModal()">×</button></div><form id="staffForm" class="form-grid"><div class="form-group full"><label>NAMA</label><input required name="name"></div><div class="form-group"><label>USERNAME</label><input required name="username"></div><div class="form-group"><label>EMAIL</label><input required type="email" name="email"></div><div class="form-group full"><label>PASSWORD</label><input required minlength="6" type="password" name="password"></div></form><div class="modal-foot"><button class="btn primary" onclick="saveStaff()">Simpan</button></div>')}
function saveStaff(){const f=document.getElementById("staffForm");if(f.reportValidity())mutate("staffSave",Object.fromEntries(new FormData(f)))}
function deleteStaff(id){askConfirm("Hapus akun pustakawan?","Akses pustakawan ini akan dihentikan.","Hapus",()=>mutate("staffDelete",{id}))}
function renderCard(){
 const me=data.members[0]||{}, created=me.cardCreated;
 const code="LL-"+String(me.id||0).padStart(5,"0");
 document.getElementById("app").innerHTML=`${pageHead("Identitas anggota","Kartu Anggota / KTM Perpustakaan","Kartu digital berbarcode untuk identifikasi layanan perpustakaan.")}<div class="card ktm-area"><div class="card-head"><h3>${created?"Kartu digital saya":"Buat kartu anggota"}</h3><span class="badge ${created?"available":"borrowed"}">${created?"Aktif":"Belum dibuat"}</span></div><div class="ktm-card" id="printCard"><div class="ktm-header"><img src="${esc(data.settings.logo||"assets/logo.svg")}" alt="Logo"><div><b>${esc(data.settings.libraryName)}</b><small>KARTU ANGGOTA PERPUSTAKAAN</small></div></div><div class="ktm-info"><div class="ktm-photo">${currentUser.avatar?`<img src="${esc(currentUser.avatar)}" alt="Foto anggota">`:esc(currentUser.name[0].toUpperCase())}</div><div><label>NAMA</label><strong>${esc(me.name||currentUser.name)}</strong><label>ID / NO. ANGGOTA</label><strong>${esc(me.username||currentUser.username)} · ${esc(code)}</strong><label>PRODI / KATEGORI</label><strong>${esc(me.className||"-")} (${esc(memberTypeLabel(me.memberType||"mahasiswa"))})</strong><div class="ktm-barcode">${barcodeSvg(code)}<span>${esc(code)}</span></div></div></div><div class="ktm-bottom"><span>${created?"Terbit "+formatDate(created):"Pratinjau kartu"}</span><span>ANGGOTA PERPUSTAKAAN</span></div></div><p class="muted-line">Pastikan nama, NIM, prodi dan foto sudah benar sebelum mencetak. Tunjukkan barcode kartu kepada pustakawan saat peminjaman.</p><div class="modal-foot"><button class="btn secondary" onclick="openProfileModal()">Edit profil / foto</button>${created?'<button class="btn primary" onclick="window.print()">Cetak / Simpan PDF</button>':'<button class="btn primary" onclick="mutate(&quot;createCard&quot;)">Buat kartu</button>'}</div></div>`;
}
function payFine(id){askConfirm("Tandai denda lunas?","Catat pembayaran denda yang telah diterima pustakawan.","Tandai lunas",()=>mutate("payFine",{loanId:id}))}
function staffDashboardExtras(){
 const now=new Date(), months=Array.from({length:6},(_,i)=>{const d=new Date(now.getFullYear(),now.getMonth()-5+i,1);const key=d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0");return {label:d.toLocaleDateString("id-ID",{month:"short",year:"2-digit"}),value:data.loans.filter(l=>String(l.borrowDate).startsWith(key)).length}});
 const max=Math.max(1,...months.map(m=>m.value)), low=data.books.filter(b=>Number(b.availableStock)<=1).slice(0,5), unpaid=data.loans.filter(l=>!Number(l.finePaid)).reduce((n,l)=>n+loanFine(l),0);
 return `<div class="grid-2"><div class="card"><div class="card-head"><h3>Peminjaman 6 bulan terakhir</h3></div><div class="hbars">${months.map(m=>`<div class="hbar"><span class="hbar-label">${m.label}</span><div class="hbar-track"><i style="width:${m.value/max*100}%"></i></div><b>${m.value}</b></div>`).join("")}</div></div><div class="card"><div class="card-head"><h3>Stok menipis</h3><button class="link-btn" onclick="go('books')">Katalog</button></div><div class="profile-list">${low.length?low.map(b=>`<div><span>${esc(b.title)}</span><strong>${b.availableStock} tersisa</strong></div>`).join(""):"Semua stok aman."}<div><span>Denda belum lunas</span><strong>${rupiah(unpaid)}</strong></div></div></div></div>`;
}
function filteredLoans(){const q=reportParams();return data.loans.filter(l=>(!q.get("reportFrom")||l.borrowDate>=q.get("reportFrom"))&&(!q.get("reportTo")||l.borrowDate<=q.get("reportTo"))&&(!q.get("reportStatus")?["borrowed","returned"].includes(l.status):l.status===q.get("reportStatus")))}
function renderReportRows(){const rows=filteredLoans();document.getElementById("reportRows").innerHTML=rows.length?`<table class="table"><thead><tr><th>Buku</th><th>Anggota</th><th>Pinjam</th><th>Jatuh tempo</th><th>Kembali</th><th>Status</th><th>Denda</th></tr></thead><tbody>${rows.map(l=>`<tr><td>${esc(byId(data.books,l.bookId)?.title)}</td><td>${esc(byId(data.members,l.memberId)?.name)}</td><td>${formatDate(l.borrowDate)}</td><td>${formatDate(l.dueDate)}</td><td>${formatDate(l.returnDate)}</td><td>${l.status==="returned"?"Dikembalikan":l.status==="pending"?"Menunggu":"Dipinjam"}</td><td>${rupiah(loanFine(l))} ${loanFine(l)?(Number(l.finePaid)?"(Lunas)":"(Belum lunas)"):""}</td></tr>`).join("")}</tbody></table>`:'<div class="empty compact">Tidak ada transaksi dalam filter ini.</div>'}
function reportParams(){const q=new URLSearchParams();for(const id of ["reportFrom","reportTo","reportStatus"]){const value=document.getElementById(id)?.value;if(value)q.set(id,value)}return q}
function exportPDF(){window.open("api/report.php?"+reportParams().toString(),"_blank","noopener")}

init();
window.addEventListener("resize",syncAuthHeight);
setInterval(async()=>{
  if(!currentUser||!serverMode||["reports","card","settings"].includes(currentPage))return;
  if(document.getElementById("modalBackdrop").classList.contains("show"))return;
  const ae=document.activeElement;
  if(ae&&["INPUT","SELECT","TEXTAREA"].includes(ae.tagName))return;
  try{data=await loadData();render()}catch(e){}
},15000);
