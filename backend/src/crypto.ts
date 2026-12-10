import {randomBytes,createCipheriv,createDecipheriv,timingSafeEqual} from 'node:crypto';
import {config} from './config.js';
export function randomState(){return randomBytes(32).toString('base64url')}
export function matches(a:unknown,b:unknown):boolean{
 if(typeof a!=='string'||typeof b!=='string')return false;
 const ab=Buffer.from(a),bb=Buffer.from(b);
 return ab.length===bb.length&&timingSafeEqual(ab,bb);
}
export function encrypt(value:string){
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',config.key,iv);
 return [iv,cipher.update(value,'utf8'),cipher.final(),cipher.getAuthTag()].map(v=>v.toString('base64url')).join('.');
}
export function decrypt(value:string){
 const parts=value.split('.').map(v=>Buffer.from(v,'base64url'));
 if(parts.length!==4)throw Error('Invalid encrypted value');
 const [iv,first,last,tag]=parts,decipher=createDecipheriv('aes-256-gcm',config.key,iv);
 decipher.setAuthTag(tag);return Buffer.concat([decipher.update(Buffer.concat([first,last])),decipher.final()]).toString('utf8');
}
export function validateSlackWebhook(value:string){const u=new URL(value);if(u.protocol!=='https:'||u.hostname!=='hooks.slack.com'||!u.pathname.startsWith('/services/')||u.username||u.password||u.port)throw Error('Invalid Slack webhook');return u.href;}
