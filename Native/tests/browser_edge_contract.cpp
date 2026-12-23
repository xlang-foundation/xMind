#include "browser_session.hpp"
#include "httplib.h"
#include <filesystem>
#include <fstream>
#include <iostream>
#include <thread>
#include <cstdlib>
#ifdef __APPLE__
#include <spawn.h>
#include <sys/wait.h>
#endif
using namespace agentflow;
using namespace std::chrono_literals;
using Json = nlohmann::json;
void check(bool ok, std::string what) {
  if (!ok)
    throw std::runtime_error(what);
}
#ifdef __APPLE__
// The parent owns a disposable Edge profile. A separate controller has no
// managed connection and must discover, select and release one existing tab.
static void existing_tab(int port, std::string selected, std::string other, const std::string &base) {
  const Json discover={{"action","discover"},{"session","visitor"},{"port",port}};
  auto found=browser_settings(discover);
  check(!found.at("managed").get<bool>() && browser_binding("visitor").empty(),
        "discovery must not grant control");
  auto select=[&](const Json& binding){
    return browser_settings({{"action","select"},{"session","visitor"},
                             {"binding",binding},{"target",selected}}).at("binding").get<std::string>();
  };
  auto binding=select(found.at("binding"));
  auto refuse=[](const std::string& previous){
    try { browser_action(previous,{{"action","reload"}}); }
    catch(const BrowserNotDispatched&) { return; }
    throw std::runtime_error("revoked binding dispatched");
  };
  for(auto args : {Json{{"action","tabs"}}, Json{{"action","switch_tab"},{"tab",other}},
                   Json{{"action","close_tab"}},Json{{"action","new_tab"}}}) {
    std::string successor="stale";
    check(browser_action(binding,args,&successor).contains("error") && successor.empty(),
          "attached tab escaped scope");
  }
  auto read=[&]{return browser_action(binding,{{"action","snapshot"}});};
  auto redirected=browser_action(binding,{{"action","navigate"},{"url",base+"/redirect"}});
  check(redirected.at("error").at("code")=="browser_origin_changed" &&
        browser_binding("visitor").empty(),"redirect retained attached browser access");
  refuse(binding);
  binding=select(binding);
  check(read().at("heading")=="Unapproved destination","external destination was closed");
  browser_action(binding,{{"action","navigate"},{"url",base+"/"}});
  auto page=read();
  check(page.at("title")=="Test","unexpected attached page");
  Json query;
  for(const auto& control : page.at("controls"))
    if(control.value("placeholder","")=="Query")query=control.at("index");
  check(query.is_number_integer(),"attached field missing");
  const auto previous=binding;
  binding=select(previous);
  refuse(previous);
  const auto stale=browser_action(binding,{{"action","type"},{"index",query},{"text","unreviewed"}});
  check(stale.contains("error") && stale.at("error").at("code")=="control_unavailable",
        "old control usable before new snapshot");
  const auto old_query=query;
  query=nullptr;
  page=read();
  for(const auto& control : page.at("controls"))
    if(control.value("placeholder","")=="Query")query=control.at("index");
  check(query.is_number_integer()&&query!=old_query,"old index reused after reselection");
  check(browser_action(binding,{{"action","click"},{"index",old_query}}).contains("error"),
        "old index valid after fresh snapshot");
  check(browser_action(binding,{{"action","type"},{"index",query},{"text","Attached proof"}}).at("matches")==true,
        "attached typing failed");
  browser_action(binding,{{"action","enter"},{"index",query}});
  check(read().at("heading")=="Attached proof","attached result missing");
  browser_settings({{"action","disconnect"},{"session","visitor"},{"binding",binding}});
  check(browser_binding("visitor").empty(),"attachment still active");
  refuse(binding);
  binding=select(browser_settings(discover).at("binding"));
  check(browser_action(binding,{{"action","enter"},{"index",query}}).contains("error"),
        "disconnected index usable before snapshot");
  check(read().at("heading")=="Attached proof","page changed during reconnect");
  for(const auto& old : {old_query,query})
    check(browser_action(binding,{{"action","click"},{"index",old}}).contains("error"),
          "previous index reused after reconnect");
  browser_settings({{"action","disconnect"},{"session","visitor"},{"binding",binding}});
  refuse(binding);
  std::cerr << "attached and detached ";
}
#endif
int main(int argc,char** argv) {
#ifdef __APPLE__
  if(argc==6 && std::string(argv[1])=="--existing-tab"){
    try {existing_tab(std::stoi(argv[2]),argv[3],argv[4],argv[5]);return 0;}
    catch(const std::exception& error){std::cerr<<error.what()<<'\n';return 1;}
  }
#endif
  httplib::Server server;
  httplib::Server destination;
  destination.Get("/private", [](const auto &,auto &r){
    r.set_content("<h1>Unapproved destination</h1>", "text/html");
  });
  const int other_port=destination.bind_to_any_port("127.0.0.1");
  check(other_port>0,"bind redirect peer");
  std::jthread peer([&]{destination.listen_after_bind();});
  destination.wait_until_ready();
  const auto redirected="http://127.0.0.1:"+std::to_string(other_port)+"/private?code=PRIVATE";
  server.Get("/redirect", [&](const auto &,auto &r){r.set_redirect(redirected);});
  server.Get("/challenge", [](const auto &,auto &r){
    r.set_content("<form id='captcha-form'>PRIVATE verification</form>","text/html");
  });
  server.Get("/local", [](const auto &,auto &r){r.set_redirect("/second");});
  server.Get("/delayed", [&](const auto &,auto &r){
    r.set_content("<script>setTimeout(()=>location.replace('"+redirected+"'),500)</script>","text/html");
  });
  server.Get("/fields", [](const auto &, auto &r) {
    r.set_content(R"HTML(<!doctype html><title>Fields</title>
      <label><span>Find actor:</span> <input placeholder="Name..." value="private-field-value"></label>
      <label for="gender" id="caption">Gender:<span hidden>hidden-label</span></label>
      <select id="gender"><option>All</option><option>Female</option></select>
      <input placeholder="Hint only">
      <select><option>Unknown</option></select>
      <label>Comments<textarea>private-comment</textarea></label>
      <button onclick="document.getElementById('caption').textContent='Changed'">Rename</button>
      <label>API key<input placeholder="Public"></label>
      <span id="prefix">Actor</span><span id="suffix">name</span>
      <input aria-label="Fallback" aria-labelledby="prefix suffix" placeholder="Different">
      <p>Fields ready</p>)HTML","text/html");
  });
  server.Get("/visibility", [](const auto &, auto &r) {
    r.set_content(R"HTML(<!doctype html><title>Rendered text</title>
      <main hidden><h1>PRIVATE-heading</h1><pre>PRIVATE-main</pre></main>
      <article><h1>Visible heading</h1><pre hidden>PRIVATE-code</pre><pre>visible.code()</pre>
        <div id="draft" contenteditable="true" aria-label="Draft editor">PRIVATE-page-editor</div>
        <button onclick="document.getElementById('draft').innerText='PRIVATE-changed'">Revise draft</button>
        <input id="shortDraft" aria-label="Subject" value="PRIVATE-old">
        <textarea id="longDraft" aria-label="Notes">PRIVATE-start</textarea>
        <input aria-label="On focus" onfocus="this.value='PRIVATE-focus'">
        <input aria-label="Selection" value="PRIVATE-subject" onfocus="queueMicrotask(()=>this.setSelectionRange(1,1))">
        <textarea aria-label="Oversize" id="oversize"></textarea>
        <div id="editor" aria-label="Long editor" contenteditable="true"></div>
        <button onclick="shortDraft.value='PRIVATE-new';longDraft.value+='!';editor.innerText+='!'">Change values</button>
        <p id="feedback">No input yet</p>
        <textarea>PRIVATE-page-draft</textarea></article>
      <iframe srcdoc="<p>Visible frame</p><div contenteditable='true'>PRIVATE-frame</div>"></iframe>
      <div id="widget"></div><div id="invisible" hidden></div>
      <script>
        editor.innerText='PRIVATE-'+ 'x'.repeat(200);
        oversize.value='x'.repeat(65537);
        document.addEventListener('input',()=>feedback.textContent='Input received');
        widget.attachShadow({mode:'open'}).innerHTML=
          '<style>/* PRIVATE-style */</style><span hidden>PRIVATE-hidden</span>'+
          '<span style="visibility:hidden">PRIVATE-css</span><textarea>PRIVATE-draft</textarea>'+
          '<div contenteditable="true">PRIVATE-editor</div><button>Visible widget</button>';
        invisible.attachShadow({mode:'open'}).innerHTML='<span>PRIVATE-shadow</span>';
      </script><p>Visibility ready</p>)HTML","text/html");
  });
  server.Get("/labels", [](const auto &, auto &r) {
    r.set_content(R"HTML(<!doctype html><title>Labels</title>
      <label>Show: <input placeholder="Search name..."><select><option>All</option></select></label>
      <label for="named">Gender</label><select id="named"><option>All</option></select>
      <input value="private-field-value"><button></button>
      <select hidden><option>Hidden option</option></select>
      <p>Labels ready</p>
      <script>for(let n=0;n<105;n++) document.body.append(document.createElement('button'))</script>)HTML","text/html");
  });
  server.Get("/", [](const auto &, auto &r) {
    r.set_content(
        R"HTML(<!doctype html><meta name="viewport" content="width=device-width"><title>Test</title>
 <h1>Browser contract</h1><p id="state">Ready</p>
 <select aria-label="Show" oninput="this.dataset.input=this.value" onchange="document.querySelector('p').textContent=this.dataset.input+' changed';this.options[0].value='replaced'">
   <option value="all">All</option><option value="female">Female</option>
   <option disabled>Disabled</option><option hidden>Hidden</option>
   <option>Duplicate</option><option>Duplicate</option>
 </select>
 <select multiple aria-label="Choices"><option selected>First</option><option selected>Second</option><option disabled>Unavailable</option></select>
 <input placeholder="Query" onkeydown="if(event.key==='Enter')document.querySelector('h1').textContent=this.value">
 <button onclick="this.before(document.createElement('button'));document.querySelector('p').textContent='clicked'">Insert</button>
 <button onmouseenter="document.querySelector('p').textContent='hovered'">Hover</button>
 <button onclick="setTimeout(()=>alert('Test dialog'),25)">Alert</button>
 <input type="file" id="file" onchange="document.querySelector('p').textContent=this.files[0].name">
 <a download="test.txt" href="/sample">Download</a>
 <div id="host"></div>
 <iframe srcdoc="<button onclick='this.innerText=&quot;frameok&quot;'>Frame</button><input placeholder='Frame field'>"></iframe>
 <button onmousedown="window.moving=true">Drag</button>
 <button onmouseup="if(window.moving)document.querySelector('p').textContent='dropped'">Drop</button>
 <input placeholder="Redirect" onfocus="queueMicrotask(()=>document.getElementById('other').focus())">
 <input id="other" oninput="document.querySelector('p').textContent+=' unexpected input'" onkeydown="document.querySelector('p').textContent+=' unexpected key'">
 <input placeholder="Changed field" onfocus="this.name='different'" oninput="document.querySelector('p').textContent+=' unexpected input'">
 <button onmouseenter="this.replaceWith(document.getElementById('replacement').content.cloneNode(true))">Original</button>
 <template id="replacement"><button onclick="document.querySelector('p').textContent+=' unexpected click'">Original</button></template>
 <div style="height:1800px"></div>
 <script>
 document.getElementById('host').attachShadow({mode:'open'}).innerHTML='<button onclick="this.innerText=\'shadowok\'">Shadow</button><input placeholder="Shadow field">';
 console.error('contract-message');fetch('/sample');
 </script>)HTML",
        "text/html");
  });
  server.Get("/sample", [](const auto &, auto &r) {
    r.set_content("hello", "text/plain");
  });
  server.Get("/second", [](const auto &, auto &r) {
    r.set_content("<h1>Second</h1>", "text/html");
  });
  server.Get("/document.pdf", [](const auto &, auto &r) {
    std::string bytes = "%PDF-1.4\n", xref = "xref\n0 6\n0000000000 65535 f \n";
    int i = 0;
    std::string text = "BT /F1 16 Tf 50 700 Td (Edge PDF text) Tj ET";
    for (std::string obj : std::vector<std::string>{
             "<< /Type /Catalog /Pages 2 0 R >>",
             "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
             "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources "
             "<< /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
             "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
             "<< /Length " + std::to_string(text.size()) + " >>\nstream\n" +
                 text + "\nendstream"}) {
      auto n = std::to_string(bytes.size());
      xref += std::string(10 - n.size(), '0') + n + " 00000 n \n";
      bytes += std::to_string(++i) + " 0 obj\n" + obj + "\nendobj\n";
    }
    bytes += xref + "trailer\n<< /Root 1 0 R /Size 6 >>\nstartxref\n" +
             std::to_string(bytes.size()) + "\n%%EOF";
    r.set_content(bytes, "application/pdf");
  });
  int port = server.bind_to_any_port("127.0.0.1");
  std::jthread listener([&] { server.listen_after_bind(); });
  server.wait_until_ready();
  auto base = "http://127.0.0.1:" + std::to_string(port);
  auto stop = [](std::string session) {
    release_browser_session(session);
  };
  int rc = 0;
  try {
    auto launch = [](std::string owner) {
      return browser_settings({{"action", "launch"},
                               {"session", owner},
                               {"headless",std::getenv("XMIND_TEST_VISIBLE_EDGE")==nullptr},
                               {"vision", true}});
    };
    auto first = launch("one");
    auto action = [&](std::string op, Json input = Json::object()) {
      input["action"] = op;
      std::cerr << op << " ";
      const auto previous=browser_binding("one");
      std::string successor="stale";
      auto result = browser_action(previous, input, &successor);
      check(!result.contains("error"), result.dump().substr(0, 350));
      if (op=="new_tab" || op=="switch_tab" || op=="close_tab") {
        check(!successor.empty() && successor!=previous && successor==live_browser_binding("one"),
              "tab action did not transfer the exact new binding");
        check(result.dump().find(successor)==std::string::npos,"binding leaked into observation");
        bool refused=false;
        try { browser_action(previous,{{"action","snapshot"}}); }
        catch(const BrowserNotDispatched&) { refused=true; }
        check(refused,"previous tab binding remained valid");
      } else check(successor.empty(),"unrelated action transferred browser access");
      return result;
    };
    auto wait = [&](std::string text) { action("wait", {{"text", text}}); };
    auto blocked=[&](const Json &result,const std::string &old){
      check(result.contains("error") && result.at("error").value("code","")=="browser_origin_changed",
            "cross-origin navigation accepted");
      check(result.dump().find("PRIVATE")==std::string::npos &&
            result.dump().find("Unapproved destination")==std::string::npos,"redirect disclosed destination");
      check(browser_binding("one").empty(),"redirect retained permission");
      bool refused=false;
      try{browser_action(old,{{"action","snapshot"}});}catch(const BrowserNotDispatched&){refused=true;}
      check(refused,"redirected tab readable through old permission");
      const auto selected=browser_settings({{"action","select"},{"session","one"},
        {"binding",old},{"target",first.at("target")}});
      check(selected.at("binding")!=old,"reselection reused old permission");
      wait("Unapproved destination");
    };
    action("navigate",{{"url",base+"/local"}});
    wait("Second");
    auto old_browser=browser_binding("one");
    blocked(browser_action(old_browser,{{"action","navigate"},{"url",base+"/redirect"}}),old_browser);
    action("navigate",{{"url",base+"/delayed"}});
    old_browser=browser_binding("one");
    std::this_thread::sleep_for(900ms);
    blocked(browser_action(old_browser,{{"action","accessibility"}}),old_browser);
    action("navigate", {{"url", base + "/visibility"}});
    wait("Visibility ready");
    const auto visible=action("snapshot");
    check(visible.at("embedded").dump().find("PRIVATE-")==std::string::npos,
          "hidden or editable shadow content reached snapshot");
    check(visible.dump().find("PRIVATE-")==std::string::npos,"hidden page text reached snapshot");
    check(visible.at("heading")=="Visible heading" &&
          visible.at("text").get<std::string>().find("Visible heading")!=std::string::npos &&
          visible.at("code")==Json::array({"visible.code()"}) &&
          visible.at("embedded").dump().find("Visible widget")!=std::string::npos,
          "visible page or shadow content missing");
    check(visible.at("embedded").dump().find("Visible frame")!=std::string::npos,
          "visible frame text missing");
    const auto readable=action("accessibility").dump();
    check(readable.find("PRIVATE-")==std::string::npos,"editable content reached accessibility observation");
    check(readable.find("Visible widget")!=std::string::npos &&
          readable.find("Visible heading")!=std::string::npos,"visible accessible names missing");
    auto visible_index=[&](std::string name){
      for(const auto& control:visible.at("controls"))
        if(control.at("label")==name)return control.at("index").get<int>();
      throw std::runtime_error("Missing visible control");
    };
    action("click",{{"index",visible_index("Revise draft")}});
    const auto stale_editor=browser_action(browser_binding("one"),{{"action","type"},
        {"index",visible_index("Draft editor")},{"text","overwrite"}});
    check(stale_editor.contains("error")&&stale_editor.dump().find("Stale control")!=std::string::npos,
          "changed draft still accepted input");
    action("click",{{"index",visible_index("Change values")}});
    for(const auto* name:{"Long editor","Subject","Notes","On focus"}){
      const auto result=browser_action(browser_binding("one"),{{"action","type"},
          {"index",visible_index(name)},{"text","overwrite"}});
      check(result.contains("error")&&result.dump().find("Stale control")!=std::string::npos,
            "changed text accepted input");
    }
    check(browser_action(browser_binding("one"),{{"action","key"},{"index",visible_index("Notes")},
        {"text","Backspace"}}).contains("error"),"changed textarea accepted key");
    check(browser_action(browser_binding("one"),{{"action","enter"},{"index",visible_index("Subject")}})
        .contains("error"),"changed field accepted Enter");
    const auto selection=browser_action(browser_binding("one"),{{"action","type"},
        {"index",visible_index("Selection")},{"text","overwrite"}});
    check(selection.contains("error")&&selection.dump().find("Selection changed")!=std::string::npos,
          "changed selection accepted input");
    const auto too_large=browser_action(browser_binding("one"),{{"action","type"},
        {"index",visible_index("Oversize")},{"text","overwrite"}});
    check(too_large.contains("error")&&too_large.dump().find("too large")!=std::string::npos,
          "unverified draft accepted input");
    wait("No input yet");
    check(action("snapshot").dump().find("PRIVATE-")==std::string::npos,
          "changed draft reached observation");
    for(const auto* name:{"Subject","Notes","Long editor"})
      check(action("type",{{"index",visible_index(name)},{"text","new text"}}).at("matches")==true,
            "freshly inspected draft did not accept typing");
    wait("Input received");
    action("navigate", {{"url", base + "/labels"}});
    wait("Labels ready");
    const auto labels = action("accessibility");
    auto count_name = [&](std::string role, std::string name) {
      int count = 0;
      for (const auto &node : labels.at("nodes"))
        if (node.at("role") == role && node.at("name") == name)
          ++count;
      return count;
    };
    check(count_name("combobox","") == 1, "missing unnamed visible dropdown");
    check(count_name("combobox","Gender") == 1, "missing named dropdown");
    check(count_name("button","") > 0, "missing unnamed button");
    check(labels.at("nodes").size()==100 && labels.value("truncated",false),
          "partial accessibility report presented as complete");
    check(count_name("textbox","") == 1, "missing unnamed text field");
    check(labels.dump().find("private-field-value")==std::string::npos,
          "field value exposed as a name");
    action("navigate", {{"url", base + "/fields"}});
    wait("Fields ready");
    const auto fields=action("snapshot").at("controls");
    check(fields.at(0).at("label")=="Find actor:" &&
          fields.at(0).at("placeholder")=="Name...", "placeholder replaced field label");
    check(fields.at(1).at("label")=="Gender:" && fields.at(1).at("selected")=="All" &&
          fields.at(1).at("options")==Json::array({"All","Female"}),"options replaced dropdown label");
    check(fields.at(2).at("label")=="" && fields.at(2).at("placeholder")=="Hint only" &&
          fields.at(3).at("label")=="","fabricated field label");
    check(fields.at(7).at("label")=="Actor name","referenced labels ignored");
    check(fields.at(4).at("label")=="Comments" && fields.dump().find("private-")==std::string::npos,
          "field contents leaked as a label");
    check(browser_action(browser_binding("one"),{{"action","type"},{"index",fields.at(6).at("index")},
          {"text","test"}}).contains("error"),"sensitive label ignored");
    action("click",{{"index",fields.at(5).at("index")}});
    wait("Changed");
    check(browser_action(browser_binding("one"),{{"action","select"},{"index",fields.at(1).at("index")},
          {"text","Female"}}).contains("error"),"changed field label accepted");
    const auto fresh=action("snapshot").at("controls").at(1);
    check(fresh.at("label")=="Changed" && fresh.at("selected")=="All","stale selection mutated page");
    action("navigate", {{"url", base + "/"}});
    wait("Ready");
    auto s = action("snapshot");
    auto idx = [&](std::string name) {
      for (auto &e : s.at("controls"))
        if (e.at("label") == name || e.value("placeholder","")==name || e.value("hint","")==name)
          return e.at("index");
      throw std::runtime_error("missing " + name);
    };
    auto at = [&](std::string name) { return Json{{"index", idx(name)}}; };
    check(action("accessibility").dump().find("Browser contract") !=
              std::string::npos,
          "AX tree");
    auto network = action("network").at("responses");
    bool fetched = false;
    for (auto &response : network)
      if (response.value("type", "") == "Fetch" && response.value("status", 0) == 200)
        fetched = true;
    check(fetched && network.dump().find("/sample") == std::string::npos,
          "redacted network");
    auto messages = action("console").at("messages");
    bool logged = false;
    for (auto &message : messages)
      if (message.value("level", "") == "error" && message.value("arguments", 0) == 1)
        logged = true;
    check(logged && messages.dump().find("contract-message") == std::string::npos,
          "redacted console");
    auto choose = [&](std::string text) {
      return browser_action(browser_binding("one"), {{"action", "select"},
                            {"index", idx("Show")}, {"text", text}});
    };
    for (auto text : {"Missing", "Disabled", "Hidden", "Duplicate"})
      check(choose(text).contains("error"), "unsafe selection");
    check(choose("Female").at("matches") == true, "select by visible label");
    wait("female changed");
    check(choose("All").contains("error"), "stale option value");
    s = action("snapshot");
    bool selected = false;
    for (const auto &control : s.at("controls"))
      if (control.at("label") == "Show")
        selected = control.at("selected") == "Female" &&
                   control.at("options") == Json::array({"All", "Female", "Duplicate", "Duplicate"});
    check(selected, "fresh dropdown snapshot");
    auto multi = at("Choices");
    auto list_error = [&](std::string op) {
      auto args=multi;
      args["action"]=op;
      return browser_action(browser_binding("one"),args).contains("error");
    };
    check(list_error("click"), "ambiguous list click");
    multi["text"]="Unavailable";
    check(list_error("select"), "disabled list item");
    multi["text"]="Second";
    check(action("select",multi).at("matches")==true, "replace selection");
    multi["text"]="First";
    check(list_error("select"), "stale list selection");
    s=action("snapshot");
    bool found_list=false;
    for(const auto &control:s.at("controls"))
      if(control.at("label")=="Choices")
        found_list=control.at("selected")==Json::array({"Second"}) &&
                   control.at("options")==Json::array({"First","Second"});
    check(found_list,"multi-select snapshot");
    auto diverted = browser_action(browser_binding("one"),
        {{"action","type"},{"index",idx("Redirect")},{"text","test input"}});
    auto diverted_key = browser_action(browser_binding("one"),
        {{"action","key"},{"index",idx("Redirect")},{"text","Enter"}});
    auto redirected_enter = browser_action(browser_binding("one"),
        {{"action","enter"},{"index",idx("Redirect")}});
    auto changed = browser_action(browser_binding("one"),
        {{"action","type"},{"index",idx("Changed field")},{"text","test input"}});
    auto replaced = browser_action(browser_binding("one"),
        {{"action","click"},{"index",idx("Original")}});
    s = action("snapshot");
    const auto observed = s.at("text").get<std::string>();
    std::cerr << "diverted input=" << (observed.find("unexpected input") != std::string::npos)
              << " replaced click=" << (observed.find("unexpected click") != std::string::npos) << " ";
    check(diverted.contains("error") && replaced.contains("error") &&
          diverted_key.contains("error") && redirected_enter.contains("error") && changed.contains("error") &&
          observed.find("female changed") != std::string::npos && observed.find("unexpected")==std::string::npos,
          "redirected keyboard or replaced pointer target");
    for (auto field : {"Frame field", "Shadow field"})
      check(action("type", {{"index",idx(field)},{"text","scope test"}}).at("matches")==true,
            "valid input through nested focus chain");
    action("click", at("Insert"));
    wait("clicked");
    action("hover", at("Hover"));
    wait("hovered");
    auto input = at("Query");
    input["text"] = "Hello Edge";
    check(action("type", input).at("matches") == true, "typing");
    action("enter", at("Query"));
    wait("Hello Edge");
    auto again=at("Query");again["text"]="Visible Edge";check(action("type",again).at("matches")==true,"repeat typing");
    action("key",{{"index",idx("Query")},{"text","Enter"}});wait("Visible Edge");
    action("click", at("Shadow"));
    action("click", at("Frame"));
    auto embedded = action("snapshot");
    check(embedded.dump().find("shadowok") != std::string::npos &&
              embedded.dump().find("frameok") != std::string::npos,
          "shadow or iframe");
    action("drag", {{"index", idx("Drag")}, {"to", idx("Drop")}});
    wait("dropped");
    browser_settings({{"action", "stage"},
                      {"session", "one"},
                      {"binding", browser_binding("one")},
                      {"name", "contract.txt"},
                      {"data", "aGVsbG8="}});
    action("upload", at("file"));
    wait("contract.txt");
    action("download", at("Download"));
    auto folder =
        std::filesystem::path(first.at("downloads").get<std::string>());
    for (int i = 0; i < 50 && !std::filesystem::exists(folder / "test.txt");
         i++)
      std::this_thread::sleep_for(100ms);
    auto downloads = action("downloads");
    check(std::filesystem::exists(folder / "test.txt"),
          "download missing " + downloads.dump());
    std::filesystem::remove(folder / "test.txt");
    std::filesystem::remove(folder);
    action("click", at("Alert"));
    std::this_thread::sleep_for(200ms);
    check(action("dialog").dump().find("Test dialog") != std::string::npos,
          "dialog");
    action("dismiss");
    check(action("scroll", {{"delta", 450}}).at("to") > 0, "scroll");
    check(action("mobile", {{"width", 375}, {"height", 720}}).at("width") ==
              375,
          "viewport");
    action("desktop");
    auto ticket = action("screenshot").at("image_ticket").get<std::string>();
    check(take_browser_image(browser_binding("one"), ticket)
                  .starts_with("/9j/") &&
              take_browser_image(browser_binding("one"), ticket).empty(),
          "JPEG ticket");
    action("navigate", {{"url", base + "/second"}});
    wait("Second");
    action("back");
    wait("Insert");
    action("forward");
    wait("Second");
    action("reload");
    wait("Second");
    auto prev = action("tabs").at("current");
    auto next = action("new_tab").at("current");
#ifdef __APPLE__
    action("navigate", {{"url", base + "/"}});
    wait("Ready");
    std::string mode="--existing-tab",debug=std::to_string(first.at("port").get<int>()),
                target=next.get<std::string>(),other=prev.get<std::string>();
    char *params[]={argv[0],mode.data(),debug.data(),target.data(),other.data(),base.data(),nullptr};
    char *environment[]={nullptr};
    pid_t visitor;
    check(posix_spawn(&visitor,argv[0],nullptr,nullptr,params,environment)==0,"spawn visitor");
    int status=0;
    pid_t done;
    do {done=waitpid(visitor,&status,0);}while(done<0 && errno==EINTR);
    check(done==visitor&&WIFEXITED(status)&&WEXITSTATUS(status)==0,"existing tab contract");
    check(action("snapshot").at("heading")=="Attached proof","detachment closed or reset page");
#endif
    action("switch_tab", {{"tab", prev}});
    wait("Second");
    action("switch_tab", {{"tab", next}});
    action("close_tab");
    wait("Second");
    auto second = launch("two");
    check(second["port"] != first["port"], "session isolation");
    // Close a disposable target from a separate debugging client, without
    // going through xMind's binding-changing close_tab or Settings actions.
    const auto original = second.at("target").get<std::string>();
    const auto disposable = browser_action(browser_binding("two"), {{"action","new_tab"}})
                                .at("current").get<std::string>();
    const auto previous = live_browser_binding("two");
    check(!previous.empty() && original != disposable, "missing test tab");
    httplib::Client external("127.0.0.1", second.at("port").get<int>());
    external.set_read_timeout(3);
    auto closed = external.Get("/json/close/" + disposable);
    check(closed && closed->status == 200, "external tab close failed");
    for (int i=0; i<30 && !live_browser_binding("two").empty(); ++i)
      std::this_thread::sleep_for(100ms);
    check(browser_binding("two").empty(), "closed tab remained authorized");
    auto status2 = browser_settings({{"action","status"},{"session","two"}});
    check(!status2.at("connected").get<bool>() && status2.at("tabs").size()==1 &&
          status2.at("tabs").at(0).at("id")==original, "sibling lost or auto-selected");
    bool refused = false;
    try { browser_action(previous, {{"action","snapshot"}}); }
    catch (const BrowserNotDispatched&) { refused = true; }
    check(refused, "stale tab read was not rejected");
    browser_settings({{"action","select"},{"session","two"},
                      {"binding",status2.at("binding")},{"target",original}});
    const auto replacement = live_browser_binding("two");
    check(!replacement.empty() && replacement != previous, "reselection reused authority");
    check(!live_browser_binding("one").empty(), "unrelated session lost authority");
    stop("two");
    wait("Second");
    action("navigate", {{"url", base + "/document.pdf"}});
    std::this_thread::sleep_for(1400ms);
    auto pdf = action("pdf");
    check(pdf.dump().find("Edge PDF text") != std::string::npos,
          pdf.dump().substr(0, 200));
    auto permission=browser_binding("one");
    auto challenge=browser_action(permission,{{"action","navigate"},{"url",base+"/challenge"}});
    if(!challenge.contains("error")){
      std::this_thread::sleep_for(300ms);
      challenge=browser_action(permission,{{"action","snapshot"}});
    }
    check(challenge.contains("error") && challenge.at("error").value("code","")=="browser_challenge" &&
          challenge.dump().find("PRIVATE")==std::string::npos && browser_binding("one").empty(),
          "verification page disclosed or retained access");
    refused=false;
    try { browser_action(permission,{{"action","snapshot"}}); }
    catch(const BrowserNotDispatched&) { refused=true; }
    check(refused,"verification page accessible with old permission");
    std::cerr << "PASS\n";
  } catch (const std::exception &e) {
    std::cerr << e.what() << '\n';
    rc = 1;
  }
  for (auto session : {"one", "two"})
    try {
      stop(session);
    } catch (...) {
      rc = 1;
    }
  std::this_thread::sleep_for(450ms);
  server.stop();
  destination.stop();
  return rc;
}
