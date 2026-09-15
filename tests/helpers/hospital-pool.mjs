// In-memory SQL boundary for authentication/assignment tests. Never production.
export function hospitalPool(members=new Map()) {
 const history=[];
 const query=async(sql,args=[])=>{
  history.push({sql,args});
  if(['BEGIN','COMMIT','ROLLBACK'].includes(sql)||sql.includes('set_config'))return {rows:[],rowCount:0};
  if(sql.includes('WHERE auth_subject=$1')){const row=members.get(args[0]);return {rows:row?[{...row}]:[],rowCount:row?1:0};}
  if(sql.includes('SELECT hospital_name FROM public.staff')){const row=[...members.values()].find(s=>s.hospital_domain_id===args[0]);return {rows:row?[{hospital_name:row.hospital_name}]:[],rowCount:row?1:0};}
  if(sql.includes('INSERT INTO public.staff')){const [uid,name,role,active,hospital_domain_id,hospital_name]=args;members.set(uid,{...members.get(uid),auth_subject:uid,name,role,active,hospital_domain_id,hospital_name});return {rows:[],rowCount:1};}
  if(sql.includes('GROUP BY hospital_domain_id'))return {rows:[...new Map([...members.values()].filter(s=>s.hospital_domain_id).map(s=>[s.hospital_domain_id,{id:s.hospital_domain_id,name:s.hospital_name}])).values()]};
  throw Error('Unexpected mock query: '+sql);
 };
 return {members,history,query,connect:async()=>({query,release(){}})};
}
