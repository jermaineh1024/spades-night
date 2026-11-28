# Backend

`worker.js` is the Cloudflare Worker behind the game. It saves finished hands,
serves the leaderboard, and guards the host view with a host code.

It needs one D1 database bound to the Worker as `DB`. Tables are created on
first use. There are no secrets in this file.
