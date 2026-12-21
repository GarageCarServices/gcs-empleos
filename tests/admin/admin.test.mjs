import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {validateAll,effective,state,whatsappUrl} from '../../src/admin/validation.js';
import * as mock from '../../src/admin/mock-api.js';
import {encodeBase64,decodeBase64,login,logout,read,write,ApiError} from '../../src/admin/github-api.js';
import {territorio} from '../../src/admin/territorio.js';

const root=new URL('../../',import.meta.url);
const data=name=>JSON.parse(fs.readFileSync(new URL(`data/${name}.json`,root),'utf8'));

test('herencia, vencimiento y WhatsApp codificado',()=>{
  const company=data('empresa'),job=data('vacantes').jobs[0];
  company.contact.whatsappEnabled=true;company.contact.whatsappNumber='50312345678';company.contact.formUrl=null;
  job.title='Mecánico & diagnóstico';
  job.application.formUrl=null;job.application.whatsappNumber='50312345678';job.application.whatsappEnabled=null;job.application.whatsappMessage='Aplicar a {title}';
  assert.equal(effective(job,company).application.whatsappNumber,'50312345678');
  assert.match(whatsappUrl(job,company),/^https:\/\/wa\.me\/50312345678\?text=/);
  assert.match(whatsappUrl(job,company),/%26/);
  job.application.whatsappEnabled=false;assert.equal(whatsappUrl(job,company),null);
  job.status='active';job.validThrough='2026-01-01T00:00:00-06:00';
  assert.equal(state(job,new Date('2026-01-01T06:00:00Z')),'expired');
});

test('validación bloquea canales desactivados y enlaces inseguros',()=>{
  const company=data('empresa'),config=data('configuracion'),vacancies=data('vacantes');
  config.siteUrl='https://ejemplo.github.io/gcs-empleos/';
  const job=vacancies.jobs[0];Object.assign(job,{status:'active',datePosted:'2026-01-01',summary:'Real',responsibilities:['Función'],education:'No se exige',experience:'No se exige',schedule:'Horario confirmado'});
  company.contact.formUrl=null;job.application.formUrl=null;job.application.formEnabled=false;job.application.whatsappEnabled=false;
  const errors=validateAll(company,config,vacancies,{now:new Date('2026-02-01T12:00:00-06:00')});
  assert.ok(errors.some(e=>e.path.endsWith('.application')));
  job.application.formUrl='javascript:alert(1)';
  assert.ok(validateAll(company,config,vacancies,{now:new Date('2026-02-01T12:00:00-06:00')}).some(e=>e.path.endsWith('.application.formUrl')));
});

test('simulación conserva SHA y detecta conflictos sin credenciales',async()=>{
  const fixture={empresa:data('empresa'),configuracion:data('configuracion'),vacantes:data('vacantes')};
  const previousFetch=globalThis.fetch;
  globalThis.fetch=async()=>({ok:true,json:async()=>structuredClone(fixture)});
  try{
    const session=await mock.login();assert.equal(session.files.vacantes.sha,'mock-1');
    const changed=structuredClone(session.files.vacantes.data);changed.jobs[0].title='Mecánico de prueba';
    const result=await mock.write('vacantes',changed,'mock-1');assert.equal(result.sha,'mock-2');
    assert.equal((await mock.read('vacantes')).data.jobs[0].title,'Mecánico de prueba');
    await assert.rejects(mock.write('vacantes',changed,'mock-1'),e=>e.status===409);
    mock.logout();await assert.rejects(mock.read('vacantes'));
  }finally{globalThis.fetch=previousFetch;}
});

test('GitHub API usa host fijo, SHA y UTF-8 sin persistir token',async()=>{
  const secret='token-de-prueba';const requests=[];const previousFetch=globalThis.fetch;
  globalThis.fetch=async(url,options)=>{
    requests.push({url,options});
    if(url.endsWith('/user'))return {ok:true,json:async()=>({login:'admin-fixture'})};
    if(url.endsWith('/repos/null/null'))return {ok:true,json:async()=>({full_name:'null/null',permissions:{push:true}})};
    if(options.method==='PUT')return {ok:true,json:async()=>({content:{sha:'nuevo-sha'},commit:{sha:'commit-sha'}})};
    const name=url.includes('empresa.json')?'empresa':url.includes('configuracion.json')?'configuracion':'vacantes';
    const text=JSON.stringify(data(name));
    return {ok:true,json:async()=>({type:'file',encoding:'base64',size:text.length,sha:'viejo-sha',content:encodeBase64(text)})};
  };
  try{
    const session=await login(secret);assert.equal(session.user,'admin-fixture');
    const result=await write('vacantes',{schemaVersion:1,jobs:[{title:'Niñez 🚗'}]},'viejo-sha','GCS empleos: prueba');
    assert.equal(result.commit,'commit-sha');
    const body=JSON.parse(requests.at(-1).options.body);assert.equal(JSON.parse(decodeBase64(body.content)).jobs[0].title,'Niñez 🚗');
    assert.ok(requests.every(x=>x.url.startsWith('https://api.github.com/')));
    assert.ok(requests.every(x=>x.options.redirect==='error'&&x.options.cache==='no-store'&&x.options.credentials==='omit'));
    assert.ok(requests.every(x=>!x.url.includes(secret)));
    logout();await assert.rejects(read('vacantes'),e=>e.status===401);
  }finally{logout();globalThis.fetch=previousFetch;}
});

test('panel evita HTML dinámico, almacenamiento persistente y usa controles nativos de fecha/hora',()=>{
  const script=fs.readFileSync(new URL('../../src/admin/admin.js',import.meta.url),'utf8');
  const api=fs.readFileSync(new URL('../../src/admin/github-api.js',import.meta.url),'utf8');
  const html=fs.readFileSync(new URL('../../src/admin/index.html',import.meta.url),'utf8');
  assert.doesNotMatch(script,/innerHTML|localStorage|sessionStorage|indexedDB|eval\(/);
  assert.doesNotMatch(api,/localStorage|sessionStorage|indexedDB/);
  assert.match(html,/Content-Security-Policy/);
  assert.match(html,/id="datePostedDate"[^>]*type="date"/);
  assert.match(html,/id="validThroughDate"[^>]*type="date"/);
  assert.match(html,/id="validThroughTime"[^>]*type="time"/);
});

test('catálogo territorial cubre la ubicación publicada y los 262 distritos',()=>{
  const departments=Object.values(territorio);
  assert.equal(departments.length,14);
  assert.equal(departments.reduce((count,municipalities)=>count+Object.keys(municipalities).length,0),44);
  assert.equal(departments.reduce((count,municipalities)=>count+Object.values(municipalities).reduce((sum,districts)=>sum+districts.length,0),0),262);
  const {addressRegion,addressLocality}=data('empresa').location;
  assert.ok(Object.values(territorio[addressRegion]).some(districts=>districts.includes(addressLocality)));
  const html=fs.readFileSync(new URL('../../src/admin/index.html',import.meta.url),'utf8');
  assert.doesNotMatch(html,/repoIdentity|sessionIdentity|name="addressCountry"/);
});
