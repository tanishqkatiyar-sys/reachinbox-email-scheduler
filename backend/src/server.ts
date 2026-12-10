import express, {type Request,type Response,type NextFunction} from 'express';
import helmet from 'helmet';
import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';
import {OAuth2Client} from 'google-auth-library';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createBullBoard} from '@bull-board/api';
import {BullMQAdapter} from '@bull-board/api/bullMQAdapter';
import {ExpressAdapter} from '@bull-board/express';
import {config} from './config.js';
import {pool,tx,serialize,type EmailRow} from './db.js';
import {mailQueue,redis} from './queue.js';
import {searchIds} from './elastic.js';
import {scheduleSchema} from './domain.js';
import {randomState,matches,encrypt,validateSlackWebhook} from './crypto.js';

declare module 'express-session' {
 interface SessionData {
  user?: {id:string;email:string;name:string;avatar:string|null};
  googleState?:string; slackState?:string;
 }
}
const app=express();
app.disable('x-powered-by');
if(config.NODE_ENV==='production')app.set('trust proxy',1);
app.use(helmet({contentSecurityPolicy:{directives:{defaultSrc:["'self'"],scriptSrc:["'self'"],styleSrc:["'self'","'unsafe-inline'"],imgSrc:["'self'","https://*.googleusercontent.com","data:"],connectSrc:["'self'"],fontSrc:["'self'","data:"],upgradeInsecureRequests:config.NODE_ENV==='production'?[]:null}},crossOriginEmbedderPolicy:false}));
app.use(express.json({limit:'4mb'}));
const PgStore=connectPgSimple(session);
app.use(session({name:'reachinbox.sid',store:new PgStore({pool,createTableIfMissing:true}),secret:config.SESSION_SECRET,resave:false,saveUninitialized:false,cookie:{httpOnly:true,secure:config.NODE_ENV==='production',sameSite:'lax',maxAge:7*86400000}}));
app.use('/api',(req,res,next)=>{
 if(['POST','PUT','PATCH','DELETE'].includes(req.method)&&req.get('origin')!==config.APP_ORIGIN){
  res.status(403).json({error:'Request origin is not allowed'});return;
 }
 next();
});
const asyncRoute=(fn:(req:Request,res:Response,next:NextFunction)=>Promise<any>)=>(req:Request,res:Response,next:NextFunction)=>{Promise.resolve(fn(req,res,next)).catch(next)};
function requireAuth(req:Request,res:Response,next:NextFunction){if(!req.session.user){res.status(401).json({error:'Sign in with Google first'});return;}next();}
const isAdmin=(req:Request)=>!!req.session.user&&config.adminEmails.includes(req.session.user.email.toLowerCase());
const google=new OAuth2Client(config.GOOGLE_CLIENT_ID,config.GOOGLE_CLIENT_SECRET,config.GOOGLE_REDIRECT_URI);
const save=(req:Request)=>new Promise<void>((resolve,reject)=>req.session.save(e=>e?reject(e):resolve()));
const regenerate=(req:Request)=>new Promise<void>((resolve,reject)=>req.session.regenerate(e=>e?reject(e):resolve()));
function returnToApp(res:Response,params=''){res.redirect(config.APP_ORIGIN+'/'+params);}
app.get('/api/health',asyncRoute(async(_req,res)=>{await pool.query('SELECT 1');await redis.ping();res.json({ok:true});}));
app.get('/api/auth/google',asyncRoute(async(req,res)=>{
 const state=randomState();req.session.googleState=state;await save(req);
 res.redirect(google.generateAuthUrl({access_type:'online',scope:['openid','email','profile'],state,prompt:'select_account'}));
}));
app.get('/api/auth/google/callback',asyncRoute(async(req,res)=>{
 const state=req.session.googleState;delete req.session.googleState;await save(req);
 if(!matches(req.query.state,state)||typeof req.query.code!=='string'){returnToApp(res,'?auth=invalid');return;}
 try{
  const {tokens}=await google.getToken(req.query.code);
  if(!tokens.id_token)throw Error('No Google ID token');
  const ticket=await google.verifyIdToken({idToken:tokens.id_token,audience:config.GOOGLE_CLIENT_ID});
  const p=ticket.getPayload();if(!p?.sub||!p.email||!p.email_verified)throw Error('Unverified Google email');
  const {rows}=await pool.query('INSERT INTO users(google_sub,email,name,avatar) VALUES($1,$2,$3,$4) ON CONFLICT(google_sub) DO UPDATE SET email=EXCLUDED.email,name=EXCLUDED.name,avatar=EXCLUDED.avatar RETURNING id,email,name,avatar',[p.sub,p.email.toLowerCase(),p.name||p.email,p.picture||null]);
  await regenerate(req);req.session.user=rows[0];await save(req);returnToApp(res);
 }catch(e){
    console.error('Google OAuth callback failed:', {
        message: e instanceof Error ? e.message : String(e),
        code: (e as any)?.code,
        status: (e as any)?.response?.status,
        oauthError: (e as any)?.response?.data?.error
    });
    returnToApp(res,'?auth=failed');
}
}));
app.get('/api/auth/me',(req,res)=>res.json({user:req.session.user??null,admin:isAdmin(req)}));
app.post('/api/auth/logout',requireAuth,asyncRoute(async(req,res)=>{
 await new Promise<void>((resolve,reject)=>req.session.destroy(e=>e?reject(e):resolve()));
 res.clearCookie('reachinbox.sid',{path:'/'});res.json({ok:true});
}));

app.get('/api/slack',requireAuth,asyncRoute(async(req,res)=>{
 const {rows}=await pool.query('SELECT team_name,channel_name,connected_at FROM slack_connections WHERE user_id=$1',[req.session.user!.id]);
 res.json({configured:!!(config.SLACK_CLIENT_ID&&config.SLACK_CLIENT_SECRET&&config.SLACK_REDIRECT_URI),connection:rows[0]??null});
}));
app.get('/api/auth/slack',requireAuth,asyncRoute(async(req,res)=>{
 if(!config.SLACK_CLIENT_ID||!config.SLACK_CLIENT_SECRET||!config.SLACK_REDIRECT_URI){returnToApp(res,'?slack=not-configured');return;}
 const state=randomState();req.session.slackState=state;await save(req);
 const u=new URL('https://slack.com/oauth/v2/authorize');u.search=new URLSearchParams({client_id:config.SLACK_CLIENT_ID,scope:'incoming-webhook',redirect_uri:config.SLACK_REDIRECT_URI,state}).toString();
 res.redirect(u.href);
}));
app.get('/api/auth/slack/callback',requireAuth,asyncRoute(async(req,res)=>{
 const state=req.session.slackState;delete req.session.slackState;await save(req);
 if(!matches(req.query.state,state) ||
   typeof req.query.code !== 'string' ||
   !config.SLACK_CLIENT_ID ||
   !config.SLACK_CLIENT_SECRET ||
   !config.SLACK_REDIRECT_URI){

    console.error('Slack OAuth validation failed:', {
        stateMatched: matches(req.query.state,state),
        hasCode: typeof req.query.code === 'string',
        hasClientId: !!config.SLACK_CLIENT_ID,
        hasClientSecret: !!config.SLACK_CLIENT_SECRET,
        hasRedirectUri: !!config.SLACK_REDIRECT_URI
    });

    returnToApp(res,'?slack=failed');
    return;
}
 try{
  const result=await fetch('https://slack.com/api/oauth.v2.access',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:config.SLACK_CLIENT_ID,client_secret:config.SLACK_CLIENT_SECRET,code:req.query.code,redirect_uri:config.SLACK_REDIRECT_URI}),signal:AbortSignal.timeout(15000)});
 const data = await result.json() as {
    ok?: boolean;
    error?: string;
    incoming_webhook?: {
        url?: string;
        channel?: string;
    };
    team?: {
        name?: string;
    };
};

console.log('Slack OAuth response:', {
    status: result.status,
    ok: data.ok,
    error: data.error,
    hasWebhook: !!data.incoming_webhook?.url
});

if(!result.ok || !data.ok || !data.incoming_webhook?.url){
    throw Error(data.error || 'No Slack incoming webhook');
}
  const webhook=validateSlackWebhook(data.incoming_webhook.url);
  await pool.query('INSERT INTO slack_connections(user_id,encrypted_webhook,team_name,channel_name) VALUES($1,$2,$3,$4) ON CONFLICT(user_id) DO UPDATE SET encrypted_webhook=EXCLUDED.encrypted_webhook,team_name=EXCLUDED.team_name,channel_name=EXCLUDED.channel_name,connected_at=now()',[req.session.user!.id,encrypt(webhook),data.team?.name??null,data.incoming_webhook.channel??null]);
  returnToApp(res,'?slack=connected');
}catch(e){
    console.error('Slack OAuth callback failed:', {
        message: e instanceof Error ? e.message : String(e),
        code: (e as any)?.code
    });

    returnToApp(res,'?slack=failed');
}
}));
app.delete('/api/slack',requireAuth,asyncRoute(async(req,res)=>{await pool.query('DELETE FROM slack_connections WHERE user_id=$1',[req.session.user!.id]);res.json({ok:true});}));

app.get('/api/senders',requireAuth,(_req,res)=>res.json({senders:config.senders.map(s=>({id:s.id,email:s.email,name:s.name})),minDelaySeconds:config.MIN_SEND_DELAY_SECONDS,maxHourlyLimit:config.MAX_EMAILS_PER_HOUR,maxRecipients:config.MAX_RECIPIENTS_PER_REQUEST}));
app.post('/api/emails/schedule',requireAuth,asyncRoute(async(req,res)=>{
 const parsed=scheduleSchema.safeParse(req.body);if(!parsed.success){res.status(400).json({error:parsed.error.issues.map(i=>i.message).join('; ')});return;}
 const input=parsed.data;const userId=req.session.user!.id;
 const key=req.get('Idempotency-Key');
 if(!key||!/^[A-Za-z0-9_-]{16,128}$/.test(key)){res.status(400).json({error:'A valid Idempotency-Key header is required'});return;}
 const sender=config.senders.find(s=>s.id===input.senderId);
 if(!sender){res.status(400).json({error:'Unknown sender'});return;}
 if(input.recipients.length>config.MAX_RECIPIENTS_PER_REQUEST||input.delaySeconds<config.MIN_SEND_DELAY_SECONDS||input.hourlyLimit>config.MAX_EMAILS_PER_HOUR){res.status(400).json({error:'Recipient count or throttling settings exceed server policy'});return;}
 const start=Date.parse(input.startAt);
 const hash=createHash('sha256').update(JSON.stringify(input)).digest('hex');
 const result=await tx(async c=>{
   const existing=await c.query('SELECT id,request_hash FROM campaigns WHERE user_id=$1 AND idempotency_key=$2',[userId,key]);
   if(existing.rows.length){const row=existing.rows[0];if(row.request_hash!==hash)return {conflict:true};return {id:row.id,replayed:true};}
   if(start<Date.now()-60000)return {past:true};
   if(start>Date.now()+365*86400000)return {future:true};
   const inserted=await c.query('INSERT INTO campaigns(user_id,idempotency_key,request_hash) VALUES($1,$2,$3) ON CONFLICT(user_id,idempotency_key) DO NOTHING RETURNING id',[userId,key,hash]);
   if(!inserted.rows.length){const {rows}=await c.query('SELECT id,request_hash FROM campaigns WHERE user_id=$1 AND idempotency_key=$2',[userId,key]);return rows[0].request_hash===hash?{id:rows[0].id,replayed:true}:{conflict:true};}
   const id=inserted.rows[0].id;
   await c.query('INSERT INTO emails(campaign_id,user_id,sender_id,sender_email,recipient,subject,body,scheduled_at,delay_seconds,hourly_limit) SELECT $1,$2,$3,$4,recipient,$5,$6,$7::timestamptz + (ord-1)*$8::int*interval \'1 second\',$8,$9 FROM unnest($10::text[]) WITH ORDINALITY AS r(recipient,ord)',[id,userId,sender.id,sender.email,input.subject,input.body,new Date(Math.max(Date.now(),start)),input.delaySeconds,input.hourlyLimit,input.recipients]);
   return {id,replayed:false};
 });
 if('conflict' in result){res.status(409).json({error:'This idempotency key was already used for a different campaign'});return;}
 if('past' in result||'future' in result){res.status(400).json({error:'Start time must be within the next year and not in the past'});return;}
 res.status(result.replayed?200:202).json({campaignId:result.id,count:input.recipients.length,replayed:result.replayed});
}));
const statusGroups:Record<string,string[]>={scheduled:['scheduled','sending'],sent:['sent','failed','uncertain'],all:['scheduled','sending','sent','failed','uncertain']};
app.get('/api/emails',requireAuth,asyncRoute(async(req,res)=>{
 const group=String(req.query.view||'scheduled'),statuses=statusGroups[group];
 if(!statuses){res.status(400).json({error:'Invalid view'});return;}
 const specific=typeof req.query.status==='string'?req.query.status:'all';
 const chosen=specific==='all'?statuses:statuses.filter(s=>s===specific);
 if(!chosen.length){res.json({emails:[],total:0});return;}
 const limit=Math.min(100,Math.max(1,Math.floor(Number(req.query.limit)||25)));
 const offset=Math.min(9900,Math.max(0,Math.floor(Number(req.query.offset)||0)));
 const q=String(req.query.q||'').trim().slice(0,200);
 const user=req.session.user!.id;
 if(q){
  try{
    const matches=await searchIds(user,q,chosen,limit,offset);
    const {rows}=await pool.query<EmailRow>('SELECT * FROM emails WHERE user_id=$1 AND id=ANY($2::uuid[]) AND status=ANY($3::text[])',[user,matches.ids,chosen]);
    const map=new Map(rows.map(r=>[r.id,r]));
    res.json({emails:matches.ids.flatMap(id=>map.has(id)?[serialize(map.get(id)!)]:[]),total:matches.total,source:'elasticsearch'});
  }catch{res.status(503).json({error:'Search index is unavailable. Try again shortly.'});}
  return;
 }
 const order=group==='sent'?'COALESCE(sent_at,created_at) DESC':'scheduled_at ASC';
 const [data,total]=await Promise.all([pool.query<EmailRow>('SELECT * FROM emails WHERE user_id=$1 AND status=ANY($2::text[]) ORDER BY '+order+',id LIMIT $3 OFFSET $4',[user,chosen,limit,offset]),pool.query('SELECT count(*)::int AS count FROM emails WHERE user_id=$1 AND status=ANY($2::text[])',[user,chosen])]);
 res.json({emails:data.rows.map(serialize),total:total.rows[0].count,source:'postgres'});
}));
app.get('/api/emails/:id',requireAuth,asyncRoute(async(req,res)=>{
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.params.id)){res.status(404).json({error:'Email not found'});return;}
 const {rows}=await pool.query<EmailRow>('SELECT * FROM emails WHERE id=$1 AND user_id=$2',[req.params.id,req.session.user!.id]);
 if(!rows.length){res.status(404).json({error:'Email not found'});return;}
 res.json(serialize(rows[0]));
}));
app.get('/api/queue',requireAuth,asyncRoute(async(req,res)=>{
 const [stats,events]=await Promise.all([pool.query('SELECT status,count(*)::int AS count FROM emails WHERE user_id=$1 GROUP BY status',[req.session.user!.id]),pool.query('SELECT id,sender_email,hour_start,hourly_limit,notify_status,created_at FROM rate_events WHERE user_id=$1 ORDER BY created_at DESC LIMIT 30',[req.session.user!.id])]);
 const counts:Record<string,number>={scheduled:0,sending:0,sent:0,failed:0,uncertain:0};
 for(const row of stats.rows)counts[row.status]=row.count;
 const queue=isAdmin(req)?await mailQueue.getJobCounts('waiting','active','delayed','completed','failed','paused'):null;
 res.json({counts,events:events.rows,queue,concurrency:config.WORKER_CONCURRENCY,bullBoard:isAdmin(req)?'/admin/queues':null});
}));

const adapter=new ExpressAdapter();adapter.setBasePath('/admin/queues');
createBullBoard({queues:[new BullMQAdapter(mailQueue,{readOnlyMode:true,allowRetries:false})],serverAdapter:adapter});
app.use('/admin/queues',requireAuth,(req,res,next)=>{if(!isAdmin(req)){res.status(403).send('Queue dashboard is restricted to configured administrators.');return;}res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'");next();},adapter.getRouter());
app.use('/api',(_req,res)=>res.status(404).json({error:'API route not found'}));
if(config.NODE_ENV==='production'){
 const frontendDir=fileURLToPath(new URL('../../frontend/dist/',import.meta.url));
 app.use(express.static(frontendDir));
 app.get('*',(_req,res)=>res.sendFile(path.join(frontendDir,'index.html')));
}
app.use((err:any,_req:Request,res:Response,_next:NextFunction)=>{
 console.error('API error:',err?.code||err?.name||'unknown');
 if(res.headersSent)return;
 res.status(err?.status===413?413:500).json({error:err?.status===413?'Payload too large':'Unexpected server error'});
});
const server=app.listen(config.PORT,()=>console.log('API listening on port '+config.PORT));
let closing=false;
async function shutdown(){if(closing)return;closing=true;server.close(async()=>{await mailQueue.close();await redis.quit();await pool.end();process.exit(0)});}
process.on('SIGINT',()=>void shutdown());process.on('SIGTERM',()=>void shutdown());
