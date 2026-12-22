import {initializeApp} from 'firebase/app';
import {getAuth,GoogleAuthProvider,onAuthStateChanged,signInWithPopup,signInAnonymously,signOut} from 'firebase/auth';
import {getFirestore,getDocFromServer,doc,collection,onSnapshot,setDoc,writeBatch} from 'firebase/firestore';
const config={...{"authDomain": "word-hunt-trainer.firebaseapp.com", "projectId": "word-hunt-trainer", "storageBucket": "word-hunt-trainer.firebasestorage.app", "messagingSenderId": "853498380648", "appId": "1:853498380648:web:1197696e6492d510cf96dd"},apiKey:window.trainerWebKey};
const app=initializeApp(config);
const auth=getAuth(app);
const provider=new GoogleAuthProvider();
provider.setCustomParameters({prompt:'select_account'});
let db;
const database=()=>db??=getFirestore(app);
const history=uid=>collection(database(),'players',uid,'rounds');
let creating,guestApp;
export function observe(callback){
 return onAuthStateChanged(auth,user=>callback(user&&!user.isAnonymous?{uid:user.uid,email:user.email}:null));
}
export const login=()=>signInWithPopup(auth,provider);
export const logout=()=>signOut(auth);
export function subscribe(uid,callback,error){
 return onSnapshot(history(uid),{includeMetadataChanges:true},snap=>{
   if(snap.metadata.fromCache || snap.metadata.hasPendingWrites)return;
   callback(snap.docs.map(d=>[d.id,d.data().record]));
 },error);
}
export async function upload(uid,entries){
 for(let i=0;i<entries.length;i+=200){
   if(auth.currentUser?.uid!==uid)throw Error('Account changed');
   const batch=writeBatch(database());
   for(const [id,record] of entries.slice(i,i+200))batch.set(doc(history(uid),id),{record});
   await batch.commit();
 }
}

export function profile(uid,receive,fail){
 return onSnapshot(doc(database(),'players',uid),{includeMetadataChanges:true},snap=>{
   if(!snap.metadata.fromCache&&!snap.metadata.hasPendingWrites)receive(snap.data()?.name);
 },fail);
}
export async function saveProfile(uid,name){
 if(auth.currentUser?.uid!==uid)throw Error('Account changed');
 await setDoc(doc(database(),'players',uid),{name});
}

// The guest session is separate so an existing match stays accessible after sign-in.
// Acknowledged submissions are immutable. Reopening history only subscribes to the peer.
export function exchange(id,seat,words,receive,fail,guest,options={}){
 let stopped=false,off;
 async function send(){
   const client=guest?(guestApp??=initializeApp(config,'guest-matches')):app;
   const session=getAuth(client);
   await session.authStateReady();
   if(stopped)return;
   if(guest&&!session.currentUser){
     creating??=signInAnonymously(session).finally(()=>{creating=null});
     await creating;
   }
   if(stopped)return;
   const ref=side=>doc(getFirestore(client),'duels',id,'scores',side);
   const uid=session.currentUser?.uid;
   if(!uid||(!guest&&options.owner!==uid))throw Error('Account changed');
   if(options.player){
     const db=getFirestore(client),room=doc(db,'games',id);
     const member=doc(room,'members',uid),results=collection(room,'results');
     let mine=options.player;
     if(!options.posted){
       // Publish a single result and the private membership in one commit.
       // A reconnect or a second device can only recover the original entry.
       const existing=await getDocFromServer(member);
       if(stopped||session.currentUser?.uid!==uid)return;
       if(existing.exists())mine=existing.data().player;
       else{
         const batch=writeBatch(db);
         batch.set(member,{player:mine});
         batch.set(doc(results,mine),{words,name:options.name});
         try{await batch.commit()}
         catch(err){
           if(err.code!=='permission-denied')throw err;
           const saved=await getDocFromServer(member);
           if(!saved.exists())throw err;
           mine=saved.data().player;
         }
       }
       if(mine===options.player)options.postedNow?.();
     }
     if(stopped||session.currentUser?.uid!==uid)return;
     off=onSnapshot(results,{includeMetadataChanges:true},snap=>{
       if(stopped||snap.metadata.hasPendingWrites||snap.metadata.fromCache||session.currentUser?.uid!==uid)return;
       receive(snap.docs.map(d=>({id:d.id,name:d.data().name,words:d.data().words})),mine);
     },err=>{if(!stopped)fail(err)});
     return;
   }
   if(!options.posted){
     const score={uid,words};
     if(options.name)score.name=options.name;
     await setDoc(ref(seat),score);
     options.postedNow?.();
   }
   if(stopped||session.currentUser?.uid!==uid)return;
   off=onSnapshot(ref(seat==='a'?'b':'a'),{includeMetadataChanges:true},snap=>{
     if(stopped)return;
     if(snap.exists()){
       const data=snap.data();
       off();receive(data.words,data.name);
     }else if(!snap.metadata.fromCache)options.waiting?.();
   },err=>{if(!stopped)fail(err)});
 }
 send().catch(err=>{if(!stopped)fail(err)});
 return ()=>{stopped=true;off?.()};
}
