// Transaction-local settings never survive a pooled connection checkout.
export function tenantDatabase(pool, {hospitalId='',isAdmin=false,uid=''}={}) {
  return {
    async connect() {
      const client=await pool.connect();let started=false;
      return {
        async query(sql,args) {
          if(sql==='BEGIN') {
            await client.query('BEGIN');started=true;
            await client.query("SELECT set_config('careflow.hospital_id',$1,true),set_config('careflow.admin',$2,true),set_config('careflow.uid',$3,true)",[hospitalId||'',isAdmin?'true':'false',uid]);
            return {rows:[],rowCount:0};
          }
          const result=await client.query(sql,args);
          if(sql==='COMMIT'||sql==='ROLLBACK')started=false;
          return result;
        },
        async release(){try{if(started)await client.query('ROLLBACK');}finally{client.release();}},
      };
    },
    async query(sql,args){const client=await this.connect();try{await client.query('BEGIN');const result=await client.query(sql,args);await client.query('COMMIT');return result;}finally{await client.release();}},
  };
}
