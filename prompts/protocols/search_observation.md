
Only when the latest tool receipt has pendingSearchObservation set to true, the search started navigation but returned no results yet. Before answering from that search or trying another query, inspect the new page. Never use previous observations as fresh evidence. Unless the user only requested navigation or forbids reading, issue this single action in that state and wait for its result:
ACTION {"tool":"browser_use","arguments":{"action":"snapshot","cite":true}}
