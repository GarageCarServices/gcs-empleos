import {validateAll} from '../../src/admin/validation.js';
let text='';for await (const chunk of process.stdin) text+=chunk;
const {company,config,vacancies,preview,now}=JSON.parse(text);
process.stdout.write(JSON.stringify(validateAll(company,config,vacancies,{preview,now:new Date(now)}).map(e=>e.path)));
