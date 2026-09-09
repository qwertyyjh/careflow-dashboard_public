import {localRequest} from '../offline-data';
export async function fallRequest(path:string,body?:unknown){const r=await localRequest('/api/fall-demo'+path,{method:body===undefined?'GET':'POST',body:body===undefined?undefined:JSON.stringify(body)});const d=await r.json();if(!r.ok)throw new Error(d.error);return d;}
