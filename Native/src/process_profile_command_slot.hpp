#pragma once
#include <string_view>

namespace agentflow {
struct ProcessProfile;
namespace detail {
bool repeats_powershell_command_option(const ProcessProfile&,std::string_view first_argument);
}
}
