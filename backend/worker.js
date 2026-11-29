let READY = false;
const W = {
  BUILD: "2026-11-29a",
  RANKS: "23456789TJQKAXZ",
  CAP: 20000,
  HEAD: {
    "content-type": "application/json; charset=utf-8",
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET,POST,OPTIONS",
    "access-control-allow-headers": "content-type,x-host-code",
    "access-control-max-age": "86400",
    "cache-control": "no-store",
  },
  SCHEMA: [
    "CREATE TABLE IF NOT EXISTS hands(id TEXT PRIMARY KEY,p TEXT NOT NULL,g TEXT NOT NULL,h INTEGER NOT NULL,at INTEGER NOT NULL,rec TEXT NOT NULL)",
    "CREATE INDEX IF NOT EXISTS hands_p ON hands(p)",
    "CREATE TABLE IF NOT EXISTS players(p TEXT PRIMARY KEY,n TEXT NOT NULL,hands INTEGER NOT NULL,bids INTEGER NOT NULL,made INTEGER NOT NULL,nils INTEGER NOT NULL,nilsok INTEGER NOT NULL,books INTEGER NOT NULL,games INTEGER NOT NULL,wins INTEGER NOT NULL,best INTEGER NOT NULL,last INTEGER NOT NULL)",
    "CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY,v TEXT NOT NULL)",
  ],
  UPSERT: "INSERT INTO players(p,n,hands,bids,made,nils,nilsok,books,games,wins,best,last) VALUES(?,?,1,?,?,?,?,?,?,?,?,?) ON CONFLICT(p) DO UPDATE SET n=excluded.n,hands=hands+1,bids=bids+excluded.bids,made=made+excluded.made,nils=nils+excluded.nils,nilsok=nilsok+excluded.nilsok,books=books+excluded.books,games=games+excluded.games,wins=wins+excluded.wins,best=MAX(best,excluded.best),last=excluded.last",
  BOARD: "SELECT p,n,hands,bids,made,nils,nilsok,books,games,wins,best,last FROM players ORDER BY wins DESC,(CASE WHEN games>0 THEN wins*1.0/games ELSE 0 END) DESC,(CASE WHEN bids>0 THEN made*1.0/bids ELSE 0 END) DESC,hands DESC,p ASC LIMIT 100",
  json(body, status) {
    return new Response(JSON.stringify(body), { status: status || 200, headers: W.HEAD });
  },
  int(x, a, b) {
    return Number.isInteger(x) && x >= a && x <= b;
  },
  rv(c) {
    return W.RANKS.indexOf(c[0]);
  },
  name(n) {
    if (typeof n !== "string") {
      return "";
    }
    return n.replace(/[\u0000-\u001f\u007f<>]/g, "").trim().slice(0, 20);
  },
  legal(hand, led, broken) {
    if (led) {
      const follow = hand.filter((c) => c[1] === led);
      return follow.length ? follow : hand;
    }
    if (broken) {
      return hand;
    }
    const side = hand.filter((c) => c[1] !== "S");
    return side.length ? side : hand;
  },
  winner(tr) {
    let best = tr[0];
    for (let i = 1; i < tr.length; i += 1) {
      const a = tr[i].c;
      const b = best.c;
      if (a[1] === b[1]) {
        if (W.rv(a) > W.rv(b)) {
          best = tr[i];
        }
      } else if (a[1] === "S") {
        best = tr[i];
      }
    }
    return best;
  },
  score(bids, tricks, bagsBefore, blind) {
    const out = [];
    for (const t of [0, 1]) {
      let pts = 0;
      let bid = 0;
      let got = 0;
      let extra = 0;
      for (const s of [t, t + 2]) {
        if (bids[s] === 0) {
          const nilValue = blind[s] === 1 ? 200 : 100;
          if (tricks[s] === 0) {
            pts += nilValue;
          } else {
            pts -= nilValue;
            extra += tricks[s];
          }
        } else {
          bid += bids[s];
          got += tricks[s];
        }
      }
      let bags = extra;
      if (bid > 0) {
        const bidValue = bid === 10 ? 200 : bid * 10;
        if (got >= bid) {
          pts += bidValue;
          bags += got - bid;
        } else {
          pts -= bidValue;
        }
      }
      pts += bags;
      let bagTotal = bagsBefore[t] + bags;
      if (bagTotal >= 10) {
        pts -= 100;
        bagTotal -= 10;
      }
      out.push({ pts, bagTotal });
    }
    return out;
  },
  clean(o) {
    if (!o || typeof o !== "object") {
      return null;
    }
    const n = W.name(o.n);
    if (typeof o.p !== "string" || !/^[a-z0-9-]{1,30}$/.test(o.p) || !n) {
      return null;
    }
    if (typeof o.g !== "string" || !/^[a-z0-9]{4,16}$/.test(o.g)) {
      return null;
    }
    if (!W.int(o.h, 1, 400) || !W.int(o.d, 0, 3)) {
      return null;
    }
    if (typeof o.plays !== "string" || !/^(?:[2-9TJQKA][CS]|[3-9TJQKA][DH]|[XZ]S){52}$/.test(o.plays)) {
      return null;
    }
    if (!Array.isArray(o.bids) || o.bids.length !== 4 || !o.bids.every((x) => W.int(x, 0, 13))) {
      return null;
    }
    if (!Array.isArray(o.t) || o.t.length !== 13) {
      return null;
    }
    if (!Array.isArray(o.sc) || o.sc.length !== 4 || !o.sc.every((x) => W.int(x, -9999, 9999))) {
      return null;
    }
    if (!W.int(o.sc[2], 0, 9) || !W.int(o.sc[3], 0, 9)) {
      return null;
    }
    const bl = Array.isArray(o.bl) && o.bl.length === 4 ? o.bl.map((x) => (x === 1 ? 1 : 0)) : [0, 0, 0, 0];
    for (let s = 0; s < 4; s += 1) {
      const behind = s % 2 === 0 ? o.sc[1] - o.sc[0] : o.sc[0] - o.sc[1];
      if (bl[s] === 1 && (o.bids[s] !== 0 || behind < 100)) {
        return null;
      }
    }
    const sh = Array.isArray(o.sh) ? o.sh.slice(0, 2).map((x) => (W.int(x, 0, 60) ? x : 0)) : [0, 0];
    return {
      v: 2,
      p: o.p,
      n,
      g: o.g,
      h: o.h,
      ts: W.int(o.ts, 0, 9999999999999) ? o.ts : 0,
      tg: o.tg === 250 ? 250 : 500,
      d: o.d,
      bids: o.bids.slice(),
      plays: o.plays,
      t: o.t.map((x) => (W.int(x, -1, 600000) ? x : -1)),
      bt: W.int(o.bt, -1, 600000) ? o.bt : -1,
      ill: W.int(o.ill, 0, 999) ? o.ill : 0,
      sh,
      sc: o.sc.slice(),
      bl,
    };
  },
  replay(rec) {
    const plays = rec.plays.match(/../g);
    if (new Set(plays).size !== 52) {
      return null;
    }
    const who = [];
    let turn = (rec.d + 1) % 4;
    let k = 0;
    for (let t = 0; t < 13; t += 1) {
      const tr = [];
      for (let i = 0; i < 4; i += 1) {
        tr.push({ s: turn, c: plays[k] });
        who[k] = turn;
        k += 1;
        turn = (turn + 1) % 4;
      }
      turn = W.winner(tr).s;
    }
    const hands = [[], [], [], []];
    plays.forEach((c, i) => {
      hands[who[i]].push(c);
    });
    if (hands.some((x) => x.length !== 13)) {
      return null;
    }
    const tricks = [0, 0, 0, 0];
    let broken = false;
    turn = (rec.d + 1) % 4;
    k = 0;
    for (let t = 0; t < 13; t += 1) {
      const tr = [];
      for (let i = 0; i < 4; i += 1) {
        const c = plays[k];
        k += 1;
        const hand = hands[turn];
        const led = tr.length ? tr[0].c[1] : null;
        if (!W.legal(hand, led, broken).includes(c)) {
          return null;
        }
        hand.splice(hand.indexOf(c), 1);
        tr.push({ s: turn, c });
        if (c[1] === "S") {
          broken = true;
        }
        turn = (turn + 1) % 4;
      }
      const w = W.winner(tr).s;
      tricks[w] += 1;
      turn = w;
    }
    return tricks;
  },
  derive(rec, tricks) {
    const bid = rec.bids[0];
    const got = tricks[0];
    const res = W.score(rec.bids, tricks, [rec.sc[2], rec.sc[3]], rec.bl);
    const us = rec.sc[0] + res[0].pts;
    const them = rec.sc[1] + res[1].pts;
    const over = (us >= rec.tg || them >= rec.tg) && us !== them;
    return {
      got,
      bids: bid > 0 ? 1 : 0,
      made: bid > 0 && got >= bid ? 1 : 0,
      nil: bid === 0 ? 1 : 0,
      nilok: bid === 0 && got === 0 ? 1 : 0,
      over: over ? 1 : 0,
      won: over && us > them ? 1 : 0,
      best: over ? us : -9999,
    };
  },
  async body(request) {
    const text = await request.text();
    if (text.length > 200000) {
      return null;
    }
    try {
      return JSON.parse(text);
    } catch (e) {
      return null;
    }
  },
  async sha(s) {
    const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
    return Array.from(new Uint8Array(d)).map((x) => x.toString(16).padStart(2, "0")).join("");
  },
  async fp() {
    const parts = Object.keys(W).sort().map((k) => k + "=" + (typeof W[k] === "function" ? W[k].toString() : JSON.stringify(W[k])));
    return W.sha(parts.join("|").replace(/\s+/g, ""));
  },
  async init(db) {
    if (READY) {
      return;
    }
    await db.batch(W.SCHEMA.map((s) => db.prepare(s)));
    READY = true;
  },
  async meta(db, k) {
    const r = await db.prepare("SELECT v FROM meta WHERE k=?").bind(k).first();
    if (!r) {
      return null;
    }
    try {
      return JSON.parse(r.v);
    } catch (e) {
      return null;
    }
  },
  async setMeta(db, k, v) {
    await db.prepare("INSERT INTO meta(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(k, JSON.stringify(v)).run();
  },
  async hands(request, env) {
    const b = await W.body(request);
    if (!b || !Array.isArray(b.recs) || b.recs.length > 25) {
      return W.json({ error: "bad_request" }, 400);
    }
    const db = env.DB;
    const now = Date.now();
    const count = await db.prepare("SELECT COUNT(*) AS c FROM hands").first();
    if (count && count.c + b.recs.length > W.CAP) {
      return W.json({ error: "full" }, 507);
    }
    const done = [];
    let saved = 0;
    let dup = 0;
    let bad = 0;
    for (const o of b.recs) {
      const rec = W.clean(o);
      const tricks = rec ? W.replay(rec) : null;
      if (!rec || !tricks) {
        bad += 1;
        if (o && typeof o.p === "string" && typeof o.g === "string" && W.int(o.h, 1, 400)) {
          const raw = o.p + "_" + o.g + "_" + o.h;
          if (/^[a-z0-9_-]{3,60}$/.test(raw)) {
            done.push(raw);
          }
        }
        continue;
      }
      const id = rec.p + "_" + rec.g + "_" + rec.h;
      const ins = await db.prepare("INSERT OR IGNORE INTO hands(id,p,g,h,at,rec) VALUES(?,?,?,?,?,?)").bind(id, rec.p, rec.g, rec.h, now, JSON.stringify(rec)).run();
      done.push(id);
      if (!ins.meta || ins.meta.changes !== 1) {
        dup += 1;
        continue;
      }
      saved += 1;
      const d = W.derive(rec, tricks);
      await db.prepare(W.UPSERT).bind(rec.p, rec.n, d.bids, d.made, d.nil, d.nilok, d.got, d.over, d.won, d.best, now).run();
    }
    return W.json({ done, saved, dup, bad });
  },
  async board(env) {
    const r = await env.DB.prepare(W.BOARD).all();
    return W.json({ players: r.results || [], at: Date.now() });
  },
  async auth(request, env) {
    const db = env.DB;
    const host = await W.meta(db, "host");
    if (!host) {
      return 401;
    }
    const now = Date.now();
    const f = (await W.meta(db, "fails")) || { n: 0, since: now };
    if (now - f.since > 900000) {
      f.n = 0;
      f.since = now;
    }
    if (f.n >= 8) {
      return 429;
    }
    const code = request.headers.get("x-host-code") || "";
    const ok = code.length >= 6 && code.length <= 32 && (await W.sha(host.salt + ":" + code)) === host.hash;
    if (ok) {
      if (f.n > 0) {
        await W.setMeta(db, "fails", { n: 0, since: now });
      }
      return 200;
    }
    await W.setMeta(db, "fails", { n: f.n + 1, since: f.since });
    return 401;
  },
  async claim(request, env) {
    const b = await W.body(request);
    const code = b && typeof b.code === "string" ? b.code : "";
    if (code.length < 6 || code.length > 32) {
      return W.json({ error: "bad_code" }, 400);
    }
    const salt = crypto.randomUUID();
    const hash = await W.sha(salt + ":" + code);
    const r = await env.DB.prepare("INSERT OR IGNORE INTO meta(k,v) VALUES('host',?)").bind(JSON.stringify({ salt, hash })).run();
    if (!r.meta || r.meta.changes !== 1) {
      return W.json({ error: "claimed" }, 409);
    }
    return W.json({ ok: true }, 201);
  },
  async purge(db, p) {
    const r = await db.batch([db.prepare("DELETE FROM hands WHERE p=?").bind(p), db.prepare("DELETE FROM players WHERE p=?").bind(p)]);
    return r[0] && r[0].meta ? r[0].meta.changes : 0;
  },
  async host(path, request, env) {
    const a = await W.auth(request, env);
    if (a !== 200) {
      return W.json({ error: a === 429 ? "locked" : "unauthorized" }, a);
    }
    const db = env.DB;
    if (request.method === "GET" && path === "/host/players") {
      const r = await db.prepare("SELECT p,n,hands,last FROM players ORDER BY last DESC LIMIT 500").all();
      return W.json({ players: r.results || [] });
    }
    const b = request.method === "POST" ? await W.body(request) : null;
    const p = b && typeof b.p === "string" && /^[a-z0-9-]{1,30}$/.test(b.p) ? b.p : "";
    if (!p) {
      return W.json({ error: "bad_request" }, 400);
    }
    if (path === "/host/hands") {
      const r = await db.prepare("SELECT rec FROM hands WHERE p=? ORDER BY at ASC,h ASC LIMIT 2000").bind(p).all();
      return W.json({ recs: (r.results || []).map((x) => JSON.parse(x.rec)) });
    }
    if (path === "/host/remove") {
      return W.json({ ok: true, removed: await W.purge(db, p) });
    }
    return W.json({ error: "not_found" }, 404);
  },
  async selftest(env) {
    const db = env.DB;
    const stamp = Date.now();
    await W.setMeta(db, "selftest", { stamp });
    const back = await W.meta(db, "selftest");
    await db.prepare("DELETE FROM meta WHERE k='selftest'").run();
    const gone = await W.meta(db, "selftest");
    const purged = await W.purge(db, "zz-test");
    return W.json({ ok: !!back && back.stamp === stamp && gone === null, purged });
  },
  async route(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: W.HEAD });
    }
    const m = request.method;
    const path = new URL(request.url).pathname.replace(/\/+$/, "") || "/";
    if (m === "GET" && path === "/") {
      return W.json({ ok: true, app: "spades-night", build: W.BUILD });
    }
    if (m === "GET" && path === "/version") {
      return W.json({ build: W.BUILD, fp: await W.fp() });
    }
    if (!env.DB) {
      return W.json({ error: "no_database" }, 503);
    }
    await W.init(env.DB);
    if (m === "GET" && path === "/leaderboard") {
      return W.board(env);
    }
    if (m === "POST" && path === "/hands") {
      return W.hands(request, env);
    }
    if (m === "GET" && path === "/host") {
      return W.json({ claimed: !!(await W.meta(env.DB, "host")) });
    }
    if (m === "POST" && path === "/host/claim") {
      return W.claim(request, env);
    }
    if (m === "POST" && path === "/selftest") {
      return W.selftest(env);
    }
    if (path === "/host/players" || path === "/host/hands" || path === "/host/remove") {
      return W.host(path, request, env);
    }
    return W.json({ error: "not_found" }, 404);
  },
  async handle(request, env) {
    try {
      return await W.route(request, env);
    } catch (e) {
      console.error("spades-night error", e && e.message);
      return W.json({ error: "server" }, 500);
    }
  },
};
export default {
  fetch(request, env) {
    return W.handle(request, env);
  },
};
