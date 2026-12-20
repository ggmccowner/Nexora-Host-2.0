import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';

const required = ['SUPABASE_URL','SUPABASE_ANON_KEY','SUPABASE_SERVICE_ROLE_KEY','OWNER_EMAIL'];
for (const key of required) if (!process.env[key]) console.warn('Missing environment setting:', key);
const supabaseAuth = createClient(process.env.SUPABASE_URL || 'https://invalid.local', process.env.SUPABASE_ANON_KEY || 'missing');
const db = createClient(process.env.SUPABASE_URL || 'https://invalid.local', process.env.SUPABASE_SERVICE_ROLE_KEY || 'missing', { auth: { autoRefreshToken:false, persistSession:false } });
const app = express();
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
app.disable('x-powered-by');
app.use(helmet({ contentSecurityPolicy:false, crossOriginResourcePolicy:{policy:'cross-origin'} }));
app.use(cors({ origin: process.env.FRONTEND_ORIGIN ? process.env.FRONTEND_ORIGIN.split(',').map(x=>x.trim()) : true, credentials:false }));
app.use(express.json({limit:'1mb'}));
app.use('/api',rateLimit({windowMs:60_000,limit:90,standardHeaders:true,legacyHeaders:false}));
app.use(express.static(ROOT, { index: false }));
app.get('/', (_req,res) => res.sendFile(path.join(ROOT,'index.html')));

const OWNER=(process.env.OWNER_EMAIL||'').trim().toLowerCase();
const PERMISSIONS=new Set(['console.view','console.send','power.start','power.stop','power.restart','files.view','files.upload','files.edit','files.delete','backups.view','backups.create','backups.restore','plugins.view','plugins.install','plugins.delete','config.view','config.edit','players.view','players.manage','whitelist.manage']);
const uuid=z.string().uuid();
const safeError=(res,error,status=400)=>res.status(status).json({error:error?.message||String(error)});
async function auth(req,res,next){
 try{
  const token=(req.headers.authorization||'').replace(/^Bearer\s+/i,'');
  if(!token)return res.status(401).json({error:'Sign in required'});
  const {data,error}=await supabaseAuth.auth.getUser(token);
  if(error||!data.user)return res.status(401).json({error:'Invalid or expired login'});
  req.user=data.user;req.isOwner=(data.user.email||'').toLowerCase()===OWNER;
  next();
 }catch(e){safeError(res,e,401)}
}
const ownerOnly=(req,res,next)=>req.isOwner?next():res.status(403).json({error:'Owner permission required'});
async function membership(req,res,permission){
 if(req.isOwner)return {owner:true};
 const {data,error}=await db.from('server_memberships').select('id').eq('server_id',req.params.id).eq('user_id',req.user.id).maybeSingle();
 if(error)throw error;if(!data) {res.status(403).json({error:'This server is not assigned to your account'});return null}
 if(permission){
  const {data:p,error:pe}=await db.from('server_permissions').select('id').eq('membership_id',data.id).eq('permission',permission).maybeSingle();
  if(pe)throw pe;if(!p){res.status(403).json({error:'Missing permission: '+permission});return null}
 }
 return data;
}
function ptero(path,options={}){
 if(!process.env.PTERO_URL||!process.env.PTERO_APPLICATION_KEY)throw new Error('Pterodactyl is not configured. Set PTERO_URL and PTERO_APPLICATION_KEY on the backend.');
 return fetch(process.env.PTERO_URL.replace(/\/$/,'')+'/api/application'+path,{...options,headers:{Accept:'Application/vnd.pterodactyl.v1+json','Content-Type':'application/json','Authorization':'Bearer '+process.env.PTERO_APPLICATION_KEY,...(options.headers||{})}});
}
async function pteroClient(path,options={}){
 if(!process.env.PTERO_CLIENT_KEY)throw new Error('Pterodactyl client API is not configured. Set PTERO_CLIENT_KEY privately on the backend.');
 const r=await fetch(process.env.PTERO_URL.replace(/\/$/,'')+'/api/client'+path,{...options,headers:{Accept:'Application/vnd.pterodactyl.v1+json','Content-Type':'application/json','Authorization':'Bearer '+process.env.PTERO_CLIENT_KEY,...(options.headers||{})}});
 const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.errors?.[0]?.detail||d.message||'Pterodactyl client API request failed ('+r.status+')');return d;
}
async function pteroJson(path,options={}){const r=await ptero(path,options);const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.errors?.[0]?.detail||d.message||'Pterodactyl API request failed ('+r.status+')');return d}
app.get('/api/health',(_req,res)=>res.json({ok:true,service:'Nexora Host API',pterodactyl:!!(process.env.PTERO_URL&&process.env.PTERO_APPLICATION_KEY),proxmox:!!(process.env.PROXMOX_URL&&process.env.PROXMOX_TOKEN_ID&&process.env.PROXMOX_TOKEN_SECRET)}));
app.use('/api',auth);
app.get('/api/me',(req,res)=>res.json({user:{id:req.user.id,email:req.user.email},is_owner:req.isOwner,infrastructure:{pterodactyl:!!(process.env.PTERO_URL&&process.env.PTERO_APPLICATION_KEY),proxmox:!!(process.env.PROXMOX_URL&&process.env.PROXMOX_TOKEN_ID&&process.env.PROXMOX_TOKEN_SECRET)}}));
app.get('/api/servers',async(req,res)=>{try{let q=db.from('host_servers').select('id,name,kind,status,provider,provider_server_id,provider_identifier,node_name,created_at').order('created_at',{ascending:false});if(!req.isOwner){const {data:m,error}=await db.from('server_memberships').select('server_id').eq('user_id',req.user.id);if(error)throw error;const ids=(m||[]).map(x=>x.server_id);q=ids.length?q.in('id',ids):q.eq('id','00000000-0000-0000-0000-000000000000')}const {data,error}=await q;if(error)throw error;res.json(data||[])}catch(e){safeError(res,e,500)}});
app.post('/api/servers',ownerOnly,async(req,res)=>{try{
 const input=z.object({name:z.string().trim().min(1).max(60),memory:z.number().int().min(512).max(65536),disk:z.number().int().min(2048).max(200000)}).parse(req.body);
 for(const k of ['PTERO_EGG_ID','PTERO_LOCATION_ID'])if(!process.env[k])throw new Error('Pterodactyl provisioning incomplete: missing '+k);
 const env=JSON.parse(process.env.PTERO_DEFAULT_ENV||'{}');
 const payload={name:input.name,user:Number(process.env.PTERO_OWNER_USER_ID||0),egg:Number(process.env.PTERO_EGG_ID),docker_image:process.env.PTERO_DOCKER_IMAGE||'ghcr.io/pterodactyl/yolks:java_21',startup:process.env.PTERO_STARTUP||'java -jar server.jar',environment:env,limits:{memory:input.memory,swap:0,disk:input.disk,io:500,cpu:0},feature_limits:{databases:1,allocations:1,backups:2},deploy:{locations:[Number(process.env.PTERO_LOCATION_ID)],dedicated_ip:false,port_range:[]}};
 if(!payload.user)throw new Error('Set PTERO_OWNER_USER_ID to the Pterodactyl user ID reserved for the Owner.');
 const created=await pteroJson('/servers',{method:'POST',body:JSON.stringify(payload)});
 const s=created.attributes;
 const {data,error}=await db.from('host_servers').insert({name:input.name,kind:'minecraft',status:'installing',provider:'pterodactyl',provider_server_id:s.id,provider_identifier:s.identifier,created_by:req.user.id}).select().single();
 if(error)throw error;res.status(201).json(safeServer(s,data));
 }catch(e){safeError(res,e)}});
function safeServer(provider,row){return {id:row.id,name:row.name,kind:row.kind,status:row.status,provider_identifier:provider.identifier}}
app.post('/api/servers/:id/power',async(req,res)=>{try{uuid.parse(req.params.id);const action=z.enum(['start','stop','restart']).parse(req.body.action);const permission='power.'+action;const m=await membership(req,res,permission);if(!m)return;const {data:s,error}=await db.from('host_servers').select('provider_identifier,provider').eq('id',req.params.id).single();if(error)throw error;if(s.provider!=='pterodactyl'||!s.provider_identifier)throw new Error('This server has no connected Pterodactyl instance');await pteroClient('/servers/'+s.provider_identifier+'/power',{method:'POST',body:JSON.stringify({signal:action==='restart'?'restart':action==='start'?'start':'stop'})});res.json({ok:true,message:action+' signal queued'})}catch(e){safeError(res,e)}});
app.post('/api/servers/:id/command',async(req,res)=>{try{uuid.parse(req.params.id);const m=await membership(req,res,'console.send');if(!m)return;const command=z.string().trim().min(1).max(300).parse(req.body.command);if(/[\r\n]/.test(command))throw new Error('One command at a time');const {data:s,error}=await db.from('host_servers').select('provider_identifier').eq('id',req.params.id).single();if(error)throw error;if(!s.provider_identifier)throw new Error('Server node is not connected');await pteroClient('/servers/'+s.provider_identifier+'/command',{method:'POST',body:JSON.stringify({command})});res.json({ok:true,output:'Command sent to server console.'})}catch(e){safeError(res,e)}});
app.post('/api/owner/invite',ownerOnly,async(req,res)=>{try{
 const input=z.object({email:z.string().email().max(320),server_id:uuid,permissions:z.array(z.string()).max(30)}).parse(req.body);
 if(input.permissions.some(p=>!PERMISSIONS.has(p)))throw new Error('Unknown permission requested');
 const {data:s,error:se}=await db.from('host_servers').select('id').eq('id',input.server_id).single();if(se)throw se;
 const {data:invite,error}=await db.auth.admin.inviteUserByEmail(input.email,{redirectTo:process.env.FRONTEND_ORIGIN||undefined});if(error)throw error;
 const {data:m,error:me}=await db.from('server_memberships').upsert({server_id:input.server_id,user_id:invite.user.id,invited_email:input.email.toLowerCase()},{onConflict:'server_id,user_id'}).select().single();if(me)throw me;
 await db.from('server_permissions').delete().eq('membership_id',m.id);
 if(input.permissions.length){const {error:pe}=await db.from('server_permissions').insert(input.permissions.map(permission=>({membership_id:m.id,permission})));if(pe)throw pe}
 res.status(201).json({ok:true,message:'Invitation created',membership_id:m.id});
 }catch(e){safeError(res,e)}});
app.get('/api/owner/members',ownerOnly,async(_req,res)=>{try{const {data:m,error}=await db.from('server_memberships').select('id,user_id,invited_email,server_id,host_servers(name),server_permissions(permission)').order('created_at',{ascending:false});if(error)throw error;res.json({members:(m||[]).map(x=>({membership_id:x.id,email:x.invited_email,server_id:x.server_id,server_name:x.host_servers?.name||'Server',permissions:(x.server_permissions||[]).map(p=>p.permission),permission_count:x.server_permissions?.length||0}))})}catch(e){safeError(res,e,500)}});
app.patch('/api/owner/members/:id/permissions',ownerOnly,async(req,res)=>{try{uuid.parse(req.params.id);const input=z.object({permissions:z.array(z.string()).max(30)}).parse(req.body);if(input.permissions.some(p=>!PERMISSIONS.has(p)))throw new Error('Unknown permission requested');const {data:m,error}=await db.from('server_memberships').select('id').eq('id',req.params.id).single();if(error)throw error;const {error:de}=await db.from('server_permissions').delete().eq('membership_id',m.id);if(de)throw de;if(input.permissions.length){const {error:ie}=await db.from('server_permissions').insert(input.permissions.map(permission=>({membership_id:m.id,permission})));if(ie)throw ie}res.json({ok:true})}catch(e){safeError(res,e)}});
app.delete('/api/owner/members/:id',ownerOnly,async(req,res)=>{try{uuid.parse(req.params.id);const {error}=await db.from('server_memberships').delete().eq('id',req.params.id);if(error)throw error;res.json({ok:true})}catch(e){safeError(res,e)}});
app.use((err,req,res,next)=>{console.error(err);res.status(400).json({error:err.message||'Invalid request'})});
app.listen(Number(process.env.PORT||3000),'0.0.0.0',()=>console.log('Nexora Host API listening on '+(process.env.PORT||3000)));
