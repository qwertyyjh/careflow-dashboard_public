import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
const html=new URL('../index.html',import.meta.url);
const port=Number(process.env.CAREFLOW_REVIEW_PORT||4173);
createServer(async(req,res)=>{if(req.method!=='GET'||!['/','/index.html'].includes((req.url||'').split('?')[0])){res.writeHead(404);res.end('Not found');return;}try{res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Permissions-Policy':'camera=(), microphone=(), geolocation=()'});res.end(await readFile(html));}catch{res.writeHead(500);res.end('Build the review first.');}}).listen(port,'127.0.0.1',()=>console.log(`CareFlow review: http://127.0.0.1:${port}`));
