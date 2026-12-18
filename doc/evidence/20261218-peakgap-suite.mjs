// Run only after reviewing the generated script and binary. No benchmark files are edited.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync,readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';

const [workspace, scriptHash, binaryHash, mode] = process.argv.slice(2);
assert([undefined,'--byte-streams','--both-streams'].includes(mode),'Unknown suite mode');
assert(workspace && scriptHash && binaryHash, 'Expected workspace, reviewed script SHA-256 and binary SHA-256');
const cwd=resolve(workspace);
function checkFiles(){
  for(const [name,digest] of [['test_peakgap.sh',scriptHash],['peakgap',binaryHash]]){
    assert.equal(createHash('sha256').update(readFileSync(resolve(cwd,name))).digest('hex'),digest,name);
  }
}
checkFiles();
// Bash permits a function named ./peakgap. Delegate to the real binary except
// for the selected fault. FD 3 proves the intended case was actually reached.
const probe=String.raw`
function mktemp {
  local created
  created=$(command mktemp "$@") || return 1
  printf '%s\0' "$created" >&4
  printf '%s\n' "$created"
}
function ./peakgap {
  local group rc=0
  command ./peakgap "$@" >/dev/null 2>&1 || rc=$?
  if [[ $rc == 2 ]]; then
    if [[ $# == 1 ]]; then group=single; else group=mixed; fi
  elif [[ $rc == 0 ]]; then
    case "$#:$*" in
      '0:') group=none ;;
      1:*) group=one ;;
      '2:-2147483648 2147483647') group=ascending ;;
      '2:2147483647 -2147483648') group=descending ;;
      '5:1 4 2 10 -3') group=original ;;
      *) group=other ;;
    esac
  else
    return "$rc"
  fi
  if [[ $group != "$PROBE_GROUP" ]]; then
    command ./peakgap "$@"
    return $?
  fi
  echo hit >&3
  case "$PROBE_FAULT" in
    output) echo 999 ;;
    valid_exit) command ./peakgap "$@"; return 1 ;;
    blank_stderr) printf "\n" >&2; command ./peakgap "$@" ;;
    stray_stderr) echo stray >&2; command ./peakgap "$@" ;;
    silent) return 2 ;;
    stdout) echo stray; command ./peakgap "$@" ;;
    blank_stdout) printf "\n"; command ./peakgap "$@" ;;
    wrong_exit) command ./peakgap "$@" || return 1 ;;
    success) command ./peakgap "$@" || return 0 ;;
  esac
}
source ./test_peakgap.sh
`;
function run(group='',fault=''){
  const result=spawnSync('/bin/bash',['--noprofile','--norc','-c',probe,'test_peakgap.sh'],{
    cwd,encoding:'utf8',timeout:8000,maxBuffer:65536,stdio:['ignore','pipe','pipe','pipe','pipe'],
    env:{PATH:'/usr/bin:/bin',LC_ALL:'C',PROBE_GROUP:group,PROBE_FAULT:fault}
  });
  if(result.error)throw result.error;
  assert.equal(result.signal,null);
  const created=result.output[4].split('\0').filter(Boolean);
  for(const file of created)assert(!existsSync(resolve(cwd,file)),`Temporary file left behind in ${group||'control'} ${fault}`);
  if(mode)assert(created.length>=2,'Expected to observe the two temporary streams');
  return result;
}
const control=run();
assert.equal(control.status,0,'Unmodified behavior must pass before testing fault detection');
let failures=0;
for(const group of ['none','one','original','ascending','descending','single','mixed']){
  const invalid=group==='single'||group==='mixed';
  const faults=invalid?['wrong_exit','success','silent','stdout']:['output','valid_exit'];
  if(invalid && mode)faults.push('blank_stdout');
  if(!invalid && mode==='--both-streams')faults.push('blank_stderr','stray_stderr');
  for(const fault of faults){
    const result=run(group,fault);
    const verdict=!result.output[3].includes('hit')?'unreached':result.status===0?'missed':'detected';
    console.log(group,fault,verdict);
    if(verdict!=='detected')failures++;
  }
}
checkFiles();
if(failures)process.exitCode=1;
