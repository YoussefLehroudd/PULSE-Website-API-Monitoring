import ipaddr from "ipaddr.js";
export function publicV4(value: string) {
  return (
    ipaddr.IPv4.isValidFourPartDecimal(value) &&
    ipaddr.IPv4.parse(value).range() === "unicast"
  );
}
export function publicV6(value: string) {
  if (!ipaddr.IPv6.isValid(value)) return false;
  const ip = ipaddr.IPv6.parse(value);
  return ip.range() === "unicast" && ip.match(ipaddr.IPv6.parse("2000::"), 3);
}
