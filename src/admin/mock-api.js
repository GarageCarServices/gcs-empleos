let files=null;let revisions={empresa:1,configuracion:1,vacantes:1};let imageNames=[];
const clone=x=>structuredClone(x);
export async function login(){if(!files){const r=await fetch('./mock-data.json',{cache:'no-store'});if(!r.ok)throw new Error('Faltan datos de prueba.');files=await r.json();}return {user:'Vista local',repository:'Simulación sin GitHub',permissions:{push:true},files:Object.fromEntries(Object.entries(files).map(([k,v])=>[k,{data:clone(v),sha:`mock-${revisions[k]}`}]))};}
export function logout(){files=null;revisions={empresa:1,configuracion:1,vacantes:1};imageNames=[];}
export async function read(name){if(!files)throw new Error('Sesión cerrada.');return {data:clone(files[name]),sha:`mock-${revisions[name]}`};}
export async function write(name,data,sha){if(!files)throw new Error('Sesión cerrada.');if(sha!==`mock-${revisions[name]}`)throw Object.assign(new Error('Conflicto simulado.'),{status:409});files[name]=clone(data);revisions[name]++;return {sha:`mock-${revisions[name]}`,commit:`simulado-${revisions[name]}`};}
export async function runs(){return {workflow_runs:[]};}
export async function images(){return imageNames;}
export async function uploadImage(file){if(file.size>1048576)throw new Error('Imagen demasiado grande.');const name=`simulada-${crypto.randomUUID()}.${file.type==='image/png'?'png':file.type==='image/jpeg'?'jpg':'webp'}`;imageNames.push(name);return {path:`src/assets/img/${name}`,sha:'simulado',commit:'simulado'};}
