import copy
import json
import shutil
import subprocess
import sys
import unittest
from datetime import datetime
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'scripts'))
from validate import read_data,validate

@unittest.skipUnless(shutil.which('node'),'Node.js no disponible')
class ParityTests(unittest.TestCase):
    def test_python_js_contract(self):
        company,config,vacancies=copy.deepcopy(read_data())
        config['siteUrl']='https://ejemplo.github.io/gcs-empleos/'
        job=vacancies['jobs'][0]
        job.update(status='active',datePosted='2026-01-15',validThrough='2026-02-28T23:59:59-06:00',summary='Prueba',responsibilities=['Revisar'],education='No se exige',experience='No se exige',schedule='Horario real de prueba')
        company['contact']['formUrl']='https://example.invalid/form'
        now='2026-02-01T12:00:00-06:00'
        cases=[]
        cases.append((company,config,vacancies))
        x=copy.deepcopy(vacancies);x['jobs'][0]['datePosted']='2026-02-30';cases.append((company,config,x))
        x=copy.deepcopy(vacancies);x['jobs'][0]['application']['formEnabled']=False;x['jobs'][0]['application']['whatsappEnabled']=False;cases.append((company,config,x))
        x=copy.deepcopy(vacancies);x['jobs'].append(copy.deepcopy(x['jobs'][0]));cases.append((company,config,x))
        for c,conf,v in cases:
            py=[e.split(':',1)[0] for e in validate(c,conf,v,now=datetime.fromisoformat(now))]
            result=subprocess.run(['node',str(ROOT/'tests/admin/validation-runner.mjs')],input=json.dumps({'company':c,'config':conf,'vacancies':v,'preview':False,'now':now}),text=True,capture_output=True,check=True,cwd=ROOT)
            js=json.loads(result.stdout)
            self.assertEqual(sorted(py),sorted(js))
