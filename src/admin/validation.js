export const SV_OFFSET = '-06:00';
export const EMPLOYMENT = ['FULL_TIME','PART_TIME','CONTRACTOR','TEMPORARY','INTERN','VOLUNTEER','PER_DIEM','OTHER'];
export const LOCATION_KEYS = ['addressLocality','addressRegion','addressCountry','streetAddress','postalCode'];
export const APP_KEYS = ['formEnabled','formUrl','whatsappEnabled','whatsappNumber','whatsappMessage'];
const idRe = /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/;
const slugRe = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const waRe = /^[1-9][0-9]{7,14}$/;
const imageRe = /^src\/assets\/img\/[A-Za-z0-9][A-Za-z0-9._-]*\.(?:png|jpe?g|webp)$/i;
export function https(value){
  if(typeof value !== 'string' || !value || /\s/.test(value)) return false;
  try { const u = new URL(value); return u.protocol === 'https:' && !!u.hostname && !u.username && !u.password && !u.hash; } catch { return false; }
}
export function siteUrl(value){
  if(!https(value) || !value.endsWith('/')) return false;
  const u = new URL(value);
  return !u.search && !u.pathname.startsWith('//') && !u.pathname.includes('/../') && !u.pathname.includes('/./');
}
export function iso(value, dateOnly=false){
  if(typeof value !== 'string') return null;
  if(dateOnly && /^\d{4}-\d{2}-\d{2}$/.test(value)) value += 'T00:00:00-06:00';
  if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?-06:00$/.test(value)) return null;
  const date = new Date(value);
  if(Number.isNaN(date.getTime())) return null;
  const local = new Date(date.getTime() - 6*3600000);
  const original = value.slice(0,16);
  const check = `${local.getUTCFullYear().toString().padStart(4,'0')}-${(local.getUTCMonth()+1).toString().padStart(2,'0')}-${local.getUTCDate().toString().padStart(2,'0')}T${local.getUTCHours().toString().padStart(2,'0')}:${local.getUTCMinutes().toString().padStart(2,'0')}`;
  return original === check ? date : null;
}
export function messageValid(value){
  if(typeof value !== 'string' || !value.trim()) return false;
  const stripped = value.replace(/\{(?:title|id)\}/g,'');
  return !/[{}]/.test(stripped);
}
export function effective(job,company){
  const application = {...(company.contact || {})};
  for(const [key,value] of Object.entries(job.application || {})) if(APP_KEYS.includes(key) && value !== null) application[key] = value;
  const location = {...(company.location || {})};
  for(const [key,value] of Object.entries(job.location || {})) if(LOCATION_KEYS.includes(key)) location[key] = value;
  return {application,location};
}
export function state(job,now=new Date()){
  if(job.status === 'closed') return 'closed';
  if(job.status === 'active' && iso(job.validThrough) && iso(job.validThrough) <= now) return 'expired';
  return job.status;
}
export function whatsappUrl(job,company){
  const {application} = effective(job,company);
  if(application.whatsappEnabled !== true || !waRe.test(application.whatsappNumber || '') || !messageValid(application.whatsappMessage)) return null;
  const message = application.whatsappMessage.replaceAll('{title}',job.title).replaceAll('{id}',job.id);
  return `https://wa.me/${application.whatsappNumber}?text=${encodeURIComponent(message)}`;
}
export function validateAll(company,config,vacancies,{preview=false,now=new Date()}={}){
  const errors=[]; const err=(path,message)=>errors.push({path,message});
  for(const [name,data] of [['empresa',company],['configuracion',config],['vacantes',vacancies]]) if(!data || data.schemaVersion !== 1) err(name,'schemaVersion debe ser 1');
  if(errors.length) return errors;
  const org=company.organization || {}, contact=company.contact || {}, loc=company.location || {};
  if(typeof org.name !== 'string' || !org.name.trim()) err('empresa.organization.name','Obligatorio');
  if(org.sameAs !== null && !https(org.sameAs)) err('empresa.organization.sameAs','URL HTTPS requerida');
  if(org.logoPath !== null && !imageRe.test(org.logoPath)) err('empresa.organization.logoPath','Ruta de imagen no permitida');
  for(const key of LOCATION_KEYS.slice(0,3)) if(typeof loc[key] !== 'string' || !loc[key].trim()) err(`empresa.location.${key}`,'Obligatorio');
  for(const key of ['formEnabled','whatsappEnabled']) if(typeof contact[key] !== 'boolean') err(`empresa.contact.${key}`,'Debe ser booleano');
  if(contact.formUrl !== null && !https(contact.formUrl)) err('empresa.contact.formUrl','URL HTTPS requerida');
  if(contact.whatsappNumber !== null && !waRe.test(contact.whatsappNumber)) err('empresa.contact.whatsappNumber','Número internacional inválido');
  if(!messageValid(contact.whatsappMessage)) err('empresa.contact.whatsappMessage','Mensaje inválido');
  for(const [key,value] of Object.entries(company.socialLinks || {})) if(['facebook','instagram'].includes(key) && value !== null && !https(value)) err(`empresa.socialLinks.${key}`,'URL HTTPS requerida');
  if(config.locale !== 'es-SV') err('configuracion.locale','Debe ser es-SV');
  if(config.timeZone !== 'America/El_Salvador') err('configuracion.timeZone','Zona horaria inválida');
  if(!preview && !siteUrl(config.siteUrl)) err('configuracion.siteUrl','URL HTTPS completa con barra final requerida');
  else if(config.siteUrl !== null && !siteUrl(config.siteUrl)) err('configuracion.siteUrl','URL HTTPS inválida');
  if(!Array.isArray(vacancies.jobs)){err('vacantes.jobs','Debe ser una lista');return errors;}
  const ids=new Set(), slugs=new Set();
  vacancies.jobs.forEach((job,n)=>{
    const p=`vacantes.jobs[${n}]`;
    if(!job || typeof job !== 'object'){err(p,'Objeto requerido');return;}
    for(const [key,re,set] of [['id',idRe,ids],['slug',slugRe,slugs]]){
      const value=job[key]; if(typeof value !== 'string' || !re.test(value)) err(`${p}.${key}`,'Valor inseguro o inválido');
      else if(set.has(value)) err(`${p}.${key}`,'Duplicado'); else set.add(value);
    }
    if(!['draft','active','closed'].includes(job.status)) err(`${p}.status`,'Estado inválido');
    if(typeof job.title !== 'string' || !job.title.trim()) err(`${p}.title`,'Obligatorio');
    if(job.openings !== null && (!Number.isInteger(job.openings) || job.openings < 1)) err(`${p}.openings`,'Entero positivo requerido');
    if(job.workMode !== 'presencial') err(`${p}.workMode`,'Solo presencial en esta versión');
    if(job.employmentType !== null && !EMPLOYMENT.includes(job.employmentType)) err(`${p}.employmentType`,'Tipo inválido');
    for(const key of ['datePosted','validThrough','updatedAt']) if(job[key] !== null && !iso(job[key],key === 'datePosted')) err(`${p}.${key}`,'Fecha ISO real con zona -06:00 requerida');
    const posted=iso(job.datePosted,true), closes=iso(job.validThrough);
    if(posted && closes && closes <= posted) err(`${p}.validThrough`,'Debe ser posterior a publicación');
    for(const key of ['responsibilities','skills','conditions','benefits']) if(!Array.isArray(job[key]) || job[key].some(x=>typeof x !== 'string' || !x.trim())) err(`${p}.${key}`,'Lista de textos requerida');
    if(job.location !== null && (!job.location || typeof job.location !== 'object' || Object.keys(job.location).some(k=>!LOCATION_KEYS.includes(k)))) err(`${p}.location`,'Campos no permitidos');
    if(!job.application || typeof job.application !== 'object' || Object.keys(job.application).some(k=>!APP_KEYS.includes(k))) err(`${p}.application`,'Campos no permitidos');
    else {
      if(job.application.formUrl !== null && !https(job.application.formUrl)) err(`${p}.application.formUrl`,'URL HTTPS requerida');
      if(job.application.whatsappNumber !== null && !waRe.test(job.application.whatsappNumber)) err(`${p}.application.whatsappNumber`,'Número internacional inválido');
      if(job.application.whatsappMessage !== null && !messageValid(job.application.whatsappMessage)) err(`${p}.application.whatsappMessage`,'Mensaje inválido');
    }
    if(![null,true,false].includes(job.directApply)) err(`${p}.directApply`,'Booleano requerido');
    const salary=job.salary;
    if(salary !== null){
      if(!salary || salary.currency !== 'USD' || !['HOUR','DAY','WEEK','MONTH','YEAR'].includes(salary.unitText)) err(`${p}.salary`,'USD y período válido requeridos');
      else { const num=x=>typeof x === 'number' && Number.isFinite(x) && x>0;
        if(!((num(salary.value) && salary.minValue == null && salary.maxValue == null) || (salary.value == null && num(salary.minValue) && num(salary.maxValue) && salary.minValue <= salary.maxValue))) err(`${p}.salary`,'Importe o rango numérico inválido'); }
    }
    if(job.status === 'active' && !(closes && closes <= now)){
      for(const key of ['summary','education','experience','schedule']) if(typeof job[key] !== 'string' || !job[key].trim()) err(`${p}.${key}`,"Requerido para publicar; use 'No se exige' si está confirmado");
      if(!job.responsibilities?.length) err(`${p}.responsibilities`,'Funciones requeridas');
      if(!posted) err(`${p}.datePosted`,'Fecha original requerida'); else if(posted > now) err(`${p}.datePosted`,'No puede ser futura');
      const {application,location}=effective(job,company);
      if(LOCATION_KEYS.slice(0,3).some(k=>typeof location[k] !== 'string' || !location[k].trim())) err(`${p}.location`,'Ubicación incompleta');
      const form=application.formEnabled === true && https(application.formUrl);
      const wa=application.whatsappEnabled === true && waRe.test(application.whatsappNumber || '') && messageValid(application.whatsappMessage);
      if(!form && !wa) err(`${p}.application`,'Se requiere un canal válido');
    }
  });
  return errors;
}
