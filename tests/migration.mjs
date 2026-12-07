import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
test("0003 preserves an existing Phase 2A workspace and rejects duplicate application", () => {
  const db = new DatabaseSync(":memory:");
  try {
    const sql = (n) => readFileSync("migrations/" + n + ".sql", "utf8");
    db.exec(sql("0001") + sql("0002"));
    db.exec(
      "INSERT INTO monitors(id,name,url,interval,method,expected,slow,due) VALUES('production','Existing','https://example.com',5,'GET',200,1500,100);INSERT INTO checks(monitor,at,ok,ms,code,classification) VALUES('production',10,1,22,200,'pass');INSERT INTO sessions VALUES('test-digest',200);INSERT INTO incidents(monitor,started,detected,reason) VALUES('production',10,12,'HTTP 503');",
    );
    db.exec(sql("0003"));
    for (const table of ["checks", "incidents", "sessions", "monitors"])
      assert.equal(db.prepare("SELECT count(*) n FROM " + table).get().n, 1);
    assert.equal(
      db.prepare("SELECT timeout_ms FROM monitors").get().timeout_ms,
      8000,
    );
    assert.equal(
      db.prepare("SELECT planned FROM daily LIMIT 0").get(),
      undefined,
    );
    assert.equal(db.prepare("PRAGMA foreign_key_check").all().length, 0);
    assert.throws(() => db.exec(sql("0003")));
  } finally {
    db.close();
  }
});

test("0004 adds notifications without backfilling historical incidents",()=>{
 const db=new DatabaseSync(":memory:");
 try{
 for(const n of ["0001","0002","0003"])db.exec(readFileSync("migrations/"+n+".sql","utf8"));
 db.exec("INSERT INTO monitors(id,name,url,interval,method,expected,slow,due) VALUES('m','Existing','https://example.com',5,'GET',200,1500,100);INSERT INTO incidents(monitor,started,detected,reason) VALUES('m',10,12,'HTTP 503')");
 db.exec(readFileSync("migrations/0004.sql","utf8"));
 assert.equal(db.prepare("SELECT count(*) n FROM incidents").get().n,1);
 assert.equal(db.prepare("SELECT count(*) n FROM notification_events").get().n,0);
 db.exec("INSERT INTO notification_events(incident,monitor,monitor_name,kind,at) VALUES(1,'m','Existing','opened',20)");
 assert.throws(()=>db.exec("INSERT INTO notification_events(incident,monitor,monitor_name,kind,at) VALUES(1,'m','Existing','opened',20)"));
 assert.equal(db.prepare("SELECT count(*) n FROM pulse_migrations WHERE version=4").get().n,1);
 assert.equal(db.prepare("PRAGMA foreign_key_check").all().length,0);
 }finally{db.close();}
});

test("0005 outbox deduplicates incident channel and starts disabled",()=>{
 const db=new DatabaseSync(":memory:");try{for(const n of ["0001","0002","0003","0004","0005"])db.exec(readFileSync("migrations/"+n+".sql","utf8"));
 assert.equal(db.prepare("SELECT count(*) n FROM notification_channels WHERE enabled=0").get().n,2);
 db.exec("INSERT INTO notification_deliveries(id,event_id,channel,revision,message,created,due) VALUES('a',1,'email',0,'test',1,1)");
 assert.throws(()=>db.exec("INSERT INTO notification_deliveries(id,event_id,channel,revision,message,created,due) VALUES('b',1,'email',0,'test',1,1)"));
 assert.equal(db.prepare("PRAGMA foreign_key_check").all().length,0);
 }finally{db.close();}
});
