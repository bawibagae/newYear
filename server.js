const {WebSocketServer}=require('ws');
const fs=require('fs');
const http=require('http');
const html=fs.readFileSync(__dirname+'/index.html');
const server=http.createServer((req,res)=>{res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(html)});
const hub=new WebSocketServer({server,maxPayload:1024,verifyClient:i=>{try{return new URL(i.origin).host===i.req.headers.host}catch{return false}}});
const users=new Map();
function send(message){for(const socket of users.keys())if(socket.readyState===1)socket.send(JSON.stringify(message))}
function snapshot(){return [...users.values()].map(({id,name})=>({id,name}))}
function cleanName(value){if(typeof value!=='string')return '';return value.normalize('NFC').trim().replace(/\s+/g,' ')}
hub.on('connection',socket=>{
 let user=null,last=0,joined=false;socket.ok=true;
 const joinTimer=setTimeout(()=>{if(!joined)socket.close(4003,'Nickname required')},10000);
 socket.on('error',()=>socket.terminate());socket.on('pong',()=>socket.ok=true);
 socket.on('message',(data,binary)=>{
  if(binary||Date.now()-last<900)return;
  if(!user){
   let incoming;try{incoming=JSON.parse(data.toString())}catch{return}
   if(incoming?.type!=='join')return;
   let name=cleanName(incoming.name);
   if(!/^[\p{L}\p{N}_ -]{2,16}$/u.test(name)){socket.send(JSON.stringify({error:'닉네임은 2~16자, 한글·영문·숫자만 가능합니다.'}));return socket.close(4002,'Invalid nickname')}
   let key=name.toLocaleLowerCase('en-US');
   if([...users.values()].some(u=>u.name.toLocaleLowerCase('en-US')===key)){socket.send(JSON.stringify({error:'이미 사용 중인 닉네임이에요. 다른 이름을 입력해 주세요.'}));return socket.close(4002,'Nickname already in use')}
   if(users.size>=12)return socket.close(4001,'Full');
   const id=Array.from({length:12},(_,i)=>i).find(i=>![...users.values()].some(u=>u.id===i));
   user={id,name};users.set(socket,user);joined=true;clearTimeout(joinTimer);last=Date.now();socket.send(JSON.stringify({me:id,name}));send({users:snapshot()});return
  }
  let text=Array.from(data.toString().replace(/[\x00-\x1f\u202a-\u202e]/g,' ').trim()).slice(0,80).join('');
  if(text){last=Date.now();send({id:user.id,text})}
 });
 socket.on('close',()=>{clearTimeout(joinTimer);if(users.delete(socket))send({users:snapshot()})});
});
setInterval(()=>{for(const socket of hub.clients){if(!socket.ok)socket.terminate();else{socket.ok=false;socket.ping()}}},25000);
server.listen(process.env.PORT||3000);
