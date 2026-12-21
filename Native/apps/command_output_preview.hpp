#pragma once
#include <iconv.h>
#include "nlohmann/json.hpp"
#include <array>
#include <stdexcept>
#include <string>
#include <string_view>

namespace agentflow::command_output_preview {
using Json=nlohmann::json;

// Never give iconv arbitrary labels, modifiers, file paths or locale defaults.
inline constexpr const char* labels[]={"GB18030","BIG5","SHIFT_JIS","EUC-KR","WINDOWS-1252","UTF-16LE","UTF-16BE"};
inline const char* codec(const Json& name){
    for(auto label:labels)
        if(name==label)return label;
    throw std::invalid_argument("Invalid output encoding");
}

inline std::string decode(std::string bytes,const Json& name){
    if(bytes.empty()||bytes.size()>2048)return {};
    std::array<char,8192> out{};
    const auto cd=iconv_open("UTF-8",codec(name));
    if(cd==(iconv_t)-1)return {};
    char* in=bytes.data();
    char* dest=out.data();
    auto left=bytes.size(),space=out.size();
    const auto converted=iconv(cd,&in,&left,&dest,&space);
    iconv_close(cd);
    if(converted!=0||left)return {};
    std::string text(out.data(),out.size()-space);
    if(text.starts_with("\xef\xbb\xbf"))text.erase(0,3);
    for(unsigned char c:text)
        if((c<32&&c!='\n'&&c!='\t'&&c!='\r')||c==127)return {};
    if(text.find("\xef\xbf\xbd")!=text.npos)return {};
    return text;
}

inline Json channel_preview(const Json& page,const Json& encoding){
    const auto& data=page.at("data").get_ref<const std::string&>();
    std::string bytes;
    if(page.at("encoding")=="hex"){
        constexpr std::string_view digits="0123456789abcdef";
        if(data.size()%2||data.size()>4096||data.find_first_not_of(digits)!=data.npos)
            return nullptr;
        for(std::size_t i=0;i<data.size();i+=2)
            bytes+=static_cast<char>(digits.find(data[i])*16+digits.find(data[i+1]));
    }else if(page.at("encoding")=="utf-8")bytes=data;
    if(bytes.size()!=page.at("byte_count"))return nullptr;
    auto text=decode(std::move(bytes),encoding);
    if(text.empty())return nullptr;
    return {{"decode_as",encoding},{"encoding_verified",false},{"untrusted_text_preview",std::move(text)}};
}

// Delegate scope, ownership and artifact access to the existing page reader.
// Never try to decode a tail or an incomplete multibyte sequence as a full result.
template<class Read>
Json read(const std::string& request,Read&& read_page){
    if(request.size()>1024)throw std::invalid_argument("Oversized diagnostic request");
    auto args=Json::parse(request);
    if(!args.contains("decode_as"))return read_page(request);
    const auto encoding=args.at("decode_as");
    codec(encoding);
    if(args.contains("offset") && (!args.at("offset").is_number_unsigned()||args.at("offset")!=0))
        throw std::invalid_argument("Decoding requires offset zero");
    args.erase("decode_as");
    args["offset"]=0;
    const Json page=read_page(args.dump());
    const auto unavailable=[](const char* reason){
        return Json{{"error",{{"code","output_preview_unavailable"},{"message",reason}}}};
    };
    if(page.value("state","")!="complete"||page.contains("next_offset")||page.at("offset")!=0||
       page.at("byte_count")!=page.at("retained_bytes")||page.at("byte_count")>2048||
       page.at("channel")!=args.at("channel")||page.at("operation_id")!=args.at("operation_id"))
        return unavailable("Preview requires a complete channel up to 2048 bytes. Read raw pages instead.");
    auto result=channel_preview(page,encoding);
    if(result.is_null())return unavailable("Cannot decode as requested. Original bytes are unchanged.");
    for(const auto key:{"operation_id","channel","byte_count"})result[key]=page.at(key);
    return result;
}

// A single named encoding in the current request can provide a second view
// of already visible bytes. No access to additional pages or earlier runs.
inline std::string named_encoding(std::string_view instruction){
    if(instruction.size()>8192)return {};
    std::string upper(instruction),selected;
    for(auto& c:upper)if(c>='a'&&c<='z')c-=32;
    constexpr auto word="ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_";
    for(auto i=upper.find_first_of(word);i!=upper.npos;i=upper.find_first_of(word,i)){
        const auto end=upper.find_first_not_of(word,i);
        const auto token=std::string_view(upper).substr(i,end-i);
        if(token=="UTF-8"||token=="UTF8")return {};
        for(auto label:labels)if(token==label){
            if(!selected.empty()&&selected!=label)return {};
            selected=label;
        }
        if(end==upper.npos)break;
        i=end;
    }
    return selected;
}

inline bool annotate(std::string& content,const std::string& encoding){
    if(encoding.empty())return false;
    auto receipt=Json::parse(content,nullptr,false);
    if(!receipt.contains("output_artifact")||receipt.contains("error")||
       !receipt.contains("operation_id")||!receipt.at("operation_id").is_string())return false;
    const auto& saved=receipt.at("output_artifact");
    if(!saved.contains("state")||saved.at("state")!="complete"||
       !saved.contains("operation_id")||saved.at("operation_id")!=receipt.at("operation_id"))return false;
    bool added=false;
    for(const std::string name:{"stdout","stderr"}){
        if(!receipt.contains(name)||!saved.contains(name+"_bytes"))continue;
        auto& channel=receipt.at(name);
        if(channel.size()!=4||!channel.contains("encoding")||channel.at("encoding")!="hex"||
           !channel.contains("data")||!channel.at("data").is_string()||!channel.contains("retained_bytes")||
           !channel.contains("byte_count")||!channel.at("byte_count").is_number_unsigned()||
           channel.at("byte_count")!=saved.at(name+"_bytes"))continue;
        if(channel.at("byte_count")!=channel.at("retained_bytes"))continue;
        auto preview=channel_preview(channel,encoding);
        if(preview.is_null())continue;
        channel["preview"]=std::move(preview);
        added=true;
    }
    if(added)content=receipt.dump();
    return added;
}
}
