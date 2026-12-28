import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import {adapter} from './database.mjs';
export async function fixture(){
  const pg = new PGlite();
  await pg.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
  const query = async (sql,args)=>{
    const {rows,affectedRows} = await pg.query(sql,args);
    return {rows,count:affectedRows};
  };
  return {DB:adapter(query),query};
}
