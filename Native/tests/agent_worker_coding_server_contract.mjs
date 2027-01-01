// Actual process-code server, authenticated client and scoped native effects.
import assert from 'node:assert/strict';
import {loopbackFetch} from './loopback_fetch.mjs';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,mkdir,writeFile,readFile,readdir,stat} from 'node:fs/promises';
import {join} from 'node:path';import {tmpdir} from 'node:os';import {createHash,randomBytes} from 'node:crypto';
import {createServer} from 'node:http';import {setTimeout as delay} from 'node:timers/promises';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{BackendClient}=require('../../extensions/vscode/client.js');
const historyPrompt=prompt=>'[history.user.1]\n'+prompt;
const revisionDescription=(await readFile(new URL('../../prompts/tools/revise_plan.md',import.meta.url),'utf8')).replace(/\r\n/g,'\n').trim();
const [executable,modules,stdlib]=process.argv.slice(2),root=await mkdtemp(join(tmpdir(),'xmind-coding-server-')),workspace=join(root,'workspace');
const auth=randomBytes(32).toString('hex'),key='synthetic-coding-server-not-live',marker='server-code-'+randomBytes(16).toString('hex')+'\n';
async function runConsoleInput(args,input){
 const client=spawn(executable,args,{env:{...process.env,XMIND_AUTH_TOKEN:auth},windowsHide:true});
 let stdout='',stderr='';
 client.stdout.setEncoding('utf8').on('data',chunk=>stdout+=chunk);
 client.stderr.setEncoding('utf8').on('data',chunk=>stderr+=chunk);
 const result=new Promise((resolve,reject)=>{
  client.once('error',reject);
  client.once('close',code=>resolve({code,stdout,stderr}));
 });
 client.stdin.end(input);
 return result;
}
await mkdir(workspace);await writeFile(join(workspace,'input.txt'),marker);await writeFile(join(workspace,'AGENTS.md'),'CODING_SERVER_GUIDANCE\n');
const privateMarker='PRIVATE_DEPENDENCY_'+randomBytes(16).toString('hex');await mkdir(join(workspace,'node_modules'));await writeFile(join(workspace,'node_modules','AGENTS.md'),privateMarker);await writeFile(join(workspace,'node_modules','private.txt'),privateMarker);
const header='anchor.h',headerPath=join(workspace,header);
const beforeHeader='#pragma once\n\nnamespace exact_anchor {\ninline constexpr int count = 0;\n}  // namespace exact_anchor\n';
const afterHeader=beforeHeader.replace('count = 0','count = 7');
const badEdit={path:header,old_text:'inline constexpr int count = 0;\n}   // namespace exact_anchor',new_text:'inline constexpr int count = 7;\n}  // namespace exact_anchor'};
const exactEdit={path:header,old_text:'count = 0',new_text:'count = 7'};
const editPrompt='Update the count in anchor.h using an approved native edit.';
const mismatch={error:{code:'edit_literal_mismatch',message:'The supplied old_text did not match the expected number of exact occurrences. No edit was proposed or applied. Use a short, unique substring copied verbatim from the current file, including whitespace.'}};
await writeFile(headerPath,beforeHeader);

const missingEditPath='missing-edit-path.h',missingEditFile=join(workspace,missingEditPath);
const sourceHintTarget='hint-target.ts',sourceHintSibling='hint-helper.ts',sourceHintCopy='hint-copy.ts';
const sourceHintBytes=Array.from({length:25},(_,index)=>'export const value'+index+' = "copied from the helper";').join('\n')+'\n';
const sourceHintAnchor=sourceHintBytes.trimEnd();
const sourceHintBefore='export const requestedValue = 0;\nexport const retainedValue = 4;\n';
const sourceHintAfter=sourceHintBefore.replace('requestedValue = 0','requestedValue = 7');
const sourceFollowupPrompt='Update the same target in a new turn using only current source evidence.';
const sourceHintCases=new Map([
 ['Change the value in the target file after inspecting its helper.',{mode:'complete',attempts:0}],
 ['Change the value after reading two helpers with identical bytes.',{mode:'ambiguous',attempts:0}],
 ['Change the target after inspecting just a page of the helper.',{mode:'page',attempts:0}]
]);

const missingEditPrompt='Set the count in missing-edit-path.h to seven using a reviewed native edit.';
const missingEditArgs={old_text:exactEdit.old_text,new_text:exactEdit.new_text};
const missingEditCalls=[
 ['null-edit-path',{path:null,...missingEditArgs}],
 ['missing-edit-path',missingEditArgs],
 ['explicit-edit-path',{path:missingEditPath,...missingEditArgs}]
];
const missingEditRaw=JSON.stringify({error:{code:'invalid_tool_arguments',message:'The native file call rejected its argument schema'}});
const missingEditFinal='The explicitly named file was updated after approval.';
let missingEditRequests=0,beforeMissingEditCorrection,correctedMissingEditResult;

const lineHeader='observed-account.h',lineHeaderPath=join(workspace,lineHeader);
const originalLine='  int balance = 0;  // cents';
const changedLine='  int balance = 7;  // cents';
const originalLines=['#pragma once','','namespace Bankaccount {','struct Reserve {',originalLine,'};','','struct Account {',originalLine,'};','}  // namespace Bankaccount',''];
const beforeLines=originalLines.join('\r\n');
const observedRange={start:9,end:10};
const afterLines=originalLines.map((line,index)=>index+1===observedRange.start?changedLine:line).join('\r\n');
const replacementLines=changedLine+'\r\n};\r\n';
const lineEdit={path:lineHeader,new_text:replacementLines,observed_lines:observedRange};
const wrongLineEdit={path:lineHeader,new_text:replacementLines,old_text:'  int balance = 0;   // cents\r\n};\r\n'};
const repeatedLineReads=['line-repeat-first','line-repeat-second','line-repeat-third'];
const linePrompt='Update only the Account balance in observed-account.h with an approved native edit.';
const readRequired={error:{code:'edit_read_required',message:'Read this file with read_file in the active turn. Use observed_lines from a complete read delivered in the current model request.'}};
await writeFile(lineHeaderPath,beforeLines);

const hintHeader='hint-account.h',hintHeaderPath=join(workspace,hintHeader);
const hintBefore='#if !defined(BANK_ACCOUNT_H)\n#define BANK_ACCOUNT_H\n\nnamespace Bankaccount {\nclass Bankaccount {};  // class Bankaccount\n\n}  // namespace Bankaccount\n\n#endif  // BANK_ACCOUNT_H';
const hintReplacement='class Bankaccount { public: int balance() const; };  // class Bankaccount';
const hintAfter=hintBefore.replace('class Bankaccount {};  // class Bankaccount',hintReplacement);
const unobservedHintEdit={path:hintHeader,old_text:hintBefore.replaceAll('  //','   //'),new_text:hintAfter};
const rejectedHintEdit={path:hintHeader,old_text:'class Bankaccount {};   // class Bankaccount',new_text:hintReplacement};
const hintArgs={path:hintHeader,observed_lines:{start:5,end:5},new_text:hintReplacement+'\n'};
const hintPrompt='Use the native edit recovery hint to update the observed Bankaccount header.';
await writeFile(hintHeaderPath,hintBefore);

const readRecoveryBefore='#pragma once\n\nstruct Account {\n  int balance = 0;  // cents\n};\n';
const readRecoveryAfter=readRecoveryBefore.replace('balance = 0','balance = 7');
const readRecoveryCases=[
 {tag:'required-read',prompt:'Recover from repeated literal mismatches and update required-read.h.',
  priorPrompt:'Try the literal edits for required-read.h and the unrelated fixture header.'},
 {tag:'wrong-recovery-path',prompt:'Reject a different file during required read recovery.',wrongPath:true}
];
for(const scenario of readRecoveryCases){
 scenario.path=scenario.tag+'.h';
 scenario.file=join(workspace,scenario.path);
 scenario.requests=0;
 scenario.firstMiss=scenario.tag+'-literal-one';
 scenario.secondMiss=scenario.tag+'-literal-two';
 scenario.readCall=scenario.tag+'-follow-on';
 scenario.editCall=scenario.tag+'-range';
 scenario.literalEdit={path:scenario.path,old_text:'  int balance = 0;   // cents',new_text:'  int balance = 7;  // cents'};
 scenario.rangeEdit={path:scenario.path,observed_lines:{start:4,end:4},new_text:'  int balance = 7;  // cents\n'};
 if(scenario.priorPrompt){
  scenario.priorRequests=0;
  scenario.priorSame=scenario.tag+'-prior-same';
  scenario.priorOther=scenario.tag+'-prior-unrelated';
  scenario.unrelatedEdit={...scenario.literalEdit,path:'wrong-recovery-path.h'};
 }
 await writeFile(scenario.file,readRecoveryBefore);
}

const directoryListingPrompt='Inspect the same directory around an intervening file read, then inspect its child directory.';
const directoryListingRoot='repeat-listing',directoryListingChild=directoryListingRoot+'/nested';
const directoryListingReadme=directoryListingRoot+'/readme.txt';
const directoryListingFixtures=[
 [directoryListingReadme,'Original directory readme.\n'],
 [directoryListingChild+'/item.txt','Original child entry.\n']
];
await mkdir(join(workspace,directoryListingChild),{recursive:true});
for(const [path,content] of directoryListingFixtures)await writeFile(join(workspace,path),content);
const directoryListingCalls=[
 ['directory-list-earlier','list_files',{path:directoryListingRoot}],
 ['directory-read-between','read_file',{path:directoryListingReadme}],
 ['directory-list-latest','list_files',{path:directoryListingRoot}],
 ['directory-list-child','list_files',{path:directoryListingChild}]
];
const directoryListingResults=new Map();
const directoryListingWireDigests=[];
const directoryListingNote='Native model-history reference: ';
const directoryListingPolicy='native.repeated-directory-listings.v1';
const directoryListingFinal='Directory and child inspection complete.';
let directoryListingRequests=0,directoryListingTools;

const smallWindowModel='coding-server-small-window';
const windowDirectory='window-inspections';
const windowContextPath=windowDirectory+'/context.h',windowTargetPath=windowDirectory+'/target.h';
const windowContext=Array.from({length:32},(_,index)=>
 `// inspection ${String(index+1).padStart(2,'0')} ${'x'.repeat(34)}\n`).join('');
const windowOtherFiles=Array.from({length:14},(_,index)=>`entry-${index}.txt`);
const windowListedNames=[...windowOtherFiles,'context.h','target.h'].sort();
const windowTargetLine=beforeHeader.split('\n').findIndex(line=>line.includes('count = 0'))+1;
const windowInspectionCalls=[
 ['window-list-directory','list_files',{path:windowDirectory}],
 ['window-read-context','read_file',{path:windowContextPath}],
 ['window-read-target','read_file',{path:windowTargetPath}]
];
const windowEditCall=['window-edit-target','edit_file',{path:windowTargetPath,
 observed_lines:{start:windowTargetLine,end:windowTargetLine},new_text:'inline constexpr int count = 7;\n'}];
const windowOrdinaryPrompt='Inspect the directory, context, and target in the ordinary model window.';
const windowSmallPrompt='Inspect the directory, context, and target, then set the target count to seven.';
const windowFinal='Finished the requested work using the inspected files.';
const windowCases=new Map([
 [windowOrdinaryPrompt,{model:'coding-server-fixture',calls:windowInspectionCalls,wire:[],raw:[]}],
 [windowSmallPrompt,{model:smallWindowModel,calls:[...windowInspectionCalls,windowEditCall],wire:[],raw:[]}]
]);
const firstPagePath=windowDirectory+'/paged-read.h';
const firstPageLines=Array.from({length:72},(_,index)=>
 `// line ${String(index+1).padStart(3,'0')} 雪 😀 C:\\fixture\\sample "${'x'.repeat(24)}"\r\n`);
const firstPageSource=firstPageLines.join('');
const firstPageOrdinaryPrompt='Read the full paging fixture with the ordinary model.';
const firstPageSmallPrompt='Read the beginning of the paging fixture and inspect its next reported page.';
const firstPageFinal='Finished inspecting the requested source.';
const firstPageCall=['page-read-start','read_file',{path:firstPagePath}];
const oversizedPagePath=windowDirectory+'/oversized-first-line.h';
const oversizedFirstLine='雪😀\\ '.repeat(180);
const oversizedPageSource=oversizedFirstLine+'\r\n// next line 雪\r\n';
const oversizedPagePrompt='Read the first page of the source with one oversized first line.';
const oversizedPageCall=['page-read-oversized-line','read_file',{path:oversizedPagePath}];
const readScopeFields=['workspace_id','folder_id','workspace_revision'];
const readPageWireBudget=768;
const parallelReadWireBudget=1536;
const escapedToolResultBytes=result=>Buffer.byteLength(JSON.stringify(result))-2;
function assertReadPageFillsBudget(result,page,sourceLines,budget){
 const currentBytes=escapedToolResultBytes(result);
 assert(currentBytes<=budget,`Read page ${page.path} used ${currentBytes} escaped bytes of ${budget}`);
 assert(page.lines_read+1<sourceLines.length);
 const extended={...page,content:page.content+sourceLines[page.lines_read],
  lines_read:page.lines_read+1,next_offset:page.next_offset+1};
 const extendedBytes=escapedToolResultBytes(JSON.stringify(extended));
 assert(extendedBytes>budget,`Read page ${page.path} can fit another complete line in ${extendedBytes} escaped bytes of ${budget}`);
}
const firstPageCases=new Map([
 [firstPageOrdinaryPrompt,{model:'coding-server-fixture',calls:[firstPageCall],wire:[]}],
 [firstPageSmallPrompt,{model:smallWindowModel,calls:[firstPageCall],wire:[]}],
 [oversizedPagePrompt,{model:smallWindowModel,calls:[oversizedPageCall],wire:[],oversized:true}]
]);
const testOutlinePath=windowDirectory+'/line_outline_test.py';
const shortTestOutlinePath=windowDirectory+'/short_outline_test.py';
const testOutlineMethods=[
 ['test_first_case','self.assertEqual(["one", "two"], expected)'],
 ['test_middle_case','self.assertEqual("雪", "雪")'],
 ['test_final_case','self.assertEqual(list(reversed([1, 2])), [2, 1])']
];
const testOutlineMethod=([name,check],setup=[])=>[`    def ${name}(self):`,...setup,`        ${check}`,''];
const testOutlineLiteralExample=['        expected = [','            "one",','            "two",','        ]'];
const testOutlinePadding=count=>Array.from({length:count},(_,index)=>
 `    # Fixture line ${index+1} keeps the late declarations beyond the first source page.`);
const testOutlineLines=[
 'import unittest','',
 'class OutlineFixture(unittest.TestCase):',
 ...testOutlineMethod(testOutlineMethods[0],testOutlineLiteralExample),
 '    # def test_ignored_comment(self):',
 "    label = 'def test_ignored_string(self):'",
 ...testOutlinePadding(35),
 ...testOutlineMethod(testOutlineMethods[1]),
 ...testOutlinePadding(37),
 ...testOutlineMethod(testOutlineMethods[2]),
 '    marker = 7',
 '    other = 8'
];
const testOutlineSource=testOutlineLines.join('\r\n');
const shortTestOutlineSource=['import unittest','','class ShortFixture(unittest.TestCase):',
 ...testOutlineMethod([testOutlineMethods[0][0],'self.assertEqual(2 + 2, 4)'])].join('\n');
const testOutlineRows=testOutlineMethods.map(([name,check])=>[
 testOutlineLines.indexOf(`    def ${name}(self):`)+1,name,
 testOutlineLines.indexOf(`        ${check}`)+1,check
]);
const testOutlineExample={test_line:testOutlineRows[0][0],
 first_line:testOutlineLines.indexOf(testOutlineLiteralExample[0])+1,
 source:testOutlineLiteralExample.map(line=>line.trim()).join('\n')};
const ordinaryTestOutlinePrompt='Inspect the full test layout with the ordinary model.';
const smallTestOutlinePrompt='Find the test declarations and read just the final case.';
const shortTestOutlinePrompt='Read the entire short test file from its path.';
const testOutlineFinal='The requested native test source was inspected.';

function additionalTestOutlineSource(path,headers,cases,close){
 const block=([declaration,,check])=>[declaration,`    ${check}`,close,''];
 const [first,last]=cases;
 const lines=[...headers,'',...block(first),
  ...Array.from({length:80},(_,index)=>`// Fixture line ${index+1} keeps the final case beyond the first source page.`),
  ...block(last),'// End of the test source.'];
 const rows=cases.map(([declaration,name,check])=>{
  const line=lines.indexOf(declaration)+1;
  return [line,name,line+1,check];
 });
 return {path,lines,rows,source:lines.join('\r\n')};
}

const cppTestOutline=additionalTestOutlineSource(windowDirectory+'/outline_test.cpp',[
 '#include <catch2/catch_test_macros.hpp>',
 '#include <gtest/gtest.h>'
],[
 ['TEST_CASE("adds small values", "[arithmetic]") {','adds small values','CHECK(2 + 2 == 4);'],
 ['TEST(Arithmetic, Adds) {','Arithmetic, Adds','EXPECT_EQ(3 + 2, 5);']
],'}');
const tsTestOutline=additionalTestOutlineSource(windowDirectory+'/vue-component-outline.test.ts',[
 "import { computed, ref } from 'vue';",
 "import { expect, it, test } from 'vitest';"
],[
 ['test("renders a counter", () => {','renders a counter','expect(ref(2).value).toBe(2);'],
 ['it("updates a computed value", () => {','updates a computed value','expect(computed(() => ref(3).value * 2).value).toBe(6);']
],'});');

const testOutlinePair=(ordinaryPrompt,outlinePrompt,fixture)=>[
 [ordinaryPrompt,{...fixture,model:'coding-server-fixture',wire:[],calls:[]}],
 [outlinePrompt,{...fixture,model:smallWindowModel,outline:true,ordinaryPrompt,wire:[],calls:[]}]
];
const testOutlineCases=new Map([
 ...testOutlinePair(ordinaryTestOutlinePrompt,smallTestOutlinePrompt,
  {path:testOutlinePath,source:testOutlineSource,lines:testOutlineLines,rows:testOutlineRows,example:testOutlineExample}),
 [shortTestOutlinePrompt,{model:smallWindowModel,path:shortTestOutlinePath,source:shortTestOutlineSource,wire:[],calls:[]}],
 ...testOutlinePair('Inspect the full C++ test source with the ordinary model.',
  'Find the Catch and GTest cases and read the final C++ case.',cppTestOutline),
 ...testOutlinePair('Inspect the full Vue test source with the ordinary model.',
  'Find the Vue test cases and read the final TypeScript case.',tsTestOutline)
]);

const parallelSourceLines=(label,count)=>Array.from({length:count},(_,index)=>
 `// ${label} ${String(index+1).padStart(3,'0')} 雪 ${'x'.repeat(35)}\r\n`);
const parallelSources=[
 {id:'parallel-read-starter',path:windowDirectory+'/parallel-starter.h',lines:['int count = 0;\n']},
 {id:'parallel-read-tests',path:windowDirectory+'/parallel-tests.h',lines:parallelSourceLines('test',90)},
 {id:'parallel-read-instructions',path:windowDirectory+'/parallel-instructions.md',lines:parallelSourceLines('instructions',32)}
];
const parallelEdit=['parallel-edit-starter','edit_file',{
 path:parallelSources[0].path,observed_lines:{start:1,end:1},new_text:'int count = 7;\n'
}];
const parallelPrompt='Read the starter, tests, and instructions together, then set the starter count to seven.';
const parallelFinal='The reviewed starter edit is complete.';
const parallelWire=[];
let parallelStarterResult,parallelEditResult;

const consumedPageFinal='The requested source pages have been inspected.';
const consumedPageCases=new Map([
 ['Read both native sources and continue at both advertised page offsets.',{sources:parallelSources.slice(1),matched:true,wire:[]}],
 ['Read both native sources, then inspect offsets different from the advertised offsets.',{sources:parallelSources.slice(1),matched:false,wire:[]}]
]);
const pagingProgressMarker='You have followed multiple pages of one file.';
const pagingProgressFinal='The requested consecutive pages have been inspected.';
const pagingProgressSource=parallelSources[1];
const pagingStarterPrompt='Read the short starter before the separate consecutive-page request.';
const pagingStarterFinal='The complete starter was inspected.';
const pagingStarterCall={id:'paging-progress-starter',name:'read_file',args:{path:parallelSources[0].path}};
const pagingStarterCase={wire:[]};
const pagingProgressCases=new Map([
 ['Inspect consecutive parts of the same source at its advertised page offsets.',{wire:[],calls:[],barrier:false}],
 ['Continue at the exact source cursors across a rejected edit call.',{wire:[],calls:[],barrier:true}]
]);

const missingPathPrompt='Use the directory contents to recover from an unavailable file and report the observed readme.';
const missingPathCalls=[
 ['missing-path-parent','list_files',{path:directoryListingRoot}],
 ['missing-path-read','read_file',{path:directoryListingRoot+'/readmee.txt'}],
 ['missing-path-observed','read_file',{path:directoryListingReadme}]
];
const missingPathRaw=JSON.stringify({error:{code:'file_error',
 message:'The workspace read could not be completed. Check that the requested path exists and has the expected type and supported contents.'}});
const missingPathFinal='The readme from the directory listing was read successfully.';
let missingPathRequests=0,missingPathListing,missingPathObserved;

const unittestPrompt='Run the complete original arithmetic unittest suite from its exercise directory.';
const unittestWorkdir='unittest-exercise',unittestPath=join(workspace,unittestWorkdir);
const unittestFiles={
 'arithmetic.py':'def add(left, right):\n    return left + right\n',
 'arithmetic_test.py':[
  'import unittest',
  'from arithmetic import add',
  '',
  'class AdditionTest(unittest.TestCase):',
  '    def test_positive_numbers(self):',
  '        self.assertEqual(add(2, 3), 5)',
  '',
  '    def test_negative_number(self):',
  '        self.assertEqual(add(-2, 3), 1)',
  ''
 ].join('\n')
};
await mkdir(unittestPath);
for(const [name,content] of Object.entries(unittestFiles))await writeFile(join(unittestPath,name),content);
const unittestArguments=['-m','unittest','discover','-s','.','-p','*_test.py','-v'];
const unittestCall='xlang3-unittest-discover',unittestFinal='Both original arithmetic tests passed.';
let unittestRequests=0,deliveredUnittest;

const powerShellProfile='fixture-powershell';
const powerShellPrefix=['-NoLogo','-NoProfile','-NonInteractive','-Command'];
const powerShellPrompt='Print the fixture marker using the registered PowerShell profile.';
const powerShellMarker='native-powershell-recovery-fixture';
const powerShellScript=`[Console]::Write('${powerShellMarker}')`;
const powerShellCalls=[
 ['powershell-redundant-command',{profile:powerShellProfile,arguments:['-Command',powerShellScript],workdir:unittestWorkdir}],
 ['powershell-corrected-command',{profile:powerShellProfile,arguments:[powerShellScript],workdir:unittestWorkdir}]
];
const powerShellRejection={error:{
 code:'process_redundant_command_option',
 message:'No command was dispatched. This PowerShell profile supplies -Command. Pass the script as arguments[0], without a leading -Command or -c.',
 argument_index:0
}};
const powerShellFinal='The PowerShell fixture printed its marker.';
let powerShellRequests=0,beforePowerShellRetry,rejectedPowerShellResult,correctedPowerShellResult;
const supersededSwitchNote='Native process history: Redundant PowerShell command options were rejected before launch. Only the matching corrected commands ran.';
const supersededSwitchRead=['superseded-switch-read','read_file',{path:'input.txt'}];
const supersededSwitchMixedPrompt='Read the input alongside the PowerShell call and correct the redundant option in the same folder.';
const supersededSwitchFollowup='Report the earlier input observation and corrected PowerShell exit status without running anything again.';
const supersededSwitchFollowupFinal='The earlier input was observed and the corrected command exited successfully.';
const supersededSwitchCases=new Map([
 ['Correct the PowerShell marker command in the same folder.',{workdir:unittestWorkdir,matched:true,wire:[]}],
 ['Correct the PowerShell marker command in a different folder.',{workdir:windowDirectory,matched:false,wire:[]}],
 [supersededSwitchMixedPrompt,{workdir:unittestWorkdir,matched:true,sibling:supersededSwitchRead,wire:[],followupWire:[]}]
]);

const terminalStdout='fixture stdout '.repeat(20).trimEnd();
const terminalStderr='fixture stderr';
const terminalScript=`[Console]::Out.Write('${terminalStdout}'); [Console]::Error.Write('${terminalStderr}')`;
const terminalArgs={profile:powerShellProfile,arguments:[terminalScript],workdir:unittestWorkdir};
const terminalLongStdout='stdout start '+('stdout\t"C:\\fixture\\long.cpp" '.repeat(40))+'stdout end';
const terminalLongStderr='stderr start '+('warn\t"\\x" '.repeat(10))+'stderr end';
const terminalLongScript=`[Console]::Out.Write('${terminalLongStdout}'); [Console]::Error.Write('${terminalLongStderr}')`;
const terminalLongArgs={...terminalArgs,arguments:[terminalLongScript]};
const terminalCallId='terminal-readonly-process';
const terminalFinal='Observed the completed foreground command.';
const terminalOrdinaryPrompt='Run the read-only foreground command with the ordinary model.';
const terminalSmallPrompt='Run the same read-only foreground command with the small-window model.';
const terminalLongPrompt='Run the approved read-only foreground command that writes extended standard output and standard error.';
const terminalLongFollowup='Report the exit status from the saved extended foreground command without running it again.';
const terminalLongFollowupFinal='The original foreground command exited successfully.';
const terminalCases=new Map([
 [terminalOrdinaryPrompt,{model:'coding-server-fixture',wire:[]}],
 [terminalSmallPrompt,{model:smallWindowModel,wire:[]}],
 [terminalLongPrompt,{model:smallWindowModel,bounded:true,wire:[],followupWire:[]}]
]);

function expectedTerminalExcerpts(original,allowance){
 const streams={};
 for(const channel of ['stderr','stdout']){
  const {data,byte_count}=original[channel];
  const totalCost=escapedStreamBytes(data);
  if(totalCost<=allowance){
   streams[channel]={data,byte_count};
   allowance-=totalCost;
   continue;
  }
  assert.equal(data.length,byte_count,'This ASCII fixture has one byte per character');
  for(let retained=Math.min(byte_count,allowance);retained>=0;--retained){
   const head=data.slice(0,Math.floor(retained/2));
   const tail=data.slice(data.length-(retained-head.length));
   const cost=escapedStreamBytes(head)+escapedStreamBytes(tail);
   if(cost>allowance)continue;
   streams[channel]={data:head,tail_data:tail,byte_count,retained_bytes:retained,
    omitted_data_bytes:byte_count-retained,historical_excerpt:true};
   allowance-=cost;
   break;
  }
 }
 return streams;
}

const compactAgentId='fixture.compact',compactTools=['edit_file','read_file','run_process'];
const compactWorkdir='compact-exercise',compactFile=compactWorkdir+'/arithmetic.py';
const compactSourcePath=join(workspace,compactFile),compactTestPath=join(workspace,compactWorkdir,'arithmetic_test.py');
const compactLogText=[
 'compact log start',
 ...Array.from({length:17},(_,index)=>`case ${String(index+1).padStart(2,'0')}\t雪 C:\\fixture\\arithmetic.py \x1b[32mOK\x1b[0m`),
 'compact log end'
].join('\n');
const compactSourceLines=[
 ...Array.from({length:24},(_,index)=>`# Arithmetic fixture line ${index+1} stays unchanged during this scoped repair.`),
 `print(${JSON.stringify(compactLogText).replaceAll('\\u001b','\\x1b')})`,
 '',
 'def add(left, right):',
 '    return left - right',
 ''
];
const compactBefore=compactSourceLines.join('\n');
const compactAfter=compactBefore.replace('return left - right','return left + right');
const compactLine=compactSourceLines.indexOf('    return left - right')+1;
const compactEditArgs={path:compactFile,observed_lines:{start:compactLine,end:compactLine},new_text:'    return left + right\n'};
// Keep the two-case unittest summary short enough to leave room for stderr and stdout together.
const compactProcessArgs={profile:'xlang3',arguments:unittestArguments.slice(0,-1),workdir:compactWorkdir};
const compactEditPrompt='Read compact-exercise/arithmetic.py and repair add with one approved native edit.';
const compactCheckPrompt='Run both original arithmetic unittests from compact-exercise and report the observed result.';
const compactReadId='compact-native-read',compactEditId='compact-native-edit',compactProcessId='compact-native-unittest';
const compactEditFinal='The native arithmetic edit was applied.',compactCheckFinal='Both original arithmetic unittests passed.';
const compactWireDigests=[];
let compactReadResult,compactEditResult,compactProcessResult;
const escapedStreamBytes=text=>Buffer.byteLength(JSON.stringify(JSON.stringify(text).slice(1,-1)).slice(1,-1));
assert(Buffer.byteLength(compactBefore)>1024);
await mkdir(join(workspace,compactWorkdir));
await writeFile(compactSourcePath,compactBefore);
await writeFile(compactTestPath,unittestFiles['arithmetic_test.py']);

const inputLimitReadId='input-limit-native-read',inputLimitArgs={path:firstPagePath};
const inputLimitFinal='Finished inspecting the source after the smaller model request.';
const inputLimitCases=new Map([
 ['Inspect the wide source and recover from its exact input-limit rejection.',{recover:true,wire:[],http:[]}],
 ['Inspect the wide source and report the unrecognized input-limit response.',{recover:false,wire:[],http:[]}],
 ['Inspect the wide source and report a second exact input-limit rejection.',{recover:true,repeat:true,wire:[],http:[]}]
]);

const followupLimitSeed='Acknowledge the initial instructions before the validation turn.';
const followupLimitSeedFinal='Ready for the separate validation request.';
const followupLimitPrompt='Read the starter and instructions together, then list the test sources and report the actual exit status.';
const followupLimitFinal='The scoped directory listing exited successfully.';
const followupLimitStarter=windowDirectory+'/input-limit-recovery-starter.h';
const followupLimitInstructions=windowDirectory+'/input-limit-recovery-instructions.md';
const followupLimitStarterSource='int count = 0;\n';
const followupLimitLines=Array.from({length:26},(_,index)=>
 `Step ${String(index+1).padStart(2,'0')}: Confirm the expected starter header before running the test suite.\n`);
const followupLimitInstructionSource=followupLimitLines.join('');
const followupLimitReads=[
 ['followup-limit-starter',{path:followupLimitStarter},followupLimitStarterSource],
 ['followup-limit-instructions',{path:followupLimitInstructions},followupLimitInstructionSource]
];
const followupLimitProcess='followup-limit-listing';
const followupLimitScript=`[Console]::Out.Write((Get-ChildItem -File -Name | Sort-Object) -join '|')`;
const followupLimitArgs={profile:powerShellProfile,arguments:[followupLimitScript],workdir:unittestWorkdir};
const followupLimitListing='arithmetic.py|arithmetic_test.py';
const followupLimitMaxInput=3072;
const followupLimitOriginalInput=3472;
const followupLimit={wire:[],http:[],originalReads:[]};

const parallelOutlineRetryPrompt='Read the instructions, starter, and original Python tests together, then repair the starter.';
const parallelOutlineRetryFinal='The approved starter edit uses the documented test values.';
const parallelOutlineRetryStarter=windowDirectory+'/parallel_outline_retry_starter.py';
const parallelOutlineRetryTest=windowDirectory+'/parallel_outline_retry_test.py';
const parallelOutlineRetryDocs=windowDirectory+'/parallel_outline_retry_instructions.md';
const parallelOutlineRetryValues=[
 'First source value preserves punctuation.',
 'Second source value confirms sequence.',
 'Third value preserves quotes and comma.',
 'Last value covers the fixture boundary.'
];
const parallelOutlineRetrySetup=['        expected = [',
 ...parallelOutlineRetryValues.map(value=>'            '+JSON.stringify(value)+','),'        ]'];
const parallelOutlineRetryCases=[
 ['test_first_result','self.assertEqual(build_values(), expected)'],
 ...['test_adjacent_values','test_case_sensitive_input','test_empty_input','test_order_is_kept',
  'test_literal_spacing','test_final_boundary'].map(name=>[name,'self.assertTrue(True)'])
];
const parallelOutlineRetryLines=['import unittest','from parallel_outline_retry_starter import build_values','',
 'class ParallelOutlineFixture(unittest.TestCase):',
 ...parallelOutlineRetryCases.flatMap((entry,index)=>[
  ...testOutlineMethod(entry,index===0?parallelOutlineRetrySetup:[]),...testOutlinePadding(17)
 ])];
const parallelOutlineRetryExample={
 test_line:parallelOutlineRetryLines.indexOf('    def test_first_result(self):')+1,
 first_line:parallelOutlineRetryLines.indexOf(parallelOutlineRetrySetup[0])+1,
 source:parallelOutlineRetrySetup.map(line=>line.trim()).join('\n')
};
const parallelOutlineRetryCheck=[
 parallelOutlineRetryLines.indexOf('        '+parallelOutlineRetryCases[0][1])+1,parallelOutlineRetryCases[0][1]
];
const parallelOutlineRetryReads=[
 ['parallel-outline-docs',{path:parallelOutlineRetryDocs},followupLimitInstructionSource],
 ['parallel-outline-starter',{path:parallelOutlineRetryStarter},'def build_values():\n    return []\n'],
 ['parallel-outline-test',{path:parallelOutlineRetryTest},parallelOutlineRetryLines.join('\n')+'\n']
];
const parallelOutlineRetryEdits=[
 ['parallel-outline-rejected-edit','edit_file',{path:parallelOutlineRetryTest,
  observed_lines:{start:parallelOutlineRetryExample.first_line,end:parallelOutlineRetryExample.first_line},new_text:'        expected = []\n'}],
 ['parallel-outline-approved-edit','edit_file',{path:parallelOutlineRetryStarter,
  observed_lines:{start:2,end:2},new_text:'    return '+JSON.stringify(parallelOutlineRetryValues)+'\n'}]
];
const parallelOutlineRetry={wire:[],originalReads:[]};
const rereadPrompt='Reread the instruction and test sources together before completing this starter.';
const parallelReread={wire:[],originalReads:[]};
const changedRereadPrompt='Inspect the latest instruction and test sources after refreshing both files.';
const changedReread={wire:[],originalReads:[]};
const shortenedTest=parallelOutlineRetryLines.slice(0,30).join('\n')+'\n';
const changedInstructions=followupLimitInstructionSource+'New instruction after the earlier page.\n';
const rereadCalls=[
 ['reread-test','read_file',{path:parallelOutlineRetryTest,offset:1,limit:parallelOutlineRetryLines.length}],
 ['reread-instructions','read_file',{path:parallelOutlineRetryDocs,offset:1,limit:followupLimitLines.length}]
];

const paletteRecoverySeed='Confirm you are ready for the next scoped coding task.';
const paletteRecoverySeedFinal='Ready for the next coding task.';
const paletteRecoveryPrompt='Read the palette fixture and set its count to seven with one approved edit.';
const paletteRecoveryFinal='The approved edit set the fixture count to seven.';
const paletteRecoveryPath=windowDirectory+'/palette-recovery.h';
const paletteRecoveryBefore='inline constexpr int count = 0;\n';
const paletteRecoveryAfter='inline constexpr int count = 7;\n';
const paletteRecoveryCalls=[
 ['palette-native-read','read_file',{path:paletteRecoveryPath}],
 ['palette-native-edit','edit_file',{path:paletteRecoveryPath,observed_lines:{start:1,end:1},new_text:paletteRecoveryAfter}]
];
const paletteRecoveryTools=['edit_file','read_file','run_process'];
const paletteRecoveryCap=3072;
const paletteRecoveryCases=new Map([
 [paletteRecoveryPrompt,{accepted:true,typed:true,firstInput:6123,requestDigit:'e',wire:[],http:[],raw:[]}],
 ['Reject the first catalogue with a second exact input-limit response on the retry.',
  {repeat:true,typed:true,firstInput:6195,secondInput:3150,requestDigit:'f',wire:[],http:[],raw:[]}],
 ['Reject the first catalogue with malformed input-limit details.',
  {requestDigit:'7',wire:[],http:[],raw:[]}],
 ['Reject the first catalogue without a typed input-limit code.',
  {untyped:true,requestDigit:'8',wire:[],http:[],raw:[]}],
 ['Attempt a background launch on the compact native retry.',
  {background:true,typed:true,firstInput:6123,requestDigit:'9',wire:[],http:[],raw:[]}]
]);

const validationRepairPrompt='Repair the reviewed validation fixture by setting its count to seven.';
const validationRepairFinal='The approved repair set the validation fixture count to seven.';
const validationResultMarker='Verified xMind validation result';
const validationTarget='validation-first.h';
const validationBefore='inline constexpr int count = 0;\n';
const validationAfter='inline constexpr int count = 7;\n';
const validationEffect='validation-first-proof.txt';
const validationError='fixture validation failed';
const validationWorkdir='.';
const validationScript=`[IO.File]::AppendAllText('${validationEffect}','once'); [Console]::Out.Write([Environment]::CurrentDirectory); [Console]::Error.Write('${validationError}'); exit 7`;
const validationRepairCalls=[
 ['validation-repair-read','read_file',{path:validationTarget}],
 ['validation-repair-edit','edit_file',{path:validationTarget,observed_lines:{start:1,end:1},new_text:validationAfter}]
];
const validationRepairCase={wire:[],results:[]};
let validationProviderRequests=0;

const capabilityCases=new Map([
 ['Report a provider concurrency limit.',{status:429,code:'concurrency_limit_exceeded',classified:true,retry:true}],
 ['Report a temporary provider limit.',{status:429,code:'rate_limit_exceeded',classified:true,retry:true}],
 ['Report model unavailability.',{status:503,code:'model_unavailable',classified:true,retry:true}],
 ['Reject a required capability before assigning a request ID.',{status:501,code:'unsupported_capability',classified:true}],
 ['Report an unclassified HTTP 501.',{status:501,code:'unrecognized_provider_code',requestId:'1'.repeat(32)}],
 ['Report HTTP 502 with an unrelated capability code.',{status:502,code:'unsupported_capability',requestId:'2'.repeat(32)}]
]);
const capabilityRequests=new Set();

const codingCatalogueWithoutRevision=[
 'plan_tasks','inspect_plan','read_repository_instructions','list_skills','load_skill','delegate_tasks',
 'read_file','list_files','search_files','find_files','glob_files','edit_file','create_file',
 'apply_patch','restore_operation','run_process','wait_process','stop_process'
].sort();
const planCataloguePrompt='Inspect input.txt, then use native planning to read it and revise the plan to verify it again.';
const planCatalogueFollowup='Confirm that the previous native plan revision is still present in this conversation.';
const planCatalogueReadId='before-native-plan-read',planCatalogueCreateId='initial-native-plan',planCatalogueReviseId='actual-native-plan-revision';
const planCatalogueFinal='Initial native plan and revision completed.';
const planCatalogueFollowupFinal='The original native plan revision remains in history.';
const planReadTask=id=>({id,type:'tool',tool:'read_file',arguments_json:JSON.stringify({path:'input.txt'}),depends_on:[]});
const planCatalogueCreateArgs={expected_revision:0,expected_state_sequence:0,add:[planReadTask('first-read')]};
let planCatalogueRequests=0,planCatalogueFollowupRequests=0,noPlanBody,planCatalogueReviseArgs,planCatalogueRevisionResult,planCatalogueBytes;

const call=(index,id,name,args)=>({index,id,type:'function',function:{name,arguments:JSON.stringify(args)}});
const argumentShape=parameters=>JSON.parse(JSON.stringify(parameters,(key,value)=>key==='description'?undefined:value));
const send=(response,id,model,delta,finish)=>{
 response.writeHead(200,{'content-type':'text/event-stream'});
 response.end('data: '+JSON.stringify({id,model,choices:[{index:0,delta,finish_reason:finish}],usage:{prompt_tokens:7,completion_tokens:3,total_tokens:10}})+'\n\ndata: [DONE]\n\n');
};
let requests=0,editRequests=0,beforeEditRetry,deliveredEdit,failure,child,stdout='',stderr='',lastRemaining;
let lineRequests=0,beforeLineRetry,deliveredLineRead,deliveredLineEdit,lastLineRemaining;
let hintRequests=0,beforeHintRetry,deliveredHintEdit;
const provider=createServer((request,response)=>{const chunks=[];request.on('data',chunk=>chunks.push(chunk));request.on('end',async()=>{try{
 ++validationProviderRequests;
 const wire=Buffer.concat(chunks),input=wire.toString('utf8');
  assert.equal(request.headers.authorization,'Bearer '+key);assert(!input.includes(key));assert(!input.includes(privateMarker));const body=JSON.parse(input);assert.equal(body.stream,true);assert.match(body.messages[0].content,/CODING_SERVER_GUIDANCE/);assert.match(body.messages[0].content,/Do not repeat an identical diagnostic command|repeat diagnostics only after inputs change\./);
 const compactUserPrompts=body.messages.filter(message=>message.role==='user').map(message=>message.content);
  const windowCase=windowCases.get(compactUserPrompts.at(-1));
  const testOutlineCase=testOutlineCases.get(compactUserPrompts.at(-1));
  const firstPageCase=firstPageCases.get(compactUserPrompts.at(-1));
  const parallelCase=compactUserPrompts.at(-1)===parallelPrompt;
  const terminalFollowup=compactUserPrompts.at(-1)===terminalLongFollowup;
  const terminalCase=terminalCases.get(terminalFollowup?terminalLongPrompt:compactUserPrompts.at(-1));
  const switchFollowup=compactUserPrompts.at(-1)===supersededSwitchFollowup;
  const supersededSwitchCase=supersededSwitchCases.get(switchFollowup?supersededSwitchMixedPrompt:compactUserPrompts.at(-1));
  const consumedPageCase=consumedPageCases.get(compactUserPrompts.at(-1));
  const pagingStarter=compactUserPrompts.at(-1)===pagingStarterPrompt;
  const pagingProgressCase=pagingProgressCases.get(compactUserPrompts.at(-1));
  assert.equal(body.model,parallelCase||supersededSwitchCase||consumedPageCase||pagingStarter||pagingProgressCase?smallWindowModel:
   (windowCase?.model??firstPageCase?.model??testOutlineCase?.model??terminalCase?.model??'coding-server-fixture'));
  if(compactUserPrompts.at(-1)?.includes(validationRepairPrompt)){
   const phase=validationRepairCase.wire.push(createHash('sha256').update(wire).digest('hex'));
   assert(phase<=3);
   const prompt=compactUserPrompts.at(-1);
   const markerAt=prompt.indexOf(validationResultMarker);
   assert(markerAt>=0);
   const reportStart=prompt.indexOf('{',markerAt+validationResultMarker.length);
   const reportEnd=prompt.lastIndexOf('}');
   assert(reportStart>markerAt&&reportEnd>reportStart);
   const report=JSON.parse(prompt.slice(reportStart,reportEnd+1));
   assert.equal(report.profile_id,powerShellProfile);
   assert.equal(report.workdir,validationWorkdir);
   assert.equal(report.exit_code,7);
   assert.equal(report.stdout_excerpt,validationRepairCase.reportWorkingDirectory);
   assert.equal(report.stderr_excerpt,validationError);
   assert.equal(report.operation_id,validationRepairCase.validationOperation);
   if(phase===1)validationRepairCase.userMessage=prompt;
   else assert.equal(prompt,validationRepairCase.userMessage);
   const results=body.messages.filter(({role})=>role==='tool');
   const admitted=validationRepairCalls.slice(0,phase-1);
   assert.deepEqual(results.map(({tool_call_id})=>tool_call_id),admitted.map(([id])=>id));
   assert.deepEqual(body.messages.flatMap(message=>message.tool_calls??[]).map(({id,function:tool})=>
    [id,tool.name,tool.arguments]),admitted.map(([id,name,args])=>[id,name,JSON.stringify(args)]));
   if(phase>=2){
    const read=JSON.parse(results[0].content);
    assert.equal(read.path,validationTarget);
    assert.equal(read.content,validationBefore);
    validationRepairCase.results[0]=results[0].content;
   }
   if(phase===3){
    validationRepairCase.results[1]=results[1].content;
    send(response,'validation-repair-final',body.model,{role:'assistant',content:validationRepairFinal},'stop');
   }else{
    const [id,name,args]=validationRepairCalls[phase-1];
    send(response,id,body.model,{role:'assistant',tool_calls:[call(0,id,name,args)]},'tool_calls');
   }
   return;
  }

  if([parallelOutlineRetryPrompt,rereadPrompt,changedRereadPrompt].includes(compactUserPrompts.at(-1))){
   const modified=compactUserPrompts.at(-1)===changedRereadPrompt;
   const reread=modified||compactUserPrompts.at(-1)===rereadPrompt;
   const scenario=modified?changedReread:reread?parallelReread:parallelOutlineRetry;
   const phase=scenario.wire.push(createHash('sha256').update(wire).digest('hex'));
   assert(phase<=(reread?5:4),'A typed provider limit permits one retry in this turn');
   assert.deepEqual(compactUserPrompts,[modified?changedRereadPrompt:reread?rereadPrompt:parallelOutlineRetryPrompt]);
   const controls={tools:body.tools,tool_choice:body.tool_choice};
   if(phase===1)scenario.controls=controls;
   else assert.deepEqual(controls,scenario.controls);
   assert.deepEqual(body.tools.map(({function:tool})=>tool.name).sort(),[...compactTools].sort());
   const reads=parallelOutlineRetryReads.map(([id,args])=>[id,'read_file',args]);
   const expectedCalls=phase===1?[]:phase<=3?reads:!reread?[...reads,...parallelOutlineRetryEdits]:
    phase===4?[...(modified?reads:reads.slice(1)),...rereadCalls]:[...reads,...rereadCalls,parallelOutlineRetryEdits[1]];

   const results=body.messages.filter(({role})=>role==='tool');
   assert.deepEqual(results.map(({tool_call_id})=>tool_call_id),expectedCalls.map(([id])=>id));
   assert.deepEqual(body.messages.flatMap(message=>message.tool_calls??[]).map(({id,function:tool})=>
    [id,tool.name,tool.arguments]),expectedCalls.map(([id,name,args])=>[id,name,JSON.stringify(args)]));
   if(phase===1){
    send(response,'parallel-outline-reads',body.model,{role:'assistant',tool_calls:
     reads.map(([id,name,args],index)=>call(index,id,name,args))},'tool_calls');
   }else if(phase===2){
    scenario.rejectedBytes=wire.length;
    for(const [index,[,args,source]] of parallelOutlineRetryReads.entries()){
     const raw=results[index].content,receipt=JSON.parse(raw);
     assert.equal(receipt.path,args.path);
     assert.equal(receipt.content,source);
     assert.deepEqual(Object.keys(receipt).sort(),['content','folder_id','path','workspace_id','workspace_revision']);
     scenario.originalReads.push(raw);
    }
    response.writeHead(400,{'content-type':'application/json','x-request-id':'4'.repeat(32)});
    response.end(JSON.stringify({error:{type:'context_length_exceeded',code:'context_length_exceeded',
     message:'The rendered chat input has 4421 tokens; this model profile allows at most 3072 input tokens',param:null}}));
   }else if(phase===3){
    assert(wire.length<scenario.rejectedBytes);
    const [docs,starter,test]=results.map(({content})=>content);
    assert.equal(starter,scenario.originalReads[1],'The editable starter result remains exact');
    const outline=JSON.parse(test);
    assert.equal(outline.model_test_outline,true,'A typed retry must outline the implicit Python test in the closed parallel read group');
    assert.equal(outline.path,parallelOutlineRetryTest);
    assert.equal(outline.source_lines,parallelOutlineRetryLines.length);
    assert.equal(outline.source_omitted,true);
    assert.equal(outline.omitted_tests??0,0);
    assert(!Object.hasOwn(outline,'next_offset')&&!Object.hasOwn(outline,'model_read_page'));
    assert.deepEqual(outline.tests.map(row=>row.slice(0,2)),parallelOutlineRetryCases.map(([name])=>
     [parallelOutlineRetryLines.indexOf('    def '+name+'(self):')+1,name]));
    assert.deepEqual(outline.tests[0].slice(2),parallelOutlineRetryCheck);
    assert.deepEqual(outline.example,parallelOutlineRetryExample);
    const page=JSON.parse(docs);
    assert.equal(page.model_read_page,true);
    assert.equal(page.path,parallelOutlineRetryDocs);
    assert.equal(page.offset,1);
    assert(Number.isSafeInteger(page.lines_read)&&page.lines_read>0&&page.lines_read<followupLimitLines.length);
    assert.equal(page.content,followupLimitLines.slice(0,page.lines_read).join(''));
    assert.equal(page.next_offset,page.lines_read+1);
    const [docsBytes,starterBytes,testBytes]=[docs,starter,test].map(escapedToolResultBytes);
    assert(testBytes>Math.floor((parallelReadWireBudget-starterBytes)/2),
     'The representative example must require borrowing from the old equal share');
    assert(testBytes<=readPageWireBudget&&docsBytes+starterBytes+testBytes<=parallelReadWireBudget);
    if(reread){
     if(modified){
      await writeFile(join(workspace,parallelOutlineRetryTest),shortenedTest);
      await writeFile(join(workspace,parallelOutlineRetryDocs),changedInstructions);
     }
     scenario.admittedOutline=test;
     scenario.admittedPage=page.content;
     send(response,'reread-sources',body.model,{role:'assistant',tool_calls:
      rereadCalls.map(([id,name,args],index)=>call(index,id,name,args))},'tool_calls');
     return;
    }
    send(response,'parallel-outline-edits',body.model,{role:'assistant',tool_calls:
     parallelOutlineRetryEdits.map(([id,name,args],index)=>call(index,id,name,args))},'tool_calls');
   }else if(reread){
    if(modified){
     assert.equal(phase,4);
     assert.notEqual(results[2].content,scenario.admittedOutline,'A shortened test file cannot validate the former outline');
     assert.equal(JSON.parse(results[0].content).path,parallelOutlineRetryDocs);
     send(response,'reread-changed-final',body.model,{role:'assistant',content:parallelOutlineRetryFinal},'stop');
    }else if(phase===4){
     const [starter,outline,testPage,docsPage]=results.map(row=>row.content);
     assert.equal(starter,scenario.originalReads[1]);
     assert.equal(outline,scenario.admittedOutline,'An admitted test outline must survive a later parallel read');
     const pages=[testPage,docsPage].map(JSON.parse);
     assert(pages.every(page=>page.model_read_page===true&&page.offset===1&&page.has_more));
     assert.equal(pages[0].path,parallelOutlineRetryTest);
     assert.equal(pages[1].path,parallelOutlineRetryDocs);
     assert(pages[1].content.startsWith(scenario.admittedPage));
     const [id,name,args]=parallelOutlineRetryEdits[1];
     send(response,'reread-approved-edit',body.model,{role:'assistant',tool_calls:[call(0,id,name,args)]},'tool_calls');
    }else{
     assert.equal(JSON.parse(results.at(-1).content).path,parallelOutlineRetryStarter);
     send(response,'reread-final',body.model,{role:'assistant',content:parallelOutlineRetryFinal},'stop');
    }
   }else{
    const rejected=JSON.parse(results[3].content);
    assert.deepEqual(rejected,readRequired,'The outline cannot authorize an observed-line edit');
    const edited=JSON.parse(results[4].content);
    assert.equal(edited.path,parallelOutlineRetryStarter);
    scenario.editResults=results.slice(3).map(({content})=>content);
    send(response,'parallel-outline-final',body.model,{role:'assistant',content:parallelOutlineRetryFinal},'stop');
   }
   return;
  }

  if(compactUserPrompts.at(-1)===followupLimitSeed){
   assert.deepEqual(compactUserPrompts,[followupLimitSeed]);
   assert.deepEqual(body.messages.map(({role})=>role),['system','user']);
   send(response,'followup-limit-seed',body.model,{role:'assistant',content:followupLimitSeedFinal},'stop');
   return;
  }
  if(compactUserPrompts.at(-1)===followupLimitPrompt){
   const phase=followupLimit.wire.push(createHash('sha256').update(wire).digest('hex'));
   assert(phase<=4,'Only one model retry may follow the exact input-limit rejection');
   assert.deepEqual(compactUserPrompts,[historyPrompt(followupLimitSeed),followupLimitPrompt]);
   assert(body.messages.some(({role,content})=>role==='assistant'&&content===followupLimitSeedFinal));
   const results=body.messages.filter(message=>message.role==='tool');
   const expectedCalls=phase===1?[]:followupLimitReads.map(([id,args])=>[id,'read_file',args]);
   if(phase>=3)expectedCalls.push([followupLimitProcess,'run_process',followupLimitArgs]);
   assert.deepEqual(results.map(message=>message.tool_call_id),expectedCalls.map(([id])=>id));
   assert.deepEqual(body.messages.flatMap(message=>message.tool_calls??[]).map(({id,function:tool})=>
    [id,tool.name,tool.arguments]),expectedCalls.map(([id,name,args])=>[id,name,JSON.stringify(args)]));
   const controls={tools:body.tools,tool_choice:body.tool_choice};
   if(phase===1)followupLimit.controls=controls;
   else assert.deepEqual(controls,followupLimit.controls);
   const requestId='d'.repeat(31)+phase;
   response.setHeader('x-request-id',requestId);
   if(phase===1){
    followupLimit.http.push([200,requestId]);
    send(response,'followup-limit-inspection',body.model,{role:'assistant',tool_calls:
     followupLimitReads.map(([id,args],index)=>call(index,id,'read_file',args))},'tool_calls');
    return;
   }
   if(phase===2){
    for(const [index,[,args,source]] of followupLimitReads.entries()){
     const {content}=results[index],original=JSON.parse(content);
     assert.equal(original.path,args.path);
     assert.equal(original.content,source);
     assert(!Object.hasOwn(original,'model_read_page'));
     followupLimit.originalReads.push(content);
    }
    const combinedReadBytes=followupLimit.originalReads.reduce((total,raw)=>total+escapedToolResultBytes(raw),0);
    const combinedSourceBytes=followupLimitReads.reduce((total,[,,source])=>total+escapedStreamBytes(source),0);
    assert(combinedReadBytes>1536&&combinedReadBytes<=3072);
    assert(combinedSourceBytes<=2048,'The old fallback must keep both sources complete');
    followupLimit.http.push([200,requestId]);
    send(response,followupLimitProcess,body.model,{role:'assistant',tool_calls:
     [call(0,followupLimitProcess,'run_process',followupLimitArgs)]},'tool_calls');
    return;
   }
   assert.equal(results[0].content,followupLimit.originalReads[0],'The short starter read stays exact');
   const listing=JSON.parse(results[2].content);
   assert.equal(listing.profile_id,powerShellProfile);
   assert.equal(listing.exit_code,0);
   assert.equal(listing.termination,'exited');
   assert.equal(listing.process_tree_retired,true);
   assert.equal(listing.stdout.data,followupLimitListing);
   assert.equal(listing.stderr.data,'');
   const messageBytes=Buffer.byteLength(JSON.stringify(body.messages));
   if(phase===3){
    assert.equal(results[1].content,followupLimit.originalReads[1]);
    followupLimit.originalProcess=results[2].content;
    followupLimit.rejectedMessageBytes=messageBytes;
    followupLimit.rejectedWireBytes=wire.length;
   }else{
    assert.equal(listing.operation_id,JSON.parse(followupLimit.originalProcess).operation_id);
    assert(wire.length<followupLimit.rejectedWireBytes);
   }
   // This deterministic provider fixture charges one input unit for each four
   // bytes of serialized messages changed after the first rejection.
   const inputTokens=followupLimitOriginalInput-Math.floor((followupLimit.rejectedMessageBytes-messageBytes)/4);
   if(inputTokens>followupLimitMaxInput){
    followupLimit.http.push([400,requestId]);
    const message='The rendered chat input has '+inputTokens+' tokens; this model profile allows at most '+followupLimitMaxInput+' input tokens';
    response.writeHead(400,{'content-type':'application/json'});
    response.end(JSON.stringify({error:{type:'context_length_exceeded',code:'context_length_exceeded',message,param:null}}));
    return;
   }
   assert.equal(phase,4);
   const page=JSON.parse(results[1].content);
   assert.equal(page.path,followupLimitInstructions);
   assert.equal(page.model_read_page,true);
   assert.equal(page.offset,1);
   assert.equal(page.has_more,true);
   assert(Number.isSafeInteger(page.lines_read)&&page.lines_read>0&&page.lines_read<followupLimitLines.length);
   assert.equal(page.next_offset,1+page.lines_read);
   assert.equal(page.content,followupLimitLines.slice(0,page.lines_read).join(''));
   assert(escapedToolResultBytes(results[1].content)<=readPageWireBudget);
   followupLimit.http.push([200,requestId]);
   send(response,'followup-limit-final',body.model,{role:'assistant',content:followupLimitFinal},'stop');
   return;
  }

  if(compactUserPrompts.at(-1)===paletteRecoverySeed){
   assert.deepEqual(compactUserPrompts,[paletteRecoverySeed]);
   assert.deepEqual(body.messages.map(({role})=>role),['system','user']);
   send(response,'palette-seed',body.model,{role:'assistant',content:paletteRecoverySeedFinal},'stop');
   return;
  }
  const paletteCase=paletteRecoveryCases.get(compactUserPrompts.at(-1));
  if(paletteCase){
   const {accepted,repeat,background,typed,untyped,firstInput,secondInput,requestDigit}=paletteCase;
   const phase=paletteCase.wire.push(createHash('sha256').update(wire).digest('hex'));
   assert(phase<=(accepted?4:typed?2:1),'A typed first-call rejection permits at most one compact retry');
   assert.deepEqual(compactUserPrompts,accepted?[historyPrompt(paletteRecoverySeed),paletteRecoveryPrompt]:[compactUserPrompts.at(-1)]);
   if(accepted)assert(body.messages.some(({role,content})=>role==='assistant'&&content===paletteRecoverySeedFinal));
   const results=body.messages.filter(({role})=>role==='tool');
   const deliveredCalls=paletteRecoveryCalls.slice(0,Math.max(0,phase-2));
   assert.deepEqual(results.map(message=>message.tool_call_id),deliveredCalls.map(([id])=>id));
   assert.deepEqual(body.messages.flatMap(message=>message.tool_calls??[]).map(({id,function:tool})=>
    [id,tool.name,tool.arguments]),deliveredCalls.map(([id,name,args])=>[id,name,JSON.stringify(args)]));
   const names=body.tools.map(tool=>tool.function.name).sort();
   if(phase===1){
    assert.deepEqual(names,codingCatalogueWithoutRevision);
    paletteCase.fullWireBytes=wire.length;
    paletteCase.fullToolBytes=Buffer.byteLength(JSON.stringify(body.tools));
    paletteCase.toolChoice=body.tool_choice;
   }else{
    assert.deepEqual(names,paletteRecoveryTools);
    assert.deepEqual(body.tool_choice,paletteCase.toolChoice);
    if(phase===2){
     assert(wire.length<paletteCase.fullWireBytes,'The first retry must send fewer REST bytes');
     assert(Buffer.byteLength(JSON.stringify(body.tools))<paletteCase.fullToolBytes);
     const process=body.tools.find(tool=>tool.function.name==='run_process').function.parameters.properties;
     assert(!Object.hasOwn(process,'background')&&!Object.hasOwn(process,'persistent'));
     paletteCase.compactTools=body.tools;
    }else{
     assert.deepEqual(body.tools,paletteCase.compactTools,'The reduced native definitions stay exact through the active turn');
    }
   }
   const requestId=requestDigit.repeat(31)+phase;
   response.setHeader('x-request-id',requestId);
   if(phase===1||repeat){
    paletteCase.http.push([400,requestId]);
    const code=untyped?'invalid_request_error':'context_length_exceeded';
    const reportedInput=phase===1?firstInput:secondInput;
    const message=typed||untyped?
     'The rendered chat input has '+(reportedInput??6123)+' tokens; this model profile allows at most '+paletteRecoveryCap+' input tokens':
     'The rendered chat input exceeds this model profile input limit';
    response.writeHead(400,{'content-type':'application/json'});
    response.end(JSON.stringify({error:{type:code,code,message,param:null}}));
    return;
   }
   paletteCase.http.push([200,requestId]);
   if(background){
    const args={...followupLimitArgs,background:true};
    send(response,'palette-native-background',body.model,{role:'assistant',tool_calls:
     [call(0,'palette-native-background','run_process',args)]},'tool_calls');
    return;
   }
   if(phase===3){
    paletteCase.raw.push(results[0].content);
    const original=JSON.parse(results[0].content);
    assert.equal(original.path,paletteRecoveryPath);
    assert.equal(original.content,paletteRecoveryBefore);
   }
   if(phase===4){
    assert.equal(results[0].content,paletteCase.raw[0]);
    paletteCase.raw.push(results[1].content);
    send(response,'palette-native-final',body.model,{role:'assistant',content:paletteRecoveryFinal},'stop');
   }else{
    const [id,name,args]=paletteRecoveryCalls[phase-2];
    send(response,id,body.model,{role:'assistant',tool_calls:[call(0,id,name,args)]},'tool_calls');
   }
   return;
  }

  const inputLimitCase=inputLimitCases.get(compactUserPrompts.at(-1));
  if(inputLimitCase){
   const phase=inputLimitCase.wire.push(createHash('sha256').update(wire).digest('hex'));
   assert(phase<=(inputLimitCase.recover?3:2),'The rejected model request may be recovered at most once');
   const requestId=(inputLimitCase.repeat?'c':inputLimitCase.recover?'a':'b').repeat(31)+phase;
   const status=phase===2||(phase===3&&inputLimitCase.repeat)?400:200;
   inputLimitCase.http.push([status,requestId]);
   response.setHeader('x-request-id',requestId);
   const rejectInput=()=>{
    const message=inputLimitCase.recover?
     'The rendered chat input has 4012 tokens; this model profile allows at most 3072 input tokens':
     "The rendered chat input has 4012 tokens, exceeding the model's 3072-token input limit.";
    response.writeHead(400,{'content-type':'application/json'});
    response.end(JSON.stringify({error:{type:'context_length_exceeded',code:'context_length_exceeded',message,param:null}}));
   };
   const results=body.messages.filter(message=>message.role==='tool');
   const assistantCalls=body.messages.flatMap(message=>message.tool_calls??[]);
   assert.deepEqual(results.map(message=>message.tool_call_id),phase===1?[]:[inputLimitReadId]);
   assert.deepEqual(assistantCalls.map(item=>[item.id,item.function.name,item.function.arguments]),
    phase===1?[]:[[inputLimitReadId,'read_file',JSON.stringify(inputLimitArgs)]]);
   if(phase===1){
    send(response,inputLimitReadId,body.model,{role:'assistant',tool_calls:[call(0,inputLimitReadId,'read_file',inputLimitArgs)]},'tool_calls');
   }else if(phase===2){
    const original=JSON.parse(results[0].content);
    assert.equal(original.path,firstPagePath);
    assert.equal(original.content,firstPageSource,'The unconfigured model first receives the complete native read');
    assert(!Object.hasOwn(original,'model_read_page')&&!Object.hasOwn(original,'next_offset'));
    assert(Buffer.byteLength(original.content)>4096);
    inputLimitCase.raw=results[0].content;
    inputLimitCase.rejectedBytes=wire.length;
    inputLimitCase.controls={tools:body.tools,tool_choice:body.tool_choice};
    rejectInput();
   }else{
    assert(wire.length<inputLimitCase.rejectedBytes,'The new dispatch must have a strictly shorter REST body');
    assert.deepEqual({tools:body.tools,tool_choice:body.tool_choice},inputLimitCase.controls);
    const page=JSON.parse(results[0].content);
    assert.equal(page.path,firstPagePath);
    assert.equal(page.model_read_page,true);
    assert.equal(page.offset,1);
    assert(Number.isSafeInteger(page.lines_read)&&page.lines_read>0&&page.lines_read<firstPageLines.length);
    assert.equal(page.content,firstPageLines.slice(0,page.lines_read).join(''));
    assert.equal(page.next_offset,1+page.lines_read);
    assert.equal(page.has_more,true);
    assert.equal(page.truncated,true);
    assert(Buffer.byteLength(JSON.stringify(results[0].content))-2<=768);
    if(inputLimitCase.repeat)rejectInput();
    else send(response,'input-limit-final',body.model,{role:'assistant',content:inputLimitFinal},'stop');
   }
   return;
  }
  if(pagingStarter){
   const {id,name,args}=pagingStarterCall;
   const phase=pagingStarterCase.wire.push(createHash('sha256').update(wire).digest('hex'));
   assert(phase<=2);
   const results=body.messages.filter(({role})=>role==='tool');
   assert.deepEqual(results.map(({tool_call_id})=>tool_call_id),phase===1?[]:[id]);
   if(phase===1){
    send(response,id,body.model,{role:'assistant',tool_calls:[call(0,id,name,args)]},'tool_calls');
   }else{
    const result=JSON.parse(results[0].content);
    assert.equal(result.path,args.path);
    assert.equal(result.content,pagingStarterCase.expectedContent);
    assert(!Object.hasOwn(result,'model_read_page'));
    pagingStarterCase.result=results[0];
    send(response,'paging-starter-final',body.model,{role:'assistant',content:pagingStarterFinal},'stop');
   }
   return;
  }
  if(pagingProgressCase){
   const {calls,barrier}=pagingProgressCase;
   const phase=pagingProgressCase.wire.push(createHash('sha256').update(wire).digest('hex'));
   assert(phase<=5);
   const controls={tools:body.tools,tool_choice:body.tool_choice};
   if(phase===1)pagingProgressCase.controls=controls;
   else assert.deepEqual(controls,pagingProgressCase.controls);
   assert.equal(body.messages[0].role,'system');
   assert.equal(body.messages[0].content.split(pagingProgressMarker).length-1,phase===4&&!barrier?1:0);
   assert(!body.messages.slice(1).some(message=>message.content?.includes(pagingProgressMarker)));
   const results=body.messages.filter(message=>message.role==='tool');
   const resultByCall=new Map(results.map(result=>[result.tool_call_id,result]));
   const collapse=!barrier&&phase>=4;
   const visibleCalls=collapse?calls.slice(-2):calls;
   const expectedCalls=barrier?visibleCalls:[pagingStarterCall,...visibleCalls];
   assert.deepEqual(results.map(message=>message.tool_call_id),expectedCalls.map(({id})=>id),
    'The paging chain retains only its newest consumed reference and live page after the second exact advance');
   assert.deepEqual(body.messages.flatMap(message=>message.tool_calls??[]).map(item=>[item.id,item.function.name,item.function.arguments]),
    expectedCalls.map(({id,name,args})=>[id,name,JSON.stringify(args)]));
   if(!barrier){
    assert.equal(compactUserPrompts.length,2);
    assert.equal(compactUserPrompts[0],historyPrompt(pagingStarterPrompt));
    assert.deepEqual(resultByCall.get(pagingStarterCall.id),pagingStarterCase.result);
   }
   const {path,lines}=pagingProgressSource;
   const args={path};
   if(calls.length){
    const liveRead=calls.findLast(({name})=>name==='read_file');
    const liveResult=resultByCall.get(liveRead.id);
    const latest=JSON.parse(liveResult.content),expectedOffset=liveRead.args.offset??1;
    assert.equal(latest.model_read_page,true);
    assert.equal(latest.path,path);
    assert.equal(latest.offset,expectedOffset);
    assert(Number.isSafeInteger(latest.lines_read)&&latest.lines_read>0);
    assert.equal(latest.content,lines.slice(expectedOffset-1,expectedOffset+latest.lines_read-1).join(''));
    assert.equal(latest.next_offset,expectedOffset+latest.lines_read);
    args.offset=latest.next_offset;
    args.limit=48;
    if(!barrier&&phase===3){
     const [first]=calls;
     const firstAssistant=body.messages.find(message=>message.tool_calls?.some(call=>call.id===first.id));
     const firstResult=resultByCall.get(first.id);
     const firstReference=JSON.parse(firstResult.content);
     assert.equal(firstReference.model_read_page_reference,true);
     assert.equal(firstReference.path,path);
     assert.equal(firstReference.first_line,1);
     assert.equal(firstReference.last_line,latest.offset-1);
     assert.equal(firstReference.continued_at,latest.offset);
     assert.equal(typeof firstReference.folder_id,'string');
     assert(firstReference.folder_id.length>0);
     pagingProgressCase.firstPair=[firstAssistant,firstResult];
     pagingProgressCase.firstReference=firstReference;
    }
    if(collapse){
     const anchor=calls.at(-2),anchorResult=resultByCall.get(anchor.id);
     const reference=JSON.parse(anchorResult.content),first=pagingProgressCase.firstReference;
     assert.deepEqual(reference,{model_read_page_reference:true,path,folder_id:first.folder_id,
      first_line:anchor.args.offset,last_line:latest.offset-1,continued_at:latest.offset,
      earlier_consumed_first_line:first.first_line});
     if(phase===4){
      // Restore the old pair and remove the new range field, keeping the rest of the request exact.
      const legacyBody=structuredClone(body);
      const oldAnchor=legacyBody.messages.find(message=>message.tool_call_id===anchor.id);
      const {earlier_consumed_first_line,...legacyReference}=reference;
      oldAnchor.content=JSON.stringify(legacyReference);
      const anchorIndex=legacyBody.messages.findIndex(message=>message.tool_calls?.some(call=>call.id===anchor.id));
      assert(anchorIndex>=0);
      legacyBody.messages.splice(anchorIndex,0,...pagingProgressCase.firstPair);
      assert(Buffer.byteLength(JSON.stringify(legacyBody))>Buffer.byteLength(JSON.stringify(body)),
       'The full REST request must shrink at the second verified cursor advance');
     }
    }
    if(barrier&&phase===3)pagingProgressCase.pageBeforeBarrier=liveResult.content;
    if(barrier&&phase===4){
     assert.equal(results.at(-1).content,missingEditRaw);
     assert.equal(liveResult.content,pagingProgressCase.pageBeforeBarrier);
    }
    if(barrier&&phase===5){
     for(const [previous,next] of [[0,1],[1,3]]){
      const reference=JSON.parse(results[previous].content);
      assert.equal(reference.model_read_page_reference,true,'Both exact cursor advances must still be linked');
      assert.equal(reference.continued_at,calls[next].args.offset);
      assert(!Object.hasOwn(reference,'earlier_consumed_first_line'));
     }
    }
   }
   if(phase===5)send(response,'paging-progress-final',body.model,{role:'assistant',content:pagingProgressFinal},'stop');
   else{
    const id=`paging-progress-${phase}`;
    const reject=barrier&&phase===3;
    const name=reject?'edit_file':'read_file',argumentsForCall=reject?missingEditCalls[0][1]:args;
    calls.push({id,name,args:argumentsForCall});
    send(response,id,body.model,{role:'assistant',tool_calls:[call(0,id,name,argumentsForCall)]},'tool_calls');
   }
   return;
  }
  if(consumedPageCase){
   const {sources,matched}=consumedPageCase;
   const phase=consumedPageCase.wire.push(createHash('sha256').update(wire).digest('hex'));
   assert(phase<=3);
   assert(!body.messages.some(message=>message.content?.includes(pagingProgressMarker)));
   const calls=body.messages.flatMap(message=>message.tool_calls??[]);
   const results=body.messages.filter(message=>message.role==='tool');
   if(phase===1){
    assert.deepEqual(calls,[]);
    assert.deepEqual(results,[]);
    consumedPageCase.starts=sources.map(({path},index)=>({id:`consume-page-start-${index}`,args:{path}}));
    send(response,'consume-page-start',body.model,{role:'assistant',tool_calls:
     consumedPageCase.starts.map(({id,args},index)=>call(index,id,'read_file',args))},'tool_calls');
   }else if(phase===2){
    const expected=consumedPageCase.starts.map(({id})=>id);
    assert.deepEqual(calls.map(item=>item.id),expected);
    assert.deepEqual(results.map(message=>message.tool_call_id),expected);
    consumedPageCase.advertised=results.map((message,index)=>{
     const source=sources[index],page=JSON.parse(message.content);
     assert.equal(page.model_read_page,true);
     assert(!Object.hasOwn(page,'model_read_page_reference'));
     for(const field of readScopeFields)assert(!Object.hasOwn(page,field));
     assert.equal(page.path,source.path);
     assert.equal(page.offset,1);
     assert(Number.isSafeInteger(page.lines_read)&&page.lines_read>0);
     assert.equal(page.content,source.lines.slice(0,page.lines_read).join(''));
     assert.equal(page.next_offset,page.offset+page.lines_read);
     return {page,wire:message.content};
    });
    consumedPageCase.continuations=consumedPageCase.advertised.map(({page},index)=>({id:`consume-page-next-${index}`,
     args:{path:page.path,offset:page.next_offset+(matched?0:1),limit:2}}));
    send(response,'consume-page-followup',body.model,{role:'assistant',tool_calls:
     consumedPageCase.continuations.map(({id,args},index)=>call(index,id,'read_file',args))},'tool_calls');
   }else{
    const expected=[...consumedPageCase.starts,...consumedPageCase.continuations].map(({id})=>id);
    assert.deepEqual(calls.map(item=>item.id),expected);
    assert.deepEqual(results.map(message=>message.tool_call_id),expected);
    for(const [index,{page,wire:advertised}] of consumedPageCase.advertised.entries()){
     const earlier=JSON.parse(results[index].content);
     if(matched){
      assert.equal(earlier.model_read_page_reference,true);
      assert.equal(earlier.path,page.path);
      assert.equal(earlier.first_line,page.offset);
      assert.equal(earlier.last_line,page.offset+page.lines_read-1);
      assert.equal(earlier.continued_at,page.next_offset);
      for(const field of ['content','has_more','next_offset','model_read_page'])assert(!Object.hasOwn(earlier,field));
     }else if(index===0){
      assert.deepEqual(earlier,{path:page.path,model_read_reference:true});
     }else{
      assert.deepEqual(Object.keys(earlier).filter(key=>key!=='truncated_lines').sort(),
       ['content','historical_excerpt','offset','path','truncated']);
      assert.equal(earlier.historical_excerpt,true);
      assert.equal(earlier.truncated,true);
      assert.equal(earlier.path,page.path);
      assert.equal(earlier.offset,page.offset);
      assert(earlier.content.length>0&&page.content.startsWith(earlier.content));
      assert.equal(Buffer.from(earlier.content).toString('utf8'),earlier.content);
     }
     assert(Buffer.byteLength(JSON.stringify(results[index].content))<Buffer.byteLength(JSON.stringify(advertised)));
    }
    consumedPageCase.latest=results.slice(sources.length).map((message,index)=>{
     const {path,offset,limit}=consumedPageCase.continuations[index].args;
     const next=JSON.parse(message.content);
     assert.equal(next.path,path);
     assert.equal(next.offset,offset);
     assert.equal(next.lines_read,limit);
     assert.equal(next.next_offset,offset+limit);
     assert.equal(next.content,sources[index].lines.slice(offset-1,offset-1+limit).join(''));
     assert(!Object.hasOwn(next,'model_read_page')&&!Object.hasOwn(next,'model_read_page_reference'));
     return message.content;
    });
    send(response,'consume-page-final',body.model,{role:'assistant',content:consumedPageFinal},'stop');
   }
   return;
  }
  if(supersededSwitchCase){
   const wireReceipts=switchFollowup?supersededSwitchCase.followupWire:supersededSwitchCase.wire;
   const received=wireReceipts.push(createHash('sha256').update(wire).digest('hex'));
   assert(received<=(switchFollowup?1:3));
   const phase=switchFollowup?4:received;
   if(switchFollowup){
    assert.deepEqual(compactUserPrompts,[historyPrompt(supersededSwitchMixedPrompt),supersededSwitchFollowup]);
    assert(body.messages.some(({role,content})=>role==='assistant'&&content===powerShellFinal));
   }
   const calls=body.messages.flatMap(message=>message.tool_calls??[]);
   const results=body.messages.filter(message=>message.role==='tool');
   const noteCount=body.messages.filter(message=>message.role==='system'&&message.content.includes(supersededSwitchNote)).length;
   const [rejectedId,rejectedArgs]=powerShellCalls[0],correctedId=powerShellCalls[1][0];
   const {matched,sibling,workdir}=supersededSwitchCase;
   const correctedArgs={...powerShellCalls[1][1],workdir};
   const initialCalls=[...(sibling?[sibling]:[]),[rejectedId,'run_process',rejectedArgs]];
   if(phase===1){
    assert.deepEqual(calls,[]);
    assert.deepEqual(results,[]);
    assert.equal(noteCount,0);
    send(response,rejectedId,body.model,{role:'assistant',tool_calls:
     initialCalls.map(([id,name,args],index)=>call(index,id,name,args))},'tool_calls');
   }else if(phase===2){
    const expected=initialCalls.map(([id])=>id);
    assert.deepEqual(calls.map(item=>item.id),expected);
    assert.deepEqual(results.map(message=>message.tool_call_id),expected);
    assert.equal(noteCount,0);
    if(sibling){
     const read=JSON.parse(results[0].content);
     assert.equal(read.path,sibling[2].path);
     assert.equal(read.content,marker);
     supersededSwitchCase.siblingCall=calls[0];
     supersededSwitchCase.siblingResult=results[0];
    }
    assert.deepEqual(JSON.parse(results.at(-1).content),powerShellRejection);
    supersededSwitchCase.rejected=results.at(-1).content;
    await supersededSwitchCase.beforeCorrection();
    send(response,correctedId,body.model,{role:'assistant',tool_calls:[call(0,correctedId,'run_process',correctedArgs)]},'tool_calls');
   }else{
    const expected=initialCalls.filter(([id])=>!matched||id!==rejectedId).map(([id])=>id);
    expected.push(correctedId);
    assert.deepEqual(calls.map(item=>item.id),expected);
    assert.deepEqual(results.map(message=>message.tool_call_id),expected);
    assert.equal(noteCount,matched?1:0);
    if(!matched)assert.equal(results.at(-2).content,supersededSwitchCase.rejected);
    if(sibling){
     assert.deepEqual(calls[0],supersededSwitchCase.siblingCall);
     assert.deepEqual(results[0],supersededSwitchCase.siblingResult);
    }
    assert.deepEqual(JSON.parse(calls.at(-1).function.arguments),correctedArgs);
    const receipt=results.at(-1).content,executed=JSON.parse(receipt);
    assert.equal(executed.profile_id,powerShellProfile);
    assert.equal(executed.exit_code,0);
    assert.equal(executed.termination,'exited');
    assert.equal(executed.stdout.data,powerShellMarker);
    assert.equal(executed.stderr.data,'');
    if(switchFollowup){
     assert.equal(executed.operation_id,supersededSwitchCase.operationId);
     assert.equal(receipt,executed.model_process_receipt===true?
      supersededSwitchCase.correctedView:supersededSwitchCase.correctedRaw);
     send(response,'superseded-switch-followup-final',body.model,{role:'assistant',content:supersededSwitchFollowupFinal},'stop');
    }else{
     assert.equal(executed.model_process_receipt,true);
     supersededSwitchCase.operationId=executed.operation_id;
     supersededSwitchCase.correctedView=receipt;
     send(response,'superseded-switch-final',body.model,{role:'assistant',content:powerShellFinal},'stop');
    }
   }
   return;
  }
  if(terminalCase){
   const results=body.messages.filter(message=>message.role==='tool');
   const args=terminalCase.bounded?terminalLongArgs:terminalArgs;
   if(terminalFollowup){
    assert.equal(terminalCase.followupWire.push(createHash('sha256').update(wire).digest('hex')),1);
    assert.deepEqual(compactUserPrompts,[historyPrompt(terminalLongPrompt),terminalLongFollowup]);
    assert(body.messages.some(({role,content})=>role==='assistant'&&content===terminalFinal));
    assert.deepEqual(results.map(message=>message.tool_call_id),[terminalCallId]);
    const calls=body.messages.flatMap(message=>message.tool_calls??[]);
    assert.deepEqual(calls.map(({id,function:tool})=>[id,tool.name,tool.arguments]),
     [[terminalCallId,'run_process',JSON.stringify(args)]]);
    terminalCase.followupResult=results[0].content;
    send(response,'terminal-followup-final',body.model,{role:'assistant',content:terminalLongFollowupFinal},'stop');
    return;
   }
   const phase=terminalCase.wire.push(createHash('sha256').update(wire).digest('hex'));
   assert(phase<=2);
   if(phase===1){
    assert.deepEqual(results,[]);
    send(response,terminalCallId,body.model,{role:'assistant',tool_calls:[call(0,terminalCallId,'run_process',args)]},'tool_calls');
   }else{
    assert.deepEqual(results.map(message=>message.tool_call_id),[terminalCallId]);
    terminalCase.wireResult=results[0].content;
    const outcome=JSON.parse(terminalCase.wireResult);
    assert.equal(outcome.model_process_receipt,body.model===smallWindowModel?true:undefined);
    if(terminalCase.bounded){
     assert.equal(outcome.historical_process_excerpt,true);
    }else{
     assert.equal(outcome.stdout.data,terminalStdout);
     assert.equal(outcome.stderr.data,terminalStderr);
    }
    send(response,'terminal-readonly-final',body.model,{role:'assistant',content:terminalFinal},'stop');
   }
   return;
  }
  if(parallelCase){
   const phase=parallelWire.push(createHash('sha256').update(wire).digest('hex'));
   assert(phase<=3);
   const results=body.messages.filter(message=>message.role==='tool');
   if(phase===1){
    assert.deepEqual(results,[]);
    send(response,'parallel-inspection',body.model,{role:'assistant',tool_calls:
     parallelSources.map(({id,path},index)=>call(index,id,'read_file',{path}))},'tool_calls');
   }else if(phase===2){
    assert.deepEqual(results.map(message=>message.tool_call_id),parallelSources.map(source=>source.id));
    parallelStarterResult=results[0].content;
    const starter=JSON.parse(parallelStarterResult);
    assert.equal(starter.path,parallelSources[0].path);
    assert.equal(starter.content,parallelSources[0].lines.join(''));
    assert(!Object.hasOwn(starter,'model_read_page'));
    const starterBytes=escapedToolResultBytes(parallelStarterResult);
    assert(starterBytes<=Math.floor(parallelReadWireBudget/results.length));
    const pageBudget=Math.min(readPageWireBudget,Math.floor((parallelReadWireBudget-starterBytes)/(results.length-1)));
    for(const [index,source] of parallelSources.entries()){
     if(index===0)continue;
     const page=JSON.parse(results[index].content);
     assert.equal(page.path,source.path);
     assert.equal(page.model_read_page,true);
     assert.equal(page.offset,1);
     assert(Number.isSafeInteger(page.lines_read)&&page.lines_read>0&&page.lines_read<source.lines.length);
     assert.equal(page.next_offset,1+page.lines_read);
     assert.equal(page.has_more,true);
     assert.equal(page.truncated,true);
     assert.equal(page.content,source.lines.slice(0,page.lines_read).join(''));
     for(const field of readScopeFields)assert(!Object.hasOwn(page,field));
     assertReadPageFillsBudget(results[index].content,page,source.lines,pageBudget);
    }
    const resultBytes=results.reduce((total,message)=>total+escapedToolResultBytes(message.content),0);
    assert(resultBytes<=parallelReadWireBudget,`Parallel tool results consumed ${resultBytes} escaped bytes`);
    const [id,name,args]=parallelEdit;
    send(response,id,body.model,{role:'assistant',tool_calls:[call(0,id,name,args)]},'tool_calls');
   }else{
    assert.deepEqual(results.map(message=>message.tool_call_id),[...parallelSources.map(source=>source.id),parallelEdit[0]]);
    parallelEditResult=results.at(-1).content;
    assert.equal(JSON.parse(parallelEditResult).path,parallelSources[0].path);
    send(response,'parallel-inspection-final',body.model,{role:'assistant',content:parallelFinal},'stop');
   }
   return;
  }
  if(testOutlineCase){
   const phase=testOutlineCase.wire.push(createHash('sha256').update(wire).digest('hex'));
   const {calls,outline,path,lines,rows}=testOutlineCase;
   assert(phase<=(outline?3:2));
   const controls={tools:body.tools,tool_choice:body.tool_choice};
   assert.deepEqual(body.tools.map(({function:tool})=>tool.name).sort(),[...compactTools].sort());
   if(phase===1){
    testOutlineCase.controls=controls;
    calls.push(['test-outline-read','read_file',{path}]);
   }else assert.deepEqual(controls,testOutlineCase.controls);
   const results=body.messages.filter(({role})=>role==='tool');
   const answeredCalls=calls.slice(0,phase-1);
   assert.deepEqual(results.map(({tool_call_id})=>tool_call_id),answeredCalls.map(([id])=>id));
   assert.deepEqual(body.messages.flatMap(message=>message.tool_calls??[]).map(({id,function:tool})=>
    [id,tool.name,tool.arguments]),answeredCalls.map(([id,name,args])=>[id,name,JSON.stringify(args)]));
   if(phase===2&&outline){
    const result=results[0].content;
    const {tests,omitted_tests,example,...header}=JSON.parse(result);
    assert.deepEqual(header,{model_test_outline:true,path,source_lines:lines.length,source_omitted:true},
     'A complete long recognized test gets one bounded, model-only overview');
    assert.equal(omitted_tests??0,0);
    assert.deepEqual(tests.map(row=>row.slice(0,2)),rows.map(row=>row.slice(0,2)));
    for(const [index,row] of tests.entries()){
     if(index<2||row.length>2)assert.deepEqual(row,rows[index]);
    }
    assert.deepEqual(example,testOutlineCase.example);
    assert(escapedToolResultBytes(result)<=readPageWireBudget);
    testOutlineCase.outlineRaw=result;
    const offset=tests.at(-1)[0];
    assert(offset>80);
    calls.push(['test-outline-focused','read_file',{path,offset,limit:3}]);
   }else if(phase===2){
    const exact=JSON.parse(results[0].content);
    assert.equal(exact.path,path);
    assert.equal(exact.content,testOutlineCase.source);
    assert(!Object.hasOwn(exact,'model_test_outline')&&!Object.hasOwn(exact,'model_read_page'));
    assert(!Object.hasOwn(exact,'next_offset'));
    testOutlineCase.raw=results[0].content;
   }else if(phase===3){
    assert.equal(results[0].content,testOutlineCase.outlineRaw,
     'The earlier admitted outline stays exact after the focused read');
    const exact=JSON.parse(results[1].content),{offset,limit}=calls[1][2];
    assert.equal(exact.path,path);
    assert.equal(exact.offset,offset);
    assert.equal(exact.lines_read,limit);
    assert.equal(exact.content,lines.slice(offset-1,offset+limit-1).join('\r\n')+'\r\n');
    assert.equal(exact.next_offset,offset+limit);
    assert(!Object.hasOwn(exact,'model_test_outline')&&!Object.hasOwn(exact,'model_read_page'));
    testOutlineCase.focusedRaw=results[1].content;
   }
   if(phase===(outline?3:2)){
    send(response,'test-outline-final',body.model,{role:'assistant',content:testOutlineFinal},'stop');
   }else{
    const [id,name,args]=calls.at(-1);
    send(response,id,body.model,{role:'assistant',tool_calls:[call(0,id,name,args)]},'tool_calls');
   }
   return;
  }

  if(firstPageCase){
   const {calls,oversized}=firstPageCase,small=body.model===smallWindowModel;
   const lastPhase=small&&!oversized?4:2;
   const phase=firstPageCase.wire.push(createHash('sha256').update(wire).digest('hex'));
   assert(phase<=lastPhase);
   const results=body.messages.filter(message=>message.role==='tool');
   assert.deepEqual(results.map(({tool_call_id})=>tool_call_id),calls.map(([id])=>id).slice(0,phase-1));
   if(phase===2){
    const first=JSON.parse(results[0].content);
    assert.equal(first.path,calls[0][2].path);
    if(small)for(const field of readScopeFields)assert(!Object.hasOwn(first,field));
    if(oversized){
     assert.equal(first.model_read_page,true);
     assert.equal(first.offset,1);
     assert.equal(first.lines_read,1);
     assert.equal(first.has_more,true);
     assert.equal(first.truncated,true);
     assert.deepEqual(first.truncated_lines,[1]);
     assert.equal(first.next_offset,2);
     assert(first.content.length>0&&first.content.length<oversizedFirstLine.length);
     assert(oversizedFirstLine.startsWith(first.content));
     assert.equal(Buffer.from(first.content).toString('utf8'),first.content);
     assert(escapedToolResultBytes(results[0].content)<=readPageWireBudget);
    }else if(small){
     assert.equal(first.model_read_page,true);
     assert.equal(first.offset,1);
     assert(Number.isSafeInteger(first.lines_read)&&first.lines_read>0);
     assert.equal(first.content,firstPageLines.slice(0,first.lines_read).join(''));
     assert.equal(first.has_more,true);
     assert.equal(first.truncated,true);
     assert.equal(first.next_offset,first.lines_read+1);
     assert(first.next_offset+3<=firstPageLines.length);
     assert(!Object.hasOwn(first,'original_observation_sha256'));
     assertReadPageFillsBudget(results[0].content,first,firstPageLines,readPageWireBudget);
     firstPageCase.nextOffset=first.next_offset;
     calls.push(['page-edit-unseen','edit_file',{path:firstPagePath,
      observed_lines:{start:first.next_offset,end:first.next_offset},new_text:'// An unseen line must stay unchanged.\r\n'}]);
    }else{
     assert.equal(first.content,firstPageSource);
     assert(!Object.hasOwn(first,'model_read_page')&&!Object.hasOwn(first,'next_offset'));
     firstPageCase.original=results[0].content;
    }
   }
   if(phase===3){
    assert.deepEqual(JSON.parse(results[1].content),readRequired);
    firstPageCase.rejected=results[1].content;
    calls.push(['page-read-next','read_file',{path:firstPagePath,offset:firstPageCase.nextOffset,limit:3}]);
   }
   if(phase===4){
    const next=JSON.parse(results[2].content),offset=firstPageCase.nextOffset;
    assert.equal(next.path,firstPagePath);
    assert.equal(next.offset,offset);
    assert.equal(next.lines_read,3);
    assert.equal(next.content,firstPageLines.slice(offset-1,offset+2).join(''));
    assert.equal(next.next_offset,offset+3);
    assert(!Object.hasOwn(next,'model_read_page'),'An already small native page must stay exact');
    firstPageCase.next=results[2].content;
   }
   if(phase===lastPhase)send(response,'page-read-final',body.model,{role:'assistant',content:firstPageFinal},'stop');
   else{
    const [id,name,args]=calls[phase-1];
    send(response,id,body.model,{role:'assistant',tool_calls:[call(0,id,name,args)]},'tool_calls');
   }
   return;
  }
  if(windowCase){
   const {calls,raw}=windowCase,small=body.model===smallWindowModel;
   const phase=windowCase.wire.push(createHash('sha256').update(wire).digest('hex'));
   assert(phase<=calls.length+1);
   const results=body.messages.filter(message=>message.role==='tool');
   assert.deepEqual(results.map(message=>message.tool_call_id),calls.slice(0,phase-1).map(([id])=>id));
   if(results.length)raw.push(results.at(-1).content);
   if(phase===2){
    const listing=JSON.parse(raw[0]);
    assert.equal(listing.truncated,false);
    assert.deepEqual(listing.entries.map(entry=>entry.name).sort(),windowListedNames);
   }
   if(phase>=3&&phase<=4){
    if(small){
     const listing=JSON.parse(results[0].content),original=JSON.parse(raw[0]);
     assert.equal(listing.historical_listing_excerpt,true);
     assert(listing.entries.length<original.entries.length);
     assert.deepEqual(listing.entries,original.entries.slice(0,listing.entries.length));
     const rowBytes=listing.entries.reduce((total,row,index)=>total+Buffer.byteLength(JSON.stringify(JSON.stringify(row)))-2+(index?1:0),0);
     assert(rowBytes<=320);
     assert.equal(listing.original_observation_sha256,createHash('sha256').update(raw[0]).digest('hex'));
     assert(Buffer.byteLength(JSON.stringify(results[0].content))<Buffer.byteLength(JSON.stringify(raw[0])));
    }else assert.equal(results[0].content,raw[0]);
   }
   if(phase===3)assert.equal(JSON.parse(raw[1]).content,windowContext);
   if(phase===4){
    if(small){
     const earlier=JSON.parse(results[1].content);
     assert.equal(earlier.historical_excerpt,true);
     assert.equal(earlier.path,windowContextPath);
     assert(windowContext.startsWith(earlier.content));
     assert(earlier.content.length<windowContext.length);
     assert(Buffer.byteLength(JSON.stringify(earlier.content))-2<=768);
     assert.equal(earlier.original_observation_sha256,createHash('sha256').update(raw[1]).digest('hex'));
     assert(Buffer.byteLength(JSON.stringify(results[1].content))<Buffer.byteLength(JSON.stringify(raw[1])));
     assert(body.tools.find(tool=>tool.function.name==='edit_file').function.parameters.properties.observed_lines);
    }else assert.equal(results[1].content,raw[1]);
    const newest=JSON.parse(raw[2]);
    assert.equal(newest.path,windowTargetPath);
    assert.equal(newest.content,beforeHeader);
    assert(!Object.hasOwn(newest,'historical_excerpt'),'The latest complete file remains usable as native edit evidence');
   }
   if(phase===5)assert.equal(JSON.parse(raw[3]).path,windowTargetPath);
   if(phase===calls.length+1)send(response,'window-inspections-final',body.model,{role:'assistant',content:windowFinal},'stop');
   else{
    const [id,name,args]=calls[phase-1];
    send(response,id,body.model,{role:'assistant',tool_calls:[call(0,id,name,args)]},'tool_calls');
   }
   return;
  }
  if(compactUserPrompts.at(-1)===powerShellPrompt){
   const phase=++powerShellRequests;
   assert(phase<=3,'The corrected PowerShell command must need exactly one new tool call');
   const results=body.messages.filter(message=>message.role==='tool');
   assert.deepEqual(results.map(message=>message.tool_call_id),powerShellCalls.slice(0,phase-1).map(([id])=>id));
   if(phase===1){
    const processTool=body.tools.find(tool=>tool.function.name==='run_process').function;
    assert(processTool.parameters.properties.profile.enum.includes(powerShellProfile));
   }else{
    assert.deepEqual(JSON.parse(results[0].content),powerShellRejection);
    if(phase===2){
     rejectedPowerShellResult=results[0].content;
     await beforePowerShellRetry();
    }else{
     assert.equal(results[0].content,rejectedPowerShellResult);
     correctedPowerShellResult=results[1].content;
     const outcome=JSON.parse(correctedPowerShellResult);
     assert.equal(outcome.profile_id,powerShellProfile);
     assert.equal(outcome.exit_code,0);
     assert.equal(outcome.termination,'exited');
     assert.equal(outcome.stdout.data,powerShellMarker);
    }
   }
   if(phase===3)send(response,'powershell-final',body.model,{role:'assistant',content:powerShellFinal},'stop');
   else{
    const [id,args]=powerShellCalls[phase-1];
    send(response,id,body.model,{role:'assistant',tool_calls:[call(0,id,'run_process',args)]},'tool_calls');
   }
   return;
  }
 if([compactEditPrompt,compactCheckPrompt].includes(compactUserPrompts.at(-1))){
  const phase=compactWireDigests.push(createHash('sha256').update(wire).digest('hex'));
  if(phase===1)console.log('Scoped coding wire sizes: '+wire.length+' request bytes, '+Buffer.byteLength(JSON.stringify(body.tools))+' tool catalogue bytes.');
  assert(phase<=5,'Compact coding must dispatch exactly one call per expected model window');
  assert.deepEqual(compactUserPrompts,phase<=3?[compactEditPrompt]:[historyPrompt(compactEditPrompt),compactCheckPrompt]);
  assert.match(body.messages[0].content,/Trusted native coding workflow: For validation and test-and-repair requests, run the requested existing checks first\./);
  assert.match(body.messages[0].content,/For implementation, read the target and a representative test, then edit and run checks\./);
  assert.match(body.messages[0].content,/Keep output focused, respect approval denials, and repeat diagnostics only after inputs change\. Report observed results and remaining failures\./);
  const definitions=Object.fromEntries(body.tools.map(tool=>[tool.function.name,tool.function]));
  assert.deepEqual(Object.keys(definitions).sort(),compactTools);
  for(const name of compactTools){
    const ordinary=directoryListingTools.find(tool=>tool.function.name===name).function;
   const compact=definitions[name];
   assert.deepEqual(argumentShape(compact.parameters),argumentShape(ordinary.parameters));
   assert(compact.description.length<ordinary.description.length,'The compact '+name+' description must be shorter');
  }
  const process=definitions.run_process;
  assert(!Object.hasOwn(process.parameters.properties,'folder_id'),'Compact single-folder commands must omit the folder selector');
  assert.equal(process.parameters.properties.workdir.type,'string');
  assert(process.parameters.properties.profile.enum.includes('xlang3'));
  assert(process.description.includes("['-m','unittest','discover','-s','.','-p','*_test.py','-v']"));
  const limits=process.description.split('\n').filter(line=>line.startsWith('Max '));
  assert.deepEqual(limits,[
   'Max 4000 ms, preauthorized '+JSON.stringify({'fixture-short':'xlang3.exe'}),
   'Max 10000 ms, approval required '+JSON.stringify({[powerShellProfile]:'powershell.exe',xlang3:'xlang3.exe'})
  ],'Group profiles only when both timeout and approval match');
  assert.equal((process.description.match(/10000/g)??[]).length,1);
  assert.match(process.description,/fixture-powershell.*arguments\[0\].*-Command.*-c/);
  assert(!process.description.includes(modules),'The profile summary must only include executable basenames');
  assert.match(process.description,/relative to workdir/i);
  assert.doesNotMatch(process.description,/\b(?:git|pip|watcher)\b|persistent service|background service/i);

  const calls=body.messages.flatMap(message=>message.tool_calls??[]).map(tool=>tool.id);
  const results=body.messages.filter(message=>message.role==='tool');
  assert.deepEqual(calls,[[],[compactReadId],[compactReadId,compactEditId],[compactEditId],[compactEditId,compactProcessId]][phase-1]);
  assert.deepEqual(results.map(message=>message.tool_call_id),calls);
  const notePrefix='Native model-history reference: ';
  const notes=body.messages.filter(message=>message.role==='system').flatMap(message=>message.content.split('\n'))
   .filter(line=>line.startsWith(notePrefix)&&line.includes('native.inspection-groups.v1'));
  assert.equal(notes.length,phase<=3?0:1);
  if(phase>=4){
   const note=JSON.parse(notes[0].slice(notePrefix.length));
   assert.equal(note.closed_read_only_groups,1);
   assert.equal(note.read_calls,1);
   assert.equal(note.stored_originals_preserved,true);
   assert.equal(results[0].content,compactEditResult,'The approved edit receipt must remain in the follow-up');
  }
  if(phase===1){
   send(response,compactReadId,body.model,{role:'assistant',tool_calls:[call(0,compactReadId,'read_file',{path:compactFile})]},'tool_calls');
  }else if(phase===2){
   compactReadResult=results[0].content;
   assert.equal(JSON.parse(compactReadResult).content,compactBefore);
   send(response,compactEditId,body.model,{role:'assistant',tool_calls:[call(0,compactEditId,'edit_file',compactEditArgs)]},'tool_calls');
  }else if(phase===3){
   compactEditResult=results[1].content;
   assert.equal(results[0].content,compactReadResult);
   assert.equal(JSON.parse(compactEditResult).path,compactFile);
   send(response,'compact-native-edit-final',body.model,{role:'assistant',content:compactEditFinal},'stop');
  }else if(phase===4){
   send(response,compactProcessId,body.model,{role:'assistant',tool_calls:[call(0,compactProcessId,'run_process',compactProcessArgs)]},'tool_calls');
  }else{
   compactProcessResult=results[1].content;
   const outcome=JSON.parse(compactProcessResult);
   assert.equal(outcome.profile_id,'xlang3');
   assert.equal(outcome.exit_code,0);
   assert.equal(outcome.termination,'exited');
   assert.equal(outcome.historical_process_excerpt,true);
   assert.equal(outcome.stdout.historical_excerpt,true);
   assert(outcome.stdout.data.length&&outcome.stdout.tail_data.length,'Keep both ends of the stdout excerpt');
   assert(outcome.stdout.original_data_bytes>=800&&outcome.stdout.omitted_data_bytes>0);
   assert.match(outcome.stderr.data,/\bRan 2 tests\b/);
   assert.match(outcome.stderr.data,/^OK\r?$/m);
   const wireBytes=[outcome.stderr,outcome.stdout].reduce((total,stream)=>total+
    escapedStreamBytes(stream.data)+escapedStreamBytes(stream.tail_data??''),0);
   assert(wireBytes<=256,'The two streams must share the 256-byte nested JSON budget');
   send(response,'compact-native-unittest-final',body.model,{role:'assistant',content:compactCheckFinal},'stop');
  }
  return;
 }
 const prompt=body.messages.at(-1).content,capability=capabilityCases.get(prompt);
 if(capability){
  assert(!capabilityRequests.has(prompt),'A capability failure must not retry the request');
  capabilityRequests.add(prompt);
  assert.deepEqual(body.messages.map(message=>message.role),['system','user']);
  assert(body.tools.some(tool=>tool.function.name==='edit_file'));
  const headers={'content-type':'application/json'};
  if(capability.retry)headers['Retry-After']='Sun, 06 Nov 1994 08:49:37 GMT';
  if(capability.requestId)headers['x-request-id']=capability.requestId;
  response.writeHead(capability.status,headers);
  response.end(JSON.stringify({error:{message:privateMarker,type:capability.code,param:null,code:capability.code}}));
  return;
 }
 if(compactUserPrompts.at(-1)===sourceFollowupPrompt){
  const current=body.messages.slice(body.messages.findLastIndex(message=>message.role==='user')+1);
  const results=current.filter(message=>message.role==='tool');
  const reply=(id,name,args)=>send(response,id,body.model,{role:'assistant',tool_calls:[call(0,id,name,args)]},'tool_calls');
  if(!results.length){
   reply('followup-wrong','edit_file',{path:sourceHintTarget,old_text:sourceHintAnchor,new_text:'unrelated'});
  }else if(results.length===1){
   assert.deepEqual(JSON.parse(results[0].content),mismatch,
    'The previous user turn cannot establish the source of an edit anchor in this turn');
   reply('followup-read','read_file',{path:sourceHintTarget});
  }else if(results.length===2){
   assert.equal(JSON.parse(results[1].content).content,sourceHintAfter);
   reply('followup-correct','edit_file',{path:sourceHintTarget,old_text:'requestedValue = 7',new_text:'requestedValue = 8'});
  }else{
   assert.equal(results.length,3);
   assert.equal(JSON.parse(results[2].content).path,sourceHintTarget);
   send(response,'source-followup-final',body.model,{role:'assistant',content:'Updated the target again.'},'stop');
  }
  return;
 }
 const sourceHintCase=sourceHintCases.get(compactUserPrompts.at(-1));
 if(sourceHintCase){
  const phase=++sourceHintCase.attempts;
  assert(phase<=4);
  const results=body.messages.filter(message=>message.role==='tool');
  const toolReply=(calls)=>send(response,'source-hint-'+phase,body.model,{role:'assistant',
   tool_calls:calls.map(([id,name,args],index)=>call(index,id,name,args))},'tool_calls');
  if(phase===1){
   const reads=[['source-target','read_file',{path:sourceHintTarget,offset:1,limit:1}],
    ['source-helper','read_file',sourceHintCase.mode==='page'?{path:sourceHintSibling,offset:1,limit:25}:{path:sourceHintSibling}]];
   if(sourceHintCase.mode==='ambiguous')reads.push(['source-copy','read_file',{path:sourceHintCopy}]);
   toolReply(reads);
  }else if(phase===2){
   assert.equal(JSON.parse(results[0].content).content,sourceHintBefore.split('\n')[0]+'\n');
   assert.equal(JSON.parse(results[1].content).content,sourceHintBytes);
   toolReply([['source-wrong','edit_file',{path:sourceHintTarget,old_text:sourceHintAnchor,new_text:'unrelated'}]]);
  }else if(phase===3){
   const {native_edit_feedback:hint,...raw}=JSON.parse(results.at(-1).content);
   assert.deepEqual(raw,mismatch);
   if(sourceHintCase.mode==='complete'){
    assert.equal(hint?.old_text_read_from,sourceHintSibling,'A literal copied from a delivered sibling must identify its source');
    assert.equal(hint.requested_path,sourceHintTarget);
    assert.deepEqual(Object.keys(hint).sort(),['guidance','old_text_read_from','requested_path']);
   }else assert.equal(hint,undefined);
   toolReply([['source-correct','edit_file',{path:sourceHintTarget,old_text:'requestedValue = 0',new_text:'requestedValue = 7'}]]);
  }else{
   assert.deepEqual(JSON.parse(results.at(-2).content),mismatch,'Historical failure must remain canonical after the correction');
   assert.equal(JSON.parse(results.at(-1).content).path,sourceHintTarget);
   send(response,'source-hint-final',body.model,{role:'assistant',content:'Updated the requested target.'},'stop');
  }
  return;
 }

 if(compactUserPrompts.at(-1)===missingEditPrompt){
  const phase=++missingEditRequests;
  assert(phase<=4,'An omitted edit path must need exactly one explicit correction');
  const results=body.messages.filter(message=>message.role==='tool');
  assert.deepEqual(results.map(message=>message.tool_call_id),missingEditCalls.slice(0,phase-1).map(([id])=>id));
  if(phase>1)assert.equal(results[0].content,missingEditRaw,'A supplied null path must keep its generic failure');
  if(phase===1){
   const parameters=body.tools.find(tool=>tool.function.name==='edit_file').function.parameters;
   assert(parameters.required.includes('path'));
   assert.equal(parameters.properties.path.type,'string');
  }else if(phase===2){
   await beforeMissingEditCorrection();
  }else if(phase===3){
   await beforeMissingEditCorrection();
   const {native_edit_feedback:feedback,...original}=JSON.parse(results[1].content);
   assert.deepEqual(original,JSON.parse(missingEditRaw));
   assert.deepEqual(feedback?.missing_required,['path']);
   assert.deepEqual(Object.keys(feedback).sort(),['guidance','missing_required']);
   assert.match(feedback.guidance,/workspace-relative file path/i);
   assert(!feedback.guidance.includes(missingEditPath),'The recovery hint must leave destination selection in the explicit call');
  }else{
   assert.equal(results[1].content,missingEditRaw,'The earlier rejected call must be unannotated after correction');
   correctedMissingEditResult=results[2].content;
   assert.equal(JSON.parse(correctedMissingEditResult).path,missingEditPath);
   send(response,'missing-edit-path-final',body.model,{role:'assistant',content:missingEditFinal},'stop');
   return;
  }
  const [id,args]=missingEditCalls[phase-1];
  send(response,id,body.model,{role:'assistant',tool_calls:[call(0,id,'edit_file',args)]},'tool_calls');
  return;
 }
 if(body.messages.some(message=>message.role==='user'&&message.content===editPrompt)){
  const phase=++editRequests;
  assert(phase<=3,'Literal edit recovery must use exactly three model requests');
  const toolResult=id=>body.messages.find(message=>message.role==='tool'&&message.tool_call_id===id)?.content;
  if(phase===1){
   send(response,'coding-server-edit-read',body.model,{role:'assistant',tool_calls:[call(0,'edit-read','read_file',{path:header}),call(1,'edit-mismatch','edit_file',badEdit)]},'tool_calls');
  }else{
   assert.equal(JSON.parse(toolResult('edit-read')).content,beforeHeader);
   assert.deepEqual(JSON.parse(toolResult('edit-mismatch')),mismatch);
   if(phase===2){
    await beforeEditRetry();
    send(response,'coding-server-edit-retry',body.model,{role:'assistant',tool_calls:[call(0,'edit-exact','edit_file',exactEdit)]},'tool_calls');
   }else{
    deliveredEdit=toolResult('edit-exact');
    assert.equal(JSON.parse(deliveredEdit).path,header);
    send(response,'coding-server-edit-final',body.model,{role:'assistant',content:'Literal edit complete.'},'stop');
   }
  }
  return;
 }
 if(body.messages.some(message=>message.role==='user'&&message.content===linePrompt)){
  const phase=++lineRequests;
  assert(phase<=7,'Observed-line recovery must use exactly seven model requests');
  const budget=[...body.messages[0].content.matchAll(/remaining_active_ms=(\d+); inspection_calls_completed=(\d+)/g)];
  assert.equal(budget.length,1);
  const [,remainingText,inspections]=budget[0],remaining=Number(remainingText);
  assert(remaining>0&&remaining<=600000);
  if(lastLineRemaining!==undefined)assert(remaining<=lastLineRemaining);
  lastLineRemaining=remaining;
  assert.equal(Number(inspections),[0,1,1,2,3,4,4][phase-1]);
  const parameters=body.tools.find(tool=>tool.function.name==='edit_file').function.parameters;
  assert.deepEqual(parameters.required,['path','new_text']);
  assert.equal(parameters.properties.old_text.type,'string');
  assert.equal(parameters.properties.expected_occurrences.type,'integer');
  const range=parameters.properties.observed_lines;
  assert.equal(range.type,'object');
  assert.equal(range.additionalProperties,false);
  assert.deepEqual(range.required,['start','end']);
  for(const field of ['start','end']){
   assert.equal(range.properties[field].type,'integer');
   assert.equal(range.properties[field].minimum,1);
  }
  assert.deepEqual(parameters.oneOf,[
   {required:['old_text'],not:{required:['observed_lines']}},
   {required:['observed_lines'],not:{anyOf:[{required:['old_text']},{required:['expected_occurrences']}]}}
  ]);
  const toolResult=id=>body.messages.find(message=>message.role==='tool'&&message.tool_call_id===id)?.content;
  if(phase===1){
   send(response,'coding-server-line-read',body.model,{role:'assistant',tool_calls:[call(0,'line-read','read_file',{path:lineHeader}),call(1,'line-undelivered','edit_file',lineEdit)]},'tool_calls');
   return;
  }
  if(phase===2)deliveredLineRead=toolResult('line-read');
  assert.equal(toolResult('line-read'),deliveredLineRead);
  const firstRead=JSON.parse(deliveredLineRead);
  assert.equal(firstRead.path,lineHeader);
  assert.equal(firstRead.content,beforeLines);
  assert.deepEqual(JSON.parse(toolResult('line-undelivered')),readRequired);
  if(phase===2){
   await beforeLineRetry();
   send(response,'coding-server-line-literal',body.model,{role:'assistant',tool_calls:[call(0,'line-mismatch','edit_file',wrongLineEdit)]},'tool_calls');
   return;
  }
  assert.deepEqual(JSON.parse(toolResult('line-mismatch')),mismatch);
  if(phase<=5){
   if(phase===3)await beforeLineRetry();
   else assert.equal(toolResult(repeatedLineReads[phase-4]),deliveredLineRead);
   const id=repeatedLineReads[phase-3];
   send(response,id,body.model,{role:'assistant',tool_calls:[call(0,id,'read_file',{path:lineHeader})]},'tool_calls');
   return;
  }
  if(phase===6){
   await beforeLineRetry();
   const retainedCalls=body.messages.flatMap(message=>message.tool_calls??[]).filter(tool=>repeatedLineReads.includes(tool.id));
   const retainedResults=body.messages.filter(message=>message.role==='tool'&&repeatedLineReads.includes(message.tool_call_id));
   const lastRead=repeatedLineReads.at(-1);
   assert.deepEqual(retainedCalls.map(tool=>tool.id),[lastRead]);
   assert.deepEqual(retainedResults.map(message=>message.tool_call_id),[lastRead]);
   const {native_read_feedback:feedback,...observation}=JSON.parse(toolResult(lastRead));
   assert.equal(feedback.identical_observations,3);
   assert.match(feedback.guidance,/Use this file observation to take the next coding or validation step/);
   assert.deepEqual(observation,firstRead);
   assert.match(body.messages[0].content,/"current_omitted_pairs":2/);
   const lines=observation.content.split('\r\n');
   const start=lines.indexOf('struct Account {')+2;
   const observed_lines={start,end:start+1};
   assert.deepEqual(observed_lines,observedRange);
   assert.equal(lines.slice(start-1,start+1).join('\r\n'),lines.slice(4,6).join('\r\n'));
   send(response,'coding-server-line-retry',body.model,{role:'assistant',tool_calls:[call(0,'line-exact','edit_file',{path:observation.path,new_text:replacementLines,observed_lines})]},'tool_calls');
   return;
  }
  deliveredLineEdit=toolResult('line-exact');
  assert.equal(JSON.parse(deliveredLineEdit).path,lineHeader);
  send(response,'coding-server-line-final',body.model,{role:'assistant',content:'Observed-line edit complete.'},'stop');
  return;
 }
 if(body.messages.some(message=>message.role==='user'&&message.content===hintPrompt)){
  const phase=++hintRequests;
  assert(phase<=5,'Literal mismatch guidance must use exactly five model requests');
  const note=/remaining_active_ms=(\d+); inspection_calls_completed=(\d+)/.exec(body.messages[0].content);
  assert(note);
  assert.equal(Number(note[2]),[0,0,1,1,1][phase-1]);
  const toolResult=id=>body.messages.find(message=>message.role==='tool'&&message.tool_call_id===id)?.content;
  const respondWithTool=(id,name,args)=>send(response,id,body.model,{role:'assistant',tool_calls:[call(0,id,name,args)]},'tool_calls');
  if(phase===1){
   respondWithTool('hint-unobserved-mismatch','edit_file',unobservedHintEdit);
   return;
  }
  assert.deepEqual(JSON.parse(toolResult('hint-unobserved-mismatch')),mismatch,'An edit without a delivered read must receive only the raw mismatch');
  if(phase===2){
   await beforeHintRetry();
   respondWithTool('hint-read','read_file',{path:hintHeader});
   return;
  }
  const read=JSON.parse(toolResult('hint-read'));
  assert.equal(read.path,hintHeader);
  assert.equal(read.content,hintBefore);
  if(phase===3){
   respondWithTool('hint-observed-mismatch','edit_file',rejectedHintEdit);
   return;
  }
  if(phase===4){
   await beforeHintRetry();
   const {native_edit_feedback:feedback,...raw}=JSON.parse(toolResult('hint-observed-mismatch'));
   assert.deepEqual(raw,mismatch);
   assert.deepEqual(Object.keys(feedback).sort(),['guidance','suggested_arguments']);
   assert.match(feedback.guidance,/controller approval/);
   assert.deepEqual(feedback.suggested_arguments,hintArgs);
   const failedCall=body.messages.flatMap(message=>message.tool_calls??[]).find(c=>c.id==='hint-observed-mismatch');
   const failedArgs=JSON.parse(failedCall.function.arguments);
   assert.deepEqual(failedArgs,rejectedHintEdit);
   assert.equal(feedback.suggested_arguments.new_text,failedArgs.new_text+'\n');
   respondWithTool('hint-range-retry','edit_file',feedback.suggested_arguments);
   return;
  }
  deliveredHintEdit=toolResult('hint-range-retry');
  assert.equal(JSON.parse(deliveredHintEdit).path,hintHeader);
  send(response,'coding-server-hint-final',body.model,{role:'assistant',content:'Literal mismatch recovered.'},'stop');
  return;
 }
 const userMessages=body.messages.filter(message=>message.role==='user').map(message=>message.content);
 const latestUser=userMessages.at(-1);
 const priorRecovery=readRecoveryCases.find(scenario=>scenario.priorPrompt===latestUser&&scenario.priorPrompt);
 if(priorRecovery){
  const phase=++priorRecovery.priorRequests;
  assert(phase<=3,'The earlier turn must settle after two ordinary literal mismatches');
  const savedTool=id=>body.messages.find(message=>message.role==='tool'&&message.tool_call_id===id)?.content;
  const respondWithEdit=(id,args)=>send(response,id,body.model,{role:'assistant',tool_calls:[call(0,id,'edit_file',args)]},'tool_calls');
  if(phase===1){
   respondWithEdit(priorRecovery.priorSame,priorRecovery.literalEdit);
   return;
  }
  assert.equal(savedTool(priorRecovery.priorSame),JSON.stringify(mismatch));
  if(phase===2){
   respondWithEdit(priorRecovery.priorOther,priorRecovery.unrelatedEdit);
   return;
  }
  assert.equal(savedTool(priorRecovery.priorOther),JSON.stringify(mismatch));
  send(response,priorRecovery.tag+'-prior-final',body.model,{role:'assistant',content:'Earlier literal attempts did not match.'},'stop');
  return;
 }
 const readRecovery=readRecoveryCases.find(scenario=>scenario.prompt===latestUser);
 if(readRecovery){
  const phase=++readRecovery.requests;
  assert(phase<=(readRecovery.wrongPath?3:5),'Recovery must consume only its expected model requests');
  const toolResult=id=>body.messages.find(message=>message.role==='tool'&&message.tool_call_id===id)?.content;
  const modelCalls=body.messages.flatMap(message=>message.tool_calls??[]);
  const reportedOmissions=body.messages.filter(message=>message.role==='system')
   .flatMap(message=>message.content.match(/\{[^{}\n]*"policy"\s*:\s*"native\.recovered-literal-edits\.v1"[^{}\n]*\}/g)??[]);
  const respondWithTool=(id,name,args)=>send(response,id,body.model,{role:'assistant',tool_calls:[call(0,id,name,args)]},'tool_calls');
  if(readRecovery.priorPrompt){
   // The required read uses the canonical window. Normal requests number history.
   const prior=phase===3?readRecovery.priorPrompt:historyPrompt(readRecovery.priorPrompt);
   assert.deepEqual(userMessages,[prior,readRecovery.prompt],`Unexpected recovery history at phase ${phase}`);
   const unrelated=modelCalls.find(tool=>tool.id===readRecovery.priorOther);
   assert.equal(unrelated.function.name,'edit_file');
   assert.deepEqual(JSON.parse(unrelated.function.arguments),readRecovery.unrelatedEdit);
   assert.equal(toolResult(readRecovery.priorOther),JSON.stringify(mismatch),'The unrelated failure must stay in the model window');
   if(phase<=3){
    assert.equal(toolResult(readRecovery.priorSame),JSON.stringify(mismatch),'A recovery read must precede historical omission');
    assert.equal(reportedOmissions.length,0);
   }
  }
  if(phase===1){
   assert(body.tools.some(tool=>tool.function.name==='edit_file'));
   assert(body.tools.some(tool=>tool.function.name==='read_file'));
   readRecovery.fullCatalogue=body.tools;
   respondWithTool(readRecovery.firstMiss,'edit_file',readRecovery.literalEdit);
   return;
  }
  if(phase<=3)
   assert.equal(toolResult(readRecovery.firstMiss),JSON.stringify(mismatch),'The first miss must retain its original bytes until read recovery');
  if(phase===2){
   assert.deepEqual(body.tools,readRecovery.fullCatalogue);
   await readRecovery.beforeApproval();
   respondWithTool(readRecovery.secondMiss,'edit_file',readRecovery.literalEdit);
   return;
  }
  if(phase===3){
   await readRecovery.beforeApproval();
   assert(!Object.hasOwn(body,'tool_choice'),'Recovery must use the request-local tool catalogue without a wire tool_choice option');
   assert.equal(body.tools.length,1);
   const [{type,function:tool}]=body.tools;
   assert.equal(type,'function');
   assert.equal(tool.name,'read_file');
   const schema=tool.parameters;
   assert.equal(schema.type,'object');
   assert.deepEqual(schema.required,['path']);
   assert.deepEqual(Object.keys(schema.properties),['path']);
   assert.equal(schema.properties.path.type,'string');
   assert.deepEqual(schema.properties.path.enum,[readRecovery.path]);
   assert.equal(schema.additionalProperties,false);
   const {native_edit_feedback:feedback,...raw}=JSON.parse(toolResult(readRecovery.secondMiss));
   assert.equal(JSON.stringify(raw),JSON.stringify(mismatch));
   assert.deepEqual(Object.keys(feedback).sort(),['guidance','required_arguments','required_tool']);
   assert.equal(feedback.required_tool,'read_file');
   assert.deepEqual(feedback.required_arguments,{path:readRecovery.path});
   assert.equal(typeof feedback.guidance,'string');
   assert(feedback.guidance.trim());
   respondWithTool(readRecovery.readCall,'read_file',readRecovery.wrongPath?{path:'input.txt'}:feedback.required_arguments);
   return;
  }
  assert.deepEqual(body.tools,readRecovery.fullCatalogue,'The full catalogue must be restored after the single required read');
  const omitted=[readRecovery.priorSame,readRecovery.firstMiss,readRecovery.secondMiss].filter(Boolean);
  for(const id of omitted){
   assert.equal(toolResult(id),undefined,'After the observed read, omit the failed edit tool result from the model window');
   assert(!modelCalls.some(tool=>tool.id===id),'Omit the corresponding assistant call with its failed result');
  }
  assert.equal(reportedOmissions.length,1,'The projected model window must explain its omitted edit pairs');
  const note=JSON.parse(reportedOmissions[0]);
  assert.equal(note.prior_omitted_pairs,1);
  assert.equal(note.current_omitted_pairs,2);
  if(phase===4){
   await readRecovery.beforeApproval();
   readRecovery.deliveredRead=toolResult(readRecovery.readCall);
   const observed=JSON.parse(readRecovery.deliveredRead);
   assert.equal(observed.path,readRecovery.path);
   assert.equal(observed.content,readRecoveryBefore);
   assert.equal(observed.folder_id,observed.workspace_id);
   assert(Number.isSafeInteger(observed.workspace_revision)&&observed.workspace_revision>0);
   assert(!Object.hasOwn(observed,'truncated'),'The read must be an unpaged complete observation');
   respondWithTool(readRecovery.editCall,'edit_file',readRecovery.rangeEdit);
   return;
  }
  readRecovery.deliveredEdit=toolResult(readRecovery.editCall);
  assert.equal(JSON.parse(readRecovery.deliveredEdit).path,readRecovery.path);
  send(response,readRecovery.tag+'-final',body.model,{role:'assistant',content:'Required read recovery complete.'},'stop');
  return;
 }
 if(latestUser===directoryListingPrompt){
   const phase=++directoryListingRequests;
   if(phase===1)directoryListingTools=body.tools;
  assert(phase<=5,'Directory listing must use exactly five model requests');
   directoryListingWireDigests.push(createHash('sha256').update(wire).digest('hex'));
  const projected=phase>=4;
  const expectedCalls=directoryListingCalls.slice(projected?1:0,phase-1);
  const wireCalls=body.messages.flatMap(message=>message.tool_calls??[]);
  const wireResults=body.messages.filter(message=>message.role==='tool');
  assert.deepEqual(wireCalls.map(tool=>tool.id),expectedCalls.map(([id])=>id));
  assert.deepEqual(wireResults.map(message=>message.tool_call_id),expectedCalls.map(([id])=>id));
  assert.deepEqual(body.messages.filter(message=>message.role!=='system').map(message=>message.role),
   ['user',...expectedCalls.flatMap(()=>['assistant','tool'])]);
  assert.deepEqual(body.messages.filter(message=>message.role==='user').map(message=>message.content),[directoryListingPrompt]);
  for(const [index,[id,name,args]] of expectedCalls.entries()){
   assert.equal(wireCalls[index].function.name,name);
   assert.equal(wireCalls[index].function.arguments,JSON.stringify(args));
   const raw=wireResults[index].content;
   if(directoryListingResults.has(id))assert.equal(raw,directoryListingResults.get(id));
   else directoryListingResults.set(id,raw);
  }
  const notes=body.messages.filter(message=>message.role==='system')
   .flatMap(message=>(message.content??'').split('\n').filter(line=>line.startsWith(directoryListingNote)&&line.includes(directoryListingPolicy)));
  assert.equal(notes.length,projected?1:0);
  if(projected){
   const note=JSON.parse(notes[0].slice(directoryListingNote.length));
   assert.equal(note.policy,directoryListingPolicy);
   assert.equal(note.current_omitted_pairs,1);
   assert.equal(directoryListingResults.get('directory-list-latest'),directoryListingResults.get('directory-list-earlier'));
  }
  if(phase===2){
   const earlier=JSON.parse(directoryListingResults.get('directory-list-earlier'));
   assert.equal(earlier.path,directoryListingRoot);
   assert.equal(earlier.truncated,false);
   assert.deepEqual(earlier.entries.map(entry=>entry.name).sort(),['nested','readme.txt']);
  }
  if(phase===3){
   assert.equal(JSON.parse(directoryListingResults.get('directory-read-between')).content,directoryListingFixtures[0][1]);
  }
  if(phase===5){
   const child=JSON.parse(directoryListingResults.get('directory-list-child'));
   assert.equal(child.truncated,false);
   assert.deepEqual(child.entries.map(entry=>entry.name),['item.txt']);
   send(response,'directory-list-final',body.model,{role:'assistant',content:directoryListingFinal},'stop');
   return;
  }
  const [id,name,args]=directoryListingCalls[phase-1];
  send(response,id,body.model,{role:'assistant',tool_calls:[call(0,id,name,args)]},'tool_calls');
  return;
 }
  if(latestUser===missingPathPrompt){
   const phase=++missingPathRequests;
   assert(phase<=4,'Recovering a missing file must use exactly three explicit calls');
   const results=body.messages.filter(message=>message.role==='tool');
   assert.deepEqual(results.map(message=>message.tool_call_id),missingPathCalls.slice(0,phase-1).map(([id])=>id));
   if(phase===2){
    missingPathListing=results[0].content;
    const listing=JSON.parse(missingPathListing);
    assert.equal(listing.truncated,false);
    assert(listing.entries.some(entry=>entry.name==='readme.txt'&&entry.kind==='file'));
    assert(!listing.entries.some(entry=>entry.name==='readmee.txt'));
   }
   if(phase===3){
    const {native_missing_path_feedback:feedback,...original}=JSON.parse(results[1].content);
    assert.deepEqual(original,JSON.parse(missingPathRaw));
    assert.match(feedback?.guidance??'',/\blisting\b/i,'The model should use the complete parent listing to recover');
    assert.equal(results[0].content,missingPathListing);
   }
   if(phase===4){
    assert.equal(results[1].content,missingPathRaw,'A later successful read must leave the earlier raw error unannotated');
    missingPathObserved=results[2].content;
    const observed=JSON.parse(missingPathObserved);
    assert.equal(observed.path,directoryListingReadme);
    assert.equal(observed.content,directoryListingFixtures[0][1]);
    send(response,'missing-path-final',body.model,{role:'assistant',content:missingPathFinal},'stop');
    return;
   }
   const [id,name,args]=missingPathCalls[phase-1];
   send(response,id,body.model,{role:'assistant',tool_calls:[call(0,id,name,args)]},'tool_calls');
   return;
  }
 if(latestUser===unittestPrompt){
  const phase=++unittestRequests;
  assert(phase<=2,'The advertised unittest recipe must succeed without a prior failed command');
  if(phase===1){
   assert.deepEqual(body.messages.filter(message=>message.role!=='system').map(message=>message.role),['user']);
   const processTool=body.tools.find(tool=>tool.function.name==='run_process').function;
   assert(processTool.description.includes("['-m','unittest','discover','-s','.','-p','*_test.py','-v']"));
   const pytestGuidance=processTool.description.split(/(?<=[.!?])\s+/)
    .find(sentence=>/\bpytest\b/i.test(sentence)&&/\bonly (?:when|if)\b/i.test(sentence))??'';
   assert.match(pytestGuidance,/\bproject\b/i);
   assert.match(pytestGuidance,/\buser\b/i);
   assert.match(pytestGuidance,/\bavailable\b/i);
   assert(!Object.hasOwn(processTool.parameters.properties,'folder_id'),'Ordinary single-folder commands must omit the folder selector');
   assert.match(processTool.parameters.properties.workdir.description,/command paths.*relative to/i);
   assert(processTool.parameters.properties.profile.enum.includes('xlang3'));
   const args={profile:'xlang3',arguments:unittestArguments,workdir:unittestWorkdir};
   send(response,unittestCall,body.model,{role:'assistant',tool_calls:[call(0,unittestCall,'run_process',args)]},'tool_calls');
   return;
  }
  const [result]=body.messages.filter(message=>message.role==='tool');
  assert.equal(result.tool_call_id,unittestCall);
  deliveredUnittest=result.content;
  const outcome=JSON.parse(deliveredUnittest);
  assert.equal(outcome.profile_id,'xlang3');
  assert.equal(outcome.exit_code,0);
  assert.equal(outcome.termination,'exited');
  const output=outcome.stdout.data+'\n'+outcome.stderr.data;
  assert.match(output,/\bRan 2 tests\b/);
  assert.match(output,/^OK\r?$/m);
  send(response,unittestCall+'-final',body.model,{role:'assistant',content:unittestFinal},'stop');
  return;
 }
 if(latestUser==='Inspect the empty plan twice using the native planning tool.'){
  const count=body.messages.filter(message=>message.role==='tool').length;
  assert(count<=1,'A repeated hidden lookup must end before another request');
  assert.equal(body.tools.some(tool=>tool.function.name==='inspect_plan'),count===0);
  if(count===1)assert.deepEqual(JSON.parse(body.messages.filter(message=>message.role==='tool').at(-1).content),{source:'native_dynamic_plan',plan:null});
  const id=count?'unoffered-plan-inspection':'offered-plan-inspection';
  send(response,id,body.model,{role:'assistant',tool_calls:[call(0,id,'inspect_plan',{})]},'tool_calls');
  return;
 }
 if(latestUser===planCataloguePrompt||latestUser===planCatalogueFollowup){
  const followup=latestUser===planCatalogueFollowup;
  const phase=followup?++planCatalogueFollowupRequests:++planCatalogueRequests;
  assert(phase<=(followup?1:5),'The plan and its revision each need exactly one continuation');
  const revision=body.tools.find(tool=>tool.function.name==='revise_plan');
  const toolsWithoutRevision=body.tools.filter(tool=>tool.function.name!=='revise_plan');
  const answeredEmptyPlan=!followup&&phase===3;
  const expectedNames=codingCatalogueWithoutRevision.filter(name=>!answeredEmptyPlan||name!=='inspect_plan');
  assert.deepEqual(toolsWithoutRevision.map(tool=>tool.function.name).sort(),expectedNames,'An answered empty plan needs no repeat inspection');
  if(phase===1&&!followup)noPlanBody=body;
  assert.deepEqual(toolsWithoutRevision,noPlanBody.tools.filter(tool=>!answeredEmptyPlan||tool.function.name!=='inspect_plan'),'Every other native tool definition remains exact');
  if(followup||phase<=3)assert.equal(revision,undefined,'Revision cannot be offered before the current run owns a plan');
  const results=body.messages.filter(message=>message.role==='tool');
  if(followup){
   assert.deepEqual(userMessages,[historyPrompt(planCataloguePrompt),planCatalogueFollowup]);
   const previousCalls=body.messages.flatMap(message=>message.tool_calls??[]);
   const historicalRevision=previousCalls.find(tool=>tool.id===planCatalogueReviseId);
   assert.deepEqual(historicalRevision?.function,{name:'revise_plan',arguments:JSON.stringify(planCatalogueReviseArgs)});
   assert.equal(results.find(result=>result.tool_call_id===planCatalogueReviseId)?.content,planCatalogueRevisionResult);
   send(response,'native-plan-followup',body.model,{role:'assistant',content:planCatalogueFollowupFinal},'stop');
   return;
  }
  if(phase===1){
   assert.deepEqual(userMessages,[planCataloguePrompt]);
   assert.deepEqual(results,[]);
   send(response,planCatalogueReadId,body.model,{role:'assistant',tool_calls:[call(0,planCatalogueReadId,'read_file',{path:'input.txt'})]},'tool_calls');
   return;
  }
  if(phase===2){
   assert.equal(results.at(-1).tool_call_id,planCatalogueReadId);
   assert.equal(JSON.parse(results.at(-1).content).content,marker);
   send(response,'inspect-empty-plan',body.model,{role:'assistant',tool_calls:[call(0,'inspect-empty-plan','inspect_plan',{})]},'tool_calls');
   return;
  }
  if(phase===3){
   assert.equal(results.at(-1).tool_call_id,'inspect-empty-plan');
   assert.deepEqual(JSON.parse(results.at(-1).content),{source:'native_dynamic_plan',plan:null});
   send(response,planCatalogueCreateId,body.model,{role:'assistant',tool_calls:[call(0,planCatalogueCreateId,'plan_tasks',planCatalogueCreateArgs)]},'tool_calls');
   return;
  }

  const initialParameters=noPlanBody.tools.find(tool=>tool.function.name==='plan_tasks').function.parameters;
  const {minItems,...taskDefinitions}=initialParameters.properties.add;
  assert.equal(minItems,1);
  const versionField={type:'integer',minimum:1,maximum:Number.MAX_SAFE_INTEGER};
  const taskId=taskDefinitions.items.oneOf[0].properties.id;
  assert.deepEqual(revision,{
   type:'function',
   function:{
    name:'revise_plan',
    description:revisionDescription,
    parameters:{
     ...initialParameters,
     properties:{expected_revision:versionField,expected_state_sequence:versionField,add:taskDefinitions,replace:taskDefinitions,skip:{type:'array',maxItems:32,items:taskId}},
     required:['expected_revision','expected_state_sequence']
    }
   }
  },'An existing plan receives the full original revision tool definition');

  const observed=JSON.parse(results.at(-1).content);
  assert.equal(observed.source,'native_dynamic_plan');
  assert.equal(observed.finished,true);
  const first=observed.nodes.find(node=>node.id==='first-read');
  assert.equal(first.child_state,'completed');
  assert.equal(JSON.parse(first.outcome_json).data.content,marker);
  if(phase===4){
   assert.equal(results.at(-1).tool_call_id,planCatalogueCreateId);
   assert.equal(observed.revision,1);
   const sameBodyWithRevision={...noPlanBody,tools:[...noPlanBody.tools,revision]};
   planCatalogueBytes=Buffer.byteLength(JSON.stringify(sameBodyWithRevision))-Buffer.byteLength(JSON.stringify(noPlanBody));
   assert.equal(planCatalogueBytes,1+Buffer.byteLength(JSON.stringify(revision)));
   assert(planCatalogueBytes>4000,'The omitted wire definition should account for more than 4 KB');
   planCatalogueReviseArgs={expected_revision:observed.revision,expected_state_sequence:observed.state_sequence,add:[planReadTask('second-read')]};
   send(response,planCatalogueReviseId,body.model,{role:'assistant',tool_calls:[call(0,planCatalogueReviseId,'revise_plan',planCatalogueReviseArgs)]},'tool_calls');
   return;
  }
  assert.equal(results.at(-1).tool_call_id,planCatalogueReviseId);
  assert.equal(observed.revision,2);
  const second=observed.nodes.find(node=>node.id==='second-read');
  assert.equal(second.child_state,'completed');
  assert.equal(JSON.parse(second.outcome_json).data.content,marker);
  planCatalogueRevisionResult=results.at(-1).content;
  send(response,'native-plan-final',body.model,{role:'assistant',content:planCatalogueFinal},'stop');
  return;
 }
 assert.ok(++requests<=2);
 const budgetNotes=[...body.messages[0].content.matchAll(/remaining_active_ms=(\d+); inspection_calls_completed=(\d+)/g)];assert.equal(budgetNotes.length,1,'Each admitted coding window needs one backend budget snapshot');const remaining=Number(budgetNotes[0][1]);assert(remaining>0&&remaining<=600000);if(lastRemaining!==undefined)assert(remaining<lastRemaining,'A later model call must see the consumed budget');lastRemaining=remaining;assert.equal(Number(budgetNotes[0][2]),requests===1?0:4,'The snapshot must reflect actual completed native inspections');
 assert.deepEqual(body.tools.map(t=>t.function.name).sort(),codingCatalogueWithoutRevision);
 if(requests===2){assert.equal(body.messages.length,9);assert.equal(body.messages[3].tool_call_id,'server-blocked');assert.equal(JSON.parse(body.messages[3].content).error.code,'access_denied');for(const [index,id]of [[4,'server-missing'],[5,'server-not-directory']]){assert.equal(body.messages[index].tool_call_id,id);assert.equal(JSON.parse(body.messages[index].content).error.code,'file_error');}assert.equal(body.messages[6].tool_call_id,'server-read');assert.equal(JSON.parse(body.messages[6].content).content,marker);assert.equal(body.messages[7].tool_call_id,'server-create');assert.ok(JSON.parse(body.messages[7].content).operation_id);assert.equal(body.messages[8].tool_call_id,'server-process');assert.equal(JSON.parse(body.messages[8].content).exit_code,0);}
 const delta=requests===1?{role:'assistant',tool_calls:[{index:0,id:'server-blocked',type:'function',function:{name:'list_files',arguments:JSON.stringify({path:'node_modules'})}},{index:1,id:'server-missing',type:'function',function:{name:'list_files',arguments:JSON.stringify({path:'missing-directory'})}},{index:2,id:'server-not-directory',type:'function',function:{name:'list_files',arguments:JSON.stringify({path:'input.txt'})}},{index:3,id:'server-read',type:'function',function:{name:'read_file',arguments:JSON.stringify({path:'input.txt'})}},{index:4,id:'server-create',type:'function',function:{name:'create_file',arguments:JSON.stringify({path:'created.txt',content:marker})}},{index:5,id:'server-process',type:'function',function:{name:'run_process',arguments:JSON.stringify({profile:'xlang3',arguments:['-B','-c',"from pathlib import Path; Path('command.txt').write_bytes(Path('created.txt').read_bytes())"],workdir:'.',timeout_ms:10000})}}]}:{role:'assistant',content:'Server coding complete.'};
 send(response,'coding-server-response',body.model,delta,requests===1?'tool_calls':'stop');
 }catch(error){failure=error;response.writeHead(500);response.end();}});});
await new Promise(resolve=>provider.listen(0,'127.0.0.1',resolve));
const processConfig=join(root,'processes.yaml');
const processProfiles='profiles:\n  - id: xlang3\n    executable: '+JSON.stringify(join(modules,'..','xlang3.exe'))+'\n    prefix_arguments: []\n    max_timeout_ms: 10000\n';
await writeFile(processConfig,processProfiles);
const env={...process.env,XMIND_AUTH_TOKEN:auth,XMIND_API_KEY:key},base=['serve','--modules',modules,'--stdlib',stdlib,'--port','0'];
const startCodingServer=async (database,modelArguments,launchEnv,profiles=processConfig)=>{
 stdout='';stderr='';
 child=spawn(executable,[...base,'--db',join(root,database),'--workspace',workspace,'--workspace-edits','approved','--agent-execution','process-code','--process-config',profiles,...modelArguments,'--workers','1'],{env:launchEnv,windowsHide:true});
 child.stdout.on('data',b=>stdout+=b);child.stderr.on('data',b=>stderr+=b);
 let origin;
 const start=Date.now();
 while(Date.now()-start<15000&&!origin){
  assert.equal(child.exitCode,null,stderr);
  origin=/listening on (http:\/\/127\.0\.0\.1:\d+)/.exec(stdout)?.[1];
  if(!origin)await delay(20);
 }
 assert(origin,stderr);
 return new BackendClient(origin,()=>auth,(url,options)=>loopbackFetch(url,{...options,signal:AbortSignal.timeout(5000)}));
};
const stopCodingServer=async()=>{
 if(!child||child.exitCode!==null)return;
 await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(new Error('Owned coding server exit unconfirmed')),5000);
  child.once('exit',()=>{clearTimeout(timer);resolve();});
  child.kill();
 });
};
const completeReadOnlyRun=async (client,session,prompt,model='coding-server-fixture',expectedState='completed')=>{
 const run=await client.run(session.id,prompt,model);
 let state;
 const deadline=Date.now()+15000;
 while(Date.now()<deadline){
  if(failure)throw failure;
  state=await client.status(run.id);
  if(!['queued','running'].includes(state.state))break;
  await delay(20);
 }
 if(failure)throw failure;
 if(inputLimitCases.has(prompt)&&state?.state!==expectedState){
  const observed=(await client.events(run.id,0)).filter(({kind})=>
   kind.startsWith('worker.model.')||kind.startsWith('model.')||kind.startsWith('run.'));
  assert.equal(state?.state,expectedState,JSON.stringify(observed.slice(-19).map(({kind,data})=>({
   kind,reason:data.reason,status:data.status,code:data.code,failureCode:data.failure_code,attempt:data.attempt_id
  }))));
 }
 assert.equal(state?.state,expectedState,JSON.stringify(state));
 assert.deepEqual(await client.operations(run.id,session.id),[]);
 assert.deepEqual((await client.sessionPermissions(session.id)).requests,[]);
 return client.events(run.id,0);
};
try{
 for(const extra of [[],['--workspace',workspace],['--workspace',workspace,'--workspace-edits','unsupported']]){
  const invalid=join(root,'invalid.sqlite');const result=await promisify(execFile)(executable,[...base,'--db',invalid,'--agent-execution','process-code',...extra],{env,windowsHide:true,timeout:10000}).then(()=>null,error=>error);assert(result&&result.code!==0);await assert.rejects(stat(invalid),{code:'ENOENT'});
 }
 const client=await startCodingServer('state.sqlite',['--model','coding-server-fixture','--model-endpoint',`http://127.0.0.1:${provider.address().port}`,'--model-tools','supported','--model-stream-usage','supported'],env);
 const health=await client.health();assert.equal(health.agent_planning,true);assert.equal(health.file_edit_proposals,true);assert.equal(health.agent_delegation,true);
 for(const [prompt,{status,code,classified,requestId,retry}] of capabilityCases){
  const session=await client.createSession('Provider capability diagnostic');
  const run=await client.run(session.id,prompt,'coding-server-fixture');
  let state;
  const deadline=Date.now()+15000;
  while(Date.now()<deadline){
   if(failure)throw failure;
   state=await client.status(run.id);
   if(!['queued','running'].includes(state.state))break;
   await delay(20);
  }
  if(failure)throw failure;
  assert.equal(state?.state,'failed',JSON.stringify(state));
  assert(capabilityRequests.has(prompt));
  const events=await client.events(run.id,0);
  const uncertain=events.filter(event=>event.kind==='worker.model.uncertain');
  const terminal=events.filter(event=>event.kind==='run.failed');
  assert.equal(events.filter(event=>event.kind==='worker.model.dispatching').length,1);
  assert.equal(uncertain.length,1);
  assert.equal(uncertain[0].data.failure_code,'provider_failure');
  assert.equal(terminal.length,1);
  assert.equal(terminal[0].data.reason,'provider_failure');
  const diagnostics=events.filter(event=>event.kind==='worker.model.provider_error');
  assert.deepEqual(diagnostics.map(event=>event.data),classified?[{
   status,code,attempt_id:uncertain[0].data.attempt_id,generation:uncertain[0].data.generation,...(retry?{retry_at_ms:784111777000}:{})
  }]:[],'Only recognized provider diagnostics should be recorded');
  if(classified)assert(uncertain[0].seq<diagnostics[0].seq&&diagnostics[0].seq<terminal[0].seq);
  const responses=events.filter(event=>event.kind==='model.http_response');
  assert.deepEqual(responses.map(event=>[event.data.status,event.data.request_id]),[[status,requestId]]);
  assert.equal(Object.hasOwn(responses[0].data,'request_id'),requestId!==undefined);
  assert(!events.some(event=>event.kind.startsWith('tool.')||['model.text','model.tool_delta','model.usage','model.done'].includes(event.kind)));
  assert(!JSON.stringify(events).includes(privateMarker));
  assert.deepEqual(await client.operations(run.id,session.id),[]);
  assert.deepEqual((await client.sessionPermissions(session.id)).requests,[]);
  assert.deepEqual((await client.history(session.id)).map(({role,data})=>[role,data.content]),[['user',prompt]]);
 }
 console.log('Process-code REST preserved the exact HTTP 501 capability diagnostic without a provider request ID, a retry, or tool effects.');

 const session=await client.createSession('Actual coding server entry'),run=await client.run(session.id,'Read the input and create the reviewed result.','coding-server-fixture');let actual,approved=new Set();const deadline=Date.now()+15000;
 while(Date.now()<deadline){actual=await client.status(run.id);if(!['queued','running'].includes(actual.state))break;if(approved.size<2){const pending=await client.sessionPermissions(session.id);if(pending.requests.length){assert.equal(pending.requests.length,1);await client.replySessionPermission(session.id,pending.requests[0].id,'allow');assert(!approved.has(pending.requests[0].id));approved.add(pending.requests[0].id);}}await delay(20);}
 if(failure)throw failure;assert.equal(actual.state,'completed',JSON.stringify(actual));assert.equal(approved.size,2);assert.equal(requests,2);assert.equal(await readFile(join(workspace,'created.txt'),'utf8'),marker);assert.equal(await readFile(join(workspace,'command.txt'),'utf8'),marker);
 const events=await client.events(run.id,0),worker=events.find(e=>e.kind==='worker.lease.admitted');assert(worker);assert.notEqual(worker.data.pid,child.pid);assert.equal(events.filter(e=>e.kind==='budget.segment.opened').length,1);assert.equal(events.filter(e=>e.kind==='budget.segment.closed').length,1);assert.equal(events.filter(e=>e.kind==='worker.file.effect_claimed').length,1);assert.equal(events.filter(e=>e.kind==='conversation.tool_turn').length,1);assert.equal((await client.operations(run.id,session.id)).length,2);
 assert.equal(events.filter(e=>e.kind==='worker.read.dispatching'&&e.data.call_id==='server-blocked').length,0);assert(events.some(e=>e.kind==='worker.read.returned'&&e.data.call_id==='server-blocked'&&e.data.success===false));
 const history=await client.history(session.id);assert.equal(history.length,9);assert.equal(history[2].data.tool_call_id,'server-blocked');assert.equal(JSON.parse(history[2].data.content).error.code,'access_denied');assert(!JSON.stringify(history).includes(privateMarker));for(const [index,id]of [[3,'server-missing'],[4,'server-not-directory']]){assert.equal(history[index].data.tool_call_id,id);assert.equal(JSON.parse(history[index].data.content).error.code,'file_error');assert(events.some(e=>e.kind==='worker.read.returned'&&e.data.call_id===id&&e.data.success===false));}assert.equal(history[5].data.tool_call_id,'server-read');assert.equal(history[6].data.tool_call_id,'server-create');assert.equal(history[7].data.tool_call_id,'server-process');assert.equal(history[8].data.content,'Server coding complete.');
 console.log('Unified process-code server verified actual child AgentRunner, authenticated public approval, one native creation, mixed canonical history and two controlled model windows.');

 const editSession=await client.createSession('Exact literal edit recovery');
 beforeEditRetry=async()=>{
  const runs=await client.runs(editSession.id);
  assert.equal(runs.length,1);
  assert.deepEqual(await client.operations(runs[0].id,editSession.id),[],'A mismatched literal must never create a native operation');
  assert.deepEqual((await client.sessionPermissions(editSession.id)).requests,[]);
  assert.equal(await readFile(headerPath,'utf8'),beforeHeader);
 };
 const editRun=await client.run(editSession.id,editPrompt,'coding-server-fixture');
 let editApproval,editStatus;
 const editDeadline=Date.now()+15000;
 while(Date.now()<editDeadline){
  if(failure)throw failure;
  editStatus=await client.status(editRun.id);
  if(!['queued','running'].includes(editStatus.state))break;
  if(!editApproval){
   const pending=(await client.sessionPermissions(editSession.id)).requests;
   if(pending.length){
    assert.equal(pending.length,1);
    assert.equal(editRequests,2,'Only the exact retry may ask for approval');
    const [proposal]=pending;
    assert.equal(proposal.run_id,editRun.id);
    assert.equal(proposal.tool,'replace_file');
    const plan=JSON.parse(proposal.arguments_json);
    assert.equal(plan.path,header);
    assert.equal(plan.before_content,beforeHeader);
    assert.equal(plan.after_content,afterHeader);
    assert.equal(plan.replaced_occurrences,1);
    assert.equal(await readFile(headerPath,'utf8'),beforeHeader,'A valid proposal must wait for its own controller approval');
    await client.replySessionPermission(editSession.id,proposal.id,'allow');
    editApproval=proposal.id;
   }
  }
  await delay(20);
 }
 if(failure)throw failure;
 assert.equal(editStatus?.state,'completed',JSON.stringify(editStatus));
 assert.equal(editRequests,3);
 assert(editApproval);
 assert.equal(await readFile(headerPath,'utf8'),afterHeader);
 assert.equal(JSON.parse(deliveredEdit).operation_id,editApproval);
 const editOperations=await client.operations(editRun.id,editSession.id);
 assert.deepEqual(editOperations.map(({id,state})=>({id,state})),[{id:editApproval,state:'succeeded'}]);
 const editEvents=await client.events(editRun.id,0);
 const returned=editEvents.filter(event=>event.kind==='worker.file.returned').map(({data})=>({id:data.call_id,success:data.success}));
 assert.deepEqual(returned,[{id:'edit-mismatch',success:false},{id:'edit-exact',success:true}]);
 const effects=editEvents.filter(event=>event.kind==='worker.file.effect_claimed').map(({data})=>({id:data.call_id,operation:data.operation_id}));
 assert.deepEqual(effects,[{id:'edit-exact',operation:editApproval}]);
 const editHistory=await client.history(editSession.id);
 assert.equal(editHistory.length,7);
 assert.deepEqual(JSON.parse(editHistory.find(message=>message.data.tool_call_id==='edit-mismatch').data.content),mismatch);
 assert.equal(editHistory.find(message=>message.data.tool_call_id==='edit-exact').data.content,deliveredEdit);
 assert.equal(editHistory.at(-1).data.content,'Literal edit complete.');
 console.log('Process-code REST rejected a literal mismatch without an operation, then applied one scoped controller-approved exact edit.');

 const lineSession=await client.createSession('Observed-line edit recovery');
 beforeLineRetry=async()=>{
  const runs=await client.runs(lineSession.id);
  assert.equal(runs.length,1);
  assert.deepEqual(await client.operations(runs[0].id,lineSession.id),[],'Rejected observed-line and literal edits must leave no native operation');
  assert.deepEqual((await client.sessionPermissions(lineSession.id)).requests,[]);
  assert.equal(await readFile(lineHeaderPath,'utf8'),beforeLines);
 };
 const lineRun=await client.run(lineSession.id,linePrompt,'coding-server-fixture');
 let lineApproval,lineStatus;
 const lineDeadline=Date.now()+15000;
 while(Date.now()<lineDeadline){
  if(failure)throw failure;
  lineStatus=await client.status(lineRun.id);
  if(!['queued','running'].includes(lineStatus.state))break;
  if(!lineApproval){
   const pending=(await client.sessionPermissions(lineSession.id)).requests;
   if(pending.length){
    assert.equal(pending.length,1);
    assert.equal(lineRequests,6,'Only the admitted observed-line retry may ask for approval');
    const [proposal]=pending;
    assert.equal(proposal.run_id,lineRun.id);
    assert.equal(proposal.tool,'replace_file');
    const plan=JSON.parse(proposal.arguments_json);
    assert.equal(plan.path,lineHeader);
    assert.equal(plan.before_content,beforeLines);
    assert.equal(plan.after_content,afterLines);
    assert.equal(plan.replaced_occurrences,1);
    assert.equal(await readFile(lineHeaderPath,'utf8'),beforeLines,'A line edit must wait for its own controller approval');
    await client.replySessionPermission(lineSession.id,proposal.id,'allow');
    lineApproval=proposal.id;
   }
  }
  await delay(20);
 }
 if(failure)throw failure;
 assert.equal(lineStatus?.state,'completed',JSON.stringify(lineStatus));
 assert.equal(lineRequests,7);
 assert(lineApproval);
 assert.equal(await readFile(lineHeaderPath,'utf8'),afterLines);
 assert.equal(JSON.parse(deliveredLineEdit).operation_id,lineApproval);
 const lineOperations=await client.operations(lineRun.id,lineSession.id);
 assert.deepEqual(lineOperations.map(({id,state})=>({id,state})),[{id:lineApproval,state:'succeeded'}]);
 const lineEvents=await client.events(lineRun.id,0);
 const lineReturns=lineEvents.filter(event=>event.kind==='worker.file.returned').map(({data})=>({id:data.call_id,success:data.success}));
 assert.deepEqual(lineReturns,[{id:'line-undelivered',success:false},{id:'line-mismatch',success:false},{id:'line-exact',success:true}]);
 const lineEffects=lineEvents.filter(event=>event.kind==='worker.file.effect_claimed').map(({data})=>({id:data.call_id,operation:data.operation_id}));
 assert.deepEqual(lineEffects,[{id:'line-exact',operation:lineApproval}]);
 const lineHistory=await client.history(lineSession.id);
 assert.equal(lineHistory.length,15);
 const savedResult=id=>lineHistory.find(message=>message.data.tool_call_id===id).data.content;
 const savedCalls=lineHistory.flatMap(message=>message.data.tool_calls??[]);
 const savedReads=savedCalls.filter(tool=>tool.name==='read_file');
 assert.deepEqual(savedReads.map(tool=>tool.id),['line-read',...repeatedLineReads]);
 for(const read of savedReads){
  assert.deepEqual(JSON.parse(read.arguments),{path:lineHeader});
  assert.equal(savedResult(read.id),deliveredLineRead,'Saved native reads must keep their full bytes without model-only feedback');
 }
 assert.deepEqual(JSON.parse(savedResult('line-undelivered')),readRequired);
 assert.deepEqual(JSON.parse(savedResult('line-mismatch')),mismatch);
 const savedLineCall=savedCalls.find(call=>call.id==='line-exact');
 assert.equal(savedLineCall.name,'edit_file');
 assert.deepEqual(JSON.parse(savedLineCall.arguments),lineEdit);
 assert.equal(savedResult('line-exact'),deliveredLineEdit);
 assert.equal(lineHistory.at(-1).data.content,'Observed-line edit complete.');
 console.log('Process-code REST applied one approved CRLF line-range edit from the retained read with model-only feedback, preserving all original reads and identical lines elsewhere.');

 const hintSession=await client.createSession('Model-only literal mismatch guidance');
 beforeHintRetry=async()=>{
  const runs=await client.runs(hintSession.id);
  assert.equal(runs.length,1);
  assert.deepEqual(await client.operations(runs[0].id,hintSession.id),[]);
  assert.deepEqual((await client.sessionPermissions(hintSession.id)).requests,[]);
  assert.equal(await readFile(hintHeaderPath,'utf8'),hintBefore);
 };
 const hintRun=await client.run(hintSession.id,hintPrompt,'coding-server-fixture');
 let hintApproval,hintStatus;
 const hintDeadline=Date.now()+15000;
 while(Date.now()<hintDeadline){
  if(failure)throw failure;
  hintStatus=await client.status(hintRun.id);
  if(!['queued','running'].includes(hintStatus.state))break;
  if(!hintApproval){
   const pending=(await client.sessionPermissions(hintSession.id)).requests;
   if(pending.length){
    assert.equal(pending.length,1);
    assert.equal(hintRequests,4,'Guidance can lead to approval only after the model explicitly retries');
    const [proposal]=pending;
    assert.equal(proposal.run_id,hintRun.id);
    assert.equal(proposal.tool,'replace_file');
    const plan=JSON.parse(proposal.arguments_json);
    assert.equal(plan.path,hintHeader);
    assert.equal(plan.before_content,hintBefore);
    assert.equal(plan.after_content,hintAfter);
    assert.equal(plan.replaced_occurrences,1);
    assert.equal(await readFile(hintHeaderPath,'utf8'),hintBefore);
    await client.replySessionPermission(hintSession.id,proposal.id,'allow');
    hintApproval=proposal.id;
   }
  }
  await delay(20);
 }
 if(failure)throw failure;
 assert.equal(hintStatus?.state,'completed',JSON.stringify(hintStatus));
 assert.equal(hintRequests,5);
 assert(hintApproval);
 assert.equal(await readFile(hintHeaderPath,'utf8'),hintAfter);
 assert.equal(JSON.parse(deliveredHintEdit).operation_id,hintApproval);
 const hintOperations=await client.operations(hintRun.id,hintSession.id);
 assert.deepEqual(hintOperations.map(({id,state})=>({id,state})),[{id:hintApproval,state:'succeeded'}]);
 const hintEvents=await client.events(hintRun.id,0);
 const hintEffects=hintEvents.filter(event=>event.kind==='worker.file.effect_claimed').map(({data})=>({id:data.call_id,operation:data.operation_id}));
 assert.deepEqual(hintEffects,[{id:'hint-range-retry',operation:hintApproval}]);
 const hintHistory=await client.history(hintSession.id);
 assert.equal(hintHistory.length,10);
 for(const id of ['hint-unobserved-mismatch','hint-observed-mismatch']){
  assert.deepEqual(JSON.parse(hintHistory.find(message=>message.data.tool_call_id===id).data.content),mismatch);
 }
 const savedHintCall=hintHistory.flatMap(message=>message.data.tool_calls??[]).find(tool=>tool.id==='hint-range-retry');
 assert.equal(savedHintCall.name,'edit_file');
 assert.deepEqual(JSON.parse(savedHintCall.arguments),hintArgs);
 assert.equal(hintHistory.find(message=>message.data.tool_call_id==='hint-range-retry').data.content,deliveredHintEdit);
 assert.equal(hintHistory.at(-1).data.content,'Literal mismatch recovered.');
 console.log('Process-code REST suggested a unique range from a delivered native read and applied one explicit approved retry while preserving raw mismatches.');
 for(const scenario of readRecoveryCases){
  const session=await client.createSession('Required read recovery: '+scenario.tag);
  let priorHistory=[];
  let priorRun;
  if(scenario.priorPrompt){
   priorRun=await client.run(session.id,scenario.priorPrompt,'coding-server-fixture');
   let priorStatus;
   const priorDeadline=Date.now()+15000;
   while(Date.now()<priorDeadline){
    if(failure)throw failure;
    priorStatus=await client.status(priorRun.id);
    if(!['queued','running'].includes(priorStatus.state))break;
    await delay(20);
   }
   if(failure)throw failure;
   assert.equal(priorStatus?.state,'completed',JSON.stringify(priorStatus));
   assert.equal(scenario.priorRequests,3);
   assert.deepEqual(await client.operations(priorRun.id,session.id),[]);
   priorHistory=await client.history(session.id);
   assert.deepEqual(priorHistory.map(message=>message.role),['user','assistant','tool','assistant','tool','assistant']);
   assert.equal(priorHistory[0].data.content,scenario.priorPrompt);
   assert.equal(priorHistory.at(-1).data.content,'Earlier literal attempts did not match.');
  }
  scenario.beforeApproval=async()=>{
   const runs=(await client.runs(session.id)).filter(run=>run.id!==priorRun?.id);
   assert.equal(runs.length,1);
   assert.deepEqual(await client.operations(runs[0].id,session.id),[]);
   assert.deepEqual((await client.sessionPermissions(session.id)).requests,[]);
   assert.equal(await readFile(scenario.file,'utf8'),readRecoveryBefore);
  };
  const run=await client.run(session.id,scenario.prompt,'coding-server-fixture');
  let approval,status;
  const deadline=Date.now()+15000;
  while(Date.now()<deadline){
   if(failure)throw failure;
   status=await client.status(run.id);
   if(!['queued','running'].includes(status.state))break;
   if(!approval){
    const pending=(await client.sessionPermissions(session.id)).requests;
    if(pending.length){
     assert(!scenario.wrongPath,'A wrong constrained read must not create an approval');
     assert.equal(pending.length,1);
     assert.equal(scenario.requests,4,'Only the edit after the actual read can propose an effect');
     const [proposal]=pending;
     assert.equal(proposal.run_id,run.id);
     assert.equal(proposal.tool,'replace_file');
     const plan=JSON.parse(proposal.arguments_json);
     assert.equal(plan.path,scenario.path);
     assert.equal(plan.before_content,readRecoveryBefore);
     assert.equal(plan.after_content,readRecoveryAfter);
     assert.equal(plan.replaced_occurrences,1);
     assert.equal(await readFile(scenario.file,'utf8'),readRecoveryBefore);
     await client.replySessionPermission(session.id,proposal.id,'allow');
     approval=proposal.id;
    }
   }
   await delay(20);
  }
  if(failure)throw failure;
  const events=await client.events(run.id,0);
  const readDispatches=events.filter(event=>event.kind==='worker.read.dispatching').map(event=>event.data.call_id);
  const effects=events.filter(event=>event.kind==='worker.file.effect_claimed').map(event=>[event.data.call_id,event.data.operation_id]);
  const operations=await client.operations(run.id,session.id);
  const history=await client.history(session.id);
  const savedResult=id=>history.find(message=>message.role==='tool'&&message.data.tool_call_id===id)?.data.content;
  assert.deepEqual(history.slice(0,priorHistory.length),priorHistory,'The earlier settled turn must remain byte-exact in saved history');
  const savedCalls=history.flatMap(message=>message.data.tool_calls??[]);
  const savedMismatches=[
   [scenario.priorSame,scenario.literalEdit],
   [scenario.priorOther,scenario.unrelatedEdit],
   [scenario.firstMiss,scenario.literalEdit],
   [scenario.secondMiss,scenario.literalEdit]
  ];
  for(const [id,args] of savedMismatches){
   if(!id)continue;
   const savedCall=savedCalls.find(tool=>tool.id===id);
   assert.equal(savedCall.name,'edit_file');
   assert.equal(savedCall.arguments,JSON.stringify(args));
   assert.equal(savedResult(id),JSON.stringify(mismatch),'Model-only guidance must preserve the raw mismatch bytes in history');
  }
  if(scenario.wrongPath){
   assert.equal(status?.state,'failed',JSON.stringify(status));
   assert.equal(scenario.requests,3);
   assert.deepEqual(readDispatches,[],'A different existing file must never be read on the constrained response');
   assert.deepEqual(effects,[]);
   assert.deepEqual(operations,[]);
   assert.equal(savedResult(scenario.readCall),undefined);
   assert.equal(await readFile(scenario.file,'utf8'),readRecoveryBefore);
   continue;
  }
  assert.equal(status?.state,'completed',JSON.stringify(status));
  assert.equal(scenario.requests,5);
  assert(approval);
  assert.deepEqual(readDispatches,[scenario.readCall]);
  assert.deepEqual(effects,[[scenario.editCall,approval]]);
  assert.deepEqual(operations.map(({id,state})=>({id,state})),[{id:approval,state:'succeeded'}]);
  assert.equal(savedResult(scenario.readCall),scenario.deliveredRead);
  assert.equal(savedResult(scenario.editCall),scenario.deliveredEdit);
  assert.equal(JSON.parse(scenario.deliveredEdit).operation_id,approval);
  assert.deepEqual(history.slice(priorHistory.length).map(message=>message.role),
   ['user','assistant','tool','assistant','tool','assistant','tool','assistant','tool','assistant']);
  assert.equal(history[priorHistory.length].data.content,scenario.prompt);
  assert.deepEqual(savedCalls.map(tool=>tool.id),
   [scenario.priorSame,scenario.priorOther,scenario.firstMiss,scenario.secondMiss,scenario.readCall,scenario.editCall]);
  const savedRead=savedCalls.find(tool=>tool.id===scenario.readCall);
  assert.equal(savedRead.name,'read_file');
  assert.deepEqual(JSON.parse(savedRead.arguments),{path:scenario.path});
  const savedEdit=savedCalls.find(tool=>tool.id===scenario.editCall);
  assert.equal(savedEdit.name,'edit_file');
  assert.deepEqual(JSON.parse(savedEdit.arguments),scenario.rangeEdit);
  assert(!history.some(message=>message.role==='system'&&message.data.content.includes('native.recovered-literal-edits.v1')));
  assert.equal(history.at(-1).data.content,'Required read recovery complete.');
  assert.equal(await readFile(scenario.file,'utf8'),readRecoveryAfter);
 }
 console.log('Process-code REST constrained the next request after two identical literal mismatches, restored the catalogue after an actual read, and rejected an out-of-scope response without dispatch.');

 const directoryListingSession=await client.createSession('Repeated scoped directory listing');
 const directoryListingRun=await client.run(directoryListingSession.id,directoryListingPrompt,'coding-server-fixture');
 let directoryListingStatus;
 const directoryListingDeadline=Date.now()+15000;
 while(Date.now()<directoryListingDeadline){
  if(failure)throw failure;
  directoryListingStatus=await client.status(directoryListingRun.id);
  if(!['queued','running'].includes(directoryListingStatus.state))break;
  await delay(20);
 }
 if(failure)throw failure;
 assert.equal(directoryListingStatus?.state,'completed',JSON.stringify(directoryListingStatus));
 assert.equal(directoryListingRequests,5);
 assert.deepEqual(await client.operations(directoryListingRun.id,directoryListingSession.id),[]);
 assert.deepEqual((await client.sessionPermissions(directoryListingSession.id)).requests,[]);
 for(const [path,content] of directoryListingFixtures)assert.equal(await readFile(join(workspace,path),'utf8'),content);
 const directoryListingEvents=await client.events(directoryListingRun.id,0);
 const directoryListingScopes=directoryListingEvents.filter(event=>event.kind==='agent.repository_scope');
 assert.deepEqual(directoryListingScopes.map(event=>event.data.repeated_directory_listings_omitted),[undefined,undefined,undefined,1,1]);
 assert.deepEqual(directoryListingEvents.filter(event=>event.kind==='worker.read.dispatching').map(event=>event.data.call_id),
  directoryListingCalls.map(([id])=>id));
 assert(!directoryListingEvents.some(event=>event.kind==='worker.file.effect_claimed'));

 const directoryListingHistory=await client.history(directoryListingSession.id);
 assert.deepEqual(directoryListingHistory.map(message=>message.role),
  ['user',...directoryListingCalls.flatMap(()=>['assistant','tool']),'assistant']);
 assert.equal(directoryListingHistory[0].data.content,directoryListingPrompt);
 assert.equal(directoryListingHistory.at(-1).data.content,directoryListingFinal);
 for(const [index,[id,name,args]] of directoryListingCalls.entries()){
  const assistant=directoryListingHistory[1+2*index];
  const tool=directoryListingHistory[2+2*index];
  assert.equal(assistant.data.tool_calls.length,1);
  assert.deepEqual(assistant.data.tool_calls.map(item=>[item.id,item.name,item.arguments]),[[id,name,JSON.stringify(args)]]);
  assert.equal(tool.data.tool_call_id,id);
  assert.equal(tool.data.content,directoryListingResults.get(id),'Both original listing results and intervening reads must remain byte-exact');
 }
 console.log('Process-code REST retained the newest complete listing and intervening read, while both raw listing results remained saved.');

  const missingPathSession=await client.createSession('Recover a missing native path from a complete listing');
  const missingPathEvents=await completeReadOnlyRun(client,missingPathSession,missingPathPrompt);
  assert.equal(missingPathRequests,4);
  assert.deepEqual(missingPathEvents.filter(event=>event.kind==='agent.repository_scope').map(event=>event.data.missing_path_feedback),
   [undefined,undefined,true,undefined]);
  assert.deepEqual(missingPathEvents.filter(event=>event.kind==='worker.read.dispatching').map(event=>event.data.call_id),
   missingPathCalls.map(([id])=>id));
  assert(!missingPathEvents.some(event=>event.kind.endsWith('.effect_claimed')));
  const missingPathHistory=await client.history(missingPathSession.id);
  assert.deepEqual(missingPathHistory.map(message=>message.role),['user','assistant','tool','assistant','tool','assistant','tool','assistant']);
  assert.equal(missingPathHistory[0].data.content,missingPathPrompt);
  assert.equal(missingPathHistory.at(-1).data.content,missingPathFinal);
  const originalPathResults=[missingPathListing,missingPathRaw,missingPathObserved];
  for(const [index,[id,name,args]] of missingPathCalls.entries()){
   assert.deepEqual(missingPathHistory[1+2*index].data.tool_calls.map(item=>[item.id,item.name,item.arguments]),
    [[id,name,JSON.stringify(args)]]);
   const toolResult=missingPathHistory[2+2*index].data;
   assert.equal(toolResult.tool_call_id,id);
   assert.equal(toolResult.content,originalPathResults[index]);
  }
  assert.deepEqual(missingPathEvents.filter(event=>event.kind==='worker.read.returned').map(({data})=>
   [data.call_id,data.success,data.output_binding]),missingPathCalls.map(([id],index)=>
   [id,index!==1,createHash('sha256').update(originalPathResults[index]).digest('hex')]));
  console.log('Process-code REST projected one missing-path hint, retained the exact native failure, and read the observed file only after an explicit call.');

 const unittestSession=await client.createSession('Advertised xlang3 unittest command');
 const unittestRun=await client.run(unittestSession.id,unittestPrompt,'coding-server-fixture');
 let unittestApproval,unittestStatus;
 const unittestDeadline=Date.now()+15000;
 while(Date.now()<unittestDeadline){
  if(failure)throw failure;
  unittestStatus=await client.status(unittestRun.id);
  if(!['queued','running'].includes(unittestStatus.state))break;
  const pending=(await client.sessionPermissions(unittestSession.id)).requests;
  if(pending.length){
   assert.equal(pending.length,1);
   assert.equal(unittestApproval,undefined,'The exact suite must ask for only one approval');
   assert.equal(unittestRequests,1,'The first command must wait for the controller');
   const [proposal]=pending;
   assert.equal(proposal.tool,'run_process');
   assert.equal(proposal.run_id,unittestRun.id);
   const planned=JSON.parse(proposal.arguments_json);
   assert.equal(planned.profile_id,'xlang3');
   assert.equal(planned.workdir,unittestWorkdir);
   assert.equal(planned.folder_id,planned.workspace_id);
   assert.deepEqual(planned.arguments,['-B',...unittestArguments]);
   const beforeDecision=await client.operations(unittestRun.id,unittestSession.id);
   assert.deepEqual(beforeDecision.map(({id,state})=>[id,state]),[[proposal.id,'awaiting_approval']]);
   await client.replySessionPermission(unittestSession.id,proposal.id,'allow');
   unittestApproval=proposal.id;
  }
  await delay(20);
 }
 if(failure)throw failure;
 assert.equal(unittestStatus?.state,'completed',JSON.stringify(unittestStatus));
 assert.equal(unittestRequests,2);
 assert(unittestApproval);
 assert.deepEqual((await client.sessionPermissions(unittestSession.id)).requests,[]);
 const unittestOperations=await client.operations(unittestRun.id,unittestSession.id);
 assert.deepEqual(unittestOperations.map(({id,tool,state})=>[id,tool,state]),[[unittestApproval,'run_process','succeeded']]);
 const unittestOutcome=JSON.parse(unittestOperations[0].result_json);
 assert.deepEqual(unittestOutcome,JSON.parse(deliveredUnittest));
 assert(!Object.hasOwn(unittestOutcome,'historical_process_excerpt'));
 assert.equal(unittestOutcome.operation_id,unittestApproval);
 assert.deepEqual((await readdir(unittestPath)).sort(),Object.keys(unittestFiles).sort());
 for(const [name,content] of Object.entries(unittestFiles))assert.equal(await readFile(join(unittestPath,name),'utf8'),content);
 const unittestHistory=await client.history(unittestSession.id);
 assert.deepEqual(unittestHistory.map(message=>message.role),['user','assistant','tool','assistant']);
 assert.equal(unittestHistory[2].data.content,deliveredUnittest);
 assert.equal(unittestHistory.at(-1).data.content,unittestFinal);
 console.log('Process-code REST advertised the xlang3 unittest recipe before execution, then ran both original tests with one controller approval.');

 const repeatedPlanSession=await client.createSession('Unadvertised duplicate plan inspection');
 const repeatedPlanEvents=await completeReadOnlyRun(client,repeatedPlanSession,'Inspect the empty plan twice using the native planning tool.','coding-server-fixture','failed');
 assert.deepEqual(repeatedPlanEvents.filter(event=>event.kind==='tool.started').map(event=>event.data.call_id),['offered-plan-inspection']);
 assert.equal(repeatedPlanEvents.filter(event=>event.kind==='worker.model.dispatching').length,2);
 assert(!repeatedPlanEvents.some(event=>event.kind==='plan.call.accepted'||event.kind.startsWith('operation.')));

 const planCatalogueSession=await client.createSession('Scoped native plan catalogue');
 const planEvents=await completeReadOnlyRun(client,planCatalogueSession,planCataloguePrompt);
 assert.equal(planCatalogueRequests,5);
 assert.deepEqual(planEvents.filter(event=>event.kind==='plan.call.accepted').map(({data})=>[data.provider_tool_call_id,data.revision]),
  [[planCatalogueCreateId,1],[planCatalogueReviseId,2]]);
 const nativePlanHistory=await client.history(planCatalogueSession.id);
 assert.deepEqual(nativePlanHistory.map(message=>message.role),['user','assistant','tool','assistant','tool','assistant','tool','assistant','tool','assistant']);
 assert.equal(nativePlanHistory[0].data.content,planCataloguePrompt);
 assert.equal(nativePlanHistory[4].data.tool_call_id,'inspect-empty-plan');
 assert.deepEqual(JSON.parse(nativePlanHistory[4].data.content),{source:'native_dynamic_plan',plan:null});
 assert.equal(nativePlanHistory[7].data.tool_calls.length,1);
 const [savedRevision]=nativePlanHistory[7].data.tool_calls;
 assert.deepEqual([savedRevision.id,savedRevision.name,savedRevision.arguments],[planCatalogueReviseId,'revise_plan',JSON.stringify(planCatalogueReviseArgs)]);
 assert.equal(nativePlanHistory[8].data.tool_call_id,planCatalogueReviseId);
 assert.equal(nativePlanHistory[8].data.content,planCatalogueRevisionResult);
 assert.equal(nativePlanHistory[9].data.content,planCatalogueFinal);

  const continuationEvents=await completeReadOnlyRun(client,planCatalogueSession,planCatalogueFollowup);
 assert.equal(planCatalogueFollowupRequests,1);
 assert(!continuationEvents.some(event=>event.kind==='plan.call.accepted'));
 const nativePlanContinuation=await client.history(planCatalogueSession.id);
 assert.deepEqual(nativePlanContinuation.slice(0,nativePlanHistory.length),nativePlanHistory);
 assert.deepEqual(nativePlanContinuation.slice(nativePlanHistory.length).map(({role,data})=>[role,data.content]),
  [['user',planCatalogueFollowup],['assistant',planCatalogueFollowupFinal]]);
 console.log('Process-code REST omitted '+planCatalogueBytes+' wire bytes until a plan existed, restored the exact revision tool, and kept the committed revision in the follow-up history.');

 await stopCodingServer();
 const providerConfig=join(root,'provider.yaml');
 await writeFile(providerConfig,[
  'version: 1',
  'active_profile: fixture-compatible',
  'openai_compatible:',
  `  base_url: http://127.0.0.1:${provider.address().port}/v1`,
  '  tools: supported',
  '  stream_usage: supported',
  '  models:',
  '    coding-server-fixture: {}',
  `    ${smallWindowModel}: {}`,
  '  model_input_limits:',
  `    ${smallWindowModel}: 3072`,
  'profiles:',
  `  fixture-compatible: {route: openai.compatible, model: coding-server-fixture, api_key: ${key}}`,
  ''
 ].join('\n'));
 const managedEnv={...env};
 delete managedEnv.XMIND_API_KEY;
 const compactAgentConfig=join(root,'compact-agents.json');
 await writeFile(compactAgentConfig,JSON.stringify({agents:[{
  id:compactAgentId,mode:'primary',placement:'process',default:false,model_id:'coding-server-fixture',
  instructions:'Work only on the requested arithmetic exercise and report observed results.',tools:compactTools
 }]}));
 const imported=await promisify(execFile)(executable,['admin','--db',join(root,'managed.sqlite'),'--modules',modules,'--stdlib',stdlib,'import-agents',compactAgentConfig],
  {env:managedEnv,windowsHide:true,timeout:10000});
 assert.deepEqual(JSON.parse(imported.stdout).agents,[{id:compactAgentId,revision:1,model_id:'coding-server-fixture',tools:compactTools}]);
 directoryListingRequests=0;
 directoryListingResults.clear();
 directoryListingWireDigests.length=0;
 const windowsRoot=process.env.SystemRoot??process.env.WINDIR;
 assert(windowsRoot,'The PowerShell fixture requires the Windows system directory');
 const powerShellExecutable=join(windowsRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
 const managedProcessConfig=join(root,'managed-processes.json');
 await writeFile(managedProcessConfig,JSON.stringify({profiles:[
  {id:'xlang3',executable:join(modules,'..','xlang3.exe'),prefix_arguments:[],max_timeout_ms:10000},
  {id:powerShellProfile,executable:powerShellExecutable,prefix_arguments:powerShellPrefix,max_timeout_ms:10000},
  {id:'fixture-short',executable:join(modules,'..','xlang3.exe'),prefix_arguments:[],max_timeout_ms:4000,auto_approve:true}
 ]}));
 const managedClient=await startCodingServer('managed.sqlite',['--provider-config',providerConfig],managedEnv,managedProcessConfig);
 const managedSession=await managedClient.createSession('Saved provider history receipts');
 const managedEvents=await completeReadOnlyRun(managedClient,managedSession,directoryListingPrompt);
 const dispatches=managedEvents.filter(event=>event.kind==='worker.model.dispatching');
 assert.equal(directoryListingWireDigests.length,5);
 assert.deepEqual(dispatches.map(event=>event.data.request_binding),directoryListingWireDigests);
 const excerpts=managedEvents.filter(event=>event.kind==='agent.read_history_excerpted');
 assert.deepEqual(excerpts.map(event=>dispatches.findLastIndex(dispatch=>dispatch.seq<event.seq)),[3,4]);
 assert.deepEqual(excerpts.map(event=>event.data.projection_binding),directoryListingWireDigests.slice(3));
 console.log('Saved compatible REST profile bound both history excerpts to the exact dispatched request bytes.');

 const compactSession=await managedClient.createSession('Compact native arithmetic edit and validation');
 const catalogue=await managedClient.agentDefinitions();
 const compactAgent=catalogue.agents.find(agent=>agent.id===compactAgentId);
 assert.equal(compactAgent?.placement,'process');
 assert.equal(compactAgent.default,false);
 const observedAgent=await managedClient.sessionAgent(compactSession.id,catalogue);
 const selectedAgent=await managedClient.replaceSessionAgent(compactSession.id,compactAgent,observedAgent,catalogue);
 assert.equal(selectedAgent.selected.id,compactAgentId);

  const completeApprovedRun=async (session,run,tool,verifyProposal)=>{
  let state,approval;
  const deadline=Date.now()+15000;
  while(Date.now()<deadline){
   if(failure)throw failure;
   state=await managedClient.status(run.id);
   if(!['queued','running'].includes(state.state))break;
   if(!approval){
     const pending=(await managedClient.sessionPermissions(session.id)).requests;
    if(pending.length){
     assert.equal(pending.length,1);
     const [proposal]=pending;
     assert.equal(proposal.run_id,run.id);
     assert.equal(proposal.tool,tool);
     await verifyProposal(JSON.parse(proposal.arguments_json));
      const operations=await managedClient.operations(run.id,session.id);
     assert.deepEqual(operations.map(({id,state})=>[id,state]),[[proposal.id,'awaiting_approval']]);
      await managedClient.replySessionPermission(session.id,proposal.id,'allow');
     approval=proposal.id;
    }
   }
   await delay(20);
  }
  if(failure)throw failure;
  assert.equal(state?.state,'completed',JSON.stringify(state));
  assert(approval,'The native operation must await controller approval');
   assert.deepEqual((await managedClient.sessionPermissions(session.id)).requests,[]);
   const operations=await managedClient.operations(run.id,session.id);
  assert.deepEqual(operations.map(({id,tool,state})=>[id,tool,state]),[[approval,tool,'succeeded']]);
  return {run:run.id,operation:operations[0],events:await managedClient.events(run.id,0)};
 };

  const completeApprovedTurn=async (session,prompt,tool,verifyProposal,model='coding-server-fixture')=>
   completeApprovedRun(session,await managedClient.run(session.id,prompt,model),tool,verifyProposal);

  const validationSession=await managedClient.createSession('Explicit validation before ordinary Chat repair');
  const unrelatedValidationSession=await managedClient.createSession('Unrelated validation scope');
  const validationWorkspace=await managedClient.workspace();
  const validationMembership=await managedClient.workspaceMembership(validationWorkspace);
  const validationBinding={expected_workspace_id:validationWorkspace.workspace_id,
   expected_workspace_authority_id:validationWorkspace.authority_id,expected_workspace_revision:validationMembership.revision};
  const profiles=await managedClient.request('/v1/process/profiles');
  const validationProfile=profiles.profiles.find(({id})=>id===powerShellProfile);
  assert(Number.isSafeInteger(validationProfile?.revision)&&validationProfile.revision>0);
  const validationFixture=join(workspace,validationTarget),validationMarker=join(workspace,validationEffect);
  await writeFile(validationFixture,validationBefore);
  const validationRoute=session=>'/v1/sessions/'+encodeURIComponent(session.id)+'/validations';
  const postValidation=async (route,body)=>{
   const response=await fetch(managedClient.baseUrl+route,{method:'POST',
    headers:{Authorization:'Bearer '+auth,'Content-Type':'application/json'},
    body:JSON.stringify(body),signal:AbortSignal.timeout(5000)});
   return {status:response.status,data:await response.json()};
  };
  const command={profile_id:validationProfile.id,expected_profile_revision:validationProfile.revision,
   workdir:validationWorkdir,arguments:[validationScript],folder_id:validationMembership.primary_folder_id,...validationBinding};
  const validationPeerBaseline=validationProviderRequests;
  const staleValidation=await postValidation(validationRoute(validationSession),
   {...command,expected_profile_revision:validationProfile.revision+1});
  assert.equal(staleValidation.status,409,JSON.stringify(staleValidation.data));
  assert.deepEqual(await managedClient.runs(validationSession.id),[]);
  assert.deepEqual((await managedClient.sessionPermissions(validationSession.id)).requests,[]);
  await assert.rejects(readFile(validationMarker,'utf8'),error=>error.code==='ENOENT');
  assert.equal(validationProviderRequests,validationPeerBaseline);

  const validationAdmission=await postValidation(validationRoute(validationSession),command);
  assert.equal(validationAdmission.status,202,JSON.stringify(validationAdmission.data));
  const validationRun=validationAdmission.data;
  assert.equal(validationRun.session_id,validationSession.id);
  assert.equal(validationRun.graph_root,true);
  let validationProposal;
  const approvalDeadline=Date.now()+15000;
  while(Date.now()<approvalDeadline){
   if(failure)throw failure;
   const requests=(await managedClient.sessionPermissions(validationSession.id)).requests;
   if(requests.length){
    assert.equal(requests.length,1);
    [validationProposal]=requests;
    break;
   }
   const current=await managedClient.status(validationRun.id);
   assert(['queued','running','paused'].includes(current.state),JSON.stringify(current));
   await delay(20);
  }
  assert(validationProposal,'The explicit native process must await controller approval');
  assert.equal(validationProposal.tool,'run_process');
  const [validationChild]=await managedClient.graphChildren(validationRun.id);
  assert.equal(validationChild?.id,validationProposal.run_id);
  assert.equal(validationChild.parent_id,validationRun.id);
  const plan=JSON.parse(validationProposal.arguments_json);
  assert.equal(plan.profile_id,powerShellProfile);
  assert.equal(plan.workdir,validationWorkdir);
  assert.equal(plan.workspace_id,validationBinding.expected_workspace_id);
  assert.equal(plan.workspace_revision,validationBinding.expected_workspace_revision);
  assert.equal(plan.folder_id,command.folder_id);
  assert.deepEqual(plan.arguments,[...powerShellPrefix,validationScript]);
  assert.equal(plan.background,false);
  assert.equal(plan.persistent,false);
  assert.deepEqual((await managedClient.operations(validationChild.id,validationSession.id)).map(({id,state})=>[id,state]),
   [[validationProposal.id,'awaiting_approval']]);
  await assert.rejects(readFile(validationMarker,'utf8'),error=>error.code==='ENOENT');
  assert.equal(await readFile(validationFixture,'utf8'),validationBefore);
  const validationRepairInput={prompt:validationRepairPrompt,model_id:'coding-server-fixture',...validationBinding};
  const repairRoute=session=>validationRoute(session)+'/'+encodeURIComponent(validationRun.id)+'/repair';
  const pendingRepair=await postValidation(repairRoute(validationSession),validationRepairInput);
  assert.equal(pendingRepair.status,409,JSON.stringify(pendingRepair.data));
  assert.deepEqual((await managedClient.runs(validationSession.id)).map(({id})=>id),[validationRun.id]);
  assert.equal(validationProviderRequests,validationPeerBaseline);

  await managedClient.replySessionPermission(validationSession.id,validationProposal.id,'allow');
  let validationState;
  const validationDeadline=Date.now()+15000;
  while(Date.now()<validationDeadline){
   if(failure)throw failure;
   validationState=await managedClient.status(validationRun.id);
   if(!['queued','running','paused'].includes(validationState.state))break;
   await delay(20);
  }
  assert.equal(validationState?.state,'failed',JSON.stringify(validationState));
  assert.deepEqual((await managedClient.graphChildren(validationRun.id)).map(({id,state})=>[id,state]),
   [[validationChild.id,'failed']]);
  assert.deepEqual((await managedClient.sessionPermissions(validationSession.id)).requests,[]);
  const validationOperations=await managedClient.operations(validationChild.id,validationSession.id);
  assert.deepEqual(validationOperations.map(({id,tool,state})=>[id,tool,state]),
   [[validationProposal.id,'run_process','succeeded']]);
  const validationOperation=validationOperations[0];
  const validationResult=JSON.parse(validationOperation.result_json);
  assert.equal(validationResult.operation_id,validationOperation.id);
  assert.equal(validationResult.profile_id,powerShellProfile);
  assert.equal(validationResult.exit_code,7);
  assert.equal(validationResult.termination,'exited');
  assert.equal(validationResult.process_tree_retired,true);
  assert.equal(validationResult.stdout.data.toLowerCase(),workspace.toLowerCase());
  assert.equal(validationResult.stderr.data,validationError);
  assert.equal(await readFile(validationMarker,'utf8'),'once');
  assert.equal(await readFile(validationFixture,'utf8'),validationBefore);
  for(const channel of ['stdout','stderr']){
   const output=await managedClient.processOutput(validationOperation.id,channel);
   assert.equal(output.complete,true);
   assert.equal(Buffer.from(output.data,'hex').toString('utf8'),validationResult[channel].data);
  }
  const validationEvents=[...await managedClient.events(validationRun.id,0),
   ...await managedClient.events(validationChild.id,0)];
  assert(!validationEvents.some(({kind})=>kind.startsWith('model.')||kind.startsWith('worker.model.')||kind.startsWith('budget.model_call.')));
  validationRepairCase.reportWorkingDirectory=validationResult.stdout.data;
  validationRepairCase.validationOperation=validationOperation.id;
  const beforeValidationRepair=await managedClient.history(validationSession.id);
  const foreignRepair=await postValidation(repairRoute(unrelatedValidationSession),validationRepairInput);
  assert.equal(foreignRepair.status,403,JSON.stringify(foreignRepair.data));
  assert.deepEqual(await managedClient.runs(unrelatedValidationSession.id),[]);
  assert.deepEqual(await managedClient.history(unrelatedValidationSession.id),[]);
  assert.equal(validationProviderRequests,validationPeerBaseline);

  // The proxy forwards to the real owner. Drop the response only after the
  // owner records the decision, or before forwarding to exercise pending state.
  const recoverySession=await managedClient.createSession('Console decision readback');
  const recoveryMarker=join(workspace,'readback-count.txt');
  const recoveryCommand={...command,arguments:["[IO.File]::AppendAllText('readback-count.txt','1')"]};
  for(const mode of ['allow','deny','pending','wrong-binding']){
   const admission=await postValidation(validationRoute(recoverySession),recoveryCommand);
   assert.equal(admission.status,202,JSON.stringify(admission.data));
   const rootId=admission.data.id;
   let remaining,proposal;
   for(const deadline=Date.now()+15000;Date.now()<deadline;){
    remaining=(await managedClient.sessionPermissions(recoverySession.id)).requests;
    if(remaining.length){[proposal]=remaining;break;}
    await delay(20);
   }
   assert.equal(remaining?.length,1);
   const route='/v1/operations/'+proposal.id,decision=mode==='allow'?'allow':'deny';
   let preflights=0,decisionPosts=0,readbacks=0,upstreamDecision;
   const proxy=createServer(async(req,res)=>{
    try{
     const chunks=[];for await(const chunk of req)chunks.push(chunk);
     const isDecision=req.url===route+'/decision'&&req.method==='POST';
     if(isDecision){
      ++decisionPosts;
      assert.deepEqual(JSON.parse(Buffer.concat(chunks)),{decision});
      if(mode==='pending'){res.destroy();return;}
     }
     const upstream=await loopbackFetch(managedClient.baseUrl+req.url,{method:req.method,
      headers:{Authorization:req.headers.authorization,'Content-Type':'application/json'},
      body:req.method==='POST'?Buffer.concat(chunks):undefined});
     let body=await upstream.text();
     if(isDecision){upstreamDecision=upstream.status;res.destroy();return;}
     if(req.method==='GET'&&req.url===route){
      if(!decisionPosts)++preflights;
      else {
       ++readbacks;
       if(mode==='wrong-binding')body=JSON.stringify({...JSON.parse(body),arguments_json:'{}'});
      }
     }
     res.writeHead(upstream.status,{'Content-Type':'application/json'});res.end(body);
    }catch(error){failure=error;res.destroy();}
   });
   await new Promise(resolve=>proxy.listen(0,'127.0.0.1',resolve));
   try{
    const args=['--port',String(proxy.address().port),'--workspace',workspace,'chat',recoverySession.id];
    const input='/graph-watch '+rootId+'\n/'+decision+' '+proposal.id+'\n';
    const consoleResult=await runConsoleInput(args,input);
    if(failure)throw failure;
    const rows=consoleResult.stdout.trim().split(/\r?\n/).filter(Boolean).map(row=>JSON.parse(row));
    assert.equal(preflights,1,'CLI must recheck the reviewed proposal before a decision');
    assert.equal(decisionPosts,1);
    assert.equal(upstreamDecision,mode==='pending'?undefined:200);
    assert.equal(readbacks,1,'Lost CLI decision reply must trigger exactly one read-only operation lookup: '+consoleResult.stderr);
    assert.equal(rows.filter(row=>row.type==='operation_review').length,1);
    assert(!rows.some(row=>row.type==='operation_decision_result'));
    const observed=rows.filter(row=>row.type==='operation_decision_readback');
    if(mode==='pending'||mode==='wrong-binding'){
     assert.equal(consoleResult.code,1);
     assert.equal(observed.length,0);
     assert(consoleResult.stderr.includes('/graph-watch '+rootId));
     assert(consoleResult.stderr.includes(mode==='pending'?'still awaits approval':'differs from the reviewed proposal'));
    }else{
     assert.equal(observed.length,1);
     assert.equal(observed[0].operation.id,proposal.id);
     assert.equal(observed[0].operation.run_id,proposal.run_id);
     assert.equal(observed[0].operation.arguments_json,proposal.arguments_json);
     assert.equal(consoleResult.code,mode==='allow'?0:1,consoleResult.stderr);
     assert(rows.some(row=>row.run_id===rootId&&row.kind==='run.'+(mode==='allow'?'completed':'failed')),
      'The original watch must emit the terminal root event');
    }
    if(mode==='pending'){
     const stillPending=(await managedClient.sessionPermissions(recoverySession.id)).requests;
     assert.deepEqual(stillPending.map(({id})=>id),[proposal.id]);
     await managedClient.replySessionPermission(recoverySession.id,proposal.id,'deny');
    }
    let rootState;
    for(const deadline=Date.now()+15000;Date.now()<deadline;){
     rootState=(await managedClient.status(rootId)).state;
     if(!['queued','running','paused'].includes(rootState))break;
     await delay(20);
    }
    assert.equal(rootState,mode==='allow'?'completed':'failed');
    const finalOperations=await managedClient.operations(proposal.run_id,recoverySession.id);
    assert.deepEqual(finalOperations.map(({id,state})=>[id,state]),[[proposal.id,mode==='allow'?'succeeded':'denied']]);
    assert.equal(await readFile(recoveryMarker,'utf8'),'1');
   }finally{proxy.closeAllConnections();await new Promise(resolve=>proxy.close(resolve));}
  }
  assert.equal(validationProviderRequests,validationPeerBaseline);
  console.log('Console recovered dropped allow and deny replies, detached on pending or changed binding, and ran the approved process once.');

  const repairAdmission=await postValidation(repairRoute(validationSession),validationRepairInput);
  assert.equal(repairAdmission.status,202,JSON.stringify(repairAdmission.data));
  const repairRun=repairAdmission.data;
  assert.equal(repairRun.session_id,validationSession.id);
  assert.notEqual(repairRun.graph_root,true);
  assert.notEqual(repairRun.id,validationRun.id);
  const validationRepair=await completeApprovedRun(validationSession,repairRun,'replace_file',async edit=>{
   assert.equal(validationRepairCase.wire.length,2);
   assert.equal(edit.path,validationTarget);
   assert.equal(edit.before_content,validationBefore);
   assert.equal(edit.after_content,validationAfter);
   assert.equal(await readFile(validationFixture,'utf8'),validationBefore);
   assert.equal(await readFile(validationMarker,'utf8'),'once');
  });
  assert.equal(validationProviderRequests,validationPeerBaseline+3);
  assert.equal(validationRepairCase.wire.length,3);
  assert.deepEqual(validationRepair.events.filter(({kind})=>kind==='worker.model.dispatching').map(({data})=>data.request_binding),
   validationRepairCase.wire);
  assert.deepEqual(validationRepair.events.filter(({kind})=>kind==='worker.file.effect_claimed').map(({data})=>
   [data.call_id,data.operation_id]),[[validationRepairCalls[1][0],validationRepair.operation.id]]);
  assert.equal(await readFile(validationFixture,'utf8'),validationAfter);
  assert.equal(await readFile(validationMarker,'utf8'),'once');
  assert.deepEqual(await managedClient.operations(validationChild.id,validationSession.id),[validationOperation]);
  const repairedHistory=await managedClient.history(validationSession.id);
  assert.deepEqual(repairedHistory.slice(0,beforeValidationRepair.length),beforeValidationRepair);
  const repairHistory=repairedHistory.slice(beforeValidationRepair.length);
  assert.deepEqual(repairHistory.map(({role})=>role),['user','assistant','tool','assistant','tool','assistant']);
  assert.equal(repairHistory[0].data.content,validationRepairCase.userMessage);
  assert.deepEqual(repairHistory.filter(({role})=>role==='tool').map(({data})=>[data.tool_call_id,data.content]),
   validationRepairCalls.map(([id],index)=>[id,validationRepairCase.results[index]]));
  assert.equal(repairHistory.at(-1).data.content,validationRepairFinal);
  console.log('Explicit native REST validation ran once with controller approval and zero inference, then ordinary Chat repaired only the reviewed file using the bound nonzero receipt.');

  const compactEdit=await completeApprovedTurn(compactSession,compactEditPrompt,'replace_file',async plan=>{
  assert.equal(compactWireDigests.length,2);
  assert.equal(plan.path,compactFile);
  assert.equal(plan.before_content,compactBefore);
  assert.equal(plan.after_content,compactAfter);
  assert.equal(plan.replaced_occurrences,1);
  assert.equal(await readFile(compactSourcePath,'utf8'),compactBefore);
 });
 assert.equal(compactWireDigests.length,3);
 assert.equal(await readFile(compactSourcePath,'utf8'),compactAfter);
 assert.equal(JSON.parse(compactEditResult).operation_id,compactEdit.operation.id);
 assert.deepEqual(compactEdit.events.filter(event=>event.kind==='worker.read.dispatching').map(event=>event.data.call_id),[compactReadId]);
 assert.deepEqual(compactEdit.events.filter(event=>event.kind==='worker.file.effect_claimed').map(event=>event.data.operation_id),[compactEdit.operation.id]);
 assert(!compactEdit.events.some(event=>event.kind==='agent.read_history_excerpted'));
 const historyBeforeCheck=await managedClient.history(compactSession.id);
 assert.deepEqual(historyBeforeCheck.map(message=>message.role),['user','assistant','tool','assistant','tool','assistant']);
 assert.equal(historyBeforeCheck[2].data.content,compactReadResult);
 assert.equal(historyBeforeCheck[4].data.content,compactEditResult);

  const compactCheck=await completeApprovedTurn(compactSession,compactCheckPrompt,'run_process',async plan=>{
  assert.equal(compactWireDigests.length,4);
  assert.equal(plan.profile_id,'xlang3');
  assert.equal(plan.workdir,compactWorkdir);
  assert.equal(plan.folder_id,plan.workspace_id);
  assert.deepEqual(plan.arguments,['-B',...compactProcessArgs.arguments]);
 });
 assert.equal(compactWireDigests.length,5);
 const exactProcessResult=compactCheck.operation.result_json;
 const {stdout:exactStdout,stderr:exactStderr,...exactProcessMetadata}=JSON.parse(exactProcessResult);
 const {stdout:wireStdout,stderr:wireStderr,historical_process_excerpt:processExcerpt,...wireProcessMetadata}=JSON.parse(compactProcessResult);
 assert.equal(processExcerpt,true);
 assert.deepEqual(wireProcessMetadata,exactProcessMetadata,'A model-only excerpt must retain all operation metadata');
 assert.equal(exactStdout.encoding,'utf-8');
 assert.equal(exactStdout.data.replaceAll('\r\n','\n'),compactLogText+'\n');
 assert.deepEqual(wireStderr,exactStderr,'The complete short stderr test summary must take priority');
 for(const key of ['encoding','byte_count','retained_bytes'])assert.equal(wireStdout[key],exactStdout[key]);
 assert(exactStdout.data.startsWith(wireStdout.data)&&exactStdout.data.endsWith(wireStdout.tail_data));
 assert.equal(wireStdout.original_data_bytes,Buffer.byteLength(exactStdout.data));
 assert.equal(wireStdout.omitted_data_bytes,wireStdout.original_data_bytes-Buffer.byteLength(wireStdout.data)-Buffer.byteLength(wireStdout.tail_data));
 assert(!Object.hasOwn(wireStdout,'original_data_sha256'));
 assert(Buffer.byteLength(JSON.stringify(compactProcessResult))<Buffer.byteLength(JSON.stringify(exactProcessResult)),
  'The excerpt must reduce the escaped model wire content');
 const compactDispatches=[...compactEdit.events,...compactCheck.events].filter(event=>event.kind==='worker.model.dispatching');
 assert.deepEqual(compactDispatches.map(event=>event.data.request_binding),compactWireDigests);
 const compactExcerpts=compactCheck.events.filter(event=>event.kind==='agent.read_history_excerpted');
 assert.deepEqual(compactExcerpts.map(event=>compactDispatches.findLastIndex(dispatch=>dispatch.seq<event.seq)),[3,4]);
 assert.deepEqual(compactExcerpts.map(event=>event.data.projection_binding),compactWireDigests.slice(3));
 const compactHistory=await managedClient.history(compactSession.id);
 assert.deepEqual(compactHistory.slice(0,historyBeforeCheck.length),historyBeforeCheck);
 assert.deepEqual(compactHistory.slice(historyBeforeCheck.length).map(message=>message.role),['user','assistant','tool','assistant']);
 assert.equal(compactHistory.at(-2).data.content,exactProcessResult,'The journal keeps the complete process outcome');
 assert.equal(compactHistory.at(-1).data.content,compactCheckFinal);
 assert.deepEqual(await managedClient.operations(compactEdit.run,compactSession.id),[compactEdit.operation]);
 assert.equal(await readFile(compactSourcePath,'utf8'),compactAfter);
 assert.equal(await readFile(compactTestPath,'utf8'),unittestFiles['arithmetic_test.py']);
 console.log('Compact native REST verified one approved line edit, two original xlang3 tests, a bounded wire log and exact saved history.');

  const powerShellSession=await managedClient.createSession('PowerShell argument recovery');
  beforePowerShellRetry=async()=>{
   const runs=await managedClient.runs(powerShellSession.id);
   assert.equal(runs.length,1);
   assert.deepEqual(await managedClient.operations(runs[0].id,powerShellSession.id),[]);
   assert.deepEqual((await managedClient.sessionPermissions(powerShellSession.id)).requests,[]);
  };
  const powerShellTurn=await completeApprovedTurn(powerShellSession,powerShellPrompt,'run_process',plan=>{
   assert.equal(powerShellRequests,2,'Only the corrected call can propose a process');
   assert.equal(plan.profile_id,powerShellProfile);
   assert.equal(plan.workdir,unittestWorkdir);
   assert.deepEqual(plan.arguments,[...powerShellPrefix,powerShellScript]);
  });
  assert.equal(powerShellRequests,3);
  const powerShellOutcome=JSON.parse(correctedPowerShellResult);
  assert.equal(powerShellOutcome.operation_id,powerShellTurn.operation.id);
  assert.equal(powerShellTurn.operation.result_json,correctedPowerShellResult);
  const powerShellReturns=powerShellTurn.events.filter(event=>event.kind==='worker.process.returned');
  assert.deepEqual(powerShellReturns.map(({data})=>[data.call_id,data.success]),
   [[powerShellCalls[0][0],false],[powerShellCalls[1][0],true]]);
  const powerShellEffects=powerShellTurn.events.filter(event=>event.kind==='worker.process.effect_claimed');
  assert.deepEqual(powerShellEffects.map(({data})=>[data.call_id,data.operation_id]),
   [[powerShellCalls[1][0],powerShellTurn.operation.id]]);
  const powerShellHistory=await managedClient.history(powerShellSession.id);
  assert.deepEqual(powerShellHistory.map(message=>message.role),['user','assistant','tool','assistant','tool','assistant']);
  assert.equal(powerShellHistory[0].data.content,powerShellPrompt);
  for(const [index,[id,args]] of powerShellCalls.entries()){
   assert.deepEqual(powerShellHistory[1+index*2].data.tool_calls.map(item=>[item.id,item.name,item.arguments]),
    [[id,'run_process',JSON.stringify(args)]]);
   assert.equal(powerShellHistory[2+index*2].data.tool_call_id,id);
  }
  assert.equal(powerShellHistory[2].data.content,rejectedPowerShellResult);
  assert.equal(powerShellHistory[4].data.content,correctedPowerShellResult);
  assert.equal(powerShellHistory[5].data.content,powerShellFinal);
  console.log('Process-code REST rejected the duplicate PowerShell switch before approval and preserved the result of one approved correction.');

  await writeFile(join(workspace,sourceHintSibling),sourceHintBytes);
  await writeFile(join(workspace,sourceHintCopy),sourceHintBytes);
  for(const [prompt,scenario] of sourceHintCases){
   await writeFile(join(workspace,sourceHintTarget),sourceHintBefore);
   const session=await managedClient.createSession('Cross-file edit source '+scenario.mode);
   const turn=await completeApprovedTurn(session,prompt,'replace_file',async plan=>{
    assert.equal(scenario.attempts,3);
    assert.equal(plan.path,sourceHintTarget);
    assert.equal(plan.before_content,sourceHintBefore);
    assert.equal(plan.after_content,sourceHintAfter);
   });
   assert.equal(scenario.attempts,4);
   const history=await managedClient.history(session.id);
   const rejected=history.find(row=>row.role==='tool'&&row.data.tool_call_id==='source-wrong');
   assert.deepEqual(JSON.parse(rejected.data.content),mismatch);
   assert.deepEqual(turn.events.filter(e=>e.kind==='worker.file.effect_claimed').map(e=>e.data.call_id),['source-correct']);
   assert.equal(await readFile(join(workspace,sourceHintTarget),'utf8'),sourceHintAfter);
   assert.equal(await readFile(join(workspace,sourceHintSibling),'utf8'),sourceHintBytes);
   assert.equal(await readFile(join(workspace,sourceHintCopy),'utf8'),sourceHintBytes);
   if(scenario.mode==='complete'){
    const finalText=sourceHintAfter.replace('requestedValue = 7','requestedValue = 8');
    const followup=await completeApprovedTurn(session,sourceFollowupPrompt,'replace_file',async plan=>{
     assert.equal(plan.path,sourceHintTarget);
     assert.equal(plan.before_content,sourceHintAfter);
     assert.equal(plan.after_content,finalText);
    });
    assert.deepEqual(followup.events.filter(e=>e.kind==='worker.file.effect_claimed').map(e=>e.data.call_id),['followup-correct']);
    const saved=await managedClient.history(session.id);
    assert.deepEqual(saved.slice(0,history.length),history);
    assert.deepEqual(saved.filter(row=>row.role==='user').map(row=>row.data.content),[prompt,sourceFollowupPrompt]);
    assert.equal(await readFile(join(workspace,sourceHintTarget),'utf8'),finalText);
   }
  }
  console.log('Cross-file edit feedback identified the delivered sibling, suppressed ambiguous and paginated sources, and preserved native mismatches and one approved target edit per scenario.');

  await writeFile(missingEditFile,beforeHeader);
  const missingEditSession=await managedClient.createSession('Explicit path after an omitted edit target');
  beforeMissingEditCorrection=async()=>{
   const runs=await managedClient.runs(missingEditSession.id);
   assert.equal(runs.length,1);
   assert.deepEqual(await managedClient.operations(runs[0].id,missingEditSession.id),[]);
   assert.deepEqual((await managedClient.sessionPermissions(missingEditSession.id)).requests,[]);
   assert.equal(await readFile(missingEditFile,'utf8'),beforeHeader);
  };
  const missingEditTurn=await completeApprovedTurn(missingEditSession,missingEditPrompt,'replace_file',async plan=>{
   assert.equal(missingEditRequests,3,'Only the explicit edit destination can reach approval');
   assert.equal(plan.path,missingEditPath);
   assert.equal(plan.before_content,beforeHeader);
   assert.equal(plan.after_content,afterHeader);
   assert.equal(plan.replaced_occurrences,1);
   assert.equal(await readFile(missingEditFile,'utf8'),beforeHeader);
  });
  assert.equal(missingEditRequests,4);
  assert.equal(await readFile(missingEditFile,'utf8'),afterHeader);
  assert.equal(JSON.parse(correctedMissingEditResult).operation_id,missingEditTurn.operation.id);
  assert.deepEqual(missingEditTurn.events.filter(event=>event.kind==='worker.file.effect_claimed').map(({data})=>
   [data.call_id,data.operation_id]),[[missingEditCalls[2][0],missingEditTurn.operation.id]]);
  const missingEditHistory=await managedClient.history(missingEditSession.id);
  assert.deepEqual(missingEditHistory.map(message=>message.role),['user','assistant','tool','assistant','tool','assistant','tool','assistant']);
  assert.equal(missingEditHistory[0].data.content,missingEditPrompt);
  assert.equal(missingEditHistory.at(-1).data.content,missingEditFinal);
  const originalEditResults=[missingEditRaw,missingEditRaw,correctedMissingEditResult];
  for(const [index,[id,args]] of missingEditCalls.entries()){
   assert.deepEqual(missingEditHistory[1+index*2].data.tool_calls.map(item=>[item.id,item.name,item.arguments]),
    [[id,'edit_file',JSON.stringify(args)]]);
   assert.equal(missingEditHistory[2+index*2].data.tool_call_id,id);
   assert.equal(missingEditHistory[2+index*2].data.content,originalEditResults[index]);
  }
  assert.deepEqual(missingEditTurn.events.filter(event=>event.kind==='worker.file.returned').map(({data})=>
   [data.call_id,data.success,data.output_binding]),missingEditCalls.map(([id],index)=>
   [id,index===2,createHash('sha256').update(originalEditResults[index]).digest('hex')]));
  console.log('Process-code REST guided an explicit edit path, preserved the raw malformed call and result, and applied one approved edit.');

  const windowRoot=join(workspace,windowDirectory);
  await mkdir(windowRoot);
  await writeFile(join(workspace,windowContextPath),windowContext);
  await writeFile(join(workspace,windowTargetPath),beforeHeader);
  await Promise.all(windowOtherFiles.map(path=>writeFile(join(windowRoot,path),'Inspection fixture.\n')));
  const verifyWindowHistory=async (session,prompt,events)=>{
   const {calls,wire,raw}=windowCases.get(prompt);
   assert.equal(wire.length,calls.length+1);
   assert.deepEqual(events.filter(event=>event.kind==='worker.model.dispatching').map(event=>event.data.request_binding),wire);
   assert.deepEqual(events.filter(event=>event.kind==='worker.read.dispatching').map(event=>event.data.call_id),
    windowInspectionCalls.map(([id])=>id));
   assert.deepEqual(events.filter(event=>event.kind==='worker.read.returned').map(({data})=>
    [data.call_id,data.success,data.output_binding]),windowInspectionCalls.map(([id],index)=>
    [id,true,createHash('sha256').update(raw[index]).digest('hex')]));
   const history=await managedClient.history(session.id);
   assert.deepEqual(history.map(message=>message.role),['user',...calls.flatMap(()=>['assistant','tool']),'assistant']);
   assert.equal(history[0].data.content,prompt);
   assert.equal(history.at(-1).data.content,windowFinal);
   for(const [index,[id,name,args]] of calls.entries()){
    assert.deepEqual(history[1+index*2].data.tool_calls.map(item=>[item.id,item.name,item.arguments]),[[id,name,JSON.stringify(args)]]);
    assert.equal(history[2+index*2].data.tool_call_id,id);
    assert.equal(history[2+index*2].data.content,raw[index]);
   }
  };
  const windowOrdinary=await managedClient.createSession('Ordinary active-turn inspection results');
  const windowOrdinaryEvents=await completeReadOnlyRun(managedClient,windowOrdinary,windowOrdinaryPrompt);
  await verifyWindowHistory(windowOrdinary,windowOrdinaryPrompt,windowOrdinaryEvents);
  assert(!windowOrdinaryEvents.some(event=>event.kind==='agent.read_history_excerpted'));

  const windowSmall=await managedClient.createSession('Small-window active-turn inspection results');
  const windowEdited=await completeApprovedTurn(windowSmall,windowSmallPrompt,'replace_file',async plan=>{
   assert.equal(windowCases.get(windowSmallPrompt).wire.length,4);
   assert.equal(plan.path,windowTargetPath);
   assert.equal(plan.before_content,beforeHeader);
   assert.equal(plan.after_content,afterHeader);
   assert.equal(await readFile(join(workspace,windowTargetPath),'utf8'),beforeHeader);
  },smallWindowModel);
  await verifyWindowHistory(windowSmall,windowSmallPrompt,windowEdited.events);
  const smallWindowWire=windowCases.get(windowSmallPrompt).wire;
  assert(windowEdited.events.some(event=>event.kind==='agent.read_history_excerpted'&&event.data.projection_binding===smallWindowWire[3]));
  assert.deepEqual(windowEdited.events.filter(event=>event.kind==='worker.file.effect_claimed').map(({data})=>
   [data.call_id,data.operation_id]),[[windowEditCall[0],windowEdited.operation.id]]);
  assert.equal(await readFile(join(workspace,windowTargetPath),'utf8'),afterHeader);
  assert.equal(await readFile(join(workspace,windowContextPath),'utf8'),windowContext);
  console.log('Small-window Chat REST shortened older active inspections, kept the latest complete read editable, and preserved exact durable native history.');

  await writeFile(join(workspace,firstPagePath),firstPageSource);
  const pageOrdinarySession=await managedClient.createSession('Ordinary native first read');
  const pageOrdinaryEvents=await completeReadOnlyRun(managedClient,pageOrdinarySession,firstPageOrdinaryPrompt);
  const ordinaryFirstPage=firstPageCases.get(firstPageOrdinaryPrompt);
  assert.equal(ordinaryFirstPage.wire.length,2);
  assert(!pageOrdinaryEvents.some(event=>event.kind==='agent.read_history_excerpted'));
  const ordinaryPageHistory=await managedClient.history(pageOrdinarySession.id);
  assert.equal(ordinaryPageHistory[2].data.content,ordinaryFirstPage.original);

  const pageSmallSession=await managedClient.createSession('Small-window native first page and explicit continuation');
  const pageEvents=await completeReadOnlyRun(managedClient,pageSmallSession,firstPageSmallPrompt,smallWindowModel);
  const paged=firstPageCases.get(firstPageSmallPrompt);
  assert.equal(paged.wire.length,4);
  assert.deepEqual(pageEvents.filter(event=>event.kind==='worker.model.dispatching').map(event=>event.data.request_binding),paged.wire);
  assert(pageEvents.some(event=>event.kind==='agent.read_history_excerpted'&&event.data.projection_binding===paged.wire[1]));
  assert.deepEqual(pageEvents.filter(event=>event.kind==='worker.read.dispatching').map(event=>event.data.call_id),
   ['page-read-start','page-read-next']);
  const digest=text=>createHash('sha256').update(text).digest('hex');
  assert.deepEqual(pageEvents.filter(event=>event.kind==='worker.read.returned').map(({data})=>
   [data.call_id,data.success,data.output_binding]),[
   ['page-read-start',true,digest(ordinaryFirstPage.original)],['page-read-next',true,digest(paged.next)]
  ]);
  assert.deepEqual(pageEvents.filter(event=>event.kind==='worker.file.returned').map(({data})=>
   [data.call_id,data.success,data.output_binding]),[['page-edit-unseen',false,digest(paged.rejected)]]);
  assert(!pageEvents.some(event=>event.kind.endsWith('.effect_claimed')));
  const pagedHistory=await managedClient.history(pageSmallSession.id);
  assert.deepEqual(pagedHistory.map(message=>message.role),['user','assistant','tool','assistant','tool','assistant','tool','assistant']);
  const pageOriginals=[ordinaryFirstPage.original,paged.rejected,paged.next];
  for(const [index,[id,name,args]] of paged.calls.entries()){
   assert.deepEqual(pagedHistory[1+2*index].data.tool_calls.map(item=>[item.id,item.name,item.arguments]),[[id,name,JSON.stringify(args)]]);
   assert.equal(pagedHistory[2+2*index].data.tool_call_id,id);
   assert.equal(pagedHistory[2+2*index].data.content,pageOriginals[index]);
  }
  assert.equal(pagedHistory.at(-1).data.content,firstPageFinal);
  assert.equal(await readFile(join(workspace,firstPagePath),'utf8'),firstPageSource);
  console.log('Small-window Chat REST delivered a bounded UTF-8 first page and exact next lines with unchanged source and saved receipts.');

  const outlineSources=new Map(Array.from(testOutlineCases.values(),({path,source})=>[path,source]));
  for(const [path,source] of outlineSources)await writeFile(join(workspace,path),source);
  for(const [prompt,scenario] of testOutlineCases){
   const session=await managedClient.createSession(prompt);
   const observed=await managedClient.sessionAgent(session.id,catalogue);
   const selected=await managedClient.replaceSessionAgent(session.id,compactAgent,observed,catalogue);
   assert.equal(selected.selected.id,compactAgentId);
   const events=await completeReadOnlyRun(managedClient,session,prompt,scenario.model);
   const select=kind=>events.filter(event=>event.kind===kind);
   assert.equal(scenario.wire.length,scenario.outline?3:2);
   const dispatches=select('worker.model.dispatching');
   assert.deepEqual(dispatches.map(({data})=>data.request_binding),scenario.wire);
   assert.deepEqual(select('agent.repository_scope').map(({data})=>
    [data.attempt_id,data.test_outline,data.earlier_test_outlines_retained]),
    dispatches.map(({data},index)=>[data.attempt_id,
     scenario.outline&&index===1?true:undefined,scenario.outline&&index===2?1:undefined]));
   const projections=select('agent.read_history_excerpted').map(({data})=>data.projection_binding);
   if(scenario.outline)assert(projections.includes(scenario.wire[1]));
   else assert.deepEqual(projections,[]);
   assert(!events.some(({kind})=>kind.startsWith('operation.')||kind.endsWith('.effect_claimed')));
   const history=await managedClient.history(session.id);
   assert.deepEqual(history.map(({role})=>role),['user',...scenario.calls.flatMap(()=>['assistant','tool']),'assistant']);
   assert.equal(history[0].data.content,prompt);
   assert.deepEqual(history.flatMap(({data})=>data.tool_calls??[]).map(({id,name,arguments:args})=>[id,name,args]),
    scenario.calls.map(([id,name,args])=>[id,name,JSON.stringify(args)]));
   const raw=scenario.outline?testOutlineCases.get(scenario.ordinaryPrompt).raw:scenario.raw;
   const expectedResults=[raw,...(scenario.outline?[scenario.focusedRaw]:[])];
   assert.deepEqual(history.filter(({role})=>role==='tool').map(({data})=>[data.tool_call_id,data.content]),
    scenario.calls.map(([id],index)=>[id,expectedResults[index]]));
   assert.deepEqual(select('worker.read.returned').map(({data})=>[data.call_id,data.success,data.output_binding]),
    scenario.calls.map(([id],index)=>[id,true,digest(expectedResults[index])]));
   assert.equal(history.at(-1).data.content,testOutlineFinal);
   assert.equal(await readFile(join(workspace,scenario.path),'utf8'),scenario.source);
  }
  console.log('Small-window Chat REST located final Python, C++, and TypeScript cases in one overview each, read exact ranges, and preserved the full sources.');

  await writeFile(join(workspace,oversizedPagePath),oversizedPageSource);
  const oversizedPageSession=await managedClient.createSession('Small-window oversized native first line');
  const oversizedPageEvents=await completeReadOnlyRun(managedClient,oversizedPageSession,oversizedPagePrompt,smallWindowModel);
  const oversizedWire=firstPageCases.get(oversizedPagePrompt).wire;
  assert.equal(oversizedWire.length,2);
  assert(oversizedPageEvents.some(event=>event.kind==='agent.read_history_excerpted'&&event.data.projection_binding===oversizedWire[1]));
  const oversizedHistory=await managedClient.history(oversizedPageSession.id);
  assert.deepEqual(oversizedHistory.map(message=>message.role),['user','assistant','tool','assistant']);
  const {content:oversizedRaw,tool_call_id:oversizedId}=oversizedHistory[2].data;
  assert.equal(oversizedId,oversizedPageCall[0]);
  const fullOversizedRead=JSON.parse(oversizedRaw);
  assert.equal(fullOversizedRead.path,oversizedPagePath);
  assert.equal(fullOversizedRead.content,oversizedPageSource);
  assert(!Object.hasOwn(fullOversizedRead,'model_read_page')&&!Object.hasOwn(fullOversizedRead,'truncated_lines'));
  assert.deepEqual(oversizedPageEvents.filter(event=>event.kind==='worker.read.returned').map(({data})=>
   [data.call_id,data.success,data.output_binding]),[[oversizedId,true,digest(oversizedRaw)]]);
  assert.equal(await readFile(join(workspace,oversizedPagePath),'utf8'),oversizedPageSource);
  console.log('Small-window Chat REST marked an oversized first line and exposed the next line cursor with the complete original saved.');

  await Promise.all(parallelSources.map(({path,lines})=>writeFile(join(workspace,path),lines.join(''))));
  const parallelSession=await managedClient.createSession('Small-window parallel native reads');
  const parallelTurn=await completeApprovedTurn(parallelSession,parallelPrompt,'replace_file',async plan=>{
   assert.equal(parallelWire.length,2);
   assert.equal(plan.path,parallelSources[0].path);
   assert.equal(plan.before_content,parallelSources[0].lines.join(''));
   assert.equal(plan.after_content,parallelEdit[2].new_text);
   assert.equal(await readFile(join(workspace,parallelSources[0].path),'utf8'),plan.before_content);
  },smallWindowModel);
  assert.equal(parallelWire.length,3);
  assert.deepEqual(parallelTurn.events.filter(event=>event.kind==='worker.model.dispatching').map(event=>event.data.request_binding),parallelWire);
  assert(parallelTurn.events.some(event=>event.kind==='agent.read_history_excerpted'&&event.data.projection_binding===parallelWire[1]));
  assert.deepEqual(parallelTurn.events.filter(event=>event.kind==='worker.read.dispatching').map(event=>event.data.call_id),
   parallelSources.map(source=>source.id));
  assert.deepEqual(parallelTurn.events.filter(event=>event.kind==='worker.file.effect_claimed').map(({data})=>
   [data.call_id,data.operation_id]),[[parallelEdit[0],parallelTurn.operation.id]]);
  const parallelHistory=await managedClient.history(parallelSession.id);
  assert.deepEqual(parallelHistory.map(message=>message.role),['user','assistant','tool','tool','tool','assistant','tool','assistant']);
  assert.deepEqual(parallelHistory[1].data.tool_calls.map(item=>[item.id,item.name,item.arguments]),
   parallelSources.map(({id,path})=>[id,'read_file',JSON.stringify({path})]));
  const originalParallelReads=parallelHistory.slice(2,5).map(({data},index)=>{
   const source=parallelSources[index],raw=JSON.parse(data.content);
   assert.equal(data.tool_call_id,source.id);
   assert.equal(raw.path,source.path);
   assert.equal(raw.content,source.lines.join(''));
   assert(!Object.hasOwn(raw,'model_read_page'));
   return data.content;
  });
  assert.equal(originalParallelReads[0],parallelStarterResult);
  assert.deepEqual(parallelTurn.events.filter(event=>event.kind==='worker.read.returned').map(({data})=>
   [data.call_id,data.success,data.output_binding]),parallelSources.map(({id},index)=>
   [id,true,digest(originalParallelReads[index])]));
  assert.equal(parallelHistory[6].data.content,parallelEditResult);
  assert.equal(parallelHistory.at(-1).data.content,parallelFinal);
  assert.equal(await readFile(join(workspace,parallelSources[0].path),'utf8'),parallelEdit[2].new_text);
  for(const {path,lines} of parallelSources.slice(1))assert.equal(await readFile(join(workspace,path),'utf8'),lines.join(''));
  console.log('Small-window Chat REST delivered both parallel pages, kept the exact starter editable, and preserved every native read.');

  for(const [,args,source] of parallelOutlineRetryReads)await writeFile(join(workspace,args.path),source);
  const parallelOutlineSession=await managedClient.createSession('Parallel test outline after a typed context rejection');
  const observedParallelOutlineAgent=await managedClient.sessionAgent(parallelOutlineSession.id,catalogue);
  const selectedParallelOutlineAgent=await managedClient.replaceSessionAgent(parallelOutlineSession.id,compactAgent,
   observedParallelOutlineAgent,catalogue);
  assert.equal(selectedParallelOutlineAgent.selected.id,compactAgentId);
  const expectedParallelEdit=parallelOutlineRetryReads[1][2].replace('    return []\n',parallelOutlineRetryEdits[1][2].new_text);
  const parallelOutlineTurn=await completeApprovedTurn(parallelOutlineSession,parallelOutlineRetryPrompt,'replace_file',async plan=>{
   assert.equal(parallelOutlineRetry.wire.length,3);
   assert.equal(plan.path,parallelOutlineRetryStarter);
   assert.equal(plan.before_content,parallelOutlineRetryReads[1][2]);
   assert.equal(plan.after_content,expectedParallelEdit);
   assert.equal(await readFile(join(workspace,parallelOutlineRetryStarter),'utf8'),plan.before_content);
  });
  const parallelOutlineEvents=kind=>parallelOutlineTurn.events.filter(event=>event.kind===kind);
  assert.equal(parallelOutlineRetry.wire.length,4);
  const parallelOutlineDispatches=parallelOutlineEvents('worker.model.dispatching');
  assert.deepEqual(parallelOutlineDispatches.map(({data})=>data.request_binding),parallelOutlineRetry.wire);
  assert.deepEqual(parallelOutlineEvents('worker.model.provider_error').map(({data})=>
   [data.attempt_id,data.code,data.input_tokens,data.max_input_tokens]),
   [[parallelOutlineDispatches[1].data.attempt_id,'context_length_exceeded',4421,3072]]);
  assert.equal(parallelOutlineEvents('worker.model.rejected').length,1);
  assert(parallelOutlineEvents('agent.repository_scope').some(({data})=>
   data.attempt_id===parallelOutlineDispatches[2].data.attempt_id&&data.test_outline===true));
  assert.deepEqual(parallelOutlineEvents('worker.read.returned').map(({data})=>
   [data.call_id,data.success,data.output_binding]),parallelOutlineRetryReads.map(([id],index)=>
   [id,true,digest(parallelOutlineRetry.originalReads[index])]));
  assert.deepEqual(parallelOutlineEvents('worker.file.effect_claimed').map(({data})=>
   [data.call_id,data.operation_id]),[[parallelOutlineRetryEdits[1][0],parallelOutlineTurn.operation.id]]);
  const parallelOutlineHistory=await managedClient.history(parallelOutlineSession.id);
  assert.deepEqual(parallelOutlineHistory.map(({role})=>role),
   ['user','assistant','tool','tool','tool','assistant','tool','tool','assistant']);
  assert.equal(parallelOutlineHistory[0].data.content,parallelOutlineRetryPrompt);
  assert.deepEqual(parallelOutlineHistory.filter(({role})=>role==='tool').map(({data})=>
   [data.tool_call_id,data.content]),[
   ...parallelOutlineRetryReads.map(([id],index)=>[id,parallelOutlineRetry.originalReads[index]]),
   ...parallelOutlineRetryEdits.map(([id],index)=>[id,parallelOutlineRetry.editResults[index]])
  ]);
  assert.equal(parallelOutlineHistory.at(-1).data.content,parallelOutlineRetryFinal);
  for(const [,args,source] of parallelOutlineRetryReads)assert.equal(await readFile(join(workspace,args.path),'utf8'),
   args.path===parallelOutlineRetryStarter?expectedParallelEdit:source);
  console.log('Typed Chat recovery outlined the exact parallel Python test and approved only the complete starter edit.');

  const rereadSession=await managedClient.createSession('Explicit parallel reread after a context rejection');
  const previousAgent=await managedClient.sessionAgent(rereadSession.id,catalogue);
  await managedClient.replaceSessionAgent(rereadSession.id,compactAgent,previousAgent,catalogue);
  await writeFile(join(workspace,parallelOutlineRetryStarter),parallelOutlineRetryReads[1][2]);
  const rereadTurn=await completeApprovedTurn(rereadSession,rereadPrompt,'replace_file',async plan=>{
   assert.equal(parallelReread.wire.length,4);
   assert.equal(plan.path,parallelOutlineRetryStarter);
   assert.equal(plan.before_content,parallelOutlineRetryReads[1][2]);
   assert.equal(plan.after_content,expectedParallelEdit);
  });
  assert.deepEqual(rereadTurn.events.filter(event=>event.kind==='worker.model.dispatching')
   .map(event=>event.data.request_binding),parallelReread.wire);
  assert.equal(parallelReread.wire.length,5);
  const rereadHistory=await managedClient.history(rereadSession.id);
  const stored=rereadHistory.filter(row=>row.role==='tool').map(row=>row.data);
  assert.deepEqual(stored.map(row=>row.tool_call_id),[
   ...parallelOutlineRetryReads.map(([id])=>id),...rereadCalls.map(([id])=>id),parallelOutlineRetryEdits[1][0]]);
  assert.deepEqual(stored.slice(0,3).map(row=>row.content),parallelReread.originalReads);
  for(const [index,source] of [parallelOutlineRetryReads[2][2],followupLimitInstructionSource].entries()){
   const receipt=JSON.parse(stored[index+3].content);
   assert.equal(receipt.content,source);
   assert.equal(receipt.offset,1);
   assert.equal(receipt.has_more,false);
  }
  assert.equal(rereadHistory.at(-1).data.content,parallelOutlineRetryFinal);
  assert.equal(await readFile(join(workspace,parallelOutlineRetryStarter),'utf8'),expectedParallelEdit);
  console.log('Parallel rereads retained the admitted test outline and exact starter, omitted the superseded instructions page, and preserved all five original read receipts.');

  const changedSession=await managedClient.createSession('Externally changed sources across parallel reads');
  await managedClient.replaceSessionAgent(changedSession.id,compactAgent,
   await managedClient.sessionAgent(changedSession.id,catalogue),catalogue);
  await writeFile(join(workspace,parallelOutlineRetryStarter),parallelOutlineRetryReads[1][2]);
  const changedRun=await managedClient.run(changedSession.id,changedRereadPrompt,'coding-server-fixture');
  let changedState;
  for(const deadline=Date.now()+15000;Date.now()<deadline;){
   if(failure)throw failure;
   changedState=(await managedClient.status(changedRun.id)).state;
   if(!['queued','running'].includes(changedState))break;
   await delay(20);
  }
  if(failure)throw failure;
  assert.equal(changedState,'completed');
  assert.equal(changedReread.wire.length,4);
  assert.deepEqual(await managedClient.operations(changedRun.id,changedSession.id),[]);
  const changedRows=(await managedClient.history(changedSession.id)).filter(row=>row.role==='tool');
  assert.deepEqual(changedRows.slice(0,3).map(row=>row.data.content),changedReread.originalReads);
  assert.equal(JSON.parse(changedRows[3].data.content).content,shortenedTest);
  assert.equal(JSON.parse(changedRows[4].data.content).has_more,true);
  console.log('A shortened test source and partial instructions reread retained the older call and did not reuse the stale outline.');


  for(const [prompt,contract] of terminalCases){
   const args=contract.bounded?terminalLongArgs:terminalArgs;
   const expectedStdout=contract.bounded?terminalLongStdout:terminalStdout;
   const expectedStderr=contract.bounded?terminalLongStderr:terminalStderr;
   const session=await managedClient.createSession(prompt);
   if(contract.bounded){
    const observed=await managedClient.sessionAgent(session.id,catalogue);
    const selected=await managedClient.replaceSessionAgent(session.id,compactAgent,observed,catalogue);
    assert.equal(selected.selected.id,compactAgentId);
   }
   const turn=await completeApprovedTurn(session,prompt,'run_process',plan=>{
    assert.equal(contract.wire.length,1);
    assert.equal(plan.profile_id,powerShellProfile);
    assert.equal(plan.workdir,unittestWorkdir);
    assert.deepEqual(plan.arguments,[...powerShellPrefix,...args.arguments]);
    assert.equal(plan.background,false);
    assert.equal(plan.persistent,false);
   },contract.model);
   assert.equal(contract.wire.length,2);
   assert.deepEqual(turn.events.filter(event=>event.kind==='worker.model.dispatching').map(event=>event.data.request_binding),contract.wire);
   assert.deepEqual(turn.events.filter(event=>event.kind==='worker.process.effect_claimed').map(({data})=>
    [data.call_id,data.operation_id]),[[terminalCallId,turn.operation.id]]);
   const raw=turn.operation.result_json,outcome=JSON.parse(raw);
   assert.deepEqual(turn.events.filter(event=>event.kind==='worker.process.returned').map(({data})=>
    [data.call_id,data.success,data.output_binding]),[[terminalCallId,true,digest(raw)]]);
   assert.equal(outcome.operation_id,turn.operation.id);
   assert.equal(outcome.job_id,outcome.operation_id);
   assert.equal(outcome.profile_id,powerShellProfile);
   assert.equal(outcome.exit_code,0);
   assert.equal(outcome.termination,'exited');
   assert.equal(outcome.truncated,false);
   assert.equal(outcome.process_tree_retired,true);
   assert.equal(outcome.independently_verified,false);
   assert(Number.isSafeInteger(outcome.pid)&&outcome.pid>0);
   assert(Number.isSafeInteger(outcome.elapsed_ms)&&outcome.elapsed_ms>=0);
   assert.deepEqual(outcome.output_artifact,{operation_id:outcome.operation_id,state:'complete',
    stdout_bytes:Buffer.byteLength(expectedStdout),stderr_bytes:Buffer.byteLength(expectedStderr)});
   for(const [channel,data] of [['stdout',expectedStdout],['stderr',expectedStderr]]){
    const size=Buffer.byteLength(data);
    assert.deepEqual(outcome[channel],{encoding:'utf-8',data,byte_count:size,retained_bytes:size});
    const artifact=await managedClient.processOutput(outcome.operation_id,channel);
    assert.equal(artifact.complete,true);
    assert.equal(Buffer.from(artifact.data,'hex').toString('utf8'),data);
   }
   const history=await managedClient.history(session.id);
   assert.deepEqual(history.map(message=>message.role),['user','assistant','tool','assistant']);
   assert.deepEqual(history[1].data.tool_calls.map(item=>[item.id,item.name,item.arguments]),
    [[terminalCallId,'run_process',JSON.stringify(args)]]);
   assert.equal(history[2].data.tool_call_id,terminalCallId);
   assert.equal(history[2].data.content,raw);
   assert.equal(history[3].data.content,terminalFinal);
   const wireExcerpt=turn.events.filter(event=>event.kind==='agent.read_history_excerpted');
   if(contract.bounded){
    const verifyReceipt=(receipt,allowance)=>{
     const {job_id,pid,elapsed_ms,output_artifact,stdout,stderr,...retained}=outcome;
     assert.deepEqual(JSON.parse(receipt),{...retained,model_process_receipt:true,historical_process_excerpt:true,
      ...expectedTerminalExcerpts(outcome,allowance)});
     const escapedBytes=escapedToolResultBytes(receipt);
     assert(escapedBytes<=768&&escapedBytes<escapedToolResultBytes(raw));
    };
    assert.equal(history[0].data.content,prompt);
    assert(escapedStreamBytes(expectedStdout)>512);
    assert(escapedStreamBytes(expectedStderr)>128&&escapedStreamBytes(expectedStderr)<256);
    verifyReceipt(contract.wireResult,256);
    assert.deepEqual(wireExcerpt.map(event=>event.data.projection_binding),[contract.wire[1]]);
    const followup=await completeReadOnlyRun(managedClient,session,terminalLongFollowup,contract.model);
    assert.equal(contract.followupWire.length,1);
    assert.deepEqual(followup.filter(({kind})=>kind==='worker.model.dispatching').map(({data})=>data.request_binding),
     contract.followupWire);
    assert.deepEqual(followup.filter(({kind})=>kind==='agent.read_history_excerpted').map(({data})=>data.projection_binding),
     contract.followupWire);
    assert(!followup.some(({kind})=>kind.startsWith('tool.')||kind.startsWith('operation.')||kind.endsWith('.effect_claimed')));
    verifyReceipt(contract.followupResult,128);
    assert.deepEqual(await managedClient.operations(turn.run,session.id),[turn.operation]);
    const continuedHistory=await managedClient.history(session.id);
    assert.deepEqual(continuedHistory.slice(0,history.length),history);
    assert.deepEqual(continuedHistory.slice(history.length).map(({role,data})=>[role,data.content]),
     [['user',terminalLongFollowup],['assistant',terminalLongFollowupFinal]]);
   }else if(contract.model===smallWindowModel){
    const {job_id,pid,elapsed_ms,output_artifact,stdout,stderr,...retained}=outcome;
    assert.deepEqual(JSON.parse(contract.wireResult),{...retained,model_process_receipt:true,
     stdout:{byte_count:stdout.byte_count,data:stdout.data},stderr:{byte_count:stderr.byte_count,data:stderr.data}});
    const escapedStreamBytes=[stdout,stderr].reduce((total,{data})=>
     total+Buffer.byteLength(JSON.stringify(JSON.stringify(data).slice(1,-1)))-2,0);
    assert(escapedStreamBytes>256,'The complete streams must exceed the former compact per-process allowance');
    const escapedBytes=Buffer.byteLength(JSON.stringify(contract.wireResult))-2;
    assert(escapedBytes<=768&&escapedBytes<Buffer.byteLength(JSON.stringify(raw))-2);
    assert.deepEqual(wireExcerpt.map(event=>event.data.projection_binding),[contract.wire[1]]);
   }else{
    assert.equal(contract.wireResult,raw);
    assert.deepEqual(wireExcerpt,[]);
   }
  }
  assert.deepEqual((await readdir(unittestPath)).sort(),Object.keys(unittestFiles).sort());
  for(const [name,contents] of Object.entries(unittestFiles))assert.equal(await readFile(join(unittestPath,name),'utf8'),contents);
  console.log('Trusted small-window Chat REST preserved exact short output and bounded long output across turns while durable artifacts stayed complete.');

  for(const [prompt,scenario] of supersededSwitchCases){
   const session=await managedClient.createSession(prompt);
   scenario.beforeCorrection=async()=>{
    const runs=await managedClient.runs(session.id);
    assert.equal(runs.length,1);
    assert.deepEqual(await managedClient.operations(runs[0].id,session.id),[]);
    assert.deepEqual((await managedClient.sessionPermissions(session.id)).requests,[]);
   };
   const turn=await completeApprovedTurn(session,prompt,'run_process',plan=>{
    assert.equal(scenario.wire.length,2);
    assert.equal(plan.profile_id,powerShellProfile);
    assert.equal(plan.workdir,scenario.workdir);
    assert.deepEqual(plan.arguments,[...powerShellPrefix,powerShellScript]);
   },smallWindowModel);
   assert.equal(scenario.wire.length,3);
   assert.equal(scenario.operationId,turn.operation.id);
   assert.deepEqual(turn.events.filter(event=>event.kind==='worker.model.dispatching').map(event=>event.data.request_binding),scenario.wire);
   assert.deepEqual(turn.events.filter(event=>event.kind==='agent.read_history_excerpted').map(event=>event.data.projection_binding),[scenario.wire[2]]);
   assert.deepEqual(turn.events.filter(event=>event.kind==='worker.process.effect_claimed').map(({data})=>
    [data.call_id,data.operation_id]),[[powerShellCalls[1][0],turn.operation.id]]);
   const raw=turn.operation.result_json;
   assert.deepEqual(turn.events.filter(event=>event.kind==='worker.process.returned').map(({data})=>
    [data.call_id,data.success,data.output_binding]),[
    [powerShellCalls[0][0],false,digest(scenario.rejected)],[powerShellCalls[1][0],true,digest(raw)]
   ]);
   const expectedReadReturns=scenario.sibling?[[scenario.sibling[0],true,digest(scenario.siblingResult.content)]]:[];
   assert.deepEqual(turn.events.filter(event=>event.kind==='worker.read.returned').map(({data})=>
    [data.call_id,data.success,data.output_binding]),expectedReadReturns);
   const history=await managedClient.history(session.id);
   const initialCalls=[...(scenario.sibling?[scenario.sibling]:[]),[powerShellCalls[0][0],'run_process',powerShellCalls[0][1]]];
   const initialResults=[...(scenario.sibling?[scenario.siblingResult.content]:[]),scenario.rejected];
   const correctedCall=[powerShellCalls[1][0],'run_process',{...powerShellCalls[1][1],workdir:scenario.workdir}];
   assert.deepEqual(history.map(message=>message.role),
    ['user','assistant',...initialCalls.map(()=>'tool'),'assistant','tool','assistant']);
   assert.equal(history[0].data.content,prompt);
   assert.equal(history.at(-1).data.content,powerShellFinal);
   const savedCalls=message=>message.data.tool_calls.map(item=>[item.id,item.name,item.arguments]);
   const serializeCall=([id,name,args])=>[id,name,JSON.stringify(args)];
   assert.deepEqual(savedCalls(history[1]),initialCalls.map(serializeCall));
   assert.deepEqual(savedCalls(history.at(-3)),[serializeCall(correctedCall)]);
   assert.deepEqual(history.filter(({role})=>role==='tool').map(({data})=>[data.tool_call_id,data.content]),
    [...initialCalls.map(([id],index)=>[id,initialResults[index]]),[correctedCall[0],raw]]);
   if(scenario.sibling){
    scenario.correctedRaw=raw;
    const followupEvents=await completeReadOnlyRun(managedClient,session,supersededSwitchFollowup,smallWindowModel);
    assert.equal(scenario.followupWire.length,1);
    assert.deepEqual(followupEvents.filter(({kind})=>kind==='worker.model.dispatching').map(({data})=>
     data.request_binding),scenario.followupWire);
    assert.deepEqual(followupEvents.filter(({kind})=>kind==='agent.read_history_excerpted').map(({data})=>
     data.projection_binding),scenario.followupWire);
    assert(!followupEvents.some(({kind})=>kind.startsWith('tool.')||kind.startsWith('operation.')||kind.endsWith('.effect_claimed')));
    assert.deepEqual(await managedClient.operations(turn.run,session.id),[turn.operation]);
    const continuedHistory=await managedClient.history(session.id);
    assert.deepEqual(continuedHistory.slice(0,history.length),history);
    assert.deepEqual(continuedHistory.slice(history.length).map(({role,data})=>[role,data.content]),
     [['user',supersededSwitchFollowup],['assistant',supersededSwitchFollowupFinal]]);
   }
  }
  console.log('Small-window Chat REST omitted exactly superseded rejections in the first turn and follow-up while preserving native read, saved history, and approval receipts.');

  for(const [prompt,scenario] of consumedPageCases){
   const session=await managedClient.createSession(prompt);
   const events=await completeReadOnlyRun(managedClient,session,prompt,smallWindowModel);
   assert.equal(scenario.wire.length,3);
   assert.deepEqual(events.filter(event=>event.kind==='worker.model.dispatching').map(event=>event.data.request_binding),scenario.wire);
   assert(events.some(event=>event.kind==='agent.read_history_excerpted'&&event.data.projection_binding===scenario.wire[2]));
   const scopes=events.filter(event=>event.kind==='agent.repository_scope');
   assert.deepEqual(scopes.map(({data})=>[data.earlier_read_pages_bounded,data.empty_read_references]),
    [[undefined,undefined],[undefined,undefined],scenario.matched?[undefined,undefined]:[1,1]]);
   assert(scopes.every(({data})=>!Object.hasOwn(data,'paging_progress_advisory')));
   const batches=[scenario.starts,scenario.continuations];
   const readIds=batches.flat().map(({id})=>id);
   assert.deepEqual(events.filter(event=>event.kind==='worker.read.dispatching').map(event=>event.data.call_id),readIds);
   assert(!events.some(event=>event.kind.endsWith('.effect_claimed')));
   const history=await managedClient.history(session.id);
   assert.deepEqual(history.map(message=>message.role),['user',...batches.flatMap(batch=>['assistant',...batch.map(()=>'tool')]),'assistant']);
   assert.equal(history[0].data.content,prompt);
   assert.equal(history.at(-1).data.content,consumedPageFinal);
   for(const [index,assistant] of history.filter(message=>message.data.tool_calls?.length).entries()){
    assert.deepEqual(assistant.data.tool_calls.map(item=>[item.id,item.name,item.arguments]),
     batches[index].map(({id,args})=>[id,'read_file',JSON.stringify(args)]));
   }
   const originals=history.filter(message=>message.role==='tool').map(message=>message.data);
   assert.deepEqual(originals.map(({tool_call_id})=>tool_call_id),readIds);
   for(const [index,{path,lines}] of scenario.sources.entries()){
    const raw=JSON.parse(originals[index].content);
    assert.equal(raw.path,path);
    assert.equal(raw.content,lines.join(''));
    assert(!Object.hasOwn(raw,'model_read_page')&&!Object.hasOwn(raw,'model_read_page_reference'));
     const successor=JSON.parse(scenario.latest[index]);
     for(const field of readScopeFields)assert.equal(successor[field],raw[field]);
    assert.equal(await readFile(join(workspace,path),'utf8'),lines.join(''));
   }
   assert.deepEqual(originals.slice(scenario.sources.length).map(({content})=>content),scenario.latest);
   assert.deepEqual(events.filter(event=>event.kind==='worker.read.returned').map(({data})=>
    [data.call_id,data.success,data.output_binding]),originals.map(({tool_call_id,content})=>[tool_call_id,true,digest(content)]));
  }
  console.log('Small-window Chat REST retained raw parallel reads, bounded earlier pages, and distinguished exact from wrong cursors.');

  for(const [prompt,{wire,calls,barrier}] of pagingProgressCases){
   const session=await managedClient.createSession(prompt);
   const permissions=await managedClient.sessionPermissions(session.id);
   if(!barrier){
    pagingStarterCase.expectedContent=await readFile(join(workspace,pagingStarterCall.args.path),'utf8');
    const starterEvents=await completeReadOnlyRun(managedClient,session,pagingStarterPrompt,smallWindowModel);
    assert.equal(pagingStarterCase.wire.length,2);
    assert.deepEqual(starterEvents.filter(({kind})=>kind==='worker.model.dispatching').map(({data})=>data.request_binding),
     pagingStarterCase.wire);
    assert.deepEqual(starterEvents.filter(({kind})=>kind==='worker.read.returned').map(({data})=>
     [data.call_id,data.success,data.output_binding]),[[pagingStarterCall.id,true,digest(pagingStarterCase.result.content)]]);
   }
   const prior=await managedClient.history(session.id);
   if(!barrier){
    assert.deepEqual(prior.map(({role})=>role),['user','assistant','tool','assistant']);
    assert.equal(prior[0].data.content,pagingStarterPrompt);
    assert.deepEqual(prior[1].data.tool_calls.map(({id,name,arguments:args})=>[id,name,args]),
     [[pagingStarterCall.id,pagingStarterCall.name,JSON.stringify(pagingStarterCall.args)]]);
    assert.deepEqual([prior[2].data.tool_call_id,prior[2].data.content],[pagingStarterCall.id,pagingStarterCase.result.content]);
    assert.equal(prior[3].data.content,pagingStarterFinal);
   }
   const events=await completeReadOnlyRun(managedClient,session,prompt,smallWindowModel);
   assert.equal(wire.length,5);
   assert.equal(calls.length,4);
   assert.deepEqual(await managedClient.sessionPermissions(session.id),permissions);
   const dispatches=events.filter(event=>event.kind==='worker.model.dispatching');
   assert.deepEqual(dispatches.map(event=>event.data.request_binding),wire);
   const scopes=events.filter(event=>event.kind==='agent.repository_scope');
   assert.deepEqual(scopes.map(({data})=>data.paging_progress_advisory),[undefined,undefined,undefined,barrier?undefined:true,undefined]);
   assert.deepEqual(scopes.map(({data})=>data.continued_read_pairs_omitted),
    [undefined,undefined,undefined,barrier?undefined:1,barrier?undefined:2]);
   assert.equal(scopes[3].data.attempt_id,dispatches[3].data.attempt_id);
   if(barrier)assert.deepEqual(scopes[3].data.contexts,scopes[2].data.contexts);
   assert.deepEqual(events.filter(event=>event.kind==='worker.read.dispatching').map(event=>event.data.call_id),
    calls.filter(({name})=>name==='read_file').map(({id})=>id));
   assert(!events.some(event=>event.kind.endsWith('.effect_claimed')));
   const saved=await managedClient.history(session.id);
   assert.deepEqual(saved.slice(0,prior.length),prior);
   const history=saved.slice(prior.length);
   assert.deepEqual(history.map(message=>message.role),['user',...calls.flatMap(()=>['assistant','tool']),'assistant']);
   assert.equal(history[0].data.content,prompt);
   assert.equal(history.at(-1).data.content,pagingProgressFinal);
   const readReturns=[],fileReturns=[];
   for(const [index,{id,name,args}] of calls.entries()){
    const assistant=history[1+index*2].data,tool=history[2+index*2].data;
    assert.deepEqual(assistant.tool_calls.map(item=>[item.id,item.name,item.arguments]),[[id,name,JSON.stringify(args)]]);
    assert.equal(tool.tool_call_id,id);
    if(name==='edit_file'){
     assert.equal(tool.content,missingEditRaw);
     fileReturns.push([id,false,digest(tool.content)]);
     continue;
    }
    const raw=JSON.parse(tool.content);
    assert.equal(raw.path,args.path);
    assert(!Object.hasOwn(raw,'model_read_page')&&!Object.hasOwn(raw,'model_read_page_reference'));
    assert(!Object.hasOwn(raw,'earlier_consumed_first_line')&&!Object.hasOwn(raw,'earlier_consumed_truncated_lines'));
    if(index===0)assert.equal(raw.content,pagingProgressSource.lines.join(''));
    else{
     assert.equal(raw.offset,args.offset);
     assert.equal(raw.lines_read,args.limit);
     assert.equal(raw.content,pagingProgressSource.lines.slice(args.offset-1,args.offset-1+args.limit).join(''));
    }
    readReturns.push([id,true,digest(tool.content)]);
   }
   const returns=kind=>events.filter(event=>event.kind===kind).map(({data})=>[data.call_id,data.success,data.output_binding]);
   assert.deepEqual(returns('worker.read.returned'),readReturns);
   assert.deepEqual(returns('worker.file.returned'),fileReturns);
   assert.equal(await readFile(join(workspace,pagingProgressSource.path),'utf8'),pagingProgressSource.lines.join(''));
   if(!barrier)assert.equal(await readFile(join(workspace,pagingStarterCall.args.path),'utf8'),pagingStarterCase.expectedContent);
  }
  console.log('Small-window Chat REST collapsed verified consecutive reads, kept the latest page and prior starter exact, and preserved interrupted and saved history.');


  await writeFile(join(workspace,followupLimitStarter),followupLimitStarterSource);
  await writeFile(join(workspace,followupLimitInstructions),followupLimitInstructionSource);
  const followupLimitSession=await managedClient.createSession('Exact Chat input-limit recovery after an approved listing');
  await completeReadOnlyRun(managedClient,followupLimitSession,followupLimitSeed);
  const followupLimitPriorHistory=await managedClient.history(followupLimitSession.id);
  assert.deepEqual(followupLimitPriorHistory.map(({role,data})=>[role,data.content]),
   [['user',followupLimitSeed],['assistant',followupLimitSeedFinal]]);
  const recoveredListing=await completeApprovedTurn(followupLimitSession,followupLimitPrompt,'run_process',plan=>{
   assert.equal(followupLimit.wire.length,2);
   assert.equal(plan.profile_id,powerShellProfile);
   assert.equal(plan.workdir,unittestWorkdir);
   assert.deepEqual(plan.arguments,[...powerShellPrefix,followupLimitScript]);
   assert.equal(plan.background,false);
  });
  const listingEvents=kind=>recoveredListing.events.filter(event=>event.kind===kind);
  const recoveredDispatches=listingEvents('worker.model.dispatching');
  assert.equal(followupLimit.wire.length,4);
  assert.deepEqual(recoveredDispatches.map(({data})=>data.request_binding),followupLimit.wire);
  assert.deepEqual(listingEvents('model.http_response').map(({data})=>[data.status,data.request_id]),followupLimit.http);
  assert.deepEqual(followupLimit.http.map(([status])=>status),[200,200,400,200]);
  const rejectedListingAttempt=recoveredDispatches[2].data.attempt_id;
  const recoveredListingAttempt=recoveredDispatches[3].data.attempt_id;
  assert.notEqual(rejectedListingAttempt,recoveredListingAttempt);
  assert.deepEqual(listingEvents('worker.model.provider_error').map(({data})=>
   [data.attempt_id,data.input_tokens,data.max_input_tokens]),[[rejectedListingAttempt,followupLimitOriginalInput,followupLimitMaxInput]]);
  assert.deepEqual(listingEvents('worker.model.rejected').map(({data})=>[data.attempt_id,data.failure_code]),
   [[rejectedListingAttempt,'provider_input_limit']]);
  const modelCharges=listingEvents('budget.model_call.finished').map(({data})=>data.attempt_id);
  assert.deepEqual(modelCharges,recoveredDispatches.map(({data})=>data.attempt_id));
  assert(listingEvents('agent.read_history_excerpted').some(({data})=>data.projection_binding===followupLimit.wire[3]));
  assert.deepEqual(listingEvents('worker.read.returned').map(({data})=>[data.call_id,data.success,data.output_binding]),
   followupLimitReads.map(([id],index)=>[id,true,digest(followupLimit.originalReads[index])]));
  assert.deepEqual(listingEvents('worker.process.effect_claimed').map(({data})=>[data.call_id,data.operation_id]),
   [[followupLimitProcess,recoveredListing.operation.id]]);
  assert.equal(followupLimit.originalProcess,recoveredListing.operation.result_json);
  const followupLimitHistory=await managedClient.history(followupLimitSession.id);
  assert.deepEqual(followupLimitHistory.slice(0,followupLimitPriorHistory.length),followupLimitPriorHistory);
  const activeLimitHistory=followupLimitHistory.slice(followupLimitPriorHistory.length);
  assert.deepEqual(activeLimitHistory.map(({role})=>role),['user','assistant','tool','tool','assistant','tool','assistant']);
  assert.equal(activeLimitHistory[0].data.content,followupLimitPrompt);
  assert.deepEqual(activeLimitHistory.flatMap(({data})=>data.tool_calls??[]).map(({id,name,arguments:args})=>[id,name,args]),[
   ...followupLimitReads.map(([id,args])=>[id,'read_file',JSON.stringify(args)]),
   [followupLimitProcess,'run_process',JSON.stringify(followupLimitArgs)]
  ]);
  assert.deepEqual(activeLimitHistory.filter(({role})=>role==='tool').map(({data})=>[data.tool_call_id,data.content]),[
   ...followupLimitReads.map(([id],index)=>[id,followupLimit.originalReads[index]]),
   [followupLimitProcess,followupLimit.originalProcess]
  ]);
  assert.equal(activeLimitHistory.at(-1).data.content,followupLimitFinal);
  for(const [,args,source] of followupLimitReads)assert.equal(await readFile(join(workspace,args.path),'utf8'),source);
  console.log('Native Chat REST recovered from the exact provider cap by paging the longer parallel read. The short starter, listing receipt and saved history stayed intact.');

  await writeFile(join(workspace,paletteRecoveryPath),paletteRecoveryBefore);
  for(const [prompt,scenario] of paletteRecoveryCases){
   const session=await managedClient.createSession('Default native coding catalogue input-limit recovery');
   const initialAgent=await managedClient.sessionAgent(session.id,catalogue);
   assert.equal(initialAgent.selected,null);
   if(scenario.accepted)await completeReadOnlyRun(managedClient,session,paletteRecoverySeed);
   const priorHistory=await managedClient.history(session.id);
   assert.deepEqual(priorHistory.map(({role,data})=>[role,data.content]),scenario.accepted?
    [['user',paletteRecoverySeed],['assistant',paletteRecoverySeedFinal]]:[]);
   let events;
   if(scenario.accepted){
    const turn=await completeApprovedTurn(session,prompt,'replace_file',async plan=>{
     assert.equal(scenario.wire.length,3,'The edit needs an explicit review after the recovered native read');
     assert.equal(plan.path,paletteRecoveryPath);
     assert.equal(plan.before_content,paletteRecoveryBefore);
     assert.equal(plan.after_content,paletteRecoveryAfter);
     assert.equal(await readFile(join(workspace,paletteRecoveryPath),'utf8'),paletteRecoveryBefore);
    });
    const operationId=turn.operation.id;
    assert.deepEqual(turn.events.filter(({kind})=>kind==='worker.file.effect_claimed').map(({data})=>
     [data.call_id,data.operation_id]),[[paletteRecoveryCalls[1][0],operationId]]);
    assert.equal(JSON.parse(scenario.raw[1]).operation_id,operationId);
    assert.equal(await readFile(join(workspace,paletteRecoveryPath),'utf8'),paletteRecoveryAfter);
    events=turn.events;
   }else{
    events=await completeReadOnlyRun(managedClient,session,prompt,'coding-server-fixture','failed');
    assert(!events.some(({kind})=>kind.startsWith('operation.')||kind.endsWith('.effect_claimed')));
    assert.equal(await readFile(join(workspace,paletteRecoveryPath),'utf8'),paletteRecoveryAfter);
   }
   const select=kind=>events.filter(event=>event.kind===kind);
   const dispatches=select('worker.model.dispatching');
   const attempts=dispatches.map(({data})=>data.attempt_id);
   assert.deepEqual(dispatches.map(({data})=>data.request_binding),scenario.wire);
   assert.equal(new Set(attempts).size,scenario.accepted?4:scenario.typed?2:1);
   for(const kind of ['reserved','started'])
    assert.deepEqual(select('budget.model_call.'+kind).map(({data})=>data.attempt_id),attempts);
   assert.deepEqual(select('budget.model_call.finished').map(({data})=>data.attempt_id),
    scenario.accepted?attempts:attempts.slice(0,-1));
   assert.deepEqual(select('budget.model_call.interrupted').map(({data})=>data.attempt_id),
    scenario.accepted?[]:attempts.slice(-1));
   assert.deepEqual(select('model.http_response').map(({data})=>[data.status,data.request_id]),scenario.http);
   assert.deepEqual(scenario.http.map(([status])=>status),
    scenario.accepted?[400,200,200,200]:scenario.repeat?[400,400]:scenario.background?[400,200]:[400]);
   assert.deepEqual(select('worker.model.responded').map(({data})=>data.attempt_id),scenario.accepted?attempts.slice(1):[]);
   if(scenario.background){
    assert.equal(select('model.tool_delta').length,1);
    assert.equal(select('model.done').length,1);
    assert.deepEqual(select('worker.model.uncertain').map(({data})=>[data.attempt_id,data.failure_code]),
     [[attempts[1],'provider_failure']]);
    assert.deepEqual(select('worker.process.dispatching'),[]);
    assert.deepEqual(select('worker.process.claimed'),[]);
   }
   assert.deepEqual(select('worker.model.rejected').map(({data})=>[data.attempt_id,data.failure_code]),
    scenario.typed?[[attempts[0],'provider_input_limit']]:[]);
   const reportedLimits=scenario.untyped?[]:scenario.repeat?[scenario.firstInput,scenario.secondInput]:[scenario.firstInput];
   assert.deepEqual(select('worker.model.provider_error').map(({data})=>[data.attempt_id,data.code,data.input_tokens,data.max_input_tokens]),
    reportedLimits.map((inputTokens,index)=>[attempts[index],'context_length_exceeded',inputTokens,
     scenario.typed?paletteRecoveryCap:undefined]));
   assert.deepEqual(select('tool.started').map(({data})=>[data.call_id,data.name,data.arguments]),
    scenario.accepted?paletteRecoveryCalls:[]);
   const history=await managedClient.history(session.id);
   assert.deepEqual(history.slice(0,priorHistory.length),priorHistory);
   const active=history.slice(priorHistory.length);
   assert.deepEqual(active.map(({role})=>role),scenario.accepted?['user','assistant','tool','assistant','tool','assistant']:['user']);
   assert.equal(active[0].data.content,prompt);
   if(scenario.accepted){
    assert.deepEqual(active.flatMap(({data})=>data.tool_calls??[]).map(({id,name,arguments:args})=>[id,name,args]),
     paletteRecoveryCalls.map(([id,name,args])=>[id,name,JSON.stringify(args)]));
    assert.deepEqual(active.filter(({role})=>role==='tool').map(({data})=>[data.tool_call_id,data.content]),
     paletteRecoveryCalls.map(([id],index)=>[id,scenario.raw[index]]));
    assert.deepEqual(select('worker.read.returned').map(({data})=>[data.call_id,data.success,data.output_binding]),
     [[paletteRecoveryCalls[0][0],true,digest(scenario.raw[0])]]);
    assert.deepEqual(select('worker.file.returned').map(({data})=>[data.call_id,data.success,data.output_binding]),
     [[paletteRecoveryCalls[1][0],true,digest(scenario.raw[1])]]);
    assert.equal(active.at(-1).data.content,paletteRecoveryFinal);
   }
   assert.deepEqual(await managedClient.sessionAgent(session.id,catalogue),initialAgent);
  }
  console.log('Default native Chat REST used one compact catalogue retry, kept a real edit under approval, and preserved saved history. Malformed limits, duplicate rejections, and background calls settled safely.');

  for(const [prompt,scenario] of inputLimitCases){
   const session=await managedClient.createSession('Exact native Chat input-limit recovery');
   const completed=scenario.recover&&!scenario.repeat;
   const events=await completeReadOnlyRun(managedClient,session,prompt,'coding-server-fixture',completed?'completed':'failed');
   const select=kind=>events.filter(event=>event.kind===kind);
   assert.equal(select('budget.segment.opened').length,1);
   assert.deepEqual(select('worker.planning.entered'),[]);
   const dispatches=select('worker.model.dispatching');
   const attempts=dispatches.map(({data})=>data.attempt_id);
   assert.equal(attempts.length,scenario.recover?3:2);
   assert.equal(new Set(attempts).size,attempts.length);
   assert.deepEqual(dispatches.map(({data})=>data.request_binding),scenario.wire);
   for(const kind of ['reserved','started']){
    assert.deepEqual(select('budget.model_call.'+kind).map(({data})=>data.attempt_id),attempts);
   }
   const finished=select('budget.model_call.finished');
   const terminalAttempts=completed?[]:[attempts.at(-1)];
   assert.deepEqual(finished.map(({data})=>data.attempt_id),completed?attempts:attempts.slice(0,-1));
   assert(finished.every(({data})=>data.was_started&&data.role==='parent'));
   assert.deepEqual(select('budget.model_call.interrupted').map(({data})=>data.attempt_id),terminalAttempts);
   assert.deepEqual(select('model.http_response').map(({data})=>[data.status,data.request_id]),scenario.http);
   assert.deepEqual(select('worker.model.responded').map(({data})=>data.attempt_id),
    completed?[attempts[0],attempts[2]]:[attempts[0]]);
   const providerErrors=select('worker.model.provider_error');
   assert.deepEqual(providerErrors.map(({data})=>data),(scenario.repeat?[1,2]:[1]).map(index=>({
    generation:dispatches[index].data.generation,attempt_id:attempts[index],status:400,code:'context_length_exceeded',
    ...(scenario.recover?{input_tokens:4012,max_input_tokens:3072}:{})
   })));
   const rejected=select('worker.model.rejected');
   if(scenario.recover){
    assert.deepEqual(rejected.map(({data})=>[data.attempt_id,data.failure_code]),[[attempts[1],'provider_input_limit']]);
    const charged=finished[1],newFunding=select('budget.model_call.reserved')[2];
    assert(providerErrors[0].seq<rejected[0].seq&&Math.max(rejected[0].seq,charged.seq)<newFunding.seq&&newFunding.seq<dispatches[2].seq);
   }else{
    assert.deepEqual(rejected,[]);
   }
   assert.deepEqual(select('worker.model.uncertain').map(({data})=>data.attempt_id),terminalAttempts);
   assert.deepEqual(select('tool.started').map(({data})=>[data.name,data.call_id,data.arguments]),
    [['read_file',inputLimitReadId,inputLimitArgs]]);
   assert.deepEqual(select('worker.read.dispatching').map(({data})=>data.call_id),[inputLimitReadId]);
   assert.deepEqual(select('worker.read.returned').map(({data})=>[data.call_id,data.success,data.output_binding]),
    [[inputLimitReadId,true,createHash('sha256').update(scenario.raw).digest('hex')]]);
   assert.equal(select('worker.tool_turn.committed').length,1);
   assert(!events.some(event=>event.kind.startsWith('operation.')||event.kind.endsWith('.effect_claimed')));
   const history=await managedClient.history(session.id);
   assert.deepEqual(history.map(({role})=>role),completed?['user','assistant','tool','assistant']:['user','assistant','tool']);
   assert.equal(history[0].data.content,prompt);
   assert.deepEqual(history[1].data.tool_calls.map(({id,name,arguments:args})=>[id,name,args]),
    [[inputLimitReadId,'read_file',JSON.stringify(inputLimitArgs)]]);
   assert.deepEqual([history[2].data.tool_call_id,history[2].data.content],[inputLimitReadId,scenario.raw]);
   if(completed)assert.equal(history[3].data.content,inputLimitFinal);
   assert.equal(await readFile(join(workspace,firstPagePath),'utf8'),firstPageSource);
  }
  console.log('Native Chat REST recovered an exact input-limit rejection with a new charge and one raw native read. Malformed and repeated limit responses settled without another retry.');

}finally{
  await stopCodingServer();
 provider.closeAllConnections();await new Promise(resolve=>provider.close(resolve));
}
