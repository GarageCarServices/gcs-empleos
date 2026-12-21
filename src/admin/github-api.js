import {BUILD} from './build-config.js';
const API='https://api.github.com';
const JSON_PATHS={empresa:'data/empresa.json',configuracion:'data/configuracion.json',vacantes:'data/vacantes.json'};
let token=null;
const encoder=new TextEncoder(); const decoder=new TextDecoder('utf-8',{fatal:true});
export class ApiError extends Error{constructor(status,message,retryAfter=null){super(message);this.status=status;this.retryAfter=retryAfter;}}
export function encodeBase64(text){const bytes=encoder.encode(text);let binary='';for(const byte of bytes) binary+=String.fromCharCode(byte);return btoa(binary);}
export function decodeBase64(base64){const binary=atob(base64.replace(/\s/g,''));const bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));return decoder.decode(bytes);}
function endpoint(path){const root=`${API}/repos/${encodeURIComponent(BUILD.owner)}/${encodeURIComponent(BUILD.repo)}`;return path?`${root}/${path}`:root;}
async function request(path,options={}){
  if(!token) throw new ApiError(401,'Sesión cerrada.');
  const target=path.startsWith('/user') ? `${API}/user` : endpoint(path);
  const response=await fetch(target,{...options,redirect:'error',cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',headers:{'Accept':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','Authorization':`Bearer ${token}`,...options.headers}});
  if(!response.ok){
    const retry=response.headers.get('Retry-After');
    const messages={401:'Token inválido o vencido.',403:'Acceso denegado, permiso insuficiente o límite de GitHub.',404:'Repositorio o archivo no encontrado.',409:'Conflicto: otra persona modificó el archivo.',422:'GitHub rechazó el cambio; puede existir un conflicto.',429:'Límite de solicitudes de GitHub.'};
    throw new ApiError(response.status,messages[response.status] || (response.status >= 500 ? 'GitHub no está disponible. Reintenta más tarde.' : 'No se pudo completar la operación.'),retry);
  }
  return response.json();
}
export function logout(){token=null;}
export async function login(value){
  token=value;
  try{
    const user=await request('/user');
    const repository=await request('');
    if(repository.full_name?.toLowerCase() !== `${BUILD.owner}/${BUILD.repo}`.toLowerCase()) throw new ApiError(404,'El repositorio no coincide.');
    if(repository.permissions?.push===false) throw new ApiError(403,'El token no tiene permiso de escritura informado para este repositorio.');
    const files={};
    for(const name of Object.keys(JSON_PATHS)) files[name]=await read(name);
    return {user:user.login,repository:repository.full_name,permissions:repository.permissions || null,files};
  }catch(error){logout();throw error;}
}
export async function read(name){
  if(!Object.hasOwn(JSON_PATHS,name)) throw new Error('Ruta no permitida');
  const data=await request(`contents/${JSON_PATHS[name]}?ref=${encodeURIComponent(BUILD.branch)}`);
  if(data.type !== 'file' || data.encoding !== 'base64' || data.size >= 1000000 || !data.sha) throw new Error('Archivo inválido o demasiado grande.');
  return {data:JSON.parse(decodeBase64(data.content)),sha:data.sha};
}
export async function write(name,data,sha,message){
  if(!Object.hasOwn(JSON_PATHS,name) || !sha) throw new Error('Ruta o SHA no permitido');
  const result=await request(`contents/${JSON_PATHS[name]}`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({message,content:encodeBase64(JSON.stringify(data,null,2)+'\n'),sha,branch:BUILD.branch})});
  return {sha:result.content?.sha,commit:result.commit?.sha};
}
export async function runs(){return request(`actions/workflows/deploy.yml/runs?branch=${encodeURIComponent(BUILD.branch)}&per_page=30`);}
export async function images(){
  try {const list=await request(`contents/src/assets/img?ref=${encodeURIComponent(BUILD.branch)}`);return Array.isArray(list)?list.filter(x=>x.type==='file' && /\.(png|jpe?g|webp)$/i.test(x.name)).map(x=>x.name):[];}
  catch(error){if(error.status===404)return [];throw error;}
}
export async function uploadImage(file){
  const ext={ 'image/png':'png','image/jpeg':'jpg','image/webp':'webp'}[file.type];
  if(!ext || file.size>1048576 || file.size===0) throw new Error('Usa PNG, JPEG o WebP de hasta 1 MiB.');
  const bytes=new Uint8Array(await file.arrayBuffer());
  const png=bytes.length>8 && [137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v);
  const jpg=bytes.length>3 && bytes[0]===255 && bytes[1]===216 && bytes[2]===255;
  const webp=bytes.length>12 && decoder.decode(bytes.slice(0,4))==='RIFF' && decoder.decode(bytes.slice(8,12))==='WEBP';
  if(!(png||jpg||webp) || (file.type==='image/png'&&!png) || (file.type==='image/jpeg'&&!jpg) || (file.type==='image/webp'&&!webp)) throw new Error('El contenido de imagen no coincide con el formato.');
  const bitmap=await createImageBitmap(file);
  const ratio=bitmap.width/bitmap.height;bitmap.close();
  if(ratio<0.75 || ratio>2.5) throw new Error('El logo debe tener proporción ancho/alto entre 0.75 y 2.5.');
  const name=`gcs-${crypto.randomUUID()}.${ext}`;
  let binary='';for(const b of bytes)binary+=String.fromCharCode(b);
  const result=await request(`contents/src/assets/img/${name}`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({message:'GCS empleos: agregar imagen autorizada',content:btoa(binary),branch:BUILD.branch})});
  return {path:`src/assets/img/${name}`,sha:result.content?.sha,commit:result.commit?.sha};
}
