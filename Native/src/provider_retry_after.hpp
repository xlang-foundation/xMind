#pragma once
#include <charconv>
#include <chrono>
#include <cstdint>
#include <optional>
#include <string_view>

namespace agentflow {
// Record an absolute time so restoring history never restarts a countdown.
// Never persist provider-controlled text or select an automatic retry here.
inline std::optional<std::int64_t> provider_retry_at_ms(std::string_view value,
    std::chrono::system_clock::time_point received = std::chrono::system_clock::now()) {
    using namespace std::chrono;
    if (value.empty() || value.size() > 32) return {};
    const auto number = [](std::string_view s) -> int {
        unsigned result{};
        const auto end = s.data() + s.size();
        const auto parsed = std::from_chars(s.data(), end, result);
        return parsed.ec == std::errc{} && parsed.ptr == end && result <= 2147483647u
            ? static_cast<int>(result) : -1;
    };
    if (const int delay = number(value); delay >= 0)
        return ceil<milliseconds>(received.time_since_epoch()).count() + 1000LL * delay;

    // IMF-fixdate, e.g. Sun, 06 Nov 1994 08:49:37 GMT.
    if (value.size() != 29 || value.substr(3, 2) != ", " || value[7] != ' ' ||
        value[11] != ' ' || value[16] != ' ' || value[19] != ':' || value[22] != ':' ||
        value.substr(25) != " GMT") return {};
    constexpr std::string_view months = "JanFebMarAprMayJunJulAugSepOctNovDec";
    constexpr std::string_view days = "SunMonTueWedThuFriSat";
    const auto m = months.find(value.substr(8, 3));
    const int y = number(value.substr(12, 4)), d = number(value.substr(5, 2));
    const int h = number(value.substr(17, 2)), min = number(value.substr(20, 2)), s = number(value.substr(23, 2));
    if (m == months.npos || m % 3 || y < 1970 || d < 1 || h < 0 || h > 23 ||
        min < 0 || min > 59 || s < 0 || s > 59) return {};
    const auto date = year{y}/static_cast<unsigned>(m / 3 + 1)/static_cast<unsigned>(d);
    if (!date.ok()) return {};
    const auto day = sys_days{date};
    if (days.substr(weekday{day}.c_encoding() * 3, 3) != value.substr(0, 3)) return {};
    return duration_cast<milliseconds>((day + hours{h} + minutes{min} + seconds{s}).time_since_epoch()).count();
}
}
