const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
let src=fs.readFileSync(require('path').join(__dirname,'../app.js'),'utf8').replace(/\ninit\(\);[\s\S]*$/,'');
const elements=new Map(),el=()=>({innerHTML:'',style:{},value:'',textContent:'',dataset:{},classList:{add(){},remove(){},toggle(){},contains(){return false}},querySelectorAll(){return []},querySelector(){return {textContent:"",style:{}}},addEventListener(){},setAttribute(){},insertAdjacentHTML(_,s){this.innerHTML+=s}});
const get=id=>{if(!elements.has(id))elements.set(id,el());return elements.get(id)};
const document={getElementById:get,querySelectorAll(){return []},querySelector(){return el()},addEventListener(){},body:el()};
const ctx=vm.createContext({document,window:{scrollTo(){}},console,structuredClone,Intl,URLSearchParams,Date,localStorage:{getItem(){return null},setItem(){}},fetch:async()=>{throw Error('not called')},setTimeout(){},clearTimeout(){},requestAnimationFrame(){}});
vm.runInContext(src,ctx);
vm.runInContext(`
data={
  books:Array.from({length:12},(_,i)=>({id:i+1,code:'FKS'+String(i+1).padStart(3,'0'),title:'Buku '+i,author:'Penulis',category:'Fiksi',bookType:'Buku Teks',year:2024,isbn:'',pages:120,shelfLocation:'Rak A-01',ebookUrl:'',isPromoted:i===0,cover:'assets/cover-1.svg',status:'available',stock:5,availableStock:4,publisher:'Penerbit',description:'Deskripsi'})),
  members:[{id:1,name:'Mahasiswa Uji',username:'23110001',className:'Teknik Informatika',memberType:'mahasiswa',email:'test@mail.com',phone:'123',cardCreated:null,emailVerified:true}],
  categories:[{name:'Fiksi',codePrefix:'FKS'},{name:'Non-Fiksi',codePrefix:'NFK'}],
  bookTypes:['Buku Teks','Buku Referensi','Fiksi','Komik','Skripsi / Tugas Akhir','E-Book'],
  loans:[{id:1,bookId:1,memberId:1,borrowDate:'2026-11-01',dueDate:'2026-11-04',status:'borrowed'},{id:2,bookId:2,memberId:1,borrowDate:'2026-11-03',dueDate:'2026-11-06',returnDate:'2026-11-11',fineAmount:10000,status:'returned',finePaid:0}],
  notifications:[],
  activities:[],
  settings:{libraryName:'LumiLibrary',phone:'123',address:'Informatika',logo:null,loanDaysMahasiswa:3,loanDaysDosen:7,loanDaysUmum:0,maxBooksMahasiswa:3,maxBooksDosen:5,finePerDay:2000},
  accounts:[]
}
currentUser={id:1,username:'admin',name:'Admin',role:'admin'};
`,ctx);
for(const page of ['dashboard','books','loans','returns','members','reports','notifications','categories','settings','staff']){vm.runInContext(`go('${page}')`,ctx);assert.ok(get('app').innerHTML.includes('<h1>'),page);console.log('admin render',page,'OK')}
vm.runInContext('openBookModal(1)',ctx);assert.ok(get('modal').innerHTML.includes('JUMLAH STOK'));assert.ok(get('modal').innerHTML.includes('JENIS BUKU'));assert.ok(get('modal').innerHTML.includes('isPromoted'));
vm.runInContext('openMemberModal(1)',ctx);assert.ok(get('modal').innerHTML.includes('NIM / USERNAME'));assert.ok(get('modal').innerHTML.includes('TIPE ANGGOTA'));
vm.runInContext('openLoanModal()',ctx);assert.ok(get('modal').innerHTML.includes('Konfirmasi Peminjaman'));
vm.runInContext("currentUser={id:2,role:'member',name:'Mahasiswa Uji',username:'23110001',member_id:1};data.loans=[];go('dashboard')",ctx);
vm.runInContext("go('loans')",ctx);assert.ok(get('app').innerHTML.includes('Pinjam Buku'));
vm.runInContext("go('notifications')",ctx);assert.ok(get('app').innerHTML.includes('Notifikasi'));
vm.runInContext("go('books')",ctx);assert.ok(get('app').innerHTML.includes('Detail'));assert.ok(get('app').innerHTML.includes('halaman 1 / 2'));
vm.runInContext('openBookDetail(1)',ctx);assert.ok(get('modal').innerHTML.includes('Pinjam buku'));assert.ok(get('modal').innerHTML.includes('openBookBarcodeModal'));vm.runInContext('openBookBarcodeModal(1)',ctx);assert.ok(get('modal').innerHTML.includes('printBookBarcode'));vm.runInContext('closeModal()',ctx);
vm.runInContext("bookPage(1)",ctx);assert.ok(get('bookTable').innerHTML.includes('halaman 2 / 2'));
vm.runInContext("go('card')",ctx);assert.ok(get('app').innerHTML.includes('Buat kartu'));vm.runInContext("data.members[0].cardCreated='2026-12-06';renderCard()",ctx);assert.ok(get('app').innerHTML.includes('Cetak / Simpan PDF'));assert.ok(get('app').innerHTML.includes('LL-00001'));
vm.runInContext("go('members')",ctx);assert.ok(get('app').innerHTML.includes('Profil Saya'));
vm.runInContext("go('loans')",ctx);assert.ok(get('app').innerHTML.includes('Peminjaman'));vm.runInContext('openLoanModal()',ctx);assert.ok(get('modal').innerHTML.includes('PEMINJAM'));console.log('member render and borrow access OK');
vm.runInContext("currentUser.role='librarian';go('loans')",ctx);assert.ok(get('app').innerHTML.includes('Peminjaman'));console.log('librarian access OK');
