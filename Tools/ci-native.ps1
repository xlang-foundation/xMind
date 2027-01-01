param([Parameter(Mandatory)][string]$RuntimeSource,[Parameter(Mandatory)][string]$StdlibSource)
$ErrorActionPreference='Stop'
if($env:GITHUB_ACTIONS -ne 'true'){throw 'This build helper is for isolated GitHub runners. Use the guarded native-milestone launcher on the development machine.'}
if($env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or $env:RUNNER_OS -ne 'Windows'){throw 'Trusted OAuth acceptance requires the isolated GitHub-hosted Windows runner.'}
$ciRoot=Split-Path $PSScriptRoot -Parent
$ciRuntime=(Resolve-Path -LiteralPath $RuntimeSource).Path
$ciStdlib=(Resolve-Path -LiteralPath $StdlibSource).Path
$ciEvidence=Join-Path $ciRoot 'build/ci-evidence'
New-Item -ItemType Directory -Force -Path $ciEvidence | Out-Null
function Invoke-CiCommand([string]$Name,[string]$Executable,[string[]]$Arguments){
    & $Executable @Arguments 2>&1 | Tee-Object -FilePath (Join-Path $ciEvidence ($Name+'.log'))
    if($LASTEXITCODE -ne 0){throw ($Name+' failed with exit code '+$LASTEXITCODE)}
}
$ciRevision=(& git -C $ciRuntime rev-parse HEAD).Trim()
if($LASTEXITCODE -ne 0 -or $ciRevision -ne '6df6520f3728678341de3db18c95ff6499103f1a'){throw 'xlang3 source does not match the pinned runtime.'}
if((& git -C $ciRuntime status --porcelain)){throw 'Pinned runtime checkout must be clean.'}
$ciStdlibRevision=(& git -C (Split-Path $ciStdlib -Parent) rev-parse HEAD).Trim()
if($LASTEXITCODE -ne 0 -or $ciStdlibRevision -ne 'ebf955df7a89ed0c7968f79faec1de49f61ed7cb'){throw 'Standard-library source differs from the pinned CPython 3.14.0 source.'}
# This pinned runtime includes xMind's tested pytest/async compatibility and
# native package inventory, including pydantic-core distribution metadata and
# Unicode Windows pure-library environment paths;
# applying the historical overlay again fails.
$ciVsWhere=Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio/Installer/vswhere.exe'
$ciVisualStudio=(& $ciVsWhere -latest -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -format json|ConvertFrom-Json)|Select-Object -First 1
if($LASTEXITCODE -ne 0 -or -not $ciVisualStudio){throw 'No supported MSVC x64 toolchain is installed.'}
$ciVsMajor=[int]($ciVisualStudio.installationVersion.Split('.')[0])
$ciGenerator=switch($ciVsMajor){18 {'Visual Studio 18 2026'} 17 {'Visual Studio 17 2022'} default {throw 'Unsupported Visual Studio generator version.'}}
$ciCmake=Join-Path $ciVisualStudio.installationPath 'Common7/IDE/CommonExtensions/Microsoft/CMake/CMake/bin/cmake.exe'
if(-not(Test-Path -LiteralPath $ciCmake)){$ciCmake=(Get-Command cmake -ErrorAction Stop).Source}
$ciCtest=Join-Path (Split-Path $ciCmake -Parent) 'ctest.exe'
if(-not(Test-Path -LiteralPath $ciCtest)){throw 'Matching CTest executable is missing.'}
$ciProcessors=[Environment]::ProcessorCount
$ciParallelism=[Math]::Max(1,[Math]::Min(4,$ciProcessors))
$ciIdentity=[System.Security.Principal.WindowsIdentity]::GetCurrent()
try {$ciDefaultOwnerMatchesUser=($ciIdentity.Owner.Value -eq $ciIdentity.User.Value)} finally {$ciIdentity.Dispose()}
$ciProvenance=@{xmind=(& git -C $ciRoot rev-parse HEAD).Trim();xlang3=$ciRevision;stdlib_source=$ciStdlibRevision;sqlite_prerequisite='Included in pinned xlang3 source; no overlay applied';runtime='Native xlang3; no CPython execution or bridge';toolchain=$ciGenerator;toolchain_version=$ciVisualStudio.installationVersion;processors=$ciProcessors;build_parallelism=$ciParallelism;windows_default_owner_matches_user=$ciDefaultOwnerMatchesUser}
$ciProvenance|ConvertTo-Json|Set-Content (Join-Path $ciEvidence 'provenance.json')
$ciRuntimeBuild=Join-Path $ciRuntime 'build'
Invoke-CiCommand 'runtime-configure' $ciCmake @('-S',$ciRuntime,'-B',$ciRuntimeBuild,'-G',$ciGenerator,'-A','x64','-DXLANG3_BUILD_CPYTHON_BRIDGE=OFF','-DXLANG3_PYTHON314_EXECUTABLE:FILEPATH=OFF')
$ciRuntimeTargets=@('xlang3','xlang3_native_host_guard_tests','xlang3_runtime_isolation_tests','xlang3_ipc_native_host_tests','xlang_json_native_package','xlang_sqlite3_native_package','xlang_yaml_native_package',
    'xlang_device_native_package','xlang_net_native_package','xlang_ssl_native_package','xlang_hashlib_native_package',
    'xlang_blake2_native_package','xlang_pydantic_core_native_package','xlang_argon2_cffi_native_package',
    'xlang_cffi_backend_native_package','xlang_httptools_url_native_package','xlang_httptools_parser_native_package',
    'xlang_zstd_native_package','xlang_zstandard_native_package','xlang_brotli_native_package','xlang_mmap_native_package',
    'xlang_cryptography_rust_native_package','xlang_psutil_windows_native_package','xlang_rpds_native_package')
$ciRuntimeBuildArguments=@('--build',$ciRuntimeBuild,'--config','Release','--target')+$ciRuntimeTargets+@('--parallel',$ciParallelism.ToString())
Invoke-CiCommand 'runtime-build' $ciCmake $ciRuntimeBuildArguments
$ciRelease=Join-Path $ciRuntimeBuild 'Release'
# The Unicode fixture deliberately owns XLANG3_PYTHON_LIB. Supply the allowed
# library independently for the CLI's linecache/source-registration support;
# its unique probe still exists only in the Unicode native library root.
$ciInheritedPythonPath=$env:PYTHONPATH
try {
    $env:PYTHONPATH=$ciStdlib
    Invoke-CiCommand 'runtime-native-host-ctest' $ciCtest @('--test-dir',$ciRuntimeBuild,'-C','Release','-R','^(xlang3_native_host_guard_tests|xlang3_runtime_isolation_tests|xlang3_ipc_native_host_tests|xlang3_cli_unicode_library_path)$','--output-on-failure','--no-tests=error')
    Invoke-CiCommand 'runtime-isolation-repeat-ctest' $ciCtest @('--test-dir',$ciRuntimeBuild,'-C','Release','-R','^xlang3_runtime_isolation_tests$','--repeat','until-fail:30','--output-on-failure','--no-tests=error')
} finally { $env:PYTHONPATH=$ciInheritedPythonPath }
$ciNative=Join-Path $ciRoot 'build/native'
$ciNode=(Get-Command node -ErrorAction Stop).Source
Invoke-CiCommand 'native-schema-source-check' $ciNode @((Join-Path $ciRoot 'Tools/verify-jsoncons.mjs'))
Invoke-CiCommand 'native-yaml-source-check' $ciNode @((Join-Path $ciRoot 'Tools/verify-yaml-cpp.mjs'))
Invoke-CiCommand 'native-regex-source-check' $ciNode @((Join-Path $ciRoot 'Tools/verify-regex-dependencies.mjs'))
$ciNpm=(Get-Command npm.cmd -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
Invoke-CiCommand 'native-sdk-peer-install' $ciNpm @('ci','--prefix',(Join-Path $ciRoot 'Native/tests/sdk'),'--ignore-scripts','--no-audit','--no-fund')
# The real local-view contract builds the shared browser assets before the later
# editor suite, so its locked host dependencies must already exist.
Invoke-CiCommand 'native-view-host-install' $ciNpm @('ci','--prefix',(Join-Path $ciRoot 'extensions/vscode'),'--ignore-scripts','--no-audit','--no-fund')
$ciOpenSsl=(Get-Command openssl -ErrorAction Stop).Source
Invoke-CiCommand 'native-configure' $ciCmake @('-S',(Join-Path $ciRoot 'Native'),'-B',$ciNative,'-G',$ciGenerator,'-A','x64',('-DAGENTFLOW_XLANG3_SOURCE='+$ciRuntime),('-DAGENTFLOW_XLANG3_RUNTIME_DIR='+$ciRelease),('-DAGENTFLOW_PYTHON_LIB_SOURCE='+$ciStdlib),('-DAGENTFLOW_NODE_EXECUTABLE='+$ciNode),('-DAGENTFLOW_OPENSSL_EXECUTABLE='+$ciOpenSsl),'-DAGENTFLOW_HOSTED_OAUTH_TRUST_CONTRACT=ON')
# Build the actual process contract and unified product before unrelated test
# executables, then exercise native profile/view startup and the real thin host.
# A focused success is diagnostic only: the full build and exact complete
# contract gate below are still required before packaging or acceptance.
Invoke-CiCommand 'native-process-contract-build' $ciCmake @('--build',$ciNative,'--config','Release','--target','agentflow_process_executor_contract','xmind','xmind_browser_asgi_fixture','--parallel',$ciParallelism.ToString())
Invoke-CiCommand 'web-test-bootstrap' $ciNode @((Join-Path $ciRoot 'Tools/prepare-web-tests.mjs'),(Join-Path $ciRoot 'out/build/x64-Release/bin/xmind.exe'),(Join-Path $ciRelease 'modules'),$ciStdlib,(Join-Path $ciNative 'Release/xmind_browser_asgi_fixture.exe'))
$ciWeb=Get-Content -LiteralPath (Join-Path $ciRoot 'build/web-test-environment.json') -Raw | ConvertFrom-Json
$env:XMIND_BROWSER_TEST_RUNTIME=$ciWeb.runtime
$env:XMIND_BROWSER_TEST_PACKAGES=$ciWeb.packages
$env:XMIND_BROWSER_TEST_HOST=$ciWeb.fixture
if($env:GITHUB_ENV){@("XMIND_BROWSER_TEST_RUNTIME=$($ciWeb.runtime)","XMIND_BROWSER_TEST_PACKAGES=$($ciWeb.packages)","XMIND_BROWSER_TEST_HOST=$($ciWeb.fixture)")|Add-Content -LiteralPath $env:GITHUB_ENV}
Invoke-CiCommand 'native-view-early-ctest' $ciCtest @('--test-dir',$ciNative,'-C','Release','--output-on-failure','--no-tests=error','-R','^native_local_view_contract$')
Invoke-CiCommand 'native-build' $ciCmake @('--build',$ciNative,'--config','Release','--parallel',$ciParallelism.ToString())
$ciTests=& $ciCtest --test-dir $ciNative -C Release --show-only=json-v1
if($LASTEXITCODE -ne 0){throw 'Could not inspect the configured native contracts.'}
$ciTests|Set-Content (Join-Path $ciEvidence 'contracts.json')
$ciExpected=@('model_stream_protocol_contract','model_request_contract','native_secret_protection_contract','native_agent_service_contract','native_agent_runner_contract','native_edit_executor_contract','native_approved_edit_http_contract','native_workspace_tools_contract','native_chat_provider_contract','native_http_stream_transport_contract','native_agent_http_contract','native_agent_edit_http_contract','native_http_cli_contract','embedded_xlang_sqlite_contract','native_permission_waiter_contract','native_operation_repository_contract','xlang_repository_contract','persistence_service_contract','encrypted_credential_repository_contract')
$ciExpected+='native_agent_file_tool_host_contract'
$ciExpected+='native_root_work_executor_contract'
$ciExpected+='native_remote_negotiation_contract'
$ciExpected+='native_remote_run_snapshot_contract'
$ciExpected+='native_remote_snapshot_transport_contract'
$ciExpected+='native_remote_snapshot_sdk_contract'
$ciExpected+='native_remote_snapshot_cli_contract'
$ciExpected+='native_remote_snapshot_http_contract'
$ciExpected+='native_remote_connection_client_contract'
$ciExpected+='native_remote_connection_credentials_contract'
$ciExpected+='native_remote_connection_authentication_contract'
$ciExpected+='native_remote_authentication_sdk_untrusted_contract'
$ciExpected+='native_agent_process_tool_host_contract'
$ciExpected+='native_agent_read_tool_host_contract'
$ciExpected+='native_agent_remote_tool_host_contract'
$ciExpected+='native_mcp_wire_contract'
$ciExpected+='native_mcp_oauth_callback_contract'
$ciExpected+='native_mcp_oauth_credentials_contract'
$ciExpected+='native_mcp_oauth_service_contract'
$ciExpected+='native_mcp_authorization_cli_contract'
$ciExpected+='native_mcp_oauth_trusted_peer_contract'
$ciExpected+='native_mcp_oauth_trusted_contract'
$ciExpected+='native_mcp_oauth_refresh_contract'
$ciExpected+='native_mcp_oauth_refresh_storage_contract'
$ciExpected+='native_mcp_oauth_renewal_negative_contract'
$ciExpected+='native_cli_vcs_status_contract'
$ciExpected+='native_cli_vcs_metadata_contract'
$ciExpected+='native_cli_vcs_diff_contract'
$ciExpected+='native_file_patch_contract'
$ciExpected+='native_patch_file_executor_contract'
$ciExpected+='native_patch_executor_contract'
$ciExpected+='native_patch_tool_contract'
$ciExpected+='native_agent_patch_http_contract'
$ciExpected+='native_mcp_stdio_contract'
$ciExpected+='native_mcp_handshake_contract'
$ciExpected+='native_mcp_client_contract'
$ciExpected+='native_json_schema_contract'
$ciExpected+='native_mcp_effect_contract'
$ciExpected+='native_schema_worker_contract'
$ciExpected+='native_mcp_configuration_contract'
$ciExpected+='native_agent_mcp_http_contract'
$ciExpected+='native_mcp_sdk_modern_contract'
$ciExpected+='native_mcp_sdk_legacy_contract'
$ciExpected+='native_create_executor_contract'
$ciExpected+='native_process_adapter_contract'
$ciExpected+='native_process_executor_contract'
$ciExpected+='native_web_stream_contract'
$ciExpected+='native_process_configuration_contract'
$ciExpected+='native_agent_process_http_contract'
$ciExpected+='native_instruction_configuration_contract'
$ciExpected+='native_repository_instructions_contract'
$ciExpected+='native_skill_context_contract'
$ciExpected+='native_skill_state_contract'
$ciExpected+='native_skill_catalogue_contract'
$ciExpected+='native_graph_contract'
$ciExpected+='native_graph_children_contract'
$ciExpected+='native_graph_checkpoint_contract'
$ciExpected+='native_graph_runner_contract'
$ciExpected+='native_graph_mcp_contract'
$ciExpected+='native_graph_mcp_http_contract'
$ciExpected+='native_delegation_contract'
$ciExpected+='native_delegation_http_contract'
$ciExpected+='native_agent_authority_contract'
$ciExpected+='native_dynamic_plan_contract'
$ciExpected+='native_dynamic_plan_repository_contract'
$ciExpected+='native_planning_http_contract'
$ciExpected+='native_child_executor_contract'
$ciExpected+='native_dynamic_plan_engine_contract'
$ciExpected+='native_dynamic_plan_mcp_contract'
$ciExpected+='native_graph_service_http_contract'
$ciExpected+='native_a2a_task_control_http_contract'
$ciExpected+='native_incoming_repository_contract'
$ciExpected+='native_a2a_message_http_contract'
$ciExpected+='native_a2a_client_contract'
$ciExpected+='native_a2a_client_sdk_contract'
$ciExpected+='native_a2a_agent_registry_contract'
$ciExpected+='native_a2a_stream_http_contract'
$ciExpected+='native_a2a_v1_http_contract'
$ciExpected+='native_responses_protocol_contract'
$ciExpected+='native_responses_agent_http_contract'
$ciExpected+='native_task_list_repository_contract'
$ciExpected+='native_provider_setup_contract'
$ciExpected+='native_provider_cli_contract'
$ciExpected+='native_anthropic_request_contract'
$ciExpected+='native_gemini_request_contract'
$ciExpected+='native_gemini_stream_contract'
$ciExpected+='native_gemini_provider_contract'
$ciExpected+='native_deepseek_provider_contract'
$ciExpected+='native_deepseek_profile_runtime_contract'
$ciExpected+='native_provider_model_policy_runtime_contract'
$ciExpected+='native_gemini_history_contract'
$ciExpected+='native_gemini_agent_contract'
$ciExpected+='native_gemini_catalogue_contract'
$ciExpected+='native_gemini_profile_runtime_contract'
$ciExpected+='native_anthropic_stream_contract'
$ciExpected+='native_anthropic_history_contract'
$ciExpected+='native_anthropic_provider_contract'
$ciExpected+='native_anthropic_agent_contract'
$ciExpected+='native_provider_profiles_contract'
$ciExpected+='native_provider_profile_runtime_contract'
$ciExpected+='native_provider_profile_lsp_responsiveness_contract'
$ciExpected+='native_provider_profile_cli_contract'
$ciExpected+='native_context_selection_contract'
$ciExpected+='native_responses_context_contract'
$ciExpected+='native_context_repository_contract'
$ciExpected+='native_context_engine_contract'
$ciExpected+='native_context_graph_engine_contract'
$ciExpected+='native_provider_yaml_config_contract'
$ciExpected+='native_context_control_contract'
$ciExpected+='native_context_cli_contract'
$ciExpected+='native_backend_owner_contract'
$ciExpected+='native_runtime_generation_contract'
$ciExpected+='native_backend_owner_http_contract'
$ciExpected+='native_backend_handoff_contract'
$ciExpected+='native_owner_process_contract'
$ciExpected+='native_profile_record_publication_contract'
$ciExpected+='native_legacy_owner_contract'
$ciExpected+='native_unified_program_contract'
$ciExpected+='native_console_workspace_contract'
$ciExpected+='native_local_profile_contract'
$ciExpected+='native_local_view_contract'
$ciExpected+='native_local_view_provider_config_contract'
$ciExpected+='native_unified_patch_http_contract'
$ciExpected+='native_unified_graph_http_contract'
$ciExpected+='native_unified_mcp_http_contract'
$ciExpected+='native_xlang3_shared_memory_worker_contract'
$ciExpected+='embedded_xlang_python_callable_contract'
$ciExpected+='embedded_xlang_authoring_program_contract'
$ciExpected+='native_terminal_key_input_contract'
$ciExpected+='native_cli_plan_review_contract'
$ciExpected+='native_permission_grants_contract'
$ciExpected+='native_provider_history_bridge_contract'
$ciExpected+='native_mcp_resource_route_contract'
$ciExpected+='native_graph_mcp_http_subscription_contract'
$ciExpected+='native_xlang3_default_process_contract'
$ciExpected+='native_persistent_pty_sessions_contract'
$ciExpected+='native_mcp_http_readonly_contract'
$ciExpected+='native_mcp_http_fallback_contract'
$ciExpected+='native_language_server_configuration_contract'
$ciExpected+='native_language_server_diagnostics_contract'
$ciExpected+='native_mcp_input_contract'
$ciExpected+='native_xlang_python_config_contract'
$ciExpected+='native_command_context_contract'
$ciExpected+='native_restore_executor_contract'
$ciExpected+='native_agent_mcp_http_subscription_contract'
$ciExpected+='native_workspace_registry_contract'
$ciExpected+='native_connection_profiles_contract'
$ciExpected+='native_connection_profiles_http_contract'
$ciExpected+='native_agent_worker_channel_contract'
$ciExpected+='native_agent_worker_ledger_contract'
$ciExpected+='native_agent_worker_model_rpc_contract'
$ciExpected+='native_agent_worker_graph_no_context_contract'
$ciExpected+='native_agent_worker_graph_callable_contract'
$ciExpected+='native_agent_worker_graph_remote_contract'
$ciExpected+='native_agent_worker_native_execution_contract'
$ciExpected+='native_agent_worker_native_planning_contract'
$ciExpected+='native_agent_worker_nested_human_contract'
$ciExpected+='native_agent_worker_deep_human_contract'
$ciExpected+='native_xmind_ipc_api_contract'
$ciExpected+='native_xmind_ipc_lifetime_contract'
$ciExpected+='native_nested_context_graph_engine_contract'
$ciExpected+='native_cli_output_contract'
$ciExpected+='native_agent_worker_server_contract'
$ciExpected+='native_agent_worker_coding_server_contract'
$ciExpected+='native_agent_worker_attached_scope_contract'
$ciExpected+='native_agent_worker_model_deadline_contract'
$ciExpected+='native_application_cli_contract'
$ciExpected+='native_browser_session_contract'
$ciExpected+='native_chat_context_contract'
$ciExpected+='native_client_auth_contract'
$ciExpected+='native_desktop_control_contract'
$ciExpected+='native_msvc_helper_contract'
$ciExpected+='native_request_session_contract'
$ciExpected+='native_requested_source_contract'
$ciExpected+='native_session_goal_contract'
$ciExpected+='native_session_inbox_contract'
$ciExpected+='native_web_request_queue_contract'
$ciExpected+='windows_service_contract'
$ciExpected+='windows_tray_contract'
$ciActual=($ciTests|ConvertFrom-Json).tests.name
$ciInventoryDifference=Compare-Object ($ciExpected|Sort-Object) ($ciActual|Sort-Object)
if(@($ciActual).Count -ne $ciExpected.Count -or $ciInventoryDifference){
    $ciInventoryDifference|ConvertTo-Json|Set-Content (Join-Path $ciEvidence 'contract-inventory-difference.json')
    throw ('The complete expected native contract set was not registered; refusing a partial green build. Expected '+$ciExpected.Count+', actual '+@($ciActual).Count+'. See contract-inventory-difference.json.')
}
# Failed contracts retain their original databases/receipts beneath the existing
# diagnostic artifact root, rather than an ephemeral runner TEMP directory.
# Scope only the native invocation; never warm, retry or replay a failed task.
$ciFixtureRoot=Join-Path $ciEvidence 'native-fixtures'
if(Test-Path -LiteralPath $ciFixtureRoot){throw 'Fresh native fixture directory required.'}
New-Item -ItemType Directory -Path $ciFixtureRoot | Out-Null
$ciWorkerTimingRoot=Join-Path $ciEvidence 'worker-rpc-timing'
if(Test-Path -LiteralPath $ciWorkerTimingRoot){throw 'Fresh worker timing directory required.'}
New-Item -ItemType Directory -Path $ciWorkerTimingRoot | Out-Null
$ciPriorTemp=$env:TEMP
$ciPriorTmp=$env:TMP
$ciPriorWorkerTiming=$env:XMIND_WORKER_FIXTURE_TIMING_DIR
try {
    $env:TEMP=$ciFixtureRoot
    $env:TMP=$ciFixtureRoot
    $env:XMIND_WORKER_FIXTURE_TIMING_DIR=$ciWorkerTimingRoot
    Invoke-CiCommand 'native-ctest' $ciCtest @('--test-dir',$ciNative,'-C','Release','--output-on-failure','--no-tests=error')
} finally {
    $env:TEMP=$ciPriorTemp
    $env:TMP=$ciPriorTmp
    $env:XMIND_WORKER_FIXTURE_TIMING_DIR=$ciPriorWorkerTiming
}
# Publish the complete successful gate only after CTest returns zero. Packaging
# binds this receipt to the exact registered set, test log and source revision.
@{schemaVersion=1;sourceRevision=$ciProvenance.xmind;expectedContracts=$ciExpected;contractsSha256=(Get-FileHash -LiteralPath (Join-Path $ciEvidence 'contracts.json') -Algorithm SHA256).Hash.ToLowerInvariant();ctestSha256=(Get-FileHash -LiteralPath (Join-Path $ciEvidence 'native-ctest.log') -Algorithm SHA256).Hash.ToLowerInvariant();exitCode=0}|ConvertTo-Json -Depth 4|Set-Content (Join-Path $ciEvidence 'native-gate.json')
$ciBundle=Join-Path $ciRoot 'build/native-distribution'
if(Test-Path -LiteralPath $ciBundle){throw 'Fresh native distribution directory required; do not mix old and unified binaries.'}
New-Item -ItemType Directory -Force -Path (Join-Path $ciBundle 'modules'),(Join-Path $ciBundle 'licenses')|Out-Null
foreach($ciBinary in @('xmind.exe','xlang3_runtime.dll','msvcp140.dll','msvcp140_atomic_wait.dll','vcruntime140.dll','vcruntime140_1.dll')){
    Copy-Item -LiteralPath (Join-Path $ciRoot ('out/build/x64-Release/bin/'+$ciBinary)) -Destination $ciBundle
}
foreach($ciModule in @('xlang_json.x3pkg.dll','xlang_sqlite3.x3pkg.dll')){
    Copy-Item -LiteralPath (Join-Path $ciRelease ('modules/'+$ciModule)) -Destination (Join-Path $ciBundle 'modules')
}
$ciRuntimeModules=@('_argon2_cffi_bindings._ffi.x3pkg.dll','_brotli.x3pkg.dll','_cffi_backend.x3pkg.dll','_zstd.x3pkg.dll',
    'cryptography.hazmat.bindings._rust.x3pkg.dll','httptools.parser.parser.x3pkg.dll','httptools.parser.url_parser.x3pkg.dll','mmap.x3pkg.dll',
    'psutil._psutil_windows.x3pkg.dll','pydantic_core._pydantic_core.x3pkg.dll','rpds.rpds.x3pkg.dll','xlang__blake2.x3pkg.dll',
    'xlang__hashlib.x3pkg.dll','xlang__ssl.x3pkg.dll','xlang_device.x3pkg.dll','xlang_net.x3pkg.dll',
    'xlang_yaml.x3pkg.dll','zstandard.backend_c.x3pkg.dll')
Get-ChildItem -LiteralPath (Join-Path $ciRelease 'modules') -Recurse -File | Where-Object {
    $ciModuleRelative=[System.IO.Path]::GetRelativePath((Join-Path $ciRelease 'modules'),$_.FullName)
    ($_.Name -like '*.x3pkg.dll' -and $ciRuntimeModules -contains $_.Name) -or
    ($_.Extension -eq '.py' -and $ciModuleRelative -notmatch '(^|[\\/])__pycache__([\\/]|$)') -or
    $ciModuleRelative -match '^[^\\/]+\.dist-info[\\/]METADATA$'
} | ForEach-Object {
    $ciRelative=[System.IO.Path]::GetRelativePath((Join-Path $ciRelease 'modules'),$_.FullName)
    $ciTarget=Join-Path (Join-Path $ciBundle 'modules') $ciRelative
    New-Item -ItemType Directory -Force -Path (Split-Path $ciTarget -Parent)|Out-Null
    Copy-Item -LiteralPath $_.FullName -Destination $ciTarget
}
Copy-Item -LiteralPath (Join-Path $ciRelease 'xlang3.exe') -Destination $ciBundle
Copy-Item -LiteralPath (Join-Path $ciEvidence 'provenance.json') -Destination $ciBundle
foreach($ciLicenseRoot in @(@{path=$ciRoot;label='xmind'},@{path=$ciRuntime;label='xlang3'})){
    foreach($ciLicense in Get-ChildItem -LiteralPath $ciLicenseRoot.path -File|Where-Object {$_.Name -match '^(LICENSE|NOTICE|COPYING)'}){
        Copy-Item -LiteralPath $ciLicense.FullName -Destination (Join-Path $ciBundle ('licenses/'+$ciLicenseRoot.label+'-'+$ciLicense.Name))
    }
}
foreach($ciThirdParty in @(@{path=(Join-Path $ciRoot 'Native/third_party');label='xmind-native'},@{path=(Join-Path $ciRuntime 'third_party');label='xlang3-third-party'},@{path=(Join-Path $ciRuntime 'modules');label='xlang3-modules'})){
    foreach($ciLicense in Get-ChildItem -LiteralPath $ciThirdParty.path -File -Recurse|Where-Object {$_.Name -match '(^|_)(LICENSE|NOTICE|COPYING)'}){
        $ciLicenseRelative=[System.IO.Path]::GetRelativePath($ciThirdParty.path,$ciLicense.FullName)
        $ciLicenseTarget=Join-Path $ciBundle ('licenses/'+$ciThirdParty.label+'/'+$ciLicenseRelative)
        New-Item -ItemType Directory -Force -Path (Split-Path $ciLicenseTarget -Parent)|Out-Null
        Copy-Item -LiteralPath $ciLicense.FullName -Destination $ciLicenseTarget
    }
}
@('Native xMind Windows development bundle. See provenance.json for exact source/toolchain.',
  'Provide allowed Python 3.14 standard-library source to --stdlib; no CPython executable/native extension is required.',
  'Run xmind.exe serve --db FILE --modules modules --stdlib LIB_SOURCE --port PORT with private XMIND_AUTH_TOKEN.',
  'Provider credentials belong in private backend configuration. No live provider credentials or conversations are packaged.',
  'This bundle is contract-tested development output, not evidence of full coding/provider/protocol/team completion.')|Set-Content (Join-Path $ciBundle 'README.txt')
