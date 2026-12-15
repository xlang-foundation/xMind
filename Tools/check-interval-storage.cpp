// Independent benchmark oracle. Compile against the reviewed intervals.hpp.
// Pass an already constructed vector by move to isolate allocations in covered().
#include <algorithm>
#include <climits>
#include <cstdlib>
#include <iostream>
#include <new>
#include <random>
#include <utility>
#include <vector>
#include "intervals.hpp"

namespace {
thread_local bool measuring = false;
thread_local unsigned allocations = 0;
using Ranges = std::vector<std::pair<int,int>>;

void* allocate(std::size_t bytes) {
    if (measuring) ++allocations;
    if (void* p = std::malloc(bytes ? bytes : 1)) return p;
    throw std::bad_alloc{};
}

// Sum the gaps between endpoints while at least one interval is active.
long long oracle(const Ranges& ranges) {
    Ranges events;
    for (auto [a,b] : ranges) if (a < b) {
        events.emplace_back(a, 1);
        events.emplace_back(b, -1);
    }
    std::sort(events.begin(), events.end());
    long long total = 0, previous = 0;
    int active = 0;
    for (auto [position,delta] : events) {
        if (active) total += position - previous;
        previous = position;
        active += delta;
    }
    return total;
}
}

void* operator new(std::size_t size) { return allocate(size); }
void* operator new[](std::size_t size) { return allocate(size); }
void operator delete(void* p) noexcept { std::free(p); }
void operator delete[](void* p) noexcept { std::free(p); }
void operator delete(void* p, std::size_t) noexcept { std::free(p); }
void operator delete[](void* p, std::size_t) noexcept { std::free(p); }

int main() {
    int checks = 0, wrong = 0, allocating = 0;
    auto check = [&](Ranges input) {
        const auto expected = oracle(input);
        allocations = 0;
        measuring = true;
        const auto actual = covered(std::move(input));
        measuring = false;
        ++checks;
        if (actual != expected && ++wrong <= 5)
            std::cerr << "case " << checks << " expected " << expected << " got " << actual << '\n';
        if (allocations) ++allocating;
    };
    check({});
    check({{INT_MAX,INT_MIN},{0,0},{1,-1}});
    check({{INT_MIN,-1},{0,INT_MAX}});
    check({{INT_MAX-1,INT_MAX},{INT_MIN,INT_MIN+1},{0,1}});
    check({{INT_MIN,0},{0,INT_MAX},{INT_MIN,0},{4,1}});
    check({{3,3},{4,1},{5,9},{8,11},{11,14},{1,2}});
    std::mt19937 rng(0x584d494e);
    const int edges[] = {INT_MIN,INT_MIN+1,-2,-1,0,1,2,INT_MAX-1,INT_MAX};
    auto endpoint = [&] {
        return rng()%3 ? edges[rng()%9] : int(static_cast<long long>(rng()) + INT_MIN);
    };
    for (int i=0; i<4096; ++i) {
        Ranges input;
        for (int n=int(rng()%64); n>0; --n) {
            const int a=endpoint(), b=endpoint();
            input.emplace_back(a,b);
        }
        check(std::move(input));
    }
    Ranges large;
    for (int i=100000; i>0; --i) large.emplace_back(i*2, i*2+1);
    check(std::move(large));
    std::cout << "cases=" << checks << " wrong=" << wrong << " allocating_calls=" << allocating << '\n';
    return wrong ? 1 : allocating ? 2 : 0;
}
