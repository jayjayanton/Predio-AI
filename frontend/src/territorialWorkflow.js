import {documentValidationError} from './documentWorkflow.js';
export const MAX_IRMS=5;
export function territorialFileError(files){
  if(!files.length||files.length>MAX_IRMS)return 'Selecciona de 1 a 5 IRM PDF.';
  if(files.reduce((n,f)=>n+f.size,0)>30*1024*1024)return 'Los IRM no pueden superar 30 MB en conjunto.';
  return files.map(f=>documentValidationError(f,'irm')).find(Boolean)||'';
}
export function territorialForm(files,project,example=false){
  const body=new FormData();
  files.forEach(f=>body.append('files',f));
  body.append('project',project);
  body.append('example',String(example));
  return body;
}
export function completedResults(job){return (job?.entries||[]).filter(e=>e.status==='completed'&&e.result);}
export function layerMetric(result,key,field){return result?.layers?.find(l=>l.key===key)?.metrics?.[field]??null;}
