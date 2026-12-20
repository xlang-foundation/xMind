#pragma once
#include "agentflow/json_schema.hpp"
#include "../third_party/nlohmann/json.hpp"

namespace agentflow {
// Permit structural validation only. Each child schema consumes a distinct
// property or array element. Never compile peer regexes, references, or
// branching/composition keywords inside the backend process.
inline void check_structural_schema(const nlohmann::json& node,unsigned depth=0){
    if(depth>12||!node.is_object()||(!depth&&node.value("type",nlohmann::json(nullptr))!="object"))
        throw SchemaInvalid("Expected a bounded MCP object schema");
    for(const auto& [key,value]:node.items()){
        if(key=="properties"&&value.is_object()){
            for(const auto& child:value)check_structural_schema(child,depth+1);
        }else if(key=="items"){
            check_structural_schema(value,depth+1);
        }else if(key=="additionalProperties"&&value.is_boolean()){
            continue;
        }else if((key=="type"||key=="description"||key=="title"||(!depth&&key=="$schema"))&&value.is_string()){
            continue;
        }else if((key=="minLength"||key=="maxLength"||key=="minItems"||key=="maxItems"||
                  key=="minProperties"||key=="maxProperties")&&value.is_number_unsigned()&&value<=65536){
            continue;
        }else if((key=="minimum"||key=="maximum")&&value.is_number()){
            continue;
        }else if((key=="required"||key=="enum")&&value.is_array()&&value.size()<=64){
            for(const auto& item:value)
                if(key=="required"?!item.is_string():!item.is_primitive())
                    throw SchemaInvalid("Invalid MCP schema list");
        }else throw SchemaInvalid("Unsupported MCP schema keyword or value");
    }
}

inline void validate_posix_mcp_form(const nlohmann::json& schema,const nlohmann::json& content){
    const auto source=schema.dump();
    if(source.size()>4096)throw SchemaInvalid("Unsupported peer schema");
    check_structural_schema(schema);
    JsonSchema(source).validate_object(content.dump());
}
}
