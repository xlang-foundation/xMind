// Run only during a supervised Edge test with the Mac Vue backend on 56384.
import {receiptFault} from './linux-receipt-fault.mjs';
import assert from 'node:assert/strict';
assert.equal(process.platform,'darwin');
const audit=await receiptFault({mac:true});
const deadline=setTimeout(()=>{console.error('Receipt test expired');process.exit(1)}, 900000);
function finish() {
  clearTimeout(deadline);
  audit();
  console.log('MAC RECEIPT PASS');
}
process.once('SIGTERM',finish);
process.once('SIGINT',finish);
console.log('Mac test proxy',process.pid,'http://127.0.0.1:56386/ui/');
