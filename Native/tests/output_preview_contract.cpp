#include "../apps/command_output_preview.hpp"
#ifdef NDEBUG
#undef NDEBUG
#endif
#include <cassert>
#include <iostream>

int main(){
    namespace preview=agentflow::command_output_preview;
    using Json=preview::Json;
    const Json query={{"operation_id","example"},{"channel","stdout"},{"decode_as","GB18030"}};
    const Json saved={{"operation_id","example"},{"channel","stdout"},{"offset",0},{"state","complete"},
        {"encoding","hex"},{"byte_count",6},{"retained_bytes",6},{"data","d6d0cec40d0a"}};
    assert(preview::named_encoding("Inspect these bytes as gb18030.")=="GB18030");
    assert(preview::named_encoding("Decode as UTF-16BE")=="UTF-16BE");
    assert(preview::named_encoding("GB18030 or BIG5").empty());
    assert(preview::named_encoding("name-GB18030").empty());
    assert(preview::named_encoding("No encoding specified").empty());
    Json receipt={{"operation_id","example"},{"output_artifact",{{"operation_id","example"},{"state","complete"},{"stdout_bytes",6}}},
                  {"stdout",{{"data","d6d0cec40d0a"},{"byte_count",6},{"retained_bytes",6},{"encoding","hex"}}}};
    auto raw_text=receipt.dump();
    assert(preview::annotate(raw_text,"GB18030"));
    auto channel=Json::parse(raw_text)["stdout"];
    assert(channel["preview"]["untrusted_text_preview"]=="中文\r\n"&&channel["data"]==saved["data"]);
    receipt["stdout"]["retained_bytes"]=4;
    auto incomplete=receipt.dump();
    assert(!preview::annotate(incomplete,"GB18030")&&incomplete==receipt.dump());
    int reads=0;
    auto run=[&](const Json& input,const Json& page){
        return preview::read(input.dump(),[&](const std::string& args){
            auto expected=input;
            if(expected.erase("decode_as"))expected["offset"]=0;
            assert(Json::parse(args)==expected);
            ++reads;
            return page;
        });
    };
    auto raw=query;
    raw.erase("decode_as");
    assert(run(raw,saved)==saved);
    auto result=run(query,saved);
    assert(result.at("untrusted_text_preview")=="中文\r\n"&&result.at("encoding_verified")==false);
    assert(result.at("byte_count")==6&&result.at("decode_as")=="GB18030"&&!result.contains("data"));
    assert(preview::decode(std::string("A\0B\0",4),"UTF-16LE")=="AB");
    assert(preview::decode(std::string("\0A\0B",4),"UTF-16BE")=="AB");
    assert(preview::decode("\x81","GB18030").empty());
    assert(preview::decode(std::string("a\0",2),"GB18030").empty());
    assert(preview::decode(std::string(2049,'a'),"GB18030").empty());
    for(auto change:{Json{{"next_offset",6}},Json{{"offset",1}},Json{{"state","partial"}},Json{{"byte_count",7}},
        Json{{"data","invalid!"}},Json{{"channel","stderr"}},Json{{"operation_id","wrong"}},Json{{"data","d6d0cec40d81"}}}){
        auto invalid=saved;invalid.update(change);
        const auto failed=run(query,invalid);
        assert(failed.contains("error")&&!failed.contains("untrusted_text_preview"));
    }
    const auto before=reads;
    for(auto change:{Json{{"offset",1}},Json{{"offset",-1}},Json{{"decode_as","UTF-8//IGNORE"}},Json{{"decode_as",1}}}){
        auto invalid=query;invalid.update(change);
        try{run(invalid,saved);assert(false);}catch(const std::invalid_argument&){}
    }
    assert(reads==before);
    try{
        preview::read(query.dump(),[](const auto&)->Json{throw std::runtime_error("unrelated operation");});
        assert(false);
    }catch(const std::runtime_error& error){assert(std::string(error.what())=="unrelated operation");}
    std::cout<<"Saved output preview passed\n";
}
