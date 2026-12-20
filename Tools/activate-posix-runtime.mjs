import {randomUUID} from 'node:crypto';
import {readlinkSync,renameSync,symlinkSync,unlinkSync,lstatSync,writeFileSync,realpathSync} from 'node:fs';
import {join} from 'node:path';
function requireThat(ok,message){if(!ok)throw Error(message);}

// Only manage a symlink in a user-owned executable directory. Keep both
// package trees and all application data outside the activation operation.
export function activate(verify,directory,previous,next,expected){
 requireThat(directory&&previous!==''&&next!==''&&(!previous||!next||previous!==next),
   'Specify a bin directory and distinct, nonempty package paths');
 const bin=realpathSync(directory),owner=lstatSync(bin);
 requireThat(owner.isDirectory()&&owner.uid===process.getuid()&&!(owner.mode&0o022),
   'Use a user-owned bin directory without group or public write access');
 const link=join(bin,'xmind'),lock=link+'.activate.lock';
 const prior=previous&&join(realpathSync(previous),'bin/xmind');
 const root=next&&realpathSync(next);
 const target=root&&join(root,'bin/xmind');
 requireThat(!prior||prior!==target,'Already selected this package');
 if(target){
  requireThat(/^[0-9a-f]{64}$/.test(expected),'Expected a trusted SHA-256 digest');
  verify(root,expected);
 }
 const staging=link+'.'+randomUUID();
 writeFileSync(lock,String(process.pid),{flag:'wx',mode:0o600});
 try{
  if(!prior){
   // symlink fails atomically if a launcher or dangling link already exists.
   symlinkSync(target,link);
  }else{
   const check=()=>requireThat(lstatSync(link).isSymbolicLink()&&readlinkSync(link)===prior,
     'Installed xmind launcher differs from the specified previous package');
   check();
   if(!target)unlinkSync(link);
   else{
    symlinkSync(target,staging);
    try{check();renameSync(staging,link);}
    catch(error){unlinkSync(staging);throw error;}
   }
  }
 }finally{unlinkSync(lock);}
}
