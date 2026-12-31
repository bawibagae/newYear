const {WebSocketServer}=require('ws');
const fs=require('fs');
const http=require('http');
const html=fs.readFileSync(__dirname+'/index.html');
const server=http.createServer((req,res)=>{const pathname=new URL(req.url,'http://localhost').pathname;if(pathname.startsWith('/audio/')){const name=pathname.slice(7);if(!/^(male|female)-(wave|heart|laugh|party|shy)\.mp3$/.test(name)){res.writeHead(404);return res.end()}res.writeHead(200,{'Content-Type':'audio/mpeg','Cache-Control':'public, max-age=31536000, immutable'});return fs.createReadStream(__dirname+'/audio/'+name).pipe(res)}res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(html)});
const hub=new WebSocketServer({server,maxPayload:1024,verifyClient:i=>{try{return new URL(i.origin).host===i.req.headers.host}catch{return false}}});
const users=new Map();
const VIDEO_SWITCH_AT=Date.UTC(2026,11,31,14,30,0);
let videoState={video:Date.now()>=VIDEO_SWITCH_AT?'bell':'intro',playing:true,position:0,updatedAt:Date.now()};
function currentVideoState(){return {...videoState,position:videoState.playing?videoState.position+(Date.now()-videoState.updatedAt)/1000:videoState.position,updatedAt:Date.now()}}
function broadcastVideoState(){send({videoState:currentVideoState()})}
setInterval(()=>{const next=Date.now()>=VIDEO_SWITCH_AT?'bell':'intro';if(next!==videoState.video){videoState={video:next,playing:true,position:0,updatedAt:Date.now()};broadcastVideoState()}},1000);
function send(message){for(const socket of users.keys())if(socket.readyState===1)socket.send(JSON.stringify(message))}
function snapshot(){return [...users.values()].map(({id,name,x,z,gender})=>({id,name,x,z,gender}))}
function cleanName(value){if(typeof value!=='string')return '';return value.normalize('NFC').trim().replace(/\s+/g,' ')}
hub.on('connection',socket=>{
 let user=null,lastChat=0,lastMove=0,lastEmote=0,joined=false;socket.ok=true;
 const joinTimer=setTimeout(()=>{if(!joined)socket.close(4003,'Nickname required')},10000);
 socket.on('error',()=>socket.terminate());socket.on('pong',()=>socket.ok=true);
 socket.on('message',(data,binary)=>{
  if(binary)return;
  if(!user){
   let incoming;try{incoming=JSON.parse(data.toString())}catch{return}
   if(incoming?.type!=='join')return;
   let name=cleanName(incoming.name);
   if(!/^[\p{L}\p{N}_ -]{2,16}$/u.test(name)){socket.send(JSON.stringify({error:'닉네임은 2~16자, 한글·영문·숫자만 가능합니다.'}));return socket.close(4002,'Invalid nickname')}
   let key=name.toLocaleLowerCase('en-US');
   if([...users.values()].some(u=>u.name.toLocaleLowerCase('en-US')===key)){socket.send(JSON.stringify({error:'이미 사용 중인 닉네임이에요. 다른 이름을 입력해 주세요.'}));return}
   if(users.size>=50)return socket.close(4001,'Full');
   const id=Array.from({length:50},(_,i)=>i).find(i=>![...users.values()].some(u=>u.id===i));
   user={id,name,x:0,z:-3,gender:incoming.gender==='male'?'male':'female'};users.set(socket,user);joined=true;clearTimeout(joinTimer);socket.send(JSON.stringify({me:id,name,x:user.x,z:user.z,gender:user.gender,videoState:currentVideoState()}));send({users:snapshot()});return
  }
  let incoming;try{incoming=JSON.parse(data.toString())}catch{return}
  if(incoming?.type==='move'){
   if(Date.now()-lastMove<65)return;
   let x=Number(incoming.x),z=Number(incoming.z);if(!Number.isFinite(x)||!Number.isFinite(z))return;
   user.x=Math.max(-9,Math.min(9,x));user.z=Math.max(-10,Math.min(4,z));lastMove=Date.now();send({move:{id:user.id,x:user.x,z:user.z}});return
  }
  if(incoming?.type==='emote'&&Date.now()-lastEmote>=700){
   const allowed=['wave','heart','laugh','party','shy'];if(!allowed.includes(incoming.emote))return;
   lastEmote=Date.now();send({id:user.id,emote:incoming.emote,gender:user.gender});return
  }
  if(incoming?.type==='chat'&&Date.now()-lastChat>=900){
   let text=Array.from(String(incoming.text||'').replace(/[\x00-\x1f\u202a-\u202e]/g,' ').trim()).slice(0,80).join('');
   if(text){lastChat=Date.now();send({id:user.id,text})}
  }
 });
 socket.on('close',()=>{clearTimeout(joinTimer);if(users.delete(socket))send({users:snapshot()})});
});
setInterval(()=>{for(const socket of hub.clients){if(!socket.ok)socket.terminate();else{socket.ok=false;socket.ping()}}},25000);
server.listen(process.env.PORT||3000);
