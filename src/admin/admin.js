import {BUILD} from './build-config.js';
import {validateAll,effective,state,whatsappUrl,siteUrl,https,LOCATION_KEYS,APP_KEYS} from './validation.js';

const $=id=>document.getElementById(id);
const clone=value=>structuredClone(value);
let api=null, docs=null, sha=null, editingId=null, isNew=false, originalForm='', busy=false, idleTimer=null, lastCommit=null, conflictName=null;
const idleMs=15*60*1000;
const names={draft:'Borrador',active:'Activa',expired:'Vencida',closed:'Cerrada'};
const formValue=(form,name)=>form.elements.namedItem(name).value;
const setValue=(form,name,value)=>{form.elements.namedItem(name).value=value??'';};
const nullable=value=>value.trim()?value.trim():null;
const lines=value=>value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
function setStatus(message){$('globalStatus').textContent=message;$('loginStatus').textContent=message;}
function setErrors(id,errors){$(id).textContent=errors.map(e=>typeof e==='string'?e:`${e.path}: ${e.message}`).join('\n');}
function nowLocal(){return new Date(Date.now()-6*3600000).toISOString().slice(0,19)+'-06:00';}
function resetIdle(){if(!docs)return;clearTimeout(idleTimer);idleTimer=setTimeout(()=>{endSession();$('loginView').hidden=false;setStatus('Sesión cerrada por inactividad.');},idleMs);}
function endSession(){api?.logout();docs=null;sha=null;editingId=null;lastCommit=null;clearTimeout(idleTimer);$('appView').hidden=true;$('loginView').hidden=false;$('token').value='';$('logout').hidden=true;}
function setBusy(value){busy=value;document.querySelectorAll('#appView button').forEach(button=>button.disabled=value);}
function dirty(){return !$('editor').hidden && originalForm!==JSON.stringify(collectJob());}
function leaveEditor(){return !dirty() || confirm('Hay cambios sin guardar. ¿Quieres descartarlos?');}
function showTab(name){for(const id of ['jobs','company','publish']){$(`${id}Panel`).hidden=id!==name;}document.querySelectorAll('[data-tab]').forEach(button=>{if(button.dataset.tab===name)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');});if(name==='publish')refreshRuns();}
function jobBase(){return {id:'',slug:'',status:'draft',title:'',openings:null,datePosted:null,validThrough:null,updatedAt:null,employmentType:null,workMode:'presencial',location:null,summary:null,responsibilities:[],education:null,experience:null,skills:[],schedule:null,conditions:[],benefits:[],salary:null,application:{formEnabled:null,formUrl:null,whatsappEnabled:null,whatsappNumber:null,whatsappMessage:null},directApply:null};}
function populateJob(job){
  const f=$('jobForm');
  for(const key of ['id','slug','title','openings','datePosted','validThrough','employmentType','summary','education','experience','schedule'])setValue(f,key,job[key]);
  for(const key of ['responsibilities','skills','conditions','benefits'])setValue(f,key,(job[key]||[]).join('\n'));
  for(const key of LOCATION_KEYS)setValue(f,key,job.location?.[key]);
  for(const key of APP_KEYS){const value=job.application?.[key];setValue(f,key,key.endsWith('Enabled')?(value===null||value===undefined?'inherit':String(value)):value);}
  setValue(f,'salaryMode',job.salary?(job.salary.value!=null?'value':'range'):'none');
  setValue(f,'salaryUnit',job.salary?.unitText||'MONTH');
  setValue(f,'salaryValue',job.salary?.value);setValue(f,'salaryMin',job.salary?.minValue);setValue(f,'salaryMax',job.salary?.maxValue);
  f.elements.namedItem('directApply').checked=job.directApply===true;
  $('channelsConfirmed').checked=false;
  f.elements.namedItem('id').readOnly=!isNew;f.elements.namedItem('slug').readOnly=!isNew;
  f.elements.namedItem('datePosted').readOnly=!isNew && job.status!=='draft';
  setErrors('fieldErrors',[]);$('previewBox').hidden=true;updateInheritance();
  originalForm=JSON.stringify(collectJob());
}
function collectJob(){
  const f=$('jobForm');const prior=editingId?docs.vacantes.jobs.find(j=>j.id===editingId):null;
  const job={...(prior?clone(prior):jobBase())};
  for(const key of ['id','slug','title'])job[key]=formValue(f,key).trim();
  job.openings=formValue(f,'openings')?Number(formValue(f,'openings')):null;
  for(const key of ['datePosted','validThrough','employmentType','summary','education','experience','schedule'])job[key]=nullable(formValue(f,key));
  for(const key of ['responsibilities','skills','conditions','benefits'])job[key]=lines(formValue(f,key));
  const loc={};for(const key of LOCATION_KEYS){const v=nullable(formValue(f,key));if(v!==null)loc[key]=v;}job.location=Object.keys(loc).length?loc:null;
  const app={};for(const key of APP_KEYS){const v=formValue(f,key);app[key]=key.endsWith('Enabled')?(v==='inherit'?null:v==='true'):nullable(v);}job.application=app;
  const mode=formValue(f,'salaryMode');const unitText=formValue(f,'salaryUnit');
  job.salary=mode==='value'?{currency:'USD',unitText,value:Number(formValue(f,'salaryValue'))}:mode==='range'?{currency:'USD',unitText,minValue:Number(formValue(f,'salaryMin')),maxValue:Number(formValue(f,'salaryMax'))}:null;
  job.directApply=f.elements.namedItem('directApply').checked?true:null;
  return job;
}
function updateInheritance(){
  if(!docs)return;
  const job=collectJob();const result=effective(job,docs.empresa);
  $('locationInheritance').textContent=`Ubicación efectiva: ${result.location.addressLocality||'pendiente'}, ${result.location.addressRegion||'pendiente'}.`;
  const app=result.application;
  $('applicationInheritance').textContent=`Formulario: ${app.formEnabled?'habilitado':'deshabilitado'} (${job.application.formEnabled===null?'heredado':'propio'}). WhatsApp: ${app.whatsappEnabled?'habilitado':'deshabilitado'} (${job.application.whatsappEnabled===null?'heredado':'propio'}). ${app.formUrl?'URL de formulario configurada.':'URL de formulario pendiente.'} ${app.whatsappNumber?'Número de WhatsApp configurado.':'Número de WhatsApp pendiente.'}`;
}
function openJob(id){
  if(!leaveEditor())return;
  editingId=id;isNew=id===null;
  const job=id===null?jobBase():docs.vacantes.jobs.find(j=>j.id===id);
  if(!job)return;
  $('editorTitle').textContent=id===null?'Nueva vacante':`Editar: ${job.title}`;
  $('editor').hidden=false;populateJob(job);$('editor').scrollIntoView({block:'start'});
}
function renderJobs(){
  const container=$('jobList');container.replaceChildren();
  const filter=$('filterJobs').value;const query=$('searchJobs').value.toLocaleLowerCase('es-SV');
  const counts={draft:0,active:0,expired:0,closed:0};docs.vacantes.jobs.forEach(j=>counts[state(j)]++);
  $('jobCounts').textContent=`${counts.active} activas · ${counts.draft} borradores · ${counts.expired} vencidas · ${counts.closed} cerradas`;
  for(const job of docs.vacantes.jobs){const status=state(job);if(filter!=='all'&&status!==filter)continue;if(query&&!`${job.title} ${job.id}`.toLocaleLowerCase('es-SV').includes(query))continue;
    const row=document.createElement('div');row.className='job-item';const info=document.createElement('div');const title=document.createElement('strong');title.textContent=job.title;const detail=document.createElement('p');detail.textContent=`${job.id} · ${job.slug} · `;const badge=document.createElement('span');badge.className=`badge ${status}`;badge.textContent=names[status];detail.append(badge);info.append(title,detail);const button=document.createElement('button');button.type='button';button.className='secondary';button.textContent='Editar';button.addEventListener('click',()=>openJob(job.id));row.append(info,button);container.append(row);
  }
  if(!container.childElementCount){const p=document.createElement('p');p.textContent='No hay vacantes con estos filtros.';container.append(p);}
}
function renderCompany(){
  const f=$('companyForm'),c=docs.empresa;
  for(const key of ['name','sameAs','logoPath'])setValue(f,key,c.organization[key]);
  for(const key of LOCATION_KEYS)setValue(f,key,c.location[key]);
  for(const key of ['email','formUrl','whatsappNumber','whatsappMessage'])setValue(f,key,c.contact[key]);
  for(const key of ['facebook','instagram'])setValue(f,key,c.socialLinks[key]);
  f.elements.namedItem('formEnabled').checked=c.contact.formEnabled;f.elements.namedItem('whatsappEnabled').checked=c.contact.whatsappEnabled;
}
function collectCompany(){
  const f=$('companyForm'),c=clone(docs.empresa);
  c.organization.name=formValue(f,'name').trim();c.organization.sameAs=nullable(formValue(f,'sameAs'));c.organization.logoPath=nullable(formValue(f,'logoPath'));
  for(const key of LOCATION_KEYS)c.location[key]=nullable(formValue(f,key));
  for(const key of ['email','formUrl','whatsappNumber','whatsappMessage'])c.contact[key]=nullable(formValue(f,key));
  c.contact.formEnabled=f.elements.namedItem('formEnabled').checked;c.contact.whatsappEnabled=f.elements.namedItem('whatsappEnabled').checked;
  for(const key of ['facebook','instagram'])c.socialLinks[key]=nullable(formValue(f,key));
  return c;
}
function renderPublish(){const f=$('publishForm');setValue(f,'siteUrl',docs.configuracion.siteUrl);setValue(f,'googleSiteVerification',docs.configuracion.googleSiteVerification);const link=$('sitemapLink');if(docs.configuracion.siteUrl){link.href=docs.configuracion.siteUrl+'sitemap.xml';link.hidden=false;}else link.hidden=true;}
function showApp(login){
  docs=Object.fromEntries(Object.entries(login.files).map(([key,value])=>[key,value.data]));
  sha=Object.fromEntries(Object.entries(login.files).map(([key,value])=>[key,value.sha]));
  $('loginView').hidden=true;$('appView').hidden=false;$('logout').hidden=false;
  $('sessionIdentity').textContent=`${login.user} · ${login.repository}${login.permissions?.push===false?' · Sin permiso de escritura informado':''}`;
  renderJobs();renderCompany();renderPublish();loadImages();resetIdle();
}
async function loadImages(){try{const names=await api.images();const select=$('companyForm').elements.namedItem('logoPath');const current=docs.empresa.organization.logoPath;select.replaceChildren(new Option('Sin logo',''));for(const name of names)select.add(new Option(name,`src/assets/img/${name}`));if(current && ![...select.options].some(option=>option.value===current))select.add(new Option(current.split('/').at(-1),current));select.value=current||'';}catch{setStatus('No se pudo listar imágenes; puedes continuar sin cambiar el logo.');}}
function errorText(error){return error.retryAfter?`${error.message} Reintenta en ${error.retryAfter} segundos.`:error.message||'Error inesperado.';}
function checkedDocs(name,candidate){const next={...docs,[name]:candidate};const hasOpen=next.vacantes.jobs.some(job=>state(job)==='active');return validateAll(next.empresa,next.configuracion,next.vacantes,{preview:!hasOpen});}
async function save(name,candidate,message){
  if(busy)return false;setBusy(true);setStatus('Comprobando datos actuales…');
  try{
    for(const other of ['empresa','configuracion','vacantes'])if(other!==name){const latest=await api.read(other);docs[other]=latest.data;sha[other]=latest.sha;}
    const errors=checkedDocs(name,candidate);if(errors.length){setErrors(name==='vacantes'?'fieldErrors':name==='empresa'?'companyErrors':'publishErrors',errors);setStatus('Corrige los campos señalados.');return false;}
    if(conflictName===name){if(!confirm('El archivo cambió en GitHub. Ya se cargó la versión reciente. ¿Quieres aplicar tu edición sobre esa versión?'))return false;conflictName=null;}
    const result=await api.write(name,candidate,sha[name],message);
    docs[name]=candidate;sha[name]=result.sha;lastCommit=result.commit;setStatus(BUILD.mode==='mock'?'Cambios guardados en la simulación local.':'Cambios guardados en GitHub; publicación pendiente.');renderJobs();renderCompany();renderPublish();return true;
  }catch(error){
    if(error.status===409||error.status===422){
      try{const remote=await api.read(name);const local=docs[name];docs[name]=remote.data;sha[name]=remote.sha;conflictName=name;
        const changed=name==='vacantes'?`IDs en la versión remota: ${remote.data.jobs.map(j=>j.id).join(', ')}.`:`Claves modificadas: ${Object.keys(remote.data).filter(k=>JSON.stringify(remote.data[k])!==JSON.stringify(local[k])).join(', ')}.`;
        setStatus(`Conflicto detectado. ${changed} Revisa la edición y vuelve a guardar para confirmar.`);
      }catch{setStatus('Conflicto: no se pudo cargar la versión reciente. Recarga el panel.');}
    }else setStatus(errorText(error));return false;
  }finally{setBusy(false);}
}
async function saveJob(operation){
  if(busy)return;
  let job=collectJob();
  if(operation==='delete'){
    if(isNew)return;
    const answer=prompt(`Para eliminar ${editingId}, escribe exactamente su ID:`);if(answer!==editingId)return;
    const next=clone(docs.vacantes);next.jobs=next.jobs.filter(j=>j.id!==editingId);
    if(await save('vacantes',next,`GCS empleos: eliminar vacante ${editingId}`)){$('editor').hidden=true;editingId=null;originalForm='';}return;
  }
  if(operation==='publish'||operation==='reactivate'){
    if(!$('channelsConfirmed').checked){setErrors('fieldErrors',['Confirma que los canales de postulación funcionan.']);return;}
    if(!confirm(operation==='publish'?`¿Publicar la convocatoria ${job.id} con su fecha original indicada?`:`¿Reactivar la misma convocatoria ${job.id} conservando su fecha original?`))return;
    job.status='active';
  }else if(operation==='close'){
    if(!confirm(`¿Cerrar la convocatoria ${job.id}? Su página dejará de publicarse tras el despliegue.`))return;job.status='closed';
  }
  const next=clone(docs.vacantes);const index=editingId?next.jobs.findIndex(j=>j.id===editingId):-1;
  if(index>=0 && next.jobs[index].status!=='draft' && job.datePosted!==next.jobs[index].datePosted){setErrors('fieldErrors',['La fecha original de una convocatoria publicada no puede cambiar.']);return;}
  if(index>=0){const old=next.jobs[index];job.status=operation==='save'?old.status:job.status;const before={...old,updatedAt:null};const after={...job,updatedAt:null};job.updatedAt=JSON.stringify(before)===JSON.stringify(after)?old.updatedAt:nowLocal();next.jobs[index]=job;}
  else{job.status=operation==='save'?'draft':job.status;job.updatedAt=nowLocal();next.jobs.push(job);}
  const errors=checkedDocs('vacantes',next);if(errors.length){setErrors('fieldErrors',errors);return;}
  if(await save('vacantes',next,`GCS empleos: ${operation==='close'?'cerrar':operation==='publish'?'publicar':operation==='reactivate'?'reactivar':'actualizar'} vacante ${job.id}`)){
    editingId=job.id;isNew=false;populateJob(job);$('editorTitle').textContent=`Editar: ${job.title}`;
  }
}
function duplicateJob(){if(!leaveEditor())return;const original=collectJob();editingId=null;isNew=true;const copy={...original,id:'',slug:'',status:'draft',datePosted:null,validThrough:null,updatedAt:null};$('editorTitle').textContent='Duplicar como nueva convocatoria';populateJob(copy);setStatus('Asigna un ID y una URL nuevos. Confirma la fecha real antes de publicar.');}
function previewJob(){
  const job=collectJob(),box=$('previewBox');box.replaceChildren();const title=document.createElement('h3');title.textContent=`Vista local · ${job.title||'Título pendiente'}`;box.append(title);
  const details=[['Empresa',docs.empresa.organization.name],['Ubicación',Object.values(effective(job,docs.empresa).location).filter(Boolean).join(', ')],['Fecha original',job.datePosted||'Pendiente'],['Descripción',job.summary||'Pendiente'],['Funciones',job.responsibilities.join('; ')||'Pendientes'],['Estudios',job.education||'Pendientes'],['Experiencia',job.experience||'Pendiente'],['Horario',job.schedule||'Pendiente'],['Formulario',effective(job,docs.empresa).application.formEnabled&&https(effective(job,docs.empresa).application.formUrl)?'Configurado':'No disponible'],['WhatsApp',whatsappUrl(job,docs.empresa)?'Configurado':'No disponible']];
  for(const [key,value] of details){const p=document.createElement('p');const strong=document.createElement('strong');strong.textContent=`${key}: `;p.append(strong,document.createTextNode(value));box.append(p);}box.hidden=false;box.scrollIntoView({block:'start'});
}
async function saveCompany(){
  let candidate=collectCompany();const file=$('logoUpload').files[0];
  if(file){if(!confirm('¿Subir esta imagen autorizada al repositorio y usarla como logo?'))return;
    try{setBusy(true);const result=await api.uploadImage(file);candidate.organization.logoPath=result.path;const select=$('companyForm').elements.namedItem('logoPath');select.add(new Option(result.path.split('/').at(-1),result.path));select.value=result.path;$('logoUpload').value='';setStatus('Imagen subida. Guardando su referencia…');}catch(error){setStatus(errorText(error));return;}finally{setBusy(false);}}
  const errors=checkedDocs('empresa',candidate);if(errors.length){setErrors('companyErrors',errors);if(file)setStatus('La imagen se subió, pero su referencia aún no se guardó. Selecciónala y reintenta.');return;}
  const success=await save('empresa',candidate,'GCS empleos: actualizar datos generales');if(success)loadImages();else if(file)setStatus('La imagen se subió, pero la referencia no se guardó. Reintenta seleccionando la imagen.');
}
async function savePublication(){
  const f=$('publishForm'),candidate=clone(docs.configuracion),old=candidate.siteUrl;
  candidate.siteUrl=nullable(formValue(f,'siteUrl'));candidate.googleSiteVerification=nullable(formValue(f,'googleSiteVerification'));
  if(candidate.siteUrl && !siteUrl(candidate.siteUrl)){setErrors('publishErrors',['URL pública HTTPS inválida.']);return;}
  if(candidate.siteUrl && BUILD.owner && new URL(candidate.siteUrl).hostname.endsWith('github.io')){
    const expected=`https://${BUILD.owner}.github.io/${BUILD.repo}/`;
    if(candidate.siteUrl.toLowerCase()!==expected.toLowerCase()){setErrors('publishErrors',[`La URL debe coincidir con ${expected}`]);return;}
  }
  if(candidate.siteUrl!==old){const typed=prompt('Cambiar la URL modifica canonical y sitemap. Escribe la URL nueva completa para confirmar:');if(typed!==candidate.siteUrl)return;}
  const errors=checkedDocs('configuracion',candidate);if(errors.length){setErrors('publishErrors',errors);return;}
  await save('configuracion',candidate,'GCS empleos: actualizar configuración pública');
}
async function refreshRuns(){
  if(!docs||BUILD.mode==='mock'){$('deploymentStatus').textContent='Simulación local: no hay despliegues.';return;}
  try{const result=await api.runs();const runs=result.workflow_runs||[];let run=lastCommit?runs.find(r=>r.head_sha===lastCommit):runs[0];
    if(!run){$('deploymentStatus').textContent=lastCommit?'El commit guardado aún no tiene una ejecución localizada.':'No hay ejecuciones recientes.';$('runLink').hidden=true;return;}
    const label=run.status==='queued'?'En cola':run.status==='in_progress'?'En ejecución':run.conclusion==='success'?'Exitoso':run.conclusion==='failure'?'Fallido':run.conclusion==='cancelled'?'Cancelado':run.status;
    $('deploymentStatus').textContent=`${lastCommit?'Ejecución del commit guardado':'Última ejecución visible'}: ${label}. ${run.created_at||''}`;
    if(run.html_url?.startsWith(`https://github.com/${BUILD.owner}/${BUILD.repo}/actions/`)){$('runLink').href=run.html_url;$('runLink').hidden=false;}else $('runLink').hidden=true;
  }catch(error){$('deploymentStatus').textContent=`Estado desconocido. ${errorText(error)}`;$('runLink').href=`https://github.com/${BUILD.owner}/${BUILD.repo}/actions`;$('runLink').hidden=false;}
}
async function start(){
  $('repoIdentity').textContent=BUILD.mode==='mock'?'Simulación local · sin credenciales':`${BUILD.owner}/${BUILD.repo} · rama ${BUILD.branch}`;
  $('mockHint').hidden=BUILD.mode!=='mock';
  if(BUILD.mode==='mock'){$('tokenLabel').hidden=true;$('token').hidden=true;$('token').required=false;$('loginButton').textContent='Ingresar a simulación';}
  api=BUILD.mode==='mock'?await import('./mock-api.js'):await import('./github-api.js');
  $('loginForm').addEventListener('submit',async event=>{event.preventDefault();if(busy)return;const token=$('token').value;$('token').value='';setStatus('Verificando acceso…');try{const result=await api.login(token);showApp(result);setStatus(BUILD.mode==='mock'?'Simulación local lista.':'Datos cargados. Una lectura pública no confirma permiso de escritura.');}catch(error){setStatus(errorText(error));}});
  $('logout').addEventListener('click',endSession);
  document.addEventListener('pointerdown',resetIdle);document.addEventListener('keydown',resetIdle);
  document.querySelectorAll('[data-tab]').forEach(button=>button.addEventListener('click',()=>showTab(button.dataset.tab)));
  $('newJob').addEventListener('click',()=>openJob(null));$('cancelEdit').addEventListener('click',()=>{if(leaveEditor()){$('editor').hidden=true;editingId=null;}});
  $('searchJobs').addEventListener('input',renderJobs);$('filterJobs').addEventListener('change',renderJobs);
  $('jobForm').addEventListener('input',updateInheritance);
  $('saveDraft').addEventListener('click',()=>saveJob('save'));$('publishJob').addEventListener('click',()=>saveJob('publish'));$('closeJob').addEventListener('click',()=>saveJob('close'));$('reactivateJob').addEventListener('click',()=>saveJob('reactivate'));$('deleteJob').addEventListener('click',()=>saveJob('delete'));$('duplicateJob').addEventListener('click',duplicateJob);$('previewJob').addEventListener('click',previewJob);
  $('saveCompany').addEventListener('click',saveCompany);$('savePublish').addEventListener('click',savePublication);$('refreshRuns').addEventListener('click',refreshRuns);
  window.addEventListener('beforeunload',event=>{if(dirty()){event.preventDefault();event.returnValue='';}});
}
start();
