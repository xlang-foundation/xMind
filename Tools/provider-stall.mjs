// Isolated guest with one conversation. Suppress downstream delivery on the
// first provider connection after a read, once xMind has parsed the headers.
// No TLS interception, request logging, proxy credentials or changes to xMind.
import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';

export function providerStall(file) {
  const db=new DatabaseSync(file,{readOnly:true});
  const read=db.prepare("SELECT max(seq) seq FROM events WHERE kind='tool.completed'");
  const received=db.prepare("SELECT count(*) n FROM events WHERE seq>? AND kind='model.http_response' AND json_extract(payload,'$.status')=200");
  let target,after,started,frames=0;
  return {
    accept(id) {
      if(target!==undefined)return;
      after=read.get().seq;
      if(after!==null) target=id;
    },
    hold(id) {
      if(id!==target)return false;
      if(started===undefined) {
        if(!received.get(after).n)return false;
        started=performance.now();
        console.error('VUE STALL withholding downstream after HTTP 200');
      }
      frames++;
      return true;
    },
    close(id) {
      if(id===target&&started!==undefined)
        console.error('VUE STALL client closed after ms '+Math.round(performance.now()-started));
    },
    audit() {
      db.close();
      assert.ok(frames>0,'No downstream frames withheld');
      console.error('VUE STALL withheld frames '+frames);
    }
  };
}
