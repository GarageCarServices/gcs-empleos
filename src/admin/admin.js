import {BUILD} from './build-config.js';
import {validateAll,effective,state,whatsappUrl,siteUrl,https,LOCATION_KEYS,APP_KEYS,SV_OFFSET} from './validation.js';
import {territorio} from './territorio.js';

const $=id=>document.getElementById(id);
const clone=value=>structuredClone(value);
let api=null, docs=null, sha=null, editingId=null, isNew=false, originalForm='', originalDatePosted=null, busy=false, idleTimer=null, lastCommit=null, conflictName=null;
const idleMs=15*60*1000;
const names={draft:'Borrador',active:'Activa',expired:'Vencida',closed:'Cerrada'};
const employmentLabels={FULL_TIME:'Tiempo completo',PART_TIME:'Medio tiempo',CONTRACTOR:'Por contrato',TEMPORARY:'Temporal',INTERN:'Pasantía',VOLUNTEER:'Voluntariado',PER_DIEM:'Por día',OTHER:'Otro'};
const unitLabels={HOUR:'hora',DAY:'día',WEEK:'semana',MONTH:'mes',YEAR:'año'};
const formValue=(form,name)=>form.elements.namedItem(name).value;
const setValue=(form,name,value)=>{form.elements.namedItem(name).value=value??'';};
const nullable=value=>value.trim()?value.trim():null;
const lines=value=>value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
const listFields=['responsibilities','skills','conditions','benefits'];

function nextIdentity(title=''){
  const stamp=nowLocal().replace(/[-:T]/g,'').slice(0,14);
  let id;
  do{id=`GCS-${stamp}-${crypto.getRandomValues(new Uint16Array(1))[0].toString(16).toUpperCase().padStart(4,'0')}`;}
  while(docs.vacantes.jobs.some(job=>job.id===id));
  return {id,slug:`${slugify(title)||'convocatoria'}-${id.toLowerCase()}`};
}

function fillSelect(select,values,placeholder,value=''){
  select.replaceChildren(new Option(placeholder,''));
  for(const item of values)select.add(new Option(item,item));
  select.value=values.includes(value)?value:'';
}
function setTerritory(form,location,inherit=false){
  const region=form.elements.namedItem('addressRegion');
  const municipality=form.elements.namedItem('municipality');
  const locality=form.elements.namedItem('addressLocality');
  fillSelect(region,Object.keys(territorio),inherit?'Heredar de la empresa':'Selecciona departamento',location?.addressRegion);
  const municipalities=territorio[region.value]||{};
  const chosen=Object.keys(municipalities).find(name=>municipalities[name].includes(location?.addressLocality));
  fillSelect(municipality,Object.keys(municipalities),inherit?'Heredar de la empresa':'Selecciona municipio',chosen);
  fillSelect(locality,municipalities[municipality.value]||[],inherit?'Heredar de la empresa':'Selecciona distrito',location?.addressLocality);
}
function territoryChanged(form,field,inherit){
  const region=form.elements.namedItem('addressRegion');
  const municipality=form.elements.namedItem('municipality');
  const locality=form.elements.namedItem('addressLocality');
  if(field==='addressRegion'){
    fillSelect(municipality,Object.keys(territorio[region.value]||{}),inherit?'Heredar de la empresa':'Selecciona municipio');
    fillSelect(locality,[],inherit?'Heredar de la empresa':'Selecciona distrito');
  }else if(field==='municipality')fillSelect(locality,territorio[region.value]?.[municipality.value]||[],inherit?'Heredar de la empresa':'Selecciona distrito');
  if(form.id==='jobForm')updateInheritance();
}
function listEditor(form,key,items){
  const textarea=form.elements.namedItem(key);
  const field=textarea.closest('.list-field');
  let editor=textarea.nextElementSibling;
  if(!editor?.classList.contains('list-editor')){
    editor=document.createElement('div');editor.className='list-editor';editor.setAttribute('role','group');editor.setAttribute('aria-label',field.querySelector('span').textContent.trim());
    textarea.after(editor);textarea.hidden=true;
  }
  editor.replaceChildren();
  const rows=document.createElement('div');rows.className='list-rows';editor.append(rows);
  const add=(value='')=>{
    const row=document.createElement('div');row.className='list-row';
    const input=document.createElement('input');input.type='text';input.value=value;input.setAttribute('aria-label',`${field.querySelector('span').textContent.trim()}, elemento ${rows.children.length+1}`);
    const remove=document.createElement('button');remove.type='button';remove.className='secondary small-btn';remove.textContent='Quitar';
    remove.addEventListener('click',()=>{row.remove();updateInheritance();});
    input.addEventListener('input',updateInheritance);row.append(input,remove);rows.append(row);
    if(!value)input.focus();
  };
  for(const value of items)add(value);
  const button=document.createElement('button');button.type='button';button.className='secondary small-btn';button.textContent='Añadir elemento';button.addEventListener('click',()=>add());editor.append(button);
}
function listValues(form,key){return [...form.elements.namedItem(key).nextElementSibling.querySelectorAll('.list-row input')].map(input=>input.value.trim()).filter(Boolean);}
function territoryError(form,inherit=false){
  const region=formValue(form,'addressRegion'),municipality=formValue(form,'municipality'),district=formValue(form,'addressLocality');
  if(inherit && !region && !municipality && !district)return null;
  if(!region || !municipality || !district || !territorio[region]?.[municipality]?.includes(district))return 'Selecciona un departamento, municipio y distrito válidos de El Salvador.';
  return null;
}
function buildAiPrompt(job){
  const salary=job.salary.value!=null
    ?{currency:'USD',unitText:job.salary.unitText,value:job.salary.value}
    :{currency:'USD',unitText:job.salary.unitText,minValue:job.salary.minValue,maxValue:job.salary.maxValue};
  const confirmed={title:job.title,initialDescription:job.summary,salary};
  const reference={
    title:'Mecánico automotriz',
    summary:'GCS busca a una persona para apoyar el mantenimiento, diagnóstico y reparación de vehículos, con atención cuidadosa al cliente.',
    responsibilities:[
      'Realizar mantenimiento preventivo y correctivo de vehículos.',
      'Diagnosticar fallas y efectuar reparaciones según el servicio requerido.',
      'Mantener ordenada y limpia su área de trabajo.'
    ],
    education:'Bachillerato o Técnico en mecánica automotriz.',
    experience:'Experiencia práctica en mecánica automotriz de al menos un año.',
    skills:['Diagnóstico de fallas mecánicas.','Trabajo en equipo.','Atención al cliente.']
  };
  const shape={
    title:job.title,openings:null,employmentType:null,summary:job.summary,
    responsibilities:[],education:null,experience:null,skills:[],schedule:null,
    conditions:[],benefits:[],salary,validThrough:null,
    location:{addressRegion:null,municipality:null,addressLocality:null,streetAddress:null,postalCode:null},
    application:{formEnabled:null,formUrl:null,whatsappEnabled:null,whatsappNumber:null,whatsappMessage:null},
    directApply:null
  };
  return `Actúa como asesor de reclutamiento de Garage Car Services (GCS) en El Salvador. Necesito crear una vacante bien redactada y recibir al final un archivo JSON descargable para importarlo en el panel de empleos. Trabajaremos mediante conversación. No generes el archivo en tu primera respuesta.

INFORMACIÓN INICIAL CONFIRMADA
${JSON.stringify(confirmed,null,2)}
El título y el salario son datos fijos: conserva exactamente el nombre, los importes, los decimales, la moneda USD y el período. initialDescription es un borrador de contenido, no una redacción final. Puedes mejorar su gramática, claridad, orden y estilo sin perder hechos ni introducir afirmaciones falsas.

REFERENCIA DE ESTILO (EXTRACTO ADAPTADO DE LA VACANTE ACTUAL)
${JSON.stringify(reference,null,2)}
Úsala solo para apreciar estructura, tono y nivel de detalle. No copies sus requisitos, tareas ni condiciones a esta nueva plaza.

ETAPA 1 — CONVERSAR Y PROPONER
En tu primera respuesta haz preguntas concretas y agrupadas, hasta seis, sobre lo necesario para completar bien la oferta: funciones y alcance; estudios, experiencia y habilidades; horario, tipo de jornada y número de plazas; ubicación exacta de la plaza; condiciones y prestaciones; fecha de cierre y canales de postulación. Omite preguntas respondidas por la información inicial. Ofrece propuestas razonables de requisitos, habilidades, responsabilidades y condiciones para que la persona las evalúe; rotúlalas claramente como «propuesta para confirmar». Las condiciones y prestaciones son compromisos del empleador: consúltalas y no las incluyas en el archivo hasta que la persona las confirme. La persona puede aceptar, corregir o dejar un dato pendiente. No presentes una propuesta como hecho confirmado.

ETAPA 2 — REVISIÓN
Con las respuestas, redacta un resumen mejorado y organiza funciones, estudios, experiencia, habilidades, horario, condiciones y beneficios en campos separados. Muestra una vista previa legible, distingue los datos confirmados de los pendientes y pide aprobación explícita. Si hay ambigüedad importante, pregunta de nuevo. Si la persona dice que algo queda pendiente, usa null o [] para ese campo. Incluye condiciones, prestaciones y otros compromisos únicamente si la persona los confirmó. Nunca inventes dirección, salario, enlaces, teléfonos ni fecha de cierre. El salario debe seguir exactamente igual al recibido.

ETAPA 3 — ARCHIVO DESCARGABLE
Solo cuando la persona apruebe la vista previa, crea un archivo real llamado vacante-gcs.json y adjúntalo para descarga mediante la capacidad de archivos de ChatGPT. No sustituyas el archivo por un bloque de código, un enlace ficticio ni una afirmación de que ya existe. Su contenido debe ser exclusivamente un objeto JSON UTF-8 válido. Comprueba que se pueda analizar como JSON antes de entregarlo. Si no tienes capacidad de adjuntar archivos en esta conversación, dilo claramente y ofrece el JSON crudo para que la persona lo guarde manualmente.

CONTRATO PARA EL ARCHIVO
La siguiente estructura tiene los datos iniciales reales y valores vacíos que completarás únicamente con lo aprobado en la conversación:
${JSON.stringify(shape,null,2)}
Conserva exactamente estas claves y sus tipos. title debe quedar igual. Reescribe summary con la versión mejorada aprobada. responsibilities, skills, conditions y benefits son arreglos de frases independientes. education, experience y schedule son textos o null. openings es entero positivo o null. employmentType puede ser FULL_TIME, PART_TIME, CONTRACTOR, TEMPORARY, INTERN, VOLUNTEER, PER_DIEM, OTHER o null. validThrough es una fecha y hora ISO 8601 con zona -06:00 o null. En location, addressRegion es departamento, municipality es municipio vigente y addressLocality es distrito; confirma que coincidan entre sí o deja los tres en null. Deja los campos application en null si se usarán los canales generales del portal. directApply permanece en null salvo confirmación específica. No incluyas id, slug, status, datePosted ni updatedAt: el panel los genera.

Primero inicia la ETAPA 1: pregunta y propone. Espera mis respuestas antes de preparar la vista previa y espera mi aprobación antes de crear el archivo descargable.`;
}
function promptReady(job){
  const form=$('jobForm'),mode=formValue(form,'salaryMode');
  const positive=name=>{const value=formValue(form,name);return value.trim()!==''&&Number.isFinite(Number(value))&&Number(value)>0;};
  const salaryReady=mode==='value'?positive('salaryValue'):mode==='range'&&positive('salaryMin')&&positive('salaryMax')&&Number(formValue(form,'salaryMin'))<=Number(formValue(form,'salaryMax'));
  return Boolean(job.title.trim()&&job.summary?.trim()&&salaryReady);
}
function updatePromptAction(){ $('generatePrompt').disabled=!promptReady(collectJob()); }
function parseImportedJob(data){
  if(!data||typeof data!=='object'||Array.isArray(data))throw new Error('El archivo debe contener un objeto JSON.');
  const allowed=['title','openings','employmentType','summary','responsibilities','education','experience','skills','schedule','conditions','benefits','salary','validThrough','location','application','directApply'];
  const extra=Object.keys(data).filter(key=>!allowed.includes(key));
  if(extra.length)throw new Error(`Campos no admitidos: ${extra.join(', ')}`);
  const job={...jobBase(),...data,...nextIdentity(data.title||''),status:'draft',updatedAt:nowLocal()};
  if(data.salary&&typeof data.salary==='object')job.salary={currency:'USD',...data.salary};
  if(data.location&&typeof data.location==='object'){
    const region=data.location.addressRegion,municipality=data.location.municipality,district=data.location.addressLocality;
    if(region||municipality||district){if(!region||!municipality||!district||!territorio[region]?.[municipality]?.includes(district))throw new Error('La ubicación debe incluir un departamento, municipio y distrito compatibles del catálogo.');}
    job.location={...data.location,addressCountry:'SV'};delete job.location.municipality;
  }
  const errors=validateAll(docs.empresa,docs.configuracion,{schemaVersion:1,jobs:[job]},{preview:true});
  if(errors.length)throw new Error(errors.map(item=>`${item.path}: ${item.message}`).join('\n'));
  return job;
}

function setStatus(message,tone='info'){
  for(const id of ['globalStatus','loginStatus']){
    const el=$(id);
    if(!el)continue;
    el.textContent=message;
    el.hidden=!message;
    el.className=`status-banner tone-${tone}`;
  }
}
function setErrors(id,errors){$(id).textContent=errors.map(e=>typeof e==='string'?e:`${e.path}: ${e.message}`).join('\n');}
function nowLocal(){return new Date(Date.now()-6*3600000).toISOString().slice(0,19)+SV_OFFSET;}
function todayLocalDate(){return nowLocal().slice(0,10);}
function slugify(value){
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
}
function splitIsoDateTime(value){
  if(!value||typeof value!=='string')return {date:'',time:''};
  const date=value.slice(0,10);
  const time=value.length>=16 && value[10]==='T'?value.slice(11,16):'';
  return {date,time};
}
function combineIsoDateTime(date,time){
  const cleanDate=date.trim();
  if(!cleanDate)return null;
  const cleanTime=(time||'').trim()||'23:59';
  return `${cleanDate}T${cleanTime}:00${SV_OFFSET}`;
}
function formatDateShort(value){
  if(!value||value.length<10)return '';
  const [y,m,d]=value.slice(0,10).split('-');
  return `${d}/${m}/${y}`;
}

function resetIdle(){if(!docs)return;clearTimeout(idleTimer);idleTimer=setTimeout(()=>{endSession();$('loginView').hidden=false;setStatus('Sesión cerrada por inactividad.','warn');},idleMs);}
function endSession(){api?.logout();docs=null;sha=null;editingId=null;lastCommit=null;clearTimeout(idleTimer);$('appView').hidden=true;$('loginView').hidden=false;$('token').value='';$('logout').hidden=true;}
function setBusy(value){busy=value;document.querySelectorAll('#appView button').forEach(button=>button.disabled=value);}
function dirty(){return !$('editor').hidden && originalForm!==JSON.stringify(collectJob());}
function updateDirtyIndicator(){$('dirtyBadge').hidden=!dirty();}
function leaveEditor(){return !dirty() || confirm('Hay cambios sin guardar. ¿Quieres descartarlos?');}

function showTab(name){
  if(name!=='jobs' && !$('editor').hidden){
    if(!leaveEditor())return;
    closeEditorView();
  }
  for(const id of ['jobs','company','publish']){$(`${id}Panel`).hidden=id!==name;}
  document.querySelectorAll('[data-tab]').forEach(button=>{if(button.dataset.tab===name)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');});
  if(name==='publish')refreshRuns();
}

function closeEditorView(){
  $('editor').hidden=true;
  $('jobsListView').hidden=false;
  editingId=null;
  originalForm='';
  originalDatePosted=null;
}

function jobBase(){return {id:'',slug:'',status:'draft',title:'',openings:null,datePosted:null,validThrough:null,updatedAt:null,employmentType:null,workMode:'presencial',location:null,summary:null,responsibilities:[],education:null,experience:null,skills:[],schedule:null,conditions:[],benefits:[],salary:null,application:{formEnabled:null,formUrl:null,whatsappEnabled:null,whatsappNumber:null,whatsappMessage:null},directApply:null};}

function updateSalaryVisibility(){
  const mode=formValue($('jobForm'),'salaryMode');
  $('salaryUnitWrap').hidden=mode==='none';
  $('salaryValueWrap').hidden=mode!=='value';
  $('salaryMinWrap').hidden=mode!=='range';
  $('salaryMaxWrap').hidden=mode!=='range';
}

function updateActionButtons(job){
  const status=isNew?'draft':state(job);
  const badge=$('editorStatusBadge');
  badge.className=`badge ${status}`;
  badge.textContent=names[status];
  $('saveDraft').textContent=status==='draft'?'Guardar borrador':'Guardar cambios';
  $('publishJob').hidden=!(status==='draft'||status==='active');
  $('publishJob').textContent=status==='active'?'Actualizar publicación':'Publicar convocatoria';
  $('closeJob').hidden=status!=='active';
  $('reactivateJob').hidden=!(status==='closed'||status==='expired');
  $('duplicateJob').hidden=isNew;
  $('deleteJob').hidden=isNew;
}

function populateJob(job){
  const f=$('jobForm');
  for(const key of ['id','slug','title','openings','employmentType','summary','education','experience','schedule'])setValue(f,key,job[key]);
  originalDatePosted=job.datePosted||null;
  const posted=splitIsoDateTime(job.datePosted);
  setValue(f,'datePostedDate',posted.date);
  const closes=splitIsoDateTime(job.validThrough);
  setValue(f,'validThroughDate',closes.date);
  setValue(f,'validThroughTime',closes.time);
  for(const key of listFields)listEditor(f,key,job[key]||[]);
  setTerritory(f,job.location,true);
  for(const key of ['streetAddress','postalCode'])setValue(f,key,job.location?.[key]);
  for(const key of APP_KEYS){const value=job.application?.[key];setValue(f,key,key.endsWith('Enabled')?(value===null||value===undefined?'inherit':String(value)):value);}
  setValue(f,'salaryMode',job.salary?(job.salary.value!=null?'value':'range'):'none');
  setValue(f,'salaryUnit',job.salary?.unitText||'MONTH');
  setValue(f,'salaryValue',job.salary?.value);setValue(f,'salaryMin',job.salary?.minValue);setValue(f,'salaryMax',job.salary?.maxValue);
  f.elements.namedItem('directApply').checked=job.directApply===true;
  $('channelsConfirmed').checked=false;
  const lockIdentity=!isNew;
  const lockDate=!isNew && job.status!=='draft';
  f.elements.namedItem('id').readOnly=true;
  f.elements.namedItem('slug').readOnly=true;
  f.elements.namedItem('datePostedDate').disabled=lockDate;
  $('setTodayDate').hidden=lockDate;
  $('datePostedHint').textContent=lockDate?'Fecha original bloqueada porque esta convocatoria ya fue publicada.':'Fecha real de apertura (no futura). Se bloquea tras publicar.';
  setErrors('fieldErrors',[]);
  $('previewBox').hidden=true;
  updateSalaryVisibility();
  updateActionButtons(job);
  updateInheritance();
  originalForm=JSON.stringify(collectJob());
  updateDirtyIndicator();
}

function collectJob(){
  const f=$('jobForm');const prior=editingId?docs.vacantes.jobs.find(j=>j.id===editingId):null;
  const job={...(prior?clone(prior):jobBase())};
  for(const key of ['id','slug','title'])job[key]=formValue(f,key).trim();
  job.openings=formValue(f,'openings')?Number(formValue(f,'openings')):null;
  const postedDate=formValue(f,'datePostedDate').trim();
  if(!postedDate)job.datePosted=null;
  else if(originalDatePosted && originalDatePosted.slice(0,10)===postedDate)job.datePosted=originalDatePosted;
  else job.datePosted=postedDate;
  job.validThrough=combineIsoDateTime(formValue(f,'validThroughDate'),formValue(f,'validThroughTime'));
  for(const key of ['employmentType','summary','education','experience','schedule'])job[key]=nullable(formValue(f,key));
  for(const key of listFields)job[key]=listValues(f,key);
  const loc={};for(const key of ['addressRegion','addressLocality','streetAddress','postalCode']){const v=nullable(formValue(f,key));if(v!==null)loc[key]=v;}
  job.location=Object.keys(loc).length?loc:null;
  const app={};for(const key of APP_KEYS){const v=formValue(f,key);app[key]=key.endsWith('Enabled')?(v==='inherit'?null:v==='true'):nullable(v);}job.application=app;
  const mode=formValue(f,'salaryMode');const unitText=formValue(f,'salaryUnit');
  job.salary=mode==='value'?{currency:'USD',unitText,value:Number(formValue(f,'salaryValue'))}:mode==='range'?{currency:'USD',unitText,minValue:Number(formValue(f,'salaryMin')),maxValue:Number(formValue(f,'salaryMax'))}:null;
  job.directApply=f.elements.namedItem('directApply').checked?true:null;
  return job;
}

function updateInheritance(){
  if(!docs)return;
  const job=collectJob();const result=effective(job,docs.empresa);
  const locOrigin=job.location?'con ajustes propios':'heredada de empresa';
  $('locationInheritance').textContent=`Ubicación efectiva (${locOrigin}): ${[result.location.streetAddress,result.location.addressLocality,result.location.addressRegion].filter(Boolean).join(', ')||'pendiente'}.`;
  const app=result.application;
  const formText=`Formulario: ${app.formEnabled?'habilitado':'deshabilitado'} (${job.application.formEnabled===null?'heredado':'propio'}, ${app.formUrl?'URL configurada':'sin URL'})`;
  const waText=`WhatsApp: ${app.whatsappEnabled?'habilitado':'deshabilitado'} (${job.application.whatsappEnabled===null?'heredado':'propio'}, ${app.whatsappNumber?'número configurado':'sin número'})`;
  $('applicationInheritance').textContent=`${formText} · ${waText}.`;
  updateDirtyIndicator();
  updatePromptAction();
}

function openJob(id){
  if(!leaveEditor())return;
  editingId=id;isNew=id===null;
  if(isNew)$('promptTools').hidden=false;
  const job=id===null?{...jobBase(),...nextIdentity()}:docs.vacantes.jobs.find(j=>j.id===id);
  if(!job)return;
  $('editorTitle').textContent=id===null?'Nueva vacante':job.title;
  $('jobsListView').hidden=true;
  $('editor').hidden=false;
  populateJob(job);
  window.scrollTo({top:0,behavior:'smooth'});
}

function renderJobs(){
  const container=$('jobList');container.replaceChildren();
  const filter=$('filterJobs').value;const query=$('searchJobs').value.toLocaleLowerCase('es-SV');
  const counts={draft:0,active:0,expired:0,closed:0};docs.vacantes.jobs.forEach(j=>counts[state(j)]++);
  $('countAll').textContent=String(docs.vacantes.jobs.length);
  $('countActive').textContent=String(counts.active);
  $('countDraft').textContent=String(counts.draft);
  $('countExpired').textContent=String(counts.expired);
  $('countClosed').textContent=String(counts.closed);
  document.querySelectorAll('[data-status-filter]').forEach(btn=>btn.classList.toggle('is-active',btn.dataset.statusFilter===filter));
  $('jobCounts').textContent=`${counts.active} activas · ${counts.draft} borradores · ${counts.expired} vencidas · ${counts.closed} cerradas`;

  for(const job of docs.vacantes.jobs){
    const status=state(job);
    if(filter!=='all'&&status!==filter)continue;
    if(query&&!`${job.title} ${job.id} ${job.slug}`.toLocaleLowerCase('es-SV').includes(query))continue;
    const row=document.createElement('div');row.className=`job-item status-${status}`;
    const info=document.createElement('div');info.className='job-item-info';
    const head=document.createElement('div');head.className='job-item-head';
    const title=document.createElement('strong');title.textContent=job.title;
    const badge=document.createElement('span');badge.className=`badge ${status}`;badge.textContent=names[status];
    head.append(title,badge);
    const metaParts=[job.id,`/vacantes/${job.slug}/`];
    if(job.datePosted)metaParts.push(`Publicación: ${formatDateShort(job.datePosted)}`);
    if(job.validThrough)metaParts.push(`Cierre: ${formatDateShort(job.validThrough)}`);
    const detail=document.createElement('p');detail.textContent=metaParts.join(' · ');
    info.append(head,detail);

    const actions=document.createElement('div');actions.className='job-item-actions';
    const editBtn=document.createElement('button');editBtn.type='button';editBtn.className='secondary small-btn';editBtn.textContent='Editar';editBtn.addEventListener('click',()=>openJob(job.id));
    actions.append(editBtn);
    row.append(info,actions);
    container.append(row);
  }
  if(!container.childElementCount){
    const empty=document.createElement('div');empty.className='card';
    const p=document.createElement('p');p.className='help-text';p.textContent='No hay vacantes que coincidan con el filtro seleccionado.';
    empty.append(p);container.append(empty);
  }
}

function updateLogoPreview(){
  const path=formValue($('companyForm'),'logoPath');
  const img=$('logoPreview'),empty=$('logoPreviewEmpty');
  if(path){
    const fileName=path.split('/').at(-1);
    img.src=`../assets/img/${fileName}`;
    img.hidden=false;empty.hidden=true;
  }else{
    img.hidden=true;empty.hidden=false;
  }
}

function renderCompany(){
  const f=$('companyForm'),c=docs.empresa;
  for(const key of ['name','sameAs','logoPath'])setValue(f,key,c.organization[key]);
  setTerritory(f,c.location);
  for(const key of ['streetAddress','postalCode'])setValue(f,key,c.location[key]);
  for(const key of ['email','formUrl','whatsappNumber','whatsappMessage'])setValue(f,key,c.contact[key]);
  for(const key of ['facebook','instagram'])setValue(f,key,c.socialLinks[key]);
  f.elements.namedItem('formEnabled').checked=c.contact.formEnabled;f.elements.namedItem('whatsappEnabled').checked=c.contact.whatsappEnabled;
  updateLogoPreview();
}

function collectCompany(){
  const f=$('companyForm'),c=clone(docs.empresa);
  c.organization.name=formValue(f,'name').trim();c.organization.sameAs=nullable(formValue(f,'sameAs'));c.organization.logoPath=nullable(formValue(f,'logoPath'));
  for(const key of ['addressRegion','addressLocality','streetAddress','postalCode'])c.location[key]=nullable(formValue(f,key));
  c.location.addressCountry='SV';
  for(const key of ['email','formUrl','whatsappNumber','whatsappMessage'])c.contact[key]=nullable(formValue(f,key));
  c.contact.formEnabled=f.elements.namedItem('formEnabled').checked;c.contact.whatsappEnabled=f.elements.namedItem('whatsappEnabled').checked;
  for(const key of ['facebook','instagram'])c.socialLinks[key]=nullable(formValue(f,key));
  return c;
}

function renderPublish(){
  const f=$('publishForm');
  setValue(f,'siteUrl',docs.configuracion.siteUrl);
  setValue(f,'googleSiteVerification',docs.configuracion.googleSiteVerification);
  const link=$('sitemapLink');
  if(docs.configuracion.siteUrl){link.href=docs.configuracion.siteUrl+'sitemap.xml';link.hidden=false;}else link.hidden=true;
}

function showApp(login){
  docs=Object.fromEntries(Object.entries(login.files).map(([key,value])=>[key,value.data]));
  sha=Object.fromEntries(Object.entries(login.files).map(([key,value])=>[key,value.sha]));
  $('loginView').hidden=true;$('appView').hidden=false;$('logout').hidden=false;
  closeEditorView();
  renderJobs();renderCompany();renderPublish();loadImages();resetIdle();
}

async function loadImages(){
  try{
    const imageNames=await api.images();
    const select=$('companyForm').elements.namedItem('logoPath');
    const current=docs.empresa.organization.logoPath;
    select.replaceChildren(new Option('Sin logo',''));
    for(const name of imageNames)select.add(new Option(name,`src/assets/img/${name}`));
    if(current && ![...select.options].some(option=>option.value===current))select.add(new Option(current.split('/').at(-1),current));
    select.value=current||'';
    updateLogoPreview();
  }catch{setStatus('No se pudo listar imágenes; puedes continuar sin cambiar el logo.','warn');}
}

function errorText(error){return error.retryAfter?`${error.message} Reintenta en ${error.retryAfter} segundos.`:error.message||'Error inesperado.';}
function checkedDocs(name,candidate){const next={...docs,[name]:candidate};const hasOpen=next.vacantes.jobs.some(job=>state(job)==='active');return validateAll(next.empresa,next.configuracion,next.vacantes,{preview:!hasOpen});}

async function save(name,candidate,message){
  if(busy)return false;setBusy(true);setStatus('Comprobando datos actuales…','info');
  try{
    for(const other of ['empresa','configuracion','vacantes'])if(other!==name){const latest=await api.read(other);docs[other]=latest.data;sha[other]=latest.sha;}
    const errors=checkedDocs(name,candidate);
    if(errors.length){setErrors(name==='vacantes'?'fieldErrors':name==='empresa'?'companyErrors':'publishErrors',errors);setStatus('Corrige los campos señalados antes de guardar.','error');return false;}
    if(conflictName===name){if(!confirm('El archivo cambió en GitHub. Ya se cargó la versión reciente. ¿Quieres aplicar tu edición sobre esa versión?'))return false;conflictName=null;}
    const result=await api.write(name,candidate,sha[name],message);
    docs[name]=candidate;sha[name]=result.sha;lastCommit=result.commit;
    setStatus(BUILD.mode==='mock'?'Cambios guardados en la simulación local.':'Cambios guardados en GitHub; despliegue en cola.','success');
    renderJobs();renderCompany();renderPublish();return true;
  }catch(error){
    if(error.status===409||error.status===422){
      try{const remote=await api.read(name);const local=docs[name];docs[name]=remote.data;sha[name]=remote.sha;conflictName=name;
        const changed=name==='vacantes'?`IDs en la versión remota: ${remote.data.jobs.map(j=>j.id).join(', ')}.`:`Claves modificadas: ${Object.keys(remote.data).filter(k=>JSON.stringify(remote.data[k])!==JSON.stringify(local[k])).join(', ')}.`;
        setStatus(`Conflicto detectado. ${changed} Revisa la edición y vuelve a guardar para confirmar.`,'warn');
      }catch{setStatus('Conflicto: no se pudo cargar la versión reciente. Recarga el panel.','error');}
    }else setStatus(errorText(error),'error');
    return false;
  }finally{setBusy(false);}
}

async function saveJob(operation){
  if(busy)return;
  let job=collectJob();
  if(operation==='delete'){
    if(isNew)return;
    const answer=prompt(`Para eliminar ${editingId}, escribe exactamente su ID:`);if(answer!==editingId)return;
    const next=clone(docs.vacantes);next.jobs=next.jobs.filter(j=>j.id!==editingId);
    if(await save('vacantes',next,`GCS empleos: eliminar vacante ${editingId}`)){closeEditorView();}
    return;
  }
  const locationError=territoryError($('jobForm'),true);
  if(locationError){setErrors('fieldErrors',[locationError]);return;}
  if(operation==='publish'||operation==='reactivate'){
    if(!$('channelsConfirmed').checked){setErrors('fieldErrors',['Marca la casilla de confirmación indicando que los canales de postulación funcionan.']);return;}
    if(!confirm(operation==='publish'?`¿Publicar la convocatoria ${job.id} con la fecha original indicada?`:`¿Reactivar la convocatoria ${job.id} conservando su fecha original?`))return;
    job.status='active';
  }else if(operation==='close'){
    if(!confirm(`¿Cerrar la convocatoria ${job.id}? Su página dejará de publicarse tras el despliegue.`))return;job.status='closed';
  }
  const next=clone(docs.vacantes);const index=editingId?next.jobs.findIndex(j=>j.id===editingId):-1;
  if(index>=0 && next.jobs[index].status!=='draft' && job.datePosted!==next.jobs[index].datePosted){setErrors('fieldErrors',['La fecha original de una convocatoria publicada no puede cambiar.']);return;}
  if(index>=0){const old=next.jobs[index];job.status=operation==='save'?old.status:job.status;const before={...old,updatedAt:null};const after={...job,updatedAt:null};job.updatedAt=JSON.stringify(before)===JSON.stringify(after)?old.updatedAt:nowLocal();next.jobs[index]=job;}
  else{job.status=operation==='save'?'draft':job.status;job.updatedAt=nowLocal();next.jobs.push(job);}
  const errors=checkedDocs('vacantes',next);if(errors.length){setErrors('fieldErrors',errors);setStatus('Revisa los errores de validación.','error');return;}
  if(await save('vacantes',next,`GCS empleos: ${operation==='close'?'cerrar':operation==='publish'?'publicar':operation==='reactivate'?'reactivar':'actualizar'} vacante ${job.id}`)){
    editingId=job.id;isNew=false;populateJob(job);$('editorTitle').textContent=job.title;
  }
}

async function importJobJson(){
  const file=$('jobJsonFile').files[0];
  if(!file){$('importStatus').textContent='Selecciona un archivo JSON.';return;}
  try{
    const content=await file.text();
    const job=parseImportedJob(JSON.parse(content));
    if(!leaveEditor())return;
    editingId=null;isNew=true;populateJob(job);
    $('promptTools').hidden=true;
    $('editorTitle').textContent=`Revisar borrador: ${job.title||'Vacante importada'}`;
    $('jobError').hidden=false;$('jobError').textContent='Archivo válido. Revisa los campos, la ubicación y los canales antes de guardar el borrador.';
    $('importStatus').textContent='JSON válido y cargado como borrador. Aún no se ha guardado.';
    window.scrollTo({top:$('editor').offsetTop,behavior:'smooth'});
  }catch(error){$('importStatus').textContent=`No se pudo importar: ${error.message}`;}
}

function duplicateJob(){
  if(!leaveEditor())return;
  const original=collectJob();editingId=null;isNew=true;
  const copy={...original,...nextIdentity(original.title),status:'draft',datePosted:null,validThrough:null,updatedAt:null};
  $('editorTitle').textContent='Duplicar como nueva convocatoria';
  populateJob(copy);
  setStatus('Asigna un ID y un slug nuevos. Selecciona la fecha real antes de publicar.','info');
}

function previewJob(){
  const job=collectJob(),box=$('previewBox');box.replaceChildren();
  const {application,location}=effective(job,docs.empresa);
  const ey=document.createElement('p');ey.className='eyebrow';ey.textContent=`Vista previa local · ${docs.empresa.organization.name}`;
  const title=document.createElement('h3');title.textContent=job.title||'Título pendiente';
  const pills=document.createElement('div');pills.className='preview-pills';
  const pillValues=[
    [location.addressLocality,location.addressRegion].filter(Boolean).join(', ')||'Ubicación pendiente',
    'Presencial',
    job.employmentType?employmentLabels[job.employmentType]:null,
    job.openings?`${job.openings} ${job.openings===1?'plaza':'plazas'}`:null,
    job.datePosted?`Publicación: ${formatDateShort(job.datePosted)}`:'Fecha de publicación pendiente',
    job.validThrough?`Cierre: ${formatDateShort(job.validThrough)} ${job.validThrough.slice(11,16)}`:null,
  ].filter(Boolean);
  for(const text of pillValues){const span=document.createElement('span');span.className='preview-pill';span.textContent=text;pills.append(span);}
  box.append(ey,title,pills);

  const addSection=(heading,content)=>{
    const sec=document.createElement('div');sec.className='preview-section';
    const h4=document.createElement('h4');h4.textContent=heading;sec.append(h4);
    if(Array.isArray(content)){
      if(content.length){const ul=document.createElement('ul');for(const item of content){const li=document.createElement('li');li.textContent=item;ul.append(li);}sec.append(ul);}
      else{const p=document.createElement('p');p.className='help-text';p.textContent='Pendiente';sec.append(p);}
    }else{const p=document.createElement('p');p.textContent=content||'Pendiente';sec.append(p);}
    box.append(sec);
  };
  addSection('Resumen',job.summary);
  addSection('Funciones',job.responsibilities);
  addSection('Estudios y experiencia',`Estudios: ${job.education||'Pendiente'} · Experiencia: ${job.experience||'Pendiente'}`);
  if(job.skills.length)addSection('Habilidades',job.skills);
  addSection('Horario / jornada',job.schedule);
  if(job.conditions.length)addSection('Condiciones laborales',job.conditions);
  if(job.benefits.length)addSection('Prestaciones',job.benefits);
  if(job.salary){
    const amount=job.salary.value!=null?`USD ${job.salary.value}`:`USD ${job.salary.minValue} a USD ${job.salary.maxValue}`;
    addSection('Salario publicable',`${amount} por ${unitLabels[job.salary.unitText]}`);
  }

  const ctaRow=document.createElement('div');ctaRow.className='preview-cta-row';
  const hasForm=application.formEnabled===true && https(application.formUrl);
  const hasWa=Boolean(whatsappUrl(job,docs.empresa));
  if(hasForm){const chip=document.createElement('span');chip.className='preview-cta-chip';chip.textContent='Postularme en formulario oficial ↗';ctaRow.append(chip);}
  if(hasWa){const chip=document.createElement('span');chip.className='preview-cta-chip secondary-chip';chip.textContent='Aplicar o consultar por WhatsApp ↗';ctaRow.append(chip);}
  if(!hasForm&&!hasWa){const p=document.createElement('p');p.className='help-text';p.textContent='Sin canales de postulación válidos configurados todavía.';ctaRow.append(p);}
  box.append(ctaRow);

  const testCopy=clone(docs.vacantes);
  const testJob={...clone(job),status:'active'};
  const idx=editingId?testCopy.jobs.findIndex(j=>j.id===editingId):-1;
  if(idx>=0)testCopy.jobs[idx]=testJob;else testCopy.jobs.push(testJob);
  const publishChecks=validateAll(docs.empresa,docs.configuracion,testCopy,{preview:false});
  const readiness=document.createElement('div');readiness.className='preview-readiness';
  const strong=document.createElement('strong');
  strong.textContent=publishChecks.length?`Pendientes para publicar (${publishChecks.length}):`:'Lista para publicar: todos los requisitos obligatorios están completos.';
  readiness.append(strong);
  if(publishChecks.length){
    const ul=document.createElement('ul');
    for(const item of publishChecks){const li=document.createElement('li');li.textContent=`${item.path}: ${item.message}`;ul.append(li);}
    readiness.append(ul);
  }
  box.append(readiness);
  box.hidden=false;box.scrollIntoView({block:'start',behavior:'smooth'});
}

async function saveCompany(){
  const locationError=territoryError($('companyForm'));
  if(locationError){setErrors('companyErrors',[locationError]);return;}
  let candidate=collectCompany();const file=$('logoUpload').files[0];
  if(file){if(!confirm('¿Subir esta imagen autorizada al repositorio y usarla como logo?'))return;
    try{setBusy(true);const result=await api.uploadImage(file);candidate.organization.logoPath=result.path;const select=$('companyForm').elements.namedItem('logoPath');select.add(new Option(result.path.split('/').at(-1),result.path));select.value=result.path;$('logoUpload').value='';updateLogoPreview();setStatus('Imagen subida. Guardando su referencia…','info');}catch(error){setStatus(errorText(error),'error');return;}finally{setBusy(false);}}
  const errors=checkedDocs('empresa',candidate);if(errors.length){setErrors('companyErrors',errors);if(file)setStatus('La imagen se subió, pero su referencia aún no se guardó. Selecciónala y reintenta.','warn');return;}
  setErrors('companyErrors',[]);
  const success=await save('empresa',candidate,'GCS empleos: actualizar datos generales');if(success)loadImages();else if(file)setStatus('La imagen se subió, pero la referencia no se guardó. Reintenta seleccionando la imagen.','warn');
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
  setErrors('publishErrors',[]);
  await save('configuracion',candidate,'GCS empleos: actualizar configuración pública');
}

function setDeployBadge(text,cls=''){
  const badge=$('deployBadge');
  badge.textContent=text;
  badge.className=cls?`badge ${cls}`:'badge';
}

async function refreshRuns(){
  if(!docs||BUILD.mode==='mock'){setDeployBadge('Simulación','draft');$('deploymentStatus').textContent='Simulación local: no hay despliegues en GitHub Actions.';return;}
  try{
    const result=await api.runs();const runs=result.workflow_runs||[];let run=lastCommit?runs.find(r=>r.head_sha===lastCommit):runs[0];
    if(!run){setDeployBadge('Pendiente','deploy-warn');$('deploymentStatus').textContent=lastCommit?'El commit guardado aún no tiene una ejecución localizada.':'No hay ejecuciones recientes.';$('runLink').hidden=true;return;}
    const label=run.status==='queued'?'En cola':run.status==='in_progress'?'En ejecución':run.conclusion==='success'?'Exitoso':run.conclusion==='failure'?'Fallido':run.conclusion==='cancelled'?'Cancelado':run.status;
    const tone=run.conclusion==='success'?'deploy-success':(run.conclusion==='failure'||run.conclusion==='cancelled')?'deploy-error':'deploy-warn';
    setDeployBadge(label,tone);
    $('deploymentStatus').textContent=`${lastCommit?'Ejecución del commit guardado':'Última ejecución visible'}: ${label}. ${run.created_at||''}`;
    if(run.html_url?.startsWith(`https://github.com/${BUILD.owner}/${BUILD.repo}/actions/`)){$('runLink').href=run.html_url;$('runLink').hidden=false;}else $('runLink').hidden=true;
  }catch(error){setDeployBadge('Desconocido','deploy-warn');$('deploymentStatus').textContent=`Estado desconocido. ${errorText(error)}`;$('runLink').href=`https://github.com/${BUILD.owner}/${BUILD.repo}/actions`;$('runLink').hidden=false;}
}

async function start(){
  $('mockHint').hidden=BUILD.mode!=='mock';
  if(BUILD.mode==='mock'){$('tokenLabel').hidden=true;$('token').hidden=true;$('token').required=false;$('loginButton').textContent='Ingresar a simulación';}
  api=BUILD.mode==='mock'?await import('./mock-api.js'):await import('./github-api.js');
  $('loginForm').addEventListener('submit',async event=>{event.preventDefault();if(busy)return;const token=$('token').value;$('token').value='';setStatus('Verificando acceso…','info');try{const result=await api.login(token);showApp(result);setStatus(BUILD.mode==='mock'?'Simulación local lista.':'Datos cargados correctamente.','success');}catch(error){setStatus(errorText(error),'error');}});
  $('logout').addEventListener('click',endSession);
  document.addEventListener('pointerdown',resetIdle);document.addEventListener('keydown',resetIdle);
  document.querySelectorAll('[data-tab]').forEach(button=>button.addEventListener('click',()=>showTab(button.dataset.tab)));
  document.querySelectorAll('[data-status-filter]').forEach(button=>button.addEventListener('click',()=>{$('filterJobs').value=button.dataset.statusFilter;renderJobs();}));
  $('newJob').addEventListener('click',()=>openJob(null));
  $('cancelEdit').addEventListener('click',()=>{if(leaveEditor())closeEditorView();});
  $('searchJobs').addEventListener('input',renderJobs);$('filterJobs').addEventListener('change',renderJobs);

  $('jobForm').elements.namedItem('title').addEventListener('input',()=>{
    if(isNew){const f=$('jobForm');setValue(f,'slug',`${slugify(formValue(f,'title'))||'convocatoria'}-${formValue(f,'id').toLowerCase()}`);updateInheritance();}
  });
  for(const name of ['summary','salaryValue','salaryMin','salaryMax'])$('jobForm').elements.namedItem(name).addEventListener('input',updateInheritance);
  $('jobForm').elements.namedItem('salaryMode').addEventListener('change',()=>{updateSalaryVisibility();updateInheritance();});
  for(const [form,inherit] of [[$('jobForm'),true],[$('companyForm'),false]]){
    for(const field of ['addressRegion','municipality'])form.elements.namedItem(field).addEventListener('change',()=>territoryChanged(form,field,inherit));
  }
  $('setTodayDate').addEventListener('click',()=>{
    setValue($('jobForm'),'datePostedDate',todayLocalDate());
    updateInheritance();
  });
  $('validThroughDate').addEventListener('change',()=>{
    if($('validThroughDate').value && !$('validThroughTime').value)$('validThroughTime').value='23:59';
    updateInheritance();
  });
  $('clearValidThrough').addEventListener('click',()=>{
    setValue($('jobForm'),'validThroughDate','');
    setValue($('jobForm'),'validThroughTime','');
    updateInheritance();
  });
  $('jobForm').addEventListener('input',updateInheritance);
  $('jobForm').addEventListener('change',updateInheritance);
  $('importJobJson').addEventListener('click',importJobJson);
  $('generatePrompt').addEventListener('click',()=>{
    const job=collectJob();if(!promptReady(job))return;
    $('promptOutput').value=buildAiPrompt(job);$('promptOutputWrap').hidden=false;$('copyPrompt').hidden=false;
  });
  $('copyPrompt').addEventListener('click',async()=>{
    try{await navigator.clipboard.writeText($('promptOutput').value);setStatus('Prompt copiado.','success');}
    catch{$('promptOutput').focus();$('promptOutput').select();setStatus('No se pudo copiar automáticamente. El prompt quedó seleccionado para copiarlo manualmente.','warn');}
  });
  $('companyForm').elements.namedItem('logoPath').addEventListener('change',updateLogoPreview);

  $('saveDraft').addEventListener('click',()=>saveJob('save'));$('publishJob').addEventListener('click',()=>saveJob('publish'));$('closeJob').addEventListener('click',()=>saveJob('close'));$('reactivateJob').addEventListener('click',()=>saveJob('reactivate'));$('deleteJob').addEventListener('click',()=>saveJob('delete'));$('duplicateJob').addEventListener('click',duplicateJob);$('previewJob').addEventListener('click',previewJob);
  $('saveCompany').addEventListener('click',saveCompany);$('savePublish').addEventListener('click',savePublication);$('refreshRuns').addEventListener('click',refreshRuns);
  window.addEventListener('beforeunload',event=>{if(dirty()){event.preventDefault();event.returnValue='';}});
}
start();
