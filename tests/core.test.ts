import { describe, it, expect } from "vitest";
import { config, target } from "../shared/schema";
import { publicV4 } from "../worker/address";
describe("target policy", () => {
  it.each([
    "file:///etc/hosts",
    "http://localhost",
    "https://169.254.169.254",
    "http://[::1]/",
    "https://test.internal",
    "https://u:p@example.com",
    "https://example.com:8443",
    "https://example.com/?key=private",
    "http://2130706433",
  ])("rejects %s", (url) => expect(() => target(url)).toThrow());
  it.each([
    "10.1.2.3",
    "127.0.0.1",
    "169.254.169.254",
    "172.16.0.1",
    "192.168.1.1",
    "0.0.0.0",
    "100.64.0.1",
    "192.88.99.1",
    "224.0.0.2",
    "::1",
    "198.18.1.1",
  ])("rejects address %s", (ip) => expect(publicV4(ip)).toBe(false));
  it("accepts a public IP", () => expect(publicV4("93.184.216.34")).toBe(true));
  it("defaults to five minutes and GET", () =>
    expect(
      config.parse({ name: "Site", url: "https://example.com/" }),
    ).toMatchObject({ interval: 5, method: "GET", expected: 200 }));
  it("rejects arbitrary intervals", () =>
    expect(
      config.safeParse({
        name: "Site",
        url: "https://example.com",
        interval: 2,
      }).success,
    ).toBe(false));
});
import { publicV6 } from "../worker/address";
describe("IPv6 destinations", () => {
  it.each([
    "::1",
    "fe80::1",
    "fc00::1",
    "::ffff:10.1.2.3",
    "2001:db8::2",
    "64:ff9b::a00:1",
  ])("denies %s", (ip) => expect(publicV6(ip)).toBe(false));
  it("permits public global unicast", () =>
    expect(publicV6("2606:4700:4700::1111")).toBe(true));
});

import { classify, transition } from "../worker/incidents";
describe("incident observation classification", () => {
  const initial = {slow:1500, confirmed_failures:0, confirmed_failure_at:null};
  const failed = {ok:false,code:503,ms:100};
  it("requires two consecutive HTTP failures", () => {
    expect(transition(failed,initial,100)).toMatchObject({status:"verifying",first:100,failures:1});
    expect(transition(failed,{...initial,confirmed_failures:1,confirmed_failure_at:100},160)).toMatchObject({status:"down",first:100,failures:2});
  });
  it("does not treat transport errors as confirmed downtime", () => {
    expect(transition({ok:false,code:null,ms:null},{...initial,confirmed_failures:1,confirmed_failure_at:100},160)).toMatchObject({status:"unknown",failures:0,first:null});
  });
  it("classifies expected HTTP responses as passed", () => {
    expect(classify({ok:true,code:503})).toBe("pass");
    expect(transition({ok:true,code:200,ms:2000},initial,100).status).toBe("degraded");
  });
});
