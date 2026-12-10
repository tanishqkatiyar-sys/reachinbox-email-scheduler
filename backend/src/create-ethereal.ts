process.env.ETHEREAL_CACHE='false';
const {default:nodemailer}=await import('nodemailer');
const senders=[];
for(let i=1;i<=2;i++){
 const a=await nodemailer.createTestAccount();
 senders.push({id:'sender-'+i,email:a.user,user:a.user,pass:a.pass,name:'Outreach '+i});
}
console.log('Copy the following line into backend/.env (do not commit it):');
console.log('ETHEREAL_SENDERS='+JSON.stringify(senders));
